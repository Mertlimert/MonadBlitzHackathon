# Demirci — optional painted UI art

The interface already looks finished with its built-in SVG drawings (`web/src/ui/skin.ts`).
These images only *improve* it. Drop a file into `web/public/ui/` with the exact name below
and the game uses it automatically on the next load; delete it and the SVG comes back.

Rules for every image:
- Save as **WebP**, under about **80 KB** (squoosh.app, quality ~75).
- Exact size and proportions as listed. Square images must stay square.
- No text, no letters, no logos, no characters.
- Original design: do **not** imitate any existing game's art style or UI.

---

## 1. `frame.webp` — window frame (9-slice), 384 × 384 px

The game cuts this image into a 3×3 grid: each corner is the outer **128 px** square
(one third), the edges between corners get stretched, and the centre is not used.

```
A square 9-slice UI window frame for a dark medieval blacksmith game, 384x384 pixels, flat top-down orthographic view, no perspective.
A thick border of dark forged iron (about 40 px wide) with hammer marks, slight wear and a subtle bevel: lighter top-left edge, darker bottom-right edge.
A thin polished brass inner line runs all around the inside edge of the iron border.
Each of the four corners has an ornate brass corner bracket with one round rivet and a small curled filigree scroll; all four corners are identical, mirrored.
The straight edges between the corners are plain and uniform along their length so they can be stretched without visible distortion.
The centre of the image is completely empty: solid pure magenta #FF00FF (to be made transparent). Outside the frame is also pure magenta #FF00FF.
Painted, hand-crafted game asset, crisp edges, warm brass and cold iron, no text, no logo, original design.
```

After generating: make the magenta transparent (remove.bg or any "remove colour" tool), export WebP.

## 2. `medallion.webp` — portrait medallion ring, 256 × 256 px

```
A round brass medallion ring for a game character portrait, 256x256 pixels, flat front orthographic view.
An outer ring of worn polished brass with fine engraved tick marks around it and four round brass studs at top, right, bottom and left.
Inside the ring a dark recessed iron well, almost black, slightly lighter at the top, empty in the middle (no picture, no symbol).
Transparent background outside the circle. Hand-painted game UI asset, crisp, no text, no logo, original design.
```

## 3. `ring.webp` — action-button ring, 320 × 320 px

```
A circular forged-iron ring that seats a round attack button in a mobile game, 320x320 pixels, flat front orthographic view.
Dark hammered iron band about 40 px wide with eight small brass rivets evenly spaced around it and eight small notches cut into the outer edge between them.
A thin polished brass rim on the inner edge. The centre hole is solid black, 250 px wide.
Transparent background outside the ring. Hand-painted game UI asset, crisp, no text, no logo, original design.
```

## 4. `parchment.webp` — parchment tile, 512 × 512 px, seamless

Used behind the odds table ("ferman") and the proof line. It must stay light so dark text reads on a big screen.

```
A seamless tileable texture of old light parchment paper, 512x512 pixels, flat top-down view, evenly lit.
Warm cream colour (around #EFE2C4) with faint long paper fibres, very light brown stains and soft mottling; low contrast so dark text stays easy to read.
No folds, no torn edges, no burn marks, no writing, no symbols. Must tile seamlessly on all four sides.
```
