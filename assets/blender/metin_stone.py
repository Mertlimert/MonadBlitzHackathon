"""metin_stone.glb - ancient basalt monolith with an original glowing groove script, cracks and
crystal shards. Nodes: Rock, Glow (origins on the ground, squashed in Y by the game), Rubble (stays).
Material `Glow` = emissive violet."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def yf(z):
    """front (-Y) surface of the main monolith at height z"""
    return -(0.46 - 0.07 * z)


def groove(m, x, z, w, h, rot, glow, depth=0.05, side=-1):
    y = yf(z) * (1 if side < 0 else 1)
    m.box((x, y - 0.012, z), (w, depth, h), glow, rot=(0, rot, 0))


def build():
    reset()
    rock = mat("Rock", "#3b3746", rough=0.9)
    dark = mat("RockDark", "#2b2833", rough=0.9)
    light = mat("RockLight", "#4a4552", rough=0.9)
    moss = mat("Moss", "#4f6a3a", rough=1.0)
    rubble = mat("Rubble", "#4a4552", rough=0.95)
    glow = mat("Glow", "#a25cff", rough=0.4, emit="#8a3cff", strength=3.0)
    rope = mat("Rope", "#6b5a45", rough=1.0)
    root = empty("MetinStone", (0, 0, 0), size=0.3)

    m = Mesh()
    # main monolith: tapering, off-square, broken (slanted) top
    m.hull([(-0.42, -0.40, 0), (0.26, -0.50, 0), (0.50, 0.05, 0), (0.24, 0.46, 0), (-0.32, 0.44, 0), (-0.50, 0.02, 0),
            (-0.36, -0.36, 1.0), (0.22, -0.42, 1.0), (0.42, 0.04, 1.0), (0.20, 0.38, 1.0), (-0.28, 0.38, 1.0), (-0.42, 0.0, 1.0),
            (-0.26, -0.30, 2.0), (0.14, -0.34, 2.15), (0.30, 0.02, 2.05), (0.10, 0.30, 1.95), (-0.20, 0.28, 1.85), (-0.30, 0.0, 1.8)], rock)
    # broken-off lower-right slab leaning on it
    m.hull([(0.40, -0.52, 0), (0.92, -0.30, 0), (0.88, 0.22, 0), (0.46, 0.10, 0),
            (0.38, -0.42, 0.95), (0.74, -0.26, 0.8), (0.70, 0.16, 0.7), (0.44, 0.06, 1.0)], dark)
    # left buttress stub
    m.hull([(-0.95, -0.15, 0), (-0.55, -0.40, 0), (-0.55, 0.30, 0), (-0.92, 0.28, 0),
            (-0.78, -0.10, 0.62), (-0.52, -0.22, 0.85), (-0.52, 0.20, 0.75), (-0.78, 0.18, 0.5)], light)
    # moss patch on the leaning slab top and a cap on the buttress
    m.hull([(-0.88, -0.06, 0.5), (-0.54, -0.2, 0.82), (-0.54, 0.18, 0.72), (-0.84, 0.18, 0.46),
            (-0.76, -0.08, 0.66), (-0.54, -0.18, 0.88), (-0.54, 0.16, 0.78), (-0.76, 0.14, 0.56)], moss)
    # rope wound round the waist, knotted
    for i in range(6):
        a0 = 2 * math.pi * i / 6
        r = 0.42
        m.box((math.cos(a0) * r * 0.97, math.sin(a0) * r * 0.9 - 0.02, 1.25), (0.30, 0.07, 0.06), rope,
              rot=(0, 0, math.degrees(a0) + 90))
    m.finish("Rock", origin=(0, 0, 0), parent=root)

    m = Mesh()
    # original script: a vertical spine, stacked chevrons, side ticks, diamond sigil at the top
    groove(m, -0.02, 1.15, 0.055, 1.0, 0, glow)
    for k, z in enumerate((0.7, 1.05, 1.4)):
        w = 0.24 - 0.03 * k
        groove(m, -0.02 - w * 0.40, z + 0.07, w, 0.04, 40, glow)
        groove(m, -0.02 + w * 0.40, z + 0.07, w, 0.04, -40, glow)
    groove(m, -0.20, 0.9, 0.17, 0.04, 0, glow)
    groove(m, 0.17, 1.25, 0.17, 0.04, 0, glow)
    groove(m, -0.02, 1.78, 0.14, 0.04, 45, glow)
    groove(m, -0.02, 1.78, 0.14, 0.04, -45, glow)
    # jagged crack down the back-left face
    z = 1.6
    x = -0.30
    for i in range(4):
        dx = (0.09 if i % 2 else -0.08)
        m.box((x + dx / 2, 0.33, z - 0.15), (0.04, 0.05, 0.34), glow, rot=(0, -math.degrees(math.atan2(dx, 0.3)), 0))
        x += dx
        z -= 0.34
    # crystal shards bursting from cracks and the base
    def shard(base, r, h, lean, n=4, seed=0):
        rnd = random.Random(seed)
        bx, by, bz = base
        pts = []
        a0 = rnd.uniform(0, 6.28)
        for i in range(n):
            a = a0 + 2 * math.pi * i / n
            pts.append((bx + math.cos(a) * r, by + math.sin(a) * r, bz))
        pts.append((bx + lean[0], by + lean[1], bz + h))
        m.hull(pts, glow)
    shard((0.30, -0.56, 0.08), 0.09, 0.62, (0.16, -0.20), seed=1)
    shard((0.12, -0.62, 0.06), 0.07, 0.40, (-0.04, -0.20), seed=2)
    shard((-0.40, -0.58, 0.06), 0.08, 0.50, (-0.20, -0.22), seed=3)
    shard((0.52, -0.40, 0.7), 0.06, 0.34, (0.16, -0.14), n=3, seed=4)
    shard((-0.12, -0.34, 1.72), 0.06, 0.34, (-0.05, -0.05), n=3, seed=5)
    shard((0.62, 0.30, 0.05), 0.08, 0.5, (0.2, 0.14), seed=6)
    shard((-0.5, 0.48, 0.05), 0.08, 0.55, (-0.16, 0.2), seed=7)
    # back-side veins so it reads from every yaw
    m.box((0.0, 0.42, 1.0), (0.05, 0.05, 1.1), glow, rot=(-6, 0, 4))
    m.box((-0.2, 0.40, 1.1), (0.16, 0.05, 0.045), glow, rot=(0, 0, 30))
    m.finish("Glow", origin=(0, 0, 0), parent=root)

    m = Mesh()
    rnd = random.Random(5)
    m.cyl((0, 0, 0), 1.0, 0.1, rubble, n=7, r2=0.8, spin=12)
    for i in range(8):
        a = i * 0.8 + 0.4
        d = rnd.uniform(0.95, 1.2)
        s = rnd.uniform(0.10, 0.2)
        cx, cy = math.cos(a) * d, math.sin(a) * d
        pts = [(cx + math.cos(t) * s * rnd.uniform(0.8, 1.3), cy + math.sin(t) * s * rnd.uniform(0.8, 1.1), 0) for t in (0, 1.6, 3.2, 4.7)]
        pts += [(cx + rnd.uniform(-s, s) * 0.4, cy + rnd.uniform(-s, s) * 0.4, s * rnd.uniform(0.7, 1.1))]
        m.hull(pts, rubble if i % 2 else dark)
    # three rag stakes around the base with prayer cloths (cloth tied on sticks)
    for (sx, sy, h, col, rot_) in ((0.82, -0.62, 0.9, "#a8321f", 12), (-0.85, -0.50, 0.75, "#d8d0bc", -8), (-0.15, 0.88, 0.8, "#3f7a45", 20)):
        sm = mat("Stick", "#4a3626", rough=1.0)
        cm = mat("Rag" + col, col, rough=1.0)
        m.box((sx, sy, 0), (0.05, 0.05, h), sm, pivot="b", rot=(rnd.uniform(-6, 6), rnd.uniform(-6, 6), 0))
        m.box((sx + 0.07, sy, h - 0.12), (0.16, 0.015, 0.09), cm, rot=(0, rot_, 12))
        m.box((sx - 0.06, sy, h - 0.28), (0.12, 0.015, 0.07), cm, rot=(0, -rot_, -10))
    for v in m.bm.verts:
        v.co.z = max(v.co.z, 0.0)
    m.finish("Rubble", origin=(0, 0, 0), parent=root)

    export("metin_stone")
    render("metin_stone")


if __name__ == "__main__":
    build()
