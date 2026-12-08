/**
 * VoltSwap Ops — Station Operator Dashboard Application
 */
import {
  authApi,
  operatorApi,
  connectOperatorWebSocket,
  getAccessToken,
  setTokens,
  clearTokens,
} from './api.js';
import { renderDailySwapsChart, renderTelemetryChart } from './charts.js';

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  user: null,
  activeView: 'overview',
  selectedStationId: null, // null = All Network Stations (first station used for rack view)
  stations: [],
  overview: null,
  rackData: null,
  reservations: [],
  reservationFilter: 'ACTIVE',
  batteries: [],
  batteryFilter: '',
  batterySearch: '',
  alerts: [],
  alertsActiveOnly: true,
  ledgerTab: 'swaps',
  swaps: [],
  chargingSessions: [],
  transactions: [],
  wsClient: null,
  autoTickTimer: null,
  liveSyncTimer: null,
  lastKnownQueueIds: new Set(),
  didInitialStationPick: false,
  isDark: localStorage.getItem('baas_op_theme') === 'dark',
};

// ── DOM Shortcuts & Helpers ───────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

function esc(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtCurrency(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function badgeClass(status) {
  const s = String(status || '').toUpperCase();
  if (['ACTIVE', 'AVAILABLE', 'COMPLETED', 'SUCCESS', 'SUBSCRIPTION'].includes(s)) return 'badge-success';
  if (['CHARGING', 'CHECKED_IN', 'CONFIRMED', 'IN_USE'].includes(s)) return 'badge-info';
  if (['PENDING', 'MAINTENANCE', 'RESERVED', 'WARNING', 'PENDING_PAYMENT'].includes(s)) return 'badge-warning';
  if (['FAULT', 'FAULTY', 'OFFLINE', 'CRITICAL', 'CANCELLED', 'FAILED'].includes(s)) return 'badge-danger';
  return 'badge-muted';
}

function toast(message, type = 'info') {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

// ── Theme & Modal/Drawer ──────────────────────────────────────────────────────
function applyTheme() {
  document.body.classList.toggle('dark', state.isDark);
  $('theme-icon-sun').classList.toggle('hidden', !state.isDark);
  $('theme-icon-moon').classList.toggle('hidden', state.isDark);
}

function openModal(title, htmlContent) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = htmlContent;
  $('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  $('modal-backdrop').classList.add('hidden');
  $('modal-body').innerHTML = '';
}

function closeDrawer() {
  $('battery-drawer').classList.add('hidden');
  $('drawer-backdrop').classList.add('hidden');
}

// ── Initialization & Auth ─────────────────────────────────────────────────────
async function boot() {
  applyTheme();
  bindGlobalEvents();

  if (getAccessToken()) {
    try {
      const me = await authApi.me();
      if (!['OPERATOR', 'ADMIN'].includes(me.role)) {
        clearTokens();
        showLogin('Operator or Admin role is required for this console.');
        return;
      }
      await enterConsole(me);
      return;
    } catch {
      clearTokens();
    }
  }
  showLogin();
}

function showLogin(errMsg = '') {
  $('app-shell').classList.add('hidden');
  $('login-screen').classList.remove('hidden');
  const errEl = $('login-error');
  if (errMsg) {
    errEl.textContent = errMsg;
    errEl.classList.remove('hidden');
  } else {
    errEl.classList.add('hidden');
  }
}

async function enterConsole(user) {
  state.user = user;
  $('login-screen').classList.add('hidden');
  $('app-shell').classList.remove('hidden');

  const initials = (user.full_name || 'OP')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  $('op-avatar').textContent = initials;
  $('op-name').textContent = user.full_name;
  $('op-role').textContent = user.role;

  initWebSocket();
  await refreshStationList();
  await loadActiveView();
  startLiveSync();
}

function startLiveSync() {
  if (state.liveSyncTimer) clearInterval(state.liveSyncTimer);
  state.liveSyncTimer = setInterval(async () => {
    try {
      const activeList = await operatorApi.reservations(state.selectedStationId);
      const pendingOrConfirmed = activeList.filter((r) => ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(r.status));
      const newIncoming = pendingOrConfirmed.filter((r) => !state.lastKnownQueueIds.has(r.id));
      if (state.lastKnownQueueIds.size > 0 && newIncoming.length > 0) {
        const latest = newIncoming[0];
        toast(`New Mobile Booking #${latest.id} at ${latest.station_name} (${latest.customer?.full_name || 'Customer'})`, 'success');
      }
      state.lastKnownQueueIds = new Set(pendingOrConfirmed.map((r) => r.id));

      if (['overview', 'rack', 'swaps'].includes(state.activeView) && $('modal-backdrop').classList.contains('hidden')) {
        await loadActiveView(true);
      } else {
        await refreshBadges();
      }
    } catch {
      // ignore transient poll errors
    }
  }, 4000);
}

function initWebSocket() {
  if (state.wsClient) state.wsClient.close();
  state.wsClient = connectOperatorWebSocket({
    onStatusChange: (online) => {
      $('ws-dot').classList.toggle('offline', !online);
      $('ws-label').textContent = online ? 'Live Telemetry WS' : 'Reconnecting WS...';
    },
    onEvent: (msg) => {
      if (['safety.alert.created', 'swap.completed', 'station.availability.changed', 'station.status.changed', 'reservation.created', 'reservation.cancelled', 'delivery.request.created'].includes(msg.type)) {
        if (msg.type === 'safety.alert.created') {
          toast(`Safety Alert: ${msg.data?.battery_uid || ''} (${msg.data?.alert_type || ''})`, 'error');
        } else if (msg.type === 'reservation.created') {
          toast(`New Mobile Booking #${msg.data?.reservation_id || ''} from ${msg.data?.customer_name || 'Customer'}!`, 'success');
        } else if (msg.type === 'delivery.request.created') {
          toast(`Emergency Delivery Request #${msg.data?.request_id || ''} at ${msg.data?.location_address || 'Sonitpur'}`, 'error');
        }
        refreshBadges();
        if (['overview', 'rack', 'swaps', 'safety'].includes(state.activeView)) {
          loadActiveView(true);
        }
      }
    },
  });
}

async function refreshStationList() {
  state.stations = await operatorApi.stations();

  // Keep All Network Stations selected by default so every customer booking across Sonitpur appears immediately
  if (!state.didInitialStationPick) {
    state.didInitialStationPick = true;
    state.selectedStationId = null;
  }

  const select = $('station-select');
  const currentVal = state.selectedStationId ? String(state.selectedStationId) : '';
  select.innerHTML = `<option value="">All Sonitpur Stations (${state.stations.length})</option>` +
    state.stations
      .map((s) => `<option value="${s.id}">${esc(s.name)} — ${esc(s.city)} (${s.status})</option>`)
      .join('');
  select.value = currentVal;

  if (state.wsClient && state.selectedStationId) {
    state.wsClient.subscribeStation(state.selectedStationId);
  }
}

async function refreshBadges() {
  try {
    const ov = await operatorApi.overview(state.selectedStationId);
    state.overview = ov;
    const queueCount = (ov.queue_summary.pending_count || 0) + (ov.queue_summary.confirmed_count || 0) + (ov.queue_summary.checked_in_count || 0);
    const alertCount = ov.alerts_summary.open_alerts || 0;

    const qBadge = $('nav-queue-badge');
    qBadge.textContent = queueCount;
    qBadge.classList.toggle('hidden', queueCount === 0);

    const aBadge = $('nav-alert-badge');
    aBadge.textContent = alertCount;
    aBadge.classList.toggle('hidden', alertCount === 0);
  } catch {
    // ignore background badge refresh failure
  }
}

// ── Navigation & Data Loading ─────────────────────────────────────────────────
const VIEW_META = {
  overview: ['Station Dashboard Home', 'Easy overview of Sonitpur EV stations, incoming bookings & charger status'],
  rack: ['Charging Bays & Slots', 'See every physical slot, charge percentage & start or pause charging'],
  swaps: ['Bookings, Swaps & Deliveries', 'Check in arriving EVs, complete battery swaps & dispatch breakdown vans'],
  batteries: ['Battery Inventory', 'Check charge level, health score & full history of every battery'],
  safety: ['Safety Alerts & Checks', 'Over-heating or voltage warnings with one-click safety recovery'],
  ledger: ['History & Earnings', 'Completed swaps, charging energy delivered & ₹ revenue records'],
};

function switchView(view) {
  state.activeView = view;
  document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  document.querySelector('.sidebar')?.classList.remove('open');
  const [title, sub] = VIEW_META[view] || ['Dashboard', ''];
  $('page-title').textContent = title;
  $('page-subtitle').textContent = sub;
  loadActiveView();
}

async function loadActiveView(silent = false) {
  const container = $('view-content');
  if (!silent) {
    container.innerHTML = '<div class="panel"><div class="empty-state">Loading live station telemetry...</div></div>';
  }
  try {
    await refreshStationList();
    await refreshBadges();

    if (state.activeView === 'overview') {
      await renderOverview();
    } else if (state.activeView === 'rack') {
      await renderRackView();
    } else if (state.activeView === 'swaps') {
      await renderSwapsView();
    } else if (state.activeView === 'batteries') {
      await renderBatteriesView();
    } else if (state.activeView === 'safety') {
      await renderSafetyView();
    } else if (state.activeView === 'ledger') {
      await renderLedgerView();
    }
  } catch (err) {
    container.innerHTML = `<div class="panel"><div class="alert-inline">Failed to load view: ${esc(err.message)}</div></div>`;
  }
}

// ── View 1: Overview ──────────────────────────────────────────────────────────
async function renderOverview() {
  const [ov, reservations, alerts, deliveries] = await Promise.all([
    operatorApi.overview(state.selectedStationId),
    operatorApi.reservations(state.selectedStationId),
    operatorApi.alerts(true, state.selectedStationId),
    operatorApi.serviceRequests(state.selectedStationId),
  ]);
  state.overview = ov;
  state.reservations = reservations;
  state.alerts = alerts;

  const rackStationId = state.selectedStationId || (state.stations[0]?.id ?? null);
  const rackPreview = rackStationId ? await operatorApi.stationRack(rackStationId) : null;

  const activeQueue = reservations.filter((r) => ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(r.status));
  const activeDeliveries = deliveries.filter((d) => ['PENDING', 'DISPATCHED'].includes(d.status));
  const rSum = ov.rack_summary;
  const qSum = ov.queue_summary;
  const aSum = ov.alerts_summary;
  const rev = ov.revenue_summary;

  $('view-content').innerHTML = `
    <section class="panel" style="background:linear-gradient(135deg,var(--primary-soft),var(--surface));border-color:rgba(22,163,74,0.25);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;">
        <div>
          <strong style="font-size:15px;">Quick Operator Guide (3 Simple Steps)</strong>
          <div class="muted-sub" style="margin-top:3px;">
            <strong>1.</strong> Customer books on Mobile App &rarr;
            <strong>2.</strong> Click <strong>Check In</strong> then <strong>Swap Battery</strong> below &rarr;
            <strong>3.</strong> Customer gets full battery &amp; used one auto-charges in bay.
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" data-goto="swaps">Open Bookings (${activeQueue.length})</button>
          <button class="btn btn-outline btn-sm" data-goto="rack">View Charging Bays</button>
        </div>
      </div>
    </section>

    ${activeDeliveries.length ? `
      <section class="panel" style="border-color:rgba(220,38,38,0.4);">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Emergency Delivery Requests (${activeDeliveries.length})</h3>
            <p class="panel-sub">Breakdown or disaster mobile charging assistance requested by customers</p>
          </div>
        </div>
        ${activeDeliveries.slice(0, 3).map((d) => `
          <div class="alert-item ${d.request_type === 'DISASTER_EMERGENCY' ? 'CRITICAL' : ''}">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="badge ${d.request_type === 'DISASTER_EMERGENCY' ? 'badge-danger' : 'badge-warning'}">${d.request_type === 'DISASTER_EMERGENCY' ? 'Disaster Relief' : 'Car Breakdown'}</span>
                <span class="badge ${badgeClass(d.status)}">${d.status}</span>
                <strong>${esc(d.customer_name)}</strong>
                <span class="muted-sub">${esc(d.contact_phone || '')}</span>
              </div>
              <div style="font-size:13.5px;font-weight:600;">Pickup / Location: ${esc(d.location_address)}</div>
            </div>
            <div style="display:flex;gap:6px;">
              ${d.status === 'PENDING' ? `<button class="btn btn-primary btn-xs" data-delivery-status="${d.id}:DISPATCHED">Dispatch Van</button>` : ''}
              ${d.status === 'DISPATCHED' ? `<button class="btn btn-primary btn-xs" data-delivery-status="${d.id}:DELIVERED">Mark Delivered</button>` : ''}
            </div>
          </div>
        `).join('')}
      </section>
    ` : ''}

    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-head"><span>Charged &amp; Ready</span><span class="badge badge-success">Available</span></div>
        <div class="kpi-value">${rSum.available_slots} <span style="font-size:15px;color:var(--text-muted);font-weight:600;">/ ${rSum.total_slots} bays</span></div>
        <div class="kpi-sub">${rSum.empty_slots} empty slots free for returns</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Currently Charging</span><span class="badge badge-info">Charging</span></div>
        <div class="kpi-value">${rSum.charging_slots} bays</div>
        <div class="kpi-sub">${rSum.total_power_kw} kW total charger power</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Customer Queue</span><span class="badge badge-warning">Waiting</span></div>
        <div class="kpi-value">${qSum.confirmed_count + qSum.checked_in_count + qSum.pending_count}</div>
        <div class="kpi-sub">${qSum.checked_in_count} arrived • ${qSum.today_swaps_count} completed today</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Safety Status</span><span class="badge ${aSum.open_alerts > 0 ? 'badge-danger' : 'badge-success'}">${aSum.open_alerts > 0 ? 'Check Needed' : 'All Safe'}</span></div>
        <div class="kpi-value">${aSum.open_alerts} alerts</div>
        <div class="kpi-sub">Average battery health: ${ov.battery_summary.avg_soh}%</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Total Earnings</span><span class="badge badge-success">INR</span></div>
        <div class="kpi-value">${fmtCurrency(rev.total_revenue_inr)}</div>
        <div class="kpi-sub">${fmtCurrency(rev.today_revenue_inr)} today • Avg ${qSum.avg_swap_duration_sec}s per swap</div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Sonitpur EV Stations</h3>
          <p class="panel-sub">Click any station below to view its charging bays and bookings</p>
        </div>
        <button class="btn btn-outline btn-sm" data-goto="rack">Manage Charging Bays &rarr;</button>
      </div>
      <div class="station-strip">
        ${state.stations.map((s) => `
          <div class="station-mini-card ${state.selectedStationId === s.id ? 'selected' : ''}" data-pick-station="${s.id}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
              <div>
                <strong style="font-size:14px;">${esc(s.name)}</strong>
                <div class="muted-sub">${esc(s.city)} • ${s.total_slots} slots</div>
              </div>
              <span class="badge ${badgeClass(s.status)}">${s.status}</span>
            </div>
            <div class="mini-stats">
              <div><strong style="color:var(--primary);">${s.available_batteries}</strong><span>Ready</span></div>
              <div><strong style="color:var(--info);">${s.charging_batteries}</strong><span>Charging</span></div>
              <div><strong style="color:var(--warning);">${s.active_reservations}</strong><span>Booked</span></div>
              <div><strong style="color:${s.fault_slots > 0 ? 'var(--danger)' : 'var(--text-muted)'};">${s.fault_slots}</strong><span>Issue</span></div>
            </div>
          </div>
        `).join('')}
      </div>
    </section>

    <section class="grid-2">
      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Arriving Customers &amp; Bookings</h3>
            <p class="panel-sub">When a driver books in the app, click Check In and then Swap Battery</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="swaps">See All (${activeQueue.length})</button>
        </div>
        ${activeQueue.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>ID</th><th>Customer &amp; Vehicle</th><th>Station</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                ${activeQueue.slice(0, 6).map((r) => `
                  <tr>
                    <td class="mono">#${r.id}</td>
                    <td>
                      <strong>${esc(r.customer?.full_name)}</strong>
                      <div class="muted-sub">${esc(r.vehicle?.make)} ${esc(r.vehicle?.model)} • <span class="mono">${esc(r.vehicle?.license_plate)}</span></div>
                    </td>
                    <td>${esc(r.station_name)}</td>
                    <td><span class="badge ${badgeClass(r.status)}">${r.status}</span></td>
                    <td>
                      <div style="display:flex;gap:6px;">
                        ${r.status !== 'CHECKED_IN' ? `<button class="btn btn-outline btn-xs" data-checkin="${r.id}">Check In</button>` : ''}
                        <button class="btn btn-primary btn-xs" data-open-swap="${r.id}">Swap Battery</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="empty-state">No waiting bookings right now. Bookings made on the mobile app appear here automatically, or click <strong>Quick Walk-In Swap</strong> above.</div>'}
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Daily Swaps (Last 7 Days)</h3>
            <p class="panel-sub">Total completed battery exchanges per day</p>
          </div>
        </div>
        ${renderDailySwapsChart(ov.daily_swaps)}
      </div>
    </section>

    <section class="grid-equal">
      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">${rackPreview ? esc(rackPreview.station.name) : 'Station'} — Charger Slots</h3>
            <p class="panel-sub">Click any battery ID to view its charge graph and health passport</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="rack">Control Slots</button>
        </div>
        ${rackPreview ? `
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:10px;">
            ${rackPreview.slots.map((sl) => `
              <div class="bay-card ${sl.status}" style="padding:10px;gap:6px;">
                <div class="bay-top">
                  <span class="bay-num">SLOT ${sl.slot_number}</span>
                  <span class="badge ${badgeClass(sl.status)}" style="font-size:9.5px;padding:2px 6px;">${sl.status}</span>
                </div>
                ${sl.battery ? `
                  <div class="bay-battery-uid" style="font-size:13px;" data-inspect-battery="${sl.battery.id}">${esc(sl.battery.battery_uid)}</div>
                  <div class="progress-track"><div class="progress-fill ${sl.status === 'CHARGING' ? 'charging' : sl.status === 'FAULT' ? 'danger' : ''}" style="width:${sl.battery.soc}%"></div></div>
                  <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-secondary);">
                    <span>Charge: ${sl.battery.soc}%</span>
                    <span>${sl.battery.telemetry ? `${sl.battery.telemetry.temperature}°C` : '—'}</span>
                  </div>
                ` : '<div style="font-size:12px;color:var(--text-muted);padding:10px 0;">Empty Slot</div>'}
              </div>
            `).join('')}
          </div>
        ` : '<div class="empty-state">No stations configured.</div>'}
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Safety &amp; Temperature Alerts</h3>
            <p class="panel-sub">Automatic safety warnings if a battery gets too hot or over-volted</p>
          </div>
          <button class="btn btn-outline btn-sm" data-goto="safety">Safety Center</button>
        </div>
        ${alerts.length ? alerts.slice(0, 4).map((a) => `
          <div class="alert-item ${a.severity}">
            <div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                <span class="badge ${badgeClass(a.severity)}">${a.severity}</span>
                <strong class="mono">${esc(a.battery_uid)}</strong>
                <span class="muted-sub">${a.station_name ? `${esc(a.station_name)} • Slot ${a.slot_number}` : 'In Vehicle'}</span>
              </div>
              <div style="font-size:13px;">${esc(a.message)}</div>
            </div>
            <button class="btn btn-outline btn-xs" data-resolve-alert="${a.id}">Fix &amp; Clear</button>
          </div>
        `).join('') : '<div class="empty-state">All stations and batteries are operating safely within normal temperature limits.</div>'}
      </div>
    </section>
  `;
}

// ── View 2: Rack & Bay Hardware Console ───────────────────────────────────────
async function renderRackView() {
  const stationId = state.selectedStationId || state.stations[0]?.id;
  if (!stationId) {
    $('view-content').innerHTML = '<div class="panel"><div class="empty-state">No stations available.</div></div>';
    return;
  }
  const rack = await operatorApi.stationRack(stationId);
  state.rackData = rack;
  const st = rack.station;

  $('view-content').innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <h3 class="panel-title" style="font-size:19px;">${esc(st.name)}</h3>
            <span class="badge ${badgeClass(st.status)}">${st.status}</span>
          </div>
          <p class="panel-sub">${esc(st.address)}, ${esc(st.city)} • Supported Packs: ${st.supported_battery_types.map(esc).join(', ')}</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:12px;font-weight:700;color:var(--text-secondary);">Station Mode:</span>
          ${['ACTIVE', 'MAINTENANCE', 'OFFLINE'].map((mode) => `
            <button class="pill-tab ${st.status === mode ? 'active' : ''}" data-station-status="${st.id}:${mode}">${mode}</button>
          `).join('')}
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kv-box"><span>Ready to Swap</span><strong style="color:var(--primary);font-size:20px;">${st.available_batteries} / ${st.total_slots}</strong></div>
        <div class="kv-box"><span>Charging</span><strong style="color:var(--info);font-size:20px;">${st.charging_batteries} bays</strong></div>
        <div class="kv-box"><span>Net Bookable Cap</span><strong style="font-size:20px;">${st.available_capacity}</strong></div>
        <div class="kv-box"><span>Empty / Fault</span><strong style="font-size:20px;">${st.empty_slots} empty • <span style="color:${st.fault_slots ? 'var(--danger)' : 'inherit'};">${st.fault_slots} fault</span></strong></div>
      </div>
    </section>

    <section class="rack-grid">
      ${rack.slots.map((sl) => {
        const b = sl.battery;
        const t = b?.telemetry;
        return `
          <div class="bay-card ${sl.status}">
            <div class="bay-top">
              <span class="bay-num">BAY #${String(sl.slot_number).padStart(2, '0')}</span>
              <span class="badge ${badgeClass(sl.status)}">${sl.status}</span>
            </div>

            ${b ? `
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="bay-battery-uid" data-inspect-battery="${b.id}">${esc(b.battery_uid)}</span>
                  <span class="muted-sub">${esc(b.battery_type)}</span>
                </div>
                ${b.eta_minutes ? `<div style="font-size:11.5px;color:var(--info);font-weight:700;margin-top:2px;">~${b.eta_minutes} min to 95% ready</div>` : ''}
              </div>

              <div class="soc-bar-wrap">
                <div class="soc-bar-label">
                  <span>SOC ${b.soc}%</span>
                  <span style="color:var(--text-secondary);">SOH ${b.soh}%</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${sl.status === 'CHARGING' ? 'charging' : sl.status === 'FAULT' ? 'danger' : ''}" style="width:${b.soc}%"></div>
                </div>
              </div>

              <div class="bay-metrics">
                <div><span>Voltage</span><strong>${t ? `${t.voltage}V` : `${b.nominal_voltage}V`}</strong></div>
                <div><span>Temp</span><strong style="color:${t && t.temperature >= 45 ? 'var(--danger)' : 'inherit'};">${t ? `${t.temperature}°C` : '—'}</strong></div>
                <div><span>Power</span><strong>${t ? `${t.power_kw}kW` : '0kW'}</strong></div>
              </div>

              <div class="bay-actions">
                <button class="btn btn-outline btn-xs" data-inspect-battery="${b.id}">BMS</button>
                ${sl.status === 'CHARGING' && b.soc >= 80 ? `<button class="btn btn-primary btn-xs" data-slot-action="${st.id}:${sl.id}:MARK_AVAILABLE">Mark Ready</button>` : ''}
                ${sl.status === 'AVAILABLE' ? `<button class="btn btn-outline btn-xs" data-slot-action="${st.id}:${sl.id}:START_CHARGING">Top-Up</button>` : ''}
                ${sl.status === 'FAULT'
                  ? `<button class="btn btn-primary btn-xs" data-slot-action="${st.id}:${sl.id}:CLEAR_FAULT">Clear Fault</button>`
                  : `<button class="btn btn-danger btn-xs" data-slot-action="${st.id}:${sl.id}:MARK_FAULT">Fault</button>`}
                <button class="btn btn-outline btn-xs" data-slot-action="${st.id}:${sl.id}:EJECT_BATTERY">Eject</button>
              </div>
            ` : `
              <div class="empty-state" style="padding:26px 8px;">
                <div style="font-weight:700;margin-bottom:6px;">Bay Empty</div>
                <div>Ready to receive a returned or spare battery pack.</div>
              </div>
              <div class="bay-actions">
                ${sl.status === 'FAULT'
                  ? `<button class="btn btn-primary btn-xs btn-full" data-slot-action="${st.id}:${sl.id}:CLEAR_FAULT">Clear Bay Fault</button>`
                  : `<button class="btn btn-primary btn-xs btn-full" data-open-dock="${st.id}:${sl.id}:${sl.slot_number}">+ Dock Battery</button>`}
              </div>
            `}
          </div>
        `;
      }).join('')}
    </section>
  `;
}

// ── View 3: Swap Desk & Queue ─────────────────────────────────────────────────
async function renderSwapsView() {
  const [reservations, deliveries] = await Promise.all([
    operatorApi.reservations(state.selectedStationId),
    operatorApi.serviceRequests(state.selectedStationId),
  ]);
  state.reservations = reservations;

  const filtered = reservations.filter((r) => {
    if (state.reservationFilter === 'ACTIVE') return ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(r.status);
    if (state.reservationFilter === 'ALL') return true;
    return r.status === state.reservationFilter;
  });

  const activeDeliveries = deliveries.filter((d) => ['PENDING', 'DISPATCHED'].includes(d.status));

  $('view-content').innerHTML = `
    ${activeDeliveries.length ? `
      <section class="panel" style="border-color:rgba(220,38,38,0.35);">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Emergency Breakdown / Disaster Delivery Queue (${activeDeliveries.length})</h3>
            <p class="panel-sub">Mobile EV charging &amp; battery delivery requests from customers</p>
          </div>
        </div>
        ${activeDeliveries.map((d) => `
          <div class="alert-item ${d.request_type === 'DISASTER_EMERGENCY' ? 'CRITICAL' : ''}">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                <span class="badge ${d.request_type === 'DISASTER_EMERGENCY' ? 'badge-danger' : 'badge-warning'}">${esc(d.request_type)}</span>
                <span class="badge ${badgeClass(d.status)}">${d.status}</span>
                <strong>${esc(d.customer_name)}</strong>
                <span class="muted-sub">${esc(d.vehicle_label || '')} • ${esc(d.contact_phone || '')}</span>
              </div>
              <div style="font-size:13.5px;font-weight:600;">Location: ${esc(d.location_address)}</div>
              ${d.notes ? `<div class="muted-sub">${esc(d.notes)}</div>` : ''}
            </div>
            <div style="display:flex;gap:6px;">
              ${d.status === 'PENDING' ? `<button class="btn btn-primary btn-xs" data-delivery-status="${d.id}:DISPATCHED">Dispatch Van</button>` : ''}
              ${d.status === 'DISPATCHED' ? `<button class="btn btn-primary btn-xs" data-delivery-status="${d.id}:DELIVERED">Mark Delivered</button>` : ''}
            </div>
          </div>
        `).join('')}
      </section>
    ` : ''}

    <section class="panel">
      <div class="toolbar">
        <div class="filter-pills">
          ${[
            ['ACTIVE', 'Active Queue'],
            ['CHECKED_IN', 'Checked In'],
            ['COMPLETED', 'Completed'],
            ['CANCELLED', 'Cancelled'],
            ['ALL', 'All Bookings'],
          ].map(([key, label]) => `
            <button class="pill-tab ${state.reservationFilter === key ? 'active' : ''}" data-res-filter="${key}">${label}</button>
          `).join('')}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" id="desk-walkin-btn">+ Walk-In Swap</button>
          <button class="btn btn-primary btn-sm" id="desk-new-booking-btn">+ New Booking</button>
        </div>
      </div>

      ${filtered.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Booking</th>
                <th>Customer &amp; Vehicle</th>
                <th>Installed Pack</th>
                <th>Station &amp; Window</th>
                <th>Billing</th>
                <th>Status</th>
                <th>Operator Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((r) => `
                <tr>
                  <td>
                    <strong class="mono">#${r.id}</strong>
                    <div class="muted-sub">${fmtDate(r.created_at)}</div>
                  </td>
                  <td>
                    <strong>${esc(r.customer?.full_name)}</strong>
                    <div class="muted-sub">${esc(r.customer?.phone || r.customer?.email)}</div>
                    <div class="muted-sub">${esc(r.vehicle?.make)} ${esc(r.vehicle?.model)} • <span class="mono">${esc(r.vehicle?.license_plate)}</span> (${esc(r.vehicle?.battery_type)})</div>
                  </td>
                  <td>
                    ${r.customer_current_battery ? `
                      <span class="mono" style="font-weight:700;">${esc(r.customer_current_battery.battery_uid)}</span>
                      <div class="muted-sub">${r.customer_current_battery.soc}% SOC • ${r.customer_current_battery.soh}% SOH</div>
                    ` : '<span class="muted-sub">First Swap / Unlinked</span>'}
                  </td>
                  <td>
                    <strong>${esc(r.station_name)}</strong>
                    <div class="muted-sub">Slot: ${fmtDate(r.scheduled_time)}</div>
                  </td>
                  <td>
                    <strong>${r.price_amount === 0 ? 'Covered' : fmtCurrency(r.price_amount)}</strong>
                    <div><span class="badge ${badgeClass(r.payment_status)}" style="font-size:10px;">${r.payment_status}</span></div>
                  </td>
                  <td><span class="badge ${badgeClass(r.status)}">${r.status}</span></td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      ${['PENDING', 'CONFIRMED'].includes(r.status) ? `<button class="btn btn-outline btn-xs" data-checkin="${r.id}">Check In</button>` : ''}
                      ${['CONFIRMED', 'CHECKED_IN'].includes(r.status) ? `<button class="btn btn-primary btn-xs" data-open-swap="${r.id}">Execute Swap</button>` : ''}
                      ${['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(r.status) ? `<button class="btn btn-danger btn-xs" data-cancel-res="${r.id}">Cancel</button>` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-state">No reservations match the selected filter.</div>'}
    </section>
  `;

  $('desk-walkin-btn')?.addEventListener('click', openWalkInSwapModal);
  $('desk-new-booking-btn')?.addEventListener('click', openNewBookingModal);
}

// ── View 4: Battery Fleet ─────────────────────────────────────────────────────
async function renderBatteriesView() {
  const batteries = await operatorApi.batteries({
    status: state.batteryFilter || undefined,
    stationId: state.selectedStationId || undefined,
    search: state.batterySearch || undefined,
  });
  state.batteries = batteries;

  $('view-content').innerHTML = `
    <section class="panel">
      <div class="toolbar">
        <div class="filter-pills">
          ${['', 'AVAILABLE', 'CHARGING', 'IN_USE', 'FAULTY', 'RETIRED'].map((st) => `
            <button class="pill-tab ${state.batteryFilter === st ? 'active' : ''}" data-bat-filter="${st}">${st || 'All Packs'}</button>
          `).join('')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="bat-search-input" class="input" style="width:220px;" placeholder="Search UID or model..." value="${esc(state.batterySearch)}" />
          <button id="commission-bat-btn" class="btn btn-primary btn-sm">+ Commission Pack</button>
        </div>
      </div>

      ${batteries.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Battery UID</th>
                <th>Chemistry &amp; Spec</th>
                <th>Location</th>
                <th>SOC / SOH</th>
                <th>Live BMS</th>
                <th>Cycles</th>
                <th>Status</th>
                <th>Passport</th>
              </tr>
            </thead>
            <tbody>
              ${batteries.map((b) => `
                <tr>
                  <td>
                    <strong class="mono">${esc(b.battery_uid)}</strong>
                    ${b.open_alerts > 0 ? `<span class="badge badge-danger" style="margin-left:6px;">${b.open_alerts} alert</span>` : ''}
                  </td>
                  <td>
                    <strong>${esc(b.model_name)}</strong>
                    <div class="muted-sub">${esc(b.battery_type)} • ${b.capacity_kwh} kWh</div>
                  </td>
                  <td>
                    ${b.location.type === 'STATION_SLOT'
                      ? `<strong>${esc(b.location.station_name)}</strong><div class="muted-sub">Bay #${b.location.slot_number} (${b.location.slot_status})</div>`
                      : '<span class="badge badge-info">Deployed in Vehicle</span>'}
                  </td>
                  <td>
                    <strong>${b.soc}%</strong> SOC
                    <div class="muted-sub">${b.soh}% SOH</div>
                  </td>
                  <td class="mono" style="font-size:12px;">
                    ${b.latest_telemetry
                      ? `${b.latest_telemetry.voltage}V • ${b.latest_telemetry.temperature}°C`
                      : 'No telemetry'}
                  </td>
                  <td class="mono">${b.charge_cycles}</td>
                  <td><span class="badge ${badgeClass(b.status)}">${b.status}</span></td>
                  <td><button class="btn btn-outline btn-xs" data-inspect-battery="${b.id}">Inspect</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-state">No battery packs match your search criteria.</div>'}
    </section>
  `;

  $('bat-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.batterySearch = e.target.value;
      renderBatteriesView();
    }
  });
  $('commission-bat-btn')?.addEventListener('click', openCommissionBatteryModal);
}

// ── View 5: Safety & Diagnostics ──────────────────────────────────────────────
async function renderSafetyView() {
  const [alerts, batteries] = await Promise.all([
    operatorApi.alerts(state.alertsActiveOnly, state.selectedStationId),
    operatorApi.batteries({ stationId: state.selectedStationId || undefined }),
  ]);
  state.alerts = alerts;

  $('view-content').innerHTML = `
    <section class="grid-2">
      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Safety &amp; BMS Alert Feed</h3>
            <p class="panel-sub">Over-temperature (&ge;55°C), Over-voltage (&gt;54.8V), SOH degradation (&lt;70%)</p>
          </div>
          <div class="filter-pills">
            <button class="pill-tab ${state.alertsActiveOnly ? 'active' : ''}" data-alert-mode="true">Active Only</button>
            <button class="pill-tab ${!state.alertsActiveOnly ? 'active' : ''}" data-alert-mode="false">All History</button>
          </div>
        </div>

        ${alerts.length ? alerts.map((a) => `
          <div class="alert-item ${a.is_resolved ? '' : a.severity}">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
                <span class="badge ${a.is_resolved ? 'badge-success' : badgeClass(a.severity)}">${a.is_resolved ? 'RESOLVED' : a.severity}</span>
                <span class="badge badge-muted">${esc(a.alert_type)}</span>
                <strong class="mono">${esc(a.battery_uid)}</strong>
                <span class="muted-sub">${a.station_name ? `${esc(a.station_name)} • Bay #${a.slot_number}` : 'In Vehicle'}</span>
              </div>
              <p style="font-size:13.5px;margin-bottom:4px;">${esc(a.message)}</p>
              <div class="muted-sub">Triggered: ${fmtDate(a.created_at)} ${a.triggered_value !== null ? `• Reading: ${a.triggered_value} (Limit ${a.threshold_value})` : ''}</div>
            </div>
            ${!a.is_resolved ? `<button class="btn btn-primary btn-xs" data-resolve-alert="${a.id}">Resolve &amp; Recover</button>` : ''}
          </div>
        `).join('') : '<div class="empty-state">No safety alerts in this view. All batteries are operating nominally.</div>'}
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Layer-5 BMS Fault Test Console</h3>
            <p class="panel-sub">Simulate sensor anomaly to verify automatic bay isolation</p>
          </div>
        </div>
        <form id="fault-inject-form" class="login-form">
          <div class="form-group">
            <label for="fault-bat-select">Target Battery Pack</label>
            <select id="fault-bat-select" required>
              ${batteries.filter((b) => b.status !== 'RETIRED').map((b) => `
                <option value="${esc(b.battery_uid)}">${esc(b.battery_uid)} (${b.status} • ${b.soc}% SOC${b.location.station_name ? ` @ ${esc(b.location.station_name)}` : ''})</option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="fault-type-select">Fault Scenario</label>
            <select id="fault-type-select">
              <option value="OVER_TEMPERATURE">Thermal Runaway (OVER_TEMPERATURE — 68.5°C)</option>
              <option value="OVER_VOLTAGE">Charger Spike (OVER_VOLTAGE — 56.4V)</option>
              <option value="UNDER_VOLTAGE">Deep Cell Discharge (UNDER_VOLTAGE — 37.5V)</option>
              <option value="OVER_CURRENT">Short / Over-Current (OVER_CURRENT — 44A)</option>
            </select>
          </div>
          <div class="form-group">
            <label for="fault-val-input">Custom Sensor Value (Optional)</label>
            <input id="fault-val-input" type="number" step="0.1" placeholder="Leave blank for scenario default" />
          </div>
          <button type="submit" class="btn btn-danger btn-full">Inject Hardware Safety Fault</button>
        </form>
      </div>
    </section>
  `;

  $('fault-inject-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const battery_uid = $('fault-bat-select').value;
    const fault_type = $('fault-type-select').value;
    const rawVal = $('fault-val-input').value;
    try {
      await operatorApi.injectFault({
        battery_uid,
        fault_type,
        value: rawVal ? Number(rawVal) : null,
      });
      toast(`Injected ${fault_type} on ${battery_uid}`, 'error');
      await loadActiveView(true);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// ── View 6: Activity & Ledger ─────────────────────────────────────────────────
async function renderLedgerView() {
  const [swaps, sessions, txs] = await Promise.all([
    operatorApi.swaps(state.selectedStationId),
    operatorApi.chargingSessions(state.selectedStationId),
    operatorApi.transactions(),
  ]);
  state.swaps = swaps;
  state.chargingSessions = sessions;
  state.transactions = txs;

  $('view-content').innerHTML = `
    <section class="panel">
      <div class="toolbar">
        <div class="filter-pills">
          <button class="pill-tab ${state.ledgerTab === 'swaps' ? 'active' : ''}" data-ledger-tab="swaps">Swap Audit Log (${swaps.length})</button>
          <button class="pill-tab ${state.ledgerTab === 'charging' ? 'active' : ''}" data-ledger-tab="charging">Charging Sessions (${sessions.length})</button>
          <button class="pill-tab ${state.ledgerTab === 'txs' ? 'active' : ''}" data-ledger-tab="txs">Revenue Ledger (${txs.length})</button>
        </div>
      </div>

      ${state.ledgerTab === 'swaps' ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Swap ID</th><th>Customer</th><th>Station</th><th>Given Pack</th><th>Returned Pack</th><th>Duration</th><th>Billed</th><th>Completed</th></tr>
            </thead>
            <tbody>
              ${swaps.length ? swaps.map((s) => `
                <tr>
                  <td class="mono">#${s.id}</td>
                  <td><strong>${esc(s.customer_name)}</strong><div class="muted-sub">${esc(s.customer_email)}</div></td>
                  <td>${esc(s.station_name)}</td>
                  <td><span class="mono">${esc(s.battery_given_uid || '—')}</span> <span class="muted-sub">(${s.battery_given_soc ?? '—'}%)</span></td>
                  <td><span class="mono">${esc(s.battery_returned_uid || '—')}</span> <span class="muted-sub">(${s.battery_returned_soc ?? '—'}%)</span></td>
                  <td class="mono">${s.duration_seconds ? `${s.duration_seconds}s` : '—'}</td>
                  <td><strong>${s.amount_charged === 0 ? 'Plan Covered' : fmtCurrency(s.amount_charged)}</strong></td>
                  <td class="muted-sub">${fmtDate(s.swap_completed_at)}</td>
                </tr>
              `).join('') : '<tr><td colspan="8" class="empty-state">No swaps completed yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      ` : state.ledgerTab === 'charging' ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Session</th><th>Battery</th><th>Station &amp; Bay</th><th>Start SOC</th><th>Current / End SOC</th><th>Energy Delivered</th><th>Status</th><th>Started</th></tr>
            </thead>
            <tbody>
              ${sessions.length ? sessions.map((cs) => `
                <tr>
                  <td class="mono">#${cs.id}</td>
                  <td><strong class="mono">${esc(cs.battery_uid)}</strong></td>
                  <td>${esc(cs.station_name)} • Bay #${cs.slot_number || '—'}</td>
                  <td class="mono">${cs.soc_start}%</td>
                  <td class="mono">${cs.is_completed ? `${cs.soc_end ?? '—'}%` : `${cs.current_soc ?? '—'}%`}</td>
                  <td class="mono">${cs.energy_delivered_kwh} kWh</td>
                  <td><span class="badge ${cs.is_completed ? 'badge-success' : 'badge-info'}">${cs.is_completed ? 'Completed' : 'Charging'}</span></td>
                  <td class="muted-sub">${fmtDate(cs.started_at)}</td>
                </tr>
              `).join('') : '<tr><td colspan="8" class="empty-state">No charging sessions recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      ` : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>TX ID</th><th>Customer</th><th>Type</th><th>Amount</th><th>Status</th><th>Gateway Ref</th><th>Description</th><th>Time</th></tr>
            </thead>
            <tbody>
              ${txs.length ? txs.map((t) => `
                <tr>
                  <td class="mono">#${t.id}</td>
                  <td><strong>${esc(t.customer_name)}</strong><div class="muted-sub">${esc(t.customer_email)}</div></td>
                  <td><span class="badge badge-muted">${t.transaction_type}</span></td>
                  <td><strong>${fmtCurrency(t.amount_inr)}</strong></td>
                  <td><span class="badge ${badgeClass(t.status)}">${t.status}</span></td>
                  <td class="mono" style="font-size:11.5px;">${esc(t.gateway_reference || '—')}</td>
                  <td>${esc(t.description)}</td>
                  <td class="muted-sub">${fmtDate(t.created_at)}</td>
                </tr>
              `).join('') : '<tr><td colspan="8" class="empty-state">No financial transactions recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      `}
    </section>
  `;
}

// ── Modals & Slide-Over Drawer ────────────────────────────────────────────────
async function openExecuteSwapModal(reservationId) {
  const res = state.reservations.find((r) => r.id === reservationId);
  if (!res) return;

  try {
    const rack = await operatorApi.stationRack(res.station_id);
    const compatibleSlots = rack.slots.filter(
      (s) => s.status === 'AVAILABLE' && s.battery && s.battery.battery_type === res.vehicle?.battery_type
    );
    const emptySlots = rack.slots.filter((s) => s.status === 'EMPTY');
    let selectedSlotId = compatibleSlots[0]?.id || null;

    openModal(`Swap Battery — Booking #${res.id}`, `
      <div class="kv-grid">
        <div class="kv-box"><span>Customer</span><strong>${esc(res.customer?.full_name)}</strong></div>
        <div class="kv-box"><span>Vehicle &amp; Battery Type</span><strong>${esc(res.vehicle?.make)} ${esc(res.vehicle?.model)} • ${esc(res.vehicle?.battery_type)}</strong></div>
      </div>

      <div class="swap-split">
        <div>
          <label style="font-size:12px;font-weight:700;display:block;margin-bottom:8px;">Step 1: Choose Charged Battery for Customer</label>
          <div class="slot-pick-list" id="swap-slot-list">
            ${compatibleSlots.length ? compatibleSlots.map((sl, idx) => `
              <div class="slot-pick-item ${idx === 0 ? 'selected' : ''}" data-pick-out-slot="${sl.id}">
                <div>
                  <strong class="mono">Slot ${sl.slot_number} • ${esc(sl.battery.battery_uid)}</strong>
                  <div class="muted-sub">Health ${sl.battery.soh}% • ${sl.battery.telemetry?.temperature ?? 28}°C</div>
                </div>
                <span class="badge badge-success">${sl.battery.soc}% Charge</span>
              </div>
            `).join('') : '<div class="alert-inline">No charged compatible batteries ready in this station!</div>'}
          </div>
        </div>

        <div class="login-form">
          <div class="form-group">
            <label for="swap-ret-uid">Step 2: Returned Used Battery ID</label>
            <input id="swap-ret-uid" value="${esc(res.customer_current_battery?.battery_uid || '')}" placeholder="Auto-detected or type BAT-XXXX" />
          </div>
          <div class="form-group">
            <label for="swap-ret-soc">Returned Battery Charge (%)</label>
            <input id="swap-ret-soc" type="number" min="0" max="100" step="0.5" value="${res.customer_current_battery ? Math.min(45, res.customer_current_battery.soc) : 22}" />
          </div>
          <div class="form-group">
            <label for="swap-ret-slot">Place Returned Battery In Slot</label>
            <select id="swap-ret-slot">
              <option value="">Reuse Outgoing Slot (Recommended)</option>
              ${emptySlots.map((es) => `<option value="${es.id}">Empty Slot ${es.slot_number}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px;">
        <button type="button" class="btn btn-outline" id="swap-modal-cancel">Cancel</button>
        <button type="button" class="btn btn-primary" id="swap-modal-confirm" ${compatibleSlots.length ? '' : 'disabled'}>Complete Battery Swap</button>
      </div>
    `);

    document.querySelectorAll('[data-pick-out-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        document.querySelectorAll('[data-pick-out-slot]').forEach((n) => n.classList.remove('selected'));
        el.classList.add('selected');
        selectedSlotId = Number(el.dataset.pickOutSlot);
      });
    });

    $('swap-modal-cancel').addEventListener('click', closeModal);
    $('swap-modal-confirm').addEventListener('click', async () => {
      const btn = $('swap-modal-confirm');
      btn.disabled = true;
      btn.textContent = 'Swapping...';
      try {
        const retSlot = $('swap-ret-slot').value;
        const result = await operatorApi.completeSwap(res.id, {
          outgoing_slot_id: selectedSlotId,
          returned_battery_uid: $('swap-ret-uid').value.trim() || null,
          returned_battery_soc: Number($('swap-ret-soc').value || 22),
          return_slot_id: retSlot ? Number(retSlot) : null,
        });
        closeModal();
        toast(`Swap #${result.swap_id} completed! Given ${result.battery_given_uid} (${result.battery_given_soc}% SOC)`, 'success');
        await loadActiveView();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Complete Battery Swap';
      }
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function openNewBookingModal() {
  try {
    const customers = await operatorApi.customers();
    const defaultStationId = state.selectedStationId || state.stations[0]?.id;
    if (!customers.length) {
      toast('No registered customers found.', 'error');
      return;
    }

    openModal('New Customer Booking', `
      <form id="op-booking-form" class="login-form">
        <div class="form-group">
          <label for="ob-station">EV Station (Sonitpur)</label>
          <select id="ob-station" required>
            ${state.stations.filter((s) => s.status === 'ACTIVE').map((s) => `
              <option value="${s.id}" ${s.id === defaultStationId ? 'selected' : ''}>${esc(s.name)} (${s.available_capacity} slots open)</option>
            `).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="ob-customer">Customer</label>
          <select id="ob-customer" required>
            ${customers.map((c) => `
              <option value="${c.id}">${esc(c.full_name)} (${esc(c.email)})${c.active_plan ? ` — ${esc(c.active_plan)}` : ''}</option>
            `).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="ob-vehicle">Customer Vehicle</label>
          <select id="ob-vehicle" required></select>
        </div>

        <div class="form-group">
          <label for="ob-offset">Arrival Window</label>
          <select id="ob-offset">
            <option value="15">In 15 minutes</option>
            <option value="30">In 30 minutes</option>
            <option value="60">In 1 hour</option>
          </select>
        </div>

        <div class="form-group">
          <label for="ob-notes">Notes (Optional)</label>
          <input id="ob-notes" placeholder="e.g., Phone booking / Priority arrival" />
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
          <button type="button" class="btn btn-outline" id="ob-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Confirm Booking</button>
        </div>
      </form>
    `);

    const populateVehicles = () => {
      const cid = Number($('ob-customer').value);
      const cust = customers.find((c) => c.id === cid);
      $('ob-vehicle').innerHTML = (cust?.vehicles || []).map((v) => `
        <option value="${v.id}">${esc(v.make)} ${esc(v.model)} (${esc(v.license_plate)}) — ${esc(v.battery_type)}</option>
      `).join('');
    };
    populateVehicles();
    $('ob-customer').addEventListener('change', populateVehicles);
    $('ob-cancel').addEventListener('click', closeModal);

    $('op-booking-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await operatorApi.createReservation({
          station_id: Number($('ob-station').value),
          customer_id: Number($('ob-customer').value),
          vehicle_id: Number($('ob-vehicle').value),
          scheduled_offset_minutes: Number($('ob-offset').value || 15),
          notes: $('ob-notes').value.trim() || null,
        });
        closeModal();
        toast(`Booking #${res.id} created for ${res.customer_name} at ${res.station_name}`, 'success');
        await loadActiveView();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function openWalkInSwapModal() {
  try {
    const customers = await operatorApi.customers();
    const defaultStationId = state.selectedStationId || state.stations[0]?.id;
    if (!customers.length) {
      toast('No registered customers found for walk-in swap.', 'error');
      return;
    }

    openModal('Walk-In Battery Swap Desk', `
      <form id="walkin-form" class="login-form">
        <div class="form-group">
          <label for="wi-station">Swap Station</label>
          <select id="wi-station" required>
            ${state.stations.filter((s) => s.status === 'ACTIVE').map((s) => `
              <option value="${s.id}" ${s.id === defaultStationId ? 'selected' : ''}>${esc(s.name)} (${s.available_batteries} ready)</option>
            `).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="wi-customer">Customer</label>
          <select id="wi-customer" required>
            ${customers.map((c) => `
              <option value="${c.id}">${esc(c.full_name)} (${esc(c.email)})${c.active_plan ? ` — ${esc(c.active_plan)}` : ''}</option>
            `).join('')}
          </select>
        </div>

        <div class="form-group">
          <label for="wi-vehicle">Customer Vehicle</label>
          <select id="wi-vehicle" required></select>
        </div>

        <div class="form-group">
          <label for="wi-ret-soc">Returned Depleted Battery SOC (%)</label>
          <input id="wi-ret-soc" type="number" min="0" max="100" value="20" required />
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
          <button type="button" class="btn btn-outline" id="wi-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Complete Walk-In Swap</button>
        </div>
      </form>
    `);

    const populateVehicles = () => {
      const cid = Number($('wi-customer').value);
      const cust = customers.find((c) => c.id === cid);
      const vSelect = $('wi-vehicle');
      vSelect.innerHTML = (cust?.vehicles || []).map((v) => `
        <option value="${v.id}">${esc(v.make)} ${esc(v.model)} (${esc(v.license_plate)}) — ${esc(v.battery_type)}</option>
      `).join('');
    };
    populateVehicles();
    $('wi-customer').addEventListener('change', populateVehicles);
    $('wi-cancel').addEventListener('click', closeModal);

    $('walkin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await operatorApi.walkInSwap({
          station_id: Number($('wi-station').value),
          customer_id: Number($('wi-customer').value),
          vehicle_id: Number($('wi-vehicle').value),
          returned_battery_soc: Number($('wi-ret-soc').value || 20),
        });
        closeModal();
        toast(`Walk-in swap #${res.swap_id} completed! Outgoing ${res.battery_given_uid} (${fmtCurrency(res.amount_charged)})`, 'success');
        await loadActiveView();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function openDockBatteryModal(stationId, slotId, slotNumber) {
  try {
    const allBats = await operatorApi.batteries();
    const undocked = allBats.filter((b) => b.location.type !== 'STATION_SLOT' && b.status !== 'RETIRED');

    openModal(`Dock Battery into Bay #${String(slotNumber).padStart(2, '0')}`, `
      <form id="dock-form" class="login-form">
        <div class="form-group">
          <label for="dock-uid-select">Select Available / Unassigned Pack</label>
          <select id="dock-uid-select" ${undocked.length ? '' : 'disabled'}>
            ${undocked.length ? undocked.map((b) => `
              <option value="${esc(b.battery_uid)}">${esc(b.battery_uid)} — ${b.soc}% SOC • ${b.soh}% SOH (${b.status})</option>
            `).join('') : '<option value="">No undocked batteries available</option>'}
          </select>
        </div>
        <div class="form-group">
          <label for="dock-uid-manual">Or Enter Battery UID Manually</label>
          <input id="dock-uid-manual" placeholder="e.g. BAT-0029" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-outline" id="dock-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Dock &amp; Start Charging</button>
        </div>
      </form>
    `);
    $('dock-cancel').addEventListener('click', closeModal);
    $('dock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const uid = $('dock-uid-manual').value.trim() || $('dock-uid-select').value;
      if (!uid) {
        toast('Please specify a Battery UID', 'error');
        return;
      }
      try {
        await operatorApi.slotAction(stationId, slotId, { action: 'DOCK_BATTERY', battery_uid: uid });
        closeModal();
        toast(`Docked ${uid} into Bay #${slotNumber}`, 'success');
        await loadActiveView();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

function openCommissionBatteryModal() {
  const defaultStationId = state.selectedStationId || '';
  const nextUid = `BAT-${String((state.batteries?.length || 30) + 1).padStart(4, '0')}`;
  openModal('Commission New Battery Pack', `
    <form id="commission-form" class="login-form">
      <div class="grid-equal">
        <div class="form-group">
          <label for="cb-uid">Battery UID</label>
          <input id="cb-uid" value="${esc(nextUid)}" required />
        </div>
        <div class="form-group">
          <label for="cb-type">Chemistry Spec</label>
          <select id="cb-type">
            <option value="LFP_48V_30AH">LFP_48V_30AH (1.44 kWh)</option>
            <option value="LFP_48V_20AH">LFP_48V_20AH (0.96 kWh)</option>
            <option value="LFP_60V_40AH">LFP_60V_40AH (2.40 kWh)</option>
          </select>
        </div>
      </div>
      <div class="grid-equal">
        <div class="form-group">
          <label for="cb-soc">Initial SOC (%)</label>
          <input id="cb-soc" type="number" min="0" max="100" value="98" required />
        </div>
        <div class="form-group">
          <label for="cb-station">Auto-Dock into Empty Bay (Optional)</label>
          <select id="cb-station">
            <option value="">Keep in Central Depot Inventory</option>
            ${state.stations.map((s) => `<option value="${s.id}" ${s.id === defaultStationId ? 'selected' : ''}>${esc(s.name)} (${s.empty_slots} empty)</option>`).join('')}
          </select>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
        <button type="button" class="btn btn-outline" id="cb-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">Commission Pack</button>
      </div>
    </form>
  `);
  $('cb-cancel').addEventListener('click', closeModal);
  $('commission-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const stVal = $('cb-station').value;
    try {
      const created = await operatorApi.commissionBattery({
        battery_uid: $('cb-uid').value.trim(),
        battery_type: $('cb-type').value,
        soc: Number($('cb-soc').value),
        station_id: stVal ? Number(stVal) : null,
      });
      closeModal();
      toast(`Commissioned ${created.battery_uid} (${created.status})`, 'success');
      await loadActiveView();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

async function openBatteryDrawer(batteryId) {
  $('drawer-backdrop').classList.remove('hidden');
  $('battery-drawer').classList.remove('hidden');
  $('drawer-title').textContent = 'Loading...';
  $('drawer-body').innerHTML = '<div class="empty-state">Fetching BMS passport &amp; telemetry...</div>';

  try {
    const data = await operatorApi.batteryDetail(batteryId);
    const p = data.passport;
    $('drawer-title').textContent = `${p.battery_uid} • ${p.model_name}`;

    $('drawer-body').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <span class="badge ${badgeClass(p.status)}">${p.status}</span>
        <span class="muted-sub">${p.station_name ? `${esc(p.station_name)} • Bay #${p.slot_number}` : 'Deployed in Customer Vehicle'}</span>
      </div>

      <div class="kv-grid">
        <div class="kv-box"><span>State of Charge (SOC)</span><strong>${p.soc}%</strong></div>
        <div class="kv-box"><span>State of Health (SOH)</span><strong>${p.soh}%</strong></div>
        <div class="kv-box"><span>Charge Cycles</span><strong class="mono">${p.charge_cycles}</strong></div>
        <div class="kv-box"><span>Nominal Spec</span><strong>${p.nominal_voltage}V • ${p.capacity_kwh} kWh</strong></div>
        <div class="kv-box"><span>Manufacturer</span><strong>${esc(p.manufacturer)}</strong></div>
        <div class="kv-box"><span>Warranty Until</span><strong>${new Date(p.warranty_expiry).toLocaleDateString()}</strong></div>
      </div>

      <div class="panel" style="padding:14px;">
        <h4 style="font-size:13.5px;font-weight:800;">Live BMS Telemetry History</h4>
        ${renderTelemetryChart(data.telemetry)}
      </div>

      <div class="panel" style="padding:14px;">
        <h4 style="font-size:13.5px;font-weight:800;">Recent Safety Alerts (${data.alerts.length})</h4>
        ${data.alerts.length ? data.alerts.slice(0, 4).map((a) => `
          <div style="font-size:12px;padding:8px;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border);display:flex;justify-content:space-between;gap:8px;">
            <div><strong>${esc(a.alert_type)}</strong>: ${esc(a.message)}</div>
            <span class="badge ${a.is_resolved ? 'badge-success' : 'badge-danger'}">${a.is_resolved ? 'OK' : 'OPEN'}</span>
          </div>
        `).join('') : '<div class="muted-sub">No safety alerts logged for this pack.</div>'}
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;">
        ${p.status !== 'RETIRED'
          ? `<button class="btn btn-danger btn-sm" id="drawer-retire-btn">Retire Battery Pack</button>`
          : `<button class="btn btn-primary btn-sm" id="drawer-reactivate-btn">Reactivate Pack</button>`}
      </div>
    `;

    $('drawer-retire-btn')?.addEventListener('click', async () => {
      await operatorApi.updateBatteryStatus(p.id, 'RETIRED');
      toast(`${p.battery_uid} marked RETIRED`, 'info');
      closeDrawer();
      await loadActiveView(true);
    });
    $('drawer-reactivate-btn')?.addEventListener('click', async () => {
      await operatorApi.updateBatteryStatus(p.id, 'AVAILABLE');
      toast(`${p.battery_uid} reactivated`, 'success');
      closeDrawer();
      await loadActiveView(true);
    });
  } catch (err) {
    $('drawer-body').innerHTML = `<div class="alert-inline">${esc(err.message)}</div>`;
  }
}

// ── Event Binding (Delegated + Static) ────────────────────────────────────────
function bindGlobalEvents() {
  $('fill-demo-btn').addEventListener('click', () => {
    $('login-email').value = 'operator@baas.com';
    $('login-password').value = 'Operator@1234';
  });

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('login-submit');
    const errEl = $('login-error');
    errEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Authenticating...';
    try {
      const tokens = await authApi.login($('login-email').value.trim(), $('login-password').value);
      setTokens(tokens.access_token, tokens.refresh_token);
      const me = await authApi.me();
      if (!['OPERATOR', 'ADMIN'].includes(me.role)) {
        clearTokens();
        throw new Error(`Account '${me.email}' has role ${me.role}. Station Operator access required.`);
      }
      await enterConsole(me);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In to Station Console';
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    if (state.wsClient) state.wsClient.close();
    if (state.autoTickTimer) clearInterval(state.autoTickTimer);
    if (state.liveSyncTimer) clearInterval(state.liveSyncTimer);
    state.didInitialStationPick = false;
    await authApi.logout();
    showLogin();
  });

  document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('mobile-menu-btn').addEventListener('click', () => {
    document.querySelector('.sidebar').classList.toggle('open');
  });

  $('station-select').addEventListener('change', (e) => {
    state.selectedStationId = e.target.value ? Number(e.target.value) : null;
    if (state.wsClient && state.selectedStationId) {
      state.wsClient.subscribeStation(state.selectedStationId);
    }
    loadActiveView();
  });

  $('theme-toggle-btn').addEventListener('click', () => {
    state.isDark = !state.isDark;
    localStorage.setItem('baas_op_theme', state.isDark ? 'dark' : 'light');
    applyTheme();
  });

  $('sim-tick-btn').addEventListener('click', async () => {
    try {
      const res = await operatorApi.simTick();
      toast(`Simulated BMS tick across ${res.updated_batteries} active batteries`, 'success');
      await loadActiveView(true);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('auto-tick-btn').addEventListener('click', () => {
    const dot = $('auto-tick-dot');
    if (state.autoTickTimer) {
      clearInterval(state.autoTickTimer);
      state.autoTickTimer = null;
      dot.classList.remove('active');
      toast('Auto BMS simulator paused', 'info');
    } else {
      dot.classList.add('active');
      toast('Auto BMS simulator active (10s interval)', 'success');
      state.autoTickTimer = setInterval(async () => {
        try {
          await operatorApi.simTick();
          await loadActiveView(true);
        } catch {
          // ignore background tick error
        }
      }, 10000);
    }
  });

  $('walkin-open-btn').addEventListener('click', openWalkInSwapModal);
  $('new-booking-btn').addEventListener('click', openNewBookingModal);
  $('modal-close-btn').addEventListener('click', closeModal);
  $('modal-backdrop').addEventListener('click', (e) => {
    if (e.target === $('modal-backdrop')) closeModal();
  });
  $('drawer-close-btn').addEventListener('click', closeDrawer);
  $('drawer-backdrop').addEventListener('click', closeDrawer);

  // Delegated clicks inside view-content
  $('view-content').addEventListener('click', async (e) => {
    const target = e.target.closest('[data-goto], [data-pick-station], [data-station-status], [data-slot-action], [data-open-dock], [data-inspect-battery], [data-checkin], [data-open-swap], [data-cancel-res], [data-resolve-alert], [data-res-filter], [data-bat-filter], [data-alert-mode], [data-ledger-tab], [data-delivery-status]');
    if (!target) return;

    try {
      if (target.dataset.goto) {
        switchView(target.dataset.goto);
      } else if (target.dataset.pickStation) {
        const sid = Number(target.dataset.pickStation);
        state.selectedStationId = state.selectedStationId === sid ? null : sid;
        $('station-select').value = state.selectedStationId ? String(state.selectedStationId) : '';
        await loadActiveView();
      } else if (target.dataset.stationStatus) {
        const [sid, mode] = target.dataset.stationStatus.split(':');
        await operatorApi.updateStationStatus(Number(sid), mode);
        toast(`Station status updated to ${mode}`, 'success');
        await loadActiveView(true);
      } else if (target.dataset.slotAction) {
        const [sid, slotId, action] = target.dataset.slotAction.split(':');
        await operatorApi.slotAction(Number(sid), Number(slotId), { action });
        toast(`Bay action ${action} executed`, 'success');
        await loadActiveView(true);
      } else if (target.dataset.openDock) {
        const [sid, slotId, slotNum] = target.dataset.openDock.split(':');
        await openDockBatteryModal(Number(sid), Number(slotId), Number(slotNum));
      } else if (target.dataset.inspectBattery) {
        await openBatteryDrawer(Number(target.dataset.inspectBattery));
      } else if (target.dataset.checkin) {
        await operatorApi.checkInReservation(Number(target.dataset.checkin));
        toast('Customer checked into swap bay', 'success');
        await loadActiveView(true);
      } else if (target.dataset.openSwap) {
        await openExecuteSwapModal(Number(target.dataset.openSwap));
      } else if (target.dataset.cancelRes) {
        await operatorApi.cancelReservation(Number(target.dataset.cancelRes), 'Cancelled by station operator');
        toast('Reservation cancelled & capacity restored', 'info');
        await loadActiveView(true);
      } else if (target.dataset.resolveAlert) {
        const res = await operatorApi.resolveAlert(Number(target.dataset.resolveAlert));
        toast(`Alert resolved${res.restored_battery_status ? ` • Pack -> ${res.restored_battery_status}` : ''}`, 'success');
        await loadActiveView(true);
      } else if (target.dataset.resFilter) {
        state.reservationFilter = target.dataset.resFilter;
        await renderSwapsView();
      } else if (target.dataset.batFilter !== undefined) {
        state.batteryFilter = target.dataset.batFilter;
        await renderBatteriesView();
      } else if (target.dataset.alertMode) {
        state.alertsActiveOnly = target.dataset.alertMode === 'true';
        await renderSafetyView();
      } else if (target.dataset.ledgerTab) {
        state.ledgerTab = target.dataset.ledgerTab;
        await renderLedgerView();
      } else if (target.dataset.deliveryStatus) {
        const [reqId, nextStatus] = target.dataset.deliveryStatus.split(':');
        await operatorApi.updateServiceRequestStatus(Number(reqId), nextStatus);
        toast(`Emergency delivery #${reqId} marked ${nextStatus}`, 'success');
        await loadActiveView(true);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

boot();
