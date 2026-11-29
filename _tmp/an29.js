const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
for(const k of ['logic_operation:function','logic_compare:function','math_arithmetic:function','change_variable:function','variables_get:function','lists_append:function']){
  let i=-1,pos=[];
  while((i=s.indexOf(k,i+1))>=0) pos.push(i);
  console.log(k.padEnd(28), pos.join(', '));
}
console.log('\n--- 数值分派 f 的定义（找 __k4native）---');
let j=s.indexOf('__k4native');
console.log('@'+j, JSON.stringify(s.slice(Math.max(0,j-260), j+120)));
