const $ = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const state = {
  map: null, places: [], from: 'd-block', to: 'a-block',
  activeFrom: 'd-block', activeTo: 'a-block', route: null, pick: null,
  suggestionPoint: null, request: 0, view: { x: 0, y: 0, w: 1000, h: 760 }
};
const svg = $('campus-svg');
const base = $('map-base');
const routeLayer = $('map-route');
const labels = $('map-labels');
const compactMap = window.matchMedia('(max-width: 580px)');
const stackedLayout = window.matchMedia('(max-width: 820px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mapPanel = $('map-panel');
const mapDialog = $('map-dialog');
const mapHome = document.createComment('Campus map position');
mapPanel.before(mapHome);
const routePanel = $('route-planner');
function syncPanelOrder() {
  if (stackedLayout.matches) mapHome.before(routePanel);
  else if (mapDialog.open) mapHome.after(routePanel);
  else mapPanel.after(routePanel);
}
stackedLayout.addEventListener?.('change', syncPanelOrder);
syncPanelOrder();
let savedMapView = null;
let showingOverview = true;
let savedOverview = true;
let showStepsOnClose = false;
const mappedLabels = [
  ['a-block', 'A Block'], ['b-block', 'B Block'], ['c-block', 'C Block'],
  ['d-block', 'D Block'], ['e-block', 'E Block'], ['i-block', 'I Block'],
  ['cricket', 'Cricket Ground'], ['sports-room', 'Sports Room'],
  ['workshop', 'Workshop'], ['parking', 'Parking']
];
const categoryIcons = {
  Academic: 'building', Library: 'book', Services: 'briefcase',
  Sports: 'sport', Food: 'coffee', Events: 'calendar', Residence: 'home', Other: 'pin'
};
function element(name, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(name) {
  const node = document.createElementNS(SVG_NS, 'svg');
  node.setAttribute('class', 'icon');
  node.setAttribute('aria-hidden', 'true');
  node.append(element('use', { href: '/icons.svg#' + name }));
  return node;
}
function placeById(id) { return state.places.find(place => place.id === id); }
function toPixel([lat, lon]) {
  const b = state.map.bounds;
  return [(lon - b.west) / (b.east - b.west) * 1000, (b.north - lat) / (b.north - b.south) * 760];
}
function toCoordinate([x, y]) {
  const b = state.map.bounds;
  return [b.north - y / 760 * (b.north - b.south), b.west + x / 1000 * (b.east - b.west)];
}
function pointString(points) { return points.map(point => toPixel(point).map(n => n.toFixed(2)).join(',')).join(' '); }
function drawBase() {
  base.replaceChildren();
  base.setAttribute('clip-path', 'url(#map-clip)');
  base.append(element('rect', { width: 1000, height: 760, fill: '#e3ebd7' }));
  base.append(element('rect', { width: 1000, height: 760, fill: 'url(#map-dots)' }));
  const features = state.map.features;
  const addArea = (feature, fill, stroke, width = 2) => {
    const shape = element('polygon', { points: pointString(feature.points), fill, stroke, 'stroke-width': width, 'stroke-linejoin': 'round' });
    base.append(shape);
    return shape;
  };
  for (const feature of features.filter(f => f.kind === 'campus')) {
    const shape = addArea(feature, '#e8efdf', '#adbf9e', 2.5);
    shape.setAttribute('stroke-dasharray', '8 5');
  }
  for (const feature of features.filter(f => f.kind === 'garden')) addArea(feature, '#c5dcb7', '#aac69a');
  for (const feature of features.filter(f => f.kind === 'sports')) {
    addArea(feature, '#b8d8a9', '#92b87e', 2);
    if (feature.name.toLowerCase() === 'cricket ground') {
      const points = feature.points.map(toPixel);
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const rx = (Math.max(...xs) - Math.min(...xs)) * .39, ry = (Math.max(...ys) - Math.min(...ys)) * .39;
      base.append(element('ellipse', { cx, cy, rx, ry, fill: '#a9ce95', stroke: '#dcebcf', 'stroke-width': 2 }));
      base.append(element('rect', { x: cx - 5, y: cy - 13, width: 10, height: 26, rx: 2, fill: '#c7d5a2' }));
    }
  }
  for (const feature of features.filter(f => f.kind === 'parking')) {
    addArea(feature, '#d4d9db', '#abb7bb');
    const [cx, cy] = toPixel(feature.points.reduce((acc, p) => [acc[0] + p[0] / feature.points.length, acc[1] + p[1] / feature.points.length], [0, 0]));
    base.append(element('text', { x: cx, y: cy + 5, fill: '#849299', 'font-size': 16, 'font-weight': 800, 'text-anchor': 'middle' }, 'P'));
  }
  const roads = features.filter(f => f.kind === 'road');
  for (const feature of roads) {
    const major = feature.roadType === 'tertiary' || feature.roadType === 'residential';
    base.append(element('polyline', { points: pointString(feature.points), fill: 'none', stroke: '#b5c1b1', 'stroke-width': major ? 26 : 17, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }
  for (const feature of roads) {
    const major = feature.roadType === 'tertiary' || feature.roadType === 'residential';
    base.append(element('polyline', { points: pointString(feature.points), fill: 'none', stroke: major ? '#fcf5dd' : '#fafaf1', 'stroke-width': major ? 20 : 11, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }
  const colors = {
    '680342694': '#b9cde4', '680342691': '#c8c2e1', '680342692': '#c5d7c2',
    '680342690': '#b9cde4', '680342700': '#d1c2db', '1591836714': '#c6d0e2'
  };
  for (const feature of features.filter(f => f.kind === 'building')) {
    const shape = addArea(feature, colors[feature.id] || '#cbd3ca', '#9eada6', 2);
    shape.setAttribute('filter', 'url(#shape-shadow)');
  }
}
function drawRoute() {
  routeLayer.replaceChildren();
  if (!state.route || state.route.points.length < 2) return;
  const points = pointString(state.route.points);
  for (const [stroke, width] of [['#ffffff', 13], ['#2e64d9', 7]]) {
    routeLayer.append(element('polyline', { points, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }
}
function markerAt(coordinate, label, id, role) {
  const [x, y] = toPixel(coordinate);
  const fontSize = compactMap.matches ? 22 : 17;
  const labelHeight = compactMap.matches ? 36 : 29;
  const group = element('g', { class: 'map-marker', 'data-place': id, tabindex: 0, role: 'button', 'aria-label': 'Directions to ' + label });
  if (role) {
    group.append(element('circle', { cx: x, cy: y, r: compactMap.matches ? 21 : 16, fill: role === 'start' ? '#285ad4' : '#e76b41', opacity: .22 }));
    group.append(element('circle', { cx: x, cy: y, r: compactMap.matches ? 15 : 11, fill: role === 'start' ? '#285ad4' : '#e76b41', stroke: '#fff', 'stroke-width': 3 }));
    group.append(element('circle', { cx: x, cy: y, r: 3.2, fill: '#fff' }));
  }
  const width = Math.max(53, label.length * (fontSize * .62) + 20);
  const labelY = y - (role ? labelHeight + (compactMap.matches ? 20 : 16) : labelHeight / 2);
  const labelX = x - width / 2;
  group.append(element('rect', { class: 'marker-label', x: labelX, y: labelY, width, height: labelHeight, rx: 7, fill: role === 'start' ? '#eaf1ff' : role === 'end' ? '#fff1e9' : '#ffffff', stroke: role === 'start' ? '#7699eb' : role === 'end' ? '#e99775' : '#c2cdc2', 'stroke-width': 1.4, filter: 'url(#label-shadow)' }));
  group.append(element('text', { x, y: labelY + labelHeight / 2 + fontSize * .34, fill: '#24394b', 'font-size': fontSize, 'font-weight': 800, 'text-anchor': 'middle', 'pointer-events': 'none' }, label));
  group.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (state.pick) finishPick(coordinate, id);
      else chooseDestination(id);
    }
  });
  labels.append(group);
}
function drawLabels() {
  labels.replaceChildren();
  const start = placeById(state.activeFrom), end = placeById(state.activeTo);
  for (const [id, label] of mappedLabels) {
    const place = placeById(id);
    if (!place?.coordinate) continue;
    const role = end?.wayId === place.wayId ? 'end' : start?.wayId === place.wayId ? 'start' : '';
    markerAt(place.coordinate, label, id, role);
  }
  for (const [value, role] of [[state.activeFrom, 'start'], [state.activeTo, 'end']]) {
    if (value && !placeById(value) && value.includes(',')) {
      const coordinate = value.split(',').map(Number);
      const [x, y] = toPixel(coordinate);
      labels.append(element('circle', { cx: x, cy: y, r: 11, fill: role === 'start' ? '#285ad4' : '#e76b41', stroke: '#fff', 'stroke-width': 3 }));
    }
  }
}
function fillSelect(select, selected) {
  select.replaceChildren();
  const groups = new Map();
  for (const place of state.places.filter(p => p.coordinate)) {
    if (!groups.has(place.category)) {
      const group = document.createElement('optgroup');
      group.label = place.category;
      groups.set(place.category, group);
      select.append(group);
    }
    const option = document.createElement('option');
    option.value = place.id;
    option.textContent = place.name;
    groups.get(place.category).append(option);
  }
  const pick = document.createElement('option');
  pick.value = '__pick';
  pick.textContent = 'Choose a point on map…';
  select.append(pick);
  select.value = selected;
}
function setField(field, value, label) {
  const select = $(field);
  if (value.includes(',')) {
    for (const item of [...select.options]) if (item.value.includes(',')) item.remove();
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label || 'Selected map point';
    select.insertBefore(option, select.firstChild);
  }
  select.value = value;
  state[field] = value;
}
function status(message = '', tone = 'info') {
  $('route-status').textContent = message;
  $('route-status').dataset.tone = tone;
}
function scrollToPart(id) {
  $(id).scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
}
async function requestRoute(revealMap = false) {
  const from = $('from').value, to = $('to').value;
  if (!from || !to || from === '__pick' || to === '__pick') return;
  const request = ++state.request;
  status('Calculating walking route…');
  $('route-form').setAttribute('aria-busy', 'true');
  $('route-form').querySelector('button[type="submit"]').disabled = true;
  try {
    const response = await fetch('/api/route?' + new URLSearchParams({ from, to }));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not calculate a route.');
    if (request !== state.request) return;
    state.activeFrom = from;
    state.activeTo = to;
    state.route = data;
    if (compactMap.matches || mapDialog.open) fitMapToRoute();
    drawRoute();
    drawLabels();
    $('route-time').textContent = data.minutes + ' min';
    $('route-distance').textContent = data.distanceMeters + ' m';
    $('route-steps').replaceChildren(...data.steps.map(step => {
      const li = document.createElement('li');
      li.textContent = step.instruction + (step.meters ? ' · ' + step.meters + ' m' : '');
      return li;
    }));
    $('route-result').hidden = false;
    $('show-route-steps').hidden = false;
    status();
    if (revealMap && !mapDialog.open) scrollToPart('map-panel');
  } catch (error) {
    if (request === state.request) {
      status(error.message, 'error');
      $('route-result').hidden = true;
      $('show-route-steps').hidden = true;
      state.route = null;
      state.activeFrom = '';
      state.activeTo = '';
      routeLayer.replaceChildren();
      drawLabels();
      if (revealMap && !mapDialog.open) scrollToPart('route-planner');
    }
  } finally {
    if (request === state.request) {
      $('route-form').removeAttribute('aria-busy');
      $('route-form').querySelector('button[type="submit"]').disabled = false;
    }
  }
}
function chooseDestination(id, revealMap = false) {
  if (!placeById(id)?.coordinate) return;
  setField('to', id);
  requestRoute(revealMap);
}
function startPick(field) {
  state.pick = field;
  svg.classList.add('picking');
  $('pick-text').textContent = field === 'from' ? 'Choose your starting point' : field === 'to' ? 'Choose your destination' : 'Choose the suggested location';
  $('pick-banner').hidden = false;
  if (!mapDialog.open) scrollToPart('map-panel');
  svg.focus({ preventScroll: true });
}
function cancelPick() {
  const wasSuggestion = state.pick === 'suggest';
  state.pick = null;
  svg.classList.remove('picking');
  $('pick-banner').hidden = true;
  if (wasSuggestion) $('suggestion-dialog').showModal();
}
function finishPick(coordinate, id) {
  const field = state.pick;
  if (!field) return;
  state.pick = null;
  svg.classList.remove('picking');
  $('pick-banner').hidden = true;
  if (field === 'suggest') {
    state.suggestionPoint = coordinate;
    $('suggest-status').textContent = 'Map point selected.';
    $('submit-suggestion').disabled = false;
    $('suggestion-dialog').showModal();
    return;
  }
  const value = id || coordinate.map(n => n.toFixed(7)).join(',');
  setField(field, value);
  requestRoute();
}
function drawView() {
  const v = state.view;
  svg.setAttribute('viewBox', [v.x, v.y, v.w, v.h].join(' '));
}
function clampView() {
  const v = state.view;
  v.x = Math.max(0, Math.min(1000 - v.w, v.x));
  v.y = Math.max(0, Math.min(760 - v.h, v.y));
}
function showOverview() {
  const stage = $('map-stage');
  const aspect = stage.clientWidth / stage.clientHeight;
  if (!Number.isFinite(aspect) || aspect <= 0) return;
  const w = Math.min(1000, 760 * aspect), h = w / aspect;
  state.view = { x: (1000 - w) / 2, y: (760 - h) / 2, w, h };
  showingOverview = true;
  drawView();
}
function fitMapToRoute() {
  if (!state.route?.points.length || !state.map) return;
  const stage = $('map-stage');
  const aspect = stage.clientWidth / stage.clientHeight;
  if (!Number.isFinite(aspect) || aspect <= 0) return;
  const coordinates = [...state.route.points];
  for (const id of [state.activeFrom, state.activeTo]) {
    const place = placeById(id);
    if (place?.coordinate) coordinates.push(place.coordinate);
  }
  const points = coordinates.map(toPixel);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const maxWidth = Math.min(1000, 760 * aspect);
  const width = Math.min(maxWidth, Math.max(420, right - left + 170, (bottom - top + 170) * aspect));
  const height = width / aspect;
  state.view = { x: (left + right - width) / 2, y: (top + bottom - height) / 2, w: width, h: height };
  showingOverview = false;
  clampView();
  drawView();
}
function zoom(factor) {
  const v = state.view, cx = v.x + v.w / 2, cy = v.y + v.h / 2;
  const ratio = v.h / v.w;
  const maxWidth = Math.min(1000, 760 / ratio);
  const w = Math.max(Math.min(180, maxWidth), Math.min(maxWidth, v.w * factor));
  v.w = w;
  v.h = w * ratio;
  v.x = cx - v.w / 2;
  v.y = cy - v.h / 2;
  showingOverview = false;
  clampView();
  drawView();
}
function screenPoint(clientX, clientY) {
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}
let drag = null;
svg.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !state.map) return;
  const marker = event.target.closest('[data-place]');
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, view: { ...state.view }, marker: marker?.getAttribute('data-place'), moved: false };
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  const pageScroll = event.pointerType === 'touch' && !mapDialog.open && stackedLayout.matches;
  if (pageScroll && Math.abs(dy) > Math.abs(dx)) return;
  if (Math.hypot(dx, dy) > 5) drag.moved = true;
  if (!drag.moved) return;
  showingOverview = false;
  svg.classList.add('dragging');
  const scale = svg.getScreenCTM().a;
  state.view.x = drag.view.x - dx / scale;
  state.view.y = pageScroll ? drag.view.y : drag.view.y - dy / scale;
  clampView();
  drawView();
});
function endDrag(event) {
  if (!drag || drag.id !== event.pointerId) return;
  const item = drag;
  drag = null;
  svg.classList.remove('dragging');
  if (item.moved || event.type === 'pointercancel') return;
  if (item.marker) {
    if (state.pick) finishPick(placeById(item.marker).coordinate, item.marker);
    else chooseDestination(item.marker);
    return;
  }
  if (state.pick) {
    const point = screenPoint(event.clientX, event.clientY);
    if (point.x >= 0 && point.x <= 1000 && point.y >= 0 && point.y <= 760) finishPick(toCoordinate([point.x, point.y]));
  }
}
svg.addEventListener('pointerup', endDrag);
svg.addEventListener('pointercancel', endDrag);
svg.addEventListener('keydown', event => {
  if (event.target !== svg) return;
  if (event.key === 'Enter' && state.pick) {
    event.preventDefault();
    const v = state.view;
    finishPick(toCoordinate([v.x + v.w / 2, v.y + v.h / 2]));
    return;
  }
  if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(.75); }
  if (event.key === '-') { event.preventDefault(); zoom(1.33); }
  const move = { ArrowLeft: [-35, 0], ArrowRight: [35, 0], ArrowUp: [0, -35], ArrowDown: [0, 35] }[event.key];
  if (move) {
    event.preventDefault();
    showingOverview = false;
    state.view.x += move[0];
    state.view.y += move[1];
    clampView();
    drawView();
  }
});
$('zoom-in').addEventListener('click', () => zoom(.75));
$('zoom-out').addEventListener('click', () => zoom(1.33));
$('map-reset').addEventListener('click', () => {
  state.view = { x: 0, y: 0, w: 1000, h: 760 };
  showingOverview = false;
  drawView();
});
$('expand-map').addEventListener('click', () => {
  if (mapDialog.open) { mapDialog.close(); return; }
  savedMapView = { ...state.view };
  savedOverview = showingOverview;
  mapDialog.append(mapPanel);
  mapDialog.showModal();
  $('expand-map').setAttribute('aria-label', 'Close expanded map');
  $('expand-map').title = 'Close expanded map';
  $('expand-map').querySelector('use').setAttribute('href', '/icons.svg#collapse');
  $('expand-map').focus();
  requestAnimationFrame(fitMapToRoute);
});
mapDialog.addEventListener('close', () => {
  mapHome.after(mapPanel);
  $('expand-map').setAttribute('aria-label', 'Expand map');
  $('expand-map').title = 'Expand map';
  $('expand-map').querySelector('use').setAttribute('href', '/icons.svg#expand');
  if (compactMap.matches) fitMapToRoute();
  else if (savedOverview) showOverview();
  else if (savedMapView) { state.view = savedMapView; showingOverview = false; drawView(); }
  if (showStepsOnClose) {
    showStepsOnClose = false;
    revealSteps();
  } else {
    $('expand-map').focus({ preventScroll: true });
  }
});
function revealSteps() {
  $('route-details').open = true;
  scrollToPart('route-result');
  $('route-details').querySelector('summary').focus({ preventScroll: true });
}
$('show-route-steps').addEventListener('click', () => {
  if (mapDialog.open) { showStepsOnClose = true; mapDialog.close(); }
  else revealSteps();
});
window.addEventListener('resize', () => {
  if ((compactMap.matches || mapDialog.open) && state.route) fitMapToRoute();
  else if (showingOverview && state.map) showOverview();
});
compactMap.addEventListener?.('change', () => {
  if (!state.map) return;
  drawLabels();
  if (compactMap.matches) fitMapToRoute();
  else showOverview();
});
for (const field of ['from', 'to']) {
  $(field).addEventListener('change', () => {
    if ($(field).value === '__pick') {
      $(field).value = state[field];
      startPick(field);
    } else {
      state[field] = $(field).value;
      status('Get directions to update the route.');
    }
  });
}
$('route-form').addEventListener('submit', event => { event.preventDefault(); requestRoute(stackedLayout.matches); });
$('swap').addEventListener('click', () => {
  const from = $('from').value, to = $('to').value;
  setField('from', to, 'Selected map point');
  setField('to', from, 'Selected map point');
  requestRoute();
});
$('cancel-pick').addEventListener('click', cancelPick);
$('use-location').addEventListener('click', () => {
  if (!navigator.geolocation) return status('Location is unavailable in this browser.', 'error');
  status('Finding your location…');
  navigator.geolocation.getCurrentPosition(position => {
    const coordinate = [position.coords.latitude, position.coords.longitude];
    const b = state.map.bounds;
    if (coordinate[0] < b.south || coordinate[0] > b.north || coordinate[1] < b.west || coordinate[1] > b.east) {
      return status('Your location is outside the mapped campus area.', 'error');
    }
    setField('from', coordinate.map(n => n.toFixed(7)).join(','), 'My current location');
    requestRoute(stackedLayout.matches);
  }, () => status('Location could not be accessed. Choose a point on the map instead.', 'error'), { enableHighAccuracy: true, timeout: 12000 });
});
function drawDirectory() {
  const query = $('place-search').value.trim().toLowerCase(), category = $('category-filter').value;
  const results = state.places.filter(place => (!category || place.category === category) &&
    (!query || (place.name + ' ' + place.category + ' ' + place.description).toLowerCase().includes(query)));
  const grid = $('place-grid');
  grid.replaceChildren();
  for (const place of results) {
    const card = document.createElement('article');
    card.className = 'place-card';
    const top = document.createElement('div');
    top.className = 'place-card-top';
    const symbol = document.createElement('span');
    symbol.className = 'place-icon';
    symbol.append(icon(categoryIcons[place.category] || 'pin'));
    const categoryLabel = document.createElement('span');
    categoryLabel.className = 'place-category';
    categoryLabel.textContent = place.category;
    top.append(symbol, categoryLabel);
    const title = document.createElement('h3');
    title.textContent = place.name;
    const description = document.createElement('p');
    description.textContent = place.description;
    card.append(top, title, description);
    if (place.coordinate) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Directions';
      button.setAttribute('aria-label', 'Directions to ' + place.name);
      button.title = 'Directions to ' + place.name;
      button.append(icon('arrow'));
      button.addEventListener('click', () => {
        chooseDestination(place.id, true);
      });
      card.append(button);
    } else {
      const pending = document.createElement('span');
      pending.className = 'pending-label';
      pending.textContent = 'Location to confirm';
      card.append(pending);
    }
    grid.append(card);
  }
  $('empty-state').hidden = results.length > 0;
  $('results-count').textContent = results.length + (results.length === 1 ? ' place' : ' places');
}
$('clear-filters').addEventListener('click', () => {
  $('place-search').value = '';
  $('category-filter').value = '';
  drawDirectory();
  $('place-search').focus();
});
$('place-search').addEventListener('input', drawDirectory);
$('category-filter').addEventListener('change', drawDirectory);
function syncNavigation() {
  const current = ['#map-panel', '#route-planner', '#places'].includes(location.hash) ? location.hash : '#map-panel';
  for (const link of document.querySelectorAll('.main-nav a')) {
    const active = link.getAttribute('href') === current;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', syncNavigation);
syncNavigation();
$('open-suggestion').addEventListener('click', () => $('suggestion-dialog').showModal());
$('close-suggestion').addEventListener('click', () => $('suggestion-dialog').close());
$('pick-suggestion').addEventListener('click', () => { $('suggestion-dialog').close(); startPick('suggest'); });
$('suggestion-dialog').addEventListener('cancel', () => { state.suggestionPoint = null; $('submit-suggestion').disabled = true; $('suggest-status').textContent = ''; });
$('suggestion-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!state.suggestionPoint) return;
  try {
    const response = await fetch('/api/suggestions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('suggest-name').value, category: $('suggest-category').value, coordinate: state.suggestionPoint })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save the suggestion.');
    $('suggestion-form').reset();
    state.suggestionPoint = null;
    $('submit-suggestion').disabled = true;
    $('suggest-status').textContent = data.message;
  } catch (error) { $('suggest-status').textContent = error.message; }
});
async function initialize() {
  $('retry-load').hidden = true;
  status('Loading campus data…');
  try {
    const responses = await Promise.all([fetch('/api/map'), fetch('/api/places')]);
    if (responses.some(response => !response.ok)) throw new Error('Could not load campus data.');
    [state.map, state.places] = await Promise.all(responses.map(response => response.json()));
    $('open-suggestion').hidden = !state.map.suggestionsAvailable;
    if (!compactMap.matches) showOverview();
    drawBase();
    drawLabels();
    fillSelect($('from'), state.from);
    fillSelect($('to'), state.to);
    for (const category of [...new Set(state.places.map(place => place.category))].sort()) {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category;
      $('category-filter').append(option);
    }
    drawDirectory();
    requestRoute();
  } catch (error) {
    status(error.message || 'Could not load campus data.', 'error');
    $('retry-load').hidden = false;
  }
}
$('retry-load').addEventListener('click', initialize);
initialize();
