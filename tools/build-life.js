#!/usr/bin/env node
'use strict';

/*
 * Пересборка индекса «Для жизни» v7 из data.js и снапшотов data-src/*.
 * Без зависимостей; идемпотентен: повторный запуск не меняет файл.
 *
 * Что делает:
 *   1. добавляет к баррио safety_* (Baròmetre 2024, округ) и vuln_* (2021, баррио);
 *   2. добавляет шум END 2022 по жилью (data-src/noise-end-2022.json): noise_dw* и noise_dwell;
 *   3. считает life_parts {safe, socio, serv, green, quiet, rent} — процентили 0–10;
 *      serv = транспорт + услуги Barriómetro (без зелени), green = зелень Barriómetro;
 *      quiet = поровну «мало баров на км²» и «тихо у жилья» (шум END у фасадов);
 *   4. балл = 0,40·socio + 0,20·serv + 0,27·green + 0,13·quiet − штраф;
 *      безопасность остаётся отдельным полем/слоем и в балл НЕ входит; rent в балл НЕ входит;
 *   5. ставит life_cat/life_rank/life_score по профилю «Баланс», gate (уязвимость и зелень) и устойчивость;
 *   6. обновляет city.* (веса, профили, счётчики, мета источников и шума) и пишет data.js одной строкой.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'data.js');
const SAFETY_FILE = path.join(ROOT, 'data-src', 'safety-barometro-23.json');
const VULN_FILE = path.join(ROOT, 'data-src', 'vulnerability-2021.json');
const NOISE_FILE = path.join(ROOT, 'data-src', 'noise-end-2022.json');

const round = (v, n) => v == null ? null : Math.round((v + Number.EPSILON) * 10 ** n) / 10 ** n;
const pct = (v, all) => (all.filter(x => x < v).length + 0.5 * all.filter(x => x === v).length) * 10 / all.length;
const codeCmp = (a, b) => (String(a.code) < String(b.code) ? -1 : String(a.code) > String(b.code) ? 1 : 0);

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(DATA_FILE, 'utf8'), ctx, { filename: 'data.js' });
const D = ctx.window.VALENCIA_DATA;
if (!D || !Array.isArray(D.barrios)) throw new Error('data.js: нет window.VALENCIA_DATA.barrios');

const safetyDoc = JSON.parse(fs.readFileSync(SAFETY_FILE, 'utf8'));
const vulnDoc = JSON.parse(fs.readFileSync(VULN_FILE, 'utf8'));
const noiseDoc = JSON.parse(fs.readFileSync(NOISE_FILE, 'utf8'));
const SAFETY = safetyDoc.barrios || {};
const VULN = vulnDoc.barrios || {};
const NOISE = noiseDoc.barrios || {};

const barrios = D.barrios.map(f => f.properties);
const byId = new Map(barrios.map(b => [b.id, b]));
if (barrios.length !== 87) throw new Error(`ожидалось 87 баррио, найдено ${barrios.length}`);
for (const b of barrios) {
  if (!SAFETY[b.id]) throw new Error(`нет безопасности для ${b.id}`);
  if (!VULN[b.id]) throw new Error(`нет уязвимости для ${b.id}`);
  if (!NOISE[b.id]) throw new Error(`нет шума для ${b.id}`);
}

/* --- 1. поля баррио --- */
for (const b of barrios) {
  const s = SAFETY[b.id];
  const v = VULN[b.id];
  b.safety_rating = round(s.rating, 2);
  b.safety_night = round(s.night, 1);
  b.safety_day = round(s.day, 1);
  b.safety_victim = round(s.victim, 1);
  b.safety_robfreq = round(s.robfreq, 2);
  b.safety_drugfreq = round(s.drugfreq, 2);
  b.safety_district = s.district_num;
  b.vuln_econ = v.ind_econom == null ? null : round(v.ind_econom, 2);
  b.vuln_econ_cat = v.ind_econom == null ? null : v.vul_econom;
  b.vuln_global = v.ind_global == null ? null : round(v.ind_global, 2);
  b.vuln_global_cat = v.ind_global == null ? null : v.vul_global;
  b.life_gate = v.vul_econom === 'Alta' ? 'vuln' : null;
  b.life_green_gate = null;
  const nz = NOISE[b.id];
  b.noise_dwell = nz.dwell;
  b.noise_dw65 = nz.dw_lden65;
  b.noise_dwn55 = nz.dw_ln55;
  b.noise_dw70 = nz.dw_lden70;
  b.noise_dwn60 = nz.dw_ln60;
}

/* --- 2. life_parts --- */
const complete = b => b.r24 != null && b.unemp_share_2026 != null && b.market_rent_2026 != null
  && b.det && b.det.notas && b.det.notas.transporte != null && b.det.notas.servicios != null
  && b.det.notas.verde != null && b.det.ocioKm2 != null;
const life = barrios.filter(complete);
if (life.length !== 83) throw new Error(`ожидалось 83 баррио с полным набором, найдено ${life.length}`);
const GREEN_GATE = 2; /* процентиль зелени ниже 2/10 — не может быть в верхней трети */

const servOf = b => (b.det.notas.transporte + b.det.notas.servicios) / 2;
const incs = life.map(b => b.r24);
const jobs = life.map(b => -b.unemp_share_2026);
const aids = life.map(b => -b.det.ayudas);
const vulnEcon = life.filter(b => VULN[b.id].ind_econom != null).map(b => VULN[b.id].ind_econom);
const servs = life.map(servOf);
const greens = life.map(b => b.det.notas.verde);
const quiets = life.map(b => -b.det.ocioKm2);
const dwDay = life.map(b => -b.noise_dw65);
const dwNight = life.map(b => -b.noise_dwn55);
const rents = life.map(b => -b.market_m2_2026);
const ratings = life.map(b => SAFETY[b.id].rating);
const nights = life.map(b => -SAFETY[b.id].night);
const victims = life.map(b => -SAFETY[b.id].victim);
const robfreqs = life.map(b => -SAFETY[b.id].robfreq);

for (const b of life) {
  const s = SAFETY[b.id];
  const safe = round((pct(s.rating, ratings) + pct(-s.night, nights) + pct(-s.victim, victims) + pct(-s.robfreq, robfreqs)) / 4, 3);
  const socioParts = [pct(b.r24, incs), pct(-b.unemp_share_2026, jobs), pct(-b.det.ayudas, aids)];
  if (VULN[b.id].ind_econom != null) socioParts.push(pct(VULN[b.id].ind_econom, vulnEcon));
  const barsPct = pct(-b.det.ocioKm2, quiets);
  const noisePct = (pct(-b.noise_dw65, dwDay) + pct(-b.noise_dwn55, dwNight)) / 2;
  b.life_parts = {
    safe,
    socio: round(socioParts.reduce((a, c) => a + c, 0) / socioParts.length, 3),
    serv: round(pct(servOf(b), servs), 3),
    green: round(pct(b.det.notas.verde, greens), 3),
    quiet: round((barsPct + noisePct) / 2, 3),
    rent: round(pct(-b.market_m2_2026, rents), 3)
  };
  b.life_quiet_parts = { bars: round(barsPct, 3), noise: round(noisePct, 3) };
  b.life_green_gate = b.life_parts.green < GREEN_GATE;
}

/* --- 3. баллы, места, цвета --- */
const WEIGHTS = { socio: 0.40, serv: 0.20, green: 0.27, quiet: 0.13 };
const PARTS = ['socio', 'serv', 'green', 'quiet'];
const PENALTY = 2;
const penaltyOf = b => (b.life_parts.serv < 2 ? PENALTY : 0);
const scoreOf = (b, w) => PARTS.reduce((s, k) => s + w[k] * b.life_parts[k], 0) - penaltyOf(b);
const orderOf = (list, w) => [...list].sort((a, b) => scoreOf(b, w) - scoreOf(a, w) || codeCmp(a, b));

function categories(order) {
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

function rankOrder(order, cats, w, byRent) {
  if (!byRent) return order;
  const catRank = { green: 0, amber: 1, red: 2 };
  return [...order].sort((a, b) =>
    catRank[cats.get(a.id)] - catRank[cats.get(b.id)]
    || b.life_parts.rent - a.life_parts.rent
    || scoreOf(b, w) - scoreOf(a, w)
    || codeCmp(a, b));
}

const balancedOrder = orderOf(life, WEIGHTS);
const balancedCats = categories(balancedOrder);
rankOrder(balancedOrder, balancedCats, WEIGHTS, false).forEach((b, i) => {
  b.life_score = round(scoreOf(b, WEIGHTS), 2);
  b.life_rank = i + 1;
  b.life_cat = balancedCats.get(b.id);
  b.life_penalty = penaltyOf(b);
});

/* --- 4. устойчивость --- */
const variants = [];
for (const k of PARTS) {
  for (const d of [0.05, -0.05]) {
    const w = { ...WEIGHTS };
    w[k] += d;
    for (const kk of PARTS) w[kk] = Math.max(0.01, w[kk]);
    const total = PARTS.reduce((s, kk) => s + w[kk], 0);
    for (const kk of PARTS) w[kk] /= total;
    variants.push(w);
  }
}
const flips = new Map(life.map(b => [b.id, 0]));
for (const w of variants) {
  const cats = categories(orderOf(life, w));
  for (const b of life) if (cats.get(b.id) !== balancedCats.get(b.id)) flips.set(b.id, flips.get(b.id) + 1);
}
for (const b of life) {
  b.life_flip = round(flips.get(b.id) / variants.length, 3);
  b.life_unstable = b.life_flip >= 0.25;
}

for (const b of barrios.filter(x => !complete(x))) {
  b.life_score = null;
  b.life_rank = null;
  b.life_cat = 'na';
  b.life_parts = null;
  b.life_quiet_parts = null;
  b.life_green_gate = null;
  b.life_penalty = null;
  b.life_flip = null;
  b.life_unstable = null;
}

/* --- 5. city --- */
const counts = { green: 0, amber: 0, red: 0, na: 0 };
for (const b of barrios) counts[b.life_cat] = (counts[b.life_cat] || 0) + 1;

D.city.lifeWeights = { ...WEIGHTS };
D.city.lifeProfiles = {
  balanced: { label: 'Баланс', weights: { ...WEIGHTS } },
  services: { label: 'Сервисы', weights: { socio: 0.34, serv: 0.40, green: 0.13, quiet: 0.13 } },
  budget: { label: 'Бюджет', weights: { ...WEIGHTS }, rentOrder: true }
};
D.city.lifeCounts = counts;
D.city.lifePenaltyServ = PENALTY;
D.city.lifeGreenGate = GREEN_GATE;
delete D.city.lifePenaltyAm;
D.city.lifeInstability = { delta: 0.05, threshold: 0.25 };
D.city.safetyMeta = safetyDoc.meta;
D.city.vulnMeta = vulnDoc.meta;
D.city.safetyCity = { rating: 6.76, night: 35.3, victim: 9.4 };
D.city.noiseMeta = {
  source: noiseDoc.meta.source,
  dataset: noiseDoc.meta.dataset,
  year: noiseDoc.meta.year,
  method: 'Доля квартир баррио, у фасадов которых уровень ≥ порога (END; приёмники у зданий, площадь — area-weighted)',
  thresholdDay: noiseDoc.meta.thresholdDay,
  thresholdNight: noiseDoc.meta.thresholdNight,
  dwellings: noiseDoc.meta.dwellings,
  cadastreDate: noiseDoc.meta.cadastreDate,
  note: noiseDoc.meta.note
};

/* --- 6. запись в том же формате: одна строка --- */
fs.writeFileSync(DATA_FILE, 'window.VALENCIA_DATA = ' + JSON.stringify(D) + ';\n', 'utf8');

/* --- 7. краткий отчёт --- */
const catNames = { green: 'зелёных', amber: 'янтарных', red: 'красных', na: 'NA' };
console.log(`build-life: ${barrios.length} баррио, ${life.length} с полным набором; ${counts.green} ${catNames.green} / ${counts.amber} ${catNames.amber} / ${counts.red} ${catNames.red} + ${counts.na} ${catNames.na}`);
console.log(`gate по уязвимости: ${life.filter(b => b.life_gate).map(b => b.n).join(', ')}`);
console.log(`gate по зелени (< ${GREEN_GATE}): ${life.filter(b => b.life_green_gate).map(b => b.n).join(', ')}`);
console.log(`неустойчивые: ${life.filter(b => b.life_unstable).map(b => b.n + ' ' + b.life_flip).join(', ')}`);
