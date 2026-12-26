
const {
  fetchJson,
  cached,
  cleanAircraft,
  checkPassword
} = require("./_shared");

const AIRLINES = {
  "EMIRATES": "UAE",
  "GOL": "GLO",
  "GOL LINHAS AEREAS": "GLO",
  "LATAM": "LAN",
  "LATAM AIRLINES": "LAN",
  "AZUL": "AZU",
  "AZUL LINHAS AEREAS": "AZU",
  "QATAR": "QTR",
  "QATAR AIRWAYS": "QTR",
  "LUFTHANSA": "DLH",
  "AMERICAN AIRLINES": "AAL",
  "UNITED AIRLINES": "UAL",
  "DELTA": "DAL",
  "DELTA AIR LINES": "DAL",
  "BRITISH AIRWAYS": "BAW",
  "AIR FRANCE": "AFR",
  "KLM": "KLM",
  "TURKISH AIRLINES": "THY",
  "RYANAIR": "RYR",
  "EASYJET": "EZY",
  "SINGAPORE AIRLINES": "SIA",
  "QANTAS": "QFA",
  "AIR CANADA": "ACA",
  "AVIANCA": "AVA",
  "COPA AIRLINES": "CMP",
  "AEROMEXICO": "AMX",
  "IBERIA": "IBE",
  "TAP": "TAP",
  "TAP AIR PORTUGAL": "TAP",
  "ETIHAD": "ETD",
  "ETIHAD AIRWAYS": "ETD",
  "SAUDIA": "SVA",
  "AIR INDIA": "AIC",
  "INDIGO": "IGO",
  "JAPAN AIRLINES": "JAL",
  "ALL NIPPON AIRWAYS": "ANA",
  "KOREAN AIR": "KAL",
  "AIR CHINA": "CCA"
};

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const raw = String(req.query.q || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, " ");

    if (raw.length < 2) {
      return res.status(400).json({
        error: "Digite um voo ou nome de companhia aérea."
      });
    }

    const normalized = raw.replace(/[^A-Z0-9 ]/g, "");
    const airlinePrefix = AIRLINES[normalized];

    const search = airlinePrefix || raw
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 12);

    const data = await cached(
      `callsign:${search}`,
      () => fetchJson(
        `https://api.adsb.lol/v2/callsign/${encodeURIComponent(search)}`
      )
    );

    const aircraft = cleanAircraft(data.ac);

    return res.status(200).json({
      aircraft,
      total: aircraft.length,
      search: raw,
      airlinePrefix: airlinePrefix || null,
      source: "ADSB.lol",
      updatedAt: Date.now()
    });

  } catch (error) {
    return res.status(502).json({
      error: "Não foi possível pesquisar esse voo ou companhia.",
      detail: error.message
    });
  }
};
