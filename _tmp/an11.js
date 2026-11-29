const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const keys=['logic_and','logic_or','logic_not','"and"','and:function','or:function','not:function','equals:function','lt:function','compare'];
for(const k of keys) console.log(k.padEnd(16), s.split(k).length-1);
