export function createUserIndicatorElement() {
  const el = document.createElement("div");
  el.className = "user-3d-marker";
  el.title = "Your Current Location (Drag to set manually)";
  el.innerHTML = `
    <div class="user-sonar"></div>
    <div class="user-orbit-ring"></div>
    <div class="user-shadow"></div>
    <div class="user-heading-cone" id="user-heading-cone">
      <svg width="72" height="72" viewBox="0 0 72 72">
        <defs>
          <linearGradient id="coneGradNew" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.65"/>
            <stop offset="100%" stop-color="#2563EB" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <path d="M36 2 L50 32 L22 32 Z" fill="url(#coneGradNew)"/>
      </svg>
    </div>
    <div class="user-3d-avatar">
      <svg width="50" height="54" viewBox="0 0 52 56" fill="none">
        <defs>
          <linearGradient id="discTop" x1="10" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="50%" stop-color="#E2E8F0"/>
            <stop offset="100%" stop-color="#94A3B8"/>
          </linearGradient>
          <linearGradient id="discRim" x1="26" y1="22" x2="26" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1E3A8A"/>
            <stop offset="100%" stop-color="#0A1626"/>
          </linearGradient>
          <linearGradient id="arrowBlue" x1="16" y1="10" x2="26" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#60A5FA"/>
            <stop offset="100%" stop-color="#2563EB"/>
          </linearGradient>
          <linearGradient id="arrowGreen" x1="26" y1="8" x2="36" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#34D399"/>
            <stop offset="100%" stop-color="#059669"/>
          </linearGradient>
        </defs>
        <ellipse cx="26" cy="36" rx="17.5" ry="11.5" fill="url(#discRim)"/>
        <ellipse cx="26" cy="31" rx="17.5" ry="11.5" fill="url(#discTop)" stroke="#142B4A" stroke-width="1.8"/>
        <ellipse cx="26" cy="31" rx="12.5" ry="8" fill="#0F2138"/>
        <path d="M26 7 L14 33 L26 27.5 Z" fill="url(#arrowBlue)" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M26 7 L38 33 L26 27.5 Z" fill="url(#arrowGreen)" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="26" cy="13" r="2.2" fill="#FFFFFF"/>
        <circle cx="26" cy="27.5" r="2.5" fill="#60A5FA" stroke="#FFFFFF" stroke-width="1"/>
      </svg>
    </div>
  `;
  return el;
}

export function createDestinationElement() {
  const el = document.createElement("div");
  el.className = "dest-3d-marker";
  el.title = "Destination (Click for info · Double-click to zoom)";
  el.innerHTML = `
    <div class="dest-ring"></div>
    <svg class="dest-pin-svg" width="42" height="50" viewBox="0 0 44 52" fill="none">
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

export function createStopElement(index) {
  const el = document.createElement("div");
  el.className = "stop-pin";
  el.textContent = String(index + 1);
  el.title = `Stop ${index + 1}`;
  return el;
}

export function createTempPinElement() {
  const el = document.createElement("div");
  el.className = "temp-pin";
  el.innerHTML = `
    <svg width="28" height="34" viewBox="0 0 28 34" fill="none">
      <path d="M14 1C6.8 1 1 6.7 1 13.7C1 22.8 14 33 14 33C14 33 27 22.8 27 13.7C27 6.7 21.2 1 14 1Z" fill="#142B4A" stroke="#FFFFFF" stroke-width="1.8"/>
      <circle cx="14" cy="13.5" r="4.8" fill="#60A5FA"/>
    </svg>
  `;
  return el;
}

const NEARBY_COLORS = {
  restaurant: { bg: "#ea580c", glyph: "R" },
  hospital: { bg: "#dc2626", glyph: "H" },
  fuel: { bg: "#16a36a", glyph: "F" },
  atm: { bg: "#2563eb", glyph: "$" },
  hotel: { bg: "#7c3aed", glyph: "B" },
};

export function createNearbyPinElement(type) {
  const meta = NEARBY_COLORS[type] || { bg: "#142b4a", glyph: "•" };
  const el = document.createElement("div");
  el.className = "nearby-pin";
  el.style.background = meta.bg;
  el.textContent = meta.glyph;
  return el;
}
