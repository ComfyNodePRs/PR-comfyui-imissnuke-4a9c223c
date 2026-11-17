// Records ImissNuke's key GIFs from a running ComfyUI with ImissNuke installed.
//
//   node tools/gifs/record.mjs [--url http://127.0.0.1:8188] [scene ...]
//   python tools/gifs/make_gifs.py [scene ...]
//
// It starts its own headless Chrome (a blank profile in tools/gifs/.profile, deleted each run, so
// your own browser and ComfyUI settings are not touched), loads ComfyUI in focus mode, and for each
// scene in demos.mjs builds a small graph and does the key with real mouse and key events. Frames go
// to tools/gifs/.frames/<scene>/. Nothing is saved to ComfyUI: no workflow, no setting. Queue
// Outputs does run its tiny graph (an empty image, a blur, a preview).
// Chrome: $CHROME, or the usual install places. Node 22+ (built-in WebSocket). No packages.
import { launch, sleep, input, recorder } from './cdp.mjs';
import { DEMOS, kit } from './demos.mjs';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/(\w:)/, '$1');
const W = 720, H = 450;
const argv = process.argv.slice(2);
let URL_ = 'http://127.0.0.1:8188';
const names = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--url') URL_ = argv[++i].replace(/\/+$/, '');
  else names.push(argv[i]);
}
const scenes = names.length ? names : Object.keys(DEMOS);
for (const n of scenes) if (!DEMOS[n]) { console.error('no scene ' + n + '. Scenes: ' + Object.keys(DEMOS).join(' ')); process.exit(1); }

// ComfyUI's own chrome off: focus mode, and what other extensions float over the canvas
const HIDE = '#comfyui-body-top,#comfyui-body-bottom,main > div.no-drag.fixed.top-0,.graph-canvas-panel .pointer-events-auto,'
  + '.p-toast,.VHS_floatinghelp,.selection-toolbox,[class*="selection-toolbox"],.node-tooltip,[class*="node-tooltip"]{display:none !important}';

// the Tab menu's memory in this profile, so it has something to show (a few uses, a ★, what follows what)
const now = Date.now();
const SEED = `localStorage.setItem('imissnuke-tab-memory', JSON.stringify({ v: 1, fav: ['KSampler'],
  use: { VAEDecode: 14, KSampler: 11, CLIPTextEncode: 16, SaveImage: 9, PreviewImage: 12, ImageBlur: 6, EmptyLatentImage: 8, LoraLoader: 5, CheckpointLoaderSimple: 7, ImageScaleBy: 4 },
  last: { VAEDecode: ${now}, KSampler: ${now - 6e5}, SaveImage: ${now - 3e5} },
  after: { KSampler: { VAEDecode: 9, LatentUpscaleBy: 2 }, VAEDecode: { SaveImage: 6, PreviewImage: 5 }, EmptyLatentImage: { KSampler: 7 } } }))`;

async function open() {
  const cdp = await launch({ profile: path.join(here, '.profile'), width: W, height: H });
  const ev = (s) => cdp.eval(s);
  await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  // the origin's localStorage first, on a page that is not ComfyUI
  await cdp.send('Page.navigate', { url: URL_ + '/api/system_stats' });
  await sleep(1200);
  await ev(SEED);
  await cdp.send('Page.navigate', { url: URL_ + '/' });
  await sleep(1500);
  let ok = false;
  for (let i = 0; i < 120 && !ok; i++) {
    ok = await ev(`!!(window.app && app.graph && app.canvas && window.ImissNukeManager && app.extensionManager)`).catch(() => false);
    if (!ok) await sleep(500);
  }
  if (!ok) throw new Error('ComfyUI with ImissNuke did not come up at ' + URL_);
  await sleep(2500);
  await ev(fs.readFileSync(path.join(here, 'page.js'), 'utf8'));
  await ev(`(async()=>{ try { if ('focusMode' in app.extensionManager) { app.extensionManager.focusMode = true; return; } await app.extensionManager.command.execute('Workspace.ToggleFocusMode'); } catch(e) {} })()`);
  await sleep(800);
  await ev(`(()=>{
    const st = document.createElement('style'); st.textContent = ${JSON.stringify(HIDE)}; document.head.appendChild(st);
    app.canvas.show_info = false; app.canvas.renderInfo = function () {};
    app.canvas.background_image = null; app.canvas._bg_img = null; app.canvas._pattern = null;
    try { app.canvas.min_font_size_for_lod = 1; } catch (e) {}
    window.dispatchEvent(new Event('resize'));
  })()`);
  await sleep(500);
  return { cdp, ev, inp: input(cdp), close: () => { cdp.close(); try { cdp.proc.kill(); } catch (e) {} } };
}

const s = await open();
const k = kit(s);
let failed = 0;
try {
  for (const name of scenes) {
    const dir = path.join(here, '.frames', name);
    const rec = recorder(s.cdp, dir);
    await s.ev(`__demo.keys(''); __demo.title('')`);
    await s.inp.move(W - 20, H - 10);
    let started = false;
    s.afterBuild = async () => { if (!started) { started = true; await rec.start(); } };   // after the graph is built
    const t0 = Date.now();
    try { await DEMOS[name](k, s); } catch (e) { failed++; console.log(name, 'FAILED', e.message); }
    if (!started) await rec.start();
    const n = await rec.stop();
    console.log(`${name}: ${n} frames, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    await s.ev(`document.querySelectorAll('#imissnuke-tab-menu,#imissnuke-find-popup,#imissnuke-color-popup').forEach(e => e.remove())`).catch(() => {});
    await s.inp.press('Escape').catch(() => {});
  }
} finally { s.close(); }
process.exit(failed ? 1 : 0);
