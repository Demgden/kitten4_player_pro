const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function matchBrace(str,start){let d=0;for(let i=start;i<str.length;i++){const c=str[i];if(c==='{')d++;else if(c==='}'){d--;if(d===0)return i;}}return -1;}
const re=/domain_functions\s*[:=]\s*function/g;
let m,res=[];
while((m=re.exec(s))){
  const bs=s.indexOf('{',m.index);
  const be=matchBrace(s,bs);
  res.push({at:m.index,len:be-bs+1});
}
res.sort((a,b)=>b.len-a.len);
console.log(res.slice(0,6));
