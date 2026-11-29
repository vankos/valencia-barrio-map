#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
noise-end.py — шум END/MER 4-й фазы по баррио Валенсии: доля ЖИЛЬЯ и доля площади.

Что считает
-----------
1) По жилью (основной показатель): доля квартир баррио, у фасадов зданий которых
   уровень шума контура ≥ порога (Lden 65 дБ днём, Ln 55 дБ ночью).
   Приёмники — точки каждые `--step` м в `--offset` м от контура здания
   (расстановка в духе CNOSSOS-EU); точки, попадающие внутрь соседнего здания
   (глухие стены), отбрасываются. Квартиры здания (numberOfDwellings Кадастра)
   делятся поровну между его свободными приёмниками; уровень приёмника — полоса
   контура END, в которую он попал. Здание относится к баррио по точке на
   поверхности.
2) По площади (вторичный показатель): доля площади баррио в контурах ≥65 дБ Lden
   и ≥55 дБ Ln, плюс покрытие контурами (area-weighted).

Источники и скачивание
----------------------
* END, 4-я фаза, SICA / MITECO — GeoPackage города:
  https://sicaweb.miteco.gob.es/datos-geoespaciales/4a-fase/
  слой: SPA_DF4_8_4F_AGG_AytVAL_2022.gpkg
  таблицы: NoiseContours_allSourcesInAgglomeration_Lden / _Lnight
* Кадастр INSPIRE Buildings, municipio 46900 València (numberOfDwellings):
  https://www.catastro.hacienda.gob.es/INSPIRE/buildings/46/ES.SDGC.bu.atom_46.xml
  файл: A.ES.SDGC.BU.46900.zip → A.ES.SDGC.BU.46900.building.gml
* Границы баррио: barrio_geom.json (GeoJSON-геометрии WGS84, поля id/n/d).

Запуск
------
  python tools/noise-end.py \
      --gpkg   path/to/SPA_DF4_8_4F_AGG_AytVAL_2022.gpkg \
      --buildings path/to/A.ES.SDGC.BU.46900.building.gml \
      --barrios path/to/barrio_geom.json \
      --out    path/to/noise-end.json

Зависимости: numpy, shapely 2.x, pyproj, lxml.
"""

import argparse
import json
import os
import re
import sqlite3
import time

import numpy as np
import shapely
from lxml import etree
from pyproj import Transformer
from shapely import wkb
from shapely.geometry import Polygon, shape
from shapely.ops import transform


def gpkg_geom(blob):
    """Геометрия из GeoPackage BLOB (GP-заголовок + WKB)."""
    if blob is None:
        return None
    b = bytes(blob)
    if b[:2] != b'GP':
        return wkb.loads(b)
    flags = b[3]
    empty = (flags >> 4) & 1
    env = (flags >> 1) & 7
    env_len = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get(env, 0)
    off = 8 + env_len
    if empty:
        return None
    return wkb.loads(b[off:])


def load_bands(gpkg, table):
    """Словарь: категория полосы -> геометрия контура."""
    out = {}
    con = sqlite3.connect(gpkg)
    try:
        cur = con.cursor()
        for cat, geom in cur.execute(f'select category, geom from "{table}"'):
            g = gpkg_geom(geom)
            if g is not None and not g.is_empty:
                out[cat] = g
    finally:
        con.close()
    return out


def cat_min(cat):
    """Нижняя граница полосы: Lden5054 -> 50, LdenGreaterThan75 -> 75, LdenLowerThan40 -> 0."""
    m = re.search(r'(\d+)$', cat)
    if 'GreaterThan' in cat:
        return int(m.group(1))
    if 'LowerThan' in cat:
        return 0
    digits = re.search(r'(\d{4})$', cat)
    return int(digits.group(1)[:2]) if digits else 0


def load_barrios(path):
    barrios = json.load(open(path, encoding='utf-8'))
    tr = Transformer.from_crs(4326, 3035, always_xy=True)
    for b in barrios:
        g = shape(b['geometry'])
        if not g.is_valid:
            g = shapely.make_valid(g)
        b['geom'] = transform(tr.transform, g)
        b['area'] = b['geom'].area
    return barrios


def area_shares(barrios, bands, thresholds, key):
    """Доли площади баррио в полосах ≥ порога и покрытие контурами (area-weighted)."""
    for b in barrios:
        vals = {}
        total = 0.0
        for cat, g in bands.items():
            inter = b['geom'].intersection(g)
            a = inter.area if not inter.is_empty else 0.0
            vals[cat] = a
            total += a
        b[key + '_cov'] = total / b['area'] * 100 if b['area'] else 0.0
        for th in thresholds:
            b[f'{key}_ge{th}'] = (
                sum(a for cat, a in vals.items() if cat_min(cat) >= th) / total * 100
                if total else 0.0
            )
    return barrios


def load_buildings(gml):
    """Здания Кадастра: геометрии (EPSG:25830) и numberOfDwellings."""
    geoms, dw = [], []

    def lname(e):
        return etree.QName(e).localname

    for _, el in etree.iterparse(gml, events=('end',), tag='{*}Building'):
        d = 0
        polys = []
        for c in el.iter():
            n = lname(c)
            if n == 'numberOfDwellings' and c.text:
                d = int(c.text)
            elif n == 'PolygonPatch':
                ext = None
                holes = []
                for r in c.iter():
                    if lname(r) == 'posList':
                        a = np.array(r.text.split(), float).reshape(-1, 2)
                        if lname(r.getparent().getparent()) == 'exterior':
                            ext = a
                        else:
                            holes.append(a)
                if ext is not None and len(ext) >= 4:
                    polys.append(Polygon(ext, [h for h in holes if len(h) >= 4]))
        if polys:
            geoms.append(shapely.union_all(polys) if len(polys) > 1 else polys[0])
            dw.append(d)
        el.clear()
        while el.getprevious() is not None:
            del el.getparent()[0]

    g = shapely.make_valid(np.array(geoms, dtype=object))
    dw = np.array(dw)
    tr = Transformer.from_crs(25830, 3035, always_xy=True)
    g = shapely.transform(g, lambda xy: np.column_stack(tr.transform(xy[:, 0], xy[:, 1])))
    return g, dw


def receiver_levels(gpkg, g, dw, step, offset):
    """Приёмники у фасадов, их уровни Lden/Ln и вес квартир."""
    idx = np.where(dw > 0)[0]
    lines = shapely.boundary(shapely.buffer(g[idx], offset, join_style='mitre'))
    pts, owner = [], []
    for k, line in zip(idx, lines):
        length = line.length
        n = max(4, int(length // step))
        p = shapely.line_interpolate_point(line, np.linspace(0, length, n, endpoint=False))
        pts.extend(p)
        owner.extend([k] * n)
    pts = np.array(pts, dtype=object)
    owner = np.array(owner)

    tree = shapely.STRtree(g)
    inside, _ = tree.query(pts, predicate='within')
    blocked = np.zeros(len(pts), bool)
    blocked[inside] = True

    def levels(table):
        bands = load_bands(gpkg, table)
        parts, lv = [], []
        for cat, geom in bands.items():
            for p in shapely.get_parts(geom):
                parts.append(p)
                lv.append(cat_min(cat))
        lv = np.array(lv)
        t = shapely.STRtree(parts)
        a, b = t.query(pts, predicate='within')
        out = np.full(len(pts), -1)
        np.maximum.at(out, a, lv[b])
        return out

    ld = levels('NoiseContours_allSourcesInAgglomeration_Lden')
    ln = levels('NoiseContours_allSourcesInAgglomeration_Lnight')

    ok = ~blocked & (ld >= 0)
    w = np.zeros(len(pts))
    cnt_free = np.bincount(owner[ok], minlength=len(g))
    cnt_all = np.bincount(owner, minlength=len(g))
    use_all = cnt_free[owner] == 0
    w[ok] = dw[owner[ok]] / cnt_free[owner[ok]]
    w[use_all] = dw[owner[use_all]] / cnt_all[owner[use_all]]
    return ld, ln, owner, w, int(((cnt_free == 0) & (dw > 0)).sum())


def main():
    ap = argparse.ArgumentParser(description='END 2022: доля жилья и площади баррио в контурах шума')
    ap.add_argument('--gpkg', required=True, help='GeoPackage END 4-й фазы')
    ap.add_argument('--buildings', required=True, help='A.ES.SDGC.BU.46900.building.gml')
    ap.add_argument('--barrios', required=True, help='barrio_geom.json (WGS84)')
    ap.add_argument('--out', required=True, help='выходной JSON')
    ap.add_argument('--step', type=float, default=3.0, help='шаг приёмников, м (по умолчанию 3)')
    ap.add_argument('--offset', type=float, default=1.0, help='отступ приёмников от фасада, м (по умолчанию 1)')
    args = ap.parse_args()

    t0 = time.time()
    barrios = load_barrios(args.barrios)
    if len(barrios) != 87:
        raise SystemExit(f'ожидалось 87 баррио, найдено {len(barrios)}')

    # 1) площадь: контуры против границ баррио
    area_shares(barrios, load_bands(args.gpkg, 'NoiseContours_allSourcesInAgglomeration_Lden'), (55, 60, 65, 70, 75), 'lden')
    print('Lden area done', round(time.time() - t0, 1), 's')
    area_shares(barrios, load_bands(args.gpkg, 'NoiseContours_allSourcesInAgglomeration_Lnight'), (50, 55, 60, 65, 70), 'ln')
    print('Ln area done', round(time.time() - t0, 1), 's')

    # 2) жильё: здания, приёмники, уровни
    g, dw = load_buildings(args.buildings)
    print('buildings', len(g), 'with dwellings', int((dw > 0).sum()), 'dwellings', int(dw.sum()),
          round(time.time() - t0), 's')
    ld, ln, owner, w, fallback = receiver_levels(args.gpkg, g, dw, args.step, args.offset)
    print('receivers levels done', round(time.time() - t0), 's')
    print('buildings without free facade (fallback)', fallback)

    # 3) здание -> баррио по точке на поверхности
    tr = Transformer.from_crs(4326, 3035, always_xy=True)
    bg = [
        shapely.make_valid(shapely.transform(shape(b['geometry']),
                                            lambda xy: np.column_stack(tr.transform(xy[:, 0], xy[:, 1]))))
        for b in barrios
    ]
    gi, bi = shapely.STRtree(bg).query(shapely.point_on_surface(g), predicate='within')
    bar_b = np.full(len(g), -1)
    bar_b[gi] = bi
    bar = bar_b[owner]
    ins = bar >= 0

    tot = w[ins].sum()
    print('CITY dwellings-weighted: Lden>=65 %.1f%%  Ln>=55 %.1f%%' % (
        w[ins & (ld >= 65)].sum() / tot * 100,
        w[ins & (ln >= 55)].sum() / tot * 100,
    ))

    out = []
    for k, b in enumerate(barrios):
        s = bar == k
        d = w[s].sum()
        out.append({
            'id': b['id'], 'n': b['n'], 'd': b.get('d'),
            'area_km2': b['area'] / 1e6,
            'dwell': int(round(d)),
            'dw_lden65': round(float(w[s & (ld >= 65)].sum() / d * 100), 1) if d else None,
            'dw_ln55': round(float(w[s & (ln >= 55)].sum() / d * 100), 1) if d else None,
            'dw_lden70': round(float(w[s & (ld >= 70)].sum() / d * 100), 1) if d else None,
            'dw_ln60': round(float(w[s & (ln >= 60)].sum() / d * 100), 1) if d else None,
            'area_lden65': round(b['lden_ge65'], 1),
            'area_ln55': round(b['ln_ge55'], 1),
            'area_cov': round(b['lden_cov'], 1),
        })

    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=0)

    cov = np.array([x['area_cov'] for x in out])
    print('area coverage: min %.1f median %.1f max %.1f; <90%%: %d' % (
        cov.min(), np.median(cov), cov.max(), int((cov < 90).sum())))
    print('done', round(time.time() - t0), 's ->', args.out)


if __name__ == '__main__':
    main()
