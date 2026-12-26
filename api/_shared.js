
const cache = new Map();
const CACHE_MS = 12 * 60 * 60 * 1000;

async function fetchJson(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "SkyRadar/1.0 (+https://github.com/matheusdasilvagama50-sudo)",
      ...headers
    },
    signal: AbortSignal.timeout(12000)
  });

  if (!response.ok) {
    throw new Error(`Erro HTTP ${response.status}`);
  }

  return response.json();
}

async function cached(key, loader) {
  const old = cache.get(key);

  if (old && Date.now() - old.time < CACHE_MS) {
    return old.value;
  }

  const value = await loader();
  cache.set(key, {
    time: Date.now(),
    value
  });

  return value;
}

function safeNum(value, min, max) {
  const number = Number(value);

  return Number.isFinite(number) &&
    number >= min &&
    number <= max
    ? number
    : null;
}

function cleanAircraft(aircraft) {
  return (aircraft || [])
    .filter(a =>
      Number.isFinite(a.lat) &&
      Number.isFinite(a.lon)
    )
    .map(a => ({
      hex: a.hex || "",
      callsign: (a.flight || "").trim(),
      registration: a.r || "",
      type: a.t || "",
      lat: a.lat,
      lon: a.lon,
      altitude: a.alt_baro === "ground"
        ? "ground"
        : typeof a.alt_baro === "number"
          ? a.alt_baro
          : null,
      altitudeGeom: typeof a.alt_geom === "number"
        ? a.alt_geom
        : null,
      speed: typeof a.gs === "number" ? a.gs : null,
      track: typeof a.track === "number" ? a.track : null,
      verticalRate: typeof a.baro_rate === "number"
        ? a.baro_rate
        : null,
      seen: typeof a.seen === "number" ? a.seen : null,
      squawk: a.squawk || "",
      category: a.category || "",
      emergency: a.emergency || "",
      onGround: a.alt_baro === "ground" ||
        a.on_ground === true
    }));
}

function checkPassword(req, res) {
  const required = process.env.SITE_PASSWORD || "";

  if (
    required &&
    req.headers["x-site-password"] !== required
  ) {
    res.status(401).json({
      error: "Senha do site incorreta."
    });

    return false;
  }

  return true;
}

// Busca fotografia real no Planespotters
async function fetchPlanespottersPhoto(kind, value) {
  if (!value) return null;

  try {
    const data = await fetchJson(
      `https://api.planespotters.net/pub/photos/${kind}/${encodeURIComponent(value)}`,
      {
        "Api-User-Agent": "SkyRadar/1.0"
      }
    );

    const photo = (data.photos || [])[0];

    if (!photo) return null;

    const image =
      photo.thumbnail_large ||
      photo.thumbnail;

    if (!image?.src) return null;

    return {
      id: photo.id || null,
      url: image.src,
      width: image.size?.width || null,
      height: image.size?.height || null,
      link: photo.link || null,
      photographer: photo.photographer || "Fotógrafo não informado",
      source: "Planespotters.net"
    };

  } catch (error) {
    return null;
  }
}

// Prioridade: código HEX; alternativa: matrícula
async function lookupAircraftPhoto({ hex, reg }) {
  let photo = null;

  if (hex) {
    photo = await fetchPlanespottersPhoto("hex", hex);
  }

  if (!photo && reg) {
    photo = await fetchPlanespottersPhoto("reg", reg);
  }

  if (!photo) {
    return {
      url: null,
      found: false,
      source: "Planespotters.net"
    };
  }

  return {
    ...photo,
    found: true,
    exact: true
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
