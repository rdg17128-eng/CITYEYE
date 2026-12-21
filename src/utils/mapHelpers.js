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

export function formatDuration(seconds) {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(2)} km`;
}

export function stepInstruction(step) {
  const m = step?.maneuver || {};
  const type = m.type || "continue";
  const mod = m.modifier ? ` ${m.modifier}` : "";
  const road = step?.name ? ` onto ${step.name}` : "";
  if (type === "depart") return `Head${mod}${road || " toward destination"}`;
  if (type === "arrive") return "Arrive at your destination";
  if (type === "roundabout") return `Take roundabout${road}`;
  if (type === "turn") return `Turn${mod}${road}`;
  return `${type.charAt(0).toUpperCase() + type.slice(1)}${mod}${road}`;
}

export function stepArrow(step) {
  const mod = step?.maneuver?.modifier || "";
  if (step?.maneuver?.type === "arrive") return "★";
  if (mod.includes("left")) return "↰";
  if (mod.includes("right")) return "↱";
  if (mod.includes("uturn")) return "↶";
  return "↑";
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

export function create3DUserElement() {
  const el = document.createElement("div");
  el.className = "user-3d-marker";
  el.title = "Your 3D Navigator (Moves only when you physically move or drag)";
  el.innerHTML = `
    <div class="user-sonar"></div>
    <div class="user-orbit-ring"></div>
    <div class="user-shadow"></div>
    <div class="user-heading-cone" id="user-heading-cone">
      <svg width="72" height="72" viewBox="0 0 72 72">
        <defs>
          <linearGradient id="coneGradNew" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#10B981" stop-opacity="0.65"/>
            <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M36 2 L50 32 L22 32 Z" fill="url(#coneGradNew)"/>
      </svg>
    </div>
    <div class="user-3d-avatar">
      <svg width="52" height="56" viewBox="0 0 52 56" fill="none">
        <defs>
          <linearGradient id="discTop" x1="10" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="48%" stop-color="#E2E8F0"/>
            <stop offset="100%" stop-color="#94A3B8"/>
          </linearGradient>
          <linearGradient id="discRim" x1="26" y1="22" x2="26" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1E3A8A"/>
            <stop offset="100%" stop-color="#0A1626"/>
          </linearGradient>
          <linearGradient id="arrowCore" x1="26" y1="8" x2="26" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#34D399"/>
            <stop offset="55%" stop-color="#059669"/>
            <stop offset="100%" stop-color="#142B4A"/>
          </linearGradient>
          <linearGradient id="arrowShade" x1="16" y1="14" x2="26" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#60A5FA"/>
            <stop offset="100%" stop-color="#2563EB"/>
          </linearGradient>
        </defs>
        <ellipse cx="26" cy="36" rx="18" ry="12" fill="url(#discRim)"/>
        <ellipse cx="26" cy="31" rx="18" ry="12" fill="url(#discTop)" stroke="#142B4A" stroke-width="1.8"/>
        <ellipse cx="26" cy="31" rx="13" ry="8.4" fill="#0F2138"/>
        <path d="M26 7 L14 33 L26 27.5 Z" fill="url(#arrowShade)" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M26 7 L38 33 L26 27.5 Z" fill="url(#arrowCore)" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="26" cy="13" r="2.2" fill="#FFFFFF"/>
        <circle cx="26" cy="27.5" r="2.6" fill="#34D399" stroke="#FFFFFF" stroke-width="1"/>
      </svg>
    </div>
  `;
  return el;
}

export function create3DDestElement() {
  const el = document.createElement("div");
  el.className = "dest-3d-marker";
  el.title = "Destination (Click for Directions & Start · Double-tap map to move)";
  el.innerHTML = `
    <div class="dest-ring"></div>
    <svg class="dest-pin-svg" width="44" height="52" viewBox="0 0 44 52" fill="none">
      <defs>
        <linearGradient id="destGrad" x1="8" y1="2" x2="36" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FB7185"/>
          <stop offset="50%" stop-color="#E11D48"/>
          <stop offset="100%" stop-color="#881337"/>
        </linearGradient>
      </defs>
      <path d="M22 2C11.5 2 3 10.3 3 20.6C3 34.4 22 49.5 22 49.5C22 49.5 41 34.4 41 20.6C41 10.3 32.5 2 22 2Z" fill="url(#destGrad)" stroke="#FFFFFF" stroke-width="2.2"/>
      <ellipse cx="16" cy="12" rx="5.5" ry="3.2" fill="#FFFFFF" opacity="0.45" transform="rotate(-24 16 12)"/>
      <circle cx="22" cy="20" r="7.5" fill="#FFFFFF"/>
      <circle cx="22" cy="20" r="3.6" fill="#E11D48"/>
    </svg>
  `;
  return el;
}
