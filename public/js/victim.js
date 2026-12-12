// Victim page: save locally first -> sync to Firebase when online -> share live GPS -> watch status.
import { classifyPriority, escapeHtml } from './common.js';
import { ReportDB } from './db.js';

const $ = (id) => document.getElementById(id);

let currentLocation = null; // latest GPS fix
let watchId = null;
let lastPushAt = 0;
let cloudPromise = null;
let syncing = false;
const statusWatchers = new Map(); // report id -> unsubscribe function

// Firebase is loaded lazily and only when online, so the form always works offline.
function loadCloud() {
  if (!cloudPromise) {
    cloudPromise = import('./cloud.js').catch((e) => {
      cloudPromise = null;
      throw e;
    });
  }
  return cloudPromise;
}

// A cloud call must never hang forever on a bad connection.
const withTimeout = (p, ms = 15000) =>
  Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

// ---------------- connectivity badge ----------------
function updateNetBadge() {
  const badge = $('netBadge');
  if (navigator.onLine) {
    badge.textContent = 'Online';
    badge.className = 'badge online';
  } else {
    badge.textContent = 'Offline - reports will be saved on this device';
    badge.className = 'badge offline';
  }
}

// ---------------- live GPS ----------------
function toggleGps() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    $('gpsBtn').textContent = 'Share my live GPS location';
    $('locStatus').textContent = 'Live location sharing stopped.';
    return;
  }
  if (!navigator.geolocation) {
    $('locStatus').textContent = 'GPS is not supported on this device.';
    return;
  }
  $('locStatus').textContent = 'Getting location...';
  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      currentLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      $('locStatus').textContent = `Live location on: ${currentLocation.lat.toFixed(5)}, ${currentLocation.lng.toFixed(5)} (accuracy ~${Math.round(currentLocation.accuracy)} m)`;
      pushLocation();
    },
    (err) => {
      $('locStatus').textContent = 'Could not get location (' + err.message + '). You can still submit and describe where you are.';
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
  );
  $('gpsBtn').textContent = 'Stop sharing live location';
}

// Every ~10 s: store the newest position on the device, and upload it for reports already in the cloud.
async function pushLocation() {
  if (!currentLocation) return;
  const now = Date.now();
  if (now - lastPushAt < 10000) return;
  lastPushAt = now;

  const loc = { ...currentLocation };
  const active = (await ReportDB.getAll()).filter((r) => r.status !== 'Resolved' && r.syncState !== 'rejected');
  for (const r of active) await ReportDB.patch(r.id, (x) => { x.location = loc; });

  if (!navigator.onLine) return;
  const synced = active.filter((r) => r.syncState === 'synced');
  if (!synced.length) return;
  try {
    const cloud = await loadCloud();
    for (const r of synced) await withTimeout(cloud.updateReportLocation(r.id, loc));
  } catch (e) {
    console.warn('location upload failed', e);
  }
}

// ---------------- sync to Firebase ----------------
async function syncPending() {
  if (syncing || !navigator.onLine) return;
  const pending = (await ReportDB.getAll()).filter((r) => r.syncState === 'pending');
  if (pending.length) {
    syncing = true;
    try {
      const cloud = await loadCloud();
      const uid = await withTimeout(cloud.ensureAnonymous());
      for (const r of pending) {
        try {
          await withTimeout(cloud.sendReport(r, uid));
          await ReportDB.patch(r.id, (x) => { x.syncState = 'synced'; x.ownerUid = uid; });
        } catch (e) {
          if (e && e.code === 'permission-denied') {
            await ReportDB.patch(r.id, (x) => { x.syncState = 'rejected'; });
          } else {
            break; // network problem: try again later
          }
        }
      }
    } catch (e) {
      console.warn('sync failed', e);
    } finally {
      syncing = false;
    }
  }
  await watchStatuses();
  renderReports();
}

// Listen live to every synced, unrescued report so the victim sees "Assigned" / "Rescued" instantly.
async function watchStatuses() {
  if (!navigator.onLine) return;
  const mine = (await ReportDB.getAll()).filter((r) => r.syncState === 'synced' && r.status !== 'Resolved');
  if (!mine.length) return;
  try {
    const cloud = await loadCloud();
    for (const r of mine) {
      if (statusWatchers.has(r.id)) continue;
      const unsub = cloud.watchReport(r.id, async (data) => {
        await ReportDB.patch(r.id, (x) => { x.status = data.status; x.assignedTo = data.assignedTo || ''; });
        if (data.status === 'Resolved') {
          unsub();
          statusWatchers.delete(r.id);
        }
        renderReports();
      });
      statusWatchers.set(r.id, unsub);
    }
  } catch (e) {
    console.warn('status watch failed', e);
  }
}

// ---------------- rendering ----------------
function statusText(r) {
  if (r.syncState !== 'synced') return '';
  if (r.status === 'Resolved') return 'Marked rescued. Stay safe!';
  if (r.status === 'Assigned') return 'Rescue team assigned' + (r.assignedTo ? ': ' + r.assignedTo : '');
  return 'Waiting for a rescue team';
}

async function renderReports() {
  const all = (await ReportDB.getAll()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const box = $('myReports');
  if (!all.length) {
    box.innerHTML = '<p class="muted">No reports from this device yet.</p>';
    return;
  }
  box.innerHTML = all
    .map((r) => {
      const sync =
        r.syncState === 'synced'
          ? '<span class="chip ok">Sent to rescue team</span>'
          : r.syncState === 'rejected'
          ? '<span class="chip bad">Rejected - please resubmit</span>'
          : '<span class="chip wait">Saved on device - waiting for internet</span>';
      return `<div class="card">
        <div class="row"><strong>${escapeHtml(r.disasterType)}</strong>
          <span class="chip p-${escapeHtml(r.priority || 'Normal')}">${escapeHtml(r.priority || 'Normal')}</span></div>
        <p>${escapeHtml(r.description)}</p>
        <div class="row">${sync}<span class="chip ${r.status === 'Resolved' ? 'ok' : ''}">${escapeHtml(statusText(r) || 'Pending')}</span></div>
        <small class="muted">${new Date(r.createdAt).toLocaleString()}</small>
      </div>`;
    })
    .join('');
}

// ---------------- form ----------------
function formData() {
  return {
    name: $('name').value.trim(),
    phone: $('phone').value.trim(),
    disasterType: $('disasterType').value,
    peopleAffected: parseInt($('peopleAffected').value, 10) || 1,
    injuries: $('injuries').value,
    immediateDanger: $('immediateDanger').checked,
    description: $('description').value.trim(),
  };
}

function updatePreview() {
  $('priorityPreview').textContent = classifyPriority(formData());
}

async function onSubmit(e) {
  e.preventDefault();
  const f = formData();
  if (!f.name || !f.description) return;
  const report = {
    ...f,
    id: newId(),
    createdAt: new Date().toISOString(),
    location: currentLocation ? { ...currentLocation } : null,
    priority: classifyPriority(f),
    status: 'Pending',
    syncState: 'pending',
  };
  await ReportDB.put(report); // ALWAYS saved on the device first
  $('msg').textContent = navigator.onLine
    ? 'Report saved. Sending to the rescue team...'
    : 'No internet. Your report is saved on this device and will be sent automatically when you are back online.';
  $('reportForm').reset();
  updatePreview();
  await renderReports();
  syncPending();
}

window.addEventListener('online', () => { updateNetBadge(); syncPending(); });
window.addEventListener('offline', updateNetBadge);

updateNetBadge();
$('reportForm').addEventListener('submit', onSubmit);
$('reportForm').addEventListener('input', updatePreview);
$('gpsBtn').addEventListener('click', toggleGps);
updatePreview();
renderReports();
syncPending();
setInterval(syncPending, 30000); // retry every 30 s in case the "online" event was missed

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker failed', e));
}
