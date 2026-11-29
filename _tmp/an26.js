const fs=require('fs');
const f='src/player/build/player_v2.2d180c468559fbd29528.js';
const s=fs.readFileSync(f,'utf8');
const targets={
  ops:'EQ:function(t){return o(t.A,t.B)}',
  and:'AND:function(t){return t.A&&t.B}',
  indexOf:'text_indexOf:function(t,e,n,i){return"FIRST"===t.END',
  length:'text_length:function(t,e,n,i){return isNaN(t.VALUE)',
  select:'text_select:function(t,e,n,i){var r=isNaN(t.string)',
  isexist:'lists_is_exist:function(t,e,n,i){var r=t.VALUE.toString()',
  modulo:'math_modulo:function(t,e,n,i){return t.DIVIDEND%t.DIVISOR}',
  add:'ADD:function(t){return t.A+t.B}',
  changevar:'change_variable:function(t,e,n,i){var r=t.valname',
};
for(const [k,v] of Object.entries(targets)) console.log(k.padEnd(10), String(s.split(v).length-1).padStart(3), v.length);
