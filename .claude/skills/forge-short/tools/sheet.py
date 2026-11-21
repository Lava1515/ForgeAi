"""Contact sheet: python sheet.py <frames dir> <out.jpg> [cols] [thumb width]"""
import sys, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 7
tw = int(sys.argv[4]) if len(sys.argv) > 4 else 270
fs = sorted(f for f in os.listdir(d) if f.endswith(".jpg"))
ims = [Image.open(os.path.join(d, f)) for f in fs]
th = int(tw * ims[0].height / ims[0].width)
rows = (len(ims) + cols - 1) // cols
sh = Image.new("RGB", (cols * tw, rows * th), "black")
for i, (im, f) in enumerate(zip(ims, fs)):
    t = im.resize((tw, th))
    ImageDraw.Draw(t).text((6, 4), f[2:6], fill="yellow")
    sh.paste(t, ((i % cols) * tw, (i // cols) * th))
sh.save(out, quality=88)
