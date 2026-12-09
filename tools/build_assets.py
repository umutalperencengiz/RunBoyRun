"""Build the web assets for the Run Boy Run showcase from the original upload.

Run from anywhere:

    python tools/build_assets.py

Everything in ``docs/assets`` is generated; edit this file instead of the
compiled sprite sheets, thumbnails or source bundle.
"""

from __future__ import annotations

import json
import os
import shutil
import zipfile

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "20290321_others")
PY = os.path.join(ROOT, "20290321_py")
DOCS = os.path.join(ROOT, "docs")
GAME = os.path.join(DOCS, "assets", "game")
SPRITES = os.path.join(GAME, "sprites")
CAST = os.path.join(GAME, "cast")
AUDIO = os.path.join(GAME, "audio")
IMAGES = os.path.join(DOCS, "assets", "img")
SCENES = os.path.join(IMAGES, "scenes")
FILES = os.path.join(DOCS, "assets", "files")
PY_FILES = os.path.join(FILES, "python")
FONT = os.path.join(DOCS, "assets", "fonts")
DATA = os.path.join(DOCS, "assets", "data")
PNG = os.path.join(SRC, "PNG")
DISPLAY_FONT = os.path.join(PNG, "Game Over.otf")

for folder in (SPRITES, CAST, AUDIO, IMAGES, SCENES, FILES, PY_FILES, FONT, DATA):
    os.makedirs(folder, exist_ok=True)


def report(label: str, path: str, detail: str = "") -> None:
    size = os.path.getsize(path)
    extra = f"  {detail}" if detail else ""
    print(f"  {label:<26} {size:>8,} B{extra}")


def sheet(folder: str, prefix: str, count: int, out_name: str, frame: int = 128) -> None:
    """Compose numbered PNG frames into one horizontal sprite sheet."""
    frames = []
    for index in range(1, count + 1):
        path = os.path.join(PNG, folder, f"{prefix}{index}.png")
        frames.append(Image.open(path).convert("RGBA"))
    width = frame * count
    canvas = Image.new("RGBA", (width, frame), (0, 0, 0, 0))
    for index, image in enumerate(frames):
        if image.size != (frame, frame):
            image = image.resize((frame, frame), Image.LANCZOS)
        canvas.alpha_composite(image, (index * frame, 0))
    out = os.path.join(SPRITES, out_name)
    canvas.save(out, optimize=True)
    report(out_name, out, f"{count:>2} frames  {canvas.width}x{canvas.height}")


def sheet_list(folder: str, filenames: list[str], out_name: str, frame: int = 128) -> None:
    """Compose an explicit list of frames (for animation sets with gaps)."""
    frames = [Image.open(os.path.join(PNG, folder, name)).convert("RGBA") for name in filenames]
    width = frame * len(frames)
    canvas = Image.new("RGBA", (width, frame), (0, 0, 0, 0))
    for index, image in enumerate(frames):
        if image.size != (frame, frame):
            image = image.resize((frame, frame), Image.LANCZOS)
        canvas.alpha_composite(image, (index * frame, 0))
    out = os.path.join(SPRITES, out_name)
    canvas.save(out, optimize=True)
    report(out_name, out, f"{len(frames):>2} frames  {canvas.width}x{canvas.height}")


def portrait(source: str, out_name: str, size: int = 320) -> None:
    """Crop the transparent padding from a character render and pad it square."""
    image = Image.open(os.path.join(PNG, source)).convert("RGBA")
    bbox = image.getbbox()
    cropped = image.crop(bbox) if bbox else image
    cropped.thumbnail((size - 40, size - 40), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(cropped, ((size - cropped.width) // 2, (size - cropped.height) // 2))
    out = os.path.join(CAST, out_name)
    canvas.save(out, optimize=True)
    report(out_name, out, f"portrait {size}x{size}")


def scene(source: str, out_name: str, size: tuple[int, int] = (1280, 720)) -> None:
    image = Image.open(source).convert("RGB")
    image = image.resize(size, Image.LANCZOS)
    out = os.path.join(SCENES, out_name)
    image.save(out, quality=84, optimize=True, progressive=True)
    report(out_name, out, f"{size[0]}x{size[1]}")


print("Background")
bg_source = os.path.join(PNG, "game_background_2", "game_background_2.png")
bg = Image.open(bg_source).convert("RGB").resize((1920, 1080), Image.LANCZOS)
bg_path = os.path.join(GAME, "bg-forest.jpg")
bg.save(bg_path, quality=87, optimize=True, progressive=True)
report("bg-forest.jpg", bg_path, "1920x1080")

for index in range(1, 5):
    scene(
        os.path.join(PNG, f"game_background_{index}", f"game_background_{index}.png"),
        f"scene-{index}.jpg",
    )

print("Sprite sheets")
sheet("Mage/Idle", "idle", 14, "mage-idle.png")
sheet("Mage/Walk", "walk", 6, "mage-walk.png")
sheet("Mage/Attack", "attack", 7, "mage-attack.png")
sheet("Mage/Hurt", "hurt", 4, "mage-hurt.png")
sheet("Mage/Death", "death", 10, "mage-death.png", frame=256)
sheet("Knight/Idle", "idle", 12, "knight-idle.png")
sheet("Knight/Run", "run", 8, "knight-run.png")
sheet("Knight/Death", "death", 10, "knight-death.png", frame=256)
sheet("Mage/Fire", "fire", 9, "fire.png", frame=32)
sheet_list(
    "Rogue/Idle",
    [f"idle{index}.png" for index in range(1, 19) if index != 11],
    "rogue-idle.png",
)

print("Cast portraits")
portrait("Mage/mage.png", "mage.png")
portrait("Knight/knight.png", "knight.png")
portrait("Rogue/rogue.png", "rogue.png")

print("Font")
font_path = os.path.join(FONT, "game-over.otf")
shutil.copy2(DISPLAY_FONT, font_path)
report("game-over.otf", font_path)

print("Soundtrack")
music_source = os.path.join(SRC, "Woodkid - Run Boy Run (Official HD Video).mp3")
music_target = os.path.join(AUDIO, "run-boy-run.mp3")
shutil.copy2(music_source, music_target)
report("run-boy-run.mp3", music_target)

print("Source files")
py_names = sorted(name for name in os.listdir(PY) if name.endswith(".py"))
for name in py_names:
    shutil.copy2(os.path.join(PY, name), os.path.join(PY_FILES, name))
readme_source = os.path.join(SRC, "ReadME.txt")
readme_target = os.path.join(PY_FILES, "ReadME.txt")
shutil.copy2(readme_source, readme_target)

requirements = os.path.join(PY_FILES, "requirements.txt")
with open(requirements, "w", encoding="utf-8") as handle:
    handle.write("pygame>=2.0\n")
print(f"  {len(py_names)} Python files + ReadME.txt + requirements.txt")

zip_path = os.path.join(FILES, "run-boy-run-source.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as bundle:
    for name in py_names:
        bundle.write(os.path.join(PY, name), f"20290321_py/{name}")
    bundle.write(readme_source, "20290321_others/ReadME.txt")
    bundle.write(requirements, "requirements.txt")
report("run-boy-run-source.zip", zip_path)

print("Source data")
all_code = {}
for name in py_names:
    with open(os.path.join(PY, name), encoding="utf-8") as handle:
        all_code[name] = handle.read()
with open(readme_target, encoding="utf-8") as handle:
    all_code["ReadME.txt"] = handle.read()

source_js = os.path.join(DATA, "source.js")
with open(source_js, "w", encoding="utf-8") as handle:
    handle.write("window.RBR_SOURCE = ")
    json.dump(all_code, handle, ensure_ascii=False, indent=1)
    handle.write(";\n")
report("source.js", source_js, f"{len(all_code)} files")

print("Open Graph cover")
cover = Image.open(bg_source).convert("RGB")
cover = cover.resize((1200, 630), Image.LANCZOS)
# Darken the left for the title, leave the treeline visible.
veil = Image.new("RGBA", cover.size, (7, 13, 10, 0))
veil_draw = ImageDraw.Draw(veil)
for x in range(1200):
    alpha = int(238 * max(0.0, 1 - x / 760))
    veil_draw.line([(x, 0), (x, 630)], fill=(7, 13, 10, alpha))
cover = Image.alpha_composite(cover.convert("RGBA"), veil)

mage = Image.open(os.path.join(PNG, "Mage", "mage.png")).convert("RGBA")
mage = mage.crop(mage.getbbox()).resize((330, 330), Image.LANCZOS)
knight = Image.open(os.path.join(PNG, "Knight", "knight.png")).convert("RGBA")
knight = knight.crop(knight.getbbox()).resize((240, 240), Image.LANCZOS)
cover.alpha_composite(mage, (835, 250))
cover.alpha_composite(knight, (1035, 340))

draw = ImageDraw.Draw(cover)
display = ImageFont.truetype(DISPLAY_FONT, 110)
display_small = ImageFont.truetype(DISPLAY_FONT, 30)
body = ImageFont.truetype("arial.ttf", 22)

amber = (242, 163, 60)
bone = (244, 237, 219)
muted = (169, 184, 165)
draw.text((64, 68), "BROWSER REMASTER  /  2023", font=display_small, fill=amber)
draw.text((58, 140), "RUN BOY", font=display, fill=bone)
draw.text((58, 245), "RUN", font=display, fill=amber)
draw.text((66, 390), "NO ESCAPE", font=display_small, fill=bone)
draw.text((66, 438), "A pygame arcade run, rebuilt in plain", font=body, fill=muted)
draw.text((66, 468), "JavaScript. Playable in the browser.", font=body, fill=muted)
draw.rectangle([66, 530, 430, 532], fill=(242, 163, 60, 160))
draw.text((66, 552), "+10 / SECOND    +20 / KNIGHT", font=body, fill=bone)

cover = cover.convert("RGB")
og_path = os.path.join(IMAGES, "og-cover.png")
cover.save(og_path, optimize=True)
report("og-cover.png", og_path, "1200x630")

print("Icons")
icon_base = Image.open(os.path.join(PNG, "Mage", "mage.png")).convert("RGBA")
icon_base = icon_base.crop(icon_base.getbbox())
icon_canvas = Image.new("RGBA", (256, 256), (12, 21, 16, 255))
ring = ImageDraw.Draw(icon_canvas)
ring.ellipse([12, 12, 244, 244], outline=(242, 163, 60, 255), width=8)
icon_base.thumbnail((180, 180), Image.LANCZOS)
icon_canvas.alpha_composite(icon_base, ((256 - icon_base.width) // 2, (256 - icon_base.height) // 2 + 6))
icon_canvas.resize((180, 180), Image.LANCZOS).convert("RGB").save(
    os.path.join(IMAGES, "icon-180.png"), optimize=True
)
icon_canvas.resize((64, 64), Image.LANCZOS).convert("RGB").save(
    os.path.join(IMAGES, "favicon.png"), optimize=True
)
report("icon-180.png", os.path.join(IMAGES, "icon-180.png"))
report("favicon.png", os.path.join(IMAGES, "favicon.png"))

print("Done.")
