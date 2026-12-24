// Modelos, configuración de mapas y acceso a datos de OpenSky Network

const OPENSKY_API_URL =
  process.env.OPENSKY_API_URL || 'https://opensky-network.org/api/states/all';
const CACHE_TTL_MS = Number(process.env.OPENSKY_CACHE_TTL_MS) || 15000;
const REQUEST_TIMEOUT_MS = 12000;

const MAP_CONFIG = {
  defaultLayer: 'dark',
  tiles: {
    dark: {
      id: 'dark',
      name: 'Radar oscuro (CartoDB)',
      url:
        process.env.TILE_DARK_URL ||
        'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      maxZoom: 19,
    },
    osm: {
      id: 'osm',
      name: 'Estándar (OpenStreetMap)',
      url:
        process.env.TILE_OSM_URL ||
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    },
  },
  views: {
    mexico: {
      center: [23.6345, -102.5528],
      zoom: 5,
      bounds: {
        lamin: 14.5,
        lomin: -118.4,
        lamax: 32.72,
        lomax: -86.7,
      },
    },
    international: {
      center: [20, 0],
      zoom: 2,
      bounds: null,
    },
  },
};

// Caché simple en memoria para respetar los límites de consulta de OpenSky
const cacheStore = new Map();

/**
 * Normaliza un vector de estado de OpenSky Network a un objeto de vuelo legible.
 * Índices oficiales de OpenSky:
 * 0: icao24, 1: callsign, 2: origin_country, 3: time_position, 4: last_contact,
 * 5: longitude, 6: latitude, 7: baro_altitude, 8: on_ground, 9: velocity,
 * 10: true_track, 11: vertical_rate, 12: sensors, 13: geo_altitude, 14: squawk
 */
function parseStateVector(state) {
  if (!Array.isArray(state)) return null;

  const longitude = state[5];
  const latitude = state[6];

  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null;
  }

  const icao24 = typeof state[0] === 'string' ? state[0].trim().toUpperCase() : '';
  const rawCallsign = typeof state[1] === 'string' ? state[1].trim().toUpperCase() : '';
  const altitudeMeters =
    typeof state[13] === 'number'
      ? Math.round(state[13])
      : typeof state[7] === 'number'
        ? Math.round(state[7])
        : null;
  const velocityMs = typeof state[9] === 'number' ? Number(state[9].toFixed(1)) : null;

  return {
    icao24,
    callsign: rawCallsign || icao24 || 'SIN-ID',
    hasCallsign: Boolean(rawCallsign),
    originCountry: state[2] || 'Desconocido',
    latitude,
    longitude,
    altitudeMeters,
    altitudeFeet:
      altitudeMeters !== null ? Math.round(altitudeMeters * 3.28084) : null,
    onGround: Boolean(state[8]),
    velocityMs,
    velocityKmh: velocityMs !== null ? Math.round(velocityMs * 3.6) : null,
    heading: typeof state[10] === 'number' ? Math.round(state[10]) : 0,
    verticalRate:
      typeof state[11] === 'number' ? Number(state[11].toFixed(1)) : null,
    squawk: state[14] || null,
    lastContact: state[4] || state[3] || null,
  };
}

function buildOpenSkyUrl(bounds) {
  const url = new URL(OPENSKY_API_URL);
  if (bounds) {
    url.searchParams.set('lamin', String(bounds.lamin));
    url.searchParams.set('lomin', String(bounds.lomin));
    url.searchParams.set('lamax', String(bounds.lamax));
    url.searchParams.set('lomax', String(bounds.lomax));
  }
  return url.toString();
}

async function fetchOpenSkyStates({ cacheKey = 'all', bounds = null } = {}) {
  const now = Date.now();
  const cached = cacheStore.get(cacheKey);

  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return {
      ...cached.data,
      cached: true,
    };
  }

  const targetUrl = buildOpenSkyUrl(bounds);

  try {
    const response = await fetch(targetUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AdministradorDeVuelos/1.0',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`OpenSky respondió con estado ${response.status}`);
    }

    const payload = await response.json();
    const rawStates = Array.isArray(payload.states) ? payload.states : [];
    const flights = rawStates.map(parseStateVector).filter(Boolean);

    const result = {
      time: payload.time || Math.floor(now / 1000),
      source: 'OpenSky Network',
      totalAvailable: flights.length,
      flights,
    };

    cacheStore.set(cacheKey, {
      fetchedAt: now,
      data: result,
    });

    return {
      ...result,
      cached: false,
    };
  } catch (error) {
    // Si OpenSky falla o limita peticiones, devolver caché previa si existe
    if (cached) {
      return {
        ...cached.data,
        cached: true,
        stale: true,
        warning: error.message,
      };
    }
    throw error;
  }
}

function normalizeFlightCode(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '');
}

function getMapConfig() {
  return MAP_CONFIG;
}

async function getMexicoActiveFlights({ limit = 500 } = {}) {
  const data = await fetchOpenSkyStates({
    cacheKey: 'mexico',
    bounds: MAP_CONFIG.views.mexico.bounds,
  });

  const sorted = [...data.flights].sort(
    (a, b) => Number(a.onGround) - Number(b.onGround)
  );

  return {
    region: 'mexico',
    view: MAP_CONFIG.views.mexico,
    time: data.time,
    source: data.source,
    cached: data.cached,
    stale: Boolean(data.stale),
    totalAvailable: data.totalAvailable,
    flights: sorted.slice(0, limit),
  };
}

async function getInternationalActiveFlights({ limit = 450 } = {}) {
  const data = await fetchOpenSkyStates({
    cacheKey: 'all',
    bounds: null,
  });

  // Priorizar aeronaves en vuelo con callsign válido para una lectura limpia del mapa
  const airborne = data.flights.filter(
    (flight) => !flight.onGround && flight.hasCallsign
  );
  const pool = airborne.length > 0 ? airborne : data.flights;

  return {
    region: 'international',
    view: MAP_CONFIG.views.international,
    time: data.time,
    source: data.source,
    cached: data.cached,
    stale: Boolean(data.stale),
    totalAvailable: data.totalAvailable,
    flights: pool.slice(0, limit),
  };
}

async function findFlightsByCode(query) {
  const normalizedQuery = normalizeFlightCode(query);
  if (!normalizedQuery) {
    return {
      query: '',
      normalizedQuery: '',
      flights: [],
      totalAvailable: 0,
      time: Math.floor(Date.now() / 1000),
      source: 'OpenSky Network',
      cached: false,
    };
  }

  const data = await fetchOpenSkyStates({
    cacheKey: 'all',
    bounds: null,
  });

  const exactMatches = [];
  const partialMatches = [];

  for (const flight of data.flights) {
    const callsign = normalizeFlightCode(flight.callsign);
    const icao24 = normalizeFlightCode(flight.icao24);

    if (callsign === normalizedQuery || icao24 === normalizedQuery) {
      exactMatches.push(flight);
    } else if (
      callsign.includes(normalizedQuery) ||
      icao24.includes(normalizedQuery)
    ) {
      partialMatches.push(flight);
    }
  }

  const flights = [...exactMatches, ...partialMatches].slice(0, 25);

  return {
    query: String(query).trim().toUpperCase(),
    normalizedQuery,
    time: data.time,
    source: data.source,
    cached: data.cached,
    stale: Boolean(data.stale),
    totalAvailable: data.totalAvailable,
    flights,
  };
}

module.exports = {
  getMapConfig,
  getMexicoActiveFlights,
  getInternationalActiveFlights,
  findFlightsByCode,
  parseStateVector,
  normalizeFlightCode,
};
