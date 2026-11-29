const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function show(key,before,after,n){
  let i=-1,c=0;
  while((i=s.indexOf(key,i+1))>=0 && c<n){
    console.log('=== '+key+' #'+c+' @'+i+' ===');
    console.log(s.slice(Math.max(0,i-before), i+after).replace(/\n/g,' '));
    console.log();
    c++;
  }
}
console.log('domain_functions 出现', s.split('domain_functions').length-1);
show('domain_functions=',0,700,3);
show('domain_function_types',0,500,2);
