// A fictional company, used when no Workday credentials are set. Same shape as WorkdayClient.overview().
const COMPANIES = [['Larkmoor Group', 'LMG', 212], ['Larkmoor Foods Ltd', 'LMF', 148], ['Larkmoor Logistics Ltd', 'LML', 96], ['Larkmoor Retail GmbH', 'LMR', 71], ['Larkmoor Digital Ltd', 'LMD', 44]];
const COST_CENTRES = ['Facilities', 'Brand Marketing', 'Warehouse Operations', 'IT Infrastructure', 'Payroll', 'Treasury', 'Product Development', 'Customer Care', 'Fleet', 'Legal', 'Quality', 'Learning'];
const TEAMS = ['Executive Office', 'Finance', 'Accounts Payable', 'People Team', 'Recruiting', 'Engineering', 'Data Platform', 'Design', 'Store Operations', 'Supply Planning', 'Procurement', 'Internal Audit', 'Sales North', 'Sales South', 'Service Desk', 'Bakery Production', 'Night Dispatch', 'Regional Transport'];
const FIRST = ['Orla', 'Tobin', 'Maren', 'Idris', 'Saskia', 'Calum', 'Noor', 'Petra', 'Elio', 'Wren', 'Jonas', 'Amara', 'Fintan', 'Lucia', 'Dev', 'Hanne'];
const LAST = ['Ashcombe', 'Verlane', 'Okonwe', 'Thistleby', 'Marrick', 'Dunhollow', 'Pellgrave', 'Strandell', 'Quillon', 'Farrowby', 'Lindmoor'];
const TITLES = ['Analyst', 'Team Lead', 'Accountant', 'Engineer', 'Coordinator', 'Buyer', 'Planner', 'Designer', 'Manager', 'Specialist'];
const LOCATIONS = ['Belfast', 'Leeds', 'Hamburg', 'Cork', 'Remote'];
const SUPPLIERS = ['Brackenridge Packaging', 'Tarn & Vale Energy', 'Copperfin Freight', 'Mossgate Office Supplies', 'Quayline Software', 'Elderwick Cleaning', 'Fennimore Print', 'Saltbridge Security'];
const PROCESSES = [['Supplier Invoice', 'Approval by Cost Centre Manager'], ['Expense Report', 'Manager Approval'], ['Hire', 'Set Up Payroll'], ['Requisition', 'Budget Check'], ['Time Off', 'Manager Approval'], ['Job Change', 'HR Partner Review']];
const SYSTEMS = [['Payroll Export', 'Core Connector: Worker', 'Completed'], ['Bank Statement Import', 'Bank Connector', 'Completed'], ['Benefits Feed', 'Cloud Connect', 'Completed with Warnings'], ['Badge Access Sync', 'Core Connector: Worker', 'Completed'], ['Learning Records', 'Studio', 'Failed'], ['Expense Card Feed', 'Card Connector', 'Completed'], ['Identity Provisioning', 'Core Connector: Worker', 'Completed'], ['Tax Filing', 'Studio', 'Completed'], ['Survey Results', 'EIB', 'Completed with Warnings']];
const SCHEDULES = [['Payroll Export', 'Daily'], ['Bank Statement Import', 'Every weekday'], ['Headcount Report', 'Weekly'], ['Supplier Payments', 'Weekly'], ['Benefits Feed', 'Daily'], ['Month-End Accruals', 'Monthly'], ['Identity Provisioning', 'Hourly'], ['Open Invoice Digest', 'Every weekday']];

function randomiser(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function countBy(rows, selector) {
  const counts = new Map();
  for (const row of rows) counts.set(selector(row), (counts.get(selector(row)) || 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

export function demoOverview(now = new Date()) {
  const random = randomiser(42);
  const pick = list => list[Math.floor(random() * list.length)];
  const day = offset => new Date(now.getTime() + offset * 86_400_000).toISOString();
  const today = day(0).slice(0, 10);
  const sum = rows => Number(rows.reduce((total, row) => total + row.amount.value, 0).toFixed(2));
  const organization = (id, name, code, type, workerCount, parent) => ({ id, name, code, type, subtype: type, parentId: parent?.id, parent: parent?.name, workerCount, inactive: false, workdayUrl: null });

  const companies = COMPANIES.map(([name, code, count], index) => organization(`co-${index}`, name, code, 'Company', count));
  const costCentres = COST_CENTRES.map((name, index) => organization(`cc-${index}`, name, `CC-${100 + index * 10}`, 'Cost Center', 4 + Math.floor(random() * 40), companies[index % companies.length]));
  const teams = TEAMS.map((name, index) => organization(`so-${index}`, name, `ORG-${200 + index}`, 'Supervisory Organization', 3 + Math.floor(random() * 32), companies[index % companies.length]));
  const workers = Array.from({ length: 96 }, (_, index) => {
    const team = teams[index % teams.length];
    return { id: `wk-${index}`, name: `${FIRST[index % FIRST.length]} ${LAST[index % LAST.length]}`, employeeId: String(10_400 + index), title: `${team.name} ${pick(TITLES)}`, companyId: team.parentId, company: team.parent, organizationId: team.id, organization: team.name, location: pick(LOCATIONS), workdayUrl: null };
  });
  const invoices = Array.from({ length: 64 }, (_, index) => {
    const status = pick(['Draft', 'Approved', 'Approved', 'Approved', 'In Progress']);
    return { id: `in-${index}`, number: `INV-${String(4100 + index)}`, supplierNumber: `S-${88_000 + index * 7}`, supplier: pick(SUPPLIERS), company: pick(companies).name, amount: { value: Number((120 + random() * 18_000).toFixed(2)), currency: 'GBP' }, status, dueDate: day(Math.floor(random() * 50) - 14).slice(0, 10), assignee: pick(workers).name, workdayUrl: null };
  });
  const workItems = Array.from({ length: 28 }, (_, index) => {
    const [process, step] = PROCESSES[index % PROCESSES.length];
    return { id: `wi-${index}`, subject: `${process}: ${pick(workers).name}`, process, step, awaiting: [pick(workers).name], days: Math.floor(random() * 19), dueDate: day(Math.floor(random() * 14) - 4).slice(0, 10), status: 'In Progress', workdayUrl: null };
  });
  const integrations = SYSTEMS.map(([name, template, lastStatus], index) => ({ id: `is-${index}`, name, template, category: 'Integration', type: 'Integration', inbound: index % 2 === 1, outbound: index % 2 === 0, lastStatus, lastRun: day(-random()), workdayUrl: null }));
  const schedules = SCHEDULES.map(([name, frequency], index) => ({ id: `sc-${index}`, name, type: 'Scheduled process', status: 'Scheduled', nextRun: day(random() * 5), frequency, owner: pick(workers).name, expired: false, workdayUrl: null }));

  const organizations = [...companies, ...costCentres, ...teams];
  const drafts = invoices.filter(row => row.status === 'Draft');
  const approvedUnpaid = invoices.filter(row => row.status === 'Approved');
  const overdueUnpaid = approvedUnpaid.filter(row => row.dueDate < today);
  return {
    demo: true,
    generatedAt: now.toISOString(),
    tenant: { name: 'Larkmoor Group (sample)', homeUrl: null },
    summary: {
      organizations: organizations.length, workers: workers.length, integrations: integrations.length, invoices: invoices.length,
      drafts: drafts.length, draftValue: sum(drafts), approvedUnpaid: approvedUnpaid.length, approvedUnpaidValue: sum(approvedUnpaid),
      overdueUnpaid: overdueUnpaid.length, overdueUnpaidValue: sum(overdueUnpaid),
      openWorkItems: workItems.length, overdueWorkItems: workItems.filter(row => row.dueDate < today).length,
      integrationWarnings: integrations.filter(row => /warning/i.test(row.lastStatus)).length,
      integrationErrors: integrations.filter(row => /fail/i.test(row.lastStatus)).length,
      activeSchedules: schedules.length,
    },
    organizations, workers, integrations,
    invoiceStatuses: countBy(invoices, row => row.status),
    suppliers: countBy(invoices, row => row.supplier),
    recentInvoices: invoices.slice(0, 12),
    attentionInvoices: [...overdueUnpaid, ...drafts].slice(0, 12),
    workByProcess: countBy(workItems, row => row.process),
    workItems: [...workItems].sort((a, b) => b.days - a.days).slice(0, 12),
    integrationStatuses: countBy(integrations, row => row.lastStatus),
    recentIntegrations: integrations.map(row => ({ id: `ev-${row.id}`, name: row.name, system: row.name, status: row.lastStatus, started: row.lastRun, workdayUrl: null })),
    schedules,
  };
}
