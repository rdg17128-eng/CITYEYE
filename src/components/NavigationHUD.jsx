import React from "react";

export default function NavigationHUD({
  navState,
  isPaused,
  voiceOn,
  offRoute,
  arrived,
  onTogglePause,
  onToggleVoice,
  onRecenter,
  onEnd,
}) {
  return (
    <div className={`nav-banner${arrived ? " arrived" : ""}`}>
      <div className="nav-arrow">{arrived ? "★" : navState.arrow}</div>
      <div className="nav-copy">
        <div className="nav-instruction">
          <span className={`gps-dot${isPaused ? " paused" : ""}`} />
          {arrived ? "You have arrived at your destination!" : navState.title}
        </div>
        <div className="nav-meta">
          {offRoute ? "Off route detected — recalculating..." : navState.meta}
        </div>
      </div>
      <div className="nav-controls">
        <button type="button" className="nav-ctl-btn" onClick={onToggleVoice} title="Toggle voice instructions">
          {voiceOn ? "Voice" : "Muted"}
        </button>
        {!arrived && (
          <button type="button" className="nav-ctl-btn" onClick={onTogglePause}>
            {isPaused ? "Resume" : "Pause"}
          </button>
        )}
        <button type="button" className="nav-ctl-btn" onClick={onRecenter}>Center</button>
        <button type="button" className="nav-ctl-btn end" onClick={onEnd}>End</button>
      </div>
    </div>
  );
}
