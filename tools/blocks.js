'use strict';
/**
 * 读 .bcm4 里的"源码"（部署格式：compile_result[].compiled_block_map + procedures）
 *
 *   node tools/blocks.js <作品> --list                 列出角色
 *   node tools/blocks.js <作品> --actor=386            这个角色的所有根脚本 + 自制积木名
 *   node tools/blocks.js <作品> --actor=386 --proc=pcStep   只打某个自制积木的树
 *   node tools/blocks.js <作品> --actor=386 --max=600   节点上限（默认 300）
 *
 * 注意：线上作品（以及这份 4.11.20 的）里没有原始 blocks，只有编译后的积木树；
 * 积木的类型名和参数都还在，读起来和积木一一对应。
 */
const fs = require('fs');

const file = process.argv[2];
const opt = { actor: '', proc: '', list: false, max: 300 };
for (const a of process.argv.slice(3)) {
  if (a === '--list') opt.list = true;
  else if (a.startsWith('--actor=')) opt.actor = a.slice(8);
  else if (a.startsWith('--proc=')) opt.proc = a.slice(7);
  else if (a.startsWith('--max=')) opt.max = Number(a.slice(6));
}
if (!file || (!opt.list && !opt.actor)) {
  console.error('用法: node tools/blocks.js <作品.bcm4> --list | --actor=名字 [--proc=名字] [--max=300]');
  process.exit(1);
}

const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const actors = d.theatre.actors || {};
const byName = {};
for (const k of Object.keys(actors)) {
  const a = actors[k];
  byName[a.name || k] = a;
}

if (opt.list) {
  const rows = Object.keys(byName).map((nm) => {
    const a = byName[nm];
    const p = (d.compile_result || []).find((x) => x.id === (a.id || nm));
    return { nm, id: a.id || nm, procs: p ? Object.keys(p.procedures || {}).length : 0, roots: p ? Object.keys(p.compiled_block_map || {}).length : 0 };
  });
  rows.sort((x, y) => y.procs - x.procs || y.roots - x.roots);
  console.log('角色数:', rows.length);
  for (const r of rows) if (r.procs || r.roots) console.log('  ' + r.nm.padEnd(22) + ' 自制积木 ' + String(r.procs).padStart(3) + '  根脚本 ' + String(r.roots).padStart(2) + '  id ' + r.id);
  process.exit(0);
}

const a = byName[opt.actor];
if (!a) { console.log('没有这个角色:', opt.actor, '\n可选:', Object.keys(byName).slice(0, 12).join(', ')); process.exit(1); }
const prog = (d.compile_result || []).find((x) => x.id === (a.id || opt.actor));
if (!prog) { console.log('compile_result 里没有这个角色'); process.exit(1); }

let count = 0;
const fmtVal = (v) => {
  if (!v || typeof v !== 'object') return JSON.stringify(v);
  if (!v.type) return Object.keys(v).map((k) => k + '=' + fmtVal(v[k])).join(',');
  const p = v.params || {};
  const first = p.TEXT !== undefined ? p.TEXT : p.NUM !== undefined ? p.NUM : p.VAR !== undefined ? p.VAR
    : p.param_name !== undefined ? p.param_name : p.MESSAGE !== undefined ? p.MESSAGE : p.PROCEDURE !== undefined ? p.PROCEDURE
    : p.VALUE !== undefined ? fmtVal(p.VALUE) : p.style_id !== undefined ? p.style_id : '';
  return v.type + (first !== '' && first !== undefined ? '(' + first + ')' : '');
};
const fmtParams = (p) => {
  const out = [];
  for (const k of Object.keys(p || {})) if (k !== 'MESSAGE' && k !== 'PROCEDURE') out.push(k + '=' + fmtVal(p[k]));
  return out.length ? ' ' + out.join(' ') : '';
};

function dump(n, ind, seen) {
  if (!n || typeof n !== 'object' || count > opt.max) return;
  if (seen.has(n)) return;
  seen.add(n);
  count++;
  const p = n.params || {};
  const tag = p.message && p.message.params && p.message.params.MESSAGE ? ' msg=' + p.message.params.MESSAGE : '';
  console.log(ind + (n.type || '?') + fmtParams(p) + tag);
  for (const k of Object.keys(n)) {
    if (['type', 'params', 'id', 'kind', 'next_block'].includes(k)) continue;
    const v = n[k];
    if (Array.isArray(v)) {
      const objs = v.filter((x) => x && typeof x === 'object' && x.type);
      if (objs.length) { console.log(ind + ' ' + k + ':'); for (const o of objs) dump(o, ind + '   ', seen); }
    } else if (v && typeof v === 'object' && v.type) {
      console.log(ind + ' ' + k + ':');
      dump(v, ind + '   ', seen);
    } else if (v && typeof v === 'object') {
      const subs = Object.keys(v).filter((kk) => v[kk] && v[kk].type);
      if (subs.length) {
        console.log(ind + ' ' + k + ':');
        for (const kk of subs) { console.log(ind + '   ' + kk + ':'); dump(v[kk], ind + '      ', seen); }
      }
    }
  }
  if (n.next_block) dump(n.next_block, ind, seen);
}

if (opt.proc) {
  const node = (prog.procedures || {})[opt.proc];
  if (!node) { console.log('没有这个自制积木:', opt.proc, '\n可选:', Object.keys(prog.procedures || {}).join(' ')); process.exit(1); }
  console.log('角色 ' + opt.actor + ' / 自制积木 ' + opt.proc);
  dump(node, '', new Set());
  console.log('\n(节点数 ' + count + ')');
} else {
  const procs = Object.keys(prog.procedures || {});
  console.log('角色 ' + opt.actor + '  自制积木 ' + procs.length + ' 个、根脚本 ' + Object.keys(prog.compiled_block_map).length + ' 个');
  if (procs.length) console.log('自制积木: ' + procs.join(' '));
  for (const rid of Object.keys(prog.compiled_block_map)) {
    console.log('\n===== 根脚本 ' + rid + ' =====');
    dump(prog.compiled_block_map[rid], '', new Set());
  }
  console.log('\n(节点数 ' + count + ')');
}
