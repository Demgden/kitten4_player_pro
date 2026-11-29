const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const keys=['text_indexOf:function','text_length:function','text_select:function','lists_is_exist:function','math_modulo:function','change_variable:function','ADD:function(t){return t.A+t.B}','AND:function','OR:function','EQ:function'];
for(const k of keys){
  const i=s.indexOf(k);
  console.log('### '+k);
  console.log(JSON.stringify(s.slice(i, i+330)));
  console.log();
}
