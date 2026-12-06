// Тест алгоритма весов «Для жизни» без браузера.
// Берёт настоящую функцию redistributeWeights из app.js, чтобы тест не разъезжался с UI.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const partsMatch = source.match(/const LIFE_PARTS = \[([^\]]+)\];/);
if (!partsMatch) throw new Error('LIFE_PARTS не найден в app.js');
const LIFE_PARTS = partsMatch[1].split(',').map(s => s.trim().replace(/^['"]|['"]$/g, ''));
assert.deepEqual(LIFE_PARTS, ['safe', 'socio', 'serv', 'green', 'quiet']);

const fnMatch = source.match(/function redistributeWeights\([\s\S]*?\n\}/);
if (!fnMatch) throw new Error('redistributeWeights не найден в app.js');
const redistributeWeights = new Function('LIFE_PARTS', `${fnMatch[0]}\nreturn redistributeWeights;`)(LIFE_PARTS);

const pct = w => Object.fromEntries(LIFE_PARTS.map(k => [k, Math.round(w[k] * 100)]));
const pctTotal = p => LIFE_PARTS.reduce((s, k) => s + p[k], 0);
const asUnits = p => Object.fromEntries(LIFE_PARTS.map(k => [k, p[k] / 100]));
const label = p => LIFE_PARTS.map(k => p[k]).join('/');

let checks = 0;
const eq = (p, expected, name) => {
  assert.deepEqual(p, expected, `${name}: получено ${label(p)}, ожидалось ${label(expected)}`);
  checks++;
};

/* Примеры из спеки §3.3 */
eq(pct(redistributeWeights(asUnits(pct({ safe: 25, socio: 30, serv: 15, green: 20, quiet: 10 })), 'green', 40)),
  { safe: 19, socio: 23, serv: 11, green: 40, quiet: 7 }, 'спека: зелень → 40');
eq(pct(redistributeWeights(asUnits(pct({ safe: 20, socio: 20, serv: 20, green: 20, quiet: 20 })), 'safe', 40)),
  { safe: 40, socio: 15, serv: 15, green: 15, quiet: 15 }, 'спека: равенство → 40');
eq(pct(redistributeWeights(asUnits(pct({ safe: 100, socio: 0, serv: 0, green: 0, quiet: 0 })), 'safe', 40)),
  { safe: 40, socio: 15, serv: 15, green: 15, quiet: 15 }, 'спека: один 100 → 40');
eq(pct(redistributeWeights(asUnits(pct({ safe: 0, socio: 30, serv: 30, green: 20, quiet: 20 })), 'socio', 40)),
  { safe: 0, socio: 40, serv: 26, green: 17, quiet: 17 }, 'спека: доход → 40');
eq(pct(redistributeWeights(asUnits(pct({ safe: 25, socio: 30, serv: 0, green: 25, quiet: 20 })), 'serv', 10)),
  { safe: 23, socio: 27, serv: 10, green: 22, quiet: 18 }, 'спека: сервисы 0 → 10');

/* Нули, клампы и равенства */
eq(pct(redistributeWeights(asUnits(pct({ safe: 25, socio: 30, serv: 15, green: 20, quiet: 10 })), 'serv', 0)),
  { safe: 29, socio: 35, serv: 0, green: 24, quiet: 12 }, 't=0 отдаёт остаток');
eq(pct(redistributeWeights(asUnits(pct({ safe: 25, socio: 30, serv: 15, green: 20, quiet: 10 })), 'serv', 100)),
  { safe: 0, socio: 0, serv: 100, green: 0, quiet: 0 }, 't=100 обнуляет остальных');
eq(pct(redistributeWeights(asUnits(pct({ safe: 0, socio: 0, serv: 0, green: 0, quiet: 100 })), 'safe', 25)),
  { safe: 25, socio: 0, serv: 0, green: 0, quiet: 75 }, 'подъём нуля забирает у единственного ненулевого');
eq(pct(redistributeWeights(asUnits(pct({ safe: 0, socio: 0, serv: 0, green: 0, quiet: 0 })), 'quiet', 10)),
  { safe: 23, socio: 23, serv: 22, green: 22, quiet: 10 }, 'все нули → равные доли с largest remainder');
eq(pct(redistributeWeights(asUnits(pct({ safe: 25, socio: 30, serv: 15, green: 20, quiet: 10 })), 'green', -5)),
  { safe: 31, socio: 38, serv: 19, green: 0, quiet: 12 }, 'кламп снизу');

/* 1000 случайных последовательностей: как будто двигаем разные ползунки */
let seed = 20261206;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
let current = asUnits(pct({ safe: 25, socio: 30, serv: 15, green: 20, quiet: 10 }));
for (let i = 0; i < 1000; i++) {
  const moved = LIFE_PARTS[Math.floor(rnd() * LIFE_PARTS.length)];
  const target = Math.floor(rnd() * 101);
  const next = redistributeWeights(current, moved, target);
  const p = pct(next);
  assert.equal(pctTotal(p), 100, `#${i}: сумма ${pctTotal(p)} при ${moved}=${target}`);
  assert.equal(p[moved], target, `#${i}: ${moved}=${p[moved]}, ожидалось ${target}`);
  for (const k of LIFE_PARTS) {
    assert.ok(Number.isInteger(p[k]), `#${i}: ${k}=${p[k]} не целое`);
    assert.ok(p[k] >= 0 && p[k] <= 100, `#${i}: ${k}=${p[k]} вне 0…100`);
  }
  const again = redistributeWeights(current, moved, target);
  assert.deepEqual(pct(again), p, `#${i}: недетерминизм`);
  assert.ok(Math.abs(pctTotal(p) - 100) < 1e-9, `#${i}: дрейф`);
  current = next;
  checks++;
}

/* Случайные произвольные веса (не только из UI) */
for (let i = 0; i < 200; i++) {
  const raw = LIFE_PARTS.map(() => Math.floor(rnd() * 40));
  const total = raw.reduce((a, b) => a + b, 0) || 1;
  const w = asUnits(Object.fromEntries(LIFE_PARTS.map((k, j) => [k, Math.round(raw[j] / total * 100)])));
  const moved = LIFE_PARTS[Math.floor(rnd() * LIFE_PARTS.length)];
  const target = Math.floor(rnd() * 101);
  const p = pct(redistributeWeights(w, moved, target));
  assert.equal(pctTotal(p), 100, `случайные веса #${i}: сумма ${pctTotal(p)}`);
  assert.equal(p[moved], target, `случайные веса #${i}: ${moved}`);
  checks++;
}

console.log(`weights-test: OK, ${checks} проверок; LIFE_PARTS=${LIFE_PARTS.join(',')}`);
