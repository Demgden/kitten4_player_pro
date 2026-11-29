/* k4p-swap：在「保存 / 更新」旁边加一个「以本地作品替换」
 *
 * 痛点：作品另存为本地 .bcm4 之后，再打开就是另一个项目，改完没法写回云端作品。
 *
 * 做法：不动 UI 的保存链路，只把「当前云端作品」的内容换成本地文件的内容，
 * 且**保留 work_id**（官方 saga 的 retain_bcm_info 开关就是干这个的）：
 *   dispatch({ type: 'project_load/load_bcm_json',
 *              payload: { bcm_json, retain_bcm_info: true } })
 * 之后按原来的「保存 / 更新」即可把本地内容写回同一个云端作品。
 *
 * 官方「打开本地作品」走的是 project_load/load_bcm_by_file，那条路会先清掉作品信息
 * （1vbn 的 reset），所以打开本地文件就变成新项目了。
 *
 * 关掉：?k4p_swap=0 或 localStorage.k4p_swap='0'
 * 调试：window.__k4pSwap.snapshot() / .swap('D:/xx.bcm4')
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    if (/[?&]k4p_swap=0/.test(location.search)) return;
    if (localStorage.getItem('k4p_swap') === '0') return;
  } catch (_) {}

  var R = {
    on: true,
    swaps: 0,
    busy: false,
    err: '',
    last_file: '',
    last_work: '',
  };

  var LABEL = '以本地作品替换';
  var TIP_ID = 'k4p-swap-tip';
  var STYLE_ID = 'k4p-swap-style';
  var BTN_ID = 'k4p-swap-btn';

  var sleep = function (ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  };

  // ---------------- 提示条 ----------------
  function toast(text, ms) {
    var d = document.getElementById(TIP_ID);
    if (!d) {
      d = document.createElement('div');
      d.id = TIP_ID;
      d.style.cssText =
        'position:fixed;z-index:2147483647;left:50%;bottom:96px;transform:translateX(-50%);' +
        'padding:7px 16px;border-radius:6px;background:rgba(24,26,30,.9);color:#fff;' +
        'font:13px/1.55 system-ui,-apple-system,"Microsoft YaHei",sans-serif;' +
        'pointer-events:none;opacity:0;transition:opacity .16s;max-width:70vw;text-align:center';
      document.body.appendChild(d);
    }
    d.textContent = text;
    d.style.opacity = '1';
    clearTimeout(window.__k4pSwapTip);
    window.__k4pSwapTip = setTimeout(function () { d.style.opacity = '0'; }, ms || 1800);
  }

  // ---------------- 找 redux store ----------------
  var store = null;
  function findStore() {
    if (store) return store;
    var el = document.getElementById('root');
    var ir = el && el._reactRootContainer && el._reactRootContainer._internalRoot;
    var stack = [ir && ir.current];
    var seen = 0;
    while (stack.length && seen < 20000) {
      var f = stack.pop();
      if (!f) continue;
      seen++;
      var mp = f.memoizedProps;
      if (mp && typeof mp === 'object') {
        for (var k in mp) {
          var v = mp[k];
          if (v && typeof v === 'object' && typeof v.dispatch === 'function' && typeof v.getState === 'function') {
            store = v;
            return store;
          }
        }
      }
      if (f.child) stack.push(f.child);
      if (f.sibling) stack.push(f.sibling);
    }
    return null;
  }

  function projectInfo() {
    var st = findStore();
    if (!st) return null;
    var s = st.getState();
    return s.project_state || null;
  }

  // ---------------- 文档指纹（判断有没有换成功） ----------------
  function docSig(st) {
    var s = st.getState ? st.getState() : {};
    var th = s.theatre_state || {};
    var names = [];
    try {
      var actors = th.actors || {};
      names = Object.keys(actors).map(function (id) { return actors[id] && actors[id].name; }).sort();
    } catch (_) {}
    var n = -1;
    try { n = window.Blockly.mainWorkspace.get_all_blocks().length; } catch (_) {}
    return names.join('|') + '#' + n;
  }

  // ---------------- 按钮 ----------------
  function leafByText(txt) {
    var all = document.querySelectorAll('div,button,a,span');
    var best = null, bestX = -Infinity;
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.children.length) continue;
      if ((e.textContent || '').trim() !== txt) continue;
      var r = e.getBoundingClientRect();
      // 只要顶栏那一排（工具提示、隐藏节点都会命中文本，靠位置筛掉）
      if (r.width < 8 || r.height < 8 || r.top > 80) continue;
      if (r.left > bestX) { bestX = r.left; best = e; }
    }
    return best;
  }

  function hostOf(el) {
    var p = el;
    for (var i = 0; i < 4 && p; i++) {
      if (p.className && String(p.className).indexOf('btn-wrap') >= 0) return p;
      p = p.parentNode;
    }
    return el.parentNode;
  }

  function bodyOf(host, anchor) {
    var kids = host.querySelectorAll('[class*="CUI-button-btn"]');
    for (var i = kids.length - 1; i >= 0; i--) {
      if (String(kids[i].className).indexOf('btn-wrap') < 0) return kids[i];
    }
    return host.firstElementChild || anchor;
  }

  function buildButton(anchor, host) {
    var body = bodyOf(host, anchor);
    var cs = window.getComputedStyle(body);
    var b = document.createElement('div');
    b.id = BTN_ID;
    b.setAttribute('data-k4p-swap', '1');
    b.textContent = LABEL;
    b.style.cssText = [
      'display:inline-flex', 'align-items:center', 'justify-content:center',
      'height:' + cs.height,
      'border-radius:' + cs.borderRadius,
      'background:#5d6470',
      'color:#fff',
      'font:' + cs.font,
      'padding:0 12px', 'margin-left:8px',
      'cursor:pointer', 'user-select:none', 'white-space:nowrap', 'flex:0 0 auto',
      'transition:opacity .12s',
    ].join(';');
    b.addEventListener('mouseenter', function () { b.style.opacity = '0.86'; });
    b.addEventListener('mouseleave', function () { b.style.opacity = '1'; });
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      pickAndSwap();
    });
    return b;
  }

  function ensureButton() {
    if (!R.on) return;
    if (document.getElementById(BTN_ID)) return;
    var anchor = leafByText('保存') || leafByText('更新');
    if (!anchor) return;
    var host = hostOf(anchor);
    if (!host || !host.parentNode) return;
    host.parentNode.insertBefore(buildButton(anchor, host), host.nextSibling);
  }

  // ---------------- 文件读取 ----------------
  function readText(file) {
    return new Promise(function (resolve, reject) {
      try {
        if (file.path && window.require) {
          var fs = window.require('fs');
          resolve(fs.readFileSync(file.path, 'utf8'));
          return;
        }
      } catch (_) {}
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result)); };
        fr.onerror = function () { reject(fr.error || new Error('read failed')); };
        fr.readAsText(file);
      } catch (e) { reject(e); }
    });
  }

  function pickFile() {
    return new Promise(function (resolve) {
      var inp = document.createElement('input');
      inp.id = 'k4p-swap-input';
      inp.type = 'file';
      inp.accept = '.bcm4,.bcm,.bcmc,.bcmc4';
      inp.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
      document.body.appendChild(inp);
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        try { inp.parentNode.removeChild(inp); } catch (_) {}
        resolve(f || null);
      });
      inp.click();
    });
  }

  // ---------------- 确认框（不用 window.confirm，避免卡住渲染线程） ----------------
  function ask(title, desc) {
    return new Promise(function (resolve) {
      var mask = document.createElement('div');
      mask.style.cssText =
        'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.34);' +
        'display:flex;align-items:center;justify-content:center;';
      var card = document.createElement('div');
      card.style.cssText =
        'width:420px;max-width:82vw;background:#2b2f36;color:#f2f3f5;border-radius:10px;' +
        'box-shadow:0 12px 40px rgba(0,0,0,.42);padding:18px 20px 14px;' +
        'font:13px/1.65 system-ui,-apple-system,"Microsoft YaHei",sans-serif;';
      var h = document.createElement('div');
      h.textContent = title;
      h.style.cssText = 'font-size:14px;font-weight:600;margin-bottom:8px;word-break:normal;overflow-wrap:break-word';
      var p = document.createElement('div');
      p.textContent = desc;
      p.style.cssText = 'color:#b9bdc6;margin-bottom:16px;word-break:normal;overflow-wrap:break-word';
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end';
      function mk(txt, primary) {
        var b = document.createElement('div');
        b.textContent = txt;
        b.style.cssText =
          'padding:6px 16px;border-radius:6px;cursor:pointer;user-select:none;font-size:13px;' +
          (primary ? 'background:#3a8cff;color:#fff' : 'background:#3c414a;color:#e6e8ec');
        return b;
      }
      var no = mk('取消', false);
      var yes = mk('替换', true);
      function close(v) {
        try { mask.parentNode.removeChild(mask); } catch (_) {}
        document.removeEventListener('keydown', onKey, true);
        resolve(v);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.stopPropagation(); close(false); }
        if (e.key === 'Enter') { e.stopPropagation(); close(true); }
      }
      no.addEventListener('click', function () { close(false); });
      yes.addEventListener('click', function () { close(true); });
      mask.addEventListener('mousedown', function (e) { if (e.target === mask) close(false); });
      document.addEventListener('keydown', onKey, true);
      row.appendChild(no);
      row.appendChild(yes);
      card.appendChild(h);
      card.appendChild(p);
      card.appendChild(row);
      mask.appendChild(card);
      document.body.appendChild(mask);
    });
  }

  // ---------------- 主流程 ----------------
  async function apply(bcm_json, label) {
    var st = findStore();
    if (!st) { toast('替换失败：找不到编辑器状态'); return false; }
    var sig0 = docSig(st);
    toast('正在载入「' + label + '」…', 15000);
    st.dispatch({
      type: 'project_load/load_bcm_json',
      payload: { bcm_json: bcm_json, retain_bcm_info: true },
    });
    var t0 = Date.now();
    var changed = false;
    while (Date.now() - t0 < 12000) {
      await sleep(250);
      if (docSig(st) !== sig0) { changed = true; if (Date.now() - t0 > 700) break; }
      if (Date.now() - t0 > 3200 && !changed) break; // 内容完全一样时不会变，别干等
    }
    await sleep(500);
    return true;
  }

  async function swapWith(json, label) {
    var info = projectInfo();
    if (!info || !info.work_id) { toast('当前不是云端作品，先打开一个云端作品再替换'); return false; }
    var ok = await apply(json, label);
    if (!ok) return false;
    R.swaps++;
    R.last_file = label;
    R.last_work = info.work_id;
    toast('已载入「' + label + '」，点「保存」或「更新」写回云端作品', 4200);
    return true;
  }

  async function pickAndSwap() {
    if (R.busy) return;
    var info = projectInfo();
    if (!info) { toast('替换失败：找不到编辑器状态'); return; }
    if (!info.work_id) { toast('当前不是云端作品，先打开一个云端作品再替换'); return; }
    var file = await pickFile();
    if (!file) return;
    var text;
    try {
      text = await readText(file);
    } catch (e) {
      toast('读取失败：' + (e && e.message ? e.message : '未知错误'), 3000);
      return;
    }
    var json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      toast('这不是有效的作品文件（JSON 解析失败）', 3000);
      return;
    }
    if (!json || typeof json !== 'object' || !json.theatre) {
      toast('这不是有效的作品文件（缺少 theatre）', 3000);
      return;
    }
    var yes = await ask(
      '用「' + file.name + '」替换云端作品「' + (info.work_name || '') + '」（' + info.work_id + '）的内容？',
      '只替换当前编辑器的内容，作品号不变；点「保存」或「更新」才会写到云端。'
    );
    if (!yes) return;
    R.busy = true;
    try {
      await swapWith(json, file.name);
    } catch (e) {
      R.err = String((e && e.message) || e);
      toast('替换失败：' + R.err, 4000);
    } finally {
      R.busy = false;
    }
  }

  R.swap = function (path) {
    var fs = window.require('fs');
    var json = JSON.parse(fs.readFileSync(path, 'utf8'));
    var name = String(path).split(/[\\/]/).pop();
    return swapWith(json, name);
  };
  R.snapshot = function () {
    var info = projectInfo();
    return {
      on: R.on,
      busy: R.busy,
      swaps: R.swaps,
      btn: !!document.getElementById(BTN_ID),
      work_id: info ? info.work_id : null,
      work_name: info ? info.work_name : null,
      last_file: R.last_file,
      last_work: R.last_work,
      err: R.err,
    };
  };
  R.off = function () {
    R.on = false;
    var b = document.getElementById(BTN_ID);
    if (b && b.parentNode) b.parentNode.removeChild(b);
  };
  R.on_ = function () { R.on = true; ensureButton(); };

  window.__k4pSwap = R;

  // 按钮会被 React 重渲染带走，定期补回来
  var tick = 0;
  (function loop() {
    try { ensureButton(); } catch (_) {}
    tick++;
    setTimeout(loop, tick < 60 ? 300 : 1200);
  })();
})();
