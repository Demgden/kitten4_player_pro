'use strict';
/**
 * 加载阶段三处修复（针对官方 player_v2 bundle）：
 *
 *   1. 运行时错误处理器 mt()：冻结画面 + 独立窗口定位，手动「重新开始」才重置
 *      官方写法 `T.a.dispatch(Object(p.b)({content:"player_error_notice"}))` 调错了函数
 *      （p.b 是弹 toast 的普通函数，返回 undefined → dispatch(undefined) 抛
 *      `Actions must be plain objects`，把原始错误盖掉并打断加载流程）。
 *      现在改成：
 *        - 不调 ct()/不重置舞台：cancelAnimationFrame + rt=should_stop 把帧循环冻在报错那一刻，
 *          同时停掉音频；set_run_error/toast 都不再触发；
 *        - 调页面侧 window.__k4pShowRuntimeError(event)：errbridge.js 把错误事件发给主进程，
 *          由 main.js 新建独立错误窗口（/k4p/errview，errview.html + errview.js）展示
 *          角色 → 脚本/函数（含嵌套函数）→ 出错积木，以及列表项数等输入的完整积木结构；
 *        - 暴露 window.__k4pErrRestart()：点错误窗口「重新开始」时由主进程调用，走
 *          ct() → G.update() 清状态 → Lt() 重新开始；没有上报桥时退回旧的「toast + 重置」行为。
 *      （原二次异常修复也一并保留：原始错误照常 console.error，不再打断加载。）
 *
 *   2. provider 的 lists_get_value 不认 legacy 开关
 *      内核有两套域函数实现，运行时真正注册的是 3 参数 provider 那套；
 *      `legacy.lists_get_value_allow_return_undefined` 只写在 4 参数表和 OptiRunner 里，
 *      provider 版本永远抛 `lists_get_value_bad_index`。导致 `K4P_LEGACY_LIST=1` 实际不起作用。
 *      修复：provider 的 lists_get_value 在 `window.__k4pLegacyList` 为真时，越界返回 undefined。
 *
 *   3. 造型加载进度永远是 0/N
 *      reducer 支持 `kitten/cloud/set_loaded_images`，但没人 dispatch（官方把 creator 丢了），
 *      所以加载 2993 个造型的几十秒里界面上一直显示「正在加载图片资源(0/2993)」，看着像卡死。
 *      修复：在 `be()` 的每个造型完成回调里自增计数并节流（200ms）dispatch 进度。
 *
 *   4. 断网时含 MIDI 音乐的作品「打开作品失败」
 *      `init_midi_module` 要把 7 种乐器 × 22 个音 + obb 的音色 mp3 全部 Promise.all 拉完，
 *      任何一张拉不到就 reject → 整个作品加载失败。修复：catch 掉，跳过 MIDI 支持继续加载；
 *      音色库本身由 main.js 的 webRequest 重定向到 server.js /k4p/sf 缓存代理（下一次离线可用）。
 *
 * 用法：
 *   node tools/patch_loader.js apply
 *   node tools/patch_loader.js restore
 *   node tools/patch_loader.js status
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
    name: '错误处理器 mt：冻结报错画面 + 弹窗定位，重新开始才重置',
    old: "function mt(t){ct(),T.a.get_store().dispatch(Object(N.c)(!0)),T.a.dispatch(Object(p.b)({content:\"player_error_notice\"})),console.error(t)}",
    new: "function mt(t){try{console.error(t);if(\"function\"==typeof window.__k4pShowRuntimeError){try{window.cancelAnimationFrame(H),H=void 0,rt=z.should_stop,window.__k4pErrFrozen=!0}catch(e){}try{R.AudioPlayer.stop_all_audio(),T.a.get_state().midi_state.use_midi&&X.midi_module.get_df_module&&X.midi_module.get_df_module().midiPlayer.midiStop(\"all\")}catch(e){}window.__k4pErrRestart=function(){try{window.__k4pErrFrozen=!1;try{T.a.get_store().dispatch(Object(N.c)(!1))}catch(e){}try{yt()&&ct()}catch(e){}try{G.update()}catch(e){}try{Object(V.g)(V.a.RESET)}catch(e){}try{Lt()}catch(e){console.error(\"[k4p:err] restart\",e)}}catch(e){console.error(\"[k4p:err] restart\",e)}};window.__k4pShowRuntimeError(t)}else ct(),T.a.get_store().dispatch(Object(N.c)(!0)),Object(p.b)({content:\"player_error_notice\"})}catch(e){try{console.error(e)}catch(_){}}}",
    tag: 'window.__k4pErrFrozen=!0',
  },
  {
    name: 'provider lists_get_value 认 __k4pLegacyList',
    old: 'lists_get_value:function(e,n,r){var a=e.VAR;o(a);var s=e.INDEX;if("last"===e.TYPE&&(s=a.length),!i.isFinite(s))throw t.get_heart().create_domain_function_error({namespace:"",id:"invaild_list_index"});if(0===s)throw t.get_heart().create_domain_function_error({namespace:"",id:"lists_get_value_bad_index",messages:{index:e.INDEX}});var c=a[s=s>0?s-1:a.length+s];if(null==c)throw t.get_heart().create_domain_function_error({namespace:"",id:"lists_get_value_bad_index",messages:{index:e.INDEX}});return c}',
    new: 'lists_get_value:function(e,n,r){var a=e.VAR;o(a);var s=e.INDEX;if("last"===e.TYPE&&(s=a.length),!i.isFinite(s)){if(window.__k4pLegacyList)return;throw t.get_heart().create_domain_function_error({namespace:"",id:"invaild_list_index"})}if(0===s){if(window.__k4pLegacyList)return;throw t.get_heart().create_domain_function_error({namespace:"",id:"lists_get_value_bad_index",messages:{index:e.INDEX}})}var c=a[s=s>0?s-1:a.length+s];if(null==c){if(window.__k4pLegacyList)return;throw t.get_heart().create_domain_function_error({namespace:"",id:"lists_get_value_bad_index",messages:{index:e.INDEX}})}return c}',
    tag: 'if(null==c){if(window.__k4pLegacyList)return;throw',
  },
  {
    name: '造型加载进度计数（loaded_images）',
    old:
      'case 0:return n=Gt(e.styles,e.actors,e.scenes,e.style_collections),t.next=3,Promise.all(p()(n,function(){var t=r()(a.a.mark(function t(e){return a.a.wrap(function(t){for(;;)switch(t.prev=t.next){case 0:return e.url,t.next=3,ue(function(){return Ft(e)});case 3:case"end":return t.stop()}},t)}));return function(e){return t.apply(this,arguments)}}()));',
    new:
      'case 0:try{window.__k4pImgP={n:0,t:0},rt.a.get_store().dispatch({type:"kitten/cloud/set_loaded_images",payload:0})}catch(x){}return n=Gt(e.styles,e.actors,e.scenes,e.style_collections),t.next=3,Promise.all(p()(n,function(){var t=r()(a.a.mark(function t(e){return a.a.wrap(function(t){for(;;)switch(t.prev=t.next){case 0:return t.next=3,ue(function(){return Ft(e).then(function(r){try{var K=window.__k4pImgP||(window.__k4pImgP={n:0,t:0});K.n++;var N2=Date.now();N2-K.t>200&&(K.t=N2,rt.a.get_store().dispatch({type:"kitten/cloud/set_loaded_images",payload:K.n}))}catch(x){}return r})});case 3:case"end":return t.stop()}},t)}));return function(e){return t.apply(this,arguments)}}()));',
    tag: 'window.__k4pImgP||(window.__k4pImgP={n:0,t:0})',
  },
  {
    name: 'MIDI 音色库初始化失败不再让整个作品「打开作品失败」（离线场景）',
    old: 'return t.next=3,Object(F.init_midi_module)(n.midimusic).then(function(){Y=!0,U.a.dispatch(Object(F.action_use_midi)(!0))});case 3:',
    new: 'return t.next=3,Object(F.init_midi_module)(n.midimusic).then(function(){Y=!0,U.a.dispatch(Object(F.action_use_midi)(!0))}).catch(function(e){console.warn("[k4p:midi] 音色库初始化失败，跳过 MIDI 支持",e&&e.message)});case 3:',
    tag: '.catch(function(e){console.warn("[k4p:midi] 音色库初始化失败，跳过 MIDI 支持"',
  },
];

function status() {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  return {
    file: path.basename(file),
    backup: fs.existsSync(file + '.loader_orig'),
    rows: PATCHES.map((p) => ({ name: p.name, applied: src.includes(p.tag) })),
  };
}

function apply() {
  const file = findBundle();
  if (!fs.existsSync(file + '.loader_orig')) fs.copyFileSync(file, file + '.loader_orig');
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
  if (!fs.existsSync(file + '.loader_orig')) throw new Error('没有 .loader_orig 备份');
  fs.copyFileSync(file + '.loader_orig', file);
  console.log('已还原:', path.basename(file));
}

if (require.main === module) {
  const cmd = process.argv[2] || 'status';
  if (cmd === 'apply') apply();
  else if (cmd === 'restore') restore();
  else if (cmd === 'status') console.log(JSON.stringify(status(), null, 2));
  else { console.error('用法: node tools/patch_loader.js apply|restore|status'); process.exit(1); }
}
module.exports = { PATCHES };
