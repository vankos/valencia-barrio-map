# Greenery sources and methods — valencia-map

**Date:** 6 December 2026  
**Author:** Datos (sources/methods; cartographic computation is Mapa's `docs/greenery/anomaly.md`)  
**Scope:** verify the current Barriómetro green score and assess alternative sources for a barrio-level green metric. Production files are read-only for this task.

**Evidence rule:** every source claim is tied to a URL and a year in the tables or §5.2. Claims I could not verify from the source are marked **unverified**; do not treat them as source statements.

---

## 0. Bottom line

1. **The current score is not area-based.** Barriómetro publishes it as a within-city rank of two things: **park m² per resident** and **straight-line distance from census-section centroids to a park larger than 1 ha**. It is an **access + per-capita** measure, at **barrio level**, not a green-area share. The methodology page does **not** publish the OSM tag filter, the park-to-barrio assignment rule, the weight of the two components, or a licence for the compiled scores.
2. **The Turia is counted as a park, but only where the park polygon is assigned to the barrio.** Barrios whose polygon contains/abuts the Turia get large `m²/inhab` and short distances (El Carme 9.2, La Seu 8.8, El Botànic 9.4); barrios on the other side of the river do not (Sant Antoni 1.5, Benimaclet 2.1, La Creu Coberta 2.0). This is a boundary/assignment effect, not "the centre is greener".
3. **The Albufera is not counted by the observed park+garden proxy (inferred; Barriómetro does not publish its tag filter).** It is an OSM `leisure=nature_reserve` (`kind=other` in `parks.js`), not `leisure=park`. El Palmar (0.2) and El Perellonet (0.1) sit inside it but have almost no park/garden polygons and a long distance to a >1 ha park. The low score is explained by the park definition, not by a cartographic error.
4. **The "Barriómetro 2025" label is unverified.** The page says **"Datos comprobados el 12 de noviembre de 2026"**; no 2025 snapshot was found. The values in `data.js` match the live 2026 dataset for **all 83 barrio features (`k='b'`)**; there is **no drift**. The 106-feature JSON also contains 19 district features, and 4 district ids collide with barrios — join on `k='b'`, not id alone. The site says its own calculations are proprietary.
5. **Defensible now:** official València **Espacios Verdes 2026** (CC BY 4.0) + **OSM `parks.js`** (ODbL), unioned and clipped per barrio, with an explicit "urban green" vs "natural green" split; population denominator from the **Padró 2025** (87 barrios). Show **area share and access distance separately**. Keep Barriómetro only as a cross-check. NDVI and the tree inventory are later upgrades.

---

## 1. Current metric: what Barriómetro actually measures

### 1.1 Source and date

- Methodology: <https://www.barriometro.com/metodologia/> — accessed **2026-12-06**; the page says **"Datos comprobados el 12 de noviembre de 2026"**.
- Valencia map/data: <https://www.barriometro.com/valencia/mapa/>; raw map JSON: <https://www.barriometro.com/geo/valencia.json> (downloaded 2026-12-06).
- Legal notice: <https://www.barriometro.com/aviso-legal/>.

Exact quotes (Spanish, sic):

> «General: renta de los vecinos, paro, transporte, servicios a pie (farmacia, súper, salud), **zonas verdes (metros de parque por vecino y distancia a un parque de más de 1 ha)**, tranquilidad y, en Madrid y Barcelona, seguridad del distrito, con el mismo peso.»

> «Las distancias (metro, farmacia, **parque**…) se miden en línea recta desde el centro de cada sección hasta el punto más cercano y se promedian según cuánta gente vive en cada una.»

> «Cada indicador se convierte en una nota según el puesto del barrio dentro de su ciudad: el mejor saca un 10 y el peor un 0.»

> «Un barrio tiene ficha propia solo si reúne al menos 3 secciones censales y 1.500 vecinos. Si no, sus cifras dependerían de muy pocos datos y lo mostramos junto a su distrito.»

**How it is published:** a 0–10 note per barrio on the interactive map and on 67 barrio pages; 83 of 87 barrios are ranked; 4 are null (Benifaraig, Mauella, Les Cases de Bàrcena, El Saler). It is a third-party editorial index, not an official statistic, and it is not published as a downloadable dataset with a licence.

**Geography: barrio, not district or city.** The green value is attached to the barrio unit; the inputs are census sections. 67 barrios have a full page; the other 20 small barrios are shown with their district context, but the map JSON still carries barrio-level green values for them (e.g., El Palmar 0.2 vs Pobles del Sud district 0.4). No city-level green score is used.

### 1.2 What is published, and what is not

Reconstructed form (the weights are **not** published; this is a reconstruction, not a source formula):

```
green_raw = 10 × midrank( w1 · rank(m² park per resident) + w2 · rank(−distance to park >1 ha) )
```

with `w1`, `w2` unknown; Mapa's equal-weight park+garden proxy fits the published score at Spearman ρ = 0.901. Barriómetro publishes the resulting green note and the two components, but not the weights, the tag filter or the park-assignment rule.

| Published | Not published (unverified) |
|---|---|
| Green component = **park m² per resident + distance to a park >1 ha** | Which OSM tags count as a "park" (park only? park+garden? nature reserves?) |
| Distances are straight-line from **census-section centroids**, population-weighted | How park polygons are assigned to a barrio (clip? whole polygon if it touches? buffer?) |
| 0–10 notes are **within-Valencia ranks**, best = 10, worst = 0 | Weight of the two green sub-indicators; exact population denominator |
| Geography = **barrio**; 67 of 87 have a full ficha; 83 are ranked | Licence for the compiled 0–10 scores; exact date of the green values |
| Page date: 12 Nov 2026 | A 2025 snapshot or changelog for the green component |

**Area vs access: access-based + per-capita, not area-based.** The score is not "share of the barrio that is green". A barrio can be 100% covered by the Albufera polygon and still score 0.2 because the numerator only counts parks/gardens and the distance is to an urban park >1 ha.

### 1.3 Test of the published arithmetic

The published `m² de parque por vecino` is **larger than a simple within-boundary clip of OSM park polygons** in at least one case:

- La Seu page: **24 m²/inhab** and **330 m** to a >1 ha park. At 2,988 residents, 24 m²/inhab implies **~7.2 ha** of park. Mapa's independent clip finds **3.03 ha of Turia inside La Seu** (`docs/greenery/anomaly.md`, 2026-12-06). The difference is too large to be rounding.
- El Carme page: **29 m²/inhab** at 6,465 residents = **~18.7 ha**. Mapa's clip finds **6.99 ha of Turia inside El Carme**.
- El Botànic page: **23 m²/inhab** at 6,620 residents = **~15.2 ha**; Mapa/OSM park+garden inside is of the same order (~14.7 ha by centroid-in: Turia Tram IV 10.5 ha + Botanical Garden 4.2 ha).

**Conclusion:** the page's phrase is verifiable, but the implementation is not a simple "park area inside the barrio" rule. A whole-park assignment, a buffer, a different park polygon set, or a different population denominator is likely. **This is a blocker for exact reproduction and a reason not to treat the raw score as an area metric.** (Marked unverified; Barriómetro does not publish the rule.)

### 1.4 The Turia and the Albufera

| Barrio | Raw green (data.js) | m² park/inhab (barrio page) | Distance to >1 ha park (page) | OSM evidence (project `parks.js`; Mapa 2026) | Interpretation |
|---|---:|---:|---:|---|---|
| El Carme | 9.2 | 29 | 300 m | Turia Tram VI 8.0 ha centroid-in; **6.99 ha Turia inside** (Mapa) | Turia is a park inside/adjacent; high score |
| La Seu | 8.8 | 24 | 330 m | **3.03 ha Turia inside** (Mapa); tiny other gardens | Turia is a park inside; high score |
| El Botànic | 9.4 | 23 | 260 m | Turia Tram IV 10.5 ha + Botanical Garden 4.2 ha centroid-in | Turia + Botanical Garden; high score |
| Ciutat Fallera | 9.6 | n/a | 180 m | Parc de Benicalap 7.6 ha centroid-in | Large urban park inside; high score |
| Sant Antoni | 1.5 | n/a | 690 m | 0.01 km² parks; Turia boundary **424 m** (Mapa) | Turia is outside the barrio; low score |
| Benimaclet | 2.1 | n/a | 740 m | 0.02 km² parks; Turia boundary **699 m** (Mapa) | Turia is outside; low score |
| La Creu Coberta | 2.0 | n/a | n/a | 0.01 km² parks; Turia boundary **1,976 m** (Mapa) | Turia is far; low score |
| El Palmar | 0.2 | no ficha | district 2.6 km | **Albufera 127.5 km² `other`** (nature reserve); no park/garden | Albufera is not a "park"; low score |
| El Perellonet | 0.1 | no ficha | n/a | 0.1 km² `other`; no park/garden | Albufera/dunes are not "parks"; low score |
| Pinedo | 0.9 | no ficha | n/a | 0.61 km² scrub/grass; no park | Dunes/scrub are not "parks"; low score |

**Turia:** the project's `parks.js` has 16 "Jardí del Túria" polygons, `kind=park`; OSM tags them as `leisure=park`. Barriómetro's high `m²/inhab` values in El Carme/La Seu/El Botànic are only possible if the Turia park polygons are assigned to those barrios. The exact assignment is unpublished; the published values exceed a simple clip (section 1.3). The official city green inventory also treats the Turia as a separate unit (`barrio = "CAUCE DEL TURIA"`), so it is not automatically part of every adjacent barrio.

**Albufera:** OSM tags it as `leisure=nature_reserve` / protected area, **not** `leisure=park`. In `parks.js` it is `kind=other`, 127.5 km², with a second unnamed nested `other` polygon of 27.7 km² (overlap/double-count risk). The project's own overlay records it as `Parc Natural de l'Albufera`, `kind=other`; it is **not** a park. Barriómetro's 0.2 for El Palmar and the district's 2.6 km to a >1 ha park are consistent with the Albufera being excluded. **The exact Barriómetro tag filter is an inference, not a published statement** (Mapa's independent fit: park+garden ρ = 0.90 vs raw score; all OSM green including Albufera ρ = 0.54).

### 1.5 Year label and join integrity (the id-collision trap)

- `data.js` has **87 barrios, 83 green values**, nulls: **Benifaraig, Mauella, Les Cases de Bàrcena, El Saler** (all four lack a full ficha; 20 barrios in total lack a page, but only these four have no green value).
- Comparison with the live `/geo/valencia.json` on **2026-12-06**, matching **barrio features (`k='b'`)**: **83/83 values match** — including Benimaclet **2.1**, Campanar **8.0**, Patraix **6.2**, Benicalap **4.5**. There is **no drift**; the barrio pages agree with the JSON. A naive id-only lookup previously produced a false "4 values changed" result; that is the district collision described below.
- **Why a naive check sees "changes":** the JSON has **106 features — 87 barrios (`k='b'`) + 19 districts (`k='d'`)** — and **four district ids collide with barrio ids**: `benimaclet`, `campanar`, `patraix`, `benicalap`. An id-only lookup (`features.find(p => p.id === id)`) can pick the district and return **0.6 / 9.4 / 5.0 / 5.3**, which are **district-level** values, not the barrio score. The correct barrio values are **2.1 / 8.0 / 6.2 / 4.5**. Any consumer must filter **`k='b'`** (or use the barrio page path `/valencia/<district>/<barrio>/`) before joining. This is a source/join trap, not an inconsistency in the data.
- **The "2025" label is unsupported, but not because of drift.** The methodology page says **"Datos comprobados el 12 de noviembre de 2026"**; no 2025 Barriómetro snapshot or archive was found (Wayback has only a 2023 redirect). The values in `data.js` are the 2026 dataset. Rename the label to "Barriómetro, data checked 12 Nov 2026" or drop the year.
- **Licence:** the legal notice says *"Los textos, el diseño y los cálculos propios pertenecen a Barriómetro."* The 0–10 scores are Barriómetro's own calculations; only the underlying OSM data is ODbL. **There is no open licence for the compiled scores.** This is a licence risk for shipping them as open data; keep them as a cross-check, not the primary layer.

### 1.6 Population denominator differs

Barriómetro uses its own population (barrio pages label it **"Censo anual 2025"**; the exact table is not linked), not the project's municipal padró:

| Barrio | `data.js` `pop2025_off` (Padró 01/01/2025) | Barriómetro `pob` (live JSON) | Ratio |
|---|---:|---:|---:|
| El Carme | 7,252 | 6,465 | 0.89 |
| El Palmar | 759 | 2,825 | **3.72** |
| Poble Nou | 1,006 | 5,052 | **5.02** |
| Beniferri | 1,280 | 2,411 | **1.88** |
| median of 83 with both values | — | — | **0.985** |

Most barrios agree within ~10%, but the outliers matter for `m²/inhab`: El Palmar's Barriómetro denominator is 3.7× the municipal padró, so its per-capita values are not comparable to the project's. Use one denominator consistently (recommendation: Padró 2025).

### 1.7 Does the source confirm Mapa's "park+garden only" inference?

**Short answer: no — the source cannot confirm it; it also does not contradict it. It is silent on the tag filter.**

- The methodology page only says **"parques"** / **"zonas verdes (metros de parque por vecino y distancia a un parque de más de 1 ha)"** and lists parks under OSM: **«Límites de barrios y distritos, estaciones, colegios, centros de salud, farmacias, supermercados y parques: © colaboradores de OpenStreetMap (licencia ODbL)»** (<https://www.barriometro.com/metodologia/>, accessed 2026-12-06; page date 12 Nov 2026). It **does not name any OSM tag** (`leisure=park`, `leisure=garden`, `leisure=nature_reserve`, etc.), does not mention the Albufera, and does not publish a tag filter.
- Mapa's independent computation (`docs/greenery/anomaly.md`, 2026-12-06) finds that a **park+garden** proxy reproduces the raw score at **Spearman ρ = 0.901**, while **park only** gives 0.766 and **all OSM green including the Albufera** gives 0.540. That is strong statistical evidence for the park+garden inference, but it is **inference from the published values, not a source statement**.
- **Verdict:** **cannot confirm.** The correct wording in any replication is "park+garden proxy (inferred; Barriómetro does not publish its tag filter)". Do not claim the source documents the exclusion of `nature_reserve`; the Albufera result is consistent with that exclusion, but the source itself does not say it. If Barriómetro later publishes its tags, this section should be updated.

---

## 2. Alternative source table

All URLs accessed **2026-12-06**. "Barrio 0–10?" means: can the source, alone or with a denominator, produce a defensible 0–10 score for all 87 barrios?

### 2.1 Green layers

| Source | URL | Year | Licence | Granularity / geography | Coverage of 87 | Update | Effort | Barrio 0–10? What is missing |
|---|---|---|---|---|---|---|---|---|
| **OSM via `parks.js`** (current overlay) | <https://www.openstreetmap.org/copyright>; Overpass <https://overpass-api.de/api/interpreter>; local `parks.js` | build **2026-11-29** | **ODbL 1.0** | Polygons; 6,441 features; min 200 m²; `leisure=park/garden/nature_reserve/recreation_ground`, `landuse=grass/meadow/forest/village_green/recreation_ground`, `natural=wood/scrub/heath/grassland`; bbox covers all 87 | **87/87** in bbox; **86/87** have ≥1 polygon by centroid (**Mauella** none); Albufera included as `other` | Continuous; rebuild annually | **Low** (already built) | **Yes, as area share**, with an explicit nature-reserve rule. Missing: street trees, canopy, private gardens/huerta, cemeteries/golf, patches <200 m², quality/access; overlaps/double counting |
| **València "Espacios Verdes"** (official inventory) | <https://opendata.vlci.valencia.es/dataset/espais-verds-espacios-verdes>; MapServer <https://geoportal.valencia.es/server/rest/services/OPENDATA/MedioAmbiente/MapServer/8> | **2026** (metadata modified 2026-11-24) | **CC BY 4.0** | Polygons (GeoJSON/SHP/WFS/CSV); **807** records; fields `barrio`, `tipologia`, `sup_total_vegetacion`, `sup_cesped`, `sup_cultivo`, `sup_sin_vegetacion`, etc.; city | **Barrio-tagged**; 807 polygons; names dirty/duplicated (`SANT PAU` vs `44 - SANT PAU`, `CIUTAT FALLERA\n`, `PALMAR`, `CAUCE DEL TURIA`); exact 87/87 join needs normalisation (unverified) | Frequent (2026-11-24; cadence not stated) | **Medium** (download, normalise barrio names, clip) | **Best official area/vegetation share**; missing: natural/protected areas (Albufera), street trees, access; no explicit inventory year |
| **València "Arbolado"** (tree inventory) | <https://opendata.vlci.valencia.es/dataset/arbratge-arbolado>; MapServer <https://geoportal.valencia.es/server/rest/services/OPENDATA/MedioAmbiente/MapServer/151> | **2026** (metadata 2026-10-14) | **CC BY 4.0** | **Points** (SHP/GeoJSON/CSV/WFS/JSON); **118,454** records; fields `barrio`, `distrito`, species, protection | Urban barrios with trees; some `barrio=null`; **not** Albufera forest; point-only | Periodic (metadata 2026-10-14; cadence not stated) | **Medium** | **No, not alone**: point trees cannot measure green area; useful as tree density/species supplement. Missing: canopy area, grass/shrubs, natural areas, private trees |
| **Sentinel-2 NDVI** | <https://dataspace.copernicus.eu/>; mission <https://sentiwiki.copernicus.eu/web/s2-mission>; legal notice <https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice> | **2015–present**; L2A systematic since **2018-12-13**; use 2025–2026 | **Copernicus Sentinel Data Legal Notice**: free, full, open; attribution `Copernicus Sentinel data [Year]` | Raster (L2A SAFE/GeoTIFF); **10 m** (B4/B8), **5-day** revisit, 290 km swath; NDVI; all land | **87/87** (incl. Albufera); water/no-data in the lagoon; clouds/shadows | 5 days; monthly/summer composites | **High** (download/cloud-mask/composite/zonal stats; Python/rasterio or openEO; ~GBs) | **Yes, as vegetation greenness percentile**; missing: public green/access/quality; 10 m mixed pixels; seasonality; Albufera rice/marsh inflate. Later upgrade |
| **Copernicus Urban Atlas 2018** | <https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2018> (site 503 on 2026-12-06; archived: <https://web.archive.org/web/20240926125224/https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2018>); DOI <https://doi.org/10.2909/fb4dffa1-6ceb-4cc0-8372-1ed354c285e6> | **2018** (temporal extent 2017–2019; 6-yearly) | **Copernicus CLMS data policy**: free, full, open; attribution `European Union's Copernicus Land Monitoring Service information` (not CC BY) | Vector land use/cover (SQLite geodatabase/GPKG); 17 urban classes **MMU 0.25 ha**, 10 rural classes **MMU 1 ha**; 788 FUAs; Valencia FUA covered | **87/87** (Valencia FUA); small parks <0.25 ha missing; 2018 vintage | 6-yearly | **Medium** (download FUA, classify 14100 green urban areas, aggregate) | **Yes, coarse area share**; missing: small barrio parks, recent changes, street trees, access/quality. Not for small-plaza barrios |
| **Barriómetro green score** (baseline) | <https://www.barriometro.com/metodologia/>; data <https://www.barriometro.com/geo/valencia.json> | **2026-11-12** (label "2025" stale) | **Proprietary calculations** (`cálculos propios`); OSM ODbL only | Barrio; **83/87**; 67 full ficha; census-section inputs | **83/87**; nulls: Benifaraig, Mauella, Les Cases de Bàrcena, El Saler | Monthly checks; **83/83 match on `k='b'`** (2026-12-06); 4 district ids collide (join trap) | **Zero** (already in `data.js`) but **not reproducible** | **No** as a primary metric: mixed access/per-capita, boundary/type artifacts, Albufera excluded from the park+garden proxy (inferred), proprietary; join on `k='b'` to avoid district values. Keep as cross-check |

### 2.2 Denominator and context-only sources

**Exact population used by the project (barrio vs city):** the barrio denominator is **Ajuntament de València, "Padró per barris"**, file `Barrios2026.zip`, data **01/01/2025** (88 xlsx: 87 populated barrio files + one empty `Port` placeholder, sum **844,424**); this is the municipal padró, not an INE barrio table. INE (<https://www.ine.es/>) is the upstream producer of the municipal padró, but the project does not read an INE barrio file directly. The city figure **858,178 at 01/01/2026** comes from the Ajuntament's **"Últimos datos"** page. The 2026 barrio breakdown is expected in 2027, so the project correctly uses 2025 for barrio per-capita and 2026 only for city context.

| Source | URL | Year | Licence | Granularity | Coverage of 87 | Update | Effort | Use |
|---|---|---|---|---|---|---|---|---|
| **Padró per barris** (project denominator) | <https://www.valencia.es/estadistica/inf_dtba/2026/Barrios2026.zip> | **01/01/2025** (file published 2026) | Municipal statistical data; reuse terms not explicit on the file (**unverified**); city open-data portal uses CC BY 4.0 | Barrio; **88 xlsx** (87 populated + 1 empty `Port`); sum **844,424** | **87/87**; all `pop2025_off` > 0 | Annual; 2026 barrio expected 2027 | **Low** (already in `data.js`) | **Denominator** for m²/inhab; use consistently |
| **City population "Últimos datos"** | <https://www.valencia.es/cas/estadistica/ultimos-datos> | **01/01/2026**: **858,178** | Same municipal terms; attribution to Ajuntament de València | City | City only | Annual | Low | **City-level context only**; do **not** use as barrio denominator |
| **"Zonas Verdes (Planificación)"** | <https://opendata.vlci.valencia.es/dataset/zonas-verdes> | **2026-09-29** | **CC BY 4.0** | Polygons; **1,474**; **7.918 km²**; 52 urban parks, 1,190 gardens, 38 road/transit; **no `barrio` field**; monthly `m2zv_*` columns | City-wide; can be intersected, but not published per barrio | Monthly? (metadata 2026-09-29) | Medium | **Cross-check / planned green only**; not current maintained green; not a barrio source by itself |
| **GVA "Infraestructura Verde"** | <https://mediambient.gva.es/es/web/planificacion-territorial-e-infraestructura-verde/infraestructura-verde>; visor <https://visor.gva.es/visor/?capasids=Infraestructura_Verde> | Regional plan; no dataset date on page (**unverified**) | Not stated (**unverified**) | Regional planning areas/corridors | **None at barrio** | Unknown | High | **City/regional only; cannot be used per barrio** |

---

## 3. Coverage of the 87 barrios, and what each source misses

### 3.1 Barrio-level data

- **Barriómetro:** 87 map units, **83 non-null**; 4 nulls (Benifaraig, Mauella, Les Cases de Bàrcena, El Saler); 67 have a full page. Scores exist for small barrios without a page (e.g., El Palmar 0.2), but their reliability is lower (few census sections; population outliers).
- **OSM `parks.js`:** all 87 are inside the extract bbox; **86/87** have at least one polygon whose centroid falls inside (**Mauella** has none). The overlay includes the Albufera as one huge `other` polygon; **it is not an "urban park" layer**. It misses street trees, private gardens, huerta/orchards, green roofs/walls, cemeteries and golf (not in the tag list), and patches <200 m². It has overlap/double-count risk: 127.5 km² + 27.7 km² nested Albufera polygons.
- **Official Espacios Verdes:** **807 polygons**, barrio-tagged; the barrio names are dirty, so a normalisation table is required. It is a municipal green/garden inventory; it is not a forest/natural-area inventory, and the Albufera is not listed as a typology (unverified). The `barrio` field includes a separate `CAUCE DEL TURIA` value. Exact per-barrio polygon coverage was not downloaded (the MapServer host is unreachable directly from this environment; counts were obtained through a proxy), so the join must be validated before use.
- **Official Arbolado:** **118,454 points**, with `barrio`/`distrito`; some null barrios; point-only. It covers street/urban trees, **not** the Albufera forest, shrubs or grass. It cannot produce an area share.
- **Sentinel-2 NDVI:** all 87, including the Albufera; the lagoon water is no-data/low NDVI, and clouds/shadows require masking. It measures vegetation greenness, not public green space or access.
- **Urban Atlas:** all 87 in the Valencia FUA, but **0.25 ha MMU for urban classes / 1 ha rural**; small plazas and recent changes are lost; 2018 vintage.
- **Padró:** all 87, sum 844,424 at 01/01/2025.

### 3.2 City-level data (must not be used as barrio data)

- **City population 858,178 at 01/01/2026** — context only; the barrio denominator is 2025.
- **Barriómetro city/district averages** — e.g., Pobles del Sud district green 0.4, while its barrios range 0.1–0.9. Do not substitute district values for barrio values.
- **"Zonas Verdes (Planificación)"** — 1,474 polygons, 7.918 km², no barrio field; planning layer, city-wide by design.
- **GVA Infraestructura Verde** — regional planning; no barrio granularity.
- **Urban Atlas / Sentinel-2** — source rasters/land-use are city/regional; they can be aggregated to barrios, but the source itself is not barrio-level.

---

## 4. Recommendation

### 4.1 Defensible now

**Primary area layer (barrio):**
1. **Official València "Espacios Verdes" 2026** (CC BY 4.0) as the maintained-green inventory: polygons, `barrio`, typology, `sup_total_vegetacion`.
2. **OSM `parks.js`** (ODbL) as the supplementary layer for the Turia, forests, scrub, meadows and other mapped green that the municipal inventory does not cover.
3. **Union/dissolve both layers before clipping** to avoid double counting (the current `parks.js` already contains nested Albufera polygons; OSM and official polygons will also overlap).
4. Compute, per barrio:
   - `urban_green_share = union(official + OSM park/garden, excluding nature_reserve) ∩ barrio / barrio area`
   - `m2_green_per_resident = urban_green_area / pop2025_off`
   - `natural_green_share = union(OSM nature_reserve/forest/scrub/meadow) ∩ barrio / barrio area` — a **separate** flag/layer, not folded into "urban green".
5. Show **area share and access separately** in the card: "green cover 18% / nearest park 240 m". If a single 0–10 is required, use an explicit weighted formula (e.g., 60% area + 40% access) and document the caps; do not hide the two components.

**Access layer:** straight-line distance from the **barrio centroid** (if census-section geometries are unavailable) or population-weighted section centroids to the nearest green polygon **≥1 ha**. Use the same union layer; report centroid and boundary distance as sensitivity. The project does not currently ship census-section geometries, so a barrio-centroid version is the reproducible offline option; a section-level version is a later upgrade with INE section cartography.

**Denominator:** use **Padró 2025** (`pop2025_off`, 87/87, sum 844,424) consistently. Do **not** mix the 2026 city population into barrio per-capita.

**Barriómetro:** keep as a cross-check column, clearly labelled "Barriómetro, data checked 12 Nov 2026, old access/per-capita rank (not area)". Do not ship its score as the primary green layer or as open data without permission.

**Why this is defensible:** it uses open, documented, current sources; it covers 87/87; it separates urban green from natural green; it makes the Turia a real park where it is in the barrio, and gives access credit to barrios across the river; it does not turn the Albufera into a false "0.2" or a false "100% lawn".

### 4.2 Later upgrades

- **Sentinel-2 NDVI summer composite (2025/2026):** 10 m, 5-day, cloud-masked; barrio mean NDVI; convert to 0–10 by percentile. Best as a **vegetation greenness** layer/cross-check, not a replacement for park access. Requires a raster pipeline (or openEO); no values are fabricated here. **Offline feasibility:** one L2A tile covers Valencia; barrio means are a zonal statistic over the 87 polygons, so after download/cloud-masking the computation is offline; no network is needed at runtime.
- **Official Arbolado 2026:** tree density per barrio/street, species diversity; a supplement, not an area metric.
- **Urban Atlas 2018:** regional comparability and a coarse land-use cross-check; too coarse for small barrios and too old for a 2026 layer.

### 4.3 Do not use as a barrio metric

- **Barriómetro raw score as the primary layer:** proprietary, mixed access/per-capita, unpublished tag/assignment rule, Albufera excluded, id-collision join trap (87 barrios + 19 districts share 4 ids), no open licence.
- **City-level plans/population** (Pla Verd, GVA Infraestructura Verde, city 858,178) as if they were barrio data.
- **Urban Atlas alone** (0.25 ha MMU, 2018) or **tree points alone** (no area).

### 4.4 What this means for the user's report

- **Confirmed:** El Palmar 0.2, El Perellonet 0.1, Pinedo 0.9, Sant Antoni 1.5, La Creu Coberta 2.0 are low; the Albufera cases are a real, large artefact of the park definition. The Turia cases are mixed: barrios whose polygon contains the Turia score high; barrios across the river score low.
- **Not confirmed as "barren centre":** El Carme 9.2, El Botànic 9.4, La Seu 8.8, Ciutat Fallera 9.6. El Carme/La Seu/El Botànic contain/abut the Turia; Ciutat Fallera contains Parc de Benicalap (7.6 ha). Their high scores have a physical basis; the problem is the metric's definition and assignment, not that the centre is falsely green.
- **Benimaclet 2.1:** matches `data.js`, the site page and the live **barrio feature (`k='b'`)**. The apparent **0.6** is the **district** feature with the same id; it is not a barrio value and not drift. This is the id-collision trap described in §1.5.
- **Expected effect of the recommendation:** Turia south-bank barrios remain high on area share; north-bank barrios get access credit instead of area credit; El Palmar/El Perellonet/Pinedo get a **natural-green** flag instead of 0.1–0.2; the "green gate" and life percentile must be recomputed only after the user approves a production change. Mapa's prototype quantifies the rank/gate effect; this memo only fixes the source logic.

---

## 5. Evidence and reproduction

### 5.1 Checks performed

| Check | Result | How |
|---|---|---|
| `data.js` green values vs live Barriómetro JSON | **83/83 match** when matching **barrio features (`k='b'`)**; 4 nulls; **no drift**. The JSON has 106 features (87 barrios + 19 districts); 4 district ids collide with barrios (Benimaclet, Campanar, Patraix, Benicalap) | Node `vm` load of `data.js`; filter `k='b'` and compare `properties.det.notas.verde` with `https://www.barriometro.com/geo/valencia.json` |
| Barriómetro nulls | 4: Benifaraig, Mauella, Les Cases de Bàrcena, El Saler | Same comparison |
| Barriómetro pages vs JSON | Pages agree with the barrio features (Benimaclet 2.1, Campanar 8.0, Patraix 6.2, Benicalap 4.5); the district features return 0.6 / 9.4 / 5.0 / 5.3 and must not be joined as barrio values | `https://www.barriometro.com/valencia/benimaclet/benimaclet/`, `.../campanar/campanar/`; `k` and `p` fields |
| `parks.js` meta | 6,441 features; build 2026-11-29; ODbL 1.0; min 200 m²; bbox covers all 87 | Node `vm` load of `parks.js` |
| `parks.js` kind counts | park 841, garden 838, grass 3,260, scrub 1,031, forest 72, meadow 39, wood 9, other 351 | Same |
| OSM coverage by barrio | 86/87 have ≥1 polygon by centroid; **Mauella** none; total centroid-in area 170.4 km² (Albufera 155.6 km²) | Point-in-polygon check with `data.js` + `parks.js` |
| Albufera overlap | 127.5 km² named + 27.7 km² unnamed nested `other` polygon | Same; bbox check |
| Official Espacios Verdes | **807** records; CC BY 4.0; modified 2026-11-24; `barrio`/`tipologia`/`sup_total_vegetacion` fields; barrio names dirty | CKAN `package_show`; MapServer `returnCountOnly` via proxy |
| Official Arbolado | **118,454** points; CC BY 4.0; modified 2026-10-14; `barrio`/`distrito`/species | Same |
| Padró 2025 | **88 xlsx** (87 populated + 1 empty `Port`); **759** El Palmar, **7,252** El Carme; sum **844,424** | `Barrios2026.zip` → `Distrito_19_Barrio_5.xlsx`, `Distrito_1_Barrio_3.xlsx`; `data.js` sum |
| City population 2026 | **858,178** at 01/01/2026 | <https://www.valencia.es/cas/estadistica/ultimos-datos> |
| Barriómetro population vs Padró | median ratio **0.985** over **83** barrios with both values; outliers Poble Nou **5.02×**, El Palmar **3.72×**, Beniferri **1.88×** | Barriómetro `pob` vs `pop2025_off` |

### 5.2 URLs and years used

- Barriómetro methodology, **2026-11-12**, accessed 2026-12-06: <https://www.barriometro.com/metodologia/>
- Barriómetro data, **2026-12-06** download: <https://www.barriometro.com/geo/valencia.json>
- Barriómetro legal notice: <https://www.barriometro.com/aviso-legal/>
- OSM copyright / ODbL: <https://www.openstreetmap.org/copyright>, <https://opendatacommons.org/licenses/odbl/1-0/>
- OSM tags: <https://wiki.openstreetmap.org/wiki/Tag:leisure%3Dpark>, <https://wiki.openstreetmap.org/wiki/Tag:leisure%3Dnature_reserve>
- València Espacios Verdes, **2026**: <https://opendata.vlci.valencia.es/dataset/espais-verds-espacios-verdes>; MapServer 8: <https://geoportal.valencia.es/server/rest/services/OPENDATA/MedioAmbiente/MapServer/8>
- València Arbolado, **2026**: <https://opendata.vlci.valencia.es/dataset/arbratge-arbolado>; MapServer 151: <https://geoportal.valencia.es/server/rest/services/OPENDATA/MedioAmbiente/MapServer/151>
- València Zonas Verdes (Planificación), **2026-09-29**: <https://opendata.vlci.valencia.es/dataset/zonas-verdes>
- Sentinel-2 mission, **2015–present**; L2A since 2018: <https://sentiwiki.copernicus.eu/web/s2-mission>; legal notice: <https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice>; CDSE: <https://dataspace.copernicus.eu/>
- Urban Atlas 2018, **2018**, 6-yearly: <https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2018>; archived page: <https://web.archive.org/web/20240926125224/https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2018>; data policy: <https://land.copernicus.eu/en/data-policy> (archived: <https://web.archive.org/web/20240926125224/https://land.copernicus.eu/en/data-policy>); DOI: <https://doi.org/10.2909/fb4dffa1-6ceb-4cc0-8372-1ed354c285e6>
- Padró per barris, **01/01/2025**: <https://www.valencia.es/estadistica/inf_dtba/2026/Barrios2026.zip>
- City population, **01/01/2026**: <https://www.valencia.es/cas/estadistica/ultimos-datos>
- GVA Infraestructura Verde: <https://mediambient.gva.es/es/web/planificacion-territorial-e-infraestructura-verde/infraestructura-verde>

---

## 6. Unverified / blockers

1. **Barriómetro's exact implementation is unpublished.** The tag filter, park assignment (clip/whole/buffer), sub-indicator weights and population denominator cannot be verified from the methodology page. The page's phrase is quoted; the rest is inference. This is a blocker for exact reproduction, not for a source-based recommendation.
2. **Barriómetro scores are proprietary.** No open licence for the compiled 0–10 values; only the underlying OSM data is ODbL. Do not ship them as open data without permission.
3. **Barriómetro's source mixes barrio and district features with 4 id collisions.** The 106-feature JSON has 87 barrios (`k='b'`) + 19 districts (`k='d'`); `benimaclet`, `campanar`, `patraix` and `benicalap` share ids. Join on `k='b'`; an id-only lookup returns the **district** values (0.6 / 9.4 / 5.0 / 5.3) instead of the barrio values (2.1 / 8.0 / 6.2 / 4.5). This is a join trap, not drift: **83/83 barrio values match**. The "2025" label is still unsupported by the page date (2026-11-12).
4. **Barriómetro's population differs from the municipal padró** for outliers (Poble Nou 5.02×, El Palmar 3.72×, Beniferri 1.88×). Use one denominator.
5. **Official València geoportal is unreachable directly from this environment.** Counts (807 / 118,454) were obtained through a text proxy; geometry download and per-barrio joins were not verified. Validate the join before production.
6. **Urban Atlas / CLMS site returned 503 on 2026-12-06.** Year/MMU/coverage/licence were read from the archived 2024 product page and data-policy page; the current product may have a newer version.
7. **No census-section geometries in the project.** A section-level access metric cannot be reproduced offline without INE section cartography; use barrio centroids now, upgrade later.
8. **Municipal statistical file licence is not explicit** on `Barrios2026.zip`; the city open-data portal uses CC BY 4.0, but the statistical office file itself does not state a licence (unverified). Attribute Ajuntament de València.

---

## 7. Files and production safety

- This memo: `docs/greenery/sources.md`.
- Machine-readable source list: `docs/greenery/sources.json`.
- Mapa's existing files (`docs/greenery/anomaly.md`, `anomaly.html`, `anomaly-data.js`, `tools/`) were **not modified** by this task.
- **Production files not modified:** `data.js`, `app.js`, `index.html`, `styles.css`, `parks.js`.
- **Git proof (run 2026-12-06):**
  - `git status --short` → `?? docs/greenery/` only (new analysis files; Mapa's files are inside the same untracked folder).
  - `git diff --stat` → empty.
  - `git diff --name-only -- data.js app.js index.html styles.css parks.js` → empty.
  - `git branch --show-current` → `main`; `git worktree list` → the project checkout **plus a pre-existing** `C:/Users/Ivan/Documents/Projects/valencia-map-design-4criteria 46d210f [design/weights-4criteria]`. That design worktree predates this task and was **not created or touched** by me; this task created no worktree and no branch.
- No push, no publish, no secrets.
