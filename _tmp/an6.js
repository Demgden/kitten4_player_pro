const fs=require('fs');
const s=fs.readFileSync('_probe/scripts.txt','utf8');
function seg(key,before,after,n){
  let i=-1,c=0;
  while((i=s.indexOf(key,i+1))>=0 && c<n){
    console.log('=== '+key+' #'+c+' ===');
    console.log(s.slice(Math.max(0,i-before), i+after));
    console.log();
    c++;
  }
}
seg("['times']",700,700,1);
seg('while (true)',300,900,2);
