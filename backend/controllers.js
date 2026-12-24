// Controladores del backend
const models = require('./models');

function parseLimit(rawLimit, fallback, max = 1000) {
  const parsed = Number.parseInt(rawLimit, 10);
  if (Number.isNaN(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

function handleUpstreamError(res, error) {
  const isTimeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
  return res.status(isTimeout ? 504 : 502).json({
    error: 'No se pudo consultar la señal de vuelos en tiempo real (OpenSky Network).',
    details: error?.message || 'Error de conexión con el servicio externo.',
  });
}

function getConfig(req, res) {
  return res.json(models.getMapConfig());
}

async function getMexicoFlights(req, res) {
  try {
    const limit = parseLimit(req.query.limit, 500);
    const result = await models.getMexicoActiveFlights({ limit });
    return res.json({
      ...result,
      count: result.flights.length,
    });
  } catch (error) {
    return handleUpstreamError(res, error);
  }
}

async function getInternationalFlights(req, res) {
  try {
    const limit = parseLimit(req.query.limit, 450);
    const result = await models.getInternationalActiveFlights({ limit });
    return res.json({
      ...result,
      count: result.flights.length,
    });
  } catch (error) {
    return handleUpstreamError(res, error);
  }
}

async function getFlightByNumber(req, res) {
  const rawQuery = req.params.flightNumber || '';
  if (!models.normalizeFlightCode(rawQuery)) {
    return res.status(400).json({
      error: 'Debes proporcionar un número de vuelo o código ICAO24 válido.',
    });
  }

  try {
    const result = await models.findFlightsByCode(rawQuery);
    if (result.flights.length === 0) {
      return res.status(404).json({
        query: result.query,
        count: 0,
        flights: [],
        time: result.time,
        error: `No se encontraron vuelos activos para "${result.query}". Verifica el indicativo ICAO/callsign (ej. AMX402, VOI, AAL).`,
      });
    }

    return res.json({
      ...result,
      count: result.flights.length,
    });
  } catch (error) {
    return handleUpstreamError(res, error);
  }
}

module.exports = {
  getConfig,
  getMexicoFlights,
  getInternationalFlights,
  getFlightByNumber,
};
