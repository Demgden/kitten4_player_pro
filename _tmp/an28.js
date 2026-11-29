const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
console.log('get_domain_functions 调用/引用', s.split('get_domain_functions').length-1);
let i=-1,n=0;
while((i=s.indexOf('get_domain_functions',i+1))>=0 && n<8){
  console.log('@'+i, JSON.stringify(s.slice(Math.max(0,i-120), i+120)));
  n++;
}
console.log('\n--- 数值分派 f 定义位置 ---');
let j=s.indexOf('function f(t,e,n){try{');
console.log('@'+j, j>0? JSON.stringify(s.slice(j,j+200)):'');
