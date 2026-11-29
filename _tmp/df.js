const fs=require('fs');
const s=fs.readFileSync('src/player/build/player_v2.2d180c468559fbd29528.js','utf8');
function matchBrace(str,start){let d=0;for(let i=start;i<str.length;i++){const c=str[i];if(c==='{'){d++;}else if(c==='}'){d--;if(d===0)return i;}}return -1;}
const body=s.slice(1644700,1652400);
const bs=2403, be=matchBrace(body,bs);
const obj=body.slice(bs,be+1);
const KEYS=['text_indexOf','text_append','text_implicit','text_join','text_length','text_select','text_contain','logic_operation','logic_negate','logic_boolean','logic_compare','math_arithmetic','math_number_property','divisible_by','math_modulo','math_trig','math_single','math_round','get_time','get_cur_frames','variables_get','variables_set','self_broadcast','when','wait','change_variable','random','lists_get','lists_append','lists_delete','lists_insert_value','lists_replace','lists_get_value','lists_is_exist','lists_index_of','lists_length','calculate','lists_copy','text_split','multiline_text','default_value'];
const out={};
for(const k of KEYS){
  const re=new RegExp('(^|[,{])'+k.replace(/[$]/g,'\\$')+'\\s*:\\s*(function)');
  const m=re.exec(obj);
  if(!m){out[k]='<<not found>>';continue;}
  const fstart=obj.indexOf('function',m.index+1);
  const b0=obj.indexOf('{',fstart);
  const b1=matchBrace(obj,b0);
  out[k]=obj.slice(fstart,b1+1);
}
if(require.main===module){
  const names=process.argv.slice(2);
  for(const n of names){console.log('### '+n);console.log(out[n]);console.log();}
}
module.exports=out;
