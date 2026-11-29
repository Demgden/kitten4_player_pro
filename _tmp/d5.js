const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function matchBrace(str,start){let d=0;for(let i=start;i<str.length;i++){const c=str[i];if(c==='{')d++;else if(c==='}'){d--;if(d===0)return i;}}return -1;}
const at=1644700;
const bs=s.indexOf('{',at);
const be=matchBrace(s,bs);
const body=s.slice(bs,be+1);
// 找顶层 return {
let last=-1,depth=0;
for(let i=0;i<body.length;i++){
  const c=body[i];
  if(c==='{')depth++;else if(c==='}')depth--;
  else if(depth===1&&body.startsWith('return{',i))last=i;
}
console.log('return at',last);
const rs=body.indexOf('{',last);
const re=matchBrace(body,rs);
const obj=body.slice(rs,re+1);
function keys(obj){
  const out=[];let depth=0;
  const add=(from)=>{
    const m=/^[A-Za-z_$][\w$]*\s*:/.exec(obj.slice(from));
    if(m) out.push(m[0].replace(/\s*:$/,''));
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
const k=keys(obj);
console.log('键数',k.length);
k.forEach((x,i)=>console.log(i+'  '+x));
