const fs=require('fs');
const lines=fs.readFileSync('_tmp/domain.js','utf8').split('\n');
lines.forEach((l,i)=>{
  const k=(l.match(/^([a-zA-Z_$][\w$]*):/)||[])[1]||'(cont)';
  console.log(String(i).padStart(3), k.padEnd(34), String(l.length).padStart(6));
});
