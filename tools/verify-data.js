#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const dataFile = path.join(root, 'data.js');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(dataFile, 'utf8'), ctx, { filename: 'data.js' });

const D = ctx.window.VALENCIA_DATA;
const SAFETY = JSON.parse(fs.readFileSync(path.join(root, 'data-src', 'safety-barometro-23.json'), 'utf8')).barrios;
const VULN = JSON.parse(fs.readFileSync(path.join(root, 'data-src', 'vulnerability-2021.json'), 'utf8')).barrios;

const errors = [];
const ok = [];
const check = (cond, message) => { if (cond) ok.push(message); else errors.push(message); };
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
const round = (v, n) => Math.round((v + Number.EPSILON) * 10 ** n) / 10 ** n;
const complete = b => b.r24 != null && b.unemp_share_2026 != null && b.market_rent_2026 != null
  && b.det && b.det.notas && b.det.notas.transporte != null && b.det.notas.servicios != null
  && b.det.notas.verde != null && b.det.ocioKm2 != null;

const barrios = D.barrios.map(f => f.properties);
const districts = D.districts.map(f => f.properties);
const districtById = new Map(districts.map(d => [d.id, d]));
const byName = new Map(barrios.map(b => [b.n, b]));
const byId = new Map(barrios.map(b => [b.id, b]));
const sum = (arr, key) => arr.reduce((s, x) => s + (x[key] || 0), 0);
const codeCmp = (a, b) => (String(a.code) < String(b.code) ? -1 : String(a.code) > String(b.code) ? 1 : 0);

/* --- shape --- */
check(barrios.length === 87, `87 баррио (найдено ${barrios.length})`);
check(districts.length === 19, `19 округов (найдено ${districts.length})`);
check(sum(barrios, 'pop2025_off') === 844424, `население по баррио = 844 424 (найдено ${sum(barrios, 'pop2025_off')})`);
check(D.city.pop2025 === 844424, 'city.pop2025 = 844 424');
check(Object.keys(SAFETY).length === 87 && Object.keys(VULN).length === 87, 'снапшоты: 87 ключей в каждом');
check(barrios.every(b => SAFETY[b.id] && VULN[b.id]), 'снапшоты покрывают все id баррио');

/* --- unemployment --- */
const unempSum = sum(barrios, 'unemp2026');
check(unempSum === 42801, `безработные по баррио = 42 801 (найдено ${unempSum})`);
check(D.city.unempRegistered === 43034, 'city.unempRegistered = 43 034');
check(D.city.unempRegistered - unempSum === 233, 'no consta = 233 (43 034 − 42 801)');
check(D.city.unempAugust === 43273, 'city.unempAugust = 43 273');
check(/сентябрь/i.test(D.city.unempDate || ''), 'city.unempDate — сентябрь 2026');

const districtExpected = {
  'algiros': 1734, 'benicalap': 2662, 'benimaclet': 1354, 'camins-al-grau': 3243,
  'campanar': 1658, 'ciutat-vella': 1288, 'el-pla-del-real': 940, 'extramurs': 2174,
  'jesus': 3198, 'l-eixample': 1502, 'l-olivereta': 3068, 'la-saidia': 2637,
  'patraix': 2950, 'poblats-maritims': 3950, 'pobles-de-l-oest': 942,
  'pobles-del-nord': 253, 'pobles-del-sud': 1214, 'quatre-carreres': 4516, 'rascanya': 3526
};
let districtSum = 0;
const districtBad = [];
for (const [id, expected] of Object.entries(districtExpected)) {
  const d = districtById.get(id);
  if (!d) { districtBad.push(`${id}: нет округа`); continue; }
  districtSum += d.unemp2026 || 0;
  if (d.unemp2026 !== expected) districtBad.push(`${id}: ${d.unemp2026} ≠ ${expected}`);
}
check(districtBad.length === 0, `официальные итоги 19 округов${districtBad.length ? ' — ' + districtBad.join(', ') : ''}`);
check(districtSum === 42809, `сумма по округам = 42 809 (найдено ${districtSum})`);
check(D.city.unempRegistered - districtSum === 225, 'no consta по округам = 225');

/* --- safety / vulnerability fields --- */
let safetyShapeBad = 0, safetyValueBad = 0, vulnShapeBad = 0, vulnValueBad = 0, gateBad = 0, greenGateBad = 0;
for (const b of barrios) {
  const s = SAFETY[b.id];
  const v = VULN[b.id];
  if (![b.safety_rating, b.safety_night, b.safety_day, b.safety_victim,
    b.safety_robfreq, b.safety_drugfreq, b.safety_district].every(x => typeof x === 'number')) safetyShapeBad++;
  if (!near(b.safety_rating, round(s.rating, 2), 0.0001)
    || !near(b.safety_night, round(s.night, 1), 0.0001)
    || !near(b.safety_day, round(s.day, 1), 0.0001)
    || !near(b.safety_victim, round(s.victim, 1), 0.0001)
    || !near(b.safety_robfreq, round(s.robfreq, 2), 0.0001)
    || !near(b.safety_drugfreq, round(s.drugfreq, 2), 0.0001)
    || b.safety_district !== s.district_num) safetyValueBad++;

  const nullVuln = v.ind_econom == null;
  if (nullVuln !== (b.vuln_econ == null) || nullVuln !== (b.vuln_econ_cat == null)
    || nullVuln !== (b.vuln_global == null) || nullVuln !== (b.vuln_global_cat == null)) vulnShapeBad++;
  if (!nullVuln && (!near(b.vuln_econ, round(v.ind_econom, 2), 0.0001)
    || b.vuln_econ_cat !== v.vul_econom
    || !near(b.vuln_global, round(v.ind_global, 2), 0.0001)
    || b.vuln_global_cat !== v.vul_global)) vulnValueBad++;

  const expectedGate = v.vul_econom === 'Alta' ? 'vuln' : null;
  if (b.life_gate !== expectedGate) gateBad++;
  const expectedGreenGate = b.life_parts ? b.life_parts.green < 2 : null;
  if (b.life_green_gate !== expectedGreenGate) greenGateBad++;
}
check(safetyShapeBad === 0, `safety_* есть у всех 87 (ошибок: ${safetyShapeBad})`);
check(safetyValueBad === 0, `safety_* = снапшот Baròmetre с округлением 2/1/2 (расхождений: ${safetyValueBad})`);
check(vulnShapeBad === 0, `vuln_* null ровно там же, где снапшот 2021 (ошибок: ${vulnShapeBad})`);
check(vulnValueBad === 0, `vuln_* = снапшот Vulnerability 2021 (расхождений: ${vulnValueBad})`);
check(gateBad === 0, `life_gate = «vuln» ⇔ vuln_econ_cat = Alta (расхождений: ${gateBad})`);
check(greenGateBad === 0, `life_green_gate = зелень < 2/10 (расхождений: ${greenGateBad})`);

const vulnNulls = barrios.filter(b => b.vuln_econ == null);
check(vulnNulls.length === 17, `vuln null ровно у 17 баррио (найдено ${vulnNulls.length})`);
check(vulnNulls.every(b => b.safety_district >= 17), `все null — округа 17–19: ${vulnNulls.map(b => b.n).sort().join(', ')}`);
check(barrios.every(b => String(b.safety_district) === String(b.code).split('.')[0]), 'safety_district = номер округа из code');
const gateNames = barrios.filter(b => b.life_gate === 'vuln').map(b => b.n).sort();
check(JSON.stringify(gateNames) === JSON.stringify(['Ciutat Fallera', 'El Calvari', 'Els Orriols', 'La Fontsanta', 'Natzaret', 'Na Rovella', 'Tres Forques'].sort()),
  `gate у 7: ${gateNames.join(', ')}`);
/* --- life parts --- */
const life = barrios.filter(complete);
check(life.length === 83, `83 баррио с полным набором данных (найдено ${life.length})`);
const naNames = barrios.filter(b => !complete(b)).map(b => b.n).sort();
const expectedNa = ['Benifaraig', 'El Saler', 'Les Cases de Bàrcena', 'Mauella'].sort();
check(JSON.stringify(naNames) === JSON.stringify(expectedNa), `4 NA: ${naNames.join(', ')}`);
const greenGateNames = life.filter(b => b.life_green_gate).map(b => b.n).sort();
const greenGateExpected = ['Albors', 'Arrancapins', 'Benimaclet', 'El Castellar-l\'Oliveral', 'El Mercat', 'El Palmar', 'El Perellonet',
  'En Corts', 'Jaume Roig', 'L\'Amistat', 'L\'Hort de Senabre', 'La Creu Coberta', 'La Torre', 'Pinedo', 'Poble Nou', 'Sant Antoni'].sort();
check(JSON.stringify(greenGateNames) === JSON.stringify(greenGateExpected),
  `gate по зелени у 16: ${greenGateNames.join(', ')}`);

const PART_KEYS = ['safe', 'socio', 'serv', 'green', 'quiet', 'rent'];
const WEIGHT_KEYS = ['socio', 'serv', 'green', 'quiet'];
const incs = life.map(b => b.r24);
const jobs = life.map(b => -b.unemp_share_2026);
const aids = life.map(b => -b.det.ayudas);
const vulnEcon = life.filter(b => VULN[b.id].ind_econom != null).map(b => VULN[b.id].ind_econom);
const servOf = b => (b.det.notas.transporte + b.det.notas.servicios) / 2;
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
const pct = (v, all) => (all.filter(x => x < v).length + 0.5 * all.filter(x => x === v).length) * 10 / all.length;
const partsOf = b => {
  const s = SAFETY[b.id];
  const socioParts = [pct(b.r24, incs), pct(-b.unemp_share_2026, jobs), pct(-b.det.ayudas, aids)];
  if (VULN[b.id].ind_econom != null) socioParts.push(pct(VULN[b.id].ind_econom, vulnEcon));
  const barsPct = pct(-b.det.ocioKm2, quiets);
  const noisePct = (pct(-b.noise_dw65, dwDay) + pct(-b.noise_dwn55, dwNight)) / 2;
  return {
    safe: round((pct(s.rating, ratings) + pct(-s.night, nights) + pct(-s.victim, victims) + pct(-s.robfreq, robfreqs)) / 4, 3),
    socio: round(socioParts.reduce((a, c) => a + c, 0) / socioParts.length, 3),
    serv: round(pct(servOf(b), servs), 3),
    green: round(pct(b.det.notas.verde, greens), 3),
    quiet: round((barsPct + noisePct) / 2, 3),
    rent: round(pct(-b.market_m2_2026, rents), 3),
    _bars: round(barsPct, 3),
    _noise: round(noisePct, 3)
  };
};

let partsBad = 0, partsShapeBad = 0, quietPartsBad = 0;
for (const b of life) {
  const lp = b.life_parts;
  const keys = lp && typeof lp === 'object' ? Object.keys(lp).sort() : [];
  if (JSON.stringify(keys) !== JSON.stringify([...PART_KEYS].sort())) partsShapeBad++;
  const expected = partsOf(b);
  for (const k of PART_KEYS) if (!near(lp?.[k], expected[k], 0.001)) partsBad++;
  if (lp && (Object.prototype.hasOwnProperty.call(lp, 'inc') || Object.prototype.hasOwnProperty.call(lp, 'job'))) partsShapeBad++;
  const qp = b.life_quiet_parts;
  if (!qp || !near(qp.bars, expected._bars, 0.001) || !near(qp.noise, expected._noise, 0.001)
      || JSON.stringify(Object.keys(qp).sort()) !== JSON.stringify(['bars', 'noise'])) quietPartsBad++;
}
check(partsShapeBad === 0, `life_parts ровно 6 ключей (safe/socio/serv/green/quiet/rent) (расхождений: ${partsShapeBad})`);
check(partsBad === 0, `life_parts по формуле срединного ранга; serv = транспорт + услуги, green = зелень; quiet = поровну бары и шум (расхождений: ${partsBad})`);
check(quietPartsBad === 0, `life_quiet_parts = { bars, noise } и в сумме дают quiet (расхождений: ${quietPartsBad})`);

const socioThree = life.filter(b => VULN[b.id].ind_econom == null).length;
check(socioThree === 13, `socio из трёх показателей ровно у 13 баррио (найдено ${socioThree})`);

/* --- weights, profiles, penalty, instability --- */
const W = D.city.lifeWeights || {};
const weightsOk = near(W.socio, 0.40, 1e-9) && near(W.serv, 0.20, 1e-9)
  && near(W.green, 0.27, 1e-9) && near(W.quiet, 0.13, 1e-9)
  && JSON.stringify(Object.keys(W).sort()) === JSON.stringify([...WEIGHT_KEYS].sort());
check(weightsOk, 'city.lifeWeights — balanced: доход 40 / сервисы 20 / зелень 27 / тишина 13, без безопасности и rent');
check(!Object.prototype.hasOwnProperty.call(W, 'safe'), 'безопасность не входит в веса life-балла');
check(D.city.lifeThresholds === undefined, 'city.lifeThresholds удалён');

const profileExpected = {
  balanced: { label: 'Баланс', w: [0.40, 0.20, 0.27, 0.13], rentOrder: false },
  budget: { label: 'Бюджет', w: [0.40, 0.20, 0.27, 0.13], rentOrder: true },
  services: { label: 'Сервисы', w: [0.34, 0.40, 0.13, 0.13], rentOrder: false }
};
let profilesBad = 0;
for (const [key, exp] of Object.entries(profileExpected)) {
  const p = D.city.lifeProfiles?.[key];
  if (!p || p.label !== exp.label) { profilesBad++; continue; }
  const vals = WEIGHT_KEYS.map(k => p.weights?.[k]);
  if (!vals.every((v, i) => near(v, exp.w[i], 1e-9))) profilesBad++;
  if (p.weights && JSON.stringify(Object.keys(p.weights).sort()) !== JSON.stringify([...WEIGHT_KEYS].sort())) profilesBad++;
  if (!!p.rentOrder !== exp.rentOrder) profilesBad++;
}
check(profilesBad === 0, 'city.lifeProfiles: Баланс / Сервисы / Бюджет, веса без rent, rentOrder только у «Бюджета»');
check(D.city.lifePenaltyServ === 2, 'city.lifePenaltyServ = 2 (штраф по сервисам, без зелени)');
check(D.city.lifeGreenGate === 2, 'city.lifeGreenGate = 2 (порог зелени для верхней трети)');
check(D.city.lifePenaltyAm === undefined, 'city.lifePenaltyAm удалён (штраф перешёл на сервисы)');
check(D.city.lifeInstability && near(D.city.lifeInstability.delta, 0.05, 1e-9)
  && near(D.city.lifeInstability.threshold, 0.25, 1e-9), 'city.lifeInstability = { delta: 0.05, threshold: 0.25 }');

/* --- scores, ranks, tertiles, gate --- */
const penalty = p => (p.serv < 2 ? 2 : 0);
const scoreOf = (b, w) => WEIGHT_KEYS.reduce((s, k) => s + w[k] * b.life_parts[k], 0) - penalty(b.life_parts);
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
function rentOrder(order, cats, w) {
  const catRank = { green: 0, amber: 1, red: 2 };
  return [...order].sort((a, b) =>
    catRank[cats.get(a.id)] - catRank[cats.get(b.id)]
    || b.life_parts.rent - a.life_parts.rent
    || scoreOf(b, w) - scoreOf(a, w)
    || codeCmp(a, b));
}
function profileOf(w, byRent) {
  const order = orderOf(life, w);
  const cats = categories(order);
  return { order, cats, rankOrder: byRent ? rentOrder(order, cats, w) : order };
}

const balanced = profileOf({ socio: 0.40, serv: 0.20, green: 0.27, quiet: 0.13 }, false);
let scoreBad = 0, rankBad = 0, catBad = 0, penaltyBad = 0;
balanced.order.forEach((b, i) => {
  const rank = i + 1;
  const score = round(scoreOf(b, W), 2);
  if (!near(b.life_score, score, 0.005)) scoreBad++;
  if (b.life_rank !== rank) rankBad++;
  if (b.life_cat !== balanced.cats.get(b.id)) catBad++;
  if (b.life_penalty !== penalty(b.life_parts)) penaltyBad++;
  if ((b.life_penalty === 2) !== (b.life_parts.serv < 2)) penaltyBad++;
});
check(scoreBad === 0, `life_score = 0,40·socio + 0,20·serv + 0,27·green + 0,13·quiet − штраф, safe/rent не входят (расхождений: ${scoreBad})`);
check(rankBad === 0, `life_rank = место по score, равенство — по code (расхождений: ${rankBad})`);
check(catBad === 0, `life_cat = верхняя/средняя/нижняя треть с gate (расхождений: ${catBad})`);
check(penaltyBad === 0, `life_penalty = 2 ⇔ serv < 2, зелень не учитывается (расхождений: ${penaltyBad})`);
check([...balanced.cats.entries()].every(([id, c]) => c !== 'green' || (!byId.get(id).life_gate && !byId.get(id).life_green_gate)),
  'среди зелёных нет ни одного gate (уязвимость или зелень)');

const counts = barrios.reduce((a, b) => { a[b.life_cat] = (a[b.life_cat] || 0) + 1; return a; }, {});
check(counts.green === 28 && counts.amber === 28 && counts.red === 27 && counts.na === 4,
  `категории 28 / 28 / 27 + 4 NA (найдено ${counts.green} / ${counts.amber} / ${counts.red} + ${counts.na})`);
check(JSON.stringify(D.city.lifeCounts) === JSON.stringify({ green: 28, amber: 28, red: 27, na: 4 }),
  'city.lifeCounts = 28 / 28 / 27 / 4');

const services = profileOf({ socio: 0.34, serv: 0.40, green: 0.13, quiet: 0.13 }, false);
const budgetExpected = rentOrder(balanced.order, balanced.cats, { socio: 0.40, serv: 0.20, green: 0.27, quiet: 0.13 });
let profileCountBad = 0;
for (const [key, prof] of [['services', services]]) {
  const c = { green: 0, amber: 0, red: 0 };
  for (const b of life) c[prof.cats.get(b.id)]++;
  if (c.green !== 28 || c.amber !== 28 || c.red !== 27) profileCountBad++;
  if ([...prof.cats.entries()].some(([id, cat]) => cat === 'green' && (byId.get(id).life_gate || byId.get(id).life_green_gate))) profileCountBad++;
}
check(profileCountBad === 0, 'профиль «Сервисы»: 28 / 28 / 27 и ни одного gate (уязвимость или зелень) в зелёных');
check([...budgetExpected].every(b => b.life_cat === balanced.cats.get(b.id)), 'цвета «Бюджета» совпадают с «Балансом»');
const budgetCats = budgetExpected.map(b => balanced.cats.get(b.id));
check(budgetCats.filter(c => c === 'green').length === 28
  && budgetCats.filter(c => c === 'amber').length === 28
  && budgetCats.filter(c => c === 'red').length === 27, '«Бюджет»: 28 зелёных / 28 янтарных / 27 красных');
let budgetOrderBad = 0;
for (let i = 1; i < budgetExpected.length; i++) {
  const a = budgetExpected[i - 1], b = budgetExpected[i];
  const ca = balanced.cats.get(a.id), cb = balanced.cats.get(b.id);
  const cr = { green: 0, amber: 1, red: 2 };
  if (cr[ca] > cr[cb]) budgetOrderBad++;
  else if (ca === cb && a.life_parts.rent < b.life_parts.rent) budgetOrderBad++;
  else if (ca === cb && a.life_parts.rent === b.life_parts.rent && scoreOf(a, W) < scoreOf(b, W)) budgetOrderBad++;
}
check(budgetOrderBad === 0, `«Бюджет»: порядок цвет → rent убыв. → score → code (нарушений: ${budgetOrderBad})`);

/* --- rent does not affect colour --- */
const noRentParts = new Map(life.map(b => [b.id, { ...b.life_parts, rent: 0 }]));
const noRentOrder = [...life].sort((a, b) =>
  (WEIGHT_KEYS.reduce((s, k) => s + W[k] * noRentParts.get(b.id)[k], 0) - penalty(noRentParts.get(b.id)))
  - (WEIGHT_KEYS.reduce((s, k) => s + W[k] * noRentParts.get(a.id)[k], 0) - penalty(noRentParts.get(a.id)))
  || codeCmp(a, b));
const noRentCats = categories(noRentOrder);
check(life.every(b => noRentCats.get(b.id) === b.life_cat), 'замена rent на 0 у всех не меняет life_cat в «Балансе» (rent не в балле)');

/* --- stability (8 weight variants) --- */const variants = [];
for (const k of WEIGHT_KEYS) {
  for (const d of [0.05, -0.05]) {
    const w = { ...W };
    w[k] += d;
    for (const kk of WEIGHT_KEYS) w[kk] = Math.max(0.01, w[kk]);
    const total = WEIGHT_KEYS.reduce((s, kk) => s + w[kk], 0);
    for (const kk of WEIGHT_KEYS) w[kk] /= total;
    variants.push(w);
  }
}
const flipExpected = new Map();
for (const b of life) {
  let f = 0;
  for (const w of variants) {
    const cats = categories(orderOf(life, w));
    if (cats.get(b.id) !== b.life_cat) f++;
  }
  flipExpected.set(b.id, round(f / variants.length, 3));
}
let flipBad = 0, unstableBad = 0;
for (const b of life) {
  if (!near(b.life_flip, flipExpected.get(b.id), 0.001)) flipBad++;
  if (b.life_unstable !== (flipExpected.get(b.id) >= 0.25)) unstableBad++;
}
check(flipBad === 0, `life_flip = доля 8 вариантов весов ±5 п.п. с gate (расхождений: ${flipBad})`);
check(unstableBad === 0, `life_unstable = life_flip ≥ 0.25 (расхождений: ${unstableBad})`);
const unstable = life.filter(b => b.life_unstable).map(b => b.n).sort();
check(JSON.stringify(unstable) === JSON.stringify(['Benimàmet', 'Faitanar', 'La Llum', 'La Malva-rosa', 'Malilla', 'Sant Marcel·lí'].sort()),
  `неустойчивые: ${unstable.join(', ')}`);
const flipControls = { 'Benimaclet': 0, 'Beteró': 0, 'El Palmar': 0, 'El Calvari': 0, 'Ciutat Jardí': 0, 'En Corts': 0, 'La Llum': 0.375, 'Trinitat': 0, 'Safranar': 0, 'Natzaret': 0, 'Sant Marcel·lí': 0.25, 'Malilla': 0.375, 'La Malva-rosa': 0.5, 'Benimàmet': 0.5, 'Faitanar': 0.625 };
const flipControlBad = Object.entries(flipControls).filter(([n, v]) => !near(byName.get(n)?.life_flip, v, 0.001));
check(flipControlBad.length === 0, `контрольные life_flip: La Llum 0,375 / Sant Marcel·lí 0,25 / Malilla 0,375 / La Malva-rosa 0,5 / Benimàmet 0,5 / Faitanar 0,625${flipControlBad.length ? ' — ' + flipControlBad.map(x => x[0]).join(', ') : ''}`);

/* --- controls from the reference --- */
const controls = {
  'Sant Francesc': [2, 8.11, 'green'], 'Exposició': [1, 8.30, 'green'],
  'La Xerea': [7, 7.46, 'green'], 'El Pla del Remei': [5, 7.51, 'green'],
  'Campanar': [14, 6.61, 'green'], 'Sant Isidre': [20, 6.00, 'green'],
  'El Mercat': [32, 5.39, 'amber'], 'El Carme': [15, 6.49, 'green'],
  'Russafa': [21, 5.88, 'green'], 'Benimaclet': [38, 5.02, 'amber'],
  'Safranar': [24, 5.76, 'green'], 'Trinitat': [13, 6.77, 'green'],
  'Patraix': [27, 5.62, 'green'], 'Ciutat Fallera': [37, 5.05, 'amber'],
  'La Fonteta de Sant Lluís': [60, 3.44, 'red'], 'El Perellonet': [75, 1.80, 'red'],
  'Els Orriols': [62, 3.30, 'red'], 'Natzaret': [43, 4.76, 'amber'],
  'El Cabanyal-el Canyamelar': [49, 4.28, 'amber'], 'Beniferri': [54, 3.75, 'amber'],
  'La Malva-rosa': [56, 3.59, 'amber'], 'La Torre': [83, -0.44, 'red'], 'El Grau': [82, 0.78, 'red']
};
const controlBad = [];
for (const [name, [rank, score, cat]] of Object.entries(controls)) {
  const b = byName.get(name);
  if (!b) { controlBad.push(`${name}: нет`); continue; }
  if (b.life_rank !== rank || !near(b.life_score, score, 0.005) || b.life_cat !== cat) {
    controlBad.push(`${name}: ${b.life_rank}/${b.life_score}/${b.life_cat} ≠ ${rank}/${score}/${cat}`);
  }
}
check(controlBad.length === 0, `контрольные места и баллы «Баланса»${controlBad.length ? ' — ' + controlBad.join(', ') : ''}`);

const serviceControls = { 'Sant Francesc': [1, 8.46], 'Benimaclet': [15, 6.48], 'Ciutat Fallera': [48, 4.59], 'Natzaret': [44, 4.84], 'Massarojos': [60, 3.46] };
const serviceBad = [];
for (const [name, [rank, score]] of Object.entries(serviceControls)) {
  const b = byName.get(name);
  const i = services.rankOrder.findIndex(x => x.id === b?.id);
  if (!b || i + 1 !== rank) { serviceBad.push(`${name}: ${i + 1} ≠ ${rank}`); continue; }
  if (score != null && !near(round(scoreOf(b, { socio: 0.34, serv: 0.40, green: 0.13, quiet: 0.13 }), 2), score, 0.005)) {
    serviceBad.push(`${name}: балл ≠ ${score}`);
  }
}
check(serviceBad.length === 0, `«Сервисы»: Sant Francesc #1 8,46 / Benimaclet #15 6,48 / Ciutat Fallera #48 amber / Natzaret #44 4,84 / Massarojos #60${serviceBad.length ? ' — ' + serviceBad.join(', ') : ''}`);
check(services.cats.get('benimaclet') === 'amber' && services.cats.get('ciutat-fallera') === 'amber'
  && services.cats.get('natzaret') === 'amber' && services.cats.get('massarojos') === 'red',
  '«Сервисы»: Benimaclet янтарный (gate по зелени), Ciutat Fallera янтарный (gate), Natzaret янтарный, Massarojos красный');

for (const b of barrios.filter(x => !complete(x))) {
  if (b.life_score !== null || b.life_rank !== null || b.life_cat !== 'na'
      || b.life_parts !== null || b.life_quiet_parts !== null || b.life_green_gate !== null
      || b.life_penalty !== null || b.life_flip !== null || b.life_unstable !== null) {
    errors.push(`${b.n}: NA должен иметь null score/rank/parts/quietParts/penalty/flip/unstable и life_cat=na`);
  }
}

/* --- city meta --- */
check(D.city.safetyMeta && D.city.safetyMeta.source && D.city.safetyMeta.url
  && D.city.safetyMeta.year === 2024 && D.city.safetyMeta.level && Array.isArray(D.city.safetyMeta.caveats)
  && D.city.safetyMeta.n === 2356, 'city.safetyMeta: источник / URL / 2024 / округ / n / оговорки');
check(D.city.vulnMeta && D.city.vulnMeta.source && D.city.vulnMeta.url
  && D.city.vulnMeta.year === 2021 && D.city.vulnMeta.level && Array.isArray(D.city.vulnMeta.caveats)
  && /70 из 87/.test(D.city.vulnMeta.coverage || ''), 'city.vulnMeta: источник / URL / 2021 / баррио / 70 из 87 / оговорки');
check(D.city.safetyCity && near(D.city.safetyCity.rating, 6.76, 0.001)
  && near(D.city.safetyCity.night, 35.3, 0.001) && near(D.city.safetyCity.victim, 9.4, 0.001),
  'city.safetyCity = { rating: 6,76, night: 35,3, victim: 9,4 }');

/* --- market rent --- */
const fallbackNames = ['Beniferri', 'Benifaraig', 'Borbotó', 'Mauella', 'Les Cases de Bàrcena',
  'Carpesa', 'Poble Nou', 'El Palmar', 'El Saler', "El Forn d'Alcedo"].sort();
const actualFallback = barrios.filter(b => b.market_fallback === true).map(b => b.n).sort();
check(JSON.stringify(actualFallback) === JSON.stringify(fallbackNames), `market_fallback ровно у 10 баррио: ${actualFallback.join(', ')}`);

let m2Bad = 0, m2FallbackBad = 0, rentBad = 0, rentFallbackBad = 0, rentFallbackAreaBad = 0, effortBad = 0;
for (const b of barrios) {
  const d = districtById.get(b.d);
  if (!d) continue;
  if (b.market_fallback) {
    if (!near(b.market_m2_2026, d.market.m2, 0.01)) m2FallbackBad++;
    if (b.det?.sup != null) {
      if (!near(b.market_rent_2026, b.market_m2_2026 * b.det.sup, 1)) rentFallbackAreaBad++;
    } else if (!near(b.market_rent_2026, d.market.month, 1)) rentFallbackBad++;
  } else {
    if (b.m2 == null || !near(b.market_m2_2026, d.market.m2 * b.m2 / d.m2_official_wavg, 0.01)) m2Bad++;
    if (b.det?.sup == null || !near(b.market_rent_2026, b.market_m2_2026 * b.det.sup, 1.1)) rentBad++;
  }
  if (b.det?.rh != null && !near(b.effort_2026, round(b.market_rent_2026 * 12 / b.det.rh * 100, 2), 0.011)) effortBad++;
}
check(m2Bad === 0, `рынок €/м² = округ × m2 / m2_official_wavg для не-fallback (расхождений: ${m2Bad})`);
check(m2FallbackBad === 0, `fallback: рынок €/м² = цена округа (расхождений: ${m2FallbackBad})`);
check(rentBad === 0, `рынок €/мес. = €/м² × площадь для не-fallback (расхождений: ${rentBad})`);
check(rentFallbackAreaBad === 0, `fallback: месячная = цена округа × площадь баррио для 6 с площадью (расхождений: ${rentFallbackAreaBad})`);
check(rentFallbackBad === 0, `fallback: месячная оценка = оценка округа для 4 без площади (расхождений: ${rentFallbackBad})`);
check(effortBad === 0, `effort_2026 = rent × 12 / rh × 100, 2 знака (расхождений: ${effortBad})`);
const fallbackArea = barrios.filter(b => b.market_fallback && b.det?.sup != null).map(b => b.n).sort();
check(fallbackArea.length === 6, `6 фолбэк-баррио с известной площадью: ${fallbackArea.join(', ')}`);

/* --- flood (PATRICOVA) --- */
const floodFields = ['flood_p25', 'flood_p100', 'flood_p500', 'flood_deep', 'flood_max', 'flood_n', 'flood_dominant'];
let floodShapeBad = 0, floodOrderBad = 0, floodLevelsBad = 0, floodMaxBad = 0, floodDomBad = 0, floodSumBad = 0;
for (const b of barrios) {
  if (!floodFields.every(k => typeof b[k] === 'number' && !Number.isNaN(b[k])) || b.flood_n <= 0) { floodShapeBad++; continue; }
  if (!(b.flood_p25 <= b.flood_p100 && b.flood_p100 <= b.flood_p500 && b.flood_deep <= b.flood_p500)) floodOrderBad++;
  if (!Array.isArray(b.flood_levels) || b.flood_levels.length !== 6
      || b.flood_levels.some(v => typeof v !== 'number' || Number.isNaN(v) || v < 0 || v > 100)) floodLevelsBad++;
  const levels = Array.isArray(b.flood_levels) ? b.flood_levels : [0, 0, 0, 0, 0, 0];
  const firstPresent = levels.every(v => v === 0) ? 0 : levels.findIndex(v => v > 0) + 1;
  const maxShare = Math.max(...levels);
  const dominant = maxShare === 0 ? 0 : levels.indexOf(maxShare) + 1;
  if (b.flood_max !== firstPresent || b.flood_max < 0 || b.flood_max > 6) floodMaxBad++;
  if (b.flood_dominant !== dominant || b.flood_dominant < 0 || b.flood_dominant > 6) floodDomBad++;
  if (Math.abs(levels.reduce((s, v) => s + v, 0) - b.flood_p500) > 0.11) floodSumBad++;
}
check(barrios.length === 87 && floodShapeBad === 0, `затопление: 87 записей, все поля на месте (ошибок: ${floodShapeBad})`);
check(floodOrderBad === 0, `затопление: p25 ≤ p100 ≤ p500 и deep ≤ p500 (расхождений: ${floodOrderBad})`);
check(floodLevelsBad === 0, `затопление: flood_levels — 6 долей 0–100 (расхождений: ${floodLevelsBad})`);
check(floodMaxBad === 0, `затопление: flood_max = первый присутствующий уровень, 0..6 (расхождений: ${floodMaxBad})`);
check(floodDomBad === 0, `затопление: flood_dominant = уровень с максимальной долей, 0..6 (расхождений: ${floodDomBad})`);
check(floodSumBad === 0, `затопление: сумма levels ≈ p500 (расхождений: ${floodSumBad})`);
check(life.every(b => !Object.keys(b.life_parts).some(k => k.startsWith('flood'))), 'затопление не входит в life_parts');
const floodZeros = barrios.filter(b => b.flood_p500 === 0).length;
check(floodZeros === 44, `затопление: 44 баррио с p500 = 0 (найдено ${floodZeros})`);
const floodControls = {
  'el-palmar': [97.9, 0.3, 99.5], 'pinedo': [1, 1, 69.4],
  'la-torre': [9.5, 9.5, 9.5], 'natzaret': [7.4, 0, 7.4]
};
const floodControlBad = [];
for (const [id, [p100, deep, p500]] of Object.entries(floodControls)) {
  const b = byId.get(id);
  if (!b || !near(b.flood_p100, p100, 0.001) || !near(b.flood_deep, deep, 0.001) || !near(b.flood_p500, p500, 0.001)) {
    floodControlBad.push(`${id}: ${b?.flood_p100}/${b?.flood_deep}/${b?.flood_p500}`);
  }
}
check(floodControlBad.length === 0, `затопление: контрольные p500 — El Palmar 99,5 / Pinedo 69,4 / La Torre 9,5 / Natzaret 7,4${floodControlBad.length ? ' — ' + floodControlBad.join(', ') : ''}`);
check(D.city.floodMeta && D.city.floodMeta.source && D.city.floodMeta.method
  && D.city.floodMeta.layers && D.city.floodMeta.generated && D.city.floodMeta.note,
  'city.floodMeta: source / method / layers / generated / note');
check(D.city.floodMeta?.layers && [1, 2, 3, 4, 5, 6].every(k => D.city.floodMeta.layers[String(k)]),
  'city.floodMeta.layers: 6 уровней');

/* --- noise (SICA / END, 4-я фаза) --- */
const noiseFields = ['noise_dw65', 'noise_dwn55', 'noise_dw70', 'noise_dwn60'];
const areaFields = ['noise_lden65', 'noise_ln55', 'noise_cov'];
let noiseShapeBad = 0, areaShapeBad = 0, areaCovBad = 0, noiseDwellBad = 0;
for (const b of barrios) {
  for (const k of noiseFields) {
    if (typeof b[k] !== 'number' || Number.isNaN(b[k]) || b[k] < 0 || b[k] > 100) noiseShapeBad++;
  }
  for (const k of areaFields) {
    if (typeof b[k] !== 'number' || Number.isNaN(b[k]) || b[k] < 0 || b[k] > 100) areaShapeBad++;
  }
  if (!(typeof b.noise_cov === 'number' && b.noise_cov > 0)) areaCovBad++;
  if (!(typeof b.noise_dwell === 'number' && b.noise_dwell > 0)) noiseDwellBad++;
}
check(noiseShapeBad === 0, `шум по жилью: 87 баррио, поля ${noiseFields.join('/')} — числа 0–100 (ошибок: ${noiseShapeBad})`);
check(noiseDwellBad === 0, `шум: noise_dwell > 0 у всех 87 баррио (ошибок: ${noiseDwellBad})`);
check(areaShapeBad === 0 && areaCovBad === 0, `шум по площади: ${areaFields.join('/')} — 0–100, покрытие > 0 (ошибок: ${areaShapeBad + areaCovBad})`);
const noiseControls = {
  'El Pla del Remei': [51.9, 65.9], 'Carpesa': [0.0, 0.1], 'Russafa': [35.5, 44.1],
  'Beniferri': [17.9, 30.1], 'El Grau': [21.2, 28.2]
};
const noiseControlBad = [];
for (const [name, [day, night]] of Object.entries(noiseControls)) {
  const b = byName.get(name);
  if (!b || !near(b.noise_dw65, day, 0.11) || !near(b.noise_dwn55, night, 0.11)) {
    noiseControlBad.push(`${name}: ${b?.noise_dw65}/${b?.noise_dwn55} ≠ ${day}/${night}`);
  }
}
check(noiseControlBad.length === 0, `шум: контрольные доли квартир${noiseControlBad.length ? ' — ' + noiseControlBad.join(', ') : ''}`);
const nm = D.city.noiseMeta || {};
check(nm.source === 'SICA / MITECO, END, 4-я фаза'
  && nm.dataset === 'SPA_DF4_8_4F_AGG_AytVAL_2022' && nm.year === 2022
  && typeof nm.method === 'string' && /квартир/i.test(nm.method)
  && nm.thresholdDay === 65 && nm.thresholdNight === 55
  && nm.dwellings === 422369 && nm.cadastreDate === '2026-08-21'
  && typeof nm.note === 'string' && /фасад/i.test(nm.note),
  'city.noiseMeta: source / dataset / year / method по жилью / 65-55 / dwellings / cadastreDate / note');

/* --- crime --- */
const crime = new Map(D.crime.categories.map(c => [c.key, c]));
check(D.crime.total2026 === 30912, 'преступность: всего 30 912');
check(crime.get('conv')?.v2026 + crime.get('cyber')?.v2026 === 30912, 'сумма верхних категорий = 30 912');
check(crime.get('theft')?.v2026 === 11304, 'theft = 11 304');
check(crime.get('burglary')?.v2026 === 1274, 'burglary = 1 274');
check(crime.get('burglary_home')?.v2026 === 812, 'burglary_home = 812');

/* --- removed / renamed fields --- */
const leftover = barrios.filter(b => Object.prototype.hasOwnProperty.call(b, 'pob'));
check(leftover.length === 0, `pob удалён у баррио${leftover.length ? ' — остался у ' + leftover.map(b => b.n).join(', ') : ''}`);
check(D.city.effort === undefined, 'city.effort удалён');
check(D.city.flatSize === undefined, 'city.flatSize удалён');
check(D.city.areaKm2 === undefined, 'city.areaKm2 удалён (площадь осталась только в тексте 134,6 км²)');
const aff = barrios.filter(b => b.life_parts && Object.prototype.hasOwnProperty.call(b.life_parts, 'aff'));
check(aff.length === 0, `aff в life_parts отсутствует${aff.length ? ' — остался у ' + aff.map(b => b.n).join(', ') : ''}`);

/* --- report --- */
ok.forEach(line => console.log('OK  ' + line));
if (errors.length) {
  console.error('\nОШИБКИ (' + errors.length + '):');
  errors.forEach(line => console.error('ERR ' + line));
  process.exit(1);
}
console.log('\nВсё сошлось: ' + ok.length + ' проверок.');
