import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Minimal .env loader (no extra dependency)
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

const PORT = Number(process.env.PORT || 3000);
const MAPTILER_API_KEY = process.env.MAPTILER_API_KEY || "";

const app = express();
app.use(express.json());

const DEMO_TRAFFIC = {
  isDemo: true,
  corridors: [
    { name: "MG Road / Abids Corridor (Demo)", level: "heavy", color: "#e11d48", coords: [[78.4744, 17.385], [78.4765, 17.3925], [78.478, 17.4005], [78.4795, 17.407]] },
    { name: "Tank Bund / Hussain Sagar (Demo)", level: "moderate", color: "#f59e0b", coords: [[78.4795, 17.407], [78.4818, 17.416], [78.4867, 17.4239]] },
    { name: "Necklace Road Loop (Demo)", level: "free", color: "#16a36a", coords: [[78.462, 17.424], [78.4685, 17.431], [78.478, 17.434], [78.4867, 17.4239]] },
    { name: "Punjagutta Flyover Approach (Demo)", level: "heavy", color: "#e11d48", coords: [[78.448, 17.425], [78.4555, 17.4265], [78.462, 17.424]] },
    { name: "Himayatnagar Main Rd (Demo)", level: "moderate", color: "#f59e0b", coords: [[78.4795, 17.407], [78.4875, 17.405], [78.4945, 17.4015]] },
    { name: "Begumpet Airport Rd (Demo)", level: "free", color: "#16a36a", coords: [[78.4555, 17.434], [78.468, 17.441], [78.481, 17.445]] },
  ],
};

const OVERPASS_TAGS = {
  restaurant: '["amenity"="restaurant"]',
  hospital: '["amenity"="hospital"]',
  fuel: '["amenity"="fuel"]',
  atm: '["amenity"="atm"]',
  hotel: '["tourism"="hotel"]',
};

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "CivicEye Navigation API" });
});

app.get("/api/config", (_req, res) => {
  res.json({
    maptilerKey: MAPTILER_API_KEY,
    defaultCenter: [78.4867, 17.385],
    defaultZoom: 13,
  });
});

app.get("/api/traffic", (_req, res) => {
  res.json(DEMO_TRAFFIC);
});

// Multi-waypoint OSRM routing: ?waypoints=lng,lat;lng,lat;...&mode=driving|cycling|walking
app.get("/api/routes", async (req, res) => {
  const { waypoints, fromLng, fromLat, toLng, toLat, mode = "driving" } = req.query;
  let coordStr = "";
  if (waypoints) {
    const parts = String(waypoints).split(";").filter(Boolean);
    if (parts.length < 2) {
      return res.status(400).json({ error: "Provide at least 2 waypoints." });
    }
    const valid = parts.every((p) => {
      const [lng, lat] = p.split(",").map(Number);
      return Number.isFinite(lng) && Number.isFinite(lat);
    });
    if (!valid) return res.status(400).json({ error: "Invalid waypoint coordinates." });
    coordStr = parts.join(";");
  } else {
    const nums = [fromLng, fromLat, toLng, toLat].map(Number);
    if (nums.some((n) => !Number.isFinite(n))) {
      return res.status(400).json({ error: "Invalid coordinates." });
    }
    coordStr = `${nums[0]},${nums[1]};${nums[2]},${nums[3]}`;
  }

  const profile = mode === "walking" ? "foot" : mode === "cycling" ? "bike" : "driving";
  // OSRM returns up to 3 alternative routes when no intermediate stops block it
  const hasStops = coordStr.split(";").length > 2;
  const altParam = hasStops ? "false" : "3";
  const url =
    `https://router.project-osrm.org/route/v1/${profile}/${coordStr}` +
    `?overview=full&geometries=geojson&steps=true&alternatives=${altParam}`;

  try {
    const upstream = await fetch(url);
    if (!upstream.ok) {
      return res.status(502).json({ error: `Routing service returned HTTP ${upstream.status}` });
    }
    const data = await upstream.json();
    if (!data.routes || !data.routes.length) {
      return res.status(404).json({ error: "No road route found between the selected locations." });
    }
    const sorted = data.routes.slice().sort((a, b) => a.duration - b.duration);
    res.json({ routes: sorted });
  } catch (err) {
    res.status(502).json({ error: `Network error contacting routing service: ${err.message}` });
  }
});

// MapTiler Geocoding autocomplete (cities, roads, landmarks, businesses)
app.get("/api/geocode", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2 || !MAPTILER_API_KEY) return res.json({ features: [] });
  const proximity = req.query.proximity ? `&proximity=${encodeURIComponent(String(req.query.proximity))}` : "";
  try {
    const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${encodeURIComponent(MAPTILER_API_KEY)}&limit=6${proximity}`;
    const upstream = await fetch(url);
    if (!upstream.ok) return res.json({ features: [] });
    const data = await upstream.json();
    res.json({ features: data.features || [] });
  } catch {
    res.json({ features: [] });
  }
});

app.get("/api/reverse-geocode", async (req, res) => {
  const { lng, lat } = req.query;
  if (!lng || !lat || !MAPTILER_API_KEY) return res.json({ name: null });
  try {
    const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(String(lng))},${encodeURIComponent(String(lat))}.json?key=${encodeURIComponent(MAPTILER_API_KEY)}&limit=1`;
    const upstream = await fetch(url);
    if (!upstream.ok) return res.json({ name: null });
    const data = await upstream.json();
    const feat = data.features?.[0];
    res.json({ name: feat?.place_name || feat?.text || null });
  } catch {
    res.json({ name: null });
  }
});

// Real Nearby Places via OpenStreetMap Overpass API
app.get("/api/nearby", async (req, res) => {
  const type = String(req.query.type || "restaurant");
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radius = Math.min(8000, Math.max(500, Number(req.query.radius || 3000)));
  const tag = OVERPASS_TAGS[type];
  if (!tag || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: "Invalid nearby query parameters." });
  }

  const query = `[out:json][timeout:12];(node${tag}(around:${radius},${lat},${lng});way${tag}(around:${radius},${lat},${lng}););out center 25;`;
  try {
    const upstream = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (!upstream.ok) {
      return res.status(502).json({ error: `OpenStreetMap Overpass returned HTTP ${upstream.status}` });
    }
    const data = await upstream.json();
    const places = (data.elements || [])
      .map((el) => {
        const pLat = el.lat ?? el.center?.lat;
        const pLng = el.lon ?? el.center?.lon;
        if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
        return {
          id: `${el.type}-${el.id}`,
          type,
          name: el.tags?.name || `${type.charAt(0).toUpperCase() + type.slice(1)} (Unnamed)`,
          address: [el.tags?.["addr:street"], el.tags?.["addr:suburb"], el.tags?.["addr:city"]].filter(Boolean).join(", ") || "OpenStreetMap place",
          lat: pLat,
          lng: pLng,
        };
      })
      .filter(Boolean)
      .slice(0, 20);
    res.json({ places });
  } catch (err) {
    res.status(502).json({ error: `Nearby search unavailable: ${err.message}` });
  }
});

// Serve built React app with no-store on index.html
const distDir = path.join(__dirname, "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false }));
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(path.join(distDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.send("CivicEye API running. Run `npm run build` first.");
  });
}

app.listen(PORT, "127.0.0.1", () => {
  console.log(`CivicEye Navigation server listening on http://127.0.0.1:${PORT}`);
});
