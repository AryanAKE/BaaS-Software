import {
  authApi,
  operatorApi,
  connectOperatorWebSocket,
  getAccessToken,
  setTokens,
  clearTokens,
} from './api.js?v=20261212c';
import { renderDailySwapsChart, renderTelemetryChart } from './charts.js?v=20261212c';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const VIEW_META = {
  overview: {
    title: 'Overview',
    subtitle: 'Sonitpur station activity, bookings & bay matrix',
  },
  swaps: {
    title: 'Bookings & Swaps',
    subtitle: 'Customer reservations, walk-ins & roadside emergency dispatches',
  },
  rack: {
    title: 'Charging Bays',
    subtitle: 'Live bay telemetry, charging control & station status',
  },
  batteries: {
    title: 'Batteries',
    subtitle: 'Fleet inventory, health passports & pack commissioning',
  },
  safety: {
    title: 'Safety Alerts',
    subtitle: 'BMS thermal/voltage interlocks & fault diagnostics',
  },
  ledger: {
    title: 'History',
    subtitle: 'Completed swaps, charging logs & revenue ledger',
  },
};

const state = {
  user: null,
  lockedStationId: null,
  lockedStation: null,
  loginStations: [],
  loginMode: 'STATION',
  view: 'overview',
  stations: [],
  selectedStationId: 'all',
  rackStationId: null,
  overview: null,
  rack: null,
  reservations: [],
  reservationFilter: 'ACTIVE',
  reservationSearch: '',
  deliveryFilter: 'ACTIVE',
  serviceRequests: [],
  batteries: [],
  batteryFilter: { status: '', search: '' },
  alerts: [],
  alertsActiveOnly: true,
  swaps: [],
  chargingSessions: [],
  transactions: [],
  ledgerTab: 'swaps',
  customers: [],
  autoTick: false,
  autoTickTimer: null,
  pollTimer: null,
  wsClient: null,
  selectedBatteryId: null,
  isRefreshing: false,
};

// ---------------------------------------------------------------------------
// Formatting & UI Helpers
// ---------------------------------------------------------------------------

function esc(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtAgo(iso) {
  if (!iso) return '—';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function fmtINR(amount) {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function fmtNum(val, digits = 1, suffix = '') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return `${Number(val).toFixed(digits)}${suffix}`;
}

function badgeTone(status) {
  const s = String(status || '').toUpperCase();
  if (['ACTIVE', 'AVAILABLE', 'READY', 'CONFIRMED', 'COMPLETED', 'DELIVERED', 'SUCCESS', 'PAID', 'RESOLVED', 'SUBSCRIPTION'].includes(s)) {
    return 'success';
  }
  if (['CHARGING', 'IN_USE', 'RESERVED', 'GIVEN', 'RETURNED'].includes(s)) {
    return 'info';
  }
  if (['CHECKED_IN', 'DISPATCHED', 'PENDING', 'MAINTENANCE', 'WARNING', 'PENDING_PAYMENT'].includes(s)) {
    return 'warning';
  }
  if (['FAULT', 'FAULTY', 'OFFLINE', 'CANCELLED', 'CRITICAL', 'FAILED', 'RETIRED', 'EXPIRED'].includes(s)) {
    return 'danger';
  }
  return 'neutral';
}

function statusPill(status, labelOverride = null) {
  const tone = badgeTone(status);
  const label = esc(labelOverride || String(status || 'UNKNOWN').replace(/_/g, ' '));
  return `<span class="badge badge-${tone}">${label}</span>`;
}

function stationFilterId() {
  if (state.lockedStationId !== null) return Number(state.lockedStationId);
  return state.selectedStationId === 'all' ? null : Number(state.selectedStationId);
}

function activeRackStationId() {
  if (state.lockedStationId !== null) return Number(state.lockedStationId);
  if (state.selectedStationId !== 'all') return Number(state.selectedStationId);
  if (state.rackStationId && state.stations.some((s) => s.id === state.rackStationId)) {
    return state.rackStationId;
  }
  return state.stations[0]?.id || null;
}

function showToast(message, type = 'info') {
  const container = $('#toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.body.classList.toggle('dark', isDark);
  localStorage.setItem('ibaas_op_theme', theme);
  const sun = $('#theme-icon-sun');
  const moon = $('#theme-icon-moon');
  if (sun && moon) {
    sun.classList.toggle('hidden', !isDark);
    moon.classList.toggle('hidden', isDark);
  }
}

function initTheme() {
  const saved = localStorage.getItem('ibaas_op_theme') || 'light';
  applyTheme(saved);
  $('#theme-toggle-btn')?.addEventListener('click', () => {
    const isDark = document.body.classList.contains('dark');
    applyTheme(isDark ? 'light' : 'dark');
  });
}

// ---------------------------------------------------------------------------
// Modal & Drawer
// ---------------------------------------------------------------------------

function openModal(title, html, onMount) {
  const backdrop = $('#modal-backdrop');
  const titleEl = $('#modal-title');
  const bodyEl = $('#modal-body');
  if (!backdrop || !titleEl || !bodyEl) return;
  titleEl.textContent = title;
  bodyEl.innerHTML = html;
  backdrop.classList.remove('hidden');
  if (typeof onMount === 'function') onMount(bodyEl);
}

function closeModal() {
  $('#modal-backdrop')?.classList.add('hidden');
}

function openDrawer(title, html) {
  const backdrop = $('#drawer-backdrop');
  const drawer = $('#battery-drawer');
  const titleEl = $('#drawer-title');
  const bodyEl = $('#drawer-body');
  if (!backdrop || !drawer || !titleEl || !bodyEl) return;
  titleEl.textContent = title;
  bodyEl.innerHTML = html;
  backdrop.classList.remove('hidden');
  drawer.classList.remove('hidden');
}

function closeDrawer() {
  state.selectedBatteryId = null;
  $('#drawer-backdrop')?.classList.add('hidden');
  $('#battery-drawer')?.classList.add('hidden');
}

function closeMobileSidebar() {
  $('#sidebar')?.classList.remove('open');
  $('#sidebar-overlay')?.classList.add('hidden');
}

// ---------------------------------------------------------------------------
// Data Synchronization
// ---------------------------------------------------------------------------

async function loadInitialReferenceData() {
  const [stations, customers] = await Promise.all([
    operatorApi.stations().catch(() => []),
    operatorApi.customers('').catch(() => []),
  ]);
  state.stations = Array.isArray(stations) ? stations : [];
  state.customers = Array.isArray(customers) ? customers : [];
  if (!state.rackStationId && state.stations.length > 0) {
    state.rackStationId = state.stations[0].id;
  }
  renderStationSelector();
}

function renderStationSelector() {
  const sel = $('#station-select');
  if (!sel) return;
  const current = String(state.selectedStationId || 'all');
  const options = [
    '<option value="all">All Sonitpur Stations</option>',
    ...state.stations.map(
      (s) => `<option value="${s.id}">${esc(s.name)} — ${esc(s.city || 'Sonitpur')}</option>`
    ),
  ];
  sel.innerHTML = options.join('');
  sel.value = state.stations.some((s) => String(s.id) === current) ? current : 'all';
}

async function refreshData({ render = true } = {}) {
  if (state.isRefreshing || !state.user) return;
  state.isRefreshing = true;
  try {
    const sid = stationFilterId();
    const rackSid = activeRackStationId();
    const needsRack = state.view === 'overview' || state.view === 'rack';
    const needsBatteries = state.view === 'batteries' || state.view === 'safety';
    const needsOverview = state.view === 'overview';
    const needsLedger = state.view === 'ledger';

    const [
      stations,
      overview,
      reservations,
      serviceRequests,
      alerts,
      rack,
      batteries,
    ] = await Promise.all([
      operatorApi.stations().catch(() => state.stations),
      needsOverview ? operatorApi.overview(sid).catch(() => state.overview) : Promise.resolve(state.overview),
      operatorApi.reservations(sid, null).catch(() => state.reservations),
      operatorApi.serviceRequests(sid).catch(() => state.serviceRequests),
      operatorApi.alerts(state.alertsActiveOnly, sid).catch(() => state.alerts),
      needsRack && rackSid ? operatorApi.stationRack(rackSid).catch(() => null) : Promise.resolve(state.rack),
      needsBatteries
        ? operatorApi
            .batteries({
              status: state.batteryFilter.status || undefined,
              stationId: sid || undefined,
              search: state.batteryFilter.search || undefined,
            })
            .catch(() => state.batteries)
        : Promise.resolve(state.batteries),
    ]);

    state.stations = Array.isArray(stations) ? stations : [];
    state.overview = overview || state.overview;
    state.reservations = Array.isArray(reservations) ? reservations : [];
    state.serviceRequests = Array.isArray(serviceRequests) ? serviceRequests : [];
    state.alerts = Array.isArray(alerts) ? alerts : [];
    state.rack = rack;
    state.batteries = Array.isArray(batteries) ? batteries : [];

    if (needsLedger) {
      const [swaps, charging, tx] = await Promise.all([
        operatorApi.swaps(sid).catch(() => state.swaps),
        operatorApi.chargingSessions(sid, false).catch(() => state.chargingSessions),
        operatorApi.transactions().catch(() => state.transactions),
      ]);
      state.swaps = Array.isArray(swaps) ? swaps : [];
      state.chargingSessions = Array.isArray(charging) ? charging : [];
      state.transactions = Array.isArray(tx) ? tx : [];
    }

    renderStationSelector();
    updateSidebarBadges();

    if (render) {
      renderCurrentView();
    }
  } finally {
    state.isRefreshing = false;
  }
}

function updateSidebarBadges() {
  const queueBadge = $('#nav-queue-badge');
  const alertBadge = $('#nav-alert-badge');

  const activeBookings = state.reservations.filter((r) =>
    ['CONFIRMED', 'CHECKED_IN', 'PENDING'].includes(String(r.status).toUpperCase())
  ).length;
  const activeDeliveries = state.serviceRequests.filter((d) =>
    ['PENDING', 'DISPATCHED'].includes(String(d.status).toUpperCase())
  ).length;
  const totalQueue = activeBookings + activeDeliveries;

  if (queueBadge) {
    queueBadge.textContent = String(totalQueue);
    queueBadge.classList.toggle('hidden', totalQueue === 0);
  }

  const activeAlerts = state.alerts.filter((a) => !a.is_resolved).length;
  if (alertBadge) {
    alertBadge.textContent = String(activeAlerts);
    alertBadge.classList.toggle('hidden', activeAlerts === 0);
  }
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

function switchView(viewName) {
  if (!VIEW_META[viewName]) return;
  state.view = viewName;

  $$('#sidebar-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  const meta = VIEW_META[viewName];
  if ($('#page-title')) $('#page-title').textContent = meta.title;
  if ($('#page-subtitle')) $('#page-subtitle').textContent = meta.subtitle;

  closeMobileSidebar();
  refreshData({ render: true });
}

function renderCurrentView() {
  const root = $('#view-content');
  if (!root) return;

  try {
    switch (state.view) {
      case 'overview':
        renderOverview(root);
        break;
      case 'swaps':
        renderSwapsView(root);
        break;
      case 'rack':
        renderRackView(root);
        break;
      case 'batteries':
        renderBatteriesView(root);
        break;
      case 'safety':
        renderSafetyView(root);
        break;
      case 'ledger':
        renderLedgerView(root);
        break;
      default:
        renderOverview(root);
    }
  } catch (err) {
    console.error('Operator dashboard render error:', err);
    root.innerHTML = `<section class="panel"><div class="alert-inline">Failed to render view: ${esc(err?.message || 'Unknown error')}</div></section>`;
  }
}

// ---------------------------------------------------------------------------
// View: Overview
// ---------------------------------------------------------------------------

function renderOverview(root) {
  const ov = state.overview || {};
  const rackSum = ov.rack_summary || {};
  const queueSum = ov.queue_summary || {};
  const batSum = ov.battery_summary || {};
  const alertSum = ov.alerts_summary || {};
  const revSum = ov.revenue_summary || {};
  const stationSum = ov.stations_summary || {};

  const readyPacks = rackSum.available_slots ?? 0;
  const totalBays = rackSum.total_slots ?? 0;
  const chargingSlots = rackSum.charging_slots ?? 0;
  const powerKw = rackSum.total_power_kw ?? 0;
  const todayRevenue = revSum.today_revenue_inr ?? 0;
  const totalRevenue = revSum.total_revenue_inr ?? 0;
  const activeAlertsCount = alertSum.open_alerts ?? state.alerts.filter((a) => !a.is_resolved).length;

  const activeBookings = state.reservations.filter((r) =>
    ['CONFIRMED', 'CHECKED_IN', 'PENDING'].includes(String(r.status).toUpperCase())
  );
  const activeDeliveries = state.serviceRequests.filter((d) =>
    ['PENDING', 'DISPATCHED'].includes(String(d.status).toUpperCase())
  );
  const queueTotal = activeBookings.length + activeDeliveries.length;

  const incomingRows = [
    ...activeDeliveries.map((d) => ({
      kind: 'DELIVERY',
      id: d.id,
      ref: `SOS-${d.id}`,
      customer: d.customer_name || 'EV Driver',
      detail: `${d.request_type === 'DISASTER_EMERGENCY' ? 'Disaster Rescue' : 'Roadside Breakdown'} • ${d.location_address || 'Sonitpur'}`,
      station: d.station_name || 'Nearest Hub',
      time: fmtAgo(d.created_at),
      status: d.status,
    })),
    ...activeBookings.map((r) => ({
      kind: 'BOOKING',
      id: r.id,
      ref: `RES-${r.id}`,
      customer: r.customer?.full_name || 'Customer',
      detail: r.vehicle ? `${r.vehicle.make} ${r.vehicle.model} • ${r.vehicle.license_plate}` : 'Registered EV',
      station: r.station_name || `Station #${r.station_id}`,
      time: fmtDateTime(r.scheduled_time),
      status: r.status,
    })),
  ].slice(0, 8);

  const rackSlots = (state.rack?.slots || []).slice(0, 8);
  const rackStation = state.stations.find((s) => s.id === activeRackStationId());

  root.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Ready Packs</span>
          <span class="kpi-icon emerald">⚡</span>
        </div>
        <div class="kpi-value">${readyPacks}<span class="kpi-unit"> / ${totalBays}</span></div>
        <div class="kpi-meta">${chargingSlots} bays charging • ${rackSum.utilization_pct ?? 0}% rack utilization</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Active Queue</span>
          <span class="kpi-icon">⇄</span>
        </div>
        <div class="kpi-value">${queueTotal}</div>
        <div class="kpi-meta">${activeBookings.length} bookings • ${activeDeliveries.length} SOS dispatches</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Charging Load</span>
          <span class="kpi-icon">◈</span>
        </div>
        <div class="kpi-value">${fmtNum(powerKw, 1)}<span class="kpi-unit"> kW</span></div>
        <div class="kpi-meta">${stationSum.active ?? state.stations.filter((s) => s.status === 'ACTIVE').length} of ${state.stations.length} hubs active • Avg SOH ${batSum.avg_soh ?? 100}%</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Today's Revenue</span>
          <span class="kpi-icon emerald">₹</span>
        </div>
        <div class="kpi-value">${fmtINR(todayRevenue)}</div>
        <div class="kpi-meta">${queueSum.today_swaps_count ?? 0} swaps today • ${fmtINR(totalRevenue)} total</div>
      </div>
    </div>

    <section class="panel">
      ${
        state.lockedStationId !== null && rackStation
          ? `<div class="panel-header" style="margin-bottom:10px;">
               <div>
                 <h3 class="panel-title">${esc(rackStation.name)}</h3>
                 <p class="panel-sub">${esc(rackStation.address || '')}, ${esc(rackStation.city || 'Sonitpur')}, ${esc(rackStation.state || 'Assam')} • ${rackStation.total_slots ?? 0} Charging Bays</p>
               </div>
               <div class="seg-group">
                 ${['ACTIVE', 'MAINTENANCE', 'OFFLINE']
                   .map(
                     (st) => `
                     <button class="pill-tab ${rackStation.status === st ? 'active' : ''}" data-station-status="${st}" data-station-id="${rackStation.id}">
                       ${st.charAt(0) + st.slice(1).toLowerCase()}
                     </button>
                   `
                   )
                   .join('')}
               </div>
             </div>
             <div class="hub-metrics">
               <div><strong>${rackStation.available_batteries ?? 0}</strong><span>Ready</span></div>
               <div><strong>${rackStation.charging_batteries ?? 0}</strong><span>Charging</span></div>
               <div><strong>${rackStation.empty_slots ?? 0}</strong><span>Empty</span></div>
               <div><strong>${rackStation.open_alerts ?? 0}</strong><span>Alerts</span></div>
             </div>`
          : `<div class="panel-header">
               <div>
                 <h3 class="panel-title">Sonitpur Charging &amp; Swap Hubs</h3>
                 <p class="panel-sub">Click any station card to filter telemetry, bookings, and bays across the console</p>
               </div>
               ${
                 state.selectedStationId !== 'all'
                   ? `<button class="btn btn-outline btn-sm" data-select-station="all">Show All Hubs</button>`
                   : `<span class="badge badge-success">${state.stations.length} Hubs Connected</span>`
               }
             </div>

             <div class="hub-grid">
               ${state.stations
                 .map((s) => {
                   const isSelected = String(state.selectedStationId) === String(s.id);
                   return `
                     <button type="button" class="hub-card ${isSelected ? 'active' : ''}" data-select-station="${s.id}">
                       <div class="hub-head">
                         <div>
                           <div class="hub-name">${esc(s.name)}</div>
                           <div class="hub-city">${esc(s.city || 'Sonitpur')}, ${esc(s.state || 'Assam')}</div>
                         </div>
                         ${statusPill(s.status)}
                       </div>
                       <div class="hub-metrics">
                         <div><strong>${s.available_batteries ?? 0}</strong><span>Ready</span></div>
                         <div><strong>${s.charging_batteries ?? 0}</strong><span>Charging</span></div>
                         <div><strong>${s.empty_slots ?? 0}</strong><span>Empty</span></div>
                         <div><strong>${s.open_alerts ?? 0}</strong><span>Alerts</span></div>
                       </div>
                     </button>
                   `;
                 })
                 .join('')}
             </div>`
      }
    </section>

    <div class="overview-split">
      <section class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Incoming Queue &amp; Dispatches</h3>
            <p class="panel-sub">Check in drivers, execute battery swaps, or dispatch roadside rescue</p>
          </div>
          <button class="btn btn-outline btn-sm" data-nav="swaps">Open Queue</button>
        </div>
        ${
          incomingRows.length === 0
            ? `<div class="empty-state">No active bookings or emergency dispatches right now.</div>`
            : `<div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Ref</th>
                      <th>Driver &amp; Vehicle</th>
                      <th>Hub</th>
                      <th>Status</th>
                      <th style="text-align:right;">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${incomingRows
                      .map((row) => {
                        let actions = '';
                        if (row.kind === 'DELIVERY') {
                          actions =
                            row.status === 'PENDING'
                              ? `<button class="btn btn-accent btn-xs" data-sr-action="DISPATCHED" data-id="${row.id}">Dispatch</button>`
                              : `<button class="btn btn-accent btn-xs" data-sr-action="DELIVERED" data-id="${row.id}">Delivered</button>`;
                        } else if (row.status === 'CONFIRMED' || row.status === 'PENDING') {
                          actions = `
                            <button class="btn btn-outline btn-xs" data-res-checkin="${row.id}">Check In</button>
                            <button class="btn btn-accent btn-xs" data-res-swap="${row.id}">Swap</button>
                          `;
                        } else if (row.status === 'CHECKED_IN') {
                          actions = `<button class="btn btn-accent btn-xs" data-res-swap="${row.id}">Complete Swap</button>`;
                        }
                        return `
                          <tr>
                            <td>
                              <div class="mono" style="font-weight:700;">${esc(row.ref)}</div>
                              <div class="muted" style="font-size:11px;">${esc(row.time)}</div>
                            </td>
                            <td>
                              <div style="font-weight:600;">${esc(row.customer)}</div>
                              <div class="muted" style="font-size:11.5px;">${esc(row.detail)}</div>
                            </td>
                            <td>${esc(row.station)}</td>
                            <td>${statusPill(row.status)}</td>
                            <td style="text-align:right;white-space:nowrap;">${actions}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </section>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <section class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">7-Day Swap Throughput</h3>
              <p class="panel-sub">Daily completed battery exchanges</p>
            </div>
          </div>
          <div id="overview-daily-chart"></div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <h3 class="panel-title">BMS Safety Monitor</h3>
              <p class="panel-sub">${activeAlertsCount === 0 ? 'All station interlocks nominal' : `${activeAlertsCount} active alert(s) require attention`}</p>
            </div>
            <button class="btn btn-outline btn-sm" data-nav="safety">Safety</button>
          </div>
          ${
            state.alerts.filter((a) => !a.is_resolved).length === 0
              ? `<div class="alert-row">
                   <div style="display:flex;align-items:center;gap:8px;font-size:13px;">
                     <span class="dot dot-success"></span>
                     <span>No active over-temperature, voltage, or SOH faults.</span>
                   </div>
                 </div>`
              : state.alerts
                  .filter((a) => !a.is_resolved)
                  .slice(0, 3)
                  .map(
                    (a) => `
                    <div class="alert-row ${esc(a.severity)}">
                      <div style="min-width:0;">
                        <div style="font-size:13px;font-weight:700;">${esc(a.alert_type)} • ${esc(a.battery_uid || '')}</div>
                        <div class="muted" style="font-size:12px;margin-top:2px;">${esc(a.message)}</div>
                      </div>
                      <button class="btn btn-outline btn-xs" data-resolve-alert="${a.id}">Resolve</button>
                    </div>
                  `
                  )
                  .join('')
          }
        </section>
      </div>
    </div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Live Charging Bays${rackStation ? ` — ${esc(rackStation.name)}` : ''}</h3>
          <p class="panel-sub">Real-time bay SOC, voltage, temperature, and charging load</p>
        </div>
        <button class="btn btn-outline btn-sm" data-nav="rack">Manage All Bays</button>
      </div>
      ${
        rackSlots.length === 0
          ? `<div class="empty-state">Select a station to inspect its charging bays.</div>`
          : `<div class="bay-grid">${rackSlots.map((slot) => renderBayCard(slot, true)).join('')}</div>`
      }
    </section>
  `;

  const chartHost = $('#overview-daily-chart', root);
  if (chartHost) {
    chartHost.innerHTML = renderDailySwapsChart(ov.daily_swaps || []);
  }

  bindCommonViewHandlers(root);
}

// ---------------------------------------------------------------------------
// View: Bookings & Swaps
// ---------------------------------------------------------------------------

function renderDeliveryCard(d) {
  const status = String(d.status || 'PENDING').toUpperCase();
  const isDisaster = d.request_type === 'DISASTER_EMERGENCY';
  const isDelivered = status === 'DELIVERED';
  const isDispatched = status === 'DISPATCHED';
  const isCancelled = status === 'CANCELLED';

  const step1 = 'done';
  const step2 = isDelivered ? 'done' : isDispatched ? 'current' : '';
  const step3 = isDelivered ? 'done' : '';

  return `
    <article class="delivery-card ${isDisaster ? 'disaster' : ''} ${isDelivered ? 'delivered' : ''}">
      <div class="delivery-card-top">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="mono" style="font-weight:800;font-size:13px;">SOS-${d.id}</span>
          ${statusPill(isDisaster ? 'CRITICAL' : 'WARNING', isDisaster ? 'Disaster Rescue' : 'Breakdown')}
          ${statusPill(status)}
        </div>
        <span class="muted" style="font-size:11.5px;font-weight:600;">${fmtAgo(d.created_at)}</span>
      </div>

      <div class="delivery-driver-row">
        <div>
          <div style="font-weight:700;font-size:14px;">${esc(d.customer_name || 'EV Driver')}</div>
          <div class="muted" style="font-size:12px;">
            ${d.vehicle_label ? `${esc(d.vehicle_label)} • ` : ''}${d.contact_phone ? `<span class="mono">${esc(d.contact_phone)}</span>` : 'No phone'}
          </div>
        </div>
        <div style="text-align:right;">
          <div class="mono" style="font-weight:800;font-size:13px;">${d.fee_inr > 0 ? fmtINR(d.fee_inr) : 'FREE'}</div>
          <div class="muted" style="font-size:11px;">~${d.estimated_eta_minutes ?? 25}m ETA</div>
        </div>
      </div>

      <div class="delivery-addr-box">
        <div style="font-weight:600;color:var(--text);">📍 ${esc(d.location_address || 'Sonitpur Roadside')}</div>
        <div class="muted" style="font-size:11.5px;margin-top:3px;">
          Hub: ${esc(d.station_name || 'Nearest Dispatch')}${d.notes ? ` • "${esc(d.notes)}"` : ''}
        </div>
      </div>

      <div class="step-track">
        <div class="step-node ${step1}"><span class="step-dot"></span><span>Requested</span></div>
        <div class="step-node ${step2}"><span class="step-dot"></span><span>En Route</span></div>
        <div class="step-node ${step3}"><span class="step-dot"></span><span>Delivered</span></div>
      </div>

      ${
        isDelivered || isCancelled
          ? `<div class="muted" style="font-size:12px;font-weight:600;">${
              isDelivered ? 'Battery rescue completed & logged' : 'Request cancelled'
            }</div>`
          : `<div class="delivery-actions">
              ${
                status === 'PENDING'
                  ? `<button class="btn btn-accent btn-sm" style="flex:1;" data-sr-action="DISPATCHED" data-id="${d.id}">Dispatch Rescue Van</button>`
                  : `<button class="btn btn-accent btn-sm" style="flex:1;" data-sr-action="DELIVERED" data-id="${d.id}">Confirm Delivered</button>`
              }
              <button class="btn btn-outline btn-sm" data-sr-action="CANCELLED" data-id="${d.id}">Cancel</button>
            </div>`
      }
    </article>
  `;
}

function renderSwapsView(root) {
  const activeDeliveries = state.serviceRequests.filter((d) =>
    ['PENDING', 'DISPATCHED'].includes(String(d.status).toUpperCase())
  );
  const completedDeliveries = state.serviceRequests.filter((d) =>
    ['DELIVERED', 'CANCELLED'].includes(String(d.status).toUpperCase())
  );
  const visibleDeliveries =
    state.deliveryFilter === 'COMPLETED' ? completedDeliveries : activeDeliveries;

  const confirmedCnt = state.reservations.filter((r) =>
    ['CONFIRMED', 'PENDING'].includes(String(r.status).toUpperCase())
  ).length;
  const checkedInCnt = state.reservations.filter(
    (r) => String(r.status).toUpperCase() === 'CHECKED_IN'
  ).length;
  const activeQueueCnt = confirmedCnt + checkedInCnt;
  const completedCnt = state.reservations.filter(
    (r) => String(r.status).toUpperCase() === 'COMPLETED'
  ).length;
  const cancelledCnt = state.reservations.filter((r) =>
    ['CANCELLED', 'EXPIRED'].includes(String(r.status).toUpperCase())
  ).length;

  const filterMap = {
    ACTIVE: (r) => ['CONFIRMED', 'CHECKED_IN', 'PENDING'].includes(String(r.status).toUpperCase()),
    CHECKED_IN: (r) => String(r.status).toUpperCase() === 'CHECKED_IN',
    COMPLETED: (r) => String(r.status).toUpperCase() === 'COMPLETED',
    CANCELLED: (r) => ['CANCELLED', 'EXPIRED'].includes(String(r.status).toUpperCase()),
    ALL: () => true,
  };
  const predicate = filterMap[state.reservationFilter] || filterMap.ACTIVE;
  const q = state.reservationSearch.trim().toLowerCase();
  const rows = state.reservations.filter((r) => {
    if (!predicate(r)) return false;
    if (!q) return true;
    const hay = [
      `RES-${r.id}`,
      r.customer?.full_name,
      r.customer?.phone,
      r.vehicle?.make,
      r.vehicle?.model,
      r.vehicle?.license_plate,
      r.station_name,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const deliveryEmptyHtml =
    state.deliveryFilter === 'ACTIVE'
      ? `
        <div class="empty-state-card">
          <div class="empty-state-icon">⚡</div>
          <div class="empty-state-title">All clear — no active SOS dispatches</div>
          <div class="empty-state-desc">
            Breakdown and emergency mobile battery delivery requests from drivers will appear here in real time.
          </div>
          ${
            completedDeliveries.length > 0
              ? `<div class="empty-state-actions">
                  <button class="btn btn-outline btn-sm" data-del-filter="COMPLETED">
                    View Completed (${completedDeliveries.length})
                  </button>
                </div>`
              : ''
          }
        </div>`
      : `
        <div class="empty-state-card">
          <div class="empty-state-icon">✓</div>
          <div class="empty-state-title">No completed dispatches yet</div>
          <div class="empty-state-desc">
            Delivered or cancelled roadside rescue dispatches will be logged here.
          </div>
          <div class="empty-state-actions">
            <button class="btn btn-outline btn-sm" data-del-filter="ACTIVE">Back to Active</button>
          </div>
        </div>`;

  const resEmptyHtml = q
    ? `
      <div class="empty-state-card">
        <div class="empty-state-icon">🔍</div>
        <div class="empty-state-title">No matching bookings for "${esc(state.reservationSearch)}"</div>
        <div class="empty-state-desc">
          Try a different driver name, plate number, or reservation ID, or clear the search filter.
        </div>
        <div class="empty-state-actions">
          <button class="btn btn-outline btn-sm" id="empty-clear-search">Clear Search</button>
          <button class="btn btn-ghost btn-sm" data-res-filter="ALL">Show All (${state.reservations.length})</button>
        </div>
      </div>`
    : state.reservationFilter === 'ACTIVE'
    ? `
      <div class="empty-state-card">
        <div class="empty-state-icon">📅</div>
        <div class="empty-state-title">No active reservations in queue</div>
        <div class="empty-state-desc">
          Incoming driver bookings and checked-in vehicles awaiting swap appear here. Create a booking, run a walk-in swap, or review past records.
        </div>
        <div class="empty-state-actions">
          <button class="btn btn-accent btn-sm" id="empty-booking-btn">+ New Booking</button>
          <button class="btn btn-outline btn-sm" id="empty-walkin-btn">Walk-In Swap</button>
          ${
            completedCnt > 0
              ? `<button class="btn btn-ghost btn-sm" data-res-filter="COMPLETED">View Completed (${completedCnt})</button>`
              : state.reservations.length > 0
              ? `<button class="btn btn-ghost btn-sm" data-res-filter="ALL">Show All (${state.reservations.length})</button>`
              : ''
          }
        </div>
      </div>`
    : `
      <div class="empty-state-card">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-title">No ${esc(state.reservationFilter.toLowerCase().replace('_', ' '))} reservations</div>
        <div class="empty-state-desc">Switch filters or view all logged station bookings.</div>
        <div class="empty-state-actions">
          <button class="btn btn-outline btn-sm" data-res-filter="ALL">Show All (${state.reservations.length})</button>
        </div>
      </div>`;

  root.innerHTML = `
    <div class="desk-guide-strip">
      <div class="desk-guide-step">
        <span class="desk-guide-num">1</span>
        <div>
          <div class="desk-guide-title">Check In Driver</div>
          <div class="desk-guide-desc">Confirm arrival or start a Walk-In Swap</div>
        </div>
      </div>
      <div class="desk-guide-step">
        <span class="desk-guide-num">2</span>
        <div>
          <div class="desk-guide-title">Complete Swap</div>
          <div class="desk-guide-desc">Assign charged bay pack &amp; log return</div>
        </div>
      </div>
      <div class="desk-guide-step">
        <span class="desk-guide-num">3</span>
        <div>
          <div class="desk-guide-title">SOS Rescue Dispatch</div>
          <div class="desk-guide-desc">Track breakdown battery delivery live</div>
        </div>
      </div>
    </div>

    <section class="delivery-board-panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Fast-Delivery Rescue Dispatch (${activeDeliveries.length} active)</h3>
          <p class="panel-sub">Real-time breakdown &amp; disaster mobile battery delivery tracker</p>
        </div>
        <div class="seg-group">
          <button class="pill-tab ${state.deliveryFilter === 'ACTIVE' ? 'active' : ''}" data-del-filter="ACTIVE">Active (${activeDeliveries.length})</button>
          <button class="pill-tab ${state.deliveryFilter === 'COMPLETED' ? 'active' : ''}" data-del-filter="COMPLETED">Completed (${completedDeliveries.length})</button>
        </div>
      </div>
      ${
        visibleDeliveries.length === 0
          ? deliveryEmptyHtml
          : `<div class="delivery-grid">${visibleDeliveries.map((d) => renderDeliveryCard(d)).join('')}</div>`
      }
    </section>

    <section class="panel">
      <div class="panel-header" style="margin-bottom:14px;">
        <div>
          <h3 class="panel-title">Station Reservations &amp; Swap Queue</h3>
          <p class="panel-sub">Click any summary card below to filter the booking queue</p>
        </div>
        <span class="muted mono" style="font-size:12px;">Showing ${rows.length} of ${state.reservations.length}</span>
      </div>

      <div class="mini-stats-bar">
        <button type="button" class="stat-filter-card tone-success ${state.reservationFilter === 'ACTIVE' ? 'active' : ''}" data-res-filter="ACTIVE">
          <div class="stat-filter-meta">
            <span class="stat-filter-label">Active Queue</span>
            <span class="stat-filter-sub">${confirmedCnt} awaiting arrival</span>
          </div>
          <strong class="stat-filter-value">${activeQueueCnt}</strong>
        </button>
        <button type="button" class="stat-filter-card tone-info ${state.reservationFilter === 'CHECKED_IN' ? 'active' : ''}" data-res-filter="CHECKED_IN">
          <div class="stat-filter-meta">
            <span class="stat-filter-label">Checked In</span>
            <span class="stat-filter-sub">Ready at swap bay</span>
          </div>
          <strong class="stat-filter-value">${checkedInCnt}</strong>
        </button>
        <button type="button" class="stat-filter-card ${state.reservationFilter === 'COMPLETED' ? 'active' : ''}" data-res-filter="COMPLETED">
          <div class="stat-filter-meta">
            <span class="stat-filter-label">Completed</span>
            <span class="stat-filter-sub">Fulfilled swaps</span>
          </div>
          <strong class="stat-filter-value">${completedCnt}</strong>
        </button>
        <button type="button" class="stat-filter-card tone-muted ${state.reservationFilter === 'CANCELLED' ? 'active' : ''}" data-res-filter="CANCELLED">
          <div class="stat-filter-meta">
            <span class="stat-filter-label">Cancelled / Expired</span>
            <span class="stat-filter-sub">${state.reservations.length} total logged</span>
          </div>
          <strong class="stat-filter-value">${cancelledCnt}</strong>
        </button>
      </div>

      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;width:100%;justify-content:space-between;">
          <div class="filter-pills">
            ${[
              { key: 'ACTIVE', label: `Active (${activeQueueCnt})` },
              { key: 'CHECKED_IN', label: `Checked In (${checkedInCnt})` },
              { key: 'COMPLETED', label: `Completed (${completedCnt})` },
              { key: 'CANCELLED', label: `Cancelled (${cancelledCnt})` },
              { key: 'ALL', label: `All (${state.reservations.length})` },
            ]
              .map(
                (f) =>
                  `<button class="pill-tab ${state.reservationFilter === f.key ? 'active' : ''}" data-res-filter="${f.key}">${f.label}</button>`
              )
              .join('')}
          </div>
          <input
            id="res-search-input"
            class="input"
            type="search"
            placeholder="Filter driver, plate, RES ID..."
            value="${esc(state.reservationSearch)}"
            style="width:260px;height:36px;"
          />
        </div>
      </div>

      ${
        rows.length === 0
          ? resEmptyHtml
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Booking</th>
                    <th>Customer</th>
                    <th>Vehicle</th>
                    <th>Station</th>
                    <th>Scheduled</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th style="text-align:right;">Operations</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map((r) => {
                      const s = String(r.status || '').toUpperCase();
                      const canCheckIn = s === 'CONFIRMED' || s === 'PENDING';
                      const canSwap = s === 'CONFIRMED' || s === 'CHECKED_IN';
                      const canCancel = s === 'CONFIRMED' || s === 'PENDING' || s === 'CHECKED_IN';
                      return `
                        <tr>
                          <td>
                            <div class="mono" style="font-weight:700;">RES-${r.id}</div>
                            <div class="muted" style="font-size:11px;">${esc(r.notes || 'Standard slot')}</div>
                          </td>
                          <td>
                            <div style="font-weight:600;">${esc(r.customer?.full_name || 'Customer')}</div>
                            <div class="muted" style="font-size:11.5px;">${esc(r.customer?.phone || r.customer?.email || '')}</div>
                          </td>
                          <td>
                            <div>${esc(r.vehicle ? `${r.vehicle.make} ${r.vehicle.model}` : 'EV')}</div>
                            <div class="mono muted" style="font-size:11.5px;">${esc(r.vehicle?.license_plate || '—')}${
                        r.customer_current_battery ? ` • ${Math.round(r.customer_current_battery.soc)}% SOC` : ''
                      }</div>
                          </td>
                          <td>${esc(r.station_name || `Station #${r.station_id}`)}</td>
                          <td class="muted">${fmtDateTime(r.scheduled_time)}</td>
                          <td>
                            <div>${statusPill(r.payment_status || 'PENDING_PAYMENT')}</div>
                            <div class="mono muted" style="font-size:11px;margin-top:2px;">${r.price_amount > 0 ? fmtINR(r.price_amount) : 'Plan covered'}</div>
                          </td>
                          <td>${statusPill(r.status)}</td>
                          <td style="text-align:right;white-space:nowrap;">
                            ${canCheckIn ? `<button class="btn btn-outline btn-xs" data-res-checkin="${r.id}">Check In</button>` : ''}
                            ${canSwap ? `<button class="btn btn-accent btn-xs" data-res-swap="${r.id}">Complete Swap</button>` : ''}
                            ${canCancel ? `<button class="btn btn-ghost btn-xs" data-res-cancel="${r.id}">Cancel</button>` : ''}
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    </section>
  `;

  $$('[data-del-filter]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      state.deliveryFilter = btn.dataset.delFilter;
      renderSwapsView(root);
    });
  });

  $$('[data-res-filter]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      state.reservationFilter = btn.dataset.resFilter;
      renderSwapsView(root);
    });
  });

  $('#res-search-input', root)?.addEventListener('input', (e) => {
    state.reservationSearch = e.target.value;
    renderSwapsView(root);
  });

  $('#empty-clear-search', root)?.addEventListener('click', () => {
    state.reservationSearch = '';
    renderSwapsView(root);
  });

  $('#empty-walkin-btn', root)?.addEventListener('click', openWalkInModal);
  $('#empty-booking-btn', root)?.addEventListener('click', openNewBookingModal);
  bindCommonViewHandlers(root);
}

// ---------------------------------------------------------------------------
// View: Charging Bays
// ---------------------------------------------------------------------------

function renderBayCard(slot, compact = false) {
  const bat = slot.battery || null;
  const slotStatus = String(slot.status || 'EMPTY').toUpperCase();
  const isEmpty = !bat || slotStatus === 'EMPTY';
  const soc = Number(bat?.soc ?? 0);
  const isCharging = slotStatus === 'CHARGING' || bat?.status === 'CHARGING';
  const isFault = slotStatus === 'FAULT' || bat?.status === 'FAULTY';
  const telem = bat?.telemetry || null;

  return `
    <article class="bay-card status-${esc(slotStatus)}">
      <div class="bay-card-head">
        <span class="bay-slot-num">BAY #${String(slot.slot_number).padStart(2, '0')}</span>
        ${statusPill(isEmpty ? 'EMPTY' : slotStatus)}
      </div>

      ${
        isEmpty
          ? `<div style="padding:20px 0;text-align:center;">
               <div class="muted" style="font-size:13px;margin-bottom:10px;">Slot unoccupied</div>
               ${
                 compact
                   ? ''
                   : `<button class="btn btn-outline btn-sm" data-slot-dock="${slot.id}">+ Dock Battery</button>`
               }
             </div>`
          : `
            <div class="bay-uid-row">
              <button class="link-btn mono" style="font-size:13.5px;" data-open-battery="${bat.id}">
                ${esc(bat.battery_uid)}
              </button>
              <span class="bay-soc">${Math.round(soc)}%</span>
            </div>

            <div class="soc-track">
              <div class="soc-fill ${isFault ? 'danger' : isCharging ? 'charging' : ''}" style="width:${Math.max(0, Math.min(100, soc))}%"></div>
            </div>

            <div class="muted" style="font-size:11px;display:flex;justify-content:space-between;">
              <span>SOH ${Math.round(Number(bat.soh ?? 100))}% • ${esc(bat.battery_type || 'LFP')}</span>
              ${bat.eta_minutes ? `<span class="mono">~${bat.eta_minutes}m left</span>` : ''}
            </div>

            <div class="bay-metrics">
              <div><span>Volt</span><strong>${fmtNum(telem?.voltage ?? bat.nominal_voltage, 1, 'V')}</strong></div>
              <div><span>Temp</span><strong>${fmtNum(telem?.temperature, 1, '°C')}</strong></div>
              <div><span>Power</span><strong>${fmtNum(telem?.power_kw ?? 0, 1, 'kW')}</strong></div>
            </div>

            ${
              compact
                ? ''
                : `<div class="bay-actions">
                    ${
                      !isCharging && !isFault
                        ? `<button class="btn btn-outline btn-xs" data-slot-action="START_CHARGING" data-slot="${slot.id}">Charge</button>`
                        : ''
                    }
                    ${
                      isCharging
                        ? `<button class="btn btn-accent btn-xs" data-slot-action="MARK_AVAILABLE" data-slot="${slot.id}">Mark Ready</button>`
                        : ''
                    }
                    ${
                      isFault
                        ? `<button class="btn btn-accent btn-xs" data-slot-action="CLEAR_FAULT" data-slot="${slot.id}">Clear Fault</button>`
                        : `<button class="btn btn-danger btn-xs" data-slot-action="MARK_FAULT" data-slot="${slot.id}">Fault</button>`
                    }
                    <button class="btn btn-ghost btn-xs" data-slot-action="EJECT_BATTERY" data-slot="${slot.id}">Eject</button>
                  </div>`
            }
          `
      }
    </article>
  `;
}

function renderRackView(root) {
  const sid = activeRackStationId();
  const station = state.stations.find((s) => s.id === sid);
  const slots = state.rack?.slots || [];

  const availableCount = slots.filter((s) => s.status === 'AVAILABLE').length;
  const chargingCount = slots.filter((s) => s.status === 'CHARGING').length;
  const faultOrEmpty = slots.length - availableCount - chargingCount;

  root.innerHTML = `
    <div class="toolbar">
      ${
        state.lockedStationId !== null && station
          ? `<div style="font-size:14px;font-weight:700;">${esc(station.name)} — ${slots.length} Bays</div>`
          : `<div class="filter-pills">
              ${state.stations
                .map(
                  (s) => `
                  <button class="pill-tab ${s.id === sid ? 'active' : ''}" data-rack-station="${s.id}">
                    <span class="dot dot-${badgeTone(s.status)}"></span>
                    <span>${esc(s.name)}</span>
                  </button>
                `
                )
                .join('')}
            </div>`
      }

      ${
        station
          ? `<div class="seg-group">
              ${['ACTIVE', 'MAINTENANCE', 'OFFLINE']
                .map(
                  (st) => `
                  <button class="pill-tab ${station.status === st ? 'active' : ''}" data-station-status="${st}" data-station-id="${station.id}">
                    ${st.charAt(0) + st.slice(1).toLowerCase()}
                  </button>
                `
                )
                .join('')}
            </div>`
          : ''
      }
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Bays</div>
        <div class="kpi-value">${slots.length}</div>
        <div class="kpi-meta">${esc(station?.name || 'Station')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Ready to Swap</div>
        <div class="kpi-value">${availableCount}</div>
        <div class="kpi-meta">Available ≥ 80% SOC</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Charging Now</div>
        <div class="kpi-value">${chargingCount}</div>
        <div class="kpi-meta">Active rack sessions</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Fault / Empty</div>
        <div class="kpi-value">${faultOrEmpty}</div>
        <div class="kpi-meta">${slots.filter((s) => s.status === 'FAULT').length} fault • ${slots.filter((s) => s.status === 'EMPTY').length} empty</div>
      </div>
    </div>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Hardware Bay Matrix</h3>
          <p class="panel-sub">Inspect cell telemetry or trigger dock, charge, fault isolation, and eject commands</p>
        </div>
      </div>
      ${
        slots.length === 0
          ? `<div class="empty-state">No charging bays found for this station.</div>`
          : `<div class="bay-grid">${slots.map((s) => renderBayCard(s, false)).join('')}</div>`
      }
    </section>
  `;

  $$('[data-rack-station]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rackStationId = Number(btn.dataset.rackStation);
      refreshData({ render: true });
    });
  });

  $$('[data-station-status]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = Number(btn.dataset.stationId);
      const nextStatus = btn.dataset.stationStatus;
      try {
        await operatorApi.updateStationStatus(targetId, nextStatus);
        showToast(`Station marked ${nextStatus.toLowerCase()}`, 'success');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Failed to update station status', 'error');
      }
    });
  });

  $$('[data-slot-action]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!sid) return;
      const slotId = Number(btn.dataset.slot);
      const action = btn.dataset.slotAction;
      try {
        await operatorApi.slotAction(sid, slotId, { action });
        showToast(`Bay updated: ${action.replace(/_/g, ' ').toLowerCase()}`, 'success');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Bay action failed', 'error');
      }
    });
  });

  $$('[data-slot-dock]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      openDockBatteryModal(sid, Number(btn.dataset.slotDock));
    });
  });

  bindCommonViewHandlers(root);
}

// ---------------------------------------------------------------------------
// View: Batteries
// ---------------------------------------------------------------------------

function renderBatteriesView(root) {
  const total = state.batteries.length;
  const avail = state.batteries.filter((b) => b.status === 'AVAILABLE').length;
  const active = state.batteries.filter((b) => ['CHARGING', 'IN_USE'].includes(b.status)).length;
  const avgSoh = total
    ? Math.round(state.batteries.reduce((sum, b) => sum + Number(b.soh ?? 100), 0) / total)
    : 100;

  root.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Filtered Packs</div>
        <div class="kpi-value">${total}</div>
        <div class="kpi-meta">Matched in inventory</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Available</div>
        <div class="kpi-value">${avail}</div>
        <div class="kpi-meta">Ready for swap</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Charging / In Use</div>
        <div class="kpi-value">${active}</div>
        <div class="kpi-meta">Active energy cycle</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Avg Health (SOH)</div>
        <div class="kpi-value">${avgSoh}%</div>
        <div class="kpi-meta">${state.batteries.filter((b) => b.status === 'FAULTY').length} faulty pack(s)</div>
      </div>
    </div>

    <section class="panel">
      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1;">
          <input
            id="battery-search-input"
            class="input"
            type="search"
            placeholder="Search battery UID or chemistry..."
            value="${esc(state.batteryFilter.search)}"
            style="max-width:250px;height:36px;"
          />
          <select id="battery-status-select" class="select" style="max-width:170px;height:36px;">
            <option value="">All Statuses</option>
            ${['AVAILABLE', 'CHARGING', 'IN_USE', 'FAULTY', 'RETIRED']
              .map(
                (st) =>
                  `<option value="${st}" ${state.batteryFilter.status === st ? 'selected' : ''}>${st}</option>`
              )
              .join('')}
          </select>
        </div>
        <button class="btn btn-accent btn-sm" id="add-battery-btn">+ Commission Battery</button>
      </div>

      ${
        state.batteries.length === 0
          ? `<div class="empty-state">No batteries match the current filters.</div>`
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Battery UID</th>
                    <th>Spec / Model</th>
                    <th>SOC</th>
                    <th>SOH</th>
                    <th>Cycles</th>
                    <th>Location</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.batteries
                    .map((b) => {
                      const loc =
                        b.location?.type === 'STATION_SLOT'
                          ? `${b.location.station_name || `Station #${b.location.station_id}`} • Bay #${b.location.slot_number}`
                          : 'In Vehicle / Transit';
                      return `
                        <tr class="clickable-row" data-open-battery="${b.id}">
                          <td class="mono" style="font-weight:700;">${esc(b.battery_uid)}</td>
                          <td>
                            <div style="font-weight:600;">${esc(b.model_name || 'LithionPro')}</div>
                            <div class="muted" style="font-size:11.5px;">${esc(b.battery_type)}</div>
                          </td>
                          <td class="mono" style="font-weight:700;">${Math.round(Number(b.soc ?? 0))}%</td>
                          <td class="mono">${Math.round(Number(b.soh ?? 100))}%</td>
                          <td class="mono">${b.charge_cycles ?? 0}</td>
                          <td class="muted">${esc(loc)}</td>
                          <td>${statusPill(b.status)}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    </section>
  `;

  $('#battery-search-input', root)?.addEventListener('input', (e) => {
    state.batteryFilter.search = e.target.value;
    refreshData({ render: true });
  });

  $('#battery-status-select', root)?.addEventListener('change', (e) => {
    state.batteryFilter.status = e.target.value;
    refreshData({ render: true });
  });

  $('#add-battery-btn', root)?.addEventListener('click', openCommissionBatteryModal);
  bindCommonViewHandlers(root);
}

async function openBatteryPassportDrawer(batteryId) {
  if (!batteryId) return;
  state.selectedBatteryId = batteryId;
  openDrawer('Battery Passport', '<div class="empty-state">Loading telemetry passport...</div>');
  try {
    const detail = await operatorApi.batteryDetail(batteryId);
    const p = detail.passport || {};
    const telemetry = detail.telemetry || [];
    const alerts = detail.alerts || [];
    const latest = telemetry[telemetry.length - 1] || null;

    openDrawer(
      p.battery_uid || `Battery #${batteryId}`,
      `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div>
            <div style="font-weight:700;font-size:14px;">${esc(p.manufacturer || 'LithionPower')} • ${esc(p.model_name || 'Pack')}</div>
            <div class="muted" style="font-size:12px;">${esc(p.battery_type || 'LFP_48V_30AH')} • ${
              p.station_name ? `${esc(p.station_name)} (Bay #${p.slot_number})` : 'In Vehicle / Transit'
            }</div>
          </div>
          ${statusPill(p.status)}
        </div>

        <div class="kv-grid">
          <div class="kv-box">
            <span>State of Charge</span>
            <strong class="mono">${Math.round(Number(p.soc ?? 0))}%</strong>
          </div>
          <div class="kv-box">
            <span>Health (SOH)</span>
            <strong class="mono">${Math.round(Number(p.soh ?? 100))}%</strong>
          </div>
          <div class="kv-box">
            <span>Pack Voltage</span>
            <strong class="mono">${fmtNum(latest?.voltage ?? p.nominal_voltage, 1, 'V')}</strong>
          </div>
          <div class="kv-box">
            <span>Temperature / Cycles</span>
            <strong class="mono">${fmtNum(latest?.temperature, 1, '°C')} • ${p.charge_cycles ?? 0} cyc</strong>
          </div>
        </div>

        <div class="panel" style="padding:14px;">
          <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">TELEMETRY HISTORY</div>
          <div id="drawer-telemetry-chart"></div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${
            p.status !== 'RETIRED'
              ? `<button class="btn btn-danger btn-sm" id="drawer-retire-btn">Retire Pack</button>`
              : `<button class="btn btn-accent btn-sm" id="drawer-activate-btn">Restore Available</button>`
          }
          <button class="btn btn-outline btn-sm" id="drawer-fault-btn">Inject Over-Temp Fault</button>
        </div>

        <div>
          <div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">SAFETY ALERTS (${alerts.length})</div>
          ${
            alerts.length === 0
              ? `<div class="muted" style="font-size:13px;">No safety alerts recorded for this pack.</div>`
              : alerts
                  .slice(0, 5)
                  .map(
                    (a) => `
                    <div class="alert-row ${esc(a.severity)}" style="margin-bottom:8px;">
                      <div>
                        <div style="font-size:12.5px;font-weight:700;">${esc(a.alert_type)} ${a.is_resolved ? '(Resolved)' : ''}</div>
                        <div class="muted" style="font-size:12px;">${esc(a.message)}</div>
                      </div>
                      <span class="muted" style="font-size:11px;">${fmtAgo(a.created_at)}</span>
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      `
    );

    const chartHost = $('#drawer-telemetry-chart');
    if (chartHost) {
      chartHost.innerHTML = renderTelemetryChart(telemetry);
    }

    $('#drawer-retire-btn')?.addEventListener('click', async () => {
      try {
        await operatorApi.updateBatteryStatus(p.id, 'RETIRED');
        showToast('Battery retired', 'success');
        openBatteryPassportDrawer(p.id);
        refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Status update failed', 'error');
      }
    });

    $('#drawer-activate-btn')?.addEventListener('click', async () => {
      try {
        await operatorApi.updateBatteryStatus(p.id, 'AVAILABLE');
        showToast('Battery restored to AVAILABLE', 'success');
        openBatteryPassportDrawer(p.id);
        refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Status update failed', 'error');
      }
    });

    $('#drawer-fault-btn')?.addEventListener('click', async () => {
      try {
        await operatorApi.injectFault({
          battery_uid: p.battery_uid,
          fault_type: 'OVER_TEMPERATURE',
          value: 68.5,
        });
        showToast('Over-temperature fault injected', 'warning');
        openBatteryPassportDrawer(p.id);
        refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Fault injection failed', 'error');
      }
    });
  } catch (err) {
    openDrawer('Battery Passport', `<div class="empty-state">${esc(err.message || 'Unable to load battery detail')}</div>`);
  }
}

// ---------------------------------------------------------------------------
// View: Safety Alerts
// ---------------------------------------------------------------------------

function renderSafetyView(root) {
  const activeCount = state.alerts.filter((a) => !a.is_resolved).length;
  const uidOptions = state.batteries
    .map((b) => `<option value="${esc(b.battery_uid)}">${esc(b.battery_uid)} (${esc(b.status)})</option>`)
    .join('');

  root.innerHTML = `
    <div class="safety-split">
      <section class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">BMS Safety Alerts (${activeCount} active)</h3>
            <p class="panel-sub">Automated thermal, voltage, current, and SOH safety triggers</p>
          </div>
          <div class="seg-group">
            <button class="pill-tab ${state.alertsActiveOnly ? 'active' : ''}" id="alerts-active-btn">Active Only</button>
            <button class="pill-tab ${!state.alertsActiveOnly ? 'active' : ''}" id="alerts-all-btn">All History</button>
          </div>
        </div>

        ${
          state.alerts.length === 0
            ? `<div class="empty-state">No safety alerts in this filter.</div>`
            : `<div style="display:flex;flex-direction:column;gap:10px;">
                ${state.alerts
                  .map(
                    (a) => `
                    <div class="alert-row ${a.is_resolved ? '' : esc(a.severity)}">
                      <div style="min-width:0;">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                          ${statusPill(a.is_resolved ? 'RESOLVED' : a.severity)}
                          <span style="font-weight:700;font-size:13px;">${esc(a.alert_type)}</span>
                          ${
                            a.battery_uid
                              ? `<button class="link-btn mono" style="font-size:12px;" data-open-battery="${a.battery_id || ''}">${esc(a.battery_uid)}</button>`
                              : ''
                          }
                        </div>
                        <div style="font-size:12.5px;margin-top:5px;">${esc(a.message)}</div>
                        <div class="muted" style="font-size:11.5px;margin-top:4px;">
                          ${a.station_name ? `${esc(a.station_name)} • Bay #${a.slot_number} • ` : ''}${fmtDateTime(a.created_at)}
                        </div>
                      </div>
                      ${
                        a.is_resolved
                          ? `<span class="muted" style="font-size:12px;font-weight:600;">Resolved</span>`
                          : `<button class="btn btn-outline btn-xs" data-resolve-alert="${a.id}">Resolve</button>`
                      }
                    </div>
                  `
                  )
                  .join('')}
              </div>`
        }
      </section>

      <section class="panel">
        <div class="panel-header" style="margin-bottom:6px;">
          <div>
            <h3 class="panel-title">Layer-5 Fault Simulator</h3>
            <p class="panel-sub">Inject a BMS threshold anomaly for live safety cutoff testing</p>
          </div>
        </div>
        <form id="fault-sim-form" style="display:flex;flex-direction:column;gap:12px;">
          <label class="form-field">
            <span>Battery UID</span>
            ${
              state.batteries.length > 0
                ? `<select class="select mono" id="fault-uid" required>${uidOptions}</select>`
                : `<input class="input mono" id="fault-uid" required placeholder="BAT-001" value="BAT-001" />`
            }
          </label>
          <label class="form-field">
            <span>Fault Type</span>
            <select class="select" id="fault-type">
              <option value="OVER_TEMPERATURE">OVER_TEMPERATURE (°C > 60)</option>
              <option value="OVER_VOLTAGE">OVER_VOLTAGE (V > 55)</option>
              <option value="UNDER_VOLTAGE">UNDER_VOLTAGE (V < 40)</option>
              <option value="OVER_CURRENT">OVER_CURRENT (A > 40)</option>
            </select>
          </label>
          <label class="form-field">
            <span>Simulated Sensor Value</span>
            <input class="input mono" id="fault-value" type="number" step="0.1" value="68.5" required />
          </label>
          <button type="submit" class="btn btn-danger">Inject BMS Fault</button>
        </form>
      </section>
    </div>
  `;

  $('#alerts-active-btn', root)?.addEventListener('click', () => {
    state.alertsActiveOnly = true;
    refreshData({ render: true });
  });
  $('#alerts-all-btn', root)?.addEventListener('click', () => {
    state.alertsActiveOnly = false;
    refreshData({ render: true });
  });

  $('#fault-type', root)?.addEventListener('change', (e) => {
    const defaults = {
      OVER_TEMPERATURE: 68.5,
      OVER_VOLTAGE: 56.4,
      UNDER_VOLTAGE: 37.5,
      OVER_CURRENT: 44.0,
    };
    const inp = $('#fault-value', root);
    if (inp && defaults[e.target.value] !== undefined) {
      inp.value = String(defaults[e.target.value]);
    }
  });

  $('#fault-sim-form', root)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await operatorApi.injectFault({
        battery_uid: $('#fault-uid', root).value.trim(),
        fault_type: $('#fault-type', root).value,
        value: Number($('#fault-value', root).value),
      });
      showToast('BMS fault injected and safety interlock triggered', 'warning');
      await refreshData({ render: true });
    } catch (err) {
      showToast(err.message || 'Fault injection failed', 'error');
    }
  });

  bindCommonViewHandlers(root);
}

// ---------------------------------------------------------------------------
// View: History / Ledger
// ---------------------------------------------------------------------------

function renderLedgerView(root) {
  let tableHtml = '';

  if (state.ledgerTab === 'swaps') {
    tableHtml =
      state.swaps.length === 0
        ? `<div class="empty-state">No swaps completed yet.</div>`
        : `<table>
            <thead>
              <tr>
                <th>Swap</th>
                <th>Customer</th>
                <th>Station</th>
                <th>Returned → Issued</th>
                <th>Duration</th>
                <th>Charge</th>
                <th>Completed</th>
              </tr>
            </thead>
            <tbody>
              ${state.swaps
                .map(
                  (s) => `
                  <tr>
                    <td class="mono" style="font-weight:700;">SWP-${s.id}</td>
                    <td>${esc(s.customer_name || 'Customer')}</td>
                    <td>${esc(s.station_name || `Station #${s.station_id}`)}</td>
                    <td class="mono muted" style="font-size:12px;">${esc(s.battery_returned_uid || '—')} → ${esc(s.battery_given_uid || '—')} (${Math.round(Number(s.battery_given_soc ?? 100))}%)</td>
                    <td class="mono">${s.duration_seconds ? `${s.duration_seconds}s` : '—'}</td>
                    <td class="mono">${s.amount_charged > 0 ? fmtINR(s.amount_charged) : 'Plan'}</td>
                    <td class="muted">${fmtDateTime(s.swap_completed_at)}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>`;
  } else if (state.ledgerTab === 'charging') {
    tableHtml =
      state.chargingSessions.length === 0
        ? `<div class="empty-state">No charging sessions recorded yet.</div>`
        : `<table>
            <thead>
              <tr>
                <th>Session</th>
                <th>Battery</th>
                <th>Station &amp; Bay</th>
                <th>SOC Progress</th>
                <th>Energy</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${state.chargingSessions
                .map(
                  (c) => `
                  <tr>
                    <td class="mono" style="font-weight:700;">CHG-${c.id}</td>
                    <td class="mono">${esc(c.battery_uid || `Pack #${c.battery_id}`)}</td>
                    <td>${esc(c.station_name || `Station #${c.station_id}`)} • Bay #${esc(c.slot_number || '—')}</td>
                    <td class="mono">${Math.round(c.soc_start ?? 0)}% → ${Math.round(c.soc_end ?? c.current_soc ?? 0)}%</td>
                    <td class="mono">${fmtNum(c.energy_delivered_kwh ?? 0, 2, ' kWh')}</td>
                    <td>${statusPill(c.is_completed ? 'COMPLETED' : 'CHARGING')}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>`;
  } else {
    tableHtml =
      state.transactions.length === 0
        ? `<div class="empty-state">No billing transactions recorded yet.</div>`
        : `<table>
            <thead>
              <tr>
                <th>Txn ID</th>
                <th>Customer</th>
                <th>Type</th>
                <th>Description</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              ${state.transactions
                .map(
                  (t) => `
                  <tr>
                    <td class="mono" style="font-weight:700;">TXN-${t.id}</td>
                    <td>${esc(t.customer_name || 'Customer')}</td>
                    <td class="muted">${esc(t.transaction_type)}</td>
                    <td class="muted" style="font-size:12px;">${esc(t.description)}</td>
                    <td class="mono" style="font-weight:700;">${fmtINR(t.amount_inr)}</td>
                    <td>${statusPill(t.status)}</td>
                    <td class="muted">${fmtDateTime(t.created_at)}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>`;
  }

  root.innerHTML = `
    <section class="panel">
      <div class="toolbar">
        <div class="filter-pills">
          <button class="pill-tab ${state.ledgerTab === 'swaps' ? 'active' : ''}" data-ledger-tab="swaps">Completed Swaps (${state.swaps.length})</button>
          <button class="pill-tab ${state.ledgerTab === 'charging' ? 'active' : ''}" data-ledger-tab="charging">Charging Sessions (${state.chargingSessions.length})</button>
          <button class="pill-tab ${state.ledgerTab === 'transactions' ? 'active' : ''}" data-ledger-tab="transactions">Transactions (${state.transactions.length})</button>
        </div>
      </div>
      <div class="table-wrap">${tableHtml}</div>
    </section>
  `;

  $$('[data-ledger-tab]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ledgerTab = btn.dataset.ledgerTab;
      renderLedgerView(root);
    });
  });
}

// ---------------------------------------------------------------------------
// Common Handlers & Action Modals
// ---------------------------------------------------------------------------

function bindCommonViewHandlers(root) {
  $$('[data-station-status]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = Number(btn.dataset.stationId);
      const nextStatus = btn.dataset.stationStatus;
      try {
        await operatorApi.updateStationStatus(targetId, nextStatus);
        showToast(`Station marked ${nextStatus.toLowerCase()}`, 'success');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Failed to update station status', 'error');
      }
    });
  });

  $$('[data-nav]', root).forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.nav));
  });

  $$('[data-select-station]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.selectStation;
      state.selectedStationId =
        String(state.selectedStationId) === String(target) && target !== 'all' ? 'all' : target;
      if (state.selectedStationId !== 'all') {
        state.rackStationId = Number(state.selectedStationId);
      }
      renderStationSelector();
      refreshData({ render: true });
    });
  });

  $$('[data-open-battery]', root).forEach((el) => {
    el.addEventListener('click', () => {
      const id = Number(el.dataset.openBattery);
      if (id) openBatteryPassportDrawer(id);
    });
  });

  $$('[data-resolve-alert]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await operatorApi.resolveAlert(Number(btn.dataset.resolveAlert));
        showToast('Safety alert resolved', 'success');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Failed to resolve alert', 'error');
      }
    });
  });

  $$('[data-sr-action]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const status = btn.dataset.srAction;
      try {
        await operatorApi.updateServiceRequestStatus(id, status);
        showToast(`Rescue dispatch marked ${status.toLowerCase()}`, 'success');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Dispatch update failed', 'error');
      }
    });
  });

  $$('[data-res-checkin]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await operatorApi.checkInReservation(Number(btn.dataset.resCheckin));
        showToast('Customer checked in at bay', 'success');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Check-in failed', 'error');
      }
    });
  });

  $$('[data-res-cancel]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await operatorApi.cancelReservation(Number(btn.dataset.resCancel), 'Cancelled by operator');
        showToast('Reservation cancelled', 'info');
        await refreshData({ render: true });
      } catch (err) {
        showToast(err.message || 'Cancel failed', 'error');
      }
    });
  });

  $$('[data-res-swap]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.resSwap);
      const res = state.reservations.find((r) => r.id === id);
      if (res) openCompleteSwapModal(res);
    });
  });
}

function renderCustomerVehicleOptions(customerId) {
  const customer = state.customers.find((c) => Number(c.id) === Number(customerId));
  const vehicles = customer?.vehicles || [];
  if (vehicles.length === 0) {
    return { html: '<option value="">No registered EV for this customer</option>', hasVehicle: false };
  }
  return {
    html: vehicles
      .map(
        (v) =>
          `<option value="${v.id}">${esc(v.make)} ${esc(v.model)} (${esc(v.license_plate)} • ${esc(v.battery_type)})</option>`
      )
      .join(''),
    hasVehicle: true,
  };
}

async function openCompleteSwapModal(res) {
  let rack = state.rack;
  try {
    rack = await operatorApi.stationRack(res.station_id);
  } catch {
    // use cached rack
  }
  const slots = rack?.slots || [];
  const vehicleType = res.vehicle?.battery_type;
  const readySlots = slots
    .filter((s) => s.status === 'AVAILABLE' && s.battery)
    .sort((a, b) => {
      const aCompat = vehicleType && a.battery.battery_type === vehicleType ? 1 : 0;
      const bCompat = vehicleType && b.battery.battery_type === vehicleType ? 1 : 0;
      if (aCompat !== bCompat) return bCompat - aCompat;
      return Number(b.battery.soc || 0) - Number(a.battery.soc || 0);
    });
  const emptySlots = slots.filter((s) => s.status === 'EMPTY');
  const currentUid = res.customer_current_battery?.battery_uid || '';

  openModal(
    `Complete Swap — RES-${res.id}`,
    `
      <form id="complete-swap-form" style="display:flex;flex-direction:column;gap:12px;">
        <div class="kv-box">
          <span>Driver &amp; Station</span>
          <strong>${esc(res.customer?.full_name || 'Customer')} • ${esc(res.station_name || '')}</strong>
        </div>

        <label class="form-field">
          <span>Issue Charged Battery From Bay</span>
          <select class="select" id="swap-outgoing-slot" required>
            ${
              readySlots.length === 0
                ? '<option value="">No AVAILABLE batteries in rack</option>'
                : readySlots
                    .map(
                      (s) =>
                        `<option value="${s.id}">Bay #${s.slot_number} (${esc(s.battery.battery_uid)} • ${Math.round(s.battery.soc)}% SOC)</option>`
                    )
                    .join('')
            }
          </select>
        </label>

        <label class="form-field">
          <span>Returned Battery UID (optional)</span>
          <input class="input mono" id="swap-returned-uid" placeholder="Auto-detect or enter UID" value="${esc(currentUid)}" />
        </label>

        <label class="form-field">
          <span>Returned Battery SOC (%)</span>
          <input class="input mono" id="swap-returned-soc" type="number" min="0" max="100" value="${Math.round(Number(res.customer_current_battery?.soc ?? 20))}" required />
        </label>

        <label class="form-field">
          <span>Return Slot</span>
          <select class="select" id="swap-return-slot">
            <option value="">Reuse outgoing bay</option>
            ${emptySlots.map((s) => `<option value="${s.id}">Bay #${s.slot_number}</option>`).join('')}
          </select>
        </label>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn-outline" id="swap-cancel-modal">Cancel</button>
          <button type="submit" class="btn btn-accent" ${readySlots.length === 0 ? 'disabled' : ''}>Confirm Swap</button>
        </div>
      </form>
    `,
    (body) => {
      $('#swap-cancel-modal', body)?.addEventListener('click', closeModal);
      $('#complete-swap-form', body)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const retSlot = $('#swap-return-slot', body).value;
          const retUid = $('#swap-returned-uid', body).value.trim();
          await operatorApi.completeSwap(res.id, {
            outgoing_slot_id: Number($('#swap-outgoing-slot', body).value),
            returned_battery_uid: retUid || null,
            returned_battery_soc: Number($('#swap-returned-soc', body).value),
            return_slot_id: retSlot ? Number(retSlot) : null,
          });
          closeModal();
          showToast('Battery swap completed successfully', 'success');
          await refreshData({ render: true });
        } catch (err) {
          showToast(err.message || 'Swap failed', 'error');
        }
      });
    }
  );
}

async function openWalkInModal() {
  if (state.customers.length === 0) {
    state.customers = await operatorApi.customers('').catch(() => []);
  }
  const defaultSid = activeRackStationId() || state.stations[0]?.id || '';
  const defaultCust = state.customers[0];
  const vehInit = renderCustomerVehicleOptions(defaultCust?.id);

  openModal(
    'Walk-In Swap',
    `
      <form id="walkin-form" style="display:flex;flex-direction:column;gap:12px;">
        <label class="form-field">
          <span>Station</span>
          <select class="select" id="walkin-station" required>
            ${state.stations
              .map((s) => `<option value="${s.id}" ${s.id === defaultSid ? 'selected' : ''}>${esc(s.name)}</option>`)
              .join('')}
          </select>
        </label>

        <label class="form-field">
          <span>Customer</span>
          <select class="select" id="walkin-customer" required>
            ${state.customers
              .map((c) => `<option value="${c.id}">${esc(c.full_name)} (${esc(c.email)})</option>`)
              .join('')}
          </select>
        </label>

        <label class="form-field">
          <span>Vehicle</span>
          <select class="select" id="walkin-vehicle" required>${vehInit.html}</select>
        </label>

        <label class="form-field">
          <span>Returned Battery SOC (%)</span>
          <input class="input mono" id="walkin-soc" type="number" min="0" max="100" value="18" required />
        </label>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn-outline" id="walkin-cancel">Cancel</button>
          <button type="submit" class="btn btn-accent" id="walkin-submit" ${!vehInit.hasVehicle ? 'disabled' : ''}>Execute Swap</button>
        </div>
      </form>
    `,
    (body) => {
      $('#walkin-cancel', body)?.addEventListener('click', closeModal);
      $('#walkin-customer', body)?.addEventListener('change', (e) => {
        const res = renderCustomerVehicleOptions(e.target.value);
        $('#walkin-vehicle', body).innerHTML = res.html;
        $('#walkin-submit', body).disabled = !res.hasVehicle;
      });
      $('#walkin-form', body)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await operatorApi.walkInSwap({
            station_id: Number($('#walkin-station', body).value),
            customer_id: Number($('#walkin-customer', body).value),
            vehicle_id: Number($('#walkin-vehicle', body).value),
            returned_battery_soc: Number($('#walkin-soc', body).value),
          });
          closeModal();
          showToast('Walk-in swap completed', 'success');
          await refreshData({ render: true });
        } catch (err) {
          showToast(err.message || 'Walk-in swap failed', 'error');
        }
      });
    }
  );
}

async function openNewBookingModal() {
  if (state.customers.length === 0) {
    state.customers = await operatorApi.customers('').catch(() => []);
  }
  const defaultSid = activeRackStationId() || state.stations[0]?.id || '';
  const defaultCust = state.customers[0];
  const vehInit = renderCustomerVehicleOptions(defaultCust?.id);

  openModal(
    'New Operator Booking',
    `
      <form id="new-booking-form" style="display:flex;flex-direction:column;gap:12px;">
        <label class="form-field">
          <span>Station</span>
          <select class="select" id="book-station" required>
            ${state.stations
              .map((s) => `<option value="${s.id}" ${s.id === defaultSid ? 'selected' : ''}>${esc(s.name)}</option>`)
              .join('')}
          </select>
        </label>

        <label class="form-field">
          <span>Customer</span>
          <select class="select" id="book-customer" required>
            ${state.customers
              .map((c) => `<option value="${c.id}">${esc(c.full_name)} (${esc(c.email)})</option>`)
              .join('')}
          </select>
        </label>

        <label class="form-field">
          <span>Vehicle</span>
          <select class="select" id="book-vehicle" required>${vehInit.html}</select>
        </label>

        <label class="form-field">
          <span>Arrival In (minutes)</span>
          <input class="input mono" id="book-offset" type="number" min="0" max="1440" value="15" required />
        </label>

        <label class="form-field">
          <span>Notes</span>
          <input class="input" id="book-notes" placeholder="Operator reservation" />
        </label>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn-outline" id="book-cancel">Cancel</button>
          <button type="submit" class="btn btn-accent" id="book-submit" ${!vehInit.hasVehicle ? 'disabled' : ''}>Create Booking</button>
        </div>
      </form>
    `,
    (body) => {
      $('#book-cancel', body)?.addEventListener('click', closeModal);
      $('#book-customer', body)?.addEventListener('change', (e) => {
        const res = renderCustomerVehicleOptions(e.target.value);
        $('#book-vehicle', body).innerHTML = res.html;
        $('#book-submit', body).disabled = !res.hasVehicle;
      });
      $('#new-booking-form', body)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await operatorApi.createReservation({
            station_id: Number($('#book-station', body).value),
            customer_id: Number($('#book-customer', body).value),
            vehicle_id: Number($('#book-vehicle', body).value),
            scheduled_offset_minutes: Number($('#book-offset', body).value),
            notes: $('#book-notes', body).value.trim() || 'Operator reservation',
          });
          closeModal();
          showToast('Booking created', 'success');
          await refreshData({ render: true });
        } catch (err) {
          showToast(err.message || 'Booking failed', 'error');
        }
      });
    }
  );
}

function openCommissionBatteryModal() {
  const defaultSid = activeRackStationId() || state.stations[0]?.id || '';
  openModal(
    'Commission New Battery Pack',
    `
      <form id="commission-form" style="display:flex;flex-direction:column;gap:12px;">
        <label class="form-field">
          <span>Battery UID</span>
          <input class="input mono" id="comm-uid" placeholder="BAT-SNP-101" required />
        </label>
        <label class="form-field">
          <span>Chemistry / Spec</span>
          <input class="input" id="comm-type" value="LFP_48V_30AH" required />
        </label>
        <label class="form-field">
          <span>Initial SOC (%)</span>
          <input class="input mono" id="comm-soc" type="number" min="0" max="100" value="98" required />
        </label>
        <label class="form-field">
          <span>Assign Station (auto-docks into empty bay)</span>
          <select class="select" id="comm-station">
            <option value="">Unassigned (Depot)</option>
            ${state.stations
              .map((s) => `<option value="${s.id}" ${s.id === defaultSid ? 'selected' : ''}>${esc(s.name)}</option>`)
              .join('')}
          </select>
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn-outline" id="comm-cancel">Cancel</button>
          <button type="submit" class="btn btn-accent">Commission Pack</button>
        </div>
      </form>
    `,
    (body) => {
      $('#comm-cancel', body)?.addEventListener('click', closeModal);
      $('#commission-form', body)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const stVal = $('#comm-station', body).value;
          await operatorApi.commissionBattery({
            battery_uid: $('#comm-uid', body).value.trim(),
            battery_type: $('#comm-type', body).value.trim(),
            soc: Number($('#comm-soc', body).value),
            station_id: stVal ? Number(stVal) : null,
          });
          closeModal();
          showToast('Battery commissioned', 'success');
          await refreshData({ render: true });
        } catch (err) {
          showToast(err.message || 'Commissioning failed', 'error');
        }
      });
    }
  );
}

function openDockBatteryModal(stationId, slotId) {
  openModal(
    `Dock Battery Into Bay #${slotId}`,
    `
      <form id="dock-form" style="display:flex;flex-direction:column;gap:12px;">
        <label class="form-field">
          <span>Battery UID</span>
          <input class="input mono" id="dock-uid" placeholder="BAT-001" required />
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
          <button type="button" class="btn btn-outline" id="dock-cancel">Cancel</button>
          <button type="submit" class="btn btn-accent">Dock Battery</button>
        </div>
      </form>
    `,
    (body) => {
      $('#dock-cancel', body)?.addEventListener('click', closeModal);
      $('#dock-form', body)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await operatorApi.slotAction(stationId, slotId, {
            action: 'DOCK_BATTERY',
            battery_uid: $('#dock-uid', body).value.trim(),
          });
          closeModal();
          showToast('Battery docked in slot', 'success');
          await refreshData({ render: true });
        } catch (err) {
          showToast(err.message || 'Dock failed', 'error');
        }
      });
    }
  );
}

// ---------------------------------------------------------------------------
// WebSocket, Polling & Auto Sim
// ---------------------------------------------------------------------------

function startLiveSync() {
  stopLiveSync();

  state.wsClient = connectOperatorWebSocket({
    onEvent: () => {
      refreshData({ render: true });
    },
    onStatusChange: (connected) => {
      const dot = $('#ws-dot');
      const label = $('#ws-label');
      if (dot) dot.classList.toggle('offline', !connected);
      if (label) label.textContent = connected ? 'Live Sync' : 'Reconnecting';
    },
  });

  state.pollTimer = setInterval(() => {
    refreshData({ render: true });
  }, 8000);
}

function stopLiveSync() {
  if (state.wsClient) {
    state.wsClient.close();
    state.wsClient = null;
  }
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
  if (state.autoTickTimer) {
    clearInterval(state.autoTickTimer);
    state.autoTickTimer = null;
  }
  state.autoTick = false;
  $('#auto-tick-dot')?.classList.remove('active');
}

function toggleAutoTick() {
  state.autoTick = !state.autoTick;
  $('#auto-tick-dot')?.classList.toggle('active', state.autoTick);
  if (state.autoTickTimer) {
    clearInterval(state.autoTickTimer);
    state.autoTickTimer = null;
  }
  if (state.autoTick) {
    showToast('Auto simulation active (4s)', 'info');
    state.autoTickTimer = setInterval(async () => {
      try {
        await operatorApi.simTick();
        await refreshData({ render: true });
      } catch {
        // ignore transient tick errors
      }
    }, 4000);
  } else {
    showToast('Auto simulation paused', 'info');
  }
}

// ---------------------------------------------------------------------------
// Auth & Bootstrap
// ---------------------------------------------------------------------------

async function loadLoginStations() {
  const sel = $('#login-station');
  const preview = $('#station-op-preview');
  if (!sel) return;
  try {
    const list = await authApi.stationOperators();
    state.loginStations = Array.isArray(list) ? list : [];
    if (state.loginStations.length === 0) {
      sel.innerHTML = '<option value="">No stations configured</option>';
      return;
    }
    sel.innerHTML = state.loginStations
      .map(
        (s) =>
          `<option value="${s.id}">${esc(s.name)} — ${esc(s.city)}</option>`
      )
      .join('');
    updateStationPreview(sel.value);
  } catch {
    sel.innerHTML = '<option value="">Unable to load stations</option>';
    if (preview) preview.textContent = 'Check that backend server is running on port 8000';
  }
}

function updateStationPreview(stationId) {
  const preview = $('#station-op-preview');
  if (!preview) return;
  const st = state.loginStations.find((s) => String(s.id) === String(stationId));
  if (!st) {
    preview.textContent = 'Select a station to verify assigned operator';
    return;
  }
  preview.innerHTML = `Assigned Operator: <strong>${esc(st.operator_name)}</strong> • ${esc(st.city)} (${st.total_slots} bays)`;
}

function setLoginMode(mode) {
  state.loginMode = mode === 'EMAIL' ? 'EMAIL' : 'STATION';
  const stationGrp = $('#station-login-group');
  const emailGrp = $('#email-login-group');
  const toggleBtn = $('#toggle-login-mode-btn');
  const stationSel = $('#login-station');
  const emailInput = $('#login-email');
  const submitBtn = $('#login-submit');

  if (state.loginMode === 'STATION') {
    stationGrp?.classList.remove('hidden');
    emailGrp?.classList.add('hidden');
    if (stationSel) stationSel.required = true;
    if (emailInput) emailInput.required = false;
    if (submitBtn) submitBtn.textContent = 'Sign In to Station';
    if (toggleBtn) toggleBtn.textContent = 'Use master email login instead';
  } else {
    stationGrp?.classList.add('hidden');
    emailGrp?.classList.remove('hidden');
    if (stationSel) stationSel.required = false;
    if (emailInput) emailInput.required = true;
    if (submitBtn) submitBtn.textContent = 'Sign In with Email';
    if (toggleBtn) toggleBtn.textContent = 'Back to individual station login';
  }
}

function enterApp(user, stationOverride = null) {
  const role = String(user?.role || '').toUpperCase();
  if (role !== 'OPERATOR' && role !== 'ADMIN') {
    clearTokens();
    exitApp('Operator or Admin account required to access this console.');
    return;
  }

  state.user = user;
  const assignedId = stationOverride?.id ?? user.assigned_station_id ?? null;
  state.lockedStationId = assignedId ? Number(assignedId) : null;
  state.lockedStation = stationOverride || (assignedId
    ? {
        id: Number(assignedId),
        name: user.assigned_station_name || `Station #${assignedId}`,
        city: user.assigned_station_city || 'Sonitpur',
      }
    : null);

  if (state.lockedStationId !== null) {
    state.selectedStationId = String(state.lockedStationId);
    state.rackStationId = state.lockedStationId;
  }

  $('#login-screen')?.classList.add('hidden');
  $('#app-shell')?.classList.remove('hidden');

  const name = user.full_name || user.name || user.email || 'Operator';
  if ($('#op-name')) $('#op-name').textContent = name;
  if ($('#op-role')) $('#op-role').textContent = state.lockedStation ? 'STATION OPERATOR' : (role || 'OPERATOR');
  if ($('#op-avatar')) $('#op-avatar').textContent = name.charAt(0).toUpperCase();

  const stationSelect = $('#station-select');
  const lockedBadge = $('#locked-station-badge');
  const lockedName = $('#locked-station-name');
  const sidebarSub = $('#sidebar-station-label');

  if (state.lockedStation) {
    stationSelect?.classList.add('hidden');
    lockedBadge?.classList.remove('hidden');
    if (lockedName) lockedName.textContent = state.lockedStation.name;
    if (sidebarSub) sidebarSub.textContent = `${state.lockedStation.name}`;
  } else {
    stationSelect?.classList.remove('hidden');
    lockedBadge?.classList.add('hidden');
    if (sidebarSub) sidebarSub.textContent = 'Sonitpur District';
  }

  loadInitialReferenceData().then(() => {
    switchView(state.view);
    startLiveSync();
  });
}

function exitApp(errorMsg = '') {
  stopLiveSync();
  state.user = null;
  state.lockedStationId = null;
  state.lockedStation = null;
  state.selectedStationId = 'all';
  clearTokens();
  $('#app-shell')?.classList.add('hidden');
  $('#login-screen')?.classList.remove('hidden');
  loadLoginStations();
  const errBox = $('#login-error');
  if (errBox) {
    if (errorMsg) {
      errBox.textContent = errorMsg;
      errBox.classList.remove('hidden');
    } else {
      errBox.classList.add('hidden');
    }
  }
}

function bindGlobalControls() {
  $$('#sidebar-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view) switchView(btn.dataset.view);
    });
  });

  $('#station-select')?.addEventListener('change', (e) => {
    state.selectedStationId = e.target.value;
    if (state.selectedStationId !== 'all') {
      state.rackStationId = Number(state.selectedStationId);
    }
    refreshData({ render: true });
  });

  $('#auto-tick-btn')?.addEventListener('click', toggleAutoTick);

  $('#sim-tick-btn')?.addEventListener('click', async () => {
    try {
      await operatorApi.simTick();
      showToast('BMS telemetry tick completed', 'success');
      await refreshData({ render: true });
    } catch (err) {
      showToast(err.message || 'Tick failed', 'error');
    }
  });

  $('#walkin-open-btn')?.addEventListener('click', openWalkInModal);
  $('#new-booking-btn')?.addEventListener('click', openNewBookingModal);
  $('#logout-btn')?.addEventListener('click', async () => {
    await authApi.logout();
    exitApp();
  });

  $('#mobile-menu-btn')?.addEventListener('click', () => {
    $('#sidebar')?.classList.toggle('open');
    $('#sidebar-overlay')?.classList.toggle('hidden');
  });
  $('#sidebar-overlay')?.addEventListener('click', closeMobileSidebar);

  $('#modal-close-btn')?.addEventListener('click', closeModal);
  $('#modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });

  $('#drawer-close-btn')?.addEventListener('click', closeDrawer);
  $('#drawer-backdrop')?.addEventListener('click', closeDrawer);

  $('#login-station')?.addEventListener('change', (e) => {
    updateStationPreview(e.target.value);
  });

  $('#toggle-login-mode-btn')?.addEventListener('click', () => {
    setLoginMode(state.loginMode === 'STATION' ? 'EMAIL' : 'STATION');
  });

  $('#fill-demo-btn')?.addEventListener('click', () => {
    if ($('#login-email')) $('#login-email').value = 'operator@baas.com';
    if ($('#login-password')) $('#login-password').value = 'Operator@1234';
  });

  $('#login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#login-error');
    const submitBtn = $('#login-submit');
    if (errBox) errBox.classList.add('hidden');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const password = $('#login-password')?.value;
      let tokens = null;
      if (state.loginMode === 'STATION') {
        const stationId = $('#login-station')?.value;
        if (!stationId) throw new Error('Please select your station');
        tokens = await authApi.stationLogin(stationId, password);
      } else {
        const email = $('#login-email')?.value.trim();
        tokens = await authApi.login(email, password);
      }
      if (tokens?.access_token) {
        setTokens(tokens.access_token, tokens.refresh_token);
      }
      const user = await authApi.me();
      enterApp(user, tokens?.station || null);
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message || 'Invalid credentials';
        errBox.classList.remove('hidden');
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

async function init() {
  initTheme();
  bindGlobalControls();

  if (getAccessToken()) {
    try {
      const user = await authApi.me();
      enterApp(user);
      return;
    } catch {
      clearTokens();
    }
  }
  exitApp();
}

init();
