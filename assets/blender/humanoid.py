"""Shared builder for character.glb and blacksmith.glb.

Node layout (exact names the client relies on):
  <Root empty>  ->  Torso, Head, ArmL, ArmR, LegL, LegR   (origins at joints)
  ArmR -> SwordSocket (empty at the fist; its local +Y points forward/up out of the fist)
  blacksmith only: SwordSocket -> Hammer
Character faces Blender -Y (glTF +Z). Its right side is -X, left side is +X.
"""
from lib import *

SOCKET_TILT = 20.0  # degrees the socket's +Y is raised above "straight forward"


def build(kind="warrior"):
    smith = kind == "smith"
    W = 1.22 if smith else 1.0
    skin = mat("Skin", "#e2a877")
    leather = mat("Leather", "#7a4a2a")
    boots = mat("Boots", "#4a2f20")
    eye = mat("Eye", "#1c1614")
    accent = mat("Sash", "#c8392b")
    if smith:
        cloth = mat("Shirt", "#d2c4a0")
        trousers = mat("Trousers", "#4b4a52")
        apron = mat("Apron", "#5e3a22")
        hair = mat("Beard", "#3b3431")
        metal = mat("Iron", "#4a4e57", rough=0.45, metal=0.6)
        wood = mat("Wood", "#9a6a3c")
    else:
        cloth = mat("Tint", "#2f9189")
        trousers = mat("Trousers", "#d9cba6")
        hair = mat("Hair", "#3a271c")
        metal = mat("Trim", "#c9a24a", rough=0.5, metal=0.3)

    root = empty("Blacksmith" if smith else "Character", (0, 0, 0), size=0.3)

    hip_z, hip_x = 0.80, 0.135 * W
    chest_w = 0.48 * W
    depth = 0.34 if smith else 0.29
    arm_w = 0.20 if smith else 0.17
    sh_x = chest_w * 1.2 / 2 + arm_w / 2 - 0.025
    sh_z = 1.33
    neck_z = 1.40

    # ---------------- legs ----------------
    for side, sx in (("L", 1), ("R", -1)):
        x = sx * hip_x
        m = Mesh()
        m.box((x, 0, 0.28), (0.21 * W, 0.24, 0.55), trousers, pivot="b", top=(1.06, 1.04))
        m.box((x, 0.01, 0.0), (0.24 * W, 0.27, 0.36), boots, pivot="b", top=(0.94, 0.94))
        m.box((x, -0.11, 0.0), (0.24 * W, 0.30, 0.15), boots, pivot="b", top=(0.9, 0.72), off=(0, 0.03))
        m.box((x, 0.01, 0.31), (0.265 * W, 0.295, 0.075), leather, pivot="b")
        m.finish("Leg" + side, origin=(x, 0, hip_z), parent=root)

    # ---------------- torso ----------------
    m = Mesh()
    m.box((0, 0, 0.90), (chest_w, depth, 0.50), cloth, pivot="b", top=(1.2, 1.06))       # chest
    m.box((0, 0, 0.64), (chest_w * 1.12, depth + 0.05, 0.28), cloth, pivot="b", top=(0.9, 0.9))  # tunic skirt
    m.cyl((0, 0, 1.38), 0.08, 0.08, skin, n=6)                                            # neck
    fy = -(depth / 2)
    if smith:
        m.box((0, 0, 0.88), (chest_w * 1.04, depth + 0.03, 0.09), boots, pivot="b")           # belt
        m.box((0, fy - 0.02, 0.44), (chest_w * 1.0, 0.04, 0.50), apron, pivot="b", top=(0.9, 1))   # apron skirt
        m.box((0, fy - 0.035, 0.92), (chest_w * 0.72, 0.04, 0.36), apron, pivot="b", top=(0.9, 1), off=(0, -0.015))  # bib
        m.box((0, fy - 0.05, 0.86), (chest_w * 0.5, 0.05, 0.12), leather, pivot="b")          # tool pocket
        m.box((0, 0.0, 1.345), (chest_w * 0.62, depth * 0.9, 0.055), apron, pivot="b")        # neck strap / collar
    else:
        m.box((0, 0, 0.87), (chest_w * 1.08, depth + 0.04, 0.11), accent, pivot="b")          # sash
        m.box((0.15, fy - 0.04, 0.855), (0.11, 0.06, 0.13), accent, pivot="b")                # knot
        m.box((0.15, fy - 0.045, 0.56), (0.085, 0.03, 0.31), accent, pivot="b", top=(1.15, 1))  # sash tail
        m.box((0, 0, 1.345), (chest_w * 0.66, depth * 0.95, 0.055), metal, pivot="b")         # collar trim
        # leather cuirass panel front + back, diagonal baldric
        m.box((0, fy - 0.012, 1.0), (chest_w * 0.78, 0.035, 0.30), leather, pivot="b", top=(1.16, 1), off=(0, -0.012))
        m.box((0, -fy + 0.012, 1.0), (chest_w * 0.78, 0.035, 0.30), leather, pivot="b", top=(1.16, 1), off=(0, 0.012))
        m.box((0, fy - 0.04, 1.15), (0.09, 0.03, 0.09), metal, rot=(0, 45, 0))                # chest emblem
        m.box((0, 0, 0.64), (chest_w * 1.14, depth + 0.07, 0.045), metal, pivot="b")          # hem trim
    m.finish("Torso", origin=(0, 0, 0.90), parent=root)

    # ---------------- arms ----------------
    for side, sx in (("L", 1), ("R", -1)):
        x = sx * sh_x
        m = Mesh()
        hand = arm_w + 0.005
        if smith:
            m.box((x, 0, 1.18), (arm_w + 0.02, arm_w + 0.04, 0.21), cloth, pivot="b", top=(1.05, 1.0))   # rolled sleeve
            m.box((x, 0, 0.80), (arm_w - 0.02, arm_w, 0.40), skin, pivot="b", top=(1.1, 1.08))            # bare arm
            m.box((x, 0, 0.81), (arm_w + 0.005, arm_w + 0.025, 0.15), leather, pivot="b")                 # bracer
        else:
            m.box((x, 0, 1.04), (arm_w, arm_w + 0.02, 0.35), cloth, pivot="b", top=(1.08, 1.04))          # sleeve
            m.box((x, 0, 0.80), (arm_w - 0.035, arm_w - 0.015, 0.26), skin, pivot="b", top=(1.08, 1.06))  # forearm
            m.box((x, 0, 0.82), (arm_w - 0.01, arm_w + 0.01, 0.16), leather, pivot="b")                   # bracer
            m.box((x + sx * 0.012, 0, 1.30), (arm_w + 0.07, arm_w + 0.08, 0.11), leather, pivot="b", top=(0.72, 0.78))  # pauldron
            m.box((x + sx * 0.012, 0, 1.285), (arm_w + 0.08, arm_w + 0.09, 0.03), metal, pivot="b")       # pauldron rim
        m.box((x, 0, 0.61), (hand - 0.02, hand + 0.02, 0.20), skin, pivot="b", top=(1.05, 1.0))           # big fist
        arm = m.finish("Arm" + side, origin=(x, 0, sh_z), parent=root)
        if side == "R":
            sock = empty("SwordSocket", (x, 0, 0.71), parent=arm, rot=(180 - SOCKET_TILT, 0, 0), size=0.15)

    # ---------------- head ----------------
    m = Mesh()
    hw, hd, hh = 0.38, 0.35, 0.35
    hz = 1.43
    m.box((0, 0, hz), (hw * 0.86, hd * 0.88, hh), skin, pivot="b", top=(1.16, 1.14))      # head, wider at the brow
    fy = -hd / 2
    for ex in (-0.085, 0.085):
        m.box((ex, fy + 0.012, hz + 0.19), (0.055, 0.03, 0.065), eye)                      # eyes
    m.box((0, fy - 0.005, hz + 0.135), (0.05, 0.05, 0.07), skin)                           # nose
    if smith:
        m.box((0, 0.012, hz + 0.225), (hw + 0.035, hd + 0.045, 0.10), accent, pivot="b")  # bandana band
        m.box((0, 0.012, hz + 0.30), (hw + 0.035, hd + 0.045, 0.10), accent, pivot="b", top=(0.86, 0.86))  # bandana top
        m.box((0.06, hd / 2 + 0.05, hz + 0.20), (0.10, 0.07, 0.10), accent, rot=(25, 0, 20))   # knot
        m.box((-0.02, hd / 2 + 0.06, hz + 0.12), (0.07, 0.04, 0.16), accent, rot=(-20, 0, -12))  # knot tail
        # beard + moustache
        m.hull([(-0.17, fy + 0.10, hz + 0.13), (0.17, fy + 0.10, hz + 0.13), (-0.16, fy - 0.035, hz + 0.10),
                (0.16, fy - 0.035, hz + 0.10), (-0.10, fy - 0.05, hz - 0.10), (0.10, fy - 0.05, hz - 0.10),
                (-0.11, fy + 0.10, hz - 0.06), (0.11, fy + 0.10, hz - 0.06), (0, fy - 0.07, hz - 0.14)], hair)
        m.box((0, fy - 0.03, hz + 0.105), (0.22, 0.05, 0.045), hair)
        for ex in (-0.085, 0.085):
            m.box((ex, fy - 0.0, hz + 0.235), (0.10, 0.04, 0.03), hair)                    # heavy brows under the bandana
    else:
        m.box((0, 0.025, hz + 0.27), (hw + 0.05, hd + 0.07, 0.13), hair, pivot="b", top=(0.8, 0.8))   # hair cap
        m.box((0, hd / 2 + 0.005, hz + 0.02), (hw + 0.03, 0.10, 0.27), hair, pivot="b", top=(1.04, 1))  # back hair
        for ex in (-1, 1):
            m.box((ex * (hw / 2 + 0.005), 0.03, hz + 0.12), (0.045, 0.16, 0.16), hair, pivot="b")     # side locks
        m.box((0.07, fy - 0.01, hz + 0.265), (0.20, 0.05, 0.075), hair, rot=(0, -12, 0))    # fringe
        m.box((0, 0.012, hz + 0.215), (hw + 0.045, hd + 0.05, 0.055), accent, pivot="b")   # headband
        m.box((-0.07, hd / 2 + 0.07, hz + 0.16), (0.055, 0.03, 0.20), accent, rot=(-22, 0, -10))  # band tails
        m.box((0.03, hd / 2 + 0.075, hz + 0.14), (0.055, 0.03, 0.24), accent, rot=(-28, 0, 8))
    m.finish("Head", origin=(0, 0, neck_z), parent=root)

    # ---------------- hammer (blacksmith) ----------------
    if smith:
        m = Mesh()  # local socket space: handle along +Y
        m.box((0, 0.13, 0), (0.042, 0.50, 0.042), wood)
        m.box((0, 0.36, 0), (0.13, 0.15, 0.27), metal)
        m.box((0, 0.36, 0.145), (0.15, 0.17, 0.03), metal)
        m.box((0, 0.36, -0.145), (0.15, 0.17, 0.03), metal)
        m.finish("Hammer", parent=sock, local=True)
    return root
