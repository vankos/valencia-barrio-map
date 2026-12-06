/* ============================================================
   Валенсия · баррио — локальная интерактивная карта
   Данные: см. data.js, parks.js и раздел «Источники» в index.html
   ============================================================ */
(() => {
'use strict';

const D = window.VALENCIA_DATA;
if (!D) { console.error('data.js не загружен'); return; }

/* ---------------- helpers ---------------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const NF0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NF2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : NF0.format(v);
const n1 = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : NF1.format(v);
const n2 = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : NF2.format(v);
const pct = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : n1(v) + ' %';
const euro = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : n0(v) + ' €';
const years = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : n1(v) + (Number.isInteger(v) ? ' лет' : ' года');
const signedPct = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + n1(Math.abs(v)) + ' %';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------------- sources ---------------- */
const SRC = {
  ineIncome: 'https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254736177088&menu=ultiDatos&idp=1254735976608',
  inePadron: 'https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&cid=1254736177012&menu=ultiDatos&idp=1254734710990',
  census: 'https://www.ine.es/censos2021/',
  serpavi: 'https://www.mivau.gob.es/vivienda/alquila-bien-es-tu-derecho/serpavi',
  brains: 'https://brainsre.news/alquiler-piso-valencia/',
  idealista: 'https://www.idealista.com/valoracion-de-inmuebles/valencia-valencia',
  interior: 'https://estadisticasdecriminalidad.ses.mir.es/publico/portalestadistico/balances',
  interiorPdf: 'https://estadisticasdecriminalidad.ses.mir.es/publico/portalestadistico/dam/jcr:23d540f0-d4aa-40a9-a3c4-6378b6f3e017/Balance%20de%20Criminalidad%20Segundo%20Trimestre%202026.pdf',
  ayto: 'https://www.valencia.es/cas/estadistica/ultimos-datos',
  barriosXls: 'https://www.valencia.es/estadistica/inf_dtba/2026/Barrios2026.zip',
  paroXls: 'https://www.valencia.es/estadistica/UltDatos/PARO_DTBA_cast.xlsx',
  electoral: 'https://infoelectoral.interior.gob.es/',
  osm: 'https://www.openstreetmap.org/copyright',
  barriometro: 'https://www.barriometro.com/valencia/mapa/',
  barriometroMethod: 'https://www.barriometro.com/metodologia/',
  barometro: 'https://www.valencia.es/cas/estadistica/barometro-municipal',
  barometroFile: 'https://www.valencia.es/estadistica/Barometro/Distritos23.xlsx',
  vulnerability: 'https://opendata.vlci.valencia.es/dataset/vulnerabilidad-por-barrios',
  patricova: 'https://mediambient.gva.es/es/web/planificacion-territorial-e-infraestructura-verde/cartografia-del-patricova',
  snczi: 'https://gis.miteco.gob.es/web/snczi/index.html',
  noise: 'https://sicaweb.miteco.gob.es/consulta-de-mapas-de-rudio/4a-fase/'
};

/* ---------------- data prep ---------------- */
const codeNum = c => { const [a,b] = String(c || '0.0').split('.').map(Number); return a*100 + b; };
const BARRIOS = D.barrios.map(f => Object.assign({}, f.properties, { _geo: f.geometry }));
BARRIOS.sort((a,b) => codeNum(a.code) - codeNum(b.code));
const BY_ID = new Map(BARRIOS.map(b => [b.id, b]));
const DISTRICTS = D.districts.map(f => Object.assign({}, f.properties, { _geo: f.geometry }));
const DIST_BY_ID = new Map(DISTRICTS.map(d => [d.id, d]));
DISTRICTS.forEach(d => { d.num = parseInt(String(BARRIOS.find(b => b.d === d.id)?.code || '0').split('.')[0], 10); });
BARRIOS.forEach((b, i) => { b.num = i + 1; b.districtName = DIST_BY_ID.get(b.d)?.n || ''; b._lifeHidden = false; });

const CITY = D.city;
const CRIME = D.crime;

/* Зелёные зоны OSM: отдельный оверлей, не связан с оценкой Barriómetro */
const PARKS = window.VALENCIA_PARKS && Array.isArray(window.VALENCIA_PARKS.features)
  ? window.VALENCIA_PARKS.features : [];
const parksReady = PARKS.length > 0;
const PARK_FILL = {
  park: '#8fce5a', garden: '#9ed46a', grass: '#b4dc7a', meadow: '#c2dc8b',
  forest: '#6fa84f', wood: '#649c47', scrub: '#8fbc63', other: '#8cbf62'
};

/* ---------------- Russian district names ---------------- */
const DIST_RU = {
  'ciutat-vella': 'Старый город',
  'l-eixample': 'Эшампле',
  'extramurs': 'Экстрамурс',
  'campanar': 'Кампаньяр',
  'la-saidia': 'Ла-Саидия',
  'el-pla-del-real': 'Пла-дель-Реаль',
  'l-olivereta': 'Оливерета',
  'patraix': 'Патрайш',
  'jesus': 'Хесус',
  'quatre-carreres': 'Катре-Карререс',
  'poblats-maritims': 'Морские районы',
  'camins-al-grau': 'Каминс-аль-Грау',
  'algiros': 'Альхирос',
  'benimaclet': 'Бенимаклет',
  'rascanya': 'Расканья',
  'benicalap': 'Беникалап',
  'pobles-del-nord': 'Северные села',
  'pobles-de-l-oest': 'Западные села',
  'pobles-del-sud': 'Южные села'
};

/* ---------------- projection ---------------- */
const bb = { minLon: Infinity, maxLon: -Infinity, minLat: Infinity, maxLat: -Infinity };
const visitCoords = (coords, fn) => {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === 'number') { fn(coords); return; }
  coords.forEach(c => visitCoords(c, fn));
};
const allFeatures = BARRIOS.map(b => b._geo).concat(DISTRICTS.map(d => d._geo));
allFeatures.forEach(g => visitCoords(g.coordinates, ([lon, lat]) => {
  if (lon < bb.minLon) bb.minLon = lon;
  if (lon > bb.maxLon) bb.maxLon = lon;
  if (lat < bb.minLat) bb.minLat = lat;
  if (lat > bb.maxLat) bb.maxLat = lat;
}));
const latMid = (bb.minLat + bb.maxLat) / 2;
const cosLat = Math.cos(latMid * Math.PI / 180);
const PAD = 10;
const MAP_H = 1000;
const rawW = (bb.maxLon - bb.minLon) * cosLat;
const rawH = bb.maxLat - bb.minLat;
const scale = (MAP_H - PAD * 2) / rawH;
const MAP_W = rawW * scale + PAD * 2;
const project = ([lon, lat]) => [
  PAD + (lon - bb.minLon) * cosLat * scale,
  PAD + (bb.maxLat - lat) * scale
];

const ringPath = ring => {
  const pts = ring.map(project);
  if (!pts.length) return '';
  return 'M' + pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join('L') + 'Z';
};
const geomPath = geom => {
  if (!geom) return '';
  if (geom.type === 'Polygon') return geom.coordinates.map(ringPath).join('');
  if (geom.type === 'MultiPolygon') return geom.coordinates.map(poly => poly.map(ringPath).join('')).join('');
  return '';
};
const geomBBox = geom => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  visitCoords(geom.coordinates, ([lon, lat]) => {
    const [x, y] = project([lon, lat]);
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
const ringArea = ring => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]);
  }
  return Math.abs(a / 2);
};
const ringCentroid = ring => {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += f;
    cx += (ring[j][0] + ring[i][0]) * f;
    cy += (ring[j][1] + ring[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const p = ring.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0]);
    return [p[0] / ring.length, p[1] / ring.length];
  }
  a *= 3;
  return [cx / a, cy / a];
};
const geomCentroid = geom => {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let best = null, bestArea = -1;
  for (const poly of polys) {
    const ring = poly[0];
    const area = ringArea(ring);
    if (area > bestArea) { bestArea = area; best = ring; }
  }
  if (!best) return [0, 0];
  const c = ringCentroid(best);
  return c;
};

/* ---------------- SVG setup ---------------- */
const NS = 'http://www.w3.org/2000/svg';
const svg = $('#map-svg');
const mk = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

const defs = mk('defs', {}, svg);
const hatch = mk('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
mk('rect', { width: 6, height: 6, fill: '#e9e2d4' }, hatch);
mk('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: '#c9bfae', 'stroke-width': 1.2 }, hatch);

const gBasemap = mk('g', { id: 'g-basemap' }, svg);
const gBarrios = mk('g', { id: 'g-barrios' }, svg);
const gParks = mk('g', { id: 'g-parks' }, svg);
const gDistricts = mk('g', { id: 'g-districts' }, svg);
const gLabels = mk('g', { id: 'g-labels' }, svg);
const gDistLabels = mk('g', { id: 'g-district-labels' }, svg);

if (parksReady) {
  const frag = document.createDocumentFragment();
  PARKS.forEach(f => {
    const d = geomPath(f.geometry);
    if (!d) return;
    const kind = (f.properties && f.properties.kind) || 'other';
    frag.appendChild(mk('path', {
      class: 'park-path', d, 'fill-rule': 'evenodd',
      fill: PARK_FILL[kind] || PARK_FILL.other, 'data-kind': kind
    }));
  });
  gParks.appendChild(frag);
} else {
  gParks.style.display = 'none';
}

BARRIOS.forEach(b => {
  b._path = geomPath(b._geo);
  b._bbox = geomBBox(b._geo);
  b._c = project(geomCentroid(b._geo));
  const p = mk('path', {
    class: 'barrio-path', d: b._path, 'data-id': b.id,
    'fill-rule': 'evenodd', fill: '#f1e4cf'
  }, gBarrios);
  b._el = p;
  b._labelNum = mk('text', { class: 'map-label num', x: b._c[0], y: b._c[1] }, gLabels);
  b._labelNum.textContent = b.num;
  b._labelName = mk('text', { class: 'map-label name', x: b._c[0], y: b._c[1] }, gLabels);
  b._labelName.textContent = b.n;
});
DISTRICTS.forEach(d => {
  d._path = geomPath(d._geo);
  d._c = project(geomCentroid(d._geo));
  mk('path', { class: 'district-line', d: d._path }, gDistricts);
  d._label = mk('text', { class: 'map-label district-label', x: d._c[0], y: d._c[1] }, gDistLabels);
  d._label.textContent = d.n;
});

/* ---------------- views ---------------- */
const CORE_EXCLUDE = new Set(['pobles-del-nord', 'pobles-de-l-oest', 'pobles-del-sud']);
const coreBB = (() => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  BARRIOS.forEach(b => {
    if (CORE_EXCLUDE.has(b.d)) return;
    x0 = Math.min(x0, b._bbox.x); y0 = Math.min(y0, b._bbox.y);
    x1 = Math.max(x1, b._bbox.x + b._bbox.w); y1 = Math.max(y1, b._bbox.y + b._bbox.h);
  });
  const pad = 14;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
})();
const FULL_VIEW = { x: 0, y: 0, w: MAP_W, h: MAP_H };
let view = { ...coreBB };
let labelsOn = true;
let basemapOn = true;
let parksOn = true;
let basemapTimer = null;

const applyView = () => {
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  const zoomedIn = view.w < 150;
  const farOut = view.w > 430;
  svg.classList.toggle('zoom-in', zoomedIn);
  BARRIOS.forEach(b => {
    const showNum = labelsOn && !farOut && !zoomedIn && !b._lifeHidden;
    const showName = labelsOn && zoomedIn && !b._lifeHidden;
    b._labelNum.style.display = showNum ? '' : 'none';
    b._labelName.style.display = showName ? '' : 'none';
    const fs = Math.max(2.2, view.w * (zoomedIn ? 0.0135 : 0.017));
    b._labelNum.setAttribute('font-size', fs.toFixed(2));
    b._labelName.setAttribute('font-size', (fs * 0.86).toFixed(2));
  });
  DISTRICTS.forEach(d => {
    // подписи округов скрыты: на общем плане они накладываются друг на друга
    d._label.style.display = 'none';
  });
  scheduleBasemap();
};

/* ---------------- OSM raster basemap ---------------- */
const lon2tile = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const lat2tile = (lat, z) => Math.floor(
  (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z
);
const tile2lon = (x, z) => x / 2 ** z * 360 - 180;
const tile2lat = (y, z) => {
  const n = Math.PI - 2 * Math.PI * y / 2 ** z;
  return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

function clearBasemap() {
  while (gBasemap.firstChild) gBasemap.removeChild(gBasemap.firstChild);
}

function updateBasemap() {
  if (!basemapOn) return;
  const lonW = bb.minLon + (view.x - PAD) / (cosLat * scale);
  const lonE = bb.minLon + (view.x + view.w - PAD) / (cosLat * scale);
  const latN = bb.maxLat - (view.y - PAD) / scale;
  const latS = bb.maxLat - (view.y + view.h - PAD) / scale;

  let z = 14;
  if (view.w > 420) z = 12;
  else if (view.w > 300) z = 13;
  else if (view.w < 80) z = 16;
  else if (view.w < 170) z = 15;

  const n = 2 ** z;
  const x0 = Math.max(0, lon2tile(lonW, z) - 1);
  const x1 = Math.min(n - 1, lon2tile(lonE, z) + 1);
  const y0 = Math.max(0, lat2tile(latN, z) - 1);
  const y1 = Math.min(n - 1, lat2tile(latS, z) + 1);

  const frag = document.createDocumentFragment();
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const [px1, py1] = project([tile2lon(x, z), tile2lat(y, z)]);
      const [px2, py2] = project([tile2lon(x + 1, z), tile2lat(y + 1, z)]);
      const url = `https://a.tile.openstreetmap.fr/hot/${z}/${x}/${y}.png`;
      const fallback = `https://tile.openstreetmap.de/${z}/${x}/${y}.png`;
      const img = document.createElementNS(NS, 'image');
      img.setAttribute('x', px1.toFixed(2));
      img.setAttribute('y', py1.toFixed(2));
      img.setAttribute('width', (px2 - px1).toFixed(2));
      img.setAttribute('height', (py2 - py1).toFixed(2));
      img.setAttribute('preserveAspectRatio', 'none');
      img.setAttribute('href', url);
      img.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
      img.setAttribute('class', 'basemap-tile');
      img.setAttribute('loading', 'lazy');
      img.setAttribute('data-fallback', fallback);
      img.addEventListener('error', () => {
        const fb = img.getAttribute('data-fallback');
        if (!fb) return;
        img.removeAttribute('data-fallback');
        img.setAttribute('href', fb);
        img.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', fb);
      });
      frag.appendChild(img);
    }
  }
  clearBasemap();
  gBasemap.appendChild(frag);
}

function scheduleBasemap() {
  if (!basemapOn) return;
  clearTimeout(basemapTimer);
  basemapTimer = setTimeout(updateBasemap, 160);
}

const clampView = v => {
  const minW = 24;
  const maxW = MAP_W * 1.25;
  let w = Math.max(minW, Math.min(maxW, v.w));
  let h = v.h * (w / v.w);
  let x = v.x, y = v.y;
  const m = 30;
  x = Math.max(-m, Math.min(MAP_W - w + m, x));
  y = Math.max(-m, Math.min(MAP_H - h + m, y));
  return { x, y, w, h };
};
const setView = v => { view = clampView(v); applyView(); };
const zoomAt = (factor, px, py) => {
  const r = svg.getBoundingClientRect();
  const s = Math.min(r.width / view.w, r.height / view.h);
  const ox = (r.width - view.w * s) / 2;
  const oy = (r.height - view.h * s) / 2;
  const mx = view.x + (px - ox) / s;
  const my = view.y + (py - oy) / s;
  const nw = view.w * factor;
  const nh = view.h * factor;
  const k = nw / view.w;
  setView({ x: mx - (mx - view.x) * k, y: my - (my - view.y) * k, w: nw, h: nh });
};

/* ---------------- colours ---------------- */
const RAMP = ['#f4ecdc', '#ead9b7', '#e7c08f', '#e0a066', '#d37947', '#bc5332', '#93301f'];
/* Для слоёв, где больше = лучше (безопасность, уязвимость): низ — тёплый/красный, верх — спокойный/зелёный. */
const GOOD_RAMP = ['#93301f', '#bc5332', '#d17f45', '#d0a24e', '#a8ae55', '#6f9a5a', '#2f7d4f'];
const PARTY = {
  PP: '#356fa8', PSOE: '#c9352c', Vox: '#5a932f', Sumar: '#cf4f7c',
  'Unidas Podemos': '#71508a', Compromís: '#df7b3a', Cs: '#e48a2d',
  'IU-UPeC': '#8a4c6d', PACMA: '#6f8f3f', 'C\'s': '#e48a2d'
};
const PROFILES = ['#f1e4cf', '#dfe9dc', '#e3e5ef', '#f2dcd4', '#e8e1f0', '#f3e8cc'];
const DIST_COLOR = {};
DISTRICTS.forEach((d, i) => { DIST_COLOR[d.id] = PROFILES[i % PROFILES.length]; });

/* ---------------- layers ---------------- */
const seriesRange = (prefix, from, to) => Array.from({ length: to - from + 1 }, (_, i) => ({
  key: prefix + String(from + i).slice(-2), year: from + i
}));
const LIFE = {
  green: { label: 'Верхняя треть', short: 'Верх', color: '#2f7d4f' },
  amber: { label: 'Середина', short: 'Середина', color: '#c08a2e' },
  red: { label: 'Нижняя треть', short: 'Низ', color: '#b3452f' },
  na: { label: 'Нет данных', short: 'Нет данных', color: '#b9ae9d' }
};
const LIFE_PARTS = ['safe', 'socio', 'serv', 'green', 'quiet'];
const LIFE_PART_META = {
  safe: { label: 'Безопасность', hint: 'опрос мэрии по округу', color: '#2f7d4f' },
  socio: { label: 'Доход и занятость', hint: 'доход, занятость, уязвимость', color: '#7fa7a3' },
  serv: { label: 'Сервисы', hint: 'транспорт и повседневные услуги', color: '#7b6a9a' },
  green: { label: 'Зелень', hint: 'парки, сады, газоны', color: '#6f8f3f' },
  quiet: { label: 'Тишина', hint: 'шум у жилья и бары', color: '#8a8f96' }
};
const LIFE_PENALTY = CITY.lifePenaltyServ != null ? CITY.lifePenaltyServ : 2;
const LIFE_PENALTY_SERV_THRESHOLD = 2;
const LIFE_GREEN_GATE = CITY.lifeGreenGate != null ? CITY.lifeGreenGate : 2;
const LIFE_INSTABILITY = CITY.lifeInstability || { delta: 0.05, threshold: 0.25 };
const LIFE_PROFILES = CITY.lifeProfiles || {
  balanced: { label: 'Баланс', weights: CITY.lifeWeights || { safe: 0.25, socio: 0.30, serv: 0.15, green: 0.20, quiet: 0.10 } },
  services: { label: 'Сервисы', weights: { safe: 0.25, socio: 0.25, serv: 0.30, green: 0.10, quiet: 0.10 } },
  budget: { label: 'Бюджет', weights: { safe: 0.25, socio: 0.30, serv: 0.15, green: 0.20, quiet: 0.10 }, rentOrder: true }
};
const LIFE_PROFILE_ORDER = ['balanced', 'services', 'budget'];
const LIFE_PROFILE_DATIVE = { balanced: 'Балансу', services: 'Сервисам', budget: 'Бюджету' };
const LIFE_PROFILE_KEYS = Object.keys(LIFE_PROFILES);
let lifeProfile = 'balanced';
/* Пользовательский набор весов живёт только в сессии страницы.
   lifeProfile — база для сброса (последний выбранный именованный профиль). */
let lifeWeights = { ...(LIFE_PROFILES.balanced || LIFE_PROFILES[LIFE_PROFILE_KEYS[0]]).weights };
let lifeCustom = false;
let lifeRentOrder = false;
/* Состояние поповера весов — объявлено здесь, потому что его читают
   renderLifeFilter, setLifeProfile и live-пайплайн. */
let weightsOpen = false;
let weightsLastHeavy = 0;
let weightsHeavyTimer = 0;
const lifeCat = b => LIFE[b.life_cat] || LIFE.na;
const VULN_CAT_RU = { Alta: 'Высокая', Media: 'Средняя', Baja: 'Низкая' };
const vulnCatRu = v => VULN_CAT_RU[v] || '—';

const lifePenalty = b => (b.life_parts && b.life_parts.serv < LIFE_PENALTY_SERV_THRESHOLD ? LIFE_PENALTY : 0);
const lifeScoreOf = (b, w) => LIFE_PARTS.reduce((sum, k) => sum + w[k] * b.life_parts[k], 0) - lifePenalty(b);
const codeCmp = (a, b) => (String(a.code) < String(b.code) ? -1 : String(a.code) > String(b.code) ? 1 : 0);
const lifeOrder = (list, w) => [...list].sort((a, b) => lifeScoreOf(b, w) - lifeScoreOf(a, w) || codeCmp(a, b));

function lifeCategories(order) {
  const cats = new Map();
  const rest = [];
  let green = 0;
  for (const b of order) {
    if (green < 28 && !b.life_gate && !b.life_green_gate) { cats.set(b.id, 'green'); green++; }
    else rest.push(b);
  }
  rest.forEach((b, i) => cats.set(b.id, i < 28 ? 'amber' : 'red'));
  return cats;
}

function lifeOrderByRent(order, cats, w) {
  const catRank = { green: 0, amber: 1, red: 2 };
  return [...order].sort((a, b) =>
    catRank[cats.get(a.id)] - catRank[cats.get(b.id)]
    || b.life_parts.rent - a.life_parts.rent
    || lifeScoreOf(b, w) - lifeScoreOf(a, w)
    || codeCmp(a, b));
}

function lifeWeightVariants(w, allowZero) {
  const out = [];
  for (const k of LIFE_PARTS) {
    for (const d of [LIFE_INSTABILITY.delta, -LIFE_INSTABILITY.delta]) {
      const v = {};
      LIFE_PARTS.forEach(kk => { v[kk] = Math.max(allowZero ? 0 : 0.01, w[kk] + (kk === k ? d : 0)); });
      const total = LIFE_PARTS.reduce((s, kk) => s + v[kk], 0);
      LIFE_PARTS.forEach(kk => { v[kk] /= total; });
      out.push(v);
    }
  }
  return out;
}

function computeLifeForWeights(weights, rentOrder, allowZeroWeights) {
  const list = BARRIOS.filter(b => b.life_parts);
  const scoreOrder = lifeOrder(list, weights);
  const cats = lifeCategories(scoreOrder);
  const rankOrder = rentOrder ? lifeOrderByRent(scoreOrder, cats, weights) : scoreOrder;
  rankOrder.forEach((b, i) => {
    b.life_rank = i + 1;
    b.life_score = Math.round((lifeScoreOf(b, weights) + Number.EPSILON) * 100) / 100;
    b.life_cat = cats.get(b.id);
    b.life_penalty = lifePenalty(b);
  });
  const variants = lifeWeightVariants(weights, !!allowZeroWeights);
  const flips = new Map(list.map(b => [b.id, 0]));
  for (const w of variants) {
    const variantCats = lifeCategories(lifeOrder(list, w));
    for (const b of list) {
      if (variantCats.get(b.id) !== cats.get(b.id)) flips.set(b.id, flips.get(b.id) + 1);
    }
  }
  for (const b of list) {
    b._lifeFlip = Math.round((flips.get(b.id) / variants.length + Number.EPSILON) * 1000) / 1000;
    b._lifeUnstable = b._lifeFlip >= LIFE_INSTABILITY.threshold;
  }
  BARRIOS.filter(b => !b.life_parts).forEach(b => {
    b.life_score = null;
    b.life_rank = null;
    b.life_cat = 'na';
    b.life_penalty = null;
    b._lifeFlip = null;
    b._lifeUnstable = false;
  });
}

function computeLifeFor(profileKey) {
  const profile = LIFE_PROFILES[profileKey] || LIFE_PROFILES.balanced;
  computeLifeForWeights(profile.weights, !!profile.rentOrder, false);
}
computeLifeForWeights(lifeWeights, lifeRentOrder, false);

/* Перераспределение весов: moved получает ровно target (0…100),
   остальные делят остаток пропорционально текущим; округление — largest remainder,
   поэтому сумма всегда ровно 100 целых процентов. Возвращает доли. */
function redistributeWeights(current, moved, target) {
  const t = Math.max(0, Math.min(100, Math.round(Number(target) || 0)));
  const cur = {};
  LIFE_PARTS.forEach(k => { cur[k] = Math.max(0, Number(current[k]) || 0) * 100; });
  const others = LIFE_PARTS.filter(k => k !== moved);
  const rest = 100 - t;
  const sum = others.reduce((s, k) => s + cur[k], 0);
  const raw = { [moved]: t };
  if (sum <= 1e-9) others.forEach(k => { raw[k] = rest / others.length; });
  else others.forEach(k => { raw[k] = cur[k] / sum * rest; });
  const floor = {};
  let used = 0;
  LIFE_PARTS.forEach(k => { floor[k] = Math.floor(raw[k] + 1e-9); used += floor[k]; });
  const frac = LIFE_PARTS.map((k, i) => ({
    k, i, f: raw[k] - Math.floor(raw[k] + 1e-9)
  })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let i = 0; i < 100 - used; i++) floor[frac[i % frac.length].k] += 1;
  const out = {};
  LIFE_PARTS.forEach(k => { out[k] = floor[k] / 100; });
  return out;
}

/* ---------------- flood (PATRICOVA) ---------------- */
const FLOOD_LEVELS = {
  1: { label: 'T=25 лет, глубина >0,8 м', short: 'T25 >0,8' },
  2: { label: 'T=100 лет, глубина >0,8 м', short: 'T100 >0,8' },
  3: { label: 'T=25 лет, глубина <0,8 м', short: 'T25 <0,8' },
  4: { label: 'T=100 лет, глубина <0,8 м', short: 'T100 <0,8' },
  5: { label: 'T=500 лет, глубина >0,8 м', short: 'T500 >0,8' },
  6: { label: 'T=500 лет, глубина <0,8 м', short: 'T500 <0,8' }
};
const FLOOD_BUCKETS = [
  { label: '0', color: '#eee6d7' },
  { label: '<5 %', color: '#f2d3a0' },
  { label: '5–15 %', color: '#e3a36a' },
  { label: '15–30 %', color: '#c96a43' },
  { label: '>30 %', color: '#9c3626' }
];
const floodColor = v => {
  if (typeof v !== 'number' || Number.isNaN(v)) return 'url(#hatch)';
  if (v <= 0) return '#eee6d7';
  if (v < 5) return '#f2d3a0';
  if (v < 15) return '#e3a36a';
  if (v < 30) return '#c96a43';
  return '#9c3626';
};
const floodLevelLabel = n => FLOOD_LEVELS[n]?.label || '—';

/* ---------------- noise (SICA / END) ---------------- */
const NOISE_BUCKETS = [
  { label: '<5 %', color: '#eee6d7' },
  { label: '5–15 %', color: '#f2d3a0' },
  { label: '15–25 %', color: '#e3a36a' },
  { label: '25–35 %', color: '#c96a43' },
  { label: '>35 %', color: '#9c3626' }
];
const noiseColor = v => {
  if (typeof v !== 'number' || Number.isNaN(v)) return 'url(#hatch)';
  if (v < 5) return '#eee6d7';
  if (v < 15) return '#f2d3a0';
  if (v < 25) return '#e3a36a';
  if (v < 35) return '#c96a43';
  return '#9c3626';
};

const LAYERS = {
  plan: {
    label: 'План', kind: 'plan', note: 'Толстые линии — округа, тонкие — баррио; цифры — номера баррио.'
  },
  life: {
    label: 'Для жизни', prop: 'life_score', unit: '/10', year: '2024–2026',
    fmt: v => n2(v) + '/10', source: '#life-method', kind: 'life',
    note: 'Цвет — место в рейтинге: верхняя, средняя и нижняя треть'
  },
  safety: {
    label: 'Безопасность (опрос)', prop: 'safety_rating', unit: '/10', year: '2024',
    fmt: v => n2(v) + '/10', source: '#safety-method', kind: 'safety', ramp: GOOD_RAMP,
    note: 'Оценка жителями своего баррио, значение округа; не статистика преступлений'
  },
  vuln: {
    label: 'Уязвимость (мэрия)', prop: 'vuln_econ', unit: 'индекс', year: '2021',
    fmt: v => n2(v), source: '#vuln-method', kind: 'vuln', ramp: GOOD_RAMP,
    note: 'Соц.-экон. индекс, выше = лучше; штриховка — нет данных',
    missingNote: 'нет данных для округов 17–19'
  },
  pop: {
    label: 'Население', prop: 'pop2025_off', unit: 'чел.', year: '2025',
    fmt: v => n0(v) + ' чел.', source: SRC.barriosXls,
    note: 'Население баррио, 01.01.2025'
  },
  rentMarket: {
    label: 'Рынок €/м²', prop: 'market_m2_2026', unit: '€/м²', year: 'III кв. 2026',
    fmt: v => n1(v) + ' €', source: SRC.brains,
    note: 'Цены предложения, €/м²; оценка по баррио'
  },
  rentOfficial: {
    label: 'Офиц. €/мес.', prop: 'alq', unit: '€/мес.', year: '2024',
    fmt: euro, source: SRC.serpavi,
    note: 'Медиана договоров, €/мес.',
    series: seriesRange('a', 2011, 2024),
    seriesNote: 'Официальная аренда по договорам, 2011–2024',
    seriesUnit: '€/мес.'
  },
  income: {
    label: 'Доход', prop: 'renta', unit: '€/чел.', year: '2024',
    fmt: euro, source: SRC.ineIncome,
    note: 'Нетто-доход на человека',
    series: seriesRange('r', 2015, 2024),
    seriesNote: 'Доход на человека, 2015–2024',
    seriesUnit: '€'
  },
  unemp: {
    label: 'Безработица', prop: 'unemp_share_2026', unit: '% 16–64', year: 'сент. 2026',
    fmt: v => n1(v) + ' %', source: SRC.paroXls,
    note: 'Зарегистрированные безработные / население 16–64'
  },
  foreign: {
    label: 'Родились за границей', prop: 'foreign_born_pct', unit: '%', year: '2025',
    fmt: v => n1(v) + ' %', source: SRC.barriosXls,
    note: 'Доля родившихся за границей',
    series: seriesRange('e', 2021, 2025),
    seriesNote: 'Родившиеся за границей, 2021–2025',
    seriesUnit: '%'
  },
  age: {
    label: 'Возраст', prop: 'avg_age_2025', unit: 'лет', year: '2025',
    fmt: years, source: SRC.barriosXls,
    note: 'Средний возраст',
    series: seriesRange('ed', 2015, 2024).concat([{ key: 'avg_age_2025', year: 2025 }]),
    seriesNote: 'Средний возраст, 2015–2025 (2025 — расчёт по падрону)',
    seriesUnit: 'лет'
  },
  vote: {
    label: 'Голосование', prop: 'w23', kind: 'cat', year: '2023',
    source: SRC.electoral,
    note: 'Победившая партия на выборах в Конгресс, июль 2023'
  },
  tranq: {
    label: 'Индекс Barriómetro', prop: 'tranq', unit: '/10', year: '2025',
    fmt: v => n1(v) + '/10', source: SRC.barriometroMethod,
    note: 'Сводный индекс 0–10; не измеряет преступность'
  },
  green: {
    label: 'Зелень', kind: 'green', get: b => b.det && b.det.notas ? b.det.notas.verde : null,
    unit: '/10', year: '2025', ramp: GOOD_RAMP,
    fmt: v => n1(v) + '/10', source: SRC.barriometroMethod,
    note: 'Сырой балл Barriómetro 0–10: парки, м² зелени на жителя, расстояние до парка >1 га; не площадь зелени'
  },
  flood: {
    label: 'Затопление', prop: 'flood_p100', unit: '%', year: 'PATRICOVA',
    fmt: v => n1(v) + ' %', source: SRC.patricova, kind: 'flood',
    note: 'Доля площади в зоне T100+ (любая глубина); не оценка дома'
  },
  noise: {
    label: 'Шум', prop: 'noise_dw65', unit: '% квартир', year: '2022',
    fmt: v => n1(v) + ' %', source: SRC.noise, kind: 'noise',
    note: 'Доля квартир с Lden ≥65 дБ у фасада, 2022; площадь — в подсказке'
  },
  dens: {
    label: 'Плотность', prop: 'dens2025', unit: 'чел./км²', year: '2025',
    fmt: v => n0(v) + ' чел./км²', source: SRC.barriosXls,
    note: 'Население / площадь баррио'
  }
};
const LAYER_ORDER = ['plan','life','safety','vuln','pop','rentMarket','rentOfficial','income','unemp','foreign','age','vote','tranq','green','flood','noise','dens'];

let layerKey = 'life';
let yearIndex = 0;
let selectedId = null;
/* Последний открытый баррио: мобильный лист весов показывает live-строку,
   даже если карточку уже закрыли (закрытие карточки сбрасывает selectedId). */
let lastLifePreviewId = null;
let playTimer = null;

let lifeFilter = 'all';
const lifeFilterRow = $('#life-filter');
const lifeCounts = () => {
  const c = { green: 0, amber: 0, red: 0, na: 0 };
  BARRIOS.forEach(b => { c[b.life_cat] = (c[b.life_cat] || 0) + 1; });
  return c;
};
const lifeFilterAll = () => lifeFilter === 'all';
const lifeProfileData = () => lifeCustom
  ? { label: 'Свой', weights: lifeWeights, rentOrder: lifeRentOrder }
  : (LIFE_PROFILES[lifeProfile] || LIFE_PROFILES.balanced);
const lifeProfileLabel = () => lifeProfileData().label;
const lifePercentages = () => LIFE_PARTS.map(k => Math.round(lifeWeights[k] * 100));
const lifeWeightsLine = () => {
  const w = lifePercentages();
  const base = `безопасность (опрос округа) ${w[0]} %, доход и занятость ${w[1]} %, сервисы (транспорт и услуги) ${w[2]} %, зелень ${w[3]} %, тишина ${w[4]} %`;
  if (lifeCustom) return base;
  return lifeRentOrder ? `веса как в «Балансе» (${base}); внутри цвета — дешевле выше` : base;
};

function recomputeLife() {
  computeLifeForWeights(lifeWeights, lifeRentOrder, lifeCustom);
  if (selectedId && lifeFilter !== 'all') {
    const b = BY_ID.get(selectedId);
    if (b && b.life_cat !== lifeFilter) lifeFilter = 'all';
  }
}

function setLifeProfile(key) {
  const profile = LIFE_PROFILES[key];
  if (!profile) return;
  lifeProfile = key;
  lifeWeights = { ...profile.weights };
  lifeRentOrder = !!profile.rentOrder;
  lifeCustom = false;
  weightsLastHeavy = 0;
  recomputeLife();
  paint();
  renderTable();
  syncWeightsPanel();
}

function applyLifeFilter() {
  const active = layerKey === 'life';
  BARRIOS.forEach(b => {
    b._lifeHidden = active && lifeFilter !== 'all' && b.life_cat !== lifeFilter;
    b._el.style.display = b._lifeHidden ? 'none' : '';
  });
  applyView();
}

const lifeMiniStack = () => `<span class="wgt-stack-mini" aria-hidden="true">${LIFE_PARTS.map(k => `<i style="width:${lifeWeights[k] * 100}%;background:${LIFE_PART_META[k].color}"></i>`).join('')}</span>`;
const weightsTriggerInner = () => `<svg class="wgt-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h12"/><circle cx="6" cy="4" r="1.6" fill="var(--card)"/><circle cx="10" cy="8" r="1.6" fill="var(--card)"/><circle cx="7" cy="12" r="1.6" fill="var(--card)"/></svg>
      ${lifeCustom ? 'Свой' : 'Веса'} ${lifeMiniStack()} <b>100%</b>`;

function renderLifeFilter() {
  if (!lifeFilterRow) return;
  lifeFilterRow.hidden = layerKey !== 'life';
  if (layerKey !== 'life') return;
  const c = lifeCounts();
  lifeFilterRow.innerHTML = `
    <span class="lf-label">Фильтр</span>
    <button type="button" class="lf-pill lf-all ${lifeFilter === 'all' ? 'is-on' : ''}" data-life="all" aria-pressed="${lifeFilter === 'all'}">Все <b>${c.green + c.amber + c.red + c.na}</b></button>
    ${['green', 'amber', 'red'].map(k => `
      <button type="button" class="lf-pill lf-${k} ${lifeFilter === k ? 'is-on' : ''}" data-life="${k}" aria-pressed="${lifeFilter === k}">
        <i></i>${LIFE[k].short} <b>${c[k]}</b>
      </button>`).join('')}
    <span class="lf-label">Профиль</span>
    <div class="seg" role="group" aria-label="Профиль оценки">
      ${LIFE_PROFILE_ORDER.filter(k => LIFE_PROFILES[k]).map(k => `<button type="button" data-profile="${k}" class="${!lifeCustom && k === lifeProfile ? 'is-on' : ''}" aria-pressed="${!lifeCustom && k === lifeProfile}">${esc(LIFE_PROFILES[k].label)}</button>`).join('')}
      ${lifeCustom ? '<button type="button" data-profile="custom" class="is-on" aria-pressed="true">Свой</button>' : ''}
    </div>
    <button type="button" class="wgt-trigger${lifeCustom ? ' is-custom' : ''}" id="wgt-trigger" aria-haspopup="dialog" aria-expanded="${weightsOpen}" aria-controls="wgt-pop">${weightsTriggerInner()}</button>
    <span class="lf-note">${c.na} баррио без полных данных · <a href="#life-method">как считается</a> · <a href="#life-why">почему</a></span>`;
  lifeFilterRow.querySelectorAll('[data-life]').forEach(btn => btn.addEventListener('click', () => {
    const v = btn.dataset.life;
    lifeFilter = (v === 'all' || v === lifeFilter) ? 'all' : v;
    applyLifeFilter();
    renderLifeFilter();
    renderTable();
    if (selectedId) {
      const b = BY_ID.get(selectedId);
      if (layerKey === 'life' && lifeFilter !== 'all' && b.life_cat !== lifeFilter) closePanel();
      else renderPanel();
    }
  }));
  lifeFilterRow.querySelectorAll('[data-profile]').forEach(btn => btn.addEventListener('click', e => {
    if (btn.dataset.profile === 'custom') { e.stopPropagation(); openWeights(); }
    else setLifeProfile(btn.dataset.profile);
  }));
  const trig = lifeFilterRow.querySelector('#wgt-trigger');
  if (trig) trig.addEventListener('click', () => openWeights());
}

/* ---------------- life weights panel ---------------- */
const weightsPop = $('#wgt-pop');
const weightsBackdrop = $('#wgt-backdrop');
const weightsRows = $('#wgt-rows');
const weightsProf = $('#wgt-prof');
const weightsSub = $('#wgt-sub');
const weightsStack = $('#wgt-stack');
const weightsReset = $('#wgt-reset');
const weightsLive = $('#wgt-live');

let weightsPrevFocus = null;
let weightsPrevScroll = 0;
let weightsRaf = 0;
let weightsHideTimer = 0;

const isWeightsMobile = () => window.matchMedia('(max-width: 900px)').matches;
const weightsPercent = k => Math.round(lifeWeights[k] * 100);
const ruWeight = n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'процент' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'процента' : 'процентов'}`;
const lifeBaseLabel = () => (LIFE_PROFILES[lifeProfile] || LIFE_PROFILES.balanced).label;

function updateWeightsTrigger() {
  const tr = lifeFilterRow && lifeFilterRow.querySelector('#wgt-trigger');
  if (!tr) return;
  tr.classList.toggle('is-custom', lifeCustom);
  tr.setAttribute('aria-expanded', String(weightsOpen));
  tr.innerHTML = weightsTriggerInner();
}

function updateWeightsLive() {
  if (!weightsLive) return;
  const id = selectedId || lastLifePreviewId;
  const b = id ? BY_ID.get(id) : null;
  weightsLive.innerHTML = b && b.life_rank != null
    ? `${esc(b.n)} · <b>${n2(b.life_score)}/10</b> · место ${b.life_rank} из 83`
    : '';
}

function renderWeightsProfiles() {
  if (!weightsProf) return;
  const keys = LIFE_PROFILE_ORDER.filter(k => LIFE_PROFILES[k]);
  weightsProf.innerHTML = keys.map(k => `<button type="button" data-wset="${k}" class="${!lifeCustom && k === lifeProfile ? 'is-on' : ''}" aria-pressed="${!lifeCustom && k === lifeProfile}">${esc(LIFE_PROFILES[k].label)}</button>`).join('')
    + (lifeCustom ? '<button type="button" class="is-on" aria-pressed="true" data-wset="custom">Свой</button>' : '');
}

function renderWeightsRows() {
  if (!weightsRows) return;
  weightsRows.innerHTML = LIFE_PARTS.map(k => {
    const v = weightsPercent(k);
    const m = LIFE_PART_META[k];
    return `<div class="wgt-row">
      <div class="wgt-row-top"><span class="wgt-row-name"><i style="background:${m.color}"></i>${m.label}</span><span class="wgt-row-val" id="wv-${k}">${v}%</span></div>
      <div class="wgt-row-hint">${m.hint}</div>
      <input type="range" min="0" max="100" step="1" value="${v}" style="--v:${v}%" data-w="${k}" aria-label="${m.label}, вес в процентах" aria-valuetext="${ruWeight(v)}" />
    </div>`;
  }).join('');
}

function syncWeightsPanel(rebuildRows) {
  if (!weightsOpen || !weightsPop) { updateWeightsTrigger(); return; }
  renderWeightsProfiles();
  if (rebuildRows) renderWeightsRows();
  LIFE_PARTS.forEach(k => {
    const v = weightsPercent(k);
    const inp = weightsRows && weightsRows.querySelector(`input[data-w="${k}"]`);
    if (inp) {
      inp.value = String(v);
      inp.style.setProperty('--v', v + '%');
      inp.setAttribute('aria-valuetext', ruWeight(v));
    }
    const lab = document.getElementById('wv-' + k);
    if (lab) lab.textContent = v + '%';
  });
  if (weightsStack) weightsStack.innerHTML = LIFE_PARTS.map(k => `<i style="width:${lifeWeights[k] * 100}%;background:${LIFE_PART_META[k].color}"></i>`).join('');
  if (weightsSub) weightsSub.textContent = lifeCustom
    ? `Свой набор · база «${lifeBaseLabel()}» для сброса`
    : 'Сумма всегда 100%. Остальные веса перераспределяются пропорционально.';
  if (weightsReset) weightsReset.textContent = `Сбросить к «${LIFE_PROFILE_DATIVE[lifeProfile] || lifeBaseLabel()}»`;
  updateWeightsLive();
  updateWeightsTrigger();
}

function renderWeightsPanel() {
  renderWeightsProfiles();
  renderWeightsRows();
  syncWeightsPanel(false);
}

function positionWeightsPanel() {
  if (!weightsPop) return;
  if (isWeightsMobile()) {
    weightsPop.style.left = '';
    weightsPop.style.top = '';
    return;
  }
  const trig = lifeFilterRow && lifeFilterRow.querySelector('#wgt-trigger');
  if (!trig) return;
  const r = trig.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const w = weightsPop.offsetWidth || 396;
  const h = weightsPop.offsetHeight;
  const left = Math.max(12, Math.min(vw - w - 12, r.right - w));
  const top = Math.max(12, Math.min(vh - h - 12, r.bottom + 8));
  weightsPop.style.left = left + 'px';
  weightsPop.style.top = top + 'px';
}

function openWeights() {
  if (!weightsPop || weightsOpen) return;
  weightsOpen = true;
  weightsPrevFocus = document.activeElement;
  weightsPrevScroll = window.scrollY || 0;
  weightsLastHeavy = 0;
  clearTimeout(weightsHeavyTimer);
  const mobile = isWeightsMobile();
  weightsPop.setAttribute('aria-modal', String(mobile));
  renderWeightsPanel();
  weightsPop.hidden = false;
  if (weightsBackdrop) weightsBackdrop.hidden = !mobile;
  if (mobile) {
    if (panel && panel.classList.contains('is-open')) {
      panel.classList.remove('is-open');
      document.body.classList.remove('sheet-open');
      if (backdrop) backdrop.classList.remove('is-open');
    }
    const canvas = $('#map-canvas');
    if (canvas) {
      const y = canvas.getBoundingClientRect().top + window.scrollY - 66;
      const html = document.documentElement;
      const prev = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, Math.max(0, y));
      html.style.scrollBehavior = prev;
    }
    document.body.classList.add('weights-lock');
    if (weightsBackdrop) weightsBackdrop.classList.add('is-open');
  }
  positionWeightsPanel();
  updateWeightsTrigger();
  weightsPop.focus({ preventScroll: true });
  if (mobile) requestAnimationFrame(() => { if (weightsOpen) weightsPop.classList.add('is-open'); });
}

function closeWeights() {
  if (!weightsOpen || !weightsPop) return;
  const wasMobile = isWeightsMobile();
  weightsOpen = false;
  weightsPop.classList.remove('is-open');
  if (weightsBackdrop) weightsBackdrop.classList.remove('is-open');
  document.body.classList.remove('weights-lock');
  updateWeightsTrigger();
  clearTimeout(weightsHideTimer);
  weightsHideTimer = setTimeout(() => {
    if (weightsOpen) return;
    weightsPop.hidden = true;
    if (weightsBackdrop) weightsBackdrop.hidden = true;
  }, 200);
  if (wasMobile) {
    const html = document.documentElement;
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, weightsPrevScroll);
    html.style.scrollBehavior = prev;
  }
  const trig = (lifeFilterRow && lifeFilterRow.querySelector('#wgt-trigger')) || weightsPrevFocus;
  if (trig && trig.focus) trig.focus({ preventScroll: true });
}

function paintLifeMap() {
  BARRIOS.forEach(b => {
    b._el.setAttribute('fill', b.life_cat === 'na' ? 'url(#hatch)' : lifeCat(b).color);
    b._el.classList.toggle('is-unstable', !!b._lifeUnstable);
  });
}

function applyLifeLive(force) {
  if (layerKey !== 'life') return;
  const prevFilter = lifeFilter;
  recomputeLife();
  paintLifeMap();
  updateLegend();
  applyLifeFilter();
  const filterChanged = lifeFilter !== prevFilter;
  if (filterChanged) renderLifeFilter();
  const now = performance.now();
  const heavy = force || filterChanged || now - weightsLastHeavy > 90;
  if (heavy) {
    weightsLastHeavy = now;
    if (selectedId) renderPanel();
    else renderDefaultPanel();
  }
  updateTableLife();
  if (force || filterChanged) renderTable();
  else {
    clearTimeout(weightsHeavyTimer);
    weightsHeavyTimer = setTimeout(() => { weightsHeavyTimer = 0; applyLifeLive(true); }, 95);
  }
  updateWeightsTrigger();
  updateWeightsLive();
}

function scheduleLifeLive() {
  if (weightsRaf) return;
  weightsRaf = requestAnimationFrame(() => {
    weightsRaf = 0;
    applyLifeLive();
  });
}

function onWeightsSlide(e) {
  const inp = e.target.closest('input[data-w]');
  if (!inp) return;
  const key = inp.dataset.w;
  if (!LIFE_PARTS.includes(key)) return;
  lifeWeights = redistributeWeights(lifeWeights, key, Number(inp.value));
  lifeCustom = true;
  lifeRentOrder = false;
  if (!lifeFilterRow.querySelector('[data-profile="custom"]')) renderLifeFilter();
  syncWeightsPanel(false);
  scheduleLifeLive();
}

if (weightsRows) weightsRows.addEventListener('input', onWeightsSlide);
if (weightsRows) weightsRows.addEventListener('change', () => {
  if (weightsRaf) { cancelAnimationFrame(weightsRaf); weightsRaf = 0; }
  applyLifeLive(true);
});
if (weightsProf) weightsProf.addEventListener('click', e => {
  const btn = e.target.closest('[data-wset]');
  if (!btn || btn.dataset.wset === 'custom') return;
  setLifeProfile(btn.dataset.wset);
});
if (weightsReset) weightsReset.addEventListener('click', () => setLifeProfile(lifeProfile));
if ($('#wgt-close')) $('#wgt-close').addEventListener('click', closeWeights);
if ($('#wgt-ok')) $('#wgt-ok').addEventListener('click', closeWeights);
if (weightsBackdrop) weightsBackdrop.addEventListener('click', closeWeights);

document.addEventListener('click', e => {
  if (!weightsOpen || isWeightsMobile()) return;
  if (!e.target.isConnected) return;
  if (e.target.closest('#wgt-pop') || e.target.closest('#wgt-trigger')) return;
  closeWeights();
});

document.addEventListener('keydown', e => {
  if (!weightsOpen || !isWeightsMobile() || e.key !== 'Tab') return;
  const focusables = weightsPop.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === weightsPop)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});

window.addEventListener('resize', () => {
  if (!weightsOpen) return;
  const mobile = isWeightsMobile();
  weightsPop.setAttribute('aria-modal', String(mobile));
  if (mobile) {
    weightsPop.classList.add('is-open');
    if (weightsBackdrop) { weightsBackdrop.hidden = false; weightsBackdrop.classList.add('is-open'); }
    document.body.classList.add('weights-lock');
  } else {
    if (weightsBackdrop) { weightsBackdrop.classList.remove('is-open'); weightsBackdrop.hidden = true; }
    document.body.classList.remove('weights-lock');
  }
  positionWeightsPanel();
});

const currentLayer = () => LAYERS[layerKey];
const currentProp = () => {
  const l = currentLayer();
  if (l.series) return l.series[yearIndex].key;
  return l.prop;
};
const valueOf = (b, l = currentLayer(), yi = yearIndex) => {
  if (l.get) return l.get(b);
  if (l.kind === 'cat') return b[l.prop];
  if (l.series) return b[l.series[yi].key];
  return b[l.prop];
};

/* ---------------- legend ---------------- */
const legend = $('#map-legend');
const quantileBreaks = (vals, n = RAMP.length) => {
  if (!vals.length) return [];
  const s = [...vals].sort((a,b) => a - b);
  const out = [];
  for (let i = 1; i < n; i++) out.push(s[Math.floor(i * s.length / n)]);
  return out;
};
let activeScale = null;

function buildScale(vals, ramp = RAMP) {
  const clean = vals.filter(v => typeof v === 'number' && !Number.isNaN(v));
  if (!clean.length) return { breaks: [], color: () => '#e9e2d4', min: null, max: null };
  const breaks = quantileBreaks(clean, ramp.length);
  const min = Math.min(...clean), max = Math.max(...clean);
  return {
    breaks, min, max,
    color: v => {
      if (typeof v !== 'number' || Number.isNaN(v)) return 'url(#hatch)';
      let i = 0;
      while (i < breaks.length && v >= breaks[i]) i++;
      return ramp[Math.min(i, ramp.length - 1)];
    }
  };
}

function drawLegend() {
  const l = currentLayer();
  if (l.kind === 'plan') {
    legend.innerHTML = `<span class="lg-title">План города</span><span>${l.note}</span>`;
    return;
  }
  if (l.kind === 'life') {
    const c = lifeCounts();
    legend.innerHTML = `<span class="lg-title">Для жизни · ${esc(lifeProfileLabel())} · ${c.green + c.amber + c.red + c.na} баррио <a href="#life-method">методика</a></span>
      <span class="lg-life">
        ${['green', 'amber', 'red'].map(k => `<span><i style="background:${LIFE[k].color}"></i>${LIFE[k].short} · ${c[k]}</span>`).join('')}
        ${c.na ? `<span><i style="background:#d8d0c2"></i>нет данных · ${c.na}</span>` : ''}
      </span>
      <span style="display:block;margin-top:4px;color:var(--muted)">Цвет — место в рейтинге (терцили), не абсолютная оценка. Безопасность — опрос мэрии по округу, не статистика преступлений. Пунктирная граница — цвет на границе: меняется при сдвиге весов на ±5 п.п.</span>`;
    return;
  }
  if (l.kind === 'flood') {
    legend.innerHTML = `<span class="lg-title">Затопление · PATRICOVA <a href="${SRC.patricova}" target="_blank" rel="noopener" title="Источник">↗</a></span>
      <span class="lg-life">
        ${FLOOD_BUCKETS.map(x => `<span><i style="background:${x.color}"></i>${x.label}</span>`).join('')}
      </span>
      <span style="display:block;margin-top:4px;color:var(--muted)">Доля площади баррио, а не домов; проверьте адрес в PATRICOVA / SNCZI.</span>`;
    return;
  }
  if (l.kind === 'noise') {
    legend.innerHTML = `<span class="lg-title">Шум · END, 4-я фаза, 2022 <a href="${SRC.noise}" target="_blank" rel="noopener" title="Источник">↗</a></span>
      <span class="lg-life">
        ${NOISE_BUCKETS.map(x => `<span><i style="background:${x.color}"></i>${x.label}</span>`).join('')}
      </span>
      <span style="display:block;margin-top:4px;color:var(--muted)">Доля квартир с Lden ≥65 дБ у фасада, 2022. Площадь и покрытие — в подсказке.</span>`;
    return;
  }
  if (l.kind === 'green') {
    const vals = BARRIOS.map(b => valueOf(b, l)).filter(v => typeof v === 'number');
    if (!vals.length) {
      legend.innerHTML = '<span class="lg-title">Зелень · Barriómetro, 2025</span><span>Нет данных</span>';
      return;
    }
    const min = Math.min(...vals), max = Math.max(...vals);
    const ramp = l.ramp || RAMP;
    legend.innerHTML = `<span class="lg-title">Зелень · Barriómetro, 2025 <a href="${SRC.barriometroMethod}" target="_blank" rel="noopener" title="Источник">↗</a></span>
      <div class="lg-scale"><span>${esc(l.fmt ? l.fmt(min) : n1(min))}</span>${ramp.map(c => `<i style="background:${c}"></i>`).join('')}<span>${esc(l.fmt ? l.fmt(max) : n1(max))}</span></div>
      <span style="display:block;margin-top:4px;color:var(--muted)">Сырой балл 0–10: парки, м² зелени на жителя и расстояние до парка >1 га (не площадь зелени на карте). В «Для жизни» используется процентиль этого балла, поэтому там число другое. Ниже 2/10 процентиля верхняя треть закрыта; у 4 баррио данных нет — штриховка.</span>`;
    return;
  }
  if (l.kind === 'cat') {
    const parties = [...new Set(BARRIOS.map(b => b[l.prop]).filter(Boolean))];
    const missing = BARRIOS.some(b => !b[l.prop]);
    legend.innerHTML = `<span class="lg-title">${l.note}${l.source ? ` <a href="${l.source}" target="_blank" rel="noopener" title="Источник">↗</a>` : ''}</span>
      <span class="lg-parties">${parties.map(p => `<span><i style="background:${PARTY[p] || '#9aa3ad'}"></i>${esc(p)}</span>`).join('')}</span>
      ${missing ? '<span style="display:block;margin-top:4px">Заштриховано — нет данных</span>' : ''}`;
    return;
  }
  const vals = BARRIOS.map(b => valueOf(b, l)).filter(v => typeof v === 'number');
  const min = Math.min(...vals), max = Math.max(...vals);
  const missing = BARRIOS.some(b => typeof valueOf(b, l) !== 'number');
  const ramp = l.ramp || (l.reverse ? [...RAMP].reverse() : RAMP);
  legend.innerHTML = `<span class="lg-title">${l.note}${l.series ? ` · ${l.series[yearIndex].year}` : ''}${l.source ? ` <a href="${l.source}" ${l.source.startsWith('#') ? '' : 'target="_blank" rel="noopener"'} title="Источник">↗</a>` : ''}</span>
    <div class="lg-scale"><span>${esc(l.fmt ? l.fmt(min) : n1(min))}</span>
    ${ramp.map(c => `<i style="background:${c}"></i>`).join('')}
    <span>${esc(l.fmt ? l.fmt(max) : n1(max))}</span></div>
    ${missing ? `<span>${esc(l.missingNote || 'Заштриховано — нет официальных данных')}</span>` : ''}`;
}

function updateLegend() {
  drawLegend();
  if (!parksOn || !parksReady) return;
  const line = document.createElement('span');
  line.className = 'lg-parks';
  line.innerHTML = '<i></i><span>Парки OSM — парки, сады, газоны, лес</span> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" title="© OpenStreetMap contributors, ODbL">© OSM</a>';
  legend.appendChild(line);
}

/* ---------------- paint ---------------- */
function paint() {
  const l = currentLayer();
  svg.setAttribute('data-layer', layerKey);
  if (l.kind !== 'life') BARRIOS.forEach(b => b._el.classList.remove('is-unstable'));
  if (l.kind === 'plan') {
    activeScale = null;
    BARRIOS.forEach(b => { b._el.setAttribute('fill', DIST_COLOR[b.d] || '#f1e4cf'); });
  } else if (l.kind === 'life') {
    activeScale = null;
    BARRIOS.forEach(b => {
      b._el.setAttribute('fill', b.life_cat === 'na' ? 'url(#hatch)' : lifeCat(b).color);
      b._el.classList.toggle('is-unstable', !!b._lifeUnstable);
    });
  } else if (l.kind === 'flood') {
    activeScale = null;
    BARRIOS.forEach(b => { b._el.setAttribute('fill', floodColor(b.flood_p100)); });
  } else if (l.kind === 'noise') {
    activeScale = null;
    BARRIOS.forEach(b => { b._el.setAttribute('fill', noiseColor(b.noise_dw65)); });
  } else if (l.kind === 'cat') {
    activeScale = null;
    BARRIOS.forEach(b => {
      const v = b[l.prop];
      b._el.setAttribute('fill', v ? (PARTY[v] || '#9aa3ad') : 'url(#hatch)');
    });
  } else {
    const vals = BARRIOS.map(b => valueOf(b, l));
    activeScale = buildScale(vals, l.ramp || (l.reverse ? [...RAMP].reverse() : RAMP));
    BARRIOS.forEach(b => b._el.setAttribute('fill', activeScale.color(valueOf(b, l))));
  }
  updateLegend();
  updateYearBar();
  applyLifeFilter();
  renderLifeFilter();
  if (selectedId) renderPanel();
  else renderDefaultPanel();
}

/* ---------------- tooltip ---------------- */
const tip = $('#map-tooltip');
let tipId = null;
const showTip = (e, b) => {
  const l = currentLayer();
  const v = valueOf(b);
  let valueHtml = '';
  if (l.kind === 'plan') {
    valueHtml = `<div class="tt-value">${n0(b.pop2025_off)} жителей</div>`;
  } else if (l.kind === 'life') {
    const cat = lifeCat(b);
    const budget = !!lifeProfileData().rentOrder;
    valueHtml = `<div class="tt-value" style="color:${cat.color}">${cat.label}${b.life_score != null ? ' · ' + n2(b.life_score) + '/10 · ' + b.life_rank + '/83' : ''}</div>
      <div class="tt-note">${b.life_cat === 'na' ? 'нет полного набора данных' : `${budget ? 'цвет как в «Балансе», порядок — по цене' : (lifeCustom ? 'набор «Свой»' : `профиль «${lifeProfileLabel()}»`)} · место ${b.life_rank} из 83${b._lifeUnstable ? ' · цвет на границе' : ''} · безопасность — опрос по округу`}</div>`;
  } else if (l.kind === 'safety') {
    valueHtml = `<div class="tt-value">${n2(b.safety_rating)}/10</div>
      <div class="tt-note">неуверенно ночью ${pct(b.safety_night)} · жертвы ${pct(b.safety_victim)}</div>
      <div class="tt-note">опрос мэрии 2024 · значение округа</div>`;
  } else if (l.kind === 'vuln') {
    valueHtml = b.vuln_econ == null
      ? `<div class="tt-value">нет данных</div><div class="tt-note">округа 17–19 не входят в набор 2021</div>`
      : `<div class="tt-value">${n2(b.vuln_econ)} · ${esc(vulnCatRu(b.vuln_econ_cat))}</div>
         <div class="tt-note">соц.-экон. индекс мэрии, 2021 · выше = лучше</div>`;
  } else if (l.kind === 'flood') {
    valueHtml = `<div class="tt-value">T100+: ${n1(b.flood_p100)} % площади</div>
      <div class="tt-note">глубина >0,8 м: ${n1(b.flood_deep)} %</div>
      <div class="tt-note">основная зона: ${esc(b.flood_dominant ? floodLevelLabel(b.flood_dominant) : 'нет зоны')}</div>
      ${b.flood_max ? `<div class="tt-note">локально: ${esc(floodLevelLabel(b.flood_max))}</div>` : ''}`;
  } else if (l.kind === 'noise') {
    valueHtml = `<div class="tt-value">≥65 дБ днём: ${n1(b.noise_dw65)} % квартир</div>
      <div class="tt-note">≥55 дБ ночью: ${n1(b.noise_dwn55)} % квартир</div>
      <div class="tt-note">по площади: ${n1(b.noise_lden65)} % / ${n1(b.noise_ln55)} %, покрытие ${n1(b.noise_cov)} %${b.noise_cov < 90 ? ' (частичное)' : ''}</div>`;
  } else if (l.kind === 'green') {
    if (v == null) {
      valueHtml = `<div class="tt-value">нет данных</div>
        <div class="tt-note">Barriómetro не публикует зелень для этого баррио</div>`;
    } else {
      const pctGreen = b.life_parts && typeof b.life_parts.green === 'number' ? b.life_parts.green : null;
      valueHtml = `<div class="tt-value">${n1(v)}/10</div>
        <div class="tt-note">в рейтинге «Для жизни»: ${pctGreen == null ? '—' : n1(pctGreen) + '/10'} (процентиль)</div>
        ${b.life_green_gate ? '<div class="tt-note">ниже порога 2/10 — верхняя треть закрыта</div>' : ''}`;
    }
  } else if (l.kind === 'cat') {
    valueHtml = `<div class="tt-value">${esc(v || '—')}${v ? ' · 2023' : ''}</div>`;
  } else {
    const yLabel = l.series ? l.series[yearIndex].year : l.year;
    valueHtml = `<div class="tt-value">${esc(l.fmt ? l.fmt(v) : n1(v))}</div>
      <div class="tt-note">${esc(yLabel)}</div>`;
  }
  tip.innerHTML = `<b>${esc(b.n)}</b><small>${esc(b.districtName)} · баррио ${b.num}</small>${valueHtml}`;
  tip.hidden = false;
  const rect = $('#map-canvas').getBoundingClientRect();
  let x = e.clientX - rect.left, y = e.clientY - rect.top;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  if (x + tw + 26 > rect.width) x = x - tw - 24;
  if (y + th + 26 > rect.height) y = y - th - 24;
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
};
const hideTip = () => { tip.hidden = true; tipId = null; };

svg.addEventListener('mousemove', e => {
  const p = e.target.closest?.('.barrio-path');
  if (!p || e.buttons) { hideTip(); return; }
  const b = BY_ID.get(p.dataset.id);
  if (!b) return;
  showTip(e, b);
});
svg.addEventListener('mouseleave', hideTip);

/* ---------------- selection ---------------- */
const panel = $('#panel');
let backdrop = null;

function ensureBackdrop() {
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.className = 'panel-backdrop';
  backdrop.addEventListener('click', () => closePanel());
  document.body.appendChild(backdrop);
  return backdrop;
}
function openMobilePanel() {
  if (window.matchMedia('(max-width: 900px)').matches) {
    panel.classList.add('is-open');
    document.body.classList.add('sheet-open');
    ensureBackdrop().classList.add('is-open');
  }
}
function closePanel() {
  selectedId = null;
  panel.classList.remove('is-open');
  document.body.classList.remove('sheet-open');
  if (backdrop) backdrop.classList.remove('is-open');
  BARRIOS.forEach(b => b._el.classList.remove('is-selected'));
  $$('#barrio-tbody tr').forEach(tr => tr.classList.remove('is-selected'));
  renderDefaultPanel();
}
panel.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (a && window.matchMedia('(max-width: 900px)').matches) closePanel();
});

function selectBarrio(id, opts = {}) {
  const b = BY_ID.get(id);
  if (!b) return;
  hideTip();
  if (layerKey === 'life' && lifeFilter !== 'all' && b.life_cat !== lifeFilter) {
    lifeFilter = 'all';
    applyLifeFilter();
    renderLifeFilter();
    renderTable();
  }
  selectedId = id;
  lastLifePreviewId = id;
  BARRIOS.forEach(x => x._el.classList.toggle('is-selected', x.id === id));
  $$('#barrio-tbody tr').forEach(tr => tr.classList.toggle('is-selected', tr.dataset.id === id));
  renderPanel();
  if (opts.zoom) {
    const bb2 = b._bbox;
    const pad = Math.max(bb2.w, bb2.h) * 0.35 + 4;
    setView({ x: bb2.x - pad, y: bb2.y - pad, w: bb2.w + pad * 2, h: bb2.h + pad * 2 });
  }
  if (opts.scroll) {
    $('#map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  openMobilePanel();
}

/* ---------------- geometry interaction ---------------- */
let drag = null;
svg.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  drag = {
    x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: 0, id: e.pointerId,
    path: e.target.closest?.('.barrio-path')?.dataset.id || null
  };
  svg.setPointerCapture(e.pointerId);
  svg.classList.add('is-dragging');
});
svg.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
  if (drag.moved < 3) return;
  const r = svg.getBoundingClientRect();
  const s = Math.min(r.width / view.w, r.height / view.h);
  setView({ x: drag.vx - dx / s, y: drag.vy - dy / s, w: view.w, h: view.h });
});
const endDrag = e => {
  if (!drag) return;
  const moved = drag.moved;
  const pathId = drag.path;
  drag = null;
  svg.classList.remove('is-dragging');
  if (e && moved < 4) {
    if (pathId) selectBarrio(pathId);
    else closePanel();
  }
};
svg.addEventListener('pointerup', endDrag);
svg.addEventListener('pointercancel', () => { drag = null; svg.classList.remove('is-dragging'); });
svg.addEventListener('wheel', e => {
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  zoomAt(e.deltaY > 0 ? 1.16 : 0.86, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
svg.addEventListener('dblclick', e => {
  const r = svg.getBoundingClientRect();
  zoomAt(0.6, e.clientX - r.left, e.clientY - r.top);
});

/* ---------------- zoom buttons / views ---------------- */
$('#zoom-in').addEventListener('click', () => {
  const r = svg.getBoundingClientRect();
  zoomAt(0.8, r.width / 2, r.height / 2);
});
$('#zoom-out').addEventListener('click', () => {
  const r = svg.getBoundingClientRect();
  zoomAt(1.25, r.width / 2, r.height / 2);
});
$('#zoom-reset').addEventListener('click', () => {
  setView(coreBB);
  $$('[data-view]').forEach(x => x.classList.toggle('is-on', x.dataset.view === 'core'));
});
$$('[data-view]').forEach(btn => btn.addEventListener('click', () => {
  $$('[data-view]').forEach(x => x.classList.toggle('is-on', x === btn));
  setView(btn.dataset.view === 'all' ? FULL_VIEW : coreBB);
}));
$('#labels-toggle').addEventListener('click', e => {
  labelsOn = !labelsOn;
  e.currentTarget.setAttribute('aria-pressed', String(labelsOn));
  applyView();
});

const basemapBtn = $('#basemap-toggle');
if (basemapBtn) {
  basemapBtn.addEventListener('click', () => {
    basemapOn = !basemapOn;
    basemapBtn.setAttribute('aria-pressed', String(basemapOn));
    svg.classList.toggle('has-basemap', basemapOn);
    if (basemapOn) updateBasemap();
    else clearBasemap();
  });
}

const parksBtn = $('#parks-toggle');
if (parksBtn) {
  if (!parksReady) parksBtn.hidden = true;
  else parksBtn.addEventListener('click', () => {
    parksOn = !parksOn;
    parksBtn.setAttribute('aria-pressed', String(parksOn));
    svg.classList.toggle('has-parks', parksOn);
    gParks.style.display = parksOn ? '' : 'none';
    updateLegend();
  });
}

/* ---------------- year bar ---------------- */
const yearBar = $('#year-bar');
const yearRange = $('#year-range');
const yearLabel = $('#year-label');
const yearNote = $('#year-note');
const playBtn = $('#play-btn');
const playIcon = $('#play-icon');

function updateYearBar() {
  const l = currentLayer();
  if (!l.series) { yearBar.hidden = true; stopPlay(); return; }
  yearBar.hidden = false;
  yearRange.min = 0;
  yearRange.max = String(l.series.length - 1);
  yearRange.value = String(yearIndex);
  yearLabel.textContent = l.series[yearIndex].year;
  yearNote.textContent = l.seriesNote || l.note;
}
function stopPlay() {
  if (playTimer) { clearInterval(playTimer); playTimer = null; }
  if (playIcon) playIcon.textContent = '▶';
}
yearRange.addEventListener('input', () => {
  stopPlay();
  yearIndex = Number(yearRange.value);
  paint();
});
playBtn.addEventListener('click', () => {
  const l = currentLayer();
  if (!l.series) return;
  if (playTimer) { stopPlay(); return; }
  yearIndex = 0;
  paint();
  playIcon.textContent = '❚❚';
  playTimer = setInterval(() => {
    yearIndex += 1;
    if (yearIndex >= l.series.length) {
      yearIndex = l.series.length - 1;
      paint();
      stopPlay();
      playIcon.textContent = '↺';
      return;
    }
    paint();
  }, 850);
});

/* ---------------- layer chips ---------------- */
const chips = $('#layer-chips');
LAYER_ORDER.forEach(key => {
  const l = LAYERS[key];
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip' + (key === 'life' ? ' chip-life' : '');
  b.dataset.layer = key;
  b.setAttribute('aria-pressed', String(key === layerKey));
  b.innerHTML = `<span class="dot"></span>${l.label}`;
  b.addEventListener('click', () => {
    stopPlay();
    layerKey = key;
    yearIndex = LAYERS[key].series ? LAYERS[key].series.length - 1 : 0;
    if (key === 'life') lifeFilter = 'all';
    if (key !== 'life' && weightsOpen) closeWeights();
    $$('.chip', chips).forEach(c => c.setAttribute('aria-pressed', String(c.dataset.layer === key)));
    paint();
    renderTable();
  });
  chips.appendChild(b);
});

/* ---------------- panel ---------------- */
const metric = (label, value, year, href, cls = '') => `
  <div class="metric ${cls}">
    <span class="metric-label">${label}${year ? `<span class="year">${year}</span>` : ''}</span>
    <span class="metric-value">${value}</span>
    ${href ? `<a class="src" href="${href}" ${href.startsWith('#') ? '' : 'target="_blank" rel="noopener"'} title="Источник: открыть">↗</a>` : '<span></span>'}
  </div>`;

const barList = items => `<div class="bar-list">${items.map(([name, val, color, label]) => `
  <div class="bar-item"><span>${esc(name)}</span><span class="track"><i style="width:${Math.max(1, Math.min(100, val))}%;background:${color}"></i></span><b>${label ?? n1(val) + ' %'}</b></div>
`).join('')}</div>`;

const sparkline = (pairs, color = '#b8452a', unit = '€') => {
  const vals = pairs.map(p => p[1]).filter(v => typeof v === 'number');
  if (vals.length < 2) return '';
  const min = Math.min(...vals), max = Math.max(...vals);
  const W = 260, H = 54, P = 4;
  const x = i => P + i * (W - P * 2) / (pairs.length - 1);
  const y = v => H - P - (v - min) / (max - min || 1) * (H - P * 2);
  const pts = pairs.map((p, i) => typeof p[1] === 'number' ? `${x(i).toFixed(1)},${y(p[1]).toFixed(1)}` : null).filter(Boolean);
  const area = `M${x(0).toFixed(1)},${H - P}L${pts.join('L')}L${x(pairs.length - 1).toFixed(1)},${H - P}Z`;
  return `<div class="spark">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <path d="${area}" fill="${color}" opacity=".10"></path>
      <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></polyline>
      <circle cx="${x(pairs.length - 1).toFixed(1)}" cy="${y(pairs[pairs.length - 1][1]).toFixed(1)}" r="2.8" fill="${color}"></circle>
    </svg>
    <div class="spark-labels"><span>${pairs[0][0]} · ${esc(unit === '€' ? euro(pairs[0][1]) : n1(pairs[0][1]) + ' ' + unit)}</span>
    <span>${pairs[pairs.length - 1][0]} · ${esc(unit === '€' ? euro(pairs[pairs.length - 1][1]) : n1(pairs[pairs.length - 1][1]) + ' ' + unit)}</span></div>
  </div>`;
};

function ageBar(b) {
  const a = b.age016 || 0, c = b.age1664 || 0, e = b.age65 || 0;
  const t = a + c + e || 1;
  return `<div class="age-bar" title="0–15 / 16–64 / 65+">
    <i style="width:${a / t * 100}%;background:#e7c08f"></i>
    <i style="width:${c / t * 100}%;background:#7fa7a3"></i>
    <i style="width:${e / t * 100}%;background:#b06a58"></i>
  </div>
  <div class="age-legend"><span>0–15: ${pct(a / t * 100)}</span><span>16–64: ${pct(c / t * 100)}</span><span>65+: ${pct(e / t * 100)}</span></div>`;
}

function webNoteFor(b) {
  const W = window.WEB_NOTES;
  if (!W) return null;
  return (W.barrios && W.barrios[b.id])
    || (W.districts && W.districts[b.d])
    || (W.generic && W.generic[b.life_cat])
    || null;
}

function webSection(b) {
  const W = window.WEB_NOTES;
  const n = webNoteFor(b);
  if (!n || !n.summary) return "";
  const srcs = (n.sources || []).map(k => W.sources && W.sources[k]).filter(Boolean);
  const isRed = b.life_cat === "red";
  const labels = isRed ? ["Минусы по отзывам", "Плюсы по отзывам"] : b.life_cat === "na" ? ["Плюсы", "Минусы"] : b.life_cat === "green" ? ["Почему хорошо", "Что не идеально"] : ["Плюсы", "Минусы"];
  const first = isRed ? (n.minus || []) : (n.plus || []);
  const second = isRed ? (n.plus || []) : (n.minus || []);
  const list = arr => `<ul>${arr.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  return `<div class="panel-section web-section">
    <h3>В интернете</h3>
    <p class="web-summary">${esc(n.summary)}</p>
    ${(first.length || second.length) ? `<div class="web-plusminus">
      ${first.length ? `<div class="web-col ${isRed ? "is-neg" : "is-pos"}"><b>${labels[0]}</b>${list(first)}</div>` : ""}
      ${second.length ? `<div class="web-col ${isRed ? "is-pos" : "is-neg"}"><b>${labels[1]}</b>${list(second)}</div>` : ""}
    </div>` : ""}
    <p class="web-src">Субъективные обзоры и обсуждения, не официальная статистика.${srcs.length ? " Источники: " + srcs.map(s => `<a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(" · ") : ""}</p>
  </div>`;
}

function renderDefaultPanel() {
  const prevId = panel.dataset.barrioId || '';
  const prevScroll = panel.scrollTop;
  const l = currentLayer();
  const withVal = BARRIOS.filter(b => {
    if (l.kind === 'cat') return !!b[l.prop];
    if (l.kind === 'plan') return typeof b.pop2025_off === 'number';
    return typeof valueOf(b, l) === 'number';
  });
  const sorted = [...withVal].sort((a, b) => {
    if (l.kind === 'plan') return (b.pop2025_off || 0) - (a.pop2025_off || 0);
    if (l.kind === 'cat') return String(a[l.prop]).localeCompare(String(b[l.prop]));
    return valueOf(b, l) - valueOf(a, l);
  });
  const top = sorted.slice(0, 5);
  const bottom = sorted.slice(-5).reverse();
  const fmt = b => {
    if (l.kind === 'plan') return n0(b.pop2025_off) + ' чел.';
    if (l.kind === 'cat') return b[l.prop];
    if (l.kind === 'vuln') return b.vuln_econ == null ? '—' : n2(b.vuln_econ) + ' · ' + vulnCatRu(b.vuln_econ_cat);
    return l.fmt ? l.fmt(valueOf(b, l)) : n1(valueOf(b, l));
  };
  let rankHtml;
  if (l.kind === 'cat') {
    const counts = {};
    BARRIOS.forEach(b => { const v = b[l.prop]; if (v) counts[v] = (counts[v] || 0) + 1; });
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const withVote = BARRIOS.filter(b => b[l.prop]).length;
    rankHtml = `<div class="panel-rank">
      <h3>Сколько баррио выиграла партия</h3>
      ${barList(entries.map(([p, c]) => [p, c / BARRIOS.length * 100, PARTY[p] || '#9aa3ad', c]))}
      <p class="panel-foot">Из ${withVote} баррио с данными (всего ${BARRIOS.length}). Проценты на карте — доля голосов за победившую партию в июле 2023.</p>
    </div>`;
  } else {
    const topLabel = l.kind === 'plan' ? 'Самые населённые' : l.kind === 'life' ? 'Выше всего в рейтинге' : l.kind === 'flood' ? 'Наибольшая доля T100+' : l.kind === 'noise' ? 'Самая большая доля квартир ≥65 дБ' : 'Выше всего по слою';
    const bottomLabel = l.kind === 'plan' ? 'Меньше всего жителей' : l.kind === 'life' ? 'Ниже всего в рейтинге' : l.kind === 'flood' ? 'Наименьшая доля T100+' : l.kind === 'noise' ? 'Самая малая доля квартир ≥65 дБ' : 'Ниже всего по слою';
    rankHtml = `<div class="panel-rank">
        <h3>${topLabel}</h3>
        ${top.map((b, i) => `<div class="rank-row"><span class="rk">${i + 1}</span><button type="button" data-jump="${b.id}">${esc(b.n)}</button><span class="rv">${esc(fmt(b))}</span></div>`).join('')}
      </div>
      <div class="panel-rank">
        <h3>${bottomLabel}</h3>
        ${bottom.map((b, i) => `<div class="rank-row"><span class="rk">${i + 1}</span><button type="button" data-jump="${b.id}">${esc(b.n)}</button><span class="rv">${esc(fmt(b))}</span></div>`).join('')}
      </div>`;
  }
  let lifeSummary = '';
  if (l.kind === 'life') {
    const c = lifeCounts();
    lifeSummary = `<div class="life-summary">
        ${['green', 'amber', 'red'].map(k => `<div class="life-summary-item life-${k}"><i></i><span>${LIFE[k].short}</span><b>${c[k]}</b></div>`).join('')}
      </div>
      <p class="metric-note">${lifeCustom ? 'Набор «Свой»' : `Профиль «${esc(lifeProfileLabel())}»`}. Цвет — место в рейтинге (терцили), не абсолютная оценка. Безопасность — опрос мэрии по округу, не статистика преступлений. <a href="#life-method">Как считается</a> · <a href="#life-why">Почему такие цвета</a>.</p>`;
  }
  panel.innerHTML = `
    <div class="panel-empty">
      <div class="panel-kicker">Сводка · ${esc(l.label)}</div>
      <h2>Валенсия</h2>
      <p>19 округов, 87 баррио. Нажмите на любую зону на карте или строку в списке ниже — откроется карточка с полными данными и ссылками на источники.</p>
      <div class="panel-quick">
        <div><span>Население города</span><b>${n0(CITY.pop2026)}</b></div>
        <div><span>Рынок аренды</span><b>${n1(CITY.rentMarketM2)} €/м²</b></div>
        <div><span>Доход на человека</span><b>${euro(CITY.income2024)}</b></div>
        <div><span>Преступность, I пол. 2026</span><b>${n0(CRIME.total2026)}</b></div>
      </div>
      ${lifeSummary}
      ${rankHtml}
      <p class="panel-foot">Слой: ${esc(l.note)} ${l.source ? `<a href="${l.source}" ${l.source.startsWith('#') ? '' : 'target="_blank" rel="noopener"'}>Источник</a>.` : ''}</p>
    </div>`;
  $$('[data-jump]', panel).forEach(btn => btn.addEventListener('click', () => selectBarrio(btn.dataset.jump, { zoom: true })));
  panel.dataset.barrioId = '';
  panel.scrollTop = prevId === '' ? prevScroll : 0;
}

function renderPanel() {
  const b = BY_ID.get(selectedId);
  if (!b) { renderDefaultPanel(); return; }
  const prevId = panel.dataset.barrioId || '';
  const prevScroll = panel.scrollTop;
  const d = DIST_BY_ID.get(b.d);
  const v2023 = (b.det?.votos || []).find(v => v.e === '23') || (b.det?.votos || [])[0];
  const parties = v2023 ? Object.entries(v2023.pct).sort((a, b) => b[1] - a[1]).slice(0, 5) : [];
  const rentSeries = [];
  for (let y = 2011; y <= 2024; y++) {
    const v = b['a' + String(y).slice(-2)];
    if (typeof v === 'number') rentSeries.push([y, v]);
  }
  const ing = b.det?.ing || [];
  const scholarships = ing.length >= 4 ? (ing[2] || 0) + (ing[3] || 0) : null;
  const totalRest = (b.det?.cont ? Object.values(b.det.cont).reduce((a, c) => a + c, 0) : 0);
  const photo = b.photo
    ? `<figure class="panel-photo"><img src="${b.photo}" alt="${esc(b.n)}" loading="lazy">
        <figcaption>Фото: <a href="${b.fotoP || '#'}" target="_blank" rel="noopener">${esc(b.fotoA || 'Wikimedia Commons')}</a>${b.fotoL ? ' · ' + esc(b.fotoL) : ''}</figcaption></figure>`
    : `<div class="panel-photo" style="display:grid;place-items:center;background:linear-gradient(135deg,#f1e4cf,#dfe9dc)"><span style="font-family:var(--font-serif);font-size:56px;color:#8a7f6d">${b.num}</span></div>`;

  panel.innerHTML = `
    <button type="button" class="panel-close" aria-label="Закрыть карточку">×</button>
    ${photo}
    <div class="panel-head">
      <div class="panel-kicker">Баррио ${b.num} · ${esc(d?.n || '')}${DIST_RU[b.d] ? ' · ' + esc(DIST_RU[b.d]) : ''}</div>
      <h2>${esc(b.n)}</h2>
      ${b.al && b.al !== b.n ? `<div class="alt">также ${esc(b.al)}</div>` : ''}
    </div>
    <div class="panel-big">
      <div><span>Население</span><b>${n0(b.pop2025_off)}</b><small>01.01.2025</small></div>
      <div><span>Рынок, €/мес.</span><b>${n0(b.market_rent_2026)}</b><small>оценка · III кв. 2026</small></div>
      <div><span>Доход</span><b>${euro(b.renta)}</b><small>на человека · 2024</small></div>
      <div><span>Безработные</span><b>${n0(b.unemp2026)}</b><small>реестр · сент. 2026</small></div>
    </div>

    ${b.life_cat && b.life_cat !== 'na' ? `<div class="life-banner life-${b.life_cat}">
      <span class="lb-dot"></span>
      <div class="lb-text"><span class="lb-kicker">Для жизни · ${esc(lifeProfileLabel())} · место ${b.life_rank} из 83</span><b>${LIFE[b.life_cat].label}${b._lifeUnstable ? ' <span class="lb-flag">цвет на границе</span>' : ''}</b></div>
      <span class="lb-score">${n2(b.life_score)}<small>/10</small></span>
    </div>` : `<div class="life-banner life-na">
      <span class="lb-dot"></span>
      <div class="lb-text"><span class="lb-kicker">Для жизни</span><b>Нет полного набора данных</b></div>
    </div>`}

    <div class="panel-section">
      <h3>Для жизни</h3>
      ${metric('Итоговый балл', b.life_score != null ? n2(b.life_score) + '/10' : '—', '2024–2026', '#life-method', 'is-total')}
      ${b.life_rank != null ? metric('Место в рейтинге', `${b.life_rank} из 83`, lifeCustom ? 'свой набор' : `профиль «${lifeProfileLabel()}»`, '#life-method') : ''}
      ${b.life_parts ? barList([
        ['Безопасность (опрос, округ)', b.life_parts.safe * 10, '#2f7d4f', n1(b.life_parts.safe)],
        ['Доход, занятость, уязвимость', b.life_parts.socio * 10, '#7fa7a3', n1(b.life_parts.socio)],
        ['Сервисы (транспорт и услуги)', b.life_parts.serv * 10, '#7b6a9a', n1(b.life_parts.serv)],
        ['Зелень (парки)', b.life_parts.green * 10, '#6f8f3f', n1(b.life_parts.green)],
        ['Тишина', b.life_parts.quiet * 10, '#8a8f96', n1(b.life_parts.quiet)],
        ['Цена аренды — не влияет на цвет', b.life_parts.rent * 10, '#b9ae9d', n1(b.life_parts.rent)]
      ]) : '<p class="metric-note">Для этого баррио нет полного набора данных для расчёта.</p>'}
      ${b.life_quiet_parts ? `<p class="metric-note">Тишина: шум у жилья ${n1(b.life_quiet_parts.noise)}/10 + мало баров ${n1(b.life_quiet_parts.bars)}/10, поровну.</p>` : ''}
      <p class="metric-note">${lifeCustom ? 'Набор «Свой»' : `Профиль «${esc(lifeProfileLabel())}»`}: ${lifeWeightsLine()}. Компоненты — процентили 0–10 среди 83 баррио; у 13 баррио без индекса уязвимости socio — среднее трёх показателей. Цвет — место в рейтинге (терцили), не абсолютная оценка. Безопасность — опрос мэрии по округу, не статистика преступлений; цена аренды в балл не входит и на цвет не влияет.${b.life_penalty ? ' −2 балла: почти нет повседневных сервисов (сервисы < 2/10, зелень не учитывается).' : ''}${b.life_gate ? ' Высокая соц.-экон. уязвимость по данным мэрии (2021): не может быть в верхней трети.' : ''}${b.life_green_gate ? ` Зелень ниже ${LIFE_GREEN_GATE}/10 (процентиль): не может быть в верхней трети.` : ''}${b._lifeUnstable ? ' Цвет на границе: при сдвиге весов на ±5 п.п. меняется.' : ''} <a href="#life-method">Методика</a> · <a href="#life-why">Почему такие цвета</a>.</p>
    </div>

    <div class="panel-section">
      <h3>Безопасность и уязвимость</h3>
      ${metric('Оценка безопасности своего баррио', n2(b.safety_rating) + '/10', '2024 · опрос, округ', SRC.barometro, 'is-total')}
      ${metric('Неуверенно ночью', pct(b.safety_night), '2024 · округ', SRC.barometro)}
      ${metric('Жертвы кражи/ограбления за 6 мес.', pct(b.safety_victim), '2024 · округ', SRC.barometro)}
      ${metric('Частота краж (0–10)', n2(b.safety_robfreq), '2024 · округ', SRC.barometro)}
      ${metric('Частота наркотиков (0–10)', n2(b.safety_drugfreq), '2024 · округ', SRC.barometro)}
      <p class="metric-note">Опрос мэрии 2024 · значение округа: у всех баррио округа одинаково. Город: ${n2(CITY.safetyCity?.rating)}/10, неуверенно ночью ${pct(CITY.safetyCity?.night)}, жертвы ${pct(CITY.safetyCity?.victim)}. Это восприятие жителей, а не статистика краж. <a href="#safety-method">Источник и оговорки</a>.</p>
      ${metric('Соц.-экон. уязвимость (мэрия, 2021)', b.vuln_econ == null ? 'нет данных (округа 17–19)' : `${esc(vulnCatRu(b.vuln_econ_cat))} · индекс ${n2(b.vuln_econ)}`, '2021 · баррио', SRC.vulnerability, 'is-total')}
      <p class="metric-note">Официальный индекс социально-экономической уязвимости мэрии (2021): выше = лучше, в балл идёт только он (не глобальный ярлык и не оснащённость). Это не статистика преступлений. Полицейской статистики по баррио нет; слой «Безопасность» показывает опрос, слой «Уязвимость» — этот индекс.</p>
    </div>

    ${webSection(b)}

    <div class="panel-section">
      <h3>Аренда</h3>
      ${metric('Рыночная цена предложения', n1(b.market_m2_2026 ? b.market_m2_2026 : null) + ' €/м²', 'III кв. 2026', SRC.brains, 'is-total')}
      ${metric('Оценка месячной аренды', euro(b.market_rent_2026), 'III кв. 2026', SRC.brains)}
      ${metric('Официальная цена по договорам', b.m2 ? n1(b.m2) + ' €/м²' : '—', '2024', SRC.serpavi)}
      ${metric('Медианный договор', euro(b.alq), '2024', SRC.serpavi)}
      ${metric('Половина договоров в диапазоне', b.det?.p25 && b.det?.p75 ? `${n0(b.det.p25)}–${n0(b.det.p75)} €` : '—', '2024', SRC.serpavi)}
      ${metric('Типичная площадь жилья', b.det?.sup ? n0(b.det.sup) + ' м²' : '—', '2024', SRC.serpavi)}
      ${metric('Доля дохода домохозяйства', b.effort_2026 != null ? n1(b.effort_2026) + ' %' : '—', 'оценка', SRC.ineIncome)}
      ${rentSeries.length > 1 ? sparkline(rentSeries, '#b8452a', '€') : ''}
      <p class="metric-note">Рыночная цифра — оценка: цена округа (Brains RE, III кв. 2026) × соотношение цен баррио и округа в договорах 2024. Официальная — медиана заявленных договоров (SERPAVI), поэтому ниже рыночной.${b.market_fallback ? ' Для этого баррио цена €/м² и месячная оценка взяты по округу.' : ''}</p>
    </div>

    <div class="panel-section">
      <h3>Люди</h3>
      ${metric('Население', n0(b.pop2025_off) + ' чел.', '2025', SRC.barriosXls, 'is-total')}
      ${metric('Мужчины / женщины', `${n0(b.men2025)} / ${n0(b.women2025)}`, '2025', SRC.barriosXls)}
      ${metric('Родились за границей', pct(b.foreign_born_pct), '2025', SRC.barriosXls)}
      ${metric('Иностранное гражданство', pct(b.foreign_nat_pct), '2025', SRC.barriosXls)}
      ${metric('Средний возраст', years(b.avg_age_2025), '2025 · расчёт', SRC.barriosXls)}
      ${metric('Плотность', n0(b.dens2025) + ' чел./км²', '2025', SRC.barriosXls)}
      ${metric('Средний размер домохозяйства', b.hh_size_2025 ? n1(b.hh_size_2025) + ' чел.' : '—', '2025', SRC.barriosXls)}
      ${b.age016 != null ? ageBar(b) : ''}
      ${b.det?.cont && Object.keys(b.det.cont).length ? `<div class="metric-note">Родились за границей по континентам, 2025 (доля от всех жителей):</div>${barList((() => {
        const entries = Object.entries(b.det.cont).filter(([, v]) => v > 0.04);
        const max = Math.max(...entries.map(([, v]) => v), 1);
        return entries.map(([k, v]) => [k, v / max * 100, k === 'Europa' ? '#7fa7a3' : k === 'América' ? '#d37947' : k === 'Asia' ? '#a97a24' : '#b06a58', pct(v)]);
      })())}` : ''}
    </div>

    <div class="panel-section">
      <h3>Доход и работа</h3>
      ${metric('Доход на человека', euro(b.renta), '2024', SRC.ineIncome, 'is-total')}
      ${metric('Доход домохозяйства', euro(b.det?.rh), '2024', SRC.ineIncome)}
      ${metric('Зарегистрированные безработные', n0(b.unemp2026) + ' чел.', 'сент. 2026', SRC.paroXls)}
      ${metric('Доля безработных среди 16–64', pct(b.unemp_share_2026), 'сент. 2026 · расчёт', SRC.paroXls)}
      ${metric('Уровень безработицы (перепись)', pct(b.paro), '2021', SRC.census)}
      ${metric('Высшее образование', pct(b.est), '2021', SRC.census)}
      ${ing.length >= 5 ? `<div class="metric-note">Источники дохода, 2024:</div>${barList([
        ['Зарплаты', ing[0] || 0, '#7fa7a3'],
        ['Пенсии', ing[1] || 0, '#d3a35f'],
        ['Пособия и помощь', scholarships || 0, '#b06a58'],
        ['Прочее', ing[4] || 0, '#9aa3ad']
      ])}` : ''}
      <p class="metric-note">«Доля безработных среди 16–64» — это не уровень безработицы: знаменатель — всё население 16–64, а не рабочая сила. Уровень безработицы 2021 года показан отдельно.</p>
    </div>

    <div class="panel-section">
      <h3>Голосование · июль 2023</h3>
      ${v2023 ? metric('Победившая партия', `${esc(parties[0]?.[0] || '—')} · ${pct(parties[0]?.[1])}`, '2023', SRC.electoral, 'is-total') : ''}
      ${v2023 ? metric('Явка', pct(v2023.part), '2023', SRC.electoral) : ''}
      ${parties.length ? barList(parties.map(([p, v]) => [p, v, PARTY[p] || '#9aa3ad'])) : ''}
      <p class="metric-note">29 ноября 2026 проходят новые всеобщие выборы; их результаты на момент сборки не опубликованы. Показаны последние подсчитанные выборы.</p>
    </div>

    <div class="panel-section">
      <h3>Безопасность</h3>
      ${metric('Преступления в городе, I пол. 2026', n0(CRIME.total2026), 'янв.–июнь 2026', SRC.interiorPdf, 'is-total')}
      ${metric('На 1 000 жителей', n1(CRIME.rateH1_2026), 'за полгода', SRC.interiorPdf)}
      ${metric('Изменение к I пол. 2025', signedPct(CRIME.change), '2026', SRC.interiorPdf)}
      <div class="panel-callout"><b>Официальных данных по баррио нет.</b> МВД публикует преступность по муниципалитету Валенсии. Это городской показатель; он одинаков для всех баррио и не характеризует конкретный район. Поэтому в «Для жизни» и на карте — опрос безопасности мэрии 2024 по округу и индекс уязвимости 2021, а не статистика краж. <a href="#safety-method">Методика</a>.</div>
    </div>

    <div class="panel-section">
      <h3>Оценка баррио</h3>
      ${metric('Индекс Barriómetro', b.tranq ? n1(b.tranq) + '/10' : '—', '2025', SRC.barriometroMethod)}
      ${metric('Общая оценка', b.nota ? n1(b.nota) + '/10' : '—', '2025', SRC.barriometroMethod)}
      ${b.det?.notas ? barList(Object.entries(b.det.notas).filter(([, v]) => typeof v === 'number').map(([k, v]) => [{
        renta: 'Доход', empleo: 'Занятость', transporte: 'Транспорт', servicios: 'Сервисы',
        verde: 'Зелень', seguridad: 'Безопасность', tranquilidad: 'Тишина', precio: 'Цена'
      }[k] || k, v * 10, '#7fa7a3', n1(v)])) : ''}
      <p class="metric-note">Индекс Barriómetro — сводный индекс 0–10 из дохода, безработицы, доли пособий и числа баров на км². <b>Он не измеряет преступность</b> и не является рейтингом опасности.</p>
    </div>

    <div class="panel-section">
      <h3>Риск затопления</h3>
      ${metric('Доля площади в зоне T100+', pct(b.flood_p100), 'PATRICOVA', SRC.patricova, 'is-total')}
      ${metric('В зоне с глубиной >0,8 м (любой T)', pct(b.flood_deep), 'PATRICOVA', SRC.patricova)}
      ${metric('В любой зоне до T500', pct(b.flood_p500), 'PATRICOVA', SRC.patricova)}
      ${metric('Основная зона', b.flood_dominant ? floodLevelLabel(b.flood_dominant) : '—', 'по площади', SRC.patricova)}
      ${metric('Локально самый высокий класс', b.flood_max ? floodLevelLabel(b.flood_max) : '—', 'наименьший T', SRC.patricova)}
      <p class="metric-note">Модельная опасность PATRICOVA, не наблюдавшаяся DANA 2024. Доля считается по площади баррио, включая парки, поля и воду, а не по домам. Проверить адрес: <a href="${SRC.patricova}" target="_blank" rel="noopener">PATRICOVA</a> / <a href="${SRC.snczi}" target="_blank" rel="noopener">SNCZI</a>.${b.flood_n < 100 ? ' Малая площадь, оценка грубая.' : ''}</p>
    </div>

    <div class="panel-section">
      <h3>Шум</h3>
      ${metric('Шум днём ≥65 дБ', pct(b.noise_dw65), '2022 · Lden', SRC.noise, 'is-total')}
      ${metric('Шум ночью ≥55 дБ', pct(b.noise_dwn55), '2022 · Ln', SRC.noise)}
      <p class="metric-note">Доля квартир, а не жителей; уровень <b>на фасаде, не в квартире</b> — окна во двор тише. По площади: ${n1(b.noise_lden65)} % ≥65 дБ Lden и ${n1(b.noise_ln55)} % ≥55 дБ Ln, покрытие ${n1(b.noise_cov)} %${b.noise_cov < 90 ? ' — частичное' : ''}. Официальные контуры END/MER: SICA / MITECO, 4-я фаза.${b.noise_cov < 90 ? ' <b>Покрытие ниже 90 %.</b>' : ''}</p>
    </div>

    <div class="panel-links">
      ${b.p ? `<a href="https://www.barriometro.com${b.p}" target="_blank" rel="noopener">Исходная карточка Barriómetro</a>` : ''}
      <a href="${SRC.barriosXls}" target="_blank" rel="noopener">Падрон 2025</a>
      <a href="${SRC.paroXls}" target="_blank" rel="noopener">Безработица 2026</a>
      <a href="${SRC.brains}" target="_blank" rel="noopener">Рынок аренды 2026</a>
      <a href="${SRC.barometro}" target="_blank" rel="noopener">Безопасность 2024</a>
      <a href="${SRC.vulnerability}" target="_blank" rel="noopener">Уязвимость 2021</a>
      <a href="${SRC.interiorPdf}" target="_blank" rel="noopener">Преступность 2026</a>
    </div>
    <p class="panel-foot">Данные: INE, MIVAU/SERPAVI, Brains RE, LABORA, Ministerio del Interior, Ajuntament de València, OpenStreetMap. Оценки помечены словом «оценка».</p>`;

  $('.panel-close', panel).addEventListener('click', closePanel);
  panel.dataset.barrioId = b.id;
  panel.scrollTop = prevId === b.id ? prevScroll : 0;
}

/* ---------------- search ---------------- */
const searchInput = $('#search');
const searchResults = $('#search-results');
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let searchItems = [];
let searchIndex = -1;

function buildSearchIndex() {
  searchItems = BARRIOS.map(b => ({
    id: b.id,
    name: b.n,
    alt: b.al || '',
    district: b.districtName,
    text: norm(`${b.n} ${b.al || ''} ${b.districtName} ${DIST_RU[b.d] || ''}`)
  }));
}
buildSearchIndex();

function renderSearch() {
  const q = norm(searchInput.value.trim());
  if (!q) { searchResults.hidden = true; searchResults.innerHTML = ''; return; }
  const res = searchItems.filter(x => x.text.includes(q)).slice(0, 8);
  searchIndex = res.length ? 0 : -1;
  searchResults.innerHTML = res.length ? res.map((x, i) => `
    <li><button type="button" data-id="${x.id}" aria-selected="${i === 0}">
      <span>${esc(x.name)}${x.alt && x.alt !== x.name ? ` <small>(${esc(x.alt)})</small>` : ''}</span>
      <small>${esc(x.district)}</small>
    </button></li>`).join('') : '<li class="empty">Ничего не найдено</li>';
  searchResults.hidden = false;
  $$('button', searchResults).forEach(btn => btn.addEventListener('click', () => {
    selectBarrio(btn.dataset.id, { zoom: true });
    searchInput.value = '';
    searchResults.hidden = true;
  }));
}
searchInput.addEventListener('input', renderSearch);
searchInput.addEventListener('keydown', e => {
  const btns = $$('button', searchResults);
  if (!btns.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    searchIndex = (searchIndex + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
    btns.forEach((b, i) => b.setAttribute('aria-selected', String(i === searchIndex)));
  } else if (e.key === 'Enter' && btns[searchIndex]) {
    e.preventDefault();
    btns[searchIndex].click();
  } else if (e.key === 'Escape') {
    searchResults.hidden = true;
  }
});
document.addEventListener('click', e => {
  if (!e.target.closest('.search-box')) searchResults.hidden = true;
});

/* ---------------- hero stats ---------------- */
const popGrowth = (CITY.pop2026 / CITY.pop2025 - 1) * 100;
$('#hero-stats').innerHTML = `
  <article class="stat-card">
    <span class="stat-label">Население города</span>
    <span class="stat-value">${n0(CITY.pop2026)}</span>
    <span class="stat-sub">на 1 января 2026 · +${n1(popGrowth)} % к 2025</span>
    <span class="stat-src"><a href="${SRC.ayto}" target="_blank" rel="noopener">Ajuntament de València ↗</a></span>
  </article>
  <article class="stat-card is-accent">
    <span class="stat-label">Рыночная аренда</span>
    <span class="stat-value">${n1(CITY.rentMarketM2)} €/м²</span>
    <span class="stat-sub">III кв. 2026 · ${n0(CITY.rentMarketMonth)} €/мес. в среднем</span>
    <span class="stat-src"><a href="${SRC.brains}" target="_blank" rel="noopener">Brains RE, 05.11.2026 ↗</a></span>
  </article>
  <article class="stat-card">
    <span class="stat-label">Доход на человека</span>
    <span class="stat-value">${n0(CITY.income2024)} €</span>
    <span class="stat-sub">2024 · свежий разрез по баррио</span>
    <span class="stat-src"><a href="${SRC.ineIncome}" target="_blank" rel="noopener">INE, ADRH ↗</a></span>
  </article>
  <article class="stat-card">
    <span class="stat-label">Зарегистрированная безработица</span>
    <span class="stat-value">${n0(CITY.unempRegistered)}</span>
    <span class="stat-sub">сент. 2026 · 42 801 по 86 баррио + 233 no consta</span>
    <span class="stat-src"><a href="${SRC.ayto}" target="_blank" rel="noopener">LABORA / EPA ↗</a></span>
  </article>
  <article class="stat-card is-dark">
    <span class="stat-label">Преступность, I полугодие 2026</span>
    <span class="stat-value">${n0(CRIME.total2026)}</span>
    <span class="stat-sub">${n1(CRIME.rateH1_2026)} на 1 000 жителей · ${signedPct(CRIME.change)}</span>
    <span class="stat-src"><a href="${SRC.interiorPdf}" target="_blank" rel="noopener">Ministerio del Interior ↗</a></span>
  </article>`;

/* ---------------- crime section ---------------- */
const chgBadge = ch => {
  if (ch === null || ch === undefined || Number.isNaN(ch)) return '<span class="badge-flat">—</span>';
  const cls = ch > 0 ? 'badge-up' : ch < 0 ? 'badge-down' : 'badge-flat';
  return `<span class="${cls}">${signedPct(ch)}</span>`;
};
const crimeByKey = Object.fromEntries(CRIME.categories.map(c => [c.key, c]));
const theft = crimeByKey.theft;
const burglary = crimeByKey.burglary;
const burglaryHome = crimeByKey.burglary_home;
$('#crime-hero').innerHTML = `
  <div class="crime-stat"><span>Всего преступлений</span><b>${n0(CRIME.total2026)}</b><small>январь–июнь 2026 · ${chgBadge(CRIME.change)} к 2025</small></div>
  <div class="crime-stat"><span>На 1 000 жителей</span><b>${n1(CRIME.rateH1_2026)}</b><small>за полгода · ${n1(CRIME.rateAnnual2026)} в год в пересчёте</small></div>
  <div class="crime-stat"><span>Кражи (карманные и прочие)</span><b>${n0(theft.v2026)}</b><small>${signedPct(theft.ch)} · самая массовая категория</small></div>
  <div class="crime-stat"><span>Кражи со взломом</span><b>${n0(burglary.v2026)}</b><small>${signedPct(burglary.ch)} · из них ${n0(burglaryHome.v2026)} — из жилья</small></div>`;

const crimeBarsData = CRIME.categories
  .filter(c => c.level === 2 || c.level === 3)
  .filter(c => !/в том числе/.test(c.ru))
  .sort((a, b) => b.v2026 - a.v2026)
  .slice(0, 9);
const maxCrime = Math.max(...crimeBarsData.map(c => c.v2026));
$('#crime-bars').innerHTML = crimeBarsData.map(c => {
  const w = 5 + 95 * Math.log10(c.v2026 + 1) / Math.log10(maxCrime + 1);
  return `<div class="crime-bar"><span class="name">${esc(c.ru)}</span><span class="track"><i style="width:${w.toFixed(1)}%"></i></span><b>${n0(c.v2026)}</b></div>`;
}).join('') + '<p class="chart-source" style="margin-top:2px">Ширина полосы — логарифмическая шкала, иначе мелкие категории не видны.</p>';

$('#crime-table').innerHTML = `
  <thead><tr><th>Категория</th><th>2025</th><th>2026</th><th>Δ</th></tr></thead>
  <tbody>${CRIME.categories.map(c => `
    <tr class="${c.level === 0 ? 'is-total' : c.level === 3 ? 'is-sub' : ''}">
      <td>${esc(c.ru)}</td><td>${n0(c.v2025)}</td><td>${n0(c.v2026)}</td>
      <td class="chg ${c.ch > 0 ? 'up' : c.ch < 0 ? 'down' : 'flat'}">${c.ch === null || c.ch === undefined ? '—' : signedPct(c.ch)}</td>
    </tr>`).join('')}</tbody>`;

/* ---------------- big table ---------------- */
function lifeBadge(b) {
  if (b.life_cat === 'na' || b.life_score == null) {
    return `<span class="life-badge life-na" title="Нет полного набора данных"><i></i>—</span>`;
  }
  const cat = lifeCat(b);
  return `<span class="life-badge life-${b.life_cat}" title="${cat.label} · ${n2(b.life_score)}/10 · место ${b.life_rank} из 83${b._lifeUnstable ? ' · цвет на границе' : ''}"><i></i>${n2(b.life_score)}</span>`;
}

const COLS = [
  { key: 'num', label: '№', src: null, align: 'left', fmt: v => v, cls: 'no' },
  { key: 'n', label: 'Баррио', src: null, align: 'left', fmt: v => v },
  { key: 'districtName', label: 'Округ', src: null, align: 'left', fmt: v => v },
  { key: 'life_score', label: 'Для жизни', src: '#life-method', render: b => lifeBadge(b) },
  { key: 'verde', label: 'Зелень /10', src: SRC.barriometroMethod, get: b => b.det && b.det.notas ? b.det.notas.verde : null, fmt: v => n1(v) + '/10' },
  { key: 'safety_rating', label: 'Безопасность /10', src: '#safety-method', fmt: v => n2(v) + '/10' },
  { key: 'vuln_econ', label: 'Уязвимость', src: '#vuln-method', render: b => b.vuln_econ == null ? '—' : n2(b.vuln_econ) + ' · ' + vulnCatRu(b.vuln_econ_cat) },
  { key: 'flood_p100', label: 'Затопление T100, %', src: SRC.patricova, fmt: v => n1(v) + ' %' },
  { key: 'noise_dw65', label: 'Шум у жилья ≥65 дБ, %', src: SRC.noise, fmt: v => n1(v) + ' %' },
  { key: 'noise_dwn55', label: 'Шум у жилья ночью ≥55, %', src: SRC.noise, fmt: v => n1(v) + ' %' },
  { key: 'pop2025_off', label: 'Население 2025', src: SRC.barriosXls, fmt: n0 },
  { key: 'market_m2_2026', label: 'Рынок €/м² Q3 2026', src: SRC.brains, fmt: v => n1(v) + ' €', render: b => b.market_m2_2026 == null ? '—' : n1(b.market_m2_2026) + ' €' + (b.market_fallback ? '*' : '') },
  { key: 'm2', label: 'Офиц. €/м² 2024', src: SRC.serpavi, fmt: v => n1(v) + ' €' },
  { key: 'renta', label: 'Доход €/чел. 2024', src: SRC.ineIncome, fmt: euro },
  { key: 'unemp2026', label: 'Безработные сент. 2026', src: SRC.paroXls, fmt: n0 },
  { key: 'foreign_born_pct', label: 'Родились за границей 2025', src: SRC.barriosXls, fmt: pct },
  { key: 'avg_age_2025', label: 'Ср. возраст 2025', src: SRC.barriosXls, fmt: v => n1(v) },
  { key: 'dens2025', label: 'Плотность 2025', src: SRC.barriosXls, fmt: n0 }
];
let sortKey = 'num', sortDir = 1;
let tableFilter = '';

function renderTableHead() {
  $('#barrio-thead').innerHTML = `<tr>${COLS.map(c => `
    <th><button type="button" data-sort="${c.key}">${c.label}${sortKey === c.key ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}</button>${c.src ? `<a class="src" href="${c.src}" ${c.src.startsWith('#') ? '' : 'target="_blank" rel="noopener"'} title="Источник">↗</a>` : ''}</th>`).join('')}</tr>`;
  $$('#barrio-thead [data-sort]').forEach(btn => btn.addEventListener('click', () => {
    const k = btn.dataset.sort;
    if (sortKey === k) sortDir *= -1;
    else { sortKey = k; sortDir = k === 'n' || k === 'districtName' ? 1 : -1; }
    renderTable();
  }));
}
function tableRows() {
  const q = norm(tableFilter.trim());
  let rows = BARRIOS.filter(b => !q || norm(`${b.n} ${b.al || ''} ${b.districtName} ${DIST_RU[b.d] || ''}`).includes(q));
  if (layerKey === 'life' && !lifeFilterAll()) {
    rows = rows.filter(b => b.life_cat === lifeFilter);
  }
  const dir = sortDir;
  const sortCol = COLS.find(c => c.key === sortKey);
  const sortVal = sortCol && sortCol.get ? sortCol.get : b => b[sortKey];
  rows.sort((a, b) => {
    const x = sortVal(a), y = sortVal(b);
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return String(x).localeCompare(String(y), 'es') * dir;
  });
  return rows;
}
function renderTable() {
  const wrap = $('.table-wrap.big');
  const scrollLeft = wrap ? wrap.scrollLeft : 0;
  const scrollTop = wrap ? wrap.scrollTop : 0;
  renderTableHead();
  const rows = tableRows();
  $('#barrio-tbody').innerHTML = rows.map(b => `<tr data-id="${b.id}" class="${b.id === selectedId ? 'is-selected' : ''}">
    ${COLS.map(c => {
      if (c.render) return `<td class="${c.key === 'life_score' ? 'life-cell' : 'num'}">${c.render(b)}</td>`;
      const v = c.get ? c.get(b) : b[c.key];
      const txt = c.key === 'n' || c.key === 'districtName' ? esc(v) : (v === null || v === undefined || Number.isNaN(v) ? '—' : c.fmt(v));
      const cls = c.key === 'n' || c.key === 'districtName' ? '' : (c.key.includes('pct') ? 'pct-cell' : 'num');
      return `<td class="${cls}">${txt}</td>`;
    }).join('')}
  </tr>`).join('');
  $('#table-empty').hidden = rows.length > 0;
  $$('#barrio-tbody tr').forEach(tr => tr.addEventListener('click', () => selectBarrio(tr.dataset.id, { zoom: true, scroll: true })));
  if (wrap) {
    wrap.scrollLeft = scrollLeft;
    wrap.scrollTop = scrollTop;
  }
}

/* Live-обновление таблицы без пересборки 87 строк: меняется только колонка «Для жизни».
   Полная пересборка (порядок, фильтр) — на change слайдера и при смене профиля. */
const LIFE_CELL_INDEX = COLS.findIndex(c => c.key === 'life_score');
function updateTableLife() {
  const body = $('#barrio-tbody');
  if (!body) return;
  body.querySelectorAll('tr').forEach(tr => {
    const b = BY_ID.get(tr.dataset.id);
    if (!b) return;
    const cell = tr.children[LIFE_CELL_INDEX];
    if (cell) cell.innerHTML = lifeBadge(b);
    tr.classList.toggle('is-selected', b.id === selectedId);
  });
}
renderTable();
$('#table-search').addEventListener('input', e => { tableFilter = e.target.value; renderTable(); });

/* ---------------- CSV ---------------- */
$('#csv-btn').addEventListener('click', () => {
  const cols = [
    ['code', 'Код'], ['n', 'Баррио'], ['districtName', 'Округ'], ['num', 'Номер'],
    ['pop2025_off', 'Население 2025'], ['market_m2_2026', 'Рынок €/м² Q3 2026'],
    ['market_rent_2026', 'Рынок €/мес оценка'], ['m2', 'Офиц. €/м² 2024'], ['alq', 'Медианный договор 2024'],
    ['renta', 'Доход на человека 2024'], ['unemp2026', 'Безработные сент. 2026'],
    ['unemp_share_2026', 'Доля 16-64 %'], ['paro', 'Безработица 2021 %'],
    ['foreign_born_pct', 'Родившиеся за границей 2025 %'], ['avg_age_2025', 'Средний возраст 2025'],
    ['dens2025', 'Плотность 2025'], ['est', 'Высшее образование 2021 %'], ['tranq', 'Индекс Barriómetro 0-10'],
    ['verde', 'Зелень Barriómetro 0-10'],
    ['w23', 'Победитель 2023'], ['life_score', 'Балл «для жизни» 0-10'], ['life_rank', 'Место «для жизни»'],
    ['life_profile', 'Профиль «для жизни»'], ['life_weights', 'Веса «для жизни», %'], ['life_cat', 'Категория «для жизни»'],
    ['life_flip', 'Устойчивость цвета'], ['life_gate', 'Ограничение: высокая уязвимость'],
    ['life_green_gate', 'Ограничение: мало зелени'],
    ['safety_rating', 'Безопасность 0-10, 2024 (округ)'], ['safety_night', 'Неуверенно ночью % 2024 (округ)'],
    ['safety_victim', 'Жертвы за 6 мес. % 2024 (округ)'], ['safety_robfreq', 'Частота краж 0-10 2024 (округ)'],
    ['vuln_econ', 'Индекс уязвимости 2021'], ['vuln_econ_cat', 'Категория уязвимости 2021'],
    ['flood_p100', 'Затопление T100 %'], ['flood_deep', 'Затопление >0,8 м %'],
    ['flood_p500', 'Затопление до T500 %'], ['flood_max', 'Затопление локально, класс'],
    ['flood_dominant', 'Затопление основная зона, класс'],
    ['noise_dwell', 'Квартир (Кадастр)'], ['noise_dw65', 'Шум у жилья ≥65 дБ, %'], ['noise_dwn55', 'Шум у жилья ночью ≥55, %'],
    ['noise_dw70', 'Шум у жилья ≥70 дБ, %'], ['noise_dwn60', 'Шум у жилья ночью ≥60, %'],
    ['noise_lden65', 'Шум по площади ≥65 дБ, %'], ['noise_ln55', 'Шум по площади ночью ≥55, %'], ['noise_cov', 'Покрытие контурами, %'],
    ['market_fallback', 'Рынок по округу']
  ];
  const lifeRu = { green: 'Верхняя треть', amber: 'Середина', red: 'Нижняя треть', na: 'Нет данных' };
  const lines = [cols.map(c => c[1]).join(';')];
  BARRIOS.forEach(b => lines.push(cols.map(([k]) => {
    if (k === 'life_cat') return lifeRu[b[k]] || '';
    if (k === 'life_profile') return lifeProfileLabel();
    if (k === 'life_weights') return lifePercentages().join('/');
    if (k === 'life_flip') return b._lifeFlip == null ? '' : b._lifeFlip.toFixed(3);
    if (k === 'life_gate') return b[k] || '';
    if (k === 'life_green_gate') return b[k] ? 'да' : '';
    if (k === 'verde') return b.det && b.det.notas && b.det.notas.verde != null ? b.det.notas.verde : '';
    if (k === 'market_fallback') return b[k] ? 'да' : '';
    if (k === 'life_score') return b[k] == null ? '' : b[k].toFixed(2);
    const v = b[k];
    return v === null || v === undefined ? '' : String(v).replace(';', ',');
  }).join(';')));
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'valencia-barrios-2026.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
});

/* ---------------- keyboard / init ---------------- */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (weightsOpen) { closeWeights(); return; }
    if (searchResults.hidden === false) searchResults.hidden = true;
    else if (selectedId) closePanel();
  }
});
const params = new URLSearchParams(location.search);
if (params.get('b') && BY_ID.has(params.get('b'))) {
  setTimeout(() => selectBarrio(params.get('b'), { zoom: true }), 100);
}
applyView();
svg.classList.toggle('has-basemap', basemapOn);
svg.classList.toggle('has-parks', parksOn && parksReady);
updateBasemap();
paint();
renderTable();
})();
