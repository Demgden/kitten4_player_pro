const fs=require('fs');
const f='src/player/build/player_v2.2d180c468559fbd29528.js';
const s=fs.readFileSync(f,'utf8');
function show(key,before=80,after=1500){
  let i=0,n=0;
  while((i=s.indexOf(key,i))>=0 && n<3){
    console.log('=== '+key+' @'+i+' ===');
    console.log(s.slice(Math.max(0,i-before), i+after).replace(/\n/g,' '));
    console.log();
    i+=key.length;n++;
  }
}
show('compile_repeat_n_times=function',0,1400);
show('compile_repeat_forever=function',0,900);
