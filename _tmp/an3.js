const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function show(key,n=1,before=0,after=2600){
  let i=0,c=0;
  while((i=s.indexOf(key,i))>=0 && c<n){
    console.log('=== '+key+' ===');
    console.log(s.slice(i, i+after).replace(/\n/g,' '));
    console.log();
    i+=key.length;c++;
  }
}
show('step_call_domain_function=function',1,0,2400);
