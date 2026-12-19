'use strict';
/**
 * 作品控制台：命令行把作品跑起来，用终端读状态，不用看图。
 *
 *   node tools/play.js <作品号 | xxx.bcm4> [选项]
 *
 * 选项
 *   --seconds=8        采集性能的时长（默认 8 秒）
 *   --wait=90          等作品开跑的最长秒数
 *   --click=480,200    点击（作品坐标）。可重复；"x,y:2" 表示双击
 *   --hash=x,y,w,h     输出该区域的画面哈希（点击前后各取一次，用来判断有没有反应）
 *   --move=x,y         取最终哈希前把鼠标挪到别处（木头光标也会改像素，会污染对比）
 *   --hold=800         按下到松开的时长（ms）。作品慢到 1fps 时，短按会在两帧之间被漏掉
 *   --key=Enter        发真实键盘事件（作品用 check_key 轮询时这条路才管用）。可重复
 *   --hash-wait=3000   每次点击后等多久再取哈希（作品可能很慢，默认 3 秒）
 *   --shot=out.png     顺手存一张截图
 *   --keep             采完不退出，窗口留着
 *   --port=9390        调试端口
 *   --var=pcKeyHeld    读全局变量（可写多个，逗号分隔）；点击前后各读一次做对比
 *   --eval="js"        在页面里执行一段表达式，原样打印结果
 *   --refresh          作品号时忽略缓存，强制重下（作者改过的作品必须加，缓存只按 id 命中）
 *   --json             机器可读输出
 *
 * 说明
 *   - 作品号会自动查接口、下载最新 bcm4 到 _tmp/k4p_cache/，第二次直接用缓存。
 *   - 启动时用独立的 --user-data-dir：官方打包版播放器开着的时候，
 *     默认用户目录会被单实例锁占住，新进程会直接 quit（什么错都不报）。
 *   - 全程走 CDP，不弹窗、不读图；--hash 用的是截图字节的哈希，只输出 hex。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EXE = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const CACHE = path.join(ROOT, '_tmp', 'k4p_cache');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Kitten4Player';

const opt = { seconds: 8, wait: 90, clicks: [], hash: null, hashWait: 3000, shot: null, keep: false, port: 9390, json: false, vars: [], evals: [], move: null, hold: 100, keys: [], refresh: false };
let target = '';
for (const a of process.argv.slice(2)) {
  if (a.startsWith('--seconds=')) opt.seconds = Number(a.slice(10));
  else if (a.startsWith('--wait=')) opt.wait = Number(a.slice(7));
  else if (a.startsWith('--click=')) {
    const s = a.slice(8);
    const [xy, n] = s.split(':');
    const [x, y] = xy.split(',').map(Number);
    opt.clicks.push({ x, y, times: Number(n || 1) });
  } else if (a.startsWith('--hash=')) {
    const v = a.slice(7).split(',').map(Number);
    opt.hash = { x: v[0], y: v[1], w: v[2], h: v[3] };
  } else if (a.startsWith('--hash-wait=')) opt.hashWait = Number(a.slice(12));
  else if (a.startsWith('--shot=')) opt.shot = a.slice(7);
  else if (a.startsWith('--move=')) { const v = a.slice(7).split(',').map(Number); opt.move = { x: v[0], y: v[1] }; }
  else if (a.startsWith('--hold=')) opt.hold = Number(a.slice(7));
  else if (a.startsWith('--key=')) opt.keys.push(a.slice(6));
  else if (a.startsWith('--var=')) opt.vars.push(...a.slice(6).split(',').map((v) => v.trim()).filter(Boolean));
  else if (a.startsWith('--eval=')) opt.evals.push(a.slice(7));
  else if (a === '--keep') opt.keep = true;
  else if (a.startsWith('--port=')) opt.port = Number(a.slice(7));
  else if (a === '--refresh') opt.refresh = true;
  else if (a === '--json') opt.json = true;
  else if (!a.startsWith('--')) target = a;
}
if (!target) {
  console.error('用法: node tools/play.js <作品号 | xxx.bcm4> [--seconds=8] [--click=x,y] [--hash=x,y,w,h]');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => { if (!opt.json) console.log(...a); };

// ---------- 拿作品文件 ----------
function get(url, redirects) {
  return new Promise((res, rej) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { headers: { 'User-Agent': UA, Accept: 'application/json, */*' } }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && (redirects || 0) < 5) {
        r.resume();
        return res(get(r.headers.location, (redirects || 0) + 1));
      }
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => res({ status: r.statusCode, body: Buffer.concat(chunks) }));
      r.on('error', rej);
    });
    req.on('error', rej);
    req.setTimeout(180000, () => req.destroy(new Error('下载超时')));
  });
}

async function resolveProject(input) {
  if (/\.(bcm4|bcm)$/i.test(input)) {
    const p = path.resolve(input);
    if (!fs.existsSync(p)) throw new Error('文件不存在: ' + p);
    return p;
  }
  const id = (String(input).match(/\d{3,12}/) || [])[0];
  if (!id) throw new Error('认不出作品号/文件: ' + input);
  fs.mkdirSync(CACHE, { recursive: true });
  const out = path.join(CACHE, id + '.bcm4');
  const info = JSON.parse((await get('https://api-creation.codemao.cn/kitten/r2/work/player/load/' + id)).body.toString('utf8'));
  const metaFile = out + '.ver';
  const cachedVer = fs.existsSync(metaFile) ? fs.readFileSync(metaFile, 'utf8').trim() : '';
  const fresh = cachedVer === String(info.updated_time);
  if (!opt.refresh && fresh && fs.existsSync(out) && fs.statSync(out).size > 1024) {
    log('作品: ' + info.name + '（用缓存 ' + (fs.statSync(out).size / 1048576).toFixed(1) + ' MB，版本 ' + cachedVer + '）');
    return out;
  }
  log('作品: ' + info.name + '  下载中…');
  const dl = await get(info.source_urls[0]);
  if (dl.status !== 200) throw new Error('下载失败 HTTP ' + dl.status);
  fs.writeFileSync(out, dl.body);
  fs.writeFileSync(metaFile, String(info.updated_time));
  log('  已存 ' + out + '  (' + (dl.body.length / 1048576).toFixed(1) + ' MB，版本 ' + info.updated_time + ')');
  return out;
}

// ---------- CDP ----------
const httpJson = (p) => new Promise((res, rej) => {
  const r = http.get({ host: '127.0.0.1', port: opt.port, path: p }, (s) => {
    let b = ''; s.on('data', (d) => (b += d)); s.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
  });
  r.on('error', rej); r.setTimeout(2000, () => r.destroy(new Error('timeout')));
});

function rpc(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0; const pend = new Map();
  ws.onmessage = (ev) => {
    const d = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  };
  const ready = new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  return {
    ready,
    send: (m, p) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); }),
    close: () => { try { ws.close(); } catch (_) {} },
  };
}

const ev = async (c, expr) => {
  const r = await c.send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) return { err: (r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text };
  return { v: r.result && r.result.result && r.result.result.value };
};


// 真实键盘：--key 用（Kitten4 的 check_key 读的是这些事件）
const KEYMAP = {
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27, text: '' },
  Esc: { key: 'Escape', code: 'Escape', vk: 27, text: '' },
  Tab: { key: 'Tab', code: 'Tab', vk: 9, text: '\t' },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8, text: '' },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37, text: '' },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38, text: '' },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39, text: '' },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40, text: '' },
  Delete: { key: 'Delete', code: 'Delete', vk: 46, text: '' },
  Insert: { key: 'Insert', code: 'Insert', vk: 45, text: '' },
  Home: { key: 'Home', code: 'Home', vk: 36, text: '' },
  End: { key: 'End', code: 'End', vk: 35, text: '' },
  PageUp: { key: 'PageUp', code: 'PageUp', vk: 33, text: '' },
  PageDown: { key: 'PageDown', code: 'PageDown', vk: 34, text: '' },
};
for (let i = 1; i <= 12; i++) KEYMAP['F' + i] = { key: 'F' + i, code: 'F' + i, vk: 111 + i, text: '' };
function keyInfo(name) {
  if (KEYMAP[name]) return KEYMAP[name];
  if (/^[a-zA-Z]$/.test(name)) {
    const up = name.toUpperCase();
    return { key: up, code: 'Key' + up, vk: up.charCodeAt(0), text: name };
  }
  if (/^[0-9]$/.test(name)) return { key: name, code: 'Digit' + name, vk: name.charCodeAt(0), text: name };
  return { key: name, code: name, vk: 0, text: '' };
}

let child = null;
function kill() { if (child && !child.killed) { try { child.kill(); } catch (_) {} } }

(async () => {
  const project = await resolveProject(target);
  const t0 = Date.now();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  const ud = path.join(ROOT, '_tmp', 'ud_' + process.pid);
  child = spawn(EXE, [ROOT, project, '--user-data-dir=' + ud, '--remote-debugging-port=' + opt.port, '--no-sandbox'],
    { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let appErr = '';
  child.stderr.on('data', (d) => { appErr += String(d); });
  child.on('exit', (code) => { if (code && !opt.keep) console.error('播放器退出 code=' + code + ' ' + appErr.slice(-300)); });

  let page = null;
  for (let k = 0; k < opt.wait * 5 && !page; k++) {
    await sleep(200);
    try { page = (await httpJson('/json/list')).find((t) => /\/new\//.test(t.url)); } catch (_) {}
  }
  if (!page) { kill(); throw new Error('播放器页面没起来（' + (appErr.slice(-200) || '无输出') + '）'); }
  const tPage = (Date.now() - t0) / 1000;

  const c = rpc(page.webSocketDebuggerUrl);
  await c.ready;
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  await c.send('Page.bringToFront');

  // 等解释器（作品真正开跑）
  let interp = 0, tRun = null;
  for (let k = 0; k < opt.wait * 2; k++) {
    await sleep(500);
    const r = await ev(c, `const B=window.__k4b,C=window.__k4c; if(!B||!C) return 0; return Object.keys(C.get(B.RuntimeManagerFacade).run_mgr.interpreters||{}).length;`);
    interp = Number(r.v || 0);
    if (interp > 0) { tRun = (Date.now() - t0) / 1000; break; }
  }
  if (!interp) { kill(); throw new Error('作品没跑起来（没有解释器）'); }

  // 画布几何（作品坐标 ↔ 页面坐标）
  const geo = JSON.parse((await ev(c, `
    const cv=document.querySelector('canvas'); const r=cv.getBoundingClientRect();
    return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height,ww:cv.width,wh:cv.height});
  `)).v);
  const toPage = (wx, wy) => ({ x: geo.x + wx * geo.w / geo.ww, y: geo.y + wy * geo.h / geo.wh });

  const regionHash = async () => {
    if (!opt.hash) return null;
    const p = toPage(opt.hash.x, opt.hash.y);
    const clip = { x: Math.round(p.x), y: Math.round(p.y), width: Math.round(opt.hash.w * geo.w / geo.ww), height: Math.round(opt.hash.h * geo.h / geo.wh), scale: 1 };
    const r = await c.send('Page.captureScreenshot', { format: 'png', clip });
    const b = r.result && r.result.data;
    return b ? crypto.createHash('sha1').update(Buffer.from(b, 'base64')).digest('hex').slice(0, 12) : null;
  };


  // 全局变量：state 里翻同名 key（作品变量都挂在 project_states / variables 里）
  const readVars = async (names) => {
    if (!names.length) return null;
    const r = await ev(c, `
      const want = ${JSON.stringify(names)};
      const store = window.__k4wreq ? window.__k4wreq('dqaR').a : null;
      const st = store && store.get_state ? (store.get_state() || {}) : {};
      const found = {};
      const seen = new Set();
      (function walk(o, d) {
        if (!o || typeof o !== 'object' || d > 6 || seen.has(o)) return;
        seen.add(o);
        for (const k of Object.keys(o)) {
          if (want.includes(k) && !(k in found)) {
            const v = o[k];
            found[k] = (v && typeof v === 'object' && 'value' in v) ? v.value : v;
          }
        }
        for (const k of Object.keys(o)) walk(o[k], d + 1);
      })(st, 0);
      const out = {};
      for (const k of want) {
        const v = found[k];
        if (v === undefined) out[k] = null;
        else if (Array.isArray(v)) {
          let nz = 0, sum = 0;
          for (const x of v) { if (x) { nz++; sum += (typeof x === 'number' ? x : 1); } }
          out[k] = { list: v.length, nz, sum, head: v.slice(0, 8) };
        }
        else if (typeof v === 'object') out[k] = JSON.stringify(v).slice(0, 120);
        else out[k] = v;
      }
      return JSON.stringify(out);
    `);
    try { return JSON.parse(r.v || '{}'); } catch (_) { return { err: String(r.v || r.err) }; }
  };

  const before = await regionHash();
  const varsBefore = await readVars(opt.vars);
  const evalOut = [];
  for (const ex of opt.evals) {
    const r = await ev(c, `return (${ex});`);
    evalOut.push({ expr: ex, value: r.err ? 'ERR ' + r.err : (typeof r.v === 'object' ? JSON.stringify(r.v) : String(r.v)) });
  }

  // 开性能面板（只读它算好的数，自己不计时）
  await ev(c, `if(window.__k4pProf) window.__k4pProf.show(); return 1;`);

  // 点击
  const clickResults = [];
  for (const cl of opt.clicks) {
    const p = toPage(cl.x, cl.y);
    for (let i = 0; i < cl.times; i++) {
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none' });
      await sleep(120);
      await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(opt.hold);
      await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(180);
    }
    await sleep(opt.hashWait);
    clickResults.push({ at: cl.x + ',' + cl.y, times: cl.times, hash: await regionHash() });
  }

  // 真实键盘：按住 opt.hold 再松开（按住期间也读一次变量，短按的瞬态才看得到）
  let varsDuring = null;
  for (const k of opt.keys) {
    const ki = keyInfo(k);
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ki.key, code: ki.code, windowsVirtualKeyCode: ki.vk, nativeVirtualKeyCode: ki.vk, text: ki.text || undefined });
    await sleep(opt.hold);
    if (opt.vars.length) varsDuring = await readVars(opt.vars);
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ki.key, code: ki.code, windowsVirtualKeyCode: ki.vk, nativeVirtualKeyCode: ki.vk });
    await sleep(400);
  }

  // 采集
  await sleep(opt.seconds * 1000);
  if (opt.move) {
    const m = toPage(opt.move.x, opt.move.y);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: m.x, y: m.y, button: 'none' });
    await sleep(800);
  }
  const panel = await ev(c, `
    const h=document.getElementById('k4p-prof'); if(!h||!h.shadowRoot) return null;
    const sr=h.shadowRoot; const g=(i)=>{const e=sr.getElementById(i);return e?e.textContent.trim():null};
    const rows=Array.from(sr.querySelectorAll('#procList .row')).slice(0,8).map(r=>{
      const sp=Array.from(r.querySelectorAll('span')).map(s=>s.textContent.trim());
      return sp.length>=4?{role:sp[0],pct:sp[2],ms:sp[3]}:{t:r.textContent.replace(/\\s+/g,' ').trim()};
    });
    return JSON.stringify({fps:g('kFps'),ms:g('kMs'),blk:g('kBlk'),other:g('kOther'),sub:g('sub'),rows});
  `);
  const pv = panel.v ? JSON.parse(panel.v) : null;
  const after = await regionHash();
  const varsAfter = await readVars(opt.vars);

  if (opt.shot) {
    const shot = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.resolve(opt.shot), Buffer.from(shot.result.data, 'base64'));
  }

  const out = {
    project: { file: path.basename(project), sizeMB: +(fs.statSync(project).size / 1048576).toFixed(1) },
    load: { page: tPage, running: tRun, interpreters: interp },
    perf: pv,
    hash: opt.hash ? { before, after, changed: before !== after, clicks: clickResults } : undefined,
    vars: opt.vars.length ? { before: varsBefore, duringKey: varsDuring, after: varsAfter } : undefined,
    evals: evalOut.length ? evalOut : undefined,
    shot: opt.shot ? path.resolve(opt.shot) : undefined,
  };

  if (opt.json) {
    console.log(JSON.stringify(out, null, 1));
  } else {
    console.log('');
    console.log('文件      ' + out.project.file + '  ' + out.project.sizeMB + ' MB');
    console.log('打开      ' + tPage.toFixed(1) + 's 到页面 / ' + (tRun === null ? '-' : tRun.toFixed(1) + 's') + ' 开跑，' + interp + ' 个解释器');
    if (pv) {
      console.log('帧率      ' + pv.fps + ' fps   脚本 ' + pv.ms + ' ms/帧   积木 ' + pv.blk + ' 块/帧');
      if (pv.sub) console.log('概况      ' + pv.sub);
      if (pv.other) console.log('引擎      ' + pv.other);
      if (pv.rows) for (const r of pv.rows) console.log('  角色    ' + (r.role || r.t) + '  ' + (r.ms || '') + ' ms/帧  ' + (r.pct || ''));
    } else {
      console.log('性能      面板没读到（作品可能还没到第一帧）');
    }
    if (opt.hash) {
      console.log('画面哈希  ' + before + ' → ' + after + '  ' + (before === after ? '没变化' : '有变化'));
      for (const r2 of clickResults) console.log('  点击 ' + r2.at + ' ×' + r2.times + ' → ' + r2.hash);
    }
    if (opt.vars.length) {
      console.log('变量      点击前: ' + JSON.stringify(varsBefore));
      if (varsDuring) console.log('          按住中: ' + JSON.stringify(varsDuring));
      console.log('          点击后: ' + JSON.stringify(varsAfter));
    }
    for (const e of evalOut) console.log('eval      ' + e.expr + ' = ' + e.value);
    if (opt.shot) console.log('截图      ' + out.shot);
  }

  c.close();
  if (!opt.keep) { kill(); await sleep(300); process.exit(0); }
  console.log('\n窗口留着，按 Ctrl+C 结束（pid ' + child.pid + '）');
})().catch((e) => { console.error('ERR', e.message); kill(); process.exit(1); });
