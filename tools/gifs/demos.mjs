// One scene per ImissNuke key, named as its GIF (js/gifs/<name>.gif and `gif:` in ImissNuke's KEYS).
// Each builds a small graph, then does the real thing with real mouse and key events.
import { sleep } from './cdp.mjs';

const N = {
  src: (id, x, y, extra = {}) => ({ id, type: 'EmptyImage', pos: [x, y], size: [210, 130], title: 'Source', ...extra }),
  blur: (id, x, y, extra = {}) => ({ id, type: 'ImageBlur', pos: [x, y], size: [210, 82], title: 'Blur', ...extra }),
  sharp: (id, x, y, extra = {}) => ({ id, type: 'ImageSharpen', pos: [x, y], size: [210, 106], title: 'Sharpen', ...extra }),
  inv: (id, x, y, extra = {}) => ({ id, type: 'ImageInvert', pos: [x, y], title: 'Invert', ...extra }),
  scale: (id, x, y, extra = {}) => ({ id, type: 'ImageScaleBy', pos: [x, y], size: [210, 82], title: 'Scale', ...extra }),
  blend: (id, x, y, extra = {}) => ({ id, type: 'ImageBlend', pos: [x, y], size: [210, 102], title: 'Merge', ...extra }),
  view: (id, x, y, extra = {}) => ({ id, type: 'PreviewImage', pos: [x, y], size: [170, 120], title: 'Viewer', ...extra }),
};

export function kit(s) {
  const { ev, inp } = s;
  const xy = async (id, where = 'title') => JSON.parse(await ev(`JSON.stringify(__demo.xy(${JSON.stringify(id)}, ${JSON.stringify(where)}))`));
  const g2c = async (gx, gy) => JSON.parse(await ev(`JSON.stringify(__demo.toClient(${gx}, ${gy}))`));
  const k = {
    xy, g2c,
    async build(spec, name, key) {
      await ev(`__demo.title(${JSON.stringify(name || '')}, ${JSON.stringify(key || '')})`);
      await ev(`__demo.build(${JSON.stringify(spec)})`);
      await sleep(250);
      if (s.afterBuild) await s.afterBuild();
    },
    title: (name, key) => ev(`__demo.title(${JSON.stringify(name)}, ${JSON.stringify(key || '')})`),
    async hover(id, where = 'title', ms = 450) { const [x, y] = await xy(id, where); await inp.move(x, y, { steps: 14, ms }); },
    async to(x, y, ms = 450) { await inp.move(x, y, { steps: 14, ms }); },
    async clickNode(id, { shift = false, where = 'title' } = {}) {
      const [x, y] = await xy(id, where);
      await inp.move(x, y, { steps: 14, ms: 420 }); await sleep(120);
      if (shift) await inp.modDown('Shift');
      await inp.down(); await sleep(70); await inp.up();
      if (shift) await inp.modUp('Shift');
      await sleep(250);
    },
    async clickAt(x, y) { await inp.move(x, y, { steps: 14, ms: 420 }); await sleep(100); await inp.down(); await sleep(70); await inp.up(); await sleep(200); },
    async key(combo, label, hold = 1300) {
      await ev(`__demo.keys(${JSON.stringify(label || combo.replace(/\+/g, ' + ').replace('ArrowUp', '↑'))}, ${hold})`);
      await sleep(260);
      await inp.press(combo);
      await sleep(250);
    },
    async typeText(t, ms = 110) { await inp.type(t, { ms }); },
    sleep,
  };
  return k;
}

export const DEMOS = {
  // ---- mouse ---------------------------------------------------------------------------------------
  'box-select': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.inv('c', 300, 150), N.view('d', 590, 0)],
      links: [['a', 0, 'b', 0], ['b', 0, 'd', 0], ['a', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Box Select', 'LMB drag');
    const [x0, y0] = await k.g2c(260, -70); const [x1, y1] = await k.g2c(820, 230);
    await k.to(x0, y0, 500); await sleep(500);
    await s.ev(`__demo.keys('LMB drag', 1800, ['LMB drag'])`);
    await s.inp.down(); await sleep(120);
    await s.inp.move(x1, y1, { steps: 30, ms: 1000 }); await sleep(250);
    await s.inp.up(); await sleep(1200);
  },

  'smooth-zoom': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('d', 590, 0), N.inv('c', 300, 150)],
      links: [['a', 0, 'b', 0], ['b', 0, 'd', 0], ['a', 0, 'c', 0]], view: { fit: true, max: 0.8, top: 30 } }, 'Smooth Zoom', 'MMB+LMB');
    const [cx, cy] = await k.xy('b', 'center');
    await k.to(cx, cy, 500); await sleep(400);
    await s.ev(`__demo.keys('MMB + LMB', 3600, ['MMB','LMB'])`);
    await s.inp.down('left'); await sleep(40); await s.inp.down('middle'); await sleep(150);
    await s.inp.move(cx + 34, cy, { steps: 40, ms: 1300 }); await sleep(300);
    await s.inp.move(cx - 22, cy, { steps: 50, ms: 1500 }); await sleep(300);
    await s.inp.move(cx, cy, { steps: 24, ms: 700 }); await sleep(200);
    await s.inp.up('middle'); await s.inp.up('left'); await sleep(900);
  },

  // ---- Tab -----------------------------------------------------------------------------------------
  'node-search': async (k, s) => {
    await k.build({ nodes: [{ id: 'lat', type: 'EmptyLatentImage', pos: [0, 0], size: [230, 106], title: 'Empty Latent Image' },
      { id: 'ks', type: 'KSampler', pos: [290, 0], size: [250, 262] }],
      links: [['lat', 0, 'ks', 'latent_image']], view: { scale: 0.82, x: 40, y: 120 } }, 'Node Search', 'Tab');
    await k.hover('ks', [0.55, 0.3], 500); await sleep(250);
    await k.key('Tab'); await sleep(1200);
    await k.key('Enter'); await sleep(800);
    // the new VAE Decode: hover it, Tab again, Save Image comes after it
    const id = await s.ev(`(()=>{ const n = app.graph._nodes.find(n => n.type === 'VAEDecode'); __demo.ids.vd = n; return !!n; })()`);
    if (id) { await k.hover('vd', 'center', 450); await sleep(200); await k.key('Tab'); await sleep(1100); await k.key('Enter'); await sleep(800); }
    // type a few letters; Ctrl+Enter stars the one picked
    const [ex, ey] = await k.g2c(80, 300);
    await k.to(ex, ey, 450); await sleep(150);
    await k.key('Tab'); await sleep(300);
    await k.typeText('blur', 140); await sleep(500);
    await s.inp.press('ArrowDown'); await sleep(350);
    await k.key('Ctrl+Enter', 'Ctrl + Enter  ★'); await sleep(900);
    await k.key('Escape', 'Esc'); await sleep(400);
  },

  // ---- keys ----------------------------------------------------------------------------------------
  'find-node': async (k, s) => {
    const nodes = [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 600, 0), N.scale('d', 0, 600), N.sharp('e', 900, 700), N.inv('f', 1300, 200), N.view('g', 1500, 650)];
    await k.build({ nodes, links: [['a', 0, 'b', 0], ['b', 0, 'c', 0], ['a', 0, 'd', 0], ['d', 0, 'e', 0], ['e', 0, 'g', 0], ['b', 0, 'f', 0]], view: { scale: 0.9, x: 40, y: 120 } }, 'Find Node', '/');
    await k.to(360, 260, 400); await sleep(500);
    await k.key('/'); await sleep(500);
    await k.typeText('sharp', 150); await sleep(900);
    await k.key('Enter'); await sleep(1600);
  },

  'frame': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 600, 0), N.inv('d', 300, 160), N.view('e', 600, 200)],
      links: [['a', 0, 'b', 0], ['b', 0, 'c', 0], ['a', 0, 'd', 0], ['d', 0, 'e', 0]], view: { scale: 1.25, x: -150, y: 100 } }, 'Frame', 'F');
    await sleep(400);
    await k.key('F'); await sleep(1300);   // nothing selected: the whole graph
    await k.clickNode('d'); await sleep(300);
    await k.key('F'); await sleep(1300);   // the selection
    const [x, y] = await k.g2c(150, 260);
    await k.clickAt(x, y); await sleep(300);
    await k.key('F'); await sleep(900);
  },

  'layout': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 40), N.blur('b', 330, 190), N.sharp('c', 250, -60, {}), N.view('d', 640, 120)],
      links: [['a', 0, 'b', 0], ['b', 0, 'c', 0], ['c', 0, 'd', 0]], view: { fit: true, max: 0.85, top: 40 } }, 'Layout', 'L');
    const [x0, y0] = await k.g2c(-40, -150); const [x1, y1] = await k.g2c(850, 320);
    await k.to(x0, y0, 400); await sleep(300);
    await s.inp.down(); await s.inp.move(x1, y1, { steps: 24, ms: 700 }); await s.inp.up(); await sleep(400);
    await k.to(x1 - 80, y1 - 30, 300);
    await k.key('L'); await sleep(1500);
  },

  'bypass': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Bypass / Mute', 'D');
    await k.clickNode('b'); await sleep(300);
    await k.key('D'); await sleep(1400);
    await k.key('D'); await sleep(900);
  },

  'select-upstream': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0, { size: [190, 130] }), N.blur('b', 240, 20, { size: [180, 82] }), N.inv('c', 460, 20), N.view('d', 640, 0, { size: [130, 100] })], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0], ['c', 0, 'd', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Select Upstream', 'Shift+↑');
    await k.clickNode('d'); await sleep(400);
    await k.key('Shift+ArrowUp', 'Shift + ↑', 900); await sleep(500);
    await k.key('Shift+ArrowUp', 'Shift + ↑', 900); await sleep(500);
    await k.key('Shift+ArrowUp', 'Shift + ↑', 900); await sleep(900);
  },

  'hide-links': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 0, 190), N.blend('m', 330, 60), N.view('v', 620, 60)],
      links: [['a', 0, 'm', 0], ['b', 0, 'm', 1], ['a', 0, 'b', 0], ['m', 0, 'v', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Hide Links', 'Alt+H');
    await k.clickNode('m'); await sleep(300);
    await k.key('Alt+H'); await sleep(1500);
    await k.key('Alt+H'); await sleep(900);
  },

  'duplicate': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30, pad: 70 } }, 'Duplicate', 'Ctrl+D');
    await k.clickNode('b'); await sleep(300);
    await k.key('Ctrl+D'); await sleep(500);
    // pull the copy down: no wires came with it
    const [x, y] = await s.ev(`JSON.stringify(__demo.xy(Object.values(app.canvas.selected_nodes)[0], 'title'))`).then(JSON.parse);
    await k.to(x, y, 400); await sleep(100);
    await s.inp.down(); await s.inp.move(x, y + 120, { steps: 20, ms: 600 }); await s.inp.up(); await sleep(1000);
  },

  'clone': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30, pad: 70 } }, 'Clone + Inputs', 'Ctrl+E');
    await k.clickNode('b'); await sleep(300);
    await k.key('Ctrl+E'); await sleep(500);
    const [x, y] = await s.ev(`JSON.stringify(__demo.xy(Object.values(app.canvas.selected_nodes)[0], 'title'))`).then(JSON.parse);
    await k.to(x, y, 400); await sleep(100);
    await s.inp.down(); await s.inp.move(x, y + 70, { steps: 20, ms: 600 }); await s.inp.up(); await sleep(1000);
  },

  'connect': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 330, 30), N.view('c', 640, 0)], links: [], view: { fit: true, max: 0.95, top: 30 } }, 'Connect', 'Shift+Q');
    await k.clickNode('a'); await k.clickNode('b', { shift: true }); await sleep(200);
    await k.key('Shift+Q'); await sleep(1000);
    await k.clickNode('b'); await k.clickNode('c', { shift: true }); await sleep(200);
    await k.key('Shift+Q'); await sleep(1100);
  },

  'color': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.9, top: 30, pad: 70 } }, 'Color', 'Ctrl+Shift+C');
    await k.clickNode('b'); await sleep(300);
    await k.key('Ctrl+Shift+C'); await sleep(900);
    const r = await s.ev(`(()=>{ const q = (sel) => { const e = document.querySelector('#imissnuke-color-popup ' + sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }; return JSON.stringify({ sv: q('[data-ncsv]'), hue: q('[data-nchue]') }); })()`).then(JSON.parse);
    if (r.hue) { const [hx, hy, hw, hh] = r.hue; await k.to(hx + hw / 2, hy + hh * 0.08, 400); await s.inp.down(); await s.inp.move(hx + hw / 2, hy + hh * 0.62, { steps: 30, ms: 1100 }); await s.inp.up(); await sleep(300); }
    if (r.sv) { const [x0, y0, w, h] = r.sv; await k.to(x0 + w * 0.3, y0 + h * 0.4, 400); await s.inp.down(); await s.inp.move(x0 + w * 0.85, y0 + h * 0.2, { steps: 26, ms: 900 }); await s.inp.up(); await sleep(500); }
    await k.key('Escape', 'Esc'); await sleep(300);
    const [x, y] = await k.g2c(300, 220); await k.clickAt(x, y); await sleep(1000);
  },

  'extract': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.9, top: 30, pad: 90 } }, 'Extract', 'Ctrl+Shift+X');
    await k.clickNode('b'); await sleep(300);
    await k.key('Ctrl+Shift+X'); await sleep(1600);
  },

  'swap': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0), N.sharp('d', 300, 170)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Swap Nodes', 'Ctrl+Shift+S');
    await k.clickNode('b'); await k.clickNode('d', { shift: true }); await sleep(200);
    await k.key('Ctrl+Shift+S'); await sleep(1500);
  },

  'splice': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.view('c', 620, 0), N.blur('b', 310, 90)], links: [['a', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Splice', 'Ctrl+Shift+I');
    await k.clickNode('b'); await sleep(300);
    await k.key('Ctrl+Shift+I'); await sleep(1500);
  },

  'queue-outputs': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 60, { w: { width: 256, height: 160, color: 3368601 } }), N.inv('b', 290, 0), N.blur('c', 290, 150, { w: { blur_radius: 12 } }),
      N.view('v1', 560, -40, { size: [190, 170], title: 'Viewer 1' }), N.view('v2', 560, 170, { size: [190, 170], title: 'Viewer 2' })],
      links: [['a', 0, 'b', 0], ['a', 0, 'c', 0], ['b', 0, 'v1', 0], ['c', 0, 'v2', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Queue Outputs', 'Shift+R');
    await k.clickNode('v2'); await sleep(300);
    await k.key('Shift+R'); await sleep(2600);
  },

  'drop-on-wire': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.view('c', 620, 0), N.blur('b', 300, 220)], links: [['a', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Drop on Wire', 'Shift+Drop');
    const [x, y] = await k.xy('b', 'title');
    await k.to(x, y, 400); await sleep(250);
    await s.inp.down(); await sleep(80);
    await s.inp.move(x, y - 120, { steps: 14, ms: 450 });
    await s.ev(`__demo.keys('Shift + drop', 1500, ['drop'])`);
    await s.inp.modDown('Shift'); await sleep(100);
    await s.inp.move(x, y - 175, { steps: 16, ms: 550 }); await sleep(250);
    await s.inp.up(); await s.inp.modUp('Shift'); await sleep(1300);
  },

  'drop-to-swap': async (k, s) => {
    await k.build({ nodes: [N.src('a', 0, 0), N.blur('b', 300, 0), N.view('c', 590, 0), N.sharp('d', 300, 200)], links: [['a', 0, 'b', 0], ['b', 0, 'c', 0]], view: { fit: true, max: 0.95, top: 30 } }, 'Drop to Swap', 'Ctrl+Shift+Drop');
    const [x, y] = await k.xy('d', 'title');
    await k.to(x, y, 400); await sleep(250);
    await s.ev(`__demo.keys('Ctrl + Shift + drop', 2000, ['drop'])`);
    await s.inp.modDown('Ctrl'); await s.inp.modDown('Shift'); await sleep(150);
    await s.inp.down(); await sleep(80);
    const [tx, ty] = await k.xy('b', 'center');
    await s.inp.move(tx, ty, { steps: 26, ms: 900 }); await sleep(250);
    await s.inp.up(); await sleep(80);
    await s.inp.modUp('Shift'); await s.inp.modUp('Ctrl'); await sleep(1400);
  },
};
