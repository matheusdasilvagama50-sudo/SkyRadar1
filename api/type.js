const { fetchJson, cached, checkPassword } = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const type = String(req.query.q || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 10);

    if (!type) {
      return res.status(400).json({
        error: "Informe o modelo da aeronave."
      });
    }

    const key = `type:${type}`;

    const result = await cached(key, async () => {
      const data = await fetchJson(
        `https://api.adsb.lol/v2/type/${encodeURIComponent(type)}`
      );

      return data;
    });

    return res.status(200).json({
      aircraft: result.ac || [],
      total: result.total || 0,
      type,
      source: "ADSB.lol",
      updatedAt: Date.now()
    });

  } catch (e) {
    return res.status(502).json({
      error: "Não foi possível consultar aeronaves desse modelo.",
      detail: e.message
    });
  }
};

