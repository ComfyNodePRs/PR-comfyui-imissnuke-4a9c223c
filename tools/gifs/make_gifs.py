#!/usr/bin/env python3
"""tools/gifs/.frames/<scene>/ (from record.mjs) -> js/gifs/<scene>.gif, then the base64 copy.

    python tools/gifs/make_gifs.py [scene ...]

One palette per GIF (from up to 24 of its frames, plus ImissNuke's accent colours, which are too small
to win a slot on their own), no dithering, so a pixel that does not change keeps its index and Pillow
stores only what changed. Frames closer than 1/12 s are merged (1/8 s for the two that redraw the
whole canvas). The last frame holds 1.4 s before the loop. Needs Pillow.
Then runs tools/gifs_base64.py so extras/imissnuke_clips_to_folder.py matches js/gifs.
"""
import json
import os
import subprocess
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
FRAMES = os.path.join(HERE, '.frames')
OUT = os.path.join(ROOT, 'js', 'gifs')
FPS = {'smooth-zoom': 8, 'color': 8}
COLORS = 96
ACCENTS = [(0xF2, 0xFF, 0x59), (0xFB, 0xBF, 0x24), (0xE5, 0x8C, 0x2C), (0xFF, 0xD6, 0x5A), (0xF1, 0xF1, 0xF1),
           (0x21, 0x19, 0x27), (0x5C, 0x94, 0xF0), (0x9A, 0x9A, 0x9A)]


def build(src, out, colors=COLORS, hold_end=1400, fps=12):
    min_d = int(1000 / fps)
    meta = json.load(open(os.path.join(src, 'frames.json')))
    fr = meta['frames']
    if not fr:
        raise SystemExit('no frames in ' + src)
    times = [f['t'] for f in fr] + [meta['end']]
    seq = []
    for i, f in enumerate(fr):
        d = max(0, int(round((times[i + 1] - times[i]) * 1000)))
        if seq and seq[-1][1] < min_d:
            seq[-1] = (f['file'], seq[-1][1] + d)   # too short to show: this frame takes its time
        else:
            seq.append((f['file'], d))
    seq[-1] = (seq[-1][0], seq[-1][1] + hold_end)
    seq = [(f, max(d, min_d)) for f, d in seq]

    imgs = [Image.open(os.path.join(src, f)).convert('RGB') for f, _ in seq]
    pick = imgs[:: max(1, len(imgs) // 24)][:24]
    w, h = imgs[0].size
    strip = Image.new('RGB', (w, h * len(pick)))
    for i, im in enumerate(pick):
        strip.paste(im, (0, h * i))
    n = colors - len(ACCENTS)
    base = strip.quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    flat = base.getpalette()[: 3 * n] + [c for rgb in ACCENTS for c in rgb]
    pal = Image.new('P', (1, 1))
    pal.putpalette(flat + [0] * (768 - len(flat)))
    q = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im in imgs]
    durs = [d for _, d in seq]
    q[0].save(out, save_all=True, append_images=q[1:], duration=durs, loop=0, optimize=False, disposal=1)
    return len(q), sum(durs), os.path.getsize(out)


def main():
    names = sys.argv[1:] or sorted(d for d in os.listdir(FRAMES) if os.path.isfile(os.path.join(FRAMES, d, 'frames.json')))
    os.makedirs(OUT, exist_ok=True)
    for name in names:
        n, ms, size = build(os.path.join(FRAMES, name), os.path.join(OUT, name + '.gif'), fps=FPS.get(name, 12))
        print('%-16s %3d frames %5.1fs %6.0f KB' % (name, n, ms / 1000, size / 1024))
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.gif'))
    print('js/gifs: %.0f KB' % (total / 1024))
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'tools', 'gifs_base64.py')])


if __name__ == '__main__':
    main()
