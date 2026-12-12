// Rescue dashboard: live reports, victim GPS + rescue team GPS on one map, status actions.
import * as cloud from './cloud.js';
import { requireRescue, wireLogout } from './rescue-auth.js';
import {
  escapeHtml, haversineKm, formatKm, timeAgo, toMillis, initMap, PRIORITY_COLORS, PRIORITY_ORDER,
} from './common.js';

const $ = (id) => document.getElementById(id);
const TEAM_FRESH_MS = 10 * 60 * 1000; // a team location older than 10 minutes is shown as stale

const user = await requireRescue();
wireLogout();
$('who').textContent = user.name;

const map = initMap('map');
const victimLayer = L.layerGroup().addTo(map);
const teamLayer = L.layerGroup().addTo(map);
let routeLine = null;
let reports = [];
let teams = [];
let myPos = null;
let selectedId = null;
let fitted = false;

// ---------------- share my team's live GPS ----------------
let watchId = null;
let lastTeamPush = 0;
$('shareBtn').addEventListener('click', () => {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    myPos = null;
    cloud.removeTeamLocation(user.uid).catch(console.warn);
    $('shareBtn').textContent = 'Share my team location';
    $('teamMsg').textContent = '';
    render();
    return;
  }
  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      myPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      $('teamMsg').textContent = 'Your location is visible to other rescue members.';
      if (Date.now() - lastTeamPush > 10000) {
        lastTeamPush = Date.now();
        cloud.writeTeamLocation(user, myPos).catch(console.warn);
      }
      render();
    },
    (err) => alert('Could not get your location: ' + err.message),
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
  );
  $('shareBtn').textContent = 'Stop sharing my location';
});

// ---------------- live data ----------------
cloud.watchReports(
  (list) => { reports = list; render(); },
  (e) => { $('teamMsg').textContent = 'Cannot load reports: ' + e.message; }
);
cloud.watchTeams((list) => { teams = list; render(); }, console.warn);
$('fStatus').addEventListener('change', render);
setInterval(render, 30000); // refresh "x min ago" labels

// ---------------- helpers ----------------
function freshTeams() {
  return teams.filter((t) => isFinite(t.lat) && isFinite(t.lng));
}

function nearestTeam(r) {
  if (!r.location) return null;
  let best = null;
  for (const t of freshTeams()) {
    const km = haversineKm(r.location, t);
    if (!best || km < best.km) best = { team: t, km };
  }
  return best;
}

function visibleReports() {
  const f = $('fStatus').value;
  return reports
    .filter((r) => (f === 'all' ? true : f === 'open' ? r.status !== 'Resolved' : r.status === f))
    .sort(
      (a, b) =>
        PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
        (toMillis(b.receivedAt) || 0) - (toMillis(a.receivedAt) || 0)
    );
}

// ---------------- rendering ----------------
function render() {
  const list = visibleReports();

  const open = reports.filter((r) => r.status !== 'Resolved');
  $('stats').innerHTML =
    ['Critical', 'High', 'Normal']
      .map((p) => `<div class="stat"><b>${open.filter((r) => r.priority === p).length}</b>${p} open</div>`)
      .join('') +
    `<div class="stat"><b>${reports.filter((r) => r.status === 'Resolved').length}</b>Rescued</div>` +
    `<div class="stat"><b>${freshTeams().length}</b>Teams on map</div>`;

  $('list').innerHTML = list.length ? list.map(card).join('') : '<p class="muted">No reports match.</p>';

  // map markers
  victimLayer.clearLayers();
  teamLayer.clearLayers();
  const points = [];
  for (const r of list) {
    if (!r.location) continue;
    const color = r.status === 'Resolved' ? '#16a34a' : PRIORITY_COLORS[r.priority] || '#6b7280';
    const m = L.circleMarker([r.location.lat, r.location.lng], {
      radius: r.id === selectedId ? 13 : 9, color, fillColor: color, fillOpacity: 0.75, weight: r.id === selectedId ? 4 : 2,
    }).addTo(victimLayer);
    m.bindPopup(
      `<b>${escapeHtml(r.name)}</b><br>${escapeHtml(r.disasterType)} - ${escapeHtml(r.priority)}<br>` +
      `${escapeHtml(r.description)}<br><small>Location updated ${timeAgo(toMillis(r.locationUpdatedAt))}</small>`
    );
    m.on('click', () => select(r.id, false));
    points.push([r.location.lat, r.location.lng]);
  }
  for (const t of freshTeams()) {
    const stale = Date.now() - (toMillis(t.updatedAt) || 0) > TEAM_FRESH_MS;
    const color = stale ? '#9ca3af' : '#2563eb';
    L.circleMarker([t.lat, t.lng], { radius: 9, color, fillColor: color, fillOpacity: 0.9, weight: 3 })
      .bindTooltip(escapeHtml(t.name) + (stale ? ' (stale)' : ''), { permanent: true, direction: 'top', offset: [0, -8] })
      .addTo(teamLayer);
    points.push([t.lat, t.lng]);
  }
  drawRoute();
  if (!fitted && points.length) {
    map.fitBounds(points, { padding: [40, 40], maxZoom: 14 });
    fitted = true;
  }
}

// Dashed line from the selected victim to the nearest rescue team.
function drawRoute() {
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  const r = reports.find((x) => x.id === selectedId);
  if (!r || !r.location) return;
  const near = nearestTeam(r);
  if (!near) return;
  routeLine = L.polyline([[r.location.lat, r.location.lng], [near.team.lat, near.team.lng]], {
    color: '#2563eb', dashArray: '6 8', weight: 3,
  }).addTo(map);
}

function card(r) {
  const near = nearestTeam(r);
  const mine = myPos && r.location ? haversineKm(myPos, r.location) : null;
  const loc = r.location
    ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${r.location.lat},${r.location.lng}">Navigate</a>
       (${r.location.lat.toFixed(5)}, ${r.location.lng.toFixed(5)}), updated ${timeAgo(toMillis(r.locationUpdatedAt))}`
    : 'No GPS shared';
  return `<div class="card ${r.id === selectedId ? 'selected' : ''}" data-select="${escapeHtml(r.id)}">
    <div class="row"><strong>${escapeHtml(r.disasterType)} - ${escapeHtml(r.name)}</strong>
      <span class="chip p-${escapeHtml(r.priority)}">${escapeHtml(r.priority)}</span></div>
    <p>${escapeHtml(r.description)}</p>
    <p class="muted">${r.peopleAffected} people - injuries: ${escapeHtml(r.injuries)}${r.immediateDanger ? ' - <b>IMMEDIATE DANGER</b>' : ''}<br>
      Phone: ${escapeHtml(r.phone) || 'n/a'}<br>
      Location: ${loc}
      ${mine !== null ? `<br>From you: <b>${formatKm(mine)}</b>` : ''}
      ${near ? `<br>Nearest team: ${escapeHtml(near.team.name)} (${formatKm(near.km)})` : ''}
      ${r.assignedTo ? `<br>Assigned to: <b>${escapeHtml(r.assignedTo)}</b>` : ''}</p>
    <div class="row"><span class="chip ${r.status === 'Resolved' ? 'ok' : ''}">${r.status === 'Resolved' ? 'Rescued' : escapeHtml(r.status)}</span>
      <span>
        ${r.status === 'Resolved'
          ? `<button class="secondary small" data-act="reopen" data-id="${escapeHtml(r.id)}">Reopen</button>`
          : `<button class="secondary small" data-act="assign" data-id="${escapeHtml(r.id)}">Assign to my team</button>
             <button class="primary small" data-act="rescued" data-id="${escapeHtml(r.id)}">Mark rescued</button>`}
      </span></div>
  </div>`;
}

function select(id, pan = true) {
  selectedId = id;
  const r = reports.find((x) => x.id === id);
  if (pan && r && r.location) map.setView([r.location.lat, r.location.lng], Math.max(map.getZoom(), 15));
  render();
}

// One click handler for the whole list (buttons and cards).
$('list').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  try {
    if (btn) {
      const id = btn.dataset.id;
      if (btn.dataset.act === 'assign') await cloud.assignReport(id, user.name);
      else if (btn.dataset.act === 'rescued') await cloud.markRescued(id, user.uid);
      else if (btn.dataset.act === 'reopen') await cloud.reopenReport(id);
      return;
    }
    if (e.target.closest('a')) return;
    const c = e.target.closest('[data-select]');
    if (c) select(c.dataset.select);
  } catch (err) {
    alert('Action failed: ' + err.message);
  }
});
