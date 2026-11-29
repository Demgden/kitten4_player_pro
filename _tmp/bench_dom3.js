const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && !(window.__k4c && window.__k4b && window.__k4b.Registry); i++) await sleep(200);
const reg = window.__k4c.get(window.__k4b.Registry);
const list = reg.get_domain_function_list();
const types = reg.get_domain_function_types();
const idxOf = (n) => { for (let i = 0; i < types.length; i++) if (String(types[i]).slice(-n.length) === n) return i; return -1; };
const util = { runtime_manager: { get_variable: () => 0, set_variable: () => {}, get_random_number: () => Math.random() } };

// 探针：0.1+0.2 是否能区分「走数值分派 f（已 1e12 收敛）」与「原生 +（长尾）」
const probe = {};
const ai = idxOf('math_arithmetic');
if (ai >= 0) {
  probe.addFloat = list[ai]({ A: 0.1, B: 0.2, OP: 'ADD' }, 'e', 'i', util);
  probe.addStr = list[ai]({ A: '5', B: 3, OP: 'ADD' }, 'e', 'i', util);
}

function run(name, makeParams, iters, rounds) {
  const i = idxOf(name);
  if (i < 0) return { name, error: 'nf' };
  const fn = list[i];
  const p = makeParams();
  try { for (let k = 0; k < 80000; k++) fn(p, 'ent', 'interp', util); }
  catch (e) { return { name, error: 'warm ' + e.message }; }
  let best = Infinity;
  for (let r = 0; r < (rounds || 5); r++) {
    const t0 = performance.now();
    let acc = 0;
    for (let k = 0; k < iters; k++) { const v = fn(p, 'ent', 'interp', util); if (typeof v === 'number') acc += v; }
    const t1 = performance.now();
    if (acc === 123456789) probe.__x = acc;
    const ns = ((t1 - t0) * 1e6) / iters;
    if (ns < best) best = ns;
  }
  return { name, idx: i, ns: +best.toFixed(2) };
}

const N = 300000;
const out = [];
out.push(run('math_arithmetic', () => ({ A: 12, B: 7, OP: 'MULTIPLY' }), N));
out.push(run('logic_compare', () => ({ A: 12, B: 7, OP: 'GT' }), N));
out.push(run('logic_operation', () => ({ A: 1, B: 0, OP: 'AND' }), N));
out.push(run('math_round', () => ({ NUM: 3.6, OP: 'ROUND' }), N));
const arr = []; for (let i = 0; i < 16; i++) arr.push(i);
out.push(run('lists_is_exist', () => ({ VALUE: 13, VAR: arr }), N));
const arr2 = []; for (let i = 0; i < 16; i++) arr2.push(i);
out.push(run('lists_replace', () => ({ INDEX: 5, TYPE: 'n', VALUE: 99, VAR: arr2 }), N));
out.push(run('text_join', () => ({ ADD0: 'a', ADD1: 5, ADD2: 'x', ADD3: 9, ADD4: 'z' }), 150000));
out.push(run('change_variable', () => ({ valname: 'v', method: 'increase', n: 1 }), N));
out.push(run('get_time', () => ({ op: 'second' }), 60000));
return JSON.stringify({ probe, rows: out });
