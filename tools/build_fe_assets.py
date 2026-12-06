#!/usr/bin/env python3
"""
FE-Repo Asset Compiler for PLE CC Flashcard (Fire Emblem GBA Mode).
Reads raw assets from c:\\Users\\thana\\Desktop\\PLE-CC\\_FE_Repo_Assets
and compiles lightweight, web-ready sprite sheets, portraits, backgrounds,
icons, spell VFX, fe-catalog.json, and FE_CREDITS.md into assets/fe/.
"""

import json
import os
import re
import shutil
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(r"c:\Users\thana\Desktop\PLE-CC\_FE_Repo_Assets")
OUT_ROOT = Path(r"c:\Users\thana\Desktop\PLE-CC\PLE CC Flashcard\assets\fe")

SPRITES_DIR = OUT_ROOT / "sprites"
PORTRAITS_DIR = OUT_ROOT / "portraits"
BGS_DIR = OUT_ROOT / "bgs"
PLATFORMS_DIR = OUT_ROOT / "platforms"
UI_DIR = OUT_ROOT / "ui"
CARDS_DIR = OUT_ROOT / "classcards"
ICONS_DIR = OUT_ROOT / "icons"
SKILLS_DIR = OUT_ROOT / "skills"
SPELLS_DIR = OUT_ROOT / "spells"

IDLE_DIR = OUT_ROOT / "idle"

for d in [OUT_ROOT, SPRITES_DIR, IDLE_DIR, PORTRAITS_DIR, BGS_DIR, PLATFORMS_DIR, UI_DIR, CARDS_DIR, ICONS_DIR, SKILLS_DIR, SPELLS_DIR]:
    d.mkdir(parents=True, exist_ok=True)

CREDITS_LOG = {}


def add_credit(category: str, name: str, folder_path: Path):
    credit_text = ""
    for candidate in [folder_path / "CREDITS.txt", folder_path.parent / "CREDITS.txt"]:
        if candidate.exists():
            txt = candidate.read_text(encoding="utf-8", errors="ignore").strip()
            if txt:
                credit_text = txt.splitlines()[0][:140]
                break
    if not credit_text:
        m = re.search(r"(?:by|\{)\s*([^}\]]+)", folder_path.name, re.I)
        credit_text = m.group(1).strip() if m else folder_path.name
    CREDITS_LOG.setdefault(category, {})[name] = credit_text


def remove_chroma_key(img: Image.Image, tolerance: int = 4) -> Image.Image:
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    # If image already has transparent pixels in corners, trust existing alpha
    corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    if any(c[3] == 0 for c in corners):
        return rgba
    bg = px[0, 0][:3]
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and abs(r - bg[0]) <= tolerance and abs(g - bg[1]) <= tolerance and abs(b - bg[2]) <= tolerance:
                px[x, y] = (0, 0, 0, 0)
    return rgba


def find_anim_folder(rel_category: str, patterns: list[str]) -> Path | None:
    cat_dir = REPO_ROOT / "Battle Animations" / rel_category
    if not cat_dir.exists():
        return None
    dirs = sorted([d for d in cat_dir.iterdir() if d.is_dir()], key=lambda x: x.name.lower())
    for pat in patterns:
        pat_l = pat.lower()
        for d in dirs:
            if pat_l in d.name.lower():
                return d
    return dirs[0] if dirs else None


def find_weapon_subfolder(anim_dir: Path, preferred_weapons: list[str]) -> Path | None:
    subs = sorted([d for d in anim_dir.iterdir() if d.is_dir()], key=lambda x: x.name.lower())
    if not subs:
        # Check if txt files are directly in anim_dir
        if any(anim_dir.glob("*.txt")):
            return anim_dir
        return None
    for pref in preferred_weapons:
        pref_l = pref.lower()
        for s in subs:
            if pref_l in s.name.lower() and "unarmed" not in s.name.lower():
                return s
    # Fallback to first non-unarmed subfolder with a .txt script
    for s in subs:
        if "unarmed" not in s.name.lower() and any(s.glob("*.txt")):
            return s
    for s in subs:
        if any(s.glob("*.txt")):
            return s
    return subs[0]


def parse_febuilder_script(txt_path: Path) -> dict:
    """Parse FEBuilder battle animation .txt script into modes with frame tuples (ticks, filename) and hitStep."""
    modes = {}
    current_mode = None
    lines = txt_path.read_text(encoding="utf-8", errors="ignore").splitlines()
    hit_cmds = {"C1A", "C04", "C1F", "C05", "C20", "C21", "C07"}

    for raw in lines:
        line = raw.split("#")[0].strip()
        if not line:
            continue
        m_mode = re.match(r"///\s*-\s*Mode\s+(\d+)", line, re.I)
        if m_mode:
            current_mode = int(m_mode.group(1))
            modes[current_mode] = {"frames": [], "hitIndices": []}
            continue
        if current_mode is None:
            continue
        if line == "~~~":
            continue
        m_frame = re.match(r"^(\d+)\s+p-\s+(.+\.png)$", line, re.I)
        if m_frame:
            ticks = max(1, int(m_frame.group(1)))
            fname = m_frame.group(2).strip()
            modes[current_mode]["frames"].append((ticks, fname))
            continue
        cmd = line.split()[0].upper()
        if cmd in hit_cmds:
            idx = len(modes[current_mode]["frames"])
            modes[current_mode]["hitIndices"].append(idx)
    return modes


def compile_sprite_animation(sprite_id: str, rel_category: str, folder_patterns: list[str], preferred_weapons: list[str]) -> dict | None:
    anim_dir = find_anim_folder(rel_category, folder_patterns)
    if not anim_dir:
        print(f"  [MISS] Category/folder not found for {sprite_id}: {rel_category} {folder_patterns}")
        return None
    w_dir = find_weapon_subfolder(anim_dir, preferred_weapons)
    if not w_dir:
        print(f"  [MISS] Weapon subfolder not found for {sprite_id} in {anim_dir.name}")
        return None

    txts = [p for p in w_dir.glob("*.txt") if "credit" not in p.name.lower() and "readme" not in p.name.lower() and "without_comment" not in p.name.lower()]
    if not txts:
        txts = [p for p in w_dir.glob("*.txt") if "credit" not in p.name.lower() and "readme" not in p.name.lower()]
    if not txts:
        print(f"  [MISS] No .txt script for {sprite_id} in {w_dir}")
        return None

    modes = parse_febuilder_script(txts[0])
    # Map modes: idle=9 (fallback 11, or first frame of 1/5), attack=1 (fallback 5), crit=3 (fallback 6 or 1), dodge=7 (fallback 8 or idle)
    atk_mode = modes.get(1) if modes.get(1) and modes[1]["frames"] else (modes.get(5) if modes.get(5) and modes[5]["frames"] else None)
    if not atk_mode:
        # Take any non-empty mode
        for k, v in modes.items():
            if v["frames"]:
                atk_mode = v
                break
    if not atk_mode:
        print(f"  [MISS] Empty modes in {txts[0]}")
        return None

    idle_mode = modes.get(9) if modes.get(9) and modes[9]["frames"] else (modes.get(11) if modes.get(11) and modes[11]["frames"] else {"frames": [atk_mode["frames"][0]], "hitIndices": []})
    crit_mode = modes.get(3) if modes.get(3) and modes[3]["frames"] else (modes.get(6) if modes.get(6) and modes[6]["frames"] else None)
    dodge_mode = modes.get(7) if modes.get(7) and modes[7]["frames"] else (modes.get(8) if modes.get(8) and modes[8]["frames"] else None)

    synthetic_crit = crit_mode is None
    synthetic_dodge = dodge_mode is None
    if crit_mode is None:
        crit_mode = atk_mode
    if dodge_mode is None:
        dodge_mode = {"frames": [(6, idle_mode["frames"][0][1]), (10, idle_mode["frames"][0][1])], "hitIndices": []}

    # Resolve all needed image files
    all_needed = []
    for m in [idle_mode, atk_mode, crit_mode, dodge_mode]:
        for _, fn in m["frames"]:
            if fn not in all_needed:
                all_needed.append(fn)

    loaded_frames = {}
    for fn in all_needed:
        fpath = w_dir / fn
        if not fpath.exists():
            # Case-insensitive lookup
            matches = [p for p in w_dir.glob("*.png") if p.name.lower() == fn.lower()]
            if matches:
                fpath = matches[0]
            else:
                continue
        img = Image.open(fpath)
        if img.width > 260:
            # FEBuilder 488x160 dual-half ranged sheet -> take primary left 240px frame
            left = remove_chroma_key(img.crop((0, 0, 240, img.height)))
            if left.getbbox() is None and img.width >= 480:
                left = remove_chroma_key(img.crop((248, 0, 488, img.height)))
            img = left
        else:
            img = remove_chroma_key(img)
        # Clear top-right FEBuilder 16-color palette bar if present
        px = img.load()
        for py in range(min(10, img.height)):
            for px_x in range(max(0, img.width - 40), img.width):
                px[px_x, py] = (0, 0, 0, 0)
        loaded_frames[fn] = img

    if not loaded_frames:
        print(f"  [MISS] No frames loaded for {sprite_id}")
        return None

    # Compute union bounding box of non-transparent pixels across all frames
    min_x, min_y, max_x, max_y = 9999, 9999, 0, 0
    for img in loaded_frames.values():
        bbox = img.getbbox()
        if bbox:
            min_x = min(min_x, bbox[0])
            min_y = min(min_y, bbox[1])
            max_x = max(max_x, bbox[2])
            max_y = max(max_y, bbox[3])

    if max_x <= min_x or max_y <= min_y:
        first = next(iter(loaded_frames.values()))
        min_x, min_y, max_x, max_y = 0, 0, first.width, first.height

    # Pad 2px around union bbox
    sample_img = next(iter(loaded_frames.values()))
    min_x = max(0, min_x - 2)
    min_y = max(0, min_y - 2)
    max_x = min(sample_img.width, max_x + 2)
    max_y = min(sample_img.height, max_y + 2)
    fw = max_x - min_x
    fh = max_y - min_y

    # Also compute anchor of idle frame bottom-center relative to cropped box
    idle_fn = idle_mode["frames"][0][1]
    idle_img = loaded_frames.get(idle_fn) or next(iter(loaded_frames.values()))
    idle_cropped = idle_img.crop((min_x, min_y, max_x, max_y))
    ibbox = idle_cropped.getbbox() or (0, 0, fw, fh)
    anchor_x = (ibbox[0] + ibbox[2]) // 2
    anchor_y = ibbox[3]

    # Build deduplicated strip
    unique_names = [fn for fn in all_needed if fn in loaded_frames]
    name_to_idx = {fn: i for i, fn in enumerate(unique_names)}
    strip = Image.new("RGBA", (fw * len(unique_names), fh), (0, 0, 0, 0))
    for i, fn in enumerate(unique_names):
        cropped = loaded_frames[fn].crop((min_x, min_y, max_x, max_y))
        strip.paste(cropped, (i * fw, 0))

    strip.save(SPRITES_DIR / f"{sprite_id}.png", optimize=True)

    # Save crisp tightly-cropped standing Idle PNG for Hero Compendium
    idle_tight_bb = idle_cropped.getbbox()
    idle_only = idle_cropped.crop(idle_tight_bb) if idle_tight_bb else idle_cropped
    idle_only.save(IDLE_DIR / f"{sprite_id}.png", optimize=True)

    def encode_seq(mode_obj):
        seq = []
        for ticks, fn in mode_obj["frames"]:
            if fn in name_to_idx:
                seq.append([name_to_idx[fn], ticks])
        if not seq:
            seq = [[0, 10]]
        return seq

    def pick_hit_step(mode_obj, seq_len):
        # Prefer C1A / C04 index, clamped to valid step
        for idx in mode_obj.get("hitIndices", []):
            if 0 < idx < seq_len:
                return idx
        return max(0, min(seq_len - 1, seq_len // 2))

    atk_seq = encode_seq(atk_mode)
    crit_seq = encode_seq(crit_mode)
    idle_seq = encode_seq(idle_mode)
    dodge_seq = encode_seq(dodge_mode)

    meta = {
        "id": sprite_id,
        "fw": fw,
        "fh": fh,
        "frameCount": len(unique_names),
        "anchorX": anchor_x,
        "anchorY": anchor_y,
        "anims": {
            "idle": idle_seq,
            "attack": atk_seq,
            "crit": crit_seq,
            "dodge": dodge_seq,
        },
        "hitStep": pick_hit_step(atk_mode, len(atk_seq)),
        "critHitStep": pick_hit_step(crit_mode, len(crit_seq)),
        "syntheticCrit": synthetic_crit,
        "syntheticDodge": synthetic_dodge,
    }
    (SPRITES_DIR / f"{sprite_id}.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    add_credit("Battle Animations", f"{sprite_id} ({anim_dir.name})", anim_dir)
    return meta


_PORTRAIT_CACHE = {}


def _get_portrait_files(sdir: Path) -> list[Path]:
    key = str(sdir)
    if key not in _PORTRAIT_CACHE:
        _PORTRAIT_CACHE[key] = sorted(
            [p for p in sdir.rglob("*.png") if "sheet" not in p.name.lower() and "tutorial" not in p.name.lower()],
            key=lambda p: (1 if ("halfbod" in str(p).lower() or "+frames" in str(p).lower()) else 0, len(p.name)),
        )
    return _PORTRAIT_CACHE[key]


def compile_portrait(port_id: str, patterns: list[str], fallback_subfolders: list[str] = None) -> str | None:
    port_root = REPO_ROOT / "Portrait Repository"
    search_dirs = []
    if fallback_subfolders:
        for sf in fallback_subfolders:
            p = port_root / sf
            if p.exists():
                search_dirs.append(p)
    else:
        search_dirs.append(port_root)

    found = None
    for sdir in search_dirs:
        all_pngs = _get_portrait_files(sdir)
        for pat in patterns:
            pat_l = pat.lower()
            for png in all_pngs:
                if pat_l in png.name.lower():
                    found = png
                    break
            if found:
                break
        if found:
            break

    if not found:
        print(f"  [MISS] Portrait not found for {port_id}: {patterns}")
        return None

    img = Image.open(found)
    w, h = img.size
    found_low = str(found).lower()
    # Standard GBA mugsheet: 128x112, bust is top-left 96x80
    if w == 128 and h == 112:
        bust = img.crop((0, 0, 96, 80))
    elif "halfbod" in found_low and w == 160 and h == 160:
        crop = remove_chroma_key(img.crop((0, 0, 128, 108)))
        crop.thumbnail((96, 80), Image.Resampling.NEAREST)
        canvas = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
        canvas.paste(crop, ((96 - crop.width) // 2, 80 - crop.height))
        bust = canvas
    elif "+frames" in found_low and w > 200 and h > 160:
        crop = remove_chroma_key(img.crop((0, 0, int(w * 0.58), int(h * 0.85))))
        crop.thumbnail((96, 80), Image.Resampling.NEAREST)
        canvas = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
        canvas.paste(crop, ((96 - crop.width) // 2, 80 - crop.height))
        bust = canvas
    elif w >= 96 and h >= 80 and w <= 160 and h <= 140:
        bust = img.crop((0, 0, 96, 80))
    else:
        # Larger/smaller non-GBA portrait: fit inside 96x80 preserving aspect ratio
        clean = remove_chroma_key(img)
        clean.thumbnail((96, 80), Image.Resampling.NEAREST)
        canvas = Image.new("RGBA", (96, 80), (0, 0, 0, 0))
        canvas.paste(clean, ((96 - clean.width) // 2, 80 - clean.height))
        bust = canvas
    bust = remove_chroma_key(bust)
    out_file = PORTRAITS_DIR / f"{port_id}.png"
    bust.save(out_file, optimize=True)
    add_credit("Portraits", f"{port_id} ({found.name})", found.parent)
    return f"assets/fe/portraits/{port_id}.png"


_ICON_CACHE = {}
_CC_CACHE = None


def compile_icon(icon_id: str, subdirs: list[str], patterns: list[str], out_dir: Path = ICONS_DIR) -> str | None:
    base = REPO_ROOT / "Item Icons"
    for sd in subdirs:
        sdir = base / sd
        if not sdir.exists():
            continue
        key = str(sdir)
        if key not in _ICON_CACHE:
            _ICON_CACHE[key] = sorted(sdir.rglob("*.png"), key=lambda p: (0 if "Vanilla + Blitz" in p.name else (1 if "Icon Blitz" in p.name else 2), len(p.name)))
        pngs = _ICON_CACHE[key]
        for pat in patterns:
            pat_l = pat.lower()
            for png in pngs:
                if pat_l in png.name.lower():
                    img = remove_chroma_key(Image.open(png))
                    if img.size != (16, 16):
                        img = img.crop((0, 0, min(16, img.width), min(16, img.height)))
                    out_file = out_dir / f"{icon_id}.png"
                    img.save(out_file, optimize=True)
                    return f"assets/fe/{out_dir.name}/{icon_id}.png"
    print(f"  [MISS] Icon not found for {icon_id}: {subdirs} {patterns}")
    return None


def compile_class_card(card_id: str, patterns: list[str]) -> str | None:
    global _CC_CACHE
    if _CC_CACHE is None:
        cc_root = REPO_ROOT / "Class Cards"
        _CC_CACHE = sorted(cc_root.rglob("*.png"), key=lambda p: len(p.name))
    pngs = _CC_CACHE
    for pat in patterns:
        pat_l = pat.lower()
        for png in pngs:
            if pat_l in png.name.lower():
                img = remove_chroma_key(Image.open(png))
                out_file = CARDS_DIR / f"{card_id}.png"
                img.save(out_file, optimize=True)
                return f"assets/fe/classcards/{card_id}.png"
    return None


def compile_spell_vfx(spell_id: str, cat_folder: str, spell_patterns: list[str]) -> dict | None:
    sp_root = REPO_ROOT / "Spells n Skills" / "7. Spells" / cat_folder
    if not sp_root.exists():
        return None
    dirs = sorted([d for d in sp_root.iterdir() if d.is_dir()], key=lambda d: d.name.lower())
    target = None
    for pat in spell_patterns:
        for d in dirs:
            if pat.lower() in d.name.lower():
                target = d
                break
        if target:
            break
    if not target:
        return None

    # Collect b_ or f_ frames sorted numerically (limit up to 14 key frames for compact web strip)
    frames_png = sorted([p for p in target.glob("*.png") if "_b_" in p.name.lower() or "_o_" in p.name.lower() or re.search(r"_\d+\.png$", p.name.lower())])
    b_frames = sorted([p for p in target.glob("*.png") if "_b_" in p.name.lower()])
    o_frames = sorted([p for p in target.glob("*.png") if "_o_" in p.name.lower()])
    chosen = b_frames if len(b_frames) >= 4 else (o_frames if len(o_frames) >= 4 else frames_png)
    if not chosen:
        return None

    # Sample up to 12 evenly spaced frames
    if len(chosen) > 12:
        step = len(chosen) / 12
        chosen = [chosen[int(i * step)] for i in range(12)]

    fw, fh = 240, 160
    strip = Image.new("RGBA", (fw * len(chosen), fh), (0, 0, 0, 0))
    for idx, p in enumerate(chosen):
        im = remove_chroma_key(Image.open(p))
        if im.size != (fw, fh):
            im = im.resize((fw, fh), Image.Resampling.NEAREST)
        strip.paste(im, (idx * fw, 0))
    strip.save(SPELLS_DIR / f"{spell_id}.png", optimize=True)
    add_credit("Spells", f"{spell_id} ({target.name})", target)
    return {"id": spell_id, "src": f"assets/fe/spells/{spell_id}.png", "fw": fw, "fh": fh, "frameCount": len(chosen)}


def compile_biomes() -> list[dict]:
    bg_root = REPO_ROOT / "BGs, Interface Elements" / "Battle Frames & Backgrounds"
    wave_bgs = sorted((bg_root / "{WAve} Battle Backgrounds [F2E]").glob("*.png")) if (bg_root / "{WAve} Battle Backgrounds [F2E]").exists() else []
    bbg_list = sorted((bg_root / "{7743}  Battle Backgrounds").glob("*.png")) if (bg_root / "{7743}  Battle Backgrounds").exists() else []
    cynon_plats = sorted((bg_root / "{Cynon} Battle Platforms (All F2E)").glob("*.png")) if (bg_root / "{Cynon} Battle Platforms (All F2E)").exists() else []

    def pick_file(files, kw_list, fallback_idx=0):
        for kw in kw_list:
            for f in files:
                if kw.lower() in f.name.lower():
                    return f
        return files[fallback_idx % len(files)] if files else None

    biome_defs = [
        {"id": "plains", "name": "Grado Border Plains", "bg_pool": bbg_list, "bg_kw": ["bbg1.png", "bbg2.png", "plain"], "plat_kw": ["Plains", "Grass"]},
        {"id": "forest", "name": "Serafew Woods", "bg_pool": wave_bgs + bbg_list, "bg_kw": ["Background 1.png", "bbg3.png", "forest"], "plat_kw": ["Forest Light", "Forest"]},
        {"id": "castle", "name": "Renais Citadel", "bg_pool": bbg_list, "bg_kw": ["bbg10.png", "bbg11.png", "castle"], "plat_kw": ["Castle", "Stone", "Brick"]},
        {"id": "desert", "name": "Jehanna Dunes", "bg_pool": bbg_list, "bg_kw": ["bbg15.png", "bbg16.png", "desert"], "plat_kw": ["Desert", "Sand", "Badlands"]},
        {"id": "mountain", "name": "Za'albul Peak", "bg_pool": wave_bgs + bbg_list, "bg_kw": ["Background 2.png", "bbg20.png"], "plat_kw": ["Mountain", "Rock", "Cliff"]},
        {"id": "ruins", "name": "Lagdou Ruins", "bg_pool": bbg_list, "bg_kw": ["bbg25.png", "bbg26.png"], "plat_kw": ["Ruins", "Temple", "Dark"]},
        {"id": "tower", "name": "Tower of Valni", "bg_pool": wave_bgs + bbg_list, "bg_kw": ["Background 5.png", "bbg30.png"], "plat_kw": ["Tower", "Floor", "Marble"]},
        {"id": "night", "name": "Darkling Woods", "bg_pool": wave_bgs + bbg_list, "bg_kw": ["Background 7.png", "bbg35.png"], "plat_kw": ["Forest Dark", "Dark"]},
        {"id": "snow", "name": "Ilia Frostfield", "bg_pool": bbg_list, "bg_kw": ["bbg40.png", "bbg41.png"], "plat_kw": ["Snow", "Ice"]},
        {"id": "volcano", "name": "Black Temple Abyss", "bg_pool": bbg_list, "bg_kw": ["bbg45.png", "bbg48.png"], "plat_kw": ["Lava", "Volcan", "Gate"]},
    ]

    compiled_biomes = []
    for i, b in enumerate(biome_defs):
        bg_file = pick_file(b["bg_pool"], b["bg_kw"], i * 5)
        plat_file = pick_file(cynon_plats, b["plat_kw"], i * 7)
        bg_rel = ""
        plat_rel = ""
        if bg_file:
            im = Image.open(bg_file).convert("RGBA")
            if im.size != (240, 160):
                im = im.resize((240, 160), Image.Resampling.NEAREST)
            im.save(BGS_DIR / f"{b['id']}.png", optimize=True)
            bg_rel = f"assets/fe/bgs/{b['id']}.png"
        if plat_file:
            im = remove_chroma_key(Image.open(plat_file))
            im.save(PLATFORMS_DIR / f"{b['id']}.png", optimize=True)
            plat_rel = f"assets/fe/platforms/{b['id']}.png"
        compiled_biomes.append({"id": b["id"], "name": b["name"], "bg": bg_rel, "platform": plat_rel})

    # Status Screen BG & Battle UI Frame
    ss_bg = REPO_ROOT / "BGs, Interface Elements" / "Status Screen Backgrounds" / "Augenis's Statuscreens" / "{Kirb, Augenis} Status Screen.png"
    if not ss_bg.exists():
        all_ss = list((REPO_ROOT / "BGs, Interface Elements" / "Status Screen Backgrounds").rglob("*.png"))
        ss_bg = all_ss[0] if all_ss else None
    if ss_bg and ss_bg.exists():
        Image.open(ss_bg).convert("RGBA").save(UI_DIR / "status_bg.png", optimize=True)

    return compiled_biomes


def build_all():
    print("Compiling FE-Repo Assets into PLE CC Flashcard/assets/fe/ ...")

    # 1. Classes & Sprite Animations (Starters + Promoted T2/T3 + Heroes + Fan-Anims + Monsters/Bosses)
    CLASS_SPECS = [
        # --- 5 Starter Lineages & Split Promotions (T1 -> T2 -> T3) ---
        ("myrmidon", "Myrmidon", 1, "Infantry - (Swd) Myrms and Swordmasters", ["[Myrmidon-Base] Vanilla FE6-8 Generic [M]", "Myrmidon-Base"], ["Sword"], ["sword"], ["swordmaster", "assassin", "dread_fighter"], "vantage", {"hp": 18, "atk": 6, "skl": 10, "spd": 11, "lck": 6, "def": 3, "res": 2}, {"hp": 70, "atk": 45, "skl": 60, "spd": 65, "lck": 45, "def": 25, "res": 25}),
        ("swordmaster", "Swordmaster", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Base] Vanilla FE7 Guy [M]", "[Swordmaster-Base] Vanilla FE6 [M]"], ["Sword"], ["sword"], ["trueblade"], "astra", {"hp": 26, "atk": 12, "skl": 16, "spd": 17, "lck": 9, "def": 7, "res": 5}, {"hp": 75, "atk": 50, "skl": 65, "spd": 70, "lck": 45, "def": 30, "res": 30}),
        ("assassin", "Assassin", 2, "Infantry - (Swd) Thieves, Rogues, Assassins", ["[Assassin-Base] Jaffar Vanilla +Weapons [M]", "Assassin-Base"], ["Sword"], ["sword"], ["trueblade"], "lethality", {"hp": 24, "atk": 11, "skl": 17, "spd": 18, "lck": 10, "def": 6, "res": 5}, {"hp": 65, "atk": 45, "skl": 70, "spd": 75, "lck": 55, "def": 25, "res": 30}),
        ("dread_fighter", "Dread Fighter", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[Sword FE16 Custom] Dread Fighter [M] by Nuramon", "Dread Fighter"], ["Sword"], ["sword", "anima"], ["trueblade"], "sol", {"hp": 28, "atk": 14, "skl": 15, "spd": 16, "lck": 8, "def": 8, "res": 11}, {"hp": 75, "atk": 55, "skl": 55, "spd": 60, "lck": 40, "def": 35, "res": 50}),
        ("trueblade", "Trueblade", 3, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Custom] Ryoma [M] by Dejais", "Trueblade", "Ryoma"], ["Sword"], ["sword"], [], "astra", {"hp": 34, "atk": 18, "skl": 23, "spd": 24, "lck": 13, "def": 10, "res": 9}, {"hp": 80, "atk": 60, "skl": 70, "spd": 75, "lck": 50, "def": 35, "res": 35}),

        ("cavalier", "Cavalier", 1, "Mounted - Cavs, Paladins, Rangers", ["[Cavalier-Base] [M] Vanilla +Weapons", "Cavalier-Base"], ["Lance", "Sword"], ["lance", "sword"], ["paladin", "great_knight", "dark_knight"], "sol", {"hp": 21, "atk": 7, "skl": 7, "spd": 8, "lck": 5, "def": 6, "res": 3}, {"hp": 80, "atk": 50, "skl": 45, "spd": 50, "lck": 40, "def": 40, "res": 25}),
        ("paladin", "Paladin", 2, "Mounted - Cavs, Paladins, Rangers", ["[Paladin-Base]", "Paladin"], ["Lance", "Sword"], ["lance", "sword", "axe"], ["gold_knight"], "aether", {"hp": 29, "atk": 13, "skl": 13, "spd": 14, "lck": 9, "def": 11, "res": 8}, {"hp": 80, "atk": 55, "skl": 50, "spd": 55, "lck": 45, "def": 45, "res": 35}),
        ("great_knight", "Great Knight", 2, "Mounted - Cavs, Paladins, Rangers", ["Great Knight", "Cavs"], ["Axe", "Lance", "Sword"], ["lance", "axe", "sword"], ["gold_knight"], "luna", {"hp": 32, "atk": 15, "skl": 11, "spd": 10, "lck": 7, "def": 15, "res": 6}, {"hp": 90, "atk": 60, "skl": 40, "spd": 35, "lck": 35, "def": 60, "res": 25}),
        ("dark_knight", "Dark Knight", 2, "Mounted - Valks, MKs, Magi", ["[Dark Knight] Mageknight-Style [M] by Teraspark", "Dark Knight"], ["Magic", "Sword", "Lance"], ["anima", "dark", "sword"], ["gold_knight"], "flare", {"hp": 27, "atk": 14, "skl": 13, "spd": 13, "lck": 8, "def": 10, "res": 12}, {"hp": 75, "atk": 55, "skl": 50, "spd": 50, "lck": 40, "def": 40, "res": 45}),
        ("gold_knight", "Gold Knight", 3, "Mounted - Cavs, Paladins, Rangers", ["Gold Knight", "Paladin"], ["Lance", "Sword", "Axe"], ["lance", "sword", "axe"], [], "aether", {"hp": 38, "atk": 20, "skl": 18, "spd": 18, "lck": 12, "def": 16, "res": 11}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 45, "def": 50, "res": 40}),

        ("fighter", "Fighter", 1, "Infantry - (Axe) Fighters and Warriors", ["[Fighter-Base] Vanilla + Weapons [M]", "Fighter-Base"], ["Axe"], ["axe"], ["warrior", "hero", "berserker"], "luna", {"hp": 23, "atk": 9, "skl": 6, "spd": 7, "lck": 4, "def": 5, "res": 1}, {"hp": 90, "atk": 65, "skl": 40, "spd": 45, "lck": 35, "def": 35, "res": 15}),
        ("warrior", "Warrior", 2, "Infantry - (Axe) Fighters and Warriors", ["Warrior", "Fighter-Base"], ["Axe", "Bow"], ["axe", "bow"], ["vanguard"], "luna", {"hp": 34, "atk": 16, "skl": 11, "spd": 12, "lck": 7, "def": 10, "res": 4}, {"hp": 90, "atk": 65, "skl": 45, "spd": 45, "lck": 35, "def": 40, "res": 20}),
        ("hero", "Hero", 2, "Infantry - (Swd) Mercenaries and Heroes", ["[Hero-Base] Vanilla FE7-8 +Weapons [M]", "Hero-Base"], ["Sword", "Axe"], ["sword", "axe"], ["vanguard"], "sol", {"hp": 31, "atk": 14, "skl": 15, "spd": 14, "lck": 9, "def": 11, "res": 6}, {"hp": 85, "atk": 55, "skl": 55, "spd": 55, "lck": 45, "def": 45, "res": 30}),
        ("berserker", "Berserker", 2, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Berserker-Base] Vanilla +Magic [M]", "Berserker-Base"], ["Axe"], ["axe"], ["vanguard"], "luna", {"hp": 33, "atk": 18, "skl": 12, "spd": 15, "lck": 7, "def": 8, "res": 3}, {"hp": 90, "atk": 70, "skl": 45, "spd": 55, "lck": 35, "def": 30, "res": 15}),
        ("vanguard", "Vanguard", 3, "Lords - Vanilla and Custom", ["[FE10 Lord Custom] Ike Vanguard [M] by FlyingAce24", "Vanguard Ike"], ["Sword", "Axe"], ["sword", "axe"], [], "aether", {"hp": 42, "atk": 22, "skl": 19, "spd": 18, "lck": 12, "def": 16, "res": 10}, {"hp": 95, "atk": 65, "skl": 60, "spd": 55, "lck": 45, "def": 50, "res": 30}),

        ("mage", "Mage", 1, "Magi - Nature-Type", ["[Mage-Base] Vanilla FE7-8 +Fix [F] by Shin19", "Mage-Base"], ["Magic"], ["anima"], ["sage", "mage_knight", "dark_flier"], "flare", {"hp": 16, "atk": 8, "skl": 8, "spd": 8, "lck": 6, "def": 2, "res": 7}, {"hp": 55, "atk": 60, "skl": 50, "spd": 50, "lck": 45, "def": 15, "res": 55}),
        ("sage", "Sage", 2, "Magi - Nature-Type", ["Sage", "Mage-Base"], ["Magic"], ["anima", "light"], ["archsage"], "flare", {"hp": 24, "atk": 15, "skl": 14, "spd": 14, "lck": 10, "def": 6, "res": 14}, {"hp": 60, "atk": 65, "skl": 55, "spd": 55, "lck": 45, "def": 25, "res": 60}),
        ("mage_knight", "Mage Knight", 2, "Mounted - Valks, MKs, Magi", ["[MK-Base] Vanilla +Weapons [F]", "MK-Base"], ["Magic"], ["anima"], ["archsage"], "flare", {"hp": 26, "atk": 14, "skl": 13, "spd": 15, "lck": 9, "def": 8, "res": 13}, {"hp": 65, "atk": 55, "skl": 50, "spd": 55, "lck": 45, "def": 30, "res": 50}),
        ("dark_flier", "Dark Flier", 2, "Mounted - Pegs, Wyverns, Griffons", ["Dark Flier", "Harrier"], ["Magic", "Lance"], ["anima", "lance"], ["archsage"], "flare", {"hp": 25, "atk": 14, "skl": 14, "spd": 17, "lck": 11, "def": 7, "res": 14}, {"hp": 65, "atk": 55, "skl": 55, "spd": 65, "lck": 50, "def": 25, "res": 55}),
        ("archsage", "Archsage", 3, "Magi - Nature-Type", ["[Sage-Custom]", "Archsage", "Light Mage"], ["Magic"], ["anima", "light", "dark"], [], "flare", {"hp": 32, "atk": 22, "skl": 19, "spd": 19, "lck": 14, "def": 9, "res": 20}, {"hp": 65, "atk": 70, "skl": 60, "spd": 55, "lck": 50, "def": 30, "res": 65}),

        ("archer", "Archer", 1, "Infantry - (Bow) Archers and Hunters", ["[Archer-Base] Vanilla FE7 Rebecca [F]", "Archer-Base"], ["Bow"], ["bow"], ["sniper", "ranger"], "astra", {"hp": 18, "atk": 7, "skl": 9, "spd": 8, "lck": 6, "def": 4, "res": 3}, {"hp": 65, "atk": 50, "skl": 60, "spd": 55, "lck": 45, "def": 25, "res": 25}),
        ("sniper", "Sniper", 2, "Infantry - (Bow) Snipers and Ballistae", ["[Ballista] Sniper [F] by St Jack", "Sniper"], ["Bow"], ["bow"], ["marksman"], "lethality", {"hp": 27, "atk": 14, "skl": 17, "spd": 15, "lck": 10, "def": 8, "res": 6}, {"hp": 70, "atk": 55, "skl": 70, "spd": 60, "lck": 50, "def": 30, "res": 30}),
        ("ranger", "Ranger", 2, "Mounted - Cavs, Paladins, Rangers", ["Ranger", "Nomad"], ["Bow", "Sword"], ["bow", "sword"], ["marksman"], "astra", {"hp": 28, "atk": 13, "skl": 15, "spd": 16, "lck": 9, "def": 8, "res": 7}, {"hp": 75, "atk": 50, "skl": 60, "spd": 65, "lck": 45, "def": 35, "res": 30}),
        ("marksman", "Marksman", 3, "Infantry - (Bow) Snipers and Ballistae", ["Innes", "Sniper"], ["Bow"], ["bow"], [], "astra", {"hp": 34, "atk": 19, "skl": 23, "spd": 21, "lck": 13, "def": 11, "res": 9}, {"hp": 75, "atk": 60, "skl": 75, "spd": 65, "lck": 50, "def": 35, "res": 35}),

        # --- Additional Base & Promoted Classes + Iconic Lords & Fan Animations ---
        ("soldier", "Soldier", 1, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Lance] Nephenee [F] by RedBean", "Soldier"], ["Lance"], ["lance"], ["halberdier"], "pierce", {"hp": 20, "atk": 7, "skl": 8, "spd": 8, "lck": 5, "def": 6, "res": 3}, {"hp": 75, "atk": 50, "skl": 55, "spd": 50, "lck": 40, "def": 45, "res": 25}),
        ("halberdier", "Halberdier", 2, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Halb] Halberdier [F] by Black Mage", "Halberdier"], ["Lance"], ["lance"], ["sentinel"], "pierce", {"hp": 30, "atk": 14, "skl": 15, "spd": 14, "lck": 8, "def": 12, "res": 7}, {"hp": 80, "atk": 55, "skl": 60, "spd": 55, "lck": 40, "def": 50, "res": 30}),
        ("sentinel", "Sentinel", 3, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Lance] Sentinel [U] by Nuramon", "Sentinel"], ["Lance"], ["lance"], [], "pierce", {"hp": 38, "atk": 20, "skl": 20, "spd": 18, "lck": 11, "def": 16, "res": 10}, {"hp": 85, "atk": 60, "skl": 65, "spd": 55, "lck": 45, "def": 55, "res": 35}),

        ("knight", "Armor Knight", 1, "Infantry - Knights, Generals, Armors", ["Knight", "Amelia", "General-Base"], ["Lance"], ["lance", "axe"], ["general", "great_knight"], "great_shield", {"hp": 24, "atk": 8, "skl": 6, "spd": 3, "lck": 4, "def": 11, "res": 2}, {"hp": 90, "atk": 55, "skl": 40, "spd": 25, "lck": 30, "def": 65, "res": 25}),
        ("general", "General", 2, "Infantry - Knights, Generals, Armors", ["[General-Base] Vanilla +Weapons [U]", "General-Base"], ["Lance", "Axe", "Sword"], ["lance", "axe", "sword"], ["baron"], "great_shield", {"hp": 36, "atk": 16, "skl": 12, "spd": 6, "lck": 7, "def": 19, "res": 7}, {"hp": 95, "atk": 60, "skl": 45, "spd": 30, "lck": 35, "def": 70, "res": 30}),
        ("baron", "Emperor", 3, "Infantry - Knights, Generals, Armors", ["[Emperor-Custom] Hardin [M] by REALxViPerZ", "Baron"], ["Lance", "Axe", "Magic"], ["lance", "axe", "anima"], [], "great_shield", {"hp": 44, "atk": 21, "skl": 16, "spd": 10, "lck": 10, "def": 24, "res": 13}, {"hp": 95, "atk": 60, "skl": 50, "spd": 35, "lck": 40, "def": 75, "res": 40}),

        ("pegasus_knight", "Pegasus Knight", 1, "Mounted - Pegs, Wyverns, Griffons", ["[Peg Custom] [F] Pegasus Knight by RedBean", "Peg T1 Base"], ["Lance"], ["lance"], ["falcoknight", "dark_flier"], "pierce", {"hp": 17, "atk": 6, "skl": 9, "spd": 12, "lck": 8, "def": 4, "res": 7}, {"hp": 60, "atk": 45, "skl": 55, "spd": 70, "lck": 55, "def": 25, "res": 50}),
        ("falcoknight", "Falcoknight", 2, "Mounted - Pegs, Wyverns, Griffons", ["[Peg T2 Variant] [F] Falcoknight v2 +Weapons", "Falcoknight"], ["Lance", "Sword"], ["lance", "sword"], ["griffon_lord"], "pierce", {"hp": 26, "atk": 13, "skl": 15, "spd": 19, "lck": 12, "def": 9, "res": 13}, {"hp": 70, "atk": 50, "skl": 60, "spd": 70, "lck": 55, "def": 35, "res": 50}),
        ("wyvern_rider", "Wyvern Rider", 1, "Mounted - Pegs, Wyverns, Griffons", ["Wyvern Rider", "WR Reskin"], ["Lance", "Axe"], ["lance", "axe"], ["wyvern_lord", "malig_knight"], "pierce", {"hp": 22, "atk": 9, "skl": 7, "spd": 7, "lck": 4, "def": 9, "res": 2}, {"hp": 85, "atk": 60, "skl": 45, "spd": 45, "lck": 30, "def": 55, "res": 15}),
        ("wyvern_lord", "Wyvern Lord", 2, "Mounted - Pegs, Wyverns, Griffons", ["Wyvern Lord", "WL Variant", "Cormag"], ["Lance", "Axe"], ["lance", "axe"], ["griffon_lord"], "pierce", {"hp": 33, "atk": 17, "skl": 13, "spd": 13, "lck": 7, "def": 16, "res": 5}, {"hp": 90, "atk": 65, "skl": 50, "spd": 50, "lck": 35, "def": 55, "res": 20}),
        ("griffon_lord", "Griffon Knight", 3, "Mounted - Pegs, Wyverns, Griffons", ["[Griffon] [U] Griffon v2 SoA by Ayr", "Griffon"], ["Axe", "Lance"], ["axe", "lance"], [], "aether", {"hp": 38, "atk": 20, "skl": 18, "spd": 20, "lck": 12, "def": 16, "res": 12}, {"hp": 85, "atk": 60, "skl": 60, "spd": 65, "lck": 50, "def": 45, "res": 35}),

        ("monk", "Light Monk", 1, "Magi - Holy-Type", ["[Monk-Base] Vanilla FE6-8 [M]", "Monk-Base"], ["Magic"], ["light"], ["bishop"], "sol", {"hp": 17, "atk": 7, "skl": 8, "spd": 9, "lck": 8, "def": 3, "res": 9}, {"hp": 60, "atk": 50, "skl": 50, "spd": 55, "lck": 55, "def": 20, "res": 60}),
        ("bishop", "Bishop", 2, "Magi - Holy-Type", ["Bishop", "Saint", "Monk-Base"], ["Magic"], ["light"], ["archsage"], "sol", {"hp": 25, "atk": 14, "skl": 14, "spd": 14, "lck": 13, "def": 6, "res": 17}, {"hp": 65, "atk": 55, "skl": 55, "spd": 55, "lck": 60, "def": 25, "res": 65}),

        ("shaman", "Shaman", 1, "Magi - Dark-Type", ["[Shaman-Base] Vanilla FE8 [F]", "Shaman-Base"], ["Magic"], ["dark"], ["druid", "summoner"], "luna", {"hp": 17, "atk": 9, "skl": 7, "spd": 7, "lck": 4, "def": 3, "res": 8}, {"hp": 60, "atk": 65, "skl": 45, "spd": 45, "lck": 30, "def": 20, "res": 55}),
        ("druid", "Druid", 2, "Magi - Dark-Type", ["[Druid-Reskin] [M] Horned Druid by Dejais", "Druid"], ["Magic"], ["dark", "anima"], ["necromancer"], "luna", {"hp": 26, "atk": 17, "skl": 13, "spd": 12, "lck": 6, "def": 7, "res": 16}, {"hp": 65, "atk": 70, "skl": 50, "spd": 45, "lck": 35, "def": 25, "res": 60}),
        ("necromancer", "Necromancer", 3, "Magi - Dark-Type", ["Necromancer", "Cantor", "Druid"], ["Magic"], ["dark"], [], "flare", {"hp": 35, "atk": 22, "skl": 18, "spd": 16, "lck": 9, "def": 12, "res": 21}, {"hp": 70, "atk": 75, "skl": 55, "spd": 50, "lck": 40, "def": 35, "res": 65}),

        ("brawler", "Brawler", 1, "Infantry - (Unarmed) Brawlers, Fistfighters", ["[Brawler] Martial Monk [F] by SteamingTofu", "Brawler"], ["Unarmed", "Axe"], ["sword", "axe"], ["grappler"], "astra", {"hp": 22, "atk": 8, "skl": 8, "spd": 10, "lck": 6, "def": 5, "res": 4}, {"hp": 80, "atk": 55, "skl": 55, "spd": 65, "lck": 45, "def": 35, "res": 30}),
        ("grappler", "Grappler", 2, "Infantry - (Unarmed) Brawlers, Fistfighters", ["[Brawler] Claw Grappler [F] by Dora Drago", "Grappler"], ["Unarmed", "Axe"], ["sword", "axe"], [], "astra", {"hp": 32, "atk": 15, "skl": 14, "spd": 17, "lck": 9, "def": 10, "res": 8}, {"hp": 85, "atk": 60, "skl": 60, "spd": 65, "lck": 45, "def": 40, "res": 35}),

        # --- Special Lords & Fan Animations (Recruitables!) ---
        ("lord_lyn", "Blade Lord", 2, "Lords - Vanilla and Custom", ["Lyn", "Blade Lord"], ["Sword", "Bow"], ["sword", "bow"], ["trueblade"], "astra", {"hp": 26, "atk": 13, "skl": 17, "spd": 18, "lck": 11, "def": 7, "res": 7}, {"hp": 70, "atk": 50, "skl": 65, "spd": 70, "lck": 55, "def": 25, "res": 30}),
        ("lord_hector", "Great Lord", 2, "Lords - Vanilla and Custom", ["Hector"], ["Axe", "Sword"], ["axe", "sword"], ["baron"], "great_shield", {"hp": 34, "atk": 17, "skl": 13, "spd": 11, "lck": 8, "def": 17, "res": 7}, {"hp": 90, "atk": 65, "skl": 50, "spd": 40, "lck": 40, "def": 60, "res": 30}),
        ("lord_eliwood", "Knight Lord", 2, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Base] T2 Vanilla +Weapons [M]", "Eliwood"], ["Sword", "Lance"], ["sword", "lance"], ["gold_knight"], "sol", {"hp": 29, "atk": 14, "skl": 14, "spd": 14, "lck": 11, "def": 11, "res": 9}, {"hp": 80, "atk": 55, "skl": 55, "spd": 55, "lck": 50, "def": 40, "res": 35}),
        ("lord_ephraim", "Master Lord", 2, "Lords - Vanilla and Custom", ["Ephraim"], ["Lance"], ["lance"], ["sentinel"], "pierce", {"hp": 31, "atk": 16, "skl": 16, "spd": 15, "lck": 10, "def": 13, "res": 7}, {"hp": 85, "atk": 60, "skl": 60, "spd": 55, "lck": 45, "def": 45, "res": 30}),
        ("lord_eirika", "Lunar Lord", 2, "Lords - Vanilla and Custom", ["Eirika"], ["Sword"], ["sword"], ["trueblade"], "sol", {"hp": 27, "atk": 13, "skl": 16, "spd": 18, "lck": 13, "def": 9, "res": 9}, {"hp": 75, "atk": 50, "skl": 60, "spd": 65, "lck": 60, "def": 35, "res": 35}),
        ("lord_roy", "Master Lord", 2, "Lords - Vanilla and Custom", ["[FE6 Roy-Reskin] Master Lord [M] by UltraFenix", "Roy-Base"], ["Sword", "Magic"], ["sword", "anima"], [], "aether", {"hp": 29, "atk": 14, "skl": 15, "spd": 15, "lck": 12, "def": 11, "res": 10}, {"hp": 80, "atk": 55, "skl": 55, "spd": 55, "lck": 55, "def": 40, "res": 40}),
        ("lord_chrom", "Exalt", 2, "Lords - Vanilla and Custom", ["[FE13 Lord Custom] Chrom [M] by Blaze King", "Chrom"], ["Sword", "Lance"], ["sword", "lance"], ["vanguard"], "aether", {"hp": 32, "atk": 16, "skl": 15, "spd": 15, "lck": 11, "def": 12, "res": 7}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 50, "def": 45, "res": 30}),
        ("lord_alm", "Conqueror", 2, "Lords - Vanilla and Custom", ["[FE15 Lord Custom] Alm T2 [M] by Nuramon", "Alm"], ["Sword", "Bow"], ["sword", "bow"], [], "aether", {"hp": 32, "atk": 16, "skl": 16, "spd": 15, "lck": 11, "def": 12, "res": 8}, {"hp": 85, "atk": 60, "skl": 60, "spd": 55, "lck": 50, "def": 45, "res": 30}),
        ("lord_micaiah", "Light Priestess", 2, "Lords - Vanilla and Custom", ["[FE10 Lord Custom] Light Mage Micaiah [F] by Cipher Lee", "Micaiah"], ["Magic"], ["light"], ["archsage"], "flare", {"hp": 23, "atk": 16, "skl": 14, "spd": 12, "lck": 15, "def": 5, "res": 18}, {"hp": 55, "atk": 65, "skl": 55, "spd": 45, "lck": 65, "def": 20, "res": 70}),
        ("lord_camilla", "Malig Knight", 2, "Lords - Vanilla and Custom", ["[FE14 Lord Custom] Camilla Malig Knight [F] by SteamingTofu", "Camilla"], ["Axe", "Magic"], ["axe", "dark"], [], "luna", {"hp": 31, "atk": 16, "skl": 14, "spd": 15, "lck": 9, "def": 13, "res": 13}, {"hp": 80, "atk": 60, "skl": 50, "spd": 55, "lck": 40, "def": 45, "res": 45}),
        ("lord_edelgard", "Armored Lord", 2, "Lords - Vanilla and Custom", ["[FE16 Lord Custom] Edelgard by Obsidian_Daddy", "Edelgard"], ["Axe", "Magic"], ["axe", "anima"], ["baron"], "luna", {"hp": 35, "atk": 18, "skl": 14, "spd": 12, "lck": 9, "def": 16, "res": 10}, {"hp": 85, "atk": 65, "skl": 50, "spd": 45, "lck": 40, "def": 55, "res": 35}),
        ("lord_marth", "Lodestar", 2, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Variant] T1 Marth Slash [M] by Caim Van Fang", "Marth"], ["Sword"], ["sword"], ["trueblade"], "aether", {"hp": 28, "atk": 14, "skl": 17, "spd": 17, "lck": 14, "def": 10, "res": 8}, {"hp": 80, "atk": 55, "skl": 65, "spd": 65, "lck": 60, "def": 35, "res": 30}),
        ("lord_sigurd", "Holy Knight", 2, "Lords - Vanilla and Custom", ["[FE4 Lord Custom] Sigurd [M] by Obsidian Daddy", "Sigurd"], ["Sword", "Lance"], ["sword", "lance"], ["gold_knight"], "sol", {"hp": 33, "atk": 17, "skl": 15, "spd": 15, "lck": 11, "def": 13, "res": 7}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 45, "def": 45, "res": 30}),
        ("lord_seliph", "Scion of Light", 2, "Lords - Vanilla and Custom", ["[FE4 Lord Custom] Seliph Repalette [M]", "Seliph"], ["Sword"], ["sword"], ["gold_knight"], "aether", {"hp": 30, "atk": 15, "skl": 16, "spd": 16, "lck": 13, "def": 11, "res": 9}, {"hp": 85, "atk": 60, "skl": 60, "spd": 60, "lck": 55, "def": 40, "res": 35}),
        ("lord_leif", "Master Knight", 2, "Lords - Vanilla and Custom", ["[FE5 Lord Custom] Leif Lord [M] by Obsidian Daddy", "Leif"], ["Sword"], ["sword", "lance"], [], "astra", {"hp": 29, "atk": 15, "skl": 16, "spd": 17, "lck": 12, "def": 11, "res": 9}, {"hp": 80, "atk": 55, "skl": 60, "spd": 60, "lck": 55, "def": 40, "res": 35}),
        ("lord_celica", "Rigain Priestess", 2, "Lords - Vanilla and Custom", ["[FE8 Eirika-Variant] Priestess Celica T2 [F] by RedBean", "Celica"], ["Sword", "Magic"], ["sword", "anima", "light"], [], "flare", {"hp": 27, "atk": 16, "skl": 15, "spd": 15, "lck": 13, "def": 8, "res": 14}, {"hp": 70, "atk": 60, "skl": 55, "spd": 55, "lck": 55, "def": 30, "res": 50}),
        ("lord_lucina", "Great Lord", 2, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Variant] T1 Lucina Slash [F] by Caim Van Fang", "Lucina"], ["Sword", "Lance"], ["sword", "lance"], [], "aether", {"hp": 29, "atk": 15, "skl": 17, "spd": 18, "lck": 13, "def": 10, "res": 8}, {"hp": 80, "atk": 55, "skl": 65, "spd": 70, "lck": 55, "def": 35, "res": 30}),
        ("lord_zephiel", "King of Bern", 3, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Variant] T1 Prince Zephiel [M] by Teraspark", "Zephiel"], ["Sword"], ["sword"], [], "luna", {"hp": 42, "atk": 20, "skl": 15, "spd": 11, "lck": 9, "def": 18, "res": 12}, {"hp": 90, "atk": 65, "skl": 50, "spd": 35, "lck": 40, "def": 60, "res": 40}),
        ("fan_beatrix", "Holy General", 2, "Lords - Vanilla and Custom", ["[Custom-Lord] FF9 Beatrix [F] by Sphealnuke", "Beatrix"], ["Sword", "Magic"], ["sword", "light"], [], "sol", {"hp": 31, "atk": 16, "skl": 16, "spd": 15, "lck": 11, "def": 12, "res": 12}, {"hp": 80, "atk": 60, "skl": 60, "spd": 55, "lck": 45, "def": 45, "res": 45}),
        ("fan_sephiroth", "One-Winged Blade", 3, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Custom] [M] FF7 - Sephiroth by SHYUTERz", "Sephiroth"], ["Sword", "Magic"], ["sword", "dark"], [], "astra", {"hp": 36, "atk": 20, "skl": 21, "spd": 21, "lck": 10, "def": 11, "res": 13}, {"hp": 80, "atk": 65, "skl": 70, "spd": 70, "lck": 40, "def": 35, "res": 45}),
        ("fan_youli", "Star Princess", 2, "Lords - Vanilla and Custom", ["[Custom-Lord] T2 Mahou Shoujo Princess Youli [F] by Redbean", "Youli"], ["Magic", "Sword"], ["light", "anima"], [], "flare", {"hp": 26, "atk": 16, "skl": 15, "spd": 16, "lck": 14, "def": 7, "res": 15}, {"hp": 65, "atk": 60, "skl": 55, "spd": 60, "lck": 60, "def": 25, "res": 55}),
        ("fan_witch", "Arcane Witch", 2, "Magi - Special", ["[Custom Magi] [F] Witch Nuibaba", "Witch"], ["Magic"], ["dark", "anima"], [], "flare", {"hp": 26, "atk": 17, "skl": 14, "spd": 15, "lck": 10, "def": 6, "res": 16}, {"hp": 60, "atk": 65, "skl": 55, "spd": 55, "lck": 45, "def": 25, "res": 60}),
        ("fan_dancer", "Dancer", 1, "Bards, Dancers, Suppliers, Misc", ["[Dancer-Base] [F] Vanilla FE8 Tethys +Weapons", "Dancer"], ["Sword", "Magic"], ["sword", "light"], [], "sol", {"hp": 19, "atk": 7, "skl": 10, "spd": 14, "lck": 14, "def": 4, "res": 8}, {"hp": 65, "atk": 40, "skl": 55, "spd": 70, "lck": 70, "def": 25, "res": 45}),
        ("fan_moogle", "Moogle Lancer", 2, "Bards, Dancers, Suppliers, Misc", ["Moogle"], ["Lance", "Magic"], ["lance", "light"], [], "pierce", {"hp": 25, "atk": 12, "skl": 15, "spd": 16, "lck": 16, "def": 8, "res": 12}, {"hp": 70, "atk": 50, "skl": 60, "spd": 65, "lck": 70, "def": 35, "res": 45}),
        ("manakete", "Manakete", 2, "Monsters - Dragons and Special", ["[Manakete-Base] [F] FE8 Myrrh", "Manakete-Base"], ["Monster", "Dragon"], ["anima", "light"], [], "great_shield", {"hp": 30, "atk": 17, "skl": 15, "spd": 14, "lck": 14, "def": 16, "res": 15}, {"hp": 90, "atk": 65, "skl": 55, "spd": 50, "lck": 55, "def": 55, "res": 50}),
        ("kitsune", "Nine-Tails", 2, "Monsters - Dragons and Special", ["Kitsune", "Selkie"], ["Monster", "Unarmed"], ["sword", "light"], [], "astra", {"hp": 26, "atk": 13, "skl": 16, "spd": 19, "lck": 15, "def": 7, "res": 13}, {"hp": 70, "atk": 50, "skl": 60, "spd": 75, "lck": 65, "def": 25, "res": 50}),

        # --- Enemies, Monsters & Epic Bosses ---
        ("enemy_revenant", "Revenant", 1, "Monsters - Basic Types", ["[Zombie-Base] [U] Revenant Vanilla +Weapons", "Revenant"], ["Monster", "Unarmed"], ["axe"], [], None, {"hp": 22, "atk": 6, "skl": 3, "spd": 2, "lck": 2, "def": 3, "res": 1}, {}),
        ("enemy_entombed", "Entombed", 2, "Monsters - Basic Types", ["[Zombie-Base] [U] Vanilla Entombed", "Entombed"], ["Monster", "Unarmed"], ["axe"], [], None, {"hp": 32, "atk": 11, "skl": 6, "spd": 5, "lck": 3, "def": 6, "res": 3}, {}),
        ("enemy_bonewalker", "Bonewalker", 1, "Monsters - Basic Types", ["[Skeleton-Base] [U] Bonewalker Vanilla +Weapons", "Bonewalker"], ["Sword", "Lance"], ["sword"], [], None, {"hp": 20, "atk": 7, "skl": 6, "spd": 6, "lck": 3, "def": 5, "res": 2}, {}),
        ("enemy_wight", "Wight", 2, "Monsters - Basic Types", ["[Skeleton-Base] [U] Wight", "Wight"], ["Sword", "Bow"], ["sword"], [], "lethality", {"hp": 30, "atk": 13, "skl": 12, "spd": 12, "lck": 5, "def": 9, "res": 5}, {}),
        ("enemy_bael", "Bael", 1, "Monsters - Basic Types", ["[Spider-Base] [U] Vanilla FE8 Bael", "Bael"], ["Monster", "Unarmed"], ["lance"], [], None, {"hp": 24, "atk": 8, "skl": 6, "spd": 6, "lck": 3, "def": 5, "res": 3}, {}),
        ("enemy_elder_bael", "Elder Bael", 2, "Monsters - Basic Types", ["[Spider-Base] [U] Elder Bael Vanilla", "Elder Bael"], ["Monster", "Unarmed"], ["lance"], [], "pierce", {"hp": 34, "atk": 14, "skl": 11, "spd": 10, "lck": 5, "def": 9, "res": 6}, {}),
        ("enemy_gargoyle", "Gargoyle", 1, "Monsters - Basic Types", ["Gargoyle", "Goyle-Base"], ["Lance"], ["lance"], [], None, {"hp": 23, "atk": 9, "skl": 7, "spd": 9, "lck": 4, "def": 6, "res": 3}, {}),
        ("enemy_deathgoyle", "Deathgoyle", 2, "Monsters - Basic Types", ["[Goyle-Base] [U] Vanilla FE8 Deathgoyle", "Deathgoyle"], ["Lance"], ["lance"], [], "pierce", {"hp": 34, "atk": 15, "skl": 12, "spd": 14, "lck": 6, "def": 12, "res": 6}, {}),
        ("enemy_cyclops", "Cyclops", 2, "Monsters - Basic Types", ["[Cyclops-Base] [U] Vanilla +Bow", "Cyclops"], ["Axe", "Monster"], ["axe"], [], "luna", {"hp": 38, "atk": 18, "skl": 8, "spd": 8, "lck": 4, "def": 11, "res": 3}, {}),
        ("enemy_gorgon", "Gorgon", 2, "Monsters - Basic Types", ["[Gorgon-Base] [F] Vanilla", "Gorgon"], ["Magic", "Dark"], ["dark"], [], "flare", {"hp": 30, "atk": 15, "skl": 12, "spd": 11, "lck": 5, "def": 6, "res": 14}, {}),
        ("enemy_maelduin", "Maelduin", 2, "Monsters - Basic Types", ["[Centaur-Base] [M] Vanilla FE8 Maelduin", "Maelduin"], ["Axe", "Bow"], ["axe"], [], "luna", {"hp": 35, "atk": 15, "skl": 11, "spd": 12, "lck": 5, "def": 11, "res": 5}, {}),
        ("enemy_brigand", "Brigand", 1, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["Brigand", "Pirate", "Berserker"], ["Axe"], ["axe"], [], None, {"hp": 22, "atk": 8, "skl": 5, "spd": 6, "lck": 3, "def": 4, "res": 1}, {}),
        ("boss_fire_dragon", "Fire Dragon", 3, "Monsters - Dragons and Special", ["[Boss-Base] [U] Vanilla FE7 Fire Dragon", "Fire Dragon"], ["Dragon", "Monster"], ["anima"], [], "flare", {"hp": 60, "atk": 22, "skl": 16, "spd": 14, "lck": 10, "def": 18, "res": 16}, {}),
        ("boss_ice_dragon", "Ice Dragon", 3, "Monsters - Dragons and Special", ["Ice Dragon"], ["Dragon", "Monster"], ["anima"], [], "great_shield", {"hp": 58, "atk": 20, "skl": 17, "spd": 15, "lck": 12, "def": 16, "res": 19}, {}),
        ("boss_idunn", "Dark Dragon Idunn", 3, "Monsters - Dragons and Special", ["[Boss-Base] [U] Vanilla FE6 Idunn", "Idunn"], ["Dragon", "Dark"], ["dark"], [], "luna", {"hp": 64, "atk": 23, "skl": 16, "spd": 14, "lck": 10, "def": 19, "res": 18}, {}),
        ("boss_demon_king", "Demon King Fomortiis", 3, "Monsters - Dragons and Special", ["[Boss-Base] [U] Vanilla Demon King", "Demon King"], ["Monster", "Dark"], ["dark"], [], "aether", {"hp": 72, "atk": 25, "skl": 18, "spd": 15, "lck": 12, "def": 20, "res": 19}, {}),
        ("boss_duma", "Fell God Duma", 3, "Monsters - Dragons and Special", ["Fell God Duma"], ["Monster", "Dark"], ["dark"], [], "luna", {"hp": 68, "atk": 24, "skl": 17, "spd": 14, "lck": 11, "def": 19, "res": 18}, {}),
    ]

    classes_dict = {}
    for cid, cname, tier, cat, pats, weaps, wtypes, promos, skill_id, base_stats, growths in CLASS_SPECS:
        meta = compile_sprite_animation(cid, cat, pats, weaps)
        if not meta:
            continue
        cc_img = compile_class_card(cid, [cname, cid.replace("_", " ")])
        classes_dict[cid] = {
            "id": cid,
            "name": cname,
            "tier": tier,
            "weaponTypes": wtypes,
            "promotesTo": promos,
            "skill": skill_id,
            "base": base_stats,
            "growth": growths,
            "sprite": f"assets/fe/sprites/{cid}.png",
            "spriteMeta": f"assets/fe/sprites/{cid}.json",
            "idleImg": f"assets/fe/idle/{cid}.png",
            "classCard": cc_img or "",
            "fw": meta["fw"],
            "fh": meta["fh"],
        }

    print(f"Compiled {len(classes_dict)} classes/animations successfully!")

    # 2. Starters (5) + Recruitable Heroes (30+) + Portraits
    HERO_SPECS = [
        # --- 5 Starters ---
        ("lyn", "Lyn", "Lady of the Plains", "myrmidon", True, ["Lyn", "Guy"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักดาบแห่งทุ่งหญ้า Sacae ผู้เชี่ยวชาญวิชาดาบความเร็วสูงและ Critical", "สายลมแห่ง Sacae ไม่มีวันหยุดนิ่ง... เข้ามาเลย!", "แกร่งมาก... คราวหน้าฉันจะไม่พลาดแน่", "พลังใจของเธอไม่เลวเลย ฉันจะร่วมรบไปกับทีมของเธอด้วย!"),
        ("franz", "Franz", "Earnest Cavalier", "cavalier", True, ["Franz", "Seth", "Kent"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อัศวินหนุ่มแห่ง Renais ผู้มุ่งมั่น ฝึกฝนหอกและดาบอย่างไม่ย่อท้อ", "เพื่อเกียรติยศของ Renais ผมจะไม่ถอยแม้แต่ก้าวเดียว!", "อึก... ยังฝึกไม่พอจริงๆ...", "ให้ผมร่วมขบวนทัพด้วยนะครับ! ผมจะปกป้องแนวหน้าให้เอง!"),
        ("ross", "Ross", "Journeyman Axe", "fighter", True, ["Ross", "Bartre", "Garcia"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักรบขวานเลือดร้อนลูกชายของ Garcia พลังโจมตีหนักหน่วงเกินตัว", "ดูพลังขวานของฉันนี่! ไม่มียั้งมือหรอกนะ!", "โอ๊ย... แรงชะมัดเลยแฮะ!", "สุดยอดไปเลย! ขอฉันเข้าร่วมด้วยคนสิ ฉันจะเก่งขึ้นให้ดู!"),
        ("lute", "Lute", "Prodigy Mage", "mage", True, ["Lute", "Nino", "Lilina"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "จอมเวทอัจฉริยะผู้จดจำตำราทุกเล่มได้ขึ้นใจและมั่นใจในสติปัญญาของตัวเอง", "ความน่าจะเป็นที่ฉันจะแพ้คือ 0.00% ค่ะ", "อืม... ค่าความคลาดเคลื่อนนี้ไม่ควรเกิดขึ้น...", "ความรู้ของคุณน่าสนใจดีนี่คะ ฉันขอมาร่วมวิจัยในกองทัพด้วยคน"),
        ("neimi", "Neimi", "Keen-Eyed Archer", "archer", True, ["Neimi", "Rebecca", "Wil"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "พลธนูสาวผู้แม่นยำจากหมู่บ้าน Lark แม้ขี้อายแต่ไม่เคยพลาดเป้า", "ถ-ถึงฉันจะกลัว แต่ฉันจะเล็งให้โดนแน่นอนค่ะ!", "ฮือ... คันธนูหลุดมือไปได้ยังไงนะ...", "ขอบคุณที่เชื่อใจนะคะ ฉันจะยิงสนับสนุนจากแนวหลังให้เต็มที่เลย!"),

        # --- Recruitable Heroes & Fan Animations (Chapter Bosses / Named Heroes) ---
        ("joshua", "Joshua", "Tempest King", "swordmaster", False, ["Joshua"], ["FE08 Mugs (Sacred Stones)"], "นักดาบพเนจรผู้ชอบโยนเหรียญเสี่ยงทาย แต่ฝีมือดาบระดับตำนาน", "มาโยนเหรียญเดิมพันกันหน่อยไหม? หัวฉันชนะ ก้อยเธอร่วง", "แพ้พนันจนได้แฮะ...", "ดวงชี้ให้ฉันเดินตามเธอ... ตกลง ฉันร่วมทีมด้วย!"),
        ("jaffar", "Jaffar", "Angel of Death", "assassin", False, ["Jaffar"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มือสังหารเงาผู้เงียบขรึม ปลิดชีพศัตรูในพริบตาเดียว", "...หลีกไป", "...น่าสนใจ", "...ฉันจะคุ้มกันเธอเอง"),
        ("ike", "Ike", "Radiant Vanguard", "vanguard", False, ["ikevanguard", "ikehero", "Ike"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "หัวหน้ากองทหารรับจ้าง Greil ผู้กวัดแกว่งดาบใหญ่ด้วยพลัง Aether", "ฉันสู้เพื่อเพื่อนพ้อง! เตรียมรับมือไว้ให้ดี!", "สมกับเป็นคู่ต่อสู้ที่คู่ควร...", "ถ้าเป้าหมายของเราเหมือนกัน ฉันก็พร้อมสู้เคียงข้างเธอ"),
        ("hector", "Hector", "Marquess of Ostia", "lord_hector", False, ["Hector"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ขุนศึกขวานจอมพลังแห่ง Ostia ไม่หวั่นเกรงศัตรูหน้าไหน", "ฮ่าๆ! เข้ามาเลย ขวาน Armads ของฉันรออยู่!", "บ้าเอ๊ย... ดันประมาทซะได้!", "ฝีมือดีนี่หว่า! มาเป็นสหายร่วมรบกันเถอะ!"),
        ("eliwood", "Eliwood", "Noble of Pherae", "lord_eliwood", False, ["Eliwood"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อัศวินผู้เปี่ยมคุณธรรมและไหวพริบ ผู้นำทัพแห่ง Pherae", "ด้วยดาบเล่มนี้ ฉันขอท้าประลองอย่างสมศักดิ์ศรี!", "ยอมรับในฝีมือเลยครับ...", "พลังของพวกเราเมื่อรวมกันจะไม่มีวันพ่ายแพ้ครับ!"),
        ("ephraim", "Ephraim", "Restoration Prince", "lord_ephraim", False, ["Ephraim"], ["FE08 Mugs (Sacred Stones)"], "เจ้าชายนักรบหอกแห่ง Renais ผู้ไม่เคยรับศึกที่ตัวเองจะแพ้", "ฉันไม่เคยเลือกการต่อสู้ที่ฉันไม่ชนะ!", "แพ้จนได้สินะ... แต่ยังไม่จบแค่นี้หรอก", "หอกของฉันพร้อมทะลวงแนวศัตรูให้เธอแล้ว ลุยกันเลย!"),
        ("eirika", "Eirika", "Princess of Renais", "lord_eirika", False, ["Eirika"], ["FE08 Mugs (Sacred Stones)"], "เจ้าหญิงนักดาบผู้สง่างามและคล่องแคล่ว แฝงความเด็ดเดี่ยว", "โปรดอภัยด้วย แต่ฉันจำเป็นต้องผ่านทางนี้ค่ะ!", "ฉันต้องแข็งแกร่งกว่านี้อีก...", "ขอบคุณค่ะ เรามาร่วมมือกันปกป้องทุกคนนะคะ!"),
        ("roy", "Roy", "Young Lion", "lord_roy", False, ["Roy"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "แม่ทัพหนุ่มผู้ฉลาดเฉลียวและเชี่ยวชาญดาบแห่งไฟ", "แม้ศัตรูจะมากแค่ไหน พวกเราก็จะฝ่าไปให้ได้!", "ยังอ่านเกมขาดไม่พอสินะ...", "ฝากตัวด้วยนะครับ ผมจะวางแผนและสู้เต็มที่!"),
        ("chrom", "Chrom", "Exalt of Ylisse", "lord_chrom", False, ["Chrom"], ["FE13 Mugs (Awakening)"], "เจ้าชายแห่ง Ylisse ผู้สืบทอด Falchion และสานสายสัมพันธ์ทีม", "Anything can change! มาร่วมทดสอบฝีมือกันเถอะ!", "พลาดท่าจนได้... นับถือจริงๆ!", "พันธะของพวกเราคือพลังที่แข็งแกร่งที่สุด มาลุยด้วยกัน!"),
        ("alm", "Alm", "Saint-King", "lord_alm", False, ["Alm"], ["FE02, 15 Mugs (Gaiden, Echoes)"], "วีรบุรุษแห่ง Valentia ผู้ใช้ทั้งดาบและธนูได้อย่างสมบูรณ์แบบ", "ความมุ่งมั่นของฉันไม่มีวันสั่นคลอน!", "แข็งแกร่งมาก... ฉันประมาทไปเอง", "ฉันจะใช้พลังทั้งหมดที่มีช่วยเธอพิชิตด่านต่อไปเอง!"),
        ("micaiah", "Micaiah", "Silver-Haired Maiden", "lord_micaiah", False, ["Micaiah"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "หญิงสาวผู้ใช้เวทแสงบริสุทธิ์แห่ง Daein มองเห็นลางสังหรณ์", "แสงแห่งความหวังจะนำทางพวกเราเองค่ะ", "พลังเวทของฉัน... หมดลงแล้ว...", "ให้ฉันช่วยร่ายเวทสนับสนุนกองทัพของคุณนะคะ"),
        ("camilla", "Camilla", "Bewitching Wyvern", "lord_camilla", False, ["Camilla"], ["FE14 Mugs (Fates)"], "เจ้าหญิงผู้ขี่มังกรแห่ง Nohr ใช้ทั้งขวานยักษ์และเวทมืด", "เข้ามากอดพี่สาวหน่อยสิจ๊ะ... หรือจะชิมขวานดี?", "แหม รุนแรงจังเลยนะคะ~", "น่าเอ็นดูจัง ต่อไปนี้พี่จะคอยดูแลเธอเองนะจ๊ะ"),
        ("edelgard", "Edelgard", "Flame Emperor", "lord_edelgard", False, ["Edelgard"], ["FE16 Mugs (Three Houses + Three Hopes)"], "จักรพรรดินีชุดเกราะแดง ผู้เปี่ยมปณิธานและพละกำลังมหาศาล", "จงแสดงให้เห็นว่าเธอมีค่าพอจะเปลี่ยนอนาคต!", "นี่คือผลลัพธ์จากทางเลือกของเธอสินะ...", "ฉันยอมรับในฝีมือของเธอ มาร่วมสร้างยุคใหม่กันเถอะ"),
        ("nephenee", "Nephenee", "Fierce Halberdier", "halberdier", False, ["Nephenee"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "พลหอกสาวจากชนบท ผู้เงียบขรึมแต่แม่นยำดุจสายฟ้า", "...อย่าดูถูกพลหอกเชียวนะ", "อึก... หอกหนักชะมัด...", "...ฉันถนัดสู้มากกว่าพูด ถ้าไม่รังเกียจก็ไปด้วยกันนะ"),
        ("mia", "Mia", "Rival Trueblade", "swordmaster", False, ["Mia", "mia"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "นักดาบสาวร่าเริงที่ตามหาคู่ประลองฝีมือดีๆ อยู่เสมอ", "เจอตัวแล้ว! คู่ซ้อมคนเก่งของฉัน มาดวลกันเลย!", "ว้าว! เก่งกว่าที่คิดอีกนะเนี่ย!", "ขอร่วมเดินทางไปด้วยคนนะ จะได้ซ้อมดาบทุกวันเลย!"),
        ("tana", "Tana", "Winged Princess", "falcoknight", False, ["Tana"], ["FE08 Mugs (Sacred Stones)"], "เจ้าหญิงเพกาซัสแห่ง Frelia บินโฉบเร็วและหลบหลีกเป็นเลิศ", "ลมบนฟ้าเป็นใจให้ฉันแล้วค่ะ!", "ว้าย! เสียการทรงตัวจนได้!", "ให้ฉันช่วยสอดแนมจากบนฟ้านะคะ!"),
        ("cormag", "Cormag", "Grado Wyvern", "wyvern_lord", False, ["Cormag"], ["FE08 Mugs (Sacred Stones)"], "อัศวินมังกรผู้ทรนงแห่ง Grado พร้อมหอกทะลวงเกราะ", "จงหลบไปเสีย ถ้าไม่อยากโดนมังกรของฉันขย้ำ!", "เป็นนักรบที่น่านับถือ... ฉันยอมรับ", "ตั้งแต่วันนี้ หอกของฉันจะรับใช้คำสั่งของเธอ"),
        ("seth", "Seth", "Silver Knight", "paladin", False, ["Seth"], ["FE08 Mugs (Sacred Stones)"], "อัศวินพาลาดินในตำนานผู้ปกป้อง Renais ด้วยความสมบูรณ์แบบ", "ขออภัย แต่ผมไม่อาจปล่อยให้ท่านผ่านไปได้ง่ายๆ", "ฝีมือยอดเยี่ยมมาก... สมคำร่ำลือจริงๆ", "เกียรติของอัศวินขอมอบให้แก่กองทัพของท่านครับ"),
        ("amelia", "Amelia", "Iron General", "general", False, ["Amelia"], ["FE08 Mugs (Sacred Stones)"], "สาวน้อยในชุดเกราะยักษ์ Heavy General ผู้แข็งแกร่งเกินคาด", "ชุดเกราะนี้หนักก็จริง แต่ฉันไม่ถอยเด็ดขาดค่ะ!", "แฮ่ก... เกราะหนักจนขยับไม่ไหวแล้ว...", "ฉันจะคอยเป็นกำแพงเหล็กป้องกันทุกคนให้เองค่ะ!"),
        ("innes", "Innes", "Prince of Frelia", "sniper", False, ["Innes"], ["FE08 Mugs (Sacred Stones)"], "เจ้าชายนักแม่นธนูแห่ง Frelia ผู้มั่นใจในทักษะขั้นเทพ", "หึ คิดว่าตัวเองเล็งแม่นกว่าฉันงั้นเหรอ?", "เป็นไปไม่ได้... ลูกธนูของฉันพลาดเป้าได้ยังไง...", "ถือว่าฉันมาช่วยสอนวิธีใช้ธนูที่ถูกต้องให้ก็แล้วกัน"),
        ("lucius", "Lucius", "Serene Bishop", "bishop", False, ["Lucius"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักบวชผู้สุภาพอ่อนโยน ผู้ร่ายเวทแสง Aureola ปราบความมืด", "ขอแสงสว่างจงนำทางจิตใจของคุณด้วยเถิดครับ", "อา... แสงสว่างกำลังเลือนหายไป...", "ผมขอร่วมเดินทางเพื่อคอยเยียวยาและช่วยเหลือทุกคนนะครับ"),
        ("knoll", "Knoll", "Scholar of Darkness", "druid", False, ["Knoll", "Canas"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักปราชญ์ผู้ศึกษาศาสตร์เวทมืดเพื่อทำนายหายนะ", "ศาสตร์มืดไม่ใช่อันตราย หากผู้ถือครองมีสติปัญญา", "ความมืดกลืนกินคำนวณพลาดไปแล้ว...", "ความรู้ด้านเวทมืดของผม น่าจะเป็นประโยชน์กับคุณนะครับ"),
        ("myrrh", "Myrrh", "Great Dragon", "manakete", False, ["Myrrh"], ["FE08 Mugs (Sacred Stones)"], "มังกรสาวในร่างเด็กน้อย ผู้ถือครอง Dragonstone อันทรงพลัง", "ฉันสัมผัสได้ถึงไอแห่งความมืด... ต้องหยุดมันให้ได้ค่ะ!", "พลังมังกรของฉัน... ยังไม่เพียงพอ...", "อยู่ด้วยกันแล้วรู้สึกอบอุ่นจังค่ะ ฉันจะปกป้องทุกคนเอง!"),
        ("beatrix", "Beatrix", "Rose of May (Fan)", "fan_beatrix", False, ["Celica", "Lucina", "Titania"], ["FE02, 15 Mugs (Gaiden, Echoes)", "FE13 Mugs (Awakening)", "FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "อัศวินหญิงในตำนาน (Fan-Anim FF9) ผู้ใช้ดาบและเวทศักดิ์สิทธิ์", "ดาบของฉันไม่เคยปราณีผู้ที่ไร้ความมุ่งมั่น!", "น่าทึ่ง... นานแค่ไหนแล้วนะที่ไม่ได้สู้เต็มที่แบบนี้", "ดาบของฉันขอร่วมพิชิตศัตรูเคียงข้างเธอ"),
        ("sephiroth", "Sephiroth", "Silver Blade (Fan)", "fan_sephiroth", False, ["Sephiroth"], ["Non-FE Properties/Final Fantasy", "Non-FE Properties"], "นักดาบคาตานะยาวระดับตำนาน (Fan-Anim FF7) ท่าฟันสุดอลังการ", "จงแสดงพลังของเธอออกมาให้ฉันเห็น...", "...ไม่เลวเลยนี่", "น่าสนุกดี... ฉันจะร่วมเดินหมากเกมนี้ด้วย"),
        ("youli", "Youli", "Starlight Princess (Fan)", "fan_youli", False, ["Nino", "Fae"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "สาวน้อยเวทมนตร์ Fan-Animation ท่าไม้ตายแสงดาวสีชมพูสุดน่ารัก", "พลังแห่งดวงดาวจะไม่ยอมแพ้หรอกค่ะ!", "ว้า~ พลังเวทหมดซะแล้ว!", "เย้! มาผจญภัยด้วยกันนะ เดี๋ยวฉันเสกพลังให้เอง!"),
        ("tethys", "Tethys", "Enchanting Dancer", "fan_dancer", False, ["Tethys"], ["FE08 Mugs (Sacred Stones)"], "นักเต้นสาวแห่งคณะ Gerik ช่วยเสริมขวัญกำลังใจให้ทัพ", "มาดูจังหวะก้าวของฉันสิคะ~", "โอ๊ะ... สะดุดจังหวะซะได้", "มีนักเต้นคอยให้กำลังใจ ทีมของคุณจะคึกคักขึ้นเยอะเลยค่ะ!"),
        ("ryoma", "Ryoma", "High Prince (Fan)", "trueblade", False, ["Ryoma"], ["FE14 Mugs (Fates)"], "เจ้าชายซามูไรสายฟ้า ผู้เชี่ยวชาญท่า Astra 5 ดาบต่อเนื่อง", "สายฟ้า Raijinto จะพิพากษาเจ้าเอง!", "สมกับเป็นนักรบผู้กล้า... ฉันขอนับถือ", "เพื่อเกียรติยศของพวกเรา ฉันจะฟันฝ่าไปพร้อมกับเธอ!"),
        ("byleth", "Byleth", "Ashen Demon", "dread_fighter", False, ["Byleth"], ["FE16 Mugs (Three Houses + Three Hopes)"], "อาจารย์ทหารรับจ้างผู้ช่ำชองทั้งศาสตร์ดาบและเวทมนตร์", "ถึงเวลาทบทวนบทเรียนภาคปฏิบัติแล้ว", "บทเรียนนี้... ฉันเป็นฝ่ายแพ้สินะ", "การสอนและการเรียนรู้ควบคู่กันเสมอ ฉันจะร่วมทีมด้วย"),
        ("nuibaba", "Nuibaba", "Arcane Witch (Fan)", "fan_witch", False, ["Aversa", "Tharja"], ["FE13 Mugs (Awakening)"], "แม่มดจอมเวทมืดสายควบคุมมิติ (Fan-Anim)", "ฮิๆ ลองลิ้มรสเวทต้องห้ามของข้าดูสิ!", "เป็นไปไม่ได้... มนตราของข้าถูกทำลาย!", "น่าสนใจดีนี่... ข้าจะยอมช่วยเจ้าสักพักก็แล้วกัน"),
        ("selkie", "Selkie", "Playful Kitsune (Fan)", "kitsune", False, ["Azura", "Ninian"], ["FE14 Mugs (Fates)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "จิ้งจอกเก้าหางแสนซน ความเร็วสูงมากและหลบหลีกยอดเยี่ยม", "มาเล่นไล่จับกันเถอะ! จับให้ทันนะ!", "แง้ โดนจับตัวจนได้!", "สนุกจังเลย! ขอวิ่งเล่นในทีมของเธอด้วยนะ!"),

        # --- Archanea (7) ---
        ("marth", "Marth", "Hero-King of Altea", "lord_marth", False, ["Marth"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าชายแห่ง Altea ผู้เป็นตำนานต้นกำเนิดแห่ง Fire Emblem", "เพื่อปกป้องผู้บริสุทธิ์ ฉันจะชักดาบ Falchion เล่มนี้ขึ้นมา!", "ความพ่ายแพ้ไม่ใช่จุดจบ... ตราบใดที่ยังมีเพื่อนพ้อง", "พวกเรามาร่วมสร้างตำนานบทใหม่ไปด้วยกันนะ!"),
        ("caeda", "Caeda", "Winged Princess", "falcoknight", False, ["Caeda"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าหญิงแห่ง Talys ผู้ขี่เพกาซัสและเปี่ยมด้วยวาจาโน้มน้าวใจ", "คุณเชื่อในความรักและมิตรภาพไหมคะ?", "ทะยานขึ้นฟ้าไม่ไหวแล้ว... ขอถอยก่อนนะคะ", "ให้ฉันบินคุ้มกันเหนือทัพของคุณด้วยคนนะคะ!"),
        ("navarre", "Navarre", "Scarlet Sword", "swordmaster", False, ["Navarre"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "นักดาบพเนจรเจ้าของดาบคู่ผู้ไม่เคยหันคมดาบใส่ผู้หญิงและเด็ก", "...ดาบของฉันไม่มีวันลังเล", "...ฝีมือใช้ได้นี่", "...ถ้าค่าจ้างคุ้มพอ ฉันจะช่วยฟันศัตรูให้"),
        ("ogma", "Ogma", "Talys Mercenary", "hero", False, ["Ogma"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "หัวหน้าทหารรับจ้างผู้ซื่อสัตย์ แกร่งทั้งดาบและขวานในแนวหน้า", "ทหารรับจ้างไม่เคยถอยต่อหน้าศัตรู!", "อึก... ประมาทไม่ได้เลยแฮะ", "ดาบเล่มนี้พร้อมรับใช้คำสั่งของท่านแล้ว"),
        ("camus", "Camus", "Sable Knight", "paladin", False, ["Camus"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "อัศวินดำแห่ง Grust เจ้าของหอกศักดิ์สิทธิ์ Gradivus ผู้ยึดมั่นเกียรติยศ", "ผู้ใดขวางทาง Gradivus จงเตรียมรับแรงปะทะ!", "สมเป็นนักรบผู้คู่ควร... ข้าขอยอมรับ", "ในนามแห่งเกียรติยศ ข้าจะคุ้มครองกองทัพนี้เอง"),
        ("minerva", "Minerva", "Red Dragoon", "wyvern_lord", False, ["Minerva"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าหญิงอัศวินมังกรแดงแห่ง Macedon ผู้ถือขวาน Hauteclere", "จงประจักษ์แก่ความเกรียงไกรแห่งกองพลมังกรแดง!", "ปีกมังกรถูกสกัดจนได้... แต่ใจข้าไม่ยอมแพ้", "เพื่อความสงบสุขของแผ่นดิน เรามาสู้ร่วมกันเถอะ"),
        ("tiki", "Tiki", "Voice of the Divine", "manakete", False, ["Tiki"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าหญิงมังกรศักดิ์สิทธิ์ผู้ตื่นจากการหลับใหลนับพันปี", "อย่ามารบกวนเวลางีบของติ๊กินะ!", "ง่วงจัง... พลังมังกรหมดซะแล้ว", "อยู่กับทุกคนแล้วไม่เหงาเลย ให้ติ๊กิช่วยด้วยคนนะ!"),

        # --- Echoes (2) ---
        ("celica", "Celica", "Princess of Zofia", "lord_celica", False, ["Celica"], ["FE02, 15 Mugs (Gaiden, Echoes)"], "นักบวชสาวผู้สืบสายเลือดราชวงศ์ Zofia เชี่ยวชาญทั้งดาบและเวทมนตร์", "ขอพลังแห่ง Mila โปรดคุ้มครองพวกเราด้วยเถิด!", "พลังเวทยังไม่แกร่งพอสินะคะ...", "ฉันจะขอสู้เคียงข้างคุณ เพื่อนำความสงบกลับมาค่ะ"),
        ("berkut", "Berkut", "Proud Rigelian", "gold_knight", False, ["Berkut"], ["FE02, 15 Mugs (Gaiden, Echoes)"], "ขุนศึกอัศวินม้าผู้หยิ่งทระนงแห่งจักรวรรดิ Rigel", "คนอย่างเจ้าไม่มีทางเทียบศักดิ์ศรีของข้าได้หรอก!", "เป็นไปไม่ได้! ข้าจะต้องพ่ายแพ้แบบนี้เนี่ยนะ!?", "หึ... ยอมรับก็ได้ว่าเจ้ามีฝีมือ ลุยไปพร้อมกันเลย"),

        # --- Jugdral (8) ---
        ("sigurd", "Sigurd", "Crusader of Chalphy", "lord_sigurd", False, ["Sigurd"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "อัศวินศักดิ์สิทธิ์ผู้ถือดาบ Tyrfing ผู้นำทัพผู้กล้าแห่ง Grannvale", "เพื่อความยุติธรรม ข้าจะไม่ยอมก้มหัวให้ผู้ใด!", "ข้ายังปกป้องคนสำคัญไม่ได้พอสินะ...", "มาร่วมกันฝ่าฟันสมรภูมิข้างหน้าด้วยกันเถอะครับ"),
        ("seliph", "Seliph", "Heir of Light", "lord_seliph", False, ["Seliph"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "บุตรชายแห่ง Sigurd ผู้รวบรวมความหวังและปลดปล่อยแผ่นดิน Jugdral", "แสงแห่งวันใหม่จะไม่มีวันดับสูญ!", "ต้องลุกขึ้นใหม่... เพื่อสหายทุกคนที่เชื่อใจเรา", "พลังของผมขอฝากไว้กับกองทัพของคุณนะครับ"),
        ("ayra", "Ayra", "Princess of Isaach", "trueblade", False, ["Ayra"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "เจ้าหญิงนักดาบแห่ง Isaach ต้นตำรับวิชาดาบดาวตก 5 พริบตา (Astra)", "คมดาบ Astra จะตัดสินชะตาในพริบตาเดียว!", "ความเร็วยังเหนือกว่าข้า... นับถือจริง", "ถ้าไม่เกรงใจ ดาบของฉันจะฟันเปิดทางให้เอง"),
        ("lewyn", "Lewyn", "Wandering Bard", "archsage", False, ["Lewyn"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "กวีพเนจรผู้ครอบครองเวทสายลมต้องห้าม Forseti แห่ง Silesse", "สายลมแห่ง Forseti ไม่เคยรอใครหรอกนะ!", "โอ๊ะโอ... ลมดันพัดย้อนกลับมาโดนซะได้", "โลกนี้กว้างใหญ่ การเดินทางร่วมกับเธอน่าจะสนุกดีแฮะ"),
        ("arvis", "Arvis", "Emperor of Flame", "sage", False, ["Arvis"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "จอมเวทเพลิงผู้เคร่งขรึมแห่ง Velthomer เจ้าของเปลวเพลิง Valflame", "เปลวเพลิง Valflame จะเผาผลาญทุกความลังเล!", "คำนวณหมากนี้พลาดไปจริงๆ...", "หากวิสัยทัศน์ของเราตรงกัน ข้าจะร่วมมือกับเจ้า"),
        ("leif", "Leif", "Prince of Leonster", "lord_leif", False, ["Leif"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "เจ้าชายนักสู้ผู้ไม่ยอมจำนนต่อโชคชะตาแห่ง Thracia", "ไม่ว่าจะล้มสักกี่ครั้ง พวกเราก็จะยืนหยัดกลับมา!", "ยังอ่อนหัดเกินไป... ต้องฝึกหนักกว่านี้!", "ขอร่วมรบเคียงบ่าเคียงไหล่เพื่อทวงคืนความสงบครับ"),
        ("finn", "Finn", "Knight of Leonster", "paladin", False, ["Finn"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "อัศวินหอกกล้าในตำนานผู้พิทักษ์ Leif อย่างไม่สั่นคลอน", "หอกเล่มนี้สาบานว่าจะปกป้องเจ้านายจนลมหายใจสุดท้าย!", "ขออภัย... ข้าปกป้องแนวรบไว้ไม่อยู่", "ตราบใดที่ข้ายังมีแรง หอกของข้าจะเป็นโล่ให้ท่าน"),
        ("reinhardt", "Reinhardt", "Thunder's Fist", "mage_knight", False, ["Reinhardt"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "จอมเวทขี่ม้าแห่ง Friege เจ้าของคัมภีร์สายฟ้าคู่ Dire Thunder", "เวทมนตร์คือทุกสิ่ง! (Magic is everything!)", "เหนือฟ้ายังมีฟ้า... น่ายกย่องจริงๆ", "ให้สายฟ้าแห่ง Dire Thunder ช่วยเปิดทางให้ท่านนะครับ"),

        # --- Binding Blade (5) ---
        ("lilina", "Lilina", "Firebrand of Ostia", "sage", False, ["Lilina"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ธิดาแห่ง Hector จอมเวทเพลิงสาวที่มีพลังเวท Forblaze มหาศาล", "ไฟแห่งความกล้าหาญของฉันไม่มีวันมอดดับค่ะ!", "ว้าย... ควบคุมเปลวไฟไม่อยู่ซะแล้ว", "มาร่วมลุยด้วยกันนะคะ ฉันจะเสกเวทไฟช่วยเต็มที่เลย!"),
        ("rutger", "Rutger", "Lone Swordsman", "swordmaster", False, ["Rutger"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักดาบลูกครึ่งผู้เงียบขรึม โอกาส Critical สูงจนน่าสะพรึงกลัว", "...หลีกทางไป ถ้าไม่อยากโดนฟันขาดสะบั้น", "...ไม่เลวเลยนี่นา", "...หนี้บุญคุณต้องทดแทน ดาบฉันเป็นของเธอ"),
        ("zephiel", "Zephiel", "Monarch of Bern", "lord_zephiel", False, ["Zephiel"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "กษัตริย์นักรบผู้กวัดแกว่งดาบมหึมา Eckesachs ด้วยมือเดียว", "จงทดสอบพลังของตนเองต่อหน้าราชาแห่ง Bern!", "ข้าประเมินเจตจำนงของเจ้าต่ำไป...", "ในเมื่อเจ้าชนะใจข้าได้ ข้าก็จะร่วมรบให้ดู"),
        ("idunn", "Idunn", "Dark Priestess", "manakete", False, ["Idunn"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มังกรปีศาจผู้เริ่มเรียนรู้ความรู้สึกและแสงสว่างอีกครั้ง", "...คำสั่ง... คือทำลายทุกสิ่งที่ขวางทาง", "...รู้สึกอบอุ่น... นี่คือสิ่งที่เรียกว่าหัวใจหรือ", "...ฉันอยากเดินเคียงข้างเพื่อเข้าใจโลกใบนี้ให้มากขึ้น"),
        ("fae", "Fae", "Divine Dragonette", "manakete", False, ["Fae"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มังกรเทพน้อยแสนร่าเริงแห่ง Arcadia พร้อมพลังแปลงร่างอันทรงพลัง", "ระวังให้ดีนะ! ฟะจะแปลงเป็นมังกรตัวเบ้อเร่อเลย!", "แง้ เจ็บจังเลย ฟะขอพักก่อนนะ~", "เย้! ได้ออกไปผจญภัยกับทุกคนแล้ว!"),

        # --- Blazing Sword & Four Fangs (10) ---
        ("nino", "Nino", "Pious Mage", "sage", False, ["Nino"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "เด็กสาวผู้ร่ายเวทจากความจำและหัวใจ อัจฉริยะที่เติบโตเร็วสุดขีด", "ฉันอ่านหนังสือไม่ออกหรอก แต่ฉันจะพยายามเต็มที่ค่ะ!", "ฮือ... ท่องคาถาสับสนซะได้...", "ทุกคนใจดีจัง! ฉันจะตั้งใจเรียนรู้และช่วยทีมนะคะ!"),
        ("pent", "Pent", "Mage General", "archsage", False, ["Pent"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มหาจอมเวทแห่ง Etruria ผู้คุมทุกสมรภูมิด้วยความสงบนิ่ง", "เวทมนตร์ที่แท้จริงต้องการสติและปัญญาเสมอ", "นับเป็นศาสตร์การต่อสู้ที่น่าทึ่งมากครับ", "ให้ผมช่วยวิเคราะห์และสนับสนุนจากแนวหลังนะครับ"),
        ("louise", "Louise", "Lady of Reglay", "sniper", False, ["Louise"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "เลดี้นักแม่นธนูผู้สง่างาม คู่ใจของจอมเวท Pent", "ขออภัยด้วยนะคะ แต่ลูกธนูนี้จะไม่พลาดเป้าค่ะ", "อุ๊ย... มือสั่นไปนิดเดียวเองค่ะ", "การมีเพื่อนพ้องที่ไว้ใจได้ช่างวิเศษจริงๆ ค่ะ"),
        ("karel", "Karel", "Sword Demon", "trueblade", False, ["Karel"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ปีศาจดาบผู้แสวงหาผู้แข็งแกร่งจนกลายมาเป็นนักบุญดาบ", "ชักดาบออกมา... ให้เลือดของเจ้าร่ายรำ!", "คมดาบของเจ้างดงามมาก... ข้ายอมรับ", "เมื่อดาบสงบลง ข้าก็พร้อมชี้แนะทางให้เจ้า"),
        ("raven", "Raven", "Vengeful Mercenary", "hero", False, ["Raven"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อดีตขุนนางหนุ่มแห่ง Cornwell ผู้หันมาจับดาบและขวานอย่างดุดัน", "อย่ามัวเสียเวลา รีบจบศึกนี้กันเถอะ!", "ชิ... แค่บาดแผลเล็กน้อยเท่านั้น", "ตราบใดที่ยังมีเป้าหมาย พวกเราก็เดินหน้าต่อไป"),
        ("lloyd", "Lloyd", "White Wolf", "swordmaster", False, ["Lloyd"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "เขี้ยวขาวแห่ง Black Fang นักดาบผู้เปี่ยมคุณธรรมและความรวดเร็ว", "Black Fang ไม่เคยหันหลังให้ผู้กระทำผิด!", "สมเป็นนักสู้... น่าเสียดายที่เราเจอกันในฐานะศัตรู", "หากนี่คือหนทางที่ถูกต้อง ฉันขอร่วมเดินไปด้วย"),
        ("linus", "Linus", "Mad Dog", "hero", False, ["Linus"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "น้องชายแห่งสี่เขี้ยว Black Fang ผู้ถนัดทั้งดาบและขวานหนัก", "เข้ามาเลย! จะซัดให้ปลิวทั้งดาบทั้งขวาน!", "บ้าจริง... โดนสวนกลับเต็มๆ เลยแฮะ!", "เฮอะ! นับถือความใจเด็ดของแก เอาหลังฉันไปเลย!"),
        ("ursula", "Ursula", "Blue Crow", "mage_knight", False, ["Ursula"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "แม่ทัพหญิงผู้เยือกเย็นแห่ง Black Fang ใช้เวท Bolting สังหารระยะไกล", "ความสมบูรณ์แบบเท่านั้นที่ข้าปรารถนา... ตายซะเถอะ", "เป็นไปไม่ได้... ข้าประมาทจุดบอดนี้ไปได้ยังไง", "ดูเหมือนทีมของเจ้าจะมีศักยภาพน่าจับตามองดีนี่"),
        ("sonia", "Sonia", "Cruel Enchantress", "sage", False, ["Sonia"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักเวทหญิงผู้ทรงเสน่ห์และเจ้าเล่ห์แห่งองค์กร Black Fang", "พวกมนุษย์อ่อนแอก็ควรยอมจำนนต่อเวทมนตร์สิ~", "อึก... รังเกียจความพ่ายแพ้แบบนี้ที่สุด!", "ถ้าผลประโยชน์ตรงกัน ข้าจะช่วยใช้พลังเวทให้ก็ได้"),
        ("limstella", "Limstella", "Quintessence", "archsage", False, ["Limstella"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "จอมเวทสังเคราะห์ผู้สมบูรณ์แบบ ผู้ครอบครองพลังเวทระดับมหาศาล", "...คำสั่งถูกกำหนดไว้แล้ว จงมอบพลังชีวิตมาซะ", "...โครงสร้างพลังเวทกำลังพังทลาย...", "...หากเป็นคำสั่งของเธอ ข้าจะใช้พลังนี้เพื่อเธอ"),

        # --- Sacred Stones (6) ---
        ("marisa", "Marisa", "Crimson Flash", "swordmaster", False, ["Marisa"], ["FE08 Mugs (Sacred Stones)"], "นักดาบสาวหน้านิ่งจากคณะ Gerik ผู้มีท่วงท่าฟันดาบดุจสายฟ้า", "...ถ้ามองไม่ทัน ก็จบแค่นี้", "...ฝีมือดีนี่", "...ตกลง ฉันจะอยู่ช่วยคณะนี้ด้วย"),
        ("gerik", "Gerik", "Desert Tiger", "hero", False, ["Gerik"], ["FE08 Mugs (Sacred Stones)"], "หัวหน้าทหารรับจ้างแห่ง Jehanna ผู้ใจกว้างและมากประสบการณ์", "พยัคฆ์ทะเลทรายไม่เคยทิ้งลูกทีมไว้ข้างหลัง!", "แฮ่ก... อายุมากแล้วจริงๆ สินะเนี่ย", "ร่วมงานกับเธอก็เข้าท่าดีนะ มาตั้งค่ายด้วยกันเถอะ!"),
        ("larachel", "L'Arachel", "Princess of Rausten", "mage_knight", False, ["L'Arachel"], ["FE08 Mugs (Sacred Stones)"], "เจ้าหญิงผู้พิทักษ์ความยุติธรรมแห่ง Rausten ผู้พกความมั่นใจเกินร้อย", "ในนามแห่งแสงศักดิ์สิทธิ์ ข้า L'Arachel มาปราบอธรรมแล้ว!", "โอ๊ะ! นี่มันการถอยทางยุทธวิธีเท่านั้นนะค๊า!", "จงภูมิใจเถิด ที่ได้วีรสตรีอย่างฉันร่วมขบวนทัพ!"),
        ("lyon", "Lyon", "Demon Prince", "necromancer", False, ["Lyon"], ["FE08 Mugs (Sacred Stones)"], "เจ้าชายนักปราชญ์แห่ง Grado ผู้ศึกษาศิลาศักดิ์สิทธิ์เพื่อช่วยผู้คน", "ถ้าเพื่อปกป้องอนาคต ต่อให้ต้องใช้ศาสตร์มืดฉันก็จะทำ!", "เอริก้า... เอฟราอิม... ฉันทำพลาดไปแล้ว...", "คราวนี้ฉันจะใช้พลังเพื่อช่วยเหลือทุกคนอย่างแท้จริง"),
        ("valter", "Valter", "Moonstone", "wyvern_lord", False, ["Valter"], ["FE08 Mugs (Sacred Stones)"], "แม่ทัพมังกรกระหายเลือดผู้ครอบครองหอกต้องคำสาปแห่ง Grado", "ฮ่าๆๆ! จงวิ่งหนีอย่างสิ้นหวังต่อหน้าหอกของข้า!", "น่าประทับใจ... ทำเอาเลือดข้าพลุ่งพล่านเลยทีเดียว!", "เหยื่อในทีมของเจ้าน่าสนใจดีนี่ ข้าขอตามไปล่าด้วย"),
        ("caellach", "Caellach", "Tiger Eye", "warrior", False, ["Caellach"], ["FE08 Mugs (Sacred Stones)"], "ทหารรับจ้างผู้ทะเยอทะยานแห่ง Grado ฝันจะเป็นราชาแห่งทะเลทราย", "ทางสู่บัลลังก์ต้องปูด้วยชัยชนะเท่านั้นโว้ย!", "เฮอะ... ความฝันจบลงแค่นี้เองเหรอวะ...", "ถ้าร่วมมือกับแกแล้วรุ่ง ฉันก็พร้อมเหวี่ยงขวานให้เต็มที่!"),

        # --- Tellius (8) ---
        ("black_knight", "Black Knight", "General of Daein", "baron", False, ["Black Knight"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "อัศวินเกราะดำในตำนาน ผู้ครอบครองดาบศักดิ์สิทธิ์ Alondite", "จงชักดาบขึ้น... เพื่อพิสูจน์ว่าเจ้าคู่ควรกับครูของเจ้า!", "...วิชาดาบนั้น ช่างน่าทึ่งจริงๆ", "ในเมื่อเจ้ายืนหยัดอยู่ตรงหน้าข้าได้ ข้าก็จะคุ้มครองเจ้า"),
        ("zelgius", "Zelgius", "Commander of Begnion", "general", False, ["Zelgius"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "แม่ทัพผู้สุขุมเยือกเย็นแห่ง Begnion เจ้าของยุทธวิธีไร้พ่าย", "ไม่มีความประมาทในสนามรบ จงทุ่มสุดกำลัง!", "การตัดสินใจที่เฉียบขาด... ข้ายอมรับความพ่ายแพ้", "วินัยและเกียรติยศของทัพท่านน่าชื่นชม ขอข้าเข้าร่วมด้วย"),
        ("soren", "Soren", "Astute Tactician", "archsage", False, ["Soren"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "เสนาธิการเวทอัจฉริยะประจำกอง Greil Mercenaries วางแผนเฉียบคมทุกก้าว", "โอกาสชนะของศัตรูเท่ากับศูนย์ตามการคำนวณ", "...ดูเหมือนจะมีตัวแปรที่ฉันคาดไม่ถึงอยู่ด้วยแฮะ", "หากแผนของฉันช่วยลดความสูญเสียได้ ฉันก็จะร่วมคิดให้"),
        ("titania", "Titania", "Deputy Commander", "paladin", False, ["Titania"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "รองหัวหน้าหญิงแห่ง Greil Mercenaries ผู้คอยดูแลทั้งแนวหน้าและสมาชิก", "อย่าคิดว่าฉันจะออมมือให้เพียงเพราะเป็นรุ่นน้องนะคะ!", "เก่งขึ้นมากเลยนะ... น่าภูมิใจจริงๆ ค่ะ", "ให้ฉันช่วยจัดการฝึกซ้อมและนำทัพแนวหน้าให้นะคะ!"),
        ("haar", "Haar", "Napping Wyvern", "wyvern_lord", False, ["Haar"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "อัศวินมังกรจอมง่วงผู้แข็งแกร่งที่สุดคนหนึ่งในทวีป Tellius", "หาวว... รีบสู้รีบจบเถอะ ฉันจะได้กลับไปงีบต่อ", "ตาสว่างเลยแฮะ... รุนแรงใช้ได้นี่นา", "เอาเถอะ ทำตามเธอไปสักพักก็น่าจะสงบดีเหมือนกัน"),
        ("tibarn", "Tibarn", "Hawk King", "wyvern_lord", False, ["Tibarn"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ราชันเหยี่ยวแห่ง Phoenicis จ้าวเวหาผู้ดุดันและเปี่ยมเสน่ห์", "บนท้องฟ้านี้ไม่มีใครหนีพ้นกรงเล็บของข้าได้หรอก!", "ฮ่าๆ! ซัดได้สะใจดีนี่หว่า นับถือเลย!", "ร่วมบินเคียงข้างไปกับราชาแห่งท้องฟ้าอย่างข้าสิ!"),
        ("naesala", "Naesala", "Raven King", "assassin", False, ["Naesala"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ราชันอีกาแห่ง Kilvas เจ้าเล่ห์ รวดเร็ว และซ่อนเขี้ยวเล็บไว้เสมอ", "หึๆ อย่าหวังว่าจะจับเงาของอีกาดำตัวนี้ได้ทันนะ", "เชอะ... ขาดทุนย่อยยับเลยแฮะงานนี้", "ถ้าข้อเสนอดีพอ ข้าก็พร้อมช่วยลอบโจมตีให้เสมอ"),
        ("elincia", "Elincia", "Queen of Crimea", "falcoknight", False, ["Elincia"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ราชินีผู้เมตตาแห่ง Crimea ผู้กวัดแกว่งดาบ Amiti จากบนหลังเพกาซัส", "เพื่อประชาชนแห่ง Crimea ฉันจะไม่ยอมหนีอีกต่อไป!", "ขออภัยประชาชนทุกคนด้วยค่ะ... ฉันยังอ่อนแอเกินไป", "ขอใช้ปีกและดาบเล่มนี้ปกป้องความหวังร่วมกับทุกคนนะคะ"),

        # --- Awakening (6) ---
        ("lucina", "Lucina", "Future Witness", "lord_lucina", False, ["Lucina"], ["FE13 Mugs (Awakening)"], "นักรบสาวผู้เดินทางข้ามกาลเวลาเพื่อเปลี่ยนแปลงชะตากรรมที่พังทลาย", "ฉันขอท้าทายชะตากรรม (I challenge my fate!)", "พ่อคะ... ดูเหมือนฉันจะยังต้องฝึกอีกมาก...", "เพื่ออนาคตที่สดใส พวกเรามาต่อสู้ไปด้วยกันเถอะค่ะ!"),
        ("robin", "Robin", "Grandmaster Tactician", "mage_knight", False, ["Robin"], ["FE13 Mugs (Awakening)", "Spriting Community OC's (Grouped by Artist)"], "กุนซือแห่ง Shepherds ผู้ใช้ทั้งเวทและยุทธศาสตร์พลิกสถานการณ์", "เวลาพลิกเกมมาถึงแล้ว! (Time to tip the scales!)", "กลยุทธ์ถูกอ่านออกจนได้... น่าทึ่งจริงๆ!", "แผนการรบของเธอเข้าท่ามาก มาร่วมวางหมากด้วยกันนะ!"),
        ("tharja", "Tharja", "Dark Stalker", "druid", False, ["Tharja"], ["FE13 Mugs (Awakening)"], "จอมเวทมืดแห่ง Plegia ผู้ลึกลับ เย็นชา แต่ร่ายคำสาปได้รุนแรง", "ฮิๆ... อยากโดนคำสาปแบบไหนดีล่ะ?", "อึก... คำสาปสะท้อนกลับมาซะได้...", "...แค่จะตามมาสังเกตการณ์หรอกนะ ไม่ได้อยากช่วยสักหน่อย"),
        ("cordelia", "Cordelia", "Knight Paragon", "falcoknight", False, ["Cordelia"], ["FE13 Mugs (Awakening)"], "อัศวินเพกาซัสอัจฉริยะที่ทำทุกอย่างได้อย่างสมบูรณ์แบบ", "ไม่มีภารกิจใดที่อัศวินเพกาซัสทำไม่ได้ค่ะ!", "ผิดพลาดซะได้... น่าอายจังเลยค่ะ!", "ฉันจะคอยฝึกซ้อมและบินคุ้มกันให้ทัพนี้สมบูรณ์แบบที่สุด!"),
        ("lonqu", "Lon'qu", "Gynophobic Blade", "swordmaster", False, ["Lon'qu"], ["FE13 Mugs (Awakening)"], "ยอดนักดาบแห่ง Regna Ferox ผู้ว่องไวดุจสายลมและพูดน้อยต่อยหนัก", "เตรียมรับมือ... อย่าเข้ามาใกล้เกินระยะดาบล่ะ", "เร็วมาก... สมเป็นคู่ประลองที่แท้จริง", "ในเมื่อเลือกจะสู้แล้ว ดาบฉันจะไม่ทำให้ผิดหวัง"),
        ("owain", "Owain", "Sword Hand Hero", "trueblade", False, ["Owain"], ["FE13 Mugs (Awakening)"], "นักรบผู้ตั้งชื่อท่าไม้ตายสุดเบียว แต่วิชาดาบกลับทรงพลังอย่างเหลือเชื่อ", "จงหวาดหวั่นต่อพลังที่ผนึกอยู่ในมือดาบของข้าซะ!!", "อ๊ากก! ผนึกความมืดมันกำเริบ... ขอถอยก่อนนะ!", "พันธะแห่งตำนานเรียกหาเรา! มาลุยไปด้วยกันเถอะสหาย!"),

        # --- Fates (4) ---
        ("corrin", "Corrin", "Dragonblood Heir", "dread_fighter", False, ["Corrin"], ["FE14 Mugs (Fates)"], "ทายาทสายเลือดมังกรผู้ถือดาบ Yato สามารถรุกด้วยทั้งศาสตร์ดาบและเวท", "ทางเลือกนี้ฉันเป็นคนตัดสินใจเอง! เข้ามาเลย!", "ฉันต้องเชื่อมความเข้าใจระหว่างทุกคนให้ได้...", "ไม่ว่าเส้นทางไหน พวกเราจะต้องก้าวผ่านไปด้วยกัน!"),
        ("azura", "Azura", "Lady of the Lake", "fan_dancer", False, ["Azura"], ["FE14 Mugs (Fates)"], "สตรีลึกลับผู้ขับขานบทเพลง Lost in Thoughts All Alone ชำระล้างจิตใจ", "จงหลับตาแล้วฟังท่วงทำนองแห่งสายน้ำ... (You are the ocean's gray waves)", "เสียงเพลงขาดห้วงไปซะแล้ว...", "ให้บทเพลงของฉันคอยปลอบประโลมและเสริมพลังให้ทัพนะคะ"),
        ("takumi", "Takumi", "Prince of Hoshido", "sniper", False, ["Takumi"], ["FE14 Mugs (Fates)"], "เจ้าชายนักธนูแห่ง Hoshido ผู้ถือครองคันธนูศักดิ์สิทธิ์ Fujin Yumi", "อย่ามาดูถูกฝีมือธนูแห่ง Hoshido นะ!", "โธ่เอ๊ย! ทำไมยิงไม่โดนเลยฟะ!", "ถ้ายอมรับว่าฉันเก่งล่ะก็ ฉันจะช่วยยิงคุ้มกันให้ก็ได้!"),
        ("hinoka", "Hinoka", "Crimson Sky Princess", "falcoknight", False, ["Hinoka"], ["FE14 Mugs (Fates)"], "เจ้าหญิงคนโตแห่ง Hoshido ผู้บินทะยานด้วยเพกาซัสอย่างห้าวหาญ", "ในฐานะพี่สาว ฉันจะพุ่งทะลวงเปิดทางให้ทุกคนเอง!", "บ้าจริง... โดนสอยร่วงจากฟ้าซะได้!", "ฝากหลังไว้กับฉันได้เลย ฉันไม่ทิ้งพวกพ้องแน่นอน!"),

        # --- Three Houses (4) ---
        ("dimitri", "Dimitri", "Tempest King", "sentinel", False, ["Dimitri"], ["FE16 Mugs (Three Houses + Three Hopes)"], "เจ้าชายแห่ง Faerghus ผู้มีพละกำลังมหาศาลและหอก Areadbhar", "จงแสดงพลังที่แท้จริงของเจ้าออกมาในศึกนี้!", "ยังมีหนทางที่ข้ายังมองไม่เห็นอยู่อีกหรือ...", "หอกเล่มนี้จะอยู่เคียงข้างความยุติธรรมและทัพของเธอเสมอ"),
        ("claude", "Claude", "Scheming Tactician", "ranger", False, ["Claude"], ["FE16 Mugs (Three Houses + Three Hopes)", "FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "ผู้นำบ้าน Golden Deer นักวางแผนเจ้าเล่ห์ผู้แม่นยำทั้งธนูและกลยุทธ์", "เอาล่ะ! มาวัดไหวพริบกับกลเม็ดของฉันหน่อยไหม?", "ว้าว แผนแตกซะสนิทเลยแฮะ ยอมแพ้เลย!", "คู่หู! มาเปลี่ยนความยุ่งเหยิงให้เป็นชัยชนะกันเถอะ!"),
        ("felix", "Felix", "Shield of Faerghus", "trueblade", False, ["Felix"], ["FE16 Mugs (Three Houses + Three Hopes)"], "ยอดนักดาบปากร้ายแต่ใจซื่อตรง แห่งอาณาจักร Faerghus", "ถ้ามัวแต่พูดมาก็คงชนะไม่ได้หรอก ชักดาบมาซะ!", "...คมดาบเจ้าหนักเอาเรื่องนี่", "...ฉันร่วมทีมเพราะอยากประลองกับคู่ต่อสู้เก่งๆ เท่านั้นแหละ"),
        ("lysithea", "Lysithea", "Prodigy of Ordelia", "druid", False, ["Lysithea"], ["FE16 Mugs (Three Houses + Three Hopes)"], "อัจฉริยะจอมเวทมืดวัยเยาว์ผู้เปี่ยมพลังทำลายล้างสูงสุด (Dark Spikes T)", "อย่ามองฉันเป็นเด็กเชียว! รับเวท Dark Spikes ไปซะ!", "แฮ่ก... ใช้พลังเกินขีดจำกัดอีกแล้ว...", "ฉันไม่ยอมแพ้ต่อเวลาที่เหลืออยู่หรอก มาลุยด้วยกันนะ!"),

        # --- Engage & Iconic Crossovers (4) ---
        ("alear", "Alear", "Divine Dragon", "dread_fighter", False, ["Alear"], ["FE17 Mugs (Engage)"], "มังกรศักดิ์สิทธิ์ผู้ปลุกพลัง Emblem Rings ทั้ง 12 วงแห่ง Elyos", "Engage! เหล่าวีรบุรุษเอ๋ย จงประทานพลังแก่พวกเราด้วยเถิด!", "พลังเชื่อมประสานยังไม่สมบูรณ์พอสินะ...", "สายสัมพันธ์ของพวกเราจะนำชัยชนะมาให้อย่างแน่นอน!"),
        ("cloud", "Cloud", "SOLDIER First Class", "vanguard", False, ["Cloud"], ["Non-FE Properties/Final Fantasy", "Non-FE Properties"], "ทหารรับจ้างเจ้าของดาบใหญ่ Buster Sword (Fan-Crossover FF7)", "ไม่สนหรอกว่าศัตรูจะเป็นใคร... รีบจบงานกันเถอะ", "...ประมาทไปหน่อยแฮะ", "...ถ้างั้นก็เดินหน้าลุยไปด้วยกันจนสุดทางเลย"),
        ("vergil", "Vergil", "Alpha & Omega", "trueblade", False, ["Vergil"], ["Non-FE Properties/Devil May Cry", "Non-FE Properties"], "จอมดาบ Yamato ผู้แสวงหาพลังไร้ขีดจำกัด (Fan-Crossover DMC)", "จงแสดงความตั้งใจของเจ้าออกมา... (Show me your motivation!)", "...น่าสนใจ สมเป็นนักสู้ที่คู่ควร", "...ในเมื่อเจ้ามีพลังมากพอ ข้าก็จะร่วมทดสอบเส้นทางนี้ด้วย"),
        ("dante", "Dante", "Devil Hunter", "hero", False, ["Dante"], ["Non-FE Properties/Devil May Cry", "Non-FE Properties"], "นักล่าปีศาจสุดเท่ผู้เปลี่ยนสมรภูมิให้เป็นโชว์แอ็กชันสุดเร้าใจ (DMC)", "ปาร์ตี้เริ่มขึ้นแล้ว! เข้ามาเลยพวก! (Let's rock, baby!)", "โอ๊ย... สงสัยกินพิซซ่าน้อยไปหน่อยแฮะ!", "งานแบบนี้กำลังสนุกเลย! ขอนับฉันเข้าปาร์ตี้ด้วยคนสิ!"),
    ]

    heroes_list = []
    for hid, hname, htitle, cid, is_starter, p_pats, p_dirs, bio, q_intro, q_defeat, q_recruit in HERO_SPECS:
        if cid not in classes_dict:
            continue
        port = compile_portrait(f"hero_{hid}", p_pats, p_dirs)
        heroes_list.append({
            "id": hid,
            "name": hname,
            "title": htitle,
            "classId": cid,
            "isStarter": is_starter,
            "portrait": port or "",
            "bio": bio,
            "quotes": {
                "intro": q_intro,
                "defeat": q_defeat,
                "recruit": q_recruit,
            },
        })

    # Anna Shopkeeper portrait
    anna_port = compile_portrait("anna_shop", ["Anna (Enhanced Shopkeeper)", "Anna (Awakening, merchant)", "Anna"], ["Cameo Characters (Anna and Jake)"])

    # 3. Enemies & Epic Dragons/Bosses
    ENEMY_SPECS = [
        ("revenant", "Revenant", "enemy_revenant", False, ["Bandit", "Bone"], "กรรรซ์...", "อ๊ากก..."),
        ("entombed", "Entombed", "enemy_entombed", False, ["Bandit"], "ความหิวกระหาย...", "สลายไป..."),
        ("bonewalker", "Bonewalker", "enemy_bonewalker", False, ["Bandit"], "คมดาบแห่งกระดูก...", "แตกร้าว..."),
        ("wight", "Wight", "enemy_wight", False, ["Bandit"], "ไม่มีวันหลุดพ้น...", "สงบลงแล้ว..."),
        ("bael", "Bael", "enemy_bael", False, ["Bandit"], "ชี่ว์—!", "ฟ่อ..."),
        ("elder_bael", "Elder Bael", "enemy_elder_bael", False, ["Bandit"], "พิษร้ายพร้อมขย้ำ!", "อ๊าก..."),
        ("gargoyle", "Gargoyle", "enemy_gargoyle", False, ["Soldier"], "หอกศิลา!", "พังทลาย..."),
        ("deathgoyle", "Deathgoyle", "enemy_deathgoyle", False, ["Soldier"], "ปีกแห่งความตาย!", "ร่วงหล่น..."),
        ("cyclops", "Cyclops", "enemy_cyclops", False, ["Bandit (Version 10)", "Bandit"], "บดขยี้ให้แหลก!", "โอยย..."),
        ("gorgon", "Gorgon", "enemy_gorgon", False, ["Bandit"], "จ้องตาข้าสิ...", "เป็นไปไม่ได้..."),
        ("maelduin", "Maelduin", "enemy_maelduin", False, ["Bandit"], "เสียงกีบเท้ามรณะ!", "ล้มลง..."),
        ("brigand", "Mountain Brigand", "enemy_brigand", False, ["Bandit (Sideburns)", "Bandit"], "ส่งทองมาให้หมด!", "หนอยแน่..."),
        ("fire_dragon", "Ancient Fire Dragon", "boss_fire_dragon", True, ["Duma", "Anankos"], "เปลวเพลิงบรรพกาลจะเผาผลาญทุกสรรพสิ่ง!", "ก๊าซซซ! พลังของมนุษย์ช่างน่ากลัว..."),
        ("ice_dragon", "Nifl Ice Dragon", "boss_ice_dragon", True, ["Duma", "Anankos"], "จงกลายเป็นน้ำแข็งชั่วนิรันดร์!", "ผลึกน้ำแข็ง... แตกสลาย..."),
        ("idunn", "Dark Dragon Idunn", "boss_idunn", True, ["Duma", "Anankos"], "ความว่างเปล่าจะกลืนกินแสงสว่าง...", "ในที่สุด... ฉันก็ได้พักเสียที..."),
        ("demon_king", "Demon King Fomortiis", "boss_demon_king", True, ["Duma", "Anankos"], "ข้าคือจอมมาร Fomortiis! จงคุกเข่าต่อหน้าความมืด!", "ม-ไม่จริง! ผนึกกำลังสลายข้าอีกครั้งงั้นรึ!"),
        ("duma", "Fell God Duma", "boss_duma", True, ["Duma"], "มีเพียงผู้แข็งแกร่งเท่านั้นที่คู่ควร!", "พลังและปัญญาของเจ้า... เหนือกว่าข้า..."),
    ]

    enemies_list = []
    generic_port = compile_portrait("enemy_generic", ["Bandit (Sideburns)", "Bandit (Version 1)"], ["Generic Characters (Villagers, Goons, and Loons)"])
    boss_port = compile_portrait("boss_dragon", ["Duma (Part 1)", "Duma"], ["FE02, 15 Mugs (Gaiden, Echoes)"])
    for eid, ename, cid, is_epic, p_pats, q_intro, q_defeat in ENEMY_SPECS:
        if cid not in classes_dict:
            continue
        p = boss_port if is_epic else generic_port
        enemies_list.append({
            "id": eid,
            "name": ename,
            "classId": cid,
            "isEpicBoss": is_epic,
            "portrait": p or "",
            "quotes": {"intro": q_intro, "defeat": q_defeat},
        })

    # 4. Items & Weapons (E -> S Rank + Consumables + Seals + Boosters + Hammerne)
    ITEM_SPECS = [
        # Swords
        ("slim_sword", "Slim Sword", "weapon", "sword", "E", 3, 100, 5, 30, 480, ["Swords - Base"], ["Slim Sword"]),
        ("iron_sword", "Iron Sword", "weapon", "sword", "E", 5, 90, 0, 46, 460, ["Swords - Base"], ["Iron Sword1.png", "Iron Sword"]),
        ("steel_sword", "Steel Sword", "weapon", "sword", "D", 8, 75, 0, 30, 600, ["Swords - Base"], ["Steel Sword1.png", "Steel Sword"]),
        ("zanbato", "Zanbato", "weapon", "sword", "D", 6, 85, 0, 18, 1260, ["Swords - Base"], ["Zanbato"]),
        ("armorslayer", "Armorslayer", "weapon", "sword", "D", 8, 80, 0, 18, 1260, ["Swords - Base"], ["Armorslayer"]),
        ("wyrmslayer", "Wyrmslayer", "weapon", "sword", "C", 8, 75, 0, 20, 1400, ["Swords - Base"], ["Wyrmslayer"]),
        ("lancereaver", "Lancereaver", "weapon", "sword", "C", 9, 75, 5, 15, 1800, ["Swords - Base"], ["Lancereaver"]),
        ("killing_edge", "Killing Edge", "weapon", "sword", "C", 9, 75, 30, 20, 1300, ["Swords - Base"], ["Killing Edge"]),
        ("rapier", "Rapier", "weapon", "sword", "E", 7, 95, 10, 40, 1200, ["Swords - Base"], ["Rapier"]),
        ("runesword", "Runesword", "weapon", "sword", "B", 12, 65, 0, 15, 3300, ["Swords - Base"], ["Runesword"]),
        ("brave_sword", "Brave Sword", "weapon", "sword", "B", 9, 75, 0, 30, 3000, ["Swords - Base"], ["Brave Sword"]),
        ("silver_sword", "Silver Sword", "weapon", "sword", "A", 13, 80, 0, 20, 1500, ["Swords - Base"], ["Silver Sword1.png", "Silver Sword"]),
        ("audhulma", "Audhulma", "weapon", "sword", "S", 18, 85, 10, 30, 6500, ["Swords - Base"], ["Caladbolg", "Omega Saber", "Silver Sword"]),
        # Lances
        ("slim_lance", "Slim Lance", "weapon", "lance", "E", 4, 85, 5, 30, 450, ["Lances - Base"], ["Slim Lance"]),
        ("iron_lance", "Iron Lance", "weapon", "lance", "E", 7, 80, 0, 45, 360, ["Lances - Base"], ["Iron Lance1.png", "Iron Lance"]),
        ("javelin", "Javelin", "weapon", "lance", "E", 6, 65, 0, 20, 400, ["Lances - Base"], ["Javelin.png"]),
        ("steel_lance", "Steel Lance", "weapon", "lance", "D", 10, 70, 0, 30, 480, ["Lances - Base"], ["Steel Lance1.png", "Steel Lance"]),
        ("short_spear", "Short Spear", "weapon", "lance", "C", 9, 70, 0, 18, 900, ["Lances - Base"], ["Short Spear"]),
        ("heavy_spear", "Heavy Spear", "weapon", "lance", "D", 9, 70, 0, 16, 1200, ["Lances - Base"], ["Heavy Spear"]),
        ("horseslayer", "Horseslayer", "weapon", "lance", "D", 7, 70, 0, 16, 1040, ["Lances - Base"], ["Horseslayer"]),
        ("axereaver", "Axereaver", "weapon", "lance", "C", 10, 70, 5, 15, 1950, ["Lances - Base"], ["Axereaver"]),
        ("killer_lance", "Killer Lance", "weapon", "lance", "C", 10, 70, 30, 20, 1200, ["Lances - Base"], ["Killer Lance"]),
        ("brave_lance", "Brave Lance", "weapon", "lance", "B", 10, 70, 0, 30, 3200, ["Lances - Base"], ["Brave Lance"]),
        ("silver_lance", "Silver Lance", "weapon", "lance", "A", 14, 75, 0, 20, 1200, ["Lances - Base"], ["Silver Lance1.png", "Silver Lance"]),
        ("vidofnir", "Vidofnir", "weapon", "lance", "S", 19, 85, 10, 30, 6500, ["Lances - Base"], ["Imperial Greatlance", "Silver Lance"]),
        # Axes
        ("iron_axe", "Iron Axe", "weapon", "axe", "E", 8, 75, 0, 45, 270, ["Axes - Base"], ["Iron Axe1.png", "Iron Axe"]),
        ("hand_axe", "Hand Axe", "weapon", "axe", "E", 7, 60, 0, 20, 300, ["Axes - Base"], ["Hand Axe"]),
        ("steel_axe", "Steel Axe", "weapon", "axe", "D", 11, 65, 0, 30, 360, ["Axes - Base"], ["Steel Axe1.png", "Steel Axe"]),
        ("hammer", "Hammer", "weapon", "axe", "D", 10, 55, 0, 20, 800, ["Axes - Base", "Axes - Hammers"], ["Hammer"]),
        ("halberd", "Halberd", "weapon", "axe", "D", 10, 60, 0, 18, 810, ["Axes - Base"], ["Halberd"]),
        ("swordreaver", "Swordreaver", "weapon", "axe", "C", 11, 65, 5, 15, 2100, ["Axes - Base"], ["Swordreaver"]),
        ("killer_axe", "Killer Axe", "weapon", "axe", "C", 11, 65, 30, 20, 1000, ["Axes - Base"], ["Killer Axe"]),
        ("devil_axe", "Devil Axe", "weapon", "axe", "E", 18, 55, 0, 20, 900, ["Axes - Base"], ["Devil Axe"]),
        ("brave_axe", "Brave Axe", "weapon", "axe", "B", 10, 65, 0, 30, 2800, ["Axes - Base"], ["Brave Axe"]),
        ("tomahawk", "Tomahawk", "weapon", "axe", "A", 13, 65, 0, 15, 3000, ["Axes - Base"], ["Tomahawk"]),
        ("silver_axe", "Silver Axe", "weapon", "axe", "A", 15, 70, 0, 20, 1000, ["Axes - Base"], ["Silver Axe1.png", "Silver Axe"]),
        ("garm", "Garm", "weapon", "axe", "S", 20, 80, 10, 30, 6500, ["Axes - Base"], ["Basilikos", "Silver Axe"]),
        # Bows
        ("iron_bow", "Iron Bow", "weapon", "bow", "E", 6, 85, 0, 45, 540, ["Bows - Base"], ["Iron Bow1.png", "Iron Bow"]),
        ("short_bow", "Short Bow", "weapon", "bow", "D", 5, 85, 10, 22, 1760, ["Bows - Base"], ["Short Bow"]),
        ("steel_bow", "Steel Bow", "weapon", "bow", "D", 9, 70, 0, 30, 720, ["Bows - Base"], ["Steel Bow1.png", "Steel Bow"]),
        ("longbow", "Longbow", "weapon", "bow", "D", 5, 65, 0, 20, 2000, ["Bows - Base"], ["Longbow"]),
        ("killer_bow", "Killer Bow", "weapon", "bow", "C", 9, 75, 30, 20, 1400, ["Bows - Base"], ["Killer Bow"]),
        ("devil_bow", "Devil Bow", "weapon", "bow", "E", 16, 65, 0, 20, 1100, ["Bows - Base"], ["Devil Bow"]),
        ("brave_bow", "Brave Bow", "weapon", "bow", "B", 10, 70, 0, 30, 3200, ["Bows - Base"], ["Brave Bow"]),
        ("silver_bow", "Silver Bow", "weapon", "bow", "A", 13, 75, 0, 20, 1600, ["Bows - Base"], ["Silver Bow1.png", "Silver Bow"]),
        ("nidhogg", "Nidhogg", "weapon", "bow", "S", 18, 85, 10, 30, 6500, ["Bows - Base"], ["Greatbow", "Silver Bow"]),
        # Anima Magic
        ("fire", "Fire", "weapon", "anima", "E", 5, 90, 0, 40, 560, ["Magic - Anima"], ["Fire.png", "Fire"]),
        ("thunder", "Thunder", "weapon", "anima", "D", 8, 80, 5, 35, 700, ["Magic - Anima"], ["Thunder.png", "Thunder"]),
        ("elfire", "Elfire", "weapon", "anima", "C", 10, 85, 0, 30, 1200, ["Magic - Anima"], ["Elfire.png", "Elfire"]),
        ("aircalibur", "Aircalibur", "weapon", "anima", "B", 8, 85, 0, 20, 1400, ["Magic - Anima"], ["Aircalibur.png"]),
        ("bolting", "Bolting", "weapon", "anima", "B", 12, 60, 0, 5, 2500, ["Magic - Anima"], ["Bolting.png"]),
        ("fimbulvetr", "Fimbulvetr", "weapon", "anima", "A", 13, 80, 0, 20, 2000, ["Magic - Anima"], ["Fimbulvetr.png", "Fimbulvetr"]),
        ("forblaze", "Forblaze", "weapon", "anima", "S", 14, 85, 5, 20, 5500, ["Magic - Anima"], ["Forblaze.png"]),
        ("excalibur", "Excalibur", "weapon", "anima", "S", 18, 90, 10, 30, 6500, ["Magic - Anima"], ["Excalibur.png", "Forblaze"]),
        # Light Magic
        ("lightning", "Lightning", "weapon", "light", "E", 4, 95, 5, 35, 630, ["Magic - Light"], ["Lightning.png", "Lightning"]),
        ("shine", "Shine", "weapon", "light", "D", 6, 90, 8, 30, 900, ["Magic - Light"], ["Shine.png", "Shine"]),
        ("divine", "Divine", "weapon", "light", "C", 8, 85, 10, 25, 1300, ["Magic - Light"], ["Divine.png", "Divine"]),
        ("purge", "Purge", "weapon", "light", "B", 10, 75, 5, 5, 3000, ["Magic - Light"], ["Purge.png"]),
        ("aura", "Aura", "weapon", "light", "A", 12, 85, 15, 20, 2400, ["Magic - Light"], ["Aura.png", "Aura"]),
        ("luce", "Luce", "weapon", "light", "S", 16, 95, 25, 25, 5800, ["Magic - Light"], ["Luce.png"]),
        ("ivaldi", "Ivaldi", "weapon", "light", "S", 17, 90, 10, 30, 6500, ["Magic - Light"], ["Ivaldi.png", "Luce"]),
        # Dark Magic
        ("flux", "Flux", "weapon", "dark", "E", 7, 80, 0, 45, 900, ["Magic - Dark"], ["Flux.png", "Flux"]),
        ("luna_tome", "Luna", "weapon", "dark", "C", 10, 55, 20, 30, 2100, ["Magic - Dark"], ["Luna.png", "Luna"]),
        ("nosferatu", "Nosferatu", "weapon", "dark", "C", 10, 70, 0, 20, 2200, ["Magic - Dark"], ["Nosferatu.png", "Nosferatu"]),
        ("eclipse", "Eclipse", "weapon", "dark", "B", 15, 45, 0, 5, 4000, ["Magic - Dark"], ["Eclipse.png"]),
        ("fenrir", "Fenrir", "weapon", "dark", "A", 15, 70, 0, 20, 2800, ["Magic - Dark"], ["Fenrir.png", "Fenrir"]),
        ("gespenst", "Gespenst", "weapon", "dark", "S", 23, 80, 0, 25, 5800, ["Magic - Dark"], ["Gespenst.png"]),
        ("gleipnir", "Gleipnir", "weapon", "dark", "S", 23, 80, 5, 30, 6500, ["Magic - Dark"], ["Gleipnir.png", "Naglfar"]),
        # Consumables, Seals, Repair, Stat Boosters
        ("vulnerary", "Vulnerary", "heal", "item", "E", 12, 100, 0, 3, 300, ["Items - Base"], ["Vulnerary.png"]),
        ("concoction", "Concoction", "heal", "item", "E", 25, 100, 0, 3, 750, ["Items - Base"], ["Concoction.png"]),
        ("elixir", "Elixir", "heal", "item", "E", 999, 100, 0, 3, 1500, ["Items - Base"], ["Elixir.png"]),
        ("master_seal", "Master Seal", "seal", "item", "E", 0, 100, 0, 1, 2500, ["Items - Base"], ["Master Seal.png"]),
        ("hero_crest", "Hero Crest", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Hero Crest.png"]),
        ("knights_crest", "Knight Crest", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Knight s Crest.png"]),
        ("guiding_ring", "Guiding Ring", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Guiding Ring.png"]),
        ("orions_bolt", "Orion's Bolt", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Orion s Bolt.png"]),
        ("hammerne", "Hammerne", "repair", "item", "E", 0, 100, 0, 3, 3200, ["Magic - Staves"], ["Hammerne.png"]),
        ("angelic_robe", "Angelic Robe", "booster", "hp", "E", 7, 100, 0, 1, 4000, ["Items - Base"], ["Angelic Robe.png"]),
        ("energy_ring", "Energy Ring", "booster", "atk", "E", 2, 100, 0, 1, 4000, ["Items - Base"], ["Energy Ring.png"]),
        ("secret_book", "Secret Book", "booster", "skl", "E", 2, 100, 0, 1, 3500, ["Items - Base"], ["Secret Book.png"]),
        ("speedwings", "Speedwings", "booster", "spd", "E", 2, 100, 0, 1, 4500, ["Items - Base"], ["Speedwing.png"]),
        ("goddess_icon", "Goddess Icon", "booster", "lck", "E", 2, 100, 0, 1, 3000, ["Items - Base"], ["Goddess Icon.png"]),
        ("dracoshield", "Dracoshield", "booster", "def", "E", 2, 100, 0, 1, 4500, ["Items - Base"], ["Dracoshield.png"]),
        ("talisman", "Talisman", "booster", "res", "E", 2, 100, 0, 1, 4000, ["Items - Base"], ["Talisman.png"]),
    ]

    items_list = []
    for iid, iname, ikind, wtype, rank, mt, hit, crit, uses, price, folders, pats in ITEM_SPECS:
        icon_path = compile_icon(iid, folders, pats, ICONS_DIR)
        items_list.append({
            "id": iid,
            "name": iname,
            "kind": ikind,
            "type": wtype,
            "rank": rank,
            "mt": mt,
            "hit": hit,
            "crit": crit,
            "uses": uses,
            "price": price,
            "repairable": (rank == "S"),
            "effective": ["armor"] if iid in ("armorslayer", "heavy_spear", "hammer") else [],
            "icon": icon_path or "",
        })

    # 5. Skills + Skill Icons
    SKILL_SPECS = [
        ("astra", "Astra", "โจมตีรัว 5 ฮิตต่อเนื่อง (ฮิตละ 50% DMG)", "skl_half", ["Astra"]),
        ("luna", "Luna", "ทะลวงเกราะศัตรู (เพิกเฉย DEF/RES 100%)", "skl", ["Luna"]),
        ("sol", "Sol", "โจมตีพร้อมดูดเลือดฟื้นฟู HP 50% ของดาเมจ", "skl", ["Sol"]),
        ("lethality", "Lethality", "ปลิดชีพศัตรูทันที (บอสรับดาเมจ x2.5)", "skl_quarter", ["Lethality", "Bane"]),
        ("pierce", "Pierce", "แทงทะลุเกราะศัตรู (DEF = 0)", "skl", ["Pierce", "Lance Crit", "Lancer"]),
        ("aether", "Aether", "Sol + Luna 2 ฮิตต่อเนื่อง (ดูดเลือด + เจาะเกราะ)", "skl_half", ["Aether"]),
        ("flare", "Flare", "เวททะลวง RES ศัตรู 50% และฟื้นฟู HP 50% ของดาเมจ", "skl", ["Flare", "Blue Flame", "Crest of Flames"]),
        ("great_shield", "Great Shield", "ตั้งโล่ป้องกันความเสียหายจากศัตรูเป็น 0", "def", ["Pavise", "Aegis", "Great Shield"]),
        ("vantage", "Vantage", "เสริมโอกาส Crit +10% เมื่อ HP ต่ำกว่า 50%", "passive", ["Vantage"]),
    ]
    skills_dict = {}
    for sid, sname, sdesc, sproc, spats in SKILL_SPECS:
        icon_p = compile_icon(sid, ["Special - Skill Icons", "Special - LT Skills (17+ Colors)"], spats, SKILLS_DIR)
        skills_dict[sid] = {"id": sid, "name": sname, "desc": sdesc, "proc": sproc, "icon": icon_p or ""}

    # 6. Spell VFX Strips
    spells_dict = {}
    for sp_id, cat, pats in [
        ("anima", "1. Anima", ["Arcfire", "Elfire", "Bolting"]),
        ("light", "2. Light", ["Aura", "Aureola", "Artemis"]),
        ("dark", "3. Dark", ["Apocalypse", "Luna", "Flux"]),
        ("breath", "4. Breath", ["Fire Breath", "Dragon Breath", "Divine Breath"]),
    ]:
        sp_meta = compile_spell_vfx(sp_id, cat, pats)
        if sp_meta:
            spells_dict[sp_id] = sp_meta

    # 7. Biomes & Tower of Valni
    biomes = compile_biomes()
    tower_floors = [
        {"floor": f, "name": f"Valni Floor {f}", "recommendedLv": max(1, (f - 1) * 3 + 1), "waves": 5 + (f // 2), "biome": biomes[(f - 1) % len(biomes)]["id"]}
        for f in range(1, 11)
    ]

    catalog = {
        "version": 1,
        "classes": classes_dict,
        "heroes": heroes_list,
        "enemies": enemies_list,
        "items": items_list,
        "skills": skills_dict,
        "spells": spells_dict,
        "biomes": biomes,
        "towerFloors": tower_floors,
        "ui": {
            "annaPortrait": anna_port or "",
            "statusBg": "assets/fe/ui/status_bg.png" if (UI_DIR / "status_bg.png").exists() else "",
        },
    }
    (OUT_ROOT / "fe-catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # 8. Generate FE_CREDITS.md
    lines = [
        "# Fire Emblem GBA Assets Credits (F2U / F2E)",
        "",
        "Assets compiled from **Klokinator/FE-Repo** (FEUniverse Community Graphics Repository).",
        "All original spriters and creators retain credit for their respective works:",
        "",
    ]
    for cat, entries in CREDITS_LOG.items():
        lines.append(f"## {cat}")
        for k, v in sorted(entries.items()):
            lines.append(f"- **{k}**: {v}")
        lines.append("")
    (OUT_ROOT / "FE_CREDITS.md").write_text("\n".join(lines), encoding="utf-8")

    # Summary
    total_bytes = sum(f.stat().st_size for f in OUT_ROOT.rglob("*") if f.is_file())
    print(f"Done! Heroes={len(heroes_list)}, Enemies={len(enemies_list)}, Items={len(items_list)}, Biomes={len(biomes)}, Total Size={total_bytes / (1024*1024):.2f} MB")


if __name__ == "__main__":
    build_all()
