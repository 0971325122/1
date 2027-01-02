/*
 * PIXEL ARENA - weaponConfig：武器、技能、投擲物、裝備與 Loadout 規則（伺服器與瀏覽器共用）
 *
 * 所有戰鬥數值都集中在這個檔案，要調平衡只改這裡。
 * 伺服器用它判定，瀏覽器只拿它來顯示與預測移動速度。
 *
 * V0.7 起核心系統以角色為主（shared/characters.js）：每個角色有固定的專屬武器和 Q / E / C 主動技能，
 * 玩家不能自己搭配武器、也不能撿地上的武器；配置只剩「角色 + 裝備 + 投擲物」。
 * 這個檔案裡原本的武器資料（V0.1、V0.2 的槍與近戰武器）和 V0.2、V0.3 的武器技能（SKILLS）全部保留：
 * 角色的 weapons 可以直接寫這裡的武器 id，skills 可以直接寫這裡的技能 id（字串），之後的新角色會用到。
 * 武器資料裡的 skills / skillPool 是 V0.3「技能跟著武器走」留下來的紀錄，V0.7 起伺服器不看。
 *
 * 索引（事件與快照裡的武器代號）：
 *   0~8   V0.1 的九把武器（順序不變）
 *   9     V0.1 的碎顱猛擊（V0.3 已拿掉，這一格只是佔位）
 *   10~16 V0.2 新武器：拳頭、消防斧、鐵鎚、長柄武器、衝鋒槍、輕機槍、左輪手槍
 *   17~19 拳頭技能：拳環暴揍、痛扁在地、超速（只當作事件代號，不能拿在手上）
 *   20~22 投擲物：破片手榴彈、閃光彈、煙霧彈（只當作事件代號）
 *   23~26 V0.3 新技能：全員——處刑！、炎龍貫拳、抽筋剝皮、瞄準眉心（只當作事件代號）
 *   27    角色技能（V0.4 加入；V0.7 起是 Q 那一格的角色技能，所有角色共用；是哪個角色的技能看擊殺者的角色）
 *   28    利刃：測試用角色「利刃」的專屬長刀（charOnly：只有那個角色能拿，不會出現在配置和地上）
 *   29    黑霧：角色死亡效果造成的傷害與擊殺（只當作事件代號）
 *   30    飢渴：角色被動的減益把自己扣到死（只當作事件代號；V0.5 吸血鬼）
 *   31    利爪：吸血鬼的專屬近戰武器（charOnly；V0.5.4；V0.7.1 起是第 1 把）
 *   32    戟與盾：溫迪戈的專屬武器（charOnly；V0.6）——左鍵長戟、右鍵舉盾
 *   33~34 角色技能：E、C 那兩格的角色技能（V0.7；只當作事件代號。Q 那一格沿用 27）
 *   35    夜宴：吸血鬼的專屬遠程武器（charOnly；V0.7.1，第 2 把）——普攻發射血流，不耗彈藥
 *   36    流血：角色技能讓對手流血造成的傷害與擊殺（V0.7.1 猩紅之爪；只當作事件代號）
 *   37    卷軸：巫妖的專屬遠程武器（charOnly；V0.8）——普攻是唸出咒言，符文字句飛向敵人，不耗彈藥
 *   38    咒印：巫妖的被動「古老巫術」引爆咒印造成的傷害與擊殺（V0.8；只當作事件代號）
 *   39~41 角色技能：第二套技能組的 Q、E、C（V0.8，有兩套技能組的角色；第一套沿用 27、33、34；只當作事件代號）
 *   42    硬血長矛：吸血鬼的第三把專屬近戰武器（charOnly；V0.8.1）——被動「杯中滿溢」生效才能用
 *   43    角色技能：R 的終結技（V0.8.1，吸血鬼的開幕；只當作事件代號）
 *   44    角色技能：血液擴散的炸開與血霧（V0.8.1；只當作事件代號。它在 E 那一格，但 E 跟著武器變，所以自己一個代號）
 *   45~46 喪屍模式的敵人的攻擊（V0.9，charOnly）：45 撕咬（普通喪屍）、46 抓撓（特殊感染者）。玩家拿不到
 *   47    法術：測試用角色「食腐者之王」的專屬遠程武器（charOnly；V0.9.1）——拖著殘魂的骷髏，打中後蔓延到附近的敵人（群攻）、凋零
 *   48    食腐者的爪：食腐者之王召喚出來的「食腐者」的攻擊（V0.9.1，charOnly）。玩家拿不到
 *   49    拳腳：角色「狼之時刻」的專屬近戰武器（charOnly；V0.9.2）——拳、拳、踢的三段連擊，第三下把人踢退
 *   50~51 測試用角色「血宴君王」的專屬武器（charOnly；V0.9.4）：50 君主之刃（近戰，揮砍範圍寬）、51 凝血矛（遠程，擲出會貫穿敵人的血矛）
 *   52    角色技能射出去的投射物（V0.9.4 環列儀仗的硬血長槍；只當作事件代號。速度、射程、傷害都在角色的技能資料裡，不在這裡）
 *   53~55 角色被動造成的傷害與擊殺（V0.9.4；只當作事件代號，顯示的名字照擊殺者的角色資料）：
 *         53 undying（不墜王座的抽血）、54 flight 的落地血爆（夜翼君臨）、55 investiture（血之冊封的處決）
 *   56    巨錘：測試用角色「品牌經理」的專屬近戰武器（charOnly；V0.9.5）——比人還高的雙頭巨錘；沒打中人就砸在地上，衝擊波沿著揮擊方向往前延伸（slam）
 *   57    釘子追擊：被動「黑之誓約」這一類（角色資料的 oath）追加的釘子造成的傷害與擊殺（V0.9.5；只當作事件代號）
 *   58    角色技能：C 那一格的強化版（V0.9.5，技能 kind 'sever'；只當作事件代號。原本的 C 沿用 34）
 *   59    荊棘大劍：角色「杜拉罕」的專屬近戰武器（charOnly；V0.11）——纏滿荊棘的雙手大劍，橫斬、橫斬、第三下踏前重劈
 *   60    角色技能：X 的騎乘（V0.11，角色資料的 mount；只當作事件代號——騎在馬上撞到人的傷害與擊殺）
 * （V0.9.5 的程式一律用武器 id 找代號——weaponConfig.index.maul、nailW、severW——不寫死數字，所以這三個代號往後挪也不用改別的地方；合併時從 50 ~ 52 挪到 56 ~ 58）
 *   61    惡魔尾鞭：角色「魅魔」的專屬近戰武器（charOnly；V0.12）——用尾巴抽，動作畫在角色圖裡（body）
 *   62    暴食的渴望：魅魔的第二把（V0.12；被動 craving 升到解鎖的那一階才能用）——射出一張長滿利齒的巨口（maw），命中回復生命（hitHeal），不耗彈藥
 *   63    魔彈：角色「魔彈射手」的專屬武器（charOnly；V0.16）——左鍵進入瞄準、在目標處畫法陣射出去（circle）
 *   64    魔彈之火（V0.16，被動 pierce 的 burn*）、65 反噬的魔彈（V0.16，被動 pact：第七發射死自己）——只當作事件代號
 *   66    骨爪：角色「皮行者」的專屬近戰武器（charOnly；V0.17）——從過長的手臂末端長出來的骨頭，動作畫在角色圖裡（body）
 *   67    踹：角色「環繞世界之蛇」的專屬近戰武器（charOnly；V0.19）——把人踹到牆上再加傷害和暈眩（wallSlam）
 *   68    巨尾：同一個角色的第二把（V0.19）——準心的位置出現影子和地裂，巨大的蛇尾破土、揚起、砸下（tail），不看牆
 * （V0.19 的程式一律用欄位找：武器的 wallSlam、tail）
 * （V0.16 的程式一律用 id 找：weaponConfig.index.magicbullet、hexfireW、recoilW）
 * （V0.12 的程式也一律用 id 找：weaponConfig.index.tailwhip / gluttony；合併時代號往後挪不用改別的地方）
 *   78    變幻莫測：角色「魅影」的專屬武器（charOnly；V0.43）——平時是一支銀頭短杖，出手的瞬間展開成抽到的那一種（fickle）
 *   79~87 變幻莫測的九種樣子（V0.43，form；不能單獨拿在手上，只當作揮擊、子彈、擊殺的代號）：手斧、錐、手半劍、槍、錘子、大劍、長槍、鞭子、鐮刀
 * （V0.43 的程式一律用欄位找：武器的 fickle、form）
 *   88    大劍：角色「歌利亞」的專屬武器（charOnly；V0.45）——舉劍很久、中途打不斷的重武器（heft，判定在 server/goliath.js）
 *   89    被大劍推著滑行、撞到牆或掩體受到的傷害（V0.45；只當作擊殺的代號）
 * （V0.45 的程式一律用欄位找：武器的 heft；撞牆的代號用 weaponConfig.crashW）
 *   90    指揮棒：角色「樂團指揮」的專屬武器（charOnly；V0.47）——揮出一道音波，打中的人攻擊變慢（wave，判定在 server/maestro.js）
 * （V0.47 的程式一律用欄位找：武器的 wave）
 *   91    巨劍：測試用角色「歌利亞勇士」的專屬武器（charOnly；V0.50）——同一套重武器（heft），多了 bury：揮完劍砍進地裡，要拔出來
 * （V0.50 的程式一律用欄位找：武器的 heft.bury）
 *   92    咒言：角色「女妖」的專屬武器（charOnly；V0.51）——命中輪流附上生蝶、死蝶（moth，判定在 server/banshee.js）
 *   93    死蝶引爆（V0.51；只當作傷害和擊殺的代號，weaponConfig.mothW）
 *   98    花尾：角色「快樂玫瑰」的專屬武器（charOnly；V0.62）——近戰長鞭，命中有機率附上一層快感（thrill，判定在 server/rose.js）
 *   99    快感引爆（V0.62；R 的引爆造成的傷害與擊殺，weaponConfig.blissW）
 * （V0.62 的程式一律用欄位找：武器的 thrill）
 *   100   前爪＋尾掃：角色「林德蠕龍」的專屬武器（charOnly；V0.63）——三段循環，第三下是掃過兩側和背後的尾掃（連段的 back）
 *   101   毒液吐息：林德蠕龍的第二把（V0.63）——往前噴的扇形（武器的 breath：中毒、地上的毒液），不耗彈藥，牆擋得住
 *   102   中毒（V0.63；毒液吐息的持續傷害與擊殺，weaponConfig.venomW）
 * （V0.63 的程式一律用欄位找：武器的 breath、連段的 back）
 * 獵犬的 35mm 自動砲、輕型飛彈、車毀彈出（V0.64）接在最後面；程式一律用欄位找（武器的 spool、missile，weaponConfig.wreckW）
 * 技能代號的 ofKind（V0.8.1）：這個代號固定是哪一種角色技能（擊殺訊息、特效照它找技能，不看格子）
 *
 * 時間單位：秒；距離單位：像素；角度單位：度（arc、spread）
 *
 * 近戰欄位：
 *   damage 傷害 | range 攻擊距離 | arc 揮擊扇形角度 | cooldown 兩次攻擊的間隔
 *   windup 出手到判定開始 | active 判定持續時間 | knockback 擊退初速 | stun 命中後暈眩秒數
 *   chain  連段：每一段可以調整 kb（擊退倍率）、stun（額外暈眩）、arc（額外角度）、lunge（往前踏的距離）、
 *          fin（終結技，命中時有較強的頓幀）。傷害不變，只改手感。
 *          V0.9.2 起每一段還可以寫：dmg（這一段的傷害倍率，1.6 = +60%）、range（這一段多打多遠，px）、
 *          cd（這一段打完到下一次出手的間隔倍率）、kick（true = 這一段是踢腿，只影響畫面）
 *   body   true = 攻擊動作直接畫在角色圖裡（48×48 的高個子角色），不另外畫武器（只影響畫面；V0.9.2 拳腳）
 *   slam   沒打中人就砸在地上（V0.9.5 巨錘）：這一下揮擊的判定結束時一個人都沒打到，錘頭砸在身前，一道衝擊波沿著揮擊方向貼著地面往前延伸，
 *          打傷路徑上的敵人（每人一次；牆擋得住）：{ range 衝擊波跑多遠, width 多寬, speed 跑多快 px/秒, damage 傷害, knockback 擊退, stun 暈眩 }。
 *          衝擊波算持有者的近戰普攻（正面的盾照樣擋），不暴擊。打中的 hit 事件武器代號就是這把武器
 * 槍械欄位：
 *   damage 單發（霰彈為單顆彈丸）| cooldown 射擊間隔 | mag 彈匣 | reserve 備彈 | reload 裝填秒數
 *   bulletSpeed 子彈速度 | range 最大射程 | spread 靜止散布 | moveSpread 移動時額外散布
 *   bloom 連射時每發增加的散布 | bloomMax 上限 | kick 後座力（畫面震動與槍身後退的幅度）
 *   pellets 每次射出的彈丸數 | auto 是否全自動 | knockback 命中擊退
 *   noAmmo  true = 不耗彈藥：沒有彈匣和備彈、不用裝填、彈藥包和補給箱對它沒用（mag、reserve、reload 填 0）
 *   stream  true = 射出去的是一道血流（只影響畫面：沒有彈殼、槍口是血花、打到牆留下血跡）
 *   rune    true = 射出去的是咒言（V0.8 卷軸）：畫成一串發光的符文；命中會刻下持有者被動 curse 的咒印（角色沒有 curse 就只是畫面不同）
 *   float   true = 武器不握在手上，漂浮在身邊（只影響畫面；V0.8 卷軸）
 *   bolt    true = 射出去的是一顆拖著殘魂的骷髏（只影響畫面，public/js/requiem.js；V0.9.1 法術）    staff  true = 一根扭曲的黑杖、杖頂一團魂火（只影響畫面；48×48 的角色把它畫在角色圖裡）
 *   pierce  true = 貫穿（V0.9.4 凝血矛）：打中人不會消失，繼續往前飛，路上每個敵人各打一次；牆照樣擋得住
 *   spear   true = 射出去的是一支血矛（只影響畫面：手上拿著一支矛、擲出去的動作、沒有彈殼）
 *   jump    打中一個人之後再跳（蔓延）到附近的敵人身上（群攻；V0.9.1 法術）：{ n 最多再跳幾個人, range 每一跳最遠多遠, falloff 每跳一次傷害乘多少 }。
 *           每一跳找離上一個人最近、中間沒有牆、還沒被這一發打過的敵人；跳過去的那一下也算持有者的普攻（凋零、即死年的縮短都算）
 *   circle  左鍵不是直接射，而是「瞄準 → 畫法陣 → 射擊」（V0.16 魔彈，邏輯在 server/marksman.js）：{ windup 放開之後的前搖幾秒, near 瞄準時敵人靠到多近給一聲腳步聲,
 *           far 離開到多遠才會再給一次, drag 拖曳超過幾 px 才算決定了方向（沒拖就照本體 → 法陣的方向）, hitRadius 魔彈的半徑, cancel 前搖中被打斷之後幾秒才能再畫,
 *           turn 滾輪慢慢滾，一格轉幾度, turnFast 連續快滾時一格轉幾度, turnGap 兩格相隔不到幾秒算快滾（V0.27.1；轉多少是瀏覽器算的，伺服器只收「現在指向哪個角度」） }。
 *           cooldown = 射完之後幾秒生成下一發；range = 射程（從法陣算）；牆擋得住
 * 盾牌（shield: true 的近戰武器）：passiveArc 只要拿在手上就有的減傷角度（0 = 沒有，要舉起來才擋）、braceArc 按住右鍵舉盾時擋住的角度、
 *   brace*  舉盾時各種傷害剩下的倍率（0 = 完全免疫）、braceMoveMult 舉盾時的移動速度倍率、braceKnockback 舉盾時受到的擊退倍率、
 *   guardBreakStun 舉盾硬吃破防技能時的暈眩秒數（0 = 不會被破防）、
 *   guards  盾擋得住哪幾種攻擊（V0.8.1）：'bullet' 子彈、'melee' 近戰普攻、'skill' 技能、'explosion' 爆炸、'grab' 抓取；
 *           沒寫 = 全部都擋（防暴盾）。不在清單裡的攻擊當作沒有盾：不減傷、照樣擊退和暈眩
 * 近戰選用：leech 吸血——每造成 1 點傷害回復多少生命（0.15 = 造成的傷害的 15%；零頭會留著湊下一點）
 *           grip 抓住（V0.9 喪屍的撕咬）——{ time 幾秒, slow 這段時間移動速度減少多少（0.45 = −45%）}：打中的人被抓住一下、走不快（舉盾擋下就沒有）
 * 共通：crit 暴擊率（沒寫就用 CFG.CRIT_CHANCE）| moveMult 持有時的移動速度倍率
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./characters.js'));
  else {
    root.PA = root.PA || {};
    var m = factory(root.PA.CHARACTERS);
    root.PA.weaponConfig = m.weaponConfig;
    root.PA.WEAPONS = m.WEAPONS; root.PA.SKILL = m.SKILL; root.PA.SKILLS = m.SKILLS;
    root.PA.THROWABLES = m.THROWABLES; root.PA.EQUIPMENT = m.EQUIPMENT; root.PA.LOADOUT = m.LOADOUT;
    root.PA.moveMods = m.moveMods; root.PA.Loadout = m.Loadout;
    root.PA.ACT = m.ACT; root.PA.SKILL_BY_CODE = m.SKILL_BY_CODE; root.PA.execAt = m.execAt; root.PA.slotSkills = m.slotSkills;
  }
})(typeof self !== 'undefined' ? self : this, function (CHARS) {
  'use strict';

  var WEAPONS = [
    // ------------------------------------------------------------ V0.1 近戰（0~4）
    {
      id: 'bat', name: '球棍', type: 'melee', key: 1, trait: '擊退',
      damage: 30, range: 21, arc: 110, cooldown: 0.50, windup: 0.13, active: 0.10,
      knockback: 240, stun: 0.15, moveMult: 0.97, swingMoveMult: 0.6,
      chain: [{}, {}, { kb: 1.5, stun: 0.15, lunge: 5, fin: true }]
    },
    {
      id: 'katana', name: '武士刀', type: 'melee', key: 2, trait: '快速揮砍',
      damage: 35, range: 27, arc: 120, cooldown: 0.40, windup: 0.07, active: 0.08,
      knockback: 70, stun: 0, moveMult: 0.96, swingMoveMult: 0.7,
      chain: [{}, {}, { arc: 40, lunge: 9, kb: 1.6, fin: true }]
    },
    {
      id: 'dagger', name: '匕首', type: 'melee', key: 3, trait: '高攻速', crit: 0.12, skills: ['flay'],
      damage: 20, range: 15, arc: 70, cooldown: 0.14, windup: 0.04, active: 0.06,
      knockback: 25, stun: 0, moveMult: 1.0, swingMoveMult: 1.0,
      chain: [{}, {}, {}, { lunge: 10, kb: 3, fin: true }]
    },
    {
      id: 'machete', name: '砍刀', type: 'melee', key: 4, trait: '高單次傷害',
      damage: 45, range: 21, arc: 100, cooldown: 0.80, windup: 0.20, active: 0.10,
      knockback: 130, stun: 0.1, moveMult: 0.95, swingMoveMult: 0.55,
      chain: [{}, { kb: 1.5, lunge: 6, fin: true }]
    },
    {
      id: 'shield', name: '防暴盾', type: 'melee', key: 5, shield: true, trait: '防禦及盾擊',
      damage: 15, range: 17, arc: 80, cooldown: 0.70, windup: 0.10, active: 0.10,
      knockback: 210, stun: 0.25, moveMult: 0.72, swingMoveMult: 0.6,
      // 被動：只要拿在手上，正面 passiveArc 度內的傷害會被削減
      passiveArc: 120, passiveBullet: 0.35, passiveMelee: 0.6,
      // 舉盾（按住右鍵）：正面 braceArc 度內大幅減傷，但移動很慢、不能衝刺也不能攻擊
      braceArc: 140, braceBullet: 0.0, braceSniper: 0.3, braceMelee: 0.3, braceSkill: 0.6,
      braceMoveMult: 0.45, braceKnockback: 0.3,
      guardBreakStun: 0.8     // 舉盾硬吃重擊技能（全員——處刑！）會被破防，暈眩較久
    },
    // ------------------------------------------------------------ V0.1 槍械（5~8）
    {
      id: 'pistol', name: '手槍', type: 'gun', key: 6, auto: false, trait: '半自動',
      damage: 20, cooldown: 0.22, mag: 12, reserve: 48, reload: 1.1,
      bulletSpeed: 430, range: 330, spread: 2, moveSpread: 3, pellets: 1, moveMult: 1.0,
      bloom: 0.6, bloomMax: 3, kick: 2, knockback: 18
    },
    {
      id: 'rifle', name: '步槍', type: 'gun', key: 7, auto: true, trait: '全自動',
      damage: 15, cooldown: 0.10, mag: 30, reserve: 120, reload: 1.7,
      bulletSpeed: 500, range: 380, spread: 4, moveSpread: 4, pellets: 1, moveMult: 0.92,
      bloom: 0.35, bloomMax: 3, kick: 2, knockback: 18
    },
    {
      id: 'sniper', name: '狙擊步槍', type: 'gun', key: 8, auto: false, sniper: true, trait: '高傷害', skills: ['headshot'],
      damage: 85, cooldown: 1.4, mag: 5, reserve: 15, reload: 2.4,
      bulletSpeed: 950, range: 640, spread: 0.4, moveSpread: 7, pellets: 1, moveMult: 0.85,
      steadyMoveMult: 0.5,    // 按住右鍵穩定瞄準：移動時不再有額外散布，但走得很慢
      bloom: 0, bloomMax: 0, kick: 4, knockback: 90
    },
    {
      id: 'shotgun', name: '霰彈槍', type: 'gun', key: 9, auto: false, trait: '多彈丸',
      damage: 12, cooldown: 0.85, mag: 6, reserve: 24, reload: 2.0,
      bulletSpeed: 400, range: 170, spread: 16, moveSpread: 2, pellets: 8, moveMult: 0.92,
      falloffStart: 40, falloffEnd: 150, minDamage: 3,   // 距離越遠每顆彈丸越弱
      bloom: 0, bloomMax: 0, kick: 3.5, knockback: 14
    },
    // ------------------------------------------------------------ 9：V0.1 碎顱猛擊的代號。V0.3 把這個技能拿掉了，
    // 這一格只留著佔位，後面武器的編號才不會變（舊的戰績紀錄也還查得到名字）。
    { id: 'skull_crusher', name: '碎顱猛擊', type: 'retired' },
    // ------------------------------------------------------------ V0.2 近戰（10~13）
    {
      id: 'fists', name: '拳頭', type: 'melee', key: 0, fists: true, trait: '靠技能輸出',
      // V0.3：普通攻擊調弱（20 → 10），主要輸出改靠拳頭技能。技能傷害的基準另外放在 FIST_SKILL_BASE，不跟著變。
      skillPool: ['barrage', 'pound', 'rush', 'execute', 'dragon'], skillPick: 3,
      damage: 10, range: 14, arc: 80, cooldown: 0.22, windup: 0.05, active: 0.06,
      knockback: 45, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      chain: [{}, {}, {}, { kb: 3.2, lunge: 6, stun: 0.1, fin: true }]   // 左、右、左、右勾拳收尾
    },
    {
      id: 'fireaxe', name: '消防斧', type: 'melee', key: 0, trait: '重型近戰',
      damage: 45, range: 24, arc: 120, cooldown: 0.95, windup: 0.22, active: 0.10,
      knockback: 200, stun: 0.12, moveMult: 0.93, swingMoveMult: 0.5,
      chain: [{}, { stun: 0.15, kb: 1.3, fin: true }]
    },
    {
      id: 'hammer', name: '鐵鎚', type: 'melee', key: 0, trait: '重擊',
      damage: 50, range: 20, arc: 90, cooldown: 1.05, windup: 0.28, active: 0.10,
      knockback: 300, stun: 0.3, moveMult: 0.90, swingMoveMult: 0.45,
      chain: [{}, { kb: 1.4, fin: true }]
    },
    {
      id: 'polearm', name: '長柄武器', type: 'melee', key: 0, thrust: true, trait: '長攻擊距離',
      damage: 30, range: 38, arc: 36, cooldown: 0.60, windup: 0.14, active: 0.08,
      knockback: 110, stun: 0, moveMult: 0.94, swingMoveMult: 0.6,
      chain: [{}, {}, { arc: 84, kb: 1.5, fin: true }]                   // 刺、刺、橫掃
    },
    // ------------------------------------------------------------ V0.2 槍械（14~16）
    {
      id: 'smg', name: '衝鋒槍', type: 'gun', key: 0, auto: true, trait: '高射速',
      damage: 12, cooldown: 0.07, mag: 32, reserve: 128, reload: 1.5,
      bulletSpeed: 460, range: 250, spread: 5, moveSpread: 2, pellets: 1, moveMult: 0.98,
      bloom: 0.45, bloomMax: 5, kick: 1.5, knockback: 10
    },
    {
      id: 'lmg', name: '輕機槍', type: 'gun', key: 0, auto: true, trait: '持續火力',
      damage: 18, cooldown: 0.115, mag: 60, reserve: 120, reload: 3.4,
      bulletSpeed: 480, range: 420, spread: 5, moveSpread: 7, pellets: 1, moveMult: 0.78,
      bloom: 0.3, bloomMax: 4, kick: 2.5, knockback: 22
    },
    {
      id: 'revolver', name: '左輪手槍', type: 'gun', key: 0, auto: false, trait: '高單發傷害', crit: 0.10,
      damage: 40, cooldown: 0.50, mag: 6, reserve: 30, reload: 2.0,
      bulletSpeed: 520, range: 360, spread: 1.2, moveSpread: 5, pellets: 1, moveMult: 0.97,
      bloom: 2.5, bloomMax: 5, kick: 3.5, knockback: 45
    },
    // ------------------------------------------------------------ 17~22：技能與投擲物的事件代號
    { id: 'knuckle_barrage', name: '拳環暴揍', type: 'skill', skill: 'barrage' },
    { id: 'ground_pound', name: '痛扁在地', type: 'skill', skill: 'pound' },
    { id: 'overdrive_rush', name: '超速', type: 'skill', skill: 'rush' },
    { id: 'frag', name: '破片手榴彈', type: 'throw', throwable: 'frag' },
    { id: 'flash', name: '閃光彈', type: 'throw', throwable: 'flash' },
    { id: 'smoke', name: '煙霧彈', type: 'throw', throwable: 'smoke' },
    // ------------------------------------------------------------ 23~26：V0.3 新技能的事件代號（只能加在最後，前面的編號不能動）
    { id: 'execution_dive', name: '全員——處刑！', type: 'skill', skill: 'execute' },
    { id: 'dragon_fist', name: '炎龍貫拳', type: 'skill', skill: 'dragon' },
    { id: 'flay', name: '抽筋剝皮', type: 'skill', skill: 'flay' },
    { id: 'headshot', name: '瞄準眉心', type: 'skill', skill: 'headshot' },
    // ------------------------------------------------------------ 27：角色技能造成的傷害與擊殺（技能本身定義在 shared/characters.js）。V0.7 起是 Q 那一格
    { id: 'char_skill', name: '角色技能', type: 'skill', skill: 'charskill', slot: 0 },
    // ------------------------------------------------------------ 28：角色專屬武器（charOnly = 哪個角色的；配置選不到、地上不會出現、別的角色拿不了）
    // 利刃：測試用角色「利刃」的長刀。數值是給測試用的，沒有考慮平衡。
    {
      id: 'blade', name: '利刃', type: 'melee', key: 0, charOnly: 'blade', trait: '測試角色專屬', crit: 0.15,
      damage: 60, range: 32, arc: 130, cooldown: 0.32, windup: 0.06, active: 0.08,
      knockback: 90, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      arcColor: '#e5484d',                                               // 刀光的顏色
      chain: [{}, {}, { arc: 50, lunge: 12, kb: 2, fin: true }]          // 兩刀橫斬，第三刀踏前大迴旋
    },
    // ------------------------------------------------------------ 29：角色死亡效果（黑霧）造成的傷害與擊殺（效果本身定義在 shared/characters.js 的 death）
    { id: 'death_fog', name: '黑霧', type: 'skill', skill: 'deathfog' },
    // ------------------------------------------------------------ 30：角色被動的減益（持續扣血）把自己扣到死（被動本身定義在 shared/characters.js 的 passive）
    { id: 'starvation', name: '飢渴', type: 'skill', skill: 'starve' },
    // ------------------------------------------------------------ 31：利爪（V0.5.4）——吸血鬼的專屬近戰武器（V0.7.1 起和夜宴一起帶，按 1）。
    // 傷害一般、出手快、打中會吸血。配置選不到、地上不會出現、別的角色拿不了。拿著它時 Q 猩紅之爪、E 體液循環（shared/characters.js）。
    {
      id: 'claws', name: '利爪', type: 'melee', key: 0, charOnly: 'vampire', trait: '吸血鬼專屬・吸血',
      damage: 15, range: 18, arc: 100, cooldown: 0.20, windup: 0.05, active: 0.06,      // V0.8.1 削弱：22 → 15（每秒約 110 → 75）
      knockback: 40, stun: 0, moveMult: 1.0, swingMoveMult: 0.9,
      leech: 0.15,                                                       // 吸血：造成的傷害的 15% 變成自己的生命
      arcColor: '#e5484d',                                               // 爪痕的顏色
      chain: [{}, {}, {}, { lunge: 8, kb: 2.5, fin: true }]              // 左右連抓三下，第四下撲上去
    },
    // ------------------------------------------------------------ 32：戟與盾（V0.6）——溫迪戈的專屬武器（角色資料的 weapon：只能用這一把）。
    // 左鍵用長戟刺（攻擊距離比長柄武器還遠），右鍵舉盾：正面 180° 內免疫普攻和子彈（V0.8.1 從 220° 縮回 180°，而且不再擋技能、爆炸和抓取；防暴盾是 140°），但走得很慢、不能衝刺。
    // 長戟被「毀滅之戟」擲出去、還沒飛回來的期間不能攻擊，盾照樣可以舉。「超速進擊」期間盾一直舉著、攻擊鍵改成盾擊（數字在 shared/characters.js）。
    {
      id: 'halberd', name: '戟與盾', type: 'melee', key: 0, charOnly: 'wendigo', thrust: true, shield: true, trait: '溫迪戈專屬・長距離・舉盾',
      damage: 38, range: 50, arc: 30, cooldown: 0.75, windup: 0.18, active: 0.08,
      knockback: 160, stun: 0, moveMult: 1.0, swingMoveMult: 0.55,
      chain: [{}, {}, { arc: 80, kb: 1.6, fin: true }],                  // 刺、刺、橫掃（arc 是加在上面的 30° 上：橫掃一共 110°）
      // V0.44：從手到戟尖整條長桿都打得到人，寬 20 px，碰到身體任何一部分就算；橫掃是戟桿掃過的整片。長度和寬度都吃攻擊範圍的加成（server/room.js 的 meleeArc）
      shaft: 20,
      // 盾：平常掛在手上沒有減傷（passiveArc 0），按住右鍵舉起來才擋。舉盾時正面 braceArc 度內的子彈和近戰普攻免疫；
      // 技能、爆炸、抓取不擋（guards，V0.8.1），從正面來也照吃。
      passiveArc: 0, passiveBullet: 1, passiveMelee: 1,
      braceArc: 180, braceBullet: 0, braceSniper: 0, braceMelee: 0, braceSkill: 0,
      guards: ['bullet', 'melee'],
      braceMoveMult: 0.5, braceKnockback: 0,
      guardBreakStun: 0                                                  // 不會被破防
    },
    // ------------------------------------------------------------ 33~34：E、C 那兩格的角色技能造成的傷害與擊殺（V0.7：角色的主動技能可以有 1 ~ 3 個）
    { id: 'char_skill_e', name: '角色技能', type: 'skill', skill: 'charskill', slot: 1 },
    { id: 'char_skill_c', name: '角色技能', type: 'skill', skill: 'charskill', slot: 2 },
    // ------------------------------------------------------------ 35：夜宴（V0.7.1）——吸血鬼的專屬遠程武器（按 2）。
    // 普攻發射一道血流（按住連射），不耗彈藥、不用裝填。射程短、單發弱，但永遠打得出去。拿著它時 Q 飢餓狂暴（shared/characters.js）。
    // 算是槍：近戰競技這種不能用槍的模式不會帶進場。
    {
      id: 'nightfeast', name: '夜宴', type: 'gun', key: 0, charOnly: 'vampire', auto: true, noAmmo: true, stream: true, trait: '吸血鬼專屬・血流・不耗彈藥',
      damage: 8, cooldown: 0.12, mag: 0, reserve: 0, reload: 0,        // 每發 8、0.12 秒一發（每秒約 67）；不耗彈藥
      bulletSpeed: 340, range: 210, spread: 3, moveSpread: 2, pellets: 1, moveMult: 1.0,   // 血流飛得比子彈慢、射程短
      bloom: 0.3, bloomMax: 3, kick: 1, knockback: 10
    },
    // ------------------------------------------------------------ 36：流血（V0.7.1）——角色技能讓對手流血造成的傷害與擊殺（效果在 shared/characters.js 的 empower）
    { id: 'bleed', name: '流血', type: 'skill', skill: 'bleed' },
    // ------------------------------------------------------------ 37：卷軸（V0.8）——巫妖的專屬遠程武器。
    // 普攻是唸出咒言：發光的符文字句從卷軸飛向敵人。射速慢、傷害低、不耗彈藥；命中會刻下咒印（被動「古老巫術」，shared/characters.js 的 curse）。
    // 算是槍：近戰競技這種不能用槍的模式不會帶進場（巫妖在那個模式只剩拳頭）。
    {
      id: 'scroll', name: '卷軸', type: 'gun', key: 0, charOnly: 'lich', auto: true, noAmmo: true, rune: true, float: true, trait: '巫妖專屬・咒言・不耗彈藥・刻下咒印',
      damage: 12, cooldown: 0.5, mag: 0, reserve: 0, reload: 0,         // 每發 12、0.5 秒一發（每秒 24；陰影再補四成）；不耗彈藥
      bulletSpeed: 300, range: 250, spread: 1.5, moveSpread: 1.5, pellets: 1, moveMult: 1.0,   // 咒言飛得比子彈慢
      bloom: 0, bloomMax: 0, kick: 0.6, knockback: 8, crit: 0             // 不暴擊（輸出靠技能）
    },
    // ------------------------------------------------------------ 38：咒印（V0.8）——被動「古老巫術」引爆咒印造成的傷害與擊殺
    { id: 'curse', name: '咒印', type: 'skill', skill: 'curse' },
    // ------------------------------------------------------------ 39~41：第二套技能組的 Q、E、C 造成的傷害與擊殺（V0.8；set = 第幾套）
    { id: 'char_skill_q2', name: '角色技能', type: 'skill', skill: 'charskill', slot: 0, set: 1 },
    { id: 'char_skill_e2', name: '角色技能', type: 'skill', skill: 'charskill', slot: 1, set: 1 },
    { id: 'char_skill_c2', name: '角色技能', type: 'skill', skill: 'charskill', slot: 2, set: 1 },
    // ------------------------------------------------------------ 42：硬血長矛（V0.8.1）——吸血鬼的第三把專屬近戰武器（按 3）。
    // 被動到「杯中滿溢」（90 層，保留到死亡）才能用，還沒到換不過去。出手比利爪慢，但刺得遠、傷害高，命中時回復生命（吸血）。
    {
      id: 'lance', name: '硬血長矛', type: 'melee', key: 0, charOnly: 'vampire', thrust: true, trait: '吸血鬼專屬・長距離・命中回血',
      damage: 36, range: 40, arc: 40, cooldown: 0.65, windup: 0.14, active: 0.08,       // 每秒約 55（利爪 75），一下 36、刺得到 40 px
      knockback: 140, stun: 0, moveMult: 1.0, swingMoveMult: 0.7,
      leech: 0.25,                                                       // 命中時回復造成的傷害的 25%（一下大約 9）
      arcColor: '#c8102e',                                               // 刺擊的顏色
      chain: [{}, {}, { arc: 90, kb: 1.8, lunge: 10, fin: true }]        // 刺、刺，第三下踏前橫掃
    },
    // ------------------------------------------------------------ 43：R 的終結技（V0.8.1）；44：血液擴散的炸開與血霧（V0.8.1）——只當作事件代號
    { id: 'char_skill_r', name: '角色技能', type: 'skill', skill: 'charskill', slot: 4, ofKind: 'opening' },
    { id: 'char_skill_diffuse', name: '角色技能', type: 'skill', skill: 'charskill', slot: 1, ofKind: 'diffuse' },
    // ------------------------------------------------------------ 45~46：喪屍模式的敵人的攻擊（V0.9）。charOnly 是 npc 角色，玩家拿不到、配置和圖鑑都看不到。
    // 每一波的傷害成長倍率在 shared/modes.js 的 zombie.horde（damageGrowth），這裡是第 1 波的數值。
    // 45 撕咬：普通喪屍。出手慢（看得到牠撲過來），咬到會抓住你一下（grip：0.7 秒內移動速度 −45%）
    {
      id: 'zbite', name: '撕咬', type: 'melee', key: 0, charOnly: 'zombie', trait: '喪屍專屬・抓住',
      damage: 10, range: 12, arc: 100, cooldown: 1.1, windup: 0.32, active: 0.1,
      knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 0.35, crit: 0,
      grip: { time: 0.7, slow: 0.45 },
      arcColor: '#9cc26a'
    },
    // 46 抓撓：特殊感染者。出手快、傷害低（主要的傷害是 Q「直撲」，在 shared/characters.js）
    {
      id: 'zclaw', name: '抓撓', type: 'melee', key: 0, charOnly: 'infected', trait: '喪屍專屬・快速',
      damage: 6, range: 12, arc: 110, cooldown: 0.45, windup: 0.08, active: 0.06,
      knockback: 30, stun: 0, moveMult: 1.0, swingMoveMult: 0.8, crit: 0,
      arcColor: '#ff4b3a'
    },
    // ------------------------------------------------------------ 47：法術（V0.9.1）——測試用角色「食腐者之王」的專屬遠程武器。
    // 普攻從黑杖頂端的魂火射出一道拖著殘魂的灰綠色法術；打中一個人之後炸成骷髏形的霧，再蔓延到附近的敵人身上（群攻），每跳一次威力打折。
    // 打中的每一個人都疊一層凋零（被動「枯朽法術」，shared/characters.js 的 wither）。不耗彈藥。牆擋得住法術，也擋得住蔓延的霧。
    {
      id: 'plague', name: '法術', type: 'gun', key: 0, charOnly: 'carrion', auto: true, noAmmo: true, bolt: true, staff: true, trait: '食腐者之王專屬・亡魂法術・打中後蔓延到附近的敵人（群攻）・不耗彈藥・凋零',
      damage: 18, cooldown: 0.45, mag: 0, reserve: 0, reload: 0,         // 每發 18、0.45 秒一發（單體每秒 40）
      bulletSpeed: 320, range: 250, spread: 1.5, moveSpread: 1.5, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 0.8, knockback: 10, crit: 0,
      jump: { n: 3, range: 80, falloff: 0.8 }                            // 打中之後再跳 3 個人：每一跳 80 px 內最近的敵人、傷害 ×0.8（18 → 14 → 12 → 9）
    },
    // ------------------------------------------------------------ 48：食腐者的爪（V0.9.1）——食腐者之王的祭壇召喚出來的「食腐者」（npc）。玩家拿不到
    {
      id: 'scavclaw', name: '食腐者的爪', type: 'melee', key: 0, charOnly: 'scavenger', trait: '召喚物專屬',
      damage: 9, range: 12, arc: 100, cooldown: 0.6, windup: 0.12, active: 0.06,
      knockback: 20, stun: 0, moveMult: 1.0, swingMoveMult: 0.7, crit: 0,
      arcColor: '#d4dccb'
    },
    // ------------------------------------------------------------ 49：拳腳（V0.9.2）——角色「狼之時刻」的專屬近戰武器。
    // 空手：左拳、右拳、踢腿的三段連擊。前兩拳又快又短；第三下的踢擊比較痛、打得比較遠，會把人踢退（大約 36 px），踢完收腿慢一點。
    // 傷害照樣吃角色被動「狼之時刻」的無視防禦（護甲不吸收、盾擋不住）。
    {
      id: 'brawl', name: '拳腳', type: 'melee', key: 0, charOnly: 'wolf', body: true, trait: '狼之時刻專屬・拳、拳、踢三段連擊・第三下踢退',
      damage: 14, range: 16, arc: 90, cooldown: 0.26, windup: 0.06, active: 0.07,       // 一拳 14、0.26 秒一下
      knockback: 40, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      arcColor: '#8a5cc8',
      // 左拳、右拳、踢：第三下傷害 ×1.6（22）、多打 6 px、角度 +30°、擊退 ×8（320，大約踢退 36 px）、往前踏 8 px，打完的間隔 ×1.5（一輪三下約 0.91 秒、50 傷害，每秒約 55）
      chain: [{}, {}, { kick: true, dmg: 1.6, range: 6, arc: 30, kb: 8, lunge: 8, cd: 1.5, fin: true }]
    },
    // ------------------------------------------------------------ 50~51：測試用角色「血宴君王」的專屬武器（V0.9.4；數值是給測試用的，沒有考慮平衡）
    // 50 君主之刃：血凝成的長劍。揮砍範圍寬（150°，第三下再多 60°），兩刀橫斬、第三刀踏前大迴旋
    {
      id: 'kingsblade', name: '君主之刃', type: 'melee', key: 0, charOnly: 'sovereign', trait: '血宴君王專屬・揮砍範圍寬',
      damage: 48, range: 34, arc: 150, cooldown: 0.5, windup: 0.12, active: 0.1,       // 一下 48、0.5 秒一下（每秒 96；暴君的脈搏、血稅另外加）
      knockback: 150, stun: 0, moveMult: 1.0, swingMoveMult: 0.8,
      arcColor: '#ff2a3c', arcColor2: '#f2c037',                         // 劍光的顏色；arcColor2 = 外面再一道（只影響畫面）
      chain: [{}, {}, { arc: 60, lunge: 12, kb: 1.8, fin: true }]
    },
    // 51 凝血矛：把血凝成一支矛擲出去，貫穿路上所有敵人（pierce）。不耗彈藥。算是槍：近戰競技不會帶進場
    {
      id: 'clotspear', name: '凝血矛', type: 'gun', key: 0, charOnly: 'sovereign', auto: true, noAmmo: true, pierce: true, spear: true, trait: '血宴君王專屬・貫穿敵人・不耗彈藥',
      damage: 42, cooldown: 0.6, mag: 0, reserve: 0, reload: 0,         // 一支 42、0.6 秒一支（單體每秒 70）
      bulletSpeed: 420, range: 300, spread: 0.5, moveSpread: 1.5, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 1.5, knockback: 60
    },
    // ------------------------------------------------------------ 52：角色技能射出去的投射物（V0.9.4 環列儀仗的硬血長槍）。只當作事件代號：
    // 子彈的速度、射程、傷害由技能資料決定（伺服器記在每一發上：b.sp / b.max / b.dmg），這裡只說它會貫穿、畫成一支矛
    { id: 'char_skill_pikes', name: '角色技能', type: 'skill', skill: 'charskill', slot: 1, set: 1, ofKind: 'pikes', proj: true, pierce: true, spear: true, bulletSpeed: 360, range: 240, damage: 0 },
    // ------------------------------------------------------------ 53~55：角色被動造成的傷害與擊殺（V0.9.4）。名字只是後備，畫面顯示的是擊殺者角色資料裡那個被動的名字
    { id: 'undying_drain', name: '抽血', type: 'skill', skill: 'undying' },
    { id: 'flight_burst', name: '落地血爆', type: 'skill', skill: 'flightburst' },
    { id: 'investiture', name: '處決', type: 'skill', skill: 'investiture' },
    // ------------------------------------------------------------ 56：巨錘（V0.9.5）——測試用角色「品牌經理」的專屬近戰武器：比人還高的雙頭巨錘。
    // 又重又慢、打得遠；揮擊沒打中人時會砸在地上，一道衝擊波沿著揮擊方向往前延伸，打傷路徑上的敵人（slam）。
    // 傷害、攻擊速度、揮擊的距離、衝擊波的長度都吃角色被動「保存的使命」的層數（每層 +20%）。
    {
      id: 'maul', name: '巨錘', type: 'melee', key: 0, charOnly: 'brandmgr', body: true, trait: '品牌經理專屬・沒打中人就砸地，衝擊波往前延伸',
      damage: 45, range: 36, arc: 110, cooldown: 0.85, windup: 0.24, active: 0.1,        // 一錘 45、0.85 秒一下（1 層神域：54、0.71 秒）
      knockback: 280, stun: 0.15, moveMult: 1.0, swingMoveMult: 0.6,
      arcColor: '#ffd84a',
      // 左右交替各揮一錘；兩錘沒有差別（只影響畫面往哪一邊揮）
      chain: [{ fin: true }, { fin: true }],
      slam: {
        range: 100,             // 衝擊波從錘頭砸下的地方往前跑 100 px
        width: 24,              // 寬 24 px（兩邊各 12）
        speed: 480,             // 每秒 480 px（0.2 秒跑完）
        damage: 32,             // 路徑上每個敵人 32
        knockback: 160,
        stun: 0
      }
    },
    // 57：釘子追擊（V0.9.5；被動「黑之誓約」這一類追加的釘子造成的傷害與擊殺）
    { id: 'nail_pursuit', name: '釘子追擊', type: 'skill', skill: 'nailpursuit' },
    // 58：C 那一格的強化版（V0.9.5，技能 kind 'sever'；原本的 C 沿用 34）
    { id: 'char_skill_sever', name: '角色技能', type: 'skill', skill: 'charskill', slot: 2, ofKind: 'sever' },
    // ------------------------------------------------------------ 59：荊棘大劍（V0.11）——角色「杜拉罕」的專屬近戰武器：纏滿荊棘的雙手大劍。
    // 使用者指定：傷害 30、攻擊距離 34 px、0.6 秒一下。其餘（角度、前搖、擊退、連段）是製作端定的。
    // 兩下橫斬、第三下踏前重劈（角度再開 30°、擊退 ×1.6）；攻擊動作畫在 48×48 的角色圖裡（body）。騎在馬上的期間不能普攻（角色資料的 mount）。
    {
      id: 'thornblade', name: '荊棘大劍', type: 'melee', key: 0, charOnly: 'dullahan', body: true, trait: '杜拉罕專屬・雙手大劍・第三下踏前重劈',
      damage: 30, range: 34, arc: 120, cooldown: 0.6, windup: 0.16, active: 0.1,         // 一下 30、0.6 秒一下（每秒 50）
      knockback: 170, stun: 0, moveMult: 1.0, swingMoveMult: 0.7,
      arcColor: '#5fb4ff',                                               // 劍光：幽藍
      chain: [{}, {}, { arc: 30, lunge: 8, kb: 1.6, fin: true }]
    },
    // 60：X 的騎乘（V0.11，角色資料的 mount）騎在馬上撞到人的傷害與擊殺——只當作事件代號（Q、E 沿用 27、33）
    { id: 'char_skill_mount', name: '角色技能', type: 'skill', skill: 'charskill', slot: 5, ofKind: 'mount' },
    // ------------------------------------------------------------ 61~62：角色「魅魔」的兩把專屬武器（V0.12）
    // 61 惡魔尾鞭：用心形尖端的長尾抽人。使用者指定：傷害 18、距離 40 px、0.5 秒一下；其餘（角度、前搖、擊退、連段）是製作端定的。
    // 抽、抽，第三下轉身橫掃（角度再開 50°、擊退 ×1.6）。攻擊動作畫在 48×48 的角色圖裡（body）。
    {
      id: 'tailwhip', name: '惡魔尾鞭', type: 'melee', key: 0, charOnly: 'succubus', body: true, trait: '魅魔專屬・長尾抽擊・第三下橫掃',
      damage: 18, range: 40, arc: 80, cooldown: 0.5, windup: 0.12, active: 0.1,          // 一下 18、0.5 秒一下（每秒 36；第一階段的攻速 +20% 之後每秒約 43）
      knockback: 110, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      arcColor: '#ff5fa8', arcColor2: '#ffd0e6',
      chain: [{}, {}, { arc: 50, kb: 1.6, fin: true }]
    },
    // 62 暴食的渴望：射出一張長滿利齒的暗紫色巨口咬向敵人。使用者指定：傷害 22、距離 200 px、0.9 秒一發、命中回復 4 生命、不耗彈藥；
    // 飛行速度、散布、擊退是製作端定的。被動 craving 升到第二階段才能用（角色資料的 craving.tiers[…].weapon）。算是槍：近戰競技不會帶進場。
    {
      id: 'gluttony', name: '暴食的渴望', type: 'gun', key: 0, charOnly: 'succubus', auto: true, noAmmo: true, maw: true, trait: '魅魔專屬・第二階段解鎖・命中回復生命・不耗彈藥',
      damage: 22, cooldown: 0.9, mag: 0, reserve: 0, reload: 0,         // 一發 22、0.9 秒一發（每秒約 24）
      bulletSpeed: 300, range: 200, spread: 0.5, moveSpread: 1, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 1, knockback: 30,
      hitHeal: 4                                                         // 真的咬到人（扣到生命或護甲）就回復 4 生命
    },
    // ------------------------------------------------------------ 63：魔彈（V0.16）——角色「魔彈射手」的專屬武器：一把長獵槍。
    // 使用者指定：左鍵進入瞄準（本體站定、視角離開身體）、在目標處按住畫法陣、拖曳決定方向、放開後前搖 1 秒（V0.74.1 起 0.7 秒）射出；
    // 傷害 70、射程全地圖、被牆擋下、射完 2 秒生成下一發。飛行速度、擊退、大小、腳步聲的距離是製作端定的。
    // 算是槍：近戰競技不會帶進場。貫穿目標、無視防禦是角色的被動（pierce）；不會暴擊。
    {
      id: 'magicbullet', name: '魔彈', type: 'gun', key: 0, charOnly: 'marksman', auto: false, noAmmo: true, body: true, trait: '魔彈射手專屬・瞄準時本體不動・全地圖射程・貫穿',
      damage: 70, cooldown: 2, mag: 0, reserve: 0, reload: 0,
      bulletSpeed: 1100, range: 2000, spread: 0, moveSpread: 0, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 3, knockback: 120, crit: 0, pierce: true,
      circle: { windup: 0.7, near: 130, far: 180, drag: 12, hitRadius: 4, cancel: 0.5, turn: 5, turnFast: 15, turnGap: 0.07 }
    },
    // 64：魔彈的藍黑色火焰（被動 pierce 的 burnDamage）燒的傷害與擊殺
    { id: 'hexfire', name: '魔彈之火', type: 'skill', skill: 'hexfire' },
    // 65：第七發掉頭射死自己（被動 pact）
    { id: 'recoil_bullet', name: '反噬的魔彈', type: 'skill', skill: 'recoilbullet' },
    // ------------------------------------------------------------ 66：骨爪（V0.17）——角色「皮行者」的專屬武器。
    // 使用者指定：傷害 18、0.45 秒一下。攻擊距離、角度、擊退、連段是製作端定的（手臂過長，所以比利爪遠）。
    {
      id: 'boneclaw', name: '骨爪', type: 'melee', key: 0, charOnly: 'skinwalker', body: true, trait: '皮行者專屬・過長的手臂・第三下撲抓',
      damage: 18, range: 26, arc: 110, cooldown: 0.45, windup: 0.1, active: 0.08,
      knockback: 60, stun: 0, moveMult: 1.0, swingMoveMult: 0.9,
      arcColor: '#e8dcc0', arcColor2: '#c8433a',
      chain: [{}, {}, { lunge: 8, kb: 2, arc: 80, fin: true }]
    },
    // ------------------------------------------------------------ 67：踹（V0.19）——角色「環繞世界之蛇」的專屬武器（按 1）。
    // 使用者指定：傷害 40、0.5 秒一下、距離 30 px、擊退極強、踹到牆上再加 20 傷害並暈眩 0.5 秒。角度、擊退的數字是製作端定的。
    {
      id: 'stomp', name: '踹', type: 'melee', key: 0, charOnly: 'serpent', body: true, trait: '環繞世界之蛇專屬・擊退極強・踹到牆上再加傷害和暈眩',
      damage: 40, range: 30, arc: 80, cooldown: 0.5, windup: 0.12, active: 0.08,
      knockback: 1000, stun: 0, moveMult: 1.0, swingMoveMult: 0.8,
      arcColor: '#5fe0c8',
      wallSlam: { damage: 20, stun: 0.5 },
      chain: [{ kick: true }, { kick: true }]
    },
    // ------------------------------------------------------------ 68：巨尾（V0.19）——環繞世界之蛇的第二把（按 2）。伺服器邏輯在 server/serpent.js。
    // 使用者指定：1.6 秒一下、落點 40 ~ 320 px、0.5 秒後破土、半徑 100 px、中心一半範圍 200 傷害暈眩 1 秒、外圈 100 傷害並擊飛、裂痕留 4 秒、揮尾時可以移動。
    // rise 揚起、fall 砸下的時間、外圈擊飛的力道（knockback）和離地的時間（launch）、point 抬手的時間是製作端定的。
    {
      id: 'worldtail', name: '巨尾', type: 'melee', key: 0, charOnly: 'serpent', body: true, trait: '環繞世界之蛇專屬・從地底破土而出的蛇尾・無視牆壁',
      damage: 200, range: 320, arc: 360, cooldown: 1.6, windup: 0, active: 0, crit: 0,
      knockback: 420, stun: 0, moveMult: 1.0, swingMoveMult: 1,      // 暈眩、擊飛都在下面的 tail（這裡的 stun 是一般揮擊用的，巨尾沒有）
      arcColor: '#2aa79b',
      tail: {
        min: 40, max: 320, radius: 100, inner: 0.5, damage: 200, outer: 100, stun: 1, knockback: 420, launch: 0.45,
        delay: 0.5, rise: 0.34, fall: 0.26, point: 0.45, crack: 4,
        viewZoom: 1.3, look: 0.85              // 拿著的時候視野放大幾倍、鏡頭往準心靠多少（最遠的落點要指得到、看得到尾巴揚起來）
      }
    },
    // ------------------------------------------------------------ 69：樺樹枝（V0.21）——角色「聖誕魔人」的專屬武器。
    // 使用者指定：傷害 22、0.6 秒一下、距離 46 px、命中流血 3 秒共 9 傷害。角度、擊退、連段是製作端定的。
    {
      id: 'birch', name: '樺樹枝', type: 'melee', key: 0, charOnly: 'yulefiend', body: true, trait: '聖誕魔人專屬・抽打會流血',
      damage: 22, range: 46, arc: 95, cooldown: 0.6, windup: 0.13, active: 0.08,
      knockback: 70, stun: 0, moveMult: 1.0, swingMoveMult: 0.85,
      arcColor: '#d9c3a0', arcColor2: '#c0202c',
      bleed: { damage: 9, time: 3, tick: 0.5 },      // 真的打到人就讓他流血（同一個人再打中只重新計時）
      chain: [{}, {}, { kb: 1.8, fin: true }]
    },
    // 70、71：禮物裡的煤炭（和它的燃燒）、整人玩具——別人打開之後造成的傷害與擊殺算放禮物的人
    { id: 'gift_coal', name: '煤炭', type: 'skill', skill: 'giftcoal' },
    { id: 'gift_prank', name: '整人玩具', type: 'skill', skill: 'giftprank' },
    // ------------------------------------------------------------ 72：御幣（V0.27）——角色「巫女」的專屬武器。
    // 使用者指定：傷害 18、0.5 秒一下、距離 44 px、110°；連續第三下往前散出五張紙垂（飛 160 px、每張 8 傷害）。擊退、紙垂散開的角度和速度是製作端定的。
    {
      id: 'gohei', name: '御幣', type: 'melee', key: 0, charOnly: 'miko', body: true, trait: '巫女專屬・第三下散出紙垂',
      damage: 18, range: 44, arc: 110, cooldown: 0.5, windup: 0.1, active: 0.08,
      knockback: 60, stun: 0, moveMult: 1.0, swingMoveMult: 0.9,
      arcColor: '#fbf7ef', arcColor2: '#d8152b',
      shide: { count: 5, spread: 56 },               // 連段裡寫 shide: true 的那一下散出去（武器 73）；spread = 五張一共張開幾度
      chain: [{}, {}, { kb: 1.4, fin: true, shide: true }]
    },
    // 73：散出去的紙垂（普攻的一部分）；74：荒魂的火（地獄變相的燃燒）
    { id: 'shide', name: '紙垂', type: 'skill', skill: 'shide', proj: true, bulletSpeed: 300, range: 160, damage: 8, knockback: 20, crit: 0 },
    { id: 'hellfire', name: '荒魂之火', type: 'skill', skill: 'hellfire' },
    // ------------------------------------------------------------ 75：絲線（V0.33）——角色「福爾圖娜」的專屬武器。
    // 使用者指定：傷害 8（必定暴擊 = 12）、1.1 秒一下、射程 260 px、被牆擋下、碰到隊友改成連結。飛行速度、擊退是製作端定的。
    // thread：碰得到隊友（server/room.js 的 updateBullets → threadLink）。anyMode：近戰競技也能帶（它不是槍，只是走子彈那一條路）
    {
      id: 'goldthread', name: '絲線', type: 'gun', key: 0, charOnly: 'fortuna', auto: true, noAmmo: true, body: true, thread: true, anyMode: true, trait: '福爾圖娜專屬・碰到隊友會連結・不耗彈藥',
      damage: 8, cooldown: 1.1, mag: 0, reserve: 0, reload: 0,
      bulletSpeed: 560, range: 260, spread: 0, moveSpread: 0, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 0.3, knockback: 0
    },
    // 76：盟約（右鍵射出去的線；不造成傷害）
    { id: 'covenant', name: '盟約', type: 'skill', skill: 'covenant', proj: true, thread: true, bulletSpeed: 560, range: 260, damage: 0, knockback: 0, crit: 0 },
    // ------------------------------------------------------------ 77：光之巨錘（V0.36）——測試用角色「神父」的專屬近戰武器。
    // 平常不顯現，出手時由光線在 form 秒內拼成比身體還大的雙頭巨錘，揮完碎成光粒（畫面在 public/js/liturgy.js；body = 不畫一般的武器）。
    // 使用者指定：三段連擊，1 秒內沒接就重來；1 橫掃 60 傷害、70 px、160°、0.8 秒；2 反向橫掃 60 傷害、擊退較強；
    //             3 高舉砸下：前方 60 px 處、半徑 60 px、110 傷害、附加兩根釘、震開周圍的人、1.1 秒；出手前光輪先亮一下，地上出現錘影。
    // 其餘（前搖多久、擊退的數字、震開多大一圈）是製作端定的。判定在 server/priest.js 的 hammerSwing()：不看牆、掩體、盾牌、結界。
    // steps 的每一段：dmg 傷害、time 這一段到下一次出手的間隔、windup 前搖（光輪亮起、錘影出現到打下去）、kb 擊退、nails 命中附加幾根釘；
    //   橫掃：range 距離、arc 角度、back = 反方向揮（只影響畫面）；砸下（smash）：ahead 落點在前方多遠、radius 傷害半徑、push 震開的半徑、pushKb 震開的力道
    {
      id: 'lighthammer', name: '光之巨錘', type: 'melee', key: 0, charOnly: 'priest', body: true, trait: '神父專屬・三段連擊・盾牌、掩體、牆壁、結界都擋不住',
      damage: 60, range: 70, arc: 160, cooldown: 0.8, windup: 0.32, active: 0.1,
      knockback: 180, stun: 0, moveMult: 1.0, swingMoveMult: 1.0,
      arcColor: '#fff3c4',
      hammer: {
        form: 0.15,             // 光線拼成巨錘要幾秒
        window: 1,              // 上一段可以再出手之後，幾秒內沒接就從第一段重來
        steps: [
          { dmg: 60, range: 70, arc: 160, time: 0.8, windup: 0.32, kb: 180, nails: 1 },
          { dmg: 60, range: 70, arc: 160, time: 0.8, windup: 0.32, kb: 340, nails: 1, back: true },
          { dmg: 110, smash: true, ahead: 60, radius: 60, time: 1.1, windup: 0.5, kb: 300, nails: 2, push: 100, pushKb: 320 }
        ]
      }
    },
    // ------------------------------------------------------------ 78 ~ 87：變幻莫測（V0.43）——角色「魅影」的專屬武器，判定在 server/phantom.js。
    // 平時是短杖；每次攻擊隨機抽一種（fickle 的清單），出手的瞬間展開、打完收回短杖。間隔、距離、角度全部照抽到的那一種。
    // 使用者指定：每一種的傷害、間隔、距離、效果；前搖、判定多久、擊退、沒寫的角度是製作端定的。
    // form 的欄位：no 第幾格（0 起，快照與 HUD 的九格用）、armor 無視護甲、back 從背後的傷害倍率、slow / slowTime 緩速、pull 最多往自己拉近幾 px
    {
      id: 'cane', name: '變幻莫測', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '魅影專屬・每次攻擊隨機展開九種武器之一・攻擊時移動不減速',
      damage: 25, range: 30, arc: 90, cooldown: 0.6, windup: 0.1, active: 0.08,      // 只有顯示用（九種的平均）；實際照抽到的那一種
      knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#d9dce6',
      fickle: ['phaxe', 'phawl', 'phsword', 'phgun', 'phhammer', 'phgreat', 'phlance', 'phwhip', 'phscythe']
    },
    { id: 'phaxe', name: '手斧', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測・流血 3 秒共 9', damage: 22, range: 30, arc: 100, cooldown: 0.5, windup: 0.1, active: 0.08, knockback: 60, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#d9dce6', bleed: { damage: 9, time: 3, tick: 1 }, form: { no: 0 } },
    { id: 'phawl', name: '錐', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測・無視護甲・從背後傷害 ×2', damage: 14, range: 26, arc: 50, cooldown: 0.3, windup: 0.05, active: 0.06, knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#f4f4fa', form: { no: 1, armor: true, back: 2 } },
    { id: 'phsword', name: '手半劍', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測', damage: 24, range: 38, arc: 120, cooldown: 0.55, windup: 0.1, active: 0.08, knockback: 80, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#d9dce6', form: { no: 2 } },
    { id: 'phgun', name: '槍', type: 'gun', key: 0, charOnly: 'phantom', auto: true, noAmmo: true, body: true, trait: '變幻莫測・唯一的遠程・不耗彈藥', damage: 30, cooldown: 0.8, mag: 0, reserve: 0, reload: 0, bulletSpeed: 760, range: 220, spread: 0, moveSpread: 0, pellets: 1, moveMult: 1.0, bloom: 0, bloomMax: 0, kick: 1.2, knockback: 60, form: { no: 3 } },
    { id: 'phhammer', name: '錘子', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測・暈眩 0.3 秒', damage: 32, range: 30, arc: 90, cooldown: 0.9, windup: 0.2, active: 0.08, knockback: 120, stun: 0.3, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#c9ccd6', form: { no: 4 } },
    { id: 'phgreat', name: '大劍', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測', damage: 38, range: 46, arc: 150, cooldown: 1, windup: 0.24, active: 0.1, knockback: 160, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#eef0f7', form: { no: 5 } },
    { id: 'phlance', name: '長槍', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測・直刺貫穿', damage: 26, range: 62, arc: 22, cooldown: 0.65, windup: 0.12, active: 0.07, knockback: 90, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#eef0f7', form: { no: 6 } },
    { id: 'phwhip', name: '鞭子', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測・緩速 25% 一秒', damage: 16, range: 75, arc: 40, cooldown: 0.5, windup: 0.12, active: 0.08, knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#8a2430', form: { no: 7, slow: 0.25, slowTime: 1 } },
    { id: 'phscythe', name: '鐮刀', type: 'melee', key: 0, charOnly: 'phantom', body: true, trait: '變幻莫測・把人往自己拉近', damage: 28, range: 44, arc: 180, cooldown: 0.75, windup: 0.16, active: 0.1, knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#d9dce6', form: { no: 8, pull: 22 } },
    // ------------------------------------------------------------ 88：大劍（V0.45）——角色「歌利亞」的專屬武器。
    // 使用者指定：傷害 130、3.3 秒一下（V0.47.1；原本 115、2.6 秒）、舉劍 0.9、揮出 0.15，其餘收劍、不會暴擊、格擋時強制擊退 140 px、撞牆 40 傷害；距離、角度（V0.47.1 要求更寬更長：62 → 80 px、140 → 170°）、擊退多遠、舉劍時走多快是製作端定的。
    // heft 的欄位：shove 對方舉盾擋下時強制擊退幾 px、slide 滑行幾秒、crash 滑行中撞到牆或掩體的傷害、armor true = 無視護甲（盾照樣擋得住）、
    //             stagger 打中人的硬直幾秒（V0.48.1：不能動、不能出手；舉盾擋下的不算，「受擊硬直」的減免照算）、
    //             recover 揮完之後的後搖幾秒（V0.49.1：站在原地，不能走、不能出手、不能放技能；攻擊間隔照樣在算）、stamina 每一刀要幾成體力（不夠就舉不起來）。勇士歌利亞作用中這兩樣都沒有
    {
      id: 'colossusblade', name: '大劍', type: 'melee', key: 0, charOnly: 'goliath', body: true, trait: '歌利亞專屬・舉劍很久但打不斷・無視護甲・一刀 30% 體力・範圍內每個人都砍到・擋得住也推得走',
      damage: 130, range: 80, arc: 170, cooldown: 4, windup: 0.9, active: 0.15, crit: 0,
      knockback: 340, stun: 0, moveMult: 1.0, swingMoveMult: 0.45, arcColor: '#c9ccd6',
      heft: { shove: 140, slide: 0.5, crash: 40, armor: true, stagger: 0.3, recover: 1, stamina: 0.3 }
    },
    { id: 'shield_crash', name: '撞牆', type: 'skill', skill: 'shieldcrash' },
    // ------------------------------------------------------------ 90：指揮棒（V0.47）——角色「樂團指揮」的專屬武器。
    // 使用者指定：8 傷害、0.7 秒一下、180 px、命中讓對方攻速 −10% 持續 1.5 秒。音波飛多快、近戰競技照樣帶（anyMode）是製作端定的。
    {
      id: 'baton', name: '指揮棒', type: 'gun', key: 0, charOnly: 'conductor', auto: true, noAmmo: true, anyMode: true, body: true, trait: '樂團指揮專屬・音波・命中讓對方攻速 −10% 一秒半・不耗彈藥',
      damage: 8, cooldown: 0.7, mag: 0, reserve: 0, reload: 0, bulletSpeed: 460, range: 180, spread: 0, moveSpread: 0, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 0, knockback: 0, wave: { lag: 0.1, time: 1.5 }
    },
    // ------------------------------------------------------------ 91：巨劍（V0.50）——測試用角色「歌利亞勇士」的專屬武器。
    // 使用者指定：傷害 150、距離 150 px、角度 220°、舉劍 0.8、揮出 0.2、後搖 2 秒（移速剩三成）、不會暴擊、格擋時強制擊退 140 px、撞牆 40 傷害；擊退多遠、舉劍時走多快是製作端定的。
    // 沒有寫無視護甲、硬直，所以沒有（歌利亞的大劍有）。
    // heft.bury（V0.50）：揮完劍砍進地裡 time 秒——不能攻擊、轉向、放技能、丟東西，移速 × move；cooldown = 舉劍 + 揮出 + bury.time
    {
      id: 'titansword', name: '巨劍', type: 'melee', key: 0, charOnly: 'paragon', body: true, trait: '歌利亞勇士專屬・舉劍打不斷・範圍內每個人都砍到・擋得住也推得走・揮完要兩秒才拔得出來',
      damage: 150, range: 150, arc: 220, cooldown: 3, windup: 0.8, active: 0.2, crit: 0,
      knockback: 420, stun: 0, moveMult: 1.0, swingMoveMult: 0.45, arcColor: '#ff7a3c',
      heft: { shove: 140, slide: 0.5, crash: 40, bury: { time: 2, move: 0.3 } }
    },
    // ------------------------------------------------------------ 92：咒言（V0.51）——角色「女妖」的專屬武器。
    // 使用者指定：平射、10 傷害、0.5 秒一發、230 px、不耗彈藥、牆與掩體擋得住、命中輪流附上生蝶和死蝶。飛多快、不暴擊、近戰競技照樣帶（anyMode）是製作端定的。
    {
      id: 'dirge', name: '咒言', type: 'gun', key: 0, charOnly: 'banshee', auto: true, noAmmo: true, anyMode: true, body: true, moth: true, trait: '女妖專屬・命中輪流附上生蝶與死蝶・不耗彈藥',
      damage: 10, cooldown: 0.5, mag: 0, reserve: 0, reload: 0, bulletSpeed: 330, range: 230, spread: 0, moveSpread: 0, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 0, knockback: 0, crit: 0
    },
    // ------------------------------------------------------------ 93：死蝶引爆（V0.51）——被動「四散之蝶」引爆與傳播造成的傷害與擊殺
    { id: 'moth_burst', name: '死蝶', type: 'skill', skill: 'mothburst' },
    // ------------------------------------------------------------ 94：歌劇院的大水晶燈（V0.54，server/opera.js）砸下來造成的傷害與擊殺
    { id: 'chandelier', name: '大水晶燈', type: 'skill', skill: 'chandelier' },
    // ------------------------------------------------------------ 95 ~ 97：東京（V0.60，server/tokyo.js）：從東京塔掉下去、被掉下來的人砸到、末班電車
    { id: 'towerfall', name: '從東京塔墜落', type: 'skill', skill: 'towerfall' },
    { id: 'fallenbody', name: '從天而降的人', type: 'skill', skill: 'fallenbody' },
    { id: 'lasttrain', name: '末班電車', type: 'skill', skill: 'lasttrain' },
    // ------------------------------------------------------------ 98：花尾（V0.62）——角色「快樂玫瑰」的專屬武器。
    // 使用者指定：近戰長鞭、28 傷害、64 px、1.1 秒一下、30% 機率附上 1 層快感。角度、前搖、擊退、不暴擊以外的手感是製作端定的。
    // 甩尾抽擊：動作畫在 48×48 的角色圖裡（body）。thrill = 真的打到人的時候幾成機率附上一層快感（角色要有被動 thrill）
    {
      id: 'bloomtail', name: '花尾', type: 'melee', key: 0, charOnly: 'happyrose', body: true, thrill: 0.3, trait: '荊棘公交專屬・長鞭甩尾・三成機率附上快感',
      damage: 28, range: 64, arc: 50, cooldown: 1.1, windup: 0.22, active: 0.1,
      knockback: 120, stun: 0, moveMult: 1.0, swingMoveMult: 0.8,
      arcColor: '#6fbf5a', arcColor2: '#f4f7ea'
    },
    // ------------------------------------------------------------ 99：快感引爆（V0.62）——被動「難以忍受的快感」按 R 引爆造成的傷害與擊殺
    { id: 'bliss_burst', name: '快感引爆', type: 'skill', skill: 'blissburst' },
    // ------------------------------------------------------------ 100 ~ 102：林德蠕龍（V0.63）。伺服器邏輯在 server/lindworm.js
    // 100 前爪＋尾掃。使用者指定：1.1 秒一下、三段循環；第一、二下前爪 32 傷害、80 px、90°；第三下尾掃 44 傷害、半徑 120 px、掃過兩側和背後、把人打退。
    //   前搖、判定多久、擊退多少、連段記多久是製作端定的。動作畫在角色圖和身體上（body）。
    //   連段的 back = 這一下的扇形朝背後（尾掃：前爪的 90° 加上 arc 180 = 270°，正前方 90° 掃不到）；chainKeep = 停手幾秒內還接得上下一段（一般武器是 CHAIN_WINDOW）
    {
      id: 'wyrmclaw', name: '前爪與尾掃', type: 'melee', key: 0, charOnly: 'lindworm', body: true, trait: '林德蠕龍專屬・手很長・第三下尾掃掃過兩側和背後',
      damage: 28, range: 80, arc: 90, cooldown: 1.1, windup: 0.32, active: 0.12,
      knockback: 70, stun: 0, moveMult: 1.0, swingMoveMult: 0.6, chainKeep: 3,
      arcColor: '#e6dfc4', arcColor2: '#6b8f52',
      chain: [{}, { left: true }, { tail: true, back: true, dmg: 1.36, range: 40, arc: 180, kb: 5.5, fin: true }]      // 38 = 28 × 1.36（V0.74.1 調低，原本 32／44）；120 = 80 + 40；擊退 385（大約 48 px）
    },
    // 101 毒液吐息。使用者指定：1.8 秒一次、往前 160 px 的扇形 45°、24 傷害（V0.74.1 起 22）、中毒 3 秒共 15（12）、地上留一灘毒液 3 秒、踩到緩速 20%、牆與掩體擋得住、不耗彈藥。
    //   算近戰那一類的揮擊（判定用同一套扇形，牆擋得住）：不是「射出去的普攻」，所以近戰競技照樣帶著、盾牌照近戰擋。
    //   breath：poison 中毒一共多少傷害、poisonTime 幾秒、tick 每幾秒一跳；pool 地上的毒液留幾秒、slow 踩到緩速幾成
    {
      id: 'venombreath', name: '毒液吐息', type: 'melee', key: 0, charOnly: 'lindworm', body: true, crit: 0, trait: '林德蠕龍專屬・扇形毒霧・中毒並留下毒液',
      damage: 22, range: 160, arc: 45, cooldown: 1.8, windup: 0.4, active: 0.2,
      knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 0.5,
      arcColor: '#2f7d32', arcColor2: '#7fd04a',
      breath: { poison: 12, poisonTime: 3, tick: 0.5, pool: 3, slow: 0.2 }
    },
    // 102 中毒（V0.63）：毒液吐息的持續傷害與擊殺
    { id: 'venom', name: '中毒', type: 'skill', skill: 'venom' },
    // ------------------------------------------------------------ 獵犬（V0.64；伺服器邏輯在 server/hound.js）。編號照陣列的位置排，程式一律用欄位找（spool、missile），不寫死數字。
    // 35mm 自動砲：使用者指定 8 傷害、射程 400、彈速快、每秒 4 發、連射 1.5 秒後升到 8 發、連射 4 秒過熱停 1.5 秒。其餘是製作端定的。
    // V0.64.2（使用者指定）：射速調低、傷害 12、爆炸範圍、燃燒。shell = 砲彈的規則：blast 打中人或撞到牆時爆炸的半徑（範圍內每個敵人各受 damage；直接打中的人只算一次）、
    //   burn { damage 一共燒多少, time 幾秒, tick 每隔幾秒結算 }——直接命中和波及都會點著，再中一次只重新計時。
    // V0.64.4（使用者要求）：射程 400 → 520、爆炸半徑 24 → 36；sight = 拿在手上時視野再放大幾倍（乘在 vehicle.sight 上）；guide = 自己看得到一條直射輔助線（畫面在 public/js/kennel.js 的 drawGuide）。
    // spool = 連射的規則：after 連射幾秒後換成 cooldown 這個間隔、rest 停火多久連射就從頭算。V0.64.5（使用者要求）：不再過熱，可以一直打。
    // turret = 架在砲塔上：畫面由 public/js/hound.js 畫（body），從砲口的位置出手（muzzle = 砲口離車身中心多遠）。不耗彈藥。近戰競技照樣帶（anyMode：不然它只剩拳頭）
    {
      id: 'autocannon', name: '35mm 自動砲', type: 'gun', key: 0, charOnly: 'hound', auto: true, noAmmo: true, anyMode: true, body: true, turret: true, muzzle: 24, trait: '獵犬專屬・砲彈會爆炸、點火・越打越快',
      damage: 12, cooldown: 0.4, mag: 0, reserve: 0, reload: 0,
      bulletSpeed: 760, range: 520, sight: 1.2, guide: true, spread: 1.2, moveSpread: 1.5, pellets: 1, moveMult: 1.0,
      bloom: 0.12, bloomMax: 2.4, kick: 1.2, knockback: 0,
      spool: { after: 1.5, cooldown: 0.2, rest: 0.65 },
      shell: { blast: 36, burn: { damage: 9, time: 3, tick: 0.5 } }
    },
    // 輕型飛彈：使用者指定 4 發、瞄準 0.35 秒鎖定後追蹤、35 傷害、爆炸半徑 40、射程 500、打完裝填 6 秒（換成自動砲照樣裝填）、80 px 內無法鎖定、牆和掩體擋得住。
    // V0.64.2（使用者要求「視野、射程、爆炸範圍和傷害提升」）：傷害 35 → 50、爆炸半徑 40 → 60、射程 500 → 650；sight = 拿在手上時視野再放大幾倍（乘在 vehicle.sight 上）。
    // missile = 飛彈的規則：lock 鎖定要幾秒、pick 準心離他多近才算指著他、minLock 太近不能鎖、blast 爆炸半徑、speed / top / accel 起飛和最快的速度、每秒加多少、
    //   turn 每秒最多轉幾度、lose 準心離開多久鎖定就掉、gap 兩發最少隔幾秒。沒鎖定也射得出去：直直往準心飛。爆炸不分直接命中和波及，都是 damage。
    {
      id: 'lightmissile', name: '輕型飛彈', type: 'gun', key: 0, charOnly: 'hound', body: true, turret: true, muzzle: 14, trait: '獵犬專屬・鎖定後追蹤・打完自動裝填',
      damage: 50, cooldown: 0.5, mag: 4, reserve: 0, reload: 6,
      bulletSpeed: 150, range: 650, sight: 1.2, spread: 0, moveSpread: 0, pellets: 1, moveMult: 1.0, kick: 2.2, knockback: 60,
      missile: { lock: 0.35, pick: 46, minLock: 80, blast: 60, speed: 150, top: 340, accel: 520, turn: 300, lose: 0.5, gap: 0.5 }
    },
    // 車毀彈出（V0.64；只當作傷害和擊殺的代號，weaponConfig.wreckW）：車被打爆時乘客受到的傷害
    { id: 'hound_wreck', name: '車毀彈出', type: 'skill', skill: 'houndwreck' },
    // 砲彈的火（V0.64.2）：自動砲點著之後的持續傷害與擊殺
    { id: 'shellfire', name: '砲彈的火', type: 'skill', skill: 'shellfire' },
    // ------------------------------------------------------------ 利刃（V0.65；只當作傷害和擊殺的代號，伺服器邏輯在 server/blade.js）
    { id: 'realm', name: '國度', type: 'skill', skill: 'realm' },
    { id: 'paradigm', name: '坍縮範式', type: 'skill', skill: 'paradigm' },
    { id: 'converge', name: '趨同性消耗', type: 'skill', skill: 'converge' },
    // ------------------------------------------------------------ 月面騎士（V0.66；伺服器邏輯在 server/lunar.js）。編號照陣列的位置排，程式一律用欄位找（luster），不寫死數字。
    // 月長石劍盾：使用者指定 34 傷害、34 px、90°、0.65 秒一下；右鍵舉盾正面 150°、移速 ×0.6、不能揮劍。
    // 盾只擋近戰普攻和子彈（guards；完全擋下，不耗光澤）；正面來的法術傷害另外由光澤吸收（server/lunar.js 的 lusterGuard）。
    // luster = 真的砍到一個人回復多少光澤。前搖、擊退、揮劍時的移速是製作端定的。動作畫在 48×48 的角色圖裡（body）
    {
      id: 'moonblade', name: '月長石劍盾', type: 'melee', key: 0, charOnly: 'lunarknight', body: true, shield: true, luster: 5, trait: '月面騎士專屬・單手劍・舉盾擋普攻、吸收法術',
      damage: 34, range: 34, arc: 90, cooldown: 0.65, windup: 0.16, active: 0.1,
      knockback: 130, stun: 0, moveMult: 1.0, swingMoveMult: 0.8,
      passiveArc: 0, passiveBullet: 1, passiveMelee: 1,
      braceArc: 150, braceBullet: 0, braceSniper: 0, braceMelee: 0, braceSkill: 1,
      guards: ['bullet', 'melee'],
      braceMoveMult: 0.6, braceKnockback: 0,
      guardBreakStun: 0,
      arcColor: '#cfe3ff', arcColor2: '#ffffff'
    },
    // 精神穩定場（V0.66；只當作傷害和擊殺的代號，weaponConfig.moonfieldW）：範圍內敵方小型召喚物受到的持續傷害
    { id: 'moonfield', name: '精神穩定場', type: 'skill', skill: 'moonfield' },
    // ------------------------------------------------------------ 禁軍（V0.67；伺服器邏輯在 server/imperial.js）
    // 重盾與鐧：使用者指定 42 傷害、38 px、90°、1 秒一下、無視格檔並破防；右鍵舉盾正面 180°、移速 ×0.6、不能揮鐧。
    // sunder = 無視盾牌，打到正舉著盾的人讓他幾秒舉不起來；guards 的 'proj' = 技能射出去、飛在空中的東西（長戟）。前搖、擊退、破防幾秒是製作端定的
    {
      id: 'dragonmace', name: '重盾與鐧', type: 'melee', key: 0, charOnly: 'imperial', body: true, shield: true, sunder: 1.5, braceLock: true, trait: '禁軍專屬・四稜鋼鐧・無視格檔、破防・舉盾擋投射物和近戰普攻',
      damage: 42, range: 38, arc: 90, cooldown: 1, windup: 0.3, active: 0.12,
      knockback: 380, stun: 0, moveMult: 1.0, swingMoveMult: 0.7,
      passiveArc: 0, passiveBullet: 1, passiveMelee: 1,
      braceArc: 180, braceBullet: 0, braceSniper: 0, braceMelee: 0, braceSkill: 0,
      guards: ['bullet', 'melee', 'proj'],
      braceMoveMult: 0.6, braceKnockback: 0,
      guardBreakStun: 0,
      arcColor: '#aeb6c6', arcColor2: '#ffffff'
    },
    // ------------------------------------------------------------ 如意（V0.68；伺服器邏輯在 server/ruyi.js）
    // 空手：沒有普攻（inert = 按攻擊鍵沒有作用）。每個角色都要有一把武器，所以放一把不能揮的；數字只是讓讀武器資料的地方不會出錯
    {
      id: 'openhand', name: '空手', type: 'melee', key: 0, charOnly: 'ruyi', body: true, inert: true, trait: '如意專屬・沒有普攻，左鍵沒有作用',
      damage: 0, range: 1, arc: 1, cooldown: 1, windup: 0.1, active: 0.05,
      knockback: 0, stun: 0, moveMult: 1.0, swingMoveMult: 1.0, arcColor: '#ffffff'
    },
    // 寶珠的反彈、肝腸寸斷（只當作傷害和擊殺的代號，weaponConfig.jadeW、rendW）
    { id: 'jadeback', name: '如意寶珠', type: 'skill', skill: 'jadeback' },
    { id: 'heartrend', name: '肝腸寸斷', type: 'skill', skill: 'heartrend' },
    // ------------------------------------------------------------ 傷害控制（V0.71；伺服器邏輯在 server/minilove.js）
    // 1 消防斧：使用者指定 48 傷害、28 px、90°、1.2 秒一下，命中附加燃燒 3 秒、每秒 6（再打中只重新計時）。前搖、擊退、揮斧時的移速是製作端定的
    {
      id: 'redaxe', name: '消防斧', type: 'melee', key: 0, charOnly: 'damagecontrol', body: true, trait: '傷害控制專屬・又重又慢・命中燃燒',
      damage: 48, range: 28, arc: 90, cooldown: 1.2, windup: 0.3, active: 0.1,
      knockback: 180, stun: 0, moveMult: 1.0, swingMoveMult: 0.75,
      burn: { damage: 18, time: 3, tick: 0.5, as: 'axefire' },      // as = 這把火算哪一個武器代號
      arcColor: '#d8dfe8', arcColor2: '#ff8a3c'
    },
    // 2 匕首：使用者指定 14 傷害、320 px、0.45 秒一把、不耗彈藥，命中附加流血 3 秒、每秒 4、最多疊 3 層（每次命中加一層、全部重新計時）
    {
      id: 'secknife', name: '匕首', type: 'gun', key: 0, charOnly: 'damagecontrol', body: true, auto: true, noAmmo: true, knife: true, trait: '傷害控制專屬・投擲・命中流血，最多 3 層・不耗彈藥',
      damage: 14, cooldown: 0.45, mag: 0, reserve: 0, reload: 0,
      bulletSpeed: 460, range: 320, spread: 1, moveSpread: 2, pellets: 1, moveMult: 1.0,
      bloom: 0, bloomMax: 0, kick: 0.6, knockback: 30,
      bleed: { damage: 12, time: 3, tick: 0.5, stack: 3 }
    },
    // 斧頭點著的火（只當作傷害和擊殺的代號，weaponConfig.axefireW）
    { id: 'axefire', name: '消防斧的火', type: 'skill', skill: 'axefire' },
    // ------------------------------------------------------------ 119 ~ 121：戰壕（V0.73，server/trench.js）：架在第一道戰壕的重機槍、迫擊炮、鐵絲網
    // 重機槍不是誰的武器（type 'skill'）：站到槍架旁邊按 F 才用得到。mount = 架著的槍；傷害、射程、擊退、射速都是使用者指定的（shared/trench.js 的 gun 要一樣）
    { id: 'heavymg', name: '重機槍', type: 'skill', skill: 'heavymg', proj: true, mount: true, bulletSpeed: 720, range: 360, damage: 4, knockback: 11, spread: 3, kick: 2 },
    { id: 'mortar', name: '迫擊炮', type: 'skill', skill: 'mortar' },
    { id: 'barbwire', name: '鐵絲網', type: 'skill', skill: 'barbwire' }
  ];
  // 武器的 bleed 換算成流血那一套用的欄位（server/room.js 的 applyBleed）
  WEAPONS.forEach(function (w) { if (w.bleed) { w.bleed.bleedDps = w.bleed.damage / w.bleed.time; w.bleed.bleedTime = w.bleed.time; w.bleed.bleedTick = w.bleed.tick; w.bleed.bleedStack = w.bleed.stack || 0; } });
  var WIDX = {};
  WEAPONS.forEach(function (w, i) { w.idx = i; WIDX[w.id] = i; });
  WEAPONS.forEach(function (w) { if (w.burn && w.burn.as) w.burn.w = WIDX[w.burn.as]; });      // V0.71
  var FISTS = WIDX.fists;

  /*
   * 技能（V0.2、V0.3 的武器技能）。V0.7 起不再跟著武器走：哪個鍵放哪個技能由角色決定（shared/characters.js 的 skills），
   * 角色的 skills 寫這裡的 id（字串）就能直接用。目前的正式角色都沒有用到，這些技能和它們的伺服器邏輯先保留，之後的新角色會用到。
   *   - 武器資料的 skills / skillPool 是 V0.3 的紀錄（當時拳頭五選三、匕首與狙擊步槍各帶一個），V0.7 起不再看。
   *   - 冷卻記在玩家身上（每個技能各自計時），換武器不會重置。
   *   - 每個技能的 code 是送給客戶端的代號（事件與快照裡的「動作」都用它），w 是擊殺訊息用的武器編號。
   *   - 拳頭技能（barrage、pound、rush）的傷害以 FIST_SKILL_BASE 為基準，不跟著拳頭普通攻擊的傷害變。
   *   - 瞄準眉心的「必定暴擊」只對狙擊步槍（sniper: true）射出去的子彈有效。
   */
  var FIST_SKILL_BASE = 20;   // V0.2 的拳頭傷害。拳環暴揍、痛扁在地、超速沿用 V0.2 的數值，就是以這個為基準。
  var SKILLS = {
    // 拳環暴揍：抓住正面一名敵人壓制 3 秒，每秒自動打一拳
    barrage: {
      id: 'barrage', code: 1, w: 17, name: '拳環暴揍', en: 'Knuckle Barrage', weapon: 'fists', grab: true,
      desc: '抓住正面一名敵人按倒 3 秒，每秒自動打一拳，每拳 20 傷害（共 3 次）。',
      cooldown: 10, whiffCooldown: 2,
      range: 22, arc: 100,    // 抓取判定：正面扇形
      duration: 3.0,          // 控制時間（伺服器計時）
      hitTimes: [1.0, 2.0, 3.0],
      damageMult: 1,          // 每次傷害 = FIST_SKILL_BASE × 這個倍率
      holdDist: 12            // 被壓制的人固定在施放者前方多遠
    },
    // 痛扁在地：按倒後自動連打四拳，最後一拳是重拳收尾
    pound: {
      id: 'pound', code: 2, w: 18, name: '痛扁在地', en: 'Ground Pound Combo', weapon: 'fists', grab: true,
      desc: '把正面一名敵人壓倒，自動連打 4 拳（3 拳加 1 記重拳收尾），每拳 20 傷害。',
      cooldown: 12, whiffCooldown: 2,
      range: 22, arc: 100,
      hitTimes: [0.40, 0.75, 1.10, 1.65],   // 第四下是重拳
      duration: 1.9,
      damageMult: 1,
      finisher: true,
      finisherKnockback: 200,
      holdDist: 11
    },
    // 超速：朝瞄準方向高速衝刺，撞到敵人造成 60 傷害
    rush: {
      id: 'rush', code: 3, w: 19, name: '超速', en: 'Overdrive Rush', weapon: 'fists', dash: true,
      desc: '朝瞄準方向高速衝刺，撞到第一名敵人造成 60 傷害並擊飛。沒撞到人不造成傷害。',
      cooldown: 8,
      speed: 440,             // 衝刺速度 px/s
      distance: 120,          // 最大衝刺距離
      hitRadius: 11,          // 撞擊判定半徑
      damageMult: 3,
      knockback: 340, stun: 0.25,
      recover: 0.15
    },
    // 全員——處刑！：按住蓄力（最多 5 秒），放開後超級跳躍到準心的圓圈處，落地大範圍傷害。
    // V0.4：不用蓄滿就能放開（威力照蓄力比例打折，見下面的 execAt）；蓄力中按右鍵取消。
    execute: {
      id: 'execute', code: 4, w: 23, name: '全員——處刑！', en: 'Execution Dive', weapon: 'fists', charge: true, hold: true, leap: true,
      desc: '按住蓄力（蓄滿要 5 秒），蓄力時看得更遠，準心的圓圈就是落點。放開就高高跳起砸向落點：蓄越久跳得越遠、圈越大、越痛，蓄滿最多 90 傷害、擊飛並暈眩。蓄力中按右鍵取消。',
      chargeTime: 5.0,        // 蓄滿需要的時間
      minCharge: 0.5,         // 至少蓄這麼久才跳得出去；更早放開 = 取消
      maxHold: 3.0,           // 蓄滿後最多再撐這麼久，超過會自動跳
      cancelCooldown: 2,      // 取消（按右鍵、太早放開、被打暈）後的短冷卻
      cooldown: 20,           // 蓄滿跳出去的冷卻
      cooldownMin: 8,         // 剛過 minCharge 就放開的冷卻；中間照蓄力比例
      powerMin: 0.3,          // 剛過 minCharge 就放開時，傷害與擊退剩下的比例（蓄滿 = 1）
      chargeMoveMult: 0.45,
      viewZoom: 1.5,          // 蓄力時畫面拉遠到幾倍（越蓄越遠）
      rangeMin: 30, rangeMax: 210,   // 落點離自己的最近、最遠距離（蓄滿時）
      rangeEarly: 70,                // 沒蓄力時最遠只能跳這麼遠；越蓄越遠，蓄滿到 rangeMax
      airMin: 0.45, airMax: 0.7,     // 滯空時間（跳得越遠越久）。滯空時打不到也抓不到。
      radius: 64, fullRadius: 22,    // 蓄滿時的落地傷害範圍；fullRadius 以內吃滿傷害，往外遞減
      radiusMin: 30,                 // 沒蓄力時的傷害範圍；越蓄越大
      damageMax: 90, damageMin: 40,  // 蓄滿時圓心與邊緣的傷害
      knockback: 420, stun: 0.7,
      recover: 0.5            // 落地後的硬直
    },
    // 炎龍貫拳：蓄力直拳，整條直線上的敵人都會被打穿
    dragon: {
      id: 'dragon', code: 5, w: 24, name: '炎龍貫拳', en: 'Flame Dragon Fist', weapon: 'fists', charge: true, hold: true, dash: true, pierce: true,
      desc: '按住蓄力（最多 1.2 秒），放開後帶著火焰往前直衝一拳，貫穿路上所有敵人。蓄越久衝越遠、越痛（40～80 傷害）。',
      chargeTime: 1.2,        // 蓄滿需要的時間
      minCharge: 0.3,         // 至少蓄這麼久才打得出去
      maxHold: 2.0,
      cancelCooldown: 1,
      cooldown: 9,
      chargeMoveMult: 0.5,
      speed: 560,
      distanceMin: 60, distanceMax: 130,
      hitRadius: 13,
      damageMin: 40, damageMax: 80,
      knockback: 380, stun: 0.3,
      recover: 0.3
    },
    // 抽筋剝皮（匕首）：蓄力 2 秒後抓住身邊的對手處刑
    flay: {
      id: 'flay', code: 6, w: 25, name: '抽筋剝皮', en: 'Flay', weapon: 'dagger', charge: true, hold: true, grab: true,
      desc: '按住蓄力 2 秒，蓄滿時抓住正面貼身的對手做處刑動作，三刀共 80 傷害。蓄滿後沒有人在身邊可以繼續按住等人靠近。',
      chargeTime: 2.0,
      minCharge: 2.0,
      maxHold: 2.5,           // 蓄滿後最多再按住這麼久
      cancelCooldown: 1.5,
      cooldown: 14, whiffCooldown: 4,
      chargeMoveMult: 0.75,
      range: 20, arc: 120,
      hitTimes: [0.35, 0.7, 1.2],
      damages: [15, 15, 50],  // 每一下的固定傷害（共 80）
      duration: 1.35,
      finisher: true,
      finisherKnockback: 160,
      holdDist: 11
    },
    // 瞄準眉心（狙擊步槍）：開啟後看得更遠、出現對手也看得到的瞄準雷射，期間命中必定暴擊
    headshot: {
      id: 'headshot', code: 7, w: 26, name: '瞄準眉心', en: 'Dead Center', weapon: 'sniper', toggle: true,
      desc: '開啟 5 秒：畫面拉遠、槍口射出一道對手也看得到的雷射。這段時間用狙擊步槍射中的每一發都必定暴擊。再按一次提早關閉。',
      duration: 5,
      cooldown: 12,           // 從技能結束開始算
      moveMult: 0.6,
      viewZoom: 1.35
    }
  };
  var SKILL_IDS = ['barrage', 'pound', 'rush', 'execute', 'dragon', 'flay', 'headshot'];

  /*
   * 全員——處刑！在蓄力比例 k（0 = 剛開始、1 = 蓄滿）放開時的實際數值。伺服器判定、畫面上的落點圓圈、
   * 觸控的落點距離、電腦對手都用這一個函式，數字才會一致。
   *   full        是否蓄滿（蓄滿才會破防）
   *   range       這時候最遠能跳多遠
   *   radius / fullRadius   傷害範圍 / 吃滿傷害的範圍
   *   damageMax / damageMin 圓心 / 邊緣的傷害
   *   knockback / stun / cooldown
   */
  function execAt(k) {
    var c = SKILLS.execute;
    k = k >= 1 ? 1 : (k > 0 ? k : 0);
    var s = c.powerMin + (1 - c.powerMin) * k;
    return {
      k: k, full: k >= 1, power: s,
      range: c.rangeEarly + (c.rangeMax - c.rangeEarly) * k,
      radius: c.radiusMin + (c.radius - c.radiusMin) * k,
      fullRadius: c.fullRadius * (0.6 + 0.4 * k),
      damageMax: c.damageMax * s, damageMin: c.damageMin * s,
      knockback: c.knockback * s, stun: c.stun * (0.4 + 0.6 * k),
      cooldown: c.cooldownMin + (c.cooldown - c.cooldownMin) * k
    };
  }
  var SKILL_BY_CODE = {};
  SKILL_IDS.forEach(function (id) { SKILL_BY_CODE[SKILLS[id].code] = SKILLS[id]; });
  var SKILL = null;           // V0.1 的碎顱猛擊已經拿掉；名稱留著，舊程式讀到的是 null

  /*
   * 玩家「正在做什麼」的代號（快照每位玩家那一列的第 8 個數字，0 = 沒事）。
   * 畫面要靠它知道對方在蓄哪一招、是不是在空中、有沒有開瞄準雷射；移動速度的預測也用它。
   */
  var ACT = {
    NONE: 0,
    CHARGE_EXECUTE: 1, CHARGE_DRAGON: 2, CHARGE_FLAY: 3,
    CHAR_HOLD: 12,     // 按住角色專屬技能瞄準中（kind: 'collapse'）
    CHAR_CAST: 13,     // 角色專屬技能持續施放中（kind: 'bloodnight'：可以移動，不能攻擊）
    CHAR_WIND: 15,     // 角色專屬技能蓄力中、時間到自動放出去（kind: 'hurl'：毀滅之戟舉起長戟的那 1 秒）
    GNAW: 16,          // 抓住一個人啃食中（kind: 'gnaw'：溫迪戈的主動食人巫術，V0.7.2；被抓的人是 FL.DOWN）
    OPENING: 17,       // 終結技「開幕」處決中（ult kind: 'opening'：吸血鬼，V0.8.1；被壓制的人是 FL.DOWN）
    ASSAULT: 18,       // 「暗黑強襲」連擊中（kind: 'assault'：狼之時刻，V0.9.2；自己不會被選中，被打的人是 FL.DOWN）
    // ---- V0.9.4（血宴君王）----
    POUNCE: 19,        // 撲向目標中（kind: 'feed' 的前半段：位置由伺服器決定）
    FEED: 20,          // 咬住吸血中（kind: 'feed'；被咬的人是 FL.DOWN）
    COCOON: 21,        // 血繭處刑中（kind: 'cocoon'；兩個人都包在繭裡，被纏住的人是 FL.DOWN）
    SPRAY: 22,         // 噴出血流中（kind: 'torrent'：可以慢慢移動、方向由伺服器慢慢轉）
    ALOFT: 23,         // 升空中（kind: 'lash' / 'pikes'：可以慢慢移動）
    // ---- V0.9.5（品牌經理；代號從 30 起跳，和血宴君王的 19 ~ 23 隔開）----
    DECREE: 30,        // 伸手施放中（kind: 'verdict' 的伸手、'impale' 等釘子刺出來、'sever' 降下一排釘子的那一段）：不能動
    CRUSADE: 31,       // 舉錘、衝鋒連錘中（kind: 'crusade' / 'sever'）：位置由伺服器決定
    // ---- V0.11（杜拉罕）----
    BEHEAD: 33,        // 連斬中（kind: 'behead'）：站在原地一刀一刀砍，方向鎖住、不能自己走（每一刀伺服器往前踏一小步）
    VAULT: 32,         // 高舉巨錘躍在空中（'impale' 的後半、'sever' 的最後一擊）：位置由伺服器決定，打不到也抓不到
    // ---- V0.12（魅魔；代號從 40 起跳，和別的角色隔開）----
    WRATH: 40,         // 躍起俯衝中（kind: 'wrath'）：位置由伺服器決定，打不到也抓不到
    LURE: 41,          // 被魅惑（任何角色）：不能操作，位置由伺服器帶著走向魅惑他的人
    // ---- V0.16（魔彈射手）----：四個都不能自己走
    HEXAIM: 42,        // 瞄準中（武器的 circle）：本體站定，視角離開身體；按住畫法陣的時候也是這個
    HEXCAST: 43,       // 法陣畫好了，前搖中
    HEXSKILL: 44,      // 凝聚技能的法陣中（kind: 'seeker' / 'seventh'）
    HEXDOOM: 45,       // 第七發掉頭飛回來，等著被射死
    // ---- V0.17（皮行者）----
    DON: 46,           // 正在把皮穿上（可以慢慢走，不能攻擊）
    // ---- V0.19（環繞世界之蛇）----
    POINT: 47,         // 揮動巨尾：抬手往下一指（照常走動，只影響畫面）
    // ---- V0.21（聖誕魔人）----
    UNWRAP: 48,        // 正在拆禮物（可以慢慢走，不能攻擊）
    GULP: 49,          // 被禮物盒吞進去了（任何角色）：不能動、畫面上看不到人，打盒子才救得出來
    FLUE: 50,          // 化成黑煙鑽煙囪中：打不到、也抓不到
    // ---- V0.27（巫女）----
    KAGURA: 51,        // 跳神樂（可以慢慢走，不能攻擊）
    HARAE: 52,         // 詠唱清淨事祓（可以慢慢走）
    HOMURA: 53,        // 揮出森羅炎象（不能走）
    MUGA: 54,          // 「無我」中（照樣走動、揮擊）
    SANZEN: 55,        // 三千大世界（不能走）
    TURN: 56,          // 正在切換和魂／荒魂（照樣走動，不能攻擊）
    // ---- V0.43（魅影）----：三個都由伺服器決定位置
    SLIDE: 57,         // 滑步
    ORBIT: 58,         // 化成殘影繞著目標轉（kind: 'orbit'；位置就在目標身上，方向照樣可以轉）
    // ---- V0.47（樂團指揮）----：三個都不能走
    RISE: 65,          // 指揮台正在升起
    PODIUM: 66,        // 站在指揮台上
    DACAPO: 67,        // 從頭再奏：舉棒
    FURIOSO: 59,       // Furioso 衝出去、連續出招中（kind: 'furioso'）
    // ---- V0.45（歌利亞）----
    HEFT: 60,          // 舉起大劍中（可以慢慢走、轉方向；打不斷）
    CLEAVE: 61,        // 大劍揮出去的那一下（方向鎖住）
    HOIST: 62,         // 單手抓著隊友、正要擲出去（可以慢慢走、轉方向）
    TOSSED: 63,        // 被歌利亞抓著、擲出去在空中飛（任何角色；打不到，不能行動）
    SPENT: 68,         // V0.49.1：大劍揮完的後搖（站在原地，不能走、不能出手；方向鎖住）
    BURY: 69,          // V0.50（歌利亞勇士）：劍砍進地裡，正在拔出來（方向鎖住、走得很慢、不能出手）
    SKID: 64,          // 舉著盾被大劍推著在地上滑（任何拿盾的角色；位置由伺服器決定）
    // ---- V0.51（女妖）----：兩個都可以慢慢走，不能攻擊
    KEEN: 70,          // 吟唱「輓歌」
    WAIL: 71,          // 「無盡悲嘆」持續哭泣中
    SWELL: 72,         // V0.62（快樂玫瑰）：蓄力「小腦袋瓜要爆炸嘍」（可以慢慢走，不能攻擊）
    // ---- V0.64（獵犬）----
    ABOARD: 80,        // 坐在別人的車裡（位置由伺服器帶著走；畫面上看不到這個人）
    REPAIR: 81,        // 自動維修中（停車，砲塔照樣能轉、能開火）
    // ---- V0.66（月面騎士；server/lunar.js）----
    MLEAP: 82,         // 「武力升級程序」躍向準心（騰空中位置由伺服器決定，打不到也抓不到）
    ESCALATE: 83,      // 落地後的六連擊（不能自己走）
    LANCE: 84,         // 「貫穿」舉槍瞄準中（可以慢慢走，不能攻擊、不能舉盾）
    // ---- V0.67（禁軍；server/imperial.js）----
    WARD: 85,          // 「牢不可破」衝到隊友面前（位置由伺服器決定，方向照準心）
    RWIND: 86,         // 「長驅直入」蓄力中（打不斷）
    RHOLD: 87,         // 蓄滿了、還按著（打得斷）
    ONRUSH: 88,        // 衝鋒中（位置、方向由伺服器決定，打不斷）
    RSLAM: 89,         // 衝到底砸地，收勢
    CAIM: 90,          // V0.68.1：「百步穿楊」舉著鐧蓄力、瞄準
    LEAN: 91,          // 「鐵山靠」撞出去（位置、方向由伺服器決定）
    DRAGO: 92,         // 「神龍抬首」站定、龍吼（打不斷）
    // ---- V0.71（傷害控制；server/minilove.js）----
    ZAP: 93,           // 「糾正」：瞬移到對方身邊、電擊的那一下（不能走）
    PURGE: 94,         // 「處決看不見老大哥恩澤的人」：抓著人劈砍中（不能走、無敵、打不斷）
    MEDIC: 95,         // 「緊急醫療」：拿著醫療包施放中（可以慢慢走，不能攻擊）
    BAT: 14,           // 角色的飛行（紅翼蝠王）：飛行途中位置由伺服器決定，打不到也抓不到
    AIR: 4,            // 全員——處刑！的滯空
    DRAGON: 5,         // 炎龍貫拳衝出去
    FOCUS: 6,          // 瞄準眉心開啟中
    RUSH: 7, BARRAGE: 8, POUND: 9, FLAY: 10,
    LAND: 11           // 全員——處刑！落地硬直
  };
  var CHARGE_ACT = { execute: ACT.CHARGE_EXECUTE, dragon: ACT.CHARGE_DRAGON, flay: ACT.CHARGE_FLAY };
  var ACT_CHARGE = {}; ACT_CHARGE[ACT.CHARGE_EXECUTE] = SKILLS.execute; ACT_CHARGE[ACT.CHARGE_DRAGON] = SKILLS.dragon; ACT_CHARGE[ACT.CHARGE_FLAY] = SKILLS.flay;

  var FIST_POOL = WEAPONS[FISTS].skillPool;               // V0.3 拳頭的五個技能（紀錄；V0.7 起不再看）

  /*
   * 把任何輸入整理成 [Q, E, C] 三格的武器技能 id（不認得的、重複的換成 null）。
   * 只有測試指令（PA_TEST_HOOKS）會用它：直接指定某位玩家三個鍵放哪些武器技能，測試這些保留下來的技能。
   */
  function skillPicks(raw) {
    var out = [null, null, null], seen = {};
    if (Array.isArray(raw)) {
      for (var i = 0; i < 3; i++) {
        var k = raw[i];
        if (typeof k === 'string' && SKILLS.hasOwnProperty(k) && !seen[k]) { out[i] = k; seen[k] = 1; }
      }
    }
    return out;
  }

  /*
   * 角色資料裡沿用這個檔案的技能（skills 寫字串的那幾格）：補上名稱、說明、冷卻，並檢查代號存在；
   * 角色的 weapons 也在這裡檢查（武器 id 要存在、要是拿得起來的槍或近戰武器、charOnly 的只有那個角色能放）。
   */
  function resolveChar(c) {
    c.weapons.forEach(function (id) {
      var w = WEAPONS[WIDX[id]];
      if (!w || (w.type !== 'gun' && w.type !== 'melee')) throw new Error('角色「' + c.id + '」的專屬武器不認得：' + id);
      if (w.charOnly && w.charOnly !== c.id && w.charOnly !== c.base) throw new Error('角色「' + c.id + '」不能拿「' + w.name + '」（那是「' + w.charOnly + '」的專屬武器）');
    });
    (c.allSkills || c.skills).forEach(function (k) {
      if (!k) return;
      // 強化武器（猩紅之爪）只能強化近戰武器：加的是攻擊距離和揮擊角度
      if (k.kind === 'empower' && WEAPONS[WIDX[k.weapon]].type !== 'melee') throw new Error('角色「' + c.id + '」的「' + k.name + '」（empower）只能放在近戰武器底下：' + k.weapon);
      if (k.kind !== 'weapon') return;
      var d = SKILLS[k.ref];
      if (!d) throw new Error('角色「' + c.id + '」的技能代號不認得：' + k.ref + '（可用：' + SKILL_IDS.join('、') + '）');
      k.name = d.name; k.en = d.en || ''; k.desc = d.desc || ''; k.cooldown = d.cooldown; k.hold = !!d.hold; k.def = d;
    });
    return c;
  }
  CHARS.list.forEach(resolveChar);
  if (CHARS.define && !CHARS.define.resolved) {
    var define0 = CHARS.define;
    CHARS.define = function (raw) { return define0(raw, resolveChar); };      // 武器或技能代號不對：丟錯誤，角色不會加進清單
    CHARS.define.resolved = true;
  }

  /*
   * 角色技能（不是沿用武器技能的那幾格）在事件與擊殺訊息裡的武器代號：Q 是 27、E 是 33、C 是 34。
   */
  var CHAR_SKILL_W = [WIDX.char_skill, WIDX.char_skill_e, WIDX.char_skill_c];
  var CHAR_SKILL_W2 = [WIDX.char_skill_q2, WIDX.char_skill_e2, WIDX.char_skill_c2];      // 第二套技能組的（V0.8）

  /*
   * 畫面用：Q / E / C 三格各放什麼（HUD、觸控按鈕、大廳共用）。c = 角色資料；ks = 伺服器送來的三格武器技能 id（可以不給）；
   * wid = 手上武器的 id（有跟著武器變的技能的角色才看；不給 = 只看固定的技能）。
   * 每一格是 null（空的）或 { slot, key, id(沿用的武器技能 id 或 null), def(那個武器技能的資料), k(角色自己的技能資料或 null),
   *   name, desc, cooldown, hold(要按住), toggle(按一下開、再按一下關), sig(換了沒有的比對字串) }
   */
  var SLOT_KEYS = CHARS.slotKeys || ['Q', 'E', 'C'];
  // gi = 現在是第幾套技能組（V0.8，有兩套的角色才看）
  // lv（V0.9.5）：被動 domain 現在幾層——到了門檻的那一格換成強化版（技能的 evolve）
  function slotSkills(c, ks, wid, gi, lv) {
    var out = [null, null, null], set = CHARS.skillsFor ? CHARS.skillsFor(c, wid, gi) : (c && c.skills) || out;
    for (var i = 0; i < 3; i++) {
      var k = set[i] || null;
      if (k && k.evolve && CHARS.evolveOf) k = CHARS.evolveOf(c, k, lv || 0);
      var id = ks && ks[i] && SKILLS[ks[i]] ? ks[i] : (k && k.kind === 'weapon' && SKILLS[k.ref] ? k.ref : null);
      if (id) {
        var d = SKILLS[id];
        out[i] = { slot: i, key: SLOT_KEYS[i], id: id, def: d, k: null, name: d.name, desc: d.desc || '', cooldown: d.cooldown, hold: !!d.hold, toggle: !!d.toggle, sig: 'w:' + id };
      } else if (k && k.kind !== 'weapon') {
        out[i] = { slot: i, key: SLOT_KEYS[i], id: null, def: null, k: k, name: k.name, desc: k.desc || '', cooldown: k.cooldown, hold: !!k.hold, toggle: false, sig: 'c:' + c.id + ':' + (k.uid === undefined ? i : k.uid) };
      }
    }
    return out;
  }

  // 投擲物：都有攜帶數量上限與投擲冷卻
  var THROWABLES = {
    frag: {
      id: 'frag', w: 20, code: 1, name: '破片手榴彈', desc: '丟出後 1.6 秒爆炸，範圍傷害隨距離衰減，牆與掩體擋得住。',
      count: 2, cooldown: 1.0, speed: 250, drag: 2.2, fuse: 1.6,
      radius: 62, damageMax: 80, damageMin: 15, fullRadius: 12, knockback: 260, stun: 0.15
    },
    flash: {
      id: 'flash', w: 21, code: 2, name: '閃光彈', desc: '丟出後 1.2 秒引爆，看得到它的人短暫失去大部分視覺資訊，但仍然可以操作。',
      count: 2, cooldown: 1.0, speed: 270, drag: 2.2, fuse: 1.2,
      radius: 150, blindMax: 2.6, blindMin: 0.6, backFactor: 0.4, hideDist: 46
    },
    smoke: {
      id: 'smoke', w: 22, code: 3, name: '煙霧彈', desc: '丟出後 1 秒散出一團煙霧，持續 9 秒，擋住視線，不造成傷害。',
      count: 2, cooldown: 1.0, speed: 230, drag: 2.4, fuse: 1.0,
      radius: 46, duration: 9, revealDist: 26
    }
  };
  var THROW_IDS = ['frag', 'flash', 'smoke'];

  /*
   * 裝備：頭部、身體、特殊各一格。每一件都有代價或只在特定情況有用，
   * 所有玩家可選的清單完全相同，沒有任何付費或解鎖才能用的戰鬥加成。
   */
  var EQUIPMENT = {
    helmet: { id: 'helmet', slot: 'h', name: '普通頭盔', desc: '被暴擊時多受的傷害減半。', critTaken: 0.5 },
    tac_helmet: { id: 'tac_helmet', slot: 'h', name: '戰術頭盔', desc: '閃光彈的致盲時間減少 55%。', flashMult: 0.45 },
    light_vest: { id: 'light_vest', slot: 'b', name: '輕型防彈背心', desc: '護甲 30：受到的傷害有一半先由護甲吸收。不影響移動。', armor: 30, absorb: 0.5 },
    heavy_vest: { id: 'heavy_vest', slot: 'b', name: '重型防彈背心', desc: '護甲 60，但移動速度降低 8%。', armor: 60, absorb: 0.5, moveMult: 0.92 },
    ammo_rig: { id: 'ammo_rig', slot: 'x', name: '彈藥攜行裝備', desc: '備彈多 50%，投擲物多帶 1 顆。', reserveMult: 1.5, throwBonus: 1 },
    mobility: { id: 'mobility', slot: 'x', name: '移動輔助裝備', desc: '衝刺消耗的體力少 30%，體力回復快 25%。', drainMult: 0.7, regenMult: 1.25 }
  };
  var EQUIP_SLOTS = { h: '頭部', b: '身體', x: '特殊' };

  // 整體戰鬥規則（暴擊、連擊等基礎值在 shared/config.js）
  var LOADOUT = {
    presetMax: 6,            // 每位玩家最多存幾組預設配置
    presetNameMax: 12,
    // 沒有任何配置的玩家（包含 V0.1 的舊玩家）自動套用這一組。V0.7 起配置只有三樣：c 角色、e 裝備、t 投擲物
    defaults: { c: CHARS.defaultId, t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } },
    // 內建的三組範例
    examples: [
      { name: '血宴獵手', loadout: { c: 'vampire', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '夜行者', loadout: { c: 'vampire', t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '堡壘', loadout: { c: 'wendigo', t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'ammo_rig' } } },
      { name: '亡者之書', loadout: { c: 'lich', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '狂獵', loadout: { c: 'dullahan', t: 'flash', e: { h: null, b: 'light_vest', x: 'mobility' } } },
      { name: '夜之女王', loadout: { c: 'succubus', t: 'flash', e: { h: null, b: 'light_vest', x: 'mobility' } } },
      { name: '第七發', loadout: { c: 'marksman', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '借來的臉', loadout: { c: 'skinwalker', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '平安夜', loadout: { c: 'yulefiend', t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '御神樂', loadout: { c: 'miko', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '女神的絲線', loadout: { c: 'fortuna', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '面具之後', loadout: { c: 'phantom', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '黑鐵巨人', loadout: { c: 'goliath', t: 'flash', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' } } },
      { name: '各就各位', loadout: { c: 'conductor', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '未編成的輓歌', loadout: { c: 'banshee', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '小腦袋瓜', loadout: { c: 'happyrose', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '此路不通', loadout: { c: 'lindworm', t: 'smoke', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' } } },
      { name: '護送任務', loadout: { c: 'hound', t: 'frag', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' } } },
      { name: '十三區', loadout: { c: 'lunarknight', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '恩澤', loadout: { c: 'damagecontrol', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } } },
      { name: '御前', loadout: { c: 'imperial', t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' } } },
      { name: '知音', loadout: { c: 'ruyi', t: 'smoke', e: { h: 'helmet', b: null, x: 'mobility' } } }
    ],
    /*
     * 舊配置（V0.6 以前：自己搭配主武器 p、副武器 s、拳頭技能 k，角色 c 可能是已經退役的「預設角色」）自動換成一個正式角色：
     * 看原本的副武器（近戰）——重型、有盾、長距離的換成溫迪戈（重裝、戟與盾），近身、快速的換成吸血鬼（利爪）；
     * 副武器沒寫就看主武器；都看不出來就用 defaults.c。原本選了正式角色的（吸血鬼、溫迪戈）照舊。
     */
    legacyChar: {
      melee: { shield: 'wendigo', polearm: 'wendigo', hammer: 'wendigo', fireaxe: 'wendigo', fists: 'vampire', dagger: 'vampire', katana: 'vampire', bat: 'vampire', machete: 'vampire' },
      gun: { lmg: 'wendigo', shotgun: 'wendigo', pistol: 'vampire', rifle: 'vampire', sniper: 'vampire', smg: 'vampire', revolver: 'vampire' }
    }
  };

  // ---------------------------------------------------------------- Loadout 檢查（伺服器是唯一的裁判，瀏覽器用同一份函式預覽）
  function isGun(id) { var w = WEAPONS[WIDX[id]]; return !!w && w.type === 'gun'; }
  function isMelee(id) { var w = WEAPONS[WIDX[id]]; return !!w && w.type === 'melee'; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // 舊配置該換成哪個角色（規則見上面的 LOADOUT.legacyChar）。tc：測試用角色算不算合法（同 normalize）
  function legacyChar(raw, tc) {
    var L = LOADOUT.legacyChar, id = null;
    if (raw && typeof raw.s === 'string' && L.melee.hasOwnProperty(raw.s)) id = L.melee[raw.s];
    else if (raw && typeof raw.p === 'string' && L.gun.hasOwnProperty(raw.p)) id = L.gun[raw.p];
    return id && CHARS.allowed(id, tc) ? id : CHARS.defaultId;
  }

  /*
   * 把任何輸入整理成合法的配置：欄位不合法就換成預設值，絕對不會超出欄位限制。
   * 回傳 { c, t, e:{h,b,x} }，全部用字串 id（或 null 代表空欄）。
   * c 是角色：一定是選得到的正式角色。舊配置（沒有 c、c 是退役的預設角色、或沒有權限用的測試用角色）照 legacyChar 換一個；
   *   舊配置的 p（主武器）、s（副武器）、k（拳頭技能）只拿來決定換成哪個角色，整理完就不留了。
   * opts.testChars：測試用角色（characters.js 的 test: true）算不算合法。不給 = 看 CHARS 的總開關；
   *   伺服器在「加入房間」時明確傳 true / false（看這個人有沒有測試權限），存檔時傳 true（存著沒關係，進場時才把關）。
   */
  function normalize(raw, opts) {
    var tc = opts && opts.testChars !== undefined ? !!opts.testChars : undefined;
    var d = LOADOUT.defaults, out = { c: d.c, t: null, e: { h: null, b: null, x: null } };
    if (!raw || typeof raw !== 'object') return clone(d);
    out.c = CHARS.allowed(raw.c, tc) ? raw.c : legacyChar(raw, tc);
    if (typeof raw.t === 'string' && THROWABLES.hasOwnProperty(raw.t)) out.t = raw.t;
    else if (raw.t === undefined) out.t = d.t;
    var e = raw.e && typeof raw.e === 'object' ? raw.e : null;
    if (e) {
      ['h', 'b', 'x'].forEach(function (slot) {
        var id = e[slot];
        if (typeof id === 'string' && EQUIPMENT.hasOwnProperty(id) && EQUIPMENT[id].slot === slot) out.e[slot] = id;
      });
    } else if (raw.e === undefined) out.e = clone(d.e);
    if (CHARS.get(out.c).noArmor) out.e.b = null;      // V0.68：不能裝備護甲的角色（如意），身體那一格鎖住
    return out;
  }
  // 嚴格檢查：完全合法（而且是 V0.7 的格式）才回傳 true（給測試與除錯用）
  function valid(raw) {
    if (!raw || typeof raw !== 'object') return false;
    try {
      var keys = Object.keys(raw).sort().join(',');
      if (keys !== 'c,e,t') return false;
      return JSON.stringify(normalize(raw)) === JSON.stringify({ c: raw.c, t: raw.t || null, e: { h: (raw.e && raw.e.h) || null, b: (raw.e && raw.e.b) || null, x: (raw.e && raw.e.x) || null } });
    } catch (err) { return false; }
  }
  // 把裝備效果和角色數值合併成一組倍率（沒有配置的玩家 = 基礎體格、沒有裝備）
  function equipMods(lo) {
    var cm = CHARS.mods(lo && lo.c);
    // phase（V0.9.1）：角色可以穿過牆和掩體（map.stepPlayer 看它；伺服器與瀏覽器的移動預測共用）
    var m = { armor: 0, absorb: 0, moveMult: cm.moveMult, critTaken: 1, flashMult: 1, reserveMult: 1, throwBonus: 0, drainMult: cm.drainMult, regenMult: cm.regenMult, maxHp: cm.maxHp, stMax: cm.stMax, phase: !!cm.phase, r: cm.r || 0, car: cm.car || null };      // r = 走路撞牆的半徑（0 = 一般的 PLAYER_R）
    if (!lo || !lo.e) return m;
    ['h', 'b', 'x'].forEach(function (slot) {
      var q = EQUIPMENT[lo.e[slot]]; if (!q) return;
      if (q.armor) { m.armor = q.armor; m.absorb = q.absorb; }
      if (q.moveMult) m.moveMult *= q.moveMult;
      if (q.critTaken !== undefined) m.critTaken = q.critTaken;
      if (q.flashMult !== undefined) m.flashMult = q.flashMult;
      if (q.reserveMult) m.reserveMult = q.reserveMult;
      if (q.throwBonus) m.throwBonus = q.throwBonus;
      if (q.drainMult) m.drainMult *= q.drainMult;
      if (q.regenMult) m.regenMult *= q.regenMult;
    });
    return m;
  }
  var Loadout = { normalize: normalize, valid: valid, equipMods: equipMods, isGun: isGun, isMelee: isMelee, legacyChar: legacyChar, skillPicks: skillPicks };

  /*
   * 目前狀態下的移動速度倍率與能否衝刺。伺服器與客戶端預測共用這個函式。
   *   s: { blocking, steady, swinging, act(正在做的動作代號，見 ACT), stunned,
   *        frozen(被壓制、壓制別人或衝刺中，移動由伺服器決定), flinch(受擊硬直時的速度倍率，0 = 沒有),
   *        eqMove(裝備 × 角色 × 角色技能強化 × 角色被動 × 寒氣的速度倍率), holdMove(按住角色技能瞄準、持續施放、或蓄力時的速度倍率),
   *        rush(超速進擊中的移動速度倍率，0 = 沒有；V0.7.2) }
   * 超速進擊（rush）：盾一直舉著，但舉盾的減速不算、盾擊也不減速，改成武器原本的速度 × rush；不能衝刺。
   */
  function moveMods(wIdx, s) {
    var w = WEAPONS[wIdx], m = w.moveMult, sprint = true;
    if (s.stunned || s.frozen) return { mult: 0, canSprint: false };
    if (s.rush) { m = w.moveMult * s.rush; sprint = false; }
    else {
      if (w.shield && s.blocking) { m = w.braceMoveMult; sprint = false; }
      if (w.sniper && s.steady) { m = w.steadyMoveMult; sprint = false; }
      if (s.swinging && w.type === 'melee') { m *= w.swingMoveMult; if (w.swingMoveMult < 1) sprint = false; }
    }
    if (s.act) {
      if (s.act === ACT.AIR || s.act === ACT.LAND || s.act === ACT.BAT || s.act === ACT.ASSAULT || s.act === ACT.POUNCE) return { mult: 0, canSprint: false };
      if (s.act === ACT.DECREE || s.act === ACT.CRUSADE || s.act === ACT.VAULT) return { mult: 0, canSprint: false };      // V0.9.5：施放中不能自己走
      if (s.act >= ACT.RISE && s.act <= ACT.DACAPO) return { mult: 0, canSprint: false };                                   // V0.47：指揮台上
      if (s.act >= ACT.SLIDE && s.act <= ACT.FURIOSO) return { mult: 0, canSprint: false };                                  // V0.43：滑步、環繞、Furioso
      if (s.act === ACT.TOSSED || s.act === ACT.SKID || s.act === ACT.SPENT) return { mult: 0, canSprint: false };           // V0.45：被擲出去、被推著滑、大劍揮完的後搖
      if (s.act === ACT.HEFT || s.act === ACT.CLEAVE) { m *= w.swingMoveMult; sprint = false; }                              // V0.45：舉劍、揮劍
      if (s.act === ACT.BURY) { m *= w.heft && w.heft.bury ? w.heft.bury.move : 1; sprint = false; }                         // V0.50：拔劍
      if (s.act === ACT.ABOARD || s.act === ACT.REPAIR) return { mult: 0, canSprint: false };                                // V0.64：坐在車裡、自動維修
      if (s.act === ACT.MLEAP || s.act === ACT.ESCALATE) return { mult: 0, canSprint: false };                               // V0.66：躍起、連擊中
      if (s.act === ACT.LANCE) { m = w.moveMult * (s.holdMove || 1); sprint = false; }                                       // V0.66：舉槍瞄準，慢慢走
      if (s.act === ACT.WARD || s.act === ACT.ONRUSH || s.act === ACT.RSLAM) return { mult: 0, canSprint: false };          // V0.67：衝到隊友面前、衝鋒、砸地
      if (s.act === ACT.LEAN || s.act === ACT.DRAGO) return { mult: 0, canSprint: false };                                   // V0.68.1
      if (s.act === ACT.ZAP || s.act === ACT.PURGE) return { mult: 0, canSprint: false };                                    // V0.71
      if (s.act === ACT.MEDIC) { m = w.moveMult * (s.holdMove || 1); sprint = false; }                                       // V0.71：施放醫療包，慢慢走
      if (s.act === ACT.RWIND || s.act === ACT.RHOLD || s.act === ACT.CAIM) { m = w.moveMult * (s.holdMove || 1); sprint = false; }               // V0.67：拖著鐧蓄力
      if (s.act === ACT.SWELL) { m *= s.holdMove || 1; sprint = false; }                                                     // V0.62：蓄力的時候慢慢走
      if (s.act === ACT.KEEN || s.act === ACT.WAIL) { m *= s.holdMove || 1; sprint = false; }                                // V0.51：哭的時候慢慢走
      if (s.act === ACT.HOIST) { m *= s.holdMove || 1; sprint = false; }                                                     // V0.45：抓著隊友
      if (s.act === ACT.BEHEAD) return { mult: 0, canSprint: false };                                                       // V0.11：連斬中不能自己走
      if (s.act >= ACT.HEXAIM && s.act <= ACT.HEXDOOM) return { mult: 0, canSprint: false };                                // V0.16：瞄準、前搖、凝聚技能、第七發掉頭
      if (s.act === ACT.WRATH || s.act === ACT.LURE) return { mult: 0, canSprint: false };                                  // V0.12：躍起俯衝中、被魅惑（位置由伺服器決定）
      if (s.act === ACT.GULP || s.act === ACT.FLUE) return { mult: 0, canSprint: false };                                   // V0.21：被盒子吞著、鑽煙囪中
      if (s.act === ACT.HOMURA || s.act === ACT.SANZEN) return { mult: 0, canSprint: false };              // V0.27
      if (s.act === ACT.DON || s.act === ACT.UNWRAP || s.act === ACT.KAGURA || s.act === ACT.HARAE) { m *= s.holdMove || 1; sprint = false; }                                                      // V0.17：正在穿皮（倍率是 guise 的 donMoveMult）
      else if (ACT_CHARGE[s.act]) { m *= ACT_CHARGE[s.act].chargeMoveMult; sprint = false; }
      else if (s.act === ACT.FOCUS) { m *= SKILLS.headshot.moveMult; sprint = false; }
      else if (s.act === ACT.CHAR_HOLD) { m *= s.holdMove || 1; sprint = false; }      // 按住角色技能瞄準：倍率是角色技能的 holdMoveMult
      else if (s.act === ACT.CHAR_CAST) m *= s.holdMove || 1;                           // 持續施放角色技能（永恆血夜）：倍率是角色技能的 moveMult，照樣可以衝刺
      else if (s.act === ACT.CHAR_WIND) { m *= s.holdMove || 1; sprint = false; }       // 角色技能蓄力中（毀滅之戟）：倍率是角色技能的 chargeMoveMult
      else if (s.act === ACT.SPRAY || s.act === ACT.ALOFT) { m *= s.holdMove || 1; sprint = false; }   // 噴出血流、升空中（V0.9.4）：倍率是角色技能的 moveMult
    }
    if (s.flinch) { m *= s.flinch; sprint = false; }      // s.flinch 傳 CFG.FLINCH_MULT
    if (typeof s.eqMove === 'number') m *= s.eqMove;      // 0 = 走不動（V0.21 被彩燈纏住）
    return { mult: m, canSprint: sprint };
  }

  var weaponConfig = {
    weapons: WEAPONS, index: WIDX, fists: FISTS,
    skills: SKILLS, skillIds: SKILL_IDS, skillByCode: SKILL_BY_CODE, fistSkillBase: FIST_SKILL_BASE,
    fistPool: FIST_POOL, act: ACT, chargeAct: CHARGE_ACT,
    charSkillW: WIDX.char_skill, charSkillWs: CHAR_SKILL_W, charSkillWs2: CHAR_SKILL_W2, deathFogW: WIDX.death_fog, starveW: WIDX.starvation, bleedW: WIDX.bleed, curseW: WIDX.curse,
    ultW: WIDX.char_skill_r, diffuseW: WIDX.char_skill_diffuse,
    pikesW: WIDX.char_skill_pikes, undyingW: WIDX.undying_drain, flightBurstW: WIDX.flight_burst, investitureW: WIDX.investiture,      // V0.9.4
    nailW: WIDX.nail_pursuit, severW: WIDX.char_skill_sever,      // V0.9.5：釘子追擊、C 的強化版
    mothW: WIDX.moth_burst,                                       // V0.51：死蝶引爆
    blissW: WIDX.bliss_burst,                                     // V0.62：快感引爆
    venomW: WIDX.venom,                                           // V0.63：中毒
    moonfieldW: WIDX.moonfield,                                   // V0.66：精神穩定場對召喚物的傷害
    wreckW: WIDX.hound_wreck, missileW: WIDX.lightmissile, shellW: WIDX.shellfire,        // V0.64：車毀彈出、飛彈（爆炸的代號就是這把武器）
    axefireW: WIDX.axefire,                                       // V0.71：消防斧點著的火
    jadeW: WIDX.jadeback, rendW: WIDX.heartrend,                   // V0.68：寶珠的反彈、肝腸寸斷
    realmW: WIDX.realm, paradigmW: WIDX.paradigm, convergeW: WIDX.converge,        // V0.65：國度、坍縮範式、趨同性消耗
    crashW: WIDX.shield_crash,                                    // V0.45：被大劍推去撞牆
    mountW: WIDX.char_skill_mount,                                // V0.11：騎在馬上撞到人
    coalW: WIDX.gift_coal, prankW: WIDX.gift_prank,               // V0.21：禮物裡的煤炭、整人玩具
    covenantW: WIDX.covenant,                                     // V0.33：盟約的線
    shideW: WIDX.shide, hellfireW: WIDX.hellfire,                 // V0.27：散出去的紙垂、荒魂的火
    hexfireW: WIDX.hexfire, recoilW: WIDX.recoil_bullet,          // V0.16：魔彈的火、第七發掉頭射死自己
    throwables: THROWABLES, throwIds: THROW_IDS,
    equipment: EQUIPMENT, equipSlots: EQUIP_SLOTS,
    loadout: LOADOUT
  };

  return {
    weaponConfig: weaponConfig,
    WEAPONS: WEAPONS, SKILL: SKILL, SKILLS: SKILLS, THROWABLES: THROWABLES, EQUIPMENT: EQUIPMENT, LOADOUT: LOADOUT,
    ACT: ACT, SKILL_BY_CODE: SKILL_BY_CODE, FIST_SKILL_BASE: FIST_SKILL_BASE,
    moveMods: moveMods, execAt: execAt, slotSkills: slotSkills, Loadout: Loadout, CHARACTERS: CHARS
  };
});
