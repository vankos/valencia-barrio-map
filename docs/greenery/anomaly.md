# Greenery audit: the Barriometro anomaly, root cause and a proposed barrio green metric

**Project:** valencia-map — static map of 87 barrios of Valencia (Russian UI, GitHub Pages + local file).
**Date:** 6 December 2026. **Scope:** cartographic computation only; production files untouched.
**Deliverables:** this memo, `docs/greenery/anomaly.html`, `docs/greenery/tools/green-audit.js`, generated `docs/greenery/anomaly-data.js`.

## 1. What was computed and how

### Inputs (barrio level)

| Input | File / field | Year | Granularity | Source and licence |
|---|---|---|---|---|
| Barrio polygons | `data.js` → `window.VALENCIA_DATA.barrios` (87 features, WGS84) | boundaries as supplied | barrio | OpenStreetMap, © OSM contributors, **ODbL 1.0**, https://www.openstreetmap.org/copyright |
| Population | `data.js` → `properties.pop2025_off` | 2025-01-01 | barrio | Ajuntament de València, Padró per barris 2025 (`Barrios2026.zip`), https://www.valencia.es/estadistica/inf_dtba/2026/Barrios2026.zip (municipal open data; 87/87, sum 844 424) |
| Raw green score | `data.js` → `properties.det.notas.verde` | 2025 | barrio, 83/87 | Barriómetro, https://www.barriometro.com/metodologia/ (accessed 2026-12-06); no explicit licence stated on the methodology page |
| OSM green polygons | `parks.js` → `window.VALENCIA_PARKS` (6,441 features) | build 2026-11-29 | polygon, min 200 m² | OpenStreetMap via Overpass API, **ODbL 1.0**, https://opendatacommons.org/licenses/odbl/1-0/ |

### Method

1. **Projection.** Local equirectangular projection, `R = 6,371,008.8 m`, `lat0 = 39.47°N`. Area scale error is <0.2% across the city bbox. Barrio area is also checked against the official `surface_ha` (section 1.3).
2. **Intersection.** For each barrio and each green polygon, area is integrated with horizontal scanlines at **1 m** steps: intersections with all ring edges are computed exactly in x and filled by the even-odd rule; intervals are merged across polygons of a feature and across features of a layer before intersecting with the barrio. This handles `Polygon`, `MultiPolygon`, `GeometryCollection`, holes, and **overlapping green polygons without double counting**.
3. **Share.** `OSM green share = green area inside barrio / barrio polygon area`, both from the same projection. A second denominator using official `surface_ha` is reported as a sensitivity.
4. **m² per inhabitant.** `green area / pop2025_off`.
5. **Distances.** From the area-weighted barrio centroid to the nearest green polygon with area ≥1 ha (point-to-polygon distance, 0 if inside). Also from the barrio polygon to the nearest ≥1 ha green boundary (vertex sampling, 0 if the barrio touches or contains it).
6. **Turia / Albufera.** Turia = OSM features whose name matches `Túria/Turia` and `kind=park` (16 tram polygons, not the upstream `Parc Natural del Túria`). Albufera = the `Parc Natural de l'Albufera` feature. Presence is proved by **intersection area > 0**; adjacency by **boundary distance = 0**.
7. **Validation.** Scanline area vs shoelace area; barrio area vs `surface_ha`; feature area vs stored `properties.area`; shares over 100%; zero population; ring closure and MultiPolygon handling.

### Reproduce

```bash
node docs/greenery/tools/green-audit.js
# writes docs/greenery/anomaly-data.js; the prototype docs/greenery/anomaly.html reads it locally
node docs/greenery/tools/green-audit.js --dy=2   # optional coarser check
```

No dependencies; Node 18+; runtime ~3 s. The script reads `data.js` and `parks.js` read-only.

### 1.3 Validation numbers

| Check | Result |
|---|---|
| Barrios / OSM features | 87 / 6,441 |
| Sum of barrio polygon areas vs official `surface_ha` | **13,719.5 ha vs 13,050.8 ha (+5.12%)**; median barrio difference **1.08%** |
| Same excluding El Grau | **+0.58%** (El Grau OSM polygon 665.6 ha vs official 71.6 ha; it includes port/sea) |
| Scanline area vs shoelace area | **0.0001%** total; max barrio difference **0.055%** |
| Green area inside the 87 barrios | **6,396.1 ha** = 46.62% of the OSM barrio area |
| … of which Albufera | **5,743.5 ha** = 41.9% of the OSM barrio area |
| … other green (Turia, parks, gardens, forest, grass, scrub) | **652.5 ha** = **4.76%** |
| Park+garden only | **374.2 ha** = 2.7% |
| City m²/inhabitant, all green | **75.7** |
| City m²/inhabitant, excluding Albufera | **7.7** |
| City m²/inhabitant, park+garden only | **4.4** |
| Turia | 16 park features, **103.3 ha**; **≈103.3 ha inside barrios** (sum across barrios; 0.07 ha rounding/overlap) |
| Albufera | 12,698.4 ha total; **5,743.5 ha inside 5 barrios** |
| Max feature area vs stored `properties.area` | 0.683% |
| Shares >100% / zero population / bad rings | none / none / none (all rings closed; one barrio MultiPolygon: Arrancapins) |

**Geometry flags.** El Grau is the only severe outlier (829% area difference, port/sea included in the OSM polygon). La Malva-rosa and El Cabanyal also differ by ~15%, Beniferri by 12.5%, La Seu by 7.9%. This is a boundary-vintage difference, not a projection error: excluding El Grau, the totals agree to +0.58%. Shares use the OSM polygon area consistently, so the same spatial unit is used in numerator and denominator; the official-area share is in the generated data as `shareOfficialPct` for sensitivity.

**Data caveat.** The Albufera `leisure=nature_reserve` polygon covers the whole southern barrios, including the villages and the lagoon water. Therefore an all-green share near 100% for El Palmar / El Perellonet means “green/open-space polygon covers the barrio”, **not** “100% of the surface is vegetation”. The urban-green variants exclude `kind=other` (nature reserves) and are reported separately.

## 2. Current metric: what Barriómetro actually measures

Barriómetro’s methodology page (https://www.barriometro.com/metodologia/, accessed 2026-12-06) says:

> «zonas verdes (metros de parque por vecino y distancia a un parque de más de 1 ha)»
> «Las distancias (metro, farmacia, parque…) se miden en línea recta desde el centro de cada sección hasta el punto más cercano y se promedian según cuánta gente vive en esa sección.»

And for the 0–10 notes: each indicator is converted to a **within-city rank** (“el mejor saca un 10 y el peor un 0”). So the published green score is:

- **barrio-level**, but computed from **census-section centroids** and population-weighted;
- **relative within Valencia**, not an absolute green area;
- a rank of two components: **park m² per resident** and **straight-line distance to a park >1 ha**;
- OSM-based; the methodology does not say which OSM tags count as a park.

The data show which tag set is actually used. Reconstructing the score as an equal-weight rank of m²/inhabitant and inverse distance gives:

| Park definition | Spearman with raw score (83 barrios) |
|---|---|
| **park + garden** | **0.901** |
| park only | 0.766 |
| all green except nature reserves | 0.672 |
| all OSM green (including Albufera) | 0.540 |

A proxy with only m²/inhabitant has ρ = 0.743 (park+garden), only distance has ρ = −0.695; together 0.901. This is strong evidence that Barriómetro counts **park/garden polygons**, not `leisure=nature_reserve` (the Albufera), and that the anomaly is a **definition-of-park** effect. The exact tag filter is an **inference from the fit**, not a published statement.

## 3. Five examples (computed, not copied)

`Turia present` = Turia area inside the barrio >0 or boundary distance 0; `Albufera present` = Albufera area inside >0. Raw score is the Barriómetro 2025 value. Proposed is the recommended metric (section 6).

| Barrio | Role | Raw 0–10 | OSM green share, % | m²/inhab, all green | Population 2025 | Surface, ha (OSM) | Centroid → ≥1 ha, m | Boundary → ≥1 ha, m | Turia / Albufera | Proposed | Rank raw → proposed (83) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| **La Petxina** | Turia-adjacent, low raw | 3.9 | 11.963 | 3.86 | 15,622 | 50.468 | 367.2 | **0** | **Turia 4.206 ha** | 6.87 | 56 → 29 (+27) |
| **Arrancapins** | Turia-adjacent, low raw | 2.6 | 2.380 | 0.88 | 23,611 | 87.569 | 595.4 | **0** | **Turia 0.017 ha** (boundary 0) | 4.57 | 71 → 63 (+8) |
| **El Palmar** | green periphery, Albufera | 0.2 | 100.000 | 48,394.05 | 759 | 3,673.109 | **0** | **0** | **Albufera 3,673.108 ha** | 10.00 | 82 → 4.5 (+77.5) |
| **El Perellonet** | green periphery, Albufera | 0.1 | 99.911 | 3,172.01 | 1,596 | 506.706 | **0** | **0** | **Albufera 506.253 ha** | 10.00 | 83 → 4.5 (+78.5) |
| **La Seu** | built-up centre, high raw | 8.8 | 14.084 | 10.26 | 3,275 | 23.859 | 235.8 | **0** | **Turia 3.026 ha** | 7.38 | 7.5 → 24 (−16.5) |

The Turia feature set is selected by name, but adjacency is proved from the polygons: La Petxina contains 4.206 ha of Turia park; Arrancapins touches the Turia boundary and contains a 0.017 ha sliver. El Palmar and El Perellonet contain the Albufera polygon. La Seu contains 3.026 ha of Turia; its 14.08% total green share is essentially all park+garden (14.08%), i.e. the Turia strip, so the built-up remainder has almost no OSM green — the “barren centre” case is real for the built fabric, but the score sees the park on its edge.

For comparison, the user-cited barrios that are *near but not inside* the Turia:

| Barrio | Raw | OSM share % | m²/inhab | Turia boundary distance, m | Proposed |
|---|---:|---:|---:|---:|---:|
| Sant Antoni | 1.5 | 2.708 | 0.65 | 423.9 | 2.61 |
| Benimaclet | 2.1 | 3.003 | 0.97 | 699.1 | 3.16 |
| La Creu Coberta | 2.0 | 1.903 | 1.17 | 1,976.5 | 4.23 |

So the broad user statement is partly right: the **Albufera** cases are a real, large anomaly. The Turia cases are mixed: 21 barrios touch or contain the Turia and their mean raw score is **6.72** (median 7.0), so Turia adjacency is generally rewarded; the low cases are barrios that contain only a small Turia sliver or whose centroid is far from it.

## 4. Root cause, with numbers

### 4.1 Correlations with the raw Barriómetro score (83 scored barrios)

| Variable | Pearson | Spearman |
|---|---:|---:|
| OSM green share, **all** | **−0.080** | **0.520** |
| OSM green share, excluding nature reserves | 0.720 | 0.744 |
| OSM green share, **park+garden** | **0.723** | **0.767** |
| OSM green share, park only | 0.680 | 0.731 |
| m²/inhab, all green | **−0.248** | **0.349** |
| m²/inhab, park+garden | 0.640 | 0.743 |
| m²/inhab, park only | 0.633 | 0.777 |
| Population 2025 | 0.017 | 0.103 |
| Density 2025 | −0.158 | −0.155 |
| Barrio area, ha | −0.282 | 0.020 |
| Centroid distance to park+garden ≥1 ha | −0.466 | **−0.695** |
| Centroid distance to any green ≥1 ha | −0.407 | −0.474 |
| Boundary distance to park+garden ≥1 ha | −0.316 | −0.689 |

Partial correlations (83 barrios): score ↔ park+garden share, controlling centroid distance to ≥1 ha green = **0.648**; score ↔ distance, controlling park+garden share = **−0.413**. Both components matter, area more than distance.

### 4.2 Mechanism

**The score is a within-city rank of park+garden m² per resident and distance to a park >1 ha, computed from census-section centroids. It is not a measure of all green area, and it is not driven by population.** Population and density are essentially uncorrelated with the score (ρ = 0.10 and −0.16). The population denominator matters only through the m²/resident component; the decisive difference is the **numerator**:

| Barrio | All-green m²/person | park+garden m²/person | Ratio |
|---|---:|---:|---:|
| El Palmar | 48,394.05 | 0.71 | ~68,000× |
| El Perellonet | 3,172.01 | 0.49 | ~6,500× |
| Pinedo | 2,394.71 | 1.81 | ~1,300× |
| La Petxina | 3.86 | 3.84 | 1.0× |
| La Seu | 10.26 | 10.26 | 1.0× |

**Turia.** 103.3 ha of Turia park polygons, ≈103.3 ha inside the 87 barrios. The Turia trams are `kind=park`, so they are counted — but only the area inside the barrio polygon. La Petxina has 4.206 ha of Turia inside (8.3% of the barrio; total green share 12.0%) yet scores only 3.9 because it has 3.86 m²/person and its centroid is 367 m from the nearest ≥1 ha park. El Carme (6.988 ha Turia, 12.53 m²/person) scores 9.2; La Seu (3.026 ha, 10.26 m²/person) 8.8. The same park produces very different barrio scores depending on how much of it falls inside the barrio and how many residents share it.

**Albufera.** 5 barrios contain the Albufera polygon: El Palmar, El Perellonet, Pinedo, El Saler, El Castellar-l’Oliveral. Together 5,743.5 ha = **41.9% of the 87-barrio area**. Four have a raw score: 0.1, 0.2, 0.9, 0.9 (mean 0.53). Their park+garden share is 0.001–0.168%, so the numerator is almost zero. The Albufera is `leisure=nature_reserve` (`kind=other` in `parks.js`) and does not enter the park+garden proxy that reproduces the score at ρ = 0.90.

**Rank scale.** The 0–10 score is a city rank; the worst barrio gets ~0 by construction. 16 barrios are below the 2/10 green gate. A low score therefore means “low within Valencia”, not “no green”, which is exactly why 100% green surroundings can coexist with 0.1.

### 4.3 Most affected barrios (rank shifts, raw → proposed, 83 scored)

| Barrio | Raw | Proposed | Rank old → new | Δ |
|---|---:|---:|---|---:|
| El Perellonet | 0.1 | 10.00 | 83 → 4.5 | +78.5 |
| El Palmar | 0.2 | 10.00 | 82 → 4.5 | +77.5 |
| Pinedo | 0.9 | 10.00 | 80.5 → 4.5 | +76.0 |
| El Castellar-l’Oliveral | 0.9 | 8.11 | 80.5 → 16 | +64.5 |
| La Torre | 2.1 | 6.78 | 75.5 → 30 | +45.5 |
| La Petxina | 3.9 | 6.87 | 56 → 29 | +27.0 |
| Carpesa | 4.4 | 2.21 | 43 → 81 | −38.0 |
| Ciutat Universitària | 6.9 | 5.45 | 18.5 → 49 | −30.5 |
| Borbotó | 4.0 | 1.81 | 54 → 82 | −28.0 |
| El Pilar | 4.8 | 4.33 | 38.5 → 66 | −27.5 |
| La Carrasca | 8.9 | 6.55 | 5.5 → 33 | −27.5 |

Ranks are average ranks within ties; nine of the 87 barrios hit the 10.0 cap (eight among the 83 that have a raw score), so the capped barrios share rank 4.5 in the 83-barrio ranking.

## 5. Alternative metrics (computed on the same 87 barrios)

Let `share` = all OSM green share, `urbanShare` = share excluding `kind=other` (nature reserves), `d` = boundary distance to the nearest ≥1 ha green polygon (m), `d_c` = centroid distance.

| Key | Formula | Coverage | Median / below 2 / at 10 | La Petxina · Arrancapins · El Palmar · El Perellonet · La Seu | Tradeoffs |
|---|---|---|---:|---|---|
| `sharePct` | percentile (0–10, midrank) of `share` | 87 | 5.00 / 17 / 0 | 6.61 · 1.32 · 9.94 · 9.83 · 7.18 | Pure physical share; no access; Arrancapins stays low despite touching the Turia. |
| `m2Pct` | percentile of `share × area / pop` | 87 | 5.00 / 18 / 0 | 3.97 · 0.98 · 9.94 · 9.71 · 6.38 | Population denominator; favours low-density rural barrios; Arrancapins still low. |
| **`composite`** | **`0.6 × 10·min(1, share/0.25) + 0.4 × 10·max(0, 1−d/500)`** | **87** | **5.92 / 4 / 9** | **6.87 · 4.57 · 10.00 · 10.00 · 7.38** | **Recommended: area + access; the anomaly disappears; but the 25% cap creates nine 10s and access is binary for the 55 barrios that touch a ≥1 ha green polygon.** |
| `compositeUrban` | same, `urbanShare` instead of `share` | 87 | 5.51 / 5 / 5 | 6.87 · 4.55 · 4.28 · 3.88 · 7.38 | Does not count lagoon water/village inside the reserve as lawn; El Palmar falls to 4.28. Useful sensitivity, not the primary metric. |

`sharePct` and `m2Pct` have identical percentile distributions by construction (median 5.0, p10 0.98, p90 8.91, 17–18 below 2), so their difference is only the ordering of barrios, not the shape. `composite`: p10 3.16, median 5.92, p90 9.50, 9 barrios at the 10.0 cap. `compositeUrban`: p10 3.03, median 5.51, p90 8.28, 5 at the cap.

**NDVI option (defined, not computed).** Sentinel-2 L2A, 10 m, Copernicus, 2024–2026, free/open (Copernicus Data Space licence); barrio mean NDVI = area-weighted mean of cloud-masked summer composites inside the barrio polygon, converted to 0–10 by percentile. It would measure vegetation rather than park polygons and would treat the Albufera’s rice fields and marshes properly, but it needs a new offline raster pipeline and does not fix access. **No NDVI value is reported here**; no data was fabricated.

## 6. Recommendation and expected effect

### 6.1 Formula and display

```
green_cover = 10 × min(1, OSM green share / 0.25)
access      = 10 × max(0, 1 − boundary distance to ≥1 ha green / 500)
green_new   = 0.6 × green_cover + 0.4 × access
```

- Use `green_new` for the green layer and for `life_parts.green` (converted to a percentile over the 83 complete barrios, exactly as today).
- In the barrio card show the **two parts separately**: “green cover 18% / access 240 m”. The single score is for colour and the life index; the two parts explain it.
- Keep Barriómetro as a historical cross-check: rename the field to `verde_barriometro` (or add it) and keep it in the card/table, clearly labelled “Barriómetro 2025, old access rank”. Do not delete it.
- Parameters 25% and 500 m are policy choices, not measurements. The script has them in one line; a sensitivity run with 30% / 300 m is cheap.

### 6.2 The five examples

| Barrio | Raw | New | Rank old → new | Green gate <2/10 |
|---|---:|---:|---|---|
| La Petxina | 3.9 | 6.87 | 56 → 29 | no → no |
| Arrancapins | 2.6 | 4.57 | 71 → 63 | **yes → no** |
| El Palmar | 0.2 | 10.00 | 82 → 4.5 | **yes → no** |
| El Perellonet | 0.1 | 10.00 | 83 → 4.5 | **yes → no** |
| La Seu | 8.8 | 7.38 | 7.5 → 24 | no → no |

Life percentile old → new: La Petxina 3.31 → 6.61; Arrancapins 1.51 → 2.70 (crosses the gate); El Palmar 0.18 → 9.48; El Perellonet 0.06 → 9.48; La Seu 9.16 → 7.18.

### 6.3 Effect on the 87

- **Top 10 set changes.** New entrants: Beniferri, El Palmar, El Perellonet, Pinedo, Sant Pau. Leavers: Ciutat de les Arts i de les Ciències, Na Rovella, La Carrasca, La Seu, La Xerea.
- **Bottom 10 set changes.** Leaving: El Palmar, El Perellonet, Pinedo, El Castellar, La Creu Coberta, La Torre, L’Hort de Senabre. Entering: Borbotó, Carpesa, El Mercat, La Llum, La Creu del Grau, Camí Fondo, El Calvari.
- **Green gate.** 16 → 17 barrios below 2/10; 21 crossings (11 enter, 10 leave). The four Albufera barrios with a raw score leave the gate; several dense central/eastern barrios enter.
- **Life index.** Recomputing `life_score` with the new green percentile, same weights and gates: Spearman old/new **0.946**; **4 barrios enter the top third** (La Petxina, Morvedre, Jaume Roig, Arrancapins) and **4 leave** (El Pilar, La Roqueta, Patraix, Benimàmet); **16 barrios change colour**. This is a visible but not destructive correction.
- **Keep Barriómetro?** Yes, as a cross-check. It is a valid relative measure of *park access*; it is not a measure of green area. The new metric should carry the map and the life index; Barriómetro stays as the “old access rank” column.

## 7. Limits and things a reviewer should check

1. **Albufera polygon semantics.** The `leisure=nature_reserve` polygon includes the lagoon water and the villages. All-green share is therefore “green/open-space cover”, not vegetation cover. The `compositeUrban` sensitivity (4.28 for El Palmar) is the conservative alternative.
2. **Park definition is inferred.** The ρ = 0.901 fit to park+garden is statistical evidence, not a published Barriómetro tag filter. Datos should confirm the source/method; if Barriómetro uses a different park layer, the mechanism claim should be softened.
3. **El Grau geometry.** OSM polygon 665.6 ha vs official 71.6 ha (port/sea). The share is computed inside the OSM polygon; the official-area share is provided as a sensitivity. Excluding El Grau, total areas agree to +0.58%.
4. **Centroid access vs boundary access.** The examples report both. The recommended access uses the boundary because centroid distance penalises large barrios (Benimaclet 500 m centroid, 196 m boundary; Arrancapins 595 m centroid, 0 m boundary). The centroid is still the correct measure for the Barriómetro comparison.
5. **Distance raster/vertex approximation.** Boundary distance uses vertex sampling of both polygons; a shared edge with no near vertices could be missed by a few metres, which is immaterial at the 500 m scale.
6. **1 m scanline.** Exact in x, 1 m in y; total area checks against shoelace at 0.0001% and max barrio 0.055%. A 2 m run (`--dy=2`) is a quick sanity check.
7. **No NDVI, no new data.** The memo does not invent vegetation values; the NDVI option is a defined future pipeline.

## 8. Files and production safety

| File | Purpose |
|---|---|
| `docs/greenery/tools/green-audit.js` | reproducible computation, no dependencies, reads `data.js` / `parks.js` read-only, writes `anomaly-data.js` |
| `docs/greenery/anomaly-data.js` | generated data for the prototype (87 rows, correlations, ranks, gate effect) |
| `docs/greenery/anomaly.html` | offline prototype: 5-example table, correlations, alternatives, recommendation, sortable 87-row table; no CDN, no network |
| `docs/greenery/anomaly.md` | this memo |

**Production untouched.** `data.js`, `app.js`, `index.html`, `styles.css`, `parks.js` were not modified. `git status --short` shows only `?? docs/greenery/`. No push, no publish, no secrets.

**Blockers:** none. The only open item for QA/Faro: confirm the Barriómetro park-tag inference against the source (section 7.2), and decide whether the display uses all-green or urban-green for the area part.
