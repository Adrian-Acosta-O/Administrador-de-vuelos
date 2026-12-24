// Rutas de la API
const express = require('express');
const controllers = require('./controllers');

const router = express.Router();

// Configuración de mapas y capas (CartoDB Dark, OpenStreetMap, vistas)
router.get('/config', controllers.getConfig);

// Vuelos activos filtrados por región (definir antes de /:flightNumber)
router.get('/flights/active/mexico', controllers.getMexicoFlights);
router.get('/flights/active/international', controllers.getInternationalFlights);

// Búsqueda por número de vuelo, callsign o código ICAO24
router.get('/flights/:flightNumber', controllers.getFlightByNumber);

module.exports = router;
