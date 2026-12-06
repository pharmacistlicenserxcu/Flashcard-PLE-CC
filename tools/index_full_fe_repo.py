#!/usr/bin/env python3
"""
Full FE-Repo Indexer (All 2,033 Character/Class Folders & 6,992 GIFs)
for PLE CC Flashcard Fire Emblem GBA Mode.
Generates:
  - assets/fe/fe-full-repo-index.js (compact zero-fetch index for Vault)
  - Upgrades assets/fe/bgs/*.png & platforms/*.png with curated {Sacred War} & {WAve} battlegrounds
"""

import json
import re
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(r"c:\Users\thana\Desktop\PLE-CC\_FE_Repo_Assets")
OUT_ROOT = Path(r"c:\Users\thana\Desktop\PLE-CC\PLE CC Flashcard\assets\fe")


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


def upgrade_battle_backgrounds():
    bg_root = REPO_ROOT / "BGs, Interface Elements" / "Battle Frames & Backgrounds"
    sw_dir = bg_root / "{Sacred War} Backgrounds"
    wave_dir = bg_root / "{WAve} Battle Backgrounds [F2E]"
    bbg_dir = bg_root / "{7743}  Battle Backgrounds"
    plat_dir = bg_root / "{Cynon} Battle Platforms (All F2E)"
    plats = sorted(plat_dir.glob("*.png")) if plat_dir.exists() else []

    def pick_bg(candidates):
        for folder, name_part in candidates:
            if not folder.exists():
                continue
            for p in sorted(folder.glob("*.png")):
                if name_part.lower() in p.name.lower():
                    return p
        return None

    def pick_plat(kws, fallback_idx=0):
        for kw in kws:
            for p in plats:
                if kw.lower() in p.name.lower():
                    return p
        return plats[fallback_idx % len(plats)] if plats else None

    specs = [
        ("plains", [(sw_dir, "FE Plains Remake.png"), (bbg_dir, "bbg1.png")], ["Plains Light", "Grass", "Plains"]),
        ("forest", [(sw_dir, "FE Forest Remake.png"), (wave_dir, "Background 1.png")], ["Forest Light", "Forest"]),
        ("castle", [(sw_dir, "FE Castle Remake.png"), (sw_dir, "FE Castle Remake (Blue)")], ["Castle", "Stone", "Brick"]),
        ("desert", [(sw_dir, "FE Desert Remake.png"), (bbg_dir, "bbg15.png")], ["Desert", "Sand"]),
        ("mountain", [(sw_dir, "FE Mountain Remake.png"), (sw_dir, "FE Mountain Remake (Noon).png")], ["Mountain", "Cliff", "Rock"]),
        ("ruins", [(sw_dir, "FE Fort Interior Remake.png"), (sw_dir, "FE Castle Interior Remake")], ["Ruins", "Temple", "Dark"]),
        ("tower", [(sw_dir, "FE Tower Remake.png"), (sw_dir, "FE Gates Remake.png")], ["Tower", "Marble", "Stone"]),
        ("night", [(sw_dir, "FE Forest Remake (Night).png"), (sw_dir, "Night")], ["Forest Dark", "Dark"]),
        ("snow", [(sw_dir, "FE River Remake.png"), (wave_dir, "Background 14.png")], ["Snow", "Ice", "Tundra"]),
        ("volcano", [(sw_dir, "FE Lava Remake.png"), (sw_dir, "FE Final Remake.png")], ["Lava", "Volcan", "Gate"]),
    ]

    bgs_out = OUT_ROOT / "bgs"
    plats_out = OUT_ROOT / "platforms"
    bgs_out.mkdir(parents=True, exist_ok=True)
    plats_out.mkdir(parents=True, exist_ok=True)

    for i, (bid, bg_cands, plat_kws) in enumerate(specs):
        bg_src = pick_bg(bg_cands)
        if bg_src:
            im = Image.open(bg_src).convert("RGBA")
            if im.size != (240, 160):
                im = im.resize((240, 160), Image.Resampling.NEAREST)
            im.save(bgs_out / f"{bid}.png", optimize=True)
            print(f"  [BG] {bid:10s} <- {bg_src.name}")
        plat_src = pick_plat(plat_kws, i * 5)
        if plat_src:
            im = remove_chroma_key(Image.open(plat_src))
            im.save(plats_out / f"{bid}.png", optimize=True)


def infer_class_profile(cat_name: str, folder_name: str, weapon_labels: list[str]):
    cat_l = cat_name.lower()
    fn_l = folder_name.lower()
    w_joined = " ".join(weapon_labels).lower()

    tier = 2 if any(k in fn_l for k in ["t2", "master", "swordmaster", "paladin", "general", "sage", "bishop", "druid", "sniper", "warrior", "hero", "berserker", "halberdier", "wyvern lord", "falco", "valk", "assassin", "rogue", "malig", "great knight", "dark knight", "vanguard", "conqueror", "queen", "king", "emperor", "lord]"]) else 1
    if any(k in fn_l for k in ["t3", "trueblade", "archsage", "gold knight", "sentinel", "baron", "marksman", "sephiroth", "demon king", "dragon", "duma", "idunn"]):
        tier = 3

    wtypes = []
    if "sword" in w_joined or "swd" in cat_l:
        wtypes.append("sword")
    if "lance" in w_joined or "lnc" in cat_l:
        wtypes.append("lance")
    if "axe" in w_joined or "handaxe" in w_joined or "axe" in cat_l:
        wtypes.append("axe")
    if "bow" in w_joined or "bow" in cat_l:
        wtypes.append("bow")
    if "magic" in w_joined or "magi" in cat_l or "valk" in cat_l:
        if "dark" in cat_l or "dark" in fn_l:
            wtypes.append("dark")
        elif "holy" in cat_l or "bishop" in fn_l or "monk" in fn_l or "light" in fn_l:
            wtypes.append("light")
        else:
            wtypes.append("anima")
    if not wtypes:
        if "dragon" in cat_l or "monster" in cat_l:
            wtypes.append("anima")
        else:
            wtypes.append("sword")
    wtypes = list(dict.fromkeys(wtypes))

    # Skill mapping
    skill = "sol"
    if "myrm" in cat_l or "swordmaster" in fn_l:
        skill = "astra"
    elif "thief" in cat_l or "assassin" in fn_l:
        skill = "lethality"
    elif "knight" in cat_l or "general" in fn_l:
        skill = "great_shield"
    elif "axe" in cat_l or "dark" in cat_l:
        skill = "luna"
    elif "lnc" in cat_l or "pegs" in cat_l or "wyvern" in cat_l:
        skill = "pierce"
    elif "magi" in cat_l:
        skill = "flare"
    elif "lord" in cat_l:
        skill = "aether"

    # Base stats scaled by tier
    t_bonus = (tier - 1) * 7
    base = {
        "hp": 19 + t_bonus + (4 if "knight" in cat_l or "axe" in cat_l else 0),
        "atk": 7 + (tier - 1) * 6,
        "skl": 8 + (tier - 1) * 5,
        "spd": 8 + (tier - 1) * 5,
        "lck": 6 + (tier - 1) * 3,
        "def": 5 + (tier - 1) * 4 + (5 if "knight" in cat_l else 0),
        "res": 4 + (tier - 1) * 4 + (5 if "magi" in cat_l else 0),
    }
    return tier, wtypes, skill, base


def clean_display_name(folder_name: str) -> str:
    # Remove leading [Tag] and trailing by Author
    name = re.sub(r"^\[[^\]]+\]\s*", "", folder_name).strip()
    name = re.sub(r"\s+by\s+.+$", "", name, flags=re.I).strip()
    name = re.sub(r"\s*\[[MFU]\]\s*", " ", name).strip()
    return name or folder_name


def extract_author(folder_name: str, folder_path: Path) -> str:
    m = re.search(r"\bby\s+(.+)$", folder_name, re.I)
    if m:
        return m.group(1).strip()
    cred = folder_path / "CREDITS.txt"
    if cred.exists():
        first = cred.read_text(encoding="utf-8", errors="ignore").strip().splitlines()
        if first:
            return first[0][:60]
    return "FEUniverse Community"


def index_full_repo():
    ba_root = REPO_ROOT / "Battle Animations"
    categories = []
    entries = []

    # Map existing compiled local portraits for quick matching
    local_portraits = {}
    for p in (OUT_ROOT / "portraits").glob("hero_*.png"):
        key = p.stem.replace("hero_", "").lower()
        local_portraits[key] = f"assets/fe/portraits/{p.name}"

    # Also build quick index of Portrait Repository relative paths
    port_root = REPO_ROOT / "Portrait Repository"
    repo_portraits = []
    for p in port_root.rglob("*.png"):
        if "sheet" in p.name.lower() or "tutorial" in p.name.lower():
            continue
        rel = p.relative_to(REPO_ROOT).as_posix()
        repo_portraits.append((p.stem.lower(), rel))

    def match_portrait(name_l: str, wtypes: list[str]) -> str:
        # 1. Exact local hero portrait match
        for k, v in local_portraits.items():
            if len(k) >= 3 and re.search(rf"\b{re.escape(k)}\b", name_l):
                return v
        # 2. Match in repo_portraits by key words
        tokens = [t for t in re.split(r"[^a-z0-9]+", name_l) if len(t) >= 4 and t not in {"vanilla", "custom", "reskin", "variant", "style", "repal", "repalette", "weapons", "magic", "sword", "lance", "shield", "armor", "knight", "generic"}]
        for tok in tokens[:3]:
            for stem, rel in repo_portraits:
                if tok in stem:
                    return "REPO:" + rel
        return "assets/fe/portraits/enemy_generic.png"

    cat_dirs = sorted([d for d in ba_root.iterdir() if d.is_dir()], key=lambda d: d.name.lower())
    for cat_idx, cdir in enumerate(cat_dirs):
        categories.append(cdir.name)
        unit_dirs = sorted([d for d in cdir.iterdir() if d.is_dir()], key=lambda d: d.name.lower())
        for udir in unit_dirs:
            # Find weapon subfolders with GIFs
            subs = sorted([s for s in udir.iterdir() if s.is_dir()], key=lambda s: s.name.lower())
            variants = []
            for s in subs:
                if "unarmed" in s.name.lower() and len(subs) > 1:
                    continue
                gifs = sorted(s.glob("*.gif"))
                if not gifs:
                    continue
                pngs = sorted(s.glob("*_000.png")) or sorted([p for p in s.glob("*.png") if "sheet" not in p.name.lower()])
                gif_rel = gifs[0].relative_to(REPO_ROOT).as_posix()
                idle_rel = pngs[0].relative_to(REPO_ROOT).as_posix() if pngs else ""
                wlabel = re.sub(r"^\d+\.\s*", "", s.name).strip()
                variants.append([wlabel, gif_rel, idle_rel])

            # Fallback if GIFs sit directly in udir
            if not variants:
                gifs = sorted(udir.glob("*.gif"))
                if gifs:
                    pngs = sorted(udir.glob("*_000.png")) or sorted([p for p in udir.glob("*.png") if "sheet" not in p.name.lower()])
                    variants.append([
                        "Default",
                        gifs[0].relative_to(REPO_ROOT).as_posix(),
                        pngs[0].relative_to(REPO_ROOT).as_posix() if pngs else "",
                    ])

            if not variants:
                continue

            disp = clean_display_name(udir.name)
            author = extract_author(udir.name, udir)
            tier, wtypes, skill, base = infer_class_profile(cdir.name, udir.name, [v[0] for v in variants])
            port = match_portrait(disp.lower() + " " + udir.name.lower(), wtypes)

            uid = f"repo_{len(entries) + 1:04d}"
            # Compact tuple/object for ultra-fast load
            entries.append({
                "id": uid,
                "n": disp,
                "raw": udir.name,
                "c": cat_idx,
                "a": author,
                "t": tier,
                "w": wtypes,
                "s": skill,
                "b": [base["hp"], base["atk"], base["skl"], base["spd"], base["lck"], base["def"], base["res"]],
                "p": port,
                "v": variants,
            })

    payload = {"categories": categories, "entries": entries}
    out_js = OUT_ROOT / "fe-full-repo-index.js"
    out_js.write_text(
        "// Auto-generated Full FE-Repo Index (All Battle Animations & Fan Animations)\n"
        "window.FE_FULL_REPO = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(f"Indexed {len(entries)} units across {len(categories)} categories -> {out_js.name} ({out_js.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    print("Upgrading battle backgrounds & platforms...")
    upgrade_battle_backgrounds()
    print("Indexing all FE-Repo Battle Animations...")
    index_full_repo()
