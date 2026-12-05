"""Village kit for the walled square (all front faces Blender -Y = glTF +Z, origin at base centre):
  wall.glb      2 m stone wall segment along X (tiles every 2 m), one merlon per segment
  tower.glb     octagonal watch tower with a pointed timber roof (wall corners, gate)
  gate.glb      stone gateway, opening 3.2 m along X, two torches (material 'Fire')
  stall.glb     market stall; recolour 'Awning' / 'AwningStripe' per variant
  signpost.glb  crossroads post, three arrow boards with coloured tips
  smithy.glb    backdrop around forge.glb: back wall, tall chimney stack, lean-to roof, hanging sign, 'Lamp's
  house2.glb    two-storey Anatolian style house with a projecting upper bay ('Window' emissive)
  cypress.glb   tall narrow tree for silhouette rhythm
  rock.glb      boulder (instanced), tuft.glb grass tuft, flowers.glb tuft with flower heads
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

STONE_A = "#9b9283"
STONE_B = "#857c70"
STONE_C = "#aea596"
ROOF = "#a8492f"
ROOF_D = "#7d3524"
TIMBER = "#5e3d24"


def wall():
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    root = empty("Wall", size=0.3)
    m = Mesh()
    m.box((0, 0, 0), (2.02, 0.95, 0.3), sb, pivot="b", top=(1, 0.92))
    m.box((0, 0, 0.3), (2.0, 0.78, 1.5), sa, pivot="b", top=(1, 0.9))
    rnd = random.Random(4)
    for side in (-1, 1):                       # a few proud stones break up the flat faces
        for i in range(4):
            x = -0.7 + i * 0.47 + rnd.uniform(-0.08, 0.08)
            z = 0.45 + rnd.uniform(0, 0.95)
            m.box((x, side * 0.36, z), (rnd.uniform(0.3, 0.5), 0.12, rnd.uniform(0.2, 0.32)), sc if i % 2 else sb)
    m.box((0, 0, 1.8), (2.04, 0.86, 0.14), sb, pivot="b")
    m.box((0.5, 0, 1.94), (0.82, 0.7, 0.5), sa, pivot="b", top=(0.92, 0.92))
    m.box((0.5, 0, 2.44), (0.9, 0.78, 0.08), sc, pivot="b")
    m.finish("WallMesh", parent=root)
    export("wall")
    render("wall")


def tower():
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    roof, roofd = mat("Roof", ROOF), mat("RoofRidge", ROOF_D)
    wood = mat("Timber", TIMBER)
    cloth = mat("Banner", "#c8392b")
    win = mat("Window", "#ffd98a", rough=0.4, emit="#ffb648", strength=1.4)
    root = empty("Tower", size=0.4)
    m = Mesh()
    m.cyl((0, 0, 0), 1.45, 0.4, sb, n=8, r2=1.38, spin=22.5)
    m.cyl((0, 0, 0.4), 1.3, 3.4, sa, n=8, r2=1.18, spin=22.5)
    m.cyl((0, 0, 1.6), 1.27, 0.14, sb, n=8, r2=1.26, spin=22.5)
    m.cyl((0, 0, 3.8), 1.42, 0.3, sc, n=8, r2=1.45, spin=22.5)
    for i in range(8):                         # merlons
        a = 2 * math.pi * (i + 0.5) / 8
        m.box((math.cos(a) * 1.28, math.sin(a) * 1.28, 4.1), (0.42, 0.34, 0.42), sa, rot=(0, 0, math.degrees(a) + 90), pivot="b")
    for z in (4.1,):
        for sx in (-1, 1):
            m.box((sx * 0.9, 0, z - 0.1), (0.12, 0.12, 0.9), wood, pivot="b")
    m.cyl((0, 0, 4.4), 1.6, 2.3, roof, n=8, r2=0.0, spin=22.5)
    m.cyl((0, 0, 4.4), 1.66, 0.14, roofd, n=8, r2=1.6, spin=22.5)
    m.box((0, 0, 6.6), (0.06, 0.06, 0.8), wood, pivot="b")
    m.hull([(x, y, z) for y in (-0.02, 0.02) for (x, z) in ((0.03, 7.35), (0.62, 7.25), (0.03, 7.0))], cloth)
    m.box((0, -1.2, 2.3), (0.36, 0.2, 0.6), win, pivot="b")      # lit arrow slit facing the square
    m.box((0, -1.24, 2.25), (0.5, 0.12, 0.08), sb, pivot="b")
    m.box((0, -1.24, 2.92), (0.5, 0.12, 0.08), sb, pivot="b")
    m.finish("TowerMesh", parent=root)
    export("tower")
    render("tower")


def gate():
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    roof, roofd = mat("Roof", ROOF), mat("RoofRidge", ROOF_D)
    wood, woodl = mat("Timber", TIMBER), mat("WoodLight", "#a87a48")
    iron = mat("Iron", "#3d4149", rough=0.45, metal=0.6)
    fire = mat("Fire", "#ff8a2a", rough=0.5, emit="#ff7418", strength=3.0)
    root = empty("Gate", size=0.4)
    W = 1.6                                     # half opening
    m = Mesh()
    for sx in (-1, 1):
        x = sx * (W + 0.55)
        m.box((x, 0, 0), (1.2, 1.3, 0.35), sb, pivot="b")
        m.box((x, 0, 0.35), (1.1, 1.15, 3.3), sa, pivot="b", top=(0.94, 0.94))
        m.box((x, 0, 3.65), (1.22, 1.27, 0.16), sc, pivot="b")
        for z in (0.9, 1.9, 2.9):
            m.box((x + sx * 0.1, -0.58, z), (0.55, 0.1, 0.26), sb if z != 1.9 else sc)
        # torch bracket on the outer (-Y) face and the inner (+Y) face
        for fy in (-1, 1):
            m.box((x - sx * 0.25, fy * 0.62, 2.2), (0.07, 0.3, 0.07), iron, rot=(fy * -30, 0, 0))
            m.cyl((x - sx * 0.25, fy * 0.74, 2.3), 0.07, 0.22, wood, n=5, r2=0.09)
    m.box((0, 0, 3.4), (2 * W + 0.3, 1.0, 0.5), wood, pivot="b")          # lintel beam
    m.box((0, 0, 3.9), (2 * W + 2.5, 1.5, 0.12), sb, pivot="b")
    for sy in (-1, 1):                                                     # small gable roof over the gate
        m.hull([(x, sy * y, z) for x in (-W - 1.5, W + 1.5) for (y, z) in ((0, 5.05), (0, 4.93), (1.05, 4.0), (1.05, 3.9))], roof)
    m.box((0, 0, 4.98), (2 * W + 3.1, 0.18, 0.16), roofd, pivot="b")
    m.box((0, -0.53, 2.75), (2.0, 0.08, 0.55), woodl, pivot="b")           # name board
    m.box((0, -0.56, 2.83), (1.3, 0.06, 0.08), wood, pivot="b")
    m.box((0, -0.56, 3.0), (0.9, 0.06, 0.08), wood, pivot="b")
    m.finish("GateMesh", parent=root)
    m = Mesh()
    for sx in (-1, 1):
        x = sx * (W + 0.55) - sx * 0.25
        for fy in (-1, 1):
            m.cyl((x, fy * 0.74, 2.52), 0.11, 0.3, fire, n=5, r2=0.0)
    m.finish("Fire", parent=root)
    export("gate")
    render("gate")


def stall():
    reset()
    wood, woodl = mat("Timber", TIMBER), mat("WoodLight", "#a87a48")
    aw, aws = mat("Awning", "#c8392b"), mat("AwningStripe", "#efe3c8")
    goods = [mat("Apples", "#c43a2a"), mat("Lemons", "#e8c23a"), mat("Cloth", "#2f7f8a"), mat("Pots", "#b8693e")]
    root = empty("Stall", size=0.4)
    m = Mesh()
    W, D = 2.4, 1.2
    m.box((0, -0.15, 0), (W, D * 0.75, 0.9), woodl, pivot="b", top=(1.0, 1.0))
    m.box((0, -0.15, 0.9), (W + 0.1, D * 0.8, 0.08), wood, pivot="b")
    for sx in (-1, 1):
        m.box((sx * (W / 2 - 0.05), -D / 2, 0), (0.12, 0.12, 2.05), wood, pivot="b")
        m.box((sx * (W / 2 - 0.05), D / 2, 0), (0.12, 0.12, 2.5), wood, pivot="b")
    # goods on the counter
    rnd = random.Random(2)
    for i in range(4):
        x = -0.85 + i * 0.57
        g = goods[i]
        if i < 2:
            m.box((x, -0.2, 0.98), (0.48, 0.5, 0.14), wood, pivot="b")
            for k in range(5):
                m.ico((x + rnd.uniform(-0.15, 0.15), -0.2 + rnd.uniform(-0.15, 0.15), 1.17), 0.08, g, sub=1)
        elif i == 2:
            for k in range(3):
                m.cyl((x - 0.15, -0.35 + k * 0.2, 1.06), 0.08, 0.5, g, n=6, rot=(0, 90, 0))
        else:
            m.cyl((x, -0.2, 0.98), 0.14, 0.24, g, n=6, r2=0.1)
            m.cyl((x + 0.12, 0.05, 0.98), 0.1, 0.18, g, n=6, r2=0.07)
    # striped awning sloping towards the customer
    n = 6
    for i in range(n):
        x0 = -W / 2 - 0.15 + (W + 0.3) * i / n
        x1 = x0 + (W + 0.3) / n
        m.hull([(x, y, z) for x in (x0, x1) for (y, z) in ((D / 2 + 0.1, 2.5), (D / 2 + 0.1, 2.56), (-D / 2 - 0.45, 1.98), (-D / 2 - 0.45, 2.04))], aw if i % 2 == 0 else aws)
    for i in range(n):                                     # scalloped valance
        x = -W / 2 - 0.15 + (W + 0.3) * (i + 0.5) / n
        m.box((x, -D / 2 - 0.45, 1.98), ((W + 0.3) / n, 0.04, 0.22), aw if i % 2 == 0 else aws, pivot="c", top=(0.5, 1))
    m.finish("StallMesh", parent=root)
    export("stall")
    render("stall")


def signpost():
    reset()
    wood, woodl = mat("Timber", TIMBER), mat("WoodLight", "#b88a52")
    tips = [mat("TipForge", "#ff7a2a", emit="#ff6a10", strength=0.6), mat("TipStone", "#a25cff", emit="#8a3cff", strength=0.8),
            mat("TipMarket", "#e8c23a")]
    stone = mat("Stone", STONE_B)
    root = empty("Signpost", size=0.3)
    m = Mesh()
    m.cyl((0, 0, 0), 0.4, 0.22, stone, n=6, r2=0.32)
    m.box((0, 0, 0.2), (0.16, 0.16, 2.6), wood, pivot="b")
    m.cyl((0, 0, 2.8), 0.17, 0.25, wood, n=4, r2=0.0, spin=45)
    # angles chosen for the spot world.ts puts it at (east of the well): forge, metin clearing, market
    for i, (ang, z) in enumerate(((128, 2.4), (8, 2.0), (190, 1.6))):
        a = math.radians(ang)
        rot = Matrix.Rotation(a, 4, "Z")
        L = 1.0
        pts = [(0.1, -0.06, z - 0.13), (0.1, 0.06, z - 0.13), (0.1, -0.06, z + 0.13), (0.1, 0.06, z + 0.13),
               (L, -0.06, z - 0.13), (L, 0.06, z - 0.13), (L, -0.06, z + 0.13), (L, 0.06, z + 0.13)]
        m.hull([tuple(rot @ Vector(p)) for p in pts], woodl)
        tip = [(L, -0.07, z - 0.2), (L, 0.07, z - 0.2), (L, -0.07, z + 0.2), (L, 0.07, z + 0.2), (L + 0.3, -0.07, z), (L + 0.3, 0.07, z)]
        m.hull([tuple(rot @ Vector(p)) for p in tip], tips[i])
    m.finish("SignpostMesh", parent=root)
    export("signpost")
    render("signpost")


def smithy():
    """Stands behind forge.glb (same origin, same yaw). Forge footprint is 4 x 3 m; everything here
    stays behind y = +0.1 or outside |x| > 2.2 so the anvil and the furnace mouth stay in view."""
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    brick = mat("Brick", "#9a4a36")
    soot = mat("Soot", "#2a2220", rough=0.95)
    wood, woodl = mat("Timber", TIMBER), mat("WoodLight", "#a87a48")
    roof, roofd = mat("Roof", ROOF), mat("RoofRidge", ROOF_D)
    iron = mat("Iron", "#3d4149", rough=0.45, metal=0.6)
    gold = mat("Emblem", "#e8c35a", rough=0.5, metal=0.3)
    lamp = mat("Lamp", "#ffd98a", rough=0.4, emit="#ffa23a", strength=2.0)
    root = empty("Smithy", size=0.5)
    m = Mesh()
    YB = 2.0                                                  # back wall line
    m.box((0, YB, 0), (7.0, 0.6, 3.3), sa, pivot="b", top=(1, 0.85))
    m.box((0, YB, 3.3), (7.1, 0.7, 0.16), sb, pivot="b")
    for sx in (-1, 1):                                        # side walls, short, with a stepped top
        m.box((sx * 3.25, 0.8, 0), (0.55, 2.4, 2.6), sa, pivot="b")
        m.box((sx * 3.25, 0.8, 2.6), (0.62, 2.5, 0.14), sb, pivot="b")
        m.box((sx * 3.25, -0.55, 0), (0.5, 0.5, 2.9), sb, pivot="b")
    # tall chimney stack: the landmark you see above the wall from anywhere in the square
    cx, cy = -0.9, YB + 0.55
    m.box((cx, cy, 0), (1.5, 1.2, 3.6), brick, pivot="b", top=(0.9, 0.9))
    m.box((cx, cy, 3.6), (1.3, 1.05, 3.6), brick, pivot="b", top=(0.85, 0.85))
    m.box((cx, cy, 7.2), (1.35, 1.1, 0.25), sb, pivot="b")
    m.box((cx, cy, 7.45), (0.85, 0.65, 0.12), soot, pivot="b")
    for z in (1.2, 2.6, 4.4, 5.9):
        m.box((cx, cy - 0.58, z), (1.2, 0.08, 0.1), sb)
    # lean-to roof over the back half only
    for sx in (-1, 1):
        m.box((sx * 3.25, -0.55, 2.9), (0.6, 0.6, 0.12), sb, pivot="b")
    m.box((0, -0.55, 2.85), (7.0, 0.22, 0.22), wood, pivot="b")
    m.hull([(x, y, z) for x in (-3.7, 3.7) for (y, z) in ((YB + 0.4, 3.75), (YB + 0.4, 3.62), (-0.95, 3.0), (-0.95, 2.88))], roof)
    m.box((0, -0.95, 2.92), (7.5, 0.16, 0.12), roofd, pivot="b")
    # tool wall: tongs and hammers silhouette on the back wall
    for i, x in enumerate((1.0, 1.4, 1.8, 2.3)):
        m.box((x, YB - 0.33, 1.3 + (i % 2) * 0.1), (0.06, 0.04, 0.9), iron, pivot="b", rot=(0, 8 * (i % 2 * 2 - 1), 0))
        m.box((x, YB - 0.34, 2.15), (0.22, 0.06, 0.12), iron, pivot="b")
    m.box((1.65, YB - 0.33, 2.45), (1.8, 0.08, 0.1), wood, pivot="b")
    # hanging sign on the right corner post: board with a golden anvil silhouette
    sx = 3.25
    m.box((sx, -0.55, 2.55), (0.1, 1.3, 0.1), wood, pivot="b", rot=(0, 0, 0))
    m.box((sx + 0.02, -1.15, 1.55), (0.06, 0.95, 0.75), woodl, pivot="b")
    m.box((sx - 0.02, -1.15, 1.92), (0.06, 0.62, 0.14), gold, pivot="b")
    m.box((sx - 0.02, -1.15, 1.75), (0.06, 0.22, 0.18), gold, pivot="b")
    m.box((sx - 0.02, -1.15, 1.66), (0.06, 0.5, 0.1), gold, pivot="b")
    m.hull([(sx - 0.02 + dx, y, z) for dx in (-0.03, 0.03) for (y, z) in ((-1.46, 2.06), (-1.46, 1.94), (-1.7, 2.0))], gold)
    for y in (-0.75, -1.55):
        m.box((sx + 0.02, y, 2.3), (0.02, 0.02, 0.27), iron, pivot="b")
    m.finish("SmithyMesh", parent=root)
    m = Mesh()
    for sx in (-2.6, 2.6):                                    # lamps hanging from the front beam
        m.box((sx, -0.55, 2.38), (0.26, 0.26, 0.34), lamp, pivot="b")
    m.finish("Lamp", parent=root)
    m = Mesh()
    for sx in (-2.6, 2.6):
        m.box((sx, -0.55, 2.72), (0.32, 0.32, 0.06), iron, pivot="b")
        m.box((sx, -0.55, 2.3), (0.3, 0.3, 0.06), iron, pivot="b")
        m.box((sx, -0.55, 2.76), (0.03, 0.03, 0.12), iron, pivot="b")
    m.finish("LampFrame", parent=root)
    export("smithy")
    render("smithy", view=(0.5, -1.0, 0.75))


def house2():
    reset()
    stone, stoned = mat("Stone", STONE_A), mat("StoneDark", STONE_B)
    plaster = mat("Plaster", "#efe4cc")
    timber = mat("Timber", "#4f3320")
    roof, roofd = mat("Roof", "#b5573a"), mat("RoofRidge", ROOF_D)
    door = mat("Door", "#6e4526")
    win = mat("Window", "#ffd98a", rough=0.4, emit="#ffc766", strength=1.2)
    shutter = mat("Shutter", "#2f6d6a")
    root = empty("House2", size=0.5)
    hx, hy = 2.3, 1.8
    m = Mesh()
    m.box((0, 0, 0), (2 * hx, 2 * hy, 2.3), stone, pivot="b", top=(0.99, 0.99))
    m.box((0, 0, 0), (2 * hx + 0.12, 2 * hy + 0.12, 0.3), stoned, pivot="b")
    m.box((0, 0, 2.3), (2 * hx + 0.5, 2 * hy + 0.3, 0.18), timber, pivot="b")        # floor beam, upper floor overhangs
    U0, U1 = 2.48, 4.5
    m.box((0, 0.05, U0), (2 * hx + 0.4, 2 * hy + 0.2, U1 - U0), plaster, pivot="b")
    # projecting bay window on the front (cumba) on angled brackets
    bx, bw, bd = 0.6, 2.0, 0.75
    fy = -hy - 0.05
    m.box((bx, fy - bd / 2, U0 - 0.1), (bw, bd, U1 - U0 + 0.1), plaster, pivot="b")
    for sx in (-1, 1):
        m.box((bx + sx * (bw / 2 - 0.1), fy - bd / 2 - 0.05, 1.7), (0.12, 0.14, 0.95), timber, rot=(-40, 0, 0), pivot="b")
    for z in (U0 - 0.1, U1 - 0.12):
        m.box((0, 0.05, z), (2 * hx + 0.46, 2 * hy + 0.26, 0.13), timber, pivot="b")
        m.box((bx, fy - bd / 2, z), (bw + 0.06, bd + 0.06, 0.13), timber, pivot="b")
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((sx * (hx + 0.17), 0.05 + sy * (hy + 0.07), U0), (0.14, 0.14, U1 - U0), timber, pivot="b")
        m.box((bx + sx * bw / 2, fy - bd, U0 - 0.1), (0.13, 0.13, U1 - U0 + 0.1), timber, pivot="b")
    # door + ground floor window
    m.box((-1.15, -hy - 0.02, 0.3), (1.0, 0.1, 1.75), door, pivot="b")
    m.box((-1.15, -hy - 0.04, 2.05), (1.2, 0.1, 0.14), timber, pivot="b")
    for sx in (-1, 1):
        m.box((1.0 + sx * 0.55, -hy - 0.05, 1.0), (0.22, 0.06, 0.8), shutter, pivot="b")
    # hipped roof with deep eaves
    m.hull([(sx * (hx + 0.85), sy * (hy + 0.85) - 0.1, U1) for sx in (-1, 1) for sy in (-1, 1)] +
           [(sx * (hx + 0.85), sy * (hy + 0.85) - 0.1, U1 + 0.12) for sx in (-1, 1) for sy in (-1, 1)] +
           [(-1.0, 0, U1 + 1.7), (1.0, 0, U1 + 1.7)], roof)
    m.box((0, 0, U1 + 1.66), (2.2, 0.2, 0.14), roofd, pivot="b")
    m.box((1.4, 0.8, U1 + 0.6), (0.5, 0.5, 1.6), stoned, pivot="b")                # chimney
    m.finish("House2Mesh", parent=root)
    m = Mesh()
    m.box((1.0, -hy - 0.03, 1.0), (0.85, 0.1, 0.8), win, pivot="b")
    for k in (-0.55, 0.0, 0.55):
        m.box((bx + k, fy - bd - 0.02, U0 + 0.55), (0.38, 0.08, 0.95), win, pivot="b")
    for sx in (-1, 1):
        m.box((sx * (hx + 0.22), 0.4, U0 + 0.55), (0.08, 0.7, 0.85), win, pivot="b")
    m.finish("Window", parent=root)
    export("house2")
    render("house2")


def cypress():
    reset()
    bark = mat("Bark", "#5a3f28")
    dark = mat("Leaves", "#2f5a3c")
    light = mat("LeavesLight", "#3f6e44")
    root = empty("Cypress", size=0.4)
    m = Mesh()
    m.cyl((0, 0, 0), 0.2, 0.9, bark, n=5, r2=0.14)
    m.finish("Trunk", parent=root)
    m = Mesh()
    m.loft([[(math.cos(2 * math.pi * i / 7) * r, math.sin(2 * math.pi * i / 7) * r, z) for i in range(7)]
            for (r, z) in ((0.45, 0.6), (0.78, 1.6), (0.82, 2.8), (0.68, 4.0), (0.42, 5.1))] + [[(0.05, 0, 6.0)]], dark)
    m.ico((0.35, -0.3, 2.4), 0.5, light, sub=1, scale=(1, 1, 1.6), jitter=0.08, seed=3)
    m.ico((-0.3, 0.2, 3.6), 0.42, light, sub=1, scale=(1, 1, 1.7), jitter=0.08, seed=4)
    m.finish("Canopy", parent=root)
    export("cypress")
    render("cypress")


def rock():
    reset()
    sa, sb = mat("Rock", "#8f877c"), mat("RockDark", "#6f675e")
    moss = mat("Moss", "#5f7a3c")
    root = empty("Rock", size=0.3)
    m = Mesh()
    rnd = random.Random(9)
    pts = [(math.cos(a) * rnd.uniform(0.45, 0.6), math.sin(a) * rnd.uniform(0.35, 0.5), 0) for a in [i * 1.05 for i in range(6)]]
    pts += [(math.cos(a) * rnd.uniform(0.3, 0.45), math.sin(a) * rnd.uniform(0.25, 0.4), rnd.uniform(0.38, 0.55)) for a in [i * 1.26 + 0.4 for i in range(5)]]
    m.hull(pts, sa)
    m.hull([(0.42 + x, 0.25 + y, z) for (x, y, z) in ((-0.2, -0.15, 0), (0.2, -0.1, 0), (0.0, 0.2, 0), (0.0, 0.0, 0.3), (0.1, -0.05, 0.25))], sb)
    m.hull([(x, y, z) for (x, y, z) in ((-0.25, -0.2, 0.44), (0.2, -0.15, 0.5), (0.0, 0.2, 0.47), (0.0, 0.0, 0.58))], moss)
    m.finish("RockMesh", parent=root)
    export("rock")
    render("rock")


def _blades(m, g, n, h, seed, spread=0.16):
    rnd = random.Random(seed)
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-0.3, 0.3)
        r = rnd.uniform(0.02, spread)
        x, y = math.cos(a) * r, math.sin(a) * r
        lean = (math.cos(a) * 0.12, math.sin(a) * 0.12)
        hh = h * rnd.uniform(0.7, 1.1)
        m.hull([(x - 0.04, y - 0.02, 0), (x + 0.04, y + 0.02, 0), (x, y + 0.03, 0), (x + lean[0], y + lean[1], hh)], g)


def tuft():
    reset()
    g1, g2 = mat("Grass", "#6f8f3c"), mat("GrassLight", "#93a84a")
    root = empty("Tuft", size=0.2)
    m = Mesh()
    _blades(m, g1, 5, 0.42, 1)
    _blades(m, g2, 3, 0.32, 2, 0.1)
    m.finish("TuftMesh", parent=root)
    export("tuft")
    render("tuft")


def flowers():
    reset()
    g1 = mat("Grass", "#6f8f3c")
    heads = [mat("Petal", "#f2e9d8"), mat("PetalYellow", "#ecc23c"), mat("PetalRed", "#d9506a")]
    root = empty("Flowers", size=0.2)
    m = Mesh()
    _blades(m, g1, 4, 0.3, 5)
    for i, (x, y, h) in enumerate(((0.1, 0.05, 0.42), (-0.12, 0.08, 0.36), (0.02, -0.12, 0.48))):
        m.box((x, y, 0), (0.025, 0.025, h), g1, pivot="b")
        m.cyl((x, y, h - 0.02), 0.075, 0.05, heads[i], n=5, r2=0.05)
    m.finish("FlowersMesh", parent=root)
    export("flowers")
    render("flowers")


def build():
    for f in (wall, tower, gate, stall, signpost, smithy, house2, cypress, rock, tuft, flowers):
        f()


if __name__ == "__main__":
    which = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for f in (wall, tower, gate, stall, signpost, smithy, house2, cypress, rock, tuft, flowers):
        if not which or f.__name__ in which:
            f()
