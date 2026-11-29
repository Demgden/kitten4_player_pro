const fs=require('fs');
const s=fs.readFileSync('_probe/scripts.txt','utf8');
const re=/X\.DA\[(\d+)\] = \{\};(?:[^}]{0,400}?)X\.AB\('[^']*', (\d+),/g;
let m, hist={}, sample={};
while((m=re.exec(s))){
  const t=m[2]; hist[t]=(hist[t]||0)+1;
  if(!sample[t]) sample[t]=m[0].slice(0,300);
}
const rows=Object.entries(hist).sort((a,b)=>b[1]-a[1]).slice(0,8);
for(const [t,c] of rows) console.log('type',t.padStart(4),String(c).padStart(6),'\n   ',sample[t].replace(/\s+/g,' '),'\n');
