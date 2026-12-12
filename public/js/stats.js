// Live rescued vs unrescued statistics.
import * as cloud from './cloud.js';
import { requireRescue, wireLogout } from './rescue-auth.js';
import { escapeHtml, toMillis, PRIORITY_COLORS } from './common.js';

const $ = (id) => document.getElementById(id);

const user = await requireRescue();
wireLogout();
$('who').textContent = user.name;

cloud.watchReports(render, (e) => { $('donutLabel').textContent = 'Error'; console.warn(e); });

function bars(container, rows, colorFor) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  $(container).innerHTML = rows
    .map(
      ([label, n]) => `<div class="bar-row"><span class="bar-label">${escapeHtml(label)}</span>
        <div class="bar"><div class="bar-fill" style="width:${(n / max) * 100}%;background:${colorFor(label)}"></div></div>
        <b>${n}</b></div>`
    )
    .join('');
}

function render(reports) {
  const total = reports.length;
  const rescued = reports.filter((r) => r.status === 'Resolved');
  const waiting = reports.filter((r) => r.status !== 'Resolved');
  const pRescued = total ? Math.round((rescued.length / total) * 100) : 0;

  $('nTotal').textContent = total;
  $('nRescued').textContent = rescued.length;
  $('nWaiting').textContent = waiting.length;
  $('pRescued').textContent = pRescued;
  $('pWaiting').textContent = total ? 100 - pRescued : 0;
  $('donutLabel').textContent = total ? pRescued + '% rescued' : 'No data';
  $('donut').style.background = total
    ? `conic-gradient(#16a34a 0 ${pRescued}%, #dc2626 ${pRescued}% 100%)`
    : '#e5e7eb';

  const times = rescued
    .map((r) => (toMillis(r.rescuedAt) && toMillis(r.receivedAt) ? toMillis(r.rescuedAt) - toMillis(r.receivedAt) : null))
    .filter((t) => t !== null && t >= 0);
  if (times.length) {
    const mins = times.reduce((a, b) => a + b, 0) / times.length / 60000;
    $('avgTime').textContent = mins < 60 ? Math.round(mins) + ' min' : (mins / 60).toFixed(1) + ' h';
  } else {
    $('avgTime').textContent = '-';
  }

  bars('byPriority', ['Critical', 'High', 'Normal'].map((p) => [p, waiting.filter((r) => r.priority === p).length]), (p) => PRIORITY_COLORS[p]);
  const types = [...new Set(reports.map((r) => r.disasterType))];
  bars('byType', types.map((t) => [t, reports.filter((r) => r.disasterType === t).length]).sort((a, b) => b[1] - a[1]), () => '#2563eb');
}
