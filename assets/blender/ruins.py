"""Metin clearing props (origin at base centre, front -Y):
  ruins.glb      broken shrine: two columns, fallen drum, cracked lintel, mossy blocks (~5 x 4 m)
  stele.glb      tilted carved stele + cairn
  deadtree.glb   twisted dead tree with prayer rags (cloth strips)
  glowshroom.glb cluster of small mushrooms, caps emissive material 'Glow'
Run: blender -b -P ruins.py [-- ruins stele ...]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

S1, S2, S3 = "#3b3746", "#4a4552", "#2b2833"
MOSS = "#4f6a3a"


def dirrot(a, b):
    d = Vector(b) - Vector(a)
    e = d.normalized().to_track_quat("Z", "Y").to_euler()
    return [math.degrees(x) for x in e], d.length


def limb(m, a, b, r0, r1, material, n=5):
    rot, L = dirrot(a, b)
    m.cyl(a, r0, L, material, n=n, r2=r1, rot=rot)


def drum(m, c, r, h, material, n=8, spin=0, tilt=(0, 0, 0)):
    m.cyl(c, r, h, material, n=n, r2=r * 0.96, rot=tilt, spin=spin)


def ruins():
    reset()
    a, b, c = mat("Stone", S1), mat("StoneLight", S2), mat("StoneDark", S3)
    moss = mat("Moss", MOSS, rough=1.0)
    root = empty("Ruins", size=0.4)
    m = Mesh()
    # base slab, cracked, half-buried
    m.hull([(-2.4, -1.5, 0), (1.0, -1.7, 0), (2.4, -0.6, 0), (2.2, 1.5, 0), (-1.2, 1.7, 0), (-2.5, 0.4, 0),
            (-2.2, -1.3, 0.12), (0.9, -1.5, 0.14), (2.1, -0.5, 0.1), (2.0, 1.3, 0.12), (-1.1, 1.5, 0.1), (-2.3, 0.4, 0.12)], c)
    # tall column (left): plinth, 3 drums, snapped jagged top, a capital-less shaft
    x, y = -1.3, 0.2
    m.cyl((x, y, 0.12), 0.58, 0.34, b, n=8, r2=0.6)
    drum(m, (x, y, 0.46), 0.46, 1.0, a, spin=8)
    drum(m, (x + 0.02, y, 1.46), 0.45, 0.95, b, spin=20)
    drum(m, (x + 0.03, y + 0.01, 2.41), 0.44, 0.6, a, spin=5)
    m.hull([(x + 0.43 * math.cos(t), y + 0.43 * math.sin(t), 3.0) for t in (0.3, 1.4, 2.5, 3.6, 4.7, 5.6)] +
           [(x + 0.1, y - 0.1, 3.45), (x - 0.25, y + 0.12, 3.2), (x + 0.3, y + 0.15, 3.1)], a)
    # standing wall stub behind the columns
    m.box((-0.2, 1.35, 0.1), (1.3, 0.45, 1.2), c, rot=(0, 0, -6), pivot="b", top=(0.8, 0.9), off=(0.2, 0))
    m.box((-0.2, 1.35, 1.3), (0.9, 0.35, 0.05), moss, rot=(0, 0, -6))
    # short column (right): stump with a slanted break
    x, y = 1.2, 0.5
    m.cyl((x, y, 0.12), 0.56, 0.3, b, n=8, r2=0.6)
    drum(m, (x, y, 0.42), 0.45, 0.85, a, spin=0)
    m.hull([(x + 0.44 * math.cos(t), y + 0.44 * math.sin(t), 1.27 + 0.2 * math.cos(t - 0.5)) for t in (0, 1, 2, 3, 4, 5)] +
           [(x + 0.38 * math.cos(t), y + 0.38 * math.sin(t), 1.27) for t in (0, 3)], a)
    m.cyl((x + 0.02, y, 1.4), 0.14, 0.05, moss, n=5)
    # fallen drum lying in front
    m.cyl((-0.5, -1.15, 0.42), 0.42, 1.2, a, n=8, r2=0.4, rot=(90, 0, 70), spin=10)
    # cracked lintel on the ground in two pieces
    m.box((0.2, -0.7, 0), (1.9, 0.62, 0.42), b, rot=(0, 0, 14), pivot="b", top=(0.96, 0.9))
    m.box((1.6, -1.2, 0), (1.2, 0.58, 0.40), b, rot=(0, 0, -22), pivot="b", top=(0.9, 0.9))
    m.box((0.65, -0.55, 0.42), (1.1, 0.4, 0.05), moss, rot=(0, 0, 14))
    # scattered blocks, some mossy
    for (bx, by, sx, sy, sz, r, mm) in ((-2.0, -0.9, 0.7, 0.55, 0.42, 25, c), (2.0, 1.2, 0.6, 0.6, 0.5, -15, a),
                                         (-0.2, 1.1, 0.8, 0.5, 0.35, 8, b), (0.4, 0.2, 0.5, 0.45, 0.28, 40, c),
                                         (-1.9, 1.2, 0.5, 0.5, 0.3, -35, a)):
        m.box((bx, by, 0), (sx, sy, sz), mm, rot=(0, 0, r), pivot="b", top=(0.9, 0.85))
        m.box((bx, by, sz), (sx * 0.8, sy * 0.7, 0.05), moss, rot=(0, 0, r))
    m.finish("RuinsMesh", parent=root)
    export("ruins")
    render("ruins")


def stele():
    reset()
    a, b, c = mat("Stone", S1), mat("StoneLight", S2), mat("StoneDark", S3)
    moss = mat("Moss", MOSS, rough=1.0)
    root = empty("Stele", size=0.3)
    m = Mesh()
    m.hull([(-0.5, -0.4, 0), (0.1, -0.5, 0), (0.45, 0, 0), (0.1, 0.45, 0), (-0.45, 0.3, 0),
            (-0.4, -0.3, 0.12), (0.1, -0.38, 0.14), (0.35, 0, 0.1), (0.1, 0.35, 0.12), (-0.35, 0.25, 0.1)], c)
    st = Mesh()
    st.box((0, 0, 0), (0.62, 0.22, 1.75), a, pivot="b", top=(0.8, 0.9), off=(0.04, 0))
    fy = -0.115
    def panel(x, z, w, h, r=0, d=0.05, mm=b):
        st.box((x, fy, z), (w, d, h), mm, rot=(0, r, 0))
    panel(0, 0.50, 0.40, 0.045)
    panel(0, 1.34, 0.36, 0.045)
    panel(-0.19, 0.92, 0.045, 0.88)
    panel(0.19, 0.92, 0.045, 0.88)
    panel(0, 0.92, 0.2, 0.2, r=45, mm=c, d=0.06)
    panel(0, 0.92, 0.08, 0.08, r=45, d=0.08)
    panel(0, 1.14, 0.045, 0.22)
    panel(0, 0.70, 0.045, 0.22)
    panel(-0.10, 1.14, 0.1, 0.045)
    panel(0.10, 0.70, 0.1, 0.045)
    st.box((0.05, 0.0, 1.75), (0.22, 0.1, 0.04), moss, rot=(0, 0, 20))
    tilt = Euler([math.radians(v) for v in (-5, 6, 8)], "XYZ").to_matrix()
    for v in st.bm.verts:
        v.co = tilt @ v.co + Vector((-0.15, 0.1, 0.1))
    st.finish("Stele", parent=root)
    # cairn: stacked flat stones
    cx, cy = 0.78, -0.25
    for i, (r_, h_, dx, dy, mm) in enumerate(((0.30, 0.13, 0, 0, c), (0.24, 0.11, 0.02, 0.01, a), (0.19, 0.10, -0.02, 0.02, b),
                                              (0.14, 0.09, 0.02, -0.01, c), (0.09, 0.08, 0, 0, a))):
        z = 0.1 + sum(x[1] for x in ((0.30, 0.13), (0.24, 0.11), (0.19, 0.10), (0.14, 0.09))[:i]) * 0.95
        m.cyl((cx + dx, cy + dy, z), r_, h_, mm, n=6, r2=r_ * 0.85, spin=i * 17, scale=(1, 0.85))
    m.finish("Cairn", parent=root)
    export("stele")
    render("stele")


def deadtree():
    reset()
    bark, bark2 = mat("Bark", "#3d352d", rough=1.0), mat("BarkDark", "#2b2520", rough=1.0)
    root = empty("DeadTree", size=0.4)
    m = Mesh()
    # twisted trunk in 4 leaning segments, root flare
    pts = [(0, 0, 0), (0.18, 0.1, 1.2), (-0.1, 0.25, 2.4), (0.25, 0.1, 3.4), (0.1, -0.1, 4.5)]
    rad = [0.46, 0.34, 0.26, 0.17, 0.03]
    m.cyl((0, 0, 0), 0.62, 0.3, bark2, n=6, r2=0.4)
    for i in range(4):
        limb(m, pts[i], pts[i + 1], rad[i], rad[i + 1], bark, n=6)
    for k, (dx, dy) in enumerate(((0.7, 0.3), (-0.6, 0.4), (0.1, -0.7))):    # surface roots
        limb(m, (dx * 0.2, dy * 0.2, 0.3), (dx, dy, 0.0), 0.16, 0.05, bark2, n=4)
    # (start, end, r0, r1) branches
    br = [((0.18, 0.1, 1.2), (1.5, 0.3, 2.0), 0.11, 0.04), ((1.5, 0.3, 2.0), (2.2, 0.0, 2.1), 0.04, 0.015),
          ((-0.1, 0.25, 2.4), (-1.5, 0.5, 3.1), 0.12, 0.04), ((-1.5, 0.5, 3.1), (-2.0, 0.4, 3.9), 0.04, 0.015),
          ((-0.9, 0.38, 2.75), (-1.3, -0.6, 3.1), 0.05, 0.02),
          ((0.25, 0.1, 3.4), (1.2, -0.2, 4.3), 0.09, 0.03), ((0.25, 0.1, 3.4), (-0.7, 0.3, 4.1), 0.07, 0.025),
          ((0.1, -0.1, 4.5), (0.5, -0.3, 4.9), 0.03, 0.01), ((0.2, 0.15, 1.7), (-0.7, -0.5, 2.2), 0.07, 0.025)]
    for a_, b_, r0, r1 in br:
        limb(m, a_, b_, r0, r1, bark, n=4)
    m.finish("TreeMesh", parent=root)
    cloth = Mesh()
    red, white, green = mat("RagRed", "#a8321f", rough=1.0), mat("RagWhite", "#d8d0bc", rough=1.0), mat("RagGreen", "#3f7a45", rough=1.0)
    # rags tied on low branches: a knot band plus a hanging strip
    for (x, y, z, mm, r) in ((0.9, 0.25, 1.82, red, 10), (1.6, 0.25, 2.05, white, -12), (-1.0, 0.45, 2.88, green, 8),
                             (-1.75, 0.45, 3.5, red, -6), (-1.1, -0.2, 2.95, white, 15), (0.5, 0.2, 1.55, green, 0)):
        cloth.box((x + 0.04, y, z - 0.25), (0.11, 0.02, 0.5), mm, rot=(0, r, 4), top=(1.0, 1))
        cloth.box((x - 0.07, y + 0.02, z - 0.17), (0.08, 0.02, 0.34), mm, rot=(0, -r, 0))
    cloth.finish("Rags", parent=root)
    export("deadtree")
    render("deadtree")


def glowshroom():
    reset()
    stem = mat("Stem", "#9a92a8", rough=0.9)
    glow = mat("Glow", "#1d8fb0", rough=0.5, emit="#9a6bff", strength=1.5)
    glow2 = mat("GlowB", "#6a3fd0", rough=0.5, emit="#9a6bff", strength=1.5)
    root = empty("Glowshroom", size=0.2)
    m = Mesh()
    for (x, y, h, r, mm) in ((0, 0, 0.26, 0.14, glow2), (0.2, 0.08, 0.17, 0.10, glow), (-0.17, 0.1, 0.12, 0.08, glow2),
                             (0.08, -0.2, 0.2, 0.11, glow), (-0.12, -0.14, 0.09, 0.065, glow), (0.28, -0.12, 0.1, 0.07, glow2)):
        m.cyl((x, y, 0), 0.025 + r * 0.12, h, stem, n=4, r2=0.02 + r * 0.1, rot=(0, 0, 0))
        m.cyl((x, y, h - 0.02), r, r * 0.55, mm, n=6, r2=r * 0.25)
    m.finish("ShroomMesh", parent=root)
    export("glowshroom")
    render("glowshroom")


ALL = (ruins, stele, deadtree, glowshroom)


def build():
    for f in ALL:
        f()


if __name__ == "__main__":
    which = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for f in ALL:
        if not which or f.__name__ in which:
            f()
