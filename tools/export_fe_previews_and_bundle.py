#!/usr/bin/env python3
"""
Generate transparent animated Showdown GIF previews for all compiled FE classes
and bundle fe-catalog.json + all sprite timing JSONs into assets/fe/fe-catalog-data.js
so PLE CC Flashcard works 100% offline and on file:// with zero fetch() calls.
"""

import json
from pathlib import Path
from PIL import Image

FE_ROOT = Path(r"c:\Users\thana\Desktop\PLE-CC\PLE CC Flashcard\assets\fe")
SPRITES_DIR = FE_ROOT / "sprites"
PREVIEWS_DIR = FE_ROOT / "previews"
PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)


def rgba_to_gif_frame(rgba: Image.Image) -> Image.Image:
    rgba = rgba.convert("RGBA")
    alpha = rgba.getchannel("A")
    # Reserve palette index 0 for transparency; quantize opaque pixels to 255 colors
    rgb = rgba.convert("RGB")
    q = rgb.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    pal = q.getpalette() or [0] * 768
    # Shift all indices by +1 so index 0 is free for transparent
    shifted_data = [p + 1 for p in q.getdata()]
    a_data = list(alpha.getdata())
    for i, a in enumerate(a_data):
        if a < 128:
            shifted_data[i] = 0
    new_pal = [0, 0, 0] + pal[: 255 * 3]
    new_pal = new_pal + [0] * max(0, 768 - len(new_pal))
    out = Image.new("P", rgba.size)
    out.putpalette(new_pal[:768])
    out.putdata(shifted_data)
    out.info["transparency"] = 0
    return out


def build_preview_gif(class_id: str, meta: dict) -> str:
    strip_path = SPRITES_DIR / f"{class_id}.png"
    strip = Image.open(strip_path).convert("RGBA")
    fw, fh = meta["fw"], meta["fh"]
    frame_count = meta["frameCount"]

    raw_frames = []
    for i in range(frame_count):
        crop = strip.crop((i * fw, 0, (i + 1) * fw, fh))
        raw_frames.append(crop)

    # Build sequence: short Idle pause -> Attack (or Crit if short) -> brief Idle
    idle_seq = meta["anims"].get("idle") or [[0, 20]]
    atk_seq = meta["anims"].get("attack") or idle_seq
    # Limit total frames in preview GIF to keep file size crisp (~15-45 KB)
    combined = []
    # 1. Start with idle frame held 450ms
    idle_idx = idle_seq[0][0] if idle_seq else 0
    combined.append((idle_idx, 450))
    # 2. Attack sequence (downsample slightly if >38 steps)
    step_stride = 2 if len(atk_seq) > 38 else 1
    for idx in range(0, len(atk_seq), step_stride):
        f_idx, ticks = atk_seq[idx]
        ms = max(30, min(350, int(ticks * (1000 / 60) * step_stride)))
        combined.append((f_idx, ms))
    # 3. End on idle frame
    combined.append((idle_idx, 350))

    # Crop tightly to union bbox of used frames in this preview so character fills Pokédex card nicely
    used_indices = sorted(set(f_idx for f_idx, _ in combined if f_idx < len(raw_frames)))
    min_x, min_y, max_x, max_y = fw, fh, 0, 0
    for f_idx in used_indices:
        bb = raw_frames[f_idx].getbbox()
        if bb:
            min_x = min(min_x, bb[0])
            min_y = min(min_y, bb[1])
            max_x = max(max_x, bb[2])
            max_y = max(max_y, bb[3])
    if max_x <= min_x or max_y <= min_y:
        min_x, min_y, max_x, max_y = 0, 0, fw, fh
    else:
        min_x = max(0, min_x - 2)
        min_y = max(0, min_y - 2)
        max_x = min(fw, max_x + 2)
        max_y = min(fh, max_y + 2)

    gif_cache = {}
    gif_frames = []
    durations = []
    for f_idx, ms in combined:
        if f_idx >= len(raw_frames):
            f_idx = 0
        if f_idx not in gif_cache:
            cropped = raw_frames[f_idx].crop((min_x, min_y, max_x, max_y))
            gif_cache[f_idx] = rgba_to_gif_frame(cropped)
        gif_frames.append(gif_cache[f_idx])
        durations.append(ms)

    out_path = PREVIEWS_DIR / f"{class_id}.gif"
    gif_frames[0].save(
        out_path,
        save_all=True,
        append_images=gif_frames[1:],
        duration=durations,
        loop=0,
        disposal=2,
        transparency=0,
        optimize=False,
    )
    return f"assets/fe/previews/{class_id}.gif"


def main():
    cat_path = FE_ROOT / "fe-catalog.json"
    catalog = json.loads(cat_path.read_text(encoding="utf-8"))
    sprite_meta_bundle = {}

    for cid, cls in catalog["classes"].items():
        meta_path = SPRITES_DIR / f"{cid}.json"
        if not meta_path.exists():
            continue
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        sprite_meta_bundle[cid] = meta
        gif_rel = build_preview_gif(cid, meta)
        cls["previewGif"] = gif_rel

    cat_path.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    bundle_js = (
        "// Auto-generated zero-fetch bundle for PLE CC Flashcard Fire Emblem GBA Mode\n"
        "window.FE_CATALOG = " + json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + ";\n"
        "window.FE_SPRITE_META = " + json.dumps(sprite_meta_bundle, ensure_ascii=False, separators=(",", ":")) + ";\n"
    )
    bundle_path = FE_ROOT / "fe-catalog-data.js"
    bundle_path.write_text(bundle_js, encoding="utf-8")

    gif_bytes = sum(p.stat().st_size for p in PREVIEWS_DIR.glob("*.gif"))
    print(f"Generated {len(sprite_meta_bundle)} GIF previews ({gif_bytes / (1024*1024):.2f} MB) + fe-catalog-data.js ({bundle_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
