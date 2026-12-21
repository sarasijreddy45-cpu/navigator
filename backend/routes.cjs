// Walking routes follow the connected roads in the bundled OpenStreetMap extract.
const map = require('./data/campus-map.json');
const catalog = require('./data/places.json');

const features = new Map(map.features.map(feature => [feature.id, feature]));
function centerOf(points) {
  const first = points[0], last = points[points.length - 1];
  const unique = first[0] === last[0] && first[1] === last[1] ? points.slice(0, -1) : points;
  return [0, 1].map(axis => unique.reduce((sum, point) => sum + point[axis], 0) / unique.length);
}
const places = catalog.map(place => {
  const feature = features.get(place.wayId);
  return { ...place, coordinate: feature ? centerOf(feature.points) : place.coordinate || null };
});
const byId = new Map(places.map(place => [place.id, place]));
const lat0 = 17.4193, lon0 = 78.65655;
const xScale = 111320 * Math.cos(lat0 * Math.PI / 180);
const toXY = ([lat, lon]) => [(lon - lon0) * xScale, (lat - lat0) * 110540];
const fromXY = ([x, y]) => [y / 110540 + lat0, x / xScale + lon0];
const distance = (a, b) => {
  const p = toXY(a), q = toXY(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
};
function project(point, a, b) {
  const p = toXY(point), u = toXY(a), v = toXY(b);
  const dx = v[0] - u[0], dy = v[1] - u[1];
  const t = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / (dx * dx + dy * dy || 1)));
  return fromXY([u[0] + t * dx, u[1] + t * dy]);
}

const edges = map.roads.flatMap(road => road.edges.map(([a, b]) => ({
  a, b, start: map.roadNodes[a], end: map.roadNodes[b]
}))).filter(edge => edge.start && edge.end);
const baseGraph = new Map();
function connect(graph, a, b, length) {
  if (!graph.has(a)) graph.set(a, []);
  if (!graph.has(b)) graph.set(b, []);
  graph.get(a).push([b, length]);
  graph.get(b).push([a, length]);
}
for (const edge of edges) connect(baseGraph, edge.a, edge.b, distance(edge.start, edge.end));

function insideBounds([lat, lon]) {
  const b = map.bounds;
  return lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east;
}
function resolveEndpoint(value) {
  const place = byId.get(value);
  if (place) {
    if (!place.coordinate) throw new Error('This place has no confirmed map location yet.');
    const feature = features.get(place.wayId);
    return { name: place.name, wayId: place.wayId, points: feature ? feature.points : [place.coordinate] };
  }
  const parts = String(value || '').split(',').map(Number);
  if (parts.length !== 2 || !parts.every(Number.isFinite) || !insideBounds(parts)) {
    throw new Error('Choose a place or a point inside the campus map.');
  }
  return { name: 'your selected point', points: [parts], custom: true };
}
function snapEndpoint(endpoint) {
  let best = null;
  for (const point of endpoint.points) {
    for (const edge of edges) {
      const snap = project(point, edge.start, edge.end);
      const gap = distance(point, snap);
      if (!best || gap < best.gap) best = { point, snap, edge, gap };
    }
  }
  if (!best || best.gap > 90) throw new Error('This point is too far from a mapped campus path.');
  return best;
}
function shortestPath(start, end) {
  const graph = new Map([...baseGraph].map(([id, neighbors]) => [id, [...neighbors]]));
  for (const [key, endpoint] of [['@start', start], ['@end', end]]) {
    connect(graph, key, endpoint.edge.a, distance(endpoint.snap, endpoint.edge.start));
    connect(graph, key, endpoint.edge.b, distance(endpoint.snap, endpoint.edge.end));
  }
  if (start.edge === end.edge) connect(graph, '@start', '@end', distance(start.snap, end.snap));
  const costs = new Map([['@start', 0]]), previous = new Map(), open = new Set(['@start']);
  while (open.size) {
    let current;
    for (const id of open) if (current === undefined || costs.get(id) < costs.get(current)) current = id;
    open.delete(current);
    if (current === '@end') break;
    for (const [next, length] of graph.get(current) || []) {
      const cost = costs.get(current) + length;
      if (cost < (costs.get(next) ?? Infinity)) {
        costs.set(next, cost);
        previous.set(next, current);
        open.add(next);
      }
    }
  }
  if (!costs.has('@end')) throw new Error('The mapped paths do not connect these places yet.');
  const ids = [];
  for (let id = '@end'; id !== undefined; id = previous.get(id)) ids.unshift(id);
  return ids.map(id => id === '@start' ? start.snap : id === '@end' ? end.snap : map.roadNodes[id]);
}
function bearing(a, b) {
  const p = toXY(a), q = toXY(b);
  return (Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI + 360) % 360;
}
function directions(points, from, to) {
  const names = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const legs = [];
  let heading = null, length = 0;
  for (let i = 1; i < points.length; i++) {
    const span = distance(points[i - 1], points[i]);
    if (span < 1) continue;
    const nextHeading = bearing(points[i - 1], points[i]);
    const turn = heading === null ? 0 : (nextHeading - heading + 540) % 360 - 180;
    if (heading === null) {
      heading = nextHeading;
      length = span;
    } else if (Math.abs(turn) > 45 && length > 8 && span > 4) {
      legs.push({ heading, length });
      heading = nextHeading;
      length = span;
    } else {
      length += span;
    }
  }
  if (heading !== null) legs.push({ heading, length });
  return legs.map((leg, index) => {
    const cardinal = names[Math.round(leg.heading / 45) % 8];
    const change = index ? (leg.heading - legs[index - 1].heading + 540) % 360 - 180 : 0;
    const instruction = index === 0 ? 'Head ' + cardinal + ' from ' + from :
      (change > 0 ? 'Bear right toward ' : 'Bear left toward ') + cardinal;
    return { instruction, meters: Math.round(leg.length) };
  }).concat([{ instruction: 'Arrive near ' + to, meters: 0 }]);
}
function route(fromValue, toValue) {
  const from = resolveEndpoint(fromValue), to = resolveEndpoint(toValue);
  if (from.wayId && from.wayId === to.wayId) {
    return { points: [centerOf(from.points)], distanceMeters: 0, minutes: 1,
      steps: [{ instruction: 'Both places are in the same mapped block. Check the entrance directory.', meters: 0 }] };
  }
  const start = snapEndpoint(from), end = snapEndpoint(to);
  const points = [start.point, ...shortestPath(start, end), end.point];
  const meters = Math.round(points.slice(1).reduce((total, point, i) => total + distance(points[i], point), 0));
  return { points, distanceMeters: meters, minutes: Math.max(1, Math.ceil(meters / 75)),
    steps: directions(points, from.name, to.name) };
}

module.exports = { map, places, route, insideBounds };
