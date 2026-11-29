const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');

// 找到 provider 的 domain_functions() 定义
let idx=s.indexOf('domain_functions:function');
if(idx<0) idx=s.indexOf('domain_functions=function');
console.log('idx',idx);
// 从该处括号匹配整个函数体
function matchBrace(str,start){
  let d=0,i=start;
  for(;i<str.length;i++){
    const c=str[i];
    if(c==='{')d++;
    else if(c==='}'){d--;if(d===0)return i;}
  }
  return -1;
}
const bodyStart=s.indexOf('{',idx);
const bodyEnd=matchBrace(s,bodyStart);
const body=s.slice(bodyStart,bodyEnd+1);
console.log('函数体长度',body.length);

// 找最后的顶层 return {
let last=-1,p=0;
for(let i=0;i<body.length;i++){const c=body[i];if(c==='{')p++;else if(c==='}')p--;else if(c==='r'&&p<=1&&body.startsWith('return{',i))last=i;}
console.log('return{ at',last);
const rs=body.indexOf('{',last);
const re=matchBrace(body,rs);
const obj=body.slice(rs,re+1);
console.log('对象长度',obj.length);

// 顶层键顺序
const keys=[];p=0;
let i=0;
const topKeys=[];
// 简单扫描：depth==1 时的 `,key:` 或 `{key:`
let depth=0;
for(i=0;i<obj.length;i++){
  const c=obj[i];
  if(c==='"'||c==="'"){ // 跳过字符串
    const q=c;i++;
    while(i<obj.length&&obj[i]!==q){if(obj[i]==='\\')i++;i++;}
    continue;
  }
  if(c==='{'||c==='('||c==='[')depth++;
  else if(c==='}'||c===')'||c===']')depth--;
  else if(depth===1&&(c===','||c==='{')){
    // 匹配 key:
    const m=/^,?\s*([A-Za-z_$][\w$]*)\s*:/.exec(obj.slice(i));
    if(m)topKeys.push(m[1]);
    else {
      const m2=/^,?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(obj.slice(i));
      if(m2)topKeys.push(m2[1]+'()');
    }
  }
}
console.log('顶层键数',topKeys.length);
console.log(topKeys.map((k,n)=>n+':'+k).join('  '));
