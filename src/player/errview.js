'use strict';
/**
 * 运行时错误窗口（独立 BrowserWindow：errview.html 加载本脚本）
 *
 * 播放器内核在运行中抛错（例如列表项越界 lists_get_value_bad_index）时：
 *   1. 播放器补丁把帧循环停住（画面停在出错那一刻，不调用 ct()/stop 重置），
 *      页面侧 errbridge.js 把错误事件整理成纯数据发给主进程；
 *   2. 主进程新建独立窗口加载 /k4p/errview（本脚本），展示：
 *      角色 -> 脚本/函数（含嵌套函数）-> 出错积木；
 *      列表读取类错误会展开「第几项」输入的完整积木结构（参考 tools4k4/bcm4_read.py）；
 *   3. 用户点窗口里的「重新开始」→ 主进程通知播放器页面执行 window.__k4pErrRestart()
 *      重置并从头开始；若再次报错，主进程刷新同一个窗口。
 *
 * 数据来源：
 *   - 主进程记录的 payload（errbridge.js 整理自错误事件）：错误类型/消息、出错积木 id/类型、
 *     角色/场景 id、调用栈（每帧 proc_id / block_id / source_map_rbid）；
 *   - 作品 JSON（同源 GET payload.projectUrl = /new/<token>，带 compile_result）
 *     用来把 id 还原成名字和积木树。
 *
 * 独立窗口与本地 server 同源，可直接 fetch 作品数据；不依赖播放器内部模块。
 */
(function () {
  if (window.__k4pErrUIInstalled) return;
  window.__k4pErrUIInstalled = true;

  var NATIVE_FETCH = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  // 独立窗口模式：由 errpreload.js 暴露 k4pErrView；页面内浮层模式已废弃，仅保留旧路径兼容测试
  var STANDALONE = !!(window.k4pErrView && typeof window.k4pErrView.init === 'function');
  var projectUrlOverride = '';

  // ============================================================ 中文积木表
  // 模板里的 {NAME} 会按积木参数渲染；表达式/常用语句为主，未知积木走通用兜底。
  var OP_CN = {
    EQ: '==', NEQ: '!=', GT: '>', LT: '<', LTE: '<=', GTE: '>=',
    ADD: '+', MINUS: '-', MULTIPLY: '*', DIVIDE: '/', POWER: '^',
    AND: '且', OR: '或',
    ROOT: '√', ABS: '|', NEG: '-',
    increase: '+=', decrease: '-=',
  };

  var CN = {
    // 控制 / 事件（语句也用于模板展开）
    wait: '等待[{time}]秒',
    wait_time: '等待[{time}]秒',
    repeat_n: '重复[{times}]次',
    repeat_n_times: '重复[{times}]次',
    repeat_until: '重复执行直到[{condition}]',
    repeat_forever_until: '重复执行直到[{condition}]',
    warp: '一步执行(同帧完成)',
    break_loop: '跳出循环',
    stop: '停止[{scope}]',
    restart: '重启当前作品',
    terminate: '终止全部脚本',
    next_frame: '下一帧',
    broadcast_msg: '发送广播[{msg}]',
    broadcast_and_wait: '发送广播[{msg}]并等待',
    self_broadcast: '发送广播[{message}]',
    self_broadcast_and_wait: '发送广播[{message}]并等待',
    switch_screen: '切换到场景[{screen}]',
    switch_to_screen: '切换到场景[{screen}]',
    clone: '克隆[{sprite}]',
    mirror: '生成克隆体[{sprite}]',
    dispose_clone: '删除此克隆体',
    self_appear: '显示',
    self_disappear: '隐藏',
    appear: '显示',
    disappear: '隐藏',
    self_prev_next_style: '上一个/下一个造型[{prev_or_next}]',
    prev_next_style: '上一个/下一个造型[{prev_next}]',
    set_costume: '切换造型[{index}]',
    set_costume_by_index: '切换造型[{index}]',
    // 变量 / 列表
    variables_set: '变量[{VAR}] = {VALUE}',
    var_set: '变量[{VAR}] = {VALUE}',
    change_variable: '变量[{valname}] {method} {n}',
    lists_append: '列表[{VAR}]追加 {VALUE}',
    list_push: '列表[{VAR}]追加 {VALUE}',
    lists_insert_value: '列表[{VAR}]第[{INDEX}]项插入 {VALUE}',
    list_insert: '列表[{VAR}]第[{INDEX}]项插入 {VALUE}',
    lists_length: '列表[{VAR}]长度',
    list_length: '列表[{VAR}]长度',
    lists_include_of: '列表[{VAR}]包含[{VALUE}]?',
    list_include_of: '列表[{VAR}]包含[{VALUE}]?',
    lists_is_empty: '列表[{VAR}]为空?',
    list_is_empty: '列表[{VAR}]为空?',
    // 运算
    logic_compare: '({A} {OP} {B})',
    logic_operation: '({A} {OP} {B})',
    logic_negate: '不成立({BOOL})',
    math_arithmetic: '({A} {OP} {B})',
    math_single: '{OP}({NUM})',
    math_round: '{OP}({NUM})',
    math_trig: '{OP}({NUM})',
    math_modulo: '([{DIVIDEND}]求余[{DIVISOR}])',
    math_number_property: '({NUMBER_TO_CHECK} 是否 {PROPERTY})',
    number_property: '({NUMBER_TO_CHECK} 是否 {PROPERTY})',
    divisible_by: '([{NUMBER_TO_CHECK}]能被[{DIVISOR}]整除)',
    divide_by: '([{NUMBER_TO_CHECK}]能被[{DIVISOR}]整除)',
    random: '随机[{a}..{b}]',
    random_num: '随机[{a}..{b}]',
    text_type: '转文本({content})',
    text_length: '文本长度({VALUE})',
    text_split: '分割({TEXT_TO_SPLIT} 按 {SPLIT_TEXT})',
    text_contain: '({TEXT1} 包含 {TEXT2}?)',
    calculate: '复合运算({input})',
    // 侦测 / 运动 / 外观（补全结构展示）
    get_time: '计时器',
    current_time: '计时器',
    get_3: '{sprite}的坐标[{attribute}]',
    mouse_info: '鼠标[{position}]',
    get_mouse_info: '鼠标[{position}]',
    key_pressed: '按键[{key}]被按下?',
    check_key: '按键[{key}]被按下?',
    bump_into_other: '碰到[{sprite}]?',
    bump_into_color: '碰到颜色[{color}]?',
    bump_into_boundary: '碰到边缘?',
    get_current_costume: '当前造型',
    self_set_pen_size: '设置画笔粗细[{size}]',
    set_pen_size: '笔迹粗细[{size}]',
    set_pen_color: '画笔颜色[{color}]',
    play: '播放声音[{audio}]',
    play_audio_2: '播放声音[{audio}]',
    stop_audio: '停止声音[{audio}]',
    stop_audio_2: '停止声音[{audio}]',
    set_volume_rate: '设置音量[{audio_select}] {value}',
    change_volume_rate: '音量增减[{audio_select}] {value}',
    stage_dialog: '弹窗[{text}]',
    dialog_say: '说[{text}] ({time}秒)',
    move_to_xy: '移到x[{x}] y[{y}]',
    self_move_specify: '移向[{target}]',
    set_position: '设置[{coordinary}] = {value}',
    self_set_position: '设置[{coordinary}] = {value}',
    go_forward: '移动[{step}]步',
    self_go_forward: '移动[{steps}]步',
    rotate: '旋转[{degree}]度',
    self_rotate: '旋转[{degrees}]度',
    set_scale: '设置大小为[{scale}]',
    show_hide_variable: '显示/隐藏变量[{VAR}]',
    show_hide_list: '显示/隐藏列表[{VAR}]',
  };

  // ============================================================ 工具
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isBlock(v) {
    return !!(v && typeof v === 'object' && typeof v.type === 'string');
  }

  function isUuid(s) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s));
  }

  // ============================================================ 作品数据
  var projectP = null;
  var projectLoadedUrl = '';
  function loadProject() {
    var url = projectUrlOverride || location.pathname || '/';
    if (projectLoadedUrl && projectLoadedUrl !== url) projectP = null;
    if (projectP) return projectP;
    projectLoadedUrl = url;
    projectP = new Promise(function (resolve, reject) {
      try {
        if (NATIVE_FETCH) {
          NATIVE_FETCH(url, { headers: { Accept: 'application/json' } }).then(function (r) {
            if (!r || !r.ok) throw new Error('HTTP ' + (r && r.status));
            return r.json();
          }).then(resolve, reject);
          return;
        }
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url);
        xhr.responseType = 'json';
        xhr.onload = function () {
          if (xhr.status === 200 && xhr.response) resolve(xhr.response);
          else reject(new Error('HTTP ' + xhr.status));
        };
        xhr.onerror = function () { reject(new Error('network')); };
        xhr.send();
      } catch (e) { reject(e); }
    }).catch(function (e) {
      projectP = null;
      throw e;
    });
    return projectP;
  }

  function makeCtx(project) {
    var vars = (project && project.variables) || {};
    var auds = (project && project.audio) || {};
    var th = (project && project.theatre) || {};
    var actors = th.actors || {};
    var scenes = th.scenes || {};
    var styles = th.styles || {};
    return {
      project: project,
      vars: vars,
      varName: function (id) {
        var v = vars[id];
        return v && v.name != null && String(v.name) !== '' ? String(v.name) : String(id || '?').slice(0, 8);
      },
      entity: function (id) {
        if (id == null) return null;
        var a = actors[id];
        if (a) return { kind: '角色', name: a.name || String(id).slice(0, 8) };
        var s = scenes[id];
        if (s) return { kind: '场景', name: s.name || String(id).slice(0, 8) };
        return null;
      },
      actorName: function (id) {
        if (id == null) return '?';
        if (id === '__self') return '自己';
        var a = actors[id];
        if (a) return a.name || String(id).slice(0, 8);
        var s = scenes[id];
        if (s) return s.name || String(id).slice(0, 8);
        return String(id).slice(0, 8);
      },
      audioName: function (id) {
        var a = auds[id];
        return a && a.name != null ? String(a.name) : String(id || '?').slice(0, 8);
      },
      styleName: function (id) {
        var s = styles[id];
        return s && s.name != null ? String(s.name) : String(id || '?').slice(0, 8);
      },
    };
  }

  function findEntry(project, entityId) {
    if (!project || !Array.isArray(project.compile_result) || !entityId) return null;
    for (var i = 0; i < project.compile_result.length; i++) {
      var e = project.compile_result[i];
      if (e && e.id === entityId) return e;
    }
    return null;
  }

  function buildEntityIndex(entry) {
    var map = Object.create(null);
    function walk(node, depth) {
      if (!isBlock(node) || depth > 60) return;
      if (node.id) map[node.id] = node;
      var p = node.params || {};
      for (var k in p) {
        if (isBlock(p[k])) walk(p[k], depth + 1);
      }
      if (Array.isArray(node.child_block)) {
        for (var i = 0; i < node.child_block.length; i++) walk(node.child_block[i], depth + 1);
      }
      if (Array.isArray(node.conditions)) {
        for (var j = 0; j < node.conditions.length; j++) walk(node.conditions[j], depth + 1);
      }
      if (Array.isArray(node.if_dropdown_conditions)) {
        for (var q = 0; q < node.if_dropdown_conditions.length; q++) walk(node.if_dropdown_conditions[q], depth + 1);
      }
      if (node.next_block) walk(node.next_block, depth + 1);
    }
    if (entry) {
      var procs = entry.procedures || {};
      for (var pn in procs) walk(procs[pn], 0);
      var roots = entry.compiled_block_map || {};
      for (var rn in roots) walk(roots[rn], 0);
    }
    return map;
  }

  function findBlockAnywhere(project, blockId) {
    if (!project || !Array.isArray(project.compile_result) || !blockId) return null;
    var cr = project.compile_result;
    for (var i = 0; i < cr.length; i++) {
      var entry = cr[i];
      if (!entry) continue;
      var map = entry.__k4pIdx;
      if (!map) {
        map = buildEntityIndex(entry);
        try { Object.defineProperty(entry, '__k4pIdx', { value: map, enumerable: false }); } catch (_) {}
      }
      if (map[blockId]) return { node: map[blockId], entry: entry };
    }
    return null;
  }

  // ============================================================ 积木渲染
  function renderParam(key, v, ctx, depth) {
    if (isBlock(v)) return renderBlock(v, ctx, depth + 1);
    if (v === undefined || v === null) return '?';
    var s = String(v);
    if (key === 'VAR' || key === 'valname') return ctx.varName(s);
    if (key === 'sprite') return ctx.actorName(s);
    if (key === 'audio' || key === 'sound_id') return ctx.audioName(s);
    if (key === 'OP' || key === 'method') return OP_CN[s] || s;
    if (key === 'BOOL') return s === 'TRUE' || s === 'true' ? '真' : '假';
    if (key === 'prev_or_next' || key === 'prev_next') {
      if (s === 'next') return '下一个';
      if (s === 'prev' || s === 'previous') return '上一个';
      return s;
    }
    if (key === 'style_id') return ctx.styleName(s);
    if (key === 'attribute') return s === '0' || s === 'x' ? 'x' : (s === '1' || s === 'y' ? 'y' : s);
    if (isUuid(s) && ctx.vars[s]) return ctx.vars[s].name;
    return s;
  }

  function compactParams(node, ctx) {
    var out = [];
    var p = node.params || {};
    for (var k in p) out.push(k + ' = ' + renderParam(k, p[k], ctx, 0));
    return out.join(', ');
  }

  function renderTemplate(tpl, node, ctx, depth) {
    return tpl.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (_, key) {
      var p = node.params || {};
      if (key in p) return renderParam(key, p[key], ctx, depth);
      return '?';
    });
  }

  function listVarText(node, ctx, depth) {
    var p = node.params || {};
    var v = p.VAR !== undefined ? p.VAR : p.TARGET;
    if (isBlock(v)) return renderBlock(v, ctx, depth + 1);
    if (v !== undefined && v !== null) return ctx.varName(String(v));
    return '?';
  }

  function renderListsGetValue(node, ctx, depth) {
    var p = node.params || {};
    var varTxt = listVarText(node, ctx, depth);
    var ty = p.TYPE || 'first';
    if (isBlock(p.INDEX)) return '列表[' + varTxt + ']第[' + renderBlock(p.INDEX, ctx, depth + 1) + ']项';
    if (p.INDEX !== undefined && p.INDEX !== null && p.INDEX !== '') return '列表[' + varTxt + ']第[' + String(p.INDEX) + ']项';
    if (ty === 'first') return '列表[' + varTxt + ']首项';
    if (ty === 'last') return '列表[' + varTxt + ']末项';
    if (ty === 'random') return '列表[' + varTxt + ']随机项';
    return '列表[' + varTxt + ']第[?]项';
  }

  function renderListsDelete(node, ctx, depth) {
    var p = node.params || {};
    var varTxt = listVarText(node, ctx, depth);
    var ty = p.TYPE || 'first';
    if (ty === 'all') return '清空列表[' + varTxt + ']';
    if (isBlock(p.INDEX)) return '列表[' + varTxt + ']删除第[' + renderBlock(p.INDEX, ctx, depth + 1) + ']项';
    if (p.INDEX !== undefined && p.INDEX !== null && p.INDEX !== '') return '列表[' + varTxt + ']删除第[' + String(p.INDEX) + ']项';
    if (ty === 'last') return '列表[' + varTxt + ']删除末项';
    return '列表[' + varTxt + ']删除首项(无索引)';
  }

  function renderListsReplace(node, ctx, depth) {
    var p = node.params || {};
    var varTxt = listVarText(node, ctx, depth);
    var ty = p.TYPE || 'index';
    if (ty === 'last' && !isBlock(p.INDEX)) {
      return '列表[' + varTxt + ']末项 = ' + renderParam('VALUE', p.VALUE, ctx, depth);
    }
    if (isBlock(p.INDEX)) {
      return '列表[' + varTxt + ']第[' + renderBlock(p.INDEX, ctx, depth + 1) + ']项 = ' + renderParam('VALUE', p.VALUE, ctx, depth);
    }
    if (p.INDEX !== undefined && p.INDEX !== null && p.INDEX !== '') {
      return '列表[' + varTxt + ']第[' + String(p.INDEX) + ']项 = ' + renderParam('VALUE', p.VALUE, ctx, depth);
    }
    return '列表[' + varTxt + ']首项 = ' + renderParam('VALUE', p.VALUE, ctx, depth);
  }

  function renderBlock(node, ctx, depth) {
    if (!isBlock(node)) return node === undefined || node === null ? '?' : String(node);
    depth = depth || 0;
    if (depth > 14) return node.type || '?';
    var p = node.params || {};
    var t = node.type;

    // 列表读取（错误定位最常遇到的一类）
    if (t === 'lists_get_value' || t === 'list_item') return renderListsGetValue(node, ctx, depth);
    if (t === 'lists_get' || t === 'list_get') {
      var lv = p.VAR !== undefined ? p.VAR : p.LIST;
      if (isBlock(lv)) return renderBlock(lv, ctx, depth + 1);
      return lv !== undefined && lv !== null ? ctx.varName(String(lv)) : '?';
    }
    if (t === 'lists_delete') return renderListsDelete(node, ctx, depth);
    if (t === 'lists_replace' || t === 'list_replace') return renderListsReplace(node, ctx, depth);

    if (t === 'variables_get' || t === 'var_get') return '变量[' + ctx.varName(p.VAR) + ']';
    if (t === 'math_number' || t === 'shadow_number') {
      return p.NUM !== undefined ? String(p.NUM) : (p.VALUE !== undefined ? renderParam('VALUE', p.VALUE, ctx, depth) : '0');
    }
    if (t === 'text') return '"' + String(p.TEXT !== undefined ? p.TEXT : (p.VALUE !== undefined ? p.VALUE : '')) + '"';
    if (t === 'shadow_text') return '文本(' + renderParam('VALUE', p.VALUE, ctx, depth) + ')';
    if (t === 'logic_boolean') return p.BOOL === 'TRUE' || p.BOOL === true ? '真' : '假';

    if (t === 'math_arithmetic' || t === 'logic_compare' || t === 'logic_operation') {
      return '(' + renderParam('A', p.A, ctx, depth) + ' ' + (OP_CN[p.OP] || p.OP || '?') + ' ' + renderParam('B', p.B, ctx, depth) + ')';
    }
    if (t === 'math_single') {
      var num = renderParam('NUM', p.NUM, ctx, depth);
      if (p.OP === 'ABS') return '|' + num + '|';
      if (p.OP === 'ROOT') return '√(' + num + ')';
      return (OP_CN[p.OP] || p.OP || '?') + '(' + num + ')';
    }
    if (t === 'logic_negate') return '不成立(' + renderParam('BOOL', p.BOOL, ctx, depth) + ')';
    if (t === 'random' || t === 'random_num') {
      return '随机[' + renderParam('a', p.a, ctx, depth) + '..' + renderParam('b', p.b, ctx, depth) + ']';
    }
    if (t === 'text_join') {
      var keys = [];
      for (var k in p) if (/^ADD\d+$/.test(k)) keys.push(k);
      keys.sort(function (x, y) { return (parseInt(x.slice(3), 10) || 0) - (parseInt(y.slice(3), 10) || 0); });
      if (!keys.length) return '""';
      return '合并(' + keys.map(function (kk) { return renderParam(kk, p[kk], ctx, depth); }).join(', ') + ')';
    }
    if (t === 'calculate') return '复合运算(' + renderParam('input', p.input !== undefined ? p.input : p.VALUE, ctx, depth) + ')';
    if (t === 'get_current_costume') return '当前造型[' + ctx.styleName(p.style_id) + ']';
    if (t === 'procedures_2_callnoreturn' || t === 'procedures_2_callreturn' || t === 'procedures_call') {
      var name = node.procedure_name || p.PROCEDURE || p.procedure_name || '?';
      return '调用 ' + name + '()';
    }

    if (CN[t]) return renderTemplate(CN[t], node, ctx, depth);

    // 兜底：type(k=v, ...)，子积木递归展开
    var cp = compactParams(node, ctx);
    return t + (cp ? '(' + cp + ')' : '()');
  }

  function hatLabel(node, ctx) {
    if (!isBlock(node)) return '主脚本';
    var p = node.params || {};
    switch (node.type) {
      case 'start_on_click': return '当开始被点击';
      case 'start_on_click_2': return '当开始被点击';
      case 'sprite_on_tap': return '当角色被点击';
      case 'start_as_a_mirror': return '当作为克隆启动时';
      case 'on_swipe': return '当滑动屏幕';
      case 'on_key':
      case 'on_keydown': return '当按下按键[' + renderParam('key', p.key, ctx, 0) + ']';
      case 'start_on_msg':
      case 'self_listen': {
        var m = p.message !== undefined ? renderParam('msg', p.message, ctx, 0) : (p.MESSAGE !== undefined ? String(p.MESSAGE) : '?');
        return '当收到广播[' + String(m).replace(/^"|"$/g, '') + ']';
      }
      case 'start_on_tag': return '当处于标签[' + (p.tag || '?') + ']';
      case 'on_running_group_activated': return '当切换到当前屏幕';
      default: return node.type;
    }
  }

  // 积木节点里真正是「子积木」的参数（按顺序，INDEX 优先）
  function blockParams(node) {
    var out = [];
    var p = (node && node.params) || {};
    for (var k in p) if (isBlock(p[k])) out.push([k, p[k]]);
    out.sort(function (a, b) {
      var score = function (k) {
        if (k === 'INDEX' || k === 'NUM' || k === 'NUMBER') return 0;
        if (k === 'VALUE') return 2;
        if (k === 'VAR') return 3;
        return 1;
      };
      return score(a[0]) - score(b[0]);
    });
    return out;
  }

  function treeHtml(node, ctx, label, depth, budget) {
    budget = budget || { n: 0 };
    if (!isBlock(node)) {
      return '<div class="tline"><span class="tkey">' + esc(label || '') + '</span> <span class="texpr">' + esc(String(node)) + '</span></div>';
    }
    budget.n++;
    var txt = renderBlock(node, ctx, 0);
    var html = '<div class="tnode">' +
      '<div class="tline">' +
        (label ? '<span class="tkey">' + esc(label) + '</span>' : '') +
        '<span class="texpr">' + esc(txt) + '</span>' +
        '<span class="ttype">' + esc(node.type) + '</span>' +
      '</div>';
    var kids = blockParams(node);
    if (kids.length && depth < 8 && budget.n < 80) {
      html += '<div class="tchildren">';
      for (var i = 0; i < kids.length; i++) {
        html += treeHtml(kids[i][1], ctx, kids[i][0], depth + 1, budget);
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  // ============================================================ 错误描述
  function parseRaw(raw) {
    var err = (raw && raw.error) || {};
    var anno = err.annotation || {};
    var ca = anno.client_annotation || {};
    var stack = (Array.isArray(anno.stack) && anno.stack.length ? anno.stack : (raw && raw.error_stack) || []);
    if (!Array.isArray(stack)) stack = [];
    return {
      err: err,
      anno: anno,
      clientId: ca.id || anno.error_id || err.client_id || '',
      messages: ca.messages || {},
      blockId: anno.block_id || (stack.length ? stack[stack.length - 1].block_id : '') || '',
      blockType: anno.block_type || '',
      entityId: anno.entity_id || anno.source_entity_id || (stack.length ? stack[stack.length - 1].source_entity_id : '') || '',
      stack: stack,
      raw: raw,
    };
  }

  function describeError(parsed, failText) {
    var id = parsed.clientId;
    var msgs = parsed.messages || {};
    if (id === 'lists_get_value_bad_index' || id === 'invaild_list_index') {
      var title = '列表项越界（列表指针溢出）';
      var hasIdx = msgs.index !== undefined && msgs.index !== null;
      var idxVal = hasIdx ? String(msgs.index) : '?';
      var detail;
      if (id === 'invaild_list_index') {
        detail = '列表项数不是有效数字' + (hasIdx ? '（' + idxVal + '）' : '') + '。';
      } else if (failText) {
        detail = '执行「' + failText + '」时越界：列表项数从 1 开始计数，当前项数是 ' + idxVal + '，列表里不存在这一项。';
      } else {
        detail = '读取列表第 ' + idxVal + ' 项时越界：列表项数从 1 开始计数，0 或超过列表长度的项数都不存在。';
      }
      return { title: title, detail: detail };
    }
    var title = id || '运行时错误';
    var parts = [];
    for (var k in msgs) {
      var v = msgs[k];
      parts.push(k + ' = ' + (v && typeof v === 'object' ? JSON.stringify(v) : String(v)));
    }
    return {
      title: title,
      detail: parts.length ? '错误信息：' + parts.join('；') : '作品运行时抛出了未处理的错误。',
    };
  }

  function frameLabel(ctx, entry, idxMap, frame) {
    if (frame && frame.proc_id) return { kind: '函数', name: String(frame.proc_id) };
    var rn = frame && frame.source_map_rbid;
    var root = null;
    if (entry && entry.compiled_block_map && rn && entry.compiled_block_map[rn]) root = entry.compiled_block_map[rn];
    if (!root && rn && idxMap && idxMap[rn]) root = idxMap[rn];
    return { kind: '脚本', name: root ? hatLabel(root, ctx) : '主脚本' };
  }

  // ============================================================ 弹窗 DOM
  var ui = { host: null, root: null, subEl: null, bodyEl: null, btn: null, seq: 0, visible: false, busy: false };

  var CSS = [
    ':host{all:initial}',
    '.ov{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(4,7,12,.66);backdrop-filter:blur(2px);font:13px/1.55 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e6edf6}',
    '.card{width:min(780px,100%);max-height:calc(100vh - 40px);display:flex;flex-direction:column;background:#12161f;border:1px solid #2b3648;border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.6);overflow:hidden}',
    '.head{display:flex;gap:12px;align-items:flex-start;padding:16px 18px 12px;border-bottom:1px solid #232c3c;background:linear-gradient(180deg,#1a2130,#141a25)}',
    '.ic{flex:0 0 32px;width:32px;height:32px;border-radius:50%;background:rgba(255,93,93,.16);border:1px solid rgba(255,93,93,.5);color:#ff7777;font:700 20px/30px Georgia,serif;text-align:center;margin-top:1px}',
    '.ht{flex:1;min-width:0}',
    '.title{font-size:16px;font-weight:700;letter-spacing:.02em;color:#f3f7fc}',
    '.sub{margin-top:2px;font-size:13px;color:#ffb089;font-weight:600;word-break:break-word}',
    '.body{padding:12px 18px 2px;overflow:auto;flex:1;min-height:0}',
    '.sec{margin-bottom:10px}',
    '.sec-h{font-size:11px;font-weight:700;letter-spacing:.08em;color:#7f90a8;margin-bottom:6px;text-transform:uppercase}',
    '.callout{background:rgba(255,138,76,.08);border-left:3px solid #ff8a4c;border-radius:0 8px 8px 0;padding:9px 12px;color:#f0f5fb;word-break:break-word}',
    '.callout .desc{color:#d3ddea}',
    '.pathbox{background:#0d1118;border:1px solid #232c3c;border-radius:8px;padding:8px 12px 9px}',
    '.row{display:flex;gap:8px;align-items:baseline;padding:2px 0;position:relative}',
    '.row.fail{color:#ffd7c4}',
    '.kind{flex:0 0 34px;font-size:11px;color:#8fa1ba;background:#182132;border:1px solid #263247;border-radius:4px;text-align:center;line-height:18px;padding:0 4px}',
    '.row.fail .kind{color:#ffb089;border-color:#5a3826;background:#2a1b12}',
    '.val{font-family:ui-monospace,"Cascadia Code",Consolas,monospace;font-size:12.5px;word-break:break-word;color:#e8eef7}',
    '.row.fail .val{color:#ffc9ad;font-weight:600}',
    '.crumb{margin-top:7px;padding-top:7px;border-top:1px dashed #232c3c;font-size:12px;color:#9db0c9;word-break:break-word;line-height:1.6}',
    '.crumbs{color:#c8d6e8}',
    '.arrow{color:#5d6f88;margin:0 5px}',
    '.blockline{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#0d1118;border:1px solid #232c3c;border-radius:8px;padding:9px 12px}',
    '.blockline .expr{font-family:ui-monospace,"Cascadia Code",Consolas,monospace;font-size:13px;color:#ffc9ad;font-weight:600;word-break:break-word}',
    '.badge{font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:#8fa1ba;background:#182132;border:1px solid #263247;border-radius:4px;padding:1px 6px}',
    '.tree-h{font-size:12px;color:#9db0c9;margin:8px 0 4px}',
    '.tree{background:#0d1118;border:1px solid #232c3c;border-radius:8px;padding:8px 10px;overflow-x:auto}',
    '.tnode{padding-left:0}',
    '.tchildren{margin-left:11px;padding-left:11px;border-left:1px dashed #2a3648}',
    '.tline{padding:2px 0;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;font-family:ui-monospace,"Cascadia Code",Consolas,monospace;font-size:12px}',
    '.tkey{color:#7f90a8;font-size:11px}',
    '.texpr{color:#dfe8f4}',
    '.ttype{font-size:10px;color:#6f819a;border:1px solid #243044;border-radius:3px;padding:0 4px}',
    '.note{font-size:12px;color:#8fa1ba;padding:5px 0}',
    '.meta{margin-top:2px;font-size:11px;color:#66778e;word-break:break-all;font-family:ui-monospace,Consolas,monospace}',
    '.foot{display:flex;align-items:center;gap:12px;padding:11px 18px;border-top:1px solid #232c3c;background:#10141c}',
    '.hint{flex:1;min-width:0;font-size:12px;color:#8fa1ba}',
    '.btn{flex:0 0 auto;appearance:none;border:0;border-radius:8px;padding:9px 22px;font:600 13px/1 system-ui,"Microsoft YaHei",sans-serif;color:#1a0d05;background:linear-gradient(180deg,#ffa15f,#ff7a3d);cursor:pointer;box-shadow:0 4px 14px rgba(255,122,61,.28)}',
    '.btn:hover{filter:brightness(1.08)}',
    '.btn:active{filter:brightness(.95)}',
    '.btn:disabled{opacity:.6;cursor:default;filter:none}',
    '.spin{display:inline-block;width:12px;height:12px;margin-right:6px;border-radius:50%;border:2px solid rgba(200,214,232,.25);border-top-color:#ff8a4c;vertical-align:-2px;animation:k4p-ei-rot .8s linear infinite}',
    '@keyframes k4p-ei-rot{to{transform:rotate(360deg)}}',
  ].join('\n');

  // 独立窗口：占满整个窗口，不画半透明遮罩/圆角卡片
  if (STANDALONE) {
    CSS += '\n' + [
      '.ov{background:#0d1118;backdrop-filter:none;padding:0}',
      '.card{width:100%;max-width:none;max-height:none;height:100%;border:0;border-radius:0;box-shadow:none}',
      '.body{padding:14px 22px 4px}',
      '.foot{padding:12px 22px}',
    ].join('\n');
  }

  function ensureUI() {
    if (ui.host) return;
    var host = document.createElement('div');
    host.id = 'k4p-err-host';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:none;';
    document.body.appendChild(host);
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    root.innerHTML =
      '<style>' + CSS + '</style>' +
      '<div class="ov" role="dialog" aria-modal="true">' +
        '<div class="card">' +
          '<div class="head">' +
            '<div class="ic">!</div>' +
            '<div class="ht">' +
              '<div class="title">作品运行出错了</div>' +
              '<div class="sub" id="k4p-ei-sub">运行时错误</div>' +
            '</div>' +
          '</div>' +
          '<div class="body" id="k4p-ei-body"></div>' +
          '<div class="foot">' +
            '<div class="hint">画面已停在报错那一刻；只有点「重新开始」才会重置作品。</div>' +
            '<button type="button" class="btn" id="k4p-ei-btn">重新开始</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    ui.host = host;
    ui.root = root;
    ui.subEl = root.getElementById ? root.getElementById('k4p-ei-sub') : root.querySelector('#k4p-ei-sub');
    ui.bodyEl = root.getElementById ? root.getElementById('k4p-ei-body') : root.querySelector('#k4p-ei-body');
    ui.btn = root.getElementById ? root.getElementById('k4p-ei-btn') : root.querySelector('#k4p-ei-btn');
    ui.btn.addEventListener('click', onRestartClick);
    // 弹窗内的点击/按键不要传给下面的播放器
    ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'wheel'].forEach(function (ev) {
      root.querySelector('.ov').addEventListener(ev, function (e) { e.stopPropagation(); }, false);
    });
  }

  function onRestartClick() {
    if (ui.busy) return;
    ui.busy = true;
    ui.btn.disabled = true;
    ui.btn.textContent = '正在重新开始…';
    if (STANDALONE) {
      // 独立窗口：重启在播放器页面里执行，由主进程负责刷新内容或关闭本窗口
      var resetBtn = function (msg) {
        ui.busy = false;
        if (ui.btn) { ui.btn.disabled = false; ui.btn.textContent = '重新开始'; }
        if (msg) console.warn('[k4p:err] 重新开始失败:', msg);
      };
      try {
        Promise.resolve(window.k4pErrView.restart()).then(function (r) {
          if (r && r.ok === false) resetBtn(r.message || 'restart failed');
          // 成功时保持禁用：再次报错会被主进程刷新（show 会复位按钮），成功则主进程关闭窗口
        }).catch(function (e) {
          resetBtn((e && e.message) || e);
        });
      } catch (e) {
        resetBtn((e && e.message) || e);
      }
      return;
    }
    hide();
    var done = function () {
      ui.busy = false;
      ui.btn.disabled = false;
      ui.btn.textContent = '重新开始';
    };
    try {
      if (typeof window.__k4pErrRestart === 'function') {
        window.__k4pErrRestart();
      } else {
        location.reload();
      }
    } catch (e) {
      console.error('[k4p:err] 重新开始失败', e);
    }
    setTimeout(done, 500);
  }

  function show(raw) {
    ensureUI();
    var parsed = parseRaw(raw);
    var seq = ++ui.seq;
    ui.visible = true;
    ui.busy = false;
    ui.host.style.display = 'block';
    if (ui.btn) { ui.btn.disabled = false; ui.btn.textContent = '重新开始'; }

    // 第一帧：先显示已知信息（不等待作品 JSON）
    var quick = describeError(parsed, '');
    ui.subEl.textContent = quick.title;
    var skeletonPath = [];
    var ent = parsed.entityId ? String(parsed.entityId).slice(0, 8) : '?';
    skeletonPath.push({ kind: '角色', name: ent + '…' });
    var seenFrames = parsed.stack || [];
    for (var i = 0; i < seenFrames.length; i++) {
      var fr = seenFrames[i];
      if (fr && fr.proc_id) skeletonPath.push({ kind: '函数', name: String(fr.proc_id) });
    }
    if (parsed.blockType) skeletonPath.push({ kind: '积木', name: parsed.blockType, fail: true });
    ui.bodyEl.innerHTML =
      '<div class="sec"><div class="sec-h">错误信息</div>' +
        '<div class="callout"><div class="desc">' + esc(quick.detail) + '</div></div></div>' +
      '<div class="sec"><div class="sec-h">报错位置</div>' +
        '<div class="pathbox">' + renderRows(skeletonPath) + '</div></div>' +
      '<div class="note"><span class="spin"></span>正在读取作品积木结构，定位出错的那一项…</div>';

    loadProject().then(function (project) {
      if (seq !== ui.seq || !ui.visible) return;
      renderRich(parsed, project);
    }).catch(function (e) {
      if (seq !== ui.seq || !ui.visible) return;
      ui.bodyEl.innerHTML +=
        '<div class="note">未能读取作品积木结构：' + esc(e && e.message || e) + '（仍可点「重新开始」）</div>' +
        '<div class="meta">错误代码：' + esc(parsed.clientId || '(无)') +
        ' · 积木：' + esc(parsed.blockType || '?') + ' #' + esc(parsed.blockId || '?') +
        ' · 角色/场景：' + esc(parsed.entityId || '?') + '</div>';
    });
  }

  function renderRows(rows) {
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      html += '<div class="row' + (r.fail ? ' fail' : '') + '">' +
        '<span class="kind">' + esc(r.kind) + '</span>' +
        '<span class="val">' + esc(r.name) + '</span>' +
      '</div>';
    }
    return html;
  }

  function renderRich(parsed, project) {
    var ctx = makeCtx(project);
    var entry = findEntry(project, parsed.entityId);
    var idx = Object.create(null);
    if (entry) {
      if (!entry.__k4pIdx) {
        try { Object.defineProperty(entry, '__k4pIdx', { value: buildEntityIndex(entry), enumerable: false }); } catch (_) {}
      }
      idx = entry.__k4pIdx || (entry.__k4pIdx = buildEntityIndex(entry));
    }
    var node = parsed.blockId && idx[parsed.blockId];
    if (!node && parsed.blockId) {
      var found = findBlockAnywhere(project, parsed.blockId);
      if (found) { node = found.node; if (!entry) { entry = found.entry; idx = entry.__k4pIdx || idx; } }
    }
    var failText = node ? renderBlock(node, ctx, 0) : '';

    var entInfo = (entry && ctx.entity(entry.id)) || ctx.entity(parsed.entityId);
    var rows = [];
    if (parsed.entityId) {
      rows.push({ kind: entInfo ? entInfo.kind : '角色', name: entInfo ? entInfo.name : String(parsed.entityId).slice(0, 8) });
    }
    var stack = parsed.stack || [];
    var lastFrame = stack.length ? stack[stack.length - 1] : null;
    // 调用栈最后一帧就是出错函数/脚本自身，前面帧是外层调用者（含嵌套函数）
    for (var i = 0; i < stack.length; i++) {
      var fl = frameLabel(ctx, entry, idx, stack[i]);
      rows.push({ kind: fl.kind, name: fl.name });
    }
    if (!stack.length) {
      rows.push({ kind: '脚本', name: '主脚本' });
    }
    rows.push({ kind: '积木', name: node ? failText : (parsed.blockType || '未知积木'), fail: true });

    var dist = describeError(parsed, failText);
    ui.subEl.textContent = dist.title;

    var crumbParts = rows.map(function (r) {
      return r.kind === '角色' || r.kind === '场景' ? r.name : r.kind + ' ' + r.name;
    });
    var crumbHtml = crumbParts.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('<span class="arrow">→</span>');

    var html = '';
    html += '<div class="sec"><div class="sec-h">错误信息</div>' +
      '<div class="callout"><div class="desc">' + esc(dist.detail) + '</div></div></div>';

    html += '<div class="sec"><div class="sec-h">报错位置（角色 → 脚本/函数 → 积木）</div>' +
      '<div class="pathbox">' + renderRows(rows) +
      '<div class="crumb"><span class="crumbs">' + crumbHtml + '</span></div>' +
      '</div></div>';

    html += '<div class="sec"><div class="sec-h">出错积木</div><div class="blockline">' +
      '<span class="expr">' + esc(node ? failText : (parsed.blockType || '未知积木')) + '</span>' +
      '<span class="badge">' + esc((node && node.type) || parsed.blockType || '?') + '</span>' +
      '</div>';

    if (node) {
      var bp = blockParams(node);
      if (bp.length) {
        for (var k = 0; k < bp.length; k++) {
          var key = bp[k][0];
          var child = bp[k][1];
          var heading;
          if (key === 'INDEX' || key === 'NUM' || key === 'NUMBER') heading = '项数输入（' + key + '）的积木结构';
          else if (key === 'VALUE') heading = '值输入（VALUE）的积木结构';
          else if (key === 'VAR' || key === 'TARGET') heading = '列表/变量输入（' + key + '）的积木结构';
          else heading = '输入 ' + key + ' 的积木结构';
          html += '<div class="tree-h">' + esc(heading) + '</div>' +
            '<div class="tree">' + treeHtml(child, ctx, key, 0, { n: 0 }) + '</div>';
        }
      } else {
        var cp = compactParams(node, ctx);
        html += '<div class="note">该积木的参数都是固定值' + (cp ? '：' + esc(cp) : '') + '</div>';
      }
      // 列表读取错误：额外指出运行时的项数
      if (parsed.clientId === 'lists_get_value_bad_index' && parsed.messages && parsed.messages.index !== undefined) {
        html += '<div class="tree-h">运行时实际项数：<span class="badge">' + esc(String(parsed.messages.index)) + '</span></div>';
      }
    } else {
      html += '<div class="note">作品积木树里没有找到这个积木（可能来自旧版编译产物）' +
        (parsed.blockId ? '，积木 ID：' + esc(parsed.blockId) : '') + '</div>';
    }
    html += '</div>';

    html += '<div class="meta">错误代码：' + esc(parsed.clientId || '(无)') +
      (parsed.blockId ? ' · 积木 ID：' + esc(parsed.blockId) : '') +
      (parsed.entityId ? ' · 实体 ID：' + esc(parsed.entityId) : '') +
      '</div>';

    ui.bodyEl.innerHTML = html;
  }

  function hide() {
    ui.visible = false;
    if (ui.host) ui.host.style.display = 'none';
  }

  // 供打包/调试用
  window.__k4pShowRuntimeError = function (raw) {
    try { show(raw); } catch (e) { console.error('[k4p:err] 弹窗渲染失败', e); }
  };
  window.__k4pErrUI = { show: show, hide: hide };

  // 独立错误窗口（errview.html）：错误数据来自主进程，窗口内容随主进程更新
  if (STANDALONE) {
    var onPayload = function (payload) {
      if (!payload) return;
      if (payload.projectUrl) projectUrlOverride = String(payload.projectUrl);
      if (payload.raw) {
        try { show(payload.raw); } catch (e) { console.error('[k4p:err] 弹窗渲染失败', e); }
      }
    };
    try {
      if (typeof window.k4pErrView.onUpdate === 'function') window.k4pErrView.onUpdate(onPayload);
      window.k4pErrView.init().then(onPayload).catch(function (e) {
        console.error('[k4p:err] 读取错误数据失败', e);
      });
    } catch (e) {
      console.error('[k4p:err] 错误窗口初始化失败', e);
    }
  }
})();
