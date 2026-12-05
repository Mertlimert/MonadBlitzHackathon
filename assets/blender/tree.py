"""tree.glb - stylised ~4 m tree, low-poly blob canopy. Recolour `Leaves*` materials for autumn variants."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def build():
    reset()
    bark = mat("Bark", "#6e4a2e", rough=0.9)
    leaves = mat("Leaves", "#5f9440", rough=0.9)
    light = mat("LeavesLight", "#8fb048", rough=0.9)
    darkl = mat("LeavesDark", "#44763c", rough=0.9)
    root = empty("Tree", (0, 0, 0), size=0.5)

    m = Mesh()
    n = 6
    ring = lambda r, c: [(c[0] + math.cos(2 * math.pi * i / n) * r, c[1] + math.sin(2 * math.pi * i / n) * r, c[2]) for i in range(n)]
    m.loft([ring(0.36, (0, 0, 0)), ring(0.24, (0.02, 0, 0.35)), ring(0.19, (0.08, 0.02, 1.2)),
            ring(0.15, (0.02, -0.02, 2.0)), ring(0.09, (0.05, 0, 2.8))], bark)
    m.cyl((0.05, 0, 1.45), 0.085, 0.95, bark, n=5, r2=0.05, rot=(0, -52, 0))     # branch to -X
    m.cyl((0.05, 0, 1.7), 0.075, 0.8, bark, n=5, r2=0.045, rot=(0, 48, 25))      # branch to +X
    m.finish("Trunk", parent=root)

    m = Mesh()
    m.ico((0.05, 0.0, 2.95), 1.12, leaves, sub=2, scale=(1.12, 1.08, 0.86), jitter=0.07, seed=1)
    m.ico((-0.92, 0.12, 2.38), 0.72, darkl, sub=2, scale=(1.05, 1.0, 0.82), jitter=0.08, seed=2)
    m.ico((0.88, -0.22, 2.5), 0.76, darkl, sub=2, scale=(1.05, 1.0, 0.82), jitter=0.08, seed=3)
    m.ico((0.18, -0.25, 3.55), 0.7, light, sub=2, scale=(1.05, 1.0, 0.82), jitter=0.08, seed=4)
    m.ico((-0.1, 0.75, 2.6), 0.66, leaves, sub=1, scale=(1.05, 1.0, 0.85), jitter=0.06, seed=5)
    m.finish("Canopy", origin=(0, 0, 2.0), parent=root)

    export("tree")
    render("tree")


if __name__ == "__main__":
    build()
