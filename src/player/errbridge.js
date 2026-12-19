'use strict';
/**
 * 运行时错误上报桥（播放器页面侧，必须先于播放器 bundle 加载）
 *
 * 播放器补丁 mt() 在冻结画面后调用 window.__k4pShowRuntimeError(errorEvent)。
 * 以前由页面内浮层（errview.js）展示；现在改为把错误事件整理成纯数据发给主进程，
 * 由主进程新建独立的「作品运行出错了」窗口（errview.html + errview.js）展示。
 * 播放器页面本身不再插入任何浮层。
 */
(function () {
  if (window.__k4pErrBridgeInstalled) return;
  window.__k4pErrBridgeInstalled = true;

  function safeStr(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v.length > 40000 ? v.slice(0, 40000) + '…' : v;
    try { return String(v).slice(0, 40000); } catch (_) { return ''; }
  }

  function cloneVal(v, depth, seen) {
    if (v === null) return null;
    var t = typeof v;
    if (t === 'undefined') return undefined;
    if (t === 'string') return v.length > 20000 ? v.slice(0, 20000) + '…' : v;
    if (t === 'boolean') return v;
    if (t === 'number') return isFinite(v) ? v : String(v);
    if (t === 'bigint') return String(v);
    if (t === 'function' || t === 'symbol') return undefined;
    if (depth > 10) return '[MaxDepth]';
    if (seen.indexOf(v) >= 0) return '[Circular]';
    seen.push(v);
    var out;
    try {
      if (Array.isArray(v)) {
        out = [];
        var n = Math.min(v.length, 1200);
        for (var i = 0; i < n; i++) {
          var item;
          try { item = v[i]; } catch (_) { item = undefined; }
          var cv = cloneVal(item, depth + 1, seen);
          out.push(cv === undefined ? null : cv);
        }
      } else {
        out = {};
        var keys = [];
        try { keys = Object.keys(v); } catch (_) { keys = []; }
        for (var k = 0; k < keys.length && k < 300; k++) {
          var key = keys[k];
          var val;
          try { val = v[key]; } catch (_) { continue; }
          if (typeof val === 'function' || typeof val === 'symbol') continue;
          var c = cloneVal(val, depth + 1, seen);
          if (c !== undefined) out[key] = c;
        }
      }
    } finally {
      seen.pop();
    }
    return out;
  }

  // 只保留错误窗口定位需要的字段（字段齐全时尽量原样带上）
  function summarize(raw) {
    raw = raw || {};
    var err = raw.error || {};
    var anno = err.annotation || {};
    var ca = anno.client_annotation || {};
    var stack = (Array.isArray(anno.stack) && anno.stack.length) ? anno.stack : (raw.error_stack || []);
    return {
      error: {
        name: safeStr(err.name),
        message: safeStr(err.message),
        category: cloneVal(err.category, 0, []),
        client_id: safeStr(err.client_id),
        annotation: {
          client_annotation: cloneVal(ca, 0, []) || {},
          block_id: safeStr(anno.block_id),
          block_type: safeStr(anno.block_type),
          entity_id: safeStr(anno.entity_id),
          source_entity_id: safeStr(anno.source_entity_id),
          source_map_rbid: safeStr(anno.source_map_rbid),
          root_block_id: safeStr(anno.root_block_id),
          error_id: safeStr(anno.error_id),
          stack: cloneVal(anno.stack, 0, []) || [],
        },
      },
      error_stack: cloneVal(stack, 0, []) || [],
    };
  }

  window.__k4pShowRuntimeError = function (raw) {
    var payload;
    try {
      payload = summarize(raw);
    } catch (e) {
      payload = { error: { annotation: { client_annotation: { id: 'unknown' } } }, error_stack: [] };
      try { console.error('[k4p:err] 整理错误数据失败', e); } catch (_) {}
    }
    try {
      if (window.k4pErr && typeof window.k4pErr.report === 'function') {
        window.k4pErr.report(payload);
      } else {
        console.warn('[k4p:err] 主进程错误上报桥不可用');
      }
    } catch (e) {
      try { console.error('[k4p:err] 上报错误失败', e); } catch (_) {}
    }
  };
})();
