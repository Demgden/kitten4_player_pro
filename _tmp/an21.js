const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function mod(id,len){ const k='"'+id+'":function(t,e,n){'; const i=s.indexOf(k); console.log('=== '+id+' @'+i+' ===');
  if(i<0){console.log('not found');return;} console.log(s.slice(i, i+len).replace(/\n/g,' ')); console.log(); }
mod('Y+p1',1800);
mod('cTbS',1600);
