const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const st=1644694;
console.log(s.slice(st-2600, st+80).replace(/\n/g,' '));
