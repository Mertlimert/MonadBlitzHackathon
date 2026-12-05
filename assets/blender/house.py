"""house.glb - small timber-framed village house with a curved Far-East style terracotta roof.
Front (door + two windows) faces Blender -Y. Walls ~4.8 x 3.8 m, roof overhang to ~5.6 x 5.6 m."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def build():
    reset()
    plaster = mat("Plaster", "#eadfc4")
    timber = mat("Timber", "#5e3d24")
    stone = mat("Stone", "#9a9488")
    roof = mat("Roof", "#b9553a")
    roofd = mat("RoofRidge", "#8c3d2a")
    door = mat("Door", "#7a4d2b")
    trim = mat("Trim", "#c9a24a", rough=0.5, metal=0.3)
    window = mat("Window", "#ffd98a", rough=0.4, emit="#ffc766", strength=1.2)
    root = empty("House", (0, 0, 0), size=0.5)
    hx, hy = 2.4, 1.9          # wall half extents
    z0, z1 = 0.3, 2.85         # wall bottom / top

    m = Mesh()
    m.box((0, 0, 0), (5.0, 4.0, z0), stone, pivot="b", top=(0.98, 0.975))
    m.box((0, 0, z0), (2 * hx, 2 * hy, z1 - z0), plaster, pivot="b")
    P = 0.035  # how proud the timber sits
    for z, h in ((z0, 0.16), (1.0, 0.13), (z1 - 0.2, 0.2)):
        m.box((0, 0, z), (2 * hx + 2 * P, 2 * hy + 2 * P, h), timber, pivot="b")            # ring beams
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((sx * (hx - 0.07), sy * (hy - 0.07), z0), (0.2, 0.2, z1 - z0), timber, pivot="b")  # corner posts
        m.box((sx * 0.62, -hy, z0), (0.14, 2 * P + 0.02, z1 - z0), timber, pivot="b")       # door posts
        m.box((sx * hx, 0, z0), (2 * P + 0.02, 0.14, z1 - z0), timber, pivot="b")           # side mid posts
        # braces on the front panels (below the windows) and gable king posts
        m.box((sx * 1.5, -hy, z0 + 0.42), (0.1, 2 * P + 0.01, 1.5), timber, rot=(0, sx * 66, 0))
        m.box((sx * hx, 0, z1), (2 * P + 0.02, 0.14, 1.3), timber, pivot="b")
        # gable ends follow the curved roof
        x0, x1 = sx * (hx - 0.2), sx * hx
        m.hull([(x, y, z) for x in (x0, x1) for (y, z) in ((-hy, z1), (hy, z1), (-0.9, 3.38), (0.9, 3.38))], plaster)
        m.hull([(x, y, z) for x in (x0, x1) for (y, z) in ((-0.9, 3.38), (0.9, 3.38), (0, 4.2))], plaster)
        m.box((sx * hx, 0, 3.32), (2 * P + 0.02, 1.9, 0.11), timber, pivot="b")             # gable collar beam
    m.finish("Walls", parent=root)

    # ---------------- roof ----------------
    m = Mesh()
    L = 2.62                   # half length along X (overhang past the gables)
    T = 0.15                   # slab thickness
    prof = [(0.0, 4.36), (0.85, 3.52), (1.7, 3.0), (2.25, 2.8), (2.55, 2.92)]   # (|y|, z): steep top, flaring upturned eave
    for sy in (-1, 1):
        for (ya, za), (yb, zb) in zip(prof, prof[1:]):
            last = yb == prof[-1][0]
            m.hull([(x, sy * y, z) for x in (-L, L)
                    for (y, z) in ((ya, za), (ya, za - T), (yb, zb), (yb, zb - T))], roofd if last else roof)
    m.box((0, 0, 4.24), (2 * L + 0.12, 0.3, 0.2), roofd, pivot="b")                          # ridge beam
    for sx in (-1, 1):
        m.box((sx * (L + 0.02), 0, 4.34), (0.3, 0.22, 0.34), roofd, pivot="b", top=(0.35, 0.6), off=(sx * 0.16, 0))  # upturned finials
    m.box((1.35, 1.05, 3.0), (0.56, 0.56, 1.45), stone, pivot="b")                           # chimney
    m.box((1.35, 1.05, 4.45), (0.7, 0.7, 0.1), stone, pivot="b")
    m.finish("Roof", origin=(0, 0, z1), parent=root)

    # ---------------- door ----------------
    m = Mesh()
    fy = -hy
    m.box((0, fy, z0), (1.1, 0.12, 2.02), timber, pivot="b")
    m.box((0, fy - 0.02, z0), (0.86, 0.12, 1.86), door, pivot="b")
    for dx in (-0.215, 0.215):
        m.box((dx, fy - 0.035, z0 + 0.06), (0.36, 0.12, 1.72), mat("DoorPanel", "#8f5c34"), pivot="b")
    m.box((0.3, fy - 0.11, z0 + 0.9), (0.07, 0.05, 0.14), trim)
    m.box((0, fy - 0.42, 0), (1.5, 0.75, 0.16), stone, pivot="b", top=(0.94, 0.9))            # door step
    m.finish("Door", origin=(0, fy, z0), parent=root)

    # ---------------- windows ----------------
    m = Mesh()
    for sx in (-1, 1):
        wx, wz = sx * 1.5, 1.12
        m.box((wx, fy, wz), (0.98, 0.12, 0.98), timber, pivot="b")
        m.box((wx, fy - 0.02, wz + 0.09), (0.8, 0.12, 0.8), window, pivot="b")
        m.box((wx, fy - 0.04, wz + 0.09), (0.06, 0.12, 0.8), timber, pivot="b")
        m.box((wx, fy - 0.04, wz + 0.46), (0.8, 0.12, 0.06), timber, pivot="b")
        m.box((wx, fy - 0.07, wz - 0.07), (1.1, 0.2, 0.09), timber, pivot="b")
    m.finish("Windows", origin=(0, fy, 1.12), parent=root)

    export("house")
    render("house")


if __name__ == "__main__":
    build()
