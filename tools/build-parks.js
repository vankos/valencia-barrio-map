#!/usr/bin/env node
'use strict';

/*
 * Сборка слоя «Зелень» (window.VALENCIA_PARKS) из OpenStreetMap.
 * Без зависимостей; запрос к Overpass — только при сборке, не в браузере.
 *
 * Что делает:
 *   1. читает data.js, считает bbox всех 87 баррио и расширяет его на ~0.01°;
 *   2. одним запросом берёт полигональные зелёные объекты OSM (way + relation):
 *      leisure=park|garden|nature_reserve|recreation_ground,
 *      landuse=grass|meadow|forest|village_green|recreation_ground,
 *      natural=wood|scrub|heath|grassland;
 *   3. собирает мультиполигоны из member way, упрощает кольца Дугласом–Пекером,
 *      отбрасывает слишком маленькие и пустые полигоны;
 *   4. пишет parks.js одной строкой: window.VALENCIA_PARKS = {...};
 *
 * Запуск из корня репозитория: node tools/build-parks.js
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'data.js');
const OUT_FILE = path.join(ROOT, 'parks.js');

const ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter'
];
const UA = 'valencia-map/1.0 (https://github.com/vankos/valencia-barrio-map)';
const BBOX_PAD = 0.01;
const TOLERANCE = 1e-5;      // ~1 м: Дуглас–Пекер по широте/долготе
const MIN_AREA = 200;        // м²: отсекает газоны-полоски у дорог
const MAX_BYTES = 6 * 1024 * 1024;
const REQUEST_TIMEOUT = 240000;
const RETRIES = 3;
const M_PER_DEG = 111320;

const round5 = v => Math.round((v + Number.EPSILON) * 1e5) / 1e5;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/* --- 1. bbox баррио --- */
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(DATA_FILE, 'utf8'), ctx, { filename: 'data.js' });
const D = ctx.window.VALENCIA_DATA;
if (!D || !Array.isArray(D.barrios)) throw new Error('data.js: нет window.VALENCIA_DATA.barrios');
if (D.barrios.length !== 87) throw new Error(`ожидалось 87 баррио, найдено ${D.barrios.length}`);

const box = { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity };
const visitCoords = (coords, fn) => {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === 'number') { fn(coords); return; }
  coords.forEach(c => visitCoords(c, fn));
};
D.barrios.forEach(f => visitCoords(f.geometry && f.geometry.coordinates, ([lon, lat]) => {
  if (lon < box.west) box.west = lon;
  if (lon > box.east) box.east = lon;
  if (lat < box.south) box.south = lat;
  if (lat > box.north) box.north = lat;
}));
const bbox = {
  south: round5(box.south - BBOX_PAD),
  west: round5(box.west - BBOX_PAD),
  north: round5(box.north + BBOX_PAD),
  east: round5(box.east + BBOX_PAD)
};
const bboxText = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;

/* --- 2. запрос Overpass --- */
const TAGS = [
  ['leisure', 'park|garden|nature_reserve|recreation_ground'],
  ['landuse', 'grass|meadow|forest|village_green|recreation_ground'],
  ['natural', 'wood|scrub|heath|grassland']
];
const query = `[out:json][timeout:180];
(
${TAGS.map(([key, val]) => `  way["${key}"~"${val}"](${bboxText});\n  relation["${key}"~"${val}"](${bboxText});`).join('\n')}
);
out geom;`;

async function requestOnce(endpoint, body) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': UA
    },
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT)
  });
  if (!res.ok) {
    const err = new Error(`${endpoint}: HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const text = await res.text();
  let doc;
  try { doc = JSON.parse(text); }
  catch { throw new Error(`${endpoint}: ответ не JSON (${text.slice(0, 120)}…)`); }
  if (doc.remark) throw new Error(`${endpoint}: Overpass: ${doc.remark}`);
  if (!Array.isArray(doc.elements)) throw new Error(`${endpoint}: в ответе нет elements`);
  return doc.elements;
}

async function fetchOverpass(q) {
  const body = 'data=' + encodeURIComponent(q);
  let lastErr = null;
  for (const endpoint of ENDPOINTS) {
    for (let attempt = 1; attempt <= RETRIES; attempt++) {
      try {
        console.log(`Overpass: ${endpoint} — попытка ${attempt}/${RETRIES}`);
        return await requestOnce(endpoint, body);
      } catch (e) {
        lastErr = e;
        const retryable = !e.status || [429, 502, 503, 504].includes(e.status);
        console.warn(`  ${e.message}`);
        if (!retryable || attempt === RETRIES) break;
        const wait = 3000 * 2 ** (attempt - 1);
        console.warn(`  ждём ${wait / 1000} с…`);
        await sleep(wait);
      }
    }
    if (endpoint !== ENDPOINTS[ENDPOINTS.length - 1]) console.warn('  переключаемся на резервный сервер…');
  }
  throw new Error(`Overpass недоступен после повторов: ${lastErr && lastErr.message}`);
}

/* --- 3. геометрия --- */
const COS_LAT = Math.cos((bbox.south + bbox.north) / 2 * Math.PI / 180);
const samePoint = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
const toLonLat = p => [p.lon, p.lat];

function dedupePoints(points) {
  const out = [];
  for (const p of points) {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (!out.length || !samePoint(out[out.length - 1], p)) out.push(p);
  }
  return out;
}

function closeRing(points) {
  const out = dedupePoints(points);
  if (out.length >= 3 && !samePoint(out[0], out[out.length - 1])) out.push(out[0].slice());
  return out;
}

function ringArea(ring) {
  if (!ring || ring.length < 4) return 0;
  let sum = 0;
  const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length * Math.PI / 180;
  const kx = M_PER_DEG * Math.cos(lat);
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] * kx) * (ring[i][1] * M_PER_DEG)
      - (ring[i][0] * kx) * (ring[j][1] * M_PER_DEG);
  }
  return Math.abs(sum / 2);
}

function polygonArea(poly) {
  if (!poly.length) return 0;
  const outer = ringArea(poly[0]);
  const holes = poly.slice(1).reduce((s, r) => s + ringArea(r), 0);
  return Math.max(0, outer - holes);
}

/* Обрезка кольца прямоугольником (Sutherland–Hodgman): Overpass отдаёт
   объект целиком, даже если он выходит за bbox запроса. */
function clipRing(ring, b) {
  if (!ring.length) return [];
  let pts = ring.slice(0, -1);
  const edges = [
    [p => p[0] >= b.west, (a, c) => [b.west, a[1] + (c[1] - a[1]) * (b.west - a[0]) / (c[0] - a[0])]],
    [p => p[0] <= b.east, (a, c) => [b.east, a[1] + (c[1] - a[1]) * (b.east - a[0]) / (c[0] - a[0])]],
    [p => p[1] >= b.south, (a, c) => [a[0] + (c[0] - a[0]) * (b.south - a[1]) / (c[1] - a[1]), b.south]],
    [p => p[1] <= b.north, (a, c) => [a[0] + (c[0] - a[0]) * (b.north - a[1]) / (c[1] - a[1]), b.north]]
  ];
  for (const [inside, intersect] of edges) {
    if (!pts.length) return [];
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i], prev = pts[(i + pts.length - 1) % pts.length];
      const curIn = inside(cur), prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) out.push(intersect(prev, cur));
        out.push(cur);
      } else if (prevIn) {
        out.push(intersect(prev, cur));
      }
    }
    pts = out;
  }
  return closeRing(pts);
}

const pointInRing = (p, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1])
      && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

function getSqSegDist(p, a, b) {
  let x = a[0], y = a[1];
  let dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = b[0]; y = b[1]; }
    else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

function simplifyStep(points, first, last, sqTol, out) {
  let maxSq = sqTol, index = -1;
  for (let i = first + 1; i < last; i++) {
    const sq = getSqSegDist(points[i], points[first], points[last]);
    if (sq > maxSq) { index = i; maxSq = sq; }
  }
  if (index === -1) return;
  if (index - first > 1) simplifyStep(points, first, index, sqTol, out);
  out.push(points[index]);
  if (last - index > 1) simplifyStep(points, index, last, sqTol, out);
}

function simplifyRing(ring, tol) {
  const open = ring.slice(0, -1).map(([lon, lat]) => [lon * COS_LAT, lat]);
  if (open.length < 3) return [];
  const pts = open.concat([open[0]]);
  const out = [pts[0]];
  simplifyStep(pts, 0, pts.length - 1, tol * tol, out);
  out.push(pts[pts.length - 1]);
  return out.map(([lon, lat]) => [lon / COS_LAT, lat]);
}

function simplifyPolygon(poly) {
  const clean = ring => {
    const clipped = clipRing(ring, bbox);
    if (clipped.length < 4) return null;
    const closed = closeRing(simplifyRing(clipped, TOLERANCE));
    if (closed.length < 4 || ringArea(closed) < MIN_AREA) return null;
    return closed.map(([lon, lat]) => [round5(lon), round5(lat)]);
  };
  const outer = clean(poly[0]);
  if (!outer) return [];
  const rings = [outer];
  for (const hole of poly.slice(1)) {
    const ring = clean(hole);
    if (ring) rings.push(ring);
  }
  return rings;
}

function pointCount(rings) {
  return rings.reduce((s, r) => s + r.length, 0);
}

/* --- 4. сборка мультиполигонов --- */
function joinRings(ways) {
  const pending = ways.filter(w => w.length >= 2);
  const rings = [];
  while (pending.length) {
    let chain = pending.shift().slice();
    let changed = true;
    while (changed && !samePoint(chain[0], chain[chain.length - 1])) {
      changed = false;
      for (let i = 0; i < pending.length; i++) {
        const w = pending[i];
        const head = chain[chain.length - 1];
        if (samePoint(w[0], head)) {
          chain = chain.concat(w.slice(1));
        } else if (samePoint(w[w.length - 1], head)) {
          chain = chain.concat(w.slice(0, -1).reverse());
        } else if (samePoint(w[0], chain[0])) {
          chain = w.slice(1).reverse().concat(chain);
        } else if (samePoint(w[w.length - 1], chain[0])) {
          chain = w.slice(0, -1).concat(chain);
        } else {
          continue;
        }
        pending.splice(i, 1);
        changed = true;
        break;
      }
    }
    const closed = closeRing(chain);
    if (closed.length >= 4) rings.push(closed);
  }
  return rings;
}

function relationPolygons(rel) {
  const outerWays = [], innerWays = [];
  for (const m of rel.members || []) {
    if (m.type !== 'way' || !Array.isArray(m.geometry)) continue;
    const pts = m.geometry.map(toLonLat);
    if (m.role === 'inner') innerWays.push(pts);
    else if (!m.role || m.role === 'outer') outerWays.push(pts);
  }
  const outers = joinRings(outerWays);
  const inners = joinRings(innerWays);
  const polys = outers.map(outer => [outer]);
  for (const inner of inners) {
    const host = polys.find(poly => pointInRing(inner[0], poly[0]));
    if (host) host.push(inner);
  }
  return polys;
}

/* --- 5. теги → вид --- */
function kindOf(tags = {}) {
  const l = tags.leisure, lu = tags.landuse, n = tags.natural;
  if (l === 'park') return 'park';
  if (l === 'garden') return 'garden';
  if (l === 'nature_reserve') return 'other';
  if (l === 'recreation_ground') return 'other';
  if (lu === 'grass' || lu === 'village_green') return 'grass';
  if (lu === 'meadow') return 'meadow';
  if (lu === 'forest') return 'forest';
  if (lu === 'recreation_ground') return 'other';
  if (n === 'wood') return 'wood';
  if (n === 'scrub') return 'scrub';
  if (n === 'heath') return 'other';
  if (n === 'grassland') return 'grass';
  return 'other';
}

/* --- 6. разбор ответа --- */
function buildFeatures(elements) {
  const wayEls = elements.filter(e => e.type === 'way');
  const relEls = elements.filter(e => e.type === 'relation');
  const relWayIds = new Set();
  for (const rel of relEls) {
    for (const m of rel.members || []) if (m.type === 'way') relWayIds.add(m.ref);
  }

  let pointsBefore = 0, pointsAfter = 0, skippedSmall = 0;
  const features = [];
  const seen = new Set();

  const addFeature = (osmType, osmId, tags, polygons) => {
    const key = osmType + '/' + osmId;
    if (seen.has(key)) return;
    seen.add(key);
    const polys = [];
    for (const poly of polygons) {
      const simplified = simplifyPolygon(poly);
      if (!simplified.length) continue;
      pointsAfter += pointCount(simplified);
      const area = polygonArea(simplified);
      if (area < MIN_AREA) { skippedSmall++; continue; }
      polys.push({ rings: simplified, area });
    }
    if (!polys.length) return;
    const area = Math.round(polys.reduce((s, p) => s + p.area, 0));
    const geometry = polys.length === 1
      ? { type: 'Polygon', coordinates: polys[0].rings }
      : { type: 'MultiPolygon', coordinates: polys.map(p => p.rings) };
    features.push({
      type: 'Feature',
      properties: {
        name: String(tags.name || '').trim(),
        kind: kindOf(tags),
        area
      },
      geometry,
      _key: osmType + '/' + osmId
    });
  };

  for (const el of wayEls) {
    if (relWayIds.has(el.id) || !Array.isArray(el.geometry) || el.geometry.length < 3) continue;
    pointsBefore += el.geometry.length;
    const ring = closeRing(el.geometry.map(toLonLat));
    if (ring.length < 4) continue;
    addFeature('way', el.id, el.tags || {}, [[ring]]);
  }
  for (const el of relEls) {
    const polys = relationPolygons(el);
    if (!polys.length) continue;
    pointsBefore += polys.reduce((s, p) => s + p.reduce((ss, r) => ss + r.length, 0), 0);
    addFeature('relation', el.id, el.tags || {}, polys);
  }

  features.sort((a, b) =>
    b.properties.area - a.properties.area
    || (a._key < b._key ? -1 : a._key > b._key ? 1 : 0));
  for (const f of features) delete f._key;

  return { features, wayEls, relEls, pointsBefore, pointsAfter, skippedSmall };
}

/* --- 7. запись и отчёт --- */
(async () => {
  console.log(`bbox баррио + ${BBOX_PAD}°: ${bboxText}`);
  const elements = await fetchOverpass(query);
  const built = buildFeatures(elements);
  const { features } = built;
  if (!features.length) throw new Error('Overpass вернул 0 зелёных полигонов — данные не записаны');

  const areas = features.map(f => f.properties.area).sort((a, b) => a - b);
  const median = areas.length % 2
    ? areas[(areas.length - 1) / 2]
    : Math.round((areas[areas.length / 2 - 1] + areas[areas.length / 2]) / 2);

  const meta = {
    source: 'https://overpass-api.de/api/interpreter',
    copyright: '© OpenStreetMap contributors',
    license: 'ODbL 1.0',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    note: 'Зелёные зоны OpenStreetMap (парки, сады, газоны, луга, лес); данные под ODbL',
    buildDate: new Date().toISOString().slice(0, 10),
    bbox: [bbox.west, bbox.south, bbox.east, bbox.north],
    features: features.length,
    tolerance: TOLERANCE,
    minArea: MIN_AREA
  };
  const out = 'window.VALENCIA_PARKS = ' + JSON.stringify({ meta, features }) + ';\n';
  const bytes = Buffer.byteLength(out, 'utf8');
  if (bytes > MAX_BYTES) {
    throw new Error(`parks.js ${(bytes / 1048576).toFixed(2)} МБ > ${MAX_BYTES / 1048576} МБ: увеличьте TOLERANCE / MIN_AREA и пересоберите`);
  }
  fs.writeFileSync(OUT_FILE, out, 'utf8');

  const counts = {};
  for (const f of features) counts[f.properties.kind] = (counts[f.properties.kind] || 0) + 1;
  console.log(`ways: ${built.wayEls.length}, relations: ${built.relEls.length}`);
  console.log(`features: ${features.length}; отброшено мелких полигонов: ${built.skippedSmall}`);
  console.log(`points: ${built.pointsBefore} → ${built.pointsAfter}`);
  console.log(`parks.js: ${(bytes / 1048576).toFixed(2)} МБ (${bytes} байт)`);
  console.log(`площадь, м²: min ${areas[0]}, median ${median}, max ${areas[areas.length - 1]}`);
  console.log('виды: ' + Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  if (bytes > 2.5 * 1024 * 1024) console.warn('ВНИМАНИЕ: файл больше целевых 2,5 МБ');
})().catch(e => {
  console.error('build-parks: ' + e.message);
  process.exit(1);
});
