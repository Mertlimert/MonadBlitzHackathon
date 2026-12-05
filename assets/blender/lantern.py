"""lantern.glb - wooden post lantern ~2.2 m, lamp hangs on an arm towards +X (emissive material `Lamp`)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *


def build():
    reset()
    wood = mat("Wood", "#7a4f2c")
    stone = mat("Stone", "#9a9488")
    iron = mat("Iron", "#33363d", rough=0.5, metal=0.6)
    roof = mat("Roof", "#b9553a")
    lamp = mat("Lamp", "#ffd27a", rough=0.4, emit="#ffbe55", strength=3.0)
    root = empty("Lantern", (0, 0, 0), size=0.3)

    m = Mesh()
    m.box((0, 0, 0), (0.46, 0.46, 0.2), stone, pivot="b", top=(0.8, 0.8))
    m.box((0, 0, 0.2), (0.15, 0.15, 1.95), wood, pivot="b", top=(0.85, 0.85))
    m.box((0, 0, 2.12), (0.2, 0.2, 0.05), wood, pivot="b")
    m.cyl((0, 0, 2.17), 0.13, 0.08, wood, n=4, r2=0.0, spin=45)
    m.box((0.27, 0, 1.92), (0.78, 0.1, 0.1), wood, pivot="b")                       # arm
    m.box((0.2, 0, 1.72), (0.07, 0.07, 0.5), wood, rot=(0, 48, 0))                  # brace
    lx = 0.52
    m.box((lx, 0, 1.80), (0.025, 0.025, 0.13), iron, pivot="b")                     # hook
    m.cyl((lx, 0, 1.68), 0.24, 0.14, roof, n=4, r2=0.04, spin=45)                   # lamp roof
    m.box((lx, 0, 1.34), (0.26, 0.26, 0.03), iron, pivot="b")                       # lamp floor
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((lx + sx * 0.115, sy * 0.115, 1.37), (0.03, 0.03, 0.31), iron, pivot="b")
    m.finish("Post", parent=root)

    m = Mesh()
    m.box((lx, 0, 1.37), (0.2, 0.2, 0.31), lamp, pivot="b")
    m.finish("Lamp", origin=(lx, 0, 1.52), parent=root)

    export("lantern")
    render("lantern")


if __name__ == "__main__":
    build()
