import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';

const dataDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.data');
const ledgerFile = path.join(dataDirectory, 'call-ledger.jsonl');

function audit(entry) {
  try {
    fs.mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
    fs.appendFileSync(ledgerFile, `${JSON.stringify({ at: new Date().toISOString(), kind: 'read', ...entry })}\n`, { mode: 0o600 });
  } catch {
    // A read-only deployment can still serve the world without a local audit file.
  }
}

function countBy(rows, selector) {
  return Object.entries(rows.reduce((counts, row) => {
    const key = selector(row) || 'Not set';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {})).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

const amount = row => Number(row.invoiceAmountWithSign?.value || 0);

export class WorkdayClient {
  constructor(options = {}) {
    this.config = options.config || loadConfig();
    this.fetch = options.fetch || globalThis.fetch;
    this.cachedToken = null;
    this.tokenExpiresAt = 0;
    this.tokenPromise = null;
    this.cachedOverview = null;
    this.overviewExpiresAt = 0;
    this.overviewPromise = null;
  }

  async request(url, options, operation) {
    const started = Date.now();
    let status = 0;
    try {
      const response = await this.fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
      status = response.status;
      return response;
    } finally {
      audit({ protocol: operation === 'OAuth token' ? 'oauth' : 'wql', operation, status, ms: Date.now() - started });
    }
  }

  async token() {
    if (!this.config.configured) throw new Error('Tenant credentials are not configured.');
    if (this.cachedToken && Date.now() < this.tokenExpiresAt - 120_000) return this.cachedToken;
    if (this.tokenPromise) return this.tokenPromise;
    this.tokenPromise = (async () => {
      const { host, tenant, clientId, clientSecret, refreshToken } = this.config;
      const body = new URLSearchParams({ grant_type: 'refresh_token', client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken });
      const response = await this.request(`${host}/ccx/oauth2/${tenant}/token`, {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body,
      }, 'OAuth token');
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.access_token) throw new Error(`Workday authentication failed (${response.status}).`);
      this.cachedToken = result.access_token;
      this.tokenExpiresAt = Date.now() + (Number(result.expires_in) || 3600) * 1000;
      return this.cachedToken;
    })();
    try {
      return await this.tokenPromise;
    } finally {
      this.tokenPromise = null;
    }
  }

  async query(text, operation) {
    const { host, tenant } = this.config;
    const response = await this.request(`${host}/api/wql/v1/${tenant}/data?query=${encodeURIComponent(text)}`, {
      headers: { accept: 'application/json', authorization: `Bearer ${await this.token()}` },
    }, operation);
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = (result.errors || []).map(error => error.error).join(' | ') || result.error || '';
      throw new Error(`Workday query failed (${response.status})${detail ? `: ${detail}` : '.'}`);
    }
    return result.data || [];
  }

  objectUrl(id) {
    return id ? `${this.config.webBase}/d/inst/autocompletesearch/${encodeURIComponent(id)}.htmld` : null;
  }

  async overview({ force = false } = {}) {
    if (!force && this.cachedOverview && Date.now() < this.overviewExpiresAt) return this.cachedOverview;
    if (this.overviewPromise) return this.overviewPromise;
    this.overviewPromise = (async () => {
      const [invoices, workItems, integrationEvents, schedules, workerRows, companies, costCenters, supervisoryOrganizations, integrationSystems] = await Promise.all([
        this.query('SELECT workdayID, invoiceNumber, suppliersInvoiceNumber, supplier, company1, invoiceDate, dueDate1, createdDateTime, invoiceAmountWithSign, invoiceStatusAsText, invoiceIsUnpaid, assignee FROM supplierInvoices(dataSourceFilter = supplierInvoicesFilter) ORDER BY createdDateTime DESC LIMIT 1000', 'Read supplier invoices'),
        this.query('SELECT subject, businessProcessType, businessProcessStepAwaitingAction, awaitingPersons, daysSinceAssignment, dueDate, status FROM allBusinessProcessTransactionsAwaitingPersons LIMIT 1000', 'Read work items'),
        this.query('SELECT integrationEvent, integrationSystem, integrationEventStatus, actualStartDateAndTime FROM allIntegrationEvents ORDER BY actualStartDateAndTime DESC LIMIT 1000', 'Read integration events'),
        this.query('SELECT scheduledProcess, process, processType1, status1, nextScheduledDateTime1, runFrequencyDetails, ownedByUser, expired FROM scheduledProcesses LIMIT 1000', 'Read scheduled processes'),
        this.query('SELECT workdayID, worker, employeeID, fullName, businessTitle, jobTitle, supervisoryOrganization, company, location, terminationDate FROM allWorkers LIMIT 250', 'Read workers'),
        this.query('SELECT workdayID, name, code, subtype, superiorOrganization, workerCount, inactive FROM companies LIMIT 250', 'Read companies'),
        this.query('SELECT workdayID, name, code, subtype, superiorOrganization, workerCount, inactive FROM costCenters LIMIT 250', 'Read cost centers'),
        this.query('SELECT workdayID, name, code, subtype, superiorOrganization, workerCount, inactive FROM supervisoryOrganizations LIMIT 250', 'Read supervisory organizations'),
        this.query('SELECT integrationSystem, systemName, integrationTemplate, integrationTemplateCategory, integrationType, inbound, outbound, createdMoment FROM allIntegrationSystemsAudited LIMIT 1000', 'Read integration systems'),
      ]);
      const today = new Date().toISOString().slice(0, 10);
      const drafts = invoices.filter(row => row.invoiceStatusAsText === 'Draft');
      const approvedUnpaid = invoices.filter(row => row.invoiceStatusAsText === 'Approved' && row.invoiceIsUnpaid);
      const overdueUnpaid = invoices.filter(row => row.invoiceIsUnpaid && row.dueDate1 && row.dueDate1 < today);
      const mapInvoice = row => ({
        id: row.workdayID,
        number: row.invoiceNumber,
        supplierNumber: row.suppliersInvoiceNumber,
        supplier: row.supplier?.descriptor,
        company: row.company1?.descriptor,
        amount: row.invoiceAmountWithSign,
        status: row.invoiceStatusAsText,
        dueDate: row.dueDate1,
        assignee: row.assignee?.descriptor,
        workdayUrl: this.objectUrl(row.workdayID),
      });
      const mapWorkItem = row => ({
        id: row.subject?.id,
        subject: row.subject?.descriptor,
        process: row.businessProcessType?.descriptor,
        step: row.businessProcessStepAwaitingAction?.descriptor,
        awaiting: (row.awaitingPersons || []).map(person => person.descriptor),
        days: row.daysSinceAssignment,
        dueDate: row.dueDate,
        status: row.status,
        workdayUrl: this.objectUrl(row.subject?.id),
      });
      const mapOrganization = (row, type) => ({
        id: row.workdayID,
        name: row.name || row.organization?.descriptor,
        code: row.code,
        type,
        subtype: row.subtype?.descriptor,
        parentId: row.superiorOrganization?.id,
        parent: row.superiorOrganization?.descriptor,
        workerCount: Number(row.workerCount || 0),
        inactive: row.inactive,
        workdayUrl: this.objectUrl(row.workdayID),
      });
      const organizations = [
        ...companies.map(row => mapOrganization(row, 'Company')),
        ...costCenters.map(row => mapOrganization(row, 'Cost Center')),
        ...supervisoryOrganizations.map(row => mapOrganization(row, 'Supervisory Organization')),
      ];
      const workers = workerRows.filter(row => !row.terminationDate).map(row => ({
        id: row.workdayID,
        name: row.worker?.descriptor || row.fullName,
        employeeId: row.employeeID,
        title: row.businessTitle || row.jobTitle,
        companyId: row.company?.id,
        company: row.company?.descriptor,
        organizationId: row.supervisoryOrganization?.id,
        organization: row.supervisoryOrganization?.descriptor,
        location: row.location?.descriptor,
        workdayUrl: this.objectUrl(row.workdayID),
      }));
      const latestIntegrationEvent = new Map();
      for (const row of integrationEvents) {
        const id = row.integrationSystem?.id;
        if (id && !latestIntegrationEvent.has(id)) latestIntegrationEvent.set(id, row);
      }
      const integrations = integrationSystems.map(row => ({
        id: row.integrationSystem?.id,
        name: row.systemName || row.integrationSystem?.descriptor,
        template: row.integrationTemplate?.descriptor,
        category: (row.integrationTemplateCategory || []).map(item => item.descriptor).join(', '),
        type: row.integrationType?.descriptor,
        inbound: row.inbound,
        outbound: row.outbound,
        lastStatus: latestIntegrationEvent.get(row.integrationSystem?.id)?.integrationEventStatus?.descriptor,
        lastRun: latestIntegrationEvent.get(row.integrationSystem?.id)?.actualStartDateAndTime,
        workdayUrl: this.objectUrl(row.integrationSystem?.id),
      })).filter(row => row.id);
      const output = {
        generatedAt: new Date().toISOString(),
        tenant: { name: this.config.tenant, homeUrl: this.config.webBase },
        summary: {
          organizations: organizations.filter(row => !row.inactive).length,
          workers: workers.length,
          integrations: integrations.length,
          invoices: invoices.length,
          drafts: drafts.length,
          draftValue: Number(drafts.reduce((sum, row) => sum + amount(row), 0).toFixed(2)),
          approvedUnpaid: approvedUnpaid.length,
          approvedUnpaidValue: Number(approvedUnpaid.reduce((sum, row) => sum + amount(row), 0).toFixed(2)),
          overdueUnpaid: overdueUnpaid.length,
          overdueUnpaidValue: Number(overdueUnpaid.reduce((sum, row) => sum + amount(row), 0).toFixed(2)),
          openWorkItems: workItems.length,
          overdueWorkItems: workItems.filter(row => row.dueDate && row.dueDate < today).length,
          integrationWarnings: integrationEvents.filter(row => /warning/i.test(row.integrationEventStatus?.descriptor || '')).length,
          integrationErrors: integrationEvents.filter(row => /error|fail/i.test(row.integrationEventStatus?.descriptor || '')).length,
          activeSchedules: schedules.filter(row => !row.expired).length,
        },
        organizations,
        workers,
        integrations,
        invoiceStatuses: countBy(invoices, row => row.invoiceStatusAsText),
        suppliers: countBy(invoices, row => row.supplier?.descriptor).slice(0, 8),
        recentInvoices: invoices.slice(0, 12).map(mapInvoice),
        attentionInvoices: [...overdueUnpaid, ...drafts.filter(row => !overdueUnpaid.includes(row))].slice(0, 12).map(mapInvoice),
        workByProcess: countBy(workItems, row => row.businessProcessType?.descriptor),
        workItems: [...workItems].sort((a, b) => (b.daysSinceAssignment || 0) - (a.daysSinceAssignment || 0)).slice(0, 12).map(mapWorkItem),
        integrationStatuses: countBy(integrationEvents, row => row.integrationEventStatus?.descriptor),
        recentIntegrations: integrationEvents.slice(0, 12).map(row => ({
          id: row.integrationEvent?.id,
          name: row.integrationEvent?.descriptor,
          system: row.integrationSystem?.descriptor,
          status: row.integrationEventStatus?.descriptor,
          started: row.actualStartDateAndTime,
          workdayUrl: this.objectUrl(row.integrationEvent?.id),
        })),
        schedules: schedules.slice(0, 50).map(row => ({
          id: row.scheduledProcess?.id,
          name: row.process?.descriptor,
          type: row.processType1?.descriptor,
          status: row.status1?.descriptor,
          nextRun: row.nextScheduledDateTime1,
          frequency: row.runFrequencyDetails,
          owner: row.ownedByUser?.descriptor,
          expired: row.expired,
          workdayUrl: this.objectUrl(row.scheduledProcess?.id),
        })),
      };
      this.cachedOverview = output;
      this.overviewExpiresAt = Date.now() + 60_000;
      return output;
    })();
    try {
      return await this.overviewPromise;
    } finally {
      this.overviewPromise = null;
    }
  }
}
