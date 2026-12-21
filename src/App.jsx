import React, { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import {
  calcBearing,
  create3DDestElement,
  create3DUserElement,
  escapeHtml,
  formatDistance,
  formatDuration,
  haversineMeters,
  stepArrow,
  stepInstruction,
} from "./utils/mapHelpers.js";

const INITIAL_FROM = { lng: 78.4744, lat: 17.385, label: "Central Point (GPS or Drag)" };
const INITIAL_DEST = { lng: 78.4867, lat: 17.4239, label: "Necklace Road / Hussain Sagar" };

const STYLES = [
  { id: "streets-v2", label: "Streets" },
  { id: "dataviz-dark", label: "Traffic Dark" },
  { id: "hybrid", label: "Satellite" },
  { id: "topo-v2", label: "Topo" },
];

const FILTERS = [
  { key: "trafficFlow", label: "Traffic Flow", color: "#ef4444" },
  { key: "incidents", label: "Accidents & Jams", color: "#dc2626" },
  { key: "roadwork", label: "Road Closures", color: "#d97706" },
  { key: "signals", label: "Signal Alerts", color: "#7c3aed" },
  { key: "civic", label: "Civic Hazards", color: "#0284c7" },
  { key: "buildings3d", label: "3D Buildings", color: "#142b4a" },
];

export default function App() {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const fromMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const destPopupRef = useRef(null);
  const routePillMarkersRef = useRef([]);
  const filterMarkersRef = useRef({ incidents: [], roadwork: [], signals: [], civic: [] });
  const watchIdRef = useRef(null);
  const lastLiveCoordRef = useRef(null);
  const userPickedCustomFromRef = useRef(false);
  const userHasRealGPSRef = useRef(false);

  // Refs synced for MapLibre event handlers
  const fromRef = useRef(INITIAL_FROM);
  const destRef = useRef(INITIAL_DEST);
  const routesRef = useRef([]);
  const selectedIdxRef = useRef(0);
  const isTrackingRef = useRef(false);
  const lockedRouteRef = useRef(false);
  const travelModeRef = useRef("driving");
  const activeStyleRef = useRef("streets-v2");
  const activeFiltersRef = useRef({
    trafficFlow: false,
    incidents: false,
    roadwork: false,
    signals: false,
    civic: false,
    buildings3d: false,
  });
  const trafficDataRef = useRef(null);

  const [config, setConfig] = useState(null);
  const [fromPoint, setFromPoint] = useState(INITIAL_FROM);
  const [destPoint, setDestPoint] = useState(INITIAL_DEST);
  const [fromQuery, setFromQuery] = useState(INITIAL_FROM.label);
  const [destQuery, setDestQuery] = useState(INITIAL_DEST.label);
  const [fromSuggestions, setFromSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [travelMode, setTravelMode] = useState("driving");
  const [activeStyle, setActiveStyle] = useState("streets-v2");
  const [routes, setRoutes] = useState([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [isTracking, setIsTracking] = useState(false);
  const [navState, setNavState] = useState({ arrow: "↑", title: "", meta: "" });
  const [filters, setFilters] = useState(activeFiltersRef.current);
  const [coordsText, setCoordsText] = useState("Lat 17.38500 · Lng 78.48670");
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => { fromRef.current = fromPoint; }, [fromPoint]);
  useEffect(() => { destRef.current = destPoint; }, [destPoint]);
  useEffect(() => { routesRef.current = routes; }, [routes]);
  useEffect(() => { selectedIdxRef.current = selectedRouteIdx; }, [selectedRouteIdx]);
  useEffect(() => { isTrackingRef.current = isTracking; }, [isTracking]);
  useEffect(() => { travelModeRef.current = travelMode; }, [travelMode]);
  useEffect(() => { activeStyleRef.current = activeStyle; }, [activeStyle]);
  useEffect(() => { activeFiltersRef.current = filters; }, [filters]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2400);
  }, []);

  // Load config & demo traffic from Node.js backend
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((data) => setConfig(data))
      .catch(() => setErrorMsg("Failed to load server config."));
    fetch("/api/traffic")
      .then((r) => r.json())
      .then((data) => { trafficDataRef.current = data; })
      .catch(() => {});
  }, []);

  const clearRoutePills = useCallback(() => {
    routePillMarkersRef.current.forEach((m) => m.remove());
    routePillMarkersRef.current = [];
  }, []);

  const renderRouteLayers = useCallback((routeList, selIdx, tracking) => {
    const map = mapRef.current;
    clearRoutePills();
    if (!map || !routeList.length) return;

    const features = routeList.map((r, idx) => ({
      type: "Feature",
      properties: { idx, selected: idx === selIdx ? 1 : 0 },
      geometry: r.geometry,
    }));
    const geojson = { type: "FeatureCollection", features };

    if (!map.getSource("ce-route")) {
      map.addSource("ce-route", { type: "geojson", data: geojson });
      map.addLayer({
        id: "ce-route-alt-casing",
        type: "line",
        source: "ce-route",
        filter: ["==", ["get", "selected"], 0],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#1e293b", "line-width": 8, "line-opacity": 0.25 },
      });
      map.addLayer({
        id: "ce-route-alt-line",
        type: "line",
        source: "ce-route",
        filter: ["==", ["get", "selected"], 0],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#64748b", "line-width": 5, "line-opacity": 0.85 },
      });
      map.addLayer({
        id: "ce-route-casing",
        type: "line",
        source: "ce-route",
        filter: ["==", ["get", "selected"], 1],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#142B4A", "line-width": 12, "line-opacity": 0.28 },
      });
      map.addLayer({
        id: "ce-route-line",
        type: "line",
        source: "ce-route",
        filter: ["==", ["get", "selected"], 1],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": tracking ? "#16A36A" : "#2563EB",
          "line-width": 6.5,
          "line-opacity": 0.96,
        },
      });
      map.on("click", "ce-route-alt-line", (e) => {
        const idx = e.features?.[0]?.properties?.idx;
        if (typeof idx === "number") handleSelectRoute(idx, false);
      });
      map.on("mouseenter", "ce-route-alt-line", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "ce-route-alt-line", () => { map.getCanvas().style.cursor = ""; });
    } else {
      map.getSource("ce-route").setData(geojson);
      if (map.getLayer("ce-route-line")) {
        map.setPaintProperty("ce-route-line", "line-color", tracking ? "#16A36A" : "#2563EB");
      }
    }

    routeList.forEach((r, idx) => {
      const coords = r.geometry?.coordinates || [];
      if (!coords.length) return;
      const mid = coords[Math.floor(coords.length * (0.42 + idx * 0.08)) % coords.length];
      const el = document.createElement("div");
      const isSel = idx === selIdx;
      el.className = `route-pill-marker${isSel ? (tracking ? " navigating" : " selected") : ""}`;
      el.textContent = `${formatDuration(r.duration)} · ${formatDistance(r.distance)}`;
      el.title = `Select Route ${idx + 1}`;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handleSelectRoute(idx, false);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(mid).addTo(map);
      routePillMarkersRef.current.push(marker);
    });
  }, [clearRoutePills]);

  const handleSelectRoute = useCallback((idx, fit = false) => {
    const list = routesRef.current;
    if (!list[idx]) return;
    selectedIdxRef.current = idx;
    lockedRouteRef.current = true; // User explicitly locked onto this route!
    setSelectedRouteIdx(idx);
    setActiveStepIdx(0);
    renderRouteLayers(list, idx, isTrackingRef.current);
    showToast(`Route ${idx + 1} selected — Start will navigate via this route`);

    if (fit && mapRef.current) {
      const coords = list[idx].geometry.coordinates;
      const bounds = coords.reduce(
        (b, c) => b.extend(c),
        new maplibregl.LngLatBounds(coords[0], coords[0])
      );
      mapRef.current.fitBounds(bounds, {
        padding: { top: 90, right: 70, bottom: 90, left: 390 },
        pitch: 36,
        duration: 700,
      });
    }
    if (isTrackingRef.current) {
      const steps = list[idx].legs?.[0]?.steps || [];
      const first = steps[0];
      setNavState({
        arrow: stepArrow(first),
        title: first ? stepInstruction(first) : `Navigating Route ${idx + 1}`,
        meta: `Locked on Route ${idx + 1} · ${formatDistance(list[idx].distance)} · ${formatDuration(list[idx].duration)}`,
      });
    }
  }, [renderRouteLayers, showToast]);

  const fetchRoutes = useCallback(async ({ from = fromRef.current, dest = destRef.current, mode = travelModeRef.current, fit = true, keepSelected = false } = {}) => {
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({
        fromLng: String(from.lng),
        fromLat: String(from.lat),
        toLng: String(dest.lng),
        toLat: String(dest.lat),
        mode,
      });
      const res = await fetch(`/api/routes?${qs}`);
      const data = await res.json();
      if (!res.ok || !data.routes?.length) {
        throw new Error(data.error || "No route found between these points.");
      }
      const nextIdx = keepSelected && data.routes[selectedIdxRef.current] ? selectedIdxRef.current : 0;
      routesRef.current = data.routes;
      selectedIdxRef.current = nextIdx;
      setRoutes(data.routes);
      setSelectedRouteIdx(nextIdx);
      setActiveStepIdx(0);
      renderRouteLayers(data.routes, nextIdx, isTrackingRef.current);

      if (fit && mapRef.current) {
        const bounds = new maplibregl.LngLatBounds([from.lng, from.lat], [from.lng, from.lat]);
        data.routes.forEach((r) => (r.geometry?.coordinates || []).forEach((c) => bounds.extend(c)));
        mapRef.current.fitBounds(bounds, {
          padding: { top: 90, right: 70, bottom: 90, left: 390 },
          pitch: 32,
          duration: 800,
        });
      }
      return data.routes;
    } catch (err) {
      setErrorMsg(`Directions error: ${err.message}`);
      return null;
    }
  }, [renderRouteLayers]);

  const getGPSFix = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not supported in this browser."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        resolve,
        (err) => {
          if (err.code === 1) reject(new Error("Location permission denied. Allow location access and try again."));
          else if (err.code === 2) reject(new Error("GPS position unavailable. Turn on device Location services."));
          else reject(new Error("GPS request timed out."));
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
      );
    });
  }, []);

  const applyGPS = useCallback(async (lng, lat, accuracy, heading, centerMap = false) => {
    const next = { lng, lat };
    if (lastLiveCoordRef.current) {
      const bearing = typeof heading === "number" && !Number.isNaN(heading)
        ? heading
        : calcBearing(lastLiveCoordRef.current, next);
      const cone = document.getElementById("user-heading-cone");
      const rot = mapRef.current ? mapRef.current.getBearing() : 0;
      if (cone) cone.style.transform = `rotate(${bearing - rot}deg)`;
    }
    lastLiveCoordRef.current = next;
    userHasRealGPSRef.current = true;

    const pt = { lng, lat, label: `My Live Location (±${Math.round(accuracy || 0)}m)` };
    fromRef.current = pt;
    setFromPoint(pt);
    setFromQuery(pt.label);
    fromMarkerRef.current?.setLngLat([lng, lat]);
    if (centerMap && mapRef.current) {
      mapRef.current.flyTo({ center: [lng, lat], zoom: Math.max(mapRef.current.getZoom(), 14.8), pitch: 44 });
    }
    try {
      const rev = await fetch(`/api/reverse-geocode?lng=${lng}&lat=${lat}`).then((r) => r.json());
      if (rev.name && userHasRealGPSRef.current) {
        const named = { lng, lat, label: rev.name };
        fromRef.current = named;
        setFromPoint(named);
        setFromQuery(rev.name);
      }
    } catch {}
  }, []);

  const stopTracking = useCallback(() => {
    isTrackingRef.current = false;
    setIsTracking(false);
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (routesRef.current.length) {
      renderRouteLayers(routesRef.current, selectedIdxRef.current, false);
    }
    mapRef.current?.easeTo({ pitch: 32, bearing: 0, duration: 500 });
  }, [renderRouteLayers]);

  const startNavigationViaSelectedRoute = useCallback(async () => {
    setErrorMsg("");
    destPopupRef.current?.remove();

    // If user didn't drag/choose a custom From, grab fresh live GPS first
    if (!userPickedCustomFromRef.current) {
      try {
        const pos = await getGPSFix();
        await applyGPS(pos.coords.longitude, pos.coords.latitude, pos.coords.accuracy, pos.coords.heading, false);
      } catch (err) {
        setErrorMsg(err.message);
      }
    }

    // If user already picked a specific route, KEEP navigating strictly via that route!
    let routeList = routesRef.current;
    if (!routeList.length) {
      routeList = await fetchRoutes({ from: fromRef.current, dest: destRef.current, fit: false });
      if (!routeList) return;
    }

    const selIdx = selectedIdxRef.current;
    const chosen = routeList[selIdx];
    const steps = chosen?.legs?.[0]?.steps || [];

    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    isTrackingRef.current = true;
    setIsTracking(true);
    renderRouteLayers(routeList, selIdx, true);

    setNavState({
      arrow: stepArrow(steps[0]),
      title: steps[0] ? stepInstruction(steps[0]) : `Route ${selIdx + 1} Active`,
      meta: `Locked on Route ${selIdx + 1} · ${formatDistance(chosen.distance)} · waiting for real GPS movement`,
    });

    mapRef.current?.easeTo({
      center: [fromRef.current.lng, fromRef.current.lat],
      pitch: 52,
      zoom: Math.max(mapRef.current.getZoom(), 15.2),
      duration: 700,
    });

    if (!navigator.geolocation) return;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, heading, speed, accuracy } = pos.coords;
        const next = { lng, lat };

        if (lastLiveCoordRef.current && haversineMeters(lastLiveCoordRef.current, next) < 3) {
          setNavState((prev) => ({
            ...prev,
            meta: `Locked on Route ${selectedIdxRef.current + 1} · Holding (±${Math.round(accuracy || 0)}m) · move to update icon`,
          }));
          return;
        }

        // Update ONLY user's 3D icon — NEVER auto-switch away from the selected route!
        const bearing = typeof heading === "number" && !Number.isNaN(heading)
          ? heading
          : lastLiveCoordRef.current
          ? calcBearing(lastLiveCoordRef.current, next)
          : 0;
        lastLiveCoordRef.current = next;
        fromRef.current = { ...fromRef.current, lng, lat };
        fromMarkerRef.current?.setLngLat([lng, lat]);
        const cone = document.getElementById("user-heading-cone");
        if (cone && mapRef.current) cone.style.transform = `rotate(${bearing - mapRef.current.getBearing()}deg)`;

        const curRoute = routesRef.current[selectedIdxRef.current];
        const curSteps = curRoute?.legs?.[0]?.steps || [];
        let bestIdx = 0;
        let bestDist = Infinity;
        curSteps.forEach((st, idx) => {
          const loc = st.maneuver?.location;
          if (!loc) return;
          const d = haversineMeters(next, { lng: loc[0], lat: loc[1] });
          if (d < bestDist) { bestDist = d; bestIdx = idx; }
        });
        setActiveStepIdx(bestIdx);
        const remDist = haversineMeters(next, destRef.current);
        const spd = typeof speed === "number" && speed > 0.2 ? ` · ${(speed * 3.6).toFixed(0)} km/h` : "";
        setNavState({
          arrow: stepArrow(curSteps[bestIdx]),
          title: curSteps[bestIdx] ? stepInstruction(curSteps[bestIdx]) : `Route ${selectedIdxRef.current + 1}`,
          meta: remDist <= 25
            ? "Arrived at your destination!"
            : `Route ${selectedIdxRef.current + 1} · ${formatDistance(remDist)} left${spd} (±${Math.round(accuracy || 0)}m)`,
        });
        mapRef.current?.easeTo({ center: [lng, lat], duration: 500 });
      },
      (err) => {
        setNavState((prev) => ({ ...prev, meta: `GPS blocked (${err.message}). Icon stays stationary.` }));
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  }, [applyGPS, fetchRoutes, getGPSFix, renderRouteLayers]);

  const openDestinationPopup = useCallback((pt) => {
    const map = mapRef.current;
    if (!map) return;
    destPopupRef.current?.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="popup-title">${escapeHtml(pt.label)}</div>
      <div class="popup-sub">${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}<br/>Double-tap map anytime to move destination.</div>
      <div class="popup-actions">
        <button id="pop-dir-btn" class="btn btn-primary" type="button">Directions</button>
        <button id="pop-start-btn" class="btn btn-success" type="button">Start</button>
      </div>
    `;
    const popup = new maplibregl.Popup({ offset: 50, closeButton: true, closeOnClick: false })
      .setLngLat([pt.lng, pt.lat])
      .setDOMContent(wrap)
      .addTo(map);
    destPopupRef.current = popup;

    wrap.querySelector("#pop-dir-btn").addEventListener("click", () => fetchRoutes({ fit: true }));
    wrap.querySelector("#pop-start-btn").addEventListener("click", () => startNavigationViaSelectedRoute());
  }, [fetchRoutes, startNavigationViaSelectedRoute]);

  const updateDestination = useCallback(async (lng, lat, label = "Pinned Destination") => {
    const pt = { lng, lat, label };
    destRef.current = pt;
    setDestPoint(pt);
    setDestQuery(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    destMarkerRef.current?.setLngLat([lng, lat]);
    lockedRouteRef.current = false;

    // Immediately recalculate multiple routes to the new destination!
    await fetchRoutes({ from: fromRef.current, dest: pt, fit: true });
    openDestinationPopup(pt);

    try {
      const rev = await fetch(`/api/reverse-geocode?lng=${lng}&lat=${lat}`).then((r) => r.json());
      if (rev.name && Math.abs(destRef.current.lat - lat) < 0.0001) {
        const named = { lng, lat, label: rev.name };
        destRef.current = named;
        setDestPoint(named);
        setDestQuery(rev.name);
        openDestinationPopup(named);
      }
    } catch {}
  }, [fetchRoutes, openDestinationPopup]);

  const syncTrafficLayer = useCallback(() => {
    const map = mapRef.current;
    const data = trafficDataRef.current;
    if (!map || !data) return;
    const vis = activeFiltersRef.current.trafficFlow ? "visible" : "none";
    const geojson = {
      type: "FeatureCollection",
      features: data.corridors.map((c) => ({
        type: "Feature",
        properties: { name: c.name, level: c.level, color: c.color },
        geometry: { type: "LineString", coordinates: c.coords },
      })),
    };
    if (!map.getSource("ce-traffic")) {
      map.addSource("ce-traffic", { type: "geojson", data: geojson });
      map.addLayer({
        id: "ce-traffic-casing",
        type: "line",
        source: "ce-traffic",
        layout: { "line-join": "round", "line-cap": "round", visibility: vis },
        paint: { "line-color": "#fff", "line-width": 10, "line-opacity": 0.75 },
      });
      map.addLayer({
        id: "ce-traffic-lines",
        type: "line",
        source: "ce-traffic",
        layout: { "line-join": "round", "line-cap": "round", visibility: vis },
        paint: { "line-color": ["get", "color"], "line-width": 6, "line-opacity": 0.92 },
      });
    } else {
      if (map.getLayer("ce-traffic-casing")) map.setLayoutProperty("ce-traffic-casing", "visibility", vis);
      if (map.getLayer("ce-traffic-lines")) map.setLayoutProperty("ce-traffic-lines", "visibility", vis);
    }
  }, []);

  const sync3DBuildings = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const show = activeFiltersRef.current.buildings3d;
    if (!show) {
      if (map.getLayer("ce-3d-buildings")) map.setLayoutProperty("ce-3d-buildings", "visibility", "none");
      return;
    }
    if (map.getLayer("ce-3d-buildings")) {
      map.setLayoutProperty("ce-3d-buildings", "visibility", "visible");
      map.easeTo({ pitch: Math.max(map.getPitch(), 52), duration: 500 });
      return;
    }
    const sources = map.getStyle()?.sources || {};
    const vectorSrc = Object.keys(sources).find((k) => sources[k].type === "vector");
    if (!vectorSrc) {
      setErrorMsg("3D Buildings are unavailable on this map style. Switch to Streets or Topo.");
      return;
    }
    try {
      map.addLayer({
        id: "ce-3d-buildings",
        source: vectorSrc,
        "source-layer": "building",
        type: "fill-extrusion",
        minzoom: 13.5,
        paint: {
          "fill-extrusion-color": activeStyleRef.current === "dataviz-dark" ? "#334155" : "#cbd5e1",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["get", "height"], 12],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.82,
        },
      });
      map.easeTo({ pitch: Math.max(map.getPitch(), 52), zoom: Math.max(map.getZoom(), 14.5), duration: 600 });
    } catch {
      setErrorMsg("Could not load 3D buildings on this style.");
    }
  }, []);

  const syncFilterMarkers = useCallback((key) => {
    const map = mapRef.current;
    filterMarkersRef.current[key].forEach((m) => m.remove());
    filterMarkersRef.current[key] = [];
    if (!map || !activeFiltersRef.current[key] || !trafficDataRef.current) return;
    (trafficDataRef.current.points[key] || []).forEach((pt) => {
      const el = document.createElement("div");
      el.className = "layer-pin";
      el.style.background = pt.color;
      el.textContent = pt.icon;
      const m = new maplibregl.Marker({ element: el })
        .setLngLat([pt.lng, pt.lat])
        .setPopup(new maplibregl.Popup({ offset: 18 }).setHTML(
          `<div class="popup-title">${escapeHtml(pt.title)}</div><div class="popup-sub">${escapeHtml(pt.meta)}</div>`
        ))
        .addTo(map);
      filterMarkersRef.current[key].push(m);
    });
  }, []);

  // Initialize MapLibre once config is fetched
  useEffect(() => {
    if (!config || !mapContainerRef.current || mapRef.current) return;
    const styleUrl = (id) => `https://api.maptiler.com/maps/${id}/style.json?key=${encodeURIComponent(config.maptilerKey)}`;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: styleUrl("streets-v2"),
      center: [78.4805, 17.4045],
      zoom: config.defaultZoom || 12.6,
      pitch: 32,
      doubleClickZoom: false, // Reserve double-click / double-tap ONLY for changing destination!
      antialias: true,
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.FullscreenControl(), "top-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-right");

    const fromMarker = new maplibregl.Marker({ element: create3DUserElement(), draggable: true, anchor: "bottom" })
      .setLngLat([INITIAL_FROM.lng, INITIAL_FROM.lat])
      .addTo(map);
    fromMarkerRef.current = fromMarker;

    const destEl = create3DDestElement();
    const destMarker = new maplibregl.Marker({ element: destEl, draggable: true, anchor: "bottom" })
      .setLngLat([INITIAL_DEST.lng, INITIAL_DEST.lat])
      .addTo(map);
    destMarkerRef.current = destMarker;

    destEl.addEventListener("click", (e) => {
      e.stopPropagation();
      openDestinationPopup(destRef.current);
    });

    fromMarker.on("dragend", () => {
      const p = fromMarker.getLngLat();
      userPickedCustomFromRef.current = true;
      userHasRealGPSRef.current = false;
      const pt = { lng: p.lng, lat: p.lat, label: `Custom Start (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})` };
      fromRef.current = pt;
      setFromPoint(pt);
      setFromQuery(pt.label);
      if (routesRef.current.length) fetchRoutes({ from: pt, dest: destRef.current, fit: false });
    });

    destMarker.on("dragend", () => {
      const p = destMarker.getLngLat();
      updateDestination(p.lng, p.lat, "Pinned Destination");
    });

    // DOUBLE-CLICK ONLY (desktop mouse / trackpad) moves destination & recalculates routes.
    // Single click NEVER moves the destination.
    map.on("dblclick", (e) => {
      e.preventDefault();
      updateDestination(e.lngLat.lng, e.lngLat.lat, "Pinned Destination");
      showToast("Destination updated — routes recalculated");
    });

    // Strict DOUBLE-TAP ONLY (touchscreens):
    // Requires two stationary single-finger taps within 300ms AND 24px of each other.
    // Any pan/drag, pinch, marker tap, or single touch is strictly ignored.
    let touchStartPos = null;
    let touchMoved = false;
    let lastTapPoint = null;
    let lastTapTime = 0;

    map.on("touchstart", (e) => {
      const touches = e.originalEvent?.touches || [];
      if (touches.length !== 1) {
        touchStartPos = null;
        touchMoved = true;
        return;
      }
      touchStartPos = { x: touches[0].clientX, y: touches[0].clientY };
      touchMoved = false;
    });

    map.on("touchmove", (e) => {
      if (!touchStartPos) return;
      const t = e.originalEvent?.touches?.[0];
      if (!t) return;
      if (Math.hypot(t.clientX - touchStartPos.x, t.clientY - touchStartPos.y) > 10) {
        touchMoved = true;
      }
    });

    map.on("touchend", (e) => {
      const target = e.originalEvent?.target;
      const isCanvas = target && target.tagName === "CANVAS";
      if (!isCanvas || touchMoved || !touchStartPos || (e.originalEvent?.touches?.length || 0) > 0) {
        touchStartPos = null;
        return;
      }
      const now = Date.now();
      const dt = now - lastTapTime;
      const sameSpot =
        lastTapPoint &&
        Math.hypot(touchStartPos.x - lastTapPoint.x, touchStartPos.y - lastTapPoint.y) <= 24;

      if (dt > 40 && dt <= 300 && sameSpot) {
        e.preventDefault();
        lastTapTime = 0;
        lastTapPoint = null;
        updateDestination(e.lngLat.lng, e.lngLat.lat, "Pinned Destination");
        showToast("Destination updated — routes recalculated");
      } else {
        lastTapTime = now;
        lastTapPoint = { ...touchStartPos };
      }
      touchStartPos = null;
    });

    map.on("move", () => {
      const c = map.getCenter();
      setCoordsText(`Lat ${c.lat.toFixed(5)} · Lng ${c.lng.toFixed(5)}`);
    });

    map.on("load", async () => {
      try {
        const pos = await getGPSFix();
        await applyGPS(pos.coords.longitude, pos.coords.latitude, pos.coords.accuracy, pos.coords.heading, true);
      } catch {}
      openDestinationPopup(destRef.current);
    });

    map.on("error", (e) => {
      const msg = e?.error?.message || "";
      if (msg.includes("401") || msg.includes("403")) {
        setErrorMsg("MapTiler rejected the API key (401/403). Add http://127.0.0.1:3000 to allowed origins in MapTiler Cloud.");
      }
    });

    return () => {
      stopTracking();
      map.remove();
      mapRef.current = null;
    };
  }, [config]);

  const handleStyleSwitch = (styleId) => {
    setActiveStyle(styleId);
    activeStyleRef.current = styleId;
    if (!mapRef.current || !config) return;
    mapRef.current.once("style.load", () => {
      renderRouteLayers(routesRef.current, selectedIdxRef.current, isTrackingRef.current);
      syncTrafficLayer();
      sync3DBuildings();
    });
    mapRef.current.setStyle(`https://api.maptiler.com/maps/${styleId}/style.json?key=${encodeURIComponent(config.maptilerKey)}`);
  };

  const toggleFilter = (key) => {
    const next = { ...filters, [key]: !filters[key] };
    setFilters(next);
    activeFiltersRef.current = next;
    if (key === "trafficFlow") syncTrafficLayer();
    else if (key === "buildings3d") sync3DBuildings();
    else syncFilterMarkers(key);
  };

  const handleSearch = async (value, target) => {
    if (target === "from") setFromQuery(value);
    else setDestQuery(value);
    if (value.trim().length < 2) {
      target === "from" ? setFromSuggestions([]) : setDestSuggestions([]);
      return;
    }
    const data = await fetch(`/api/geocode?q=${encodeURIComponent(value)}&proximity=${fromRef.current.lng},${fromRef.current.lat}`).then((r) => r.json());
    target === "from" ? setFromSuggestions(data.features || []) : setDestSuggestions(data.features || []);
  };

  const pickSuggestion = (feature, target) => {
    const pt = { lng: feature.center[0], lat: feature.center[1], label: feature.place_name || feature.text };
    if (target === "from") {
      userPickedCustomFromRef.current = true;
      userHasRealGPSRef.current = false;
      fromRef.current = pt;
      setFromPoint(pt);
      setFromQuery(pt.label);
      setFromSuggestions([]);
      fromMarkerRef.current?.setLngLat([pt.lng, pt.lat]);
      mapRef.current?.flyTo({ center: [pt.lng, pt.lat], zoom: 13.8 });
      if (routesRef.current.length) fetchRoutes({ from: pt, dest: destRef.current, fit: true });
    } else {
      setDestSuggestions([]);
      updateDestination(pt.lng, pt.lat, pt.label);
      mapRef.current?.flyTo({ center: [pt.lng, pt.lat], zoom: 14.2 });
    }
  };

  const handleModeChange = (mode) => {
    setTravelMode(mode);
    travelModeRef.current = mode;
    if (routesRef.current.length) fetchRoutes({ mode, fit: false });
  };

  const handleSwap = () => {
    const f = fromRef.current;
    const d = destRef.current;
    fromRef.current = d;
    destRef.current = f;
    setFromPoint(d);
    setDestPoint(f);
    setFromQuery(d.label);
    setDestQuery(f.label);
    fromMarkerRef.current?.setLngLat([d.lng, d.lat]);
    destMarkerRef.current?.setLngLat([f.lng, f.lat]);
    if (routesRef.current.length) fetchRoutes({ from: d, dest: f, fit: true });
  };

  const handleReset = () => {
    stopTracking();
    clearRoutePills();
    routesRef.current = [];
    setRoutes([]);
    setSelectedRouteIdx(0);
    setErrorMsg("");
    destPopupRef.current?.remove();
    const map = mapRef.current;
    if (map) {
      ["ce-route-line", "ce-route-casing", "ce-route-alt-line", "ce-route-alt-casing"].forEach((id) => {
        if (map.getLayer(id)) map.removeLayer(id);
      });
      if (map.getSource("ce-route")) map.removeSource("ce-route");
    }
  };

  const activeRoute = routes[selectedRouteIdx];
  const activeSteps = activeRoute?.legs?.[0]?.steps || [];
  const fastestDur = routes[0]?.duration || 0;
  const shortestDist = routes.length ? Math.min(...routes.map((r) => r.distance)) : 0;
  const anyDemoFilter = filters.trafficFlow || filters.incidents || filters.roadwork || filters.signals || filters.civic;

  return (
    <div className="app-shell">
      <div ref={mapContainerRef} className="map-container" />

      {/* Control Panel */}
      <aside className="panel">
        <div className="panel-header">
          <div className="brand">
            <span className="brand-dot" />
            <span>CivicEye 3D Map</span>
          </div>
          <span className="hint-chip">Double-tap = Dest</span>
        </div>

        {/* FROM */}
        <div className="input-wrap">
          <div className="input-group">
            <span className="dot-from" />
            <input
              value={fromQuery}
              onChange={(e) => handleSearch(e.target.value, "from")}
              placeholder="From (Your location)"
            />
            <button
              type="button"
              className="icon-btn"
              title="Use live GPS location"
              onClick={async () => {
                userPickedCustomFromRef.current = false;
                try {
                  const pos = await getGPSFix();
                  await applyGPS(pos.coords.longitude, pos.coords.latitude, pos.coords.accuracy, pos.coords.heading, true);
                  if (routesRef.current.length) fetchRoutes({ fit: true });
                } catch (err) {
                  setErrorMsg(err.message);
                }
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                <circle cx="12" cy="12" r="7" />
              </svg>
            </button>
          </div>
          {fromSuggestions.length > 0 && (
            <div className="suggestions">
              {fromSuggestions.map((f, i) => (
                <button key={i} type="button" className="suggestion-item" onClick={() => pickSuggestion(f, "from")}>
                  <span className="suggestion-name">{f.text || f.place_name}</span>
                  <span className="suggestion-sub">{f.place_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* DESTINATION */}
        <div className="input-wrap">
          <div className="input-group">
            <span className="dot-dest" />
            <input
              value={destQuery}
              onChange={(e) => handleSearch(e.target.value, "dest")}
              placeholder="Destination (or double-tap map)"
            />
            <button type="button" className="icon-btn" title="Swap From & Destination" onClick={handleSwap}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4" />
              </svg>
            </button>
          </div>
          {destSuggestions.length > 0 && (
            <div className="suggestions">
              {destSuggestions.map((f, i) => (
                <button key={i} type="button" className="suggestion-item" onClick={() => pickSuggestion(f, "dest")}>
                  <span className="suggestion-name">{f.text || f.place_name}</span>
                  <span className="suggestion-sub">{f.place_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mode-row">
          {["driving", "cycling", "walking"].map((m) => (
            <button key={m} type="button" className={`mode-btn${travelMode === m ? " active" : ""}`} onClick={() => handleModeChange(m)}>
              {m === "driving" ? "Drive" : m === "cycling" ? "Cycle" : "Walk"}
            </button>
          ))}
        </div>

        <div className="action-row">
          <button type="button" className="btn btn-primary" onClick={() => fetchRoutes({ fit: true })}>Directions</button>
          <button type="button" className="btn btn-success" onClick={startNavigationViaSelectedRoute}>Start</button>
          <button type="button" className="btn btn-outline" style={{ flex: 0.55 }} onClick={handleReset}>Reset</button>
        </div>

        {activeRoute && (
          <div className="route-card">
            <div className="routes-heading">
              {routes.length > 1 ? `${routes.length} Routes — Tap one to navigate via it` : "1 Route Found"}
            </div>
            <div className="routes-picker">
              {routes.map((r, idx) => {
                const isFastest = idx === 0;
                const isShortest = r.distance === shortestDist && routes.length > 1;
                const delta = Math.round((r.duration - fastestDur) / 60);
                const via = r.legs?.[0]?.summary || (r.legs?.[0]?.steps?.[1]?.name ? `via ${r.legs[0].steps[1].name}` : `Option ${idx + 1}`);
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`route-option${idx === selectedRouteIdx ? " selected" : ""}`}
                    onClick={() => handleSelectRoute(idx, false)}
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
                <div className="metric-lbl">Route {selectedRouteIdx + 1} · {travelMode}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="metric-val">{formatDistance(activeRoute.distance)}</div>
                <div className="metric-lbl">Kilometres</div>
              </div>
            </div>

            <div className="steps-list">
              {activeSteps.map((st, idx) => (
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
      </aside>

      {/* Filters */}
      <div className="filter-bar">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`filter-chip${filters[f.key] ? " active" : ""}`}
            onClick={() => toggleFilter(f.key)}
          >
            <span className="swatch" style={{ background: f.color }} />
            {f.label}
          </button>
        ))}
        {anyDemoFilter && <span className="demo-tag">Demo Traffic Data</span>}
      </div>

      {filters.trafficFlow && (
        <div className="traffic-legend">
          <div className="legend-title">Traffic Flow (Demo)</div>
          <div className="legend-row"><span className="legend-bar" style={{ background: "#16a36a" }} /> Free Flow</div>
          <div className="legend-row"><span className="legend-bar" style={{ background: "#f59e0b" }} /> Moderate / Slow</div>
          <div className="legend-row"><span className="legend-bar" style={{ background: "#e11d48" }} /> Heavy Congestion</div>
        </div>
      )}

      {isTracking && (
        <div className="nav-banner">
          <div className="nav-arrow">{navState.arrow}</div>
          <div>
            <div className="nav-instruction"><span className="gps-dot" />{navState.title}</div>
            <div className="nav-meta">{navState.meta}</div>
          </div>
          <div className="nav-controls">
            <button type="button" className="nav-ctl-btn" onClick={() => mapRef.current?.flyTo({ center: [fromRef.current.lng, fromRef.current.lat], zoom: 15.5, pitch: 52 })}>
              Recenter
            </button>
            <button type="button" className="nav-ctl-btn" onClick={stopTracking}>Stop</button>
          </div>
        </div>
      )}

      <div className="style-switcher">
        {STYLES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`style-btn${activeStyle === s.id ? " active" : ""}`}
            onClick={() => handleStyleSwitch(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="coords-pill">{coordsText}</div>
      {toast && <div className="toast">{toast}</div>}
      {errorMsg && <div className="error-banner">{errorMsg}</div>}
    </div>
  );
}
