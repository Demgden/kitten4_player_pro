const B = window.__k4b, c = window.__k4c;
const out = { step: 'init', k4b: !!B, k4c: !!c };
try {
  out.bindingKeys = B ? Object.keys(B).filter(k => /Regist|Domain|Runtime/i.test(k)).join(',') : '';
  const Reg = B && (B.Registry || B.BlockRegistry);
  out.hasReg = !!Reg;
  if (!Reg) return out;
  const reg = c.get(Reg);
  out.step = 'got-reg';
  out.regKeys = Object.keys(reg).slice(0, 30).join(',');
  const types = reg.get_domain_function_types();
  out.nTypes = types ? types.length : -1;
  out.sampleTypes = types ? Array.prototype.slice.call(types, 0, 12) : null;
  const list = reg.get_domain_function_list();
  out.listLen = list ? list.length : -1;
  const want = ['math_arithmetic', 'logic_compare', 'logic_operation', 'change_variable', 'variables_get', 'lists_append', 'math_modulo', 'text_length'];
  out.hits = {};
  for (let i = 0; i < types.length; i++) {
    const short = String(types[i]).split('.').pop().split(':').pop();
    if (want.indexOf(short) >= 0 && out.hits[short] === undefined) {
      const fn = list[i];
      out.hits[short] = { idx: i, src: typeof fn === 'function' ? String(fn).replace(/\s+/g, ' ').slice(0, 240) : String(fn).slice(0, 120) };
    }
  }
  out.step = 'done';
} catch (e) {
  out.err = String(e && e.message || e);
}
return out;
