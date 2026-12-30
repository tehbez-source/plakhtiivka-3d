"""Farms, stores and public grounds: things traced by hand on the pictures of 2018 and 2024 after the inspection of
December 2026 (nine inspectors, each with a source of its own, went over the whole map). Local metres, x east, z south."""
import math

# feet of the water towers; OpenStreetMap marks the tips of their shadows
TOWERS = [[-1321, 1038], [-902, -405], [812, -430], [720, 61], [201, 1749]]
MASTS = [[-1526, 435.5]]                                   # red and white lattice in the yard of the works
# round bins by the grain store, two rows of four and two of five
SILOS = [(x, z, 2.7) for x, z in ((218, -393.7), (224.5, -393), (231, -391), (237.5, -389), (217, -387.5), (223, -385.5), (230, -383.7), (236, -382),
                                  (168, -372.5), (174.5, -370.7), (181, -369), (188, -367.5), (195, -365.7), (167, -366), (173, -364.5), (179.5, -362.5), (186, -360.7), (193, -358.7))]
# rows of small bins on frames: (x, z, x, z, how many, width)
HOPPERS = [(246, -382.5, 268, -379.5, 8, 5.0), (240, -363.5, 270, -358, 10, 5.0),
           (331, -383, 344, -379.5, 5, 2.6), (330.5, -379, 343.5, -375.5, 5, 2.6), (330, -375, 343, -371.5, 5, 2.6), (329.5, -371, 342.5, -367.5, 5, 2.6)]
# sheds of the automatic outlines that stand for those bins
NOT_SHEDS = [(160, -379, 201, -353), (209, -400, 243, -378), (243, -387, 271, -375), (237, -368, 273, -354), (327, -386, 349, -364),
             (-1506, 96, -1491, 113)]                      # the stand of the stadium is drawn by web/src/works.js
# film greenhouses: axis from .. to, width
GREENHOUSES = [(-1328, 1149, -1286, 1160, 5.0), (-1330, 1160.5, -1291.6, 1170.5, 5.0), (-1333, 1172.5, -1293, 1183, 5.0)]
# substation 35/10 kV: corners of its fence
SUBSTATION = [(-1344, 127), (-1315, 127.5), (-1315.5, 160.5), (-1343.5, 160.5)]
# ground of the village football club: walls, benches along the pitch, goals (x, z, direction to the middle)
STADIUM = dict(goals=[(-1449.5, 53.5, 1), (-1449.5, 157.5, -1)], benches=[(-1497, 65, -1497, 100), (-1497, 116, -1497, 157), (-1404.5, 65, -1404.5, 100), (-1404.5, 116, -1404.5, 157)])
# solid walls of concrete slabs that throw a plain shadow in both pictures
WALLS = [
    [(-1506, 9), (-1398.5, 7.5), (-1401.5, 105)], [(-1401.5, 113), (-1401.5, 225), (-1505, 224), (-1507.5, 15), (-1506, 9)],                       # stadium
    [(-1558, 230), (-1402, 226), (-1402, 352)], [(-1402, 366), (-1402, 440), (-1430, 453)], [(-1446, 455), (-1558, 455), (-1558, 230)],            # works
    [(-1393, 455), (-1395, 531), (-1320, 547), (-1315, 512), (-1311, 474)], [(-1393, 455), (-1343, 453)],                                          # yard with the oval drive
    [(-1040, 10), (-1036, -13), (-1158, -40)], [(-1040, 24), (-1040, 60)],                                                                        # machine yard
    [(835, -460), (922, -430), (935, -460), (1090, -409), (1068, -335)], [(835, -460), (821, -411)],                                              # south-eastern works
    [(305, -408), (345, -400), (415, -377), (405, -345)],                                                                                         # silo yard
    [(860, -157), (970, -124), (992, -176)],                                                                                                      # grain yard
    [(-1270, -773), (-1080, -843), (-925, -763), (-1100, -463), (-1290, -542)],                                                                   # western farms
    [(-1673, -651), (-1375, -645), (-1380, -397), (-1690, -405), (-1673, -651)],
    [(118, -2163), (144, -2304), (222, -2302)], [(240, -2302), (304, -2300)], [(304, -2090), (237, -1980)],                                        # northern farm by the road
    [(919, -1838), (1076, -1780)],
    [(-1286, 2580), (-1168, 2612), (-1182, 2660)], [(-1190, 2675), (-1210, 2720)],                                                                # southern machine yard
    [(-1300, 550), (-1172, 572)], [(575, 423), (602, 432), (590, 470)],
    [(-1334, 1026), (-1299, 1030), (-1302, 1052), (-1337, 1048), (-1334, 1026)],                                                                  # round the water towers
    [(186, 1732), (216, 1735), (213, 1764), (183, 1761), (186, 1732)], [(-916, -417), (-890, -414), (-893, -392), (-919, -395), (-916, -417)],
]
WHITE_WALLS = [[(-478, 1571), (-418, 1587)], [(-408, 1590), (-358, 1603), (-337, 1530)], [(-478, 1571), (-462, 1490)]]                              # lyceum No. 2


def clear():
    """Where no tree stands."""
    from shapely.geometry import LineString, Point, Polygon
    out = [Polygon(SUBSTATION).buffer(1), Polygon([(-572, 462), (-560, 460), (-562, 482), (-575, 484)]), Polygon([(-1507, 94), (-1490, 94), (-1490, 114), (-1507, 114)])]
    out += [Polygon([(-265, 618), (-273, 640), (-263, 652), (-226, 657), (-216, 630)])]                      # lawn behind the letters, open since 2024
    out += [LineString([q[:2], q[2:4]]).buffer(q[4] / 2 + 1.5) for q in GREENHOUSES] + [LineString([q[:2], q[2:4]]).buffer(q[5] / 2 + 1.5) for q in HOPPERS] + [Point(x, z).buffer(r + 1.2) for x, z, r in SILOS]
    return out + [LineString(w).buffer(0.8) for w in WALLS + WHITE_WALLS] + [Point(p).buffer(5) for p in MASTS + TOWERS]


def scene(height):
    r = lambda v: round(float(v), 1)
    return dict(hoppers=[[r(v) for v in q] for q in HOPPERS], greenhouses=[[r(v) for v in q] for q in GREENHOUSES], substation=[[r(x), r(z)] for x, z in SUBSTATION],
                stadium=dict(goals=[list(g) for g in STADIUM['goals']], benches=[list(b) for b in STADIUM['benches']]))
