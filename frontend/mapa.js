/**
 * Endpoints del backend en Express.
 */
const API_ROUTES = {
  config: '/api/config',
  findFlight: (flightNumber) =>
    `/api/flights/${encodeURIComponent(flightNumber)}`,
  activeMexico: '/api/flights/active/mexico',
  activeInternational: '/api/flights/active/international',
};

const FALLBACK_MAP_CONFIG = {
  defaultLayer: 'dark',
  tiles: {
    dark: {
      id: 'dark',
      name: 'Radar oscuro (CartoDB)',
      url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    },
    osm: {
      id: 'osm',
      name: 'Estándar (OpenStreetMap)',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    },
  },
  views: {
    mexico: {
      center: [23.6345, -102.5528],
      zoom: 5,
      bounds: { lamin: 14.5, lomin: -118.4, lamax: 32.72, lomax: -86.7 },
    },
    international: {
      center: [20, 0],
      zoom: 2,
      bounds: null,
    },
  },
};

const radarTitle = document.getElementById('radar-title');
const radarMeta = document.getElementById('radar-meta');
const mapSearchForm = document.getElementById('map-search-form');
const mapFlightInput = document.getElementById('map-flight-input');
const modeMexicoButton = document.getElementById('btn-mode-mexico');
const modeInternationalButton = document.getElementById('btn-mode-international');
const layerDarkButton = document.getElementById('btn-layer-dark');
const layerOsmButton = document.getElementById('btn-layer-osm');
const refreshButton = document.getElementById('btn-refresh-radar');
const statusBanner = document.getElementById('map-status-banner');
const statusMessage = document.getElementById('map-status-message');

const flightDetails = document.getElementById('flight-details');
const matchesContainer = document.getElementById('flight-matches');
const closeDetailsButton = document.getElementById('btn-close-details');
const detailCallsign = document.getElementById('detail-callsign');
const detailStatus = document.getElementById('detail-status');
const detailIcao = document.getElementById('detail-icao');
const detailCountry = document.getElementById('detail-country');
const detailVelocity = document.getElementById('detail-velocity');
const detailAltitude = document.getElementById('detail-altitude');
const detailHeading = document.getElementById('detail-heading');
const detailCoords = document.getElementById('detail-coords');
const detailVRate = document.getElementById('detail-vrate');
const detailSquawk = document.getElementById('detail-squawk');
const detailContact = document.getElementById('detail-contact');

const state = {
  mapConfig: FALLBACK_MAP_CONFIG,
  map: null,
  tileLayer: null,
  markersLayer: null,
  activeLayerId: 'dark',
  mode: 'international',
  flightQuery: '',
  flights: [],
  selectedIcao: null,
  markersByIcao: new Map(),
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showStatus(message, { type = 'info' } = {}) {
  statusMessage.textContent = message;
  statusBanner.classList.remove('is-loading', 'is-error');
  if (type === 'loading') statusBanner.classList.add('is-loading');
  if (type === 'error') statusBanner.classList.add('is-error');
  statusBanner.hidden = false;
}

function hideStatus() {
  statusBanner.hidden = true;
  statusBanner.classList.remove('is-loading', 'is-error');
}

function setActiveModeButtons(mode) {
  modeMexicoButton.classList.toggle('is-active', mode === 'mexico');
  modeInternationalButton.classList.toggle('is-active', mode === 'international');
}

function parseRouteParams() {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const flightParam = (params.get('flight') || '').trim().toUpperCase();

  if (modeParam === 'flight' && flightParam) {
    return { mode: 'flight', flight: flightParam };
  }
  if (modeParam === 'mexico') {
    return { mode: 'mexico', flight: '' };
  }
  return { mode: 'international', flight: '' };
}

function updateUrlParams(mode, flight = '') {
  const url = new URL(window.location.href);
  url.searchParams.set('mode', mode);
  if (mode === 'flight' && flight) {
    url.searchParams.set('flight', flight);
  } else {
    url.searchParams.delete('flight');
  }
  window.history.replaceState({}, '', url.toString());
}

async function loadMapConfig() {
  try {
    const response = await fetch(API_ROUTES.config);
    if (!response.ok) return;
    const config = await response.json();
    if (config && config.tiles) {
      state.mapConfig = config;
      state.activeLayerId = config.defaultLayer || 'dark';
    }
  } catch {
    // Mantiene la configuración de respaldo
  }
}

function initMap(initialMode) {
  if (typeof L === 'undefined') {
    throw new Error('No se pudo cargar la librería Leaflet.');
  }

  if (state.map) return;

  const viewPreset =
    initialMode === 'mexico'
      ? state.mapConfig.views.mexico
      : state.mapConfig.views.international;

  state.map = L.map('flight-map', {
    center: viewPreset.center,
    zoom: viewPreset.zoom,
    minZoom: 2,
    zoomControl: true,
    worldCopyJump: true,
  });

  state.markersLayer = L.layerGroup().addTo(state.map);
  applyTileLayer(state.activeLayerId);
}

function applyTileLayer(layerId) {
  const tiles = state.mapConfig.tiles || FALLBACK_MAP_CONFIG.tiles;
  const tileSpec = tiles[layerId] || tiles.dark;
  state.activeLayerId = tileSpec.id;

  layerDarkButton.classList.toggle('is-active', tileSpec.id === 'dark');
  layerOsmButton.classList.toggle('is-active', tileSpec.id === 'osm');

  if (!state.map) return;

  if (state.tileLayer) {
    state.map.removeLayer(state.tileLayer);
  }

  state.tileLayer = L.tileLayer(tileSpec.url, {
    attribution: tileSpec.attribution,
    maxZoom: tileSpec.maxZoom || 19,
  }).addTo(state.map);
}

function createPlaneIcon(flight, isSelected = false) {
  const heading = Number.isFinite(flight.heading) ? flight.heading : 0;
  const classes = ['plane-icon-wrap'];
  if (flight.onGround) classes.push('is-ground');
  if (isSelected) classes.push('is-selected');

  return L.divIcon({
    className: 'plane-marker',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div class="${classes.join(' ')}" style="transform: rotate(${heading}deg)">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
      </svg>
    </div>`,
  });
}

function formatVelocity(flight) {
  if (flight.velocityKmh === null) return 'Sin dato';
  return `${flight.velocityKmh} km/h (${flight.velocityMs} m/s)`;
}

function formatAltitude(flight) {
  if (flight.onGround) return 'En tierra';
  if (flight.altitudeMeters === null) return 'Sin dato';
  return `${flight.altitudeMeters.toLocaleString('es-MX')} m (${flight.altitudeFeet.toLocaleString('es-MX')} ft)`;
}

function formatVerticalRate(vRate) {
  if (vRate === null || vRate === undefined) return 'Sin dato';
  const sign = vRate > 0 ? '+' : '';
  return `${sign}${vRate} m/s`;
}

function formatContactTime(unixSeconds) {
  if (!unixSeconds) return 'Sin dato';
  return new Date(unixSeconds * 1000).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatUpdatedMeta(unixSeconds) {
  if (!unixSeconds) return 'Recién actualizado';
  return `Actualizado ${formatContactTime(unixSeconds)}`;
}

function renderFlightDetails(flight) {
  if (!flight) {
    flightDetails.hidden = true;
    return;
  }

  detailCallsign.textContent = flight.callsign;
  detailStatus.textContent = flight.onGround ? 'En tierra' : 'En vuelo';
  detailIcao.textContent = flight.icao24 || 'N/A';
  detailCountry.textContent = flight.originCountry || 'Desconocido';
  detailVelocity.textContent = formatVelocity(flight);
  detailAltitude.textContent = formatAltitude(flight);
  detailHeading.textContent = `${flight.heading}°`;
  detailCoords.textContent = `${flight.latitude.toFixed(3)}, ${flight.longitude.toFixed(3)}`;
  detailVRate.textContent = formatVerticalRate(flight.verticalRate);
  detailSquawk.textContent = flight.squawk || 'N/A';
  detailContact.textContent = formatContactTime(flight.lastContact);

  flightDetails.hidden = false;
}

function selectFlight(flight, { panTo = false } = {}) {
  if (!flight) return;

  const prevIcao = state.selectedIcao;
  state.selectedIcao = flight.icao24;

  if (prevIcao && state.markersByIcao.has(prevIcao)) {
    const prevEntry = state.markersByIcao.get(prevIcao);
    prevEntry.marker.setIcon(createPlaneIcon(prevEntry.flight, false));
  }

  if (state.markersByIcao.has(flight.icao24)) {
    const currEntry = state.markersByIcao.get(flight.icao24);
    currEntry.marker.setIcon(createPlaneIcon(currEntry.flight, true));
    if (panTo && state.map) {
      state.map.setView(
        [flight.latitude, flight.longitude],
        Math.max(state.map.getZoom(), 7),
        { animate: true }
      );
      currEntry.marker.openPopup();
    }
  }

  for (const chip of matchesContainer.querySelectorAll('.match-chip')) {
    chip.classList.toggle('is-active', chip.dataset.icao === flight.icao24);
  }

  renderFlightDetails(flight);
}

function renderMatchChips(flights) {
  matchesContainer.replaceChildren();

  if (flights.length <= 1) {
    matchesContainer.hidden = true;
    return;
  }

  flights.forEach((flight) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'match-chip';
    chip.dataset.icao = flight.icao24;
    chip.textContent = `${flight.callsign} · ${flight.originCountry}`;
    chip.addEventListener('click', () => {
      selectFlight(flight, { panTo: true });
    });
    matchesContainer.appendChild(chip);
  });

  matchesContainer.hidden = false;
}

function renderFlights(flights, { view = null, fitFlightBounds = false } = {}) {
  state.markersLayer.clearLayers();
  state.markersByIcao.clear();
  state.flights = flights;

  const latLngs = [];

  for (const flight of flights) {
    const marker = L.marker([flight.latitude, flight.longitude], {
      icon: createPlaneIcon(flight, flight.icao24 === state.selectedIcao),
      title: flight.callsign,
    });

    const popupHtml = `
      <div class="popup-callsign">${escapeHtml(flight.callsign)}</div>
      <div class="popup-meta">
        <div>País: ${escapeHtml(flight.originCountry)}</div>
        <div>Velocidad: ${escapeHtml(formatVelocity(flight))}</div>
        <div>Altitud: ${escapeHtml(formatAltitude(flight))}</div>
        <div>Rumbo: ${escapeHtml(flight.heading)}°</div>
      </div>
    `;

    marker.bindPopup(popupHtml);
    marker.on('click', () => selectFlight(flight));
    marker.addTo(state.markersLayer);

    state.markersByIcao.set(flight.icao24, { marker, flight });
    latLngs.push([flight.latitude, flight.longitude]);
  }

  if (fitFlightBounds && latLngs.length > 0) {
    if (latLngs.length === 1) {
      state.map.setView(latLngs[0], 7);
    } else {
      state.map.fitBounds(latLngs, { padding: [60, 60], maxZoom: 7 });
    }
  } else if (view?.bounds) {
    state.map.fitBounds(
      [
        [view.bounds.lamin, view.bounds.lomin],
        [view.bounds.lamax, view.bounds.lomax],
      ],
      { padding: [24, 24] }
    );
  } else if (view?.center) {
    state.map.setView(view.center, view.zoom || 2);
  }
}

async function fetchJson(url) {
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Error HTTP ${response.status}`);
  }
  return data;
}

async function loadMexicoMode() {
  state.mode = 'mexico';
  state.flightQuery = '';
  updateUrlParams('mexico');
  setActiveModeButtons('mexico');
  refreshButton.disabled = true;
  showStatus('Cargando vuelos activos en México...', { type: 'loading' });

  try {
    const data = await fetchJson(API_ROUTES.activeMexico);
    hideStatus();
    radarTitle.textContent = 'Vuelos activos en México';
    const cacheNote = data.stale ? ' (caché de respaldo)' : '';
    radarMeta.textContent = `${data.count} vuelos mostrados de ${data.totalAvailable} detectados · ${formatUpdatedMeta(data.time)}${cacheNote}`;

    matchesContainer.hidden = true;
    state.selectedIcao = null;
    renderFlightDetails(null);
    renderFlights(data.flights, { view: data.view });
  } catch (error) {
    showStatus(error.message, { type: 'error' });
  } finally {
    refreshButton.disabled = false;
  }
}

async function loadInternationalMode() {
  state.mode = 'international';
  state.flightQuery = '';
  updateUrlParams('international');
  setActiveModeButtons('international');
  refreshButton.disabled = true;
  showStatus('Cargando vuelos activos internacionales...', { type: 'loading' });

  try {
    const data = await fetchJson(API_ROUTES.activeInternational);
    hideStatus();
    radarTitle.textContent = 'Vuelos activos internacionales';
    const cacheNote = data.stale ? ' (caché de respaldo)' : '';
    radarMeta.textContent = `${data.count} vuelos mostrados de ${data.totalAvailable.toLocaleString('es-MX')} globales · ${formatUpdatedMeta(data.time)}${cacheNote}`;

    matchesContainer.hidden = true;
    state.selectedIcao = null;
    renderFlightDetails(null);
    renderFlights(data.flights, { view: data.view });
  } catch (error) {
    showStatus(error.message, { type: 'error' });
  } finally {
    refreshButton.disabled = false;
  }
}

async function loadFlightMode(flightNumber) {
  const normalized = flightNumber.trim().toUpperCase();
  state.mode = 'flight';
  state.flightQuery = normalized;
  mapFlightInput.value = normalized;
  updateUrlParams('flight', normalized);
  setActiveModeButtons(null);
  refreshButton.disabled = true;
  showStatus(`Buscando el vuelo "${normalized}"...`, { type: 'loading' });

  try {
    const data = await fetchJson(API_ROUTES.findFlight(normalized));
    hideStatus();
    radarTitle.textContent = `Vuelo ${data.query}`;
    radarMeta.textContent = `${data.count} coincidencia(s) · ${formatUpdatedMeta(data.time)}`;

    renderMatchChips(data.flights);
    renderFlights(data.flights, { fitFlightBounds: true });

    if (data.flights.length > 0) {
      selectFlight(data.flights[0], { panTo: true });
    } else {
      renderFlightDetails(null);
    }
  } catch (error) {
    radarTitle.textContent = `Vuelo ${normalized}`;
    radarMeta.textContent = 'Sin resultados activos';
    state.markersLayer?.clearLayers();
    renderFlightDetails(null);
    showStatus(error.message, { type: 'error' });
  } finally {
    refreshButton.disabled = false;
  }
}

mapSearchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const query = mapFlightInput.value.trim().toUpperCase();
  if (!query) {
    mapFlightInput.focus();
    return;
  }
  loadFlightMode(query);
});

modeMexicoButton.addEventListener('click', loadMexicoMode);
modeInternationalButton.addEventListener('click', loadInternationalMode);
layerDarkButton.addEventListener('click', () => applyTileLayer('dark'));
layerOsmButton.addEventListener('click', () => applyTileLayer('osm'));
closeDetailsButton.addEventListener('click', () => renderFlightDetails(null));

refreshButton.addEventListener('click', () => {
  if (state.mode === 'mexico') {
    loadMexicoMode();
  } else if (state.mode === 'flight' && state.flightQuery) {
    loadFlightMode(state.flightQuery);
  } else {
    loadInternationalMode();
  }
});

async function bootstrap() {
  const route = parseRouteParams();
  await loadMapConfig();
  initMap(route.mode);

  if (route.mode === 'flight' && route.flight) {
    await loadFlightMode(route.flight);
  } else if (route.mode === 'mexico') {
    await loadMexicoMode();
  } else {
    await loadInternationalMode();
  }
}

bootstrap();
