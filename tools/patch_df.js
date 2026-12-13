'use strict';
/**
 * 常用积木（域函数）实现优化
 *
 * 只改「域函数体内的实现形态」，不改任何语义分支。四项都做过逐项对拍
 * （_tmp/df_equiv2.js，约 30 万组随机/边界输入，含异常路径）：
 *   - `splice(r,1,v)` 替换单个元素 → 合法下标内直接赋值（越界仍走原 splice）
 *   - `f(a,b,OP)` 的整数加/减/乘 → 原生四则（整数结果无浮点长尾，不必过 1e12 收敛；
 *     非整数 / 除法 / 幂 / 非 number 操作数一律回落 f）
 *   - `"ADD"+o` 逐次拼属性名 → 前 4 个直取
 *
 * ⚠ 播放器运行时**注册的是 provider（移动端那套，3 参数）**，不是主 domain_function
 * 表（4 参数）。用 `list[i].length` 可以区分：len=3 的是真正生效的实现；
 * 实测 math_arithmetic / get_time / change_variable / lists_* 全部是 len=3。
 *
 * ⚠ 试过但**放弃**的改动：把 `m[t.OP](t)` / `p[t.OP](t)` 这类小表派发改成 switch。
 * 真实作品里同一调用点的 OP 是常量，V8 已把单态调用内联，改动后在页面内实测
 * logic_compare 反而 +23%。别再往这个方向做。
 *
 * 用法：
 *   node tools/patch_df.js apply
 *   node tools/patch_df.js restore
 *   node tools/patch_df.js status
 *
 * 与 patch_num / patch_rt 正交（锚点互不重叠）。
 */
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'src', 'player', 'build');

function findBundle() {
  const f = fs.readdirSync(BUILD).find((x) => /^player_v2\..*\.js$/.test(x));
  if (!f) throw new Error('找不到 player_v2.*.js');
  return path.join(BUILD, f);
}

const PATCHES = [
  // ---------- 主 domain_function 表（4 参数，len=4）----------
  {
    name: '[主表] text_join 免拼属性名',
    old: 'text_join:function(t,e,n,i){for(var r="",o=0;;){var a=t["ADD"+o];if(void 0===a)break;r+=""+a,o++}return r}',
    new:
      'text_join:function(t,e,n,i){var r="",a=t.ADD0;if(void 0===a)return r;r+=""+a;' +
      'a=t.ADD1;if(void 0===a)return r;r+=""+a;a=t.ADD2;if(void 0===a)return r;r+=""+a;' +
      'a=t.ADD3;if(void 0===a)return r;r+=""+a;' +
      'for(var o=4;;o++){a=t["ADD"+o];if(void 0===a)break;r+=""+a}return r}',
    tag: 'a=t.ADD3;if(void 0===a)return r',
  },

  // ---------- provider（3 参数，len=3，运行时真正注册的）----------
  // 【注意】官方的 f(A,B,OP) 不是简单加减乘：里面有 __k4native 分支、|w|<8000 时
  // Math.round(w*1e12)/1e12 的小数归一、int32 结果判定，最后才落到 Decimal。
  // 下面两个「整数快路径」只复刻了「int32 原地返回」这一层。
  // 2026-12-13 曾据此怀疑它们导致 florr 的列表越界，但单调采样不可靠：
  // 纯净运行时同样会以相同方式失败（florr 的失败是概率性的），故保留、不算元凶。
  {
    name: '[provider] math_arithmetic 整数快路径',
    old: 'math_arithmetic:function(t,e,n){return f(t.A,t.B,t.OP)}',
    new:
      'math_arithmetic:function(t,e,n){var a=t.A,b=t.B;' +
      'if(a===(a|0)&&b===(b|0)){switch(t.OP){' +
      'case"ADD":return a+b;case"MINUS":return a-b;case"MULTIPLY":return a*b}}' +
      'return f(a,b,t.OP)}',
    tag: 'case"MULTIPLY":return a*b}}return f(a,b,t.OP)',
  },
  {
    name: '[provider] lists_replace 下标快路径',
    old:
      'lists_replace:function(t,e,n){o(t.VAR);var a=t.INDEX;if(void 0===a||!i.isNaN(a)&&i.isNumber(a)&&0!==a){a=a>0?a-1:a;var s=t.VAR;"last"===t.TYPE&&(a=s.length-1),s.splice(a,1,t.VALUE),r(n,s)}}',
    new:
      'lists_replace:function(t,e,n){o(t.VAR);var a=t.INDEX;' +
      'if(void 0===a||!i.isNaN(a)&&i.isNumber(a)&&0!==a){a=a>0?a-1:a;var s=t.VAR;' +
      '"last"===t.TYPE&&(a=s.length-1);' +
      // 必须和 splice 完全等价：只有「非负整数下标」才能走 s[a]=V。
      // 官方是 s.splice(a,1,V)，下标为小数时 splice 会截断成整数、null 会当 0；
      // 而 s[a]=V 在小数下标下只是加了个属性、列表根本没变（florr 的删除链就是这样炸的）。
      'a===(a|0)&&a>=0&&a<s.length?s[a]=t.VALUE:s.splice(a,1,t.VALUE);r(n,s)}}',
    tag: 'a===(a|0)&&a>=0&&a<s.length?s[a]=t.VALUE:s.splice(a,1,t.VALUE)',
  },
  {
    name: '[provider] change_variable 整数快路径',
    old:
      'change_variable:function(t,n,i){var r=t.valname,o=t.method||"increase",a=t.n,s=e.get_variable(r,n,i);"object"!=typeof s&&e.set_variable(r,f(s,a,"increase"===o?"ADD":"MINUS"),n,i)}',
    new:
      'change_variable:function(t,n,i){var r=t.valname,o="increase"===(t.method||"increase"),a=t.n,s=e.get_variable(r,n,i);' +
      'if("object"!=typeof s){' +
      '"number"==typeof s&&"number"==typeof a&&s===(s|0)&&a===(a|0)' +
      '?e.set_variable(r,o?s+a:s-a,n,i)' +
      ':e.set_variable(r,f(s,a,o?"ADD":"MINUS"),n,i)}}',
    tag: '?e.set_variable(r,o?s+a:s-a,n,i)',
  },
];

function status() {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  return {
    file: path.basename(file),
    backup: fs.existsSync(file + '.df_orig'),
    rows: PATCHES.map((p) => ({ name: p.name, applied: src.includes(p.tag) })),
  };
}

function apply() {
  const file = findBundle();
  if (!fs.existsSync(file + '.df_orig')) fs.copyFileSync(file, file + '.df_orig');
  let src = fs.readFileSync(file, 'utf8');
  const done = [];
  const skipped = [];
  // K4P_ONLY=名字1|名字2：只应用这些补丁（二分定位用）；K4P_SKIP=...：跳过这些
  const only = (process.env.K4P_ONLY || '').split('|').filter(Boolean);
  const skip = (process.env.K4P_SKIP || '').split('|').filter(Boolean);
  for (const p of PATCHES) {
    if (p.enabled === false) continue;
    if (only.length && !only.some((k) => p.name.includes(k))) continue;
    if (skip.some((k) => p.name.includes(k))) continue;
    if (src.includes(p.tag)) { skipped.push(p.name); continue; }
    const n = src.split(p.old).length - 1;
    if (n !== 1) throw new Error(`锚点不唯一：${p.name}（命中 ${n} 次）`);
    src = src.replace(p.old, p.new);
    done.push(p.name);
  }
  fs.writeFileSync(file, src, 'utf8');
  return { done, skipped, size: src.length };
}

function restore() {
  const file = findBundle();
  if (!fs.existsSync(file + '.df_orig')) throw new Error('没有 .df_orig 备份，无需还原');
  fs.copyFileSync(file + '.df_orig', file);
  return { restored: true, size: fs.statSync(file).size };
}

const cmd = process.argv[2] || 'status';
try {
  if (cmd === 'apply') {
    const r = apply();
    console.log('已应用:', r.done.length ? r.done.join('、') : '（无）');
    if (r.skipped.length) console.log('已存在跳过:', r.skipped.join('、'));
    console.log('文件大小:', (r.size / 1048576).toFixed(2), 'MB');
  } else if (cmd === 'restore') {
    console.log('已还原', JSON.stringify(restore()));
  } else {
    const st = status();
    console.log('文件:', st.file, '| 备份:', st.backup ? '有' : '无');
    for (const r of st.rows) console.log(' ', r.applied ? '✓' : '✗', r.name);
  }
} catch (e) {
  console.error('失败:', e.message);
  process.exit(1);
}
