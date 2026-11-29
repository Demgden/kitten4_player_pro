'use strict';
/* 读一个变量：官方生成形态 vs 直接读 */
let VARS = { v: 42 };
const listeners = [];
function send(ev){for(let i=0;i<listeners.length;i++)listeners[i](ev);}

// 域函数桩（含三层门面语义）
function getUserVar(id){ return VARS[id]; }                 // user_variable.get_var_or_list
function facadeGet(id){ return getUserVar(id); }            // run_mgr -> user_variable
const DF = []; DF[38] = function(p, e, n, util){ return util.runtime_manager.get_var(p.VAR); };
const util = { runtime_manager: { get_var: facadeGet } };

function EC(X,g,n){ X.DB[g]=n; return false; }
function makeX(){ return { DB:[0,0], DA:[], BC:['v'] }; }

function official(n){
  const X = makeX(); let acc=0;
  for(let k=0;k<n;k++){
    X.DA[4] = {};
    X.DB[0] = 1;
    X.DA[4]['VAR'] = X.BC[0];
    X.DB[0] = 2;
    DF[38](X.DA[4], 'ent', 'interp', util);
    X.DA[5] = DF[38](X.DA[4], 'ent', 'interp', util) === undefined ? 0 : X.DA[4].__r;
    X.DB[0] = 3;
    if (EC(X,0,4)) return acc;
    acc += VARS.v;
  }
  return acc;
}
// 真实：step_call_domain_function 会把返回值写回 DA[t]
function official2(n){
  const X = makeX(); const DB=X.DB, DA=X.DA, BC=X.BC; let acc=0;
  for(let k=0;k<n;k++){
    const P = DA[4] = {};
    P['VAR'] = BC[0];
    const r = DF[38](P, 'ent', 'interp', util);
    DA[5] = r;
    if (EC(X,0,4)) return acc;
    acc += DA[5];
  }
  return acc;
}
function direct(n){
  const vars = VARS; let acc=0;
  for(let k=0;k<n;k++){ acc += vars.v; }
  return acc;
}
function bench(name,fn,it){ for(let i=0;i<5;i++)fn(50000);
  const t0=process.hrtime.bigint(); const r=fn(it); const t1=process.hrtime.bigint();
  const ns=Number(t1-t0)/it; console.log(name.padEnd(24), ns.toFixed(1).padStart(8),'ns/次  校验',String(r).slice(0,8)); return ns; }
const IT=2000000;
const a=bench('官方读取形态',official2,IT);
const b=bench('直接读变量',direct,IT);
console.log('倍数', (a/b).toFixed(1)+'x');
