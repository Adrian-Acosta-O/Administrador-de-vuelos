/**
 * Rutas de redirección hacia la vista dedicada del mapa radar.
 */
const MAP_ROUTES = {
  findFlight: (flightNumber) =>
    `/mapa?mode=flight&flight=${encodeURIComponent(flightNumber)}`,
  activeMexico: '/mapa?mode=mexico',
  activeInternational: '/mapa?mode=international',
};

const searchForm = document.getElementById('flight-search-form');
const flightInput = document.getElementById('flight-number');
const flightError = document.getElementById('flight-error');
const mexicoButton = document.getElementById('btn-mexico-flights');
const internationalButton = document.getElementById('btn-international-flights');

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

function redirectToFlightMap(flightNumber) {
  window.location.href = MAP_ROUTES.findFlight(flightNumber);
}

function redirectToMexicoMap() {
  window.location.href = MAP_ROUTES.activeMexico;
}

function redirectToInternationalMap() {
  window.location.href = MAP_ROUTES.activeInternational;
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
  redirectToFlightMap(normalized);
});

flightInput.addEventListener('input', () => {
  if (!flightError.hidden && flightInput.value.trim()) {
    setFieldError('');
  }
});

mexicoButton.addEventListener('click', redirectToMexicoMap);
internationalButton.addEventListener('click', redirectToInternationalMap);
