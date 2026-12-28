import "dotenv/config";
import express from "express";
import { createServer as createViteServer } from "vite";
import { existsSync } from "node:fs";
import path from "node:path";

const app = express();
const port = Number(process.env.PORT ?? 3000);
const production = process.env.NODE_ENV === "production";
const placesCache = new Map<string, { expiresAt: number; value: unknown }>();
const rateBuckets = new Map<string, { resetAt: number; count: number }>();
const cacheTtlMs = 5 * 60_000;
let telemetryCache: { expiresAt: number; value: unknown } | undefined;

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "terrapulse-atlas" }));

app.get("/api/telemetry/live", async (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=25");
  if (telemetryCache && telemetryCache.expiresAt > Date.now()) return res.json(telemetryCache.value);
  try {
    const response = await fetch("https://api.wheretheiss.at/v1/satellites/25544", {
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error(`ISS service returned ${response.status}`);
    const iss = (await response.json()) as { latitude: number; longitude: number; altitude: number; velocity: number };
    const value = { iss: { latitude: iss.latitude, longitude: iss.longitude, altitudeKm: iss.altitude, velocityKmh: iss.velocity }, updatedAt: new Date().toISOString() };
    telemetryCache = { value, expiresAt: Date.now() + 25_000 };
    res.json(value);
  } catch {
    res.status(503).json({ error: "Live telemetry is temporarily unavailable." });
  }
});

function cacheGet(key: string) {
  const entry = placesCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    placesCache.delete(key);
    return undefined;
  }
  placesCache.delete(key);
  placesCache.set(key, entry);
  return entry.value;
}

function cacheSet(key: string, value: unknown) {
  placesCache.delete(key);
  placesCache.set(key, { value, expiresAt: Date.now() + cacheTtlMs });
  if (placesCache.size > 200) placesCache.delete(placesCache.keys().next().value!);
}

app.use("/api/maps", (req, res, next) => {
  const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) rateBuckets.set(ip, { resetAt: now + 60_000, count: 1 });
  else if (bucket.count >= 30) return res.status(429).json({ error: "Place search is busy. Please wait a moment and try again." });
  else bucket.count += 1;
  next();
});

async function mapsRequest(res: express.Response, url: URL, cacheKey: string) {
  if (!process.env.GOOGLE_MAPS_API_KEY) {
    res.status(503).json({ error: "Place search is not configured. Add GOOGLE_MAPS_API_KEY on the server." });
    return;
  }
  const cached = cacheGet(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  url.searchParams.set("key", process.env.GOOGLE_MAPS_API_KEY);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Places provider returned ${response.status}`);
    const result = await response.json() as { status?: string; error_message?: string; predictions?: unknown[]; result?: unknown; results?: unknown[] };
    if (result.status === "OVER_QUERY_LIMIT" || result.status === "REQUEST_DENIED") {
      res.status(429).json({ error: "Google Maps search quota is unavailable. Try again later or check your Maps API billing and restrictions." });
      return;
    }
    if (result.status && result.status !== "OK" && result.status !== "ZERO_RESULTS") {
      res.status(502).json({ error: "The place search provider could not complete this request." });
      return;
    }
    const value = result.predictions ?? result.result ?? result.results ?? result;
    cacheSet(cacheKey, value);
    res.json(value);
  } catch {
    res.status(502).json({ error: "Place search is temporarily unavailable." });
  }
}

app.post("/api/maps/autocomplete", async (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim().slice(0, 180) : "";
  if (query.length < 2) return res.status(400).json({ error: "Enter at least two characters to search." });
  const region = (typeof req.body?.region === "string" ? req.body.region : process.env.MAPS_DEFAULT_REGION ?? "IN").replace(/[^A-Za-z]/g, "").slice(0, 2).toLowerCase();
  const url = new URL("https://maps.googleapis.com/maps/api/place/autocomplete/json");
  url.searchParams.set("input", query);
  url.searchParams.set("components", `country:${region || "in"}`);
  url.searchParams.set("types", "geocode");
  await mapsRequest(res, url, `autocomplete:${region}:${query.toLowerCase()}`);
});

app.post("/api/maps/place-details", async (req, res) => {
  const placeId = typeof req.body?.placeId === "string" ? req.body.placeId.trim().slice(0, 256) : "";
  if (!placeId) return res.status(400).json({ error: "A place id is required." });
  const url = new URL("https://maps.googleapis.com/maps/api/place/details/json");
  url.searchParams.set("place_id", placeId);
  url.searchParams.set("fields", "place_id,name,formatted_address,geometry,photos");
  await mapsRequest(res, url, `details:${placeId}`);
});

app.post("/api/maps/reverse-geocode", async (req, res) => {
  const lat = Number(req.body?.latitude);
  const lng = Number(req.body?.longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: "Enter valid latitude and longitude coordinates." });
  }
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("latlng", `${lat},${lng}`);
  await mapsRequest(res, url, `reverse:${lat.toFixed(4)}:${lng.toFixed(4)}`);
});

if (production) {
  const dist = path.resolve("dist");
  app.use((req, res, next) => {
    if (["/index.html", "/sw.js", "/registerSW.js"].includes(req.path)) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    }
    next();
  });
  app.use(express.static(dist, { index: false }));
  app.get("/{*path}", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.sendFile(path.join(dist, "index.html"));
  });
} else {
  const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
  app.use(vite.middlewares);
}

app.listen(port, "0.0.0.0", () => {
  if (!existsSync("package.json")) console.warn("Run server from the project directory.");
  console.log(`TerraPulse Atlas listening on http://localhost:${port}`);
});
