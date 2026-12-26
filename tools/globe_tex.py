"""Makes assets/globe/earth.js, the globe's map, from NASA's Black Marble 2016 (public domain):
https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/ (BlackMarble_2016_01deg.jpg)
Usage: python3 tools/globe_tex.py BlackMarble_2016_01deg.jpg   (needs numpy and Pillow)

One greyscale picture: city lights on top (3072x1536), land and ice below at half size (1536x768). It is stored as a
data URI in a script because WebGL refuses pictures loaded from file://, and the guide has to work from a USB stick.
"""
import base64, io, os, sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 3072, 1536
a = np.asarray(Image.open(sys.argv[1]).convert("RGB").resize((W, H), Image.LANCZOS)).astype(float)
lum = a.mean(-1)
warm = (a[..., 0] > 0.8 * a[..., 2]) | (lum > 90)          # city light is warm or white; land, sea and ice are blue
small = Image.fromarray(np.clip(lum, 0, 70).astype("uint8"))
land = small.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(9))     # wipes anything as small as a town
land = np.asarray(land).astype(float)
keep = np.where(warm, land, np.clip(lum, 0, 70))           # keep crisp coasts wherever there is no city
land = np.asarray(Image.fromarray(keep.astype("uint8")).filter(ImageFilter.MedianFilter(5))).astype(float)
lights = np.where(warm, np.clip(lum - land - 6, 0, None) * 1.25, 0)

sheet = Image.new("L", (W, H + H // 2))
sheet.paste(Image.fromarray(np.clip(lights, 0, 255).astype("uint8")), (0, 0))
sheet.paste(Image.fromarray(np.clip((land - 8) * 4, 0, 255).astype("uint8")).resize((W // 2, H // 2), Image.LANCZOS), (0, H))
buf = io.BytesIO()
sheet.save(buf, "WEBP", quality=70, method=6)
out = os.path.join(os.path.dirname(__file__), "..", "assets", "globe", "earth.js")
with open(out, "w") as f:
    f.write("/* NASA Black Marble 2016 (public domain), made by tools/globe_tex.py */\n")
    f.write('window.LL_EARTH="data:image/webp;base64,%s";\n' % base64.b64encode(buf.getvalue()).decode())
print("assets/globe/earth.js", os.path.getsize(out) // 1024, "KB")
if len(sys.argv) > 2:
    sheet.save(sys.argv[2])
