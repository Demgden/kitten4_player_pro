'use strict';
/**
 * 看作品每帧到底在跑什么：开播放器自己的运行信息面板，采三次（+6s/+16s/+26s），
 * 打印耗时前 12 的自制积木（self/inc/次数/单次 µs）和最贵的调用边。
 *
 *   node tools/funcs.js <作品.bcm4>
 */
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EXE = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const PORT = 9396;
const project = path.resolve(process.argv[2] || 'examples/340256420.bcm4');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const httpJson = (p) => new Promise((res, rej) => {
  const r = http.get({ host: '127.0.0.1', port: PORT, path: p }, (s) => { let b = ''; s.on('data', (d) => (b += d)); s.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); });
  r.on('error', rej); r.setTimeout(2000, () => r.destroy(new Error('timeout')));
});
function rpc(u) {
  const ws = new WebSocket(u); let id = 0; const pend = new Map();
  ws.onmessage = (ev) => { const d = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString()); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
  const ready = new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  return { ready, send: (m, p) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); }), close: () => { try { ws.close(); } catch (_) {} } };
}
const ev = async (c, expr) => {
  const r = await c.send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) return { err: (r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text };
  return { v: r.result && r.result.result && r.result.result.value };
};

const SNAP = `
  const s = window.__k4pProf.snapshot();
  const pair = Object.entries(s.roles).sort((a, b) => b[1].ms - a[1].ms)[0];
  if (!pair) return JSON.stringify({ empty: true });
  const name = pair[0], v = pair[1];
  const fns = Object.entries(v.fns || {})
    .sort((a, b) => b[1].self - a[1].self).slice(0, 12)
    .map(([n, f]) => ({ n: n, self: +f.self.toFixed(1), inc: +f.inc.toFixed(1), c: f.n }));
  const edges = [];
  for (const par of Object.keys(v.edges || {})) {
    for (const kid of Object.keys(v.edges[par])) {
      const e = v.edges[par][kid];
      edges.push({ p: par, c: kid, ms: +e.ms.toFixed(1), n: e.n });
    }
  }
  edges.sort((a, b) => b.ms - a.ms);
  return JSON.stringify({ role: name, ms: +v.ms.toFixed(0), blk: v.blk, fns: fns, edges: edges.slice(0, 10) });
`;

(async () => {
  const child = spawn(EXE, [ROOT, project, '--user-data-dir=' + path.join(ROOT, '_tmp', 'udf_' + Date.now()), '--remote-debugging-port=' + PORT, '--no-sandbox'], { cwd: ROOT, env, stdio: 'ignore' });
  let page = null;
  for (let k = 0; k < 300 && !page; k++) {
    await sleep(200);
    try { page = (await httpJson('/json/list')).find((t) => /\/new\//.test(t.url)); } catch (_) {}
  }
  if (!page) { child.kill(); throw new Error('页面没起来'); }
  const c = rpc(page.webSocketDebuggerUrl); await c.ready;
  await c.send('Runtime.enable'); await c.send('Page.enable'); await c.send('Page.bringToFront');
  for (let k = 0; k < 100; k++) {
    await sleep(500);
    const r = await ev(c, `const B=window.__k4b,C=window.__k4c; if(!B||!C) return 0; return Object.keys(C.get(B.RuntimeManagerFacade).run_mgr.interpreters||{}).length;`);
    if (Number(r.v || 0) > 0) break;
  }
  await ev(c, `if(window.__k4pProf) window.__k4pProf.show(); return 1;`);

  let prev = null;
  for (const wait of [6000, 10000, 10000]) {
    await sleep(wait);
    const r = await ev(c, SNAP);
    if (r.err) { console.log('采样失败:', String(r.err).slice(0, 200)); continue; }
    const o = JSON.parse(r.v);
    if (o.empty) { console.log('没有解释器在跑'); break; }
    console.log('\n=== ' + o.role.slice(0, 8) + '…   ' + o.ms + ' ms   ' + o.blk + ' 块 ===');
    for (const f of o.fns) {
      const us = f.c ? Math.round((f.self * 1000) / f.c) : 0;
      console.log('  ' + f.n.padEnd(34) + 'self ' + String(f.self).padStart(7) + '   inc ' + String(f.inc).padStart(8) + '   n ' + String(f.c).padStart(6) + '   ' + String(us).padStart(6) + ' µs/次');
    }
    if (o.edges.length) {
      console.log('  — 最贵的调用边 —');
      for (const e of o.edges) console.log('  ' + (e.p + ' → ' + e.c).padEnd(58) + String(e.ms).padStart(7) + ' ms   n ' + e.n);
    }
    if (prev) {
      const dMs = o.ms - prev.ms;
      const dBlk = o.blk - prev.blk;
      const pStep = (prev.fns.find((f) => f.n === 'pc386Step') || {}).c;
      const cStep = (o.fns.find((f) => f.n === 'pc386Step') || {}).c;
      if (dBlk > 0 && dMs > 0) console.log('  Δ: ' + dBlk + ' 块 / ' + dMs + ' ms → ' + Math.round((dBlk / dMs) * 1000) + ' 块/秒(脚本时间)');
      if (pStep && cStep) console.log('  Δ: pc386Step +' + (cStep - pStep) + ' 次（10s）');
    }
    prev = o;
  }
  c.close(); child.kill(); await sleep(300); process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
