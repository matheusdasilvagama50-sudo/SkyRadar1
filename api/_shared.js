
// Helpers compartilhados pelas funções serverless da Vercel
const cache = new Map();
const CACHE_MS = 12000;

async function fetchJson(url, headers = {}) {
  const r = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "SkyRadarPersonal/1.0 (personal flight tracking app)",
      ...headers
    },
    signal: AbortSignal.timeout(12000)
  });

  if (!r.ok) throw new Error(`Fonte respondeu HTTP ${r.status}`);
  return r.json();
}

async function cached(key, loader) {
  const old = cache.get(key);

  if (old && Date.now() - old.time < CACHE_MS) {
    return old.value;
  }

  const value = await loader();
  cache.set(key, { time: Date.now(), value });
  return value;
}

function safeNum(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function cleanAircraft(ac) {
  return (ac || [])
    .filter(a => Number.isFinite(a.lat) && Number.isFinite(a.lon))
    .map(a => ({
      hex: a.hex || "",
      callsign: (a.flight || "").trim(),
      registration: a.r || "",
      type: a.t || "",
      lat: a.lat,
      lon: a.lon,
      altitude: a.alt_baro === "ground" ? "ground" :
        (typeof a.alt_baro === "number" ? a.alt_baro : null),
      altitudeGeom: typeof a.alt_geom === "number" ? a.alt_geom : null,
      speed: typeof a.gs === "number" ? a.gs : null,
      track: typeof a.track === "number" ? a.track : null,
      verticalRate: typeof a.baro_rate === "number" ? a.baro_rate : null,
      seen: typeof a.seen === "number" ? a.seen : null,
      squawk: a.squawk || "",
      category: a.category || "",
      emergency: a.emergency || "",
      onGround: a.alt_baro === "ground" || a.on_ground === true
    }));
}

function checkPassword(req, res) {
  const required = process.env.SITE_PASSWORD || "";

  if (required && req.headers["x-site-password"] !== required) {
    res.status(401).json({ error: "Senha do site incorreta." });
    return false;
  }

  return true;
}

async function fetchPlanespottersPhoto(kind, value) {
  if (!value) return null;

  try {
    const data = await fetchJson(
      `https://api.planespotters.net/pub/photos/${kind}/${encodeURIComponent(value)}`,
      {
        "Api-User-Agent": "SkyRadar/3.0 (personal aircraft photo lookup)"
      }
    );

    const p = (data.photos || [])[0];
    if (!p) return null;

    const img = p.thumbnail_large || p.thumbnail;
    if (!img?.src) return null;

    return {
      url: img.src,
      width: img.size?.width || null,
      height: img.size?.height || null,
      link: p.link || null,
      photographer: p.photographer || null
    };
  } catch {
    return null;
  }
}

async function fetchWikimediaIllustrative(model, airline) {
  const clean = [model, airline]
    .filter(Boolean)
    .join(" ")
    .replace(/commercial|passenger|aircraft|exterior|full|side|view|flight|airline|livery|in|the/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const query = clean || "airliner airplane";

  const searches = [
    query,
    query.split(/\s+/).slice(0, 3).join(" "),
    "airliner airplane side view"
  ].filter((v, i, a) => v && a.indexOf(v) === i);

  let candidates = [];

  for (const term of searches) {
    try {
      const data = await fetchJson(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(term)}&gsrnamespace=6&gsrlimit=40&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1200&format=json`,
        {
          "Api-User-Agent": "SkyRadar/3.0 (personal aircraft photo lookup)"
        }
      );

      const pages = Object.values(data.query?.pages || {});
      candidates.push(...pages.filter(x => x.imageinfo?.[0]?.thumburl));

      if (candidates.length >= 8) break;
    } catch {}
  }

  const seen = new Set();
  const reject = /interior|cabin|cockpit|galley|seat|lounge|terminal|airport building|toy|model aircraft|drawing|diagram|logo|engine close|wing view/i;

  const ranked = candidates
    .filter(x => {
      const k = x.title;
      if (seen.has(k)) return false;
      seen.add(k);

      const ii = x.imageinfo?.[0] || {};
      const text = (
        k + " " +
        (ii.extmetadata?.ImageDescription?.value || "")
          .replace(/<[^>]*>/g, " ")
      ).toLowerCase();

      return !reject.test(text) &&
        (!ii.mime || ii.mime.startsWith("image/"));
    })
    .map(x => {
      const ii = x.imageinfo?.[0] || {};
      const text = (
        x.title + " " +
        (ii.extmetadata?.ImageDescription?.value || "")
      ).toLowerCase();

      let score = 0;

      if (/aircraft|airplane|airliner|boeing|airbus|embraer|atr /.test(text)) score += 8;
      if (/side view|full view|in flight|flying|takeoff|landing|runway|parked/.test(text)) score += 5;
      if (/interior|cabin|cockpit|toy|drawing|diagram/.test(text)) score -= 20;

      if (ii.width && ii.height) {
        const ratio = ii.width / ii.height;
        if (ratio > 1.15) score += 2;
        else if (ratio < 0.8) score -= 2;
      }

      return { x, score };
    })
    .sort((a, b) => b.score - a.score);

  const chosen = ranked[0]?.x;
  const ii = chosen?.imageinfo?.[0];
  const meta = ii?.extmetadata || {};

  return {
    url: ii?.thumburl || ii?.url || null,
    title: chosen?.title || null,
    description: meta.ImageDescription?.value || null,
    artist: meta.Artist?.value || null,
    license: meta.LicenseShortName?.value || null
  };
}

async function lookupAircraftPhoto({ hex, reg, model, airline }) {
  let exact = hex
    ? await fetchPlanespottersPhoto("hex", hex)
    : null;

  if (!exact && reg) {
    exact = await fetchPlanespottersPhoto("reg", reg);
  }

  if (exact) {
    return {
      url: exact.url,
      width: exact.width,
      height: exact.height,
      link: exact.link,
      photographer: exact.photographer,
      source: "Planespotters.net",
      exact: true,
      photoType: "exact aircraft photo"
    };
  }

  const illustrative = await fetchWikimediaIllustrative(model, airline);

  return {
    url: illustrative.url,
    title: illustrative.title,
    description: illustrative.description,
    artist: illustrative.artist,
    license: illustrative.license,
    source: "Wikimedia Commons",
    exact: false,
    photoType: "illustrative aircraft photo"
  };
}

module.exports = {
  fetchJson,
  cached,
  safeNum,
  cleanAircraft,
  checkPassword,
  lookupAircraftPhoto
};
