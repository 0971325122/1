'use strict';
/*
 * PIXEL ARENA - 選角畫面的重點資訊（V0.55，public/js/pickinfo.js）。只看資料，不用開伺服器。
 * 新增正式角色忘了補選角資料，這裡會不過。畫面和流程在 test/client-smoke.js 的 pick 段。
 */
const fs = require('fs'), path = require('path');
const CH = require('../shared/characters.js'), R = require('../shared/roles.js'), W = require('../shared/weapons.js'), I = require('../public/js/pickinfo.js');
let bad = 0, n = 0;
function check(name, ok, info) { n++; if (!ok) bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + name + (!ok && info ? '　→ ' + info : '')); }

console.log('選角畫面的重點資訊');
const list = CH.visible(false), miss = list.filter((c) => !I.has(c.id));
check('每個正式角色都寫了選角資料（一句話、難度、長條、顏色）', miss.length === 0 && list.length >= 14, miss.map((c) => c.name).join('、'));
const wrong = list.filter((c) => { const q = I.get(c.id); return !(q.play && [...q.play].length <= 20 && [1, 2, 3].includes(q.hard) && [q.dmg, q.ctl, q.sup].every((v) => Number.isInteger(v) && v >= 1 && v <= 5) && /^#[0-9a-f]{6}$/i.test(q.tone) && /^#[0-9a-f]{6}$/i.test(q.key)); });
check('一句話 20 個字以內、難度 1～3、輸出／控制／輔助 1～5、顏色格式正確', wrong.length === 0, wrong.map((c) => c.name + '（' + [...I.get(c.id).play].length + ' 字）').join('、'));
check('每個正式角色都有定位（角色格的顏色、右邊的標籤看它）', list.every((c) => R.has(c)), list.filter((c) => !R.has(c)).map((c) => c.name).join('、'));
check('每個正式角色都有範例配置（第一次選他的時候帶這一套）', list.every((c) => W.LOADOUT.examples.some((e) => e.loadout.c === c.id)));
check('資料裡沒有不存在的角色', Object.keys(I.DATA).every((id) => CH.has(id) && !CH.get(id).test));
const all = CH.visible(true), out = [];
for (const c of all) for (const b of I.bars(c)) if (!(b.v >= 0 && b.v <= 1)) out.push(c.name + b.name);
check('五條長條都在 0～1 之間（含測試用角色）', out.length === 0 && I.bars(all[0]).map((b) => b.name).join() === '生命,速度,輸出,控制,輔助', out.join('、'));
const bar = (id, k) => I.bars(CH.get(id)).find((b) => b.id === k).v, by = (k) => list.slice().sort((a, b) => a.stats[k === 'hp' ? 'hp' : 'speed'] - b.stats[k === 'hp' ? 'hp' : 'speed']);
check('生命、速度照遊戲裡的數值排：誰高誰的長條就長', ['hp', 'spd'].every((k) => { const l = by(k); return l.every((c, i) => !i || bar(c.id, k) >= bar(l[i - 1].id, k)); }) && bar('goliath', 'hp') === 1);
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
check('大廳標題下面沒有寫死的版本號', !/V0\.\d/.test((html.match(/<div class="subtitle">[\s\S]*?<\/div>/) || [''])[0]));
const art = require('../tools/pick-art.js');
check('選角用的角色圖（public/art/pick.png）和現在的角色圖一樣；不一樣就重跑 node tools/pick-art.js', art.saved() === art.render().hash);
// ---- 選角動畫（第二批起）：檔案有沒有跟著畫的程式重做、大小、格式、時間表
const Stage = require('../tools/stage.js'), Anim = require('../public/js/pickanim.js'), ids = Stage.ids(), kb = (f) => fs.statSync(path.join(Stage.OUT, f)).size / 1024;
check('每個正式角色都有選角動畫，播放程式的名單和畫好的一致（之後加正式角色要一起畫）', ids.join() === Anim.IDS.slice().sort().join() && ids.every((id) => CH.has(id) && !CH.get(id).test) && CH.visible(false).every((c) => ids.indexOf(c.id) >= 0), ids.join() + ' / ' + Anim.IDS.join());
check('動畫檔是最新的；不是就重跑 node tools/stage.js', ids.every((id) => !Stage.stale(id)), ids.filter(Stage.stale).join('、'));
check('每個角色的動畫 500 KB 以內，靜止圖 30 KB 以內', ids.every((id) => kb(id + '.bin') <= 500 && kb(id + '-still.bin') <= 30), ids.map((id) => id + ' ' + Math.round(kb(id + '.bin')) + '／' + Math.round(kb(id + '-still.bin'))).join('、'));
check('檔案的內容：640×360、每秒 8 格，登場、停留、出戰三段接滿，12 階色階加代表色 5 階，每一段的第一格是整張', ids.every((id) => { const h = Stage.read(path.join(Stage.OUT, id + '.bin')), g = h.seg; return h.w === 640 && h.h === 360 && h.fps === 8 && g.in[0] === 0 && g.stay[0] === g.in[1] && g.out[0] === g.stay[0] + g.stay[1] && h.frames.length === g.out[0] + g.out[1] && h.ramp.length === 12 && h.key.length === 5 && [0, g.stay[0], g.out[0]].every((i) => h.frames[i][0] === 0 && h.frames[i][1] > 0); }));
check('長度剛好：登場 4～8 秒、停留 3～5 秒、出戰 2 秒以內（不拖進場的時間）', ids.every((id) => { const g = Stage.read(path.join(Stage.OUT, id + '.bin')).seg; return g.in[1] >= 32 && g.in[1] <= 64 && g.stay[1] >= 24 && g.stay[1] <= 40 && g.out[1] <= 16; }));
const src = fs.readFileSync(path.join(__dirname, '../public/js/audio.js'), 'utf8');
check('聲音的時間表：用到的音效都有、時間都在那一段裡面、每一段不超過三種', ids.every((id) => { const s = Anim.SOUND[id], g = Stage.read(path.join(Stage.OUT, id + '.bin')).seg; return s && s.amb && ['in', 'stay', 'out'].filter((k) => s[k]).every((k) => s[k].every((q) => q[0] < g[k][1] && new RegExp('\\n    ' + q[1] + ': function').test(src)) && new Set(s[k].map((q) => q[1])).size + 1 <= 4); }));
{ const L = new Uint8Array(640 * 360).map((_, i) => i % 640 / 640 * 255), A = new Uint8Array(640 * 360); A[1000] = 255; A[1001] = 5; const px = Anim.index(L, A, new Uint8Array(640 * 360)); check('亮度變成像素：0～11 階由暗到亮，代表色 12～16，很弱的代表色不算', px[0] === 0 && px[639] >= 10 && px[1000] === 16 && px[1001] < 12 && px.reduce((a, b) => Math.max(a, b)) === 16); }
console.log('\n結果：' + (n - bad) + ' 項通過，' + bad + ' 項失敗');
process.exit(bad ? 1 : 0);
