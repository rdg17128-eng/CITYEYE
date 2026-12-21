export function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const lat1 = a.lat * toRad;
  const lat2 = b.lat * toRad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function calcBearing(a, b) {
  const toRad = Math.PI / 180;
  const dLng = (b.lng - a.lng) * toRad;
  const lat1 = a.lat * toRad;
  const lat2 = b.lat * toRad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Builds a GeoJSON Polygon approximating a GPS accuracy circle in meters
export function makeAccuracyCircle(lng, lat, radiusMeters, steps = 48) {
  const r = Math.max(8, Math.min(radiusMeters || 0, 2000));
  const coords = [];
  const dLat = r / 111320;
  const dLng = r / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    coords.push([lng + Math.cos(theta) * dLng, lat + Math.sin(theta) * dLat]);
  }
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [coords] },
    properties: { radius: r },
  };
}

// Shortest distance from a point {lng, lat} to a polyline [[lng, lat], ...] in meters
export function distanceToPolylineMeters(pt, coords) {
  if (!coords || coords.length < 2) return Infinity;
  const toRad = Math.PI / 180;
  const cosLat = Math.cos(pt.lat * toRad);
  const px = pt.lng * 111320 * cosLat;
  const py = pt.lat * 111320;
  let minD = Infinity;

  for (let i = 0; i < coords.length - 1; i++) {
    const ax = coords[i][0] * 111320 * cosLat;
    const ay = coords[i][1] * 111320;
    const bx = coords[i + 1][0] * 111320 * cosLat;
    const by = coords[i + 1][1] * 111320;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const d = Math.hypot(px - cx, py - cy);
    if (d < minD) minD = d;
  }
  return minD;
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return "—";
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(2)} km`;
}

export function formatArrivalTime(secondsFromNow) {
  const arrival = new Date(Date.now() + secondsFromNow * 1000);
  return arrival.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function extractRouteSteps(route) {
  return (route?.legs || []).flatMap((leg) => leg.steps || []);
}

export function stepInstruction(step) {
  const m = step?.maneuver || {};
  const type = m.type || "continue";
  const mod = m.modifier ? ` ${m.modifier}` : "";
  const road = step?.name ? ` onto ${step.name}` : "";
  if (type === "depart") return `Head${mod}${road || " toward destination"}`;
  if (type === "arrive") return "Arrive at your destination";
  if (type === "roundabout") return `Take roundabout${road}`;
  if (type === "rotary") return `Enter rotary${road}`;
  if (type === "turn") return `Turn${mod}${road}`;
  if (type === "merge") return `Merge${mod}${road}`;
  if (type === "fork") return `Keep${mod}${road}`;
  return `${type.charAt(0).toUpperCase() + type.slice(1)}${mod}${road}`;
}

export function stepArrow(step) {
  const mod = step?.maneuver?.modifier || "";
  if (step?.maneuver?.type === "arrive") return "★";
  if (mod.includes("uturn")) return "↶";
  if (mod.includes("left")) return "↰";
  if (mod.includes("right")) return "↱";
  return "↑";
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

export function totalMeasuredMeters(points) {
  let sum = 0;
  for (let i = 0; i < points.length - 1; i++) {
    sum += haversineMeters(points[i], points[i + 1]);
  }
  return sum;
}
