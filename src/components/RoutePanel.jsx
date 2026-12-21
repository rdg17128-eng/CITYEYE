import React from "react";
import {
  extractRouteSteps,
  formatArrivalTime,
  formatDistance,
  formatDuration,
  stepInstruction,
} from "../utils/geo.js";

const MODES = [
  { key: "driving", label: "Drive" },
  { key: "cycling", label: "Cycle" },
  { key: "walking", label: "Walk" },
];

export default function RoutePanel({
  travelMode,
  routes,
  selectedRouteIdx,
  activeStepIdx,
  isNavigating,
  loadingRoutes,
  hasDest,
  onModeChange,
  onCalculate,
  onStart,
  onReset,
  onSelectRoute,
  onSaveDestination,
  onShareLocation,
  onShareDestination,
}) {
  const activeRoute = routes[selectedRouteIdx];
  const steps = extractRouteSteps(activeRoute);
  const fastestDur = routes[0]?.duration || 0;
  const shortestDist = routes.length ? Math.min(...routes.map((r) => r.distance)) : 0;

  return (
    <>
      <div className="mode-row">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`mode-btn${travelMode === m.key ? " active" : ""}`}
            onClick={() => onModeChange(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="action-row">
        <button type="button" className="btn btn-primary" disabled={loadingRoutes || !hasDest} onClick={onCalculate}>
          {loadingRoutes ? "Routing..." : "Directions"}
        </button>
        <button type="button" className="btn btn-success" disabled={loadingRoutes || !hasDest} onClick={onStart}>
          {isNavigating ? "Restart" : "Start"}
        </button>
        <button type="button" className="btn btn-outline" style={{ flex: 0.55 }} onClick={onReset}>
          Clear
        </button>
      </div>

      <div className="utility-row">
        <button type="button" className="mini-btn" disabled={!hasDest} onClick={onSaveDestination}>★ Save Dest</button>
        <button type="button" className="mini-btn" onClick={onShareLocation}>Share Location</button>
        <button type="button" className="mini-btn" disabled={!hasDest} onClick={onShareDestination}>Share Route</button>
      </div>

      {activeRoute && (
        <div className="route-card">
          <div className="routes-heading">
            {routes.length > 1
              ? `${routes.length} Road Routes — Click any route to switch`
              : "Recommended Road Route"}
          </div>

          <div className="routes-picker">
            {routes.map((r, idx) => {
              const isFastest = idx === 0;
              const isShortest = r.distance === shortestDist && routes.length > 1;
              const delta = Math.round((r.duration - fastestDur) / 60);
              const via =
                r.legs?.[0]?.summary ||
                (r.legs?.[0]?.steps?.[1]?.name ? `via ${r.legs[0].steps[1].name}` : `Route Option ${idx + 1}`);
              return (
                <button
                  key={idx}
                  type="button"
                  className={`route-option${idx === selectedRouteIdx ? " selected" : ""}`}
                  onClick={() => onSelectRoute(idx)}
                >
                  <div className="route-opt-left">
                    <span className="route-opt-title">
                      Route {idx + 1}
                      {isFastest && <span className="route-opt-badge">Fastest</span>}
                      {!isFastest && isShortest && <span className="route-opt-badge short">Shortest</span>}
                      {!isFastest && !isShortest && delta > 0 && <span className="route-opt-badge delta">+{delta} min</span>}
                    </span>
                    <span className="route-opt-sub">{via}</span>
                  </div>
                  <div className="route-opt-right">
                    <div className="route-opt-time">{formatDuration(r.duration)}</div>
                    <div className="route-opt-km">{formatDistance(r.distance)}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="route-metrics">
            <div>
              <div className="metric-val">{formatDuration(activeRoute.duration)}</div>
              <div className="metric-lbl">ETA · Arrive {formatArrivalTime(activeRoute.duration)}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="metric-val">{formatDistance(activeRoute.distance)}</div>
              <div className="metric-lbl">Road Distance</div>
            </div>
          </div>

          <div className="steps-list">
            {steps.map((st, idx) => (
              <div key={idx} className={`step-item${idx === activeStepIdx ? " active" : ""}`}>
                <span className="step-num">{idx + 1}</span>
                <div>
                  <span>{stepInstruction(st)}</span>
                  <span className="step-dist">{formatDistance(st.distance)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
