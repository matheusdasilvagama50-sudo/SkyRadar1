
const { fetchJson, cached, checkPassword } = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const q = String(req.query.q || "").trim().slice(0, 120);

    if (q.length < 2) {
      return res.status(400).json({
        error: "Digite uma localização."
      });
    }

    const key = `geo:${q.toLowerCase()}`;

    const result = await cached(key, () =>
      fetchJson(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`
      )
    );

    return res.status(200).json({
      results: (result || []).map(x => ({
        name: x.display_name,
        lat: Number(x.lat),
        lon: Number(x.lon),
        type: x.type
      }))
    });

  } catch (e) {
    return res.status(502).json({
      error: "Não foi possível consultar a fonte de dados agora.",
      detail: e.message
    });
  }
};
