const FAV_KEY = "ce_nav_favorites_v1";
const RECENT_KEY = "ce_nav_recent_v1";

function read(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function write(key, val) {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export const storage = {
  getFavorites: () => read(FAV_KEY),
  addFavorite(place) {
    const list = read(FAV_KEY).filter(
      (f) => Math.abs(f.lat - place.lat) > 0.0002 || Math.abs(f.lng - place.lng) > 0.0002
    );
    const next = [{ ...place, id: `${Date.now()}`, savedAt: Date.now() }, ...list].slice(0, 15);
    write(FAV_KEY, next);
    return next;
  },
  removeFavorite(id) {
    const next = read(FAV_KEY).filter((f) => f.id !== id);
    write(FAV_KEY, next);
    return next;
  },
  getRecent: () => read(RECENT_KEY),
  addRecent(place) {
    const list = read(RECENT_KEY).filter((r) => r.label !== place.label);
    const next = [{ ...place, ts: Date.now() }, ...list].slice(0, 8);
    write(RECENT_KEY, next);
    return next;
  },
};
