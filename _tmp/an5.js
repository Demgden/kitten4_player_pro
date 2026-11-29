const fs=require('fs');
const s=fs.readFileSync('_probe/scripts.txt','utf8');
const cnt=(re)=>(s.match(re)||[]).length;
console.log('总长', (s.length/1e6).toFixed(2)+'MB');
console.log('optifun 数', cnt(/function optifun\(X\)/g));
console.log('X.DA[n] = {} 参数对象分配', cnt(/X\.DA\[\d+\] = \{\}/g));
console.log('X.DB[g]=n 骨架写', cnt(/X\.DB\[\d+\]=\d+/g));
console.log('X.EC 让出点', cnt(/X\.EC\(/g));
console.log('X.AB 域函数调用', cnt(/X\.AB\(/g));
console.log('X.EA 迭代让出', cnt(/X\.EA\(/g));
console.log('while (true)', cnt(/while \(true\)/g));
console.log("['times']", cnt(/\['times'\]/g));
console.log("裸 X.DA[n]; 读", cnt(/X\.DA\[\d+\];/g));
// 找一段 repeat_n_times
let i=s.indexOf("REPEAT_N_TIMES");
console.log('\n=== REPEAT_N_TIMES 片段 ===');
console.log(s.slice(i-300, i+1200));
