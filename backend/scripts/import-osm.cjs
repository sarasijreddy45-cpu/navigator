// Convert an OpenStreetMap XML extract into the small campus map used by the app.
const fs = require('node:fs');
const path = require('node:path');

const input = process.argv[2];
if (!input) {
  console.error('Usage: node backend/scripts/import-osm.cjs path/to/campus.osm');
  process.exit(1);
}

const xml = fs.readFileSync(input, 'utf8');
const bounds = { south: 17.41745, west: 78.65405, north: 17.42125, east: 78.65905 };
const attributes = text => Object.fromEntries(
  [...text.matchAll(/([\w:]+)="([^"]*)"/g)].map(match => [
    match[1],
    match[2].replaceAll('&amp;', '&').replaceAll('&quot;', '"')
      .replaceAll('&apos;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>')
  ])
);
const nodes = new Map([...xml.matchAll(/<node\b([^>]*?)(?:\/>|>([\s\S]*?)<\/node>)/g)].map(match => {
  const item = attributes(match[1]);
  return [item.id, [+item.lat, +item.lon]];
}));
const inside = ([lat, lon]) => lat >= bounds.south && lat <= bounds.north &&
  lon >= bounds.west && lon <= bounds.east;
const features = [];
const roads = [];
const walkingTypes = new Set(['service', 'footway', 'path', 'pedestrian', 'steps', 'living_street', 'residential', 'tertiary']);

for (const match of xml.matchAll(/<way\b([^>]*)>([\s\S]*?)<\/way>/g)) {
  const { id } = attributes(match[1]);
  const tags = Object.fromEntries([...match[2].matchAll(/<tag\b([^>]*?)\/>/g)].map(tag => {
    const item = attributes(tag[1]);
    return [item.k, item.v];
  }));
  const refs = [...match[2].matchAll(/<nd\b([^>]*?)\/>/g)]
    .map(item => attributes(item[1]).ref).filter(ref => nodes.has(ref));
  const points = refs.map(ref => nodes.get(ref));
  if (points.length < 2 || !points.some(inside)) continue;
  let kind;
  if (tags.amenity === 'university') kind = 'campus';
  else if (tags.highway) kind = 'road';
  else if (tags.leisure === 'pitch' || tags.leisure === 'playground' || tags.name === 'cricket ground') kind = 'sports';
  else if (tags.leisure === 'garden' || tags.landuse === 'grass') kind = 'garden';
  else if (tags.amenity === 'parking' || tags.amenity === 'motorcycle_parking') kind = 'parking';
  else if (tags.building) kind = 'building';
  if (kind) features.push({ id, kind, name: tags.name || '', roadType: tags.highway || '', points });
  if (walkingTypes.has(tags.highway) && tags.foot !== 'no') {
    const edges = [];
    for (let i = 1; i < refs.length; i++) {
      if (inside(points[i - 1]) && inside(points[i])) {
        edges.push([refs[i - 1], refs[i]]);
      }
    }
    roads.push({ id, edges });
  }
}

const usedNodes = new Set(roads.flatMap(road => road.edges.flat()));
const roadNodes = Object.fromEntries([...usedNodes].map(id => [id, nodes.get(id)]));
const output = {
  attribution: '© OpenStreetMap contributors',
  source: 'https://www.openstreetmap.org/copyright',
  bounds,
  features,
  roadNodes,
  roads
};
const destination = path.resolve(__dirname, '..', 'data', 'campus-map.json');
fs.writeFileSync(destination, JSON.stringify(output));
console.log('Wrote ' + destination);
