'use strict';
/**
 * 变量/列表显示控件（舞台监视器）同步优化（针对官方 player_v2 bundle）：
 *
 * 背景：数值长尾（如 -800.000000000002）会让「引擎与调度」暴涨，原因不在脚本而在每帧
 *   RuntimeManager.update() 末尾 after_update flush 变量/列表更新事件 →
 *   播放器对**所有**变量/列表控件调 set_value / update_values（不看控件是否可见）。
 *   浮点长尾每帧字符串都变 → PIXI Text 每帧重画，且字符串更长（实测单个控件 5.6 倍）。
 *
 * 改 4 处（全在播放器侧，不改作品语义）：
 *   1. update_variables：控件 hidden（visible===false）时只记 __k4pPend，不调 set_value
 *   2. update_lists：列表控件 hidden 时只记 __k4pPend，不调 update_values
 *   3. 控件基类 set_visible：从隐藏切到显示时，若有 __k4pPend 立刻补一次 set_value / update_values
 *   4. VariableWidget.set_value：先用 String(t) 比较（原来拿 string 和 number 用 === 永远不等），
 *      同字符串直接返回，省掉 PIXI Text 赋值走一遍
 *
 * 用法：
 *   node tools/patch_widget.js apply
 *   node tools/patch_widget.js restore
 *   node tools/patch_widget.js status
 */
const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'src', 'player', 'build');

function findBundle() {
  const f = fs.readdirSync(BUILD).find((x) => /^player_v2\..*\.js$/.test(x));
  if (!f) throw new Error('找不到 player_v2.*.js');
  return path.join(BUILD, f);
}

const PATCHES = [
  {
    name: 'update_variables 跳过隐藏变量控件（存 pending）',
    old: 'update_variables",value:function(t){var e=this.core.components.get_draggable_container();e&&p()(t,function(t,n){var i;null===(i=e.get_variable(n))||void 0===i||i.set_value(t)})}',
    new: 'update_variables",value:function(t){var e=this.core.components.get_draggable_container();e&&p()(t,function(t,n){var i;null===(i=e.get_variable(n))||void 0===i||(!1===i.visible?i.__k4pPend=t:(i.__k4pPend=void 0,i.set_value(t)))})}',
    tag: '!1===i.visible?i.__k4pPend=t:(i.__k4pPend=void 0,i.set_value(t))',
  },
  {
    name: 'update_lists 跳过隐藏列表控件（存 pending）',
    old: 'update_lists",value:function(t){var e=this.core.components.get_draggable_container();e&&p()(t,function(t,n){var i;null===(i=e.get_list(n))||void 0===i||i.update_values(t)})}',
    new: 'update_lists",value:function(t){var e=this.core.components.get_draggable_container();e&&p()(t,function(t,n){var i;null===(i=e.get_list(n))||void 0===i||(!1===i.visible?i.__k4pPend=t:(i.__k4pPend=void 0,i.update_values(t)))})}',
    tag: '!1===i.visible?i.__k4pPend=t:(i.__k4pPend=void 0,i.update_values(t))',
  },
  {
    name: '控件 set_visible 显示时补刷 pending 值',
    old: 'set_draggable(t){this.is_draggable=t,this.emit_event("change",{draggable:this.is_draggable})}set_visible(t){this.visible=t,this.emit_event("change",{visible:this.visible})}',
    new: 'set_draggable(t){this.is_draggable=t,this.emit_event("change",{draggable:this.is_draggable})}set_visible(t){this.visible=t,this.emit_event("change",{visible:this.visible});if(t&&void 0!==this.__k4pPend){var P=this.__k4pPend;this.__k4pPend=void 0;"function"==typeof this.set_value?this.set_value(P):"function"==typeof this.update_values&&this.update_values(P)}}',
    tag: 'if(t&&void 0!==this.__k4pPend){var P=this.__k4pPend',
  },
  {
    name: 'VariableWidget.set_value 字符串比较再赋值',
    old: 'set_value(t){if(this.value.text===t)return;const e=this.value.width;this.value.text=t,this.value.width!==e&&this.get_painter().repaint()}',
    new: 'set_value(t){var s=""+t;if(this.value.text===s)return;const e=this.value.width;this.value.text=s,this.value.width!==e&&this.get_painter().repaint()}',
    tag: 'set_value(t){var s=""+t;if(this.value.text===s)return;const e=this.value.width;',
  },
];

function status() {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  return {
    file: path.basename(file),
    backup: fs.existsSync(file + '.widget_orig'),
    rows: PATCHES.map((p) => ({ name: p.name, applied: src.includes(p.tag) })),
  };
}

function apply() {
  const file = findBundle();
  if (!fs.existsSync(file + '.widget_orig')) fs.copyFileSync(file, file + '.widget_orig');
  let src = fs.readFileSync(file, 'utf8');
  for (const p of PATCHES) {
    if (src.includes(p.tag)) { console.log('已应用，跳过:', p.name); continue; }
    const n = src.split(p.old).length - 1;
    if (n !== 1) throw new Error(`锚点不唯一：${p.name}（命中 ${n} 次）`);
    src = src.replace(p.old, p.new);
    console.log('已应用:', p.name);
  }
  fs.writeFileSync(file, src);
}

function restore() {
  const file = findBundle();
  if (!fs.existsSync(file + '.widget_orig')) throw new Error('没有 .widget_orig 备份');
  fs.copyFileSync(file + '.widget_orig', file);
  console.log('已还原:', path.basename(file));
}

if (require.main === module) {
  const cmd = process.argv[2] || 'status';
  if (cmd === 'apply') apply();
  else if (cmd === 'restore') restore();
  else if (cmd === 'status') console.log(JSON.stringify(status(), null, 2));
  else { console.error('用法: node tools/patch_widget.js apply|restore|status'); process.exit(1); }
}
module.exports = { PATCHES };
