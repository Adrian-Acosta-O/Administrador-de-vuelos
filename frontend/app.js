/**
 * Rutas previstas del backend.
 * Sustituye o ajusta estos endpoints cuando conectes el servidor.
 */
const BACKEND_ROUTES = {
  findFlight: (flightNumber) =>
    `/api/flights/${encodeURIComponent(flightNumber)}`,
  activeMexico: '/api/flights/active/mexico',
  activeInternational: '/api/flights/active/international',
};

const searchForm = document.getElementById('flight-search-form');
const flightInput = document.getElementById('flight-number');
const flightError = document.getElementById('flight-error');
const mexicoButton = document.getElementById('btn-mexico-flights');
const internationalButton = document.getElementById('btn-international-flights');
const statusBanner = document.getElementById('status-banner');
const statusMessage = document.getElementById('status-message');

/**
 * Muestra un estado informativo en la interfaz para indicar
 * la acción que se conectará al backend.
 */
function showPendingBackendStatus(message) {
  statusMessage.textContent = message;
  statusBanner.hidden = false;
}

/**
 * Limpia o muestra un error de validación en el campo de número de vuelo.
 */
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

/**
 * Acción: Buscar un vuelo específico por número de vuelo.
 * Conectar aquí la llamada fetch() o redirección hacia el backend.
 */
function handleFindFlight(flightNumber) {
  const endpoint = BACKEND_ROUTES.findFlight(flightNumber);
  showPendingBackendStatus(
    `Búsqueda lista para el vuelo "${flightNumber}" (pendiente de conexión con ${endpoint}).`
  );
}

/**
 * Acción: Ver vuelos activos en tiempo real ajustados al mapa de México.
 * Conectar aquí la llamada fetch() o redirección hacia el backend.
 */
function handleMexicoFlights() {
  showPendingBackendStatus(
    `Vista de vuelos activos en México lista para conectar con ${BACKEND_ROUTES.activeMexico}.`
  );
}

/**
 * Acción: Ver vuelos activos internacionales en tiempo real.
 * Conectar aquí la llamada fetch() o redirección hacia el backend.
 */
function handleInternationalFlights() {
  showPendingBackendStatus(
    `Vista de vuelos activos internacionales lista para conectar con ${BACKEND_ROUTES.activeInternational}.`
  );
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
