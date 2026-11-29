const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const keys=['set_variable_to','change_variable_by','"data_setvariableto"','VAR'];
for(const k of keys){
  let i=0,c=0;
  console.log('### '+k+' count='+(s.split(k).length-1));
  while((i=s.indexOf(k,i))>=0 && c<2){
    console.log('--- @'+i);
    console.log(s.slice(Math.max(0,i-500), i+900).replace(/\n/g,' '));
    i+=k.length;c++;
  }
  console.log();
}
