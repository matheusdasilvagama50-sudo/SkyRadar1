
const {
  fetchJson,
  cached,
  safeNum,
  cleanAircraft,
  checkPassword
} = require("./_shared");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");

    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  if (!checkPassword(req, res)) return;

  try {
    const lat = safeNum(req.query.lat, -90, 90);
    const lon = safeNum(req.query.lon, -180, 180);

    const radius = Math.round(
      safeNum(req.query.radius, 1, 250) || 100
    );

    if (lat === null || lon === null) {
      return res.status(400).json({
        error: "Coordenadas inválidas."
      });
    }

    const key = `aircraft:${lat.toFixed(2)}:${lon.toFixed(2)}:${radius}`;

    const result = await cached(
      key,
      async () => {
        const data = await fetchJson(
          `https://api.adsb.lol/v2/point/${lat}/${lon}/${radius}`
        );

        return {
          aircraft: cleanAircraft(
            Array.isArray(data?.ac) ? data.ac : []
          ),
          source: "ADSB.lol"
        };
      },
      10 * 1000
    );

    return res.status(200).json({
      aircraft: result.aircraft,
      total: result.aircraft.length,
      source: result.source,
      updatedAt: Date.now()
    });

  } catch (error) {
    console.error("Erro na API aircraft:", error);

    return res.status(502).json({
      error: "Não foi possível consultar as aeronaves agora.",
      detail: "A fonte ADS-B pode estar temporariamente indisponível."
    });
  }
};
