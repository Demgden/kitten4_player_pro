const fs=require('fs');
const lines=fs.readFileSync('_tmp/domain.js','utf8').split('\n');
const [a,b]=process.argv.slice(2).map(Number);
for(let i=a;i<=b;i++){
  const t=lines[i];
  console.log('--- '+i+' ---');
  for(let k=0;k<t.length;k+=170) console.log('  '+t.slice(k,k+170));
}
