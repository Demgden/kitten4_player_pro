const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
for(const id of ['Y+p1','cTbS']){
  let i=-1,n=0;
  while((i=s.indexOf(id,i+1))>=0 && n<4){ console.log(id,'@'+i, JSON.stringify(s.slice(i-40,i+60))); n++; }
  console.log();
}
