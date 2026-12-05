"""Village square landmarks, Anatolian style (front faces Blender -Y = glTF +Z, origin at base centre):
  cinar.glb   huge plane tree (cinar) with a stone ring bench, canopy starts at 4.6 m
  cesme.glb   Ottoman village fountain, 'Water' trough
  kahve.glb   teahouse corner 5 x 3.5 m under a vine pergola, 'Lamp' emissive
  kilim.glb   rope line between two poles with two woven rugs
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

RED, INDIGO, OCHRE, CREAM = "#a8322a", "#2e3f6e", "#c8962e", "#e9dcc0"
STONE_A, STONE_B, STONE_C = "#9b9283", "#857c70", "#aea596"
TIMBER = "#5e3d24"


def limb(m, a, b, r0, r1, mt, n=6, spin=0):
    a, b = Vector(a), Vector(b)
    d = b - a
    e = d.normalized().to_track_quat("Z", "Y").to_euler()
    return m.cyl(a, r0, d.length, mt, n=n, r2=r1, rot=[math.degrees(x) for x in e], spin=spin)


def cinar():
    reset()
    bark, barkd = mat("Bark", "#6b5a48"), mat("BarkDark", "#4d3f31")
    g1, g2, g3 = mat("Leaf", "#5f7a2e"), mat("LeafWarm", "#8a8f36"), mat("LeafDark", "#46602a")
    stone, stoneb = mat("Stone", STONE_A), mat("StoneDark", STONE_B)
    root = empty("Cinar", size=0.5)
    m = Mesh()
    m.cyl((0, 0, 0), 1.0, 0.55, barkd, n=7, r2=0.72, spin=10)
    for (x, y, s) in ((0.25, 0.05, 0), (-0.22, 0.2, 20), (-0.1, -0.27, 40)):
        m.cyl((x, y, 0.4), 0.52, 2.5, bark, n=6, r2=0.42, spin=s, off=(x * -0.2, y * -0.2))
    # four big limbs
    tips = [(1.9, 0.5, 5.6), (-1.6, 1.3, 5.4), (-1.0, -1.7, 5.7), (0.9, -1.4, 5.2)]
    for i, t in enumerate(tips):
        a = (0.1 * (i - 1.5), 0.05 * i, 2.7)
        mid = (t[0] * 0.55, t[1] * 0.55, 4.0)
        limb(m, a, mid, 0.38, 0.3, bark, n=5, spin=i * 15)
        limb(m, mid, t, 0.3, 0.17, bark, n=5)
        limb(m, mid, (t[0] * 1.5, t[1] * 1.5, t[2] + 0.5), 0.17, 0.09, barkd, n=4)
    # exposed roots
    for i, th in enumerate((20, 100, 175, 250, 325)):
        c, s = math.cos(math.radians(th)), math.sin(math.radians(th))
        L = 1.5 + 0.3 * (i % 2)
        limb(m, (c * 0.55, s * 0.55, 0.45), (c * L, s * L, 0.02), 0.2, 0.07, barkd, n=4)
    # stone ring bench with gaps
    for i in range(12):
        if i in (2, 3, 8):
            continue
        th = 2 * math.pi * i / 12 + 0.08
        m.box((math.cos(th) * 2.0, math.sin(th) * 2.0, 0), (0.82, 0.5, 0.45), stone if i % 2 else stoneb,
              rot=(0, 0, math.degrees(th) + 90 + (i % 3) * 3), pivot="b", top=(0.95, 0.9))
    # umbrella canopy, flattened blobs
    blobs = [(0, 0, 7.3, 3.2, g1), (3.6, 0.8, 6.5, 2.7, g2), (-3.4, 1.4, 6.4, 2.8, g1),
             (-1.8, -3.6, 6.4, 2.6, g3), (2.4, -3.4, 6.2, 2.5, g2), (0.4, 3.8, 6.5, 2.6, g3),
             (-4.6, -1.6, 6.0, 2.0, g3), (4.8, -2.0, 6.0, 1.9, g1), (1.2, 0.3, 8.3, 2.2, g2)]
    for i, (x, y, z, r, mt) in enumerate(blobs):
        m.ico((x, y, z), r, mt, sub=1, scale=(1, 1, 0.42), jitter=0.14, seed=i + 3, rot=(0, 0, i * 23))
    m.finish("CinarMesh", parent=root)
    export("cinar")
    render("cinar", view=(0.7, -1.0, 0.45))


def cesme():
    reset()
    st, stb, stc = mat("Stone", STONE_A), mat("StoneDark", STONE_B), mat("StoneLight", STONE_C)
    niche = mat("Niche", "#5f594f")
    brass = mat("Brass", "#b58a2a", rough=0.35, metal=0.7)
    water = mat("Water", "#3f7f8f", rough=0.15)
    moss = mat("Moss", "#5c7a30")
    roof, roofd = mat("Roof", "#8e5238"), mat("RoofRidge", "#6a3a28")
    root = empty("Cesme", size=0.4)
    m = Mesh()
    m.box((0, 0, 0), (2.7, 1.25, 0.22), stb, pivot="b")                       # plinth
    # body (hull) with a chipped front-right top corner
    X, Y, Z0, Z1 = 1.2, 0.5, 0.22, 2.6
    pts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            pts += [(sx * X, sy * Y, Z0), (sx * (X - 0.03), sy * (Y - 0.02), Z1 - (0.02 if sx < 0 else 0))]
    pts = [p for p in pts if not (p[0] > 0 and p[1] < 0 and p[2] > 2)]
    pts += [(1.0, -0.42, 2.38), (1.17, -0.3, 2.52), (1.1, -0.5, 2.0), (0.86, -0.5, 2.6)]
    m.hull(pts, st)
    m.box((1.15, -0.5, 1.2), (0.28, 0.1, 0.35), stc, rot=(0, 0, 4))                 # proud stones
    m.box((-1.1, -0.51, 0.7), (0.32, 0.1, 0.26), stb)
    m.box((-0.95, -0.51, 2.3), (0.4, 0.1, 0.25), stc, rot=(0, 3, 0))
    m.box((1.0, -0.51, 0.55), (0.3, 0.1, 0.22), stc)
    m.box((0.55, -0.51, 1.9), (0.1, 0.1, 0.1), stb)  # chipped debris
    m.box((1.25, -0.8, 0.22), (0.12, 0.1, 0.07), stb, rot=(0, 0, 30))
    # arch surround and recessed niche (pointed arch)
    def arch(w, zs, za, y0, y1, mt):
        pts = []
        for y in (y0, y1):
            pts += [(-w, y, 0.55), (w, y, 0.55), (-w, y, zs), (w, y, zs), (-w * 0.55, y, zs + (za - zs) * 0.7),
                    (w * 0.55, y, zs + (za - zs) * 0.7), (0, y, za)]
        m.hull(pts, mt)
    arch(0.68, 1.55, 2.2, -0.5, -0.56, stc)
    arch(0.5, 1.45, 2.05, -0.56, -0.585, niche)
    m.box((0, -0.575, 2.35), (0.9, 0.06, 0.2), stb, rot=(0, 0, 0.5))               # carved panel
    for i in range(4):
        m.box((-0.3 + i * 0.2, -0.6, 2.35), (0.1, 0.03, 0.05 + 0.03 * (i % 2)), niche)
    m.box((0, -0.58, 1.6), (0.12, 0.05, 0.12), niche, rot=(0, 45, 0))                 # carved rosette
    limb(m, (0, -0.58, 1.12), (0, -0.92, 1.1), 0.045, 0.05, brass, n=5)             # spout
    m.box((0, -0.6, 1.2), (0.2, 0.05, 0.22), brass)
    m.cyl((0, -0.99, 1.1), 0.05, 0.1, brass, n=5, scale=(1, 1))
    # trough basin and water
    m.box((0, -1.0, 0.22), (1.9, 0.12, 0.5), st, pivot="b")
    m.box((0, -1.62, 0.22), (1.9, 0.12, 0.46), stc, pivot="b")
    for sx in (-1, 1):
        m.box((sx * 0.93, -1.31, 0.22), (0.12, 0.74, 0.48), st, pivot="b")
    m.box((0, -1.31, 0.22), (1.76, 0.62, 0.3), stb, pivot="b")
    m.box((0.3, -0.76, 0.7), (0.5, 0.12, 0.05), moss)
    m.ico((-1.15, -0.5, 0.35), 0.28, moss, sub=1, scale=(1.2, 0.4, 0.8), jitter=0.2, seed=2)
    m.ico((0.6, -1.66, 0.7), 0.2, moss, sub=1, scale=(1.5, 0.35, 0.5), jitter=0.2, seed=5)
    m.ico((1.1, 0.0, 2.58), 0.3, moss, sub=1, scale=(1.2, 1.0, 0.35), jitter=0.2, seed=8)
    # eave roof
    pts = [(x, y, z) for x in (-1.4, 1.4) for (y, z) in ((0.6, 3.0), (0.6, 2.92), (-0.7, 2.66), (-0.7, 2.72))]
    m.hull(pts, roof)
    m.box((0, 0.6, 2.95), (2.8, 0.12, 0.12), roofd)
    m.box((0, -0.7, 2.64), (2.8, 0.08, 0.1), roofd, rot=(2, 0, 0))
    m.finish("CesmeMesh", parent=root)
    w = Mesh()
    w.box((0, -1.31, 0.52), (1.7, 0.58, 0.05), water, rot=(0, 0, 0))
    w.finish("Water", parent=root)
    export("cesme")
    render("cesme", view=(0.6, -1.0, 0.55))


def kahve():
    reset()
    wood, woodl, woodd = mat("Timber", TIMBER), mat("WoodLight", "#a87a48"), mat("TimberDark", "#432a18")
    vine, vine2 = mat("Vine", "#5a7a2c"), mat("VineWarm", "#86903a")
    red, indigo, ochre, cream = mat("Red", RED), mat("Indigo", INDIGO), mat("Ochre", OCHRE), mat("Cream", CREAM)
    copper = mat("Copper", "#b0652f", rough=0.35, metal=0.6)
    glass = mat("Tea", "#c8631a", rough=0.2)
    lamp = mat("Lamp", "#ffd98a", rough=0.4, emit="#ffb648", strength=1.6)
    root = empty("Kahve", size=0.4)
    m = Mesh()
    rnd = random.Random(7)
    H = 2.55
    for i, (x, y) in enumerate(((-2.3, -1.55), (2.3, -1.55), (-2.3, 1.55), (2.3, 1.55))):
        m.box((x, y, 0), (0.14, 0.14, H + 0.05 * (i % 2)), wood, pivot="b", rot=(rnd.uniform(-1.5, 1.5), rnd.uniform(-1.5, 1.5), rnd.uniform(0, 20)))
        m.box((x, y, 0), (0.28, 0.28, 0.12), mat("Stone", STONE_B), pivot="b")
    for y in (-1.55, 1.55):
        m.box((0, y, H), (5.0, 0.14, 0.14), woodd, rot=(0, 0.6 * (1 if y < 0 else -1), 0), pivot="b")
    for x in (-2.25, -1.35, -0.45, 0.45, 1.35, 2.25):
        m.box((x, 0, H + 0.14), (0.08, 3.5, 0.08), woodl, rot=(0, 0, rnd.uniform(-1, 1)), pivot="b")
    m.box((-2.3, 0, 2.15), (0.08, 3.1, 0.07), wood, pivot="b")
    # vines on the roof and hanging down
    vb = [(-1.5, 0.5, 2.8, 0.85, vine), (0.1, 0.8, 2.85, 0.9, vine2), (1.5, 0.2, 2.82, 0.85, vine),
          (-0.6, -0.9, 2.78, 0.6, vine2), (1.9, 1.1, 2.8, 0.6, vine2)]
    for i, (x, y, z, r, mt) in enumerate(vb):
        m.ico((x, y, z), r, mt, sub=1, scale=(1.2, 1.1, 0.4), jitter=0.15, seed=i)
    m.ico((2.35, -1.55, 2.2), 0.3, vine, sub=1, scale=(0.6, 0.6, 1.4), jitter=0.12, seed=21)
    m.ico((-2.3, 1.55, 2.2), 0.28, vine2, sub=1, scale=(0.6, 0.6, 1.2), jitter=0.12, seed=22)
    # floor mat
    m.box((0.0, 0.1, 0.0), (3.3, 1.9, 0.03), cream, pivot="b", rot=(0, 0, 3))
    m.box((0.0, 0.1, 0.03), (3.0, 1.6, 0.012), red, pivot="b", rot=(0, 0, 3))
    m.hull([(x * 1.0 + 0.0, y + 0.1, z) for x in (-0.7, 0.7) for y, z in ((0, 0.052), (0, 0.04))] + [(0, 0.8, 0.04), (0, -0.6, 0.04), (0, 0.8, 0.052), (0, -0.6, 0.052)], indigo)
    # tables and stools
    tables = [(-0.95, 0.25, 8), (0.95, 0.0, -6)]
    for (x, y, a) in tables:
        m.cyl((x, y, 0.04), 0.07, 0.4, wood, n=5, r2=0.09)
        m.box((x, y, 0.4), (0.72, 0.7, 0.06), woodl, rot=(0, 0, a), pivot="b")
        for k in range(2):
            gx = x + (-0.15 + 0.3 * k) * math.cos(math.radians(a))
            gy = y + (-0.15 + 0.3 * k) * math.sin(math.radians(a)) + 0.06 * k - 0.04
            m.cyl((gx, gy, 0.46), 0.04, 0.09, glass, n=5, r2=0.05)
            m.cyl((gx, gy, 0.455), 0.065, 0.015, cream, n=5)
    stools = [(-1.4, -0.4, 5), (-0.35, 0.3, 40), (-0.9, 0.95, 70), (0.4, -0.45, 12), (1.45, -0.1, 60), (1.0, 0.7, 25)]
    for i, (x, y, a) in enumerate(stools):
        m.cyl((x, y, 0), 0.15, 0.33, wood, n=5, r2=0.17, spin=a)
        m.cyl((x, y, 0.33), 0.19, 0.04, [red, indigo, ochre][i % 3], n=6, spin=a + 8)      # cushion
    # samovar on a small stand
    sx, sy = 1.9, 1.15
    m.box((sx, sy, 0), (0.6, 0.45, 0.62), wood, pivot="b", rot=(0, 0, -8))
    m.box((sx, sy, 0.62), (0.68, 0.52, 0.05), woodl, pivot="b", rot=(0, 0, -8))
    m.cyl((sx, sy, 0.67), 0.2, 0.46, copper, n=8, r2=0.17)
    m.cyl((sx, sy, 1.13), 0.2, 0.12, copper, n=8, r2=0.1)
    m.cyl((sx, sy, 1.25), 0.06, 0.15, copper, n=6, r2=0.04)
    limb(m, (sx - 0.18, sy - 0.05, 0.85), (sx - 0.38, sy - 0.1, 0.98), 0.025, 0.03, copper, n=4)
    m.box((sx + 0.22, sy, 0.9), (0.05, 0.14, 0.16), woodd)
    m.cyl((sx - 0.1, sy - 0.1, 1.37), 0.16, 0.13, copper, n=7, r2=0.1)    # small kettle on top
    m.box((-1.9, 1.2, 0), (0.34, 0.34, 0.3), woodd, pivot="b", rot=(0, 0, 25))        # firewood box
    m.box((-1.9, 1.2, 0.3), (0.3, 0.06, 0.06), wood, rot=(0, 0, 70))
    m.finish("KahveMesh", parent=root)
    l = Mesh()
    l.ico((0.05, -0.1, 1.95), 0.17, lamp, sub=1, scale=(1, 1, 1.3), jitter=0.05, seed=1)
    l.finish("Lamp", parent=root)
    m = Mesh()
    m.box((0.05, -0.1, 2.2), (0.02, 0.02, 0.5), woodd, pivot="b")
    m.cyl((0.05, -0.1, 2.12), 0.06, 0.05, copper, n=6, r2=0.0)
    m.finish("LampCord", parent=root)
    export("kahve")
    render("kahve", view=(0.5, -1.0, 0.7))


def kilim():
    reset()
    wood, woodd = mat("Timber", TIMBER), mat("TimberDark", "#432a18")
    red, indigo, ochre, cream = mat("Red", RED), mat("Indigo", INDIGO), mat("Ochre", OCHRE), mat("Cream", CREAM)
    rope = mat("Rope", "#b5a07a")
    root = empty("Kilim", size=0.3)
    m = Mesh()
    m.cyl((-1.5, 0, 0), 0.08, 2.25, wood, n=5, r2=0.06, rot=(0, -1.5, 0))
    m.cyl((1.5, 0, 0), 0.08, 2.15, woodd, n=5, r2=0.06, rot=(0, 2, 0))
    m.box((-1.5, 0, 2.2), (0.16, 0.16, 0.06), woodd)
    pts = [(-1.5, 0, 1.95), (-0.75, 0, 1.87), (0, 0, 1.84), (0.75, 0, 1.87), (1.5, 0, 1.93)]
    for a, b in zip(pts[::2], pts[2::2]):
        limb(m, a, b, 0.018, 0.018, rope, n=3)

    def diamond(cx, cz, w, h, y, mt, t=0.012):
        m.hull([(cx + dx * w, y + dy, cz + dz * h) for dy in (0, -t) for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1))], mt)

    def rug(cx, top, w, h, base, band, c1, c2, c3, tilt):
        z0 = top - h
        y = 0.0
        m.box((cx, y, z0), (w, 0.03, h), base, pivot="b", rot=(0, tilt, 0))
        yf = -0.016
        for z in (z0 + 0.04, top - 0.15):
            m.box((cx, yf - 0.004, z), (w - 0.02, 0.012, 0.11), band, pivot="b", rot=(0, tilt, 0))
        mz = z0 + h * 0.5
        diamond(cx, mz, w * 0.32, h * 0.26, yf, c1)
        diamond(cx, mz, w * 0.2, h * 0.16, yf - 0.012, c2)
        diamond(cx, mz, w * 0.08, h * 0.07, yf - 0.024, c3)
        for sx in (-1, 1):
            diamond(cx + sx * w * 0.38, mz, w * 0.07, h * 0.1, yf - 0.004, c2)
            m.box((cx + sx * w * 0.3, 0, top - 0.03), (0.04, 0.05, 0.1), rope, pivot="b")
        m.box((cx, 0, z0 - 0.07), (w * 0.9, 0.02, 0.1), cream, pivot="b")         # fringe

    rug(-0.62, 1.88, 0.95, 1.3, red, indigo, cream, ochre, indigo, 1.5)
    rug(0.6, 1.85, 0.8, 1.05, indigo, red, ochre, cream, red, -2)
    m.finish("KilimMesh", parent=root)
    export("kilim")
    render("kilim", view=(0.3, -1.0, 0.25))


ALL = (cinar, cesme, kahve, kilim)


def build():
    for f in ALL:
        f()


if __name__ == "__main__":
    which = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for f in ALL:
        if not which or f.__name__ in which:
            f()
