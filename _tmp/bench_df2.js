'use strict';
const N = 2_000_000;
// ---------- logic_compare ----------
const p = {
  EQ: function (t) { var a = t.A, b = t.B; return a === b || (a !== a && b !== b) || ("object" == typeof a || "object" == typeof b) && deep(a, b) },
  NEQ: function (t) { var a = t.A, b = t.B; return !(a === b || (a !== a && b !== b) || ("object" == typeof a || "object" == typeof b) && deep(a, b)) },
  LT: function (t) { return t.A < t.B }, LTE: function (t) { return t.A <= t.B },
  GT: function (t) { return t.A > t.B }, GTE: function (t) { return t.A >= t.B },
  AND: function (t) { return !!t.A && !!t.B }, OR: function (t) { return !!t.A || !!t.B }, TRUE: !0, FALSE: !1,
};
function deep(a, b) { return JSON.stringify(a) === JSON.stringify(b) }
function cmpDict(t) { return p[t.OP](t) }
function cmpSwitch(t) {
  switch (t.OP) {
    case 'EQ': { const a = t.A, b = t.B; return a === b || (a !== a && b !== b) || ("object" == typeof a || "object" == typeof b) && deep(a, b) }
    case 'LT': return t.A < t.B;
    case 'GT': return t.A > t.B;
    case 'LTE': return t.A <= t.B;
    case 'GTE': return t.A >= t.B;
    case 'NEQ': { const a = t.A, b = t.B; return !(a === b || (a !== a && b !== b)) }
    default: return p[t.OP](t);
  }
}
const cops = ['EQ', 'LT', 'GT', 'LTE', 'GTE', 'NEQ'];
const cps = cops.map((o, i) => ({ A: i * 3, B: 5, OP: o }));
function runCmp(fn) { let acc = 0; return function (n) { for (let k = 0; k < n; k++) acc += fn(cps[k % 6]) ? 1 : 0; return acc } }

// ---------- get_time ----------
const _ = { year: () => new Date().getFullYear(), month: () => new Date().getMonth() + 1, date: () => new Date().getDate(), week: () => [0,1,2,3,4,5,6][new Date().getDay()], hour: () => new Date().getHours(), minute: () => new Date().getMinutes(), second: () => new Date().getSeconds() };
function timeDict(t) { return _[t.op](t) }
function timeSwitch(t) {
  switch (t.op) {
    case 'year': return new Date().getFullYear();
    case 'month': return new Date().getMonth() + 1;
    case 'date': return new Date().getDate();
    case 'week': return new Date().getDay();
    case 'hour': return new Date().getHours();
    case 'minute': return new Date().getMinutes();
    case 'second': return new Date().getSeconds();
    default: return _[t.op](t);
  }
}
const tops = ['year','month','date','week','hour','minute','second'];
const tps = tops.map(o => ({ op: o }));
function runTime(fn) { let acc = 0; return function (n) { for (let k = 0; k < n; k++) acc += fn(tps[k % 7]) | 0; return acc } }

// ---------- text_join ----------
const jp = { ADD0: 'a', ADD1: 5, ADD2: 'x', ADD3: 9 };
function joinConcat(t) { for (var r = "", o = 0; ;) { var a = t["ADD" + o]; if (void 0 === a) break; r += "" + a, o++ } return r }
const jkeys = ['ADD0', 'ADD1', 'ADD2', 'ADD3'];
function joinFixed(t) { var r = ""; for (var o = 0; o < 8; o++) { var a = o === 0 ? t.ADD0 : o === 1 ? t.ADD1 : o === 2 ? t.ADD2 : o === 3 ? t.ADD3 : void 0; if (void 0 === a) break; r += "" + a } return r }
function runJoin(fn) { let acc = 0; return function (n) { for (let k = 0; k < n; k++) acc += fn(jp).length; return acc } }

// ---------- 变量写入的事件短路 ----------
let VARS = { v: 0 };
let listeners = [];
function send(ev) { for (let i = 0; i < listeners.length; i++) listeners[i](ev) }
function setWithEvent(id, v) { VARS[id] = v; send({ var_id: id, new_value: v }) }
function setNoEvent(id, v) { VARS[id] = v }
const sp = { VALUE: 7, VAR: 'v' };
function runSet(fn) { return function (n) { for (let k = 0; k < n; k++) fn(sp.VAR, sp.VALUE); return VARS.v } }

function bench(name, fn, it) { for (let i = 0; i < 5; i++) fn(20000); const t0 = process.hrtime.bigint(); const r = fn(it); const t1 = process.hrtime.bigint(); const ns = Number(t1 - t0) / it; console.log(name.padEnd(30), ns.toFixed(2).padStart(8), 'ns/次  校验', String(r).slice(0, 6)); return ns }

console.log('--- logic_compare ---');
const a = bench('p[OP](t)', runCmp(cmpDict), N); const b = bench('switch', runCmp(cmpSwitch), N);
console.log('  →', ((b / a - 1) * 100).toFixed(0) + '%');
console.log('\n--- get_time（每次都 new Date） ---');
const c = bench('_[op]()', runTime(timeDict), N / 4); const d = bench('switch', runTime(timeSwitch), N / 4);
console.log('  →', ((d / c - 1) * 100).toFixed(0) + '%');
console.log('\n--- text_join ---');
const e = bench('"ADD"+o 拼键', runJoin(joinConcat), N); const f = bench('固定属性直取', runJoin(joinFixed), N);
console.log('  →', ((f / e - 1) * 100).toFixed(0) + '%');
console.log('\n--- variables_set 事件对象 ---');
const g = bench('set+send({..})', runSet(setWithEvent), N); const h = bench('set（空订阅者短路）', runSet(setNoEvent), N);
console.log('  →', ((h / g - 1) * 100).toFixed(0) + '%');
