
const {
  fetchJson,
  cached,
  cleanAircraft,
  checkPassword
} = require("./_shared");

const MODELS = {
  "AIRBUS A380": "A388",
  "A380": "A388",
  "AIRBUS A320": "A320",
  "A320": "A320",
  "AIRBUS A320NEO": "A20N",
  "A320NEO": "A20N",
  "AIRBUS A321": "A321",
  "A321": "A321",
  "AIRBUS A350": "A359",
  "A350": "A359",
  "AIRBUS A350-1000": "A35K",
  "AIRBUS A330": "A333",
  "A330": "A333",
  "BOEING 737": "B737",
  "737": "B737",
  "BOEING 737-800": "B738",
  "737-800": "B738",
  "BOEING 737 MAX 8": "B38M",
  "737 MAX 8": "B38M",
  "BOEING 777": "B772",
  "777": "B772",
  "BOEING 777-300ER": "B77W",
  "777-300ER": "B77W",
  "BOEING 787": "B789",
  "787": "B789",
  "BOEING 787-9": "B789",
  "EMBRAER 190": "E190",
  "E190": "E190",
  "EMBRAER 195": "E195",
  "E195": "E195",
  "ATR 72": "AT76",
  "ATR72": "AT76"
};

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const raw = String(
      req.query.type || req.query.q || ""
    ).trim().toUpperCase();

    if (!raw) {
      return res.status(400).json({
        error: "Digite o modelo da aeronave."
      });
    }

    const normalized = raw.replace(/\s+/g, " ");
    const type = MODELS[normalized] ||
      normalized.replace(/[^A-Z0-9]/g, "");

    if (type.length < 2 || type.length > 8) {
      return res.status(400).json({
        error: "Modelo inválido."
      });
    }

    const data = await cached(
      `type:${type}`,
      () => fetchJson(
        `https://api.adsb.lol/v2/type/${encodeURIComponent(type)}`
      )
    );

    const aircraft = cleanAircraft(data.ac);

    return res.status(200).json({
      aircraft,
      total: aircraft.length,
      type,
      searchedName: raw,
      source: "ADSB.lol",
      updatedAt: Date.now()
    });

  } catch (error) {
    return res.status(502).json({
      error: "Não foi possível pesquisar esse modelo.",
      detail: error.message
    });
  }
};
