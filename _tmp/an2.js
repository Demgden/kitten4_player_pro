const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function show(key,n=2,before=100,after=1400){
  let i=0,c=0;
  while((i=s.indexOf(key,i))>=0 && c<n){
    console.log('=== '+key+' @'+i+' ===');
    console.log(s.slice(Math.max(0,i-before), i+after).replace(/\n/g,' '));
    console.log();
    i+=key.length;c++;
  }
}
show('program_counter:',2,400,1200);
show('opt_params=function',1,0,600);
show('compile_params=function',1,0,1500);
