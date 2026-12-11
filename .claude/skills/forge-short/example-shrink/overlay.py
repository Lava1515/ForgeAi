"""Captions, the height counter and grade, drawn on the rendered frames. python overlay.py <frames dir> <out dir> [a,b]"""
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
ANCH = {}
for n in os.listdir(SRC):
    if n.startswith("anchors") and n.endswith(".json"):
        ANCH.update(json.load(open(os.path.join(SRC, n))))
BLK = "C:/Windows/Fonts/ariblk.ttf"
BAHN = "C:/Windows/Fonts/bahnschrift.ttf"
_fonts = {}
TITLE = load_title(TL.HERE)


def font(path, size):
    k = (path, size)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(path, size)
    return _fonts[k]


KEY = set("half tower boulders ant bigger dust swallow hair trunk bacteria whales out light dna atom".split())
SIZE_OF = ["A SODA CAN", "YOUR THUMB", "A GRAIN OF RICE", "AN ANT", "A GRAIN OF SAND", "A DUST MITE", "ONE SKIN CELL", "A VIRUS",
           "SMALLER THAN LIGHT", "THE WIDTH OF DNA", "AN ATOM", ""]

HEIGHT_CUES = [(0.0, 0)] + [
    (TL.word(key, after=TL.S(i) - 0.10), i)
    for i, key in enumerate(("mug", "crumbs", "ant", "fall", "drop", "hair", "bacteria", "light", "dna", "atom"), 1)
]

CHUNKS, cur = [], []
for k, raw, a, b in TL.WORDS:
    cur.append((k, raw, a, b))
    if len(cur) == 3 or raw[-1] in ".,?!":
        CHUNKS.append(cur)
        cur = []
if cur:
    CHUNKS.append(cur)
SPANS = caption_spans(CHUNKS, TL.SHOTS, TL.FPS)

yy, xx = np.mgrid[0:H, 0:W]
VIG = 1.0 - 0.30 * np.clip((((xx - W / 2) / (W * 0.78)) ** 2 + ((yy - H / 2) / (H * 0.74)) ** 2), 0, 1) ** 1.4
VIG = VIG[..., None].astype(np.float32)


def outlined(d, xy, text, f, fill, stroke=8, anchor="mm"):
    d.text(xy, text, font=f, fill=fill, stroke_width=stroke, stroke_fill=(0, 0, 0), anchor=anchor)


def pop(u):
    return 1.0 + 0.18 * math.exp(-u * 14) * math.cos(u * 22) if u >= 0 else 0.0


def draw(f):
    t = f / TL.FPS
    sh = TL.shot_at(t)
    im = Image.open(os.path.join(SRC, f"f_{f:04d}.jpg")).convert("RGB")
    if im.size != (W, H):
        im = im.resize((W, H), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    g = a.mean(axis=2, keepdims=True)
    a = g + (a - g) * 1.12
    glow = np.asarray(im.filter(ImageFilter.GaussianBlur(24))).astype(np.float32)
    a = a + 0.16 * np.clip(glow - 140, 0, 255)
    since = t - sh["a"]
    flash = 0.5 * math.exp(-since * 16) if sh["i"] > 0 else 0.0     # a short flash on every cut
    a = np.clip(a * VIG * (1 + flash) + 255 * flash * 0.25, 0, 255)
    im = Image.fromarray(a.astype(np.uint8))
    d = ImageDraw.Draw(im, "RGBA")

    # Hold the displayed height and comparison until their narration cue.
    cue, index = next((cue, index) for cue, index in reversed(HEIGHT_CUES) if cue <= t)
    h = TL.HKEY[index]
    txt = TL.height_text(h)
    x0, y0 = 54, 176
    fl, fc, fs = font(BAHN, 40), font(BAHN, 104), font(BAHN, 44)
    sub = SIZE_OF[index]
    bw = max(430, int(d.textlength(sub, font=fs)) + 60)
    d.rounded_rectangle((x0, y0, x0 + bw, y0 + (236 if sub else 176)), radius=28, fill=(10, 10, 14, 190))
    d.text((x0 + 30, y0 + 34), "YOUR HEIGHT", font=fl, fill=(200, 200, 205), anchor="lm")
    kk = 1.0 + 0.10 * math.exp(-(t - cue) * 12)
    d.text((x0 + 30, y0 + 112), txt, font=font(BAHN, int(104 * kk)), fill=(255, 221, 51), anchor="lm")
    if sub:
        d.text((x0 + 30, y0 + 198), sub, font=fs, fill=(120, 235, 255), anchor="lm")

    # "YOU" when you are hard to find
    rec = ANCH.get(str(f), {}).get("you")
    if rec and rec[2] and sh["i"] == 10 and since > 0.9:
        px, py = rec[0] * W, rec[1] * H
        if 60 < px < W - 60 and 420 < py < H * 0.62:
            d.line((px + 20, py - 20, px + 110, py - 110), fill=(255, 255, 255, 235), width=6)
            d.ellipse((px - 14, py - 14, px + 14, py + 14), outline=(255, 221, 51, 255), width=5)
            outlined(d, (px + 170, py - 140), "YOU", font(BLK, 64), (255, 221, 51), 7)

    # captions
    for a0, b0, ch in SPANS:
        if a0 <= f < b0:
            size = 100
            words = [raw.upper() for _, raw, _, _ in ch]
            while True:
                fcap = font(BLK, size)
                sp = d.textlength(" ", font=fcap)
                widths = [d.textlength(w, font=fcap) for w in words]
                total = sum(widths) + sp * (len(words) - 1)
                if total <= W - 110 or size <= 50:
                    break
                size -= 6
            x, y = W / 2 - total / 2, int(H * 0.70)
            for (key, raw, wa, wb), wtxt, ww in zip(ch, words, widths):
                spoken = t >= wa - 0.03
                colr = (255, 221, 51) if (key in KEY and spoken) else (255, 255, 255)
                outlined(d, (x + ww / 2, y), wtxt, fcap, colr, 9)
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
