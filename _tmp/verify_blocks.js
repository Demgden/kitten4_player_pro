const B = window.__k4b, c = window.__k4c;
const reg = c.get(B.Registry);
const types = reg.get_domain_function_types();
const list = reg.get_domain_function_list();
const idx = {};
for (let i = 0; i < types.length; i++) {
  const s = String(types[i]).split('.').pop().split(':').pop();
  if (!(s in idx)) idx[s] = i;
}
const call = (name, p) => {
  const i = idx[name];
  if (i === undefined) return 'MISSING';
  try { return list[i](p, 'ent', 'interp', {}); } catch (e) { return 'THROW:' + (e && e.message); }
};
const out = {};
out['AND(0,5)'] = call('logic_operation', { A: 0, B: 5, OP: 'AND' });
out['AND(1,1)'] = call('logic_operation', { A: 1, B: 1, OP: 'AND' });
out['OR(0,"")'] = call('logic_operation', { A: 0, B: '', OP: 'OR' });
out['OR(0,3)'] = call('logic_operation', { A: 0, B: 3, OP: 'OR' });
out['EQ(1,1)'] = call('logic_compare', { A: 1, B: 1, OP: 'EQ' });
out['EQ(NaN,NaN)'] = call('logic_compare', { A: NaN, B: NaN, OP: 'EQ' });
out['EQ(1,"1")'] = call('logic_compare', { A: 1, B: '1', OP: 'EQ' });
out['len(null)'] = call('text_length', { VALUE: null });
out['len(123)'] = call('text_length', { VALUE: 123 });
out['len("abc")'] = call('text_length', { VALUE: 'abc' });
out['len([1,2])'] = call('text_length', { VALUE: [1, 2] });
out['idx(12345,"3")'] = call('text_indexOf', { VALUE: 12345, FIND: '3', END: 'FIRST' });
out['select(12345,1,2)'] = call('text_select', { string: 12345, char_start_index: 1, char_end_index: 2 });
out['mod(-7,3)'] = call('math_modulo', { DIVIDEND: -7, DIVISOR: 3 });
out['add("1","2")'] = call('math_arithmetic', { A: '1', B: '2', OP: 'ADD' });
return out;
