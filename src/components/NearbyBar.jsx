import React from "react";

const NEARBY_CATEGORIES = [
  { key: "fuel", label: "Petrol Bunks", color: "#16a36a" },
  { key: "restaurant", label: "Restaurants", color: "#ea580c" },
  { key: "hospital", label: "Hospitals", color: "#dc2626" },
  { key: "atm", label: "ATMs", color: "#2563eb" },
  { key: "hotel", label: "Hotels", color: "#7c3aed" },
];

export default function NearbyBar({
  activeNearby,
  loadingNearby,
  hasActiveRoute,
  trafficOn,
  buildings3dOn,
  measureMode,
  favoritesOpen,
  onToggleNearby,
  onToggleTraffic,
  onToggle3D,
  onToggleMeasure,
  onToggleFavorites,
}) {
  return (
    <div className="filter-bar" role="toolbar" aria-label="Places along route and map layers">
      {NEARBY_CATEGORIES.map((cat) => (
        <button
          key={cat.key}
          type="button"
          className={`filter-chip${activeNearby === cat.key ? " active" : ""}`}
          onClick={() => onToggleNearby(cat.key)}
          disabled={loadingNearby && activeNearby === cat.key}
          title={hasActiveRoute ? `Show ${cat.label} along your selected route` : `Show nearby ${cat.label}`}
        >
          <span className="swatch" style={{ background: cat.color }} />
          {cat.label}{hasActiveRoute && activeNearby === cat.key ? " · On Route" : ""}
        </button>
      ))}
      <button type="button" className={`filter-chip${trafficOn ? " active" : ""}`} onClick={onToggleTraffic}>
        <span className="swatch" style={{ background: "#e11d48" }} />
        Traffic (Demo)
      </button>
      <button type="button" className={`filter-chip${buildings3dOn ? " active" : ""}`} onClick={onToggle3D}>
        <span className="swatch" style={{ background: "#142b4a" }} />
        3D Buildings
      </button>
      <button type="button" className={`filter-chip${measureMode ? " active" : ""}`} onClick={onToggleMeasure}>
        Measure
      </button>
      <button type="button" className={`filter-chip${favoritesOpen ? " active" : ""}`} onClick={onToggleFavorites}>
        ★ Saved
      </button>
    </div>
  );
}
