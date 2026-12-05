"""forge.glb - blacksmith station, footprint ~4 x 3 m. Front (furnace mouth, anvil) faces Blender -Y."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def build():
    reset()
    brick = mat("Brick", "#a5503a")
    brick2 = mat("BrickLight", "#bd6a4c")
    stone = mat("Stone", "#9a9488")
    paving = mat("Paving", "#857e70")
    soot = mat("Soot", "#2a2220", rough=0.95)
    fire = mat("Fire", "#ff7a1a", rough=0.5, emit="#ff6a10", strength=3.0)
    wood = mat("Wood", "#8a5a32")
    woodl = mat("WoodLight", "#c39860")
    iron = mat("Iron", "#3d4149", rough=0.45, metal=0.6)
    water = mat("Water", "#3aa6a0", rough=0.3)
    root = empty("Forge", (0, 0, 0), size=0.5)
    F = 0.06  # floor thickness

    m = Mesh()
    m.box((0, 0, 0), (4.0, 3.0, F), paving, pivot="b")
    m.finish("Floor", parent=root)

    # ---------------- furnace ----------------
    fx, fy = -0.85, 0.72        # furnace centre
    fw, fd = 1.8, 1.4
    y0 = fy - fd / 2            # front face
    m = Mesh()
    m.box((fx, fy, F), (fw + 0.16, fd + 0.16, 0.22), stone, pivot="b")                      # plinth
    m.box((fx, fy, F + 0.22), (fw, fd, 0.22), brick, pivot="b")                             # hearth block
    hz = F + 0.44
    pw = 0.44
    for sx in (-1, 1):
        m.box((fx + sx * (fw - pw) / 2, fy, hz), (pw, fd, 0.66), brick, pivot="b")          # pillars
    m.box((fx, fy + fd / 2 - 0.12, hz), (fw - 2 * pw, 0.24, 0.66), brick, pivot="b")        # rear wall
    m.box((fx, fy + 0.18, hz), (fw - 2 * pw, 0.5, 0.66), soot, pivot="b")                   # sooty interior
    m.box((fx, fy, hz + 0.66), (fw, fd, 0.26), brick, pivot="b")                            # lintel block
    m.box((fx, y0 - 0.03, hz + 0.63), (fw - 2 * pw + 0.3, 0.1, 0.15), stone, pivot="b")     # stone lintel
    m.box((fx, y0 - 0.05, hz + 0.61), (0.2, 0.12, 0.21), stone, pivot="b", top=(1.25, 1))   # keystone
    m.box((fx, y0 - 0.06, hz - 0.06), (fw - 2 * pw + 0.2, 0.2, 0.08), stone, pivot="b")     # hearth shelf
    top = hz + 0.92
    m.box((fx, fy, top), (fw + 0.12, fd + 0.12, 0.1), stone, pivot="b")                     # cornice
    m.box((fx, fy, top + 0.1), (fw, fd, 0.75), brick, pivot="b", top=(0.36, 0.46), off=(0, 0.2))  # hood
    cz = top + 0.85
    m.box((fx, fy + 0.2, cz), (0.62, 0.62, 0.95), brick, pivot="b")                         # chimney
    m.box((fx, fy + 0.2, cz + 0.95), (0.76, 0.76, 0.1), stone, pivot="b")
    m.box((fx, fy + 0.2, cz + 1.05), (0.5, 0.5, 0.03), soot, pivot="b")
    # a few proud bricks for texture
    for bx, bz, bw in ((-0.68, 0.2, 0.3), (0.7, 0.42, 0.26), (-0.7, 0.72, 0.24), (0.66, 0.05, 0.3)):
        m.box((fx + bx, y0 - 0.012, hz + bz), (bw, 0.03, 0.11), brick2, pivot="b")
    for by, bz in ((-0.3, 0.15), (0.25, 0.5), (-0.1, 0.78)):
        m.box((fx + fw / 2 + 0.012, fy + by, hz + bz), (0.03, 0.3, 0.11), brick2, pivot="b")
    for bx, bz in ((-0.3, 0.25), (0.25, 0.5)):
        m.box((fx + bx * 0.5, fy + 0.2 - 0.32, cz + bz), (0.24, 0.03, 0.1), brick2, pivot="b")
    m.finish("Furnace", parent=root)

    m = Mesh()  # glowing coals in the mouth
    cw = fw - 2 * pw - 0.06
    m.hull([(fx - cw / 2, y0 + 0.04, hz), (fx + cw / 2, y0 + 0.04, hz), (fx - cw / 2, fy - 0.08, hz), (fx + cw / 2, fy - 0.08, hz),
            (fx - cw / 2, fy - 0.08, hz + 0.34), (fx + cw / 2, fy - 0.08, hz + 0.34),
            (fx - cw * 0.3, y0 + 0.2, hz + 0.2), (fx + cw * 0.25, y0 + 0.16, hz + 0.24), (fx, fy - 0.1, hz + 0.48)], fire)
    m.finish("Fire", origin=(fx, y0 + 0.3, hz), parent=root)

    # ---------------- anvil on a stump ----------------
    ax, ay = 0.55, -0.62
    m = Mesh()
    m.cyl((ax, ay, F), 0.36, 0.5, wood, n=8, r2=0.33, spin=22.5)
    m.cyl((ax, ay, F + 0.5), 0.29, 0.015, woodl, n=8, spin=22.5)
    m.cyl((ax, ay, F + 0.3), 0.36, 0.07, iron, n=8, r2=0.355, spin=22.5)
    m.finish("Stump", origin=(ax, ay, F), parent=root)
    az = F + 0.515
    m = Mesh()
    m.box((ax, ay, az), (0.56, 0.36, 0.09), iron, pivot="b", top=(0.85, 0.85))              # foot
    m.box((ax, ay, az + 0.09), (0.3, 0.22, 0.14), iron, pivot="b", top=(1.2, 1.1))          # waist
    m.box((ax - 0.04, ay, az + 0.23), (0.74, 0.3, 0.17), iron, pivot="b", top=(1.04, 1.0))  # body / face
    m.cyl((ax + 0.33, ay, az + 0.32), 0.1, 0.36, iron, n=6, r2=0.0, rot=(0, 90, 0), scale=(0.75, 1.2), off=(0.05, 0))  # horn
    m.box((ax - 0.47, ay, az + 0.30), (0.14, 0.26, 0.10), iron, pivot="b")                  # heel
    m.finish("Anvil", origin=(ax, ay, az), parent=root)

    # ---------------- water barrel ----------------
    bx, by = 1.38, 0.78
    m = Mesh()
    n = 10
    ring = lambda r, z: [(bx + math.cos(2 * math.pi * i / n) * r, by + math.sin(2 * math.pi * i / n) * r, z) for i in range(n)]
    m.loft([ring(0.36, F), ring(0.44, F + 0.42), ring(0.37, F + 0.88)], wood)
    m.cyl((bx, by, F + 0.88), 0.31, 0.012, water, n=n)
    m.cyl((bx, by, F + 0.16), 0.40, 0.06, iron, n=n, r2=0.415)
    m.cyl((bx, by, F + 0.66), 0.425, 0.06, iron, n=n, r2=0.405)
    m.finish("Barrel", origin=(bx, by, F), parent=root)

    # ---------------- tool rack ----------------
    rx, ry = 1.42, -0.42
    m = Mesh()
    for sx in (-1, 1):
        m.box((rx + sx * 0.42, ry, F), (0.09, 0.09, 1.35), wood, pivot="b")
        m.box((rx + sx * 0.42, ry, F), (0.16, 0.3, 0.07), wood, pivot="b")
    m.box((rx, ry, F + 1.18), (1.02, 0.07, 0.09), wood, pivot="b")
    m.box((rx, ry, F + 0.42), (0.84, 0.05, 0.07), wood, pivot="b")
    ty = ry - 0.065
    # hammer
    m.box((rx - 0.24, ty, F + 0.62), (0.045, 0.04, 0.58), woodl, pivot="b")
    m.box((rx - 0.24, ty, F + 0.60), (0.22, 0.09, 0.12), iron, pivot="b")
    # tongs
    m.box((rx + 0.0, ty, F + 0.52), (0.035, 0.035, 0.68), iron, pivot="b", rot=(0, 4, 0))
    m.box((rx + 0.05, ty, F + 0.52), (0.035, 0.035, 0.68), iron, pivot="b", rot=(0, -4, 0))
    # sword blank
    m.box((rx + 0.27, ty, F + 0.48), (0.075, 0.025, 0.56), mat("Blade", "#cfd8e2", rough=0.35, metal=0.6), pivot="b", top=(1, 1))
    m.box((rx + 0.27, ty, F + 1.04), (0.035, 0.035, 0.16), wood, pivot="b")
    m.finish("ToolRack", origin=(rx, ry, F), parent=root)

    export("forge")
    render("forge")


if __name__ == "__main__":
    build()
