# Веса критериев — proof

Реализация фичи «веса критериев» поверх макета [`../design/valencia-weights.html`](../design/valencia-weights.html) и спеки [`../design/valencia-weights-spec.md`](../design/valencia-weights-spec.md).

## Что проверяется

- `node tools/weights-test.mjs` — 1210 проверок алгоритма: примеры спеки, нули, равенства, клампы, 1000 случайных последовательностей (сумма 100, `moved` ровно target, целые проценты, детерминизм).
- `node tools/verify-data.js` — 94 проверки данных: формула, профили, гейты, штраф, бюджет, устойчивость не изменились.
- UI-proof в headless Chrome (CDP) на живом сервере: 56 проверок при 1440×1000, 390×854 и 320×700 — триггер, поповер/лист, live-пересчёт, сумма 100, custom-состояние, «Бюджет», reset, сортировка/скролл таблицы и карточки, гейты при нулевых весах, CSV `life_weights`, Esc/outside/«Готово», focus trap, отсутствие горизонтального overflow и ошибок консоли.

Вывод UI-proof: [`report.txt`](report.txt).

## Скриншоты

| Файл | Что видно |
|---|---|
| [`weights-1440.png`](weights-1440.png) | 1440×1000: профиль «Баланс», поповер 396 px, сумма 100 % |
| [`weights-1440-custom.png`](weights-1440-custom.png) | 1440×1000: «Свой», зелень 40 %, легенда и карточка пересчитаны |
| [`weights-390.png`](weights-390.png) | 390×854: нижний лист 390×518, live-строка, карта сверху |
| [`weights-390-custom.png`](weights-390-custom.png) | 390×854: custom после движения слайдера |
| [`weights-390-filter.png`](weights-390-filter.png) | 390×854: фильтр ≈189 px, триггер на своей строке |
| [`weights-320.png`](weights-320.png) | 320: лист без нового горизонтального overflow (раскладка 340 px — существующее ограничение шапки) |

## Как воспроизвести

```bash
python -m http.server 8741 --bind 127.0.0.1
node tools/weights-test.mjs
node tools/verify-data.js
```

Скриншоты сняты headless Chrome 158 через CDP (`Emulation.setDeviceMetricsOverride`, `Page.captureScreenshot`) на `http://127.0.0.1:8741/index.html?b=russafa#map`.


