import React, { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { api } from "./services/api.js";
import { storage } from "./services/storage.js";
import { speakInstruction, stopSpeaking } from "./services/voice.js";
import {
  calcBearing,
  distanceToPolylineMeters,
  escapeHtml,
  extractRouteSteps,
  formatArrivalTime,
  formatDistance,
  formatDuration,
  haversineMeters,
  makeAccuracyCircle,
  stepArrow,
  stepInstruction,
  totalMeasuredMeters,
} from "./utils/geo.js";
import {
  createDestinationElement,
  createNearbyPinElement,
  createStopElement,
  createTempPinElement,
  createUserIndicatorElement,
} from "./components/markers.js";
import SearchBar from "./components/SearchBar.jsx";
import NearbyBar from "./components/NearbyBar.jsx";
import RoutePanel from "./components/RoutePanel.jsx";
import NavigationHUD from "./components/NavigationHUD.jsx";
import LoginPage from "./components/LoginPage.jsx";

const STYLES = [
  { id: "streets-v2", label: "Streets" },
  { id: "dataviz-dark", label: "Traffic Dark" },
  { id: "hybrid", label: "Satellite" },
  { id: "topo-v2", label: "Topo" },
];

function MapApp({ user, onLogout }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const userMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const tempMarkerRef = useRef(null);
  const stopMarkersRef = useRef([]);
  const nearbyMarkersRef = useRef([]);
  const routePillsRef = useRef([]);
  const activePopupRef = useRef(null);
  const watchIdRef = useRef(null);
  const clickTimerRef = useRef(null);
  const lastLiveCoordRef = useRef(null);
  const lastSpokenStepRef = useRef(-1);
  const trafficDataRef = useRef(null);
  const reroutingRef = useRef(false);

  // Synced refs for MapLibre event handlers
  const fromRef = useRef(null);
  const destRef = useRef(null);
  const stopsRef = useRef([]);
  const routesRef = useRef([]);
  const selectedIdxRef = useRef(0);
  const travelModeRef = useRef("driving");
  const isNavigatingRef = useRef(false);
  const isPausedRef = useRef(false);
  const voiceOnRef = useRef(true);
  const measureModeRef = useRef(false);
  const measurePointsRef = useRef([]);
  const trafficOnRef = useRef(false);
  const buildings3dRef = useRef(false);
  const activeStyleRef = useRef("streets-v2");
  const manualFromRef = useRef(false);

  const [config, setConfig] = useState(null);
  const [fromPoint, setFromPoint] = useState(null);
  const [destPoint, setDestPoint] = useState(null);
  const [fromQuery, setFromQuery] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [stops, setStops] = useState([]);
  const [travelMode, setTravelMode] = useState("driving");
  const [activeStyle, setActiveStyle] = useState("streets-v2");
  const [routes, setRoutes] = useState([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [loadingRoutes, setLoadingRoutes] = useState(false);

  const [isNavigating, setIsNavigating] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [offRoute, setOffRoute] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [navState, setNavState] = useState({ arrow: "↑", title: "", meta: "" });

  const [trafficOn, setTrafficOn] = useState(false);
  const [buildings3dOn, setBuildings3dOn] = useState(false);
  const [activeNearby, setActiveNearby] = useState(null);
  const [nearbyPlaces, setNearbyPlaces] = useState([]);
  const [nearbyAlongRoute, setNearbyAlongRoute] = useState(false);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState([]);

  const [favorites, setFavorites] = useState(() => storage.getFavorites());
  const [recent, setRecent] = useState(() => storage.getRecent());
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [coordsText, setCoordsText] = useState("Locating...");
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => { fromRef.current = fromPoint; }, [fromPoint]);
  useEffect(() => { destRef.current = destPoint; }, [destPoint]);
  useEffect(() => { stopsRef.current = stops; }, [stops]);
  useEffect(() => { routesRef.current = routes; }, [routes]);
  useEffect(() => { selectedIdxRef.current = selectedRouteIdx; }, [selectedRouteIdx]);
  useEffect(() => { travelModeRef.current = travelMode; }, [travelMode]);
  useEffect(() => { isNavigatingRef.current = isNavigating; }, [isNavigating]);
  useEffect(() => { isPausedRef.current = isPaused; }, [isPaused]);
  useEffect(() => { voiceOnRef.current = voiceOn; }, [voiceOn]);
  useEffect(() => { measureModeRef.current = measureMode; }, [measureMode]);
  useEffect(() => { measurePointsRef.current = measurePoints; }, [measurePoints]);
  useEffect(() => { trafficOnRef.current = trafficOn; }, [trafficOn]);
  useEffect(() => { buildings3dRef.current = buildings3dOn; }, [buildings3dOn]);
  useEffect(() => { activeStyleRef.current = activeStyle; }, [activeStyle]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2600);
  }, []);

  // Load config & traffic data from backend
  useEffect(() => {
    api.config().then(setConfig).catch((e) => setErrorMsg(e.message));
    api.traffic().then((d) => { trafficDataRef.current = d; });
  }, []);

  // ---------------- Layer helpers ----------------
  const updateAccuracyCircle = useCallback((lng, lat, accuracyMeters) => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const fc = {
      type: "FeatureCollection",
      features: accuracyMeters ? [makeAccuracyCircle(lng, lat, accuracyMeters)] : [],
    };
    if (!map.getSource("ce-accuracy")) {
      map.addSource("ce-accuracy", { type: "geojson", data: fc });
      map.addLayer({
        id: "ce-accuracy-fill",
        type: "fill",
        source: "ce-accuracy",
        paint: { "fill-color": "#2563eb", "fill-opacity": 0.14 },
      });
      map.addLayer({
        id: "ce-accuracy-ring",
        type: "line",
        source: "ce-accuracy",
        paint: { "line-color": "#2563eb", "line-width": 1.5, "line-opacity": 0.45 },
      });
    } else {
      map.getSource("ce-accuracy").setData(fc);
    }
  }, []);

  const clearRoutePills = useCallback(() => {
    routePillsRef.current.forEach((m) => m.remove());
    routePillsRef.current = [];
  }, []);

  const renderRouteLayers = useCallback((routeList, selIdx, navigating) => {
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
        paint: { "line-color": "#1e293b", "line-width": 8, "line-opacity": 0.22 },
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
        paint: { "line-color": "#142B4A", "line-width": 12, "line-opacity": 0.26 },
      });
      map.addLayer({
        id: "ce-route-line",
        type: "line",
        source: "ce-route",
        filter: ["==", ["get", "selected"], 1],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": navigating ? "#16A36A" : "#2563EB",
          "line-width": 6.5,
          "line-opacity": 0.96,
        },
      });
      map.on("click", "ce-route-alt-line", (e) => {
        const idx = e.features?.[0]?.properties?.idx;
        if (typeof idx === "number") handleSelectRoute(idx);
      });
      map.on("mouseenter", "ce-route-alt-line", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "ce-route-alt-line", () => { map.getCanvas().style.cursor = ""; });
    } else {
      map.getSource("ce-route").setData(geojson);
      if (map.getLayer("ce-route-line")) {
        map.setPaintProperty("ce-route-line", "line-color", navigating ? "#16A36A" : "#2563EB");
      }
    }

    routeList.forEach((r, idx) => {
      const coords = r.geometry?.coordinates || [];
      if (!coords.length) return;
      const mid = coords[Math.floor(coords.length * (0.4 + idx * 0.08)) % coords.length];
      const el = document.createElement("div");
      const isSel = idx === selIdx;
      el.className = `route-pill-marker${isSel ? (navigating ? " navigating" : " selected") : ""}`;
      el.textContent = `${formatDuration(r.duration)} · ${formatDistance(r.distance)}`;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handleSelectRoute(idx);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(mid).addTo(map);
      routePillsRef.current.push(marker);
    });
  }, [clearRoutePills]);

  const handleSelectRoute = useCallback((idx) => {
    const list = routesRef.current;
    if (!list[idx]) return;
    selectedIdxRef.current = idx;
    setSelectedRouteIdx(idx);
    setActiveStepIdx(0);
    renderRouteLayers(list, idx, isNavigatingRef.current);

    const chosen = list[idx];
    const steps = extractRouteSteps(chosen);
    // Adjust camera only if selected route extends outside the current viewport
    const map = mapRef.current;
    if (map && chosen.geometry?.coordinates?.length) {
      const vis = map.getBounds();
      const outside = chosen.geometry.coordinates.some(([lng, lat]) => !vis.contains([lng, lat]));
      if (outside) {
        const b = chosen.geometry.coordinates.reduce(
          (acc, c) => acc.extend(c),
          new maplibregl.LngLatBounds(chosen.geometry.coordinates[0], chosen.geometry.coordinates[0])
        );
        map.fitBounds(b, { padding: { top: 80, right: 70, bottom: 100, left: 390 }, duration: 550 });
      }
    }
    if (isNavigatingRef.current) {
      const first = steps[0];
      setNavState({
        arrow: stepArrow(first),
        title: first ? stepInstruction(first) : `Route ${idx + 1}`,
        meta: `${formatDistance(chosen.distance)} left · Arrive ${formatArrivalTime(chosen.duration)}`,
      });
      speakInstruction(`Switched to route ${idx + 1}. ${first ? stepInstruction(first) : ""}`, voiceOnRef.current);
    }
    showToast(`Route ${idx + 1} selected — ${formatDuration(chosen.duration)} · ${formatDistance(chosen.distance)}`);
  }, [renderRouteLayers, showToast]);

  const syncTrafficLayer = useCallback(() => {
    const map = mapRef.current;
    const data = trafficDataRef.current;
    if (!map || !data || !map.isStyleLoaded()) return;
    const vis = trafficOnRef.current ? "visible" : "none";
    const fc = {
      type: "FeatureCollection",
      features: (data.corridors || []).map((c) => ({
        type: "Feature",
        properties: { name: c.name, level: c.level, color: c.color },
        geometry: { type: "LineString", coordinates: c.coords },
      })),
    };
    if (!map.getSource("ce-traffic")) {
      map.addSource("ce-traffic", { type: "geojson", data: fc });
      map.addLayer({
        id: "ce-traffic-casing",
        type: "line",
        source: "ce-traffic",
        layout: { "line-join": "round", "line-cap": "round", visibility: vis },
        paint: { "line-color": "#fff", "line-width": 10, "line-opacity": 0.72 },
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
    if (!map || !map.isStyleLoaded()) return;
    const show = buildings3dRef.current;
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
      setErrorMsg("3D Buildings are unavailable on this base map style.");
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
      map.easeTo({ pitch: Math.max(map.getPitch(), 52), zoom: Math.max(map.getZoom(), 14.5), duration: 550 });
    } catch {}
  }, []);

  const renderMeasureLayer = useCallback((pts) => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const fc = {
      type: "FeatureCollection",
      features: [
        ...(pts.length >= 2
          ? [{ type: "Feature", geometry: { type: "LineString", coordinates: pts.map((p) => [p.lng, p.lat]) }, properties: {} }]
          : []),
        ...pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: {} })),
      ],
    };
    if (!map.getSource("ce-measure")) {
      map.addSource("ce-measure", { type: "geojson", data: fc });
      map.addLayer({
        id: "ce-measure-line",
        type: "line",
        source: "ce-measure",
        paint: { "line-color": "#142B4A", "line-width": 3, "line-dasharray": [2, 2] },
      });
      map.addLayer({
        id: "ce-measure-pts",
        type: "circle",
        source: "ce-measure",
        filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 5, "circle-color": "#2563EB", "circle-stroke-width": 2, "circle-stroke-color": "#fff" },
      });
    } else {
      map.getSource("ce-measure").setData(fc);
    }
  }, []);

  const syncStopMarkers = useCallback((stopList) => {
    const map = mapRef.current;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];
    if (!map) return;
    stopList.forEach((st, idx) => {
      if (!st.point) return;
      const m = new maplibregl.Marker({ element: createStopElement(idx), draggable: true })
        .setLngLat([st.point.lng, st.point.lat])
        .addTo(map);
      m.on("dragend", () => {
        const p = m.getLngLat();
        setStops((prev) => prev.map((item) => (item.id === st.id ? { ...item, query: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`, point: { lng: p.lng, lat: p.lat, label: `Stop ${idx + 1}` } } : item)));
      });
      stopMarkersRef.current.push(m);
    });
  }, []);

  // ---------------- Location helpers ----------------
  const setUserMarkerAt = useCallback((lng, lat, accuracy, heading) => {
    const map = mapRef.current;
    if (!map) return;
    if (!userMarkerRef.current) {
      const m = new maplibregl.Marker({ element: createUserIndicatorElement(), draggable: true, anchor: "bottom" })
        .setLngLat([lng, lat])
        .addTo(map);
      m.on("dragend", () => {
        const p = m.getLngLat();
        manualFromRef.current = true;
        const pt = { lng: p.lng, lat: p.lat, label: `Start (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})` };
        fromRef.current = pt;
        setFromPoint(pt);
        setFromQuery(pt.label);
        updateAccuracyCircle(p.lng, p.lat, 0);
        if (destRef.current) calculateRoutes({ from: pt, fit: false });
      });
      userMarkerRef.current = m;
    } else {
      userMarkerRef.current.setLngLat([lng, lat]);
    }
    if (typeof heading === "number" && !Number.isNaN(heading)) {
      const cone = document.getElementById("user-heading-cone");
      if (cone) cone.style.transform = `rotate(${heading - map.getBearing()}deg)`;
    }
    updateAccuracyCircle(lng, lat, accuracy);
  }, [updateAccuracyCircle]);

  const getGPSFix = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error("Geolocation is not supported by this browser."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        resolve,
        (err) => {
          if (err.code === 1) reject(new Error("Location permission denied. Allow location access in browser settings or pick a starting point manually."));
          else if (err.code === 2) reject(new Error("GPS position unavailable. Enable device Location Services."));
          else reject(new Error("Location request timed out."));
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
      );
    });
  }, []);

  const locateUser = useCallback(async ({ center = true, silent = false } = {}) => {
    setErrorMsg("");
    try {
      const pos = await getGPSFix();
      const { longitude: lng, latitude: lat, accuracy, heading } = pos.coords;
      manualFromRef.current = false;
      lastLiveCoordRef.current = { lng, lat };
      setUserMarkerAt(lng, lat, accuracy, heading);
      const pt = { lng, lat, label: `My Location (±${Math.round(accuracy || 0)}m)` };
      fromRef.current = pt;
      setFromPoint(pt);
      setFromQuery(pt.label);
      if (center && mapRef.current) {
        mapRef.current.flyTo({ center: [lng, lat], zoom: Math.max(mapRef.current.getZoom(), 15), duration: 750 });
      }
      api.reverseGeocode(lng, lat).then((name) => {
        if (name && !manualFromRef.current) {
          const named = { lng, lat, label: name };
          fromRef.current = named;
          setFromPoint(named);
          setFromQuery(name);
        }
      });
      return pt;
    } catch (err) {
      if (!silent) setErrorMsg(err.message);
      return null;
    }
  }, [getGPSFix, setUserMarkerAt]);

  // ---------------- Routing engine ----------------
  const calculateRoutes = useCallback(async ({
    from = fromRef.current,
    dest = destRef.current,
    stopList = stopsRef.current,
    mode = travelModeRef.current,
    fit = true,
  } = {}) => {
    if (!from || !dest) {
      setErrorMsg("Select both a starting point and a destination to calculate road routes.");
      return null;
    }
    setErrorMsg("");
    setLoadingRoutes(true);
    try {
      const waypoints = [from, ...stopList.filter((s) => s.point).map((s) => s.point), dest];
      const list = await api.routes(waypoints, mode);
      routesRef.current = list;
      selectedIdxRef.current = 0;
      setRoutes(list);
      setSelectedRouteIdx(0);
      setActiveStepIdx(0);
      renderRouteLayers(list, 0, isNavigatingRef.current);

      if (fit && mapRef.current) {
        const bounds = new maplibregl.LngLatBounds([from.lng, from.lat], [from.lng, from.lat]);
        list.forEach((r) => (r.geometry?.coordinates || []).forEach((c) => bounds.extend(c)));
        mapRef.current.fitBounds(bounds, {
          padding: { top: 85, right: 70, bottom: 100, left: 395 },
          pitch: 28,
          duration: 800,
        });
      }
      return list;
    } catch (err) {
      setErrorMsg(err.message);
      return null;
    } finally {
      setLoadingRoutes(false);
    }
  }, [renderRouteLayers]);

  // ---------------- Destination & Popups ----------------
  const placeDestination = useCallback((pt, { route = true, remember = true } = {}) => {
    const map = mapRef.current;
    destRef.current = pt;
    setDestPoint(pt);
    setDestQuery(pt.label);
    tempMarkerRef.current?.remove();
    tempMarkerRef.current = null;
    activePopupRef.current?.remove();

    if (remember) setRecent(storage.addRecent(pt));

    if (map) {
      if (!destMarkerRef.current) {
        const el = createDestinationElement();
        const m = new maplibregl.Marker({ element: el, draggable: true, anchor: "bottom" })
          .setLngLat([pt.lng, pt.lat])
          .addTo(map);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          openDestInfoPopup(destRef.current);
        });
        el.addEventListener("dblclick", (e) => {
          e.stopPropagation();
          map.flyTo({ center: [destRef.current.lng, destRef.current.lat], zoom: Math.min(18, map.getZoom() + 2), duration: 450 });
        });
        m.on("dragend", () => {
          const p = m.getLngLat();
          placeDestination({ lng: p.lng, lat: p.lat, label: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` }, { route: true, remember: false });
        });
        destMarkerRef.current = m;
      } else {
        destMarkerRef.current.setLngLat([pt.lng, pt.lat]);
      }
    }

    if (route && fromRef.current) {
      calculateRoutes({ from: fromRef.current, dest: pt, fit: true });
    } else if (map) {
      map.flyTo({ center: [pt.lng, pt.lat], zoom: Math.max(map.getZoom(), 14), duration: 600 });
    }
  }, [calculateRoutes]);

  const shareUrlFor = useCallback((f, d) => {
    const url = new URL(window.location.href);
    url.search = "";
    if (f) url.searchParams.set("from", `${f.lat.toFixed(6)},${f.lng.toFixed(6)}`);
    if (d) url.searchParams.set("dest", `${d.lat.toFixed(6)},${d.lng.toFixed(6)}`);
    return url.toString();
  }, []);

  const copyShare = useCallback(async (title, url) => {
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(url);
      showToast("Share link copied to clipboard");
    } catch {
      showToast(url);
    }
  }, [showToast]);

  const openDestInfoPopup = useCallback((pt) => {
    const map = mapRef.current;
    if (!map || !pt) return;
    activePopupRef.current?.remove();
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="popup-title">${escapeHtml(pt.label)}</div>
      <div class="popup-sub">${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}</div>
      <div class="popup-actions">
        <button id="pop-go" class="btn btn-primary" type="button">Directions</button>
        <button id="pop-start" class="btn btn-success" type="button">Start</button>
        <button id="pop-save" class="btn btn-outline" type="button">Save</button>
      </div>
    `;
    const popup = new maplibregl.Popup({ offset: 48, closeButton: true }).setLngLat([pt.lng, pt.lat]).setDOMContent(wrap).addTo(map);
    activePopupRef.current = popup;
    wrap.querySelector("#pop-go").addEventListener("click", () => calculateRoutes({ fit: true }));
    wrap.querySelector("#pop-start").addEventListener("click", () => { popup.remove(); startNavigation(); });
    wrap.querySelector("#pop-save").addEventListener("click", () => {
      setFavorites(storage.addFavorite(pt));
      showToast("Saved to Favorites");
    });
  }, [calculateRoutes, showToast]);

  // Single-click temporary pin popup
  const showTempLocationCard = useCallback(async (lng, lat) => {
    const map = mapRef.current;
    if (!map) return;
    tempMarkerRef.current?.remove();
    activePopupRef.current?.remove();

    const m = new maplibregl.Marker({ element: createTempPinElement(), anchor: "bottom" })
      .setLngLat([lng, lat])
      .addTo(map);
    tempMarkerRef.current = m;

    const placeName = (await api.reverseGeocode(lng, lat)) || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const pt = { lng, lat, label: placeName };

    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="popup-title">${escapeHtml(placeName)}</div>
      <div class="popup-sub">${lat.toFixed(5)}, ${lng.toFixed(5)}<br/>Selected location</div>
      <div class="popup-actions">
        <button id="tmp-dest" class="btn btn-primary" type="button">Set Destination</button>
        <button id="tmp-stop" class="btn btn-outline" type="button">Add Stop</button>
        <button id="tmp-save" class="btn btn-outline" type="button">Save</button>
        <button id="tmp-share" class="btn btn-outline" type="button">Share</button>
      </div>
    `;
    const popup = new maplibregl.Popup({ offset: 34, closeButton: true }).setLngLat([lng, lat]).setDOMContent(wrap).addTo(map);
    activePopupRef.current = popup;
    popup.on("close", () => {
      if (tempMarkerRef.current === m) {
        m.remove();
        tempMarkerRef.current = null;
      }
    });

    wrap.querySelector("#tmp-dest").addEventListener("click", () => {
      popup.remove();
      placeDestination(pt, { route: true, remember: true });
    });
    wrap.querySelector("#tmp-stop").addEventListener("click", () => {
      popup.remove();
      const id = `${Date.now()}`;
      setStops((prev) => {
        const next = [...prev, { id, query: pt.label, point: pt }];
        syncStopMarkers(next);
        if (fromRef.current && destRef.current) calculateRoutes({ stopList: next, fit: true });
        return next;
      });
    });
    wrap.querySelector("#tmp-save").addEventListener("click", () => {
      setFavorites(storage.addFavorite(pt));
      showToast("Saved to Favorites");
    });
    wrap.querySelector("#tmp-share").addEventListener("click", () => {
      copyShare(placeName, shareUrlFor(fromRef.current, pt));
    });
  }, [calculateRoutes, copyShare, placeDestination, shareUrlFor, showToast, syncStopMarkers]);

  // ---------------- Navigation Engine ----------------
  const endNavigation = useCallback(() => {
    isNavigatingRef.current = false;
    isPausedRef.current = false;
    setIsNavigating(false);
    setIsPaused(false);
    setOffRoute(false);
    setArrived(false);
    lastSpokenStepRef.current = -1;
    stopSpeaking();
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (routesRef.current.length) renderRouteLayers(routesRef.current, selectedIdxRef.current, false);
    mapRef.current?.easeTo({ pitch: 28, bearing: 0, duration: 500 });
  }, [renderRouteLayers]);

  const startNavigation = useCallback(async () => {
    setErrorMsg("");
    setArrived(false);
    setOffRoute(false);
    setIsPaused(false);
    isPausedRef.current = false;

    if (!manualFromRef.current) {
      await locateUser({ center: false, silent: false });
    }
    if (!fromRef.current || !destRef.current) {
      setErrorMsg("Select a starting point and destination before starting navigation.");
      return;
    }

    let list = routesRef.current;
    if (!list.length) {
      list = await calculateRoutes({ fit: false });
      if (!list) return;
    }

    const selIdx = selectedIdxRef.current;
    const chosen = list[selIdx];
    const steps = extractRouteSteps(chosen);

    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    isNavigatingRef.current = true;
    setIsNavigating(true);
    renderRouteLayers(list, selIdx, true);

    const first = steps[0];
    const firstText = first ? stepInstruction(first) : "Follow the highlighted route";
    setNavState({
      arrow: stepArrow(first),
      title: firstText,
      meta: `${formatDistance(chosen.distance)} left · Arrive ${formatArrivalTime(chosen.duration)}`,
    });
    lastSpokenStepRef.current = 0;
    speakInstruction(`Navigation started. ${firstText}`, voiceOnRef.current);

    mapRef.current?.easeTo({
      center: [fromRef.current.lng, fromRef.current.lat],
      pitch: 50,
      zoom: Math.max(mapRef.current.getZoom(), 15.8),
      duration: 700,
    });

    if (!navigator.geolocation) return;

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (isPausedRef.current) return;
        const { longitude: lng, latitude: lat, accuracy, heading, speed } = pos.coords;
        const next = { lng, lat };

        if (lastLiveCoordRef.current && haversineMeters(lastLiveCoordRef.current, next) < 3) {
          return;
        }
        const brg = typeof heading === "number" && !Number.isNaN(heading)
          ? heading
          : lastLiveCoordRef.current
          ? calcBearing(lastLiveCoordRef.current, next)
          : 0;
        lastLiveCoordRef.current = next;
        setUserMarkerAt(lng, lat, accuracy, brg);
        fromRef.current = { ...fromRef.current, lng, lat };

        const curRoute = routesRef.current[selectedIdxRef.current];
        const coords = curRoute?.geometry?.coordinates || [];

        // Arrival detection (within 30m of destination)
        const distToDest = haversineMeters(next, destRef.current);
        if (distToDest <= 30) {
          setArrived(true);
          speakInstruction("You have arrived at your destination.", voiceOnRef.current);
          return;
        }

        // Off-route deviation detection (> 55m from selected route polyline)
        const offMeters = distanceToPolylineMeters(next, coords);
        if (offMeters > 55 && !reroutingRef.current) {
          reroutingRef.current = true;
          setOffRoute(true);
          speakInstruction("Off route. Recalculating.", voiceOnRef.current);
          await calculateRoutes({ from: fromRef.current, dest: destRef.current, fit: false });
          setOffRoute(false);
          reroutingRef.current = false;
          return;
        }

        // Next turn instruction
        const curSteps = extractRouteSteps(curRoute);
        let bestIdx = 0;
        let bestDist = Infinity;
        curSteps.forEach((st, idx) => {
          const loc = st.maneuver?.location;
          if (!loc) return;
          const d = haversineMeters(next, { lng: loc[0], lat: loc[1] });
          if (d < bestDist) { bestDist = d; bestIdx = idx; }
        });
        setActiveStepIdx(bestIdx);
        const curStep = curSteps[bestIdx];
        if (curStep && bestIdx !== lastSpokenStepRef.current) {
          lastSpokenStepRef.current = bestIdx;
          speakInstruction(stepInstruction(curStep), voiceOnRef.current);
        }

        const estSec = curRoute ? (curRoute.duration * distToDest) / Math.max(curRoute.distance, 1) : 0;
        const spdKmh = typeof speed === "number" && speed > 0.3 ? ` · ${(speed * 3.6).toFixed(0)} km/h` : "";
        setNavState({
          arrow: stepArrow(curStep),
          title: curStep ? stepInstruction(curStep) : "Continue along route",
          meta: `${formatDistance(distToDest)} left · Arrive ${formatArrivalTime(estSec)}${spdKmh}`,
        });
        mapRef.current?.easeTo({ center: [lng, lat], bearing: brg, duration: 500 });
      },
      (err) => setErrorMsg(`Live GPS error: ${err.message}`),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  }, [calculateRoutes, locateUser, renderRouteLayers, setUserMarkerAt]);

  // ---------------- Nearby & Along-Route Places ----------------
  const activeNearbyRef = useRef(null);
  useEffect(() => { activeNearbyRef.current = activeNearby; }, [activeNearby]);

  const addStopPoint = useCallback((pt) => {
    const id = `${Date.now()}`;
    setStops((prev) => {
      const next = [...prev, { id, query: pt.label, point: pt }];
      syncStopMarkers(next);
      if (fromRef.current && destRef.current) calculateRoutes({ stopList: next, fit: true });
      return next;
    });
    showToast(`Added stop: ${pt.label}`);
  }, [calculateRoutes, showToast, syncStopMarkers]);

  const runNearbySearch = useCallback(async (type, forceKeep = false) => {
    nearbyMarkersRef.current.forEach((m) => m.remove());
    nearbyMarkersRef.current = [];
    if (!forceKeep && activeNearbyRef.current === type) {
      setActiveNearby(null);
      setNearbyPlaces([]);
      setNearbyAlongRoute(false);
      return;
    }
    const map = mapRef.current;
    if (!map) return;

    const currentRoute = routesRef.current[selectedIdxRef.current];
    const hasRoute = Boolean(currentRoute?.geometry?.coordinates?.length >= 2);
    setActiveNearby(type);
    setLoadingNearby(true);
    setErrorMsg("");

    try {
      let places = [];
      if (hasRoute) {
        places = await api.nearbyAlongRoute(type, currentRoute.geometry.coordinates, 650);
        setNearbyAlongRoute(true);
      } else {
        const c = map.getCenter();
        places = await api.nearby(type, c.lat, c.lng, 3500);
        setNearbyAlongRoute(false);
      }

      setNearbyPlaces(places);
      const labelWord = type === "fuel" ? "petrol bunk" : type;
      if (!places.length) {
        showToast(hasRoute ? `No ${labelWord}s found along this route.` : `No ${labelWord}s found nearby.`);
      } else {
        showToast(hasRoute ? `Found ${places.length} ${labelWord}(s) along your route` : `Found ${places.length} nearby ${labelWord}(s)`);
      }

      places.forEach((pl) => {
        const el = createNearbyPinElement(type);
        const subMeta = pl.offRouteMeters !== undefined
          ? `${formatDistance(pl.alongRouteMeters)} along route · ${pl.offRouteMeters <= 40 ? "On route" : `${formatDistance(pl.offRouteMeters)} off route`}`
          : pl.address;
        const wrap = document.createElement("div");
        wrap.innerHTML = `
          <div class="popup-title">${escapeHtml(pl.name)}</div>
          <div class="popup-sub">${escapeHtml(subMeta)}</div>
          <div class="popup-actions">
            ${hasRoute ? `<button id="nb-stop" class="btn btn-success" type="button">+ Add Stop</button>` : ""}
            <button id="nb-go" class="btn btn-primary" type="button">Directions</button>
            <button id="nb-save" class="btn btn-outline" type="button">Save</button>
          </div>
        `;
        const popup = new maplibregl.Popup({ offset: 18 }).setDOMContent(wrap);
        const stopBtn = wrap.querySelector("#nb-stop");
        if (stopBtn) {
          stopBtn.addEventListener("click", () => {
            popup.remove();
            addStopPoint({ lng: pl.lng, lat: pl.lat, label: pl.name });
          });
        }
        wrap.querySelector("#nb-go").addEventListener("click", () => {
          popup.remove();
          placeDestination({ lng: pl.lng, lat: pl.lat, label: pl.name }, { route: true, remember: true });
        });
        wrap.querySelector("#nb-save").addEventListener("click", () => {
          setFavorites(storage.addFavorite({ lng: pl.lng, lat: pl.lat, label: pl.name }));
          showToast("Saved to Favorites");
        });
        const m = new maplibregl.Marker({ element: el }).setLngLat([pl.lng, pl.lat]).setPopup(popup).addTo(map);
        nearbyMarkersRef.current.push(m);
      });
    } catch (err) {
      setErrorMsg(err.message);
      setActiveNearby(null);
      setNearbyPlaces([]);
    } finally {
      setLoadingNearby(false);
    }
  }, [addStopPoint, placeDestination, showToast]);

  const toggleNearby = (type) => runNearbySearch(type, false);

  // Auto-refresh active place filter (e.g. Petrol Bunks) whenever user switches route or recalculates!
  const activeRouteGeom = routes[selectedRouteIdx]?.geometry;
  useEffect(() => {
    if (activeNearbyRef.current && activeRouteGeom?.coordinates?.length >= 2) {
      runNearbySearch(activeNearbyRef.current, true);
    }
  }, [activeRouteGeom, selectedRouteIdx]);

  // ---------------- Map initialization & interactions ----------------
  useEffect(() => {
    if (!config || !mapContainerRef.current || mapRef.current) return;
    const styleUrl = (id) => `https://api.maptiler.com/maps/${id}/style.json?key=${encodeURIComponent(config.maptilerKey)}`;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: styleUrl("streets-v2"),
      center: config.defaultCenter || [78.4867, 17.385],
      zoom: config.defaultZoom || 13,
      pitch: 24,
      doubleClickZoom: true, // Standard Google Maps behavior: double-click/double-tap zooms in smoothly!
      touchZoomRotate: true, // Pinch zoom + two-finger rotation
      antialias: true,
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), "top-right");
    map.addControl(new maplibregl.FullscreenControl(), "top-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-right");

    // Cleanly separate single-click vs double-click so double-click NEVER drops two single-click pins
    map.on("click", (e) => {
      const target = e.originalEvent?.target;
      if (!target || target.tagName !== "CANVAS") return;
      if (measureModeRef.current) {
        const next = [...measurePointsRef.current, { lng: e.lngLat.lng, lat: e.lngLat.lat }];
        measurePointsRef.current = next;
        setMeasurePoints(next);
        renderMeasureLayer(next);
        return;
      }
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = setTimeout(() => {
        showTempLocationCard(e.lngLat.lng, e.lngLat.lat);
      }, 250);
    });

    map.on("dblclick", () => {
      clearTimeout(clickTimerRef.current);
    });

    map.on("move", () => {
      const c = map.getCenter();
      setCoordsText(`Lat ${c.lat.toFixed(5)} · Lng ${c.lng.toFixed(5)} · Zoom ${map.getZoom().toFixed(1)}`);
    });

    map.on("load", async () => {
      // Check shared deep-link query params (?from=lat,lng&dest=lat,lng)
      const sp = new URLSearchParams(window.location.search);
      const fromParam = sp.get("from");
      const destParam = sp.get("dest");

      if (fromParam) {
        const [fLat, fLng] = fromParam.split(",").map(Number);
        if (Number.isFinite(fLat) && Number.isFinite(fLng)) {
          manualFromRef.current = true;
          const fPt = { lng: fLng, lat: fLat, label: `${fLat.toFixed(5)}, ${fLng.toFixed(5)}` };
          fromRef.current = fPt;
          setFromPoint(fPt);
          setFromQuery(fPt.label);
          setUserMarkerAt(fLng, fLat, 0, 0);
        }
      } else {
        await locateUser({ center: !destParam, silent: true });
      }

      if (destParam) {
        const [dLat, dLng] = destParam.split(",").map(Number);
        if (Number.isFinite(dLat) && Number.isFinite(dLng)) {
          const name = (await api.reverseGeocode(dLng, dLat)) || `${dLat.toFixed(5)}, ${dLng.toFixed(5)}`;
          placeDestination({ lng: dLng, lat: dLat, label: name }, { route: Boolean(fromRef.current), remember: false });
        }
      }
    });

    map.on("error", (e) => {
      const msg = e?.error?.message || "";
      if (msg.includes("401") || msg.includes("403")) {
        setErrorMsg("MapTiler rejected the API key (401/403). Add http://127.0.0.1:3000 to allowed origins in MapTiler Cloud.");
      }
    });

    return () => {
      endNavigation();
      map.remove();
      mapRef.current = null;
    };
  }, [config]);

  const handleStyleSwitch = (styleId) => {
    setActiveStyle(styleId);
    activeStyleRef.current = styleId;
    if (!mapRef.current || !config) return;
    mapRef.current.once("style.load", () => {
      if (fromRef.current) updateAccuracyCircle(fromRef.current.lng, fromRef.current.lat, 0);
      if (routesRef.current.length) renderRouteLayers(routesRef.current, selectedIdxRef.current, isNavigatingRef.current);
      syncTrafficLayer();
      sync3DBuildings();
      if (measurePointsRef.current.length) renderMeasureLayer(measurePointsRef.current);
    });
    mapRef.current.setStyle(`https://api.maptiler.com/maps/${styleId}/style.json?key=${encodeURIComponent(config.maptilerKey)}`);
  };

  const handleReset = () => {
    endNavigation();
    clearRoutePills();
    routesRef.current = [];
    setRoutes([]);
    setSelectedRouteIdx(0);
    setDestPoint(null);
    destRef.current = null;
    setDestQuery("");
    destMarkerRef.current?.remove();
    destMarkerRef.current = null;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];
    setStops([]);
    activePopupRef.current?.remove();
    setErrorMsg("");
    const map = mapRef.current;
    if (map) {
      ["ce-route-line", "ce-route-casing", "ce-route-alt-line", "ce-route-alt-casing"].forEach((id) => {
        if (map.getLayer(id)) map.removeLayer(id);
      });
      if (map.getSource("ce-route")) map.removeSource("ce-route");
    }
  };

  const measuredTotal = totalMeasuredMeters(measurePoints);

  return (
    <div className="app-shell">
      <div ref={mapContainerRef} className="map-container" />

      <aside className="panel">
        <div className="panel-header">
          <div className="brand">
            <span className="brand-dot" />
            <span>CivicEye Maps</span>
          </div>
          <div className="user-chip">
            {user?.picture ? (
              <img src={user.picture} alt={user.name} className="user-chip-avatar" referrerPolicy="no-referrer" />
            ) : (
              <span className="user-chip-fallback">{(user?.name || "G")[0].toUpperCase()}</span>
            )}
            <span className="user-chip-name">{user?.name?.split(" ")[0] || "Guest"}</span>
            <button type="button" className="user-chip-out" onClick={onLogout} title="Sign out">
              {user?.provider === "google" ? "Sign out" : "Login"}
            </button>
          </div>
        </div>

        <SearchBar
          fromQuery={fromQuery}
          destQuery={destQuery}
          stops={stops}
          proximity={fromPoint}
          recent={recent}
          onFromText={setFromQuery}
          onDestText={setDestQuery}
          onSelectFrom={(pt) => {
            manualFromRef.current = true;
            fromRef.current = pt;
            setFromPoint(pt);
            setFromQuery(pt.label);
            setRecent(storage.addRecent(pt));
            setUserMarkerAt(pt.lng, pt.lat, 0, 0);
            mapRef.current?.flyTo({ center: [pt.lng, pt.lat], zoom: 14 });
            if (destRef.current) calculateRoutes({ from: pt, fit: true });
          }}
          onSelectDest={(pt) => placeDestination(pt, { route: true, remember: true })}
          onStopText={(id, val) => setStops((prev) => prev.map((s) => (s.id === id ? { ...s, query: val } : s)))}
          onSelectStop={(id, pt) => {
            setStops((prev) => {
              const next = prev.map((s) => (s.id === id ? { ...s, query: pt.label, point: pt } : s));
              syncStopMarkers(next);
              if (fromRef.current && destRef.current) calculateRoutes({ stopList: next, fit: true });
              return next;
            });
          }}
          onAddStop={() => setStops((prev) => [...prev, { id: `${Date.now()}`, query: "", point: null }])}
          onRemoveStop={(id) => {
            setStops((prev) => {
              const next = prev.filter((s) => s.id !== id);
              syncStopMarkers(next);
              if (fromRef.current && destRef.current) calculateRoutes({ stopList: next, fit: true });
              return next;
            });
          }}
          onSwap={() => {
            if (!fromPoint || !destPoint) return;
            const f = fromPoint;
            const d = destPoint;
            manualFromRef.current = true;
            fromRef.current = d;
            destRef.current = f;
            setFromPoint(d);
            setDestPoint(f);
            setFromQuery(d.label);
            setDestQuery(f.label);
            setUserMarkerAt(d.lng, d.lat, 0, 0);
            destMarkerRef.current?.setLngLat([f.lng, f.lat]);
            calculateRoutes({ from: d, dest: f, fit: true });
          }}
          onLocate={() => locateUser({ center: true, silent: false })}
        />

        <RoutePanel
          travelMode={travelMode}
          routes={routes}
          selectedRouteIdx={selectedRouteIdx}
          activeStepIdx={activeStepIdx}
          isNavigating={isNavigating}
          loadingRoutes={loadingRoutes}
          hasDest={Boolean(destPoint)}
          onModeChange={(m) => {
            setTravelMode(m);
            travelModeRef.current = m;
            if (fromRef.current && destRef.current) calculateRoutes({ mode: m, fit: false });
          }}
          onCalculate={() => calculateRoutes({ fit: true })}
          onStart={startNavigation}
          onReset={handleReset}
          onSelectRoute={handleSelectRoute}
          onSaveDestination={() => {
            if (!destPoint) return;
            setFavorites(storage.addFavorite(destPoint));
            showToast("Destination saved to Favorites");
          }}
          onShareLocation={() => {
            if (!fromPoint) return showToast("Allow GPS or pick a starting point first.");
            copyShare("My Location", shareUrlFor(fromPoint, null));
          }}
          onShareDestination={() => copyShare("CivicEye Route", shareUrlFor(fromPoint, destPoint))}
        />
      </aside>

      <NearbyBar
        activeNearby={activeNearby}
        loadingNearby={loadingNearby}
        hasActiveRoute={routes.length > 0}
        trafficOn={trafficOn}
        buildings3dOn={buildings3dOn}
        measureMode={measureMode}
        favoritesOpen={favoritesOpen}
        onToggleNearby={toggleNearby}
        onToggleTraffic={() => {
          const next = !trafficOn;
          setTrafficOn(next);
          trafficOnRef.current = next;
          syncTrafficLayer();
        }}
        onToggle3D={() => {
          const next = !buildings3dOn;
          setBuildings3dOn(next);
          buildings3dRef.current = next;
          sync3DBuildings();
        }}
        onToggleMeasure={() => {
          const next = !measureMode;
          setMeasureMode(next);
          if (!next) {
            setMeasurePoints([]);
            measurePointsRef.current = [];
            renderMeasureLayer([]);
          } else {
            showToast("Click points on the map to measure distance");
          }
        }}
        onToggleFavorites={() => setFavoritesOpen((v) => !v)}
      />

      {activeNearby && !favoritesOpen && (
        <div className="places-card">
          <div className="places-head">
            <div className="legend-title">
              {activeNearby === "fuel" ? "Petrol Bunks" : `${activeNearby.charAt(0).toUpperCase() + activeNearby.slice(1)}s`}
              {` (${nearbyPlaces.length})`}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {nearbyAlongRoute && <span className="places-badge">Along Route</span>}
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  nearbyMarkersRef.current.forEach((m) => m.remove());
                  nearbyMarkersRef.current = [];
                  setActiveNearby(null);
                  setNearbyPlaces([]);
                  setNearbyAlongRoute(false);
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {loadingNearby ? (
            <div className="place-meta">Searching OpenStreetMap{nearbyAlongRoute ? " along your route" : ""}...</div>
          ) : nearbyPlaces.length === 0 ? (
            <div className="place-meta">
              No matching places found {routes.length > 0 ? "within 650 m of this route" : "in this map view"}.
            </div>
          ) : (
            nearbyPlaces.map((pl) => (
              <div key={pl.id} className="place-item">
                <div className="place-top">
                  <div
                    className="place-name"
                    onClick={() => mapRef.current?.flyTo({ center: [pl.lng, pl.lat], zoom: 16, duration: 550 })}
                  >
                    {pl.name}
                  </div>
                  {pl.alongRouteMeters !== undefined && (
                    <span className="place-dist">at {formatDistance(pl.alongRouteMeters)}</span>
                  )}
                </div>
                <div className="place-meta">
                  {pl.offRouteMeters !== undefined
                    ? `${pl.offRouteMeters <= 40 ? "Right on route" : `${formatDistance(pl.offRouteMeters)} off route`}`
                    : pl.address}
                </div>
                <div className="place-actions">
                  {nearbyAlongRoute && (
                    <button
                      type="button"
                      className="mini-btn"
                      style={{ background: "#ecfdf5", color: "#166534", borderColor: "#bbf7d0" }}
                      onClick={() => addStopPoint({ lng: pl.lng, lat: pl.lat, label: pl.name })}
                    >
                      + Add Stop
                    </button>
                  )}
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => placeDestination({ lng: pl.lng, lat: pl.lat, label: pl.name }, { route: true, remember: true })}
                  >
                    Directions
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {favoritesOpen && (
        <div className="fav-card">
          <div className="legend-title">Saved Locations ({favorites.length})</div>
          {favorites.length === 0 ? (
            <div className="fav-coords">Click any place on the map and press Save.</div>
          ) : (
            favorites.map((fav) => (
              <div key={fav.id} className="fav-row">
                <button
                  type="button"
                  className="fav-go"
                  onClick={() => {
                    setFavoritesOpen(false);
                    placeDestination({ lng: fav.lng, lat: fav.lat, label: fav.label }, { route: true, remember: false });
                  }}
                >
                  <div className="fav-name">{fav.label}</div>
                  <div className="fav-coords">{fav.lat.toFixed(4)}, {fav.lng.toFixed(4)}</div>
                </button>
                <button type="button" className="icon-btn" onClick={() => setFavorites(storage.removeFavorite(fav.id))}>✕</button>
              </div>
            ))
          )}
        </div>
      )}

      {measureMode && (
        <div className="measure-pill">
          <span>Distance: {formatDistance(measuredTotal)} ({measurePoints.length} pts)</span>
          <button
            type="button"
            className="nav-ctl-btn"
            onClick={() => {
              setMeasurePoints([]);
              measurePointsRef.current = [];
              renderMeasureLayer([]);
            }}
          >
            Clear
          </button>
          <button
            type="button"
            className="nav-ctl-btn"
            onClick={() => {
              setMeasureMode(false);
              setMeasurePoints([]);
              measurePointsRef.current = [];
              renderMeasureLayer([]);
            }}
          >
            Done
          </button>
        </div>
      )}

      {trafficOn && (
        <div className="traffic-legend">
          <div className="legend-title">Traffic Flow (Demo)</div>
          <div className="legend-row"><span className="legend-bar" style={{ background: "#16a36a" }} /> Free Flow</div>
          <div className="legend-row"><span className="legend-bar" style={{ background: "#f59e0b" }} /> Moderate</div>
          <div className="legend-row"><span className="legend-bar" style={{ background: "#e11d48" }} /> Heavy</div>
        </div>
      )}

      {isNavigating && (
        <NavigationHUD
          navState={navState}
          isPaused={isPaused}
          voiceOn={voiceOn}
          offRoute={offRoute}
          arrived={arrived}
          onTogglePause={() => {
            const next = !isPaused;
            setIsPaused(next);
            isPausedRef.current = next;
          }}
          onToggleVoice={() => setVoiceOn((v) => !v)}
          onRecenter={() => {
            if (fromRef.current) mapRef.current?.flyTo({ center: [fromRef.current.lng, fromRef.current.lat], zoom: 16, pitch: 50 });
          }}
          onEnd={endNavigation}
        />
      )}

      <button
        type="button"
        className="recenter-fab"
        title="Return to my current location"
        onClick={() => locateUser({ center: true, silent: false })}
      >
        ◎
      </button>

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

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authConfig, setAuthConfig] = useState({ googleConfigured: false, redirectUri: "" });
  const [user, setUser] = useState(null);
  const [guestMode, setGuestMode] = useState(false);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const err = sp.get("auth_error");
    if (err) {
      setAuthError(err);
      sp.delete("auth_error");
      const clean = `${window.location.pathname}${sp.toString() ? `?${sp.toString()}` : ""}`;
      window.history.replaceState({}, "", clean);
    }

    Promise.all([api.authConfig(), api.authMe()])
      .then(([cfg, me]) => {
        setAuthConfig(cfg);
        if (me.authenticated && me.user) {
          setUser(me.user);
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const handleLogout = async () => {
    if (user?.provider === "google") {
      await api.logout();
    }
    setUser(null);
    setGuestMode(false);
  };

  if (!authChecked) {
    return (
      <div className="login-shell">
        <div className="login-grid-bg" />
        <div className="login-loading">Loading CivicEye Maps...</div>
      </div>
    );
  }

  if (!user && !guestMode) {
    return (
      <LoginPage
        authConfig={authConfig}
        authError={authError}
        onGuestContinue={() => setGuestMode(true)}
      />
    );
  }

  return <MapApp user={user} onLogout={handleLogout} />;
}
