
const { fetchJson, checkPassword } = require("./_shared");

// Cole sua chave NOVA da Aviationstack aqui.
// Não utilize a chave que já foi exposta.
const AVIATIONSTACK_API_KEY = "7eb28331359b28fb4c7781f88bd5e690";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");

    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  if (!checkPassword(req, res)) return;

  if (
    !AVIATIONSTACK_API_KEY ||
    AVIATIONSTACK_API_KEY === "7eb28331359b28fb4c7781f88bd5e690"
  ) {
    return res.status(500).json({
      error: "Configure a chave da Aviationstack no arquivo."
    });
  }

  const flight = String(req.query.flight || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);

  if (!flight) {
    return res.status(400).json({
      error: "Informe o callsign do voo."
    });
  }

  try {
    const params = new URLSearchParams({
      access_key: AVIATIONSTACK_API_KEY,
      flight_icao: flight
    });

    const url =
      `https://api.aviationstack.com/v1/flights?${params.toString()}`;

    const data = await fetchJson(url);

    if (data.error) {
      console.error("Aviationstack:", data.error);

      return res.status(502).json({
        error: "Erro retornado pela Aviationstack.",
        detail: data.error.message || "Consulta indisponível."
      });
    }

    const result = (data.data || []).find(item =>
      String(item.flight?.icao || "").toUpperCase() === flight
    );

    if (!result) {
      return res.status(200).json({
        found: false,
        route: null,
        message: "Rota não disponível."
      });
    }

    function airport(item) {
      if (!item) return null;

      const lat = Number(item.latitude);
      const lon = Number(item.longitude);

      return {
        name: item.airport || null,
        iata_code: item.iata || null,
        icao_code: item.icao || null,
        municipality: item.timezone
          ? item.timezone.split("/").pop().replace(/_/g, " ")
          : null,
        latitude:
          Number.isFinite(lat) && lat >= -90 && lat <= 90
            ? lat
            : null,
        longitude:
          Number.isFinite(lon) && lon >= -180 && lon <= 180
            ? lon
            : null
      };
    }

    const origin = airport(result.departure);
    const destination = airport(result.arrival);

    if (
      !origin?.icao_code ||
      !destination?.icao_code ||
      origin.icao_code === destination.icao_code
    ) {
      return res.status(200).json({
        found: false,
        route: null,
        message: "Aeroportos não identificados com segurança."
      });
    }

    return res.status(200).json({
      found: true,
      source: "Aviationstack",
      route: {
        origin,
        destination,
        airline: {
          name: result.airline?.name || null,
          iata: result.airline?.iata || null,
          icao: result.airline?.icao || null
        },
        flight: {
          iata: result.flight?.iata || null,
          icao: result.flight?.icao || null,
          number: result.flight?.number || null
        },
        status: result.flight_status || null
      }
    });

  } catch (error) {
    console.error("Erro Aviationstack:", error);

    return res.status(502).json({
      error: "Não foi possível consultar a Aviationstack."
    });
  }
};
