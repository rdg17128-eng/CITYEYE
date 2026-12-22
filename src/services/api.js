export const api = {
  async authConfig() {
    const res = await fetch("/api/auth/config");
    if (!res.ok) return { googleConfigured: false, redirectUri: "" };
    return res.json();
  },

  async authMe() {
    const res = await fetch("/api/auth/me", { credentials: "same-origin" });
    if (!res.ok) return { authenticated: false, user: null };
    return res.json();
  },

  async logout() {
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin" });
  },

  async config() {
    const res = await fetch("/api/config");
    if (!res.ok) throw new Error("Could not load map configuration.");
    return res.json();
  },

  async traffic() {
    const res = await fetch("/api/traffic");
    if (!res.ok) return { isDemo: true, corridors: [] };
    return res.json();
  },

  async routes(waypoints, mode = "driving") {
    const wp = waypoints.map((p) => `${p.lng},${p.lat}`).join(";");
    const qs = new URLSearchParams({ waypoints: wp, mode });
    const res = await fetch(`/api/routes?${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not calculate routes.");
    return data.routes || [];
  },

  async geocode(query, proximity) {
    if (!query || query.trim().length < 2) return [];
    const qs = new URLSearchParams({ q: query.trim() });
    if (proximity) qs.set("proximity", `${proximity.lng},${proximity.lat}`);
    const res = await fetch(`/api/geocode?${qs}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.features || [];
  },

  async reverseGeocode(lng, lat) {
    try {
      const res = await fetch(`/api/reverse-geocode?lng=${lng}&lat=${lat}`);
      if (!res.ok) return null;
      const data = await res.json();
      return data.name || null;
    } catch {
      return null;
    }
  },

  async nearby(type, lat, lng, radius = 3000) {
    const qs = new URLSearchParams({ type, lat: String(lat), lng: String(lng), radius: String(radius) });
    const res = await fetch(`/api/nearby?${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Nearby places search failed.");
    return data.places || [];
  },

  async nearbyAlongRoute(type, coords, corridorMeters = 650) {
    const res = await fetch("/api/nearby-along-route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, coords, corridorMeters }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Along-route places search failed.");
    return data.places || [];
  },
};
