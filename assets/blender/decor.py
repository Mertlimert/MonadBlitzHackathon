"""Anatolian village dressing (front = Blender -Y, origin at base centre):
  house3.glb     flat earthen-roof stone house, veranda, red pepper strings ('Window' emissive)
  cart.glb       kagni ox-cart with solid disc wheels, sacks and logs (shafts point to -Y)
  woodpile.glb   firewood against a stone wall, axe in a stump
  haystack.glb   conical haystack on a pole with a pitchfork
  pots.glb       clay jars, broken pot, copper lid and cauldron
  beehives.glb   three woven/log hives on a stone shelf
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

STONE_A, STONE_B, STONE_C = "#9b9283", "#857c70", "#aea596"
WOOD, WOOD_L, WOOD_D = "#6e4a2e", "#a07a4c", "#4f3320"
RED, BLUE, OCHRE, COPPER = "#a8322a", "#2f5e8a", "#c8962e", "#b5653a"
EARTH, STRAW = "#8a6a47", "#cfae5e"


def stones(m, rnd, mats, n, x0, x1, z0, z1, y, side, depth=0.1, along="x", size=(0.5, 0.8, 0.28, 0.42)):
    """n proud stones scattered over a wall face."""
    for i in range(n):
        u = x0 + (x1 - x0) * (i + rnd.uniform(0.1, 0.9)) / n
        z = rnd.uniform(z0, z1)
        w, h = rnd.uniform(size[0], size[1]), rnd.uniform(size[2], size[3])
        if along == "x":
            m.box((u, y + side * depth * 0.3, z), (w, depth, h), rnd.choice(mats), rot=(0, rnd.uniform(-4, 4), 0))
        else:
            m.box((y + side * depth * 0.3, u, z), (depth, w, h), rnd.choice(mats), rot=(rnd.uniform(-4, 4), 0, 0))


def house3():
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    earth, wood, woodl = mat("Earth", EARTH, 1.0), mat("Timber", WOOD), mat("WoodLight", WOOD_L)
    plaster = mat("Plaster", "#b9a47e")
    door = mat("Door", BLUE)
    pep = mat("Pepper", RED)
    win = mat("Window", "#ffd98a", rough=0.4, emit="#ffb648", strength=1.3)
    root = empty("House3", size=0.5)
    rnd = random.Random(31)
    m = Mesh()
    GX, GY, GZ = 2.5, 2.25, 2.5
    m.box((0, 0, 0), (2 * GX + 0.14, 2 * GY + 0.14, 0.3), sb, pivot="b")
    m.box((0, 0, 0.3), (2 * GX, 2 * GY, GZ - 0.3), sa, pivot="b", top=(0.99, 0.99))
    mats = [sb, sc, sb, sa]
    stones(m, rnd, mats, 9, -GX + 0.3, GX - 0.5, 0.45, GZ - 0.3, -GY - 0.01, -1)             # front
    stones(m, rnd, mats, 5, -GY + 0.3, GY - 0.3, 0.45, GZ - 0.3, GX + 0.01, 1, along="y")    # right
    stones(m, rnd, mats, 5, -GY + 0.3, GY - 0.3, 0.45, GZ - 0.3, -GX - 0.01, -1, along="y")  # left
    # flat earth roof of the ground floor = terrace, low parapet
    m.box((0, 0, GZ), (2 * GX + 0.3, 2 * GY + 0.3, 0.14), earth, pivot="b")
    m.box((-0.1, GY + 0.05, GZ + 0.14), (2 * GX + 0.2, 0.22, 0.28), sb, pivot="b")
    m.box((-GX - 0.02, -0.1, GZ + 0.14), (0.22, 2 * GY + 0.2, 0.28), sa, pivot="b")
    # upper room (asymmetric, on the right/back)
    U0, U1 = GZ + 0.14, 4.75
    ux0, ux1, uy0, uy1 = 0.0, 2.35, -0.6, 2.0
    m.box(((ux0 + ux1) / 2, (uy0 + uy1) / 2, U0), (ux1 - ux0, uy1 - uy0, U1 - U0), plaster, pivot="b", top=(0.99, 0.99))
    for y in (uy0, uy1):
        m.box(((ux0 + ux1) / 2, y, U0 + 0.5), (ux1 - ux0 + 0.12, 0.1, 0.12), wood, pivot="b")
    m.box((1.2, 0.7, U1), (ux1 - ux0 + 0.35, uy1 - uy0 + 0.35, 0.16), earth, pivot="b")
    for sx, sy, w, d in ((0, 1, 2.8, 0.2), (0, -1, 2.8, 0.2)):
        m.box((1.2, (uy1 + 0.18) if sy > 0 else (uy0 - 0.15), U1 + 0.16), (w, d, 0.24), sa, pivot="b", rot=(0, 0, rnd.uniform(-1, 1)))
    m.box((ux1 + 0.15, 0.7, U1 + 0.16), (0.2, 2.9, 0.24), sa, pivot="b")
    # chimney, stone, on the terrace
    m.box((-1.7, 1.3, GZ + 0.14), (0.6, 0.55, 1.7), sb, pivot="b", top=(0.9, 0.9))
    m.box((-1.7, 1.3, GZ + 1.84), (0.78, 0.7, 0.12), sc, pivot="b")
    # veranda in front of the upper room, over the terrace
    vy = -GY + 0.2
    V = GZ + 0.14
    m.box((1.2, (vy + uy0) / 2, V), (2.5, uy0 - vy + 0.3, 0.1), woodl, pivot="b")            # deck
    for x in (0.02, 1.2, 2.38):
        m.box((x, vy, V), (0.12, 0.12, 1.75 + rnd.uniform(-0.04, 0.04)), wood, pivot="b", rot=(0, rnd.uniform(-1, 1), 0))
    m.box((1.2, vy, V + 1.7), (2.65, 0.16, 0.18), wood, pivot="b")                             # veranda beam
    m.box((1.2, vy + 0.55, V + 2.0), (2.7, 1.3, 0.1), earth, pivot="b", rot=(-7, 0, 0))      # lean-to roof
    for z in (0.45, 0.95):                                                                    # railings
        m.box((1.2, vy, V + z), (2.45, 0.07, 0.07), woodl, pivot="b")
        m.box((2.4, (vy + uy0) / 2, V + z), (0.07, uy0 - vy, 0.07), woodl, pivot="b")
    m.box((0.75, vy, V + 0.1), (0.07, 0.07, 0.9), wood, pivot="b")
    m.box((1.75, vy, V + 0.1), (0.07, 0.07, 0.9), wood, pivot="b")
    # drying pepper strings hanging from the beam
    for i, x in enumerate((0.35, 0.65, 1.55, 1.85, 2.15)):
        h = rnd.uniform(0.5, 0.85)
        m.box((x, vy + 0.04, V + 1.7 - h), (0.14, 0.12, h), pep, pivot="b", rot=(0, 0, rnd.uniform(-6, 6)))
    # blue door (ground floor, left) with timber lintel, small stone step
    m.box((-1.4, -GY - 0.03, 0.3), (0.95, 0.1, 1.75), door, pivot="b")
    m.box((-1.4, -GY - 0.06, 2.05), (1.25, 0.14, 0.16), wood, pivot="b")
    m.box((-1.4, -GY - 0.28, 0), (1.1, 0.5, 0.2), sb, pivot="b")
    # ground floor and upper window frames
    for (x, y, z, w) in ((1.0, -GY - 0.03, 1.15, 0.6), (-0.15, -GY - 0.03, 1.4, 0.4)):
        m.box((x, y - 0.02, z - 0.04), (w + 0.2, 0.08, 0.7), wood, pivot="b")
    m.box((1.55, uy0 - 0.03, 3.1), (0.8, 0.08, 0.9), wood, pivot="b")
    # logs poking out of the wall just below the terrace
    for i, x in enumerate((-2.0, -1.0, 0.1, 1.4)):
        m.cyl((x, -GY - 0.1, GZ - 0.28 - 0.05 * (i % 2)), 0.07, 0.4 + 0.1 * (i % 3), wood, n=5, rot=(90, 0, 0))
    for y in (-1.2, 0.3, 1.5):
        m.cyl((-GX - 0.05, y, GZ - 0.3), 0.07, 0.45, wood, n=5, rot=(0, -90, 0))
    m.finish("House3Mesh", parent=root)
    m = Mesh()
    m.box((1.0, -GY - 0.08, 1.15), (0.6, 0.06, 0.5), win, pivot="b")
    m.box((-0.15, -GY - 0.08, 1.4), (0.4, 0.06, 0.4), win, pivot="b")
    m.box((1.55, uy0 - 0.08, 3.2), (0.6, 0.06, 0.6), win, pivot="b")
    m.box((ux1 + 0.01, 1.0, 3.3), (0.06, 0.45, 0.5), win, pivot="b")
    m.finish("Window", parent=root)
    export("house3")
    render("house3")


def cart():
    reset()
    wood, woodl, woodd = mat("Timber", WOOD), mat("WoodLight", WOOD_L), mat("WoodDark", WOOD_D)
    sack, sack2 = mat("Sack", "#b9a47e"), mat("Sack2", "#9c8a66")
    iron = mat("Iron", "#3d4149", rough=0.5, metal=0.5)
    root = empty("Cart", size=0.4)
    rnd = random.Random(8)
    m = Mesh()
    B = 0.78
    m.box((0, 0.1, B), (1.15, 2.0, 0.08), woodl, pivot="b")
    for sx in (-1, 1):
        x = sx * 0.58
        m.box((x, 0.1, B + 0.08), (0.06, 2.0, 0.12), wood, pivot="b")
        m.box((x, 0.1, B + 0.35), (0.05, 2.0, 0.1), wood, pivot="b")
        for y in (-0.8, 0.1, 1.0):
            m.box((x, y + rnd.uniform(-0.04, 0.04), B + 0.08), (0.07, 0.07, 0.5), woodd, pivot="b", rot=(0, rnd.uniform(-3, 3), 0))
        m.box((sx * 0.4, -0.6, B - 0.1), (0.1, 2.6, 0.1), woodd, pivot="b", rot=(-6, 0, 0))   # shafts to the front (-Y)
    m.box((0, 0.2, B - 0.12), (1.3, 0.08, 0.1), woodd, pivot="b")
    m.box((0, 0.3, 0.63), (1.9, 0.09, 0.09), woodd, pivot="b")                                 # axle
    m.box((0, -1.55, B + 0.3), (0.95, 0.07, 0.07), wood, pivot="b", rot=(0, 5, 0))            # yoke
    for sx in (-1, 1):                                                                          # solid wheels
        x = sx * 0.88
        m.cyl((x - 0.05, 0.3, 0.68), 0.68, 0.1, woodl, n=10, rot=(0, 90, 0), spin=rnd.uniform(0, 30))
        m.cyl((x - 0.02, 0.3, 0.68), 0.15, 0.2, wood, n=6, rot=(0, 90, 0))
    # sacks
    for i, (x, y, r) in enumerate(((-0.25, 0.7, 0.24), (0.2, 0.75, 0.22), (-0.2, 0.2, 0.23))):
        m.cyl((x, y, B + 0.08), r, 0.5, sack if i % 2 == 0 else sack2, n=6, r2=0.13, off=(rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05)))
    m.cyl((0.22, 0.1, B + 0.08), 0.22, 0.4, sack2, n=6, r2=0.12, rot=(0, 0, 0))
    # logs
    for i, (x, z) in enumerate(((-0.2, 0.0), (0.12, 0.02), (-0.05, 0.17))):
        m.cyl((x - 0.55, -0.45 + i * 0.05, B + 0.2 + z), 0.09, 1.1, woodl if i != 1 else wood, n=6, rot=(0, 90, rnd.uniform(0, 20)))
    m.finish("CartMesh", parent=root)
    export("cart")
    render("cart")


def woodpile():
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    wood, woodl, woodd = mat("Timber", WOOD), mat("WoodLight", WOOD_L), mat("WoodDark", WOOD_D)
    iron = mat("Iron", "#3d4149", rough=0.5, metal=0.5)
    root = empty("Woodpile", size=0.4)
    rnd = random.Random(12)
    m = Mesh()
    m.box((0, 0.75, 0), (2.1, 0.45, 0.8), sa, pivot="b", top=(1, 0.9))
    for i in range(4):
        x = -0.75 + i * 0.5 + rnd.uniform(-0.06, 0.06)
        m.box((x, 0.5, 0.35 + rnd.uniform(0, 0.25)), (rnd.uniform(0.3, 0.45), 0.1, rnd.uniform(0.2, 0.3)), sb if i % 2 else sc)
    m.box((0.05, 0.75, 0.8), (2.0, 0.42, 0.1), sb, pivot="b", rot=(0, 0, 1.2))
    rows = [(-0.95, 5, 0.0), (-0.9, 4, 0.2), (-0.78, 4, 0.4)]
    for r, (x0, cnt, z0) in enumerate(rows):
        for k in range(cnt):
            m.cyl((x0 + 0.06 + k * 0.2 + rnd.uniform(-0.02, 0.02), 0.5, 0.1 + z0 + rnd.uniform(0, 0.03)), 0.09 + rnd.uniform(-0.01, 0.02), 0.7 - 0.1 * (r % 2),
                  woodl if (k + r) % 3 else wood, n=5, rot=(90, 0, 0), spin=rnd.uniform(0, 70))
    m.cyl((0.95, 0.1, 0.0), 0.28, 0.5, woodl, n=7)                                                  # stump
    m.box((0.95, 0.1, 0.5), (0.5, 0.1, 0.05), woodd, pivot="b", rot=(0, 0, 5))
    m.box((0.95, 0.1, 0.45), (0.04, 0.04, 0.7), wood, pivot="b", rot=(0, 28, 0))               # axe handle
    m.box((0.85, 0.1, 0.52), (0.2, 0.05, 0.14), iron, pivot="b", rot=(0, 28, 0))
    m.finish("WoodpileMesh", parent=root)
    export("woodpile")
    render("woodpile")


def haystack():
    reset()
    straw, strawd = mat("Straw", STRAW), mat("StrawDark", "#a98a45")
    wood, woodl = mat("Timber", WOOD), mat("WoodLight", WOOD_L)
    iron = mat("Iron", "#3d4149", rough=0.5, metal=0.5)
    root = empty("Haystack", size=0.4)
    rnd = random.Random(5)
    m = Mesh()
    n = 8
    prof = [(0.0, 1.2), (0.5, 1.25), (1.3, 0.85), (2.0, 0.3)]
    rings = []
    for z, r in prof:
        rings.append([(math.cos(2 * math.pi * i / n + z) * r * rnd.uniform(0.95, 1.04),
                       math.sin(2 * math.pi * i / n + z) * r * rnd.uniform(0.95, 1.04), z + rnd.uniform(-0.04, 0.04) * (z > 0)) for i in range(n)])
    rings.append([(0.03, 0.0, 2.45)])
    m.loft(rings, straw)
    m.cyl((0, 0, 0.0), 1.32, 0.12, strawd, n=8, r2=1.3)
    m.cyl((0, 0, 1.2), 1.0, 0.07, strawd, n=8, r2=0.97, rot=(2, 0, 0))                 # binding
    m.box((0.03, 0, 2.3), (0.07, 0.07, 0.3), wood, pivot="b", rot=(3, 0, 0))             # pole tip
    # pitchfork leaning on the front
    px, py = 0.95, -1.5
    m.box((px, py, 0.0), (0.05, 0.05, 1.9), wood, pivot="b", rot=(-27, 0, 8))
    t = Vector((math.sin(math.radians(8)) * 0, 0, 0))
    for dx in (-0.07, 0, 0.07):
        m.box((px + dx + 0.37 * 0 - 0.05, py + 0.84, 1.67), (0.03, 0.03, 0.45), iron, pivot="b", rot=(-27, 0, 8))
    m.finish("HaystackMesh", parent=root)
    export("haystack")
    render("haystack")


def _vessel(m, c, prof, n, mt, rnd, jit=0.03, cut=None):
    rings = []
    for k, (r, z) in enumerate(prof):
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n + 0.3 * k
            zz = c[2] + z
            if cut and k == len(prof) - 1:
                zz -= cut[i % len(cut)]
            ring.append((c[0] + math.cos(a) * r * (1 + rnd.uniform(-jit, jit)), c[1] + math.sin(a) * r * (1 + rnd.uniform(-jit, jit)), zz))
        rings.append(ring)
    m.loft(rings, mt)


def pots():
    reset()
    clay, clay2, clay3 = mat("Clay", "#b8693e", 0.9), mat("ClayDark", "#8f4e2f", 0.9), mat("ClayPale", "#c99468", 0.9)
    cop, copd = mat("Copper", COPPER, rough=0.35, metal=0.7), mat("CopperDark", "#8a4a2b", rough=0.4, metal=0.6)
    root = empty("Pots", size=0.3)
    rnd = random.Random(21)
    m = Mesh()
    _vessel(m, (-0.4, 0.1, 0), [(0.2, 0), (0.42, 0.35), (0.38, 0.75), (0.2, 0.95), (0.26, 1.02)], 7, clay, rnd)        # big kup
    m.cyl((-0.4, 0.1, 1.0), 0.23, 0.07, copd, n=7, r2=0.2)
    m.cyl((-0.4, 0.1, 1.05), 0.04, 0.07, copd, n=5)
    _vessel(m, (0.15, -0.25, 0), [(0.14, 0), (0.3, 0.25), (0.26, 0.55), (0.13, 0.7), (0.18, 0.76)], 6, clay3, rnd)
    m.cyl((0.15, -0.25, 0.74), 0.14, 0.12, cop, n=6, r2=0.08)                                                      # copper lid
    _vessel(m, (0.45, 0.35, 0), [(0.1, 0), (0.22, 0.2), (0.2, 0.4), (0.11, 0.5), (0.15, 0.55)], 6, clay2, rnd)
    _vessel(m, (-0.2, -0.45, 0), [(0.12, 0), (0.26, 0.22), (0.23, 0.38)], 6, clay, rnd, cut=(0, 0.1, 0.03, 0.14, 0.02, 0.09))   # broken
    m.box((0.0, -0.75, 0.0), (0.2, 0.12, 0.08), clay, pivot="b", rot=(0, 0, 25))                                    # shard
    # copper cauldron
    cx, cy = 0.75, -0.15
    _vessel(m, (cx, cy, 0), [(0.2, 0), (0.38, 0.14), (0.4, 0.34), (0.34, 0.42)], 8, cop, rnd, jit=0.02)
    m.cyl((cx, cy, 0.4), 0.37, 0.04, copd, n=8, r2=0.34)
    m.box((cx - 0.38, cy, 0.4), (0.04, 0.2, 0.2), copd, pivot="b", rot=(0, -15, 0))
    m.box((cx + 0.38, cy, 0.4), (0.04, 0.2, 0.2), copd, pivot="b", rot=(0, 15, 0))
    m.finish("PotsMesh", parent=root)
    export("pots")
    render("pots")


def beehives():
    reset()
    sa, sb, sc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    weave, weaved = mat("Weave", "#a07a4c"), mat("WeaveDark", "#6e4a2e")
    straw = mat("Straw", STRAW)
    dark = mat("Entrance", "#2a1d12")
    root = empty("Beehives", size=0.3)
    rnd = random.Random(14)
    m = Mesh()
    m.box((0, 0.1, 0), (2.5, 0.8, 0.5), sa, pivot="b", top=(1, 0.92))
    for i in range(4):
        m.box((-1.0 + i * 0.67, -0.32, 0.12 + rnd.uniform(0, 0.2)), (rnd.uniform(0.4, 0.6), 0.1, rnd.uniform(0.2, 0.3)), sb if i % 2 else sc)
    m.box((0.05, 0.1, 0.5), (2.6, 0.9, 0.08), sb, pivot="b", rot=(0, 0, 1))
    for i, (x, h, r) in enumerate(((-0.8, 0.8, 0.36), (0.0, 0.65, 0.33), (0.8, 0.9, 0.35))):
        y = 0.05 + rnd.uniform(-0.05, 0.05)
        z0 = 0.58
        m.cyl((x, y, z0), r, h, weave, n=7, r2=r * 0.92, spin=rnd.uniform(0, 40))
        for f in (0.3, 0.65):
            m.cyl((x, y, z0 + h * f), r * 1.06, 0.06, weaved, n=7, r2=r * 1.05)
        m.cyl((x + rnd.uniform(-0.02, 0.02), y, z0 + h), r * 1.25, 0.2, straw, n=7, r2=0.06, rot=(rnd.uniform(-3, 3), 0, 0))
        m.box((x, y - r + 0.02, z0 + 0.04), (0.18, 0.08, 0.08), dark, pivot="b")
    m.finish("BeehivesMesh", parent=root)
    export("beehives")
    render("beehives")


FUNCS = (house3, cart, woodpile, haystack, pots, beehives)


def build():
    for f in FUNCS:
        f()


if __name__ == "__main__":
    which = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for f in FUNCS:
        if not which or f.__name__ in which:
            f()
