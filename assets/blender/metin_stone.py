"""metin_stone.glb - jagged dark rock cluster split by glowing crystal (material `Glow`)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def shard(m, base, r, h, lean, material, n=5, seed=0, squash=(1, 1)):
    rnd = random.Random(seed)
    bx, by, bz = base
    pts = []
    a0 = rnd.uniform(0, 6.28)
    for i in range(n):
        a = a0 + 2 * math.pi * i / n + rnd.uniform(-0.22, 0.22)
        rr = r * rnd.uniform(0.85, 1.15)
        pts.append((bx + math.cos(a) * rr * squash[0], by + math.sin(a) * rr * squash[1], bz))
        t = rnd.uniform(0.5, 0.78)
        rr2 = r * rnd.uniform(0.72, 1.0)
        pts.append((bx + lean[0] * t + math.cos(a) * rr2 * squash[0],
                    by + lean[1] * t + math.sin(a) * rr2 * squash[1], bz + h * t))
    pts.append((bx + lean[0] + rnd.uniform(-0.3, 0.3) * r, by + lean[1] + rnd.uniform(-0.3, 0.3) * r, bz + h))
    m.hull(pts, material)


def build():
    reset()
    rock = mat("Rock", "#3a3446", rough=0.9)
    dark = mat("RockDark", "#262230", rough=0.9)
    rubble = mat("Rubble", "#4a4450", rough=0.95)
    glow = mat("Glow", "#7a2ad6", rough=0.4, emit="#b44cff", strength=3.0)
    root = empty("MetinStone", (0, 0, 0), size=0.3)

    m = Mesh()
    # two main halves leaning apart -> V-shaped crack
    shard(m, (-0.27, 0.02, 0.05), 0.36, 1.58, (-0.10, 0.03), rock, n=5, seed=3, squash=(0.8, 1.15))
    shard(m, (0.27, 0.0, 0.05), 0.34, 1.32, (0.16, -0.02), dark, n=5, seed=8, squash=(0.8, 1.15))
    # side shards
    shard(m, (-0.05, 0.42, 0.05), 0.30, 1.05, (0.0, 0.22), dark, n=5, seed=11)
    shard(m, (-0.55, -0.22, 0.05), 0.24, 0.80, (-0.24, -0.12), dark, n=4, seed=14)
    shard(m, (0.52, 0.30, 0.05), 0.24, 0.72, (0.22, 0.14), rock, n=4, seed=17)
    shard(m, (0.30, -0.42, 0.05), 0.22, 0.62, (0.14, -0.20), rock, n=4, seed=21)
    shard(m, (-0.50, 0.38, 0.05), 0.20, 0.55, (-0.18, 0.16), rock, n=4, seed=25)
    m.finish("Rock", parent=root)

    m = Mesh()
    # glowing core wedged in the crack
    m.hull([(0.0, -0.30, 0.1), (0.0, 0.30, 0.1), (-0.11, 0.0, 0.1), (0.11, 0.0, 0.1),
            (0.0, -0.24, 0.95), (0.0, 0.24, 0.95), (-0.09, 0, 0.95), (0.10, 0, 0.95), (0.03, 0.0, 1.42)], glow)
    # crystal spikes bursting out
    shard(m, (-0.34, -0.36, 0.1), 0.10, 0.78, (-0.20, -0.34), glow, n=4, seed=31)
    shard(m, (0.10, -0.40, 0.1), 0.085, 0.55, (0.02, -0.30), glow, n=4, seed=33)
    shard(m, (0.58, -0.10, 0.1), 0.10, 0.70, (0.34, -0.12), glow, n=4, seed=35)
    shard(m, (0.20, 0.50, 0.1), 0.09, 0.66, (0.22, 0.30), glow, n=4, seed=37)
    shard(m, (-0.62, 0.10, 0.1), 0.085, 0.52, (-0.30, 0.06), glow, n=4, seed=39)
    # veins: thin glowing slivers lying on the rock faces
    m.box((-0.33, -0.335, 0.75), (0.05, 0.06, 0.62), glow, rot=(9, 6, 0), top=(0.4, 1))
    m.box((0.33, -0.31, 0.62), (0.05, 0.06, 0.50), glow, rot=(8, -9, 0), top=(0.4, 1))
    m.finish("Glow", parent=root)

    m = Mesh()
    m.cyl((0, 0, 0), 0.92, 0.14, rubble, n=7, r2=0.66, spin=12)
    rnd = random.Random(5)
    for i in range(7):
        a = i * 0.9 + 0.3
        d = rnd.uniform(0.72, 0.9)
        s = rnd.uniform(0.11, 0.19)
        m.ico((math.cos(a) * d, math.sin(a) * d, s * 0.45), s, rubble if i % 2 else dark, sub=1,
              scale=(1.2, 1.0, 0.75), rot=(rnd.uniform(0, 90), 0, rnd.uniform(0, 90)), jitter=0.18, seed=i)
    for v in m.bm.verts:          # keep everything on or above the ground plane
        v.co.z = max(v.co.z, 0.0)
    m.finish("Rubble", parent=root)

    export("metin_stone")
    render("metin_stone")


if __name__ == "__main__":
    build()
