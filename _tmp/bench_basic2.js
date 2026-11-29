'use strict';
/* 干净对比：D 保留 EC，只删「无让出点间隔」的空 pc 写；E 再加域函数直连（去 facade + 事件短路） */
let VARS = null;
const listeners = [];
function send(ev) { for (let i = 0; i < listeners.length; i++) listeners[i](ev); }

function changeVar(p) {
  const s = VARS[p.valname];
  if (typeof s !== 'object') VARS[p.valname] = p.method === 'increase' ? s + p.n : s - p.n;
  send({ var_id: p.valname, new_value: VARS[p.valname] });
}
function setVar(p) { VARS[p.VAR] = p.VALUE; send({ var_id: p.VAR, new_value: p.VALUE }); }
// 直连版：无 facade、无事件
function changeVarFast(p) {
  const k = p.valname, s = VARS[k];
  if (typeof s !== 'object') VARS[k] = p.method === 'increase' ? s + p.n : s - p.n;
}
function setVarFast(p) { VARS[p.VAR] = p.VALUE; }

const DF = []; DF[30] = changeVar; DF[23] = setVar;
const DFF = []; DFF[30] = changeVarFast; DFF[23] = setVarFast;

function EC(X, g, n) { X.DB[g] = n; return false; }
function makeX() { return { DB: [0, 0], DA: [], BC: ['v', 'w', 1] }; }

// A 官方
function runA(n) {
  const X = makeX(); const vars = { v: 0, w: 0 }; VARS = vars; let acc = 0;
  for (let k = 0; k < n; k++) {
    X.DA[5] = {}; X.DB[0] = 1;
    X.DA[5]['n'] = X.BC[2]; X.DB[0] = 2;
    X.DA[5]['method'] = "increase"; X.DB[0] = 3;
    X.DA[5]['valname'] = X.BC[0]; X.DB[0] = 4;
    DF[30](X.DA[5]);
    if (EC(X, 0, 5)) return acc;
    X.DA[7] = {}; X.DB[0] = 6;
    X.DA[7]['VALUE'] = 0; X.DB[0] = 7;
    X.DA[7]['VAR'] = X.BC[1]; X.DB[0] = 8;
    DF[23](X.DA[7]);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}
// B 当前补丁
function runB(n) {
  const X = makeX(); const DB = X.DB, DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars; let acc = 0;
  for (let k = 0; k < n; k++) {
    DA[5] = {}; DB[0] = 1;
    DA[5]['n'] = BC[2]; DB[0] = 2;
    DA[5]['method'] = "increase"; DB[0] = 3;
    DA[5]['valname'] = BC[0]; DB[0] = 4;
    DF[30](DA[5]);
    if (EC(X, 0, 5)) return acc;
    DA[7] = {}; DB[0] = 6;
    DA[7]['VALUE'] = 0; DB[0] = 7;
    DA[7]['VAR'] = BC[1]; DB[0] = 8;
    DF[23](DA[7]);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}
// C = B + 参数对象复用（pc 写保留）
function runC(n) {
  const X = makeX(); const DB = X.DB, DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars; let acc = 0;
  for (let k = 0; k < n; k++) {
    const P = DA[5] || (DA[5] = {});
    P['n'] = BC[2]; DB[0] = 2;
    P['method'] = "increase"; DB[0] = 3;
    P['valname'] = BC[0]; DB[0] = 4;
    DF[30](P);
    if (EC(X, 0, 5)) return acc;
    const Q = DA[7] || (DA[7] = {});
    Q['VALUE'] = 0; DB[0] = 7;
    Q['VAR'] = BC[1]; DB[0] = 8;
    DF[23](Q);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}
// D = C + 删掉「无让出点间隔」的空 pc 写（只留 EC 里的那一次）
function runD(n) {
  const X = makeX(); const DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars; let acc = 0;
  for (let k = 0; k < n; k++) {
    const P = DA[5] || (DA[5] = {});
    P['n'] = BC[2];
    P['method'] = "increase";
    P['valname'] = BC[0];
    DF[30](P);
    if (EC(X, 0, 5)) return acc;
    const Q = DA[7] || (DA[7] = {});
    Q['VALUE'] = 0;
    Q['VAR'] = BC[1];
    DF[23](Q);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}
// E = D + 域函数直连（去 facade 三层 + 事件短路）
function runE(n) {
  const X = makeX(); const DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars; let acc = 0;
  for (let k = 0; k < n; k++) {
    const P = DA[5] || (DA[5] = {});
    P['n'] = BC[2];
    P['method'] = "increase";
    P['valname'] = BC[0];
    DFF[30](P);
    if (EC(X, 0, 5)) return acc;
    const Q = DA[7] || (DA[7] = {});
    Q['VALUE'] = 0;
    Q['VAR'] = BC[1];
    DFF[23](Q);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}
function bench(name, fn, iters) {
  for (let i = 0; i < 5; i++) fn(50000);
  const t0 = process.hrtime.bigint();
  const r = fn(iters);
  const t1 = process.hrtime.bigint();
  const ns = Number(t1 - t0) / iters;
  console.log(name.padEnd(30), ns.toFixed(1).padStart(8), 'ns/轮  校验', String(r).slice(0, 8));
  return ns;
}
const IT = 2000000;
const a = bench('A 官方', runA, IT);
const b = bench('B 当前补丁', runB, IT);
const c = bench('C 参数对象复用', runC, IT);
const d = bench('D 再删空 pc 写', runD, IT);
const e = bench('E 再域函数直连', runE, IT);
const p = (x) => ((x / a - 1) * 100).toFixed(0) + '%';
console.log(`\n相对 A：B ${p(b)}  C ${p(c)}  D ${p(d)}  E ${p(e)}`);
console.log(`逐项增量：C vs B ${((c / b - 1) * 100).toFixed(0)}%  D vs C ${((d / c - 1) * 100).toFixed(0)}%  E vs D ${((e / d - 1) * 100).toFixed(0)}%`);
