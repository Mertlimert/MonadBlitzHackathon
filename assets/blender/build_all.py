"""Rebuild every model, preview and the manifest:
    blender -b -P assets/blender/build_all.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import character, sword, metin_stone, forge, blacksmith, house, tree, lantern, props, village, ruins, decor, landmarks, make_manifest

for mod in (character, sword, metin_stone, forge, blacksmith, house, tree, lantern, props, village, ruins, decor, landmarks):
    mod.build()
make_manifest.main()
