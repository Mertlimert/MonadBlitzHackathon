import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import humanoid


def build():
    reset()
    humanoid.build("smith")
    export("blacksmith")
    render("blacksmith")


if __name__ == "__main__":
    build()
