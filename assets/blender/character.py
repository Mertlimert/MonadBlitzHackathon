import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import humanoid


def build():
    reset()
    humanoid.build("warrior")
    export("character")
    render("character")
    render("character", view=(-0.7, 1.0, 0.7), suffix="_back")


if __name__ == "__main__":
    build()
