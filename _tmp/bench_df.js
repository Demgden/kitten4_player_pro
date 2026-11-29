'use strict';
/* 域函数实现形态微基准：字典表派发 vs switch；lodash.some+闭包 vs for；splice 替换 vs 下标赋值 */
const N = 2_000_000;

// ---------- 1. 数学运算派发 ----------
const m = {
  ADD: function (t) { return t.A + t.B }, MINUS: function (t) { return t.A - t.B },
  MULTIPLY: function (t) { return t.A * t.B }, DIVIDE: function (t) { return t.A / t.B },
  POWER: function (t) { return Math.pow(t.A, t.B) }, ABS: function (t) { return Math.abs(t.NUM) },
  ROUND: function (t) { return Math.floor(t.NUM + .5) }, SIN: function (t) { return Math.sin(t.NUM) },
  COS: function (t) { return Math.cos(t.NUM) }, ROOT: function (t) { return Math.pow(t.NUM, .5) },
};
const ops = ['ADD', 'MINUS', 'MULTIPLY', 'DIVIDE'];
function mathDict(p) { return m[p.OP](p) }
function mathSwitch(p) {
  switch (p.OP) {
    case 'ADD': return p.A + p.B;
    case 'MINUS': return p.A - p.B;
    case 'MULTIPLY': return p.A * p.B;
    case 'DIVIDE': return p.A / p.B;
    case 'POWER': return Math.pow(p.A, p.B);
    default: return m[p.OP](p);
  }
}
// 参数对象模拟生成代码的 DA[n]（稳定形状）
function makeP(op, a, b) { return { A: a, B: b, OP: op, VAR: 'v', VALUE: 0 }; }

// ---------- 2. 列表存在性 ----------
function some(arr, fn) { for (let i = 0; i < arr.length; i++) if (fn(arr[i])) return true; return false }
function isExistClosure(p) { const nv = p.VALUE, r = "" + nv, o = p.VAR; return some(o, function (e) { return e == nv || e == r }) }
function isExistLoop(p) {
  const nv = p.VALUE, r = "" + nv, o = p.VAR;
  for (let i = 0; i < o.length; i++) { const e = o[i]; if (e == nv || e == r) return true }
  return false;
}

// ---------- 3. 列表替换 ----------
function replaceSplice(p) { const o = p.VAR; o.splice(p.INDEX - 1, 1, p.VALUE); return o.length }
function replaceIndex(p) { const o = p.VAR; o[p.INDEX - 1] = p.VALUE; return o.length }

function bench(name, fn, iters) {
  for (let i = 0; i < 5; i++) fn(iters > 20000 ? 20000 : iters);
  const t0 = process.hrtime.bigint(); const r = fn(iters); const t1 = process.hrtime.bigint();
  const ns = Number(t1 - t0) / iters;
  console.log(name.padEnd(30), ns.toFixed(2).padStart(8), 'ns/次  校验', String(r).slice(0, 8));
  return ns;
}

// 数学：轮转 OP，避免 V8 常量折叠
function runMath(fn) {
  let acc = 0;
  const ps = ops.map((o, i) => makeP(o, 100 + i, 7));
  return function (n) {
    for (let k = 0; k < n; k++) {
      const p = ps[k & 3];
      const v = fn(p);
      acc += v === v ? (v | 0) : 0;
    }
    return acc;
  }
}
const arr = []; for (let i = 0; i < 32; i++) arr.push(i * 3);
const pExist = { VALUE: 17, VAR: arr };
const pExistMiss = { VALUE: -1, VAR: arr };
function runExist(fn, p) { let acc = 0; return function (n) { for (let k = 0; k < n; k++) acc += fn(p) ? 1 : 0; return acc } }

const list = []; for (let i = 0; i < 16; i++) list.push(i);
const pRep = { INDEX: 5, VALUE: 99, VAR: list };
function runRep(fn) { return function (n) { for (let k = 0; k < n; k++) fn(pRep); return pRep.VAR[4] } }

console.log('--- math_arithmetic 派发（轮转 4 种 OP） ---');
const a1 = bench('m[OP](t) 字典', runMath(mathDict), N);
const a2 = bench('switch', runMath(mathSwitch), N);
console.log('  →', ((a2 / a1 - 1) * 100).toFixed(0) + '%');

console.log('\n--- lists_is_exist（32 项，命中/未命中） ---');
const b1 = bench('some+闭包 命中', runExist(isExistClosure, pExist), N);
const b2 = bench('for 循环 命中', runExist(isExistLoop, pExist), N);
const b3 = bench('some+闭包 未命中', runExist(isExistClosure, pExistMiss), N);
const b4 = bench('for 循环 未命中', runExist(isExistLoop, pExistMiss), N);
console.log('  → 命中', ((b2 / b1 - 1) * 100).toFixed(0) + '%', ' 未命中', ((b4 / b3 - 1) * 100).toFixed(0) + '%');

console.log('\n--- lists_replace ---');
const c1 = bench('splice(r,1,v)', runRep(replaceSplice), N);
const c2 = bench('o[r]=v', runRep(replaceIndex), N);
console.log('  →', ((c2 / c1 - 1) * 100).toFixed(0) + '%');
