const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function mb(str,st){let d=0;for(let i=st;i<str.length;i++){const c=str[i];if(c==='{')d++;else if(c==='}'){d--;if(!d)return i;}}return -1;}
function all(name){
  const re=new RegExp(name.replace(/[$]/g,'\\$')+':function\\(([^)]*)\\)','g');
  let m,out=[];
  while((m=re.exec(s))){
    const bs=s.indexOf('{',m.index+name.length);
    const be=mb(s,bs);
    out.push({at:m.index,args:m[1],src:s.slice(m.index,be+1)});
  }
  return out;
}
for(const n of ['lists_replace','lists_is_exist','math_arithmetic','change_variable','lists_get_value','logic_compare']){
  console.log('##### '+n);
  for(const x of all(n)) console.log('  ['+x.args+'] @'+x.at+'\n    '+x.src.slice(0,400)+'\n');
}
