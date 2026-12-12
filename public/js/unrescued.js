// Live map of ONLY the victims who are not rescued yet.
// The query asks Firestore for status Pending/Assigned, so a rescued victim vanishes from the map automatically.
import * as cloud from './cloud.js';
import { requireRescue, wireLogout } from './rescue-auth.js';
import { escapeHtml, timeAgo, toMillis, initMap, PRIORITY_COLORS } from './common.js';

const $ = (id) => document.getElementById(id);

const user = await requireRescue();
wireLogout();
$('who').textContent = user.name;

const map = initMap('bigmap');
const victimLayer = L.layerGroup().addTo(map);
const teamLayer = L.layerGroup().addTo(map);
let waiting = [];
let teams = [];
let fitted = false;

cloud.watchUnrescued((list) => { waiting = list; render(); }, (e) => { $('stats').textContent = 'Error: ' + e.message; });
cloud.watchTeams((list) => { teams = list; render(); }, console.warn);
setInterval(render, 30000);

function render() {
  const withGps = waiting.filter((r) => r.location);
  $('stats').innerHTML =
    `<div class="stat"><b>${waiting.length}</b>Waiting for rescue</div>` +
    `<div class="stat"><b>${waiting.filter((r) => r.priority === 'Critical').length}</b>Critical</div>` +
    `<div class="stat"><b>${withGps.length}</b>With live GPS</div>` +
    `<div class="stat"><b>${waiting.length - withGps.length}</b>No GPS shared</div>`;

  victimLayer.clearLayers();
  teamLayer.clearLayers();
  const points = [];
  for (const r of withGps) {
    const color = PRIORITY_COLORS[r.priority] || '#6b7280';
    L.circleMarker([r.location.lat, r.location.lng], { radius: 10, color, fillColor: color, fillOpacity: 0.8, weight: 2 })
      .bindPopup(
        `<b>${escapeHtml(r.name)}</b> (${escapeHtml(r.priority)})<br>${escapeHtml(r.disasterType)}, ${r.peopleAffected} people<br>` +
        `${escapeHtml(r.description)}<br><small>Location updated ${timeAgo(toMillis(r.locationUpdatedAt))}</small><br>` +
        `<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${r.location.lat},${r.location.lng}">Navigate</a>`
      )
      .addTo(victimLayer);
    points.push([r.location.lat, r.location.lng]);
  }
  for (const t of teams.filter((x) => isFinite(x.lat) && isFinite(x.lng))) {
    L.circleMarker([t.lat, t.lng], { radius: 9, color: '#2563eb', fillColor: '#2563eb', fillOpacity: 0.9, weight: 3 })
      .bindTooltip(escapeHtml(t.name), { permanent: true, direction: 'top', offset: [0, -8] })
      .addTo(teamLayer);
    points.push([t.lat, t.lng]);
  }
  if (!fitted && points.length) {
    map.fitBounds(points, { padding: [40, 40], maxZoom: 14 });
    fitted = true;
  }
}
