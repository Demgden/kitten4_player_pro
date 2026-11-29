const fs=require('fs');
const lines=fs.readFileSync('_tmp/domain.js','utf8').split('\n');
const [a,b]=process.argv.slice(2).map(Number);
for(let i=a;i<=b;i++) console.log(String(i).padStart(3)+'| '+lines[i]);
