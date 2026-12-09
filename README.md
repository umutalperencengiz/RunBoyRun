# Run Boy Run — No Escape

A small pygame arcade game from 2023, rebuilt as a playable browser showcase.

**Play it: https://umutalperencengiz.github.io/RunBoyRun/**

One mage at the edge of a scrolling forest. Knights keep arriving from the tree line. You have one life, one direction and a fire bolt on a 0.7 second cooldown.

## How to play

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `WASD` / arrow keys | On-screen joystick |
| Cast fire | `Space` | Cast button |
| Pause | `P` / `Esc` | Pause in the stage rail |
| Restart | `Enter` | Run again button |

- Survive: **+10 score** every second.
- Kill a knight: **+20 score**.
- Hit a helmet and the fire clangs off — no kill, no points.
- One collision ends the run.
- Difficulty steps up at **1,000** and **2,000** points, exactly as in the original.

## The original game (2023)

The pygame source lives in [`20290321_py/`](20290321_py) with the art pack in `20290321_others/`.

```bash
git clone https://github.com/umutalperencengiz/RunBoyRun.git
cd RunBoyRun
pip install pygame
python 20290321_py/main.py
```

The game loads its art and audio with paths relative to the repository root, so run it from there. The original project is also archived in [`docs/assets/files/run-boy-run-source.zip`](docs/assets/files/run-boy-run-source.zip).

## The browser remaster

The showcase in [`docs/`](docs) is a dependency-free Canvas 2D port served by GitHub Pages. It keeps the original 900 × 800 arena, sprites, backgrounds, scoring, thresholds and one-hit death, and adds:

- paced enemy spawning instead of the original 100 ms flood of 4–20 knights,
- pause, best-score persistence and a death animation,
- keyboard, touch joystick and fullscreen support,
- the original Woodkid soundtrack, starting with each run and pausing with the game,
- generated WebAudio ambience and effects layered underneath the music.

The original 2023 source is displayed and downloadable on the site. The web build streams the soundtrack from the repository and can be muted from the rail.

## Repository layout

```text
20290321_py/          original pygame source
20290321_others/      original art pack and readme
docs/                 GitHub Pages showcase (playable game)
docs/assets/js/       canvas game engine and page behaviour
docs/assets/data/     generated source archive for the code viewer
tools/build_assets.py regenerates sprites, scenes, covers and the source bundle
```

## Rebuilding the web assets

```bash
python tools/build_assets.py
```

Requires Python 3 with Pillow. It reads the original art in `20290321_others/PNG` and writes the sprite sheets, scene previews, cast portraits, social cover, fonts and source bundle used by `docs/`.

## Credits

Original game, code and art by Umut Alperen Cengiz. The web remaster reuses the original art pack and is published as a playable archive. Soundtrack: Woodkid — “Run Boy Run”; all rights remain with the artist.
