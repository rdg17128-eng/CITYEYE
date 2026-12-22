import express from "express";
import crypto from "node:crypto";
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
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/auth/google/callback`;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const COOKIE_SECURE = process.env.NODE_ENV === "production";
const SESSION_COOKIE = "ce_session";
const STATE_COOKIE = "ce_oauth_state";
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const isGoogleConfigured = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);

function parseCookies(cookieHeader = "") {
  const out = {};
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function setCookie(res, name, value, maxAgeSec) {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (COOKIE_SECURE) attrs.push("Secure");
  res.append("Set-Cookie", attrs.join("; "));
}

function clearCookie(res, name) {
  setCookie(res, name, "", 0);
}

function signSession(userObj) {
  const payload = Buffer.from(
    JSON.stringify({ ...userObj, exp: Date.now() + SESSION_MAX_AGE_MS }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      sub: parsed.sub,
      name: parsed.name,
      email: parsed.email,
      picture: parsed.picture || null,
      provider: "google",
    };
  } catch {
    return null;
  }
}

const app = express();
app.use(express.json());

// ---------------- Google OAuth 2.0 Routes ----------------
app.get("/api/auth/config", (_req, res) => {
  res.json({
    googleConfigured: isGoogleConfigured,
    redirectUri: GOOGLE_REDIRECT_URI,
  });
});

app.get("/api/auth/me", (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const user = verifySession(cookies[SESSION_COOKIE]);
  if (!user) return res.json({ authenticated: false, user: null });
  res.json({ authenticated: true, user });
});

app.get("/auth/google", (_req, res) => {
  if (!isGoogleConfigured) {
    return res.redirect("/?auth_error=not_configured");
  }
  const state = crypto.randomBytes(24).toString("base64url");
  setCookie(res, STATE_COOKIE, state, 600);
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", GOOGLE_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", GOOGLE_REDIRECT_URI);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("prompt", "select_account");
  res.redirect(authUrl.toString());
});

app.get("/auth/google/callback", async (req, res) => {
  const { code, state, error } = req.query;
  const cookies = parseCookies(req.headers.cookie);
  const expectedState = cookies[STATE_COOKIE];
  clearCookie(res, STATE_COOKIE);

  if (error) {
    return res.redirect(`/?auth_error=${encodeURIComponent(String(error))}`);
  }
  if (!isGoogleConfigured || !code || !state || !expectedState || state !== expectedState) {
    return res.redirect("/?auth_error=invalid_state");
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(code),
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      return res.redirect("/?auth_error=token_exchange_failed");
    }
    const tokenData = await tokenRes.json();
    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) {
      return res.redirect("/?auth_error=userinfo_failed");
    }
    const profile = await userRes.json();
    const sessionToken = signSession({
      sub: profile.sub,
      name: profile.name || profile.email,
      email: profile.email,
      picture: profile.picture || null,
    });
    setCookie(res, SESSION_COOKIE, sessionToken, Math.floor(SESSION_MAX_AGE_MS / 1000));
    res.redirect("/");
  } catch {
    res.redirect("/?auth_error=oauth_network_error");
  }
});

app.post("/auth/logout", (_req, res) => {
  clearCookie(res, SESSION_COOKIE);
  res.json({ ok: true });
});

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

const POI_TERMS = {
  fuel: { photon: ["petrol pump", "indian oil", "bharat petroleum", "hp petrol"], osmTag: "fuel", label: "Petrol Bunk" },
  restaurant: { photon: ["restaurant", "biryani", "cafe"], osmTag: "restaurant", label: "Restaurant" },
  hospital: { photon: ["hospital", "clinic"], osmTag: "hospital", label: "Hospital" },
  atm: { photon: ["atm"], osmTag: "atm", label: "ATM" },
  hotel: { photon: ["hotel", "lodge"], osmTag: "hotel", label: "Hotel" },
};

const OSM_HEADERS = {
  Accept: "application/json",
  "User-Agent": "CivicEye-Navigation/1.0 (https://github.com/rdg17128-eng/CITYEYE)",
};

async function searchPhotonNear(term, lat, lng, limit = 15) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(term)}&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&limit=${limit}`;
  const res = await fetch(url, { headers: OSM_HEADERS });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.features || []).map((f) => {
    const p = f.properties || {};
    const [pLng, pLat] = f.geometry?.coordinates || [];
    if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
    const address = [p.street, p.district, p.city].filter(Boolean).join(", ") || p.state || "OpenStreetMap place";
    return {
      id: `ph-${p.osm_type || "n"}-${p.osm_id || `${pLat.toFixed(5)}-${pLng.toFixed(5)}`}`,
      name: p.name || "",
      address,
      osmValue: p.osm_value || "",
      osmKey: p.osm_key || "",
      lat: pLat,
      lng: pLng,
    };
  }).filter(Boolean);
}

async function searchNominatimBox(term, minLng, maxLat, maxLng, minLat, limit = 15) {
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&limit=${limit}` +
    `&q=${encodeURIComponent(term)}&bounded=1&viewbox=${minLng.toFixed(5)},${maxLat.toFixed(5)},${maxLng.toFixed(5)},${minLat.toFixed(5)}`;
  const res = await fetch(url, { headers: OSM_HEADERS });
  if (!res.ok) return [];
  const data = await res.json();
  return (data || []).map((el) => {
    const pLat = Number(el.lat);
    const pLng = Number(el.lon);
    if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
    const parts = String(el.display_name || "").split(",");
    return {
      id: `nm-${el.osm_type || "n"}-${el.osm_id}`,
      name: el.name || parts[0]?.trim() || "",
      address: parts.slice(1, 4).join(",").trim() || "OpenStreetMap place",
      osmValue: el.type || "",
      osmKey: el.class || "",
      lat: pLat,
      lng: pLng,
    };
  }).filter(Boolean);
}

function dedupePlaces(rawList) {
  const kept = [];
  for (const pl of rawList) {
    const dup = kept.some((k) => k.id === pl.id || haversineM(k.lat, k.lng, pl.lat, pl.lng) < 45);
    if (!dup) kept.push(pl);
  }
  return kept;
}

// Real Nearby Places via OpenStreetMap (Photon + Nominatim)
app.get("/api/nearby", async (req, res) => {
  const type = String(req.query.type || "fuel");
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radius = Math.min(8000, Math.max(500, Number(req.query.radius || 3500)));
  const cfg = POI_TERMS[type];
  if (!cfg || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: "Invalid nearby query parameters." });
  }

  const dLat = radius / 111320;
  const dLng = radius / (111320 * Math.cos((lat * Math.PI) / 180));

  try {
    const [ph1, nm1] = await Promise.all([
      searchPhotonNear(cfg.photon[0], lat, lng, 20),
      searchNominatimBox(cfg.photon[0], lng - dLng, lat + dLat, lng + dLng, lat - dLat, 15),
    ]);
    const places = dedupePlaces([...nm1, ...ph1])
      .map((pl) => ({
        ...pl,
        type,
        name: pl.name || cfg.label,
        distM: Math.round(haversineM(lat, lng, pl.lat, pl.lng)),
      }))
      .filter((pl) => pl.distM <= radius)
      .sort((a, b) => a.distM - b.distM)
      .slice(0, 20);
    res.json({ places });
  } catch (err) {
    res.status(502).json({ error: `Nearby search unavailable: ${err.message}` });
  }
});

function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLng = (lng2 - lng1) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function pointToSegmentDistM(lat, lng, a, b) {
  const cosLat = Math.cos(lat * (Math.PI / 180));
  const px = lng * 111320 * cosLat;
  const py = lat * 111320;
  const ax = a[0] * 111320 * cosLat;
  const ay = a[1] * 111320;
  const bx = b[0] * 111320 * cosLat;
  const by = b[1] * 111320;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function sampleRouteCoords(coords, maxSamples = 20) {
  if (coords.length <= maxSamples) return coords;
  const sampled = [];
  for (let i = 0; i < maxSamples; i++) {
    const idx = Math.round((i / (maxSamples - 1)) * (coords.length - 1));
    sampled.push(coords[idx]);
  }
  return sampled;
}

function routeMetricsForPlace(lat, lng, coords) {
  let minDist = Infinity;
  let bestSegIdx = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const d = pointToSegmentDistM(lat, lng, coords[i], coords[i + 1]);
    if (d < minDist) {
      minDist = d;
      bestSegIdx = i;
    }
  }
  let distFromStart = 0;
  for (let i = 0; i < bestSegIdx; i++) {
    distFromStart += haversineM(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0]);
  }
  return {
    offRouteMeters: Math.round(minDist),
    alongRouteMeters: Math.round(distFromStart),
  };
}

// Places (petrol bunks, hospitals, restaurants, ATMs, hotels) strictly ALONG the active route
app.post("/api/nearby-along-route", async (req, res) => {
  const { type = "fuel", coords = [], corridorMeters = 800 } = req.body || {};
  const cfg = POI_TERMS[type];
  if (!cfg || !Array.isArray(coords) || coords.length < 2) {
    return res.status(400).json({ error: "Provide a valid place type and route coordinates." });
  }
  const radius = Math.min(2000, Math.max(250, Number(corridorMeters) || 800));
  const sampled = sampleRouteCoords(coords, 3);

  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lng, lat] of coords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const padLat = radius / 111320;
  const padLng = radius / (111320 * Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180));

  try {
    const tasks = [];
    for (const pt of sampled) {
      for (const term of cfg.photon.slice(0, 2)) {
        tasks.push(searchPhotonNear(term, pt[1], pt[0], 15));
      }
    }
    tasks.push(searchNominatimBox(cfg.photon[0], minLng - padLng, maxLat + padLat, maxLng + padLng, minLat - padLat, 20));
    const settled = await Promise.allSettled(tasks);
    const merged = settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));

    const places = dedupePlaces(merged)
      .map((pl) => {
        const metrics = routeMetricsForPlace(pl.lat, pl.lng, coords);
        return {
          ...pl,
          type,
          name: pl.name || cfg.label,
          ...metrics,
        };
      })
      .filter((pl) => pl.offRouteMeters <= radius)
      .sort((a, b) => a.alongRouteMeters - b.alongRouteMeters)
      .slice(0, 25);

    res.json({ places, alongRoute: true, corridorMeters: radius });
  } catch (err) {
    res.status(502).json({ error: `Along-route search unavailable: ${err.message}` });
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
