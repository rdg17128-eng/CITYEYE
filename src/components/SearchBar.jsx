import React, { useRef, useState } from "react";
import { api } from "../services/api.js";

function AutocompleteField({
  dotClass,
  value,
  placeholder,
  proximity,
  recent,
  onChangeText,
  onSelectPlace,
  rightAction,
}) {
  const [results, setResults] = useState([]);
  const [focused, setFocused] = useState(false);
  const timerRef = useRef(null);

  const handleInput = (val) => {
    onChangeText(val);
    clearTimeout(timerRef.current);
    if (val.trim().length < 2) {
      setResults([]);
      return;
    }
    timerRef.current = setTimeout(async () => {
      const feats = await api.geocode(val, proximity);
      setResults(feats);
    }, 240);
  };

  const showRecent = focused && value.trim().length < 2 && recent?.length > 0;
  const showResults = focused && results.length > 0;

  return (
    <div className="input-wrap">
      <div className="input-group">
        <span className={dotClass} />
        <input
          value={value}
          placeholder={placeholder}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 180)}
          onChange={(e) => handleInput(e.target.value)}
        />
        {rightAction}
      </div>

      {showResults && (
        <div className="suggestions">
          {results.map((f, i) => (
            <button
              key={f.id || i}
              type="button"
              className="suggestion-item"
              onMouseDown={(e) => {
                e.preventDefault();
                setResults([]);
                setFocused(false);
                onSelectPlace({
                  lng: f.center[0],
                  lat: f.center[1],
                  label: f.place_name || f.text,
                });
              }}
            >
              <span className="suggestion-name">{f.text || f.place_name}</span>
              <span className="suggestion-sub">{f.place_name}</span>
            </button>
          ))}
        </div>
      )}

      {showRecent && (
        <div className="suggestions">
          <div className="sug-header">Recent Searches</div>
          {recent.slice(0, 5).map((r, i) => (
            <button
              key={i}
              type="button"
              className="suggestion-item"
              onMouseDown={(e) => {
                e.preventDefault();
                setFocused(false);
                onSelectPlace({ lng: r.lng, lat: r.lat, label: r.label });
              }}
            >
              <span className="suggestion-name">{r.label}</span>
              <span className="suggestion-sub">{r.lat.toFixed(4)}, {r.lng.toFixed(4)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SearchBar({
  fromQuery,
  destQuery,
  stops,
  proximity,
  recent,
  onFromText,
  onDestText,
  onSelectFrom,
  onSelectDest,
  onStopText,
  onSelectStop,
  onAddStop,
  onRemoveStop,
  onSwap,
  onLocate,
}) {
  return (
    <div className="search-stack">
      <AutocompleteField
        dotClass="dot-from"
        value={fromQuery}
        placeholder="Choose starting point (or GPS)"
        proximity={proximity}
        recent={recent}
        onChangeText={onFromText}
        onSelectPlace={onSelectFrom}
        rightAction={
          <button type="button" className="icon-btn" title="Use live GPS location" onClick={onLocate}>
            ◎
          </button>
        }
      />

      {stops.map((st, idx) => (
        <AutocompleteField
          key={st.id}
          dotClass="dot-stop"
          value={st.query}
          placeholder={`Stop ${idx + 1} (intermediate stop)`}
          proximity={proximity}
          recent={recent}
          onChangeText={(val) => onStopText(st.id, val)}
          onSelectPlace={(pt) => onSelectStop(st.id, pt)}
          rightAction={
            <button type="button" className="icon-btn" title="Remove stop" onClick={() => onRemoveStop(st.id)}>
              ✕
            </button>
          }
        />
      ))}

      <AutocompleteField
        dotClass="dot-dest"
        value={destQuery}
        placeholder="Search destination (city, road, landmark)..."
        proximity={proximity}
        recent={recent}
        onChangeText={onDestText}
        onSelectPlace={onSelectDest}
        rightAction={
          <button type="button" className="icon-btn" title="Swap start & destination" onClick={onSwap}>
            ⇅
          </button>
        }
      />

      <button type="button" className="add-stop-btn" onClick={onAddStop}>
        + Add intermediate stop
      </button>
    </div>
  );
}
