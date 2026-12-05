"""sword.glb - one-handed kilij-style sabre, ~1.0 m.

Blender local space: origin at the grip centre, blade along +Y, cutting edge towards +Z,
flat of the blade facing +/-X.
After the +Y-up glTF export this becomes: blade along glTF -Z, cutting edge towards glTF +Y.
Parent the sword node to `SwordSocket` with identity transform and it sits in the fist.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def build():
    reset()
    blade = mat("Blade", "#cfd8e2", rough=0.35, metal=0.6)
    guard = mat("Guard", "#c9a24a", rough=0.5, metal=0.3)
    grip = mat("Grip", "#6b2a20")
    m = Mesh()
    m.cyl((0, -0.09, 0), 0.024, 0.19, grip, n=6, rot=(-90, 0, 0), scale=(0.85, 1.15))
    m.cyl((0, -0.145, 0), 0.03, 0.06, guard, n=6, rot=(-90, 0, 0), r2=0.042, scale=(0.8, 1.2))
    m.box((0, 0.105, 0), (0.05, 0.04, 0.25), guard)
    m.box((0, 0.105, 0.125), (0.06, 0.055, 0.045), guard)
    m.box((0, 0.105, -0.125), (0.06, 0.055, 0.045), guard)
    # blade: diamond cross-sections (edge +Z, spine -Z), curving back towards -Z, widening into a yelman
    th = 0.03
    secs = [(0.12, 0.000, 0.075), (0.40, -0.012, 0.078), (0.62, -0.050, 0.092), (0.78, -0.100, 0.100)]
    rings = []
    for y, z0, w in secs:
        rings.append([(0, y, z0 + w / 2), (th / 2, y, z0 - w * 0.15), (0, y, z0 - w / 2), (-th / 2, y, z0 - w * 0.15)])
    rings.append([(0, 0.89, -0.175)])
    m.loft(rings, blade)
    m.finish("Sword", origin=(0, 0, 0))
    export("sword")
    render("sword", view=(1.0, -0.5, 0.6))


if __name__ == "__main__":
    build()
