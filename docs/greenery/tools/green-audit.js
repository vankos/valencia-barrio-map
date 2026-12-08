#!/usr/bin/env node
'use strict';

/*
 * Greenery audit — cartographic computation for valencia-map.
 *
 * Reads production data read-only:
 *   data.js   window.VALENCIA_DATA.barrios (87 barrio polygons, WGS84)
 *   parks.js  window.VALENCIA_PARKS.features (OSM green polygons, ODbL)
 *
 * Computes, per barrio:
 *   - OSM green area inside the barrio polygon by scanline intersection
 *     (exact in x, 1 m steps in y; handles Polygon/MultiPolygon/GeometryCollection,
 *      holes, and unions overlapping green polygons so they are never double counted);
 *   - green share = green area / barrio polygon area (equal-area local projection);
 *   - green m2 per inhabitant = green area / pop2025_off;
 *   - distance from the barrio centroid to the nearest green polygon >= 1 ha;
 *   - Turia and Albufera presence/adjacency proved from the polygons.
 *
 * No dependencies. Usage:
 *   node docs/greenery/tools/green-audit.js
 *   node docs/greenery/tools/green-audit.js --dy=2
 *
 * Writes docs/greenery/anomaly-data.js (window.GREEN_AUDIT_DATA) for the
 * offline prototype docs/greenery/anomaly.html.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const DATA_FILE = path.join(ROOT, 'data.js');
const PARKS_FILE = path.join(ROOT, 'parks.js');
const OUT_FILE = path.join(__dirname, '..', 'anomaly-data.js');

const argDy = process.argv.find(a => a.startsWith('--dy='));
const DY = argDy ? Number(argDy.slice(5)) : 1;
if (!(DY > 0 && DY <= 20)) throw new Error('--dy must be 0..20 m');

const R = 6371008.8;
const LAT0 = 39.47 * Math.PI / 180;
const KX = R * Math.cos(LAT0);
const DEG = Math.PI / 180;

const proj = ([lon, lat]) => [lon * DEG * KX, lat * DEG * R];

const round = (v, n = 2) => v == null || !Number.isFinite(v) ? null : Math.round((v + Number.EPSILON) * 10 ** n) / 10 ** n;
const sum = arr => arr.reduce((a, b) => a + b, 0);
const median = arr => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/* ---------- load production data (read-only) ---------- */
function loadWindow(file, expr) {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: path.basename(file) });
  return expr(ctx.window);
}

const D = loadWindow(DATA_FILE, w => w.VALENCIA_DATA);
const P = loadWindow(PARKS_FILE, w => w.VALENCIA_PARKS);
if (!D || !Array.isArray(D.barrios)) throw new Error('data.js: no VALENCIA_DATA.barrios');
if (!P || !Array.isArray(P.features)) throw new Error('parks.js: no VALENCIA_PARKS.features');
const barrios = D.barrios;

/* ---------- geometry helpers ---------- */
function polygonsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(polygonsOf);
  return [];
}

function closedRing(ring) {
  const out = [];
  for (const p of ring) {
    const q = proj(p);
    if (!out.length || Math.abs(q[0] - out[out.length - 1][0]) > 1e-9 || Math.abs(q[1] - out[out.length - 1][1]) > 1e-9) out.push(q);
  }
  if (out.length > 2) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[1] - b[1]) > 1e-9) out.push([a[0], a[1]]);
  }
  return out;
}

function ringSignedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function polygonMetrics(poly) {
  let area = 0, cx = 0, cy = 0;
  poly.forEach((ring, idx) => {
    const a = ringSignedArea(ring);
    if (Math.abs(a) < 1e-9) return;
    let mx = 0, my = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
      const cross = x1 * y2 - x2 * y1;
      mx += (x1 + x2) * cross;
      my += (y1 + y2) * cross;
    }
    mx /= 6 * a; my /= 6 * a;
    const w = Math.abs(a) * (idx === 0 ? 1 : -1);
    area += w;
    cx += mx * w;
    cy += my * w;
  });
  return { area, centroid: area ? [cx / area, cy / area] : [0, 0] };
}

function bboxOfPolygons(polys) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of polys) for (const ring of poly) for (const [x, y] of ring) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

function buildShape(geom) {
  const polys = polygonsOf(geom).map(poly => poly.map(closedRing).filter(r => r.length >= 4));
  const metrics = polys.map(polygonMetrics);
  let area = 0, cx = 0, cy = 0;
  for (const m of metrics) {
    const a = Math.abs(m.area);
    area += a;
    cx += m.centroid[0] * a;
    cy += m.centroid[1] * a;
  }
  const bbox = bboxOfPolygons(polys);
  const edges = [];
  for (const poly of polys) for (const ring of poly) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
      if (Math.abs(y1 - y2) < 1e-12) continue;
      edges.push({ x1, y1, x2, y2, ymin: Math.min(y1, y2), ymax: Math.max(y1, y2) });
    }
  }
  return {
    polys, area: area, centroid: area ? [cx / area, cy / area] : [0, 0], bbox, edges,
    valid: polys.length > 0 && area > 0 && Number.isFinite(bbox.x0)
  };
}

function intervalsAt(shape, y) {
  const xs = [];
  for (const e of shape.edges) {
    if ((e.y1 <= y && e.y2 > y) || (e.y2 <= y && e.y1 > y)) {
      xs.push(e.x1 + (y - e.y1) * (e.x2 - e.x1) / (e.y2 - e.y1));
    }
  }
  if (xs.length < 2) return [];
  xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}

function mergeIntervals(list) {
  if (!list.length) return [];
  list.sort((a, b) => a[0] - b[0]);
  const out = [list[0].slice()];
  for (let i = 1; i < list.length; i++) {
    const cur = list[i], last = out[out.length - 1];
    if (cur[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], cur[1]);
    else out.push(cur.slice());
  }
  return out;
}

function featureIntervals(shape, y) {
  const all = [];
  for (const poly of shape.polys) {
    const ints = intervalsAt({ edges: polyEdges(poly) }, y);
    for (const it of ints) all.push(it);
  }
  return mergeIntervals(all);
}

const polyEdgeCache = new WeakMap();
function polyEdges(poly) {
  let e = polyEdgeCache.get(poly);
  if (e) return e;
  e = [];
  for (const ring of poly) {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
      if (Math.abs(y1 - y2) < 1e-12) continue;
      e.push({ x1, y1, x2, y2, ymin: Math.min(y1, y2), ymax: Math.max(y1, y2) });
    }
  }
  polyEdgeCache.set(poly, e);
  return e;
}

function overlapLength(a, b) {
  let i = 0, j = 0, total = 0;
  while (i < a.length && j < b.length) {
    const lo = Math.max(a[i][0], b[j][0]);
    const hi = Math.min(a[i][1], b[j][1]);
    if (hi > lo) total += hi - lo;
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return total;
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (const ring of poly) if (pointInRing(x, y, ring)) inside = !inside;
  return inside;
}

function pointInShape(x, y, shape) {
  for (const poly of shape.polys) if (pointInPolygon(x, y, poly)) return true;
  return false;
}

function distPointSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = x1 + t * dx, qy = y1 + t * dy;
  return Math.hypot(px - qx, py - qy);
}

function distPointShape(px, py, shape) {
  if (pointInShape(px, py, shape)) return 0;
  let min = Infinity;
  for (const e of shape.edges) {
    const d = distPointSeg(px, py, e.x1, e.y1, e.x2, e.y2);
    if (d < min) min = d;
  }
  return min;
}

/* Boundary-to-boundary distance by vertex sampling (0 if a vertex of one shape
 * lies inside the other). Used for the access part of the composite metric:
 * adjacency should count as access, while the centroid distance is reported
 * separately because it penalises large barrios. */
function distShapes(a, b) {
  let min = Infinity;
  for (const poly of a.polys) for (const ring of poly) for (const [x, y] of ring) {
    const d = distPointShape(x, y, b);
    if (d < min) min = d;
  }
  for (const poly of b.polys) for (const ring of poly) for (const [x, y] of ring) {
    const d = distPointShape(x, y, a);
    if (d < min) min = d;
  }
  return min;
}

/* ---------- prepare layers ---------- */
const LAYERS = {
  all: { label: 'all OSM green', test: () => true },
  noOther: { label: 'all except nature_reserve/other', test: f => f.properties.kind !== 'other' },
  parkGarden: { label: 'park+garden', test: f => f.properties.kind === 'park' || f.properties.kind === 'garden' },
  park: { label: 'park only', test: f => f.properties.kind === 'park' }
};
for (const k of Object.keys(LAYERS)) LAYERS[k].features = [];

const features = P.features.map((f, idx) => {
  const shape = buildShape(f.geometry);
  const name = String(f.properties.name || '');
  const rec = {
    idx, name, kind: f.properties.kind, propsArea: f.properties.area,
    shape,
    layers: Object.keys(LAYERS).filter(k => LAYERS[k].test(f)),
    isTuria: /t[uú]ria/i.test(name) && f.properties.kind === 'park',
    isAlbufera: /albufera/i.test(name)
  };
  for (const k of rec.layers) LAYERS[k].features.push(rec);
  return rec;
});
const turiaFeatures = features.filter(f => f.isTuria);
const albuferaFeatures = features.filter(f => f.isAlbufera);

const barrioShapes = barrios.map(f => buildShape(f.geometry));

/* ---------- intersection scan ---------- */
function insideBBox(a, b, pad = 0) {
  return a.x0 <= b.x1 + pad && a.x1 >= b.x0 - pad && a.y0 <= b.y1 + pad && a.y1 >= b.y0 - pad;
}

const results = [];

for (let bi = 0; bi < barrios.length; bi++) {
  const bf = barrios[bi];
  const bShape = barrioShapes[bi];
  const p = bf.properties;
  const candidates = features.filter(f => f.shape.valid && insideBBox(f.shape.bbox, bShape.bbox, 0.01));
  const areaByLayer = Object.fromEntries(Object.keys(LAYERS).map(k => [k, 0]));
  let turiaArea = 0, albuferaArea = 0;
  let scanArea = 0;

  const yStart = Math.ceil((bShape.bbox.y0 + 1e-9) / DY) * DY;
  for (let y = yStart + DY / 2; y < bShape.bbox.y1; y += DY) {
    const bInts = mergeIntervals(intervalsAt(bShape, y));
    if (!bInts.length) continue;
    scanArea += sum(bInts.map(it => it[1] - it[0])) * DY;
    const layerInts = Object.fromEntries(Object.keys(LAYERS).map(k => [k, []]));
    const turiaInts = [], albuferaInts = [];
    for (const f of candidates) {
      if (y < f.shape.bbox.y0 || y > f.shape.bbox.y1) continue;
      const fInts = featureIntervals(f.shape, y);
      if (!fInts.length) continue;
      for (const k of f.layers) for (const it of fInts) layerInts[k].push(it);
      if (f.isTuria) for (const it of fInts) turiaInts.push(it);
      if (f.isAlbufera) for (const it of fInts) albuferaInts.push(it);
    }
    for (const k of Object.keys(LAYERS)) {
      const merged = mergeIntervals(layerInts[k]);
      if (merged.length) areaByLayer[k] += overlapLength(bInts, merged) * DY;
    }
    const tm = mergeIntervals(turiaInts);
    if (tm.length) turiaArea += overlapLength(bInts, tm) * DY;
    const am = mergeIntervals(albuferaInts);
    if (am.length) albuferaArea += overlapLength(bInts, am) * DY;
  }

  const centroid = bShape.centroid;
  const nearest = {}, nearestBoundary = {};
  for (const k of Object.keys(LAYERS)) {
    let best = null;
    const cand = [];
    for (const f of LAYERS[k].features) {
      if (f.shape.area < 10000) continue;
      const d = distPointShape(centroid[0], centroid[1], f.shape);
      cand.push({ f, d });
      if (best == null || d < best.d) best = { d, name: f.name, kind: f.kind, area: f.shape.area };
    }
    nearest[k] = best;
    cand.sort((a, b) => a.d - b.d);
    let bb = null;
    for (const c of cand.slice(0, 12)) {
      const db = distShapes(bShape, c.f.shape);
      if (bb == null || db < bb.d) bb = { d: db, name: c.f.name, kind: c.f.kind, area: c.f.shape.area };
    }
    nearestBoundary[k] = bb;
  }
  let nearestAny = null;
  for (const f of features) {
    const d = distPointShape(centroid[0], centroid[1], f.shape);
    if (nearestAny == null || d < nearestAny.d) nearestAny = { d, name: f.name, kind: f.kind, area: f.shape.area };
  }

  // Turia adjacency: intersection already proves containment; also measure boundary distance.
  let turiaBoundary = null, turiaCentroid = null;
  for (const f of turiaFeatures) {
    let d = Infinity;
    for (const poly of bShape.polys) for (const ring of poly) for (const [x, y] of ring) d = Math.min(d, distPointShape(x, y, f.shape));
    for (const poly of f.shape.polys) for (const ring of poly) for (const [x, y] of ring) d = Math.min(d, distPointShape(x, y, bShape));
    if (turiaBoundary == null || d < turiaBoundary.d) turiaBoundary = { d, name: f.name };
    const dc = distPointShape(centroid[0], centroid[1], f.shape);
    if (turiaCentroid == null || dc < turiaCentroid) turiaCentroid = dc;
  }

  let albuferaBoundary = null, albuferaCentroid = null;
  for (const f of albuferaFeatures) {
    let d = Infinity;
    for (const poly of bShape.polys) for (const ring of poly) for (const [x, y] of ring) d = Math.min(d, distPointShape(x, y, f.shape));
    for (const poly of f.shape.polys) for (const ring of poly) for (const [x, y] of ring) d = Math.min(d, distPointShape(x, y, bShape));
    if (albuferaBoundary == null || d < albuferaBoundary.d) albuferaBoundary = { d, name: f.name };
    const dc = distPointShape(centroid[0], centroid[1], f.shape);
    if (albuferaCentroid == null || dc < albuferaCentroid) albuferaCentroid = dc;
  }

  const pop = p.pop2025_off;
  const row = {
    id: p.id, n: p.n, code: p.code, district: p.c,
    raw: p.det && p.det.notas ? p.det.notas.verde : null,
    pop, density: p.dens2025, officialHa: p.surface_ha,
    geomHa: round(bShape.area / 10000, 3),
    scanHa: round(scanArea / 10000, 3),
    centroid: [round(centroid[0], 1), round(centroid[1], 1)],
    layers: {},
    nearest, nearestBoundary,
    nearestAny: nearestAny ? { d: round(nearestAny.d, 1), name: nearestAny.name, kind: nearestAny.kind, areaHa: round(nearestAny.area / 10000, 2) } : null,
    turia: {
      insideHa: round(turiaArea / 10000, 3),
      centroidDistM: turiaCentroid == null ? null : round(turiaCentroid, 1),
      boundaryDistM: turiaBoundary ? round(turiaBoundary.d, 1) : null
    },
    albufera: {
      insideHa: round(albuferaArea / 10000, 3),
      centroidDistM: albuferaCentroid == null ? null : round(albuferaCentroid, 1),
      boundaryDistM: albuferaBoundary ? round(albuferaBoundary.d, 1) : null
    },
    greenGate: p.life_green_gate,
    lifeGreen: p.life_parts ? p.life_parts.green : null,
    lifeScore: p.life_score,
    lifeRank: p.life_rank,
    lifeCat: p.life_cat,
    vulnGate: !!p.life_gate,
    parts: p.life_parts ? { socio: p.life_parts.socio, serv: p.life_parts.serv, quiet: p.life_parts.quiet, rent: p.life_parts.rent } : null
  };
  for (const k of Object.keys(LAYERS)) {
    const area = areaByLayer[k];
    const share = bShape.area ? area / bShape.area : null;
    row.layers[k] = {
      areaHa: round(area / 10000, 3),
      share: share == null ? null : round(share, 6),
      sharePct: share == null ? null : round(share * 100, 3),
      m2PerInhab: pop ? round(area / pop, 2) : null,
      shareOfficialPct: p.surface_ha ? round(area / (p.surface_ha * 10000) * 100, 3) : null,
      nearest1haM: nearest[k] ? round(nearest[k].d, 1) : null,
      nearest1haBoundaryM: nearestBoundary[k] ? round(nearestBoundary[k].d, 1) : null,
      nearest1haName: nearest[k] ? nearest[k].name || '(unnamed)' : null
    };
  }
  results.push(row);
}

/* ---------- validation ---------- */
const valid = results.filter(r => r.geomHa > 0);
const sumGeom = sum(results.map(r => r.geomHa));
const sumOfficial = sum(results.map(r => r.officialHa));
const areaDiffs = results.map(r => Math.abs(r.geomHa - r.officialHa) / r.officialHa * 100);
const topAreaDiffs = results.map(r => ({
  n: r.n, officialHa: r.officialHa, geomHa: r.geomHa,
  diffPct: round(Math.abs(r.geomHa - r.officialHa) / r.officialHa * 100, 2)
})).sort((a, b) => b.diffPct - a.diffPct).slice(0, 6);
const sumGeomExGrau = sum(results.filter(r => r.id !== 'el-grau').map(r => r.geomHa));
const sumGreenAll = sum(results.map(r => r.layers.all.areaHa));
const albuferaInsideBarriosHa = sum(results.map(r => r.albufera.insideHa));
const turiaInsideBarriosHa = sum(results.map(r => r.turia.insideHa));
const parkGardenInsideHa = sum(results.map(r => r.layers.parkGarden.areaHa));
const noOtherInsideHa = sum(results.map(r => r.layers.noOther.areaHa));
const sumScan = sum(results.map(r => r.scanHa));
const scanDiffs = results.map(r => Math.abs(r.scanHa - r.geomHa) / r.geomHa * 100);
const featureAreaDiffs = features.map(f => Math.abs(f.shape.area - f.propsArea) / f.propsArea * 100);
const badShares = results.filter(r => r.layers.all.share > 1.000001);
const zeroPop = results.filter(r => !r.pop);
const validation = {
  barrios: results.length,
  features: features.length,
  dyM: DY,
  projection: 'local equirectangular, R=6371008.8 m, lat0=39.47N; area scale error <0.2% across the city',
  sumGeomHa: round(sumGeom, 1),
  sumOfficialHa: round(sumOfficial, 1),
  geomVsOfficialPct: round((sumGeom - sumOfficial) / sumOfficial * 100, 2),
  sumGeomExGrauHa: round(sumGeomExGrau, 1),
  geomVsOfficialExGrauPct: round((sumGeomExGrau - (sumOfficial - results.find(r => r.id === 'el-grau').officialHa)) / (sumOfficial - results.find(r => r.id === 'el-grau').officialHa) * 100, 2),
  medianBarrioAreaDiffPct: round(median(areaDiffs), 2),
  maxBarrioAreaDiffPct: round(Math.max(...areaDiffs), 2),
  topAreaDiffs,
  barriosAreaDiffOver1Pct: areaDiffs.filter(d => d > 1).length,
  barriosAreaDiffOver5Pct: areaDiffs.filter(d => d > 5).length,
  sumScanHa: round(sumScan, 1),
  scanVsGeomPct: round((sumScan - sumGeom) / sumGeom * 100, 4),
  maxScanDiffPct: round(Math.max(...scanDiffs), 3),
  totalGreenHa: round(sumGreenAll, 1),
  cityGreenSharePct: round(sumGreenAll / sumGeom * 100, 2),
  cityM2PerInhab: round(sumGreenAll * 10000 / sum(results.map(r => r.pop || 0)), 1),
  albuferaInsideBarriosHa: round(albuferaInsideBarriosHa, 1),
  turiaInsideBarriosHa: round(turiaInsideBarriosHa, 2),
  parkGardenInsideHa: round(parkGardenInsideHa, 1),
  noOtherInsideHa: round(noOtherInsideHa, 1),
  greenExAlbuferaHa: round(sumGreenAll - albuferaInsideBarriosHa, 1),
  greenExAlbuferaSharePct: round((sumGreenAll - albuferaInsideBarriosHa) / sumGeom * 100, 2),
  maxFeatureAreaDiffPct: round(Math.max(...featureAreaDiffs), 3),
  badShares: badShares.map(r => r.n),
  zeroPop: zeroPop.map(r => r.n),
  turiaFeatures: turiaFeatures.length,
  turiaAreaHa: round(turiaFeatures.reduce((s, f) => s + f.shape.area, 0) / 10000, 2),
  albuferaFeatures: albuferaFeatures.length,
  albuferaAreaHa: round(albuferaFeatures.reduce((s, f) => s + f.shape.area, 0) / 10000, 1),
  problems: [
    `barrio polygon area differs from official surface_ha: total ${round((sumGeom - sumOfficial) / sumOfficial * 100, 2)}%, median ${round(median(areaDiffs), 2)}%, max ${round(Math.max(...areaDiffs), 2)}%`,
    'El Grau is a geometry outlier: OSM polygon 665.6 ha vs official 71.6 ha (the polygon includes the port/sea); excluding it the total difference is +0.6%',
    'surface_ha comes from the project data; OSM boundaries and official areas are different vintages, so area shares use the OSM polygon area consistently; an official-area share is reported as a sensitivity',
    'parks.js contains nature reserves ("other"), including the Albufera; all-green totals include them (and the lagoon water surface), urban-green variants exclude them'
  ]
};

/* ---------- metrics ---------- */
const ROUND = results.filter(r => r.raw != null);
function pctOf(v, arr) {
  if (v == null) return null;
  return (arr.filter(x => x < v).length + 0.5 * arr.filter(x => x === v).length) * 10 / arr.length;
}
function addMetric(key, values, formula) {
  const arr = values.filter(v => v != null);
  for (let i = 0; i < results.length; i++) {
    results[i].metrics[key] = values[i] == null ? null : round(values[i], 3);
    results[i].percentiles[key] = values[i] == null ? null : round(pctOf(values[i], arr), 3);
  }
  return { key, formula, coverage: arr.length };
}

for (const r of results) { r.metrics = {}; r.percentiles = {}; }
const metricDefs = [];
const shareAll = results.map(r => r.layers.all.share);
const shareUrban = results.map(r => r.layers.noOther.share);
const m2All = results.map(r => r.layers.all.m2PerInhab);
const m2Urban = results.map(r => r.layers.noOther.m2PerInhab);
const dAll = results.map(r => r.layers.all.nearest1haM);
const dUrban = results.map(r => r.layers.noOther.nearest1haM);

metricDefs.push(addMetric('sharePct', shareAll.map(v => pctOf(v, shareAll)), 'percentile (0-10, midrank) of OSM green share, all green'));
metricDefs.push(addMetric('m2Pct', m2All.map(v => pctOf(v, m2All)), 'percentile (0-10, midrank) of OSM m2/inhabitant, all green'));
metricDefs.push(addMetric('shareCap', shareAll.map(v => Math.min(10, 10 * v / 0.25)), '10 * min(1, share/0.25): 25% green cover = 10'));
metricDefs.push(addMetric('m2Cap', m2All.map(v => Math.min(10, 10 * v / 50)), '10 * min(1, m2 per inhabitant/50): 50 m2/person = 10'));
metricDefs.push(addMetric('access300', dAll.map(v => v == null ? null : Math.max(0, 10 * (1 - v / 300))), '10 * max(0, 1 - centroid distance to >=1 ha green/300 m)'));
metricDefs.push(addMetric('access500', dAll.map(v => v == null ? null : Math.max(0, 10 * (1 - v / 500))), '10 * max(0, 1 - centroid distance to >=1 ha green/500 m)'));
metricDefs.push(addMetric('accessBoundary500', results.map(r => {
  const v = r.layers.all.nearest1haBoundaryM;
  return v == null ? null : Math.max(0, 10 * (1 - v / 500));
}), '10 * max(0, 1 - barrio polygon distance to >=1 ha green/500 m): adjacency = 10'));
metricDefs.push(addMetric('composite', results.map(r => {
  const s = Math.min(10, 10 * r.layers.all.share / 0.25);
  const v = r.layers.all.nearest1haBoundaryM;
  const a = v == null ? 0 : Math.max(0, 10 * (1 - v / 500));
  return 0.6 * s + 0.4 * a;
}), '0.6 * shareCap + 0.4 * accessBoundary500 (all green, >=1 ha)'));
metricDefs.push(addMetric('compositeCentroid', results.map(r => {
  const s = Math.min(10, 10 * r.layers.all.share / 0.25);
  const v = r.layers.all.nearest1haM;
  const a = v == null ? 0 : Math.max(0, 10 * (1 - v / 500));
  return 0.6 * s + 0.4 * a;
}), '0.6 * shareCap + 0.4 * centroid access500 (comparison only)'));
metricDefs.push(addMetric('compositeUrban', results.map(r => {
  const s = Math.min(10, 10 * r.layers.noOther.share / 0.25);
  const v = r.layers.noOther.nearest1haBoundaryM;
  const a = v == null ? 0 : Math.max(0, 10 * (1 - v / 500));
  return 0.6 * s + 0.4 * a;
}), '0.6 * urban shareCap + 0.4 * urban accessBoundary500 (excludes nature reserves)'));

const recommended = 'composite';

for (const def of metricDefs) {
  const vals = results.map(r => r.metrics[def.key]).filter(v => v != null).sort((a, b) => a - b);
  const q = p => vals[Math.min(vals.length - 1, Math.floor(p * (vals.length - 1)))];
  def.stats = {
    n: vals.length,
    min: round(vals[0], 2), p10: round(q(0.1), 2), median: round(median(vals), 2),
    p90: round(q(0.9), 2), max: round(vals[vals.length - 1], 2),
    mean: round(sum(vals) / vals.length, 2),
    below2: vals.filter(v => v < 2).length,
    at10: vals.filter(v => v >= 9.999).length
  };
}
for (const key of Object.keys(results[0].metrics)) {
  const arr = ROUND.filter(r => r.metrics[key] != null).slice().sort((a, b) => b.metrics[key] - a.metrics[key] || String(a.code).localeCompare(String(b.code)));
  for (let i = 0; i < arr.length;) {
    let j = i;
    while (j + 1 < arr.length && arr[j + 1].metrics[key] === arr[i].metrics[key]) j++;
    const rank = round((i + j) / 2 + 1, 1);
    for (let k = i; k <= j; k++) {
      arr[k].metricRanks = arr[k].metricRanks || {};
      arr[k].metricRanks[key] = rank;
    }
    i = j + 1;
  }
}


/* ---------- statistics ---------- */
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = sum(xs) / n, my = sum(ys) / n;
  let sx = 0, sy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sx += dx * dx; sy += dy * dy; sxy += dx * dy;
  }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : null;
}
function rankArray(arr) {
  const order = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const ranks = new Array(arr.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[order[k][1]] = r;
    i = j + 1;
  }
  return ranks;
}
function spearman(xs, ys) {
  return pearson(rankArray(xs), rankArray(ys));
}
function ols(y, xrows) {
  const n = y.length, k = xrows.length;
  // standardize y and each x
  const my = sum(y) / n;
  const sy = Math.sqrt(sum(y.map(v => (v - my) ** 2)) / n) || 1;
  const zy = y.map(v => (v - my) / sy);
  const zx = xrows.map(row => {
    const m = sum(row) / n;
    const s = Math.sqrt(sum(row.map(v => (v - m) ** 2)) / n) || 1;
    return row.map(v => (v - m) / s);
  });
  const X = Array.from({ length: n }, (_, i) => [1, ...zx.map(r => r[i])]);
  const XtX = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0));
  const Xty = new Array(k + 1).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a <= k; a++) {
      Xty[a] += X[i][a] * zy[i];
      for (let b = 0; b <= k; b++) XtX[a][b] += X[i][a] * X[i][b];
    }
  }
  // Gaussian elimination
  const M = XtX.map((row, i) => [...row, Xty[i]]);
  for (let col = 0; col <= k; col++) {
    let piv = col;
    for (let r = col + 1; r <= k; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col] || 1e-12;
    for (let c = col; c <= k + 1; c++) M[col][c] /= d;
    for (let r = 0; r <= k; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let c = col; c <= k + 1; c++) M[r][c] -= f * M[col][c];
    }
  }
  const coef = M.map(row => row[k + 1]);
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const pred = X[i].reduce((s, v, j) => s + v * coef[j], 0);
    ss += (zy[i] - pred) ** 2;
  }
  return { coef: coef.slice(1), r2: 1 - ss / n };
}

const raw = ROUND.map(r => r.raw);
const rowsRaw = ROUND;
const corrRows = [];
function addCorr(key, label, getter) {
  const pairs = rowsRaw.map(r => [r.raw, getter(r)]).filter(([a, b]) => a != null && b != null && Number.isFinite(b));
  if (pairs.length < 5) return;
  const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]);
  corrRows.push({ key, label, n: pairs.length, pearson: round(pearson(xs, ys), 3), spearman: round(spearman(xs, ys), 3) });
}
addCorr('shareAll', 'OSM green share, all green', r => r.layers.all.share);
addCorr('shareNoOther', 'OSM green share, excluding nature reserves', r => r.layers.noOther.share);
addCorr('shareParkGarden', 'OSM green share, park+garden only', r => r.layers.parkGarden.share);
addCorr('sharePark', 'OSM green share, park only', r => r.layers.park.share);
addCorr('m2All', 'OSM m2/inhabitant, all green', r => r.layers.all.m2PerInhab);
addCorr('m2NoOther', 'OSM m2/inhabitant, excluding nature reserves', r => r.layers.noOther.m2PerInhab);
addCorr('m2ParkGarden', 'OSM m2/inhabitant, park+garden only', r => r.layers.parkGarden.m2PerInhab);
addCorr('m2Park', 'OSM m2/inhabitant, park only', r => r.layers.park.m2PerInhab);
addCorr('pop', 'population 2025', r => r.pop);
addCorr('density', 'population density 2025', r => r.density);
addCorr('area', 'barrio area, ha', r => r.geomHa);
addCorr('distAll', 'distance centroid -> >=1 ha green, all', r => r.layers.all.nearest1haM);
addCorr('distNoOther', 'distance centroid -> >=1 ha green, no reserves', r => r.layers.noOther.nearest1haM);
addCorr('distParkGarden', 'distance centroid -> >=1 ha park/garden', r => r.layers.parkGarden.nearest1haM);
addCorr('distPark', 'distance centroid -> >=1 ha park', r => r.layers.park.nearest1haM);
addCorr('boundaryAll', 'boundary distance -> >=1 ha green, all', r => r.layers.all.nearest1haBoundaryM);
addCorr('boundaryParkGarden', 'boundary distance -> >=1 ha park/garden', r => r.layers.parkGarden.nearest1haBoundaryM);

// Reconstructed Barriometro proxies: equal-weight rank of m2/inhab and inverse distance, by layer.
const proxies = [];
for (const layer of Object.keys(LAYERS)) {
  const vals = results.map(r => {
    const m2 = r.layers[layer].m2PerInhab;
    const d = r.layers[layer].nearest1haM;
    if (m2 == null) return null;
    return { m2, d };
  });
  const arrM = vals.filter(v => v).map(v => v.m2);
  const arrD = vals.filter(v => v).map(v => -v.d);
  const score = vals.map(v => v == null ? null : (pctOf(v.m2, arrM) + pctOf(-v.d, arrD)) / 2);
  const pairs = results.map((r, i) => [r.raw, score[i]]).filter(([a, b]) => a != null && b != null);
  proxies.push({
    layer, n: pairs.length,
    spearman: round(spearman(pairs.map(p => p[0]), pairs.map(p => p[1])), 3),
    pearson: round(pearson(pairs.map(p => p[0]), pairs.map(p => p[1])), 3)
  });
}
proxies.sort((a, b) => b.spearman - a.spearman);

function partialCorr(x, y, z) {
  const rxy = pearson(x, y), rxz = pearson(x, z), ryz = pearson(y, z);
  return (rxy - rxz * ryz) / Math.sqrt((1 - rxz * rxz) * (1 - ryz * ryz));
}
const partialPairs = rowsRaw.filter(r => r.layers.parkGarden.share != null && r.layers.noOther.nearest1haM != null);
const partials = {
  n: partialPairs.length,
  score_shareParkGarden_given_distUrban: round(partialCorr(
    partialPairs.map(r => r.raw), partialPairs.map(r => r.layers.parkGarden.share), partialPairs.map(r => r.layers.noOther.nearest1haM)), 3),
  score_distUrban_given_shareParkGarden: round(partialCorr(
    partialPairs.map(r => r.raw), partialPairs.map(r => r.layers.noOther.nearest1haM), partialPairs.map(r => r.layers.parkGarden.share)), 3)
};
const regressions = {
  score_share_dist: (() => {
    const rows = rowsRaw.filter(r => r.layers.all.share != null && r.layers.all.nearest1haM != null);
    const fit = ols(rows.map(r => r.raw), [rows.map(r => r.layers.all.share), rows.map(r => r.layers.all.nearest1haM)]);
    return { n: rows.length, betaShare: round(fit.coef[0], 3), betaDist: round(fit.coef[1], 3), r2: round(fit.r2, 3) };
  })(),
  score_m2_dist: (() => {
    const rows = rowsRaw.filter(r => r.layers.all.m2PerInhab != null && r.layers.all.nearest1haM != null);
    const fit = ols(rows.map(r => r.raw), [rows.map(r => r.layers.all.m2PerInhab), rows.map(r => r.layers.all.nearest1haM)]);
    return { n: rows.length, betaM2: round(fit.coef[0], 3), betaDist: round(fit.coef[1], 3), r2: round(fit.r2, 3) };
  })(),
  score_share_dist_pop: (() => {
    const rows = rowsRaw.filter(r => r.layers.all.share != null && r.layers.all.nearest1haM != null && r.pop);
    const fit = ols(rows.map(r => r.raw), [rows.map(r => r.layers.all.share), rows.map(r => r.layers.all.nearest1haM), rows.map(r => r.pop)]);
    return { n: rows.length, betaShare: round(fit.coef[0], 3), betaDist: round(fit.coef[1], 3), betaPop: round(fit.coef[2], 3), r2: round(fit.r2, 3) };
  })()
};

/* ---------- ranks and effects ---------- */
function ranksDesc(items, key) {
  const arr = items.filter(x => x[key] != null).slice().sort((a, b) => b[key] - a[key] || String(a.code).localeCompare(String(b.code)));
  const map = new Map();
  for (let i = 0; i < arr.length;) {
    let j = i;
    while (j + 1 < arr.length && arr[j + 1][key] === arr[i][key]) j++;
    const rank = round((i + j) / 2 + 1, 1);
    for (let k = i; k <= j; k++) map.set(arr[k].id, rank);
    i = j + 1;
  }
  return map;
}
results.forEach(r => { r.proposed = r.metrics[recommended]; });
const rawRank = ranksDesc(ROUND, 'raw');
const recRank = ranksDesc(ROUND, 'proposed');
for (const r of results) {
  r.rankCurrent = rawRank.get(r.id) || null;
  r.rankProposed = recRank.get(r.id) || null;
  r.rankDelta = r.rankCurrent && r.rankProposed ? r.rankCurrent - r.rankProposed : null;
}

const examplesIds = ['el-palmar', 'el-perellonet', 'pinedo', 'sant-antoni', 'la-creu-coberta', 'benimaclet', 'el-carme', 'el-botanic', 'ciutat-fallera', 'la-seu'];
const examples = examplesIds.map(id => {
  const r = results.find(x => x.id === id);
  return r ? {
    id: r.id, n: r.n, raw: r.raw, sharePct: r.layers.all.sharePct, m2: r.layers.all.m2PerInhab,
    pop: r.pop, ha: r.geomHa, officialHa: r.officialHa,
    dist1ha: r.layers.all.nearest1haM, dist1haBoundary: r.layers.all.nearest1haBoundaryM,
    nearestName: r.layers.all.nearest1haName, turia: r.turia, albufera: r.albufera,
    proposed: r.proposed, rankCurrent: r.rankCurrent, rankProposed: r.rankProposed, rankDelta: r.rankDelta
  } : null;
}).filter(Boolean);

// Gate + life-score recomputation over the 83 complete barrios, same formulas as tools/build-life.js.
const COMPLETE = results.filter(r => r.parts != null && r.raw != null);
const newGreenVals = COMPLETE.map(r => r.metrics[recommended]);
const newGreenPct = COMPLETE.map(r => pctOf(r.metrics[recommended], newGreenVals));
const oldGreenPct = COMPLETE.map(r => r.lifeGreen);
const newGate = newGreenPct.map(v => v < 2);
const oldGate = oldGreenPct.map(v => v < 2);
const scoreOld = COMPLETE.map(r => r.lifeScore);
const scoreNew = COMPLETE.map((r, i) => 0.4 * r.parts.socio + 0.2 * r.parts.serv + 0.27 * newGreenPct[i] + 0.13 * r.parts.quiet - (r.parts.serv < 2 ? 2 : 0));
const catsOld = COMPLETE.map(r => r.lifeCat);
function categoriesNew() {
  const order = COMPLETE.map((r, i) => ({ i, score: scoreNew[i], vuln: r.vulnGate, gate: newGate[i], code: r.code }))
    .sort((a, b) => b.score - a.score || String(a.code).localeCompare(String(b.code)));
  const cats = new Array(COMPLETE.length);
  const rest = [];
  let green = 0;
  for (const b of order) {
    if (green < 28 && !b.vuln && !b.gate) { cats[b.i] = 'green'; green++; } else rest.push(b);
  }
  rest.forEach((b, i) => { cats[b.i] = i < 28 ? 'amber' : 'red'; });
  return cats;
}
const catsNew = categoriesNew();
const gateCross = COMPLETE.map((r, i) => ({ n: r.n, old: oldGate[i], new: newGate[i], oldPct: round(oldGreenPct[i], 2), newPct: round(newGreenPct[i], 2) })).filter(x => x.old !== x.new);
const catChanges = COMPLETE.map((r, i) => ({ n: r.n, code: r.code, old: catsOld[i], new: catsNew[i], rankOld: r.lifeRank, scoreOld: round(scoreOld[i], 2), scoreNew: round(scoreNew[i], 2) })).filter(x => x.old !== x.new);
const topOld = COMPLETE.filter(r => r.lifeCat === 'green').map(r => r.n);
const topNew = COMPLETE.map((r, i) => ({ r, cat: catsNew[i] })).filter(x => x.cat === 'green').map(x => x.r.n);
const topEnter = topNew.filter(n => !topOld.includes(n));
const topLeave = topOld.filter(n => !topNew.includes(n));
const gateEffect = {
  n: COMPLETE.length,
  oldGateCount: oldGate.filter(Boolean).length,
  newGateCount: newGate.filter(Boolean).length,
  crossings: gateCross,
  topEnter, topLeave,
  categoryChanges: catChanges,
  spearmanLife: round(spearman(scoreOld, scoreNew), 3),
  meanNewGreen: round(sum(newGreenVals) / newGreenVals.length, 2)
};

// 5-example and 87-wide rank shifts for the recommended metric.
const top10Old = [...COMPLETE].sort((a, b) => b.raw - a.raw).slice(0, 10).map(r => r.n);
const top10New = [...COMPLETE].sort((a, b) => b.metrics[recommended] - a.metrics[recommended]).slice(0, 10).map(r => r.n);
const bottom10Old = [...COMPLETE].sort((a, b) => a.raw - b.raw).slice(0, 10).map(r => r.n);
const bottom10New = [...COMPLETE].sort((a, b) => a.metrics[recommended] - b.metrics[recommended]).slice(0, 10).map(r => r.n);
const biggestShifts = [...COMPLETE].filter(r => r.rankDelta != null).sort((a, b) => Math.abs(b.rankDelta) - Math.abs(a.rankDelta)).slice(0, 12).map(r => ({ n: r.n, raw: r.raw, proposed: r.proposed, from: r.rankCurrent, to: r.rankProposed, delta: r.rankDelta }));

// Group effects: Turia-adjacent and Albufera-containing barrios.
const turiaGroup = results.filter(r => r.turia.insideHa > 0 || (r.turia.boundaryDistM != null && r.turia.boundaryDistM < 10));
const albuferaGroup = results.filter(r => r.albufera.insideHa > 0);
const groupStats = arr => {
  const vals = arr.map(r => r.raw).filter(v => v != null);
  return { n: arr.length, withScore: vals.length, meanRaw: round(vals.length ? sum(vals) / vals.length : null, 2), medianRaw: round(median(vals), 2), names: arr.map(r => r.n) };
};
const groups = {
  turia: groupStats(turiaGroup),
  albufera: groupStats(albuferaGroup),
  neither: groupStats(results.filter(r => !turiaGroup.includes(r) && !albuferaGroup.includes(r)))
};

/* ---------- emit ---------- */
const payload = {
  meta: {
    generatedAt: new Date().toISOString().slice(0, 10),
    dyM: DY,
    sources: {
      barrios: { file: 'data.js', field: 'window.VALENCIA_DATA.barrios', year: 2025, note: 'OSM barrio boundaries, © OpenStreetMap contributors, ODbL' },
      parks: { file: 'parks.js', field: 'window.VALENCIA_PARKS', year: 2026, buildDate: P.meta.buildDate, license: P.meta.license, note: 'OSM green polygons, 6441 features, min 200 m2' },
      population: { field: 'pop2025_off', year: 2025, note: 'INE padron 2025, barrio level (project data)' },
      rawScore: { field: 'det.notas.verde', year: 2025, note: 'Barriometro 0-10, 83/87; within-city rank of park m2/resident + distance to park >1 ha (census-section, population-weighted)' }
    },
    recommended,
    metricDefs,
    validation,
    correlations: corrRows,
    proxies,
    partials,
    regressions,
    ranks: { top10Old, top10New, bottom10Old, bottom10New, biggestShifts },
    gateEffect,
    groups,
    exampleSet: [
      { id: 'la-petxina', role: 'у Турии, низкий сырой балл' },
      { id: 'arrancapins', role: 'у Турии, низкий сырой балл' },
      { id: 'el-palmar', role: 'зелёная окраина (Альбуфера), очень низкий балл' },
      { id: 'el-perellonet', role: 'зелёная окраина (Альбуфера), очень низкий балл' },
      { id: 'la-seu', role: 'застроенный центр, высокий балл' }
    ],
    examples
  },
  barrios: results.map(r => ({
    id: r.id, n: r.n, code: r.code, district: r.district, raw: r.raw, pop: r.pop, density: r.density,
    officialHa: r.officialHa, geomHa: r.geomHa, centroid: r.centroid,
    share: r.layers.all.share, sharePct: r.layers.all.sharePct, shareUrbanPct: r.layers.noOther.sharePct,
    shareParkGardenPct: r.layers.parkGarden.sharePct, shareParkPct: r.layers.park.sharePct,
    greenHa: r.layers.all.areaHa, greenUrbanHa: r.layers.noOther.areaHa,
    greenParkGardenHa: r.layers.parkGarden.areaHa, greenParkHa: r.layers.park.areaHa,
    m2: r.layers.all.m2PerInhab, m2Urban: r.layers.noOther.m2PerInhab,
    m2ParkGarden: r.layers.parkGarden.m2PerInhab, m2Park: r.layers.park.m2PerInhab,
    dist1ha: r.layers.all.nearest1haM, dist1haBoundary: r.layers.all.nearest1haBoundaryM,
    dist1haUrban: r.layers.noOther.nearest1haM, dist1haUrbanBoundary: r.layers.noOther.nearest1haBoundaryM,
    nearestName: r.layers.all.nearest1haName, shareOfficialPct: r.layers.all.shareOfficialPct,
    turia: r.turia, albufera: r.albufera,
    greenGate: r.greenGate, lifeGreen: r.lifeGreen, lifeScore: r.lifeScore, lifeRank: r.lifeRank, lifeCat: r.lifeCat,
    vulnGate: r.vulnGate,
    metric: r.proposed, metrics: r.metrics, percentiles: r.percentiles, metricRanks: r.metricRanks || {},
    rankCurrent: r.rankCurrent, rankProposed: r.rankProposed, rankDelta: r.rankDelta
  }))
};
fs.writeFileSync(OUT_FILE, 'window.GREEN_AUDIT_DATA = ' + JSON.stringify(payload) + ';\n', 'utf8');

/* ---------- console report ---------- */
console.log(`green-audit: ${results.length} barrios, ${features.length} OSM features, dy=${DY} m`);
console.log(`areas: OSM geometry ${validation.sumGeomHa} ha vs official surface_ha ${validation.sumOfficialHa} ha (${validation.geomVsOfficialPct}%), max barrio diff ${validation.maxBarrioAreaDiffPct}%`);
console.log(`scanline vs shoelace: ${validation.scanVsGeomPct}% (max ${validation.maxScanDiffPct}%), green total ${validation.totalGreenHa} ha, city share ${validation.cityGreenSharePct}%, city m2/inhab ${validation.cityM2PerInhab}`);
console.log(`Turia: ${validation.turiaFeatures} features, ${validation.turiaAreaHa} ha (${validation.turiaInsideBarriosHa} ha inside barrios); Albufera: ${validation.albuferaAreaHa} ha total, ${validation.albuferaInsideBarriosHa} ha inside barrios`);
console.log(`green split: all ${validation.totalGreenHa} ha = Albufera ${validation.albuferaInsideBarriosHa} ha + other ${validation.greenExAlbuferaHa} ha (${validation.greenExAlbuferaSharePct}% of city area); park+garden ${validation.parkGardenInsideHa} ha, noOther ${validation.noOtherInsideHa} ha`);
console.log('\n5 examples:');
for (const e of examples) {
  console.log(`${e.n}: raw ${e.raw}, share ${e.sharePct}%, m2/inhab ${e.m2}, pop ${e.pop}, ${e.ha} ha, d1ha ${e.dist1ha} m, proposed ${e.proposed}, rank ${e.rankCurrent}->${e.rankProposed}`);
}
console.log('\ncorrelations with raw score (Pearson/Spearman):');
for (const c of corrRows) console.log(`  ${c.key}: ${c.pearson} / ${c.spearman} (n=${c.n})`);
console.log('\nproxy fit (equal-weight m2/inhab + inverse distance):');
for (const p of proxies) console.log(`  ${p.layer}: rho=${p.spearman}`);
console.log('\nregressions:', JSON.stringify(regressions));
console.log('\nTuria group:', groups.turia);
console.log('Albufera group:', groups.albufera);
console.log('\nrecommended metric gate effect:', JSON.stringify({ oldGate: gateEffect.oldGateCount, newGate: gateEffect.newGateCount, crossings: gateEffect.crossings.length, topEnter, topLeave, categoryChanges: gateEffect.categoryChanges.length, spearmanLife: gateEffect.spearmanLife }));
console.log('metric stats:', metricDefs.map(d => `${d.key} median=${d.stats.median} <2:${d.stats.below2} at10:${d.stats.at10}`).join('; '));
console.log(`\nwrote ${path.relative(ROOT, OUT_FILE)}`);
