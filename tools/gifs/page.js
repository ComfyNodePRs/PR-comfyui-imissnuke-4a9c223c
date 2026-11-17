// Injected into the recording page: a visible cursor, a keycap overlay, a title chip, and a graph builder.
(function () {
  if (window.__demo) return;
  const css = `
#dm-cur{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:22px;height:22px;transform:translate(-3px,-2px);filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))}
#dm-ring{position:fixed;z-index:2147483646;pointer-events:none;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:2px solid rgba(255,214,90,.95);opacity:0;transform:scale(.4);transition:opacity .25s ease,transform .25s ease}
#dm-ring.on{opacity:1;transform:scale(1)}
#dm-keys{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(6px);z-index:2147483645;pointer-events:none;display:flex;gap:6px;align-items:center;opacity:0;transition:opacity .18s ease,transform .18s ease}
#dm-keys.on{opacity:1;transform:translateX(-50%)}
#dm-keys kbd{font:600 17px/1 Inter,system-ui,sans-serif;color:#1b1b1b;background:#f1f1f1;border-radius:7px;padding:9px 13px;box-shadow:0 3px 0 #9a9a9a,0 6px 16px rgba(0,0,0,.55);min-width:16px;text-align:center}
#dm-keys kbd.mouse{background:#ffd65a}
#dm-keys i{font:600 16px/1 Inter,system-ui,sans-serif;color:#e8e8e8;font-style:normal;text-shadow:0 1px 3px #000}
#dm-title{position:fixed;left:14px;top:12px;z-index:2147483644;pointer-events:none;display:flex;align-items:center;gap:9px;padding:7px 11px 7px 8px;border-radius:9px;background:rgba(16,16,18,.86);border:1px solid #3a3a3e;font:600 14px/1 Inter,system-ui,sans-serif;color:#f0f0f0;box-shadow:0 6px 18px rgba(0,0,0,.45)}
#dm-title b{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:5px;background:#F2FF59;color:#211927;font:800 13px/1 Inter,system-ui,sans-serif}
#dm-title span.k{font:500 11.5px/1 "JetBrains Mono",ui-monospace,Consolas,monospace;color:#bdbdbd;background:#262626;border:1px solid #3a3a3a;border-radius:4px;padding:3px 6px}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const cur = document.createElement('div'); cur.id = 'dm-cur';
  cur.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2 L4 19 L8.5 14.8 L11.6 21.6 L14.6 20.3 L11.5 13.6 L17.6 13.4 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const ring = document.createElement('div'); ring.id = 'dm-ring';
  const keys = document.createElement('div'); keys.id = 'dm-keys';
  const title = document.createElement('div'); title.id = 'dm-title'; title.style.display = 'none';
  document.body.append(cur, ring, keys, title);
  let hideCur = false;
  const place = (x, y) => { cur.style.left = x + 'px'; cur.style.top = y + 'px'; ring.style.left = x + 'px'; ring.style.top = y + 'px'; };
  window.addEventListener('pointermove', e => place(e.clientX, e.clientY), true);
  window.addEventListener('mousemove', e => place(e.clientX, e.clientY), true);
  window.addEventListener('pointerdown', e => { place(e.clientX, e.clientY); ring.classList.add('on'); }, true);
  window.addEventListener('pointerup', () => ring.classList.remove('on'), true);
  let kt = 0;

  const D = window.__demo = {
    cursor(on) { cur.style.display = on ? '' : 'none'; },
    at(x, y) { place(x, y); },
    title(name, key) {
      if (!name) { title.style.display = 'none'; return; }
      title.innerHTML = '<b>N</b><span>' + name + '</span>' + (key ? '<span class="k">' + key + '</span>' : '');
      title.style.display = '';
    },
    keys(combo, ms = 1300, mouse) {
      clearTimeout(kt);
      if (!combo) { keys.classList.remove('on'); return; }
      const parts = combo.split(' + ');
      keys.innerHTML = parts.map((p, i) => (i ? '<i>+</i>' : '') + '<kbd' + (mouse && mouse.includes(p) ? ' class="mouse"' : '') + '>' + p + '</kbd>').join('');
      keys.classList.add('on');
      if (ms > 0) kt = setTimeout(() => keys.classList.remove('on'), ms);
    },
    // ---- graph -------------------------------------------------------------------------------------
    ids: {},
    async build(spec) {
      const empty = { last_node_id: 0, last_link_id: 0, nodes: [], links: [], groups: [], config: {}, extra: {}, version: 0.4 };
      await app.loadGraphData(empty, true, true, null);
      const g = app.graph; D.ids = {};
      for (const n of spec.nodes) {
        const node = LiteGraph.createNode(n.type);
        if (!node) throw new Error('no node type ' + n.type);
        if (n.title) node.title = n.title;
        g.add(node);
        node.pos = [n.pos[0], n.pos[1]];
        if (n.size) node.size = [n.size[0], n.size[1]];
        if (n.w) for (const [k, v] of Object.entries(n.w)) { const w = (node.widgets || []).find(w => w.name === k); if (w) w.value = v; }
        if (n.color) { node.color = n.color[0]; node.bgcolor = n.color[1]; }
        if (n.mode) node.mode = n.mode;
        D.ids[n.id] = node;
      }
      for (const [a, ao, b, bi] of (spec.links || [])) {
        const A = D.ids[a], B = D.ids[b];
        const o = typeof ao === 'number' ? ao : A.outputs.findIndex(s => s.name === ao || s.type === ao);
        const i = typeof bi === 'number' ? bi : B.inputs.findIndex(s => s.name === bi);
        A.connect(o, B, i);
      }
      for (const gr of (spec.groups || [])) {
        const G = new LiteGraph.LGraphGroup(gr.title); G.pos = gr.pos; G.size = gr.size; if (gr.color) G.color = gr.color; g.add(G);
      }
      // nothing but this demo's nodes (a restored workflow must not sneak in)
      for (const n of [...g._nodes]) if (!Object.values(D.ids).includes(n)) g.remove(n);
      D.view(spec.view || { fit: true });
      app.canvas.deselectAll ? app.canvas.deselectAll() : null;
      app.canvas.setDirty(true, true);
      return Object.keys(D.ids).length;
    },
    view(v) {
      const ds = app.canvas.ds;
      if (v.fit) {
        const ns = Object.values(D.ids); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const n of ns) { x0 = Math.min(x0, n.pos[0]); y0 = Math.min(y0, n.pos[1] - 30); x1 = Math.max(x1, n.pos[0] + n.size[0]); y1 = Math.max(y1, n.pos[1] + n.size[1]); }
        const W = innerWidth, H = innerHeight, pad = v.pad || 60;
        const s = Math.min(v.max || 1, (W - pad * 2) / (x1 - x0), (H - pad * 2 - (v.top || 0)) / (y1 - y0));
        ds.scale = s;
        ds.offset = [(W / s - (x1 - x0)) / 2 - x0, ((H + (v.top || 0)) / s - (y1 - y0)) / 2 - y0];
      } else { ds.scale = v.scale; ds.offset = [v.x, v.y]; }
      app.canvas.setDirty(true, true);
    },
    // client coordinates of a spot on a node: 'title' | 'body' | 'center' | [fx, fy] fractions
    xy(id, where = 'title') {
      const n = typeof id === 'object' ? id : D.ids[id]; const ds = app.canvas.ds;
      const r = app.canvas.canvas.getBoundingClientRect();
      let gx, gy;
      if (where === 'title') { gx = n.pos[0] + Math.min(70, n.size[0] / 2); gy = n.pos[1] - 15; }
      else if (where === 'center') { gx = n.pos[0] + n.size[0] / 2; gy = n.pos[1] + n.size[1] / 2; }
      else if (Array.isArray(where)) { gx = n.pos[0] + n.size[0] * where[0]; gy = n.pos[1] + n.size[1] * where[1]; }
      else { gx = n.pos[0] + n.size[0] / 2; gy = n.pos[1] + 10; }
      return [r.left + (gx + ds.offset[0]) * ds.scale, r.top + (gy + ds.offset[1]) * ds.scale];
    },
    toClient(gx, gy) { const ds = app.canvas.ds, r = app.canvas.canvas.getBoundingClientRect(); return [r.left + (gx + ds.offset[0]) * ds.scale, r.top + (gy + ds.offset[1]) * ds.scale]; },
    select(list) { const ns = list.map(i => D.ids[i]); app.canvas.deselectAll && app.canvas.deselectAll(); ns.forEach(n => app.canvas.selectNode(n, true)); app.canvas.setDirty(true, true); },
    deselect() { app.canvas.deselectAll && app.canvas.deselectAll(); app.canvas.setDirty(true, true); },
  };
})();
