const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function show(key,before,after,n){
  let i=-1,c=0;
  while((i=s.indexOf(key,i+1))>=0 && c<n){
    console.log('=== '+key+' @'+i+' ===');
    console.log(s.slice(Math.max(0,i-before), i+after).replace(/\n/g,' '));
    console.log();
    c++;
  }
}
show('get_domain_functions=function',0,1200,3);
show('load_domain_functions=function',0,1200,3);
