import './style.css';
import { TenantWorld } from './world.js';

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const icon = name => `<svg aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
const number = value => new Intl.NumberFormat('en-GB').format(Number(value || 0));
const date = value => value ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : 'Not set';
const dateTime = value => value ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : 'Not scheduled';
const money = value => {
  if (!value) return '—';
  const currency = typeof value.currency === 'string' ? value.currency : value.currency?.descriptor || value.currency?.id || '';
  return `${currency} ${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(Number(value.value || 0))}`.trim();
};
const statusClass = value => /error|fail|overdue/i.test(value || '') ? 'bad' : /warning|draft|pending/i.test(value || '') ? 'warn' : 'good';

const layers = [
  { id: 'organizations', label: 'Organisations', icon: 'city', description: 'Company towers and department offices', metric: data => data.summary.organizations },
  { id: 'people', label: 'People', icon: 'people', description: 'Workers moving through the city', metric: data => data.summary.workers },
  { id: 'finance', label: 'Finance traffic', icon: 'truck', description: 'Invoices travelling to their companies', metric: data => data.summary.invoices },
  { id: 'operations', label: 'Work in motion', icon: 'checklist', description: 'Open tasks and approvals on the road', metric: data => data.summary.openWorkItems },
  { id: 'integrations', label: 'Integration works', icon: 'flow', description: 'Factories, pipelines and live health', metric: data => data.summary.integrations },
  { id: 'schedules', label: 'Scheduled services', icon: 'clock', description: 'Recurring processes running on city lines', metric: data => data.summary.activeSchedules },
];

let data;
let activeView = 'overview';
let tourTimer = null;
let tourIndex = 0;
let toastTimer;

const world = new TenantWorld($('#world-container'), {
  onSelect: entity => { stopTour(); showEntity(entity); },
  onHover: hover => {
    const tooltip = $('#world-tooltip');
    if (!hover) { tooltip.hidden = true; return; }
    tooltip.textContent = hover.entity.label;
    tooltip.style.left = `${hover.x + 14}px`;
    tooltip.style.top = `${hover.y + 14}px`;
    tooltip.hidden = false;
  },
});

function panelHeader(kicker, title, description = '') {
  return `<div class="detail-head"><div><p class="eyebrow">${esc(kicker)}</p><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div><button class="icon-button" id="panel-close" type="button" aria-label="Close details">${icon('close')}</button></div>`;
}

function externalLink(url, label = 'Open in Workday') {
  return url ? `<a class="workday-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}${icon('external')}</a>` : '';
}

function entityButton(kind, id, title, subtitle, meta = '', status = '') {
  if (!id) return '';
  return `<button class="record-row" type="button" data-kind="${esc(kind)}" data-id="${esc(id)}"><span class="record-main"><strong>${esc(title || 'Unnamed record')}</strong><small>${esc(subtitle || '')}</small></span><span class="record-meta">${status ? `<span class="status ${statusClass(status)}">${esc(status)}</span>` : ''}${meta ? `<small>${esc(meta)}</small>` : ''}${icon('arrow')}</span></button>`;
}

function metricStrip(items) {
  return `<div class="metric-strip">${items.map(([value, label]) => `<div><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`).join('')}</div>`;
}

function renderNavigation() {
  $('#district-nav').innerHTML = layers.map((layer, index) => `<button type="button" class="district-link" data-view="${layer.id}" title="${esc(layer.description)}"><span class="district-icon">${icon(layer.icon)}</span><span>${esc(layer.label)}<small>${esc(layer.description)}</small></span><strong>${number(layer.metric(data))}</strong><kbd>${index + 1}</kbd></button>`).join('');
  $('#city-stats').innerHTML = [
    [data.summary.organizations, 'Organisations'], [data.summary.workers, 'People'], [data.summary.invoices, 'Invoices'], [data.summary.activeSchedules, 'Live schedules'],
  ].map(([value, label]) => `<div><strong>${number(value)}</strong><span>${esc(label)}</span></div>`).join('');
}

function showOverview() {
  activeView = 'overview';
  $('#detail-panel').hidden = false;
  $('#detail-content').innerHTML = `${panelHeader('CITY OVERVIEW', 'Your tenant, in motion', data.demo ? 'A map of a fictional sample company. Add Workday credentials to see your own.' : 'A living map generated from the current tenant.')}
    ${metricStrip([[number(data.summary.organizations), 'organisations'], [number(data.summary.workers), 'workers'], [number(data.summary.integrations), 'integrations']])}
    <div class="overview-note"><span class="live-dot"></span><p><strong>${data.demo ? 'This is sample data.' : 'This city is live.'}</strong><br />Buildings are organisations. Walking figures are workers. Vehicles carry invoices and open work; factories are integration systems.</p></div>
    <h3 class="section-label">START EXPLORING</h3>
    <div class="quick-links">${layers.slice(0, 4).map(layer => `<button type="button" data-view="${layer.id}">${icon(layer.icon)}<span>${esc(layer.label)}</span>${icon('arrow')}</button>`).join('')}</div>
    <div class="map-key"><p><span class="key-dot building"></span>Height reflects worker count</p><p><span class="key-dot moving"></span>Motion reflects tenant activity</p><p><span class="key-dot health"></span>Beacons reflect integration health</p></div>`;
  updateActiveNavigation();
  wirePanel();
}

function showLayer(view) {
  const layer = layers.find(item => item.id === view);
  if (!layer) return;
  activeView = view;
  let content = '';
  if (view === 'organizations') {
    const organizations = data.organizations.filter(item => !item.inactive);
    content = `${panelHeader('BUILT ENVIRONMENT', 'Organisations', 'Every tower and office is an organisation. Building height follows its worker count.')}
      ${metricStrip([[number(data.organizations.filter(item => item.type === 'Company').length), 'companies'], [number(data.organizations.filter(item => item.type === 'Cost Center').length), 'cost centres'], [number(data.organizations.filter(item => item.type === 'Supervisory Organization').length), 'supervisory']])}
      <h3 class="section-label">CITY DIRECTORY · ${organizations.length}</h3><div class="record-list">${organizations.map(item => entityButton('organization', item.id, item.name, `${item.type}${item.code ? ` · ${item.code}` : ''}`, `${number(item.workerCount)} workers`)).join('')}</div>`;
  } else if (view === 'people') {
    content = `${panelHeader('CITIZENS', 'People', 'Active workers walk between their assigned organisation and other parts of the tenant.')}
      ${metricStrip([[number(data.workers.length), 'people mapped'], [number(new Set(data.workers.map(item => item.companyId)).size), 'companies'], [number(data.summary.openWorkItems), 'open work items']])}
      <h3 class="section-label">WORKER DIRECTORY · ${data.workers.length}</h3><div class="record-list">${data.workers.map(item => entityButton('worker', item.id, item.name, item.title || item.organization || 'Worker', item.location || '')).join('')}</div>`;
  } else if (view === 'finance') {
    const invoices = data.attentionInvoices.length ? data.attentionInvoices : data.recentInvoices;
    content = `${panelHeader('LOGISTICS & FINANCE', 'Invoice traffic', 'Each delivery vehicle represents a supplier invoice moving through the city.')}
      ${metricStrip([[number(data.summary.drafts), 'drafts'], [number(data.summary.approvedUnpaid), 'approved unpaid'], [number(data.summary.overdueUnpaid), 'overdue']])}
      <h3 class="section-label">${data.attentionInvoices.length ? 'NEEDS ATTENTION' : 'RECENT INVOICES'}</h3><div class="record-list">${invoices.map(item => entityButton('invoice', item.id, item.number || item.supplierNumber, item.supplier, money(item.amount), item.status)).join('')}</div>`;
  } else if (view === 'operations') {
    content = `${panelHeader('WORK IN MOTION', 'Open work', 'Couriers represent business-process events waiting for someone to act.')}
      ${metricStrip([[number(data.summary.openWorkItems), 'open items'], [number(data.summary.overdueWorkItems), 'overdue'], [number(data.workByProcess.length), 'process types']])}
      <h3 class="section-label">LONGEST WAITING</h3><div class="record-list">${data.workItems.map((item, index) => entityButton('workItem', item.id || String(index), item.subject, item.process, `${number(item.days)} days`, item.status)).join('')}</div>`;
  } else if (view === 'integrations') {
    content = `${panelHeader('INDUSTRIAL DISTRICT', 'Integration works', 'Factories are integration systems. Status beacons and moving packets reflect recent events.')}
      ${metricStrip([[number(data.integrations.length), 'systems'], [number(data.summary.integrationWarnings), 'warnings'], [number(data.summary.integrationErrors), 'errors']])}
      <h3 class="section-label">INTEGRATION SYSTEMS · ${data.integrations.length}</h3><div class="record-list">${data.integrations.map(item => entityButton('integration', item.id, item.name, item.template || item.category || 'Integration system', item.lastRun ? dateTime(item.lastRun) : 'No recent event', item.lastStatus)).join('')}</div>`;
  } else if (view === 'schedules') {
    content = `${panelHeader('TRANSIT NETWORK', 'Scheduled services', 'Active schedules run as trams on the outer city line. Select one for its next departure.')}
      ${metricStrip([[number(data.summary.activeSchedules), 'active'], [number(data.schedules.filter(item => item.expired).length), 'expired'], [number(data.schedules.length), 'shown']])}
      <h3 class="section-label">DEPARTURE BOARD</h3><div class="record-list">${data.schedules.map((item, index) => entityButton('schedule', item.id || String(index), item.name, item.type || item.frequency, dateTime(item.nextRun), item.status)).join('')}</div>`;
  }
  $('#detail-panel').hidden = false;
  $('#detail-content').innerHTML = content;
  updateActiveNavigation();
  wirePanel();
}

function detailRows(rows) {
  return `<dl class="record-details">${rows.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
}

function showEntity(entity) {
  let record;
  if (entity.kind === 'organization') record = data.organizations.find(item => item.id === entity.id);
  if (entity.kind === 'worker') record = data.workers.find(item => item.id === entity.id);
  if (entity.kind === 'invoice') record = [...data.recentInvoices, ...data.attentionInvoices].find(item => item.id === entity.id);
  if (entity.kind === 'integration') record = data.integrations.find(item => item.id === entity.id);
  if (entity.kind === 'schedule') record = data.schedules.find((item, index) => (item.id || String(index)) === entity.id);
  if (entity.kind === 'workItem') record = data.workItems.find((item, index) => (item.id || String(index)) === entity.id);
  if (!record) return;
  const titles = { organization: 'ORGANISATION BUILDING', worker: 'PERSON IN THE CITY', invoice: 'INVOICE VEHICLE', integration: 'INTEGRATION FACTORY', schedule: 'SCHEDULED SERVICE', workItem: 'WORK COURIER' };
  let rows = [];
  let badge = '';
  if (entity.kind === 'organization') rows = [['Type', record.type], ['Code', record.code], ['Workers', number(record.workerCount)], ['Parent organisation', record.parent], ['Status', record.inactive ? 'Inactive' : 'Active']];
  if (entity.kind === 'worker') rows = [['Job title', record.title], ['Employee ID', record.employeeId], ['Company', record.company], ['Organisation', record.organization], ['Location', record.location]];
  if (entity.kind === 'invoice') { rows = [['Invoice', record.number || record.supplierNumber], ['Supplier', record.supplier], ['Company', record.company], ['Amount', money(record.amount)], ['Due date', date(record.dueDate)], ['Assignee', record.assignee]]; badge = record.status; }
  if (entity.kind === 'integration') { rows = [['Template', record.template], ['Category', record.category], ['Direction', [record.inbound && 'Inbound', record.outbound && 'Outbound'].filter(Boolean).join(' · ') || 'Not specified'], ['Last run', dateTime(record.lastRun)]]; badge = record.lastStatus; }
  if (entity.kind === 'schedule') { rows = [['Type', record.type], ['Frequency', record.frequency], ['Next run', dateTime(record.nextRun)], ['Owner', record.owner], ['State', record.expired ? 'Expired' : 'Active']]; badge = record.status; }
  if (entity.kind === 'workItem') { rows = [['Process', record.process], ['Current step', record.step], ['Waiting for', (record.awaiting || []).join(', ')], ['Days waiting', number(record.days)], ['Due date', date(record.dueDate)]]; badge = record.status; }
  const title = record.name || record.subject || record.number || record.supplierNumber || entity.label;
  $('#detail-panel').hidden = false;
  $('#detail-content').innerHTML = `${panelHeader(titles[entity.kind], title)}${badge ? `<span class="status detail-status ${statusClass(badge)}">${esc(badge)}</span>` : ''}${detailRows(rows)}${externalLink(record.workdayUrl)}<button class="back-button" type="button" id="back-to-layer">${icon('arrow')} Back to ${esc(layers.find(layer => layer.id === ({ worker: 'people', organization: 'organizations', invoice: 'finance', integration: 'integrations', schedule: 'schedules', workItem: 'operations' })[entity.kind])?.label || 'city')}</button>`;
  $('#back-to-layer').addEventListener('click', () => {
    const view = { worker: 'people', organization: 'organizations', invoice: 'finance', integration: 'integrations', schedule: 'schedules', workItem: 'operations' }[entity.kind];
    showLayer(view);
  });
  wirePanel();
}

function wirePanel() {
  $('#panel-close')?.addEventListener('click', () => { $('#detail-panel').hidden = true; world.clearSelection(); });
  $('#detail-content').querySelectorAll('[data-kind][data-id]').forEach(button => button.addEventListener('click', () => {
    const entity = { kind: button.dataset.kind, id: button.dataset.id };
    world.focusEntity(entity);
    showEntity(entity);
  }));
  $('#detail-content').querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => selectView(button.dataset.view)));
}

function updateActiveNavigation() {
  document.querySelectorAll('.district-link').forEach(button => {
    if (button.dataset.view === activeView) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function selectView(view, { tour = false } = {}) {
  if (!tour) stopTour();
  world.clearSelection();
  if (view === 'overview') showOverview();
  else showLayer(view);
  world.focusView(view);
}

function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3200);
}

function stopTour() {
  clearInterval(tourTimer);
  tourTimer = null;
  $('#tour-button').setAttribute('aria-pressed', 'false');
  $('#tour-button use').setAttribute('href', '#icon-play');
}

function toggleTour() {
  if (tourTimer) { stopTour(); return; }
  const stops = ['overview', ...layers.map(layer => layer.id)];
  $('#tour-button').setAttribute('aria-pressed', 'true');
  $('#tour-button use').setAttribute('href', '#icon-pause');
  selectView(stops[tourIndex % stops.length], { tour: true });
  tourIndex++;
  tourTimer = setInterval(() => {
    selectView(stops[tourIndex % stops.length], { tour: true });
    tourIndex++;
  }, 6000);
}

async function loadTenant(force = false) {
  const refresh = $('#refresh-button');
  refresh.disabled = true;
  refresh.classList.add('loading');
  if (!data) {
    $('#loading-screen').hidden = false;
    $('#loading-screen h2').textContent = 'Building your world';
    $('#loading-message').textContent = 'Reading organisations, people and live activity…';
    $('#retry-button').hidden = true;
    $('.loading-track').hidden = false;
  }
  try {
    const response = await fetch(`/api/tenant/overview${force ? '?refresh=1' : ''}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The tenant could not be read.');
    data = result;
    world.build(data);
    renderNavigation();
    showOverview();
    world.focusView('overview');
    $('#tenant-name').textContent = data.tenant.name;
    $('#environment').textContent = data.demo ? 'SAMPLE DATA' : 'LIVE';
    $('#sync-time').textContent = `${data.demo ? 'Sample data' : 'Live'} · synced ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(data.generatedAt))}`;
    $('#loading-screen').hidden = true;
    document.title = `${data.tenant.name} · Tenant World`;
    if (force) toast('City rebuilt from the latest tenant data');
  } catch (error) {
    $('#loading-screen').hidden = false;
    $('#loading-screen h2').textContent = data ? 'Couldn’t refresh the city' : 'We couldn’t build your world';
    $('#loading-message').textContent = error.message;
    $('#retry-button').hidden = false;
    $('.loading-track').hidden = true;
  } finally {
    refresh.disabled = false;
    refresh.classList.remove('loading');
  }
}

$('#district-nav').addEventListener('click', event => {
  const button = event.target.closest('[data-view]');
  if (button) selectView(button.dataset.view);
});
$('#home-button').addEventListener('click', () => selectView('overview'));
$('#refresh-button').addEventListener('click', () => loadTenant(true));
$('#retry-button').addEventListener('click', () => loadTenant(true));
$('#tour-button').addEventListener('click', toggleTour);
$('#labels-button').addEventListener('click', () => {
  world.setLabels(!world.labels);
  $('#labels-button').setAttribute('aria-pressed', String(world.labels));
});
document.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
  if (event.key.toLowerCase() === 'r' || event.key === '0') selectView('overview');
  if (event.key.toLowerCase() === 'l') $('#labels-button').click();
  if (event.key.toLowerCase() === 't') toggleTour();
  const index = Number(event.key) - 1;
  if (layers[index]) selectView(layers[index].id);
});

loadTenant();
