const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { map, places, route, insideBounds } = require('./routes.cjs');

const frontend = path.resolve(__dirname, '..', 'frontend');
const suggestionsFile = path.join(__dirname, 'data', 'suggestions.json');
const assets = new Map([
  ['/', ['login.html', 'text/html; charset=utf-8']],
  ['/login', ['login.html', 'text/html; charset=utf-8']],
  ['/campus', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/login.js', ['login.js', 'text/javascript; charset=utf-8']],
  ['/vanta-background.js', ['vanta-background.js', 'text/javascript; charset=utf-8']],
  ['/icons.svg', ['icons.svg', 'image/svg+xml']],
  ['/vendor/three.min.js', ['vendor/three.min.js', 'text/javascript; charset=utf-8']],
  ['/vendor/manrope.woff2', ['vendor/manrope.woff2', 'font/woff2']],
  ['/vendor/vanta.net.min.js', ['vendor/vanta.net.min.js', 'text/javascript; charset=utf-8']],
  ['/vendor/vanta.globe.min.js', ['vendor/vanta.globe.min.js', 'text/javascript; charset=utf-8']]
]);
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function saveSuggestion(req, res) {
  let body = '';
  req.on('data', chunk => {
    body += chunk;
    if (body.length > 8192) req.destroy();
  });
  req.on('end', () => {
    try {
      const item = JSON.parse(body);
      const name = String(item.name || '').trim().slice(0, 80);
      const category = String(item.category || '').trim().slice(0, 30);
      const coordinate = item.coordinate;
      if (!name || !category || !Array.isArray(coordinate) || coordinate.length !== 2 ||
          !coordinate.every(Number.isFinite) || !insideBounds(coordinate)) {
        return json(res, 400, { error: 'Enter a name, category and point inside the map.' });
      }
      const existing = fs.existsSync(suggestionsFile) ? JSON.parse(fs.readFileSync(suggestionsFile, 'utf8')) : [];
      existing.push({ name, category, coordinate, submittedAt: new Date().toISOString() });
      fs.writeFileSync(suggestionsFile, JSON.stringify(existing, null, 2));
      json(res, 201, { message: 'Suggestion saved for review.' });
    } catch {
      json(res, 400, { error: 'The suggestion could not be saved.' });
    }
  });
}
function handleRequest(req, res, { allowSuggestions = true } = {}) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/api/map') {
    return json(res, 200, { bounds: map.bounds, features: map.features, attribution: map.attribution, source: map.source, suggestionsAvailable: allowSuggestions });
  }
  if (req.method === 'GET' && url.pathname === '/api/places') return json(res, 200, places);
  if (req.method === 'GET' && url.pathname === '/api/route') {
    try {
      return json(res, 200, route(url.searchParams.get('from'), url.searchParams.get('to')));
    } catch (error) {
      return json(res, 400, { error: error.message });
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/suggestions') {
    if (!allowSuggestions) return json(res, 503, { error: 'Place suggestions are unavailable in this deployment.' });
    return saveSuggestion(req, res);
  }
  const asset = req.method === 'GET' && assets.get(url.pathname);
  if (asset) {
    try {
      const data = fs.readFileSync(path.join(frontend, asset[0]));
      res.writeHead(200, { 'Content-Type': asset[1] });
      return res.end(data);
    } catch {
      return json(res, 404, { error: 'Page not found.' });
    }
  }
  json(res, 404, { error: 'Page not found.' });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  http.createServer(handleRequest).listen(port, () => console.log('Campus Navigator is available at http://localhost:' + port + '/login'));
}

module.exports = handleRequest;
