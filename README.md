# Black Tide Planet

A pixel-art alien planet survival microworld that runs in the browser as a single HTML file.

**Play it:** https://jjguai166.github.io/black-tide-planet/

## The world

- **Place** — a tiny spherical planet made of 2,400 grid cells, with alien trees, bushes, fences and items.
- **Creatures** — you are an eight-legged bug; a black slime hunts you; a small creature runs around carrying a ship part.
- **Interaction** — move, run, shoot silk to slow the slime, bridge poison and build walls, and collect parts.

## How to play

| Key | Action |
|---|---|
| W A S D | Move (the bug stays centred; the planet rolls under it) |
| Shift | Run (uses stamina) |
| Space | Shoot silk in the direction you face |
| G | Drop a web on the cell under you |

The slime leaves toxic black cells wherever it goes, and each black cell slowly creeps into its neighbours.
Webs block the slime until it corrodes them, make black cells safe to cross for a few seconds, and let you
squeeze through trees and bushes. Find all 5 ship parts, reach the wrecked ship, hold it for 45 seconds
while it is repaired, and lift off.

## Running locally

Open `index.html` in any modern browser. There are no dependencies and nothing to build.

## How it was made

The game was designed by the author and written with Claude. Everything on screen is drawn by code at
run time: the planet is ray-cast per pixel onto a low-resolution canvas, and the creatures and objects
are generated sprites and canvas drawings. No external images, fonts or libraries are used.
