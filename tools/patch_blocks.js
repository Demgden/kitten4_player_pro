'use strict';
/**
 * 常用积木（域函数）逻辑补丁
 *
 * 目标：修正播放器里几个常用积木的实现缺陷 / 无谓开销，全部打在
 * `src/player/build/player_v2.*.js` 的 get_domain_functions 域函数表上
 * （运行时实际使用的是带 util 参数的那一套，已用 registry 探测确认）。
 *
 * 安全项（默认应用，行为等价或从「崩溃」变「可用」）：
 *   1. EQ/NEQ   lodash isEqual 深比较前加原始值快路径（同引用 / NaN / 两原始值）
 *   2. AND/OR   结果归一为严格布尔（原来返回操作数本身，`0 与 真` 得 0 而非 false）
 *   3. text_indexOf   VALUE/FIND 补 String()（原来数字变量直接抛 TypeError）
 *   4. text_length    补 null 保护 + 保留数组按元素数计长的原语义
 *   5. text_select    string 参数补 String()（原来 null 抛错）
 *   6. lists_is_exist VALUE 补 String()（原来 null 抛错）
 *
 * 语义项（`--sem` 才应用，会改变与官方播放器的行为差异，慎用）：
 *   7. math_modulo   负数取模改为数学取模（-7 mod 3 = 2，而非 JS 的 -1）
 *   8. ADD / change_variable  改为 toNumber 后相加（Scratch 语义；
 *      官方这里用原生 `+`，字符串变量会变成拼接）
 *
 * 用法：
 *   node tools/patch_blocks.js apply [--sem]
 *   node tools/patch_blocks.js restore
 *   node tools/patch_blocks.js status
 *
 * 注意：本工具作用于「已打过 patch_num + patch_rt」的文件，.blk_orig 保存的就是
 * 那个状态。restore 会连同数值/运行时补丁一起回到打 blk 之前的状态，之后需要
 * 重跑 patch_num.js apply / patch_rt.js apply。
 */
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'src', 'player', 'build');

function findBundle() {
  const f = fs.readdirSync(BUILD).find((x) => /^player_v2\..*\.js$/.test(x) && !/\.(orig|bak|orig)$/.test(x));
  if (!f) throw new Error('找不到 player_v2.*.js');
  return path.join(BUILD, f);
}

// ---------- 安全项 ----------
const SAFE = [
  {
    name: 'EQ/NEQ 原始值快路径',
    tag: '"object"==typeof a||"object"==typeof b)&&o(a,b)',
    old: 'EQ:function(t){return o(t.A,t.B)},NEQ:function(t){return!o(t.A,t.B)},',
    new:
      'EQ:function(t){var a=t.A,b=t.B;return a===b||(a!==a&&b!==b)||("object"==typeof a||"object"==typeof b)&&o(a,b)},' +
      'NEQ:function(t){var a=t.A,b=t.B;return!(a===b||(a!==a&&b!==b)||("object"==typeof a||"object"==typeof b)&&o(a,b))},',
  },
  {
    name: 'AND/OR 归一布尔',
    tag: 'AND:function(t){return!!t.A&&!!t.B}',
    old: 'AND:function(t){return t.A&&t.B},OR:function(t){return t.A||t.B}',
    new: 'AND:function(t){return!!t.A&&!!t.B},OR:function(t){return!!t.A||!!t.B}',
  },
  {
    name: 'text_indexOf 转字符串',
    tag: 'text_indexOf:function(t,e,n,i){var v=""+t.VALUE',
    old:
      'text_indexOf:function(t,e,n,i){return"FIRST"===t.END?t.VALUE.indexOf(t.FIND)+1:' +
      '"LAST"===t.END?t.VALUE.lastIndexOf(t.FIND)+1:void 0}',
    new:
      'text_indexOf:function(t,e,n,i){var v=""+t.VALUE,f=""+t.FIND;return"FIRST"===t.END?v.indexOf(f)+1:' +
      '"LAST"===t.END?v.lastIndexOf(f)+1:void 0}',
  },
  {
    name: 'text_length null/数组安全',
    tag: 'text_length:function(t,e,n,i){var v=t.VALUE',
    old: 'text_length:function(t,e,n,i){return isNaN(t.VALUE)?t.VALUE.length:t.VALUE.toString().length}',
    new: 'text_length:function(t,e,n,i){var v=t.VALUE;return null==v?0:Array.isArray(v)?v.length:(""+v).length}',
  },
  {
    name: 'text_select 转字符串',
    tag: 'text_select:function(t,e,n,i){var r=""+t.string',
    old: 'text_select:function(t,e,n,i){var r=isNaN(t.string)?t.string:t.string.toString(),',
    new: 'text_select:function(t,e,n,i){var r=""+t.string,',
  },
  {
    name: 'lists_is_exist 转字符串',
    tag: 'var nv=t.VALUE,r=""+nv,o=t.VAR',
    old: 'lists_is_exist:function(t,e,n,i){var r=t.VALUE.toString(),o=t.VAR;return s(o,function(e){return e==t.VALUE||e==r})}',
    new: 'lists_is_exist:function(t,e,n,i){var nv=t.VALUE,r=""+nv,o=t.VAR;return s(o,function(e){return e==nv||e==r})}',
  },
];

// ---------- 语义项（--sem） ----------
const SEM = [
  {
    name: 'math_modulo 数学取模',
    tag: 'math_modulo:function(t,e,n,i){var a=t.DIVIDEND,b=t.DIVISOR,r=a%b;',
    old: 'math_modulo:function(t,e,n,i){return t.DIVIDEND%t.DIVISOR}',
    new:
      'math_modulo:function(t,e,n,i){var a=t.DIVIDEND,b=t.DIVISOR,r=a%b;' +
      'return r!==0&&(r<0)!==(b<0)?r+b:r}',
  },
  {
    name: 'ADD 转数字后相加',
    tag: 'ADD:function(t){return+t.A+ +t.B}',
    old: 'ADD:function(t){return t.A+t.B}',
    new: 'ADD:function(t){return+t.A+ +t.B}',
  },
  {
    name: 'change_variable 转数字',
    tag: 'var r=t.valname,o=t.method||"increase",a=t.n,v=+i.runtime_manager.get_variable',
    old:
      'change_variable:function(t,e,n,i){var r=t.valname,o=t.method||"increase",a=t.n,' +
      's=i.runtime_manager.get_variable(r,e,n);"object"!=typeof s&&("increase"===o?' +
      'i.runtime_manager.set_variable(r,s+a,e,n):i.runtime_manager.set_variable(r,s-a,e,n))}',
    new:
      'change_variable:function(t,e,n,i){var r=t.valname,o=t.method||"increase",a=+t.n,' +
      'v=+i.runtime_manager.get_variable(r,e,n);"increase"===o?' +
      'i.runtime_manager.set_variable(r,v+a,e,n):i.runtime_manager.set_variable(r,v-a,e,n)}',
  },
];

function status() {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  return {
    file: path.basename(file),
    backup: fs.existsSync(file + '.blk_orig'),
    rows: SAFE.concat(SEM).map((p) => ({ name: p.name, applied: src.includes(p.tag) })),
  };
}

function apply(withSem) {
  const file = findBundle();
  if (!fs.existsSync(file + '.blk_orig')) fs.copyFileSync(file, file + '.blk_orig');
  let src = fs.readFileSync(file, 'utf8');
  const done = [];
  const skipped = [];
  for (const p of SAFE.concat(withSem ? SEM : [])) {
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
  if (!fs.existsSync(file + '.blk_orig')) throw new Error('没有 .blk_orig 备份，无需还原');
  fs.copyFileSync(file + '.blk_orig', file);
  return { restored: true, size: fs.statSync(file).size };
}

const cmd = process.argv[2] || 'status';
const withSem = process.argv.includes('--sem');
try {
  if (cmd === 'apply') {
    const r = apply(withSem);
    console.log('已应用:', r.done.length ? r.done.join('、') : '（无）');
    if (r.skipped.length) console.log('已存在跳过:', r.skipped.join('、'));
    if (!withSem) console.log('（语义项未应用，需要时加 --sem）');
    console.log('文件大小:', (r.size / 1048576).toFixed(2), 'MB');
  } else if (cmd === 'restore') {
    console.log('已还原', JSON.stringify(restore()));
    console.log('注意：数值 / 运行时补丁需重跑 patch_num.js apply、patch_rt.js apply');
  } else {
    const st = status();
    console.log('文件:', st.file, '| 备份:', st.backup ? '有' : '无');
    for (const r of st.rows) console.log(' ', r.applied ? '✓' : '✗', r.name);
  }
} catch (e) {
  console.error('失败:', e.message);
  process.exit(1);
}
