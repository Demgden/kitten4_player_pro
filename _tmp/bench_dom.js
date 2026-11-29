// 在播放器页面内对「域函数」做受控微基准（无场景方差）
// 用法：node tools/probe.js <作品> --dev --wait=15000 --file=_tmp/bench_dom.js
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 100 && !(window.__k4c && window.__k4b && window.__k4b.Registry); i++) await sleep(200);
  if (!window.__k4c) return JSON.stringify({ error: 'container not ready' });

  const c = window.__k4c, B = window.__k4b;
  let reg;
  try { reg = c.get(B.Registry); } catch (e) { return JSON.stringify({ error: 'no registry: ' + e.message }); }
  const list = reg.get_domain_function_list();
  const types = reg.get_domain_function_types();
  const idxOf = (name) => {
    for (let i = 0; i < types.length; i++) if (String(types[i]).slice(-name.length) === name) return i;
    return -1;
  };

  // 最小 util 桩（math / logic / text / list 不需真实 util）
  const util = { runtime_manager: { get_variable: () => 0, set_variable: () => {}, get_random_number: () => Math.random() } };

  function run(name, makeParams, iters) {
    const i = idxOf(name);
    if (i < 0) return { name, error: 'not found' };
    const fn = list[i];
    const p = makeParams();
    try {
      for (let k = 0; k < 50000; k++) fn(p, 'ent', 'interp', util);
    } catch (e) { return { name, error: 'warmup: ' + e.message }; }
    const t0 = performance.now();
    let acc = 0;
    for (let k = 0; k < iters; k++) {
      const r = fn(p, 'ent', 'interp', util);
      if (typeof r === 'number') acc += r;
    }
    const t1 = performance.now();
    return { name, idx: i, ns: +(((t1 - t0) * 1e6) / iters).toFixed(2), acc: (acc | 0) };
  }

  const out = [];
  const N = 500000;
  out.push(run('math_arithmetic', () => ({ A: 12, B: 7, OP: 'MULTIPLY' }), N));
  out.push(run('logic_compare', () => ({ A: 12, B: 7, OP: 'GT' }), N));
  out.push(run('logic_operation', () => ({ A: 1, B: 0, OP: 'AND' }), N));
  out.push(run('math_round', () => ({ NUM: 3.6, OP: 'ROUND' }), N));
  out.push(run('math_single', () => ({ NUM: 16, OP: 'ROOT' }), N));
  out.push(run('math_trig', () => ({ NUM: 30, OP: 'SIN' }), N));
  out.push(run('math_number_property', () => ({ NUMBER_TO_CHECK: 91, PROPERTY: 'PRIME' }), N));
  {
    const arr = [];
    for (let i = 0; i < 16; i++) arr.push(i);
    out.push(run('lists_is_exist', () => ({ VALUE: 13, VAR: arr }), N));
    out.push(run('lists_get_value', () => ({ INDEX: 4, TYPE: 'n', VAR: arr }), N));
    const arr2 = [];
    for (let i = 0; i < 16; i++) arr2.push(i);
    out.push(run('lists_replace', () => ({ INDEX: 5, TYPE: 'n', VALUE: 99, VAR: arr2 }), N));
  }
  out.push(run('text_join', () => ({ ADD0: 'a', ADD1: 5, ADD2: 'x', ADD3: 9, ADD4: 'z' }), N));
  out.push(run('get_time', () => ({ op: 'second' }), 100000));
  out.push(run('variables_get', () => ({ VAR: 'v' }), N));
  out.push(run('variables_set', () => ({ VAR: 'v', VALUE: 3 }), N));

  return JSON.stringify({ at: Date.now(), rows: out });
})()
