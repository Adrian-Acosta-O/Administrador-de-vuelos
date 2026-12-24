const express = require('express');
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const apiRoutes = require('./routes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Rutas de la API del backend
app.use('/api', apiRoutes);

// Vista dedicada del mapa radar
app.get('/mapa', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/mapa.html'));
});

// Apunta a la carpeta frontend que está al nivel de la raíz
app.use(express.static(path.join(__dirname, '../frontend')));

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Tu pagina esta lista en: http://localhost:${PORT}`);
  });
}

module.exports = app;
