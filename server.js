import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Minimal .env loader (no extra dependency needed)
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

// Demo traffic corridors & incidents (clearly flagged isDemo: true)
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
  points: {
    incidents: [
      { lng: 78.4776, lat: 17.3975, icon: "!", color: "#dc2626", title: "Minor Collision — Slow Lane", meta: "Demo Traffic Incident · Expected delay +14 min" },
      { lng: 78.455, lat: 17.4262, icon: "!", color: "#e11d48", title: "Heavy Bottleneck at Flyover", meta: "Demo Traffic Alert · Avg speed 9 km/h" },
      { lng: 78.489, lat: 17.404, icon: "!", color: "#dc2626", title: "Stalled Bus Near Junction", meta: "Demo Traffic Incident · Right lane blocked" },
    ],
    roadwork: [
      { lng: 78.4808, lat: 17.4128, icon: "▲", color: "#d97706", title: "Road Resurfacing Diversion", meta: "Demo Closure · One-way until 9:00 PM" },
      { lng: 78.4675, lat: 17.431, icon: "▲", color: "#b45309", title: "Metro Utility Trench Work", meta: "Demo Construction · Narrow lane" },
    ],
    signals: [
      { lng: 78.4795, lat: 17.407, icon: "●", color: "#7c3aed", title: "Traffic Signal Malfunction", meta: "Demo Signal Alert · Flashing amber" },
      { lng: 78.4867, lat: 17.4239, icon: "●", color: "#6d28d9", title: "Peak-Hour Adaptive Signal", meta: "Demo Signal Notice · Extended cycle" },
    ],
    civic: [
      { lng: 78.474, lat: 17.391, icon: "P", color: "#0284c7", title: "Deep Pothole Hazard", meta: "Demo Civic Report CIV-2026-000001 · High" },
      { lng: 78.4912, lat: 17.4402, icon: "D", color: "#0d9488", title: "Waterlogging / Drain Blockage", meta: "Demo Civic Report CIV-2026-000003 · Critical" },
      { lng: 78.4615, lat: 17.419, icon: "L", color: "#ca8a04", title: "Streetlights Out on Stretch", meta: "Demo Civic Report CIV-2026-000004 · Night risk" },
    ],
  },
};

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "CivicEye React + Node Map API" });
});

app.get("/api/config", (_req, res) => {
  res.json({
    maptilerKey: MAPTILER_API_KEY,
    defaultCenter: [78.4867, 17.385],
    defaultZoom: 12.6,
  });
});

app.get("/api/traffic", (_req, res) => {
  res.json(DEMO_TRAFFIC);
});

app.get("/api/routes", async (req, res) => {
  const { fromLng, fromLat, toLng, toLat, mode = "driving" } = req.query;
  const coords = [fromLng, fromLat, toLng, toLat].map(Number);
  if (coords.some((n) => !Number.isFinite(n))) {
    return res.status(400).json({ error: "Invalid coordinates." });
  }
  const profile = mode === "walking" ? "foot" : mode === "cycling" ? "bike" : "driving";
  const url =
    `https://router.project-osrm.org/route/v1/${profile}/` +
    `${coords[0]},${coords[1]};${coords[2]},${coords[3]}` +
    `?overview=full&geometries=geojson&steps=true&alternatives=3`;

  try {
    const upstream = await fetch(url);
    if (!upstream.ok) {
      return res.status(502).json({ error: `Routing service returned ${upstream.status}` });
    }
    const data = await upstream.json();
    const sorted = (data.routes || []).slice().sort((a, b) => a.duration - b.duration);
    res.json({ routes: sorted });
  } catch (err) {
    res.status(502).json({ error: `Routing request failed: ${err.message}` });
  }
});

app.get("/api/geocode", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2 || !MAPTILER_API_KEY) return res.json({ features: [] });
  const proximity = req.query.proximity ? `&proximity=${encodeURIComponent(String(req.query.proximity))}` : "";
  try {
    const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${encodeURIComponent(MAPTILER_API_KEY)}&limit=5${proximity}`;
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
    const name = data.features?.[0]?.place_name || data.features?.[0]?.text || null;
    res.json({ name });
  } catch {
    res.json({ name: null });
  }
});

// Serve built React app (dist/) with no-store on index.html so updates appear immediately
const distDir = path.join(__dirname, "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false }));
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(path.join(distDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.send("CivicEye API running. Run `npm run build` first to serve the React UI.");
  });
}

app.listen(PORT, "127.0.0.1", () => {
  console.log(`CivicEye Node.js server listening on http://127.0.0.1:${PORT}`);
});
