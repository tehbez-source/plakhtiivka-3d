"""Large and notable buildings traced by hand from the satellite reference, part by part.

build.py drops the automatic footprints that these cover and sends the parts to the viewer as scene['big'];
web/src/big-buildings.js draws them. Check the tracing with scripts/crop.py (parts are drawn in magenta).

One entry per building (or group of buildings around one point):
    dict(id='lyceum', lat=..., lon=...,          # the reference point; use the centre given to crop.py
         parts=[dict(x=.., z=..,                  # centre of the rectangle, metres from the reference point
                                                  # (x east, z south: the grid labels of crop.py)
                     L=.., W=..,                  # length and width, metres
                     ang=..,                      # direction of the length, degrees from east towards south
                     eave=..,                     # wall height to the eaves, metres
                     roof='gable',                # 'gable' | 'hip' | 'flat' | 'shed'
                     rise=..,                     # roof height above the eaves, metres
                     roofc='#2f8a76', wallc='#cfcdc4',
                     win='public',                # 'public' | 'house' | 'barn' | 'shop' | 'arched' | 'none'
                     floors=2)])
canopy=True: only a flat roof on posts with fuel pumps under it; leanto, visor, parapets: see big-buildings.js. Other keys may be added; build.py passes every part through unchanged apart from the coordinates."""
import math
from common import xz

BUILDINGS = [
    # ------------------------------------------------------------------ Assumption Church Plot Outbuildings
    # Photos: data/photos/church/IMG_8652.webp, IMG_8653.webp, data/photos/web/pano/3205519.jpg
    # Traced on 2023 satellite crop centred on 46.095120, 29.714420:
    #   - NE long building: grey-beige plaster, white corner pilasters & frieze, dark slate gable roof, dark 2x2 windows
    #   - NW L-shaped building: grey-beige plaster, white pilasters/panels, silver standing-seam metal roof, dark wood gables
    #   - Dark-slate connector between NW and NE buildings (visible in IMG_8652.webp)
    #   - SW and SE long buildings on the south side of the church yard
    dict(id='church_plot', lat=46.095120, lon=29.714420, parts=[
        # NE long building (north side, east half) — IMG_8653.webp right & IMG_8652.webp left
        dict(x=3.9, z=-21.4, L=22.5, W=8.9, ang=17.6, eave=3.5, roof='gable', rise=2.35,
             roofc='#524b43', wallc='#b8b2a2', trimc='#f1eee6', rmat='slate', mat='plaster',
             plinthc='#7c776b', plinthh=0.52, win='house', dark_win=True, floors=1,
             attic_hatch=True, no_win=['u-'], downpipes=True),
        # Lower dark-slate connector shed between NE and NW buildings — IMG_8652.webp centre
        dict(x=-10.2, z=-25.6, L=6.6, W=7.6, ang=17.6, eave=2.85, roof='gable', rise=1.55,
             roofc='#565048', wallc='#b4ae9e', trimc='#efece4', rmat='slate', mat='plaster',
             plinthc='#7c776b', plinthh=0.45, win='none', floors=1, join_u0=2.2, join_u1=2.2, no_win=['u-', 'u+']),
        # NW L-shaped building, main WNW-ESE wing — IMG_8652.webp right & 3205519.jpg left
        dict(x=-19.4, z=-28.4, L=13.8, W=7.8, ang=17.6, eave=3.3, roof='gable', rise=2.1,
             roofc='#adb4b7', wallc='#bab4a4', trimc='#f2efe7', gable_col='#3d2b22', rmat='metal', mat='plaster',
             plinthc='#7c776b', plinthh=0.50, win='house', floors=1, downpipes=True),
        # NW L-shaped building, north-projecting wing — 3205519.jpg left
        dict(x=-18.0, z=-33.6, L=5.6, W=6.6, ang=107.6, eave=3.3, roof='gable', rise=2.05,
             roofc='#adb4b7', wallc='#bab4a4', trimc='#f2efe7', gable_col='#3d2b22', rmat='metal', mat='plaster',
             plinthc='#7c776b', plinthh=0.50, win='house', floors=1, join_u1=4.0, no_win=['u+']),
        # SW long building on south side of church yard
        dict(x=-9.8, z=32.2, L=22.3, W=8.1, ang=18.2, eave=3.4, roof='gable', rise=2.1,
             roofc='#7d817b', wallc='#b9b3a3', trimc='#f1eee6', rmat='slate', mat='plaster',
             plinthc='#7c776b', plinthh=0.50, win='house', floors=1, no_win=['v+'], downpipes=True),
        # SE long building on south side of church yard
        dict(x=16.6, z=31.8, L=23.4, W=8.3, ang=161.8, eave=3.4, roof='gable', rise=2.1,
             roofc='#7b7f79', wallc='#b9b3a3', trimc='#f1eee6', rmat='slate', mat='plaster',
             plinthc='#7c776b', plinthh=0.50, win='house', floors=1, no_win=['v-'], downpipes=True),
    ]),

    # ------------------------------------------------------------------ Plakhtiivka Lyceum (former School No. 3)
    # Photos: ccfc0b887f17608dffa203e3b9a326f4.jpg, found_neon/lyceum_wide_facade_2025.jpg, lyceum_front_plaza_2026.jpg
    # 2-storey warm grey-beige plaster with wide flat pilasters between rhythmic 3-pane white windows,
    # dark grey plinth, crisp white eave gutters & downpipes, dark teal-green metal hipped roof,
    # flat white entrance canopy on 4 slim round white posts facing ESE courtyard.
    dict(id='lyceum', lat=46.095700, lon=29.712650, parts=[
        dict(x=-5.9, z=5.3, L=64.9, W=17.0, ang=107.8, eave=7.2, roof='hip', rise=2.55,
             roofc='#1d6a5c', wallc='#cfc5ae', trimc='#f2f1ec', rmat='metal', mat='plaster',
             plinthc='#706c65', plinthh=0.78, win='public', floors=2, downpipes=True,
             hip_ends='both', porch=dict(face='v-', t=1.5, w=4.2, d=1.5, style='slab', text='ШКОЛА'),
             chimneys=[[0.22, 0.18, False], [-0.28, 0.20, True]]),
        dict(x=16.1, z=-16.3, L=11.7, W=10.5, ang=17.8, eave=7.2, roof='hip', rise=2.50,
             roofc='#1d6a5c', wallc='#cfc5ae', trimc='#f2f1ec', rmat='metal', mat='plaster',
             plinthc='#706c65', plinthh=0.78, win='public', floors=2, downpipes=True,
             hip_ends=['u+'], join_u0=8.2, no_win=['u-']),
        dict(x=-0.3, z=35.5, L=12.2, W=10.7, ang=17.8, eave=7.2, roof='hip', rise=2.50,
             roofc='#1d6a5c', wallc='#cfc5ae', trimc='#f2f1ec', rmat='metal', mat='plaster',
             plinthc='#706c65', plinthh=0.78, win='public', floors=2, downpipes=True,
             hip_ends=['u+'], join_u0=8.2, no_win=['u-']),
        # Long 1-storey workshop/canteen outbuildings north of the Lyceum
        dict(x=4.0, z=-52.3, L=56.3, W=10.6, ang=16.7, eave=3.7, roof='gable', rise=2.0,
             roofc='#8e9288', wallc='#dcd8cc', rmat='slate', mat='plaster', plinthc='#737069',
             win='public', floors=1, chimneys=[[0.32, 0.15, False]]),
        dict(x=-31.2, z=-63.9, L=17.8, W=8.6, ang=16.4, eave=3.4, roof='gable', rise=1.7,
             roofc='#8a8e85', wallc='#dad6ca', rmat='slate', mat='plaster', plinthc='#737069',
             win='public', floors=1),
        dict(x=-45.2, z=-61.2, L=15.0, W=5.8, ang=106.5, eave=3.0, roof='gable', rise=1.3,
             roofc='#949890', wallc='#d6d2c6', rmat='slate', mat='masonry',
             win='barn', floors=1),
    ]),

    # ------------------------------------------------------------------ Lyceum No. 2
    # Photo: found_buildings/lyceum2_soborna57_full_lshape.jpg — 2 storeys, grey pebble dash with flat pilasters between
    # the windows, white frames, white canopy on posts. (The yellow brick shown here before came from a photo that turned
    # out to be the school of Yaroslavka.) Roof of 2025: the tender UA-2025-03-05-014524-a asked for wine-red RAL 3005, but the
    # photo of 04.09.2025 on the site of the community shows green metal tiles; 2185.6 m2 (these four parts give 2190 m2 on the slope), 192 m of downpipes in 24 runs.
    dict(id='school2', lat=46.086450, lon=29.717050, parts=[
        dict(x=-26.1, z=13.3, L=60.7, W=14.7, ang=14.5, eave=7.6, roof='hip', rise=2.45,
             roofc='#2f6350', wallc='#aaa292', pilasters=True, rmat='metal', mat='plaster', plinthc='#79746a', plinthh=0.85,
             win='public', floors=2, downpipes=True, hip_ends=['u-'], join_u1=6.2, no_win=['u+'],
             porch=dict(face='v+', t=12.0, w=8.2, d=2.4, style='canopy', low=True),
             chimneys=[[-0.20, -0.15, False], [0.18, -0.18, False]]),
        dict(x=7.8, z=26.7, L=43.9, W=12.1, ang=104.5, eave=7.6, roof='hip', rise=2.45,
             roofc='#2f6350', wallc='#aaa292', pilasters=True, rmat='metal', mat='plaster', plinthc='#79746a', plinthh=0.85,
             win='public', floors=2, downpipes=True, hip_ends=[], join_u0=5.2, join_u1=5.2, no_win=['u-', 'u+']),
        dict(x=19.8, z=1.1, L=31.7, W=11.0, ang=14.5, eave=7.6, roof='hip', rise=2.45,
             roofc='#2f6350', wallc='#aaa292', pilasters=True, rmat='metal', mat='plaster', plinthc='#79746a', plinthh=0.85,
             win='public', floors=2, downpipes=True, hip_ends='both'),
        dict(x=5.8, z=53.9, L=27.4, W=10.1, ang=14.5, eave=7.6, roof='hip', rise=2.45,
             roofc='#2f6350', wallc='#aaa292', pilasters=True, rmat='metal', mat='plaster', plinthc='#79746a', plinthh=0.85,
             win='public', floors=2, downpipes=True, hip_ends='both', no_win=['u+']),
        # NE 1-storey school workshop/boiler building
        dict(x=35.2, z=-57.3, L=27.3, W=7.2, ang=11.1, eave=3.4, roof='gable', rise=1.6,
             roofc='#8a8e86', wallc='#d5cec0', rmat='slate', mat='masonry',
             win='barn', floors=1, chimneys=[[0.3, 0.0, True]]),
    ]),

    # ------------------------------------------------------------------ Former School No. 1 (NVK)
    # Photo: found_buildings/school1_north_front_winter.jpg — one storey, grey plaster, white windows, a small gable of
    # turquoise boards over the middle entrance
    dict(id='school1', lat=46.108070, lon=29.719400, parts=[
        dict(x=-22.7, z=-10.0, L=38.9, W=11.0, ang=104.4, eave=3.7, roof='hip', rise=2.4,
             roofc='#8e928a', wallc='#aaa293', rmat='slate', mat='plaster', plinthc='#7f7a70',
             win='public', floors=1, hip_ends='both',
             porch=dict(face='v-', t=0.0, w=4.6, d=1.4, style='portal', col='#4da3c2'),
             chimneys=[[0.25, 0.15, False], [-0.25, 0.15, False]]),
        # Long east wing / classroom-workshop building + west annex
        dict(x=73.0, z=-3.2, L=51.7, W=9.3, ang=13.9, eave=3.5, roof='gable', rise=1.9,
             roofc='#94988f', wallc='#e1dcd0', rmat='slate', mat='plaster', plinthc='#706c64',
             win='public', floors=1),
        dict(x=43.8, z=-11.2, L=8.4, W=8.2, ang=13.9, eave=3.5, roof='hip', rise=1.85,
             roofc='#94988f', wallc='#e1dcd0', rmat='slate', mat='plaster', plinthc='#706c64',
             win='public', floors=1, hip_ends=['u-'], join_u1=4.5, no_win=['u+']),
    ]),

    # ------------------------------------------------------------------ Kindergarten No. 1 (138 Soborna St)
    # Photo: ce18b257476b212f869ab1440a7767b5.jpg — 1-storey pale mint-white walls, bright sky-blue glazed
    # veranda along south courtyard, arched porch with grey plinth, emerald/teal metal hipped roof.
    dict(id='kg1', lat=46.092720, lon=29.722100, parts=[
        dict(x=-1.8, z=-7.6, L=55.2, W=9.9, ang=12.2, eave=3.7, roof='hip', rise=2.25,
             roofc='#248470', wallc='#ecf1ea', rmat='metal', mat='plaster', plinthc='#6e7274',
             win='public', floors=1, downpipes=True, hip_ends='both',
             veranda=dict(face='v+', u0=-16.0, u1=5.0, d=1.9, col='#69b3e0'),
             porch=dict(face='v+', t=-21.0, w=4.6, d=1.9, style='arched'),
             chimneys=[[-0.30, -0.15, False], [0.20, -0.15, True]]),
        dict(x=1.0, z=-13.9, L=3.6, W=10.3, ang=102.2, eave=3.7, roof='hip', rise=2.20,
             roofc='#248470', wallc='#ecf1ea', rmat='metal', mat='plaster', plinthc='#6e7274',
             win='public', floors=1, hip_ends=['u-'], join_u1=5.0, no_win=['u+']),
        dict(x=18.8, z=7.0, L=10.0, W=8.8, ang=102.2, eave=3.7, roof='hip', rise=2.20,
             roofc='#248470', wallc='#ecf1ea', rmat='metal', mat='plaster', plinthc='#6e7274',
             win='public', floors=1, hip_ends=['u+'], join_u0=5.0, no_win=['u-']),
    ]),

    # ------------------------------------------------------------------ Kindergarten No. 2 (134b Myru St)
    # Photos: c8d0ee33e88df66c476a16bfb4ce3c9b.jpg & found_neon/kg2_behind_mini_football_pitch_2024.jpg
    # E-shaped 1-storey, warm beige pebble-dash plaster, dark brown plinth; the street front with its arched porch, paired
    # arched windows and white friezes is in web/src/kindergarten.js, the other walls have plain windows (film, 56:48), emerald/teal metal hipped roof (harmonized rise=2.55 for clean valleys).
    dict(id='kg2', lat=46.096200, lon=29.711300, parts=[
        dict(x=-20.5, z=-2.9, L=30.8, W=12.4, ang=105.7, eave=4.8, roof='hip', rise=2.60,
             roofc='#348c7a', wallc='#c8bca6', rmat='metal', mat='plaster', plinthc='#54483d', plinthh=0.75,
             win='public', floors=1, downpipes=True, hip_ends='both', no_win=['v+'],
             chimneys=[[0.22, 0.12, False], [-0.22, 0.12, False]]),
        dict(x=-27.2, z=-5.8, L=2.0, W=10.9, ang=15.7, eave=4.8, roof='hip', rise=2.55,
             roofc='#348c7a', wallc='#c8bca6', rmat='metal', mat='plaster', plinthc='#54483d', plinthh=0.75,
             win='public', floors=1, hip_ends=['u-'], join_u1=6.0, no_win=['u+'],
             by_hand=True),                                       # the porch with three arches: web/src/kindergarten.js
        dict(x=-5.7, z=-11.3, L=11.8, W=6.6, ang=15.7, eave=4.8, roof='hip', rise=2.50,
             roofc='#348c7a', wallc='#c8bca6', rmat='metal', mat='plaster', plinthc='#54483d', plinthh=0.75,
             win='public', floors=1, hip_ends=['u+'], join_u0=6.0, no_win=['u-']),
        dict(x=-11.1, z=-1.2, L=6.7, W=10.5, ang=15.7, eave=4.8, roof='hip', rise=2.55,
             roofc='#348c7a', wallc='#c8bca6', rmat='metal', mat='plaster', plinthc='#54483d', plinthh=0.75,
             win='public', floors=1, hip_ends=['u+'], join_u0=6.0, no_win=['u-']),
        dict(x=-12.1, z=11.1, L=11.5, W=8.4, ang=15.7, eave=4.8, roof='hip', rise=2.55,
             roofc='#348c7a', wallc='#c8bca6', rmat='metal', mat='plaster', plinthc='#54483d', plinthh=0.75,
             win='public', floors=1, hip_ends=['u+'], join_u0=6.0, no_win=['u-']),
        # Long light-roofed east courtyard wing (missing in OSM/MS)
        dict(x=28.2, z=-2.7, L=51.5, W=7.6, ang=15.2, eave=3.5, roof='gable', rise=1.7,
             roofc='#b8beb9', wallc='#e5e2d8', rmat='slate', mat='plaster', plinthc='#6b675f',
             win='public', floors=1),
    ]),

    # ------------------------------------------------------------------ Sonechko Kindergarten (kg3)
    dict(id='kg3', lat=46.112060, lon=29.720040, parts=[
        dict(x=-14.1, z=-10.2, L=29.7, W=15.8, ang=10.1, eave=3.9, roof='hip', rise=2.7,
             roofc='#949890', wallc='#efe5c8', rmat='slate', mat='plaster', plinthc='#6f6a60',
             win='public', floors=1, hip_ends='both',
             porch=dict(face='v+', t=0.0, w=4.6, d=1.8, style='gabled'),
             chimneys=[[0.22, -0.15, False], [-0.22, -0.15, True]]),
        dict(x=20.0, z=-8.8, L=8.5, W=6.0, ang=10.1, eave=2.9, roof='gable', rise=1.3,
             roofc='#8a8e86', wallc='#e2dac4', rmat='slate', mat='plaster',
             win='house', floors=1),
    ]),

    # ------------------------------------------------------------------ Outpatient Clinic (Ambulatory, 122a Nezalezhnosti St)
    # Photos: found_neon/clinic_renovated_2025.jpg (May 2025 renovated facade!) & clinic_2021_peach_facade.jpg
    # U-shaped 2-storey newly insulated light-grey/off-white plaster, light grey plinth, red metal hipped roof,
    # white downpipes. Entrance porch with red metal canopy is added by build.py/objects.js.
    # eaves at 7.3 m: tender UA-2024-10-10-011070-a, front of 56 m with 407 m2 of scaffolding
    dict(id='clinic', lat=46.092930, lon=29.724600, parts=[
        dict(x=-1.5, z=3.2, L=58.2, W=13.0, ang=21.0, eave=7.3, roof='hip', rise=2.65,
             roofc='#b2383e', wallc='#dfe2e4', trimc='#f4f5f5', rmat='metal', mat='plaster',
             plinthc='#b0b5b9', plinthh=0.82, win='public', floors=2, downpipes=True, hip_ends='both',
             chimneys=[[-0.25, -0.18, False], [0.25, -0.18, False]]),
        dict(x=-18.5, z=-16.8, L=12.0, W=12.2, ang=111.0, eave=7.3, roof='hip', rise=2.65,
             roofc='#b2383e', wallc='#dfe2e4', trimc='#f4f5f5', rmat='metal', mat='plaster',
             plinthc='#b0b5b9', plinthh=0.82, win='public', floors=2, downpipes=True,
             hip_ends=['u-'], join_u1=5.6, no_win=['u+']),
        dict(x=23.9, z=-0.6, L=12.1, W=13.5, ang=111.0, eave=7.3, roof='hip', rise=2.65,
             roofc='#b2383e', wallc='#dfe2e4', trimc='#f4f5f5', rmat='metal', mat='plaster',
             plinthc='#b0b5b9', plinthh=0.82, win='public', floors=2, downpipes=True,
             hip_ends=['u-'], join_u1=5.6, no_win=['u+']),
    ]),

    # ------------------------------------------------------------------ Central Square East (Village Council / TsNAP & Shops)
    # Photos: found_neon/sq_east_council_tsnap_exterior_2023.jpg, sq_east_council_mural_facade_2021.jpg,
    #         sq_east_council_mural_and_roof_2024.jpg, sq_east_pink_building_and_park_2023.jpg
    dict(id='sq_east', lat=46.095100, lon=29.718500, parts=[
        # Plakhtiivka Village Council & TsNAP (126 Soniachna St): 2-storey L-shaped grey pebble-dash building;
        # WNW end (u-) has renovated smooth white TsNAP ground floor, blue TsNAP sign & stepped entrance with ramp;
        # SSW park-facing wall (v+) has colourful folk mural near SW corner + Village Council red-canopy entrance!
        dict(x=54.4, z=29.0, L=50.5, W=13.2, ang=22.4, eave=6.8, roof='hip', rise=2.6,
             roofc='#7e868b', wallc='#c4bfb5', trimc='#f0efe9', rmat='slate', mat='plaster',
             plinthc='#5f5c57', plinthh=0.78, win='public', floors=2, downpipes=True, hip_ends='both',
             ground_band=dict(face='u-', col='#ecebe6', plinthc='#595754'),
             sign=dict(face='u-', t=-0.8, w=5.6, h=1.05, col='#2562ad', y_off=3.55),
             porch=dict(face='u-', t=-1.2, w=5.6, d=1.8, style='tsnap'),
             mural=dict(face='v+', u0=-24.4, u1=-13.8),
             porch2=dict(face='v+', t=-8.2, w=6.8, d=2.1, style='red_canopy'),
             chimneys=[[0.22, -0.15, False], [-0.28, -0.15, False]]),
        dict(x=45.2, z=9.8, L=15.3, W=13.8, ang=112.4, eave=6.8, roof='hip', rise=2.6,
             roofc='#7e868b', wallc='#c4bfb5', trimc='#f0efe9', rmat='slate', mat='plaster',
             plinthc='#5f5c57', plinthh=0.78, win='public', floors=2, downpipes=True,
             hip_ends=['u-'], join_u1=6.4, no_win=['u+']),
        # Long 1-storey shop/commercial row north of the Village Council
        dict(x=65.2, z=-3.8, L=51.5, W=8.8, ang=20.8, eave=3.5, roof='gable', rise=1.7,
             roofc='#92968d', wallc='#dfdace', rmat='slate', mat='plaster',
             win='shop', floors=1, porch=dict(face='v-', t=-14.0, w=5.0, d=1.4, style='awning')),
        # Medium 1-storey commercial building
        dict(x=61.5, z=-22.5, L=33.0, W=8.8, ang=22.5, eave=3.5, roof='gable', rise=1.7,
             roofc='#9c9e95', wallc='#e7e2d6', rmat='slate', mat='plaster',
             win='shop', floors=1, porch=dict(face='v-', t=-6.0, w=4.5, d=1.4, style='awning')),
        # Bright red-roofed L-shaped shop/public building
        dict(x=68.7, z=-40.2, L=27.0, W=7.8, ang=21.4, eave=3.6, roof='hip', rise=1.85,
             roofc='#b62e34', wallc='#f0ebe1', rmat='metal', mat='plaster', plinthc='#6b5d54',
             win='shop', floors=1, hip_ends='both',
             porch=dict(face='v-', t=-4.0, w=5.2, d=1.5, style='awning')),
        dict(x=76.5, z=-30.8, L=9.2, W=6.8, ang=111.4, eave=3.6, roof='hip', rise=1.85,
             roofc='#b62e34', wallc='#f0ebe1', rmat='metal', mat='plaster', plinthc='#6b5d54',
             win='shop', floors=1, hip_ends=['u+'], join_u0=4.0, no_win=['u-']),
        # West-side L-shaped commercial building north of the square
        dict(x=-4.2, z=-69.7, L=46.5, W=7.8, ang=19.2, eave=3.6, roof='gable', rise=1.85,
             roofc='#989d97', wallc='#e2dfd5', rmat='slate', mat='plaster',
             win='shop', floors=1),
        dict(x=10.8, z=-57.8, L=13.5, W=10.4, ang=109.2, eave=3.6, roof='hip', rise=1.85,
             roofc='#989d97', wallc='#e2dfd5', rmat='slate', mat='plaster',
             win='shop', floors=1, hip_ends=['u+'], join_u0=4.0, no_win=['u-']),
        # West-side parallel smaller shop
        dict(x=2.2, z=-47.3, L=22.3, W=7.2, ang=24.3, eave=3.3, roof='gable', rise=1.5,
             roofc='#8d928c', wallc='#e5e0d3', rmat='slate', mat='plaster',
             win='shop', floors=1),
        # South-west T-shaped pink/salmon-plastered building with white pilasters at south end of square (cf. gr_153.jpg)
        dict(x=-63.7, z=120.0, L=41.5, W=12.4, ang=107.7, eave=4.0, roof='hip', rise=2.25,
             roofc='#5d5c5a', wallc='#d8a89e', trimc='#f2efe8', rmat='slate', mat='plaster',
             plinthc='#6e6660', win='public', floors=1, pilasters=True, hip_ends='both'),
        dict(x=-65.4, z=104.4, L=14.5, W=10.0, ang=17.7, eave=4.0, roof='hip', rise=2.25,
             roofc='#5d5c5a', wallc='#d8a89e', trimc='#f2efe8', rmat='slate', mat='plaster',
             plinthc='#6e6660', win='public', floors=1, pilasters=True, hip_ends=['u-'], join_u1=6.2, no_win=['u+']),
    ]),

    # ------------------------------------------------------------------ Central Square West (Market Square Shops)
    # Photos: found_neon/sq_west_tatarbunary_mega_2025.jpg, sq_west_tatarbunary_north_shops.jpg, sq_west_bazaar_shops.jpg
    dict(id='sq_west', lat=46.095800, lon=29.714000, parts=[
        # Prominent 2-storey white L-shaped "meGa" department store on west side of Market Square:
        # crisp white plaster, light rubble plinth, grey slate roof, continuous teal-green ground-floor canopy,
        # and crisp white triangular gable front on the south wing facing the square (ext_140.jpg)!
        dict(x=-26.3, z=-40.5, L=24.4, W=12.8, ang=104.8, eave=6.4, roof='hip', rise=2.35,
             roofc='#8f9289', wallc='#f2f1ed', trimc='#f7f6f2', rmat='slate', mat='plaster',
             plinthc='#8c8f8d', plinthh=0.62, win='shop', floors=2, downpipes=True,
             hip_ends=[], parapets=['u-'], join_u1=6.4, no_win=['u+'],       # the northern end rises above the roof (film of the 2000s, photo of 2025)
             canopy_strip=dict(face='v-', col='#2c6658')),
        dict(x=-41.0, z=-26.4, L=23.9, W=13.1, ang=14.8, eave=6.4, roof='hip', rise=2.35,
             roofc='#8f9289', wallc='#f2f1ed', trimc='#f7f6f2', rmat='slate', mat='plaster',
             plinthc='#8c8f8d', plinthh=0.62, win='shop', floors=2, downpipes=True,
             hip_ends=['u-'],  # u+ faces East Square as a crisp white triangular gable ("meGa" front!)
             sign=dict(face='u+', t=0.0, w=5.6, h=0.72, col='#2d6c9e', y_off=5.65),
             canopy_strip=dict(face='u+', col='#2c6658'),
             porch=dict(face='u+', t=0.0, w=5.4, d=1.6, style='awning')),
        # NW rectangular beige 1-storey shop (visible on far right of ext_140.jpg)
        dict(x=-51.9, z=-67.3, L=15.3, W=13.6, ang=15.4, eave=3.9, roof='hip', rise=1.8,
             roofc='#9b9f9a', wallc='#e5d9c4', rmat='slate', mat='plaster',
             win='shop', floors=1, hip_ends='both'),
        # Three shop buildings along the north edge of the square (cf. sq_west_tatarbunary_north_shops.jpg ext_113)
        dict(x=-0.5, z=-70.2, L=15.8, W=4.7, ang=21.2, eave=3.2, roof='shed', rise=0.8,
             roofc='#8a8f8c', wallc='#eae5da', rmat='metal', mat='plaster',
             win='shop', floors=1, porch=dict(face='v+', t=0.0, w=4.6, d=1.2, style='awning')),
        # Middle gabled shop with dark triangular gable end & wide front canopy (ext_113.jpg left); its roof is dark slate from above
        dict(x=17.5, z=-67.1, L=13.7, W=12.7, ang=111.7, eave=3.7, roof='gable', rise=2.3,
             roofc='#5c5e58', wallc='#ece8de', gable_col='#4d2926', rmat='slate', mat='plaster',
             win='shop', floors=1, porch=dict(face='u+', t=0.0, w=8.2, d=1.8, style='awning')),
        # East shop: long and low under a flat roof, a maroon visor with a white edge along the front, a red foot of the wall
        # (film "Моя Плахтіївка", 14:37, and ext_113.jpg right)
        dict(x=39.8, z=-71.6, L=20.7, W=7.8, ang=19.6, eave=3.5, roof='flat', rise=0.5,
             roofc='#8b8e89', wallc='#eedfd3', rmat='metal', mat='plaster', plinthc='#9c4450', plinthh=0.55,
             visor=dict(face='v+', col='#7c2d35'),
             win='shop', floors=1, porch=dict(face='v+', t=4.6, w=2.4, d=1.0, style='awning')),
        # what stood here as a shop is the summer stage (photos of 01.06.2023): web/src/works.js
        dict(x=50.9, z=5.4, L=20.0, W=8.6, ang=108.6, eave=3.0, roof='flat', rise=0.2, roofc='#6a747b', wallc='#e7e6e0', rmat='metal', mat='plaster', win='none', floors=1, by_hand=True),
    ]),

    # ------------------------------------------------------------------ West Grain Elevator Sheds
    # (Silo clusters remain drawn by world.js from data.silos)
    dict(id='elev1', lat=46.103000, lon=29.726650, parts=[
        dict(x=10.3, z=1.6, L=31.5, W=23.3, ang=12.8, eave=5.6, roof='gable', rise=3.2,
             roofc='#6d716c', wallc='#c8c5bc', rmat='slate', mat='masonry',
             win='barn', floors=1, pilasters=True, vents=2),
        dict(x=-77.5, z=-71.5, L=28.0, W=15.5, ang=6.5, eave=5.0, roof='gable', rise=2.5,
             roofc='#25488f', wallc='#d8dce0', rmat='metal', mat='masonry',
             win='barn', floors=1, pilasters=True),
        dict(x=-104.6, z=-76.4, L=28.8, W=10.8, ang=7.5, eave=4.2, roof='gable', rise=2.0,
             roofc='#7f837c', wallc='#c4c1b7', rmat='slate', mat='masonry',
             win='barn', floors=1),
        dict(x=19.9, z=25.3, L=22.5, W=11.5, ang=14.8, eave=3.8, roof='gable', rise=2.0,
             roofc='#878a84', wallc='#d5d0c4', rmat='slate', mat='masonry',
             win='barn', floors=1),
    ]),

    # ------------------------------------------------------------------ East Grain Elevator Granaries
    # (22 silos and elevator tower remain drawn by world.js)
    dict(id='elev2', lat=46.102600, lon=29.732800, parts=[
        dict(x=-21.3, z=1.3, L=49.8, W=8.5, ang=107.0, eave=4.6, roof='gable', rise=2.0,
             roofc='#9ca19a', wallc='#cfccc2', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True),
        dict(x=32.2, z=15.0, L=53.2, W=13.8, ang=107.6, eave=5.2, roof='gable', rise=2.6,
             roofc='#8f938a', wallc='#cbc8be', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=3),
        dict(x=34.6, z=-106.3, L=71.5, W=19.0, ang=107.1, eave=5.6, roof='gable', rise=3.0,
             roofc='#92958b', wallc='#c8c5bb', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=4),
        dict(x=68.6, z=-100.1, L=60.9, W=15.8, ang=107.6, eave=5.2, roof='gable', rise=2.6,
             roofc='#8e9289', wallc='#cbc8be', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=3),
        dict(x=-17.4, z=84.9, L=13.3, W=12.4, ang=108.8, eave=4.0, roof='gable', rise=2.0,
             roofc='#898d85', wallc='#d2cec4', rmat='slate', mat='masonry', win='barn', floors=1),
        dict(x=19.9, z=82.3, L=17.4, W=13.7, ang=17.9, eave=4.2, roof='gable', rise=2.1,
             roofc='#9ea4a6', wallc='#d6d8d8', rmat='metal', mat='masonry', win='barn', floors=1),
    ]),

    # ------------------------------------------------------------------ Giant East Grain Depot & Hangars
    dict(id='depot_east', lat=46.103000, lon=29.734800, parts=[
        # Massive silver-white corrugated metal grain hangar (~111 x 44 m, fixing jagged auto-footprint)
        dict(x=-13.0, z=-29.6, L=114.4, W=43.8, ang=18.0, eave=7.2, roof='gable', rise=4.4,
             roofc='#d6dce0', wallc='#cfd4d8', rmat='metal', mat='masonry',
             win='barn', floors=1, pilasters=True, vents=5),
        dict(x=61.0, z=8.4, L=73.4, W=25.8, ang=108.2, eave=5.8, roof='gable', rise=3.4,
             roofc='#a8b0b4', wallc='#cfd2d4', rmat='metal', mat='masonry',
             win='barn', floors=1, pilasters=True, vents=4),
        dict(x=43.7, z=68.8, L=47.0, W=21.0, ang=108.2, eave=5.2, roof='gable', rise=2.8,
             roofc='#8e928b', wallc='#c8c5bc', rmat='slate', mat='masonry',
             win='barn', floors=1, pilasters=True, vents=3),
        dict(x=24.5, z=123.6, L=67.4, W=22.7, ang=108.0, eave=5.4, roof='gable', rise=3.0,
             roofc='#8c9088', wallc='#c8c5bc', rmat='slate', mat='masonry',
             win='barn', floors=1, pilasters=True, vents=3),
    ]),

    # ------------------------------------------------------------------ West Farm Complex (7 long barns + office)
    dict(id='farm', lat=46.104200, lon=29.701600, parts=[
        dict(x=-99.9, z=3.6, L=85.6, W=16.5, ang=91.5, eave=3.8, roof='gable', rise=2.6,
             roofc='#8e9183', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=5),
        dict(x=-66.6, z=3.6, L=85.6, W=16.5, ang=91.5, eave=3.8, roof='gable', rise=2.6,
             roofc='#8a8e7f', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=5),
        dict(x=-21.9, z=3.3, L=85.6, W=16.5, ang=91.5, eave=3.8, roof='gable', rise=2.6,
             roofc='#969992', wallc='#c9c6bc', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=5),
        dict(x=21.0, z=3.5, L=85.2, W=11.8, ang=90.6, eave=3.6, roof='gable', rise=2.1,
             roofc='#8c9082', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=4),
        dict(x=65.9, z=4.1, L=85.6, W=16.5, ang=91.5, eave=3.8, roof='gable', rise=2.6,
             roofc='#8d9182', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=5),
        dict(x=111.2, z=4.7, L=85.6, W=16.5, ang=91.5, eave=3.8, roof='gable', rise=2.6,
             roofc='#8b9081', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=5),
        dict(x=114.0, z=-114.4, L=85.8, W=12.4, ang=90.7, eave=3.8, roof='gable', rise=2.3,
             roofc='#9ba09b', wallc='#cac7bd', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=4),
        # T-shaped farm office / dairy block
        dict(x=158.5, z=-77.1, L=20.0, W=19.0, ang=1.1, eave=4.0, roof='hip', rise=2.4,
             roofc='#929690', wallc='#d5d1c6', rmat='slate', mat='masonry', win='public', floors=1, hip_ends='both'),
        dict(x=158.9, z=-93.6, L=14.0, W=6.0, ang=91.1, eave=3.5, roof='gable', rise=1.5,
             roofc='#929690', wallc='#d5d1c6', rmat='slate', mat='masonry', win='barn', floors=1, join_u1=6.0, no_win=['u+']),
    ]),

    # ------------------------------------------------------------------ Stadium-Area Granary Barns & Workshop
    dict(id='farm_stadium', lat=46.097300, lon=29.703100, parts=[
        dict(x=2.7, z=-38.2, L=73.3, W=19.7, ang=4.7, eave=4.4, roof='gable', rise=2.9,
             roofc='#8c9087', wallc='#c6c2b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=4),
        dict(x=0.0, z=-4.5, L=73.2, W=19.2, ang=5.2, eave=4.4, roof='gable', rise=2.9,
             roofc='#898e85', wallc='#c6c2b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=4),
        dict(x=-7.0, z=31.4, L=77.7, W=19.3, ang=4.1, eave=5.2, roof='gable', rise=3.1,
             roofc='#cfd5d9', wallc='#d4d7da', rmat='metal', mat='masonry', win='barn', floors=1, pilasters=True),
        # Former factory by the southern fence: a tall middle block, two long wings with a row of small windows high up and a
        # lean-to below them (photo in the film "Моя Плахтіївка", 16:32; the plan and the heights agree with both satellite pictures)
        dict(x=-32.7, z=97.6, L=36.6, W=10.6, ang=3.0, eave=6.6, roof='gable', rise=1.6,
             roofc='#8a8e88', wallc='#d6d2c6', rmat='slate', mat='masonry', win='barn', floors=1,
             leanto=dict(face='v+', lo=3.1, hi=3.9, d=2.4), no_win=['u+']),
        dict(x=7.8, z=99.4, L=25.4, W=10.6, ang=3.0, eave=6.6, roof='gable', rise=1.6,
             roofc='#8a8e88', wallc='#d6d2c6', rmat='slate', mat='masonry', win='barn', floors=1,
             leanto=dict(face='v+', lo=3.1, hi=3.9, d=2.4), no_win=['u-']),
        dict(x=-9.6, z=97.0, L=15.6, W=9.6, ang=93.0, eave=11.2, roof='gable', rise=0.9,
             roofc='#8a8e88', wallc='#d9d5c9', rmat='slate', mat='plaster', win='public', floors=2),
        dict(x=-7.7, z=76.6, L=25.0, W=9.4, ang=93.5, eave=4.4, roof='gable', rise=1.9,
             roofc='#8a8e88', wallc='#cbc7bd', rmat='slate', mat='masonry', win='barn', floors=1, join_u1=2.0, no_win=['u+']),
    ]),

    # ------------------------------------------------------------------ Filling station at the southern road
    # one roof in 2018 and 2024: a low shop at the back and the higher canopy with the pumps in front of it
    dict(id='fuel', lat=46.078850, lon=29.705100, parts=[
        dict(x=-0.4, z=-7.9, L=10.2, W=5.8, ang=1.0, eave=3.3, roof='flat', rise=0.5,
             roofc='#9fa9ab', wallc='#e6e4dc', rmat='metal', mat='plaster', win='shop', floors=1),
        dict(x=-0.4, z=1.6, L=12.7, W=8.4, ang=91.0, eave=4.6, roof='flat', rise=0.4,
             roofc='#a9b4b8', wallc='#e6e4dc', rmat='metal', mat='plaster', win='none', floors=1, canopy=True),
    ]),

    # ------------------------------------------------------------------ Twin 143 m NW Livestock Sheds
    dict(id='farm_nw', lat=46.106400, lon=29.708000, parts=[
        dict(x=-22.6, z=-14.6, L=143.4, W=22.5, ang=120.5, eave=4.2, roof='gable', rise=3.1,
             roofc='#949686', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=6),
        dict(x=16.8, z=9.6, L=143.4, W=22.5, ang=120.5, eave=4.2, roof='gable', rise=3.1,
             roofc='#91958b', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True, vents=6),
        dict(x=-31.4, z=45.9, L=23.8, W=14.0, ang=30.8, eave=3.8, roof='gable', rise=2.0,
             roofc='#8d9189', wallc='#c7c3b8', rmat='slate', mat='masonry', win='barn', floors=1,
             join_u0=8.0, join_u1=8.0, no_win=['u-', 'u+']),
    ]),

    # ------------------------------------------------------------------ East U-Shaped Machinery / Tractor Depot
    dict(id='complex_east', lat=46.094700, lon=29.727900, parts=[
        dict(x=-33.0, z=9.8, L=186.2, W=8.5, ang=113.2, eave=4.2, roof='shed', rise=1.0,
             roofc='#969992', wallc='#cfc9be', rmat='slate', mat='masonry', win='barn', floors=1,
             pilasters=True, open_face='v-'),
        dict(x=42.1, z=-54.1, L=93.7, W=8.3, ang=23.9, eave=4.2, roof='shed', rise=1.0,
             roofc='#969992', wallc='#cfc9be', rmat='slate', mat='masonry', win='barn', floors=1,
             pilasters=True, open_face='v+'),
        dict(x=57.9, z=22.7, L=136.0, W=8.2, ang=112.8, eave=4.2, roof='shed', rise=1.0,
             roofc='#969992', wallc='#cfc9be', rmat='slate', mat='masonry', win='barn', floors=1,
             pilasters=True, open_face='v+'),
        dict(x=-17.2, z=79.3, L=36.7, W=16.9, ang=112.8, eave=5.2, roof='gable', rise=2.6,
             roofc='#8c9089', wallc='#cac6bc', rmat='slate', mat='masonry', win='barn', floors=1, pilasters=True),
    ]),
]

# Round steel silos of both elevators and the tank park, traced one by one: middle in local metres, radius
SILOS = ([(812.0 + 2.07 * k, -223.0 - 6.3 * k, 2.9) for k in range(12)]                       # east elevator, west row
         + [(819.8 + 2.05 * k, -220.6 - 6.2 * k, 3.0) for k in range(11) if k != 7]           # east row, one place is empty
         + [(273.0, -381.0, 4.7), (283.4, -379.7, 4.7), (294.2, -378.2, 4.7), (302.3, -356.0, 3.4), (309.4, -354.0, 3.3), (326.0, -350.0, 3.4),
            (297.0, -347.0, 2.9), (304.4, -345.6, 2.8), (311.6, -344.4, 2.9), (318.7, -343.0, 2.9), (326.0, -341.6, 2.9), (332.4, -340.2, 2.8),
            (338.9, -338.6, 2.8), (345.4, -337.4, 2.6), (351.4, -336.0, 2.3), (295.6, -339.2, 2.7), (317.5, -335.6, 3.0), (324.4, -334.6, 2.9),
            (331.9, -332.6, 2.2), (337.6, -331.9, 2.7), (343.0, -331.0, 2.1), (334.4, -346.9, 2.8), (340.8, -345.6, 2.7), (346.8, -344.2, 2.3)])


def corners(building, part):
    """Outline of one part in local metres."""
    cx, cz = xz(building['lat'], building['lon'])
    x, z, a = cx + part['x'], cz + part['z'], math.radians(part['ang'])
    c, s = math.cos(a), math.sin(a)
    return [(x + u * part['L'] / 2 * c - v * part['W'] / 2 * s, z + u * part['L'] / 2 * s + v * part['W'] / 2 * c)
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
