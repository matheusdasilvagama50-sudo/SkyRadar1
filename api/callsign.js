
const { fetchJson, cached, cleanAircraft, checkPassword } = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const cs = String(req.query.q || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9 -]/g, "")
      .slice(0, 16);

    if (cs.length < 2) {
      return res.status(400).json({
        error: "Digite pelo menos 2 caracteres do callsign."
      });
    }

    const key = `callsign:${cs}`;

    const data = await cached(key, () =>
      fetchJson(`https://api.adsb.lol/v2/callsign/${encodeURIComponent(cs)}`)
    );

    return res.status(200).json({
      aircraft: cleanAircraft(data.ac),
      total: data.total || 0,
      source: "ADSB.lol",
      updatedAt: Date.now()
    });

  } catch (e) {
    return res.status(502).json({
      error: "Não foi possível consultar a fonte de dados agora.",
      detail: e.message
    });
  }
};
