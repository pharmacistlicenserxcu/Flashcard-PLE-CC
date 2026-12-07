"""
Extract authentic Fire Emblem GBA UI frames, nameplates, 9-slice windowskins,
and game icons from _FE_Repo_Assets into assets/fe/ui/ with crisp RGBA transparency.
"""
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(r"c:\Users\thana\Desktop\PLE-CC\_FE_Repo_Assets")
OUT_DIR = Path(r"c:\Users\thana\Desktop\PLE-CC\PLE CC Flashcard\assets\fe\ui")


def knock_out_bg(im: Image.Image, bg_rgb: tuple[int, int, int], tolerance: int = 4) -> Image.Image:
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    r0, g0, b0 = bg_rgb
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            if abs(r - r0) <= tolerance and abs(g - g0) <= tolerance and abs(b - b0) <= tolerance:
                px[x, y] = (0, 0, 0, 0)
    return im


def scale_nearest(im: Image.Image, factor: int) -> Image.Image:
    return im.resize((im.width * factor, im.height * factor), Image.NEAREST)


def pad_to_square(im: Image.Image) -> Image.Image:
    w, h = im.size
    size = max(w, h)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, ((size - w) // 2, (size - h) // 2))
    return out


def extract_battle_hud():
    src = (
        REPO_ROOT
        / "BGs, Interface Elements"
        / "Battle Frames & Backgrounds"
        / "Sokaballa's Battle Screen"
        / "Full Battle Screen.png"
    )
    im = Image.open(src).convert("RGBA")
    bg_rgb = im.getpixel((0, 0))[:3]

    # Bottom HUD: x=5..251 (246px), y=108..160 (52px) -> 3x Nearest = 738x156
    bot = knock_out_bg(im.crop((5, 108, 251, 160)), bg_rgb, tolerance=3)
    scale_nearest(bot, 3).save(OUT_DIR / "fe_battle_frame.png")

    # Enemy Nameplate (top-left): x=5..67 (62px), y=5..27 (22px) -> 3x Nearest = 186x66
    enemy_name = knock_out_bg(im.crop((5, 5, 67, 27)), bg_rgb, tolerance=3)
    scale_nearest(enemy_name, 3).save(OUT_DIR / "fe_name_enemy.png")

    # Player Nameplate (top-right): x=189..251 (62px), y=5..27 (22px) -> 3x Nearest = 186x66
    player_name = knock_out_bg(im.crop((189, 5, 251, 27)), bg_rgb, tolerance=3)
    scale_nearest(player_name, 3).save(OUT_DIR / "fe_name_player.png")

    # Promotion Screen Frame (all-royal-blue bottom frame, mirrored symmetrically from Sokaballa's Promotion Screen.png)
    promo_src = (
        REPO_ROOT
        / "BGs, Interface Elements"
        / "Battle Frames & Backgrounds"
        / "Sokaballa's Battle Screen"
        / "Promotion Screen.png"
    )
    if promo_src.exists():
        pr = Image.open(promo_src).convert("RGBA")
        p_bg = pr.getpixel((0, 0))[:3]
        right_half = knock_out_bg(pr.crop((0, 4, 123, 56)), p_bg, tolerance=3)
        left_half = right_half.transpose(Image.FLIP_LEFT_RIGHT)
        promo_full = Image.new("RGBA", (246, 52), (0, 0, 0, 0))
        promo_full.paste(left_half, (0, 0))
        promo_full.paste(right_half, (123, 0))
        scale_nearest(promo_full, 3).save(OUT_DIR / "fe_promo_frame.png")

    # Authentic GBA 9-slice windowskin from Augenis's Save Control Menu (x=72..160, y=5..27)
    scm_src = (
        REPO_ROOT
        / "BGs, Interface Elements"
        / "Vanilla Fonts & Logos & Save Slots"
        / "{Augenis}"
        / "Save Control Menu - updated.png"
    )
    scm = Image.open(scm_src).convert("RGBA")
    scm_bg = scm.getpixel((0, 0))[:3]
    win = knock_out_bg(scm.crop((72, 5, 160, 27)), scm_bg, tolerance=3)
    scale_nearest(win, 2).save(OUT_DIR / "fe_window_navy.png")

    # Hollow 24x24 (3x) pixel bevel frame for crisp CSS border-image around dark navy panels
    # Outer 1px shadow (#181820), 1px highlight (#f8ebd0), 1px gold/tan (#b8a070), 1px inner edge (#383028)
    bw = 3  # 1 GBA pixel = 3px
    frame_gba = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    c_out = (24, 24, 36, 255)
    c_hi = (248, 232, 184, 255)
    c_mid = (212, 175, 55, 255)
    c_sh = (112, 82, 32, 255)
    c_in = (15, 23, 42, 242)
    for y in range(24):
        for x in range(24):
            d = min(x, y, 23 - x, 23 - y)
            corner = (x in (0, 23) and y in (0, 23)) or (
                (x in (0, 23) and y in (1, 22)) or (y in (0, 23) and x in (1, 22))
            )
            if x in (0, 23) and y in (0, 23):
                col = (0, 0, 0, 0)
            elif d == 0 or ((x in (1, 22)) and (y in (1, 22))):
                col = c_out
            elif d == 1:
                col = c_hi if (y < 12 or x < 12) else c_mid
            elif d == 2:
                col = c_mid
            elif d == 3:
                col = c_sh
            else:
                col = c_in
            if corner and d == 0:
                col = (0, 0, 0, 0)
            frame_gba.putpixel((x, y), col)
    scale_nearest(frame_gba, 2).save(OUT_DIR / "fe_window_gold.png")

    # Authentic Egyptian gold-winged frame backup
    eg_src = (
        REPO_ROOT
        / "BGs, Interface Elements"
        / "Battle Frames & Backgrounds"
        / "Fenreir's Egyptian-Style (F2E)"
        / "Full Battle Frame.png"
    )
    eg = Image.open(eg_src).convert("RGBA")
    eg_bg = eg.getpixel((0, 0))[:3]
    eg_bot = knock_out_bg(eg.crop((5, 104, 251, 160)), eg_bg, tolerance=3)
    scale_nearest(eg_bot, 2).save(OUT_DIR / "fe_battle_frame_gold.png")


def extract_game_icons():
    icons_dir = OUT_DIR / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)

    # 1. Heroes -> Hero Crest (upscale 2x nearest -> 32x32 crisp)
    hero_src = REPO_ROOT / "Item Icons" / "Items - Base" / "{2WB} (Vanilla + Blitz) Hero Crest.png"
    scale_nearest(Image.open(hero_src).convert("RGBA"), 2).save(icons_dir / "heroes.png")

    # 2. Bag / Convoy -> Transporter Tent sprite frame 0
    tent_src = REPO_ROOT / "Map Sprites" / "Bards, Dancers, Suppliers, Misc" / "Transporter (Tent) {IS}-stand.png"
    tent = Image.open(tent_src).convert("RGBA")
    tent_bg = tent.getpixel((0, 0))[:3]
    tent_frame = knock_out_bg(tent.crop((0, 0, 16, 32)), tent_bg, tolerance=6)
    bbox = tent_frame.getbbox()
    if bbox:
        tent_frame = tent_frame.crop(bbox)
    scale_nearest(pad_to_square(tent_frame).resize((16, 16), Image.NEAREST), 2).save(icons_dir / "bag.png")

    # 3. Shop -> Member Card
    shop_src = REPO_ROOT / "Item Icons" / "Items - Base" / "{2WB} (Vanilla + Blitz) Member Card.png"
    scale_nearest(Image.open(shop_src).convert("RGBA"), 2).save(icons_dir / "shop.png")

    # 4. Gold -> Gold Pouch
    gold_src = REPO_ROOT / "Item Icons" / "Items - Base" / "{2WB} (Vanilla + Blitz) Gold.png"
    scale_nearest(Image.open(gold_src).convert("RGBA"), 2).save(icons_dir / "gold.png")

    # 5. Map -> Scroll
    map_src = REPO_ROOT / "Item Icons" / "Items - Base" / "{Beansy} Scroll1 [F2E].png"
    map_im = Image.open(map_src).convert("RGBA")
    map_bg = map_im.getpixel((0, 0))[:3]
    scale_nearest(knock_out_bg(map_im, map_bg, tolerance=8), 2).save(icons_dir / "map.png")

    # 6. Fire Emblem Crest
    fe_src = REPO_ROOT / "Item Icons" / "Items - Base" / "{Batima} Fire Emblem.png"
    fe_im = Image.open(fe_src).convert("RGBA")
    fe_bg = fe_im.getpixel((0, 0))[:3]
    scale_nearest(knock_out_bg(fe_im, fe_bg, tolerance=8), 2).save(icons_dir / "emblem.png")

    # 7. Crisp 16x16 GBA-palette BGM Music Note & Speaker Icons (2x nearest -> 32x32)
    note_pattern = [
        "................",
        ".......oooooo...",
        "......oYYYYYYo..",
        "......oYYGGYYo..",
        "......oYYoGGYo..",
        "......oYooGGYo..",
        "......oYo.ooYo..",
        "......oYo..oYo..",
        "......oYo..oYo..",
        "...ooooYo.ooYo..",
        "..oYYYYYoYYYYo..",
        "..oYYGYYoYYGYo..",
        "..oYYYYYoYYYYo..",
        "...oooo..oooo...",
        "................",
        "................",
    ]
    note_off_pattern = [
        "................",
        ".......oooooo...",
        "......oYYYYYYo..",
        "..r...oYYGGYYo..",
        "...r..oYYoGGYo..",
        "....r.oYooGGYo..",
        ".....roYo.ooYo..",
        "......rYo..oYo..",
        "......oYo..rYo..",
        "...ooooYo.ooro..",
        "..oYYYYYoYYYYro.",
        "..oYYGYYoYYGYor.",
        "..oYYYYYoYYYYo..",
        "...oooo..oooo...",
        "................",
        "................",
    ]
    spk_on_pattern = [
        "................",
        ".......oo.......",
        "......oYYo..oo..",
        ".....oYGYo.oYYo.",
        "..ooooGGYo..oYo.",
        ".oYYYYGGYo...oYo",
        ".oYYGGGGYo.o.oYo",
        ".oYYGGGGYo.YYoYo",
        ".oYYGGGGYo.o.oYo",
        ".oYYYYGGYo...oYo",
        "..ooooGGYo..oYo.",
        ".....oYGYo.oYYo.",
        "......oYYo..oo..",
        ".......oo.......",
        "................",
        "................",
    ]
    spk_off_pattern = [
        "................",
        ".......oo.......",
        "......oYYo......",
        ".....oYGYo.o..o.",
        "..ooooGGYo.r..r.",
        ".oYYYYGGYo..rr..",
        ".oYYGGGGYo..rr..",
        ".oYYGGGGYo.r..r.",
        ".oYYGGGGYo......",
        ".oYYYYGGYo......",
        "..ooooGGYo......",
        ".....oYGYo......",
        "......oYYo......",
        ".......oo.......",
        "................",
        "................",
    ]
    palette = {
        ".": (0, 0, 0, 0),
        "o": (40, 24, 16, 255),
        "Y": (252, 236, 132, 255),
        "G": (216, 144, 32, 255),
        "r": (248, 88, 88, 255),
    }

    def render_pattern(pat, fname):
        out = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        for y, row in enumerate(pat):
            for x, ch in enumerate(row):
                out.putpixel((x, y), palette.get(ch, (0, 0, 0, 0)))
        scale_nearest(out, 2).save(icons_dir / fname)

    render_pattern(note_pattern, "bgm_on.png")
    render_pattern(note_off_pattern, "bgm_off.png")
    render_pattern(spk_on_pattern, "sfx_on.png")
    render_pattern(spk_off_pattern, "sfx_off.png")


if __name__ == "__main__":
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    extract_battle_hud()
    extract_game_icons()
    print("Exported 2x/3x authentic FE UI frames & game icons to", OUT_DIR)
