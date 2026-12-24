/**
 * Endpoints del backend en Express.
 */
const BACKEND_ROUTES = {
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
    mexico: { center: [23.6345, -102.5528], zoom: 5 },
    international: { center: [20, 0], zoom: 2 },
  },
};

const searchForm = document.getElementById('flight-search-form');
const flightInput = document.getElementById('flight-number');
const flightError = document.getElementById('flight-error');
const findFlightButton = document.getElementById('btn-find-flight');
const mexicoButton = document.getElementById('btn-mexico-flights');
const internationalButton = document.getElementById('btn-international-flights');
const statusBanner = document.getElementById('status-banner');
const statusMessage = document.getElementById('status-message');

const radarSection = document.getElementById('radar-section');
const radarTitle = document.getElementById('radar-title');
const radarMeta = document.getElementById('radar-meta');
const layerDarkButton = document.getElementById('btn-layer-dark');
const layerOsmButton = document.getElementById('btn-layer-osm');
const refreshButton = document.getElementById('btn-refresh-radar');
const matchesContainer = document.getElementById('flight-matches');

const flightDetails = document.getElementById('flight-details');
const detailCallsign = document.getElementById('detail-callsign');
const detailStatus = document.getElementById('detail-status');
const detailIcao = document.getElementById('detail-icao');
const detailCountry = document.getElementById('detail-country');
const detailVelocity = document.getElementById('detail-velocity');
const detailAltitude = document.getElementById('detail-altitude');
const detailHeading = document.getElementById('detail-heading');
const detailCoords = document.getElementById('detail-coords');

const state = {
  mapConfig: FALLBACK_MAP_CONFIG,
  map: null,
  tileLayer: null,
  markersLayer: null,
  activeLayerId: 'dark',
  lastMode: null, // { type: 'mexico' | 'international' | 'search', query?: string }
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

function setFieldError(message) {
  if (!message) {
    flightError.textContent = '';
    flightError.hidden = true;
    flightInput.removeAttribute('aria-invalid');
    return;
  }

  flightError.textContent = message;
  flightError.hidden = false;
  flightInput.setAttribute('aria-invalid', 'true');
}

function setActiveCard(routeName) {
  mexicoButton.classList.toggle('is-active', routeName === 'mexico');
  internationalButton.classList.toggle(
    'is-active',
    routeName === 'international'
  );
}

function setLoadingState(isLoading) {
  findFlightButton.disabled = isLoading;
  mexicoButton.disabled = isLoading;
  internationalButton.disabled = isLoading;
  refreshButton.disabled = isLoading;
}

async function loadMapConfig() {
  try {
    const response = await fetch(BACKEND_ROUTES.config);
    if (!response.ok) return;
    const config = await response.json();
    if (config && config.tiles) {
      state.mapConfig = config;
      state.activeLayerId = config.defaultLayer || 'dark';
    }
  } catch {
    // Mantiene la configuración de respaldo si falla la precarga
  }
}

function ensureMapInitialized() {
  if (typeof L === 'undefined') {
    throw new Error('La librería Leaflet no se pudo cargar.');
  }

  radarSection.hidden = false;

  if (!state.map) {
    const defaultView = state.mapConfig.views?.mexico || {
      center: [23.6345, -102.5528],
      zoom: 5,
    };

    state.map = L.map('flight-map', {
      center: defaultView.center,
      zoom: defaultView.zoom,
      zoomControl: true,
      worldCopyJump: true,
    });

    state.markersLayer = L.layerGroup().addTo(state.map);
    applyTileLayer(state.activeLayerId);
  }

  setTimeout(() => {
    state.map?.invalidateSize();
  }, 50);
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
      state.map.setView([flight.latitude, flight.longitude], Math.max(state.map.getZoom(), 6), {
        animate: true,
      });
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

function renderFlightsOnMap(flights, { view = null, fitBounds = false } = {}) {
  ensureMapInitialized();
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

  if (fitBounds && latLngs.length > 0) {
    if (latLngs.length === 1) {
      state.map.setView(latLngs[0], 7);
    } else {
      state.map.fitBounds(latLngs, { padding: [48, 48], maxZoom: 7 });
    }
  } else if (view && view.center) {
    state.map.setView(view.center, view.zoom || 4);
  }
}

function formatUpdatedTime(unixSeconds) {
  if (!unixSeconds) return 'Recién actualizado';
  const date = new Date(unixSeconds * 1000);
  return `Actualizado ${date.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`;
}

async function fetchJson(url) {
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Error HTTP ${response.status}`);
  }
  return data;
}

async function handleFindFlight(flightNumber) {
  state.lastMode = { type: 'search', query: flightNumber };
  setActiveCard(null);
  setLoadingState(true);
  showStatus(`Buscando el vuelo "${flightNumber}" en OpenSky Network...`, {
    type: 'loading',
  });

  try {
    const data = await fetchJson(BACKEND_ROUTES.findFlight(flightNumber));
    hideStatus();

    radarTitle.textContent = `Búsqueda: ${data.query}`;
    radarMeta.textContent = `${data.count} coincidencia(s) · ${formatUpdatedTime(data.time)}`;

    renderMatchChips(data.flights);
    renderFlightsOnMap(data.flights, { fitBounds: true });

    if (data.flights.length > 0) {
      selectFlight(data.flights[0], { panTo: true });
    } else {
      renderFlightDetails(null);
    }
  } catch (error) {
    showStatus(error.message, { type: 'error' });
  } finally {
    setLoadingState(false);
  }
}

async function handleMexicoFlights() {
  state.lastMode = { type: 'mexico' };
  setActiveCard('mexico');
  setLoadingState(true);
  showStatus('Cargando vuelos activos sobre México...', { type: 'loading' });

  try {
    const data = await fetchJson(BACKEND_ROUTES.activeMexico);
    hideStatus();

    radarTitle.textContent = 'Radar en vivo · México';
    const cacheNote = data.stale ? ' (caché de respaldo)' : '';
    radarMeta.textContent = `${data.count} vuelos mostrados de ${data.totalAvailable} detectados · ${formatUpdatedTime(data.time)}${cacheNote}`;

    matchesContainer.hidden = true;
    state.selectedIcao = null;
    renderFlightDetails(null);
    renderFlightsOnMap(data.flights, { view: data.view });
  } catch (error) {
    showStatus(error.message, { type: 'error' });
  } finally {
    setLoadingState(false);
  }
}

async function handleInternationalFlights() {
  state.lastMode = { type: 'international' };
  setActiveCard('international');
  setLoadingState(true);
  showStatus('Cargando vuelos activos internacionales...', { type: 'loading' });

  try {
    const data = await fetchJson(BACKEND_ROUTES.activeInternational);
    hideStatus();

    radarTitle.textContent = 'Radar en vivo · Internacional';
    const cacheNote = data.stale ? ' (caché de respaldo)' : '';
    radarMeta.textContent = `${data.count} vuelos mostrados de ${data.totalAvailable.toLocaleString('es-MX')} globales · ${formatUpdatedTime(data.time)}${cacheNote}`;

    matchesContainer.hidden = true;
    state.selectedIcao = null;
    renderFlightDetails(null);
    renderFlightsOnMap(data.flights, { view: data.view });
  } catch (error) {
    showStatus(error.message, { type: 'error' });
  } finally {
    setLoadingState(false);
  }
}

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const normalized = flightInput.value.trim().toUpperCase();

  if (!normalized) {
    setFieldError('Ingresa un número de vuelo para continuar.');
    flightInput.focus();
    return;
  }

  setFieldError('');
  flightInput.value = normalized;
  handleFindFlight(normalized);
});

flightInput.addEventListener('input', () => {
  if (!flightError.hidden && flightInput.value.trim()) {
    setFieldError('');
  }
});

mexicoButton.addEventListener('click', handleMexicoFlights);
internationalButton.addEventListener('click', handleInternationalFlights);

layerDarkButton.addEventListener('click', () => applyTileLayer('dark'));
layerOsmButton.addEventListener('click', () => applyTileLayer('osm'));

refreshButton.addEventListener('click', () => {
  if (!state.lastMode) return;
  if (state.lastMode.type === 'mexico') {
    handleMexicoFlights();
  } else if (state.lastMode.type === 'international') {
    handleInternationalFlights();
  } else if (state.lastMode.type === 'search' && state.lastMode.query) {
    handleFindFlight(state.lastMode.query);
  }
});

loadMapConfig();
