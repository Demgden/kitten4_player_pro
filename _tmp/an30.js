const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const cands={
  isexistLocal:'lists_is_exist:function(t,e,n,i)',
  isexistCloud:'lists_is_exist:function(t){var e=t.VAR',
  orp:'OR:function(t){return t.A||t.B}',
  neq:'NEQ:function(t){return!o(t.A,t.B)}',
};
for(const [k,v] of Object.entries(cands)){
  const n=s.split(v).length-1;
  console.log(k.padEnd(16), n);
  if(n===1){const i=s.indexOf(v); console.log('  ', JSON.stringify(s.slice(i,i+260)));}
}
