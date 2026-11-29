const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 100 && !(window.__k4c && window.__k4b && window.__k4b.Registry); i++) await sleep(200);
const reg = window.__k4c.get(window.__k4b.Registry);
const list = reg.get_domain_function_list();
const types = reg.get_domain_function_types();
const out = [];
for (let i = 0; i < types.length; i++) {
  let L = -1, nm = '';
  try { L = list[i].length; nm = list[i].name || ''; } catch (e) {}
  out.push(i + ' | ' + types[i] + ' | len=' + L + ' | name=' + nm);
}
return out.join('\n');
