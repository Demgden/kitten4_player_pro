'use strict';
/**
 * 域函数补丁对拍（第二版：针对运行时真正注册的 provider 实现）
 * 从 .df_orig 取原实现、当前 bundle 取新实现，同一套桩 + 随机输入比较。
 */
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'src', 'player', 'build');
const file = path.join(BUILD, fs.readdirSync(BUILD).find((x) => /^player_v2\..*\.js$/.test(x)));
const NEW = fs.readFileSync(file, 'utf8');
const OLD = fs.readFileSync(file + '.df_orig', 'utf8');

function extractAny(src, name, argsPrefix) {
  // 找到第一个匹配 `name:function(<args>)` 的位置（可指定参数前缀区分 3/4 参数版）
  const re = new RegExp(name.replace(/[$]/g, '\\$') + ':function\\(' + (argsPrefix || '[^)]*') + '\\)', 'g');
  const m = re.exec(src);
  if (!m) throw new Error('找不到 ' + name + ' / ' + argsPrefix);
  const st = src.indexOf('{', m.index + name.length);
  let d = 0, end = -1;
  for (let k = st; k < src.length; k++) {
    const c = src[k];
    if (c === '{') d++;
    else if (c === '}') { d--; if (!d) { end = k; break } }
  }
  return src.slice(m.index, end + 1);
}

// ---------- 桩 ----------
const isNum = (x) => typeof x === 'number' && !isNaN(x);
const iStub = { isNaN: (x) => typeof x === 'number' && isNaN(x), isNumber: isNum, isNil: (x) => x == null };
const nativeOps = {
  ADD: (a, b) => a + b, MINUS: (a, b) => a - b, MULTIPLY: (a, b) => a * b,
  DIVIDE: (a, b) => a / b, POWER: (a, b) => Math.pow(a, b),
};
function fStub(t, e, n) {
  var w = 'ADD' === n ? t + e : 'MINUS' === n ? t - e : 'MULTIPLY' === n ? t * e : 'DIVIDE' === n ? t / e : Math.pow(t, e);
  if ('number' == typeof w && w === w && w !== 1 / 0 && w !== -1 / 0) {
    if (w > -8e3 && w < 8e3) { var rr = Math.round(w * 1e12) / 1e12; if (rr !== w) return rr }
    return w;
  }
  if ('number' == typeof w) return w;
  if ('DIVIDE' !== n && 'POWER' !== n && t === (t | 0) && e === (e | 0)) { var q = nativeOps[n](t, e); if (q === (q | 0)) return q }
  if ('DIVIDE' === n && t === (t | 0) && e === (e | 0) && 0 !== e && 0 === t % e) return t / e;
  return nativeOps[n](t, e);
}
let notify = 0;
function rStub() { notify++ }
function oStub(a) { if (!(a instanceof Array)) { const e = new Error('only_list_type_supported'); e.__k4df = 1; throw e } }
const heart = { create_domain_function_error: (x) => { const e = new Error('df_error:' + x.id); e.__k4df = 1; return e } };
const VARS = { v: 0 };
const eStub = {
  get_variable: (id) => (id in VARS ? VARS[id] : 0),
  set_variable: (id, v) => { VARS[id] = v },
  get_list_id: () => 'L1', is_entity_variable: () => false,
  lists_get: (id) => VARS[id],
};

function build(src, name, argsPrefix) {
  const frag = extractAny(src, name, argsPrefix);
  const factory = new Function('f', 'i', 'o', 'r', 'e', 't', 'heart',
    'return {' + frag + '};');
  // 注意：provider 里 `t` 是 heart 工厂对象（供 get_heart 用），这里给出足够桩
  const tStub = { get_heart: () => heart, get_scene_id_from_enitity_id: () => '' };
  return factory(fStub, iStub, oStub, rStub, eStub, tStub, heart)[name];
}

// ---------- 随机 ----------
let seed = 987654321;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)) }
function pick(a) { return a[ri(0, a.length - 1)] }
function num() {
  const r = ri(0, 9);
  if (r < 5) return ri(-1000, 1000);
  if (r < 8) return +(rnd() * 200 - 100).toFixed(ri(0, 4));
  if (r < 9) return pick([0, -0, 2147483647, -2147483648, 2147483648, 1e15]);
  return pick([NaN, Infinity, -Infinity]);
}
function anyVal() {
  const r = ri(0, 9);
  if (r < 5) return num();
  if (r < 7) return String(num());
  if (r < 8) return pick(['', 'a', '12', 'x y']);
  if (r < 9) return pick([true, false, null, undefined]);
  return [1, 2, 3];
}

function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    if (a === 0 && b === 0) return true;
    return a === b;
  }
  return a === b;
}
let fails = 0;
function cmp(label, o, n) {
  if (!same(o, n)) { fails++; if (fails <= 15) console.log('  差异', label, 'old=', JSON.stringify(o), 'new=', JSON.stringify(n)); }
}

// ---------- 1. math_arithmetic（provider，3 参数）----------
const O = {}, N = {};
O.math_arithmetic = build(OLD, 'math_arithmetic', 't,e,n');
N.math_arithmetic = build(NEW, 'math_arithmetic', 't,e,n');
for (let k = 0; k < 60000; k++) {
  const p = { A: num(), B: num(), OP: pick(['ADD', 'MINUS', 'MULTIPLY', 'DIVIDE', 'POWER']) };
  let o, n;
  try { o = O.math_arithmetic(p, 'e', 'i') } catch (e) { o = 'ERR:' + e.message }
  try { n = N.math_arithmetic(p, 'e', 'i') } catch (e) { n = 'ERR:' + e.message }
  cmp('math_arithmetic ' + JSON.stringify(p), o, n);
}
// 混合类型（字符串参与）
for (let k = 0; k < 20000; k++) {
  const p = { A: anyVal(), B: num(), OP: pick(['ADD', 'MINUS', 'MULTIPLY']) };
  let o, n;
  try { o = O.math_arithmetic(p, 'e', 'i') } catch (e) { o = 'ERR:' + e.message }
  try { n = N.math_arithmetic(p, 'e', 'i') } catch (e) { n = 'ERR:' + e.message }
  cmp('math_arith mixed ' + JSON.stringify(p), o, n);
}

// ---------- 2. lists_replace（provider）----------
O.lists_replace = build(OLD, 'lists_replace', 't,e,n');
N.lists_replace = build(NEW, 'lists_replace', 't,e,n');
for (let k = 0; k < 30000; k++) {
  const len = ri(0, 6);
  const base = []; for (let i = 0; i < len; i++) base.push(i * 10);
  const idx = pick([0, 1, 2, 3, ri(-4, 9), 'last', -1, undefined, null, '3']);
  const typ = rnd() < 0.12 ? 'last' : 'n';
  const v = anyVal();
  const a1 = base.slice(), a2 = base.slice();
  let r1 = null, r2 = null;
  try { O.lists_replace({ INDEX: idx, TYPE: typ, VALUE: v, VAR: a1 }, 'e', 'i') } catch (e) { r1 = e.message }
  try { N.lists_replace({ INDEX: idx, TYPE: typ, VALUE: v, VAR: a2 }, 'e', 'i') } catch (e) { r2 = e.message }
  cmp('lists_replace throw ' + idx + '/' + typ, r1, r2);
  cmp('lists_replace arr ' + idx + '/' + typ + '/' + JSON.stringify(v) + ' len' + len,
    JSON.stringify(a1) + '|' + Object.keys(a1).sort().join(','),
    JSON.stringify(a2) + '|' + Object.keys(a2).sort().join(','));
}
// 非数组：应抛同样的错
for (const bad of [null, undefined, 5, 'str', {}]) {
  let r1 = null, r2 = null;
  try { O.lists_replace({ INDEX: 1, TYPE: 'n', VALUE: 1, VAR: bad }, 'e', 'i') } catch (e) { r1 = e.message }
  try { N.lists_replace({ INDEX: 1, TYPE: 'n', VALUE: 1, VAR: bad }, 'e', 'i') } catch (e) { r2 = e.message }
  cmp('lists_replace bad var ' + String(bad), r1, r2);
}

// ---------- 3. change_variable（provider）----------
O.change_variable = build(OLD, 'change_variable', 't,n,i');
N.change_variable = build(NEW, 'change_variable', 't,n,i');
for (let k = 0; k < 40000; k++) {
  const sv = pick([ri(-1000, 1000), +(rnd() * 100).toFixed(3), String(ri(0, 50)), 'abc', [1], null, undefined, NaN]);
  const nv = pick([ri(-10, 10), +(rnd() * 5).toFixed(2), String(ri(0, 5)), 0, 1]);
  const method = pick(['increase', 'decrease', undefined, 'increase']);
  VARS.v = sv;
  let r1 = null;
  try { O.change_variable({ valname: 'v', method, n: nv }, 'e', 'i') } catch (e) { r1 = e.message }
  const v1 = VARS.v;
  VARS.v = sv;
  let r2 = null;
  try { N.change_variable({ valname: 'v', method, n: nv }, 'e', 'i') } catch (e) { r2 = e.message }
  const v2 = VARS.v;
  cmp('change_variable throw', r1, r2);
  cmp('change_variable ' + JSON.stringify([sv, method, nv]), JSON.stringify(v1), JSON.stringify(v2));
}

// ---------- 4. 主表（4 参数）项 ----------
const mStub = {
  ROUND: (t) => Math.floor(t.NUM + .5), ROUNDUP: (t) => Math.ceil(t.NUM), ROUNDDOWN: (t) => Math.floor(t.NUM),
  EVEN: (t) => t.NUMBER_TO_CHECK % 2 == 0, ODD: (t) => 1 === Math.abs(t.NUMBER_TO_CHECK % 2),
  PRIME: (t) => isPrime(t.NUMBER_TO_CHECK),
  WHOLE: (t) => t.NUMBER_TO_CHECK === Math.floor(t.NUMBER_TO_CHECK),
  POSITIVE: (t) => t.NUMBER_TO_CHECK > 0, NEGATIVE: (t) => t.NUMBER_TO_CHECK < 0,
  SIN: (t) => r2(Math.sin(t.NUM * Math.PI / 180)), ASIN: (t) => r2(Math.asin(t.NUM) / Math.PI * 180),
  COS: (t) => r2(Math.cos(t.NUM * Math.PI / 180)), ACOS: (t) => r2(Math.acos(t.NUM) / Math.PI * 180),
  TAN: (t) => r2(Math.tan(t.NUM * Math.PI / 180)), ATAN: (t) => r2(Math.atan(t.NUM) / Math.PI * 180),
  ROOT: (t) => Math.pow(t.NUM, .5), ABS: (t) => Math.abs(t.NUM), NEG: (t) => -t.NUM,
  LN: (t) => Math.log(t.NUM), LOG10: (t) => Math.log(t.NUM) / Math.log(10),
  EXP: (t) => Math.pow(Math.E, t.NUM), POW10: (t) => Math.pow(10, t.NUM),
};
function r2(x) { const n = 100; return Math.round(x * n) / n }
function isPrime(n) { if (!(n > 1)) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true }
function deep(a, b) { return JSON.stringify(a) === JSON.stringify(b) }
const pStub = {
  EQ: (t) => { const a = t.A, b = t.B; return a === b || (a !== a && b !== b) || ('object' == typeof a || 'object' == typeof b) && deep(a, b) },
  NEQ: (t) => { const a = t.A, b = t.B; return !(a === b || (a !== a && b !== b) || ('object' == typeof a || 'object' == typeof b) && deep(a, b)) },
  LT: (t) => t.A < t.B, LTE: (t) => t.A <= t.B, GT: (t) => t.A > t.B, GTE: (t) => t.A >= t.B,
  AND: (t) => !!t.A && !!t.B, OR: (t) => !!t.A || !!t.B, TRUE: !0, FALSE: !1,
};
const uStub = { is_prime: isPrime };
function build4(src, name) {
  const frag = extractAny(src, name, 't,e,n,i');
  const fRound = (v, d) => { const z = Math.pow(10, d); return Math.round(v * z) / z };
  return new Function('m', 'p', 'f', 'o', 'u', 'return {' + frag + '};')(mStub, pStub, fRound, deep, uStub)[name];
}
// ---------- 5. text_join（主表）----------
{
  const fo = build4(OLD, 'text_join'), fn = build4(NEW, 'text_join');
  for (let k = 0; k < 20000; k++) {
    const cnt = ri(0, 7), p = {};
    for (let j = 0; j < cnt; j++) p['ADD' + j] = anyVal();
    let o, n;
    try { o = fo(p) } catch (e) { o = 'ERR:' + e.message }
    try { n = fn(p) } catch (e) { n = 'ERR:' + e.message }
    cmp('text_join ' + JSON.stringify(p), o, n);
  }
}

console.log(fails ? `\n✗ 共 ${fails} 处差异` : '\n✓ 全部一致');
process.exit(fails ? 1 : 0);
