// A small Chrome DevTools Protocol driver (Node 22+: built-in WebSocket and fetch). No packages.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const CHROME = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } }) || 'chrome';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export { sleep };

export async function launch({ profile, width = 1280, height = 800 }) {
  // a fresh profile each time: ComfyUI restores the last open workflow from it otherwise
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true });
  // port 0: Chrome picks a free port and writes it to <profile>/DevToolsActivePort, so this only
  // ever talks to the browser it started (another session may have its own headless Chrome)
  const portFile = path.join(profile, 'DevToolsActivePort');
  try { fs.rmSync(portFile, { force: true }); } catch (e) {}
  const proc = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--hide-scrollbars', '--mute-audio', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--force-device-scale-factor=1', 'about:blank'
  ], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) {
    try { port = parseInt(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0], 10) || 0; } catch (e) {}
    if (!port) await sleep(250);
  }
  if (!port) { proc.kill(); throw new Error('Chrome did not start'); }
  let list;
  for (let i = 0; i < 60; i++) {
    try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (list.length) break; } catch (e) {}
    await sleep(250);
  }
  const page = list.find(t => t.type === 'page');
  const cdp = await connect(page.webSocketDebuggerUrl);
  cdp.proc = proc;
  return cdp;
}

export async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const handlers = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
    } else if (msg.method) {
      (handlers.get(msg.method) || []).forEach(h => h(msg.params));
    }
  };
  const cdp = {
    send(method, params = {}) {
      const i = ++id;
      ws.send(JSON.stringify({ id: i, method, params }));
      return new Promise((res, rej) => pending.set(i, { res, rej }));
    },
    on(method, fn) { if (!handlers.has(method)) handlers.set(method, []); handlers.get(method).push(fn); },
    off(method) { handlers.delete(method); },
    close() { try { ws.close(); } catch (e) {} },
    async eval(expr, awaitPromise = true) {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
      return r.result.value;
    },
    async shot(file) {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    }
  };
  return cdp;
}

// ---- input --------------------------------------------------------------------------------------
const MOD = { Alt: 1, Ctrl: 2, Meta: 4, Shift: 8 };
const KEYDEF = {
  Tab: ['Tab', 'Tab', 9], Enter: ['Enter', 'Enter', 13], Escape: ['Escape', 'Escape', 27],
  ArrowUp: ['ArrowUp', 'ArrowUp', 38], ArrowDown: ['ArrowDown', 'ArrowDown', 40],
  Backspace: ['Backspace', 'Backspace', 8], Delete: ['Delete', 'Delete', 46], Space: [' ', 'Space', 32],
  Slash: ['/', 'Slash', 191], Shift: ['Shift', 'ShiftLeft', 16], Control: ['Control', 'ControlLeft', 17],
  Alt: ['Alt', 'AltLeft', 18],
};
function keyInfo(k, shift) {
  if (KEYDEF[k]) return KEYDEF[k];
  if (k.length === 1 && /[a-z]/i.test(k)) {
    const up = k.toUpperCase();
    return [shift ? up : k.toLowerCase(), 'Key' + up, up.charCodeAt(0)];
  }
  if (k.length === 1 && /[0-9]/.test(k)) return [k, 'Digit' + k, k.charCodeAt(0)];
  return [k, k, 0];
}

export function input(cdp) {
  const st = { x: 0, y: 0, buttons: 0, mods: 0 };
  const api = {
    st,
    async move(x, y, { steps = 1, ms = 0 } = {}) {
      const x0 = st.x, y0 = st.y;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        st.x = x0 + (x - x0) * e; st.y = y0 + (y - y0) * e;
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: st.x, y: st.y, buttons: st.buttons, modifiers: st.mods,
          button: st.buttons & 1 ? 'left' : st.buttons & 4 ? 'middle' : 'none' });
        if (ms) await sleep(ms / steps);
      }
    },
    async down(button = 'left') {
      st.buttons |= button === 'left' ? 1 : button === 'middle' ? 4 : 2;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: st.x, y: st.y, button, buttons: st.buttons, clickCount: 1, modifiers: st.mods });
    },
    async up(button = 'left') {
      st.buttons &= ~(button === 'left' ? 1 : button === 'middle' ? 4 : 2);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: st.x, y: st.y, button, buttons: st.buttons, clickCount: 1, modifiers: st.mods });
    },
    async click(x, y, opts = {}) {
      await api.move(x, y, opts); await sleep(60); await api.down(); await sleep(70); await api.up();
    },
    async drag(x0, y0, x1, y1, { steps = 20, ms = 600, button = 'left' } = {}) {
      await api.move(x0, y0, { steps: 6, ms: 150 }); await sleep(80);
      await api.down(button); await sleep(80);
      await api.move(x1, y1, { steps, ms }); await sleep(80);
      await api.up(button);
    },
    async modDown(name) {
      st.mods |= MOD[name];
      const [key, code, kc] = KEYDEF[name === 'Ctrl' ? 'Control' : name];
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: kc, modifiers: st.mods });
    },
    async modUp(name) {
      st.mods &= ~MOD[name];
      const [key, code, kc] = KEYDEF[name === 'Ctrl' ? 'Control' : name];
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: kc, modifiers: st.mods });
    },
    // combo like 'Ctrl+Shift+X', 'Tab', 'Alt+H', 'Shift+ArrowUp'
    async press(combo, { hold = 90 } = {}) {
      const parts = combo.split('+'); const k = parts.pop();
      for (const m of parts) await api.modDown(m);
      const [key, code, kc] = keyInfo(k, parts.includes('Shift'));
      const text = key.length === 1 && !parts.includes('Ctrl') && !parts.includes('Alt') ? key : undefined;
      await cdp.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: kc, modifiers: st.mods, text, unmodifiedText: text });
      await sleep(hold);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: kc, modifiers: st.mods });
      for (const m of parts.reverse()) await api.modUp(m);
    },
    async type(s, { ms = 90 } = {}) {
      for (const ch of s) {
        if (ch === ' ') { await api.press('Space'); }
        else await api.press(ch);
        await sleep(ms);
      }
    }
  };
  return api;
}

// ---- screencast recorder ------------------------------------------------------------------------
export function recorder(cdp, dir) {
  let frames = [], on = false;
  cdp.on('Page.screencastFrame', async (p) => {
    try { await cdp.send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch (e) {}
    if (!on) return;
    const f = path.join(dir, `f${String(frames.length).padStart(4, '0')}.png`);
    fs.writeFileSync(f, Buffer.from(p.data, 'base64'));
    frames.push({ file: path.basename(f), t: p.metadata.timestamp });
  });
  return {
    async start() {
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      frames = []; on = true;
      await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    },
    async stop() {
      await sleep(150);
      on = false;
      await cdp.send('Page.stopScreencast');
      const end = Date.now() / 1000;
      fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify({ frames, end }, null, 0));
      return frames.length;
    }
  };
}
