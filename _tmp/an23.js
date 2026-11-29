const fs=require('fs');
const s=fs.readFileSync('src/player/build/vendors.d00f4bd454a6352e9d71.js','utf8');
let i=s.indexOf('"Y+p1"');
console.log('@'+i);
console.log(s.slice(i, i+1500).replace(/\n/g,' '));
