const $ = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const state = {
  map: null, places: [], extruded: true, from: 'd-block', to: 'a-block',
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
function pixelPoints(points) {
  return points.map(point => point.join(',')).join(' ');
}
function featureBounds(feature) {
  const points = feature.points.map(toPixel);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
}
function drawBase() {
  base.replaceChildren();
  base.setAttribute('clip-path', 'url(#map-clip)');
  const details = $('map-detail-defs');
  details.replaceChildren();
  const features = state.map.features;
  const area = (feature, fill, stroke, width = 1.5) => {
    const shape = element('polygon', { points: pointString(feature.points), fill, stroke, 'stroke-width': width, 'stroke-linejoin': 'round' });
    base.append(shape);
    return shape;
  };
  base.append(element('rect', { width: 1000, height: 760, fill: 'url(#terrain-wash)' }));
  base.append(element('rect', { width: 1000, height: 760, fill: 'url(#map-grain)' }));
  for (const feature of features.filter(f => f.kind === 'campus')) {
    area(feature, '#eeeede', '#a3b49b', 2.5).setAttribute('stroke-dasharray', '7 5');
    area(feature, 'url(#map-grain)', 'none');
  }
  for (const feature of features.filter(f => f.kind === 'garden')) {
    area(feature, '#abcba3', '#8eae83', 2);
    area(feature, 'url(#turf-stripes)', 'none');
  }
  for (const feature of features.filter(f => f.kind === 'sports')) {
    area(feature, '#abc99b', '#8eaf81', 2);
    area(feature, 'url(#turf-stripes)', 'none');
    if (feature.name.toLowerCase() !== 'cricket ground') continue;
    const b = featureBounds(feature);
    const clipId = 'field-clip-' + feature.id;
    const clip = element('clipPath', { id: clipId });
    clip.append(element('polygon', { points: pointString(feature.points) }));
    details.append(clip);
    const field = element('g', { 'clip-path': 'url(#' + clipId + ')' });
    const rx = (b.right - b.left) * .43, ry = (b.bottom - b.top) * .43;
    field.append(element('ellipse', { cx: b.cx, cy: b.cy, rx, ry, fill: '#9cbe8d', stroke: '#e5ebcd', 'stroke-width': 3 }));
    field.append(element('ellipse', { cx: b.cx, cy: b.cy, rx: rx * .88, ry: ry * .86, fill: 'url(#turf-stripes)', stroke: '#cfe0b7', 'stroke-width': 1.5 }));
    const horizontal = rx > ry;
    field.append(element('rect', {
      x: b.cx - (horizontal ? 15 : 4), y: b.cy - (horizontal ? 4 : 15),
      width: horizontal ? 30 : 8, height: horizontal ? 8 : 30, rx: 2, fill: '#c9bd91', stroke: '#e1d3ab', 'stroke-width': 1
    }));
    base.append(field);
  }
  for (const feature of features.filter(f => f.kind === 'parking')) {
    area(feature, '#c1cbc5', '#9eaea6', 1.5);
    area(feature, 'url(#parking-lines)', 'none');
  }
  const roads = features.filter(f => f.kind === 'road');
  const majorRoad = feature => feature.roadType === 'tertiary' || feature.roadType === 'residential';
  const road = (feature, stroke, width, extra = {}) => {
    base.append(element('polyline', {
      points: pointString(feature.points), fill: 'none', stroke, 'stroke-width': width,
      'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...extra
    }));
  };
  for (const feature of roads) road(feature, '#aab7a6', majorRoad(feature) ? 25 : 15);
  for (const feature of roads) road(feature, majorRoad(feature) ? '#faf5e5' : '#f9f7ec', majorRoad(feature) ? 19 : 10);
  for (const feature of roads.filter(f => f.roadType === 'tertiary')) {
    road(feature, '#c6bfa5', 1.6, { 'stroke-dasharray': '6 10', opacity: .8 });
  }
  const roofColors = {
    '680342694': '#9fbac7', '680342691': '#b5aecb', '680342692': '#a6c0ad',
    '680342690': '#99b4c4', '680342700': '#c2acc5', '1591836714': '#aabacb'
  };
  const buildings = features.filter(f => f.kind === 'building').map(feature => {
    const points = feature.points.map(toPixel);
    const first = points[0], last = points[points.length - 1];
    if (points.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < .01) points.pop();
    const bounds = featureBounds(feature);
    const height = Math.min(13, Math.max(7, (bounds.bottom - bounds.top) * .15));
    const roof = points.map(([x, y]) => [x - 3, y - height]);
    return { feature, points, roof, bounds, color: roofColors[feature.id] || '#bac7bb' };
  }).sort((a, b) => a.bounds.bottom - b.bounds.bottom);
  if (state.extruded) {
    for (const building of buildings) {
      const shadow = building.points.map(([x, y]) => [x + 8, y + 11]);
      base.append(element('polygon', { points: pixelPoints(shadow), fill: '#465749', opacity: .26, filter: 'url(#building-shadow)' }));
    }
  }
  for (const building of buildings) {
    const { points, roof, color } = building;
    if (state.extruded) {
      for (let i = 0; i < points.length; i++) {
        const next = (i + 1) % points.length;
        const dx = points[next][0] - points[i][0], dy = points[next][1] - points[i][1];
        const wall = [points[i], points[next], roof[next], roof[i]];
        base.append(element('polygon', {
          points: pixelPoints(wall), fill: dx > Math.abs(dy) ? '#788c83' : dy > 0 ? '#879b90' : '#97a99d',
          stroke: '#758a7d', 'stroke-width': .8, 'stroke-linejoin': 'round'
        }));
      }
    }
    const top = state.extruded ? roof : points;
    const outline = { points: pixelPoints(top), 'stroke-linejoin': 'round' };
    base.append(element('polygon', { ...outline, fill: color, stroke: '#81968b', 'stroke-width': 1.8 }));
    base.append(element('polygon', { ...outline, fill: 'url(#roof-light)', stroke: 'none' }));
    base.append(element('polygon', { ...outline, fill: 'url(#roof-lines)', stroke: 'none' }));
  }
}
function drawRoute() {
  routeLayer.replaceChildren();
  if (!state.route || state.route.points.length < 2) return;
  const points = pointString(state.route.points);
  routeLayer.append(element('polyline', { points, fill: 'none', stroke: '#294e73', 'stroke-width': 17, opacity: .2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  for (const [stroke, width] of [['#ffffff', 13], ['#2e64d9', 7]]) {
    routeLayer.append(element('polyline', { points, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }
}
function markerAt(entry, box) {
  const { coordinate, label, id, role } = entry;
  const [x, y] = toPixel(coordinate);
  const fontSize = compactMap.matches ? 20 : 17;
  const group = element('g', { class: 'map-marker', 'data-place': id, tabindex: 0, role: 'button', 'aria-label': 'Directions to ' + label });
  const color = role === 'start' ? '#285ad4' : role === 'end' ? '#bc522e' : '#526c62';
  const edgeX = Math.max(box.x, Math.min(box.x + box.w, x));
  const edgeY = Math.max(box.y, Math.min(box.y + box.h, y));
  group.append(element('line', { x1: x, y1: y, x2: edgeX, y2: edgeY, stroke: color, 'stroke-width': role ? 2.5 : 1.6, opacity: .85 }));
  if (role) group.append(element('circle', { cx: x, cy: y, r: 15, fill: color, opacity: .2 }));
  group.append(element('circle', { cx: x, cy: y, r: role ? 9 : 5, fill: color, stroke: '#fff', 'stroke-width': role ? 3 : 2 }));
  if (role) group.append(element('circle', { cx: x, cy: y, r: 2.8, fill: '#fff' }));
  group.append(element('rect', {
    class: 'marker-label', x: box.x, y: box.y, width: box.w, height: box.h, rx: 8,
    fill: role ? color : '#fffef8', stroke: role ? color : '#aab9ad', 'stroke-width': 1.4, filter: 'url(#label-shadow)'
  }));
  group.append(element('text', {
    x: box.x + box.w / 2, y: box.y + box.h / 2 + fontSize * .35, fill: role ? '#fff' : '#263e39',
    'font-size': fontSize, 'font-weight': 800, 'text-anchor': 'middle', 'pointer-events': 'none'
  }, label));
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
  const sameBuilding = (a, b) => a && b && (a.id === b.id || (a.wayId && a.wayId === b.wayId));
  const entries = mappedLabels.map(([id, label]) => ({ place: placeById(id), label }))
    .filter(entry => entry.place?.coordinate);
  for (const place of [start, end]) {
    if (place?.coordinate && !entries.some(entry => sameBuilding(entry.place, place))) {
      entries.push({ place, label: place.name });
    }
  }
  const markers = entries.map(({ place, label }) => ({
    coordinate: place.coordinate, id: place.id, label,
    role: sameBuilding(place, end) ? 'end' : sameBuilding(place, start) ? 'start' : '',
    feature: state.map.features.find(feature => feature.id === place.wayId)
  })).sort((a, b) => (b.role === 'end' ? 2 : b.role === 'start' ? 1 : 0) - (a.role === 'end' ? 2 : a.role === 'start' ? 1 : 0));
  const occupied = [], placed = [];
  const fontSize = compactMap.matches ? 20 : 17;
  const h = compactMap.matches ? 33 : 28;
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const buildingBoxes = state.map.features.filter(feature => feature.kind === 'building').map(feature => {
    const b = featureBounds(feature);
    return { id: feature.id, x: b.left - 3, y: b.top - (state.extruded ? 12 : 0), w: b.right - b.left + 3, h: b.bottom - b.top + (state.extruded ? 12 : 0) };
  });
  for (const entry of markers) {
    const [x, y] = toPixel(entry.coordinate);
    const b = entry.feature ? featureBounds(entry.feature) : { left: x, right: x, top: y, bottom: y };
    const w = Math.max(62, entry.label.length * fontSize * .62 + 20);
    const gap = 7, top = b.top - (state.extruded && entry.feature?.kind === 'building' ? 12 : 0);
    const candidates = [
      [x - w / 2, top - h - gap], [x - w / 2, b.bottom + gap],
      [b.right + gap, y - h / 2], [b.left - w - gap, y - h / 2],
      [x - w / 2 - w * .65, top - h - gap], [x - w / 2 + w * .65, top - h - gap],
      [x - w / 2 - w * .65, b.bottom + gap], [x - w / 2 + w * .65, b.bottom + gap]
    ];
    if (entry.feature?.kind === 'sports' || entry.feature?.kind === 'parking') candidates.unshift([x - w / 2, y - h / 2]);
    let best, bestScore = Infinity;
    candidates.forEach(([left, upper], index) => {
      const box = { x: Math.max(3, Math.min(997 - w, left)), y: Math.max(3, Math.min(757 - h, upper)), w, h };
      const collision = occupied.reduce((sum, other) => sum + overlap(box, other), 0);
      const buildings = buildingBoxes.filter(other => other.id !== entry.feature?.id).reduce((sum, other) => sum + overlap(box, other), 0);
      const score = collision * 30 + buildings * .7 + index * 35 + Math.hypot(box.x + w / 2 - x, box.y + h / 2 - y) * .15;
      if (score < bestScore) { best = box; bestScore = score; }
    });
    occupied.push(best);
    placed.push([entry, best]);
  }
  for (const [entry, box] of placed.reverse()) markerAt(entry, box);
  for (const [value, role] of [[state.activeFrom, 'start'], [state.activeTo, 'end']]) {
    if (value && !placeById(value) && value.includes(',')) {
      const [x, y] = toPixel(value.split(',').map(Number));
      labels.append(element('circle', { cx: x, cy: y, r: 11, fill: role === 'start' ? '#285ad4' : '#bc522e', stroke: '#fff', 'stroke-width': 3 }));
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
  updateMapScale();
}
function updateMapScale() {
  if (!state.map) return;
  const matrix = svg.getScreenCTM();
  if (!matrix || !matrix.a) return;
  const b = state.map.bounds;
  const metersPerUnit = (b.east - b.west) * 111320 * Math.cos((b.north + b.south) / 2 * Math.PI / 180) / 1000;
  const metersPerPixel = metersPerUnit / Math.hypot(matrix.a, matrix.b);
  const target = metersPerPixel * 75;
  const magnitude = Math.pow(10, Math.floor(Math.log10(target)));
  const distance = [5, 2, 1].map(n => n * magnitude).find(n => n <= target) || magnitude;
  $('map-scale-label').textContent = distance + ' m';
  $('map-scale-line').style.width = (distance / metersPerPixel) + 'px';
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
$('map-style-toggle').addEventListener('click', () => {
  state.extruded = !state.extruded;
  const toggle = $('map-style-toggle');
  toggle.setAttribute('aria-pressed', String(state.extruded));
  toggle.title = state.extruded ? 'Switch to flat map' : 'Show 3D buildings';
  $('map-style-label').textContent = state.extruded ? '3D' : '2D';
  if (state.map) { drawBase(); drawLabels(); }
});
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
  updateMapScale();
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
    updateMapScale();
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
