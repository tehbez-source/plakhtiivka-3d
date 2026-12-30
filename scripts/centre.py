"""The centre of the village, the entrance sign and the bus stops, traced by hand from the satellite reference
(March 2023; the park also from the 2024 picture, taken after the Shevchenko bust was unveiled) and from photos
in data/photos/found_neon and data/photos/olx.

Every group has a reference point; coordinates are metres from it, x east and z south, as on the grid of crop.py."""
import math
from common import xz


def at(lat, lon, *pts):
    cx, cz = xz(lat, lon)
    return [[round(cx + x, 2), round(cz + z, 2)] for x, z in pts]


SQ1 = (46.0958, 29.7143)      # market square with the monument to the Tatarbunary uprising
SQ2 = (46.0947, 29.7184)      # square by the village council and the memorial of 1967
PARK = (46.0944, 29.7193)     # Shevchenko park
YARD = (46.0957, 29.7132)     # park in front of the lyceum
KG = (46.0960, 29.7117)       # between the lyceum and kindergarten No. 2
CHURCH = (46.09512, 29.71442)
SIGN = (46.07885, 29.70308)   # south-western entrance to the village

# The street from the church to the council crosses the river on a causeway. Along both sides run a tiled pavement and a
# railing of black cast panels, on the southern side stand white globe lamps about 30 m apart (photo of May 2024;
# the edges are those of the pictures of 2018 and 2024). Local metres.
CAUSEWAY_N = [[-505, 525.8], [-485, 531.4], [-465, 539.2], [-455, 544], [-435, 549.2], [-425, 551.4], [-405, 560], [-385, 566.4], [-365, 572.7], [-345, 581.3], [-329, 587.2]]
CAUSEWAY_S = [[-525, 533.4], [-505, 538], [-485, 546], [-465, 552.4], [-445, 558], [-425, 564], [-405, 573], [-385, 581.4], [-365, 588.8], [-345, 594.8], [-325, 601.4]]


def beside(line, d):
    """The line moved sideways by d metres, to its right (south for a line that goes east)."""
    from shapely.geometry import LineString
    return [[round(x, 2), round(z, 2)] for x, z in LineString(line).offset_curve(d).coords]


# ---------------------------------------------------------------- asphalt squares
PLAZAS = [
    # the asphalt reaches from the fence of the lyceum to the kerb below the church wall (photo of 2008), and runs on
    # as a wide street to the corner south of the gate
    at(*SQ1, (-36, -55), (-39, -48), (-46, -24), (-46, -12), (-43.5, -4), (-39.4, -2.6), (-38.8, 3.6), (-40, 6), (-40, 14), (-41, 28), (-46, 38), (-50, 48),
       (-52.7, 55.2), (-53.7, 62.2), (-57.7, 68.2), (-68, 73.2), (-80, 75.2), (-80, 82.2), (-63, 83.2), (-50, 86.2), (-44, 94), (-42, 106), (-36, 106), (-34.6, 94),
       (-33.6, 86.2), (-31.6, 80), (-29.6, 72), (-27.4, 64), (-26.2, 57), (-24.6, 50), (-22.6, 42), (-20.6, 35), (-18, 31.6), (-12, 32.4), (2, 37), (20, 43.4), (34, 48), (38, 41), (22, 35), (19, 32),
       (21, 24), (22, 14), (24.5, 2), (24, -8), (26, -16), (28, -24), (34, -32), (38, -44), (42, -50), (30, -56), (0, -57.5)),
    at(*SQ2, (25, -52), (14, -44), (5, -33), (0, -20), (-6, -3), (-11, 11), (-20, 9), (-26, 20), (-20, 25), (-24, 40),
       (-32, 52), (-34, 62), (-25, 64), (-14, 61), (-2, 61), (12, 66), (18, 68), (19, 63), (10, 57), (8, 52), (12, 42),
       (16, 30), (19, 17), (21, 4), (25, -8), (23, -16), (24, -28), (30, -40), (36, -52)),
]

PLAZAS += [
    # yard of lyceum No. 2: asphalt between the wings and the way to the gate, the ground on the northern side (pictures of 2018 and 2024, photo of 2025)
    [[-446, 1533.5], [-436, 1524.5], [-422, 1524], [-381, 1534], [-394, 1557], [-401, 1561], [-407, 1586], [-410, 1597], [-419, 1595.5], [-410.5, 1561], [-424, 1550], [-446, 1547]],
    [[-401, 1489], [-381, 1493], [-385, 1508], [-404.5, 1503.5]], [[-368, 1508], [-351, 1516], [-354, 1540], [-372, 1535]],
]

# ---------------------------------------------------------------- paved walks: (points, width, kind)
# kind: 0 concrete, 1 pale paving, 2 coloured paving, 3 trodden earth, 4 flower bed, 5 lawn
WALKS = [
    (at(*YARD, (-22, 13), (31.8, 29.6)), 2.6, 1),                                     # square to the lyceum
    (at(*KG, (33, -26), (48, -6.5), (64, 13)), 1.1, 0),
    (at(*KG, (62, -1), (46, 21), (38, 35), (28, 60), (25, 68)), 3.0, 3),
    (at(*KG, (38, 31), (58, 37)), 2.2, 0),
    (at(*PARK, (-51, -9), (-8, 3)), 2.2, 2), (at(*PARK, (-53, -3), (-11, 9)), 2.2, 2),   # the alley, both sides
    (at(*PARK, (4, 5.5), (40, 17), (72, 29.5), (118, 44)), 2.2, 1), (at(*PARK, (2, 17), (40, 30), (72, 41), (112, 55)), 2.0, 1),
    (at(*PARK, (-6, 18), (-17, 43)), 2.6, 0),
    (at(*PARK, (-3, 1), (12, -28)), 1.4, 3),
    (at(*PARK, (-26, -44), (-25, -30)), 4.5, 0), (at(*PARK, (-43, -26), (-36, -26)), 1.6, 0),
    (at(*SQ2, (-30, -22), (-36, -5)), 1.6, 0), (at(*SQ2, (-13, -16), (-19, 0)), 1.6, 0),
    (at(*SQ2, (-38, -28), (-7, -17)), 2.6, 0),
    (at(*SQ2, (-35, 20), (-46, 48)), 2.0, 0),
    # church yard, traced on the picture of 2018 and checked on that of 2024; pavers as on the photos of 2010-2024
    (at(*CHURCH, (-24.7, -0.2), (-25.5, 5), (-26.3, 10), (-26.9, 16.4)), 0.9, 6),
    (at(*CHURCH, (-18.7, 1.9), (-19.8, 5.6), (-21.4, 9.8)), 1.2, 6), (at(*CHURCH, (-22.1, 14.2), (-21.9, 21), (-22.2, 26)), 1.2, 6),
    (at(*CHURCH, (0.1, -13.4), (-3.2, -14.2)), 0.9, 6),                               # to the well (photo of 2010)
    (at(*CHURCH, (0.5, -17.1), (12.9, -13.2)), 1.3, 0),                                # along the southern wall of the long house
    (beside(CAUSEWAY_N, 1.25), 1.9, 2), (beside(CAUSEWAY_S, -1.25), 1.9, 2),
    (at(*CHURCH, (-21, -41.3), (0.6, -33.4), (18.6, -27.4), (24, -25)), 1.7, 2),       # tiled pavement north of the church wall
]
# ---------------------------------------------------------------- paved areas: (ring, kind)
ROADSIDE = (46.078872, 29.705081)      # pavilion with a tiled forecourt on the main road, south-west of the village
AREAS = [
    ([[-401.5, 1566], [-360.5, 1571.5], [-361.5, 1595.5], [-402, 1590.5]], 3),          # sandy sports ground of lyceum No. 2
    (at(*ROADSIDE, (-8, -9), (12, -8), (22, 17), (24, 23.5), (-12, 20.5), (-31, 16.5)), 1),
    (at(*ROADSIDE, (-14.5, 12.2), (9, 13.5), (8.8, 16), (-14.7, 14.8)), 4),           # its two flower beds
    (at(*ROADSIDE, (-18.5, 17.6), (10, 20), (9.6, 22.8), (-18.8, 20)), 4),
    (at(*YARD, (-37, 5), (-22, 9.5), (-29, 34), (-44.5, 29)), 2),                     # in front of the lyceum
    (at(*YARD, (-35, -7), (-19, -2), (-22, 9), (-37, 4)), 4),
    (at(*PARK, (-7, 0.5), (6, 4), (1.5, 19), (-11.5, 15.5)), 2),                      # round the fountain
    (at(*PARK, (-52.5, -8), (-44, -5.5), (-46, 1), (-54, -1.5)), 1),                  # platform of the bust
    (at(*PARK, (-43.5, -4.5), (-9, 5), (-11, 8), (-45, -0.8)), 4),                    # beds between the walks
    (at(*PARK, (5, 8.5), (72, 31.5), (112, 45), (110, 52), (72, 39), (3, 15)), 4),
    (at(*SQ2, (-36, -4.5), (-17.5, 1), (-20, 8.5), (-38.5, 2.5)), 1),                 # forecourt of the memorial
    # from the gate to the church door and on to the long house (picture of 2018, photo of 2024)
    (at(*CHURCH, (-33.0, -12.5), (-23, -9.3), (-21.2, -10.2), (-15.9, -20.2), (-14.9, -20.6), (-8.0, -19.6), (0.3, -17.0), (0.2, -15.6), (-3.0, -14.9), (-5.2, -12.6), (-8.0, -10.3), (-9.0, -9.2),
        (-16.4, -7.8), (-16.4, 1.0), (-17.8, 3.0), (-20, 1.4), (-24.9, -0.4), (-27.2, -5.0), (-31.0, -7.0), (-34.0, -8.2)), 6),
    (at(*CHURCH, (-16.4, 1.0), (-11, 2.6), (-3.4, 5.2), (-4.4, 7.2), (-8, 6.2), (-13, 4.5), (-17.8, 3.0)), 6),   # along the southern wall
    (at(*CHURCH, (-16.4, -7.8), (-9.0, -9.2), (-8.0, -10.3), (-5.2, -12.6), (-3.0, -14.9), (0.2, -15.6), (4.2, -14.4), (4.6, -12.6), (2.5, -12.1), (-0.2, -3.9), (-7.6, -6.3), (-8, -5), (-13.1, -6.6)), 5),   # lawn between the paving and the church (film of 2025)
    ([[round(x + 2.75 * math.cos(k * math.pi / 12), 2), round(z + 2.75 * math.sin(k * math.pi / 12), 2)] for x, z in at(*CHURCH, (-22.6, 12.0)) for k in range(24)], 6),   # round the fountain
    # beds with poppies and irises between the kerb and the church wall
    (at(*CHURCH, (-24.1, -40.6), (-28.5, -27.3), (-32.9, -14.9), (-35.0, -15.4), (-30.9, -27.9), (-26.3, -41.4)), 4),
    (at(*CHURCH, (-35.3, -5.6), (-38.7, 4.1), (-29.1, 16.7), (-31.0, 18.0), (-40.8, 4.5), (-37.1, -6.1)), 4),
    (at(*KG, (0, 33), (3, 34), (4, 37), (3, 40), (0, 41), (-2, 39), (-3, 36)), 0),
]

# ---------------------------------------------------------------- fences: (points, style, colour)
# style numbers: web/src/fences.js
LYCEUM_FENCE = at(*YARD, (41.9, -7.2), (39.5, 5), (35.5, 18), (32.5, 27.5)), at(*YARD, (31.5, 31.5), (29.5, 43), (27.5, 53), (23.5, 57.5),
                                                                                  (15, 59), (6, 58.5), (-14, 54), (-29, 50), (-44, 46.5), (-69, 40.5), (-136, 27), (-180, 18))
FENCES = [
    (LYCEUM_FENCE[0], 1, 5), (LYCEUM_FENCE[1], 1, 5), (at(*YARD, (32.5, 27.5), (31.5, 31.5)), 2, 5),   # with the gate to the walk
    (at(*KG, (-66, -4), (-40, 3.5), (-18, 10), (6, 16), (20, 19.5)), 0, 3),            # lyceum / kindergarten
    (at(*KG, (20, 19.5), (25.5, -2), (31, -18)), 7, 0),                               # the white wall
    (at(*YARD, (-7, -36), (6, -32)), 7, 0),                                            # workshop to the store
    (at(*SQ2, (-43, -32), (-24, -25), (-5, -18)), 7, 0),                              # wall behind the memorial
    (at(*CHURCH, (-23.5, -39.5), (0, -31), (18, -25)), 8, 0),
    # east of the long house the wall is low and carries panels of black cast ornament (photo of 2018)
    (at(*CHURCH, (18, -25), (22, -22.5), (30, -11), (38, 0)), 12, 0), (at(*CHURCH, (38, 0), (35, 10), (32.5, 20), (29, 25)), 12, 0),
    (at(*CHURCH, (-23.5, -39.5), (-27.5, -27), (-32, -14.5)), 8, 0), (at(*CHURCH, (-34.3, -5.5), (-37.5, 4), (-28, 16.5), (-26.5, 28), (-25.5, 41), (-24.5, 52)), 8, 0),
    (at(*PARK, (-53.3, -0.5), (-60.8, 18), (-58.8, 23.6)), 9, 0),                           # low whitewashed wall of the park
    (at(*PARK, (-51.5, -10.5), (-7, 1.5)), 10, 0),
]
FENCES += [(CAUSEWAY_N, 12, 0), (CAUSEWAY_S, 12, 0)]
CHURCH_GATE = at(*CHURCH, (-32, -14.5), (-34.3, -5.5))

# no automatic fences, gardens or yard props here
ZONES = [
    at(*KG, (-68, -48), (66, -10), (120, -60), (176, -60), (150, 100), (60, 78), (-66, 52)),
    at(*CHURCH, (-42, -44), (22, -27), (42, 0), (32, 42), (-24, 54), (-42, 8)),
    at(*CHURCH, (-50, 6), (-24, 20), (-22, 76), (-64, 82)),
    at(*SQ1, (-50, -62), (52, -62), (30, 20), (64, 46), (60, 58), (-52, 62)),
    [[-463, 1470], [-334, 1470], [-334, 1602], [-478, 1572]],                       # lyceum No. 2
    at(*SQ2, (-48, -36), (-6, -48), (40, -60), (30, 66), (-50, 70), (-52, 20)),
    at(*PARK, (-62, -60), (-30, -66), (22, -46), (14, -18), (122, 34), (112, 66), (-20, 46), (-66, 24)),
    at(46.09787, 29.70841, (-124, -160), (62, -142), (58, -70), (150, -46), (184, -4), (166, 62), (150, 134), (118, 134), (-12, 119), (-158, 100), (-146, -10)),   # cemetery
]
# crowns found inside these outlines are conifers (tall spruces and thujas on the photos)
CONIFERS = [
    at(46.09787, 29.70841, (-124, -160), (62, -142), (58, -70), (150, -46), (184, -4), (166, 62), (150, 134), (118, 134), (-12, 119), (-158, 100), (-146, -10)),   # thujas of the cemetery (green in March 2024)
    at(*SQ2, (-14, -18), (-2, -18), (-10, 10), (-20, 10)),
    at(*SQ2, (-50, -14), (-37, -8), (-38, 2), (-50, -1)), at(*PARK, (-52, -44), (-24, -44), (-24, -18), (-52, -14)),
]
# birches in the bed under the church wall (photos of 2008 and 2018) and by the northern gable: (place), crown radius, height, kind
KNOWN_TREES = [(q, r, h, 7) for q, r, h in zip(
    at(*CHURCH, (-25.3, -38.6), (-26.9, -33.6), (-28.3, -29.2), (-29.8, -24.8), (-31.5, -19.8), (-36.1, -4.4), (-38.3, 1.2), (-35.4, 9.6), (-31.0, 15.4), (15.8, -24.4)),
    (1.7, 1.5, 1.2, 1.7, 1.5, 1.5, 1.6, 1.5, 1.9, 2.6), (10.5, 10.0, 8.0, 11.0, 10.0, 10.5, 10.0, 9.0, 12.0, 11.0))]
# the dam, its spillway and the ponds below it: bare in the picture, dark water there looks like foliage
NO_TREES = [at(46.1235, 29.7305, (-330, -170), (330, -170), (330, 260), (-330, 260))]
# places where the audit found fences drawn over open grass, fields or farm roads: (lat, lon, radius)
NO_FENCES = [(46.09842, 29.70425, 28), (46.09785, 29.7111, 16), (46.09666, 29.7106, 22), (46.07785, 29.71649, 24), (46.11691, 29.72289, 22),
             (46.12316, 29.73598, 60), (46.10708, 29.73485, 45), (46.07890, 29.70508, 30),
             (46.07648, 29.70716, 26), (46.10181, 29.73257, 40), (46.10629, 29.73677, 40), (46.07825, 29.71620, 40), (46.07886, 29.70308, 26), (46.09638, 29.72901, 24)]
# trees that the detector cannot separate from the shadow of a building
EXTRA_TREES = at(*CHURCH, (-10.5, -34.5))

# ---------------------------------------------------------------- objects: position and direction, degrees
# ang: direction of the long side from east towards south; the front looks to its right-hand side (south for 0)
OBJECTS = dict(
    uprising=dict(p=at(*SQ1, (-10, -0.8))[0], ang=18),
    memorial=dict(p=at(*SQ2, (-25, -10))[0], ang=17),
    bust=dict(p=at(*PARK, (-48.7, -4))[0], ang=106),
    fountain=dict(p=at(*PARK, (-2.5, 9.8))[0], ang=17),
    flag=dict(p=at(*PARK, (3, 8.5))[0], ang=0),
    churchFountain=dict(p=at(*CHURCH, (-22.6, 12.0))[0], ang=17),   # its top shows over the wall on the photo of 2018
    sign=dict(p=at(*SIGN, (0.2, -2.6))[0], ang=20.5),
    circle=dict(p=at(*PARK, (-29.5, -22))[0], ang=0),
    kiosk=dict(p=at(*SQ1, (-42, 0.6))[0], ang=287),            # white kiosk at the corner of the lyceum park (photo of 2025)
)
OBJECTS['jugWell'] = dict(p=at(*CHURCH, (1.5, -13.0))[0], ang=14)        # well shaped as a jug by the northern door (camera of the photo of 2010 solved on the church; pale spot in 2024)
OBJECTS['roofedWell'] = dict(p=at(*CHURCH, (-11.2, -20.2))[0], ang=17)    # by the parish house (photo of 2024)
OBJECTS['kgYard'] = dict(p=at(46.0962, 29.7113, (0, 0))[0], ang=0)         # reference point of the kindergarten's yard (web/src/kindergarten.js)
VINE_WALK = at(*CHURCH, (-31.6, -9.6), (-19.6, -5.8))
# frames of the Alley of Glory along the outer sides of the walks, white globe lamps, benches: rows (from, to, count)
STANDS = [(*at(*PARK, (-41, -8.3), (-10, 0.4)), 11), (*at(*PARK, (-42, 2.4), (-14, 10.4)), 10)]
LAMPS = [(*at(*PARK, (-50, -11), (-9, 1)), 4), (*at(*PARK, (-52, 0.5), (-13, 12)), 4), (*at(*PARK, (10, 6.2), (103, 38)), 7),
         (*at(*SQ2, (-14, -14), (-19.5, 3)), 2)]


def along(line, step):
    """Points on a line, about step metres apart."""
    from shapely.geometry import LineString
    g = LineString(line)
    n = round(g.length / step)
    return [[round(q.x, 2), round(q.y, 2)] for q in (g.interpolate((k + 0.5) / n, normalized=True) for k in range(n))]


LAMPS += [(q, q, 1) for q in along(beside(CAUSEWAY_S, -0.5), 30)]
BENCHES = at(*PARK, (-8.8, 6), (-1, 1.4), (4.4, 13), (-4.5, 18.2))

# clipped hedges along the walk to the lyceum (photo in data/photos/edu): (points, width, height)
HEDGES = [(at(*YARD, (-19, 11.7), (30.2, 26.9)), 1.3, 1.15), (at(*YARD, (-20.2, 15.8), (29, 31)), 1.3, 1.15)]

# ---------------------------------------------------------------- bus stops
# blue pavilions stand where the pictures show a blue roof; the other stops of OpenStreetMap get only a sign and a bench
STOPS = [
    dict(name='Кишевич', p=at(46.0860758, 29.7101407, (-2.3, 2.7))[0], pavilion=True),
    dict(name='', p=at(*SIGN, (15.5, 1.6))[0], pavilion=True, ang=22),
    dict(name='Дімура', p=xz(46.0808338, 29.7090923), pavilion=False),
    dict(name='Півторак', p=xz(46.0898019, 29.7109848), pavilion=False),
    dict(name='Пантелєєв', p=at(*SQ1, (36, -33))[0], pavilion=False),
]
# outlines that are not buildings: the tent of a travelling circus (there in 2023, gone in 2024), lorries, the fountain
NOT_BUILDINGS = (at(46.09469, 29.7139, (1, 1), (0, 20), (8, 12)) + at(*SQ1, (-13, -49), (-17, -38), (-6, -50))
                 + at(*PARK, (-3, 9), (2, 15), (18, 0))
                 + at(46.11660, 29.73382, (0, 0)) + at(46.07884, 29.70509, (0, 0)))   # a small bridge; the canopy of the filling station
