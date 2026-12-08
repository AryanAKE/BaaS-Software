/**
 * VoltSwap Ops — Interactive Lightweight SVG Charts (Zero External Dependencies)
 */

export function renderDailySwapsChart(buckets) {
  if (!buckets || !buckets.length) {
    return '<div class="empty-state">No swap history data available yet.</div>';
  }

  const width = 520;
  const height = 190;
  const pad = { top: 20, right: 16, bottom: 32, left: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = Math.max(4, ...buckets.map((b) => b.swaps));
  const barGap = 14;
  const barW = Math.max(18, (innerW - barGap * (buckets.length - 1)) / buckets.length);

  const gridLines = [0, 0.5, 1].map((frac) => {
    const y = pad.top + innerH - frac * innerH;
    const val = Math.round(frac * maxVal);
    return `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-weight="600">${val}</text>
    `;
  }).join('');

  const bars = buckets.map((b, i) => {
    const x = pad.left + i * (barW + barGap);
    const barH = Math.max(4, (b.swaps / maxVal) * innerH);
    const y = pad.top + innerH - barH;
    const isToday = i === buckets.length - 1;
    return `
      <g>
        <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="6"
              fill="${isToday ? 'var(--primary)' : 'var(--primary-soft)'}"
              stroke="${isToday ? 'none' : 'var(--primary)'}" stroke-width="${isToday ? 0 : 1}" />
        <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="var(--text-secondary)" font-size="11" font-weight="700">${b.swaps}</text>
        <text x="${x + barW / 2}" y="${height - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="600">${b.label}</text>
      </g>
    `;
  }).join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block; max-height:210px;">
      ${gridLines}
      ${bars}
    </svg>
  `;
}

export function renderTelemetryChart(records) {
  if (!records || records.length < 2) {
    return '<div class="empty-state">Run a simulator tick to generate live BMS telemetry points.</div>';
  }

  const width = 490;
  const height = 180;
  const pad = { top: 18, right: 38, bottom: 26, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const n = records.length;
  const xFor = (i) => pad.left + (i / (n - 1)) * innerW;
  const ySoc = (soc) => pad.top + innerH - (Math.max(0, Math.min(100, soc)) / 100) * innerH;
  const temps = records.map((r) => r.temperature);
  const minT = Math.min(20, ...temps);
  const maxT = Math.max(60, ...temps);
  const yTemp = (t) => pad.top + innerH - ((t - minT) / Math.max(1, maxT - minT)) * innerH;

  const socPoints = records.map((r, i) => `${xFor(i).toFixed(1)},${ySoc(r.soc).toFixed(1)}`).join(' ');
  const tempPoints = records.map((r, i) => `${xFor(i).toFixed(1)},${yTemp(r.temperature).toFixed(1)}`).join(' ');

  const areaPath = `M ${xFor(0).toFixed(1)},${(pad.top + innerH).toFixed(1)} L ${records
    .map((r, i) => `${xFor(i).toFixed(1)},${ySoc(r.soc).toFixed(1)}`)
    .join(' L ')} L ${xFor(n - 1).toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`;

  return `
    <div style="display:flex; gap:14px; font-size:11.5px; font-weight:700; margin-bottom:6px;">
      <span style="color:var(--primary);">● SOC (%)</span>
      <span style="color:var(--warning);">● Temp (°C)</span>
    </div>
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block;">
      <line x1="${pad.left}" y1="${pad.top}" x2="${width - pad.right}" y2="${pad.top}" stroke="var(--border)" stroke-dasharray="3 3" />
      <line x1="${pad.left}" y1="${pad.top + innerH / 2}" x2="${width - pad.right}" y2="${pad.top + innerH / 2}" stroke="var(--border)" stroke-dasharray="3 3" />
      <line x1="${pad.left}" y1="${pad.top + innerH}" x2="${width - pad.right}" y2="${pad.top + innerH}" stroke="var(--border)" />

      <text x="${pad.left - 6}" y="${pad.top + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">100%</text>
      <text x="${pad.left - 6}" y="${pad.top + innerH / 2 + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">50%</text>
      <text x="${pad.left - 6}" y="${pad.top + innerH + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10">0%</text>

      <text x="${width - pad.right + 6}" y="${pad.top + 4}" text-anchor="start" fill="var(--warning)" font-size="10">${Math.round(maxT)}°C</text>
      <text x="${width - pad.right + 6}" y="${pad.top + innerH + 4}" text-anchor="start" fill="var(--warning)" font-size="10">${Math.round(minT)}°C</text>

      <path d="${areaPath}" fill="var(--primary-soft)" opacity="0.55" />
      <polyline fill="none" stroke="var(--primary)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${socPoints}" />
      <polyline fill="none" stroke="var(--warning)" stroke-width="2" stroke-dasharray="4 2" stroke-linejoin="round" points="${tempPoints}" />
    </svg>
  `;
}
