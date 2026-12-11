"""Text, counter, labels and grade, drawn on the rendered frames. python overlay.py <frames dir> <out dir> [a,b]"""
import sys, os, json, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import timeline as TL

# A copied job keeps overlay_text.py beside this script.
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from overlay_text import caption_spans, draw_title, load_title

SRC, DST = sys.argv[1], sys.argv[2]
W, H = 1080, 1920
ANCH = json.load(open(os.path.join(SRC, "anchors.json")))
BLK = "C:/Windows/Fonts/ariblk.ttf"
BAHN = "C:/Windows/Fonts/bahnschrift.ttf"
_fonts = {}
TITLE = load_title(TL.HERE)


def font(path, size):
    k = (path, size)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(path, size)
    return _fonts[k]


KEY = set("bee gone nothing pollen three four almonds first apples blueberries cherries expensive surprise starve wind "
          "bread cereal chocolate flies colour enough honey last ever breakfast swat".split())

# caption chunks: up to 3 words, cut at punctuation
CHUNKS = []
cur = []
for k, raw, a, b in TL.WORDS:
    cur.append((k, raw, a, b))
    if len(cur) == 3 or raw[-1] in ".,?!":
        CHUNKS.append(cur)
        cur = []
if cur:
    CHUNKS.append(cur)
SPANS = caption_spans(CHUNKS, TL.SHOTS, TL.FPS, hold=0.9)

EV = TL.EV
DAY_CUES = [(0.0, 0)] + [
    (TL.word(key, after=TL.S(i) - 0.10), day)
    for i, key, day in (
        (1, "one", 1), (2, "pollen", 2), (3, "spring", 40), (4, "almonds", 75),
        (5, "apples", 110), (6, "starve", 190), (8, "chocolate", 280), (9, "table", 350),
    )
] + [(EV["colour_gone"], 365)]
# labels: (start, end, anchor, title, sub, colour)
LABELS = [
    (EV["almonds_go"] - 0.2, TL.S(5) - 0.1, "almonds", "ALMONDS", "need honeybees", (255, 214, 64)),
    (EV["bread_stay"], TL.S(8) - 0.1, "bread", "BREAD STAYS", "wheat uses the wind", (140, 235, 140)),
    (EV["cereal_stay"], TL.S(8) - 0.1, "cereal", "CEREAL STAYS", "so do rice and corn", (140, 235, 140)),
    (EV["flies"] - 0.5, TL.S(9) - 0.1, "choc", "CHOCOLATE", "pollinated by tiny flies", (255, 214, 64)),
    (EV["last_one"] - 0.3, TL.S(12) - 0.1, "honey", "THE LAST JAR", "", (255, 190, 60)),
]
BIG = [(EV["three_of_four"], TL.S(3) - 0.15, "3 in 4", "food crops lean on pollinators")]

yy, xx = np.mgrid[0:H, 0:W]
VIG = 1.0 - 0.34 * np.clip((((xx - W / 2) / (W * 0.78)) ** 2 + ((yy - H / 2) / (H * 0.74)) ** 2), 0, 1) ** 1.4
VIG = VIG[..., None].astype(np.float32)


def sat_at(t):
    a, b, c = TL.S(9), EV["colour_gone"] + 0.6, TL.S(11)
    if t < a:
        return 1.08
    if t < b:
        return 1.08 - 0.58 * (t - a) / (b - a)
    if t < c:
        return 0.50
    return min(1.12, 0.50 + (t - c) * 1.6)


def outlined(d, xy, text, f, fill, stroke=8, anchor="mm"):
    d.text(xy, text, font=f, fill=fill, stroke_width=stroke, stroke_fill=(0, 0, 0), anchor=anchor)


def pop(u):
    return 1.0 + 0.18 * math.exp(-u * 14) * math.cos(u * 22) if u >= 0 else 0.0


def draw(f):
    t = f / TL.FPS
    im = Image.open(os.path.join(SRC, f"f_{f:04d}.jpg")).convert("RGB")
    if im.size != (W, H):
        im = im.resize((W, H), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    g = a.mean(axis=2, keepdims=True)
    a = g + (a - g) * sat_at(t)
    glow = np.asarray(im.filter(ImageFilter.GaussianBlur(22))).astype(np.float32)
    a = a + 0.10 * np.clip(glow - 150, 0, 255)
    a = np.clip(a * VIG, 0, 255)
    # No fade in and no fade out: a Short loops, so the first and the last frame are full brightness (2026-12-04: every
    # video copied from this file ended on a fade to dark).
    im = Image.fromarray(a.astype(np.uint8))
    d = ImageDraw.Draw(im, "RGBA")

    # counter
    day = next(day for cue, day in reversed(DAY_CUES) if cue <= t)
    txt = f"DAY {day}"
    fc = font(BAHN, 78)
    wbox = d.textbbox((0, 0), "DAY 365", font=fc)
    x0, y0 = 54, 190
    d.rounded_rectangle((x0, y0, x0 + wbox[2] + 64, y0 + 112), radius=26, fill=(12, 12, 14, 185))
    d.text((x0 + 32, y0 + 56), txt, font=fc, fill=(255, 214, 64) if day < 365 else (255, 120, 90), anchor="lm")
    bar = min(1.0, day / 365)
    d.rounded_rectangle((x0, y0 + 124, x0 + wbox[2] + 64, y0 + 136), radius=6, fill=(12, 12, 14, 150))
    d.rounded_rectangle((x0, y0 + 124, x0 + 12 + (wbox[2] + 52) * bar, y0 + 136), radius=6, fill=(255, 214, 64, 235))

    # big number
    for a0, b0, big, sub in BIG:
        if a0 <= t < b0:
            k = pop(t - a0)
            outlined(d, (W / 2, 560), big, font(BLK, int(210 * k)), (255, 214, 64), 12)
            outlined(d, (W / 2, 720), sub, font(BLK, 54), (255, 255, 255), 7)

    # labels on things
    rec = ANCH.get(str(f), {})
    for a0, b0, name, title, sub, colr in LABELS:
        if a0 <= t < b0 and name in rec and rec[name][2]:
            px, py = rec[name][0] * W, rec[name][1] * H
            ft, fs = font(BLK, 62), font(BAHN, 46)
            tw = max(d.textlength(title, font=ft), d.textlength(sub, font=fs) if sub else 0)
            cx = min(max(px, tw / 2 + 40), W - tw / 2 - 150)
            ly = max(390, min(py - 250, 1080))
            k = min(1.0, (t - a0) / 0.18)
            d.line((px, py - 20, cx, ly + 70), fill=(255, 255, 255, int(230 * k)), width=5)
            d.ellipse((px - 11, py - 31, px + 11, py - 9), fill=(*colr, 255), outline=(0, 0, 0, 255), width=3)
            outlined(d, (cx, ly), title, ft, colr, 7)
            if sub:
                outlined(d, (cx, ly + 62), sub, fs, (255, 255, 255), 5)

    # captions
    for a0, b0, ch in SPANS:
        if a0 <= f < b0:
            size = 96
            words = [raw.upper() for _, raw, _, _ in ch]
            while True:
                fcap = font(BLK, size)
                sp = d.textlength(" ", font=fcap)
                widths = [d.textlength(w, font=fcap) for w in words]
                total = sum(widths) + sp * (len(words) - 1)
                if total <= W - 110 or size <= 50:
                    break
                size -= 6
            k = pop(t - a0)
            x, y = W / 2 - total / 2, int(H * 0.69)
            for (key, raw, wa, wb), wtxt, ww in zip(ch, words, widths):
                spoken = t >= wa - 0.03
                colr = (255, 221, 51) if (key in KEY and spoken) else (255, 255, 255)
                fnt = fcap
                outlined(d, (x + ww / 2, y), wtxt, fnt, colr, 9)
                x += ww + sp
    draw_title(im, t, TITLE, lambda size: font(BAHN, size))
    im.save(os.path.join(DST, f"o_{f:04d}.jpg"), quality=93)


if __name__ == "__main__":
    import re
    from concurrent.futures import ProcessPoolExecutor
    os.makedirs(DST, exist_ok=True)
    have = sorted({int(n[2:6]) for n in os.listdir(SRC) if re.fullmatch(r"f_\d{4}\.jpg", n)})
    if len(sys.argv) > 3:
        a, b = (int(x) for x in sys.argv[3].split(","))
        have = [f for f in have if a <= f < b]
    # One process for every 8 frames, at most 16. OVERLAY_PROCS=4 lowers it (another video is rendering), =1 is the plain loop.
    procs = min(int(os.environ.get("OVERLAY_PROCS", 16)), os.cpu_count() or 1, len(have) // 8)
    if procs < 2:
        for f in have:
            draw(f)
    else:  # video fs-1209-auto-9, 930 frames: 102 s in one process, 15 s in 16, the same pictures (2026-12-09)
        with ProcessPoolExecutor(procs) as p:  # unlike multiprocessing.Pool, a worker that dies raises here instead of hanging
            list(p.map(draw, have, chunksize=8))
    print("overlay", len(have))
