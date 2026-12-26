'use strict';
/*
 * PIXEL ARENA - 一次跑完所有伺服器端的自動測試（npm test）
 *   1. tools/check-map.js   五張地圖的資料檢查
 *   2. test/v03-skills.js   保留下來的武器技能（V0.3 做的，V0.7 起放進角色的 Q／E／C）：拳頭五個技能、抽筋剝皮、瞄準眉心、冷卻跟著玩家
 *      test/v04-characters.js V0.4／V0.7 角色系統：角色設定檔、配置（角色＋裝備＋投擲物）、舊配置轉換、生命／移速／體力、Q／E／C 的角色技能
 *      test/v041-blade.js     測試用角色「利刃」：開關、專屬武器、坍縮恐懼、死亡黑霧
 *      test/v05-vampire.js    V0.5 角色「吸血鬼」：被動「血之歡喜」的層數、三段增益、三段減益，主動「永恆血夜」
 *      test/v06-wendigo.js    V0.6 角色「溫迪戈」：戟與盾（舉盾免疫）、被動「不屈」「食人巫術」、主動「毀滅之戟」
 *      test/v071-vampire.js   V0.7.1 吸血鬼更新：兩把武器（利爪、夜宴）、技能跟著武器（猩紅之爪、體液循環、飢餓狂暴）、永恆血夜在 C
 *      test/v072-wendigo.js   V0.7.2 溫迪戈更新：舉盾 220°、被動「無止境的飢餓」四級成長、E 主動食人巫術、C 超速進擊（盾擊）、電腦對手
 *      test/v08-lich.js       V0.8 角色「巫妖」：卷軸與咒印、陰影分身、兩套技能組（共用冷卻）、六個技能、空間巫術、電腦對手
 *      test/v081-balance.js   V0.8.1 吸血鬼與溫迪戈平衡調整：舉盾只擋普攻和子彈、毀滅之戟、利爪、血液擴散、杯中滿溢（硬血甲冑、硬血長矛、R 開幕）
 *      test/v09-zombie.js     V0.9 喪屍模式：合作不互傷、波次成長、兩種喪屍（尋路、撕咬、直撲）、擊殺效果、15 秒復活、全員倒下結算、最高波數
 *      test/v091-carrion.js   測試用角色「食腐者之王」（V0.9.1）：開關、穿牆、群攻法術、凋零、血肉回收、祭壇與食腐者、侵蝕風暴、即死年
 *      test/v092-wolf.js      角色「狼之時刻」（V0.9.2，先做成測試用角色）：拳腳三段連擊、無視防禦、熱身完畢、超速連衝、恐嚇、暗黑強襲、48×48 的角色圖
 *      test/v094-sovereign.js 測試用角色「血宴君王」（V0.9.4）：開關、兩把武器（貫穿的矛）、溢血護盾、不墜王座、血稅、血之冊封（眷屬）、強化版的飛行、兩套六個技能
 *      test/v10-boss.js       Boss 模式（V0.10）：兩隻 Boss 的整場流程、人數與復活次數、Boss 專屬的規則、救人、小怪、單機與連線
 *      test/v101-brandmgr.js  品牌經理追加的部分（V0.10.1）：約定之錘、釘的標記、保存神域的宣告（被動）、第二套技能組（啟示、誓約、保存神域的宣告）、Boss 版維持原樣
 *      test/v11-dullahan.js   正式角色「杜拉罕」（V0.11）：荊棘大劍、無頭騎士（不會被暴擊）、夢魘騎士（衝撞無視防禦）、Q 狂野狩獵（強制擊飛、撞不動的目標）、E 斬首、X 奔馳吧（騎乘、破防）、電腦對手、48×48 的角色圖
 *      test/v12-succubus.js   正式角色「魅魔」（V0.12）：貪求的三個階段（主動技能擊殺才算）、高貴的品格、自我卑賤化、共通狀態「魅惑」、兩套六個技能、惡魔尾鞭與暴食的渴望、電腦對手
 *      test/v16-marksman.js   正式角色「魔彈射手」（V0.16）：瞄準與法陣、魔彈的火焰、契約漏洞（愛人、六發、第七發反噬）、貫穿魔彈、傾洩魔彈、第七發魔彈、電腦對手、48×48 的角色圖
 *      test/v17-skinwalker.js 正式角色「皮行者」（V0.17）：骨爪、剝皮、穿上與露餡、學舌、四足奔行、撕皮的恐懼、送給別人的資料有沒有洩漏身分、電腦對手
 *      test/v19-serpent.js    測試用角色「環繞世界之蛇」（V0.19）：踹與撞牆、巨尾的落點與中心／外圈、巨獸鱗片、電腦對手選不到她但照樣被打中、角色圖與巨尾的影格
 *      test/v19-body.js       環繞世界之蛇的受擊形狀與走路半徑（站立圖試做）：頭、身體、腳打得到、旁邊打不到，其他角色沒變，五張對戰地圖都走得過去，皮行者穿上她的皮
 *      test/v21-yulefiend.js  正式角色「聖誕魔人」（V0.21）：樺樹枝、驚惶、八種禮物與好壞、煙囪與鑽煙囪、禮物盒陷阱、聖誕驚魂夜、送給瀏覽器的資料有沒有洩漏好壞和陷阱、電腦對手、角色圖
 *      test/v22-heist.js      限時活動模式「偷禮物」（V0.22）：地圖對稱、分隊與補位、隊友打不到、撿／背／掉、哪些招式會留下禮物、送進煙囪、勝負與延長、陷阱盒子分不出來、電腦對手、活動開關
 *      test/v27-miko.js       正式角色「巫女」（V0.27）：御幣與紙垂、供奉與神明回應、森羅、神樂、結界、淨化、炎象、無我、三千大世界、送出去的封包
 *      test/v33-fortuna.js    正式角色「福爾圖娜」（V0.33）：絲線與連結、金線銀線、預見只有本人看得到、指引與獎勵、道破、修正、盟約、每個角色的對照、白襪在右腳
 *      test/v30-residue.js    特效的停留與殘留（V0.30）：材質、停留不縮小、消散一階一階變暗、碎屑（停頓、受擊、上限在前端煙霧測試的 impact 段）
 *      test/v32-bots.js       電腦的五級難度（V0.32）：簡單、普通、困難沒有變、對手與隊友分開、夢魘拿不到不該知道的事、反應與瞄準誤差、打法資料、思考怎麼錯開、少量場數的勝率、蛆蛆
 *      test/v34-rivals.js     夢魘一個人遇到測試用角色（V0.34.1）：分級、什麼時候打什麼時候躲、該躲的招、Boss 模式和正式角色的對戰完全沒有變
 *      test/v13-story.js      劇本模式（V0.13）：地圖、對白逐字比對、一個人和兩個人從頭演到最後、斷線重連、暗號配對、角色圖、保密檢查
 *      test/v13-story-days.js 劇本模式（V0.13）第二天起：每一場開始的樣子、兩個人各看各的、不管怎麼玩結果都對得上對照表
 *      test/v13-story-end.js  劇本模式（V0.13）最後一場到收尾：選一個、「結尾過場」的設定、每一種組合都走得到最後、有人離開或斷線、收尾的圖
 *      test/v23-scrawl.js     劇本模式的第二部（V0.23）：一個人和兩個人各玩到這一版的最後、答錯與重來、兩個人各看各的、中途離開與斷線、特寫、保密檢查
 *      test/v095-brandmgr.js  測試用角色「品牌經理」（V0.9.5）：保存的使命、黑之誓約（釘子追擊）、巨錘的砸地衝擊波、審判！、釘啊，伸長吧、衝鋒連錘與強化版、俯視 48×48 的角色圖
 *   3. test/run-tests.js    V0.1 原有的項目（在目前的伺服器上重跑，確認舊功能沒壞；碎顱猛擊那一組改測炎龍貫拳）
 *   4. test/v02-combat.js   V0.2 戰鬥：拳頭、三個舊的拳頭技能、連段、暴擊、16 把武器、投擲物
 *   5. test/solo-sim.js     單機模式：瀏覽器裡跑的本機伺服器、電腦對手、打包檔
 *   6. test/v02-systems.js  V0.2 系統：配置、裝備、拾取、模式、地圖、資料庫、重連、防作弊、16 人負載（V0.7 起配置是角色＋裝備＋投擲物）
 *   7. test/client-smoke.js 前端煙霧測試：用自己寫的假瀏覽器把配置畫面、角色、技能列、特效、觸控按鈕整套跑一遍找程式錯誤
 * 2、7 以外的每一套都會自己啟動真正的伺服器、用真實的 Socket.IO 連線當玩家。一套一套依序跑（同時跑會互搶 CPU）。
 * 舊的瀏覽器端整合測試（test/browser-sim.js、test/solo-client.js、test/touch-sim.js）要另外裝兩個套件，
 * 而且還是照 V0.2.x 的規則寫的，所以不在這裡，見 README。
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SUITES = [
  ['地圖資料檢查', 'tools/check-map.js'],
  ['保留下來的武器技能（V0.3）', 'test/v03-skills.js'],
  ['V0.4 角色系統', 'test/v04-characters.js'],
  ['測試用角色「利刃」', 'test/v041-blade.js'],
  ['V0.5 角色「吸血鬼」', 'test/v05-vampire.js'],
  ['V0.6 角色「溫迪戈」', 'test/v06-wendigo.js'],
  ['V0.7.1 吸血鬼更新', 'test/v071-vampire.js'],
  ['V0.7.2 溫迪戈更新', 'test/v072-wendigo.js'],
  ['V0.8 角色「巫妖」', 'test/v08-lich.js'],
  ['V0.8.1 吸血鬼與溫迪戈平衡調整', 'test/v081-balance.js'],
  ['V0.9 喪屍模式', 'test/v09-zombie.js'],
  ['測試用角色「食腐者之王」（V0.9.1）', 'test/v091-carrion.js'],
  ['角色「狼之時刻」（V0.9.2，測試用）', 'test/v092-wolf.js'],
  ['測試用角色「血宴君王」（V0.9.4）', 'test/v094-sovereign.js'],
  ['測試用角色「品牌經理」（V0.9.5）', 'test/v095-brandmgr.js'],
  ['品牌經理追加的被動與第二套技能（V0.10.1）', 'test/v101-brandmgr.js'],
  ['Boss 模式（V0.10）', 'test/v10-boss.js'],
  ['正式角色「杜拉罕」（V0.11）', 'test/v11-dullahan.js'],
  ['正式角色「魅魔」（V0.12）', 'test/v12-succubus.js'],
  ['正式角色「魔彈射手」（V0.16）', 'test/v16-marksman.js'],
  ['正式角色「皮行者」（V0.17）', 'test/v17-skinwalker.js'],
  ['測試用角色「環繞世界之蛇」（V0.19）', 'test/v19-serpent.js'],
  ['環繞世界之蛇的受擊形狀與走路半徑（站立圖試做）', 'test/v19-body.js'],
  ['正式角色「聖誕魔人」（V0.21）', 'test/v21-yulefiend.js'],
  ['限時活動模式「偷禮物」（V0.22）', 'test/v22-heist.js'],
  ['正式角色「巫女」（V0.27）', 'test/v27-miko.js'],
  ['正式角色「福爾圖娜」（V0.33）', 'test/v33-fortuna.js'],
  ['特效的停留與殘留（V0.30）', 'test/v30-residue.js'],
  ['電腦的五級難度（V0.32）', 'test/v32-bots.js'],
  ['夢魘遇到測試用角色（V0.34.1）', 'test/v34-rivals.js'],
  ['劇本模式（V0.13）', 'test/v13-story.js'],
  ['劇本模式：第二天起（V0.13）', 'test/v13-story-days.js'],
  ['劇本模式：最後一場到收尾（V0.13）', 'test/v13-story-end.js'],
  ['劇本模式：第二部（V0.23）', 'test/v23-scrawl.js'],
  ['V0.1 原有測試（在 V0.13 上重跑）', 'test/run-tests.js'],
  ['V0.2 戰鬥', 'test/v02-combat.js'],
  ['單機模式（瀏覽器裡的伺服器與電腦對手）', 'test/solo-sim.js'],
  ['V0.2 系統', 'test/v02-systems.js'],
  ['前端煙霧測試（假瀏覽器）', 'test/client-smoke.js']
];

const rows = [];
let failed = 0;
for (const [title, file] of SUITES) {
  console.log('\n════════ ' + title + '（' + file + '）════════');
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(ROOT, file)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  process.stdout.write(out);
  const m = /結果：(\d+) 項通過，(\d+) 項失敗(?:，(\d+) 項略過)?/.exec(out);
  const ok = r.status === 0;
  if (!ok) failed++;
  rows.push([title, ok ? '通過' : '失敗', m ? m[1] + ' 項通過、' + m[2] + ' 項失敗' + (m[3] ? '、' + m[3] + ' 項略過' : '') : (ok ? '沒有問題' : '結束代碼 ' + r.status), ((Date.now() - t0) / 1000).toFixed(0) + ' 秒']);
}

console.log('\n════════ 總結 ════════');
for (const r of rows) console.log('  ' + (r[1] === '通過' ? '✓' : '✗') + ' ' + r[0] + '：' + r[2] + '（' + r[3] + '）');
console.log(failed ? '\n有 ' + failed + ' 套測試沒過' : '\n全部通過');
process.exit(failed ? 1 : 0);
