const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
console.log(s.slice(1644700, 1644700+1200));
console.log('\n.......TAIL.......\n');
console.log(s.slice(1651200, 1652320));
