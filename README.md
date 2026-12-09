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
- Difficulty steps up **every 1,000 points**; the original 1,000 and 2,000 beats are preserved, then the curve keeps climbing.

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

The showcase in [`docs/`](docs) is a dependency-free Canvas 2D port served by GitHub Pages. It keeps the original 900 × 800 arena, sprites, backgrounds, scoring, the 1,000 and 2,000 difficulty beats and one-hit death, then keeps raising the difficulty every 1,000 points. It adds:

- paced enemy spawning instead of the original 100 ms flood of 4–20 knights,
- pause, best-score persistence and a death animation,
- keyboard, touch joystick and fullscreen support,
- an original, royalty-free score that starts with each run and pauses with the game,
- generated WebAudio effects layered underneath the music.

The original 2023 source is displayed and downloadable on the site. The web build ships the soundtrack at [`docs/assets/game/audio/forest-run.mp3`](docs/assets/game/audio/forest-run.mp3) and can be muted from the rail.

## Repository layout

```text
20290321_py/          original pygame source
20290321_others/      original art pack and readme
docs/                 GitHub Pages showcase (playable game)
docs/assets/js/       canvas game engine and page behaviour
docs/assets/game/audio/ original royalty-free soundtrack
docs/assets/data/     generated source archive for the code viewer
tools/build_assets.py regenerates sprites, scenes, covers and the source bundle
tools/make_music.py   composes and encodes the soundtrack
```

## Rebuilding the web assets

```bash
python tools/build_assets.py
```

Requires Python 3 with Pillow. It reads the original art in `20290321_others/PNG` and writes the sprite sheets, scene previews, cast portraits, social cover, fonts and source bundle used by `docs/`.

The soundtrack is regenerated separately:

```bash
python tools/make_music.py
```

Requires numpy, scipy, soundfile and ffmpeg. The composition is original and uses no samples, so it is royalty-free.

## Credits

Original game, code and art by Umut Alperen Cengiz. The web remaster reuses the original art pack and is published as a playable archive. The soundtrack is an original composition generated for this build.
