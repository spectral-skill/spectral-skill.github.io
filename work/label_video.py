"""Label and encode a raw side-by-side render: python label_video.py raw.npz out.mp4"""
import os, sys, subprocess, numpy as np
from PIL import Image, ImageDraw, ImageFont
d = np.load(sys.argv[1]); frames, labels, W = d["frames"], [str(x) for x in d["labels"]], int(d["w"])
try: font = ImageFont.truetype(os.environ.get("LABEL_FONT", "DejaVuSans.ttf"), 20)  # any TrueType font; set LABEL_FONT to choose one
except OSError: font = ImageFont.load_default(size=20)
H, TW = frames.shape[1], frames.shape[2]
p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{TW}x{H}", "-r", "25", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", sys.argv[2]], stdin=subprocess.PIPE)
for f in frames:
    im = Image.fromarray(f); dr = ImageDraw.Draw(im)
    for i, l in enumerate(labels): dr.rectangle([i * W, 0, i * W + W, 28], fill=(0, 0, 0)); dr.text((i * W + 8, 4), l, fill=(255, 220, 90), font=font)
    p.stdin.write(np.asarray(im).tobytes())
p.stdin.close(); p.wait(); print(sys.argv[2])
