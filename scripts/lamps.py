"""Which poles carry a street lamp.

The council's contracts for the repair of street lighting (prozorro.gov.ua, buyer 04380711) name the streets:
  Tsentralna              91 pieces, about one per 52 m          UA-2017-04-27-000558-a
  Myru, Lesi Ukrainky     4095 m each, their whole length        UA-2018-02-19-000759-a, -000814-c
  Soborna 5 km, Molodizhna 4100 m                                UA-2018-05-23-000733-c, UA-2018-06-13-000084-c
  Molodizhna, Soniachna   29 and 19 pieces, 2866 m               UA-2017-06-08-001904-b, -07-07-001465-b, -11-20-000234-b
  Shevchenka and a short part of Nezalezhnosti, 572 m together   UA-2018-06-13-000161-a
Since 2023 the lamps are LED heads of 30 and 50 W on arms (UA-2023-11-28-012263-a, UA-2025-08-26-004402-a); on night photos
of October 2025 and April 2026 they shine cool white. No list of poles is published: the spacing on the streets without
a number of pieces, and the single lamps elsewhere (public buildings, bus stops, where two streets meet), are assumed."""
import math

# street: metres between lamps
LIT = {'вул. Центральна': 50, **dict.fromkeys(('вул. Миру', 'вул. Лесі Українки', 'вул. Соборна', 'вул. Молодіжна', 'вул. Сонячна', 'вул. Шевченка'), 70)}
PUBLIC = ('sq_east', 'sq_west', 'lyceum', 'school2', 'kg1', 'kg2', 'kg3', 'clinic')      # ids of big_buildings.py


def choose(poles, roads, named, places, stops):
    """poles: [x, z, angle, lamp]; named: {(uk, en, sure): lines}; places: outlines of public buildings; stops: points.
    Sets the lamp of each pole (0 or 1)."""
    from shapely.geometry import LineString, Point
    from shapely.strtree import STRtree
    rows = [(LineString(g), LIT[uk]) for (uk, _, _), lines in named.items() if uk in LIT for g in lines]
    lit = STRtree([g for g, _ in rows])
    streets = [(k, LineString(r['p'])) for k, r in enumerate(roads) if r['c'] <= 1 and len(r['p']) > 1]
    meets = []
    for i, (_, a) in enumerate(streets):
        for _, b in streets[i + 1:]:
            if a.distance(b) < 2:
                p = a.interpolate(a.project(Point(b.coords[0]))) if a.distance(Point(b.coords[0])) < a.distance(Point(b.coords[-1])) else a.interpolate(a.project(Point(b.coords[-1])))
                if all(math.dist((p.x, p.y), q) > 30 for q in meets):
                    meets.append((p.x, p.y))
    on = set()
    row = {}
    for i, p in enumerate(poles):
        pt = Point(p[0], p[1])
        k = lit.nearest(pt)
        if lit.geometries[k].distance(pt) < 9:
            row.setdefault(k, []).append((lit.geometries[k].project(pt), i))
        if any(q.distance(pt) < 24 for q in places) or any(math.dist(p[:2], q) < 25 for q in stops):
            on.add(i)
    for k, v in row.items():
        due = 0.0
        for at, i in sorted(v):
            if at >= due - 12:                                    # the pole nearest to where the next lamp is due
                on.add(i)
                due = max(due, at - 12) + rows[k][1]
    for q in meets:
        near = min(range(len(poles)), key=lambda i: math.dist(poles[i][:2], q))
        if math.dist(poles[near][:2], q) < 28:
            on.add(near)
    # no two lamps closer than 25 m
    kept = []
    for i in sorted(on):
        p = poles[i]
        if all(math.dist(p[:2], poles[j][:2]) > 25 for j in kept):
            kept.append(i)
    chosen = set(kept)
    for i, p in enumerate(poles):
        p[3] = int(i in chosen)
    return len(kept), len(meets)
