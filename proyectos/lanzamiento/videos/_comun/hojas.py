# hojas de control: tiras de 4 fotos a buen tamaño
import sys, glob
from PIL import Image
d = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 4; w = 1720 // n - 4
fs = sorted(glob.glob(d + '/f0*.png'))
for i in range(0, len(fs), n):
    ims = [Image.open(f).convert('RGB').resize((w, w * 16 // 9)) for f in fs[i:i + n]]
    H = Image.new('RGB', ((w + 4) * len(ims), w * 16 // 9), (0, 0, 0))
    for k, im in enumerate(ims): H.paste(im, (k * (w + 4), 0))
    H.save(f'{d}/h{i // n}.jpg', quality=88)
