const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const keys=['AND:','OR:','NOT:','LT:','EQ:','ADD:','DIVIDE:','MULTIPLY:','GTE:','LTE:','NEQ:','GT:','MOD:','ROUND:','ABS:','JOIN:','LETTER_OF:','LENGTH:'];
for(const k of keys){
  const c=s.split(k).length-1;
  if(c) console.log(k.padEnd(12), c);
}
