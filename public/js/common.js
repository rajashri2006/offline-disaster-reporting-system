// Small helpers shared by every page.

export const PRIORITY_COLORS = { Critical: '#b91c1c', High: '#f97316', Normal: '#6b7280' };
export const PRIORITY_ORDER = { Critical: 0, High: 1, Normal: 2 };

export function classifyPriority({ peopleAffected, injuries, immediateDanger, disasterType }) {
  let score = 0;
  const people = Number(peopleAffected) || 1;
  if (injuries === 'severe') score += 5;
  else if (injuries === 'minor') score += 2;
  if (immediateDanger) score += 4;
  if (people >= 10) score += 3;
  else if (people >= 4) score += 2;
  else if (people >= 2) score += 1;
  if (disasterType === 'fire' || disasterType === 'building-collapse') score += 1;
  if (score >= 6) return 'Critical';
  if (score >= 3) return 'High';
  return 'Normal';
}

export function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Distance between two {lat,lng} points in kilometres.
export function haversineKm(a, b) {
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function toMillis(t) {
  if (!t) return null;
  if (typeof t.toMillis === 'function') return t.toMillis();
  return typeof t === 'number' ? t : null;
}

export function timeAgo(ms) {
  if (!ms) return 'unknown';
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' d ago';
}

export function formatKm(km) {
  return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km';
}

// Leaflet is loaded as a normal <script> so `L` is a global.
export function initMap(elementId) {
  const map = L.map(elementId).setView([20.5937, 78.9629], 5); // India
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);
  return map;
}
