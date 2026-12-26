
const {
  cached,
  checkPassword,
  lookupAircraftPhoto
} = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader(
    "Cache-Control",
    "public, s-maxage=3600, stale-while-revalidate=86400"
  );

  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const hex = String(req.query.hex || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-f0-9]/g, "")
      .slice(0, 12);

    const reg = String(req.query.reg || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 15);

    if (!hex && !reg) {
      return res.status(400).json({
        error: "Informe o código HEX ou matrícula da aeronave."
      });
    }

    const key = `photo:v4:${hex}:${reg}`;

    const photo = await cached(key, () =>
      lookupAircraftPhoto({ hex, reg })
    );

    return res.status(200).json(photo);

  } catch (error) {
    return res.status(502).json({
      error: "Erro ao buscar fotografia no Planespotters.",
      detail: error.message
    });
  }
};
