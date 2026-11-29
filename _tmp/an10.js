const fs=require('fs');
const s=fs.readFileSync('_probe/scripts.txt','utf8');
// X.AB('bid', <typeIdx>, ...)
const m=s.match(/X\.AB\('[^']*', (\d+),/g)||[];
const hist={};
for(const x of m){const t=+x.match(/, (\d+),/)[1];hist[t]=(hist[t]||0)+1;}
const tot=m.length;
const rows=Object.entries(hist).sort((a,b)=>b[1]-a[1]).slice(0,15);
console.log('X.AB 总数', tot);
for(const [t,c] of rows) console.log('type', String(t).padStart(4), String(c).padStart(6), (c/tot*100).toFixed(1)+'%');
console.log('\nset_variable(23)', hist[23]||0, 'change_variable(30)', hist[30]||0);
console.log('两者合计', ((hist[23]||0)+(hist[30]||0)), ((hist[23]||0)+(hist[30]||0))/tot*100|0, '%');
