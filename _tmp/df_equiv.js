'use strict';
/**
 * 域函数补丁的对拍：从 .df_orig 取原实现、从当前 bundle 取新实现，
 * 用同一套桩 + 随机输入逐项比较输出（列表类比较数组内容）。
 */
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'src', 'player', 'build');
const file = path.join(BUILD, fs.readdirSync(BUILD).find((x) => /^player_v2\..*\.js$/.test(x)));
const NEW = fs.readFileSync(file, 'utf8');
const OLD = fs.readFileSync(file + '.df_orig', 'utf8');

function extract(src, name) {
  const i = src.lastIndexOf(name + ':function');
  if (i < 0) throw new Error('找不到 ' + name);
  const st = src.indexOf('{', i);
  let d = 0, end = -1;
  for (let k = st; k < src.length; k++) {
    const c = src[k];
    if (c === '{') d++;
    else if (c === '}') { d--; if (!d) { end = k; break; } }
  }
  return src.slice(i, end + 1);
}

// ---------- 桩 ----------
const mStub = {
  ADD: (t) => t.A + t.B, MINUS: (t) => t.A - t.B, MULTIPLY: (t) => t.A * t.B,
  DIVIDE: (t) => t.A / t.B, POWER: (t) => Math.pow(t.A, t.B),
  ROUND: (t) => Math.floor(t.NUM + .5), ROUNDUP: (t) => Math.ceil(t.NUM), ROUNDDOWN: (t) => Math.floor(t.NUM),
  EVEN: (t) => t.NUMBER_TO_CHECK % 2 == 0, ODD: (t) => 1 === Math.abs(t.NUMBER_TO_CHECK % 2),
  PRIME: (t) => isPrime(t.NUMBER_TO_CHECK),
  WHOLE: (t) => t.NUMBER_TO_CHECK === Math.floor(t.NUMBER_TO_CHECK),
  POSITIVE: (t) => t.NUMBER_TO_CHECK > 0, NEGATIVE: (t) => t.NUMBER_TO_CHECK < 0,
  DIVISIBLE_BY: (t) => t.NUMBER_TO_CHECK % t.DIVISOR == 0,
  SIN: (t) => rnd2(Math.sin(t.NUM * Math.PI / 180)), ASIN: (t) => rnd2(Math.asin(t.NUM) / Math.PI * 180),
  COS: (t) => rnd2(Math.cos(t.NUM * Math.PI / 180)), ACOS: (t) => rnd2(Math.acos(t.NUM) / Math.PI * 180),
  TAN: (t) => rnd2(Math.tan(t.NUM * Math.PI / 180)), ATAN: (t) => rnd2(Math.atan(t.NUM) / Math.PI * 180),
  ROOT: (t) => Math.pow(t.NUM, .5), ABS: (t) => Math.abs(t.NUM), NEG: (t) => -t.NUM,
  LN: (t) => Math.log(t.NUM), LOG10: (t) => Math.log(t.NUM) / Math.log(10),
  EXP: (t) => Math.pow(Math.E, t.NUM), POW10: (t) => Math.pow(10, t.NUM),
};
function rnd2(x) { const n = Math.pow(10, 2); return Math.round(x * n) / n }
function isPrime(n) { if (!(n > 1)) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true }
function deep(a, b) { return JSON.stringify(a) === JSON.stringify(b) }
const pStub = {
  EQ: (t) => { const a = t.A, b = t.B; return a === b || (a !== a && b !== b) || ("object" == typeof a || "object" == typeof b) && deep(a, b) },
  NEQ: (t) => { const a = t.A, b = t.B; return !(a === b || (a !== a && b !== b) || ("object" == typeof a || "object" == typeof b) && deep(a, b)) },
  LT: (t) => t.A < t.B, LTE: (t) => t.A <= t.B, GT: (t) => t.A > t.B, GTE: (t) => t.A >= t.B,
  AND: (t) => !!t.A && !!t.B, OR: (t) => !!t.A || !!t.B, TRUE: !0, FALSE: !1,
};
const fStub = (v, d) => { const n = Math.pow(10, d); return Math.round(v * n) / n };
const hStub = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const _stub = {
  year() { return new Date().getFullYear() }, month() { return new Date().getMonth() + 1 },
  date() { return new Date().getDate() }, week() { return hStub[new Date().getDay()] },
  hour() { return new Date().getHours() }, minute() { return new Date().getMinutes() }, second() { return new Date().getSeconds() },
};
const uStub = { is_prime: isPrime };
const cfg = { legacy: { lists_get_value_allow_return_undefined: 0 } };
const dStub = { get: () => cfg };
const lStub = { user: { lists_get_value_bad_index: (x) => new Error('bad_index') } };
let notify = 0;
const gStub = () => { notify++ };
const ohno = {};
// 原实现里的 lodash.some
function sStub(coll, fn) {
  if (coll == null) return false;
  if (Array.isArray(coll) || typeof coll.length === 'number') {
    for (let i = 0; i < coll.length; i++) if (fn(coll[i], i, coll)) return true;
    return false;
  }
  for (const k in coll) if (fn(coll[k], k, coll)) return true;
  return false;
}

function build(src, name) {
  const frag = extract(src, name);
  const factory = new Function('m', 'p', 'f', 'o', 'u', 'h', '_', 'g', 'd', 'l', 's',
    'return {' + frag + '};');
  return factory(mStub, pStub, fStub, deep, uStub, hStub, _stub, gStub, dStub, lStub, sStub)[name];
}

// ---------- 随机输入 ----------
let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)) }
function pick(arr) { return arr[ri(0, arr.length - 1)] }
function val() {
  const r = ri(0, 9);
  if (r < 4) return ri(-100, 100);
  if (r < 6) return (rnd() * 200 - 100).toFixed(2);
  if (r < 8) return pick(['', 'a', '5', '12', '中文', 'x y']);
  if (r < 9) return pick([0, -0, NaN, Infinity, -Infinity, null]);
  return pick([true, false]);
}
function listVal() {
  const n = ri(0, 12), a = [];
  for (let i = 0; i < n; i++) a.push(val());
  return a;
}

function same(a, b) {
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

let fails = 0;
function cmp(label, o, n) {
  if (!same(o, n)) {
    fails++;
    if (fails <= 12) console.log('  差异', label, 'old=', JSON.stringify(o), 'new=', JSON.stringify(n));
  }
}

// ---------- 各项对拍 ----------
const O = {}, Nw = {};
for (const n of ['math_arithmetic', 'math_round', 'math_trig', 'math_single', 'math_number_property',
  'logic_compare', 'logic_operation', 'lists_replace', 'lists_is_exist', 'text_join', 'get_time']) {
  O[n] = build(OLD, n); Nw[n] = build(NEW, n);
}

const ops5 = ['ADD', 'MINUS', 'MULTIPLY', 'DIVIDE', 'POWER'];
for (let i = 0; i < 20000; i++) {
  const p = { A: val(), B: val(), OP: pick(ops5) };
  cmp('math_arithmetic ' + JSON.stringify(p), O.math_arithmetic(p), Nw.math_arithmetic(p));
}
for (let i = 0; i < 20000; i++) {
  const p = { NUM: ri(-50, 50) + (rnd() < .5 ? .5 : 0), OP: pick(['ROUND', 'ROUNDUP', 'ROUNDDOWN']) };
  cmp('math_round ' + JSON.stringify(p), O.math_round(p), Nw.math_round(p));
}
for (let i = 0; i < 20000; i++) {
  const p = { NUM: ri(-360, 360), OP: pick(['SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN']) };
  cmp('math_trig ' + JSON.stringify(p), O.math_trig(p), Nw.math_trig(p));
}
for (let i = 0; i < 20000; i++) {
  const p = { NUM: pick([ri(-100, 100), rnd() * 10]), OP: pick(['ROOT', 'ABS', 'NEG', 'LN', 'LOG10', 'EXP', 'POW10']) };
  cmp('math_single ' + JSON.stringify(p), O.math_single(p), Nw.math_single(p));
}
for (let i = 0; i < 20000; i++) {
  const p = { NUMBER_TO_CHECK: pick([ri(-40, 40), 0, 1, 2, -2, rnd() * 20]), PROPERTY: pick(['EVEN', 'ODD', 'PRIME', 'WHOLE', 'POSITIVE', 'NEGATIVE']) };
  cmp('math_prop ' + JSON.stringify(p), O.math_number_property(p), Nw.math_number_property(p));
}
const cops = ['EQ', 'NEQ', 'LT', 'LTE', 'GT', 'GTE'];
for (let i = 0; i < 20000; i++) {
  const p = { A: val(), B: val(), OP: pick(cops) };
  cmp('logic_compare ' + JSON.stringify(p), O.logic_compare(p), Nw.logic_compare(p));
}
for (let i = 0; i < 10000; i++) {
  const p = { A: val(), B: val(), OP: pick(['AND', 'OR']) };
  cmp('logic_op ' + JSON.stringify(p), O.logic_operation(p), Nw.logic_operation(p));
}
// lists_replace：对比返回值以外的数组终态
for (let i = 0; i < 20000; i++) {
  const a1 = listVal(), a2 = a1.slice();
  const idx = pick([0, 1, 2, 3, ri(-3, 15), 'last']);
  const np = { INDEX: idx, TYPE: rnd() < .15 ? 'last' : 'n', VALUE: val() };
  const p1 = { ...np, VAR: a1 }, p2 = { ...np, VAR: a2 };
  let e1 = null, e2 = null;
  try { O.lists_replace(p1); } catch (e) { e1 = e.message }
  try { Nw.lists_replace(p2); } catch (e) { e2 = e.message }
  cmp('lists_replace throw', e1, e2);
  cmp('lists_replace arr ' + JSON.stringify(np) + ' nr=' + JSON.stringify(a1), JSON.stringify(a1), JSON.stringify(a2));
}
for (let i = 0; i < 20000; i++) {
  const p = { VALUE: val(), VAR: listVal() };
  cmp('lists_is_exist ' + JSON.stringify(p), O.lists_is_exist(p), Nw.lists_is_exist(p));
}
for (let i = 0; i < 10000; i++) {
  const n = ri(0, 7), p = {};
  for (let k = 0; k < n; k++) p['ADD' + k] = val();
  try { cmp('text_join ' + JSON.stringify(p), O.text_join(p), Nw.text_join(p)); }
  catch (e) { cmp('text_join throw', 1, 0); }
}
for (const op of ['year', 'month', 'date', 'week', 'hour', 'minute', 'second']) {
  cmp('get_time ' + op, O.get_time({ op }), Nw.get_time({ op }));
}

console.log(fails ? `\n✗ 共 ${fails} 处差异` : '\n✓ 全部一致');
process.exit(fails ? 1 : 0);
