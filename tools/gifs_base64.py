#!/usr/bin/env python3
"""ImissNuke's key clips as text (base64), for a machine where ImissNuke is baked into a page.

ImissNuke shows js/gifs/<key>.gif from the folder it was loaded from: in the tip of each key in the
panel and in the keys browser (the README on GitHub shows the same files). A page that carries
ImissNuke without its folder (the Scene Manager panel, on another machine) cannot carry them too: the
19 GIFs as text would make its bookmark larger than Chrome allows. They go as files instead:

    extras/imissnuke_clips_to_folder.py   a script that carries them as text and writes them into a
                                          folder (pasted into Nuke's Script Editor, or run with
                                          python). The page reads them from there and hands
                                          ImissNuke window.__imissNukeGifs = { <key>: address }.

    python tools/gifs_base64.py           write it from js/gifs
    python tools/gifs_base64.py --check   say whether it is up to date (exit 1 if not)

In the folder each clip is <key>.webp: an animated WebP with the GIF's very frames and timings
(lossless, about a third of the GIF's size), because the Nuke bridge serves .webp and not .gif.
Needs Pillow with WebP here; the script it writes needs only Python (2.7 or 3).
"""
import argparse
import base64
import io
import os
import sys

from PIL import Image, ImageSequence

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GIFS = os.path.join(ROOT, "js", "gifs")
OUT = os.path.join(ROOT, "extras", "imissnuke_clips_to_folder.py")
WIDTH = 120

HEAD = '''# -*- coding: utf-8 -*-
"""ImissNuke: the key clips, back as files.

Made from js/gifs by tools/gifs_base64.py: do not edit, run that again when a GIF changes.

It carries the %(n)d clips of ImissNuke's keys as text (base64) and writes them as <key>.webp into a
folder, for a machine where ImissNuke is baked into a page and its files cannot be copied over. Each
is an animated WebP with the very frames and timings of js/gifs/<key>.gif. Python 2.7 or 3, standard
library only.

    In Nuke:        paste it into the Script Editor and run it (it asks for the folder)
    In a terminal:  python imissnuke_clips_to_folder.py [FOLDER]
    From a script:  import imissnuke_clips_to_folder
                    imissnuke_clips_to_folder.write_clips('/some/folder')

The folder is FOLDER below; left empty it is imissnuke_clips in your home folder. A clip that is
already there and identical is left alone. Only <key>.webp files of these names and clips.json, the
list of them for whoever reads the folder, are ever written (each one whole or not at all), and all
are left readable by everyone. A page hands them to ImissNuke as
window.__imissNukeGifs = { <key>: 'data:image/webp;base64,...' }.
"""
import base64
import json
import os
import sys

FOLDER = ''

CLIPS = {
'''

TAIL = '''}


def default_folder():
    return os.path.abspath(os.path.expanduser(FOLDER or os.path.join('~', 'imissnuke_clips')))


def write_clips(folder=None):
    """Writes every clip into `folder`, made if it is missing, and clips.json, the list of them:
    {"imissnuke_clips": 1, "clips": [{"id": "node-search", "file": "node-search.webp", "bytes": 66000}, ...]}.
    Returns (folder, written, unchanged), the last two being lists of clip names."""
    folder = os.path.abspath(os.path.expanduser(folder)) if folder else default_folder()
    if not os.path.isdir(folder):
        os.makedirs(folder)
        _readable(folder, 0o055)
    written, unchanged, listed = [], [], []
    for name in sorted(CLIPS):
        data = base64.b64decode(''.join(CLIPS[name].split()).encode('ascii'))
        listed.append({'id': name, 'file': name + '.webp', 'bytes': len(data)})
        (written if _put(os.path.join(folder, name + '.webp'), data) else unchanged).append(name)
    index = json.dumps({'imissnuke_clips': 1, 'clips': listed}, indent=1, sort_keys=True) + '\\n'
    _put(os.path.join(folder, 'clips.json'), index.encode('ascii'))
    return folder, written, unchanged


def _put(path, data):
    """Writes the file unless it already holds exactly this. It is written beside itself as <name>.part
    and then moved over, so whoever reads the folder meanwhile never finds half a file. True when it
    was written."""
    old = None
    if os.path.isfile(path):
        with open(path, 'rb') as f:
            old = f.read()
    if old != data:
        part = path + '.part'
        with open(part, 'wb') as f:
            f.write(data)
        _readable(part, 0o044)
        try:
            getattr(os, 'replace', os.rename)(part, path)
        except OSError:
            # Python 2 on Windows cannot move a file over another
            os.remove(path)
            os.rename(part, path)
    _readable(path, 0o044)
    return old != data


def _readable(path, bits):
    """Others on a shared disk can read what was written, whatever this session's umask is."""
    try:
        os.chmod(path, os.stat(path).st_mode | bits)
    except OSError:
        pass


def main():
    try:
        import nuke
    except ImportError:
        nuke = None
    folder = None
    if nuke is None:
        # Nuke's own arguments are not ours to read: only a terminal's are
        args = [a for a in sys.argv[1:] if not a.startswith('-')]
        folder = args[0] if args else None
    elif getattr(nuke, 'GUI', False):
        try:
            folder = nuke.getInput('Folder for the ImissNuke clips', default_folder())
        except Exception:
            # a Nuke that cannot ask: the folder set above, said at the end
            folder = default_folder()
        if not folder:
            sys.stdout.write('ImissNuke clips: nothing written\\n')
            return None
    folder, written, unchanged = write_clips(folder)
    said = 'ImissNuke clips: %d written, %d already there, in %s' % (len(written), len(unchanged), folder)
    sys.stdout.write(said + '\\n')
    if nuke is not None and getattr(nuke, 'GUI', False):
        nuke.message(said)
    return folder


# run as a file, or as text (pasted into a Script Editor); not when another script imports it
if __name__ == '__main__' or '__file__' not in globals():
    main()
'''


def webp(path):
    """The GIF as a lossless animated WebP: the same frames, the same timings, the same loop."""
    im = Image.open(path)
    frames, durs = [], []
    for fr in ImageSequence.Iterator(im):
        frames.append(fr.convert("RGB"))
        durs.append(fr.info.get("duration", 83))
    buf = io.BytesIO()
    frames[0].save(buf, format="WEBP", save_all=True, append_images=frames[1:], duration=durs, loop=0,
                   lossless=True, quality=100, method=4, minimize_size=True, allow_mixed=False)
    return buf.getvalue()


def clips():
    names = sorted(f for f in os.listdir(GIFS) if f.lower().endswith(".gif"))
    if not names:
        raise SystemExit("no .gif files in " + GIFS)
    out = []
    for name in names:
        b64 = base64.b64encode(webp(os.path.join(GIFS, name))).decode("ascii")
        out.append((os.path.splitext(name)[0], [b64[i:i + WIDTH] for i in range(0, len(b64), WIDTH)]))
    return out


def script(found):
    body = "".join("'%s': '''\n%s\n''',\n" % (name, "\n".join(rows)) for name, rows in found)
    return HEAD % {"n": len(found)} + body + TAIL


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    found = clips()
    want = script(found)
    have = io.open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else None
    if a.check:
        if have != want:
            print("extras/imissnuke_clips_to_folder.py is out of date: run python tools/gifs_base64.py")
            sys.exit(1)
        print("extras/imissnuke_clips_to_folder.py is up to date")
        return
    if have != want:
        if not os.path.isdir(os.path.dirname(OUT)):
            os.makedirs(os.path.dirname(OUT))
        with io.open(OUT, "w", encoding="utf-8", newline="\n") as f:
            f.write(want)
    print("extras/imissnuke_clips_to_folder.py: %d clips, %d KB" % (len(found), os.path.getsize(OUT) // 1024))


if __name__ == "__main__":
    main()
