"""Draw the big numbers 1, 2, 3 above the cups on the rendered frames. python overlay.py <frames dir> <out dir>"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont
SRC, OUT = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import timeline as TL

# A copied job keeps overlay_text.py beside this script.
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from overlay_text import draw_title, load_title

TITLE = load_title(TL.HERE)

FPS, LAND, PARTY = TL.FPS, TL.LAND, TL.PARTY
COL = [(242, 26, 31), (255, 184, 8), (15, 97, 242)]
A = json.load(open(os.path.join(SRC, "anchors.json")))
os.makedirs(OUT, exist_ok=True)
TITLE_FONT = "C:/Windows/Fonts/bahnschrift.ttf"
FONT = "C:/Windows/Fonts/ariblk.ttf"
def pop(tau):
    if tau < 0: return 0.0
    if tau < 0.22:                       # overshoot, then settle
        v = tau / 0.22
        return 1.25 * math.sin(v * math.pi / 2) if v < 0.7 else 1.25 - 0.25 * (v - 0.7) / 0.3 * 1.0 + 0.0 * v
    return 1.0
for name in sorted(n for n in os.listdir(SRC) if n.startswith("f_") and n.endswith(".png")):
    f = int(name[2:6]); t = f / FPS
    im = Image.open(os.path.join(SRC, name)).convert("RGB")
    W, H = im.size
    d = ImageDraw.Draw(im)
    for i in range(3):
        s = pop(t - LAND[i])
        if s <= 0: continue
        tau = t - PARTY - i * 0.09
        hop = 0.03 * H * abs(math.sin(tau * math.pi / 0.36)) * math.exp(-tau * 0.55) if tau > 0 else 0
        size = max(8, int(0.15 * H * s))
        font = ImageFont.truetype(FONT, size)
        x, y = A[str(f)][f"num{i}"]
        cx, cy = x * W, y * H - hop
        txt = str(i + 1)
        o = max(2, size // 9)
        d.text((cx + o * 0.5, cy + o * 0.9), txt, font=font, anchor="mm", fill=(20, 40, 90), stroke_width=o, stroke_fill=(20, 40, 90))
        d.text((cx, cy), txt, font=font, anchor="mm", fill=COL[i], stroke_width=o, stroke_fill=(255, 255, 255))
    draw_title(im, t, TITLE, lambda size: ImageFont.truetype(TITLE_FONT, size))
    im.save(os.path.join(OUT, f"o_{f + 1:04d}.jpg"), quality=95)
print("overlay done")
