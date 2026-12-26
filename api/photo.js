
const { lookupAircraftPhoto, checkPassword } = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!checkPassword(req, res)) return;

  try {
    const hex = String(req.query.hex || "").trim().toLowerCase().slice(0, 12);
    const reg = String(req.query.reg || "").trim().toUpperCase().slice(0, 15);
    const model = String(req.query.model || "").trim().slice(0, 60);
    const airline = String(req.query.airline || "").trim().slice(0, 60);

    if (!hex && !reg && !model) {
      return res.status(400).json({
        error: "Informe o código hex, matrícula ou modelo da aeronave."
      });
    }

    const photo = await lookupAircraftPhoto({
      hex,
      reg,
      model,
      airline
    });

    return res.status(200).json({
      photo,
      found: Boolean(photo?.url)
    });

  } catch (e) {
    return res.status(502).json({
      error: "Não foi possível buscar a fotografia da aeronave.",
      detail: e.message
    });
  }
};
