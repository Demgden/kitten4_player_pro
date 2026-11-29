const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
console.log('valname 出现', s.split('valname').length-1);
let i=-1,c=0;
while((i=s.indexOf('valname',i+1))>=0 && c<3){
  console.log('--- @'+i);
  console.log(s.slice(Math.max(0,i-700), i+700).replace(/\n/g,' '));
  c++;
}
