
const { fetchJson, cached, safeNum, cleanAircraft, checkPassword } = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const lat = safeNum(req.query.lat, -90, 90);
    const lon = safeNum(req.query.lon, -180, 180);
    const radius = Math.round(safeNum(req.query.radius, 1, 250) || 100);

    if (lat === null || lon === null) {
      return res.status(400).json({ error: "Coordenadas inválidas." });
    }

    const key = `area:${lat.toFixed(2)}:${lon.toFixed(2)}:${radius}`;

    const data = await cached(key, () =>
      fetchJson(`https://api.adsb.lol/v2/point/${lat}/${lon}/${radius}`)
    );

    return res.status(200).json({
      aircraft: cleanAircraft(data.ac),
      total: data.total || 0,
      source: "ADSB.lol",
      updatedAt: Date.now(),
      cached: true
    });

  } catch (e) {
    return res.status(502).json({
      error: "Não foi possível consultar a fonte de dados agora.",
      detail: e.message
    });
  }
};
