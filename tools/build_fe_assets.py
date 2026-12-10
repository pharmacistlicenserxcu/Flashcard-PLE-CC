#!/usr/bin/env python3
"""
FE-Repo Asset Compiler for PLE CC Flashcard (Fire Emblem GBA Mode).
Reads raw assets from c:\\Users\\thana\\Desktop\\PLE-CC\\_FE_Repo_Assets
and compiles lightweight, web-ready sprite sheets, portraits, backgrounds,
icons, spell VFX, fe-catalog.json, and FE_CREDITS.md into assets/fe/.

Enforces:
- 100% unique 1-to-1 hero-to-class mapping (zero duplicate classes in Story Roster)
- Infinite weapon durability with milestone pricing
- Desert Battlefield (Jehanna Dunes) as default Chapter 1 biome
- moveType & entranceType metadata for idle & monster entrance animations
"""

import json
import os
import re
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
        if any(anim_dir.glob("*.txt")):
            return anim_dir
        return None
    for pref in preferred_weapons:
        pref_l = pref.lower()
        for s in subs:
            if pref_l in s.name.lower() and "unarmed" not in s.name.lower():
                return s
    for s in subs:
        if "unarmed" not in s.name.lower() and any(s.glob("*.txt")):
            return s
    for s in subs:
        if any(s.glob("*.txt")):
            return s
    return subs[0]


def parse_febuilder_script(txt_path: Path) -> dict:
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
        if current_mode is None or line == "~~~":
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


def find_matching_weapon_subfolder(anim_dir: Path, wtype: str) -> Path | None:
    subs = sorted([d for d in anim_dir.iterdir() if d.is_dir() and "unarmed" not in d.name.lower()], key=lambda x: x.name.lower())
    if not subs:
        return None
    kw_map = {
        "sword": ["sword", "blade", "knife", "dagger"],
        "lance": ["lance", "spear", "scythe"],
        "axe": ["axe", "hammer", "handaxe"],
        "bow": ["bow", "crossbow", "ballista"],
        "anima": ["anima", "magic", "fire", "thunder", "wind"],
        "light": ["light", "magic", "staff"],
        "dark": ["dark", "magic"],
    }
    kws = kw_map.get(wtype, [wtype])
    for kw in kws:
        for s in subs:
            if kw in s.name.lower() and any(s.glob("*.txt")):
                return s
    return None


def compile_sprite_animation(sprite_id: str, rel_category: str, folder_patterns: list[str], preferred_weapons: list[str], save_idle: bool = True, explicit_w_dir: Path | None = None) -> dict | None:
    anim_dir = find_anim_folder(rel_category, folder_patterns)
    if not anim_dir:
        print(f"  [MISS] Category/folder not found for {sprite_id}: {rel_category} {folder_patterns}")
        return None
    w_dir = explicit_w_dir or find_weapon_subfolder(anim_dir, preferred_weapons)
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
    atk_mode = modes.get(1) if modes.get(1) and modes[1]["frames"] else (modes.get(5) if modes.get(5) and modes[5]["frames"] else None)
    if not atk_mode:
        for _, v in modes.items():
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

    all_needed = []
    for m in [idle_mode, atk_mode, crit_mode, dodge_mode]:
        for _, fn in m["frames"]:
            if fn not in all_needed:
                all_needed.append(fn)

    loaded_frames = {}
    for fn in all_needed:
        fpath = w_dir / fn
        if not fpath.exists():
            matches = [p for p in w_dir.glob("*.png") if p.name.lower() == fn.lower()]
            if matches:
                fpath = matches[0]
            else:
                continue
        img = Image.open(fpath)
        if img.width > 260:
            left = remove_chroma_key(img.crop((0, 0, 240, img.height)))
            if left.getbbox() is None and img.width >= 480:
                left = remove_chroma_key(img.crop((248, 0, 488, img.height)))
            img = left
        else:
            img = remove_chroma_key(img)
        px = img.load()
        for py in range(min(10, img.height)):
            for px_x in range(max(0, img.width - 40), img.width):
                px[px_x, py] = (0, 0, 0, 0)
        loaded_frames[fn] = img

    if not loaded_frames:
        print(f"  [MISS] No frames loaded for {sprite_id}")
        return None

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

    sample_img = next(iter(loaded_frames.values()))
    min_x = max(0, min_x - 2)
    min_y = max(0, min_y - 2)
    max_x = min(sample_img.width, max_x + 2)
    max_y = min(sample_img.height, max_y + 2)
    fw = max_x - min_x
    fh = max_y - min_y

    idle_fn = idle_mode["frames"][0][1]
    idle_img = loaded_frames.get(idle_fn) or next(iter(loaded_frames.values()))
    idle_cropped = idle_img.crop((min_x, min_y, max_x, max_y))
    ibbox = idle_cropped.getbbox() or (0, 0, fw, fh)
    anchor_x = (ibbox[0] + ibbox[2]) // 2
    anchor_y = ibbox[3]

    unique_names = [fn for fn in all_needed if fn in loaded_frames]
    name_to_idx = {fn: i for i, fn in enumerate(unique_names)}
    strip = Image.new("RGBA", (fw * len(unique_names), fh), (0, 0, 0, 0))
    for i, fn in enumerate(unique_names):
        cropped = loaded_frames[fn].crop((min_x, min_y, max_x, max_y))
        strip.paste(cropped, (i * fw, 0))

    strip.save(SPRITES_DIR / f"{sprite_id}.png", optimize=True)

    if save_idle:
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
    meta["_wdir"] = str(w_dir)
    meta["_animdir"] = str(anim_dir)
    (SPRITES_DIR / f"{sprite_id}.json").write_text(json.dumps({k: v for k, v in meta.items() if not k.startswith("_")}, separators=(",", ":")), encoding="utf-8")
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
        pat_l = pat.lower()
        for d in dirs:
            if d.name.lower().startswith(pat_l):
                target = d
                break
        if target:
            break
        for d in dirs:
            if pat_l in d.name.lower():
                target = d
                break
        if target:
            break
    if not target:
        return None

    def collect_frames(folder: Path) -> list[Path]:
        all_pngs = sorted([p for p in folder.glob("*.png") if not any(k in p.name.lower() for k in ("sheet", "preview", "grid", "icon"))])
        b_fr = [p for p in all_pngs if "_b_" in p.name.lower()]
        o_fr = [p for p in all_pngs if "_o_" in p.name.lower()]
        num_fr = [p for p in all_pngs if re.search(r"_\d+\.png$", p.name.lower())]
        if len(b_fr) >= 4:
            return b_fr
        if len(o_fr) >= 4:
            return o_fr
        if len(num_fr) >= 4:
            return num_fr
        return all_pngs if len(all_pngs) >= 4 else []

    chosen = collect_frames(target)
    if not chosen:
        subdirs = sorted([d for d in target.iterdir() if d.is_dir()], key=lambda d: (
            0 if "ranged" in d.name.lower() else (1 if "csa" in d.name.lower() else (2 if "spell" in d.name.lower() else (3 if "melee" in d.name.lower() else 4))),
            d.name.lower(),
        ))
        for sd in subdirs:
            chosen = collect_frames(sd)
            if chosen:
                break
            for ssd in sorted([x for x in sd.iterdir() if x.is_dir()], key=lambda x: x.name.lower()):
                chosen = collect_frames(ssd)
                if chosen:
                    break
            if chosen:
                break
    if not chosen:
        all_rec = sorted([p for p in target.rglob("*.png") if not any(k in p.name.lower() for k in ("sheet", "preview", "grid", "icon"))])
        b_rec = [p for p in all_rec if "_b_" in p.name.lower()]
        o_rec = [p for p in all_rec if "_o_" in p.name.lower()]
        chosen = b_rec if len(b_rec) >= 4 else (o_rec if len(o_rec) >= 4 else all_rec)
    if not chosen:
        return None

    max_frames = 12
    step = max(1, len(chosen) // max_frames)
    picked = chosen[::step][:max_frames]
    loaded = [remove_chroma_key(Image.open(p)).resize((240, 160), Image.Resampling.NEAREST) for p in picked]
    strip = Image.new("RGBA", (240 * len(loaded), 160), (0, 0, 0, 0))
    for i, im in enumerate(loaded):
        strip.paste(im, (i * 240, 0))
    strip.save(SPELLS_DIR / f"{spell_id}.png", optimize=True)
    add_credit("Spells", f"{spell_id} ({target.name})", target)
    return {"src": f"assets/fe/spells/{spell_id}.png", "fw": 240, "fh": 160, "frameCount": len(loaded)}


def compile_biomes() -> list[dict]:
    bg_root = REPO_ROOT / "BGs, Interface Elements" / "Battle Frames & Backgrounds"
    sw_dir = bg_root / "{Sacred War} Backgrounds"
    wave_bgs = sorted((bg_root / "{WAve} Battle Backgrounds [F2E]").glob("*.png")) if (bg_root / "{WAve} Battle Backgrounds [F2E]").exists() else []
    bbg_list = sorted((bg_root / "{7743}  Battle Backgrounds").glob("*.png")) if (bg_root / "{7743}  Battle Backgrounds").exists() else []
    sw_bgs = sorted(sw_dir.glob("*.png")) if sw_dir.exists() else []
    cynon_plats = sorted((bg_root / "{Cynon} Battle Platforms (All F2E)").glob("*.png")) if (bg_root / "{Cynon} Battle Platforms (All F2E)").exists() else []

    def pick_file(files, kw_list, fallback_idx=0):
        for kw in kw_list:
            for f in files:
                if kw.lower() in f.name.lower():
                    return f
        return files[fallback_idx % len(files)] if files else None

    # Desert Battlefield (Jehanna Dunes) first for authentic Desert default!
    biome_defs = [
        {"id": "desert", "name": "Jehanna Dunes", "bg_pool": sw_bgs + bbg_list, "bg_kw": ["FE Desert Remake.png", "bbg15.png", "desert"], "plat_kw": ["Desert", "Sand", "Badlands"]},
        {"id": "plains", "name": "Grado Border Plains", "bg_pool": sw_bgs + bbg_list, "bg_kw": ["FE Plains Remake.png", "bbg1.png", "plain"], "plat_kw": ["Plains", "Grass"]},
        {"id": "forest", "name": "Serafew Woods", "bg_pool": sw_bgs + wave_bgs + bbg_list, "bg_kw": ["FE Forest Remake.png", "Background 1.png", "bbg3.png"], "plat_kw": ["Forest Light", "Forest"]},
        {"id": "castle", "name": "Renais Citadel", "bg_pool": sw_bgs + bbg_list, "bg_kw": ["FE Castle Remake.png", "bbg10.png", "castle"], "plat_kw": ["Castle", "Stone", "Brick"]},
        {"id": "mountain", "name": "Za'albul Peak", "bg_pool": sw_bgs + wave_bgs + bbg_list, "bg_kw": ["FE Mountain Remake.png", "Background 2.png", "bbg20.png"], "plat_kw": ["Mountain", "Rock", "Cliff"]},
        {"id": "ruins", "name": "Lagdou Ruins", "bg_pool": sw_bgs + bbg_list, "bg_kw": ["FE Fort Interior Remake.png", "bbg25.png"], "plat_kw": ["Ruins", "Temple", "Dark"]},
        {"id": "tower", "name": "Tower of Valni", "bg_pool": sw_bgs + wave_bgs + bbg_list, "bg_kw": ["FE Tower Remake.png", "Background 5.png", "bbg30.png"], "plat_kw": ["Tower", "Floor", "Marble"]},
        {"id": "night", "name": "Darkling Woods", "bg_pool": sw_bgs + wave_bgs + bbg_list, "bg_kw": ["FE Forest Remake (Night).png", "Background 7.png", "bbg35.png"], "plat_kw": ["Forest Dark", "Dark"]},
        {"id": "snow", "name": "Ilia Frostfield", "bg_pool": sw_bgs + wave_bgs + bbg_list, "bg_kw": ["FE River Remake.png", "Background 14.png", "bbg40.png"], "plat_kw": ["Snow", "Ice"]},
        {"id": "volcano", "name": "Black Temple Abyss", "bg_pool": sw_bgs + bbg_list, "bg_kw": ["FE Lava Remake.png", "bbg45.png"], "plat_kw": ["Lava", "Volcan", "Gate"]},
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

    ss_bg = REPO_ROOT / "BGs, Interface Elements" / "Status Screen Backgrounds" / "Augenis's Statuscreens" / "{Kirb, Augenis} Status Screen.png"
    if not ss_bg.exists():
        all_ss = list((REPO_ROOT / "BGs, Interface Elements" / "Status Screen Backgrounds").rglob("*.png"))
        ss_bg = all_ss[0] if all_ss else None
    if ss_bg and ss_bg.exists():
        Image.open(ss_bg).convert("RGBA").save(UI_DIR / "status_bg.png", optimize=True)

    return compiled_biomes


def infer_move_type(cid: str, cat: str, wtypes: list[str]) -> str:
    s = f"{cid} {cat}".lower()
    if any(k in s for k in ["pegasus", "falco", "wyvern", "griffon", "harrier", "dark_flier", "malig", "camilla", "gargoyle", "deathgoyle", "fire_dragon", "ice_dragon", "idunn", "angel", "moogle"]):
        return "flying"
    if any(k in s for k in ["bael", "revenant", "entombed"]):
        return "burrower"
    if any(k in s for k in ["sage", "mage", "archsage", "druid", "necromancer", "witch", "tactician", "gorgon", "miko", "divine_dragon", "arcanist", "court_mage", "summoner"]):
        return "hover"
    if any(k in s for k in ["cavalier", "paladin", "great_knight", "dark_knight", "gold_knight", "knight_lord", "ranger", "troubadour", "valkyrie", "master_knight", "nomad", "sigurd", "eliwood", "maelduin"]):
        return "cavalry"
    if any(k in s for k in ["knight", "general", "baron", "hector", "edelgard", "zephiel", "cyclops", "heracles", "demon_king", "duma", "spartan", "heavy"]):
        return "heavy"
    return "infantry"


def infer_entrance_type(eid: str, cid: str, is_epic: bool) -> str:
    if is_epic or eid.startswith("boss_"):
        return "boss"
    if any(k in cid for k in ["bael", "revenant", "entombed"]):
        return "burrower"
    if any(k in cid for k in ["gargoyle", "deathgoyle", "pegasus", "falco", "wyvern", "griffon", "harrier", "malig", "dark_flier"]):
        return "flying"
    return "humanoid"


def build_all():
    print("Compiling FE-Repo Assets into PLE CC Flashcard/assets/fe/ ...")

    # 1. 100 Unique Player Classes + Monsters + Bosses
    CLASS_SPECS = [
        # --- 5 Starter Lineages & Base/Promoted Classes ---
        ("myrmidon", "Myrmidon", 1, "Infantry - (Swd) Myrms and Swordmasters", ["[Myrmidon-Base] Vanilla FE6-8 Generic [M]", "Myrmidon-Base"], ["Sword"], ["sword"], ["swordmaster", "assassin", "dread_fighter"], "vantage", {"hp": 18, "atk": 6, "skl": 10, "spd": 11, "lck": 6, "def": 3, "res": 2}, {"hp": 70, "atk": 45, "skl": 60, "spd": 65, "lck": 45, "def": 25, "res": 25}),
        ("swordmaster", "Swordmaster", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Base] Vanilla FE7 Guy [M]", "[Swordmaster-Base] Vanilla FE6 [M]"], ["Sword"], ["sword"], ["trueblade"], "astra", {"hp": 26, "atk": 12, "skl": 16, "spd": 17, "lck": 9, "def": 7, "res": 5}, {"hp": 75, "atk": 50, "skl": 65, "spd": 70, "lck": 45, "def": 30, "res": 30}),
        ("swordmaster_f", "Swordmistress", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Base] Pants [F]", "[Swordmaster-Base] Vanilla FE8 Marisa [F]"], ["Sword"], ["sword"], ["trueblade"], "astra", {"hp": 25, "atk": 12, "skl": 17, "spd": 18, "lck": 10, "def": 6, "res": 6}, {"hp": 70, "atk": 50, "skl": 65, "spd": 75, "lck": 50, "def": 25, "res": 30}),
        ("assassin", "Assassin", 2, "Infantry - (Swd) Thieves, Rogues, Assassins", ["[Assassin-Base] Jaffar Vanilla +Weapons [M]", "Assassin-Base"], ["Sword"], ["sword"], ["trueblade"], "lethality", {"hp": 24, "atk": 11, "skl": 17, "spd": 18, "lck": 10, "def": 6, "res": 5}, {"hp": 65, "atk": 45, "skl": 70, "spd": 75, "lck": 55, "def": 25, "res": 30}),
        ("dread_fighter", "Dread Fighter", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[Sword FE16 Custom] Dread Fighter [M] by Nuramon", "Dread Fighter"], ["Sword"], ["sword", "anima"], ["trueblade"], "sol", {"hp": 28, "atk": 14, "skl": 15, "spd": 16, "lck": 8, "def": 8, "res": 11}, {"hp": 75, "atk": 55, "skl": 55, "spd": 60, "lck": 40, "def": 35, "res": 50}),
        ("trueblade", "Trueblade", 3, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Custom] Ryoma [M] by Dejais", "Trueblade", "Ryoma"], ["Sword"], ["sword"], [], "astra", {"hp": 34, "atk": 18, "skl": 23, "spd": 24, "lck": 13, "def": 10, "res": 9}, {"hp": 80, "atk": 60, "skl": 70, "spd": 75, "lck": 50, "def": 35, "res": 35}),
        ("samurai_rogue", "Iaijutsu Rogue", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[Rogue-Variant] Samurai - Iaijutsu Rogue [F]", "Iaijutsu Rogue"], ["Sword"], ["sword"], ["trueblade"], "astra", {"hp": 26, "atk": 13, "skl": 17, "spd": 18, "lck": 11, "def": 7, "res": 6}, {"hp": 70, "atk": 55, "skl": 65, "spd": 70, "lck": 50, "def": 30, "res": 30}),
        ("ronin", "Ronin", 2, "Lords - Vanilla and Custom", ["[FE7 Lyn-Reskin] T2 Ronin [M] by Seliost1", "Ronin"], ["Sword"], ["sword"], ["trueblade"], "vantage", {"hp": 27, "atk": 14, "skl": 16, "spd": 17, "lck": 9, "def": 8, "res": 6}, {"hp": 75, "atk": 55, "skl": 65, "spd": 65, "lck": 45, "def": 30, "res": 25}),
        ("mercenary", "Mercenary", 1, "Infantry - (Swd) Mercenaries and Heroes", ["[Mercenary-Base] Repal v2 [M] by Eldritch", "Mercenary-Base"], ["Sword"], ["sword"], ["hero", "hero_f"], "sol", {"hp": 21, "atk": 8, "skl": 10, "spd": 10, "lck": 6, "def": 6, "res": 3}, {"hp": 80, "atk": 50, "skl": 55, "spd": 55, "lck": 40, "def": 40, "res": 25}),
        ("hero", "Hero", 2, "Infantry - (Swd) Mercenaries and Heroes", ["[Hero-Base] Vanilla FE7-8 +Weapons [M]", "Hero-Base"], ["Sword", "Axe"], ["sword", "axe"], ["vanguard"], "sol", {"hp": 31, "atk": 14, "skl": 15, "spd": 14, "lck": 9, "def": 11, "res": 6}, {"hp": 85, "atk": 55, "skl": 55, "spd": 55, "lck": 45, "def": 45, "res": 30}),
        ("hero_f", "Vanguard Hero", 2, "Infantry - (Swd) Mercenaries and Heroes", ["[Hero-Base] Vanilla FE6 Echidna +Lance [F]", "Echidna"], ["Sword", "Axe"], ["sword", "axe"], ["vanguard"], "sol", {"hp": 30, "atk": 14, "skl": 16, "spd": 15, "lck": 10, "def": 10, "res": 7}, {"hp": 80, "atk": 55, "skl": 60, "spd": 60, "lck": 45, "def": 40, "res": 35}),

        ("cavalier", "Cavalier", 1, "Mounted - Cavs, Paladins, Rangers", ["[Cavalier-Base] [M] Vanilla +Weapons", "Cavalier-Base"], ["Lance", "Sword"], ["lance", "sword"], ["paladin", "great_knight", "dark_knight"], "sol", {"hp": 21, "atk": 7, "skl": 7, "spd": 8, "lck": 5, "def": 6, "res": 3}, {"hp": 80, "atk": 50, "skl": 45, "spd": 50, "lck": 40, "def": 40, "res": 25}),
        ("paladin", "Paladin", 2, "Mounted - Cavs, Paladins, Rangers", ["[Paladin-Base] [M]", "[Paladin-Base]", "Paladin"], ["Lance", "Sword"], ["lance", "sword", "axe"], ["gold_knight"], "aether", {"hp": 29, "atk": 13, "skl": 13, "spd": 14, "lck": 9, "def": 11, "res": 8}, {"hp": 80, "atk": 55, "skl": 50, "spd": 55, "lck": 45, "def": 45, "res": 35}),
        ("paladin_f", "Silver Paladin", 2, "Mounted - Cavs, Paladins, Rangers", ["[Paladin-Base] [F] Vanilla +Weapons", "Titania"], ["Lance", "Axe", "Sword"], ["lance", "axe", "sword"], ["gold_knight"], "aether", {"hp": 28, "atk": 13, "skl": 14, "spd": 15, "lck": 10, "def": 10, "res": 9}, {"hp": 80, "atk": 55, "skl": 55, "spd": 55, "lck": 45, "def": 40, "res": 40}),
        ("great_knight", "Great Knight", 2, "Mounted - Cavs, Paladins, Rangers", ["Great Knight", "Cavs"], ["Axe", "Lance", "Sword"], ["lance", "axe", "sword"], ["gold_knight"], "luna", {"hp": 32, "atk": 15, "skl": 11, "spd": 10, "lck": 7, "def": 15, "res": 6}, {"hp": 90, "atk": 60, "skl": 40, "spd": 35, "lck": 35, "def": 60, "res": 25}),
        ("dark_knight", "Dark Knight", 2, "Mounted - Valks, MKs, Magi", ["[Dark Knight] Mageknight-Style [M] by Teraspark", "Dark Knight"], ["Magic", "Sword", "Lance"], ["anima", "dark", "sword"], ["gold_knight"], "flare", {"hp": 27, "atk": 14, "skl": 13, "spd": 13, "lck": 8, "def": 10, "res": 12}, {"hp": 75, "atk": 55, "skl": 50, "spd": 50, "lck": 40, "def": 40, "res": 45}),
        ("gold_knight", "Gold Knight", 3, "Mounted - Cavs, Paladins, Rangers", ["Gold Knight", "Paladin"], ["Lance", "Sword", "Axe"], ["lance", "sword", "axe"], [], "aether", {"hp": 38, "atk": 20, "skl": 18, "spd": 18, "lck": 12, "def": 16, "res": 11}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 45, "def": 50, "res": 40}),
        ("master_knight", "Master Knight", 3, "Mounted - Cavs, Paladins, Rangers", ["[Great Lord-Custom] Master Knight [F] by tatata", "Master Knight"], ["Sword", "Lance", "Axe", "Magic"], ["sword", "lance", "axe", "anima"], [], "aether", {"hp": 36, "atk": 19, "skl": 18, "spd": 18, "lck": 13, "def": 14, "res": 13}, {"hp": 80, "atk": 60, "skl": 60, "spd": 55, "lck": 50, "def": 45, "res": 45}),

        ("fighter", "Fighter", 1, "Infantry - (Axe) Fighters and Warriors", ["[Fighter-Base] Vanilla + Weapons [M]", "Fighter-Base"], ["Axe"], ["axe"], ["warrior", "hero", "berserker"], "luna", {"hp": 23, "atk": 9, "skl": 6, "spd": 7, "lck": 4, "def": 5, "res": 1}, {"hp": 90, "atk": 65, "skl": 40, "spd": 45, "lck": 35, "def": 35, "res": 15}),
        ("warrior", "Warrior", 2, "Infantry - (Axe) Fighters and Warriors", ["Warrior", "Fighter-Base"], ["Axe", "Bow"], ["axe", "bow"], ["vanguard"], "luna", {"hp": 34, "atk": 16, "skl": 11, "spd": 12, "lck": 7, "def": 10, "res": 4}, {"hp": 90, "atk": 65, "skl": 45, "spd": 45, "lck": 35, "def": 40, "res": 20}),
        ("berserker", "Berserker", 2, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Berserker-Base] Vanilla +Magic [M]", "Berserker-Base"], ["Axe"], ["axe"], ["vanguard"], "luna", {"hp": 33, "atk": 18, "skl": 12, "spd": 15, "lck": 7, "def": 8, "res": 3}, {"hp": 90, "atk": 70, "skl": 45, "spd": 55, "lck": 35, "def": 30, "res": 15}),
        ("gladiator", "Gladiator", 2, "Infantry - (Axe) Fighters and Warriors", ["[Fighter-Custom] Gladiator Fergus [M] by ZoramineFae", "Gladiator"], ["Axe"], ["axe"], ["vanguard"], "sol", {"hp": 32, "atk": 16, "skl": 13, "spd": 13, "lck": 8, "def": 10, "res": 4}, {"hp": 85, "atk": 65, "skl": 50, "spd": 50, "lck": 40, "def": 40, "res": 20}),
        ("pirate", "Pirate", 1, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Pirate-Base] Repal [M] by Skitty", "Pirate-Base"], ["Axe"], ["axe"], ["berserker"], "vantage", {"hp": 22, "atk": 9, "skl": 7, "spd": 9, "lck": 5, "def": 5, "res": 2}, {"hp": 85, "atk": 60, "skl": 45, "spd": 55, "lck": 40, "def": 30, "res": 15}),
        ("oni_chieftain", "Oni Chieftain", 2, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Axe-Custom] Oni Chieftain [F] by Dora Drago", "Oni Chieftain"], ["Axe", "Magic"], ["axe", "anima"], [], "luna", {"hp": 31, "atk": 16, "skl": 12, "spd": 13, "lck": 8, "def": 14, "res": 10}, {"hp": 80, "atk": 60, "skl": 45, "spd": 50, "lck": 40, "def": 55, "res": 35}),
        ("swashbuckler", "Swashbuckler", 2, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Axe-Custom] Swashbuckler [M] by Yellowtoad", "Swashbuckler"], ["Axe", "Sword"], ["axe", "sword"], [], "astra", {"hp": 29, "atk": 15, "skl": 14, "spd": 16, "lck": 11, "def": 9, "res": 5}, {"hp": 80, "atk": 55, "skl": 55, "spd": 65, "lck": 50, "def": 35, "res": 25}),
        ("vanguard", "Vanguard", 3, "Lords - Vanilla and Custom", ["[FE10 Lord Custom] Ike Vanguard [M] by FlyingAce24", "Vanguard Ike"], ["Sword", "Axe"], ["sword", "axe"], [], "aether", {"hp": 42, "atk": 22, "skl": 19, "spd": 18, "lck": 12, "def": 16, "res": 10}, {"hp": 95, "atk": 65, "skl": 60, "spd": 55, "lck": 45, "def": 50, "res": 30}),

        ("mage", "Mage", 1, "Magi - Nature-Type", ["[Mage-Base] Vanilla FE7-8 +Fix [F] by Shin19", "Mage-Base"], ["Magic"], ["anima"], ["sage", "mage_knight", "dark_flier"], "flare", {"hp": 16, "atk": 8, "skl": 8, "spd": 8, "lck": 6, "def": 2, "res": 7}, {"hp": 55, "atk": 60, "skl": 50, "spd": 50, "lck": 45, "def": 15, "res": 55}),
        ("sage", "Sage", 2, "Magi - Nature-Type", ["[Sage-Base] Vanilla FE6-8 [M]", "Sage"], ["Magic"], ["anima", "light"], ["archsage"], "flare", {"hp": 24, "atk": 15, "skl": 14, "spd": 14, "lck": 10, "def": 6, "res": 14}, {"hp": 60, "atk": 65, "skl": 55, "spd": 55, "lck": 45, "def": 25, "res": 60}),
        ("sage_f", "High Sage", 2, "Magi - Nature-Type", ["[Mage-Base] Vanilla FE6 Lilina +Staff [F]", "Lilina"], ["Magic"], ["anima", "light"], ["archsage"], "flare", {"hp": 23, "atk": 16, "skl": 14, "spd": 14, "lck": 12, "def": 5, "res": 15}, {"hp": 55, "atk": 70, "skl": 55, "spd": 55, "lck": 50, "def": 20, "res": 60}),
        ("mage_knight", "Mage Knight", 2, "Mounted - Valks, MKs, Magi", ["[MK-Base] Vanilla +Weapons [F]", "MK-Base"], ["Magic"], ["anima"], ["archsage"], "flare", {"hp": 26, "atk": 14, "skl": 13, "spd": 15, "lck": 9, "def": 8, "res": 13}, {"hp": 65, "atk": 55, "skl": 50, "spd": 55, "lck": 45, "def": 30, "res": 50}),
        ("dark_flier", "Dark Flier", 2, "Mounted - Pegs, Wyverns, Griffons", ["Dark Flier", "Harrier"], ["Magic", "Lance"], ["anima", "lance"], ["archsage"], "flare", {"hp": 25, "atk": 14, "skl": 14, "spd": 17, "lck": 11, "def": 7, "res": 14}, {"hp": 65, "atk": 55, "skl": 55, "spd": 65, "lck": 50, "def": 25, "res": 55}),
        ("archsage", "Archsage", 3, "Magi - Nature-Type", ["[Sage-Custom]", "Archsage", "Light Mage"], ["Magic"], ["anima", "light", "dark"], [], "flare", {"hp": 32, "atk": 22, "skl": 19, "spd": 19, "lck": 14, "def": 9, "res": 20}, {"hp": 65, "atk": 70, "skl": 60, "spd": 55, "lck": 50, "def": 30, "res": 65}),
        ("battle_mage", "Battle Mage", 2, "Magi - Nature-Type", ["[Mage-Custom] Battle Mage (King Mage) [M] by Dejais", "Battle Mage"], ["Magic", "Sword"], ["anima", "sword"], ["archsage"], "flare", {"hp": 28, "atk": 16, "skl": 14, "spd": 13, "lck": 9, "def": 10, "res": 13}, {"hp": 70, "atk": 60, "skl": 55, "spd": 50, "lck": 45, "def": 40, "res": 50}),
        ("tactician", "Grand Tactician", 2, "Magi - Special", ["[Custom Magi] [F] Grima Robin by MeatofJustice", "Tactician"], ["Sword", "Magic"], ["anima", "sword", "dark"], ["archsage"], "aether", {"hp": 28, "atk": 15, "skl": 15, "spd": 15, "lck": 11, "def": 10, "res": 12}, {"hp": 75, "atk": 55, "skl": 60, "spd": 55, "lck": 50, "def": 40, "res": 45}),

        ("archer", "Archer", 1, "Infantry - (Bow) Archers and Hunters", ["[Archer-Base] Vanilla FE7 Rebecca [F]", "Archer-Base"], ["Bow"], ["bow"], ["sniper", "ranger"], "astra", {"hp": 18, "atk": 7, "skl": 9, "spd": 8, "lck": 6, "def": 4, "res": 3}, {"hp": 65, "atk": 50, "skl": 60, "spd": 55, "lck": 45, "def": 25, "res": 25}),
        ("sniper", "Sniper", 2, "Infantry - (Bow) Snipers and Ballistae", ["[Ballista] Innes Alt [M] by Seal", "[Ballista] Sniper [M] by Seal", "Sniper"], ["Bow"], ["bow"], ["marksman"], "lethality", {"hp": 27, "atk": 14, "skl": 17, "spd": 15, "lck": 10, "def": 8, "res": 6}, {"hp": 70, "atk": 55, "skl": 70, "spd": 60, "lck": 50, "def": 30, "res": 30}),
        ("sniper_f", "Bow Master", 2, "Infantry - (Bow) Snipers and Ballistae", ["[Ballista] Louise [F] by St Jack", "Louise"], ["Bow"], ["bow"], ["marksman"], "astra", {"hp": 26, "atk": 14, "skl": 18, "spd": 16, "lck": 12, "def": 7, "res": 8}, {"hp": 65, "atk": 55, "skl": 70, "spd": 65, "lck": 55, "def": 25, "res": 35}),
        ("ballista", "Ballistician", 2, "Infantry - (Bow) Snipers and Ballistae", ["[Ballista] FE5 Ballista [M] by Spud", "Ballista"], ["Bow"], ["bow"], [], "luna", {"hp": 30, "atk": 17, "skl": 16, "spd": 9, "lck": 8, "def": 12, "res": 5}, {"hp": 75, "atk": 65, "skl": 65, "spd": 35, "lck": 40, "def": 45, "res": 20}),
        ("ranger", "Ranger", 2, "Mounted - Cavs, Paladins, Rangers", ["Ranger", "Nomad"], ["Bow", "Sword"], ["bow", "sword"], ["marksman"], "astra", {"hp": 28, "atk": 13, "skl": 15, "spd": 16, "lck": 9, "def": 8, "res": 7}, {"hp": 75, "atk": 50, "skl": 60, "spd": 65, "lck": 45, "def": 35, "res": 30}),
        ("brave_nomad", "Sacae Nomad", 3, "Lords - Vanilla and Custom", ["[FE7 Lyn-Style] Brave Lyn Nomad [F] by RedBean", "Brave Lyn Nomad"], ["Bow", "Sword"], ["bow", "sword"], [], "astra", {"hp": 32, "atk": 18, "skl": 21, "spd": 23, "lck": 14, "def": 9, "res": 11}, {"hp": 70, "atk": 55, "skl": 70, "spd": 75, "lck": 60, "def": 30, "res": 40}),
        ("marksman", "Marksman", 3, "Infantry - (Bow) Snipers and Ballistae", ["[Ballista] Sniper [F] by St Jack", "Sniper"], ["Bow"], ["bow"], [], "astra", {"hp": 34, "atk": 19, "skl": 23, "spd": 21, "lck": 13, "def": 11, "res": 9}, {"hp": 75, "atk": 60, "skl": 75, "spd": 65, "lck": 50, "def": 35, "res": 35}),

        ("thief", "Thief", 1, "Infantry - (Swd) Thieves, Rogues, Assassins", ["[Thief-Base] Cath Custom [F] by RedBean", "Thief-Base"], ["Sword"], ["sword"], ["assassin", "rogue", "trickster"], "vantage", {"hp": 17, "atk": 6, "skl": 10, "spd": 13, "lck": 9, "def": 3, "res": 4}, {"hp": 60, "atk": 40, "skl": 65, "spd": 75, "lck": 60, "def": 20, "res": 25}),
        ("rogue", "Rogue", 2, "Infantry - (Swd) Thieves, Rogues, Assassins", ["[Rogue-Base] Repal +Staff (Community Effort) [M]", "Rogue-Base"], ["Sword"], ["sword"], ["trueblade"], "lethality", {"hp": 25, "atk": 11, "skl": 16, "spd": 18, "lck": 13, "def": 7, "res": 6}, {"hp": 65, "atk": 45, "skl": 65, "spd": 75, "lck": 65, "def": 25, "res": 30}),
        ("trickster", "Trickster", 2, "Infantry - (Swd) Thieves, Rogues, Assassins", ["[Rogue-Reskin] Trickster [M] by Leo_Link", "Trickster"], ["Sword", "Magic"], ["sword", "light"], [], "lethality", {"hp": 26, "atk": 12, "skl": 16, "spd": 18, "lck": 12, "def": 6, "res": 10}, {"hp": 65, "atk": 50, "skl": 65, "spd": 70, "lck": 60, "def": 25, "res": 45}),
        ("maid", "Battle Maid", 2, "Infantry - (Swd) Thieves, Rogues, Assassins", ["[Assassin-Custom] Maid [F] by SteamingTofu", "Maid"], ["Sword", "Magic"], ["sword", "light"], [], "sol", {"hp": 25, "atk": 12, "skl": 16, "spd": 17, "lck": 14, "def": 7, "res": 11}, {"hp": 65, "atk": 50, "skl": 60, "spd": 70, "lck": 60, "def": 25, "res": 45}),

        ("soldier", "Soldier", 1, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Lance] Nephenee [F] by RedBean", "Soldier"], ["Lance"], ["lance"], ["halberdier"], "pierce", {"hp": 20, "atk": 7, "skl": 8, "spd": 8, "lck": 5, "def": 6, "res": 3}, {"hp": 75, "atk": 50, "skl": 55, "spd": 50, "lck": 40, "def": 45, "res": 25}),
        ("halberdier", "Halberdier", 2, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Halb] Halberdier [F] by Black Mage", "Halberdier"], ["Lance"], ["lance"], ["sentinel"], "pierce", {"hp": 30, "atk": 14, "skl": 15, "spd": 14, "lck": 8, "def": 12, "res": 7}, {"hp": 80, "atk": 55, "skl": 60, "spd": 55, "lck": 40, "def": 50, "res": 30}),
        ("sentinel", "Sentinel", 3, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Lance] Sentinel [U] by Nuramon", "Sentinel"], ["Lance"], ["lance"], [], "pierce", {"hp": 38, "atk": 20, "skl": 20, "spd": 18, "lck": 11, "def": 16, "res": 10}, {"hp": 85, "atk": 60, "skl": 65, "spd": 55, "lck": 45, "def": 55, "res": 35}),
        ("spartan", "Spartan", 2, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Lance] Spartan [M] by Vilkalizer", "Spartan"], ["Lance", "Sword"], ["lance", "sword"], ["sentinel"], "great_shield", {"hp": 33, "atk": 16, "skl": 14, "spd": 12, "lck": 8, "def": 16, "res": 6}, {"hp": 85, "atk": 60, "skl": 55, "spd": 45, "lck": 40, "def": 60, "res": 25}),
        ("dragoon", "Dragoon", 2, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Dragoon] Dragoon [U] by Mercenary Lord", "Dragoon"], ["Lance"], ["lance"], ["sentinel"], "pierce", {"hp": 30, "atk": 15, "skl": 15, "spd": 16, "lck": 9, "def": 11, "res": 7}, {"hp": 80, "atk": 60, "skl": 60, "spd": 60, "lck": 45, "def": 45, "res": 30}),

        ("knight", "Armor Knight", 1, "Infantry - Knights, Generals, Armors", ["[Knight-Base]", "Knight", "General-Base"], ["Lance"], ["lance", "axe"], ["general", "great_knight"], "great_shield", {"hp": 24, "atk": 8, "skl": 6, "spd": 3, "lck": 4, "def": 11, "res": 2}, {"hp": 90, "atk": 55, "skl": 40, "spd": 25, "lck": 30, "def": 65, "res": 25}),
        ("general", "General", 2, "Infantry - Knights, Generals, Armors", ["[General-Base] Vanilla +Weapons [U]", "General-Base"], ["Lance", "Axe", "Sword"], ["lance", "axe", "sword"], ["baron"], "great_shield", {"hp": 36, "atk": 16, "skl": 12, "spd": 6, "lck": 7, "def": 19, "res": 7}, {"hp": 95, "atk": 60, "skl": 45, "spd": 30, "lck": 35, "def": 70, "res": 30}),
        ("baron", "Emperor", 3, "Infantry - Knights, Generals, Armors", ["[Emperor-Custom] Hardin [M] by REALxViPerZ", "Baron"], ["Lance", "Axe", "Magic"], ["lance", "axe", "anima"], [], "great_shield", {"hp": 44, "atk": 21, "skl": 16, "spd": 10, "lck": 10, "def": 24, "res": 13}, {"hp": 95, "atk": 60, "skl": 50, "spd": 35, "lck": 40, "def": 75, "res": 40}),

        ("pegasus_knight", "Pegasus Knight", 1, "Mounted - Pegs, Wyverns, Griffons", ["[Peg Custom] [F] Pegasus Knight by RedBean", "Peg T1 Base"], ["Lance"], ["lance"], ["falcoknight", "dark_flier"], "pierce", {"hp": 17, "atk": 6, "skl": 9, "spd": 12, "lck": 8, "def": 4, "res": 7}, {"hp": 60, "atk": 45, "skl": 55, "spd": 70, "lck": 55, "def": 25, "res": 50}),
        ("falcoknight", "Falcoknight", 2, "Mounted - Pegs, Wyverns, Griffons", ["[Peg T2 Variant] [F] Falcoknight v2 +Weapons", "Falcoknight"], ["Lance", "Sword"], ["lance", "sword"], ["griffon_lord"], "pierce", {"hp": 26, "atk": 13, "skl": 15, "spd": 19, "lck": 12, "def": 9, "res": 13}, {"hp": 70, "atk": 50, "skl": 60, "spd": 70, "lck": 55, "def": 35, "res": 50}),
        ("harrier", "Harrier", 2, "Mounted - Pegs, Wyverns, Griffons", ["[Peg Custom] [F] Harrier by Ayr", "Harrier"], ["Lance", "Magic"], ["lance", "anima"], [], "flare", {"hp": 26, "atk": 14, "skl": 15, "spd": 18, "lck": 12, "def": 8, "res": 14}, {"hp": 70, "atk": 55, "skl": 60, "spd": 70, "lck": 55, "def": 30, "res": 50}),
        ("wyvern_rider", "Wyvern Rider", 1, "Mounted - Pegs, Wyverns, Griffons", ["Wyvern Rider", "WR Reskin"], ["Lance", "Axe"], ["lance", "axe"], ["wyvern_lord", "malig_queen"], "pierce", {"hp": 22, "atk": 9, "skl": 7, "spd": 7, "lck": 4, "def": 9, "res": 2}, {"hp": 85, "atk": 60, "skl": 45, "spd": 45, "lck": 30, "def": 55, "res": 15}),
        ("wyvern_lord", "Wyvern Lord", 2, "Mounted - Pegs, Wyverns, Griffons", ["Wyvern Lord", "WL Variant", "Cormag"], ["Lance", "Axe"], ["lance", "axe"], ["griffon_lord"], "pierce", {"hp": 33, "atk": 17, "skl": 13, "spd": 13, "lck": 7, "def": 16, "res": 5}, {"hp": 90, "atk": 65, "skl": 50, "spd": 50, "lck": 35, "def": 55, "res": 20}),
        ("wyvern_knight", "Wyvern Knight", 2, "Mounted - Pegs, Wyverns, Griffons", ["[Peg T2 Reskin] [F] Falcoknight with Wyvern Knight Motions by Redbean", "Wyvern Knight"], ["Lance"], ["lance"], ["griffon_lord"], "pierce", {"hp": 29, "atk": 15, "skl": 15, "spd": 17, "lck": 8, "def": 12, "res": 7}, {"hp": 80, "atk": 60, "skl": 60, "spd": 65, "lck": 40, "def": 45, "res": 25}),
        ("malig_queen", "Malig Queen", 3, "Mounted - Pegs, Wyverns, Griffons", ["[WK Custom] [F] Malig Queen by DatonDemand", "Malig Queen"], ["Axe", "Magic"], ["axe", "dark"], [], "luna", {"hp": 36, "atk": 19, "skl": 15, "spd": 16, "lck": 10, "def": 15, "res": 14}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 45, "def": 50, "res": 45}),
        ("griffon_lord", "Griffon Knight", 3, "Mounted - Pegs, Wyverns, Griffons", ["[Griffon] [U] Griffon v2 SoA by Ayr", "Griffon"], ["Axe", "Lance"], ["axe", "lance"], [], "aether", {"hp": 38, "atk": 20, "skl": 18, "spd": 20, "lck": 12, "def": 16, "res": 12}, {"hp": 85, "atk": 60, "skl": 60, "spd": 65, "lck": 50, "def": 45, "res": 35}),

        ("monk", "Light Monk", 1, "Magi - Holy-Type", ["[Monk-Base] Vanilla FE6-8 [M]", "Monk-Base"], ["Magic"], ["light"], ["bishop"], "sol", {"hp": 17, "atk": 7, "skl": 8, "spd": 9, "lck": 8, "def": 3, "res": 9}, {"hp": 60, "atk": 50, "skl": 50, "spd": 55, "lck": 55, "def": 20, "res": 60}),
        ("cleric", "Cleric", 1, "Magi - Holy-Type", ["[T1 Cleric-Base] Vanilla FE7 Serra +Sword [F]", "Cleric-Base"], ["Magic", "Sword"], ["light", "sword"], ["bishop", "valkyrie", "war_cleric"], "sol", {"hp": 16, "atk": 7, "skl": 8, "spd": 10, "lck": 10, "def": 3, "res": 10}, {"hp": 55, "atk": 50, "skl": 50, "spd": 60, "lck": 60, "def": 20, "res": 60}),
        ("bishop", "Bishop", 2, "Magi - Holy-Type", ["Bishop", "Saint", "Monk-Base"], ["Magic"], ["light"], ["archsage"], "sol", {"hp": 25, "atk": 14, "skl": 14, "spd": 14, "lck": 13, "def": 6, "res": 17}, {"hp": 65, "atk": 55, "skl": 55, "spd": 55, "lck": 60, "def": 25, "res": 65}),
        ("war_cleric", "War Cleric", 2, "Magi - Special", ["[Custom Magi] [F] War Cleric by SkidMarc25", "War Cleric"], ["Axe", "Magic"], ["axe", "light"], [], "sol", {"hp": 29, "atk": 15, "skl": 13, "spd": 14, "lck": 12, "def": 10, "res": 14}, {"hp": 75, "atk": 60, "skl": 50, "spd": 55, "lck": 55, "def": 40, "res": 55}),
        ("troubadour", "Troubadour", 1, "Mounted - Valks, MKs, Magi", ["[Troubadour-Base] Vanilla FE7 +Swords [F] by TBA", "Troubadour"], ["Magic", "Sword"], ["light", "sword"], ["valkyrie", "mage_knight"], "sol", {"hp": 17, "atk": 7, "skl": 8, "spd": 11, "lck": 11, "def": 4, "res": 10}, {"hp": 60, "atk": 45, "skl": 50, "spd": 60, "lck": 65, "def": 20, "res": 60}),
        ("valkyrie", "Valkyrie", 2, "Mounted - Valks, MKs, Magi", ["[Valkyrie-Base] Vanilla +Alt [F]", "Valkyrie"], ["Magic"], ["light", "anima"], ["archsage"], "flare", {"hp": 25, "atk": 14, "skl": 14, "spd": 17, "lck": 14, "def": 6, "res": 16}, {"hp": 60, "atk": 55, "skl": 55, "spd": 65, "lck": 65, "def": 25, "res": 65}),

        ("shaman", "Shaman", 1, "Magi - Dark-Type", ["[Shaman-Base] Vanilla FE8 [F]", "Shaman-Base"], ["Magic"], ["dark"], ["druid", "summoner"], "luna", {"hp": 17, "atk": 9, "skl": 7, "spd": 7, "lck": 4, "def": 3, "res": 8}, {"hp": 60, "atk": 65, "skl": 45, "spd": 45, "lck": 30, "def": 20, "res": 55}),
        ("druid", "Druid", 2, "Magi - Dark-Type", ["[Druid-Reskin] [M] Horned Druid by Dejais", "Druid"], ["Magic"], ["dark", "anima"], ["necromancer"], "luna", {"hp": 26, "atk": 17, "skl": 13, "spd": 12, "lck": 6, "def": 7, "res": 16}, {"hp": 65, "atk": 70, "skl": 50, "spd": 45, "lck": 35, "def": 25, "res": 60}),
        ("summoner", "Summoner", 2, "Magi - Dark-Type", ["[T2 Summoner-Base] Vanilla +Axes [M]", "Summoner"], ["Magic", "Axe"], ["dark", "axe"], ["necromancer"], "luna", {"hp": 25, "atk": 16, "skl": 13, "spd": 13, "lck": 9, "def": 6, "res": 15}, {"hp": 60, "atk": 65, "skl": 50, "spd": 50, "lck": 45, "def": 25, "res": 60}),
        ("arcanist", "Arcanist", 2, "Magi - Special", ["[Devisian-Custom] [M] Arcanist by Devisian_Nights", "Arcanist"], ["Magic"], ["dark", "anima"], ["necromancer"], "flare", {"hp": 27, "atk": 17, "skl": 14, "spd": 13, "lck": 7, "def": 8, "res": 16}, {"hp": 65, "atk": 65, "skl": 55, "spd": 50, "lck": 40, "def": 30, "res": 60}),
        ("necromancer", "Necromancer", 3, "Magi - Dark-Type", ["Necromancer", "Cantor", "Druid"], ["Magic"], ["dark"], [], "flare", {"hp": 35, "atk": 22, "skl": 18, "spd": 16, "lck": 9, "def": 12, "res": 21}, {"hp": 70, "atk": 75, "skl": 55, "spd": 50, "lck": 40, "def": 35, "res": 65}),

        ("brawler", "Brawler", 1, "Infantry - (Unarmed) Brawlers, Fistfighters", ["[Brawler] Martial Monk [F] by SteamingTofu", "Brawler"], ["Unarmed", "Axe"], ["sword", "axe"], ["grappler"], "astra", {"hp": 22, "atk": 8, "skl": 8, "spd": 10, "lck": 6, "def": 5, "res": 4}, {"hp": 80, "atk": 55, "skl": 55, "spd": 65, "lck": 45, "def": 35, "res": 30}),
        ("grappler", "Grappler", 2, "Infantry - (Unarmed) Brawlers, Fistfighters", ["[Brawler] Claw Grappler [F] by Dora Drago", "Grappler"], ["Unarmed", "Axe"], ["sword", "axe"], [], "astra", {"hp": 32, "atk": 15, "skl": 14, "spd": 17, "lck": 9, "def": 10, "res": 8}, {"hp": 85, "atk": 60, "skl": 60, "spd": 65, "lck": 45, "def": 40, "res": 35}),

        # --- Special Lords & Fan Animations (100% Unique Class Each!) ---
        ("lord_lyn", "Blade Lord", 2, "Lords - Vanilla and Custom", ["[FE7 Lyn-Base] T2 Vanilla +Weapons [F]", "Blade Lord"], ["Sword", "Bow"], ["sword", "bow"], ["trueblade"], "astra", {"hp": 26, "atk": 13, "skl": 17, "spd": 18, "lck": 11, "def": 7, "res": 7}, {"hp": 70, "atk": 50, "skl": 65, "spd": 70, "lck": 55, "def": 25, "res": 30}),
        ("lord_hector", "Great Lord", 2, "Lords - Vanilla and Custom", ["[FE7 Hector-Base] T2", "Hector"], ["Axe", "Sword"], ["axe", "sword"], ["baron"], "great_shield", {"hp": 34, "atk": 17, "skl": 13, "spd": 11, "lck": 8, "def": 17, "res": 7}, {"hp": 90, "atk": 65, "skl": 50, "spd": 40, "lck": 40, "def": 60, "res": 30}),
        ("lord_eliwood", "Knight Lord", 2, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Base] T2 Vanilla +Weapons [M]", "Eliwood"], ["Sword", "Lance"], ["sword", "lance"], ["gold_knight"], "sol", {"hp": 29, "atk": 14, "skl": 14, "spd": 14, "lck": 11, "def": 11, "res": 9}, {"hp": 80, "atk": 55, "skl": 55, "spd": 55, "lck": 50, "def": 40, "res": 35}),
        ("lord_ephraim", "Restoration Lord", 2, "Lords - Vanilla and Custom", ["[FE8 Ephraim-Base] T2 Vanilla +Weapons [M]", "Ephraim"], ["Lance"], ["lance"], ["sentinel"], "pierce", {"hp": 31, "atk": 16, "skl": 16, "spd": 15, "lck": 10, "def": 13, "res": 7}, {"hp": 85, "atk": 60, "skl": 60, "spd": 55, "lck": 45, "def": 45, "res": 30}),
        ("lord_eirika", "Lunar Lord", 2, "Lords - Vanilla and Custom", ["[FE8 Eirika-Base] T2 Vanilla +Weapons [F]", "Eirika"], ["Sword"], ["sword"], ["trueblade"], "sol", {"hp": 27, "atk": 13, "skl": 16, "spd": 18, "lck": 13, "def": 9, "res": 9}, {"hp": 75, "atk": 50, "skl": 60, "spd": 65, "lck": 60, "def": 35, "res": 35}),
        ("lord_roy", "Blazing Lion", 2, "Lords - Vanilla and Custom", ["[FE6 Roy-Reskin] Master Lord [M] by UltraFenix", "Roy-Base"], ["Sword", "Magic"], ["sword", "anima"], [], "aether", {"hp": 29, "atk": 14, "skl": 15, "spd": 15, "lck": 12, "def": 11, "res": 10}, {"hp": 80, "atk": 55, "skl": 55, "spd": 55, "lck": 55, "def": 40, "res": 40}),
        ("lord_chrom", "Exalt", 2, "Lords - Vanilla and Custom", ["[FE13 Lord Custom] Chrom [M] by Blaze King", "Chrom"], ["Sword", "Lance"], ["sword", "lance"], ["vanguard"], "aether", {"hp": 32, "atk": 16, "skl": 15, "spd": 15, "lck": 11, "def": 12, "res": 7}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 50, "def": 45, "res": 30}),
        ("lord_alm", "Conqueror", 2, "Lords - Vanilla and Custom", ["[FE15 Lord Custom] Alm T2 [M] by Nuramon", "Alm"], ["Sword", "Bow"], ["sword", "bow"], [], "aether", {"hp": 32, "atk": 16, "skl": 16, "spd": 15, "lck": 11, "def": 12, "res": 8}, {"hp": 85, "atk": 60, "skl": 60, "spd": 55, "lck": 50, "def": 45, "res": 30}),
        ("lord_micaiah", "Light Priestess", 2, "Lords - Vanilla and Custom", ["[FE10 Lord Custom] Light Mage Micaiah [F] by Cipher Lee", "Micaiah"], ["Magic"], ["light"], ["archsage"], "flare", {"hp": 23, "atk": 16, "skl": 14, "spd": 12, "lck": 15, "def": 5, "res": 18}, {"hp": 55, "atk": 65, "skl": 55, "spd": 45, "lck": 65, "def": 20, "res": 70}),
        ("lord_camilla", "Malig Knight", 2, "Lords - Vanilla and Custom", ["[FE14 Lord Custom] Camilla Malig Knight [F] by SteamingTofu", "Camilla"], ["Axe", "Magic"], ["axe", "dark"], [], "luna", {"hp": 31, "atk": 16, "skl": 14, "spd": 15, "lck": 9, "def": 13, "res": 13}, {"hp": 80, "atk": 60, "skl": 50, "spd": 55, "lck": 40, "def": 45, "res": 45}),
        ("lord_edelgard", "Armored Lord", 2, "Lords - Vanilla and Custom", ["[FE16 Lord Custom] Edelgard by Obsidian_Daddy", "Edelgard"], ["Axe", "Magic"], ["axe", "anima"], ["baron"], "luna", {"hp": 35, "atk": 18, "skl": 14, "spd": 12, "lck": 9, "def": 16, "res": 10}, {"hp": 85, "atk": 65, "skl": 50, "spd": 45, "lck": 40, "def": 55, "res": 35}),
        ("lord_marth", "Lodestar", 2, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Variant] T1 Marth Slash [M] by Caim Van Fang", "Marth"], ["Sword"], ["sword"], ["trueblade"], "aether", {"hp": 28, "atk": 14, "skl": 17, "spd": 17, "lck": 14, "def": 10, "res": 8}, {"hp": 80, "atk": 55, "skl": 65, "spd": 65, "lck": 60, "def": 35, "res": 30}),
        ("lord_sigurd", "Holy Knight", 2, "Lords - Vanilla and Custom", ["[FE4 Lord Custom] Sigurd [M] by Obsidian Daddy", "Sigurd"], ["Sword", "Lance"], ["sword", "lance"], ["gold_knight"], "sol", {"hp": 33, "atk": 17, "skl": 15, "spd": 15, "lck": 11, "def": 13, "res": 7}, {"hp": 85, "atk": 60, "skl": 55, "spd": 55, "lck": 45, "def": 45, "res": 30}),
        ("lord_seliph", "Scion of Light", 2, "Lords - Vanilla and Custom", ["[FE4 Lord Custom] Seliph Repalette [M]", "Seliph"], ["Sword"], ["sword"], ["gold_knight"], "aether", {"hp": 30, "atk": 15, "skl": 16, "spd": 16, "lck": 13, "def": 11, "res": 9}, {"hp": 85, "atk": 60, "skl": 60, "spd": 60, "lck": 55, "def": 40, "res": 35}),
        ("lord_leif", "Prince of Leonster", 2, "Lords - Vanilla and Custom", ["[FE5 Lord Custom] Leif Lord [M] by Obsidian Daddy", "Leif"], ["Sword"], ["sword", "lance"], [], "astra", {"hp": 29, "atk": 15, "skl": 16, "spd": 17, "lck": 12, "def": 11, "res": 9}, {"hp": 80, "atk": 55, "skl": 60, "spd": 60, "lck": 55, "def": 40, "res": 35}),
        ("lord_celica", "Rigain Priestess", 2, "Lords - Vanilla and Custom", ["[FE8 Eirika-Variant] Priestess Celica T2 [F] by RedBean", "Celica"], ["Sword", "Magic"], ["sword", "anima", "light"], [], "flare", {"hp": 27, "atk": 16, "skl": 15, "spd": 15, "lck": 13, "def": 8, "res": 14}, {"hp": 70, "atk": 60, "skl": 55, "spd": 55, "lck": 55, "def": 30, "res": 50}),
        ("lord_lucina", "Exalted Princess", 2, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Variant] T1 Lucina Slash [F] by Caim Van Fang", "Lucina"], ["Sword", "Lance"], ["sword", "lance"], [], "aether", {"hp": 29, "atk": 15, "skl": 17, "spd": 18, "lck": 13, "def": 10, "res": 8}, {"hp": 80, "atk": 55, "skl": 65, "spd": 70, "lck": 55, "def": 35, "res": 30}),
        ("lord_zephiel", "King of Bern", 3, "Lords - Vanilla and Custom", ["[FE7 Eliwood-Variant] T1 Prince Zephiel [M] by Teraspark", "Zephiel"], ["Sword"], ["sword"], [], "luna", {"hp": 42, "atk": 20, "skl": 15, "spd": 11, "lck": 9, "def": 18, "res": 12}, {"hp": 90, "atk": 65, "skl": 50, "spd": 35, "lck": 40, "def": 60, "res": 40}),
        ("court_mage", "Court Mage", 2, "Lords - Vanilla and Custom", ["[FE6 Roy-Variant] Court Mage [U] by Cynon", "Court Mage"], ["Magic", "Sword"], ["anima", "sword"], [], "flare", {"hp": 26, "atk": 15, "skl": 15, "spd": 15, "lck": 11, "def": 7, "res": 14}, {"hp": 65, "atk": 60, "skl": 60, "spd": 55, "lck": 50, "def": 30, "res": 55}),
        ("mystic_knight", "Mystic Knight", 2, "Lords - Vanilla and Custom", ["[FE6 Roy-Variant] Mystic Knight [F] by Linkain", "Mystic Knight"], ["Sword", "Magic"], ["sword", "light"], [], "sol", {"hp": 28, "atk": 15, "skl": 15, "spd": 16, "lck": 12, "def": 9, "res": 13}, {"hp": 75, "atk": 55, "skl": 60, "spd": 60, "lck": 50, "def": 35, "res": 45}),
        ("harbinger", "Harbinger", 3, "Lords - Vanilla and Custom", ["[FE7 Hector-Variant] T2 Harbinger [U] by Nuramon", "Harbinger"], ["Axe", "Magic"], ["axe", "dark"], [], "luna", {"hp": 38, "atk": 21, "skl": 16, "spd": 13, "lck": 10, "def": 17, "res": 11}, {"hp": 90, "atk": 65, "skl": 55, "spd": 45, "lck": 40, "def": 60, "res": 35}),

        # --- Fan Animations & Special Fantasy Classes ---
        ("fan_beatrix", "Holy General", 2, "Lords - Vanilla and Custom", ["[Custom-Lord] FF9 Beatrix [F] by Sphealnuke", "Beatrix"], ["Sword", "Magic"], ["sword", "light"], [], "sol", {"hp": 31, "atk": 16, "skl": 16, "spd": 15, "lck": 11, "def": 12, "res": 12}, {"hp": 80, "atk": 60, "skl": 60, "spd": 55, "lck": 45, "def": 45, "res": 45}),
        ("fan_sephiroth", "One-Winged Blade", 3, "Infantry - (Swd) Myrms and Swordmasters", ["[Swordmaster-Custom] [M] FF7 - Sephiroth by SHYUTERz", "Sephiroth"], ["Sword", "Magic"], ["sword", "dark"], [], "astra", {"hp": 36, "atk": 20, "skl": 21, "spd": 21, "lck": 10, "def": 11, "res": 13}, {"hp": 80, "atk": 65, "skl": 70, "spd": 70, "lck": 40, "def": 35, "res": 45}),
        ("fan_youli", "Star Princess", 2, "Lords - Vanilla and Custom", ["[Custom-Lord] T2 Mahou Shoujo Princess Youli [F] by Redbean", "Youli"], ["Magic", "Sword"], ["light", "anima"], [], "flare", {"hp": 26, "atk": 16, "skl": 15, "spd": 16, "lck": 14, "def": 7, "res": 15}, {"hp": 65, "atk": 60, "skl": 55, "spd": 60, "lck": 60, "def": 25, "res": 55}),
        ("fan_witch", "Arcane Witch", 2, "Magi - Special", ["[Custom Magi] [F] Witch Nuibaba", "Witch"], ["Magic"], ["dark", "anima"], [], "flare", {"hp": 26, "atk": 17, "skl": 14, "spd": 15, "lck": 10, "def": 6, "res": 16}, {"hp": 60, "atk": 65, "skl": 55, "spd": 55, "lck": 45, "def": 25, "res": 60}),
        ("fan_dancer", "Dancer", 1, "Bards, Dancers, Suppliers, Misc", ["[Dancer-Base] [F] Vanilla FE8 Tethys +Weapons", "Dancer"], ["Sword", "Magic"], ["sword", "light"], [], "sol", {"hp": 19, "atk": 7, "skl": 10, "spd": 14, "lck": 14, "def": 4, "res": 8}, {"hp": 65, "atk": 40, "skl": 55, "spd": 70, "lck": 70, "def": 25, "res": 45}),
        ("fan_bard", "Sonneteer Bard", 1, "Bards, Dancers, Suppliers, Misc", ["[Bard-Style] [M] Elffin Sonneteer", "Elffin"], ["Magic"], ["light", "anima"], [], "sol", {"hp": 18, "atk": 8, "skl": 10, "spd": 13, "lck": 15, "def": 4, "res": 9}, {"hp": 60, "atk": 45, "skl": 55, "spd": 65, "lck": 70, "def": 25, "res": 50}),
        ("fan_muse", "Gypsy Muse", 2, "Bards, Dancers, Suppliers, Misc", ["[Dancer-Custom] [F] Gypsy-Muse by Alexsplode", "Gypsy-Muse"], ["Sword", "Magic"], ["sword", "light"], [], "astra", {"hp": 24, "atk": 12, "skl": 15, "spd": 19, "lck": 16, "def": 6, "res": 12}, {"hp": 65, "atk": 45, "skl": 60, "spd": 75, "lck": 70, "def": 25, "res": 50}),
        ("fan_moogle", "Moogle Lancer", 2, "Bards, Dancers, Suppliers, Misc", ["Moogle"], ["Lance", "Magic"], ["lance", "light"], [], "pierce", {"hp": 25, "atk": 12, "skl": 15, "spd": 16, "lck": 16, "def": 8, "res": 12}, {"hp": 70, "atk": 50, "skl": 60, "spd": 65, "lck": 70, "def": 35, "res": 45}),
        ("manakete", "Manakete", 2, "Monsters - Dragons and Special", ["[Manakete-Base] [F] FE8 Myrrh", "Manakete-Base"], ["Monster", "Dragon"], ["anima", "light"], [], "great_shield", {"hp": 30, "atk": 17, "skl": 15, "spd": 14, "lck": 14, "def": 16, "res": 15}, {"hp": 90, "atk": 65, "skl": 55, "spd": 50, "lck": 55, "def": 55, "res": 50}),
        ("divine_dragon", "Divine Dragon", 3, "Monsters - Dragons and Special", ["[Dragon-L95] [U] Divine Dragon Tiki by Jotari", "Divine Dragon"], ["Dragon", "Monster"], ["light", "anima"], [], "aether", {"hp": 40, "atk": 21, "skl": 18, "spd": 16, "lck": 16, "def": 18, "res": 18}, {"hp": 90, "atk": 65, "skl": 60, "spd": 55, "lck": 60, "def": 55, "res": 60}),
        ("kitsune", "Nine-Tails", 2, "Monsters - Dragons and Special", ["Kitsune", "Selkie"], ["Monster", "Unarmed"], ["sword", "light"], [], "astra", {"hp": 26, "atk": 13, "skl": 16, "spd": 19, "lck": 15, "def": 7, "res": 13}, {"hp": 70, "atk": 50, "skl": 60, "spd": 75, "lck": 65, "def": 25, "res": 50}),
        ("wolf_laguz", "Wolf Laguz", 2, "Monsters - Dragons and Special", ["[Manakete-Custom] [F] Wolf-Laguz by DatonDemand", "Wolf-Laguz"], ["Monster", "Unarmed"], ["sword", "axe"], [], "lethality", {"hp": 29, "atk": 16, "skl": 16, "spd": 18, "lck": 11, "def": 10, "res": 7}, {"hp": 80, "atk": 60, "skl": 60, "spd": 70, "lck": 45, "def": 40, "res": 30}),
        ("heracles", "Mythic Berserker", 3, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Berserker-Custom] Fate Berserker Heracles [M] by Sphealnuke", "Heracles"], ["Axe"], ["axe"], [], "luna", {"hp": 46, "atk": 24, "skl": 14, "spd": 14, "lck": 8, "def": 16, "res": 6}, {"hp": 95, "atk": 75, "skl": 45, "spd": 50, "lck": 30, "def": 55, "res": 20}),
        ("artoria", "Knight King", 3, "Lords - Vanilla and Custom", ["[FE8 Eirika-Reskin] T1 Artoria Pendragon Repal [F]", "Artoria"], ["Sword"], ["sword", "light"], [], "aether", {"hp": 36, "atk": 19, "skl": 19, "spd": 18, "lck": 14, "def": 15, "res": 14}, {"hp": 85, "atk": 60, "skl": 65, "spd": 65, "lck": 55, "def": 50, "res": 45}),
        ("miku", "Cyber Diva", 2, "Lords - Vanilla and Custom", ["[FE7 Lyn-Reskin] T2 Hatsune Miku [F]", "Miku"], ["Sword", "Magic"], ["light", "sword"], [], "astra", {"hp": 25, "atk": 13, "skl": 16, "spd": 19, "lck": 16, "def": 6, "res": 13}, {"hp": 65, "atk": 50, "skl": 60, "spd": 75, "lck": 65, "def": 25, "res": 50}),
        ("miko", "Shrine Miko", 2, "Magi - Special", ["[Custom Magi] [F] Miko V.2 by RedBean", "Miko"], ["Magic"], ["light", "anima"], [], "flare", {"hp": 24, "atk": 15, "skl": 15, "spd": 15, "lck": 15, "def": 6, "res": 17}, {"hp": 60, "atk": 60, "skl": 55, "spd": 55, "lck": 65, "def": 25, "res": 65}),
        ("angel", "Seraph", 2, "Magi - Special", ["[Custom Magi] [F] Angel by GabrielKnight", "Angel"], ["Magic"], ["light"], [], "sol", {"hp": 27, "atk": 15, "skl": 15, "spd": 17, "lck": 14, "def": 8, "res": 18}, {"hp": 65, "atk": 55, "skl": 60, "spd": 65, "lck": 60, "def": 30, "res": 65}),
        ("diviner", "Diviner", 2, "Magi - Special", ["[Custom Magi] [F] Diviner Orochi by Sphealnuke", "Diviner"], ["Magic"], ["anima", "light"], [], "flare", {"hp": 24, "atk": 16, "skl": 16, "spd": 13, "lck": 12, "def": 6, "res": 16}, {"hp": 60, "atk": 65, "skl": 60, "spd": 45, "lck": 50, "def": 25, "res": 60}),
        ("oracle", "Oracle", 3, "Magi - Special", ["[Custom Oracle] [M] Oracle by GabrielKnight", "Oracle"], ["Magic"], ["anima", "light", "dark"], [], "flare", {"hp": 31, "atk": 20, "skl": 18, "spd": 16, "lck": 13, "def": 8, "res": 19}, {"hp": 65, "atk": 70, "skl": 60, "spd": 55, "lck": 50, "def": 30, "res": 65}),
        ("tamamo", "Mystic Fox", 2, "Magi - Special", ["[Custom Magi] Tamamo (FEShadows) [F] by UltraFenix", "Tamamo"], ["Magic"], ["anima", "dark"], [], "flare", {"hp": 25, "atk": 16, "skl": 15, "spd": 16, "lck": 14, "def": 6, "res": 16}, {"hp": 65, "atk": 60, "skl": 55, "spd": 65, "lck": 60, "def": 25, "res": 60}),
        ("chocobo_rider", "Chocobo Knight", 2, "Mounted - Dismounted, Monsters, Misc", ["[Cavalier-Custom] [F] Chocobo Rider by SkidMarc25", "Chocobo Rider"], ["Lance", "Sword"], ["lance", "sword"], [], "astra", {"hp": 27, "atk": 13, "skl": 15, "spd": 18, "lck": 14, "def": 9, "res": 9}, {"hp": 75, "atk": 50, "skl": 55, "spd": 70, "lck": 60, "def": 35, "res": 35}),
        ("grand_mahout", "Grand Mahout", 3, "Mounted - Dismounted, Monsters, Misc", ["[Cavalry-Custom] Updated Grand Mahout by Orihara_Saki, DatonDemand", "Grand Mahout"], ["Axe", "Lance"], ["axe", "lance"], [], "great_shield", {"hp": 45, "atk": 20, "skl": 12, "spd": 9, "lck": 8, "def": 22, "res": 10}, {"hp": 95, "atk": 65, "skl": 40, "spd": 30, "lck": 35, "def": 70, "res": 30}),
        ("arbalest", "Sky Arbalest", 2, "Mounted - Pegs, Wyverns, Griffons", ["[Griffon] [U] Arbalest v1 by Ayr", "Arbalest"], ["Bow", "Lance"], ["bow", "lance"], [], "astra", {"hp": 28, "atk": 15, "skl": 17, "spd": 16, "lck": 11, "def": 10, "res": 10}, {"hp": 75, "atk": 55, "skl": 65, "spd": 60, "lck": 45, "def": 35, "res": 35}),
        ("deva", "Celestial Deva", 3, "Mounted - Pegs, Wyverns, Griffons", ["[Peg Custom] [F] Deva by Ayr", "Deva"], ["Lance", "Magic"], ["lance", "light"], [], "aether", {"hp": 33, "atk": 17, "skl": 18, "spd": 21, "lck": 15, "def": 11, "res": 17}, {"hp": 75, "atk": 55, "skl": 65, "spd": 75, "lck": 60, "def": 35, "res": 60}),
        ("nephilim", "Winged Nephilim", 3, "Mounted - Pegs, Wyverns, Griffons", ["[Peg Custom] [F] Nephilim by Ayr", "Nephilim"], ["Lance", "Sword"], ["lance", "sword"], [], "pierce", {"hp": 35, "atk": 18, "skl": 18, "spd": 20, "lck": 13, "def": 13, "res": 14}, {"hp": 80, "atk": 60, "skl": 65, "spd": 70, "lck": 50, "def": 40, "res": 50}),
        ("dark_mage", "Hex Mage", 1, "Magi - Dark-Type", ["[Custom DM] Dark Mage Tharja [F] by SteamingTofu", "Dark Mage"], ["Magic"], ["dark"], ["druid"], "luna", {"hp": 19, "atk": 10, "skl": 8, "spd": 9, "lck": 5, "def": 4, "res": 9}, {"hp": 65, "atk": 65, "skl": 50, "spd": 50, "lck": 35, "def": 25, "res": 55}),
        ("dragon_mage", "Dragon Mage", 3, "Monsters - Dragons and Special", ["[Dragon-Custom] Dragon Mage V3 [U] by zephyr_atw", "Dragon Mage"], ["Magic"], ["anima", "dark"], [], "flare", {"hp": 34, "atk": 20, "skl": 17, "spd": 15, "lck": 11, "def": 13, "res": 18}, {"hp": 80, "atk": 65, "skl": 60, "spd": 50, "lck": 45, "def": 45, "res": 55}),
        ("brighid_lord", "Halberd Brighid", 2, "Lords - Vanilla and Custom", ["[Custom-Lord] Halberd Brighid [F] by Sphealnuke", "Halberd Brighid"], ["Lance", "Sword"], ["lance", "sword"], [], "pierce", {"hp": 30, "atk": 16, "skl": 16, "spd": 16, "lck": 11, "def": 12, "res": 11}, {"hp": 80, "atk": 60, "skl": 60, "spd": 60, "lck": 45, "def": 45, "res": 40}),
        ("blader_f", "Blader Duelist", 2, "Infantry - (Swd) Myrms and Swordmasters", ["[FE7 Lyn-Variant] T1 Blader Myrmidon V2 [F] by Leo_Link", "Blader Myrmidon"], ["Sword"], ["sword"], ["trueblade"], "astra", {"hp": 25, "atk": 13, "skl": 17, "spd": 19, "lck": 12, "def": 6, "res": 6}, {"hp": 70, "atk": 50, "skl": 65, "spd": 75, "lck": 55, "def": 25, "res": 30}),
        ("esper_knight", "Esper Lancer", 2, "Infantry - (Lnc) Soldiers, Halberdiers", ["[Custom Lance] Infantry Esper Knight [M] by MeatOfJustice", "Esper Knight"], ["Lance", "Magic"], ["lance", "light"], [], "sol", {"hp": 29, "atk": 15, "skl": 15, "spd": 14, "lck": 10, "def": 12, "res": 12}, {"hp": 80, "atk": 55, "skl": 60, "spd": 55, "lck": 45, "def": 45, "res": 45}),
        ("heavy_infantry", "Heavy Sentinel", 3, "Lords - Vanilla and Custom", ["[FE8 Ephraim-Custom] T2 Heavy Infantry [M] by Nuramon", "Heavy Infantry"], ["Lance", "Axe"], ["lance", "axe"], [], "great_shield", {"hp": 40, "atk": 20, "skl": 16, "spd": 11, "lck": 10, "def": 20, "res": 9}, {"hp": 90, "atk": 60, "skl": 55, "spd": 40, "lck": 40, "def": 65, "res": 30}),
        ("magus_lord", "Magus Lord", 2, "Lords - Vanilla and Custom", ["[FE8 Eirika-Variant] T2 Magus Lord [F] by Sirknite031", "Magus Lord"], ["Sword", "Magic"], ["sword", "anima"], [], "flare", {"hp": 27, "atk": 15, "skl": 16, "spd": 17, "lck": 12, "def": 8, "res": 14}, {"hp": 70, "atk": 55, "skl": 60, "spd": 65, "lck": 50, "def": 30, "res": 50}),
        ("grima_vessel", "Fell Vessel", 3, "Monsters - Dragons and Special", ["[Dragon-Custom] [F] Grima and Robin by Dejais", "Grima"], ["Magic", "Dragon"], ["dark", "anima"], [], "luna", {"hp": 38, "atk": 22, "skl": 18, "spd": 16, "lck": 10, "def": 15, "res": 19}, {"hp": 85, "atk": 70, "skl": 60, "spd": 55, "lck": 40, "def": 50, "res": 60}),
        ("valkyr_griffon", "Sky Valkyr", 3, "Mounted - Pegs, Wyverns, Griffons", ["[Griffon] Valkyr [F] by DatonDemand", "Valkyr"], ["Lance", "Magic"], ["lance", "light"], [], "aether", {"hp": 34, "atk": 18, "skl": 18, "spd": 20, "lck": 14, "def": 13, "res": 15}, {"hp": 80, "atk": 60, "skl": 60, "spd": 70, "lck": 55, "def": 40, "res": 50}),
        ("rose_lord", "Rose Mage Lord", 2, "Lords - Vanilla and Custom", ["[FE7 Lyn-Variant] Rose Mage Lord [F] by VelevetKitsune", "Rose Mage Lord"], ["Sword", "Magic"], ["sword", "anima"], [], "flare", {"hp": 26, "atk": 15, "skl": 16, "spd": 17, "lck": 13, "def": 7, "res": 14}, {"hp": 70, "atk": 55, "skl": 60, "spd": 65, "lck": 55, "def": 25, "res": 50}),
        ("greil_hero", "Mercenary Hero", 3, "Lords - Vanilla and Custom", ["[FE9 Lord Custom] Greil Hero [M] by Cipher Lee", "Greil Hero"], ["Axe", "Sword"], ["axe", "sword"], [], "aether", {"hp": 40, "atk": 21, "skl": 18, "spd": 16, "lck": 12, "def": 16, "res": 9}, {"hp": 90, "atk": 65, "skl": 60, "spd": 55, "lck": 45, "def": 50, "res": 30}),
        ("bushido_zerker", "Bushido Zerker", 2, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Berserker-Custom] Bushido Swordzerker [M] by Intestine", "Bushido"], ["Sword", "Axe"], ["sword", "axe"], [], "astra", {"hp": 32, "atk": 17, "skl": 16, "spd": 17, "lck": 9, "def": 9, "res": 5}, {"hp": 85, "atk": 65, "skl": 55, "spd": 60, "lck": 40, "def": 35, "res": 20}),
        ("hawk_zerker", "Hawk Berserker", 2, "Infantry - (Axe) Brigs, Pirates, Zerkers", ["[Berserker-Hawkeye] Hawkzerker [F] by Maiser6", "Hawkzerker"], ["Axe"], ["axe"], [], "luna", {"hp": 33, "atk": 17, "skl": 14, "spd": 16, "lck": 10, "def": 10, "res": 6}, {"hp": 85, "atk": 65, "skl": 50, "spd": 60, "lck": 45, "def": 35, "res": 25}),
        ("sky_wrench", "Sky Mechanic", 2, "Mounted - Dismounted, Monsters, Misc", ["[Bird-Rider] [F] Sky and Wrench by Stephano", "Sky and Wrench"], ["Axe", "Lance"], ["axe", "lance"], [], "sol", {"hp": 26, "atk": 14, "skl": 16, "spd": 17, "lck": 13, "def": 9, "res": 10}, {"hp": 75, "atk": 55, "skl": 60, "spd": 65, "lck": 55, "def": 35, "res": 35}),

        # --- Enemies, Monsters & Epic Bosses (17) ---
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
    weapon_variant_count = 0
    for cid, cname, tier, cat, pats, weaps, wtypes, promos, skill_id, base_stats, growths in CLASS_SPECS:
        meta = compile_sprite_animation(cid, cat, pats, weaps)
        if not meta:
            continue
        anim_dir_path = Path(meta.pop("_animdir"))
        primary_wdir_str = meta.pop("_wdir")
        cc_img = compile_class_card(cid, [cname, cid.replace("_", " ")])

        primary_entry = {
            "sprite": f"assets/fe/sprites/{cid}.png",
            "spriteMeta": f"assets/fe/sprites/{cid}.json",
            "fw": meta["fw"],
            "fh": meta["fh"],
        }
        wdir_to_meta = {primary_wdir_str: primary_entry}
        weapon_sprites = {}
        matched_any_primary = False
        for wt in wtypes:
            w_sub = find_matching_weapon_subfolder(anim_dir_path, wt)
            if w_sub:
                w_key = str(w_sub)
                if w_key in wdir_to_meta:
                    weapon_sprites[wt] = dict(wdir_to_meta[w_key])
                    if w_key == primary_wdir_str:
                        matched_any_primary = True
                else:
                    var_id = f"{cid}__{wt}"
                    vmeta = compile_sprite_animation(var_id, cat, pats, weaps, save_idle=False, explicit_w_dir=w_sub)
                    if vmeta:
                        vmeta.pop("_animdir", None)
                        vmeta.pop("_wdir", None)
                        entry = {
                            "sprite": f"assets/fe/sprites/{var_id}.png",
                            "spriteMeta": f"assets/fe/sprites/{var_id}.json",
                            "fw": vmeta["fw"],
                            "fh": vmeta["fh"],
                        }
                        wdir_to_meta[w_key] = entry
                        weapon_sprites[wt] = entry
                        weapon_variant_count += 1
        if wtypes and not matched_any_primary and wtypes[0] not in weapon_sprites:
            weapon_sprites[wtypes[0]] = dict(primary_entry)

        classes_dict[cid] = {
            "id": cid,
            "name": cname,
            "tier": tier,
            "weaponTypes": wtypes,
            "promotesTo": promos,
            "skill": skill_id,
            "moveType": infer_move_type(cid, cat, wtypes),
            "base": base_stats,
            "growth": growths,
            "sprite": f"assets/fe/sprites/{cid}.png",
            "spriteMeta": f"assets/fe/sprites/{cid}.json",
            "idleImg": f"assets/fe/idle/{cid}.png",
            "classCard": cc_img or "",
            "fw": meta["fw"],
            "fh": meta["fh"],
            "weaponSprites": weapon_sprites,
        }

    print(f"Compiled {len(classes_dict)} classes/animations + {weapon_variant_count} secondary weapon spritesheets successfully!")

    # 2. 100 Unique Recruitable Heroes (100% Distinct Class Each!)
    HERO_SPECS = [
        # --- 5 Starters (Tier 1) ---
        ("lyn", "Lyn", "Lady of the Plains", "myrmidon", True, ["Lyn", "Guy"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักดาบแห่งทุ่งหญ้า Sacae ผู้เชี่ยวชาญวิชาดาบความเร็วสูงและ Critical", "สายลมแห่ง Sacae ไม่มีวันหยุดนิ่ง... เข้ามาเลย!", "แกร่งมาก... คราวหน้าฉันจะไม่พลาดแน่", "พลังใจของเธอไม่เลวเลย ฉันจะร่วมรบไปกับทีมของเธอด้วย!"),
        ("franz", "Franz", "Earnest Cavalier", "cavalier", True, ["Franz", "Seth", "Kent"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อัศวินหนุ่มแห่ง Renais ผู้มุ่งมั่น ฝึกฝนหอกและดาบอย่างไม่ย่อท้อ", "เพื่อเกียรติยศของ Renais ผมจะไม่ถอยแม้แต่ก้าวเดียว!", "อึก... ยังฝึกไม่พอจริงๆ...", "ให้ผมร่วมขบวนทัพด้วยนะครับ! ผมจะปกป้องแนวหน้าให้เอง!"),
        ("ross", "Ross", "Journeyman Axe", "fighter", True, ["Ross", "Bartre", "Garcia"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักรบขวานเลือดร้อนลูกชายของ Garcia พลังโจมตีหนักหน่วงเกินตัว", "ดูพลังขวานของฉันนี่! ไม่มียั้งมือหรอกนะ!", "โอ๊ย... แรงชะมัดเลยแฮะ!", "สุดยอดไปเลย! ขอฉันเข้าร่วมด้วยคนสิ ฉันจะเก่งขึ้นให้ดู!"),
        ("lute", "Lute", "Prodigy Mage", "mage", True, ["Lute", "Nino", "Lilina"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "จอมเวทอัจฉริยะผู้จดจำตำราทุกเล่มได้ขึ้นใจและมั่นใจในสติปัญญาของตัวเอง", "ความน่าจะเป็นที่ฉันจะแพ้คือ 0.00% ค่ะ", "อืม... ค่าความคลาดเคลื่อนนี้ไม่ควรเกิดขึ้น...", "ความรู้ของคุณน่าสนใจดีนี่คะ ฉันขอมาร่วมวิจัยในกองทัพด้วยคน"),
        ("neimi", "Neimi", "Keen-Eyed Archer", "archer", True, ["Neimi", "Rebecca", "Wil"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "พลธนูสาวผู้แม่นยำจากหมู่บ้าน Lark แม้ขี้อายแต่ไม่เคยพลาดเป้า", "ถ-ถึงฉันจะกลัว แต่ฉันจะเล็งให้โดนแน่นอนค่ะ!", "ฮือ... คันธนูหลุดมือไปได้ยังไงนะ...", "ขอบคุณที่เชื่อใจนะคะ ฉันจะยิงสนับสนุนจากแนวหลังให้เต็มที่เลย!"),

        # --- 95 Unique-Class Recruitable Heroes ---
        ("joshua", "Joshua", "Tempest King", "swordmaster", False, ["Joshua"], ["FE08 Mugs (Sacred Stones)"], "นักดาบพเนจรผู้ชอบโยนเหรียญเสี่ยงทาย แต่ฝีมือดาบระดับตำนาน", "มาโยนเหรียญเดิมพันกันหน่อยไหม? หัวฉันชนะ ก้อยเธอร่วง", "แพ้พนันจนได้แฮะ...", "ดวงชี้ให้ฉันเดินตามเธอ... ตกลง ฉันร่วมทีมด้วย!"),
        ("marisa", "Marisa", "Crimson Flash", "swordmaster_f", False, ["Marisa"], ["FE08 Mugs (Sacred Stones)"], "นักดาบสาวหน้านิ่งจากคณะ Gerik ผู้มีท่วงท่าฟันดาบดุจสายฟ้า", "...ถ้ามองไม่ทัน ก็จบแค่นี้", "...ฝีมือดีนี่", "...ตกลง ฉันจะอยู่ช่วยคณะนี้ด้วย"),
        ("jaffar", "Jaffar", "Angel of Death", "assassin", False, ["Jaffar"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มือสังหารเงาผู้เงียบขรึม ปลิดชีพศัตรูในพริบตาเดียว", "...หลีกไป", "...น่าสนใจ", "...ฉันจะคุ้มกันเธอเอง"),
        ("ryoma", "Ryoma", "High Prince", "trueblade", False, ["Ryoma"], ["FE14 Mugs (Fates)"], "เจ้าชายซามูไรสายฟ้า ผู้เชี่ยวชาญท่า Astra 5 ดาบต่อเนื่อง", "สายฟ้า Raijinto จะพิพากษาเจ้าเอง!", "สมกับเป็นนักรบผู้กล้า... ฉันขอนับถือ", "เพื่อเกียรติยศของพวกเรา ฉันจะฟันฝ่าไปพร้อมกับเธอ!"),
        ("byleth", "Byleth", "Ashen Demon", "dread_fighter", False, ["Byleth"], ["FE16 Mugs (Three Houses + Three Hopes)"], "อาจารย์ทหารรับจ้างผู้ช่ำชองทั้งศาสตร์ดาบและเวทมนตร์", "ถึงเวลาทบทวนบทเรียนภาคปฏิบัติแล้ว", "บทเรียนนี้... ฉันเป็นฝ่ายแพ้สินะ", "การสอนและการเรียนรู้ควบคู่กันเสมอ ฉันจะร่วมทีมด้วย"),
        ("mia", "Mia", "Iaijutsu Duelist", "samurai_rogue", False, ["Mia", "mia"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "นักดาบสาวร่าเริงที่ตามหาคู่ประลองฝีมือดีๆ อยู่เสมอ", "เจอตัวแล้ว! คู่ซ้อมคนเก่งของฉัน มาดวลกันเลย!", "ว้าว! เก่งกว่าที่คิดอีกนะเนี่ย!", "ขอร่วมเดินทางไปด้วยคนนะ จะได้ซ้อมดาบทุกวันเลย!"),
        ("karel", "Karel", "Sword Demon", "ronin", False, ["Karel"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ปีศาจดาบพเนจรผู้แสวงหาผู้แข็งแกร่งจนกลายมาเป็นนักบุญดาบ", "ชักดาบออกมา... ให้เลือดของเจ้าร่ายรำ!", "คมดาบของเจ้างดงามมาก... ข้ายอมรับ", "เมื่อดาบสงบลง ข้าก็พร้อมชี้แนะทางให้เจ้า"),
        ("ogma", "Ogma", "Talys Mercenary", "mercenary", False, ["Ogma"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "หัวหน้าทหารรับจ้างผู้ซื่อสัตย์ แกร่งกล้าในแนวหน้า", "ทหารรับจ้างไม่เคยถอยต่อหน้าศัตรู!", "อึก... ประมาทไม่ได้เลยแฮะ", "ดาบเล่มนี้พร้อมรับใช้คำสั่งของท่านแล้ว"),
        ("gerik", "Gerik", "Desert Tiger", "hero", False, ["Gerik"], ["FE08 Mugs (Sacred Stones)"], "หัวหน้าทหารรับจ้างแห่ง Jehanna ผู้ใจกว้างและมากประสบการณ์", "พยัคฆ์ทะเลทรายไม่เคยทิ้งลูกทีมไว้ข้างหลัง!", "แฮ่ก... อายุมากแล้วจริงๆ สินะเนี่ย", "ร่วมงานกับเธอก็เข้าท่าดีนะ มาตั้งค่ายด้วยกันเถอะ!"),
        ("echidna", "Echidna", "Western Liberator", "hero_f", False, ["Echidna"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ผู้นำกองกำลังกู้ชาติหญิงผู้แกร่งกล้า ใช้ทั้งดาบและขวานได้คล่องแคล่ว", "เพื่อเสรีภาพของทุกคน พวกเราจะไม่ยอมจำนน!", "ฝีมือเยี่ยมมาก... เธอพึ่งพาได้จริงๆ", "มาร่วมสร้างอนาคตใหม่ด้วยกันนะ!"),

        ("ike", "Ike", "Radiant Vanguard", "vanguard", False, ["ikevanguard", "ikehero", "Ike"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "หัวหน้ากองทหารรับจ้าง Greil ผู้กวัดแกว่งดาบใหญ่ด้วยพลัง Aether", "ฉันสู้เพื่อเพื่อนพ้อง! เตรียมรับมือไว้ให้ดี!", "สมกับเป็นคู่ต่อสู้ที่คู่ควร...", "ถ้าเป้าหมายของเราเหมือนกัน ฉันก็พร้อมสู้เคียงข้างเธอ"),
        ("hector", "Hector", "Marquess of Ostia", "lord_hector", False, ["Hector"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ขุนศึกขวานจอมพลังแห่ง Ostia ไม่หวั่นเกรงศัตรูหน้าไหน", "ฮ่าๆ! เข้ามาเลย ขวาน Armads ของฉันรออยู่!", "บ้าเอ๊ย... ดันประมาทซะได้!", "ฝีมือดีนี่หว่า! มาเป็นสหายร่วมรบกันเถอะ!"),
        ("eliwood", "Eliwood", "Noble of Pherae", "lord_eliwood", False, ["Eliwood"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อัศวินผู้เปี่ยมคุณธรรมและไหวพริบ ผู้นำทัพแห่ง Pherae", "ด้วยดาบเล่มนี้ ฉันขอท้าประลองอย่างสมศักดิ์ศรี!", "ยอมรับในฝีมือเลยครับ...", "พลังของพวกเราเมื่อรวมกันจะไม่มีวันพ่ายแพ้ครับ!"),
        ("ephraim", "Ephraim", "Restoration Prince", "lord_ephraim", False, ["Ephraim"], ["FE08 Mugs (Sacred Stones)"], "เจ้าชายนักรบหอกแห่ง Renais ผู้ไม่เคยรับศึกที่ตัวเองจะแพ้", "ฉันไม่เคยเลือกการต่อสู้ที่ฉันไม่ชนะ!", "แพ้จนได้สินะ... แต่ยังไม่จบแค่นี้หรอก", "หอกของฉันพร้อมทะลวงแนวศัตรูให้เธอแล้ว ลุยกันเลย!"),
        ("eirika", "Eirika", "Princess of Renais", "lord_eirika", False, ["Eirika"], ["FE08 Mugs (Sacred Stones)"], "เจ้าหญิงนักดาบผู้สง่างามและคล่องแคล่ว แฝงความเด็ดเดี่ยว", "โปรดอภัยด้วย แต่ฉันจำเป็นต้องผ่านทางนี้ค่ะ!", "ฉันต้องแข็งแกร่งกว่านี้อีก...", "ขอบคุณค่ะ เรามาร่วมมือกันปกป้องทุกคนนะคะ!"),
        ("roy", "Roy", "Young Lion", "lord_roy", False, ["Roy"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "แม่ทัพหนุ่มผู้ฉลาดเฉลียวและเชี่ยวชาญดาบแห่งไฟ", "แม้ศัตรูจะมากแค่ไหน พวกเราก็จะฝ่าไปให้ได้!", "ยังอ่านเกมขาดไม่พอสินะ...", "ฝากตัวด้วยนะครับ ผมจะวางแผนและสู้เต็มที่!"),
        ("chrom", "Chrom", "Exalt of Ylisse", "lord_chrom", False, ["Chrom"], ["FE13 Mugs (Awakening)"], "เจ้าชายแห่ง Ylisse ผู้สืบทอด Falchion และสานสายสัมพันธ์ทีม", "Anything can change! มาร่วมทดสอบฝีมือกันเถอะ!", "พลาดท่าจนได้... นับถือจริงๆ!", "พันธะของพวกเราคือพลังที่แข็งแกร่งที่สุด มาลุยด้วยกัน!"),
        ("alm", "Alm", "Saint-King", "lord_alm", False, ["Alm"], ["FE02, 15 Mugs (Gaiden, Echoes)"], "วีรบุรุษแห่ง Valentia ผู้ใช้ทั้งดาบและธนูได้อย่างสมบูรณ์แบบ", "ความมุ่งมั่นของฉันไม่มีวันสั่นคลอน!", "แข็งแกร่งมาก... ฉันประมาทไปเอง", "ฉันจะใช้พลังทั้งหมดที่มีช่วยเธอพิชิตด่านต่อไปเอง!"),
        ("micaiah", "Micaiah", "Silver Maiden", "lord_micaiah", False, ["Micaiah"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "หญิงสาวผู้ใช้เวทแสงบริสุทธิ์แห่ง Daein มองเห็นลางสังหรณ์", "แสงแห่งความหวังจะนำทางพวกเราเองค่ะ", "พลังเวทของฉัน... หมดลงแล้ว...", "ให้ฉันช่วยร่ายเวทสนับสนุนกองทัพของคุณนะคะ"),
        ("camilla", "Camilla", "Bewitching Wyvern", "lord_camilla", False, ["Camilla"], ["FE14 Mugs (Fates)"], "เจ้าหญิงผู้ขี่มังกรแห่ง Nohr ใช้ทั้งขวานยักษ์และเวทมืด", "เข้ามากอดพี่สาวหน่อยสิจ๊ะ... หรือจะชิมขวานดี?", "แหม รุนแรงจังเลยนะคะ~", "น่าเอ็นดูจัง ต่อไปนี้พี่จะคอยดูแลเธอเองนะจ๊ะ"),
        ("edelgard", "Edelgard", "Flame Emperor", "lord_edelgard", False, ["Edelgard"], ["FE16 Mugs (Three Houses + Three Hopes)"], "จักรพรรดินีชุดเกราะแดง ผู้เปี่ยมปณิธานและพละกำลังมหาศาล", "จงแสดงให้เห็นว่าเธอมีค่าพอจะเปลี่ยนอนาคต!", "นี่คือผลลัพธ์จากทางเลือกของเธอสินะ...", "ฉันยอมรับในฝีมือของเธอ มาร่วมสร้างยุคใหม่กันเถอะ"),
        ("marth", "Marth", "Hero-King of Altea", "lord_marth", False, ["Marth"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าชายแห่ง Altea ผู้เป็นตำนานต้นกำเนิดแห่ง Fire Emblem", "เพื่อปกป้องผู้บริสุทธิ์ ฉันจะชักดาบ Falchion เล่มนี้ขึ้นมา!", "ความพ่ายแพ้ไม่ใช่จุดจบ... ตราบใดที่ยังมีเพื่อนพ้อง", "พวกเรามาร่วมสร้างตำนานบทใหม่ไปด้วยกันนะ!"),
        ("sigurd", "Sigurd", "Crusader of Chalphy", "lord_sigurd", False, ["Sigurd"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "อัศวินศักดิ์สิทธิ์ผู้ถือดาบ Tyrfing ผู้นำทัพผู้กล้าแห่ง Grannvale", "เพื่อความยุติธรรม ข้าจะไม่ยอมก้มหัวให้ผู้ใด!", "ข้ายังปกป้องคนสำคัญไม่ได้พอสินะ...", "มาร่วมกันฝ่าฟันสมรภูมิข้างหน้าด้วยกันเถอะครับ"),
        ("seliph", "Seliph", "Heir of Light", "lord_seliph", False, ["Seliph"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "บุตรชายแห่ง Sigurd ผู้รวบรวมความหวังและปลดปล่อยแผ่นดิน Jugdral", "แสงแห่งวันใหม่จะไม่มีวันดับสูญ!", "ต้องลุกขึ้นใหม่... เพื่อสหายทุกคนที่เชื่อใจเรา", "พลังของผมขอฝากไว้กับกองทัพของคุณนะครับ"),
        ("leif", "Leif", "Prince of Leonster", "lord_leif", False, ["Leif"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "เจ้าชายนักสู้ผู้ไม่ยอมจำนนต่อโชคชะตาแห่ง Thracia", "ไม่ว่าจะล้มสักกี่ครั้ง พวกเราก็จะยืนหยัดกลับมา!", "ยังอ่อนหัดเกินไป... ต้องฝึกหนักกว่านี้!", "ขอร่วมรบเคียงบ่าเคียงไหล่เพื่อทวงคืนความสงบครับ"),
        ("celica", "Celica", "Princess of Zofia", "lord_celica", False, ["Celica"], ["FE02, 15 Mugs (Gaiden, Echoes)"], "นักบวชสาวผู้สืบสายเลือดราชวงศ์ Zofia เชี่ยวชาญทั้งดาบและเวทมนตร์", "ขอพลังแห่ง Mila โปรดคุ้มครองพวกเราด้วยเถิด!", "พลังเวทยังไม่แกร่งพอสินะคะ...", "ฉันจะขอสู้เคียงข้างคุณ เพื่อนำความสงบกลับมาค่ะ"),
        ("lucina", "Lucina", "Future Witness", "lord_lucina", False, ["Lucina"], ["FE13 Mugs (Awakening)"], "เจ้าหญิงจากอนาคตผู้ถือ Falchion ท้าทายโชคชะตา", "ฉันจะเปลี่ยนอนาคตให้ได้!", "แข็งแกร่งมาก... สมเป็นนักรบแห่งยุคนี้", "ให้ฉันได้สู้เพื่ออนาคตที่สดใสไปพร้อมกับคุณนะคะ"),
        ("zephiel", "Zephiel", "Monarch of Bern", "lord_zephiel", False, ["Zephiel"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "กษัตริย์นักรบผู้กวัดแกว่งดาบมหึมา Eckesachs ด้วยมือเดียว", "จงทดสอบพลังของตนเองต่อหน้าราชาแห่ง Bern!", "ข้าประเมินเจตจำนงของเจ้าต่ำไป...", "ในเมื่อเจ้าชนะใจข้าได้ ข้าก็จะร่วมรบให้ดู"),

        ("seth", "Seth", "Silver Knight", "paladin", False, ["Seth"], ["FE08 Mugs (Sacred Stones)"], "อัศวินพาลาดินในตำนานผู้ปกป้อง Renais ด้วยความสมบูรณ์แบบ", "ขออภัย แต่ผมไม่อาจปล่อยให้ท่านผ่านไปได้ง่ายๆ", "ฝีมือยอดเยี่ยมมาก... สมคำร่ำลือจริงๆ", "เกียรติของอัศวินขอมอบให้แก่กองทัพของท่านครับ"),
        ("titania", "Titania", "Deputy Commander", "paladin_f", False, ["Titania"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "รองผู้บัญชาการกองทหารรับจ้าง Greil ผู้เก่งกาจทั้งขวานและหอก", "ในฐานะรุ่นพี่ ขอทดสอบความพร้อมของเธอหน่อยนะ", "ยอดเยี่ยมมาก! ผ่านเกณฑ์อย่างสวยงามเลย", "ฉันจะคอยหนุนหลังและฝึกฝนทุกคนในทีมเองค่ะ"),
        ("frederick", "Frederick", "Wary Guardian", "great_knight", False, ["Frederick"], ["FE13 Mugs (Awakening)"], "อัศวินเกราะหนักขี่ม้าผู้ทุ่มเทปกป้อง Chrom และพวกพ้อง", "Pick a god and pray! เพื่อความมั่นคงของทัพ!", "ยังป้องกันได้ไม่สมบูรณ์พอ...", "ขอผมเป็นแนวหน้าคอยระวังภัยให้ทุกคนนะครับ"),
        ("xander", "Xander", "Crown Prince", "dark_knight", False, ["Xander", "Camus"], ["FE14 Mugs (Fates)", "FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าชายอัศวินดำผู้ใช้ทั้งดาบและเวทมืดบนหลังอาชาทมิฬ", "จงแสดงความกล้าต่อหน้าอัศวินแห่ง Nohr!", "สมเป็นคู่ต่อสู้ที่น่านับถือ...", "ดาบและอาชาของข้าขอร่วมศึกเคียงข้างเจ้า"),
        ("camus", "Camus", "Sable Knight", "gold_knight", False, ["Camus"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "อัศวินทองคำแห่ง Grust เจ้าของหอกศักดิ์สิทธิ์ Gradivus", "ผู้ใดขวางทาง Gradivus จงเตรียมรับแรงปะทะ!", "สมเป็นนักรบผู้คู่ควร... ข้าขอยอมรับ", "ในนามแห่งเกียรติยศ ข้าจะคุ้มครองกองทัพนี้เอง"),
        ("lachesis", "Lachesis", "Lioness of Nordion", "master_knight", False, ["Lachesis", "Nanna"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "เจ้าหญิงนักรบแห่ง Nordion ผู้เชี่ยวชาญอาวุธและเวทมนตร์ทุกแขนง", "อย่ามองว่าข้าเป็นเพียงสตรีเชียว!", "ฝีมือดีนี่... ข้าประมาทไปเอง", "ตราบใดที่ท่านยืนหยัด ข้าก็จะร่วมรบด้วย"),

        ("caellach", "Caellach", "Tiger Eye", "warrior", False, ["Caellach"], ["FE08 Mugs (Sacred Stones)"], "แม่ทัพขวานและธนูแห่ง Grado ผู้ทะเยอทะยาน", "หลบไปซะ! ฉันกำลังจะขึ้นเป็นราชา!", "บ้าชะมัด... ความฝันของฉัน...", "เฮอะ ถ้านายแกร่งขนาดนี้ ฉันขอตามฝั่งนายดีกว่า"),
        ("hawkeye", "Hawkeye", "Desert Guardian", "berserker", False, ["Hawkeye", "Dart"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ผู้พิทักษ์ทะเลทราย Nabata ผู้สงบนิ่งและขวานทรงพลัง", "ทะเลทรายแห่งนี้ไม่ต้อนรับผู้ไร้จิตใจที่แน่วแน่...", "พายุทรายยอมสยบต่อพลังของเจ้าแล้ว", "ข้าจะขอเดินคุ้มกันเจ้าข้ามสมรภูมินี้เอง"),
        ("fergus", "Fergus", "Freeblade Gladiator", "gladiator", False, ["Fergus", "Eyvel", "Othin"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "นักสู้แกลดิเอเตอร์ผู้มากประสบการณ์จากสนามประลอง", "เข้ามาเลย! นี่แหละการต่อสู้ที่ฉันรออยู่!", "ฮ่าๆ เจ็บจี๊ดเลยแฮะ!", "มีของดีนี่หว่า ไปลุยด้วยกันหน่อยเป็นไง!"),
        ("dart", "Dart", "Sea Rover", "pirate", False, ["Dart", "Fargus"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "โจรสลัดแห่งท้องทะเลผู้ซื่อสัตย์ต่อพวกพ้อง", "เตรียมรับขวานของสลัดทะเล Badon ไปกินซะ!", "โอ๊ย โดนซัดซะจมเรือเลยแฮะ!", "ขึ้นเรือมาด้วยกันเถอะ เดี๋ยวฉันนำทางให้เอง!"),
        ("rinkah", "Rinkah", "Scion of Flame", "oni_chieftain", False, ["Rinkah", "Oboro"], ["FE14 Mugs (Fates)"], "นักรบเผ่าเพลิง Oni Chieftain ผู้แข็งแกร่งดุจภูผาไฟ", "เปลวไฟแห่งเผ่า Oni จะแผดเผาเจ้า!", "ร้อนแรงใช้ได้นี่... ฉันยอมรับ", "ถ้าไม่รังเกียจ ฉันจะช่วยฟาดศัตรูให้เอง"),
        ("geese", "Geese", "Merchant Captain", "swashbuckler", False, ["Geese", "Batta"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "กัปตันนักดาบ-ขวานผู้รักการผจญภัยแห่งหมู่เกาะตะวันตก", "ล่องเรือฝ่าพายุมาเจอคู่ปรับดีๆ แบบนี้ คุ้มจริงๆ!", "ท่าจะขาดทุนยับเลยแฮะรอบนี้...", "ร่วมมือกันลุยดีกว่า กำไรงามแน่นอน!"),

        ("pent", "Pent", "Mage General", "sage", False, ["Pent"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มหาจอมเวทแห่ง Etruria ผู้คุมทุกสมรภูมิด้วยความสงบนิ่ง", "เวทมนตร์ที่แท้จริงต้องการสติและปัญญาเสมอ", "นับเป็นศาสตร์การต่อสู้ที่น่าทึ่งมากครับ", "ให้ผมช่วยวิเคราะห์และสนับสนุนจากแนวหลังนะครับ"),
        ("lilina", "Lilina", "Firebrand of Ostia", "sage_f", False, ["Lilina"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ธิดาแห่ง Hector จอมเวทเพลิงสาวที่มีพลังเวท Forblaze มหาศาล", "ไฟแห่งความกล้าหาญของฉันไม่มีวันมอดดับค่ะ!", "ว้าย... ควบคุมเปลวไฟไม่อยู่ซะแล้ว", "มาร่วมลุยด้วยกันนะคะ ฉันจะเสกเวทไฟช่วยเต็มที่เลย!"),
        ("reinhardt", "Reinhardt", "Thunder's Fist", "mage_knight", False, ["Reinhardt"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "จอมเวทขี่ม้าแห่ง Friege เจ้าของคัมภีร์สายฟ้าคู่ Dire Thunder", "เวทมนตร์คือทุกสิ่ง! (Magic is everything!)", "เหนือฟ้ายังมีฟ้า... น่ายกย่องจริงๆ", "ให้สายฟ้าแห่ง Dire Thunder ช่วยเปิดทางให้ท่านนะครับ"),
        ("aversa", "Aversa", "Shadow Flier", "dark_flier", False, ["Aversa"], ["FE13 Mugs (Awakening)"], "จอมเวทเพกาซัสดำผู้ร่ายเวทจากบนเวหาได้อย่างสง่างาม", "ฮิๆ ลองหลบเวทมนตร์จากบนฟ้าดูสิจ๊ะ~", "แหม... เล่นเอาปีกสั่นเลยนะจ๊ะ", "น่าสนุกดีนี่ ให้ฉันบินป่วนศัตรูให้ไหมล่ะ?"),
        ("lewyn", "Lewyn", "Wandering Wind", "archsage", False, ["Lewyn"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "มหาจอมเวทผู้ครอบครองเวทสายลมต้องห้าม Forseti แห่ง Silesse", "สายลมแห่ง Forseti ไม่เคยรอใครหรอกนะ!", "โอ๊ะโอ... ลมดันพัดย้อนกลับมาโดนซะได้", "โลกนี้กว้างใหญ่ การเดินทางร่วมกับเธอน่าจะสนุกดีแฮะ"),
        ("arvis", "Arvis", "Emperor of Flame", "battle_mage", False, ["Arvis"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "จอมเวทศึกแห่ง Velthomer ผู้คุมทั้งดาบและเปลวเพลิง Valflame", "เปลวเพลิง Valflame จะเผาผลาญทุกความลังเล!", "คำนวณหมากนี้พลาดไปจริงๆ...", "หากวิสัยทัศน์ของเราตรงกัน ข้าจะร่วมมือกับเจ้า"),
        ("robin", "Robin", "High Deliverer", "tactician", False, ["Robin"], ["FE13 Mugs (Awakening)"], "นักวางแผนอัจฉริยะแห่งกองทัพ Shepherds ผู้ใช้ทั้งดาบและตำราเวท", "It's time to tip the scales! แผนนี้ชนะแน่นอน!", "อืม... ต้องคำนวณกลยุทธ์ใหม่ซะแล้ว", "มาร่วมกันวางแผนคว้าชัยชนะในทุกสมรภูมิกันเถอะ!"),

        ("innes", "Innes", "Prince of Frelia", "sniper", False, ["Innes"], ["FE08 Mugs (Sacred Stones)"], "เจ้าชายนักแม่นธนูแห่ง Frelia ผู้มั่นใจในทักษะขั้นเทพ", "หึ คิดว่าตัวเองเล็งแม่นกว่าฉันงั้นเหรอ?", "เป็นไปไม่ได้... ลูกธนูของฉันพลาดเป้าได้ยังไง...", "ถือว่าฉันมาช่วยสอนวิธีใช้ธนูที่ถูกต้องให้ก็แล้วกัน"),
        ("louise", "Louise", "Lady of Reglay", "sniper_f", False, ["Louise"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "เลดี้นักแม่นธนูผู้สง่างาม คู่ใจของจอมเวท Pent", "ขออภัยด้วยนะคะ แต่ลูกธนูนี้จะไม่พลาดเป้าค่ะ", "อุ๊ย... มือสั่นไปนิดเดียวเองค่ะ", "การมีเพื่อนพ้องที่ไว้ใจได้ช่างวิเศษจริงๆ ค่ะ"),
        ("beck", "Beck", "Wooden Cavalry", "ballista", False, ["Jeorge", "Gordin"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "พลปืนใหญ่ธนู Ballista ผู้ยิงถล่มศัตรูจากระยะไกลสุดสายตา", "ตั้งพิกัดพร้อม! เตรียมรับแรงยิงจากปืนใหญ่ธนู!", "เครื่องยิงขัดข้องจนได้!", "ให้ผมยิงปูพรมสนับสนุนจากแนวหลังให้เองครับ!"),
        ("claude", "Claude", "Scheming Bowman", "ranger", False, ["Claude"], ["FE16 Mugs (Three Houses + Three Hopes)"], "ผู้นำบ้าน Golden Deer ผู้ใช้ธนูบนหลังม้าอย่างพริ้วไหว", "เล็งจากมุมอับสายตาแบบนี้... พลาดยากนะบอกเลย!", "โอ้โห โดนสวนเข้าเต็มๆ เลยแฮะ!", "กลยุทธ์ของเธอน่าสนใจดีนี่ ร่วมทีมกันยาวๆ เลยนะ!"),
        ("brave_lyn", "Sacae Lyn", "Brave Lady", "brave_nomad", False, ["Lyn"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ตำนานแห่งทุ่งหญ้า Sacae บนหลังอาชาพร้อมคันธนู Mulagir", "สายลมและลูกธนูแห่ง Sacae จะไม่มีวันพลาดเป้า!", "ยอดเยี่ยมมาก... สมเป็นนักรบผู้แข็งแกร่ง", "ฉันจะควบม้ายิงคุ้มกันให้ตลอดเส้นทางเอง!"),
        ("takumi", "Takumi", "Prince of Hoshido", "marksman", False, ["Takumi"], ["FE14 Mugs (Fates)"], "เจ้าชายนักธนูแห่ง Hoshido ผู้ถือครองคันธนูเทพ Fujin Yumi", "อย่ามาดูถูกฝีมือธนูของฉันนะ!", "บ้าจริง... โดนอ่านทางออกจนได้!", "ถ้ายอมรับฝีมือฉัน ฉันก็จะช่วยยิงสนับสนุนให้ก็ได้"),

        ("cath", "Cath", "Master Thief", "thief", False, ["Cath", "Matthew"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "จอมโจรสาวจอมแสบผู้คล่องแคล่ว ว่องไวเกินใคร", "ขอยืมสมบัติในกระเป๋านายหน่อยนะ~!", "ว้าย! เกือบหนีไม่ทันแน่ะ!", "ถ้าแบ่งทองให้ดีๆ ฉันจะช่วยล้วงจุดอ่อนศัตรูให้!"),
        ("colin", "Matthew", "Ostia Spy", "rogue", False, ["Matthew", "Legault"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "สายลับและจอมโจรผู้เชี่ยวชาญการปลดล็อกทุกสถานการณ์", "เงียบเชียบ รวดเร็ว นั่นแหละงานของฉัน", "พลาดท่าซะได้... เดี๋ยวนี้เก่งกันจริงๆ", "ถ้าต้องการหูตาในสนามรบ เรียกใช้ฉันได้เลย"),
        ("anna_rogue", "Anna", "Trickster Merchant", "trickster", False, ["Anna"], ["Cameo Characters (Anna and Jake)"], "แม่ค้าสาวผู้รอบรู้ทุกมิติ ใช้ทั้งมีดและเวทหลอกล่อได้คล่อง", "จ่ายมาเป็น Gold หรือความมั่นใจดีล่ะ?", "โอ๊ะ! ขาดทุนซะแล้ว!", "เพื่อโปรโมชั่นสุดคุ้ม ฉันจะร่วมทีมด้วยเป็นกรณีพิเศษ!"),
        ("felicia", "Felicia", "Devoted Maid", "maid", False, ["Felicia"], ["FE14 Mugs (Fates)"], "เมดสาวนักสู้ผู้ทุ่มเท แม้ซุ่มซ่ามบ้างแต่สู้ไม่ถอย", "We've got trouble! เดี๋ยวฉันจัดการให้เองค่ะ!", "ว้าย— จานหล่นหมดแล้วค่ะ!", "ขอให้ฉันได้คอยดูแลทีมของคุณนะคะ!"),

        ("nephenee", "Nephenee", "Fierce Lancer", "soldier", False, ["Nephenee"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "พลหอกสาวจากชนบท ผู้เงียบขรึมแต่แม่นยำดุจสายฟ้า", "...อย่าดูถูกพลหอกเชียวนะ", "อึก... หอกหนักชะมัด...", "...ฉันถนัดสู้มากกว่าพูด ถ้าไม่รังเกียจก็ไปด้วยกันนะ"),
        ("aran", "Oboro", "Fashion Halberdier", "halberdier", False, ["Oboro", "Share"], ["FE14 Mugs (Fates)", "FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ยอดพลหอกผู้สง่างามแห่ง Hoshido แทงทะลุเกราะศัตรู", "หอกของฉันไม่เคยพลาดเป้า!", "อึก... ชุดเปื้อนฝุ่นหมดเลย!", "ขอให้ฉันได้จัดแนวหน้าให้เรียบร้อยนะคะ!"),
        ("dimitri", "Dimitri", "Savior King", "sentinel", False, ["Dimitri"], ["FE16 Mugs (Three Houses + Three Hopes)"], "กษัตริย์นักรบหอกแห่ง Faerghus ผู้มีพลังมหาศาล", "จงหลีกทางไป... อย่ามาขวางเส้นทางนี้!", "...พลังของเธอน่าทึ่งมาก", "หอกเล่มนี้ขออุทิศเพื่อปกป้องสหายทุกคน"),
        ("lukas", "Lukas", "Calm Tactician", "spartan", False, ["Lukas", "Forsyth"], ["FE02, 15 Mugs (Gaiden, Echoes)"], "อัศวินหอกเกราะกล้าแห่ง Deliverance ผู้เยือกเย็นเสมอ", "ตั้งแนวโล่ให้มั่น... และแทงสวนกลับอย่างเยือกเย็น", "ประเมินพลังของคุณต่ำไปจริงๆ", "ให้ผมช่วยยืนตรึงแนวหน้าให้นะครับ"),
        ("kain", "Aran", "Crimson Dragoon", "dragoon", False, ["Aran", "Ephraim"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)", "FE08 Mugs (Sacred Stones)"], "นักรบมังกรหอกกระโดดโจมตีจากเวหา", "รับแรงพุ่งทะยานจากท้องฟ้าไปซะ!", "ลงจอดพลาดท่าจนได้...", "ขอร่วมทะลวงแนวข้าศึกไปกับกองทัพด้วยครับ!"),

        ("amelia", "Amelia", "Recruit Armor", "knight", False, ["Amelia"], ["FE08 Mugs (Sacred Stones)"], "สาวน้อยในชุดเกราะหนักผู้มุ่งมั่นจะแข็งแกร่งให้ได้", "ชุดเกราะนี้หนักก็จริง แต่ฉันไม่ถอยเด็ดขาดค่ะ!", "แฮ่ก... เกราะหนักจนขยับไม่ไหวแล้ว...", "ฉันจะคอยเป็นกำแพงเหล็กป้องกันทุกคนให้เองค่ะ!"),
        ("zelgius", "Zelgius", "Peerless General", "general", False, ["Zelgius"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "แม่ทัพใหญ่แห่ง Begnion ผู้เปี่ยมด้วยเกียรติและวิชาดาบ-หอก", "จงแสดงความสามารถทั้งหมดของเจ้าออกมา", "ยอดเยี่ยมมาก... น่าชื่นชมจริงๆ", "ภายใต้คำสั่งของท่าน ข้าจะไม่แพ้ใครหน้าไหน"),
        ("black_knight", "Black Knight", "Armored Terror", "baron", False, ["Black Knight"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "อัศวินเกราะดำลึกลับเจ้าของดาบ Alondite และทักษะ Eclipse", "...ผู้ใดจักอาจหาญมาท้าทายคมดาบแห่งข้า", "...คู่ควรที่จะมีชีวิตอยู่ต่อไป", "...ข้าจะรอดูศักยภาพของเจ้าในสมรภูมิถัดไป"),

        ("florina", "Florina", "Shy Flier", "pegasus_knight", False, ["Florina", "Shanna"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อัศวินเพกาซัสสาวขี้อาย เพื่อนรักของ Lyn ที่บินคล่องแคล่ว", "ถ-ถึงจะประหม่า แต่ Huey กับฉันจะพยายามค่ะ!", "ว้าย! ตกใจหมดเลยค่ะ!", "อยู่ใกล้ๆ ทุกคนแล้วอุ่นใจขึ้นเยอะเลยค่ะ!"),
        ("tana", "Tana", "Winged Princess", "falcoknight", False, ["Tana"], ["FE08 Mugs (Sacred Stones)"], "เจ้าหญิงเพกาซัสแห่ง Frelia บินโฉบเร็วและหลบหลีกเป็นเลิศ", "ลมบนฟ้าเป็นใจให้ฉันแล้วค่ะ!", "ว้าย! เสียการทรงตัวจนได้!", "ให้ฉันช่วยสอดแนมจากบนฟ้านะคะ!"),
        ("elincia", "Elincia", "Queen of Crimea", "harrier", False, ["Elincia"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ราชินีแห่ง Crimea ผู้โบยบินพร้อมหอกและเวทมนตร์บนหลังเพกาซัส", "เพื่อประชาชนแห่ง Crimea ฉันจะก้าวไปข้างหน้าค่ะ!", "ยังต้องเรียนรู้ให้มากกว่านี้อีกค่ะ...", "ความเข้มแข็งของเธอเป็นความหวังให้ฉันได้เสมอค่ะ!"),
        ("haar", "Haar", "Napping Wyvern", "wyvern_rider", False, ["Haar"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "อัศวินมังกรมากฝีมือผู้รักการงีบหลับแต่ไร้เทียมทานบนฟ้า", "หาว... ขอจบศึกนี้ไวๆ จะได้ไปงีบต่อนะ", "โอ๊ะ ตื่นเต็มตาเลยแฮะ...", "งานสบายๆ แบบนี้ขอติดสอยห้อยตามไปด้วยคนนะ"),
        ("cormag", "Cormag", "Grado Wyvern", "wyvern_lord", False, ["Cormag"], ["FE08 Mugs (Sacred Stones)"], "อัศวินมังกรผู้ทรนงแห่ง Grado พร้อมหอกทะลวงเกราะ", "จงหลบไปเสีย ถ้าไม่อยากโดนมังกรของฉันขย้ำ!", "เป็นนักรบที่น่านับถือ... ฉันยอมรับ", "ตั้งแต่วันนี้ หอกของฉันจะรับใช้คำสั่งของเธอ"),
        ("valter", "Valter", "Moonstone", "wyvern_knight", False, ["Valter"], ["FE08 Mugs (Sacred Stones)"], "แม่ทัพมังกรกระหายศึกแห่ง Grado ผู้ทะลวงเกราะในพริบตา", "ฮ่าๆ! มาเป็นเหยื่ออันโอชะของข้าเสียดีๆ!", "น่าเจ็บใจนัก... เจ้าหนอนแมลง!", "หึ น่าสนุกดีนี่ ข้าจะช่วยฉีกแนวศัตรูให้เอง"),
        ("minerva", "Minerva", "Red Dragoon", "malig_queen", False, ["Minerva"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าหญิงอัศวินมังกรแดงแห่ง Macedon ผู้ถือขวาน Hauteclere", "จงประจักษ์แก่ความเกรียงไกรแห่งกองพลมังกรแดง!", "ปีกมังกรถูกสกัดจนได้... แต่ใจข้าไม่ยอมแพ้", "เพื่อความสงบสุขของแผ่นดิน เรามาสู้ร่วมกันเถอะ"),
        ("cherch", "Cherche", "Wyvern Caretaker", "griffon_lord", False, ["Cherche", "Cordelia"], ["FE13 Mugs (Awakening)"], "อัศวินสัตว์เทวะผู้ควบมังกร-กริฟฟอนอย่างสง่างาม", "Minerva น้อย หิวแล้วใช่ไหมจ๊ะ? ศัตรูอยู่ตรงหน้าแล้ว!", "ว้าย! เผลอใจลอยไปหน่อยค่ะ", "สัตว์คู่หูของฉันพร้อมบินลาดตระเวนให้แล้วค่ะ!"),

        ("lucius", "Lucius", "Serene Monk", "monk", False, ["Lucius"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักบวชผู้สุภาพอ่อนโยน ผู้ร่ายเวทแสงบริสุทธิ์", "ขอแสงสว่างจงนำทางจิตใจของคุณด้วยเถิดครับ", "อา... แสงสว่างกำลังเลือนหายไป...", "ผมขอร่วมเดินทางเพื่อคอยเยียวยาและช่วยเหลือทุกคนนะครับ"),
        ("serra", "Serra", "Ostian Cleric", "cleric", False, ["Serra"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักบวชสาวสุดมั่นแห่ง Ostia ผู้ร่าเริงและใช้เวทแสงป้องกันตัว", "โฮะๆ! รู้สึกเป็นเกียรติไหมที่ได้สู้กับฉันน่ะ!", "เอ๊ะ!? เมื่อกี้ไม่นับนะ!", "โชคดีของพวกเธอแล้วล่ะที่มีฉันมาร่วมทีมด้วย!"),
        ("artur", "Artur", "Monk of Renais", "bishop", False, ["Artur", "Moulder"], ["FE08 Mugs (Sacred Stones)"], "นักปราชญ์เวทแสงผู้ปราบปีศาจและอันเดดแห่ง Magvel", "ด้วยแสงศักดิ์สิทธิ์ ขอจงสลายความมืดมิด!", "พลังศักดิ์สิทธิ์ยังไม่กล้าแกร่งพอ...", "ผมจะคอยส่องแสงนำทางให้ทุกคนในทีมครับ!"),
        ("lissa", "Lissa", "Sprightly Cleric", "war_cleric", False, ["Lissa", "Maribelle"], ["FE13 Mugs (Awakening)"], "เจ้าหญิงจอมแก่นแห่ง Ylisse ที่หันมาควงขวานหนักและเวทแสง", "ฉันไม่ใช่เจ้าหญิงบอบบางนะ จะหวดให้ดูเลย!", "โอ๊ย... ขวานหนักเกินไปหน่อยแฮะ!", "เย้! ได้ลุยแนวหน้ากับทุกคนแล้ว!"),
        ("clarine", "Clarine", "Reglay Noble", "troubadour", False, ["Clarine", "Priscilla"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "เลดี้สูงศักดิ์ผู้ขี่ม้าขาวพร้อมดาบและเวทแสงรักษา", "อย่าเข้ามาใกล้ม้าของฉันนะคะ!", "น่าอับอายที่สุดเลยค่ะ!", "ถือว่าเป็นเกียรติที่ได้ร่วมขบวนทัพด้วยนะคะ"),
        ("larachel", "L'Arachel", "Peerless Valkyrie", "valkyrie", False, ["L'Arachel"], ["FE08 Mugs (Sacred Stones)"], "เจ้าหญิงผู้พิทักษ์ความยุติธรรมแห่ง Rausten ผู้พกความมั่นใจเกินร้อย", "ในนามแห่งแสงศักดิ์สิทธิ์ ข้า L'Arachel มาปราบอธรรมแล้ว!", "โอ๊ะ! นี่มันการถอยทางยุทธวิธีเท่านั้นนะค๊า!", "จงภูมิใจเถิด ที่ได้วีรสตรีอย่างฉันร่วมขบวนทัพ!"),

        ("sophia", "Sophia", "Nabata Prophet", "shaman", False, ["Sophia", "Ewan"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "หญิงสาวลูกครึ่งมังกรแห่ง Arcadia ผู้มองเห็นอนาคต", "...ฉันสัมผัสได้ถึงเงามืดข้างหน้า", "...ต้องฝึกฝนพลังเวทอีกหน่อย", "...ให้ฉันร่วมเดินเคียงข้างเพื่อปกป้องอนาคตนะคะ"),
        ("canas", "Canas", "Dark Scholar", "druid", False, ["Canas"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักปราชญ์แว่นตากลมผู้หลงใหลศาสตร์เวทมืดโบราณ", "ศาสตร์มืดเป็นเพียงความรู้ ขึ้นอยู่กับผู้ใช้ต่างหากครับ", "โอ้... นี่เป็นกรณีศึกษาที่น่าทึ่งมาก!", "ความรู้จากตำราของผมน่าจะเป็นประโยชน์ต่อการสอบนะครับ!"),
        ("knoll", "Knoll", "Grado Summoner", "summoner", False, ["Knoll"], ["FE08 Mugs (Sacred Stones)"], "นักปราชญ์แห่ง Grado ผู้อัญเชิญวิญญาณและควบคุมศาสตร์มืด", "ศาสตร์มืดไม่ใช่อันตราย หากผู้ถือครองมีสติปัญญา", "ความมืดกลืนกินคำนวณพลาดไปแล้ว...", "ความรู้ด้านเวทมืดของผม น่าจะเป็นประโยชน์กับคุณนะครับ"),
        ("sonia", "Sonia", "Cruel Enchantress", "arcanist", False, ["Sonia"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักเวทหญิงผู้ทรงเสน่ห์และลึกลับแห่งองค์กร Black Fang", "พวกมนุษย์อ่อนแอก็ควรยอมจำนนต่อเวทมนตร์สิ~", "อึก... รังเกียจความพ่ายแพ้แบบนี้ที่สุด!", "ถ้าผลประโยชน์ตรงกัน ข้าจะช่วยใช้พลังเวทให้ก็ได้"),
        ("lyon", "Lyon", "Demon Prince", "necromancer", False, ["Lyon"], ["FE08 Mugs (Sacred Stones)"], "เจ้าชายนักปราชญ์แห่ง Grado ผู้ศึกษาศิลาศักดิ์สิทธิ์เพื่อช่วยผู้คน", "ถ้าเพื่อปกป้องอนาคต ต่อให้ต้องใช้ศาสตร์ต้องห้าม ข้าก็จะทำ!", "เอริก้า... เอฟราอิม... ข้าขอโทษ...", "พลังของข้าขอมอบให้เพื่อช่วยให้ทุกคนรอดพ้นหายนะ"),

        ("caspar", "Caspar", "Fierce Brawler", "brawler", False, ["Caspar", "Balthus"], ["FE16 Mugs (Three Houses + Three Hopes)"], "นักสู้สายหมัดเลือดร้อน ผู้พุ่งเข้าใส่ศัตรูแบบไม่กลัวใคร", "หมัดเดียวจอด! เข้ามาเลย!", "โอ๊ย เจ็บแฮะ! แต่ยังไหว!", "มีเรื่องสนุกๆ ที่ไหน เรียกฉันไปลุยด้วยเลย!"),
        ("corrin", "Corrin", "Dragon Fang", "grappler", False, ["Corrin"], ["FE14 Mugs (Fates)"], "ทายาทสายเลือดมังกรผู้เชี่ยวชาญการต่อสู้ระยะประชิดและกรงเล็บ", "ฉันจะเลือกเส้นทางที่ปกป้องทุกคนให้ได้!", "ยังไม่ยอมแพ้แค่นี้หรอก...", "มาสู้ร่วมกันเพื่อวันพรุ่งนี้ที่ดีกว่าเถอะ!"),

        ("tethys", "Tethys", "Enchanting Dancer", "fan_dancer", False, ["Tethys"], ["FE08 Mugs (Sacred Stones)"], "นักเต้นสาวแห่งคณะ Gerik ช่วยเสริมขวัญกำลังใจให้ทัพ", "มาดูจังหวะก้าวของฉันสิคะ~", "โอ๊ะ... สะดุดจังหวะซะได้", "มีนักเต้นคอยให้กำลังใจ ทีมของคุณจะคึกคักขึ้นเยอะเลยค่ะ!"),
        ("elffin", "Elffin", "Royal Bard", "fan_bard", False, ["Elffin", "Lewyn"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)", "FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "กวีผู้สุขุมแห่ง Etruria ผู้ขับขานบทเพลงแห่งปัญญาและกลยุทธ์", "บทเพลงนี้ขอส่งพลังใจให้แก่นักรบผู้กล้า", "ท่วงทำนองสะดุดไปชั่วครู่...", "ให้เสียงพิณของผมช่วยผ่อนคลายระหว่างทบทวนตำรานะครับ"),
        ("azura", "Azura", "Songstress Muse", "fan_muse", False, ["Azura"], ["FE14 Mugs (Fates)"], "เจ้าหญิงแห่งสายน้ำ ผู้ขับร้องบทเพลง Lost in Thoughts All Alone", "You are the ocean's gray waves... จงสงบลงเสียเถิด", "เสียงเพลงขาดห้วงไปเสียแล้ว...", "ให้บทเพลงของฉันคอยปกป้องคุณนะคะ"),
        ("moogle", "Mog", "Kupopo Lancer", "fan_moogle", False, ["Nino", "Fae"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "อัศวินมูเกิ้ลตัวจิ๋วสุดน่ารักจากต่างมิติ พกหอกแสงและเวทฟื้นฟู (Fan-Anim)", "คุโป๊ะ! อย่าดูถูกมูเกิ้ลตัวจิ๋วนะคุโป๊ะ!", "คุโป๊ะ... มึนหัวจังเลย...", "พาฉันไปด้วยสิคุโป๊ะ! ช่วยหาสมบัติเก่งนะ!"),

        ("myrrh", "Myrrh", "Great Dragon", "manakete", False, ["Myrrh"], ["FE08 Mugs (Sacred Stones)"], "มังกรสาวในร่างเด็กน้อย ผู้ถือครอง Dragonstone อันทรงพลัง", "ฉันสัมผัสได้ถึงไอแห่งความมืด... ต้องหยุดมันให้ได้ค่ะ!", "พลังมังกรของฉัน... ยังไม่เพียงพอ...", "อยู่ด้วยกันแล้วรู้สึกอบอุ่นจังค่ะ ฉันจะปกป้องทุกคนเอง!"),
        ("tiki", "Tiki", "Voice of the Divine", "divine_dragon", False, ["Tiki"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าหญิงมังกรเทพศักดิ์สิทธิ์ผู้ตื่นจากการหลับใหลนับพันปี", "อย่ามารบกวนเวลางีบของติ๊กินะ!", "ง่วงจัง... พลังมังกรหมดซะแล้ว", "อยู่กับทุกคนแล้วไม่เหงาเลย ให้ติ๊กิช่วยด้วยคนนะ!"),
        ("selkie", "Selkie", "Playful Kitsune", "kitsune", False, ["Azura", "Ninian"], ["FE14 Mugs (Fates)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "จิ้งจอกเก้าหางแสนซน ความเร็วสูงมากและหลบหลีกยอดเยี่ยม", "มาเล่นไล่จับกันเถอะ! จับให้ทันนะ!", "แง้ โดนจับตัวจนได้!", "สนุกจังเลย! ขอวิ่งเล่นในทีมของเธอด้วยนะ!"),
        ("nailah", "Nailah", "Wolf Queen", "wolf_laguz", False, ["Petrine", "Titania"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ราชินีเผ่าหมาป่า Wolf Laguz ผู้รวดเร็วและสังหารในพริบตา", "ก้าวเข้ามาในอาณาเขตของข้า ก็ต้องพร้อมรับคมเขี้ยว!", "หึ น่าสนใจดีนี่...", "การล่ากับเจ้าดูท่าจะสนุกไม่น้อย ข้าไปด้วยคน"),

        ("beatrix", "Beatrix", "Rose of May", "fan_beatrix", False, ["Celica", "Lucina"], ["FE02, 15 Mugs (Gaiden, Echoes)", "FE13 Mugs (Awakening)"], "อัศวินหญิงในตำนาน (Fan-Anim FF9) ผู้ใช้ดาบและเวทศักดิ์สิทธิ์", "ดาบของฉันไม่เคยปราณีผู้ที่ไร้ความมุ่งมั่น!", "น่าทึ่ง... นานแค่ไหนแล้วนะที่ไม่ได้สู้เต็มที่แบบนี้", "ดาบของฉันขอร่วมพิชิตศัตรูเคียงข้างเธอ"),
        ("sephiroth", "Sephiroth", "One-Winged Angel", "fan_sephiroth", False, ["Sephiroth"], ["Non-FE Properties/Final Fantasy", "Non-FE Properties"], "นักดาบคาตานะยาวระดับตำนาน (Fan-Anim FF7) ท่าฟันสุดอลังการ", "จงแสดงพลังของเธอออกมาให้ฉันเห็น...", "...ไม่เลวเลยนี่", "น่าสนุกดี... ฉันจะร่วมเดินหมากเกมนี้ด้วย"),
        ("youli", "Youli", "Starlight Princess", "fan_youli", False, ["Nino", "Fae"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "สาวน้อยเวทมนตร์ Fan-Animation ท่าไม้ตายแสงดาวสีชมพูสุดน่ารัก", "พลังแห่งดวงดาวจะไม่ยอมแพ้หรอกค่ะ!", "ว้า~ พลังเวทหมดซะแล้ว!", "เย้! มาผจญภัยด้วยกันนะ เดี๋ยวฉันเสกพลังให้เอง!"),
        ("nuibaba", "Nuibaba", "Arcane Witch", "fan_witch", False, ["Aversa", "Tharja"], ["FE13 Mugs (Awakening)"], "แม่มดจอมเวทมืดสายควบคุมมิติ (Fan-Anim)", "ฮิๆ ลองลิ้มรสเวทต้องห้ามของข้าดูสิ!", "เป็นไปไม่ได้... มนตราของข้าถูกทำลาย!", "น่าสนใจดีนี่... ข้าจะยอมช่วยเจ้าสักพักก็แล้วกัน"),

        ("heracles", "Heracles", "Mythic Berserker", "heracles", False, ["Duma", "Bartre"], ["FE02, 15 Mugs (Gaiden, Echoes)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ยอดนักรบคลั่งระดับตำนาน (Fan-Anim Fate) พละกำลังทลายภูผา", "ก๊าซซซซ—!!", "...กรรร...", "...พยักหน้ายอมรับในพลังของคุณ"),
        ("artoria", "Artoria", "King of Knights", "artoria", False, ["Eirika", "Celica"], ["FE08 Mugs (Sacred Stones)", "FE02, 15 Mugs (Gaiden, Echoes)"], "ราชันย์อัศวินหญิง (Fan-Anim Fate Saber) เจ้าของดาบศักดิ์สิทธิ์ Excalibur", "ขอถาม... เจ้าคือมาสเตอร์ของข้าใช่หรือไม่!", "ดาบศักดิ์สิทธิ์มิอาจปล่อยวางความมุ่งมั่น...", "ดาบแห่งคำมั่นสัญญานี้จะปกป้องเจ้าจนถึงที่สุด"),
        ("miku", "Hatsune Miku", "Virtual Diva", "miku", False, ["Tethys", "Nino"], ["FE08 Mugs (Sacred Stones)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "นักร้องสาวเสียงสังเคราะห์ข้ามมิติ (Fan-Anim) โจมตีด้วยจังหวะดนตรี", "มาเริ่มไลฟ์คอนเสิร์ตกลางสมรภูมิกันเลยค่ะ!", "แง~ เสียงเพี้ยนไปนิดเดียวเอง!", "เสียงเพลงของฉันจะคอยเชียร์ให้คุณจำแม่นทุกข้อเลยค่ะ!"),
        ("orochi", "Orochi", "Hoshidan Diviner", "diviner", False, ["Orochi", "Sonia"], ["FE14 Mugs (Fates)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "โหรสาวแห่ง Hoshido ผู้ร่ายมนตร์ยันต์ทำนายโชคชะตา", "ไพ่ทำนายบอกว่า... ชัยชนะอยู่ข้างฉันแน่นอน!", "เอ๊ะ? ไพ่ทำนายกลับหัวซะงั้น!", "ดวงของเธอสดใสมากเลยนะ ขอร่วมเดินทางด้วยคนสิ!"),
        ("sakura_miko", "Sakura", "Shrine Miko", "miko", False, ["Sakura", "Nino"], ["FE14 Mugs (Fates)", "FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มิโกะสาวผู้พิทักษ์ศาลเจ้า ร่ายเวทแสงบริสุทธิ์ปัดเป่าสิ่งชั่วร้าย", "ขอคำอธิษฐานจงกลายเป็นพลังคุ้มครองค่ะ!", "อ๊ะ... ยันต์ปลิวหลุดมือซะแล้วค่ะ", "ฉันจะคอยสวดอวยพรให้การทบทวนราบรื่นนะคะ!"),
        ("angela", "Seraphina", "Celestial Seraph", "angel", False, ["Micaiah", "Lucius"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ทูตสวรรค์ปีกขาว (Fan-Anim) ผู้ร่ายเวทแสงศักดิ์สิทธิ์จากสรวงสวรรค์", "แสงสวรรค์จะชำระล้างความมืดให้สิ้น!", "ปีกแห่งแสงต้องพักฟื้นชั่วครู่...", "ให้ปีกของฉันคอยโอบอุ้มทีมของคุณไว้นะคะ"),
        ("niime", "Athos", "Living Legend", "oracle", False, ["Athos", "Pent"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มหาปราชญ์ผู้หยั่งรู้ทุกศาสตร์เวทมนตร์โบราณ (Oracle)", "ปัญญาและความเพียรคือเวทมนตร์ที่แท้จริง", "ชราลงไปบ้างแล้วสินะ...", "ความกระหายใคร่รู้ของเจ้าน่ายกย่อง ข้าจะช่วยชี้แนะเอง"),
        ("tamamo", "Tamamo", "Mystic Shrine Fox", "tamamo", False, ["Azura", "Ninian"], ["FE14 Mugs (Fates)"], "จิ้งจอกมนตราจอมเวท (Fan-Anim) ร่ายเวทเพลิง-คำสาปหลากสี", "มิโกะจิ้งจอกแสนน่ารักมาเสิร์ฟเวทมนตร์แล้วค่ะ~", "ว้าย~ หางฟูหมดแล้วค่ะ!", "มาเป็นคู่หูกันนะคะ รับรองว่าไม่มีเบื่อแน่นอน!"),

        ("tharja", "Tharja", "Plegian Hexer", "dark_mage", False, ["Tharja"], ["FE13 Mugs (Awakening)"], "แม่มดสาวแห่ง Plegia ผู้หลงใหลมนต์ดำและคำสาป", "ฮิๆ... ลองรับคำสาปเล็กๆ น้อยๆ ของฉันดูไหม...", "อึก... เวทย้อนกลับ...", "...ฉันจะคอยจับตาดูเธออยู่ห่างๆ (และสาปศัตรูให้ด้วย)"),
        ("grima", "Fell Robin", "Vessel of Grima", "grima_vessel", False, ["Robin", "Lyon"], ["FE13 Mugs (Awakening)", "FE08 Mugs (Sacred Stones)"], "ร่างทรงมังกรมืด Grima ผู้ครอบครองเวทมืดและลมหายใจมังกร", "ข้าคือปีกแห่งหายนะ... เจ้าจะต้านทานได้สักแค่ไหน?", "พลังแห่งสายสัมพันธ์... เหนือกว่าความมืดงั้นรึ...", "น่าสนใจ... ใช้พลังของข้าให้คุ้มค่าก็แล้วกัน"),
        ("idunn_mage", "Idunn", "Dragon Mage", "dragon_mage", False, ["Idunn"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "มังกรสาวในคราบจอมเวทโบราณ ผู้เริ่มเรียนรู้ความอบอุ่น", "...คำสั่ง... คือทำลายทุกสิ่งที่ขวางทาง", "...รู้สึกอบอุ่น... นี่คือสิ่งที่เรียกว่าหัวใจหรือ", "...ฉันอยากเดินเคียงข้างเพื่อเข้าใจโลกใบนี้มากขึ้น"),

        ("syrene", "Syrene", "Chocobo Knight", "chocobo_rider", False, ["Syrene", "Vanessa"], ["FE08 Mugs (Sacred Stones)"], "อัศวินหญิงผู้ขี่นก Chocobo (Fan-Anim) พุ่งทะยานว่องไว", "ควิ้ก! พุ่งทะยานไปเลยเจ้า Chocobo!", "อ๊ะ! นกสะดุดทรายจนได้!", "ไปด้วยกันนะเจ้า Chocobo! ช่วยวิ่งส่งข่าวเร็วมากเลย!"),
        ("bastian", "Tauroneo", "Grand Mahout", "grand_mahout", False, ["Tauroneo", "Duessel"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)", "FE08 Mugs (Sacred Stones)"], "ขุนศึกบนหลังช้างศึกหุ้มเกราะ (Fan-Anim) พลังป้องกันไร้เทียมทาน", "จงเตรียมรับแรงกระแทกจากปราการเคลื่อนที่!", "แม้แต่เกราะช้างศึกยังสั่นสะเทือน...", "ให้แนวรบหุ้มเกราะของข้าช่วยค้ำยันกองทัพเถิด"),
        ("sumia", "Sumia", "Sky Arbalest", "arbalest", False, ["Sumia", "Cordelia"], ["FE13 Mugs (Awakening)"], "อัศวินกริฟฟอนติดหน้าไม้ (Fan-Anim) ยิงสนับสนุนกลางอากาศ", "จากบนหลังกริฟฟอน เป้าหมายชัดเจนที่สุดค่ะ!", "ว้าย! สายหน้าไม้พันกัน!", "ฉันจะคอยยิงคุ้มกันจากฟากฟ้าให้นะคะ!"),
        ("caeda", "Caeda", "Celestial Deva", "deva", False, ["Caeda"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "เจ้าหญิงแห่ง Talys ผู้ทะยานเหนือเมฆาในชุดเกราะเทพธิดา", "คุณเชื่อในความรักและมิตรภาพไหมคะ?", "ทะยานขึ้นฟ้าไม่ไหวแล้ว... ขอถอยก่อนนะคะ", "ให้ฉันบินคุ้มกันเหนือทัพของคุณด้วยคนนะคะ!"),
        ("sigrun", "Sigrun", "Holy Nephilim", "nephilim", False, ["Sigrun", "Tanith"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "หัวหน้ากองอัศวินศักดิ์สิทธิ์แห่ง Begnion ในชุดเกราะ Nephilim", "ในนามแห่งความยุติธรรม ขอท้าประลองอย่างสมเกียรติ!", "ฝีมือกล้าแข็งมากค่ะ ขอยอมรับจากใจ", "กองทัพแห่งนภาพร้อมรับใช้คำสั่งของท่านแล้วค่ะ"),

        ("brighid", "Brighid", "Jewel Blade", "brighid_lord", False, ["Titania", "Hinoka"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)", "FE14 Mugs (Fates)"], "ขุนศึกหญิงผู้เชี่ยวชาญง้าวและดาบ (Fan-Anim)", "เตรียมรับท่วงท่าแห่งเปลวเพลิงและหอกศักดิ์สิทธิ์!", "แข็งแกร่งมาก... สมคำร่ำลือ!", "ขอร่วมฟาดฟันอุปสรรคไปพร้อมกับเธอด้วยคน"),
        ("ayra", "Ayra", "Isaach Duelist", "blader_f", False, ["Ayra"], ["FE04, 05 Mugs (Genealogy of the Holy War, Thracia 776)"], "เจ้าหญิงนักดาบแห่ง Isaach ต้นตำรับวิชาดาบดาวตก (Astra)", "คมดาบแห่ง Isaach จะตัดสินชะตาในพริบตาเดียว!", "ความเร็วยังเหนือกว่าข้า... นับถือจริง", "ถ้าไม่เกรงใจ ดาบของฉันจะฟันเปิดทางให้เอง"),
        ("sain", "Forsyth", "Esper Lancer", "esper_knight", False, ["Forsyth", "Franz"], ["FE02, 15 Mugs (Gaiden, Echoes)", "FE08 Mugs (Sacred Stones)"], "อัศวินหอกเวทมนตร์ผู้ผสานพลังจิตและหอกเข้าด้วยกัน", "หอกแห่งสติปัญญาไม่มีวันสั่นคลอน!", "ยังฝึกคุมพลังจิตไม่ดีพอ...", "มาร่วมผสานพลังกายและใจไปพร้อมกันครับ!"),
        ("oswin", "Oswin", "Iron Bulwark", "heavy_infantry", False, ["Oswin", "Gilliam"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)", "FE08 Mugs (Sacred Stones)"], "ขุนศึกเกราะหนักผู้ยืนหยัดเป็นปราการเหล็กแห่ง Ostia", "ถ้าคิดจะผ่านป้อมปราการนี้ไป ก็ข้ามศพฉันไปก่อน!", "อึ่ก... เกราะหนักยังเอาไม่อยู่งั้นรึ...", "ตราบใดที่ฉันยังยืนอยู่ แนวหลังจะปลอดภัยแน่นอน"),
        ("nino", "Nino", "Magus Prodigy", "magus_lord", False, ["Nino"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "เด็กสาวอัจฉริยะผู้ใช้ทั้งศาสตร์ดาบและเวทมนตร์จากหัวใจ", "ฉันอ่านหนังสือไม่ออกหรอก แต่ฉันจะพยายามเต็มที่ค่ะ!", "ฮือ... ท่องคาถาสับสนซะได้...", "ทุกคนใจดีจัง! ฉันจะตั้งใจเรียนรู้และช่วยทีมนะคะ!"),
        ("hinoka", "Hinoka", "Sky Valkyr", "valkyr_griffon", False, ["Hinoka"], ["FE14 Mugs (Fates)"], "เจ้าหญิงนักรบแห่ง Hoshido ผู้ควบกริฟฟอนคู่ใจฝ่าสมรภูมิ", "ถ้าเพื่อปกป้องสหาย ฉันพร้อมบินฝ่าพายุ!", "บ้าจริง... โดนสอยร่วงจนได้!", "เกาะหลังกริฟฟอนให้แน่นๆ ล่ะ เดี๋ยวฉันพาบุกเอง!"),
        ("maribelle", "Ninian", "Rose Mage", "rose_lord", False, ["Ninian"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "หญิงสาวผู้สง่างามแห่งน้ำแข็งและกุหลาบ ร่ายเวทพร้อมคมดาบ", "ขอให้กลีบกุหลาบและมนตราช่วยนำชัยมาสู่เราค่ะ", "พลังเวทอ่อนแรงลงแล้วค่ะ...", "ฉันจะอยู่เคียงข้างและคอยปกป้องทุกคนด้วยพลังนี้ค่ะ"),
        ("greil", "Greil", "Gawain the Legend", "greil_hero", False, ["Greil", "Ike"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "อดีตสี่ขุนพลและผู้ก่อตั้งกองทหารรับจ้าง Greil บิดาของ Ike", "เข้ามาเลยเจ้าหนุ่ม! ขอดูฝีมือหน่อยซิ!", "ฮ่าๆ... ยุคสมัยเปลี่ยนผ่านไปแล้วจริงๆ สินะ", "ไปได้ดีนี่! ให้ข้าช่วยฝึกปรือฝีมือให้อีกแรงเถอะ"),
        ("vergil", "Vergil", "Storm Bushido", "bushido_zerker", False, ["Lon'qu", "Navarre"], ["FE13 Mugs (Awakening)", "FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "นักดาบคลั่งสายพายุ (Fan-Anim) ฟาดฟันด้วยความเร็วเหนือเสียง", "Show me your motivation!", "...น่าสนใจขึ้นมานิดหน่อยแล้ว", "พลังคือทุกสิ่ง... มาดูกันว่าเจ้าจะไปได้ไกลแค่ไหน"),
        ("altina", "Karla", "Hawk Warrior", "hawk_zerker", False, ["Karla", "Vaida"], ["FE06, 07 Mugs (Binding Blade, Blazing Sword)"], "ยอดนักรบขวานสาวตาเหยี่ยว (Hawkzerker) รุนแรงและรวดเร็ว", "สายตาของเหยี่ยวไม่เคยคลาดจากเหยื่อ!", "คมขวานพลาดเป้าไปนิดเดียว...", "ถ้าสู้ด้วยกัน คงไม่มีใครขวางทางเราได้แน่"),
        ("annette", "Annette", "Sky Tinker", "sky_wrench", False, ["Annette", "Lute"], ["FE16 Mugs (Three Houses + Three Hopes)", "FE08 Mugs (Sacred Stones)"], "วิศวกรสาวอัจฉริยะผู้บินบนวิหคจักรกลพร้อมประแจยักษ์ (Fan-Anim)", "สิ่งประดิษฐ์ใหม่พร้อมใช้งานแล้วค่ะ ลุยเลย!", "ว้าย! น็อตหลุดกลางอากาศแล้วค่ะ!", "เดี๋ยวฉันช่วยซ่อมและอัปเกรดอุปกรณ์ให้ทั้งทีมเองค่ะ!"),

        # Extra 3 to hit crisp 100 unique heroes
        ("navarre", "Navarre", "Scarlet Rogue", "court_mage", False, ["Navarre"], ["FE01, 03, 11, 12 Mugs (Shadow Dragon, Mystery, and Remakes)"], "นักรบพเนจรผู้เชี่ยวชาญทั้งดาบและศาสตร์เวทลับ", "...ดาบและมนตราของฉันไม่มีวันลังเล", "...ฝีมือใช้ได้นี่", "...ถ้าค่าจ้างคุ้มพอ ฉันจะช่วยฟันศัตรูให้"),
        ("eirika_m", "Eirika (M)", "Mystic Princess", "mystic_knight", False, ["Eirika"], ["FE08 Mugs (Sacred Stones)"], "อัศวินหญิงเวทแสงผู้สง่างาม (Mystic Knight)", "แสงแห่งความหวังจะส่องสว่างในใจทุกคนค่ะ!", "ยังต้องฝึกอีกมากเลยค่ะ...", "มาร่วมเดินทางไปด้วยกันนะคะ!"),
        ("ashnard", "Ashnard", "Mad Harbinger", "harbinger", False, ["Ashnard", "Zephiel"], ["FE09-10 Mugs (Path of Radiance, Radiant Dawn)"], "ขุนศึกทมิฬผู้ใช้ขวานยักษ์และศาสตร์มืดแห่งหายนะ", "มีเพียงผู้แข็งแกร่งเท่านั้นที่มีสิทธิ์ยืนหยัด!", "ฮ่าๆ! ไม่เลวเลยนี่หว่า!", "พลังของเจ้าคู่ควรแก่การร่วมศึกกับข้าแล้ว"),
    ]

    heroes_list = []
    seen_classes = set()
    for hid, hname, htitle, cid, is_starter, p_pats, p_dirs, bio, q_intro, q_defeat, q_recruit in HERO_SPECS:
        if cid not in classes_dict:
            raise RuntimeError(f"Missing compiled class {cid} for hero {hid}")
        if cid in seen_classes:
            raise RuntimeError(f"Duplicate classId {cid} detected for hero {hid}!")
        seen_classes.add(cid)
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

    assert len(heroes_list) == len(seen_classes), "Heroes must have 100% unique classId!"
    print(f"Verified 1:1 Unique Hero-Class Roster: {len(heroes_list)} heroes, {len(seen_classes)} unique classes!")

    anna_port = compile_portrait("anna_shop", ["Anna (Enhanced Shopkeeper)", "Anna (Awakening, merchant)", "Anna"], ["Cameo Characters (Anna and Jake)"])

    # 3. Enemies & Epic Dragons/Bosses (with entranceType)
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
    def infer_enemy_traits(eid: str, cid: str) -> list[str]:
        s = f"{eid} {cid}".lower()
        t = []
        if any(k in s for k in ("dragon", "idunn", "manakete", "wyvern", "draco")):
            t.append("dragon")
        if any(k in s for k in ("revenant", "entombed", "bonewalker", "wight", "bael", "gargoyle", "deathgoyle", "cyclops", "gorgon", "maelduin", "demon", "duma", "necro", "zombie", "skeleton")):
            t.append("undead")
        if any(k in s for k in ("knight", "general", "baron", "great_knight", "armor", "spartan", "hector", "edelgard")):
            t.append("armor")
        if any(k in s for k in ("cavalier", "paladin", "great_knight", "dark_knight", "gold_knight", "ranger", "valkyrie", "maelduin", "nomad")):
            t.append("cavalry")
        if any(k in s for k in ("pegasus", "falco", "wyvern", "griffon", "harrier", "malig", "dark_flier", "gargoyle", "deathgoyle")):
            t.append("flying")
        return t

    for eid, ename, cid, is_epic, p_pats, q_intro, q_defeat in ENEMY_SPECS:
        if cid not in classes_dict:
            continue
        p = boss_port if is_epic else generic_port
        enemies_list.append({
            "id": eid,
            "name": ename,
            "classId": cid,
            "isEpicBoss": is_epic,
            "entranceType": infer_entrance_type(eid, cid, is_epic),
            "traits": infer_enemy_traits(eid, cid),
            "portrait": p or "",
            "quotes": {"intro": q_intro, "defeat": q_defeat},
        })

    # 4. Items & Infinite Weapons (High Milestone Prices — Buy Once Forever!)
    ITEM_SPECS = [
        # Swords
        ("slim_sword", "Slim Sword", "weapon", "sword", "E", 3, 100, 5, 999, 1200, ["Swords - Base"], ["Slim Sword"]),
        ("iron_sword", "Iron Sword", "weapon", "sword", "E", 5, 90, 0, 999, 1500, ["Swords - Base"], ["Iron Sword1.png", "Iron Sword"]),
        ("rapier", "Rapier", "weapon", "sword", "E", 7, 95, 10, 999, 2200, ["Swords - Base"], ["Rapier"]),
        ("steel_sword", "Steel Sword", "weapon", "sword", "D", 8, 75, 0, 999, 2800, ["Swords - Base"], ["Steel Sword1.png", "Steel Sword"]),
        ("zanbato", "Zanbato", "weapon", "sword", "D", 6, 85, 0, 999, 3600, ["Swords - Base"], ["Zanbato"]),
        ("armorslayer", "Armorslayer", "weapon", "sword", "D", 8, 80, 0, 999, 3800, ["Swords - Base"], ["Armorslayer"]),
        ("wyrmslayer", "Wyrmslayer", "weapon", "sword", "C", 8, 75, 0, 999, 4800, ["Swords - Base"], ["Wyrmslayer"]),
        ("lancereaver", "Lancereaver", "weapon", "sword", "C", 9, 75, 5, 999, 5600, ["Swords - Base"], ["Lancereaver"]),
        ("killing_edge", "Killing Edge", "weapon", "sword", "C", 9, 75, 30, 999, 6200, ["Swords - Base"], ["Killing Edge"]),
        ("brave_sword", "Brave Sword", "weapon", "sword", "B", 9, 75, 0, 999, 9200, ["Swords - Base"], ["Brave Sword"]),
        ("runesword", "Runesword", "weapon", "sword", "B", 12, 65, 0, 999, 10500, ["Swords - Base"], ["Runesword"]),
        ("silver_sword", "Silver Sword", "weapon", "sword", "A", 13, 80, 0, 999, 12500, ["Swords - Base"], ["Silver Sword1.png", "Silver Sword"]),
        ("audhulma", "Audhulma", "weapon", "sword", "S", 18, 85, 10, 999, 20000, ["Swords - Base"], ["Caladbolg", "Omega Saber", "Silver Sword"]),
        # Lances
        ("slim_lance", "Slim Lance", "weapon", "lance", "E", 4, 85, 5, 999, 1200, ["Lances - Base"], ["Slim Lance"]),
        ("iron_lance", "Iron Lance", "weapon", "lance", "E", 7, 80, 0, 999, 1500, ["Lances - Base"], ["Iron Lance1.png", "Iron Lance"]),
        ("javelin", "Javelin", "weapon", "lance", "E", 6, 65, 0, 999, 1800, ["Lances - Base"], ["Javelin.png"]),
        ("steel_lance", "Steel Lance", "weapon", "lance", "D", 10, 70, 0, 999, 2800, ["Lances - Base"], ["Steel Lance1.png", "Steel Lance"]),
        ("horseslayer", "Horseslayer", "weapon", "lance", "D", 7, 70, 0, 999, 3600, ["Lances - Base"], ["Horseslayer"]),
        ("heavy_spear", "Heavy Spear", "weapon", "lance", "D", 9, 70, 0, 999, 3900, ["Lances - Base"], ["Heavy Spear"]),
        ("short_spear", "Short Spear", "weapon", "lance", "C", 9, 70, 0, 999, 4800, ["Lances - Base"], ["Short Spear"]),
        ("axereaver", "Axereaver", "weapon", "lance", "C", 10, 70, 5, 999, 5600, ["Lances - Base"], ["Axereaver"]),
        ("killer_lance", "Killer Lance", "weapon", "lance", "C", 10, 70, 30, 999, 6200, ["Lances - Base"], ["Killer Lance"]),
        ("brave_lance", "Brave Lance", "weapon", "lance", "B", 10, 70, 0, 999, 9500, ["Lances - Base"], ["Brave Lance"]),
        ("silver_lance", "Silver Lance", "weapon", "lance", "A", 14, 75, 0, 999, 12800, ["Lances - Base"], ["Silver Lance1.png", "Silver Lance"]),
        ("vidofnir", "Vidofnir", "weapon", "lance", "S", 19, 85, 10, 999, 20500, ["Lances - Base"], ["Imperial Greatlance", "Silver Lance"]),
        # Axes
        ("iron_axe", "Iron Axe", "weapon", "axe", "E", 8, 75, 0, 999, 1400, ["Axes - Base"], ["Iron Axe1.png", "Iron Axe"]),
        ("hand_axe", "Hand Axe", "weapon", "axe", "E", 7, 60, 0, 999, 1800, ["Axes - Base"], ["Hand Axe"]),
        ("devil_axe", "Devil Axe", "weapon", "axe", "E", 18, 55, 0, 999, 2400, ["Axes - Base"], ["Devil Axe"]),
        ("steel_axe", "Steel Axe", "weapon", "axe", "D", 11, 65, 0, 999, 2800, ["Axes - Base"], ["Steel Axe1.png", "Steel Axe"]),
        ("halberd", "Halberd", "weapon", "axe", "D", 10, 60, 0, 999, 3600, ["Axes - Base"], ["Halberd"]),
        ("hammer", "Hammer", "weapon", "axe", "D", 10, 55, 0, 999, 3800, ["Axes - Base", "Axes - Hammers"], ["Hammer"]),
        ("swordreaver", "Swordreaver", "weapon", "axe", "C", 11, 65, 5, 999, 5600, ["Axes - Base"], ["Swordreaver"]),
        ("killer_axe", "Killer Axe", "weapon", "axe", "C", 11, 65, 30, 999, 6200, ["Axes - Base"], ["Killer Axe"]),
        ("brave_axe", "Brave Axe", "weapon", "axe", "B", 10, 65, 0, 999, 9500, ["Axes - Base"], ["Brave Axe"]),
        ("tomahawk", "Tomahawk", "weapon", "axe", "A", 13, 65, 0, 999, 13200, ["Axes - Base"], ["Tomahawk"]),
        ("silver_axe", "Silver Axe", "weapon", "axe", "A", 15, 70, 0, 999, 12800, ["Axes - Base"], ["Silver Axe1.png", "Silver Axe"]),
        ("garm", "Garm", "weapon", "axe", "S", 20, 80, 10, 999, 21000, ["Axes - Base"], ["Basilikos", "Silver Axe"]),
        # Bows
        ("iron_bow", "Iron Bow", "weapon", "bow", "E", 6, 85, 0, 999, 1500, ["Bows - Base"], ["Iron Bow1.png", "Iron Bow"]),
        ("devil_bow", "Devil Bow", "weapon", "bow", "E", 16, 65, 0, 999, 2400, ["Bows - Base"], ["Devil Bow"]),
        ("steel_bow", "Steel Bow", "weapon", "bow", "D", 9, 70, 0, 999, 2800, ["Bows - Base"], ["Steel Bow1.png", "Steel Bow"]),
        ("short_bow", "Short Bow", "weapon", "bow", "D", 5, 85, 10, 999, 3600, ["Bows - Base"], ["Short Bow"]),
        ("longbow", "Longbow", "weapon", "bow", "D", 5, 65, 0, 999, 4200, ["Bows - Base"], ["Longbow"]),
        ("killer_bow", "Killer Bow", "weapon", "bow", "C", 9, 75, 30, 999, 6200, ["Bows - Base"], ["Killer Bow"]),
        ("brave_bow", "Brave Bow", "weapon", "bow", "B", 10, 70, 0, 999, 9500, ["Bows - Base"], ["Brave Bow"]),
        ("silver_bow", "Silver Bow", "weapon", "bow", "A", 13, 75, 0, 999, 12800, ["Bows - Base"], ["Silver Bow1.png", "Silver Bow"]),
        ("nidhogg", "Nidhogg", "weapon", "bow", "S", 18, 85, 10, 999, 20000, ["Bows - Base"], ["Greatbow", "Silver Bow"]),
        # Anima Magic
        ("fire", "Fire", "weapon", "anima", "E", 5, 90, 0, 999, 1500, ["Magic - Anima"], ["Fire.png", "Fire"]),
        ("thunder", "Thunder", "weapon", "anima", "D", 8, 80, 5, 999, 3000, ["Magic - Anima"], ["Thunder.png", "Thunder"]),
        ("elfire", "Elfire", "weapon", "anima", "C", 10, 85, 0, 999, 5200, ["Magic - Anima"], ["Elfire.png", "Elfire"]),
        ("aircalibur", "Aircalibur", "weapon", "anima", "B", 8, 85, 0, 999, 8500, ["Magic - Anima"], ["Aircalibur.png"]),
        ("bolting", "Bolting", "weapon", "anima", "B", 12, 60, 0, 999, 10200, ["Magic - Anima"], ["Bolting.png"]),
        ("fimbulvetr", "Fimbulvetr", "weapon", "anima", "A", 13, 80, 0, 999, 13500, ["Magic - Anima"], ["Fimbulvetr.png", "Fimbulvetr"]),
        ("forblaze", "Forblaze", "weapon", "anima", "S", 14, 85, 5, 999, 18500, ["Magic - Anima"], ["Forblaze.png"]),
        ("excalibur", "Excalibur", "weapon", "anima", "S", 18, 90, 10, 999, 21000, ["Magic - Anima"], ["Excalibur.png", "Forblaze"]),
        # Light Magic
        ("lightning", "Lightning", "weapon", "light", "E", 4, 95, 5, 999, 1600, ["Magic - Light"], ["Lightning.png", "Lightning"]),
        ("shine", "Shine", "weapon", "light", "D", 6, 90, 8, 999, 3200, ["Magic - Light"], ["Shine.png", "Shine"]),
        ("divine", "Divine", "weapon", "light", "C", 8, 85, 10, 999, 5400, ["Magic - Light"], ["Divine.png", "Divine"]),
        ("purge", "Purge", "weapon", "light", "B", 10, 75, 5, 999, 9800, ["Magic - Light"], ["Purge.png"]),
        ("aura", "Aura", "weapon", "light", "A", 12, 85, 15, 999, 13800, ["Magic - Light"], ["Aura.png", "Aura"]),
        ("luce", "Luce", "weapon", "light", "S", 16, 95, 25, 999, 19500, ["Magic - Light"], ["Luce.png"]),
        ("ivaldi", "Ivaldi", "weapon", "light", "S", 17, 90, 10, 999, 21000, ["Magic - Light"], ["Ivaldi.png", "Luce"]),
        # Dark Magic
        ("flux", "Flux", "weapon", "dark", "E", 7, 80, 0, 999, 1700, ["Magic - Dark"], ["Flux.png", "Flux"]),
        ("luna_tome", "Luna", "weapon", "dark", "C", 10, 55, 20, 999, 6000, ["Magic - Dark"], ["Luna.png", "Luna"]),
        ("nosferatu", "Nosferatu", "weapon", "dark", "C", 10, 70, 0, 999, 6500, ["Magic - Dark"], ["Nosferatu.png", "Nosferatu"]),
        ("eclipse", "Eclipse", "weapon", "dark", "B", 15, 45, 0, 999, 10500, ["Magic - Dark"], ["Eclipse.png"]),
        ("fenrir", "Fenrir", "weapon", "dark", "A", 15, 70, 0, 999, 14200, ["Magic - Dark"], ["Fenrir.png", "Fenrir"]),
        ("gespenst", "Gespenst", "weapon", "dark", "S", 23, 80, 0, 999, 19800, ["Magic - Dark"], ["Gespenst.png"]),
        ("gleipnir", "Gleipnir", "weapon", "dark", "S", 23, 80, 5, 999, 22000, ["Magic - Dark"], ["Gleipnir.png", "Naglfar"]),
        # Consumables, Seals, Stat Boosters
        ("vulnerary", "Vulnerary", "heal", "item", "E", 12, 100, 0, 3, 300, ["Items - Base"], ["Vulnerary.png"]),
        ("concoction", "Concoction", "heal", "item", "E", 25, 100, 0, 3, 750, ["Items - Base"], ["Concoction.png"]),
        ("elixir", "Elixir", "heal", "item", "E", 999, 100, 0, 3, 1500, ["Items - Base"], ["Elixir.png"]),
        ("master_seal", "Master Seal", "seal", "item", "E", 0, 100, 0, 1, 2500, ["Items - Base"], ["Master Seal.png"]),
        ("hero_crest", "Hero Crest", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Hero Crest.png"]),
        ("knights_crest", "Knight Crest", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Knight s Crest.png"]),
        ("guiding_ring", "Guiding Ring", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Guiding Ring.png"]),
        ("orions_bolt", "Orion's Bolt", "seal", "item", "E", 0, 100, 0, 1, 2200, ["Items - Base"], ["Orion s Bolt.png"]),
        ("angelic_robe", "Angelic Robe", "booster", "hp", "E", 7, 100, 0, 1, 4000, ["Items - Base"], ["Angelic Robe.png"]),
        ("energy_ring", "Energy Ring", "booster", "atk", "E", 2, 100, 0, 1, 4000, ["Items - Base"], ["Energy Ring.png"]),
        ("secret_book", "Secret Book", "booster", "skl", "E", 2, 100, 0, 1, 3500, ["Items - Base"], ["Secret Book.png"]),
        ("speedwings", "Speedwings", "booster", "spd", "E", 2, 100, 0, 1, 4500, ["Items - Base"], ["Speedwing.png"]),
        ("goddess_icon", "Goddess Icon", "booster", "lck", "E", 2, 100, 0, 1, 3000, ["Items - Base"], ["Goddess Icon.png"]),
        ("dracoshield", "Dracoshield", "booster", "def", "E", 2, 100, 0, 1, 4500, ["Items - Base"], ["Dracoshield.png"]),
        ("talisman", "Talisman", "booster", "res", "E", 2, 100, 0, 1, 4000, ["Items - Base"], ["Talisman.png"]),
    ]

    # Expand Shop Catalog dynamically from _FE_Repo_Assets/Item Icons (clean, deduplicated, zero off-brand/broken)
    def clean_item_display_name(stem: str) -> str:
        s = re.sub(r"\{[^}]*\}", "", stem)
        s = re.sub(r"\[[^\]]*\]", "", s)
        s = re.sub(r"\([^)]*\)", "", s)
        s = re.sub(r"\s+(?:v\d+|\d+|alt|old|wip|edit|new|recolor|glowing)$", "", s, flags=re.I)
        s = re.sub(r"\s{2,}", " ", s).strip(" -_")
        # Fix common contraction spacing from filenames e.g. "Afa s Drops" -> "Afa's Drops"
        s = re.sub(r"\b([A-Za-z]+) s\b", r"\1's", s)
        return s

    def classify_weapon_tier(name_l: str):
        s_tier = ("durandal", "ragnell", "alondite", "falchion", "tyrfing", "balmung", "mystletainn",
                  "binding blade", "sieglinde", "siegmund", "sol katti", "mani katti", "armads",
                  "basilikos", "urvan", "hauteclere", "helswath", "freikugel", "gradivus", "gungnir",
                  "gae bolg", "wishblade", "rex hasta", "parthia", "yewfelle", "double bow", "rienfleche",
                  "forseti", "valflame", "mjolnir", "rexcalibur", "rexflame", "rexbolt", "rexaura",
                  "aureola", "book of naga", "abraxas", "creiddylad", "apocalypse", "naglfar",
                  "loptous", "goetia", "caladbolg", "amiti", "mercurius", "vague katti", "regal blade",
                  "eckesachs", "omega saber", "gurgurant", "brynhildr", "fujin yumi", "raijinto", "siegfried")
        a_tier = ("silver", "regal", "vague", "tornado", "blizzard", "meteor", "thoron", "bolganone",
                  "valaura", "starlight", "seraphim", "death", "jormungandr", "waste", "greatbow",
                  "greatlance", "tomahawk", "baselard", "imperial", "shine bright", "bright lance",
                  "beacon bow", "crusader", "shadowkiller", "fiendcleaver")
        b_tier = ("brave", "arcfire", "arcthunder", "arcwind", "elblizzard", "celica's gale", "dire thunder",
                  "gigascalibur", "nosferatu", "bani", "banshee", "mire", "worm", "ruina",
                  "light brand", "wind sword", "sonic sword", "levin sword", "flame lance", "bolt axe",
                  "bolt naginata", "shining bow", "crescent bow", "emerald", "dragon axe", "dracospear",
                  "killer blade", "killing blade", "dragonbow", "arbalest", "heavy crossbow")
        c_tier = ("killer", "reaver", "armorslayer", "horseslayer", "wyrmslayer", "zanbato", "halberd",
                  "hammer", "heavy spear", "wing spear", "laguzslayer", "elfire", "elwind", "elthunder",
                  "ellight", "scythe", "deathsickle", "stiletto", "shamshir", "wo dao", "short spear",
                  "short axe", "poleaxe", "battle axe", "longbow", "guard bow", "crossbow", "bowgun")
        d_tier = ("steel", "poison", "dark", "devil", "blade", "great", "club", "glaive", "pike",
                  "kukri", "dagger", "knife", "hand axe", "javelin", "hunter", "ember", "wind", "thunder")
        if any(k in name_l for k in s_tier):
            return ("S", 18, 86, 12, 18500)
        if any(k in name_l for k in a_tier):
            return ("A", 14, 80, 5, 12800)
        if any(k in name_l for k in b_tier):
            return ("B", 11, 78, 8, 8800)
        if any(k in name_l for k in c_tier):
            return ("C", 9, 80, 15, 5200)
        if any(k in name_l for k in d_tier):
            return ("D", 7, 78, 3, 2700)
        return ("E", 5, 90, 2, 1300)

    def should_skip_item(stem: str, clean_name: str) -> bool:
        sl = stem.lower()
        cl = clean_name.lower()
        bad = ("unknown", "broken", "template", "empty", "blank", "dropbox", "excel", "facebook",
               "universe", "minecraft", "jojo", "locacaca", "blaster", "laser", "lightsaber", "jetpack",
               "chair", "monke", "pandan", "paint brush", "kaga", "stand arrow", "birthday cake",
               "sprite can", "poison mutton", "dagon", "cow blade", "z saber", "the mouse", "the slice",
               "gold axe", "gold bow", "gold sword", "golden crossbow", "gold dagger", "gold katana",
               "gold blade", "gold hammer", "x ")
        if not cl or len(cl) < 3 or len(cl) > 28:
            return True
        if any(b in sl or b in cl for b in bad):
            return True
        if re.search(r"\bicon\s*\d+$", cl, re.I):
            return True
        return False

    seen_item_names = {x[1].lower() for x in ITEM_SPECS}
    seen_item_ids = {x[0] for x in ITEM_SPECS}

    def add_curated_weapon_category(wtype: str, folders: list[str], limit: int):
        candidates = []
        for fld in folders:
            d = REPO_ROOT / "Item Icons" / fld
            if not d.exists():
                continue
            for p in sorted(d.glob("*.png"), key=lambda x: x.name.lower()):
                cname = clean_item_display_name(p.stem)
                if should_skip_item(p.stem, cname):
                    continue
                if cname.lower() in seen_item_names:
                    continue
                # Prefer clean vanilla/Blitz/Artist Unknown/Batima/LordGlenn icons first
                prio = 0 if ("Vanilla" in p.name or "Icon Blitz" in p.name or "LordGlenn" in p.name) else 1
                candidates.append((prio, cname, fld, p.name))
        candidates.sort(key=lambda t: (t[0], t[1].lower()))
        added = 0
        for _, cname, fld, fname in candidates:
            if cname.lower() in seen_item_names:
                continue
            iid = f"{wtype}_{re.sub(r'[^a-z0-9]+', '_', cname.lower()).strip('_')}"
            if iid in seen_item_ids:
                continue
            rank, base_mt, base_hit, base_crit, base_price = classify_weapon_tier(cname.lower())
            mt_bonus = 2 if wtype in ("axe", "dark") else (1 if wtype == "lance" else 0)
            hit_adj = -5 if wtype == "axe" else (5 if wtype in ("sword", "light") else 0)
            crit_bonus = 10 if any(k in cname.lower() for k in ("killer", "killing", "wo dao", "shamshir", "luce", "excalibur")) else 0
            seen_item_names.add(cname.lower())
            seen_item_ids.add(iid)
            ITEM_SPECS.append((
                iid, cname, "weapon", wtype, rank,
                base_mt + mt_bonus, min(100, max(50, base_hit + hit_adj)), base_crit + crit_bonus,
                999, base_price, [fld], [fname]
            ))
            added += 1
            if added >= limit:
                break

    add_curated_weapon_category("sword", ["Swords - Base", "Swords - Daggers"], 38)
    add_curated_weapon_category("lance", ["Lances - Base", "Lances - Scythes"], 34)
    add_curated_weapon_category("axe", ["Axes - Base", "Axes - Hammers"], 34)
    add_curated_weapon_category("bow", ["Bows - Base", "Bows - Crossbows"], 32)
    add_curated_weapon_category("anima", ["Magic - Anima"], 32)
    add_curated_weapon_category("light", ["Magic - Light"], 24)
    add_curated_weapon_category("dark", ["Magic - Dark"], 24)

    # Extra Healing Foods & Potions from Items - Consumables and Food
    heal_extras = [
        ("Bread", 8, 3, 180), ("Cheese", 10, 3, 240), ("Berry", 10, 4, 260),
        ("Apple Juice", 14, 3, 340), ("Tea", 14, 3, 360), ("Coffee", 16, 3, 420),
        ("Orange", 15, 3, 380), ("Cake", 20, 2, 520), ("Meat", 22, 3, 600),
        ("Drumstick", 22, 3, 620), ("Turkey", 32, 3, 920), ("Fish", 18, 3, 480),
        ("Golden Fish", 45, 2, 1200), ("Golden Apple", 40, 2, 1100),
        ("Medpac", 30, 3, 880), ("Pegacheese", 26, 2, 740), ("Lifefruit", 999, 2, 1650),
        ("Persephone", 999, 2, 1800), ("Nectar", 55, 2, 1350),
    ]
    for cname, heal_amt, uses_cnt, price_g in heal_extras:
        if cname.lower() in seen_item_names:
            continue
        iid = f"heal_{re.sub(r'[^a-z0-9]+', '_', cname.lower()).strip('_')}"
        seen_item_names.add(cname.lower())
        ITEM_SPECS.append((iid, cname, "heal", "item", "E", heal_amt, 100, 0, uses_cnt, price_g, ["Items - Consumables and Food", "Items - Base", "Items - Misc"], [cname]))

    # Extra Promotion Seals & Permanent Stat Boosters / All-Stat Fruits
    extra_specials = [
        ("earth_seal", "Earth Seal", "seal", "item", 1, 2400, ["Items - Base"], ["Earth Seal.png"]),
        ("heaven_seal", "Heaven Seal", "seal", "item", 1, 2600, ["Items - Base"], ["Heaven Seal.png"]),
        ("ocean_seal", "Ocean Seal", "seal", "item", 1, 2400, ["Items - Base"], ["Ocean Seal.png"]),
        ("fell_contract", "Fell Contract", "seal", "item", 1, 2500, ["Items - Base"], ["Fell Contract.png"]),
        ("elysian_whip", "Elysian Whip", "seal", "item", 1, 2300, ["Items - Base"], ["Elysian Whip.png"]),
        ("master_crown", "Master Crown", "seal", "item", 1, 3200, ["Items - Base"], ["Master Crown.png"]),
        ("holy_crown", "Holy Crown", "seal", "item", 1, 3200, ["Items - Base"], ["Holy Crown.png"]),
        ("second_seal", "Second Seal", "seal", "item", 1, 2600, ["Items - Base"], ["Second Seal.png"]),
        ("lunar_brace", "Lunar Brace", "seal", "item", 1, 2800, ["Items - Base"], ["Lunar Brace.png"]),
        ("body_ring", "Body Ring", "booster", "hp", 5, 3200, ["Items - Base"], ["Body Ring.png"]),
        ("boots_item", "Boots", "booster", "spd", 3, 5500, ["Items - Base"], ["Boots.png"]),
        ("speed_ring", "Speed Ring", "booster", "spd", 2, 4200, ["Items - Base"], ["Speed Ring.png"]),
        ("filla_might", "Filla's Might", "booster", "atk", 3, 5600, ["Items - Base"], ["Filla s Might.png"]),
        ("ninis_grace", "Ninis's Grace", "booster", "def", 3, 5600, ["Items - Base"], ["Ninis s Grace.png"]),
        ("sets_litany", "Set's Litany", "booster", "skl", 3, 5200, ["Items - Base"], ["Set's Litany.png"]),
        ("afas_drops", "Afa's Drops", "booster", "all", 1, 6800, ["Items - Base"], ["Afa s Drops.png"]),
        ("metis_tome", "Metis's Tome", "booster", "all", 1, 6800, ["Items - Base"], ["Metis s Tome.png"]),
        ("ambrosia", "Ambrosia", "booster", "all", 2, 11500, ["Items - Consumables and Food"], ["Ambrosia.png"]),
        ("soma_fruit", "Soma", "booster", "all", 2, 11500, ["Items - Consumables and Food"], ["Soma.png"]),
        ("angel_fruit", "Angel Fruit", "booster", "lck", 3, 3800, ["Items - Consumables and Food"], ["Angel Fruit.png"]),
        ("spirit_fruit", "Spirit Fruit", "booster", "res", 3, 4600, ["Items - Consumables and Food"], ["Spirit Fruit.png"]),
        ("wisdom_fruit", "Wisdom Fruit", "booster", "skl", 3, 4600, ["Items - Consumables and Food"], ["Wisdom Fruit.png"]),
        ("delphi_shield", "Delphi Shield", "booster", "def", 3, 5800, ["Items - Base"], ["Delphi Shield.png"]),
        ("fili_shield", "Fili Shield", "booster", "res", 3, 5800, ["Items - Base"], ["Fili Shield.png"]),
    ]
    for iid, iname, ikind, wtype, mt_val, price_g, flds, pats in extra_specials:
        if iid in seen_item_ids or iname.lower() in seen_item_names:
            continue
        seen_item_ids.add(iid)
        seen_item_names.add(iname.lower())
        ITEM_SPECS.append((iid, iname, ikind, wtype, "E", mt_val, 100, 0, 1, price_g, flds, pats))

    def infer_weapon_meta(iid: str, iname: str, ikind: str, wtype: str, rank: str, crit: int) -> dict:
        if ikind != "weapon":
            return {"effective": [], "traits": [], "statBonus": {}, "minTier": 1, "effectDesc": ""}
        s = f"{iid} {iname}".lower()
        eff = []
        traits = []
        stat_bonus = {}
        min_tier = 2 if rank == "S" else 1

        if any(k in s for k in ("wyrmslayer", "wyrm", "dragon", "draco", "falchion", "durandal", "book of naga", "binding blade", "audhulma")):
            eff.append("dragon")
        if any(k in s for k in ("shine", "divine", "purge", "aura", "luce", "ivaldi", "seraphim", "aureola", "abraxas", "book of naga", "audhulma", "vidofnir", "garm", "nidhogg", "excalibur", "sieglinde", "siegmund", "shadowkiller", "fiendcleaver", "bright lance", "beacon bow", "crusader", "blessed", "holy", "saint")):
            eff.append("undead")
        if any(k in s for k in ("armorslayer", "heavy spear", "hammer", "rapier", "regal blade", "mani katti", "sol katti", "wing spear", "stiletto", "armads", "eckesachs")):
            eff.append("armor")
        if any(k in s for k in ("zanbato", "horseslayer", "halberd", "rapier", "poleaxe", "wing spear", "mani katti", "sol katti", "regal")):
            eff.append("cavalry")
        if wtype == "bow" or any(k in s for k in ("aircalibur", "excalibur", "wind", "tornado", "gigascalibur", "forseti", "rexcalibur")):
            eff.append("flying")

        if any(k in s for k in ("lancereaver", "axereaver", "swordreaver", "reaver")):
            traits.append("reaver")
        if any(k in s for k in ("runesword", "light brand", "wind sword", "sonic sword", "levin sword", "flame sword", "earth sword", "earthsword", "flame lance", "bolt axe", "bolt naginata", "shining bow", "rune bow")):
            traits.append("magic")
        if any(k in s for k in ("brave", "dire thunder", "celica's gale", "amiti")):
            traits.append("brave")
        if any(k in s for k in ("nosferatu", "runesword", "aversa", "blood drain", "sol ", "eclipse")):
            if "eclipse" not in s:
                traits.append("drain")
        if iid == "luna_tome" or (wtype == "dark" and "luna" in s):
            traits.append("pierceRes")
        if any(k in s for k in ("devil axe", "devil bow")):
            traits.append("devil")
        if crit >= 25:
            traits.append("highCrit")

        STAT_WEAPON_MAP = {
            "audhulma": {"res": 5},
            "vidofnir": {"def": 5},
            "garm": {"spd": 5},
            "nidhogg": {"lck": 5},
            "excalibur": {"spd": 5},
            "ivaldi": {"def": 5},
            "gleipnir": {"skl": 5},
            "forblaze": {"lck": 5},
        }
        for key, sb in STAT_WEAPON_MAP.items():
            if key in s:
                stat_bonus.update(sb)
                break

        eff = list(dict.fromkeys(eff))
        traits = list(dict.fromkeys(traits))
        parts = []
        eff_labels = {"dragon": "มังกร", "undead": "Undead/ปีศาจ", "armor": "เกราะหนัก", "cavalry": "ทหารม้า", "flying": "หน่วยบิน"}
        if eff:
            parts.append("x2 " + "/".join(eff_labels[e] for e in eff))
        if "reaver" in traits:
            parts.append("กลับสามเหลี่ยม (โบนัส x2)")
        if "magic" in traits:
            parts.append("ตีเวท (คิด RES)")
        if "brave" in traits:
            parts.append("ตี 2 รอบ")
        if "drain" in traits:
            parts.append("ดูดเลือด 50%")
        if "pierceRes" in traits:
            parts.append("เจาะ RES 100%")
        if "devil" in traits:
            parts.append("พลังสูง (เสี่ยงสะท้อน)")
        if crit >= 25:
            parts.append(f"Crit +{crit}")
        if stat_bonus:
            parts.append(" ".join(f"{k.upper()}+{v}" for k, v in stat_bonus.items()))

        return {
            "effective": eff,
            "traits": traits,
            "statBonus": stat_bonus,
            "minTier": min_tier,
            "effectDesc": " · ".join(parts),
        }

    items_list = []
    for iid, iname, ikind, wtype, rank, mt, hit, crit, uses, price, folders, pats in ITEM_SPECS:
        icon_path = compile_icon(iid, folders, pats, ICONS_DIR)
        is_weapon = ikind == "weapon"
        wmeta = infer_weapon_meta(iid, iname, ikind, wtype, rank, crit)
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
            "infinite": is_weapon,
            "repairable": False,
            "effective": wmeta["effective"],
            "traits": wmeta["traits"],
            "statBonus": wmeta["statBonus"],
            "minTier": wmeta["minTier"],
            "effectDesc": wmeta["effectDesc"],
            "icon": icon_path or "",
        })

    # 5. Skills + Skill Icons (Proc + Passive Mastery)
    SKILL_SPECS = [
        ("astra", "Astra", "โจมตีรัว 5 ฮิตต่อเนื่อง (ฮิตละ 55% DMG)", "skl_half", ["Astra"]),
        ("luna", "Luna", "ทะลวงเกราะศัตรู (เพิกเฉย DEF/RES 100%)", "skl", ["Luna"]),
        ("sol", "Sol", "โจมตีพร้อมดูดเลือดฟื้นฟู HP 50% ของดาเมจ", "skl", ["Sol"]),
        ("lethality", "Lethality", "ปลิดชีพศัตรูทันที (บอสรับดาเมจ x2.5)", "skl_quarter", ["Lethality", "Bane"]),
        ("pierce", "Pierce", "แทงทะลุเกราะศัตรู (DEF = 0)", "skl", ["Pierce", "Lance Crit", "Lancer"]),
        ("aether", "Aether", "Sol + Luna 2 ฮิตต่อเนื่อง (ดูดเลือด + เจาะเกราะ)", "skl_half", ["Aether"]),
        ("flare", "Flare", "เวททะลวง RES ศัตรู 50% และฟื้นฟู HP 50% ของดาเมจ", "skl", ["Flare", "Blue Flame", "Crest of Flames"]),
        ("great_shield", "Great Shield", "ตั้งโล่ป้องกันความเสียหายจากศัตรูเป็น 0", "def", ["Pavise", "Aegis", "Great Shield"]),
        ("vantage", "Vantage", "Passive: เสริมโอกาส Crit +15% เมื่อ HP ต่ำกว่า 50%", "passive", ["Vantage"]),
        ("adept", "Adept", "มีโอกาสโจมตีซ้ำเพิ่มอีก 1 ฮิตทันที (SPD%)", "spd", ["Skill Card - Adept", "Adept"]),
        ("dragon_fang", "Dragon Fang", "พลังมังกรเสริม ATK +50% ในฮิตนั้น (SKL%)", "skl_half", ["Skill Card - Dragon Fang", "Dragon Fang"]),
        ("ignis", "Ignis", "ผสาน +50% RES/DEF เสริมดาเมจโจมตี (SKL%)", "skl_half", ["Skill Card - Ignis", "Ignis"]),
        ("vengeance", "Vengeance", "เสริมดาเมจ +50% ของ HP ที่เสียไป (SKL%)", "skl", ["Skill Card - Vengeance", "Vengeance"]),
        ("sure_shot", "Sure Shot", "ยิง/ตีแม่นยำ 100% พร้อมเสริม DMG +30% (SKL%)", "skl_half", ["Skill Card - Sure Shot", "Sure Shot"]),
        ("wrath", "Wrath", "Passive: เมื่อ HP ต่ำกว่า 50% เพิ่ม Crit +25%", "passive", ["Wrath"]),
        ("miracle", "Miracle", "มีโอกาสรอดตายเหลือ 1 HP เมื่อโดนโจมตีถึงตาย (LCK%)", "lck", ["Miracle"]),
        ("renewal", "Renewal", "Passive: ฟื้นฟู HP +15% ทุกเทิร์นที่ตอบมั่นใจ", "passive", ["Renewal"]),
        ("paragon", "Paragon", "Passive: ได้รับ EXP คูณ x1.5 จากการสู้และการฝึก", "passive", ["Paragon"]),
        ("slayer", "Slayer", "Passive: โจมตี Effective x2 ต่อ Undead & ปีศาจทุกชนิด", "passive", ["Dragonskin", "Dragon Scale", "Charisma"]),
        ("death_blow", "Death Blow", "Passive: เพิ่ม ATK +4 และ Crit +8 เมื่อบุกโจมตี", "passive", ["Salvage Blow", "Crit +20"]),
        ("weapon_faire", "Weapon Mastery", "Passive: เพิ่ม DMG +4 และ Hit +5% เมื่อใช้อาวุธถนัด", "passive", ["Sword Crit +10", "Crit +25"]),
    ]
    skills_dict = {}
    for sid, sname, sdesc, sproc, spats in SKILL_SPECS:
        icon_p = compile_icon(sid, ["Special - Skill Icons", "Special - LT Skills (17+ Colors)"], spats, SKILLS_DIR)
        skills_dict[sid] = {"id": sid, "name": sname, "desc": sdesc, "proc": sproc, "icon": icon_p or ""}

    # 6. Spell & Signature Weapon VFX Strips
    SPELL_SPECS = [
        # Generic Fallbacks
        ("anima", "1. Anima", ["[Fire] Arcfire", "Elfire"]),
        ("light", "2. Light", ["[Light] Divine Sigil", "[Light] Dimensional Light", "[Light] Aureola"]),
        ("dark", "3. Dark", ["[Dark] Flux", "[Dark] Dark Energy Burst"]),
        ("breath", "4. Breath", ["[Breath] Fire Breath {SHYUTERz", "[Breath] Dragon Breath"]),
        # Anima: Fire
        ("fire", "1. Anima", ["[Fire] Fire {SkidMarc25", "[Fire] Fire {MisakaMikoto"]),
        ("elfire", "1. Anima", ["[Fire] Elfire {SkidMarc25", "[Fire] Elfire - SNES"]),
        ("bolganone", "1. Anima", ["[Fire] Bolganone - Heroes", "[Fire] Bolganone - DS"]),
        ("forblaze", "1. Anima", ["[Fire] Prominence - FE6 Forblaze", "[Fire] Forblaze Remake"]),
        ("meteor", "1. Anima", ["[Fire] Meteor (Slower)", "[Fire] Meteor {Blazer"]),
        ("ragnarok", "1. Anima", ["[Anima] Ragnarok v2", "[Anima] Ragnarok {Arch"]),
        ("inferno", "1. Anima", ["[Fire] Inferno", "[Fire] Flare"]),
        # Anima: Thunder
        ("thunder", "1. Anima", ["[Thunder] Thunder - DS", "[Thunder] Thunder  Thoron"]),
        ("thoron", "1. Anima", ["[Thunder] Thoron - Heroes", "[Thunder] Thoron {Arch}"]),
        ("bolting", "1. Anima", ["[Thunder] Super Thunderstorm", "[Thunder] Static Thoron"]),
        ("mjolnir", "1. Anima", ["[Thunder] Dark Thunder Plus", "[Thunder] Thundaga"]),
        # Anima: Wind
        ("wind", "1. Anima", ["[Wind] Wind {Arch}", "[Wind] Wind - SNES"]),
        ("elwind", "1. Anima", ["[Wind] Razor - Arcwind", "[Wind] Arcwind - DS Excalibur Lite"]),
        ("aircalibur", "1. Anima", ["[Wind] Aircalibur FE7rip", "[Wind] Aircalibur Rip"]),
        ("excalibur", "1. Anima", ["[Wind] FE8 Excalibur", "[Wind] Excalibur (Extra Frames)"]),
        ("giga_excalibur", "1. Anima", ["[Wind] Giga Excalibur", "[Wind] Super Excalibur"]),
        ("forseti", "1. Anima", ["[Wind] Forseti"]),
        ("shaver", "1. Anima", ["[Wind] Shaver {Blazer", "[Wind] Shaver - DS"]),
        # Anima: Ice / Aurora
        ("ice", "1. Anima", ["[Ice] Blizzard - Heroes", "[Ice] Cryosphere", "[Ice] Aqua {Alusq}"]),
        ("fimbulvetr", "1. Anima", ["[Ice] Glacies", "[Ice] Ex. Ice"]),
        ("aurora", "1. Anima", ["[Ice] Frostbite - Lite", "[Ice] Icicle Queen", "[Ice] Hail"]),
        # Light
        ("aura", "2. Light", ["[Light] Aura {SHYUTERz}", "[Light] Thani - DS Aura"]),
        ("aureola", "2. Light", ["[Light] Aureola Remake", "[Light] Aureola {SHYUTERz}"]),
        ("luce", "2. Light", ["[Light] Luce"]),
        ("ivaldi", "2. Light", ["[Light] Ivaldi"]),
        ("naga", "2. Light", ["[Light] Naga"]),
        ("starlight", "2. Light", ["[Light] Starlight"]),
        ("thani", "2. Light", ["[Light] Thani - DS Aura"]),
        ("sagittae", "2. Light", ["[Light] Sagittae"]),
        ("holy", "2. Light", ["[Light] Final Fantasy 5 - Holy", "[Light] Eyes of God"]),
        ("valaura", "2. Light", ["[Light] Valaura", "[Light] Valhall"]),
        # Dark
        ("flux", "3. Dark", ["[Dark] Flux"]),
        ("luna", "3. Dark", ["[Dark] Dark Spikes {SHYUTERz}", "[Dark] Dark Spikes Slowed"]),
        ("nosferatu", "3. Dark", ["[Dark] Blood Tome {SHYUTERz}", "[Dark] Blood Sigil"]),
        ("eclipse", "3. Dark", ["[Dark] Dark Energy Burst", "[Dark] Crimson Eye"]),
        ("fenrir", "3. Dark", ["[Dark] Darkness Edge", "[Dark] Revenge of the Devil"]),
        ("gespenst", "3. Dark", ["[Dark] Gespenst"]),
        ("gleipnir", "3. Dark", ["[Dark] Duskalibur {SHYUTERz}", "[Dark] Extinction"]),
        ("apocalypse", "3. Dark", ["[Dark] Apocalypse {SHYUTERz}", "[Dark] Apocalypse {Camus"]),
        ("naglfar", "3. Dark", ["[Dark] Naglfar"]),
        ("ereshkigal", "3. Dark", ["[Dark] FE 7 Ereshkigal", "[Dark] FE7if Ereshkigal"]),
        ("imhullu", "3. Dark", ["[Dark] Imhullu"]),
        ("worm", "3. Dark", ["[Dark] Worm"]),
        ("swarm", "3. Dark", ["[Dark] Swarm"]),
        ("ruin", "3. Dark", ["[Dark] Ruin", "[Dark] El Nino"]),
        # Breath
        ("divine_breath", "4. Breath", ["[Breath] FE6 Divine Breath Remade", "[Breath] FE6 Divine Breath"]),
        ("dark_breath", "4. Breath", ["[Breath] Dark Breath"]),
        # Physical Weapon Signature & Legendary VFX
        ("sword_wave", "5. Other", ["[Other] Sword Wave"]),
        ("ragnell_wave", "5. Other", ["[Other] Ragnell Wave", "[Other] Radiant Alondite"]),
        ("alondite_wave", "5. Other", ["[Other] Alondite Wave"]),
        ("eckesachs_wave", "5. Other", ["[Other] Eckesachs Wave", "[Other] Eckesachs Ranged"]),
        ("exaccus_wave", "5. Other", ["[Other] Exaccus FE8"]),
        ("gurgurant_wave", "5. Other", ["[Other] Gurgurant Wave"]),
        ("binding_blade", "1. Anima", ["[Fire] Binding Blade Fire"]),
        ("parthia_fire", "1. Anima", ["[Fire] Parthia"]),
        ("rapid_arrow", "5. Other", ["[Other] Rapid Fire Arrow", "[Other] Group Arrow"]),
        ("javelin_rain", "2. Light", ["[Light] Javelin Rain"]),
        ("hard_light_sword", "2. Light", ["[Light] Hard Light Sword"]),
        ("hard_light_lance", "2. Light", ["[Light] Hard Light Lance"]),
        ("hard_light_axe", "2. Light", ["[Light] Hard Light Axe"]),
        ("hard_light_arrow", "2. Light", ["[Light] Hard Light Arrows"]),
        ("nightmare_axe", "5. Other", ["[Other] Nightmare Axe"]),
        ("judgement_cuts", "5. Other", ["[Other] Judgement Cuts"]),
    ]
    spells_dict = {}
    for sp_id, cat, pats in SPELL_SPECS:
        sp_meta = compile_spell_vfx(sp_id, cat, pats)
        if sp_meta:
            spells_dict[sp_id] = sp_meta

    def assign_item_spell_vfx(it: dict) -> str:
        if it.get("kind") != "weapon":
            return ""
        iid = it["id"].lower()
        s = f"{iid} {it['name']}".lower()
        wt = it.get("type", "")
        traits = it.get("traits") or []

        def pick(*keys):
            for k in keys:
                if k in spells_dict:
                    return k
            return ""

        if wt == "anima":
            if any(k in s for k in ("aurora", "snow", "frost", "winter", "silent night")):
                return pick("aurora", "fimbulvetr", "ice", "anima")
            if "fimbulvetr" in s or "glacies" in s:
                return pick("fimbulvetr", "ice", "anima")
            if any(k in s for k in ("ice", "blizz", "north star")):
                return pick("ice", "fimbulvetr", "anima")
            if any(k in s for k in ("giga_excalibur", "giga excalibur", "gigascalibur")):
                return pick("giga_excalibur", "excalibur", "aircalibur", "anima")
            if "excalibur" in s or "grafcalibur" in s:
                return pick("excalibur", "aircalibur", "wind", "anima")
            if "forseti" in s:
                return pick("forseti", "excalibur", "wind", "anima")
            if "aircalibur" in s or "air " in s:
                return pick("aircalibur", "elwind", "wind", "anima")
            if "shaver" in s:
                return pick("shaver", "elwind", "wind", "anima")
            if "elwind" in s:
                return pick("elwind", "wind", "anima")
            if "wind" in s:
                return pick("wind", "elwind", "anima")
            if "mjolnir" in s or "mj_lnir" in iid or "mjölnir" in s or "valaskj" in s:
                return pick("mjolnir", "bolting", "thoron", "anima")
            if "bolting" in s or "spark" in s:
                return pick("bolting", "thoron", "thunder", "anima")
            if "thoron" in s:
                return pick("thoron", "thunder", "anima")
            if "thunder" in s:
                return pick("thunder", "thoron", "anima")
            if "forblaze" in s or "valflame" in s or "v_in_m_inen" in iid or "väinämöinen" in s:
                return pick("forblaze", "bolganone", "elfire", "anima")
            if "meteor" in s:
                return pick("meteor", "forblaze", "bolganone", "anima")
            if "ragnarok" in s:
                return pick("ragnarok", "meteor", "forblaze", "anima")
            if "elfire" in s or "ember" in s:
                return pick("elfire", "fire", "anima")
            if "fire" in s:
                return pick("fire", "anima")
            return pick("anima", "elfire")

        if wt == "light":
            if "aureola" in s:
                return pick("aureola", "luce", "aura", "light")
            if "aura" in s and "valaura" not in s:
                return pick("aura", "aureola", "light")
            if "valaura" in s or "arclight" in s or "brave light" in s:
                return pick("valaura", "aura", "light")
            if "luce" in s:
                return pick("luce", "aureola", "light")
            if "ivaldi" in s:
                return pick("ivaldi", "aura", "light")
            if "naga" in s:
                return pick("naga", "aureola", "light")
            if "starlight" in s:
                return pick("starlight", "aura", "light")
            if "thani" in s:
                return pick("thani", "aura", "light")
            if "sagittae" in s:
                return pick("sagittae", "light")
            if any(k in s for k in ("divine", "shine", "purge", "exordium", "biblion", "bishop", "animabane")):
                return pick("holy", "light")
            if "butterfly" in s:
                return pick("light", "aura")
            return pick("light", "holy")

        if wt == "dark":
            if "apocalypse" in s:
                return pick("apocalypse", "dark")
            if "naglfar" in s:
                return pick("naglfar", "apocalypse", "dark")
            if "gespenst" in s:
                return pick("gespenst", "apocalypse", "dark")
            if "gleipnir" in s or "brynhildr" in s or "loptyr" in s:
                return pick("gleipnir", "apocalypse", "dark")
            if "ereshkigal" in s:
                return pick("ereshkigal", "gespenst", "dark")
            if "imhullu" in s:
                return pick("imhullu", "dark")
            if "luna" in s:
                return pick("luna", "dark")
            if any(k in s for k in ("nosferatu", "aversa", "blood drain")):
                return pick("nosferatu", "dark")
            if "eclipse" in s or "liv_gar" in iid or "élivágar" in s:
                return pick("eclipse", "dark")
            if "fenrir" in s or iid == "dark_hel" or "grimoire" in s:
                return pick("fenrir", "dark")
            if "worm" in s or "jormungand" in s or "slime" in s:
                return pick("worm", "dark")
            if "swarm" in s:
                return pick("swarm", "dark")
            if any(k in s for k in ("ruin", "collapse", "corrupt", "carreau", "cursed")):
                return pick("ruin", "dark")
            if "flux" in s:
                return pick("flux", "dark")
            return pick("dark", "flux")

        if wt == "breath":
            if "dark" in s:
                return pick("dark_breath", "breath")
            if "divine" in s or "light" in s:
                return pick("divine_breath", "breath")
            return pick("breath")

        # Magic physical weapons
        if "magic" in traits:
            if "flame" in s:
                return pick("elfire", "fire", "sword_wave")
            if "bolt" in s or "levin" in s or "sonic" in s:
                return pick("thunder", "bolting", "sword_wave")
            if "wind" in s:
                return pick("elwind", "wind", "sword_wave")
            if "light brand" in s or "shining" in s:
                return pick("aura", "light", "sword_wave")
            if "earth" in s:
                return pick("nosferatu", "sword_wave")
            return pick("sword_wave", "dark")

        # Iconic / Legendary / Ranged Physical Weapons
        if "ragnell" in s:
            return pick("ragnell_wave", "sword_wave")
        if "alondite" in s or "ettard" in s:
            return pick("alondite_wave", "sword_wave")
        if "eckesachs" in s:
            return pick("eckesachs_wave", "sword_wave")
        if "exaccus" in s:
            return pick("exaccus_wave", "sword_wave")
        if "gurgurant" in s:
            return pick("gurgurant_wave", "sword_wave")
        if "binding blade" in s:
            return pick("binding_blade", "sword_wave")
        if "parthia" in s:
            return pick("parthia_fire", "rapid_arrow")
        if any(k in s for k in ("audhulma", "durandal", "balmung", "balmunk", "falchion", "sol katti", "beloved zofia", "amiti")):
            return pick("judgement_cuts", "hard_light_sword", "sword_wave")
        if any(k in s for k in ("vidofnir", "gradivus", "gungnir", "maltet", "g_e_bolg", "gae bolg", "siegmund", "fensalir")):
            return pick("hard_light_lance", "javelin_rain")
        if any(k in s for k in ("javelin", "short spear", "spear", "pilum")):
            return pick("javelin_rain", "hard_light_lance")
        if any(k in s for k in ("garm", "armads", "helswath", "hauteclere", "basilikos", "basiliskos")):
            return pick("nightmare_axe", "hard_light_axe")
        if any(k in s for k in ("tomahawk", "hand axe", "hatchet", "short axe")):
            return pick("hard_light_axe")
        if any(k in s for k in ("nidhogg", "mulagir", "murgleis", "reinfleche", "reinefleche", "beacon bow", "bright bow")):
            return pick("hard_light_arrow", "rapid_arrow")
        if any(k in s for k in ("brave bow", "longbow", "quick bow", "short bow", "greatbow")):
            return pick("rapid_arrow")
        if it.get("rank") == "S":
            if wt == "sword":
                return pick("hard_light_sword", "sword_wave")
            if wt == "lance":
                return pick("hard_light_lance", "javelin_rain")
            if wt == "axe":
                return pick("hard_light_axe", "nightmare_axe")
            if wt == "bow":
                return pick("hard_light_arrow", "rapid_arrow")
        return ""

    for it in items_list:
        it["spellVfx"] = assign_item_spell_vfx(it)
    print(f"Compiled {len(spells_dict)} spell/weapon VFX strips; mapped spellVfx onto {sum(1 for i in items_list if i.get('spellVfx'))} items.")

    # 7. Biomes & Tower of Valni
    biomes = compile_biomes()
    tower_floors = [
        {"floor": f, "name": f"Valni Floor {f}", "recommendedLv": max(1, (f - 1) * 3 + 1), "waves": 5 + (f // 2), "biome": biomes[(f - 1) % len(biomes)]["id"]}
        for f in range(1, 11)
    ]

    catalog = {
        "version": 2,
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

    total_bytes = sum(f.stat().st_size for f in OUT_ROOT.rglob("*") if f.is_file())
    print(f"Done! Classes={len(classes_dict)}, Heroes={len(heroes_list)}, Enemies={len(enemies_list)}, Items={len(items_list)}, Biomes={len(biomes)}, Total Size={total_bytes / (1024*1024):.2f} MB")


if __name__ == "__main__":
    build_all()
