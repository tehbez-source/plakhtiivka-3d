"""Road surface by OpenStreetMap way, with the evidence behind it.

Codes (web/src/roads.js): 0 good asphalt, 4 old patched asphalt, 1 crushed stone, 5 graded earth street,
2 field track with grass between the ruts, 3 paving.

Sources
 * Public procurement records of Plakhtiivka village council (prozorro.gov.ua, buyer code 04380711):
     2026-05  pothole repair of asphalt: Soborna, Lesi Ukrainky, Myru, Soniachna (UA-2026-05-22-006025-a, -007723-a, ...)
     2026-04  grading, i.e. the street is not paved: Myru 175-297, Molodizhna 1-53, Nezalezhnosti 2-54 and 65-119,
              Shevchenka 1-50, two lanes (UA-2026-04-09-011086-a, -011383-a, -011711-a, -011737-a, -011909-a)
     2022-10  asphalt laid on the lane between Tsentralna and Soniachna (UA-2022-10-27-010651-a)
   House numbers of public buildings tie the street names to the geometry: Tsentralna 167 and 305 (schools),
   Soborna 57/6 (school 2) and 138 (kindergarten 1), Nezalezhnosti 122a (clinic), Shevchenka 52 (culture house).
   Which way carries which name is deduced from those numbers; OpenStreetMap names only Tsentralna.
 * Esri World Imagery of 9 March 2024 (WorldView-3, 0.31 m) and the Wayback release of 15 March 2023, captured on 29 April 2018:
   asphalt reads grey-violet and even, crushed stone pale grey, earth tan with two ruts.
"""
import json
from pathlib import Path

# way id -> code, or a function of (lat, lon) where the surface changes along the way
SURFACE = {
    # highways
    '231667201': 0, '61730879': 0, '161757682': 0, '822803283': 4,
    # Tsentralna
    '1079101362': 0, '1079101364': 0,
    't_west_road': 5, 't_nw': 5,
    '161757683': lambda la, lo: 5 if la > 46.1150 else 4,
    '1079101322': 4,
    # Soniachna, Soborna, Lesi Ukrainky (west), Myru
    '233962816': 4,
    '233964628': lambda la, lo: 5 if la < 46.0800 else 4,
    '233964636': 4,
    '233964631': 4,
    '233962812': 1,   # Lesi Ukrainky north: not in the grading tenders, colour like the crushed-stone streets
    # graded by the council
    '233965708': 5, '233965698': 5, '233964635': 5, '823199087': 5, '233965707': 5,
    # other long streets, from the imagery
    '233962822': lambda la, lo: 5 if la > 46.1000 else 1,   # Myru: graded from house 175 on
    '233963682': 1, '233962817': 1, '233962814': 1, '233962819': 1, '233962820': 1, '233962821': 5,
    # centre and cross streets
    '233962815': 4, '856264356': 4, '856264357': 4, '856264358': 5, '856264360': 4, '856264359': 4, '856264361': 4,
    '233962813': lambda la, lo: 4 if lo > 29.7205 else 5,
    '1079101319': 4, '1079101320': 5, '1079101321': 4, '1079101323': 4, '1079101324': 4, '1079101328': 4,
    '1079101325': 1, '1079101315': 5, '1079101316': 2, '1079101318': 2, '1079101326': 5,
    '233963676': 1, '233963677': 2, '233963678': 1, '233963679': 1, '233963680': 5, '233963681': 2,
    '233964630': 1, '233964637': 5, '233965700': 1, '233965701': 1, '233965702': 5, '233965703': 5,
    '233965706': 5, '823199091': 1, '823199094': 1,
    # field roads
    '1079101340': 5, '1079101341': 5, '1079101360': 5, '1079101365': 5, '1079101366': 5, '1079101372': 5,
}
# what the tenders tell, for measure_surfaces.py: 1 asphalt, 0 earth, by latitude
TENDERS = {
    **dict.fromkeys(('233962816', '233964636', '233964631', '1079101362', '1079101364'), lambda la: 1),
    '233964628': lambda la: 1 if la > 46.0803 else None,
    **dict.fromkeys(('233965708', '233965698', '233964635', '823199087', '233965707'), lambda la: 0),
    '233962822': lambda la: 0 if la > 46.1003 else None,
}
# these keep the code of SURFACE whatever the colour: highways, streets of the tenders, the short streets of the centre
FIXED = {*TENDERS, '231667201', '61730879', '161757682', '161757683', '233962815', '856264356', '856264357',
         '1079101323', '1079101328'}
# points (local metres) that a road passes where it hardly differs from the field beside it
PINS = {'1079101332': [(-337 + x, -463 + z) for x, z in ((-70, -25), (-30, -9.5), (0, 3.5), (20, 13.5), (40, 23), (52, 30))],
        '233964634': [(-816 + x, -67 + z) for x, z in ((-20, -17), (-5, -11.5), (10, -6.5), (22, -3), (32, 1))]}
BY_CLASS = dict(trunk=0, secondary=0, tertiary=4, unclassified=1, residential=1, service=2, track=2, path=2)

# plausible visible width per surface, metres: (smallest, largest, when nothing could be measured)
WIDTH = {0: (6.0, 10.5, 7.5), 4: (4.2, 9.5, 6.0), 1: (3.4, 9.0, 5.0), 5: (3.4, 12.0, 5.0), 2: (2.4, 5.0, 3.0), 3: (2.0, 3.0, 2.2)}
MAIN_HIGHWAY_WIDTH = 9.0


# Street names. OpenStreetMap names only Tsentralna; the postcode directories list eight streets for the village
# (Lesi Ukrainky, Myru, Molodizhna, Nezalezhnosti, Sobornosti, Soniachna, Tsentralna, Shevchenka). They are tied to
# the geometry by addresses with known positions and by house numbers (about 12-15 m of street per number):
#   Tsentralna      Lenina (its old name) 169 and Tsentralna 108a parcel points; schools No. 167 and 305
#   Soniachna       parcel locker at No. 61a (46.086151, 29.714856)
#   Soborna         kindergarten No. 138 at its end
#   Shevchenka      House of Culture No. 52, a street of 600 m, graded numbers 1-50
#   Myru            numbers 1-297 fit 4.4 km; grading of 175-297 is the unpaved north; kindergarten 134/6
#   Nezalezhnosti   clinic No. 122a near its north end
#   Molodizhna, Lesi Ukrainky: by neighbourhood and length, confirmed by the user on 2026-12-24
#   Also: the district register of shelters of 2023 (bd-rda.od.gov.ua) puts Myru 134b and 140 at kindergarten No. 2,
#   Soborna 61, 70 and Soniachna 57 at school No. 2; dom.ria.com pairs old and new names (Kirova = Soniachna,
#   Kuibysheva = Soborna, Sverdlova = Nezalezhnosti, Lenina = Tsentralna)
#   Lengths: the postcode directories (postindex.pp.ua, postcode.in.ua) list the house numbers and the old names:
#   Lesi Ukrainky (Andrieieva) to 250, Myru to 320, Soborna (Kuibysheva) to 308, Nezalezhnosti (Sverdlova) to 240,
#   Soniachna (Kirova) to 341, Tsentralna (Lenina) to 406, Molodizhna (Kalinina) to 137, Shevchenka to 52.
#   Dwellings counted along the ways of the model agree: Tsentralna south 164 (school No. 167 at its end), Soniachna 314;
#   hence Myru = 233964631 + 233962822 (306), Lesi Ukrainky = 233964636 + 233962812 (263; the user says that the
#   western street was called Andrieieva), Soborna = 233964628 + 233963682 + 233962820 (293),
#   Nezalezhnosti = 233965708 + 233962817 + 1079101337 (236), Molodizhna = 233965698 + 233962814 (134).
#   The state voter register (drv.gov.ua, polling stations 510803-510807) gives the same ranges and puts Lesi Ukrainky
#   137-250 and Myru 170-320 in the north, Molodizhna 76A-137 and Nezalezhnosti 179-240 in the north-east.
# Sources: delengine.com/uk/plakhtiivka-17405/novaposhta, indexy.com.ua/l-15451-s-plakhtiivka.html, the tenders above.
# way id -> (Ukrainian, English, sure)
NAMES = {
    **dict.fromkeys(('1079101364', '1079101362', '161757683'), ('вул. Центральна', 'Tsentralna St', True)),
    '233962816': ('вул. Сонячна', 'Soniachna St', True),
    **dict.fromkeys(('233964628', '233963682', '233962820'), ('вул. Соборна', 'Soborna St', True)),
    '233964635': ('вул. Шевченка', 'Shevchenka St', True),
    **dict.fromkeys(('233964631', '233962822'), ('вул. Миру', 'Myru St', True)),
    **dict.fromkeys(('233965708', '233962817', '1079101337'), ('вул. Незалежності', 'Nezalezhnosti St', True)),
    **dict.fromkeys(('233965698', '233962814'), ('вул. Молодіжна', 'Molodizhna St', True)),
    **dict.fromkeys(('233964636', '233962812'), ('вул. Лесі Українки', 'Lesi Ukrainky St', True)),
}


def surface(way, highway, lat, lon):
    if way in ('x_cem1', 'x_cem2'):          # drives of the cemetery, paved long ago (photo of 2025)
        return 4
    if way not in FIXED and way in _measured():
        q = _measured()[way]
        return q['code'][min(range(len(q['line'])), key=lambda k: (q['line'][k][0] - lat) ** 2 + (0.69 * (q['line'][k][1] - lon)) ** 2)]
    s = SURFACE.get(way, BY_CLASS.get(highway, 2))
    return s(lat, lon) if callable(s) else s


_cache = {}


def _measured():
    """data/surfaces.json, written by measure_surfaces.py."""
    if 'q' not in _cache:
        path = Path(__file__).resolve().parent.parent / 'data/surfaces.json'
        _cache['q'] = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    return _cache['q']
