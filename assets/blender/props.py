"""Optional props: fence.glb (2 m segment along X), well.glb, crate.glb, banner.glb."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def fence():
    reset()
    wood = mat("Wood", "#8a5a32")
    woodd = mat("WoodDark", "#6b4426")
    root = empty("Fence", (0, 0, 0), size=0.3)
    m = Mesh()
    for x in (-0.5, 0.5):                                   # posts inset so segments tile every 2 m
        m.box((x, 0, 0), (0.14, 0.14, 1.0), woodd, pivot="b")
        m.cyl((x, 0, 1.0), 0.1, 0.1, woodd, n=4, r2=0.0, spin=45)
    m.box((0, -0.02, 0.36), (2.0, 0.05, 0.13), wood, rot=(0, 1.5, 0))
    m.box((0, -0.02, 0.76), (2.0, 0.05, 0.13), wood, rot=(0, -1.5, 0))
    m.finish("FenceMesh", parent=root)
    export("fence")
    render("fence")


def well():
    reset()
    stone = mat("Stone", "#9a9488")
    stoned = mat("StoneDark", "#7d776c")
    wood = mat("Wood", "#7a4f2c")
    roof = mat("Roof", "#b9553a")
    water = mat("Water", "#3aa6a0", rough=0.3)
    rope = mat("Rope", "#c8b07a")
    root = empty("Well", (0, 0, 0), size=0.3)
    m = Mesh()
    n, R, t, h = 8, 0.85, 0.26, 0.75
    m.cyl((0, 0, 0), R + 0.18, 0.1, stoned, n=n, spin=22.5)
    for i in range(n):                                       # ring of wall blocks leaves a real hole
        a0, a1 = 2 * math.pi * (i - 0.5) / n, 2 * math.pi * (i + 0.5) / n
        pts = []
        for a in (a0, a1):
            for r in (R - t, R):
                for z in (0.1, h + (0.04 if i % 2 else 0)):
                    pts.append((math.cos(a) * r, math.sin(a) * r, z))
        m.hull(pts, stone if i % 2 else stoned)
    m.cyl((0, 0, 0.45), R - t + 0.02, 0.02, water, n=n, spin=22.5)
    for sx in (-1, 1):
        m.box((sx * (R - 0.1), 0, 0.1), (0.14, 0.14, 2.1), wood, pivot="b")
    m.cyl((-R, 0, 1.55), 0.06, 2 * R, wood, n=6, rot=(0, 90, 0))           # windlass
    m.box((0.12, 0, 1.0), (0.03, 0.03, 0.55), rope, pivot="b")
    m.cyl((0.12, 0, 0.74), 0.13, 0.26, wood, n=6, r2=0.16)                  # bucket
    for sy in (-1, 1):                                                     # little gable roof
        m.hull([(x, sy * y, z) for x in (-1.15, 1.15) for (y, z) in ((0, 2.62), (0, 2.5), (0.72, 2.1), (0.72, 1.98))], roof)
    m.box((0, 0, 2.52), (2.4, 0.14, 0.14), wood, pivot="b")
    m.finish("WellMesh", parent=root)
    export("well")
    render("well")


def crate():
    reset()
    wood = mat("Wood", "#b08650")
    woodd = mat("WoodDark", "#7a5430")
    root = empty("Crate", (0, 0, 0), size=0.3)
    m = Mesh()
    S = 0.8
    m.box((0, 0, 0.02), (S - 0.08, S - 0.08, S - 0.04), wood, pivot="b")
    for z in (0, S - 0.1):
        m.box((0, 0, z), (S, S, 0.1), woodd, pivot="b")
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((sx * (S / 2 - 0.05), sy * (S / 2 - 0.05), 0.1), (0.1, 0.1, S - 0.2), woodd, pivot="b")
    for sy in (-1, 1):
        m.box((0, sy * (S / 2 - 0.03), S / 2), (0.09, 0.04, 0.82), woodd, rot=(0, 45 * sy, 0))
    for sx in (-1, 1):
        m.box((sx * (S / 2 - 0.03), 0, S / 2), (0.04, 0.09, 0.82), woodd, rot=(45 * sx, 0, 0))
    m.finish("CrateMesh", parent=root)
    export("crate")
    render("crate")


def banner():
    reset()
    wood = mat("Wood", "#7a4f2c")
    stone = mat("Stone", "#9a9488")
    cloth = mat("Banner", "#c8392b")
    emblem = mat("Emblem", "#e8c35a")
    trim = mat("BannerTrim", "#2f9189")
    root = empty("BannerPole", (0, 0, 0), size=0.3)
    m = Mesh()
    m.box((0, 0, 0), (0.4, 0.4, 0.18), stone, pivot="b", top=(0.75, 0.75))
    m.box((0, 0, 0.18), (0.1, 0.1, 2.9), wood, pivot="b")
    m.cyl((0, 0, 3.08), 0.09, 0.16, emblem, n=4, r2=0.0, spin=45)
    m.box((0.38, 0, 2.86), (0.95, 0.07, 0.07), wood, pivot="b")
    m.finish("Pole", parent=root)
    m = Mesh()
    x0, x1, t = 0.1, 0.82, 0.03
    m.hull([(x, y, z) for y in (-t, t) for (x, z) in ((x0, 2.86), (x1, 2.86), (x0, 1.5), (x1, 1.5), ((x0 + x1) / 2, 1.18))], cloth)
    m.box(((x0 + x1) / 2, 0, 2.7), (x1 - x0 + 0.02, 2 * t + 0.02, 0.12), trim, pivot="b")
    m.box(((x0 + x1) / 2, 0, 2.1), (0.3, 2 * t + 0.03, 0.3), emblem, rot=(0, 45, 0))
    m.finish("Cloth", origin=(x0, 0, 2.86), parent=root)
    export("banner")
    render("banner")


def build():
    fence()
    well()
    crate()
    banner()


if __name__ == "__main__":
    build()
