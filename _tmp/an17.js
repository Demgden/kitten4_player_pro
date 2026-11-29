const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
const start=s.indexOf('e.get_domain_functions=function');
console.log('start',start);
// 找结尾：向后找 e.get_ 形式的下一处导出
let end=start;
for(let k=0;k<40;k++){ const e=s.indexOf('e.get_',end+20); if(e<0)break; if(e>start+80000)break; end=e; }
console.log('end',end,'len',end-start);
let seg=s.slice(start,end);
// 拆分可读：键:function 前换行
let out=seg.replace(/\},([a-zA-Z_$][\w$]*):function/g,'},\n$1:function')
            .replace(/\},([a-zA-Z_$][\w$]*):/g,'},\n$1:')
            .replace(/;(?=[a-zA-Z_$][\w$]*:function)/g,';\n');
fs.writeFileSync('_tmp/domain.js',out);
console.log('lines', out.split('\n').length, 'size', (out.length/1024).toFixed(1)+'KB');
