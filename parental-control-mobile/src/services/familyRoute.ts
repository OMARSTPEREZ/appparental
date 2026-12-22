import type { LocationData } from '../types';

export function validPoint(p: LocationData) {
  return !!p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180 &&
    Number.isFinite(p.timestamp) && (p.accuracy == null ||
      (Number.isFinite(p.accuracy) && p.accuracy >= 0));
}
export function recent(p: LocationData | null, now = Date.now()) {
  return !!p && validPoint(p) && now - p.timestamp < 120000 && p.timestamp <= now + 30000;
}
export function directions(p: LocationData, waze = false) {
  if (!recent(p)) throw Error('Expired');
  const coords = encodeURIComponent(p.latitude + ',' + p.longitude);
  return waze ? 'https://www.waze.com/ul?ll=' + coords + '&navigate=yes'
    : 'https://www.google.com/maps/dir/?api=1&destination=' + coords + '&dir_action=navigate';
}
