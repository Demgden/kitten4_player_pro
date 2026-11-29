'use strict';
/**
 * 基本语法积木（更改变量 / 循环计数）生成形态的微基准
 * A 官方生成形态 / B 当前补丁形态 / C B+参数对象复用 / D C+去空pc写
 * 域函数按 bundle 真实实现打桩（含 event_bus 派发）
 */
const N = 3000000;

let VARS = null;
const listeners = [];
function send(ev) { for (let i = 0; i < listeners.length; i++) listeners[i](ev); }

function changeVar(p) {
  const s = VARS[p.valname];
  if (typeof s !== 'object') VARS[p.valname] = p.method === 'increase' ? s + p.n : s - p.n;
  send({ var_id: p.valname, new_value: VARS[p.valname] });
}
function setVar(p) {
  VARS[p.VAR] = p.VALUE;
  send({ var_id: p.VAR, new_value: p.VALUE });
}
const DF = new Array(300);
DF[30] = changeVar;
DF[23] = setVar;

function makeX() { return { DB: [0, 0], DA: [], BC: ['v', 'w', 1], BA: null }; }
const blocked = false, groupChanged = false;
function EC(X, g, n) { X.DB[g] = n; return blocked || groupChanged; }

function runA(iters) {
  const X = makeX(); const vars = { v: 0, w: 0 }; VARS = vars;
  let acc = 0;
  for (let k = 0; k < iters; k++) {
    X.DA[5] = {};
    X.DB[0] = 1;
    X.DA[5]['n'] = X.BC[2];
    X.DB[0] = 2;
    X.DA[5]['method'] = "increase";
    X.DB[0] = 3;
    X.DA[5]['valname'] = X.BC[0];
    X.DB[0] = 4;
    DF[30](X.DA[5]);
    if (EC(X, 0, 5)) return acc;
    X.DA[7] = {};
    X.DB[0] = 6;
    X.DA[7]['VALUE'] = 0;
    X.DB[0] = 7;
    X.DA[7]['VAR'] = X.BC[1];
    X.DB[0] = 8;
    DF[23](X.DA[7]);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}

function runB(iters) {
  const X = makeX(); const DB = X.DB, DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars;
  let acc = 0;
  for (let k = 0; k < iters; k++) {
    DA[5] = {};
    DB[0] = 1;
    DA[5]['n'] = BC[2];
    DB[0] = 2;
    DA[5]['method'] = "increase";
    DB[0] = 3;
    DA[5]['valname'] = BC[0];
    DB[0] = 4;
    DF[30](DA[5]);
    if (EC(X, 0, 5)) return acc;
    DA[7] = {};
    DB[0] = 6;
    DA[7]['VALUE'] = 0;
    DB[0] = 7;
    DA[7]['VAR'] = BC[1];
    DB[0] = 8;
    DF[23](DA[7]);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}

function runC(iters) {
  const X = makeX(); const DB = X.DB, DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars;
  let acc = 0;
  for (let k = 0; k < iters; k++) {
    const P = DA[5] || (DA[5] = {});
    DB[0] = 1;
    P['n'] = BC[2];
    DB[0] = 2;
    P['method'] = "increase";
    DB[0] = 3;
    P['valname'] = BC[0];
    DB[0] = 4;
    DF[30](P);
    if (EC(X, 0, 5)) return acc;
    const Q = DA[7] || (DA[7] = {});
    DB[0] = 6;
    Q['VALUE'] = 0;
    DB[0] = 7;
    Q['VAR'] = BC[1];
    DB[0] = 8;
    DF[23](Q);
    if (EC(X, 0, 9)) return acc;
    acc += vars.v;
  }
  return acc;
}

function runD(iters) {
  const X = makeX(); const DA = X.DA, BC = X.BC;
  const vars = { v: 0, w: 0 }; VARS = vars;
  let acc = 0;
  for (let k = 0; k < iters; k++) {
    const P = DA[5] || (DA[5] = {});
    P['n'] = BC[2];
    P['method'] = "increase";
    P['valname'] = BC[0];
    DF[30](P);
    const Q = DA[7] || (DA[7] = {});
    Q['VALUE'] = 0;
    Q['VAR'] = BC[1];
    DF[23](Q);
    acc += vars.v;
  }
  return acc;
}

function loopA(iters) {
  const DA = []; DA[9] = { times: 50 };
  let acc = 0;
  for (let k = 0; k < iters; k++) {
    DA[9]['times'] = 50;
    while (true) {
      if (DA[9]['times'] <= 0) break;
      DA[9]['times']--;
      acc++;
    }
  }
  return acc;
}
function loopB(iters) {
  const DA = [];
  let acc = 0;
  for (let k = 0; k < iters; k++) {
    DA[9] = 50;
    while (true) {
      if (DA[9] <= 0) break;
      DA[9]--;
      acc++;
    }
  }
  return acc;
}
function loopC(iters) {
  let acc = 0;
  for (let k = 0; k < iters; k++) { for (let i = 0; i < 50; i++) acc++; }
  return acc;
}

function bench(name, fn, iters) {
  for (let i = 0; i < 3; i++) fn(20000);
  const t0 = process.hrtime.bigint();
  const r = fn(iters);
  const t1 = process.hrtime.bigint();
  const ns = Number(t1 - t0) / iters;
  console.log(name.padEnd(26), ns.toFixed(1).padStart(8), 'ns/轮  校验', String(r).slice(0, 8));
  return ns;
}

const IT = 1000000;
console.log('--- 两条变量积木语句 / 轮 ---');
const a = bench('A 官方', runA, IT);
const b = bench('B 当前补丁', runB, IT);
const c = bench('C +参数复用', runC, IT);
const d = bench('D +去空pc', runD, IT);
console.log('B/A', ((b / a - 1) * 100).toFixed(0) + '%', ' C/A', ((c / c * 0 + c / a - 1) * 100).toFixed(0) + '%', ' D/A', ((d / a - 1) * 100).toFixed(0) + '%');

console.log('\n--- 循环 50 轮（纯计数开销） ---');
const LI = 200000;
const la = bench('A 计数在参数对象属性', loopA, LI);
const lb = bench('B 计数在 DA 槽', loopB, LI);
const lc = bench('C 原生 for', loopC, LI);
console.log('B/A', ((lb / la - 1) * 100).toFixed(0) + '%', ' C/A', ((lc / la - 1) * 100).toFixed(0) + '%');
