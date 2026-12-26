
const { fetchJson, cached, checkPassword } = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const cs = String(req.query.callsign || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 16);

    if (!cs) {
      return res.status(400).json({
        error: "Callsign ausente."
      });
    }

    const data = await cached(
      `route:${cs}`,
      () => fetchJson(
        `https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`
      )
    );

    const f = data.response?.flightroute;

    return res.status(200).json({
      route: f ? {
        origin: f.origin || null,
        destination: f.destination || null,
        airline: f.airline || null
      } : null
    });

  } catch (e) {
    return res.status(502).json({
      error: "Não foi possível consultar a fonte de dados agora.",
      detail: e.message
    });
  }
};
