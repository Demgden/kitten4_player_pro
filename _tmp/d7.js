const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function matchBrace(str,start){let d=0;for(let i=start;i<str.length;i++){const c=str[i];if(c==='}'){d--;if(d===0)return i;}else if(c==='{')d++;}return -1;}
const start=1644700, end=1652320;
const body=s.slice(start,end);
// 找赋值给 v 的对象字面量： var ... v={...}  或 ,v={
let at=-1;
const re=/[,;\s]v=\{/g; let m;
while((m=re.exec(body))){ at=m.index+m[0].length-1; }
console.log('v={ at',at, JSON.stringify(body.slice(at-12,at+60)));
const bs=at, be=matchBrace(body,bs);
const obj=body.slice(bs,be+1);
console.log('obj len',obj.length);
function topKeys(obj){
  const out=[];let depth=0;
  const add=(from)=>{
    const m=/^\s*([A-Za-z_$][\w$]*)\s*:/.exec(obj.slice(from));
    if(m) out.push(m[1]);
  };
  add(1);
  for(let i=0;i<obj.length;i++){
    const c=obj[i];
    if(c==='"'||c==="'"||c==='`'){const q=c;i++;while(i<obj.length&&obj[i]!==q){if(obj[i]==='\\')i++;i++;}continue;}
    if(c==='{'||c==='('||c==='[')depth++;
    else if(c==='}'||c===')'||c===']')depth--;
    else if(c===','&&depth===1)add(i+1);
  }
  return out;
}
const k=topKeys(obj);
console.log('键数',k.length);
k.forEach((x,i)=>console.log(String(i).padStart(3),x));
