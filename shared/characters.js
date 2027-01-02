/*
 * PIXEL ARENA - 角色設定檔（伺服器與瀏覽器共用同一份）
 *
 * V0.7 起核心系統以角色為主：玩家在大廳選一個角色，角色決定一切戰鬥能力——
 * 固定的專屬武器（weapons）、數值（stats）、被動（passive / resist / devour / flight / death）和主動技能（skills，按 Q / E / C 施放，
 * 數量依角色不同，1 ~ 3 個）。配置裡只剩「角色 + 裝備 + 投擲物」，不能自己搭配武器、也不能撿地上的武器。
 * 要新增角色：在下面的 CHARACTERS 加一筆資料就好，外觀、武器、技能、數值都在這一筆裡定義，其他檔案不用改。
 * 沒寫的數值會用基礎體格（BASE_STATS）的值，所以只要寫跟基礎不一樣的地方。
 *
 * ── 一筆角色資料 ─────────────────────────────────────────────
 *   id      代號（英數與底線，存在配置裡的就是它；定下來之後不要改，不然舊配置會找不到）
 *   name    顯示名稱        en  英文名（選用）        desc  一句話介紹
 *
 *   weapons 專屬武器的代號清單（shared/weapons.js 的武器 id，1 ~ 3 把；第一把是進場時拿在手上的，按 1 / 2 / 3 切換）。
 *           任何一把武器都可以用（包含 V0.1、V0.2 的那些槍和近戰武器，原本的武器資料都還在 weapons.js），
 *           charOnly 寫了角色代號的武器只有那個角色能拿。不寫 = 沒有武器（只有內部的基礎體格會這樣）。
 *           近戰競技這種不能用槍的模式：清單裡的槍不會帶進場，一把都不剩的話改拿拳頭。
 *
 *   stats   數值（沒寫的沿用預設）
 *     hp            生命值上限                （預設 100）
 *     speed         基礎移動速度 px/秒        （預設 80）
 *     stamina       體力上限                  （預設 100）
 *     staminaRegen  不衝刺時每秒回復的體力    （預設 24）
 *     staminaDrain  衝刺時每秒消耗的體力      （預設 36）
 *
 *   look    外觀（沒寫或 null = 照玩家編號自動決定，也就是 V0.3 以前的樣子）
 *     head    頭部造型：'hair' 頭髮 | 'cap' 鴨舌帽 | 'helmet' 鋼盔 | 'hood' 兜帽 | 'mask' 防毒面具 | 'slick' 後梳短髮（露出額頭和整張臉）| 'antler' 鹿角鐵盔（整顆頭包住，兩側長出一對鹿角）
 *     skin    膚色        hair   髮色        boots  鞋子顏色        pack  背包顏色
 *     accent  肩帶與帽子的強調色（外套本身永遠是玩家自己的顏色，場上才分得出誰是誰）
 *     build   體型：1 = 標準，0.85 ~ 1.2（只影響畫出來的肩寬，不影響判定大小）
 *     coat    外套顏色（寫了就不用玩家自己的顏色；場上只能靠名字和血條認人，所以只給特殊角色用）
 *     longCoat  true = 長風衣（下襬拖到腳邊）    hoses  true = 頭部和背後接著軟管    sheath  腰間刀鞘的顏色
 *     cape    true = 高領披風（披在肩上、拖到身後，走路會擺動）    lining  披風內襯的顏色（領口內側和下襬邊緣看得到）
 *     size    整個人畫多大：1 = 標準，最大 1.5（溫迪戈是 1.25，比一般角色大一圈；只影響畫出來的樣子，不影響判定大小）。
 *             有 hunger 的角色升級時會再按比例變大（見下面的 hunger），一樣只影響畫面
 *     plate   true = 厚重的舊鎧甲（兩片大肩甲、胸背的鐵板、鏽斑）
 *     V0.8（巫妖）：head 'crown' = 骷髏頭戴著殘缺的王冠（眼窩裡的火是 accent 的顏色、王冠是 hair 的顏色、骨頭是 skin 的顏色）、
 *             robe true = 破舊的長袍（寬肩、寬袖、拖在身後的破下襬，蓋住腳；袍子是 coat 的顏色、內襯與滾邊是 lining 的顏色）、
 *             float true = 離地漂浮移動（沒有腳步，整個人浮在半空中上下晃，影子留在地上）
 *     V0.9（喪屍）：head 'rot' = 腐爛的頭（皮膚是 skin、殘留的頭髮是 hair、眼睛的光是 accent 的顏色，嘴邊沾血）、
 *             rags true = 破爛的衣服（外套上一個個破洞、血跡）、reach true = 兩手往前伸（喪屍的姿勢）
 *     食腐者之王：head 'veil' + tall true = 用 64×64 的俯視角色圖（public/js/carrion.js）：黑色長髮像簾子一樣從頭頂垂下來蓋住整張臉、
 *             一層一層垂落的長袍、下襬化成霧、背後伸出枯枝一樣的細絲、右手的黑杖（杖頂的魂火由畫面即時畫）。
 *             coat 長袍、hair 長髮、skin 骨冠和手、accent 魂火和霧、lining 細絲和杖的顏色；
 *             souls true = 身邊有亡魂的輪廓浮現又消散、走過的地面短暫枯萎（畫面特效，public/js/requiem.js）；
 *             head 'beak' = 低著頭、往前伸出一支長喙的怪物頭（召喚物「食腐者」；喙是 skin 的顏色、眼睛是 accent）
 *     V0.9.2（狼之時刻）：tall true = 用 48×48 的高個子角色圖（public/js/tall.js。V0.9.3 起和其他角色一樣是從正上方看的，只是畫得比較大、
 *             出拳、踢腿的動作直接畫在角色圖裡；V0.9.2 的第一版是從斜上方看的全身。判定大小不變）。這一種圖另外看：head 'wolf' = 狼頭（毛色是 hair、亮面是 skin、眼睛是 accent；後腦一道長鬃毛、一隻耳朵掛著 accent 色的耳環）、
 *             coat 外套、shirt 襯衫、vest 背心（vestTrim = 背心上的花紋）、pants 長褲、boots 鞋、accent 金屬飾品（項鍊、腰鍊、耳環）的顏色、
 *             cig true = 嘴裡叼著一根菸（站著不動時偶爾冒出一縷煙）、pockets true = 站著不動時雙手插在口袋裡
 *     V0.37：head 'slick'／'antler'／'crown'／'mask' 加上 tall true = 用重畫的 48×48 角色圖（public/js/vampire.js、wendigo.js、lich.js、blademan.js；顏色照舊從這裡拿）；沒寫 tall 的照舊用 16×16 的畫法
 *
 *   skills  主動技能清單（照順序放進 Q、E、C；最多 3 個，中間可以用 null 空一格）。每一個可以是：
 *     - 一個字串：沿用 shared/weapons.js 的技能（SKILLS 的 id，例如 'execute'、'dragon'、'flay'、'headshot'、'barrage'、'pound'、'rush'），
 *       數值、冷卻、名稱都照 weapons.js（V0.3 的武器技能都保留在那裡，之後的角色可以直接拿來用）。
 *       這些技能原本是跟著武器設計的：拳頭技能的傷害看 FIST_SKILL_BASE、瞄準眉心的必定暴擊只對狙擊步槍射出去的子彈有效。
 *     - 一個物件：角色自己的技能，先選一種 kind，再填那一種的數字（下面這些）。同一個角色的 'hurl'、'bloodnight' 各最多一個。
 *     每個技能的冷卻各自計時（換武器不會重置，要到新的一局才歸零）。
 *
 *   weaponSkills  跟著手上武器變的技能（V0.7.1；不寫 = 沒有，技能全部照 skills 固定）。
 *           { 武器 id: [Q, E, C] }：拿著那一把武器時，這幾格放它自己的技能；換一把武器就換成那一把的。
 *           武器 id 要在 weapons 裡；每一格的寫法和 skills 一樣（null、技能代號字串、技能物件）。
 *           不能和 skills 佔同一格（例如吸血鬼的 C 固定是永恆血夜，武器的技能就只能放 Q、E）。
 *           冷卻跟著技能走，不跟著格子：換武器不會重置，也不會互相影響。
 *     共通：name 名稱、en 英文名、desc 說明、cooldown 冷卻秒數、color 特效顏色、
 *           icon 12×12 的圖示（12 個字串，字元對照 public/js/sprites.js 的圖示調色盤；不寫就用 kind 的預設圖示）
 *     kind: 'dash'   朝瞄準方向衝刺
 *           speed 速度 px/秒、distance 距離、damage 撞到人的傷害（0 = 純位移）、hitRadius 撞擊半徑、
 *           knockback 擊退、stun 暈眩秒數、pierce 是否貫穿（true = 路上每個人都撞）、recover 結束後的硬直、
 *           again 衝完之後還可以再衝幾次（0 = 只衝一次；V0.9.2）、againWindow 上一次衝完之後幾秒內可以再按一次（過了就不能再衝）。
 *             冷卻從最後一次衝刺開始算（沒有再衝就是從第一次）；再衝的那幾次不用等冷卻、也不用等上一次的硬直。
 *           shadow true = 衝刺時整個人化成一道黑影（只影響畫面）
 *     kind: 'heal'   回復生命
 *           amount 回復量、over 花幾秒回完（0 = 立刻）
 *     kind: 'buff'   一段時間內強化自己
 *           duration 持續秒數、moveMult 移動速度倍率、damageTaken 受到的傷害倍率、damageDealt 造成的傷害倍率
 *     kind: 'blast'  以自己為中心的範圍衝擊
 *           radius 半徑、damage 傷害、knockback 擊退、stun 暈眩秒數（牆與掩體擋得住）
 *     kind: 'collapse'  按住瞄準、放開施放（按住的是放這個技能的那一個鍵）：按住時視野擴大，準心上出現一個圓圈；放開後那個位置向內坍縮
 *           radius 圓圈半徑、range 圓心最遠離自己多遠、hpFrac 傷害 = 對方生命上限 × 這個比例（1 = 100%）、
 *           delay 放開後幾秒才結算（坍縮動畫的長度，對手可以趁這段時間跑出圓圈）、pull 把人往圓心拉的力道、
 *           viewZoom 按住時視野放大幾倍、holdMoveMult 按住時的移動速度倍率、maxHold 最多按住幾秒（到了自動放出去）、
 *           cancelCooldown 按右鍵取消後的冷卻、recover 放出去後的硬直、
 *           pure 是否為固定傷害（true = 不受護甲、盾牌、模式傷害倍率影響）、walls 牆是否擋得住（false = 穿牆）
 *     kind: 'bloodnight'  消耗被動的層數，一段時間內以自己為中心不斷向四周散出血河（要搭配 passive 的 'bloodfeast'）
 *           cost 需要並消耗幾層、duration 持續秒數、radius 血河的半徑（跟著自己移動）、dps 碰到的敵人每秒失去多少生命、
 *           tick 每隔幾秒結算一次、moveMult 施放期間的移動速度倍率（期間不能攻擊、不能放武器技能、不能丟投擲物）、
 *           damageTaken 施放期間自己受到的傷害倍率（1 = 不變，0.4 = 減傷 60%；固定傷害不受影響）、
 *           pure 是否為固定傷害（true = 不受護甲、盾牌、模式傷害倍率影響）、walls 牆是否擋得住
 *     kind: 'hurl'  蓄力後把第一把專屬武器（weapons[0]）朝準心擲出去：直線飛行、穿透路上所有敵人，落地爆開一圈衝擊並留下一片寒氣，過幾秒自己飛回手上
 *           charge 按下後蓄力幾秒才擲出去（蓄力中方向跟著準心，對手看得到方向提示）、chargeMoveMult 蓄力時的移動速度倍率、
 *           cancelCooldown 蓄力中按右鍵取消（或被打暈、被抓住而中斷）後的冷卻、recover 擲出去後的硬直、
 *           range 最遠飛多遠、minRange 最近飛多遠（落點 = 準心的位置，夾在這兩個數字之間；牆與掩體會提早擋下來）、speed 飛行速度 px/秒、
 *           hitRadius 飛行路徑的寬度（離路徑這麼近就算打中）、damage 飛過去時打中每個人的傷害、knockback 擊退、
 *           blastRadius 落地衝擊的半徑、blastDamage 衝擊的傷害、blastStun 衝擊的暈眩秒數、blastKnockback 衝擊的擊退（牆擋得住）、
 *           frostTime 寒氣留在原地幾秒、frostRadius 寒氣的半徑、frostSlow 寒氣裡的敵人移動速度減少多少（0.4 = −40%；施放者自己不受影響）、
 *           stay 落地後幾秒自動飛回手上、returnSpeed 飛回來的速度、returnDamage 飛回途中打中每個人的傷害（飛回來時穿牆、每人一次）、
 *           武器不在手上的期間不能用它攻擊（盾照樣可以舉）。冷卻從擲出去開始算。
 *     kind: 'empower'  一段時間內強化一把近戰武器（只能放在 weaponSkills，強化的就是那一把；V0.7.1 吸血鬼的猩紅之爪）
 *           duration 持續秒數、damageAdd 每一下普攻多幾點傷害、rangeAdd 攻擊距離加幾 px、arcAdd 揮擊角度加幾度、
 *           bleedDps 打中時讓對方流血，每秒失去多少生命（0 = 不流血）、bleedTime 流血持續秒數（再打中就重新計時，不會疊加）、
 *           bleedTick 流血每隔幾秒結算一次、feastBonus 每打中一下多得幾層被動的層數（要搭配 passive 的 'bloodfeast'；0 = 沒有）。
 *           流血是固定傷害（不受護甲、盾牌、模式倍率影響）、不暴擊、不造成硬直、不算連擊；施放的人死了也照樣流完。
 *     kind: 'transfuse'  消耗被動的一部分層數回復生命，並重置「沒造成傷害」的計時（要搭配 passive 的 'bloodfeast'；V0.7.1 吸血鬼的體液循環）
 *           costFrac 消耗目前層數的幾成（0.3 = 三成，無條件進位）、minCost 至少消耗幾層（層數比這個少就不能用）、
 *           heal 基本回復量、healPer 每消耗 1 層多回復多少生命。
 *           計時重置 = 當作剛造成過傷害：減益立刻清除、掉階與飢餓都重新計時（層數不會增加）。滿血也能用。
 *     kind: 'frenzy'  一段時間內提高槍的射速、獲得的被動層數加倍，結束後立刻進入減益（要搭配 passive 的 'bloodfeast'；V0.7.1 吸血鬼的飢餓狂暴）
 *           duration 持續秒數、fireRate 射速倍率（只影響槍；2 = 射擊間隔減半）、feastMult 期間獲得的層數倍率（2 = 加倍）、
 *           after 結束時立刻進入第幾項減益（1 = 第 1 項；0 = 沒有）。這個減益就算身上還有增益也會出現，
 *           照被動的規則：再造成傷害就清除，沒造成傷害就照 starve 繼續往下一項算。
 *     kind: 'diffuse'  朝準心方向射出一團濃血，撞到敵人、牆或飛到最遠時炸開成一圈血霧（V0.8.1 吸血鬼的血液擴散）
 *           speed 飛行速度 px/秒、range 最遠飛多遠（不看準心距離，一直飛到撞到東西或飛滿）、hitRadius 血團的大小（離敵人這麼近就炸開）、
 *           radius 炸開的半徑、damage 炸開時範圍內每人受到的傷害、knockback 炸開的擊退、
 *           bleedDps / bleedTime / bleedTick 炸到的人流血（和 empower 的流血同一套：固定傷害、同一個施放者只重新計時不疊加；0 = 不流血）、
 *           mistTime 血霧留幾秒、mistRadius 血霧的半徑、mistDps 站在血霧裡每秒失去多少生命、mistTick 每隔幾秒結算一次、
 *           mistSlow 血霧裡的敵人移動速度減少多少（0.3 = −30%；和寒氣一樣，同時站在好幾片裡只算最慢的那一片）、
 *           walls 牆是否擋得住炸開和血霧（true = 從炸開的地方看不到的人不受影響）、recover 射出去後的硬直。
 *           炸開、血霧造成的傷害照樣累積被動的層數（血宴）。
 *     kind: 'gnaw'  抓住身前近身的一名敵人啃食（V0.7.2 溫迪戈的主動食人巫術）：分幾口咬，一共造成「對方生命上限 × hpFrac ＋ damageAdd」的傷害，每咬一口回復自己一部分生命
 *           level 要成長到 hunger 的第幾級才能用（0 = 一開始就能用；沒到之前按了沒反應、不進冷卻）、
 *           range 抓得到多遠、arc 正面多大的角度、duration 啃食多久（被抓的人這段時間倒在地上不能動）、bites 分幾口、
 *           hpFrac 一共造成對方生命上限的多少（0.8 = 80%）、heal 一共回復自己生命上限的多少（0.3 = 30%；咬到一口回一口的份）、
 *           pure 是否為固定傷害（true = 不受護甲、模式倍率影響）、whiffCooldown 沒抓到人（或被盾擋下）的冷卻、holdDist 被抓的人在自己前面多遠。
 *           正面舉著擋得住抓取的盾（盾的 guards 有 'grab'，或沒寫 guards）的人抓不到——V0.8.1 起戟與盾擋不住；
 *           不吃 hunger 的「每次攻擊傷害 +」（傷害就是對方生命上限的那個比例）。咬死了一樣算食人巫術吃掉一個人。
 *     kind: 'onslaught'  開啟後一段時間內自動舉盾、跑得比較快，攻擊鍵改成盾擊（V0.7.2 溫迪戈的超速進擊；要拿有盾的武器才有盾可以舉）
 *           duration 持續秒數（時間到才開始冷卻；中途不能關）、moveMult 移動速度倍率（1.15 = 在自己的基礎速度上 +15%，舉盾和盾擊的減速都不算；不能衝刺）、
 *           bashDamage 盾擊的傷害、bashKnockback 盾擊的擊退、bashStun 盾擊的暈眩秒數、bashRange 盾擊打得到多遠、bashArc 盾擊的角度、
 *           bashCooldown 兩次盾擊的間隔、bashWindup / bashActive 盾擊的前搖與判定時間、bashLunge 盾擊時往前衝多遠（px）。
 *           期間盾一直舉著（右鍵放不下來；被打暈時例外），不能放其他主動技能；投擲物照樣可以丟。
 *     ---- V0.8（巫妖）的六種：都會引爆被動 curse 的咒印；有被動 shade 的角色，陰影會在 delay 秒後照 power 的比例再放一次 ----
 *     kind: 'firewave'  朝準心方向放出一片扇形的火浪，由近到遠往前蔓延，燒過的地面繼續燒（燎原烈火）
 *           range 扇形的半徑、arc 扇形的角度、speed 火浪往前蔓延的速度 px/秒、damage 火浪掃過時的傷害（每人一次）、
 *           burnTime 火浪燒到底之後地面再燒幾秒、burnDps 站在燒過的地面上每秒失去多少生命、burnTick 每隔幾秒結算一次、
 *           walls 牆是否擋得住（true = 從起點看不到的地方燒不到）、recover 放出去後的硬直
 *     kind: 'whisper'   以自己為中心湧出一圈黑影往四周擴散，碰到的敵人視野變暗、移動變慢（古老的窸窣）
 *           radius 擴散到多遠、spread 花幾秒擴散到底、damage 黑影掃過時的傷害、duration 變暗與緩速持續幾秒、
 *           slow 移動速度減少多少（0.35 = −35%）、sight 變暗的人只看得到身邊多遠（更遠的敵人伺服器不送）、walls 牆是否擋得住
 *     kind: 'gravearms' 在準心的位置召喚一片法陣，一隻隻巨手從法陣中伸出來捶打範圍內的敵人（安息之臂）
 *           range 法陣的中心最遠離自己多遠、radius 法陣那一片的半徑、delay 施放後幾秒第一隻手才出來、hands 一共幾隻手、interval 每隔幾秒出一隻、
 *           handRadius 每隻手捶下去的半徑、warn 小法陣出現後幾秒手才捶下來（看到可以躲）、damage 每一下的傷害、stun 每一下的暈眩秒數、
 *           seek 每隻手有多少機率直接對準範圍內的一名敵人（其餘隨機落在範圍內）
 *     kind: 'vortex'    在準心的位置生成一團火焰漩渦，把周圍的敵人往中心吸並持續灼燒（扭曲之火）
 *           range 中心最遠離自己多遠、radius 漩渦的半徑、delay 施放後幾秒才開始吸、duration 持續秒數、
 *           pull 往中心吸的速度 px/秒（被動「不屈」的擊退倍率照樣打折）、dps 每秒灼燒多少生命、tick 每隔幾秒結算一次、walls 牆是否擋得住
 *     kind: 'dread'     以自己為中心大範圍釋放，範圍內的敵人陷入混亂：受到的傷害增加、不能施放技能（響徹雲霄的恐懼）
 *           radius 半徑、damage 傷害、duration 混亂持續秒數、taken 混亂期間受到的傷害倍率（1.3 = +30%；固定傷害不受影響）、walls 牆是否擋得住
 *     kind: 'tether'    用靈線把準心附近的幾名敵人串在一起：其中一人受到傷害，一部分會傳給其他人（融合之線）
 *           range 中心最遠離自己多遠、radius 串得到的半徑、max 最多串幾個人（離中心近的優先）、duration 持續秒數、
 *           share 傳給其他每一個人的比例（0.5 = 受到的傷害的 50%，固定傷害、不會再往下傳）、damage 串上的那一下的傷害
 *     ---- V0.9.1（食腐者之王）的三種 ----
 *     kind: 'rite'  蓄力一段時間，在準心的位置立起一座祭壇；祭壇在場上的期間不斷召喚小怪（莊嚴儀式）。和 'hurl' 一樣按一下開始蓄力、時間到自動完成
 *           charge 蓄力幾秒、chargeMoveMult 蓄力時的移動速度倍率、cancelCooldown 蓄力中按右鍵取消（或被打暈、被抓住而中斷）後的冷卻、recover 立起來之後的硬直、
 *           range 祭壇最遠離自己多遠（位置在按下的那一刻定下來）、radius 祭壇那一片的半徑（召喚出來的小怪在這裡面冒出來）、
 *           duration 祭壇立起來之後留幾秒（不會被打壞；施放者死了就跟著崩塌）、first 立起來的那一刻先召喚幾隻、every 之後每隔幾秒召喚一隻、
 *           max 同一個人最多同時有幾隻（滿了就先不召喚）、life 每一隻召喚物最多活幾秒、
 *           minion 召喚哪一個角色（角色 id，要是 npc + summon 的角色；預設 'scavenger' 食腐者）。冷卻從立起來開始算
 *     kind: 'blight'  在準心的位置捲起一場死亡風暴，裡面的敵人持續受傷並疊加凋零（枯朽腐敗；要搭配被動 wither 才會凋零）
 *           range 中心最遠離自己多遠、radius 風暴的半徑、duration 持續秒數、tick 每隔幾秒結算一次、damage 每一次的傷害、
 *           stacks 每一次疊幾層凋零、walls 牆是否擋得住（false = 穿牆）、recover 放出去後的硬直
 *     kind: 'doom'  在準心的位置畫下一大片倒數的刻印；倒數結束時，區域內生命低於一定比例的敵人直接死亡，其餘的人受到重創（即死年）
 *           range 中心最遠離自己多遠、radius 區域的半徑、delay 倒數幾秒、
 *           cut 倒數期間施放者自己打中區域內的敵人一次（普攻、蔓延過去的霧、風暴的每一跳；召喚物不算），倒數縮短幾秒、
 *           minDelay 不管怎麼縮短，從施放起最少要倒數幾秒、execute 生命低於生命上限的這個比例直接死亡（0.5 = 50%）、
 *           damage 其餘的人受到「生命上限 × 這個比例」的傷害（0.4 = 40%）、pure 是否為固定傷害、recover 放出去後的硬直。穿牆
 *
 *     ---- V0.11（杜拉罕）----
 *     kind: 'dash' 多三個欄位：mounted true = 這一次衝刺是「騎著坐騎衝撞」（衝刺期間換成騎馬的角色圖；角色有被動 rider 的話這一撞無視護甲和盾牌）、
 *           force true = 強制擊飛：撞到的人照 knockback / stun 被撞開、暈眩，被動「不屈」這一類的減免不算（不動的目標例外，見下面）、
 *           guardBreak 撞到的人幾秒內不能舉盾（0 = 不破防）。
 *           不動的目標 = Boss、或「無止境的飢餓」成長到 hunger.anchor 級以上的角色：不會被擊飛或暈眩，只受到傷害和破防，衝撞在他面前停下
 *     kind: 'behead'  朝準心方向的扇形快速連斬幾下，最後一下是重斬（斬首）。按下去方向就鎖住，站在原地一刀一刀砍（每一刀往前踏一小步）
 *           range 扇形的半徑、arc 扇形的角度、hits 一共幾下（含最後一下）、first 按下後幾秒第一下、interval 每隔幾秒一下、
 *           finishDelay 最後一下之前多停幾秒（蓄一下再重斬）、damage 前幾下每下的傷害、finishDamage 最後一下的傷害、
 *           knockback / finishKnockback 前幾下、最後一下的擊退、step 每一下往前踏幾 px、recover 砍完的硬直。
 *           被暈眩、被抓住就中斷（冷卻照算）。每一下各自判定（走出扇形就打不到）；算技能傷害，不暴擊
 *
 *   mount   騎乘（V0.11；不寫 = 沒有）：按 X 騎上坐騎一段時間（X 原本是換技能組，所以不能和 sets 一起用），不佔 Q / E / C
 *           name、en、desc、color、icon、cooldown 冷卻秒數（從下馬的那一刻開始算）、duration 最多騎幾秒、moveMult 騎乘時的移動速度倍率（1.6 = 再 +60%）、
 *           ramDamage 撞到敵人的傷害、ramRadius 離多近算撞到、ramEvery 同一個人幾秒內只算一次、guardBreak 撞到的人幾秒內不能舉盾、
 *           ramKnockback 把人往旁邊推開的力道、recoil 撞上不動的目標（見上面）自己被彈開、頓住幾秒。
 *           騎乘中不能普攻；再按一次 X 提前下馬；可以直接放 mounted 的技能（放完還在馬上），放其他技能會先下馬；被暈眩、被抓住、被釘住就摔下馬
 *   rider   被動「夢魘騎士」這一類（V0.11；null = 沒有）：騎著坐騎衝撞（mounted 的衝刺、mount 的衝撞）無視防禦與格擋
 *           name、en、desc、color、armor 無視護甲（預設 true）、shield 無視盾牌（預設 true）
 *   headless 被動「無頭騎士」這一類（V0.11；null = 沒有）：沒有頭，不會被暴擊（擲骰的暴擊、瞄準眉心的必定暴擊都不算）。name、en、desc、color
 *   hunger 多一個欄位 anchor（V0.11）：成長到第幾級起算「不動的目標」（0 = 不會；溫迪戈是 2）
 *
 *   sets    兩套技能組（V0.8；不寫 = 沒有）：{ name 這個機制叫什麼, swap 換一套之後幾秒內不能再換,
 *             list: [{ name 這一套的名字, en, color, skills: [Q, E, C] }, { ... }] }（一定要剛好兩套）
 *           按 X 換另一套，Q / E / C 跟著換；每一格的寫法和 skills 一樣（不能寫 weapons.js 的技能代號字串），不能和 skills 佔同一格，也不能和 weaponSkills 一起用。
 *           同一格的兩招一律共用冷卻（V0.73.1 起所有角色都一樣，寫 shared: false 會報錯）：記在同一格，放了哪一招就照那一招的 cooldown 算。
 *   aux     附屬技能（V0.8；不寫 = 沒有）：按 V 施放，不佔 Q / E / C，不跟著技能組換。目前一種：
 *     kind: 'blink'  瞬移到準心的位置（準心指在牆裡就退到最近站得下人的地方），出發點和落點各留下一個法陣
 *           name、en、desc、color、icon、cooldown 冷卻秒數、range 最遠瞬移多遠、minRange 最近多遠、recover 落地後的硬直
 *   ult     終結技（V0.8.1；不寫 = 沒有）：按 R 施放，不佔 Q / E / C。被動的某一項增益寫了 ult: true 的話，要那一項生效才能用。目前一種：
 *     kind: 'opening'  自己獲得強化，瞬間閃到準心方向的一名敵人面前，把他壓制住連砍幾刀、最後一擊處決（吸血鬼的開幕）
 *           name、en、desc、color、icon、cooldown 冷卻秒數（找不到目標就不發動、不進冷卻）、
 *           range 目標離自己最遠多遠（中間不能隔著牆）、pick 目標離「自己到準心那一段」最遠多遠（準心指著誰就是誰，沒指著人就挑那條線附近的）、
 *           holdDist 被壓制的人在自己前面多遠、
 *           slashes 先砍幾刀、interval 每隔幾秒一刀（第一刀在 interval 秒）、slashDamage 每一刀的傷害、
 *           finishAt 第幾秒最後一擊（打完就放開；被壓制的人到這時都倒在地上不能動）、finishDamage 最後一擊的基本傷害、
 *           finishMissing 最後一擊另外加上對方「已經失去的生命」的多少（0.35 = 35%）。處決的每一下吃自己的強化（dealt），不吃被動的「所有傷害 +幾」、
 *           knockback 最後一擊把人打飛多遠（擊退）、
 *           buffTime 強化持續幾秒、dealt 強化期間造成的傷害倍率、taken 強化期間受到的傷害倍率、moveMult 強化期間的移動速度倍率。
 *           和啃食一樣走抓取的那一套：正面舉著擋得住抓取的盾的人抓不到（戟與盾擋不住）、無敵或剛被放開的人抓不到。
 *
 *   curse   被動「古老巫術」這一類（V0.8；null = 沒有）：帶 rune: true 的武器（卷軸）命中會在敵人身上刻下咒印；
 *           自己的技能命中帶咒印的敵人時引爆咒印，造成額外傷害，並照層數縮短那個技能的冷卻
 *           name、en、desc、color、max 最多幾層（最多 3）、time 咒印留幾秒（再刻一層就重新計時）、
 *           damage 引爆時每一層多少傷害、cdCut 每一層縮短那個技能冷卻的多少（0.06 = 6%）、cdCutMax 同一次施放最多一共縮短多少（0.45 = 45%）
 *   shade   被動「陰影」這一類（V0.8；null = 沒有）：身後跟著一道陰影分身，延遲一小段時間重複本體的普攻和技能，威力打折；可以被打散，過一陣子重新凝聚
 *           name、en、desc、color、delay 延遲幾秒、power 威力是本體的多少（0.4 = 四成：傷害、持續傷害、吸力、控制時間都照這個比例）、
 *           hp 陰影挨多少傷害會散掉、reform 散掉後幾秒重新凝聚、follow 跟在身後多遠（px）
 *
 *   resist  被動「不屈」這一類（null = 沒有）：被打中時的控制效果打折
 *           name 名稱、en 英文名、desc 說明、
 *           knockback 受到的擊退倍率（0 = 完全不會被擊退）、stun 暈眩時間倍率（0.5 = 減半）、flinch 受擊硬直時間倍率
 *           V0.45：anchor true = 永遠是「不動的目標」（強制擊飛也推不動、會讓衝撞停下）、noSlow true = 不會被緩速（定身、束縛照樣有效）
 *
 *           V0.50：noStun true = 完全不會被暈眩——除了拔劍的那幾秒（武器的 heft.bury）。釘住、魅惑、混亂的時間照 stun 的倍率，不受影響
 *   war     被動「越戰越勇」這一類（V0.50；null = 沒有）：每擊殺一人 1 層——name、en、desc、color、max 最多幾層、time 幾秒沒有再擊殺就掉一層、
 *           faster 每層重武器的舉劍和拔劍縮短幾成、damage 每層重武器多幾點傷害、horde 幾隻喪屍算一次擊殺。層數在快照的角色狀態裡（warOfBits）；邏輯在 server/goliath.js
 *   awe     別的角色遇到他會說一句話、敵方的電腦會停一下（V0.50）：{ foe: { 角色id: 一句 }, ally: { 角色id: 一句 }, pause 停幾秒 }；邏輯在 server/awe.js
 *   plating 被動「重甲」（V0.47.1；null = 沒有）：不是法術的傷害打折——name、en、desc、taken 減免多少（0.3 = 少受三成）。哪些算法術在 shared/status.js 的 MAGIC
 *
 *   devour  被動「食人巫術」這一類（null = 沒有）：擊殺敵人時把對方吃掉回復生命
 *           name 名稱、en 英文名、desc 說明、color 顏色、
 *           heal 每次擊殺回復「生命上限 × 這個比例」（0.5 = 50%；hunger 的等級可以把它提高）、time 花幾秒吃完（生命在這段時間內慢慢回上來；被打死就沒了）。
 *           V0.6 的 after / hpBonus（殺夠多人生命上限提高）V0.7.2 起改寫在 hunger 的等級裡。
 *
 *   hunger  被動「無止境的飢餓」這一類（null = 沒有；要搭配 devour）：照同一條命用食人巫術吃掉幾個人，一級一級成長（效果累加，死亡後重置）
 *           name 名稱、en 英文名、desc 說明、color 顏色、regenTick 自動恢復每隔幾秒回一次、calm 幾秒沒受傷也沒打中人算脫戰
 *           tiers 等級清單（最多 7 級），每一級 { at: 吃掉幾個人升到這一級, desc 說明, ...效果 }，效果（沒寫 = 沒有）：
 *             hpAdd 生命上限加多少、heal 食人巫術的恢復比例提高到多少（0.7 = 70%）、size 體型加多少（0.2 = 原本的 +20%；只影響畫面）、
 *             range 近戰攻擊距離加多少（0.2 = +20%；盾擊也算，長桿的寬度也跟著變）、damageAdd 每一次攻擊多幾點傷害、
 *             moveAdd 移動速度加多少（0.15 = +15%，負的 = 變慢）、attackSpeed 攻擊速度加多少（−0.2 = 慢 20%，兩下的間隔 ÷ 0.8；普攻和盾擊都算）、
 *             regen 每 regenTick 秒自動恢復多少生命、calmRegen 脫戰時每 regenTick 秒再多恢復多少（脫戰 = hunger.calm 秒內沒有受傷、也沒有打中敵人）、
 *             taken 受到的所有傷害減少多少（0.3 = −30%，固定傷害也算；直接處決不算）、
 *             hurlDamage / hurlRange 'hurl' 技能（毀滅之戟）的傷害、最遠距離加多少（0.25 = +25%）、hurlBlastDamage 落地衝擊再多幾點傷害、
 *             hurlBlastRange 落地衝擊和寒氣的半徑加多少、hurlZoom 蓄力時視野放大幾倍（0 = 不放大；取最大的那一級）。
 *             V0.61：hurlFinal 直接命中的最終傷害（不再加 damageAdd）、hurlRadius 落地衝擊和寒氣的半徑直接指定幾 px、hurlRuin 1 = 換成黑紅色的特效。
 *           要等級才能用的技能寫在技能自己的 level（例如 'gnaw'）。
 *
 *   passive 被動（null = 沒有）。目前只有一種：
 *     kind: 'bloodfeast'  造成傷害累積層數，層數到門檻就有增益；太久沒造成傷害會一項一項加上減益
 *           name 名稱、en 英文名、desc 說明、stack 層數叫什麼（例如「血宴」）、color 顏色
 *           per 每造成多少傷害得 1 層、max 層數上限
 *           starve 幾秒沒造成傷害就多一項減益（之後每過這麼多秒再多一項）、decay 有減益時每秒流失幾層、
 *           stepDown 有增益時，幾秒沒造成傷害就掉回上一階段（層數降到最高那一項增益的門檻以下，然後重新計時）；
 *                    增益掉光之後才開始照 starve 算減益。0 = 不掉階（沒造成傷害滿 starve 秒直接開始有減益，增益靠層數流失才會消失）
 *           lethal 減益的持續扣血會不會把自己扣到死（false = 最少剩 1）
 *           killHeal 每擊殺一名敵人回復多少生命（0 = 沒有；不會超過當下的生命上限）
 *           buffs   增益清單，每一項 { at: 幾層開始生效, name, desc, ...效果 }，層數夠的全部一起生效（累加）
 *                   增益另外可以寫（V0.8.1）：keep true = 到過一次就保留到死亡（層數掉下來、掉階也不會失去；減益照算）、
 *                   weapon 這一項生效才能用的專屬武器（要在 weapons 裡、不能是第一把；還沒生效時換不過去，失去時自動換回第一把）、
 *                   ult true = 這一項生效才能用終結技（R）
 *           debuffs 減益清單，照順序一項一項加上去（第 1 項在 starve 秒、第 2 項在 starve × 2 秒…），每一項 { name, desc, ...效果 }
 *           效果欄位（增益、減益共用，沒寫 = 沒有這個效果）：
 *             armorMult 護甲值倍率（1.3 = +30%）、noArmor true = 移除護甲（生效期間也撿不了護甲片）、
 *             hpMult 生命上限倍率（1.15 = +15%）、hpAdd 生命上限加減多少點、moveAdd 移動速度加減多少（0.05 = +5%、-0.1 = −10%）、
 *             damageAdd 每一次攻擊多幾點傷害、meleeRange 近戰攻擊距離加幾 px、attackSpeed 攻擊速度倍率（1.25 = +25%）、
 *             regen 每秒自動回復多少生命、drain 每秒失去多少生命、
 *             leech 每造成 1 點傷害回復多少生命（0.1 = 每造成 10 點傷害回復 1 生命）、
 *             guard 多一條特殊護甲條（V0.8.1 硬血甲冑）的上限：拿到時填滿，比一般護甲先吸收，不受 noArmor、armorMult 影響，撿護甲片也不會補、
 *             guardGain 每造成 1 點傷害補回多少特殊護甲（0.1 = 每造成 10 點傷害補 1）、
 *             absorbMult 護甲的效果倍率：吸收傷害的比例 × 這個數字（1.5 = +50%；一般護甲和特殊護甲都算，最多吸收 90%）
 *           再次造成傷害時所有減益立刻清除；死亡後層數歸零。
 *
 *   flight  飛行（null = 沒有）：按空白鍵朝準心飛一小段，飛的時候無視牆與掩體、不會被任何攻擊打到，落在準心方向上站得下人的地方
 *           name 名稱、en 英文名、desc 說明、color 顏色、cooldown 冷卻秒數、
 *           need 至少要有幾層被動的層數才能飛（沒有被動的角色不看）、cost 每飛一次消耗幾層（0 = 不消耗）、
 *           range 最遠飛多遠、minRange 最短飛多遠、speed 飛行速度 px/秒、recover 落地後的硬直
 *
 *   death   死亡效果（null = 沒有）：
 *     kind: 'fog'  倒下的地方留下一片霧，進去的敵人持續受傷（自己重生後走進去不會受傷）
 *           radius 半徑、duration 持續秒數、dps 每秒傷害、tick 每隔幾秒結算一次、color 顏色（V0.65 起沒有角色用，留著給之後的角色）
 *     kind: 'realm'（V0.65，利刃的被動「國度」；伺服器邏輯在 server/blade.js）  倒下的地方湧出一片國度，漫過牆壁，裡面的敵人同時承受八種狀態
 *           name、en、desc、radius 最大半徑、grow 幾秒擴散到最大、duration 從倒下算起持續幾秒、fade 之後花幾秒從邊緣往內退、linger 離開之後每種狀態再持續幾秒、
 *           taken 混亂時受到的傷害倍率、wither 凋零疊幾層（witherDealt / witherSlow 每層讓對方的傷害、移速少幾成）、burn / bleed 燃燒、流血每秒幾點（tick 每隔幾秒結算）、
 *           flee 恐懼時往中心跑的速度（基礎速度的幾倍，照樣吃緩速）、ruin 護甲和護盾每秒各崩解幾點、slow 移速少幾成。腐敗（治療變成傷害）沒有數字
 *
 *   ---- V0.65（利刃這一類；伺服器邏輯在 server/blade.js）----
 *   nonlinear 被動「非線性移動」（空白鍵；不能和 flight、slide、vehicle 一起用）：直接出現在準心的位置，不看牆。range 最遠、charges 最多存幾次、regen 幾秒補一次、
 *           echo 原地的那一個幾秒後才消失（兩個都打得到人、都會受傷）、sure 出現之後幾秒內的第一刀必定暴擊
 *   paradigm  被動「坍縮範式」：近戰每命中一次在對方身上寫一行。need 寫滿幾行就坍縮、time 幾秒沒再命中就消失、radius 坍縮的半徑、hpFrac 生命上限幾成的固定傷害、
 *           hole 留下的空洞的半徑、holeTime 空洞留幾秒（子彈飛進去就消失）
 *   converge  被動「趨同性消耗」：radius 範圍內、生命比例比自己高的敵人，每秒流失生命上限的 drain（0.08 = 8%），直到和自己一樣；heal 流失的有幾成回復給自己、tick 每隔幾秒結算。自己滿血時沒有作用
 *
 *   ---- V0.9.1（測試用角色「食腐者之王」）新增的欄位 ----
 *   title   稱號（例如「戰爭之神」；大廳的說明寫在名字旁邊）
 *
 *   ---- V0.9.2（狼之時刻）新增的技能種類與被動 ----
 *   技能 kind: 'intimidate'  以自己為中心震懾周圍的敵人：一段時間內不能使用技能（恐嚇）
 *           radius 半徑、duration 幾秒內不能使用技能（Q / E / C、V 的附屬技能、R 的終結技、空白鍵的飛行都不能用；蓄力、瞄準中的技能會被打斷；
 *           普通攻擊、投擲物、換技能組照常）、walls 牆是否擋得住（false = 穿牆）、recover 放出去後的硬直。不造成傷害；無敵中、滯空中的人不受影響
 *   技能 kind: 'assault'  化成一道黑影，瞬間閃到準心附近的一名敵人身後，連續重擊幾下，最後一下把人踢飛（暗黑強襲）
 *           range 目標離自己最遠多遠、pick 目標離準心最遠多遠（準心附近最近的那一個；準心超出 range 就當作指在 range 的地方）、
 *           walls true = 自己和目標中間隔著牆就不能發動、behind 落在目標身後多遠（身後站不下人就貼著他站在最近的地方）、
 *           hits 一共打幾下（包含最後一下）、first 閃過去之後幾秒打第一下、interval 之後每隔幾秒一下、
 *           damage 前面每一下的傷害、finishDamage 最後一下的傷害、knockback 最後一下把人踢飛多遠（擊退）、recover 打完之後的硬直。
 *           目標在連擊期間被壓制住不能動（和抓取技能同一套：無敵、剛被放開、已經被別人抓住的人不能當目標）；
 *           自己從閃過去到最後一下打完都不會被選中：子彈、近戰、技能、爆炸、抓取全部打不到（和飛行、處刑的滯空同一個狀態）。
 *           找不到目標就不發動、不進冷卻。
 *   pierce  被動「狼之時刻」這一類（null = 沒有）：自己的攻擊無視對方的防禦
 *           name、en、desc、color、armor true = 無視護甲（一般護甲和特殊護甲條都不吸收這個角色造成的傷害）、
 *           shield true = 無視盾牌（拿在手上的被動減傷、正面舉盾的減傷與免疫都不算，擊退和暈眩照給；抓取技能也擋不住）、
 *           noStun true = 自己不會被暈眩（任何來源的暈眩時間都是 0；擊退、受擊硬直、被抓住照舊）
 *   rally   被動「熱身完畢」這一類（null = 沒有）：受到致命傷害時不會死
 *           name、en、desc、color、uses 每一條命可以發動幾次（重生後補滿）、heal 發動時生命回到「生命上限 × 這個比例」（0.1 = 10%）、
 *           invuln 發動後無敵幾秒（這幾秒什麼都打不到、抓不到；自己出手也不會提早結束）。固定傷害、即死效果一樣擋得住
 *   phase   true = 可以穿過牆和掩體（走路不撞牆，只被地圖邊界擋住）。牆照樣擋子彈和視線：人在牆裡面時射不出去、也打不到他；技能照放
 *   wither  被動「枯朽法術」這一類（null = 沒有）：自己的普攻（包含蔓延過去的霧）和帶 wither 的技能命中時，讓敵人凋零，一層一層疊上去
 *           name、en、desc、color、max 最多幾層、time 每一層留幾秒（再疊一層就重新計時）、
 *           dealt 每一層讓對方造成的傷害減少多少（0.08 = −8%；固定傷害不受影響）、slow 每一層讓對方移動速度減少多少（0.06 = −6%）
 *   reclaim 被動「血肉回收」這一類（null = 沒有）：自動吸收自己身邊的屍體（有人死掉的位置）回復生命
 *           name、en、desc、color、radius 多遠以內的屍體吸得到（穿牆）、heal 每吸收一具回復多少生命、
 *           life 屍體留在地上幾秒（過了就吸不到）、interval 兩次吸收至少隔幾秒。生命是滿的時候不吸（屍體留著）
 *   summon  true = 召喚物（技能 'rite' 召喚出來的小怪；要同時是 npc）：跟著召喚它的人同一隊，伺服器照 server/brood.js 操作
 *
 *   ---- V0.9.4（測試用角色「血宴君王」）新增的欄位：之後的 Boss 可以整筆照抄，伺服器的邏輯在 server/monarch.js ----
 *   stats.hitR  受擊半徑（px；沒寫 = shared/config.js 的 HIT_R）：子彈、近戰普攻、抓取用它判定打不打得到。走路撞牆的大小不變（PLAYER_R）
 *   look    head 'regal' = 君王（48×48 的大圖：血晶的王冠、銀白長髮、蝠翼一樣的大肩甲、拖在身後的星夜披風；
 *             trim 鑲邊的顏色、lining 披風內襯與翼膜的顏色、accent 眼睛與胸口血核的顏色、hair 頭髮、coat 披風外面）
 *   下面五種被動都可以寫 group（第幾組：1 或 2；只是標記，兩組現在同時生效——之後 Boss 可以照階段開關）
 *   overflow    被動「滿斟」這一類（null = 沒有）：回復的生命超過上限的部分變成一條「溢血護盾」，有護盾時普攻讓敵人流血
 *           name、en、desc、color、shield 護盾叫什麼、max 護盾上限（比護甲後吸收、比生命先扣，所有傷害都擋，不會自己消失；死亡歸零）、
 *           bleedDps / bleedTime / bleedTick 有護盾時普攻（專屬武器的近戰與子彈）命中讓對方流血（和 empower 的流血同一套；0 = 不流血）
 *   undying     被動「不墜王座」這一類（null = 沒有）：生命掉到上限的 at 以下時進入一段「不會死」的狀態，並抽取身邊所有敵人的血回復自己
 *           name、en、desc、color、state 那個狀態叫什麼、at 生命比例（0.3 = 30%）、time 持續幾秒（期間生命最少剩 1）、
 *           radius 抽血的半徑、dps 每名敵人每秒被抽走多少生命、tick 每隔幾秒結算一次、cooldown 冷卻秒數（從進入狀態開始算）、
 *           walls 牆是否擋得住、pure 是否為固定傷害。抽到多少回復多少（超過上限的部分照 overflow 變成護盾）。
 *           會把生命打到這個比例以下的那一下（包含本來會打死的）就會觸發；冷卻中不觸發
 *   harvest     被動「血稅」這一類（null = 沒有）：敵人受傷會在地上留下血跡，自己走近就收割成層數，每層讓造成的傷害提高
 *           name、en、desc、color、stack 層數叫什麼、per 每層傷害 +多少（0.03 = +3%；固定傷害不加）、max 最多幾層、kill 每擊殺一名敵人直接 +幾層、
 *           stainEvery 敵人每受到多少傷害留下一灘血跡、stainLife 血跡留幾秒、stainMax 場上最多幾灘（多的把最舊的擠掉）、reach 離血跡多近就收割（px）。
 *           死亡後層數歸零
 *   fury        被動「暴君的脈搏」這一類（null = 沒有）：造成的傷害永久提高；每次命中攻擊速度再提高一點，疊幾層，一段時間沒命中就全部消失
 *           name、en、desc、color、dealt 造成的傷害倍率（1.3 = +30%；固定傷害不加）、speed 每層攻擊速度 +多少（0.05 = +5%）、max 最多幾層、
 *           time 幾秒沒命中就消失。持續傷害的每一跳不算命中
 *   investiture 被動「血之冊封」這一類（null = 沒有；要搭配 harvest）：harvest 的層數疊滿時自動觸發、消耗全部層數，處決範圍內最近的一名敵方玩家；
 *           被處決的玩家復活時強制變成 char 那個角色、倒戈到自己這一隊，直到再死一次
 *           name、en、desc、color、radius 多遠以內（沒有人就先留著層數，有人走進來才觸發）、time 處決演出幾秒（目標被釘住不能動，演出結束才死亡）、
 *           char 倒戈之後變成哪一個角色（角色 id，要是正式角色）、walls 牆是否擋得住。
 *           合作模式（喪屍模式）沒有敵方玩家：改成處決最近的一隻敵人，不會倒戈
 *   flight  多了 burstRadius / burstDamage / burstKnockback / burstStun：落地時炸開一圈（0 = 沒有；牆擋得住）
 *   技能 kind（都可以放進 sets）：
 *     kind: 'feed'    撲向最近的敵人咬住吸血（御膳）：造成的傷害全部變成自己的回復（超過上限的部分照 overflow 變成護盾），咬完得到 harvest 的層數
 *           range 多遠以內最近的敵人（中間不能隔著牆；沒有人就不發動、不進冷卻）、speed 撲過去的速度 px/秒、leapTime 最多撲幾秒（沒撲到就落空）、
 *           holdDist 被咬的人在自己前面多遠、duration 咬幾秒、bites 分幾口、damage 一共多少傷害、harvest 咬完得幾層、whiffCooldown 落空的冷卻
 *     kind: 'cocoon'  朝準心方向選中路徑上第一名敵人，把兩個人纏進血繭處刑（繭中謁見）：期間自己無敵、目標不能動（也不會被別人打到），結束時目標死亡
 *           range 路徑多長、width 路徑多寬（離那條線這麼近就算在路上）、holdDist 被纏住的人在自己前面多遠、duration 處刑演出幾秒、
 *           whiffCooldown 路上沒有人的冷卻、recover 結束後的硬直。正面舉著擋得住抓取的盾、無敵、剛被放開的人選不到
 *     下面三種都是「按一下開始蓄力、時間到自動放出去」（和 'hurl' 一樣可以按右鍵取消；同一個角色可以有好幾個）：
 *     kind: 'torrent' 蓄力後朝準心方向噴出一道血流（傾杯成河）：路徑上的敵人持續受傷並被推開；噴射時方向只能慢慢轉
 *           charge 蓄力幾秒（蓄力中地上顯示路徑預警，方向跟著準心）、chargeMoveMult、cancelCooldown、recover、
 *           duration 噴幾秒、range 多長（牆會擋下來）、width 多寬、dps 每秒傷害、tick 每隔幾秒結算一次、push 每秒把人往外推多遠（px）、
 *           turn 噴射時每秒最多轉幾度、moveMult 噴射時的移動速度倍率（期間不能攻擊、不能放別的技能）
 *     kind: 'lash'    蓄力後升空，從身上伸出硬血長鞭不斷抽打下方的敵人（苛政；grand = true 是加強版：暴政）
 *           charge、chargeMoveMult、cancelCooldown、recover、duration 升空幾秒、radius 鞭子打得到多遠（穿牆）、whips 每一輪幾條鞭（各打一個人）、
 *           interval 每隔幾秒一輪、damage 每一鞭的傷害、stun 每一鞭的暈眩秒數、moveMult 升空時的移動速度倍率、taken 升空時受到的傷害倍率、
 *           grand true = 特效更華麗（只影響畫面）。升空期間不會被擊退、暈眩、抓取
 *     kind: 'pikes'   蓄力後升空，周身凝出一圈硬血長槍，以自己為圓心一輪一輪往外發射（環列儀仗）
 *           charge、chargeMoveMult、cancelCooldown、recover、duration 升空幾秒、count 一圈幾支、interval 每隔幾秒射一輪、spin 每一輪整圈轉幾度、
 *           damage 每一支的傷害、speed 飛行速度、range 飛多遠（牆擋得住，貫穿敵人）、knockback 擊退、moveMult、taken（同 'lash'）
 *
 *   ---- V0.9.5（測試用角色「品牌經理」）新增的欄位（之後要拿同一筆資料做 Boss，所以全部寫成通用欄位；伺服器邏輯在 server/brandmgr.js）----
 *   announce  true = 施放技能時，看得到的人畫面上都會打出那一招的名字（技能橫幅）
 *   look.knight  true = 半人馬重甲騎士的圖：俯視角（從正上方看，跟一般角色一樣）、48×48 的格子，半人馬式的四足（上半身在前、馬一樣的後半身拖在後面），
 *                連手上的巨錘一起畫（像素由 public/js/knight.js 算）。
 *                coat 甲的顏色、accent 甲片邊緣的金線、lining 披風內襯、glow 全身輪廓發光的顏色（電弧、光圈也用它）
 *   domain  被動「保存的使命」這一類（null = 沒有）：出生時有幾層、擊殺再疊，每一層讓幾項數值照比例提高；死亡後重置
 *           name、en、desc、color、stack 層數叫什麼（「保存神域」）、
 *           start 每次出生或重生時有幾層、kill 每擊殺一名敵人多幾層、max 最多幾層、
 *           damage / attackSpeed / move / hp / range 每一層讓造成的傷害、攻擊速度、移動速度、生命上限、攻擊範圍各提高多少（0.2 = +20%）。
 *           攻擊範圍 = 近戰揮擊的距離、砸地衝擊波的長度、衝鋒時每一錘的距離（技能的圓圈和扇形不變）。
 *           生命上限提高的那一刻，現有的生命也加上同樣的量。層數在快照的角色狀態裡（domainOfBits）
 *   oath    被動「黑之誓約」這一類（null = 沒有）：出生時有幾層，每 per 層讓每一次攻擊多一次「釘子追擊」；死亡後重置
 *           name、en、desc、color、stack 層數叫什麼（「漆黑之神的加護」）、
 *           start 每次出生或重生時有幾層、max 最多幾層、per 每幾層多一次追擊、
 *           damage 每一根釘子的傷害、delay 第一根在命中之後幾秒釘下去、interval 之後每一根隔幾秒、
 *           leash 目標跑到離自己這麼遠以外就追不到了（剩下的釘子落空）。
 *           普通攻擊每一次出手觸發一次（釘在那一下打到的第一個人身上，砸地的衝擊波也算）；技能每一次施放只觸發一次。
 *           釘子從空中釘下去：盾擋不住、不暴擊、不擊退。追擊次數在快照的角色狀態裡（oathOfBits）
 *   技能的 evolve  這一格的強化版（寫在技能物件裡）：{ at 被動 domain 疊到幾層就換成這一招, …一個完整的技能物件 }。
 *           強化版和原本那一招共用冷卻（各用各的冷卻秒數）；skillsFor() 不管它，要用 evolveOf(c, 技能, 層數) 換
 *   技能 kind: 'verdict'  伸手，在準心的位置降下一陣釘雨（審判！）
 *           range 最遠多遠、radius 釘雨的半徑、cast 伸手的動作幾秒（這段時間不能動）、warn 預警幾秒之後第一根釘子才落下、
 *           nails 一共幾波、interval 每一波隔幾秒、damage 每一波打圈裡每個敵人多少、stun 每一波的暈眩、walls true = 牆擋得住（看不到的地方不能放）、recover 收手的硬直
 *   技能 kind: 'impale'  伸手指定準心附近的一名敵人，釘子從地面伸長把他釘住，接著躍起朝他砸下巨錘（釘啊，伸長吧）
 *           range 目標離自己最遠多遠、pick 目標離準心最遠多遠、walls true = 中間隔著牆不能發動、
 *           warn 預警幾秒之後釘子才刺出來、track true = 預警跟著目標走（躲不掉；false = 釘在發動當下的位置，走開就躲得掉）、
 *           nailRadius 釘子刺到多大的範圍（track 是 false 才看）、nailDamage 釘子的傷害、pin 釘住幾秒（不能移動、不能放技能，可以轉向和普攻）、
 *           leapTime 躍起到落地幾秒（這段時間打不到）、landDist 落在離目標多遠的地方、
 *           slamRadius / slamFull 落地衝擊的半徑、吃滿傷害的半徑，slamDamage / slamDamageMin 圓心與邊緣的傷害、slamKnockback、slamStun、recover。
 *           找不到目標就不發動、不進冷卻
 *   技能 kind: 'crusade' / 'sever'  朝準心方向衝鋒，沿路不斷揮落重錘（神之旨意及價值與吾等同在）；兩種的欄位一樣，
 *           'sever' 是強化版用的（幾度揮落，吾將斷絕汝之誕生）：前後各多一段，欄位填 0 就沒有那一段
 *           pinWarn 預警幾秒之後一排釘子落下、pinRange / pinArc 前方扇形的距離與角度、pinDamage 釘子的傷害、pinTime 釘住幾秒（0 = 沒有這一段）、
 *           windup 舉錘的預備動作幾秒（這時候路徑的預警已經顯示）、distance 衝多遠、speed 衝鋒速度、
 *           strikeEvery 每隔幾秒揮一錘、strikeRange / strikeArc 每一錘打前方多遠、多寬的扇形、strikeDamage、strikeKnockback、strikeStun、
 *           leapWait 衝完之後停幾秒才躍起、leapTime 躍起到落地幾秒（0 = 沒有這一段）、leapDist 往前跳多遠、
 *           slamRadius / slamFull / slamDamage / slamDamageMin / slamKnockback / slamStun 落地那一擊、
 *           oathGain 發動時被動 oath 多幾層、recover 收招的硬直
 *
 *   ---- V0.10.1（品牌經理追加的兩個被動、釘的標記、第二套技能組；伺服器邏輯一樣在 server/brandmgr.js）----
 *   relic   被動「約定之錘」這一類（null = 沒有）：身上有被動 domain 的層數時，每隔一段時間多幾層，每滿 step 層武器升一階；死亡後重置
 *           name、en、desc、color、stack 層數叫什麼（「保存」）、
 *           every 每隔幾秒給一次、per 每一次給「domain 現在幾層 × 這個數字」層、max 最多幾層、step 每幾層升一階、
 *           tiers 每一階的效果（最多 3 階，效果累加）：{ name 這一階叫什麼、note 大廳的說明、
 *             slamWidth / slamRange / slamDamage 武器的 slam（砸地的衝擊波）寬度、長度、傷害各乘多少、
 *             mark true = 這把武器打中的敵人被刻上「釘的標記」、always true = 每一次揮擊不論有沒有打中人都放出衝擊波 }
 *           現在第幾階在快照的角色狀態裡（relicOfBits），層數只送給自己（me.pv）
 *   oath 多兩個欄位：markTime「釘的標記」留幾秒、markBonus 釘子追擊釘在被標記的敵人身上時傷害多多少（0.5 = +50%）。
 *           被標記的敵人：釘子追擊優先飛向他（打中的那個人自己有標記就釘他，不然改釘主人 leash 以內最近的一個被標記的敵人）。
 *           有沒有被標記在快照的角色狀態裡（markOfBits，任何角色都可能被標記）
 *   laststand  被動「保存神域的宣告」這一類（null = 沒有）：被動 domain 疊到 at 層時受到致命傷害不會死，立刻自動施放 kind 那一招，
 *           那一招結束以前生命最少剩 1；觸發後 domain 降回 drop 層。每一條命 uses 次
 *           name、en、desc、color、at、drop、uses、kind 自動施放哪一種技能（角色要有那一招；不看冷卻、不進冷卻）
 *   技能 kind: 'revelation'  巨錘敲擊地面，一圈衝擊波往四周擴散：掃到的敵人受傷、大幅減速，並被刻上「釘的標記」（啟示）
 *           cast 舉錘到敲下去幾秒（這時候範圍的預警已經顯示）、radius 衝擊波擴散到多遠、speed 擴散的速度、damage、
 *           slow 移動速度降低多少（0.9 = −90%）、slowTime 減速幾秒、mark true = 刻上釘的標記、walls true = 牆擋得住、recover 收招的硬直
 *   技能 kind: 'vow'  以錘抵地立誓：消耗被動 oath 的層數，一段時間內受到的傷害降低、不會被打斷，釘子追擊命中時回復生命（誓約）
 *           cast 立誓的動作幾秒（這段時間不能動；效果從按下去的那一刻就開始）、cost 消耗幾層（不夠就不發動、不進冷卻）、duration 持續幾秒、
 *           taken 受到的傷害倍率（0.6 = −40%）、heal 每一根釘子追擊命中時回復多少生命、recover。
 *           「不會被打斷」= 不會被擊退、暈眩、打出硬直，釘不住，混亂和震懾也照樣放得出技能；抓取類的招式照樣抓得走
 *   技能 kind: 'proclaim'  把巨錘插進地面，展開一片留在場上的神域（保存神域的宣告）
 *           cast 插錘的動作幾秒（預警顯示；時間到神域才展開）、radius 神域的半徑、duration 留幾秒、slow 裡面的敵人移動速度降低多少、
 *           stacks 自己站在裡面時被動 domain 當作幾層（離開就變回原本的層數）、
 *           nailEvery 每隔幾秒落一波金釘、nailWarn 每一根落下以前的預警幾秒、nailRadius 每一根打多大的範圍、nailDamage、
 *           nailMax 每一波最多對準幾個敵人（對準的是他那一刻的位置）、nailExtra 每一波另外隨機落幾根、
 *           burstDamage 結束時神域裡的敵人各受多少、markDamage 結束時身上有自己刻的釘的標記的敵人（不管在哪裡）各受多少（標記跟著消失）、
 *           burstWarn 結束前幾秒整片神域亮出引爆的金色預警（0 = 不亮）、recover。
 *           施放者死亡神域就消失、不引爆。同一個人同時只有一片（再放一次，舊的那一片先引爆）
 *
 *   ---- V0.16（魔彈射手這一類；伺服器邏輯在 server/marksman.js）----
 *   pierce 多三個欄位：burnDamage（每一次命中點著對方，burnTime 秒內一共燒多少；0 = 不會燒）、burnTime、burnTick（每隔幾秒結算一次）。
 *           重複命中只重新計時、不疊加；燒的傷害也無視防禦（固定傷害）
 *   pact    被動「契約漏洞」：每一條命隨機抽一名敵方玩家當「愛人」，要在 shots 發以內親手殺死他——
 *           name、en、desc、color、lover 對象的稱呼、
 *           shots 安全的發數（再下一發會從法陣掉頭射死自己）、unlock true = 殺死愛人（或沒有敵方玩家的模式）才解鎖主動技能、
 *           turn 掉頭之前先往前飛幾秒、turnSpeed 掉頭之後的飛行速度
 *   技能 kind: 'seeker'  自動鎖定的魔彈（貫穿魔彈）：選準心附近的一名敵人，站在原地凝聚 cast 秒，射出一發追著他飛的子彈，無視所有障礙物
 *           cast 凝聚幾秒（不能動）、pick 目標離準心最遠多少、speed 飛行速度、turn 每秒最多轉幾度、life 最多追幾秒、hitRadius 子彈的大小、
 *           damage、knockback、through 打中鎖定的目標之後再往前飛幾秒才散掉、cancelCooldown 凝聚中被打斷的冷卻、recover
 *   技能 kind: 'downpour'  一片範圍的上空浮現好幾個法陣，延遲之後一起往下掃射（傾洩魔彈）。不受牆壁影響
 *           radius 範圍半徑、circles 幾個法陣（只影響畫面）、delay 浮現之後幾秒才開始掃射、duration 掃射幾秒、tick 每隔幾秒結算一次、
 *           damage 站著不動吃滿一共多少、curve 傷害往後面集中的程度（0 = 每一次一樣、1 = 等差變大、2 = 前面很輕後面很重）、knockback、recover 施放的硬直
 *   技能 kind: 'seventh'  一發從地圖一端貫穿到另一端的魔彈，路徑一定穿過自己（第七發魔彈）。無視所有障礙物、不會傷到自己
 *           cast 前搖幾秒（不能動）、speed 飛行速度、hitRadius 彈道的半寬、damage、knockback、trailTime 彈道上的火留幾秒（碰到就被點著）、trailWidth 火的半寬、
 *           cancelCooldown、recover
 *
 *   ---- V0.17（皮行者這一類；伺服器邏輯在 server/skinwalker.js）----
 *   flay    被動「剝皮」：擊殺後得到對方的皮，最多存一張（新的蓋掉舊的），留到自己死亡。喪屍等小怪、隊友、召喚物的規則見 server/skinwalker.js
 *           name、en、desc、color
 *   guise   穿上皮（按 X；和 sets、mount 不能一起用）：變成那個人的外觀和名字——
 *           duration 最多穿幾秒（自己脫下會留著剩下的秒數）、don 穿上要幾秒（被打斷皮還在）、donMoveMult 穿的時候的移動速度倍率、
 *           cooldown 脫下或露餡之後幾秒內不能再穿、spot* 電腦對手看穿的條件（見 bots.js）
 *   dash 多兩個欄位：quad true = 四足奔行（只影響畫面）、topple true = 撞到的人被撲倒（stun 的期間倒在地上）
 *   ---- V0.33（福爾圖娜這一類；伺服器邏輯在 server/fortuna.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   luck    被動「好運」：普攻必定暴擊、打中時跳出金幣。name、en、desc、color
 *   ties    被動「命運女神的加護」：武器有 thread 的那一槍碰到隊友就連結——max 同時幾名、duration 幾秒、reach 離多遠會斷、crit 暴擊率加多少、
 *           heal 每秒回多少；金線：saveHp 留下多少生命、saveInvuln 無敵幾秒、saveLock 同一個人幾秒一次；銀線：move 移速、haste 冷卻加快幾成
 *   foresee 預見（只送給本人）：擊殺命運目標的四種獎勵——heal、armor、time 後兩種持續幾秒、move、dealt
 *   covenant 右鍵的盟約（build() 會放進 allSkills，uid 接在最後、slot 6）：cooldown、duration、range、cutAfter 幾秒後才能剪、warn 最後幾秒轉紅、
 *           lock 同一個人幾秒內不能再結盟、miss 沒連到人時的冷卻
 *   技能 kind: 'guide' 指引（range、duration、bonus 傷害加成、pick 準心離目標多近）；'utter' 道破（range、duration 混亂幾秒、taken 混亂時受傷倍率、
 *           sealMax 最多封幾秒、bossDelay Boss 的下一招延後幾秒、pick）；'amend' 修正（只有 cooldown）
 *   ---- V0.43（魅影這一類；伺服器邏輯在 server/phantom.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   fickle  被動「不可預測的變化無常」：普攻每次隨機抽一種武器（清單在武器資料的 fickle）。name、en、desc、color；minGap 兩次攻擊最短隔幾秒
 *   mask    被動「追趕著某物的一生」：armor 每條命一次的獨立護甲（先承受傷害、不能修復）；碎掉之後 move / haste 移速、攻速加多少，保留到死亡；scarName 那個狀態的名字
 *   grace   被動「神明的加護」：親手擊殺指定的敵人得到一層——每層 crit 暴擊率、stamina 體力消耗（連乘）、range 攻擊範圍、haste 攻速、damage 攻擊力；
 *           lose 死亡時失去幾成的層數（失去的量無條件捨去）；stackName 層數的名字
 *   slide   空白鍵的滑步：distance、speed、cost 體力、gap 兩次之間最短隔幾秒（可以取消攻擊的收尾；不能和 flight 一起用）
 *   技能 kind: 'unbind' 解放（duration、haste 攻速、move 移速、step 每次攻擊往目標踏近幾 px、seek 在多遠以內找目標）；
 *           'orbit' 環繞（range、pick、duration、hits、damage、radius 繞多大一圈、bleed / bleedTime 流血共多少、taken 受到的傷害倍率；
 *           地上的圈 ringTime、ringSlow、ringSlowTime、ringMove、ringMoveTime、ringWidth）；
 *           'furioso' 連續出招（range、pick、speed 衝多快、hitRadius、missCooldown、duration、damage、finish 最後一下、knockback、stun、taken、leash）
 *   ---- V0.45（歌利亞這一類；伺服器邏輯在 server/goliath.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   武器的 heft（shared/weapons.js）：舉起來要很久、中途完全打不斷的重武器
 *   技能 kind: 'sortie' 出擊（range 多近的隊友、ask 等他同意幾秒、denyCooldown 沒同意的冷卻、lift 抓起來幾秒後擲出、liftMoveMult、
 *           throwRange / throwMin 最遠最近擲多遠、speed 飛多快、radius 落地範圍、damage、stun 強制暈眩幾秒、boost / boostTime 落地後的移速）；
 *           'champion' 勇士（duration、speed 移速變成多少 px/秒、swing 幾秒揮一下、windup 舉劍幾秒）：冷卻從結束開始算
 *   ---- V0.47（樂團指揮這一類；伺服器邏輯在 server/maestro.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   aux kind: 'podium' 指揮台（按 V）：rise 升起要幾秒、hp 指揮台的生命、baseHp 剛開始升的時候幾點（邊升邊長到 hp）、hitR 台子的受擊半徑、
 *           stun / broken 被打碎時自己暈眩幾秒、幾秒後才能再升、minPlay 每首至少演奏幾秒才能換、hold 長按幾秒下台、aria 返始詠嘆調、solo 沒有隊友的模式我方效果剩幾成；cooldown 下台後的冷卻
 *   技能 kind: 'adagio' / 'moderato' / 'presto' 三個樂章：要站在升好的指揮台上才能演奏，一次只有一首。duration 幾秒，其餘的欄位見 server/maestro.js
 *   ult kind: 'dacapo' 從頭再奏：cast 舉棒幾秒、back 回到幾秒前、revive 救起來的人有幾成生命
 *   ---- V0.51（女妖這一類；伺服器邏輯在 server/banshee.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   moths   被動「四散之蝶」：命中附加生蝶、死蝶（武器的 moth = 普攻輪流附加）——time 各留幾秒、need 滿幾層發動；
 *           生蝶滿：confuse 混亂幾秒、taken 混亂時受傷倍率、stun 暈眩幾秒、lock 同一人幾秒內不再累積；不吃控制的人（Boss、不受動搖）改成 grief 受傷加幾成、griefTime 幾秒；
 *           死蝶滿：damage 引爆傷害、spread 半徑、spreadDamage、spreadStacks 沾上幾層死蝶、chain 連鎖每一段隔幾秒
 *   tears   被動「女妖巫術」：每 1 次擊殺或 bursts 次引爆得一層淚水，最多 max 層；lose 死亡時失去幾成；horde 幾隻喪屍算一次。層數在快照的角色狀態裡（tearsOfBits）。
 *           stages 由低到高：{ at 幾層, name, note, range 普攻射程加幾成, slow / slowTime 普攻的緩速, wide 技能範圍加幾成, ill 技能命中附加的負面效果幾秒,
 *           splash 普攻在落點炸開的半徑, splashDamage 旁邊的人受幾成, shotIll 炸到的人附加的負面效果幾秒, shotIlls 附幾種, haste 普攻攻速加幾成, endless C 換成無盡悲嘆 }（累加）
 *           sets.lockTears  第二套技能組要幾層淚水才換得過去；掉到以下自動換回第一套（V0.53）
 *           ills    隨機負面效果的數字：slow 緩速、sight 視野剩幾 px、bleed 流血共多少、lag 攻速、heal 受到的治療少幾成（不能舉盾沒有數字）
 *   技能 kind: 'condole' 指定地點炸開一群死蝶（range、radius、delay、damage、stacks；graveTime 幾秒內有人死在範圍裡：graveDamage、graveStacks）；
 *           'lament' 身前扇形放出生蝶（range、arc、damage、stacks、slow、slowTime；low 生命低於幾成：lowStacks、noHeal 幾秒不能回復）；
 *           'keening' 吟唱 charge 秒後一圈哭聲，立刻引爆範圍內所有蝴蝶（radius、damage、perDeath 每層死蝶、perLife 每層生蝶混亂幾秒；chargeMoveMult、cancelCooldown 被打斷的冷卻）；
 *             endless 強化版「無盡悲嘆」{ name、en、desc、color、cooldown、duration、every、damage、stacks、moveMult }
 *           ---- V0.53（第二組）：範圍就是寫的數字，不再乘淚水的 wide ----
 *           'resound' 立刻讓 radius 內的敵人混亂 confuse 秒、暈眩 stun 秒（穿牆，沒有傷害）；
 *           'rewrite' 三種現實隨機一種：冷卻歸零／absent 秒打不到也不受控制／radius 內的友方各得到 boonMin ~ boonMax 種正面效果 boonTime 秒（move、haste、dealt、taken、regen 每秒）；
 *           'stillsong' 吟唱 charge 秒後，radius 內的敵人受到最大生命 percent 的固定傷害（Boss 最多 bossMax），耳鳴 ring 秒
 *   ---- V0.62（快樂玫瑰這一類；伺服器邏輯在 server/rose.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   supple  被動「柔體」：免疫遠程普攻（傷害種類 'bullet'：槍、咒言、卷軸這種射出去的普攻）的傷害和附加效果；技能、爆炸、範圍效果、近戰照常。name、en、desc、color
 *   thrill  被動「難以忍受的快感」：技能命中附上「快感」——time 留幾秒（再疊就重新計時）、max 最多幾層、heal 每次施放命中回復生命上限的幾成（一次施放只回一次）、
 *           need 滿幾層才能引爆、lock 引爆後同一人幾秒內不再累積；「狂喜與戒斷」：confuse 混亂幾秒、extra 超過 need 每多一層加幾秒、taken 混亂時受傷倍率、
 *           bossMult Boss 身上的時間剩幾成。武器的 thrill = 普攻命中幾成機率附上一層
 *   ult kind: 'climax' 引爆（按 R）：radius 內所有滿 need 層的敵人受到 damage 傷害和「狂喜與戒斷」，清空層數。引爆本身不疊層、不回血；沒有人可以引爆就不進冷卻
 *   技能 kind: 'thrust' 直刺（range、width 多寬、damage、root 定身幾秒、stacks 附幾層、stacksMore 對方已經有快感時附幾層）：只打路徑上第一個人，牆擋得住；
 *           'giggle' 笑聲（radius、damage、slow / slowTime、stacks；speed / speedTime 自己的移速）：穿牆；
 *           'pop' 指定一名滿 need 層的敵人（range 最遠、pick 準心要多近），蓄力 charge 秒後直接擊殺（保命被動照常生效；Boss 改成一次的傷害上限）。
 *             chargeMoveMult 蓄力時的移速、leash 目標跑出多遠中斷、failCooldown 中斷後的冷卻
 *   ---- V0.63（林德蠕龍這一類；伺服器邏輯在 server/lindworm.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   wyrm    長長的身體：segs 頭後面拖幾節、gap 一節多長（px）、r 身體的受擊半徑（頭是 stats.hitR）、squeeze 被擋住的敵人持續往外擠幾秒就能翻過去、
 *           over 翻過去之後幾秒內不會再被擋、edge 有半空的地圖：離邊緣幾 px 以內就滑下去（別人要到邊緣外面才掉）。name、en、desc、color
 *   dragonkin 被動「類龍種」：免疫所有負面狀態（shared/status.js 的 BAD，層數類的照樣疊得上去）；擊退、擊飛、拉扯、抓取照樣有效；taken 受到的所有傷害減少幾成
 *           （固定傷害也算，直接處決不算）。name、en、desc、color
 *   dragonscale 「龍鱗」：max 特殊護甲幾點（比面具以外的護甲都先扣）、taken 龍鱗還在時減傷一共幾成、slow 龍鱗還在時移速再慢「基礎移速」的幾成、
 *           regen 連續幾秒沒受傷就全部長回來、wave 長回來的時候一節一節立起來、每一節隔幾秒（只影響畫面）。name、en、desc、color
 *   ---- V0.64（獵犬這一類；伺服器邏輯在 server/hound.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   stats.body 的 car: true  受擊的形狀是沿著「車身方向」的長條（中線前後各 half、半徑 r），不是直立的
 *   vehicle 車輛的駕駛（移動的算法在 shared/map.js 的 stepCar，伺服器和瀏覽器共用）：len / wid 車身長寬（畫面、擠開人、車尾的門在哪裡）、
 *           accelTime 靜止到全速幾秒、brake 煞車（px/s²）、coast 放開油門每秒慢多少、reverse 倒車的最高速度（px/s）、turn / turnFast 原地／全速時每秒轉幾度、
 *           grip / gripFast 慢／快的時候側滑每秒消掉多少（越小越滑）、crash / crashSpeed 撞牆損失超過幾成速度、而且撞掉的速度超過多少（px/s）就整個歸零（旁邊有路可以繞的不算）、scrape 踩著油門擦牆時速度上限降多少、keep / slideK 繞過小障礙物時往前的速度留幾成、往旁邊滑多快（車速的幾倍）、slide / assist 被小障礙物或門框擋住時，左右 assist px 內有路就用 slide 的速度靠過去、sight 視野是別人的幾倍；
 *           boost（空白鍵）= { speed 最高速度, time 幾秒, cooldown, accel 加速是平常的幾倍 }。不能衝刺、不會被擊退
 *   frontArmor 被動「正面裝甲」：車頭方向 arc 度內打過來的傷害 ×(1 − taken)；看車身、不看砲塔。V0.64.6 起沒有角色用（獵犬拿掉了），機制留著
 *   positronic 被動「正子腦」：免疫恐懼、魅惑、混亂、流血、中毒（清單在 server/hound.js 的 IMMUNE）
 *   技能 kind: 'smokeshot' 往準心射一顆煙霧彈（charges 顆、gap 兩顆最少隔幾秒、range / minRange、flight 飛幾秒、radius / duration 煙幕、reveal 多近就看得穿）：
 *             全部射完才開始冷卻，冷卻完一次補滿。自己人看得穿；
 *           'ramp' 車尾的斜坡門（openTime 開關各幾秒、seats 幾個位子、openSpeed 門開著的最高速度、door 車尾多近算走進來；下車的人 armor 護甲、haste 移速、hasteTime 幾秒、
 *             hasteLock 同一個人幾秒一次；eject 車毀時乘客各受多少傷害）；沒有隊友的模式改成自動維修（repairTime 停車幾秒、repairHeal 回多少、repairCooldown）；
 *           'designate' 標定準心指著的敵人（range、pick 準心要多近、duration；lockMult 飛彈鎖定他的時間乘多少）
 *   ---- V0.66（月面騎士這一類；伺服器邏輯在 server/lunar.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   luster  資源「光澤」：max 上限（進場、重生都是滿的）、regen 沒舉盾時每秒回多少、murky 歸零後「混濁」幾秒、back 混濁結束回到多少。
 *           混濁期間盾不能吸收法術、moonstone 和 calmfield 兩個被動失效。武器的 luster = 真的砍到一個人回多少
 *   moonstone 被動「月長石」：免疫恐懼（逃跑）、魅惑、混亂、驚惶，不消耗光澤；快感、蝴蝶這種層數照樣疊、引爆照樣受傷，附帶的混亂和特殊效果無效
 *   calmfield 被動「精神穩定場」：radius 內的隊友受到的恐懼、魅惑、混亂、驚惶時間 × cut（多個不疊加）；敵方小型召喚物每秒受 summon 傷害（tick 每幾秒算一次）
 *   技能 kind: 'decon' 前方 arc 度、range 內的敵人（牆擋得住）致盲 blind 秒、沉默 mute 秒（沿用震懾）、恐慌 panic 秒（沿用聖誕魔人的驚惶：移速 −panicSlow、每次受傷 +panicTaken、每次造成 −panicDealt），沒有傷害；正在蓄力、吟唱、引導、持續施放的法術中斷。cost 耗多少光澤；
 *           'escalate' 躍向準心（range 最遠、leapTime 騰空幾秒、騰空中打不到），落地後鎖定 lock 內最近的敵人打六下：h1 ~ h6 每一下在落地後第幾秒（build() 整理成 hits）、
 *             damage 前五下、lastDamage 最後一下、stagger 每一下的硬直、knockback 最後一下踹多遠、holdDist 貼著對方多遠、reach 對方離開多遠就中斷；
 *             落點沒有敵人只當位移，冷卻改成 emptyCooldown；
 *   ---- V0.67（禁軍這一類；伺服器邏輯在 server/imperial.js）----
 *   warplate 被動「禁軍重甲」：cap 每一次受到的傷害最多多少（真實傷害、直接擊殺不算）、pull 舉盾時把幾 px 內的敵方投射物拉過來擋
 *   技能 kind: 'bastion' 消除負面狀態、duration 秒內盾自動舉著（arc 度、不減速）、左鍵改成盾擊（bash*）；準心 pick px 內有隊友（range 內）就衝到他面前 front px（dashTime 秒）；
 *           'onrush' 按住蓄力 charge 秒、放開衝 range px（rushTime 秒）：reach 內前方 arc 度掃到的人 damage、knockback、stun，撞牆再 wallDamage、wallStun；掃中時停頓 hang 秒；到底砸地 blast*；
 *           'rage' duration 秒：移速固定 speed（px/秒）、受到的傷害 × taken（壓到 cap 之後）、每次攻擊 +damageAdd、攻速 × attackSpeed、擊退和暈眩 × force、武器有 sunder 的普攻再附加 hitStun 秒暈眩
 *   ---- V0.68.1（禁軍的第二套）---- seethe 被動「熱血沸騰」、reversal 被動「逆鱗」
 *           'javelin' 按住蓄力 charge 秒、放開把武器擲到準心（range 最遠；飛行和飛回沿用毀滅之戟的那一套）：穿透路上每個人，damage（剛出手）→ farDamage（飛滿 range）；落地 blast*；stay 秒後飛回，returnDamage；
 *           'lean' 往準心撞 range px（speed 多快、windup 踏地幾秒）：reach 內前方 arc 度碰到的人 damage、knockback，撞牆再 wallDamage、暈 wallStun 秒；碰到人就停；
 *           'dragonroar' 站定 windup 秒，朝前方 arc 度、range px 吼：掀到半空 lift 秒（不能動、不能出手），落地 damage
 *           'transfix' 按住瞄準（沒有時間限制）、放開擲出長槍：range、width 多寬、damage 真實傷害、speed 飛多快；穿過所有牆，貫穿路徑上所有敵人。
 *             draw 抽槍展開要幾秒（這之前放開會等展開完才擲出）、viewZoom、holdMoveMult、cancelCooldown 右鍵取消、breakCooldown 被暈眩、沉默、抓住打斷、hum 同一個人幾秒聽到一次低鳴
 *   ---- V0.71（傷害控制這一類；伺服器邏輯在 server/minilove.js）----
 *   doctrine 被動「老大哥的意志」：免疫燃燒、爆炸、硬直，以及暈眩、定身、緩速、魅惑、恐懼、混亂、沉默、束縛。擊退、抓取、拉扯照常
 *   triage   被動「傷害控制」：ranged 受到的遠程攻擊（射出去的普攻、技能射出去的東西）傷害減少幾成、stamina 體力消耗減少幾成
 *   技能 kind: 'rectify' 準心 pick px 內、離自己 range px 內（中間沒有牆）的一名敵人：瞬間移動到他身邊 gap px，暈眩 stun 秒，沒有傷害；
 *           'purge' 抓住 range px 內（arc 度）的一名敵人 duration 秒、盾擋不住，分 hits 下一共 damage（一般傷害），期間自己無敵
 *   aux kind: 'medkit' 準心 pick px 內、離自己 range px 內的一名隊友：施放 cast 秒（移速 × castMoveMult，超過 leash px、被擊退、被抓住就中斷，冷卻改成 breakCooldown），
 *           立刻回復 heal、接下來 time 秒每秒回復 regen
 *   ---- V0.36（神父這一類；伺服器邏輯在 server/priest.js，機制、事件、快照格式寫在那個檔案開頭）----
 *   unshaken 固有能力「不受動搖」：免疫負面效果與強制效果（直接傷害照常）。name、en、desc、color；flash 同一個人最快幾秒顯示一次「無效」
 *   close   被動：自己的每一次命中附加釘——nailTime 一根釘持續幾秒（再命中重新計時）、need 滿幾根觸發 Close、time 關閉一項功能幾秒；nailName 釘的名字
 *   duty    被動「依保存之規律所示」（V0.36 第二批）：第一次受到致命傷害時——reach 攻擊與技能的範圍 × 多少、shield 特殊護盾幾點（不會回復）；buffName、shieldName
 *   diesirae 被動「震怒之日」：第一次受到致命傷害時生命鎖在 1、進入第二階段——silence 全場安靜幾秒、slayAs 第二階段受到處決和即死算幾點傷害、
 *           pillar 巨錘第三段多的光柱 { delay, damage, nails }、music 播哪一首
 *   admin   擁有者專屬被動（V0.36.2）：{ book 管理員參考書, console 控制台 }，各有 name、en、desc、color、key（按鍵的 code）、keyName。
 *           有這個欄位的角色才能下管理員指令（還要這條連線通過管理員代碼）；npc、Boss、衍生的角色一律沒有
 *   silent  true = 移動沒有腳步聲（畫面在 public/js/game.js 的 footsteps）；無視障礙物沿用 V0.9.1 的 phase
 *   技能 kind: 'judgment' 審判（range 最遠指到哪裡、radius、warn 預兆幾秒、nails 幾根、gap 每根間隔、damage、add 每根附加幾根釘）；
 *           'torment' 受刑吧（range、pick、hold 固定幾秒、first 多久後敲第一下、damage 每根、closedAs 正被 Close 的人算幾根）；
 *           'erase' Shift+Delete（range、pick、time 幾秒跑滿、leash 超過多遠中斷、breakDamage 自己受多少傷中斷、bossDamage 對 Boss 的傷害、failCooldown 中斷後的冷卻）
 *   ---- V0.19（環繞世界之蛇這一類；伺服器邏輯在 server/serpent.js）----
 *   scales  被動「巨獸之軀」：護甲換成鱗片——裝備給的護甲和撿到的護甲片都 × mult，沒有背心時也有 base；delay 秒沒受傷之後每秒長回 regen。
 *           吸收的比例照裝備（沒穿背心照 config.js 的 ARMOR_ABSORB）。name、en、desc、color、armorName（護甲改叫什麼）
 *   omen    被動「名曰耶夢加得」：只有說明文字（巨尾的落點由準心決定，數字在武器的 tail）。name、en、desc、color
 *   技能 kind: 'mimic'  學舌：在準心的位置發出假的腳步聲和槍聲（和真的一模一樣），偽裝中也能用、不會露餡
 *           range 最遠多遠、steps 腳步聲持續幾秒、stepSpeed 假裝的人走多快、shots 幾聲槍響、gap 腳步停下之後隔多久開槍、lure 電腦對手多近會被引過去
 *   技能 kind: 'shed'   撕皮：丟掉身上的皮（穿著、收著都算；沒有皮放不出來），周圍的敵人恐懼、自己回復生命
 *           radius、fear 恐懼幾秒（不能操作、往反方向逃）、fleeSpeed 逃跑的速度（自己基礎速度的幾成）、heal、recover
 *
 *   test    true = 測試用角色：預設不會出現在角色選單，也不能帶進場。要開啟：
 *           伺服器設環境變數 PA_TEST_CHARS（見 README）；單機模式在網址加 &test。
 *   retired true = 已經退役：選不到、也帶不進場，只留著讓清單的編號不變（V0.7 的「預設角色」）。
 *   npc     true = 電腦控制的敵人（V0.9 喪屍模式的喪屍）：選不到、帶不進場、不出現在角色選單和圖鑑的角色列表，
 *           只由伺服器在喪屍模式放進場（server/zombies.js）。生命、移速、攻擊照這一筆的 stats、weapons、skills，
 *           每一波的成長倍率在 shared/modes.js 的 zombie.horde。
 *
 * 所有判定（冷卻、命中、傷害、回復）都在伺服器；瀏覽器只照這份資料畫外觀、圖示和特效。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CHARACTERS = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 預設數值：和 shared/config.js 的 MAX_HP、BASE_SPEED、STAMINA_* 相同（V0.3 以前每個人都是這組）
  var BASE_STATS = { hp: 100, speed: 80, stamina: 100, staminaRegen: 24, staminaDrain: 36, hitR: 6 };      // hitR（V0.9.4）= shared/config.js 的 HIT_R
  var BASE_LOOK = { head: null, skin: null, hair: null, boots: null, pack: null, accent: null, build: 1, coat: null, longCoat: null, hoses: null, sheath: null, cape: null, lining: null, size: 1, plate: null, robe: null, float: null, rags: null, reach: null, souls: null, tall: null, shirt: null, vest: null, vestTrim: null, pants: null, cig: null, pockets: null, trim: null, knight: null, glow: null, flame: null };      // flame（V0.16）：槍身上火焰的顏色
  var HEADS = ['hair', 'cap', 'helmet', 'hood', 'mask', 'slick', 'antler', 'crown', 'rot', 'veil', 'beak', 'wolf', 'regal', 'headless', 'succubus', 'marksman', 'skinwalker', 'serpent', 'yulefiend', 'miko', 'fortuna', 'priest', 'phantom', 'goliath', 'maestro', 'paragon', 'banshee', 'rose', 'lindworm', 'hound', 'lunar', 'imperial', 'ruyi', 'coif'];      // 'headless'（V0.11 杜拉罕）：沒有頭，頸部的斷口冒著火（48×48 的圖，public/js/rider.js）；'succubus'（V0.12 魅魔，public/js/lilim.js）；'marksman'（V0.16 魔彈射手，public/js/marksman.js）
  // 每一種技能的欄位與預設值
  // V0.9.5：'crusade'（衝鋒連錘）和 'sever'（它的強化版）欄位一樣；pin* / leap* / slam* 填 0 就沒有那一段
  var CRUSADE_DEF = {
    pinWarn: 0, pinRange: 0, pinArc: 0, pinDamage: 0, pinTime: 0,
    windup: 0.3, distance: 190, speed: 300, strikeEvery: 0.16, strikeRange: 40, strikeArc: 130, strikeDamage: 28, strikeKnockback: 70, strikeStun: 0.1,
    leapWait: 0, leapTime: 0, leapDist: 0, slamRadius: 0, slamFull: 0, slamDamage: 0, slamDamageMin: 0, slamKnockback: 0, slamStun: 0,
    oathGain: 0, recover: 0.3
  };
  var KINDS = {
    dash: { speed: 440, distance: 110, damage: 0, hitRadius: 11, knockback: 260, stun: 0.2, pierce: false, recover: 0.15, again: 0, againWindow: 2.5, shadow: false, mounted: false, force: false, guardBreak: 0, quad: false, topple: false },
    heal: { amount: 30, over: 0 },
    buff: { duration: 4, moveMult: 1, damageTaken: 1, damageDealt: 1 },
    blast: { radius: 44, damage: 30, knockback: 260, stun: 0.3 },
    collapse: { radius: 56, range: 200, hpFrac: 1, delay: 0.45, pull: 260, viewZoom: 1.5, holdMoveMult: 0.6, maxHold: 8, cancelCooldown: 0.5, recover: 0.2, pure: true, walls: false },
    bloodnight: { cost: 80, duration: 5, radius: 90, dps: 40, tick: 0.25, moveMult: 1, damageTaken: 1, pure: true, walls: true },
    hurl: {
      charge: 1, chargeMoveMult: 0.5, cancelCooldown: 2, recover: 0.25, range: 240, minRange: 60, speed: 420, hitRadius: 14, damage: 120, knockback: 160,
      blastRadius: 46, blastDamage: 60, blastStun: 1, blastKnockback: 220, frostTime: 4, frostRadius: 46, frostSlow: 0.4,
      stay: 3, returnSpeed: 520, returnDamage: 60
    },
    empower: { duration: 5, damageAdd: 8, rangeAdd: 8, arcAdd: 20, bleedDps: 8, bleedTime: 3, bleedTick: 0.5, feastBonus: 0 },
    transfuse: { costFrac: 0.3, minCost: 5, heal: 8, healPer: 1.2 },
    frenzy: { duration: 4, fireRate: 2, feastMult: 2, after: 1 },
    diffuse: {
      speed: 260, range: 200, hitRadius: 6, radius: 44, damage: 22, knockback: 0, bleedDps: 6, bleedTime: 3, bleedTick: 0.5,
      mistTime: 3, mistRadius: 44, mistDps: 8, mistTick: 0.5, mistSlow: 0.3, walls: true, recover: 0.15
    },
    gnaw: { level: 0, range: 22, arc: 120, duration: 1.2, bites: 3, hpFrac: 0.8, damageAdd: 0, heal: 0.3, pure: true, whiffCooldown: 2, holdDist: 12, pull: 0, nearAim: false },
    onslaught: {
      duration: 6, moveMult: 1.15, bashDamage: 30, bashKnockback: 320, bashStun: 0, bashRange: 22, bashArc: 110,
      bashCooldown: 0.55, bashWindup: 0.06, bashActive: 0.08, bashLunge: 10
    },
    // V0.8（巫妖）
    firewave: { range: 150, arc: 70, speed: 280, damage: 26, burnTime: 4, burnDps: 12, burnTick: 0.5, walls: true, recover: 0.2 },
    whisper: { radius: 120, spread: 0.5, damage: 10, duration: 4, slow: 0.35, sight: 80, walls: false },
    gravearms: { range: 220, radius: 68, delay: 0.5, hands: 10, interval: 0.25, handRadius: 20, warn: 0.4, damage: 22, stun: 0.25, seek: 0.6 },
    vortex: { range: 200, radius: 72, delay: 0.3, duration: 3.5, pull: 55, dps: 16, tick: 0.5, walls: true },
    dread: { radius: 150, damage: 8, duration: 4, taken: 1.3, walls: false },
    tether: { range: 200, radius: 90, max: 5, duration: 6, share: 0.5, damage: 10 },
    // V0.9.1（食腐者之王）
    rite: { charge: 3, chargeMoveMult: 0.4, cancelCooldown: 3, recover: 0.3, range: 260, radius: 90, duration: 10, first: 2, every: 1, max: 12, life: 15 },
    blight: { range: 240, radius: 85, duration: 5, tick: 0.5, damage: 10, stacks: 1, walls: false, recover: 0.25 },
    doom: { range: 300, radius: 110, delay: 5, cut: 0.25, minDelay: 1.2, execute: 0.5, damage: 0.4, pure: true, recover: 0.3 },
    // V0.9.2（狼之時刻）
    intimidate: { radius: 120, duration: 3, walls: false, recover: 0.2 },
    assault: { range: 220, pick: 70, walls: true, behind: 12, hits: 5, first: 0.18, interval: 0.17, damage: 16, finishDamage: 36, knockback: 420, recover: 0.2 },
    // V0.9.4（血宴君王）
    feed: { range: 180, speed: 520, leapTime: 0.6, holdDist: 13, duration: 1.5, bites: 5, damage: 110, harvest: 5, whiffCooldown: 3 },
    cocoon: { range: 240, width: 12, holdDist: 13, duration: 4, whiffCooldown: 4, recover: 0.3, damage: 0 },
    torrent: { charge: 3, chargeMoveMult: 0.35, cancelCooldown: 4, recover: 0.3, duration: 5, range: 300, width: 44, dps: 70, tick: 0.2, push: 150, turn: 50, moveMult: 0.35 },
    lash: { charge: 3, chargeMoveMult: 0.4, cancelCooldown: 4, recover: 0.3, duration: 5, radius: 110, whips: 2, interval: 0.3, damage: 20, stun: 0, moveMult: 0.6, taken: 0.5, grand: false },
    pikes: { charge: 3, chargeMoveMult: 0.4, cancelCooldown: 4, recover: 0.3, duration: 4, count: 12, interval: 0.5, spin: 15, damage: 28, speed: 360, range: 240, knockback: 60, moveMult: 0.6, taken: 0.5 },
    // V0.9.5（品牌經理；伺服器邏輯在 server/brandmgr.js）
    verdict: { range: 260, radius: 42, cast: 0.35, warn: 0.5, nails: 10, interval: 0.09, damage: 9, stun: 0, walls: false, recover: 0.1 },
    impale: {
      range: 240, pick: 70, walls: true, warn: 0.45, track: true, nailRadius: 16, nailDamage: 30, pin: 1.8,
      leapTime: 0.6, landDist: 14, slamRadius: 62, slamFull: 22, slamDamage: 90, slamDamageMin: 45, slamKnockback: 380, slamStun: 0.5, recover: 0.4
    },
    crusade: CRUSADE_DEF, sever: CRUSADE_DEF,
    // V0.10.1（品牌經理的第二套技能組）
    // V0.11（杜拉罕；伺服器邏輯在 server/dullahan.js）
    behead: { range: 40, arc: 110, hits: 5, first: 0.07, interval: 0.1, finishDelay: 0.14, damage: 10, finishDamage: 20, knockback: 25, finishKnockback: 300, step: 3, recover: 0.22 },
    revelation: { cast: 0.35, radius: 130, speed: 560, damage: 20, slow: 0.9, slowTime: 3, mark: true, walls: true, recover: 0.3 },
    vow: { cast: 0.4, cost: 10, duration: 8, taken: 0.6, heal: 8, recover: 0.1 },
    proclaim: {
      cast: 0.6, radius: 150, duration: 8, slow: 0.35, stacks: 3, nailEvery: 0.45, nailWarn: 0.45, nailRadius: 15, nailDamage: 14, nailMax: 6, nailExtra: 3,
      burstDamage: 70, markDamage: 60, burstWarn: 1, recover: 0.25
    },
    // V0.12（魅魔；伺服器邏輯在 server/succubus.js）
    kiss: { speed: 340, range: 220, hitRadius: 7, damage: 25, charm: 1.2, leech: 0.2, walls: true, recover: 0.15 },
    abyss: { range: 200, radius: 60, delay: 0.35, duration: 4, dps: 10, tick: 0.5, slow: 0.4, pull: 26, stay: 2, charm: 1, recover: 0.2 },
    haze: { charge: 1, chargeMoveMult: 0.6, cancelCooldown: 3, recover: 0.15, radius: 100, duration: 6, every: 1, stacks: 3, charm: 2, drain: 40, heal: 0.5 },
    pride: { range: 180, pick: 60, walls: true, damage: 15, mark: 5, bonus: 0.2, recover: 0.2 },
    wrath: { range: 90, markRange: 180, radius: 50, damage: 40, lowHp: 0.5, knockback: 300, stun: 0.5, leapTime: 0.4, landDist: 12, recover: 0.3 },
    envy: { range: 120, pick: 60, walls: true, damage: 20, duration: 6, weaken: 0.2, boost: 0.2, mute: 3, stealBonus: 0.1, stealMax: 2, recover: 0.2 },
    // V0.16（魔彈射手；伺服器邏輯在 server/marksman.js）
    seeker: { cast: 0.8, pick: 120, speed: 210, turn: 260, life: 5, hitRadius: 7, damage: 40, knockback: 40, through: 0.35, cancelCooldown: 2, recover: 0.1 },
    downpour: { radius: 110, circles: 8, delay: 2.5, duration: 2, tick: 0.2, damage: 240, curve: 2, knockback: 0, recover: 0.3 },
    seventh: { cast: 0.6, speed: 4200, hitRadius: 10, damage: 150, knockback: 140, trailTime: 2, trailWidth: 9, cancelCooldown: 3, recover: 0.3 },
    // V0.17（皮行者；伺服器邏輯在 server/skinwalker.js）
    mimic: { range: 260, steps: 1.6, stepSpeed: 80, shots: 3, gap: 0.25, lure: 380 },
    shed: { radius: 90, fear: 1.5, fleeSpeed: 0.9, heal: 30, recover: 0.25 },
    // V0.21（聖誕魔人；伺服器邏輯在 server/yulefiend.js）
    chimney: { max: 3, hp: 60, recover: 0.15 },
    maw: { max: 2, arm: 1, radius: 28, duration: 2, bites: 4, damage: 60, hp: 40, spit: 150, recover: 0.15 },
    yulenight: { duration: 8, sight: 110, speed: 0.2, clawEvery: 2, clawFirst: 0.6, clawRadius: 60, clawDamage: 25, clawPull: 40, clawStop: 12, recover: 0.3 },
    // V0.27（巫女；伺服器邏輯在 server/miko.js）。ans* = 「神明回應」的時候改成這個數字
    kagura: { duration: 3, moveMult: 0.7, ansHeal: 30, recover: 0.1 },
    kekkai: { range: 200, talismans: 8, fly: 0.6, radius: 95, duration: 4, ansDuration: 6, hp: 120, damage: 12, every: 0.5, bounce: 230, smash: 40, recover: 0.2 },
    harae: { charge: 1, chargeMoveMult: 0.5, cancelCooldown: 3, radius: 130, ansRadius: 180, damage: 40, per: 10, damageMax: 90, big: 100, recover: 0.25 },
    homura: { windup: 0.2, range: 110, arc: 100, damage: 35, knockback: 90, burnTime: 4, ansBurnTime: 6, burnDps: 10, burnTick: 0.5, recover: 0.2 },
    muga: { duration: 5, ansDuration: 7, every: 0.5, damage: 25, rangeAdd: 16, moveMult: 1.15, scarTime: 1, scarDamage: 6, scarEvery: 0.5, scarWidth: 5, scarLength: 58, recover: 0.15 },
    // V0.43（魅影；伺服器邏輯在 server/phantom.js）
    unbind: { duration: 6, haste: 0.3, move: 0.2, step: 14, seek: 40, recover: 0 },
    orbit: { range: 160, pick: 48, duration: 1.2, hits: 11, damage: 6, radius: 30, bleed: 15, bleedTime: 3, taken: 0.5, ringTime: 4, ringSlow: 0.4, ringSlowTime: 1, ringMove: 0.2, ringMoveTime: 0.5, ringWidth: 7, recover: 0.05 },
    furioso: { range: 140, pick: 48, speed: 640, hitRadius: 15, missCooldown: 8, duration: 3, damage: 14, finish: 45, knockback: 460, stun: 0.4, taken: 0.5, leash: 220, recover: 0.15 },
    // V0.45（歌利亞；伺服器邏輯在 server/goliath.js）
    sortie: { range: 40, ask: 3, denyCooldown: 1, lift: 0.4, liftMoveMult: 0.5, throwRange: 240, throwMin: 50, speed: 520, radius: 60, damage: 40, stun: 0.8, boost: 0.25, boostTime: 3 },
    champion: { duration: 8, speed: 80, swing: 1, windup: 0.35 },
    // V0.47（樂團指揮；伺服器邏輯在 server/maestro.js）
    adagio: { duration: 45, refund: 0.25, slow: 0.2, lag: 0 },      // V0.48：照順序演奏，沒有冷卻；V0.48.2 效果改過
    moderato: { duration: 60, window: 0.12, crit: 0.5, move: 0.15, haste: 0.15, leech: 0.05, steady: true, jam: false, ping: 2 },      // 拍點照錄音：shared/beats.js
    presto: { duration: 40, frenzy: true, delay: 0, drag: 0, low: 0.3 },
    // V0.51（女妖；伺服器邏輯在 server/banshee.js）
    condole: { range: 220, radius: 60, delay: 0.25, damage: 30, stacks: 2, graveTime: 10, graveDamage: 20, graveStacks: 1, recover: 0.15 },
    lament: { range: 130, arc: 90, damage: 20, stacks: 2, slow: 0.3, slowTime: 2, low: 0.4, lowStacks: 3, noHeal: 4, recover: 0.15 },
    keening: { charge: 1, chargeMoveMult: 0.5, cancelCooldown: 3, radius: 140, damage: 40, perDeath: 12, perLife: 0.4, recover: 0.2 },
    // V0.62（快樂玫瑰；伺服器邏輯在 server/rose.js）
    thrust: { range: 130, width: 6, damage: 30, root: 0.6, stacks: 1, stacksMore: 2, recover: 0.25 },
    giggle: { radius: 110, damage: 15, slow: 0.4, slowTime: 2, stacks: 1, speed: 0.3, speedTime: 2, recover: 0.15 },
    pop: { range: 200, pick: 40, charge: 1.5, chargeMoveMult: 0.5, leash: 260, failCooldown: 10, recover: 0.2 },
    // V0.64（獵犬；伺服器邏輯在 server/hound.js）
    smokeshot: { charges: 6, gap: 0.3, range: 250, minRange: 30, radius: 55, duration: 6, flight: 0.45, reveal: 20 },
    ramp: { openTime: 0.5, seats: 2, openSpeed: 60, armor: 20, haste: 0.2, hasteTime: 3, hasteLock: 12, eject: 30, door: 12, repairTime: 3, repairHeal: 20, repairCooldown: 20 },
    designate: { range: 520, pick: 60, duration: 8, lockMult: 0.5 },
    // V0.66（月面騎士；伺服器邏輯在 server/lunar.js）
    decon: { cost: 25, range: 210, arc: 120, blind: 3, mute: 3, panic: 3, panicSlow: 0.1, panicTaken: 5, panicDealt: 5, recover: 0.3 },
    escalate: { range: 170, leapTime: 0.4, lock: 60, h1: 0.1, h2: 0.32, h3: 0.52, h4: 0.7, h5: 0.85, h6: 1.1, damage: 10, lastDamage: 20, stagger: 0.24, knockback: 320, holdDist: 18, reach: 84, emptyCooldown: 7, recover: 0.15 },
    transfix: { range: 900, width: 7, damage: 150, speed: 1500, draw: 0.4, viewZoom: 2, holdMoveMult: 0.4, cancelCooldown: 1, breakCooldown: 5, hum: 1.5, recover: 0.35 },
    // V0.67（禁軍；伺服器邏輯在 server/imperial.js）
    bastion: { duration: 5, arc: 240, moveMult: 1, range: 200, pick: 40, dashTime: 0.25, front: 22, bashDamage: 25, bashRange: 30, bashArc: 180, bashCooldown: 0.6, bashWindup: 0.1, bashActive: 0.1, bashKnockback: 340, bashStun: 0.2, bashLunge: 6, recover: 0.1 },
    onrush: { charge: 1.5, chargeMoveMult: 0.5, cancelCooldown: 1, breakCooldown: 5, range: 240, rushTime: 0.9, reach: 42, arc: 220, damage: 60, knockback: 620, stun: 1.2, wallDamage: 25, wallStun: 0.8, hang: 0.07, blastRadius: 50, blastDamage: 25, blastKnockback: 160, recover: 0.5 },
    // V0.68（如意；伺服器邏輯在 server/ruyi.js）
    pearl: { armor: 50, taken: 0.85, reflect: 0.1, reflectDamage: 0.5, recover: 0.25 },
    rend: { need: 0.4, respawn: 20, duration: 20, recover: 0.1 },
    // V0.71（傷害控制；伺服器邏輯在 server/minilove.js）
    rectify: { range: 120, pick: 44, stun: 1.5, gap: 16, recover: 0.2 },
    purge: { range: 30, arc: 360, duration: 1.5, hits: 12, damage: 120, holdDist: 15, whiffCooldown: 2, recover: 0.15 },
    rage: { duration: 7, speed: 104, taken: 0.7, damageAdd: 6, attackSpeed: 1.3, force: 1.5, hitStun: 0.3, recover: 0.25 },
    // V0.68.1（禁軍的第二套）
    javelin: { charge: 1, chargeMoveMult: 0.5, cancelCooldown: 2, range: 450, minRange: 60, speed: 640, hitRadius: 9, damage: 70, farDamage: 140, knockback: 140, blastRadius: 50, blastDamage: 40, blastStun: 0.8, blastKnockback: 180, frostTime: 0, frostRadius: 0, frostSlow: 0, stay: 3, returnSpeed: 560, returnDamage: 40, viewZoom: 1.7, recover: 0.3 },
    lean: { range: 70, windup: 0.07, speed: 520, reach: 20, arc: 150, damage: 50, knockback: 600, wallDamage: 25, wallStun: 1, recover: 0.35 },
    dragonroar: { windup: 0.5, range: 200, arc: 150, lift: 1.2, damage: 30, recover: 0.4 },
    // V0.53（女妖的第二組；範圍已經是十層淚水的數字，不再乘 wide）
    resound: { radius: 180, confuse: 2, stun: 0.8 },
    rewrite: { absent: 3, radius: 200, boonTime: 5, boonMin: 2, boonMax: 3, move: 0.2, haste: 0.2, dealt: 0.15, taken: 0.2, regen: 5 },
    stillsong: { charge: 0.6, chargeMoveMult: 0.5, cancelCooldown: 3, radius: 200, percent: 0.3, bossMax: 120, ring: 3, recover: 0.2 },
    // V0.33（福爾圖娜；伺服器邏輯在 server/fortuna.js）
    guide: { range: 280, pick: 44, duration: 8, bonus: 0.2, recover: 0.15 },
    utter: { range: 240, pick: 44, duration: 2, taken: 1.3, sealMax: 20, bossDelay: 3, recover: 0.15 },
    amend: { recover: 0.35 },
    // V0.36（神父；伺服器邏輯在 server/priest.js）
    judgment: { range: 300, radius: 80, warn: 1, nails: 3, gap: 0.25, damage: 45, add: 1, recover: 0.2 },
    torment: { range: 250, pick: 48, hold: 1.5, first: 0.35, damage: 60, closedAs: 3, recover: 0.2 },
    erase: { range: 220, pick: 48, time: 3, leash: 300, breakDamage: 120, bossDamage: 300, failCooldown: 20, recover: 0.2 },
    sanzen: { radius: 120, warn: 0.8, charge: 3, pause: 1, silence: 0.5, slash1: 30, slash2: 30, slash3: 60, ansSlash3: 80, kneel: 0.8, heavySlow: 0.5, recover: 0.5, invuln: 0 }
  };
  var KIND_NAMES = {
    dash: '衝刺', heal: '回復', buff: '強化', blast: '範圍', collapse: '坍縮', bloodnight: '血河', hurl: '投擲', empower: '武器強化', transfuse: '換血', frenzy: '狂暴', gnaw: '啃食', onslaught: '進擊',
    firewave: '火浪', whisper: '黑影', gravearms: '召喚', vortex: '漩渦', dread: '恐懼', tether: '靈線', blink: '瞬移',
    diffuse: '血霧', opening: '處決',
    rite: '召喚', blight: '風暴', doom: '即死',
    intimidate: '震懾', assault: '突襲',
    feed: '吸血', cocoon: '處刑', torrent: '血流', lash: '血鞭', pikes: '血槍',
    verdict: '釘雨', impale: '釘刺', crusade: '衝鋒', sever: '處決',
    revelation: '衝擊波', vow: '立誓', proclaim: '神域',
    behead: '連斬', mount: '騎乘',
    kiss: '飛吻', abyss: '深淵', haze: '香霧', pride: '烙印', wrath: '砸地', envy: '奪取',
    seeker: '追蹤', downpour: '掃射', seventh: '貫穿',
    mimic: '學舌', shed: '撕皮', guise: '偽裝',
    chimney: '煙囪', maw: '陷阱', yulenight: '黑夜', flue: '瞬移',
    kagura: '神樂', kekkai: '結界', harae: '淨化', homura: '火斬', muga: '無我', sanzen: '奧義',
    guide: '命運目標', utter: '封住技能', amend: '重置冷卻', covenant: '結盟',
    judgment: '落釘', torment: '處刑', erase: '刪除',
    unbind: '解放', orbit: '環繞', furioso: '九連擊',
    sortie: '擲出隊友', champion: '勇士',
    adagio: '慢板', moderato: '中板', presto: '急板', podium: '指揮台', dacapo: '時光倒回',
    condole: '黑蝶', lament: '白蝶', keening: '哭聲',
    resound: '迴響', rewrite: '改寫', stillsong: '噪音',
    thrust: '直刺', giggle: '笑聲', pop: '處決', climax: '引爆',
    smokeshot: '煙霧', ramp: '後門', designate: '標定',
    decon: '強光', escalate: '連擊', transfix: '擲槍',
    bastion: '死守', onrush: '重衝', rage: '暴怒', javelin: '擲鐧', lean: '靠打', dragonroar: '龍吼',
    pearl: '寶珠', rend: '寸斷',
    rectify: '電擊', purge: '處決', medkit: '醫療'
  };
  var KIND_COLORS = {
    dash: '#9fe8ff', heal: '#8fffb0', buff: '#f2c037', blast: '#ff8a3c', collapse: '#8c1220', bloodnight: '#c8102e', hurl: '#9fd8ff', empower: '#ff2a3c', transfuse: '#ff6b7a', frenzy: '#ff1f3d', gnaw: '#c8102e', onslaught: '#9fd8ff',
    firewave: '#5dffc4', whisper: '#7a4fd0', gravearms: '#5dffc4', vortex: '#5dffc4', dread: '#b48cff', tether: '#b8ffe6', blink: '#b48cff',
    diffuse: '#c8102e', opening: '#ff2a3c',
    rite: '#aebfae', blight: '#869e8b', doom: '#d8d2bd',
    intimidate: '#b48cff', assault: '#8a5cc8',
    feed: '#ff6b7a', cocoon: '#c8102e', torrent: '#e5484d', lash: '#ff2a3c', pikes: '#ffd0d6',
    verdict: '#ffd84a', impale: '#ffd84a', crusade: '#ffd84a', sever: '#fff2a8',
    revelation: '#ffd84a', vow: '#f2c037', proclaim: '#fff2a8',
    behead: '#9fd8ff', mount: '#5fb4ff',
    kiss: '#ff6fb5', abyss: '#c85cff', haze: '#ff8fc8', pride: '#c9a23a', wrath: '#e0182d', envy: '#1f6b4a',
    seeker: '#5f8dff', downpour: '#e8c86a', seventh: '#9fb8ff',
    mimic: '#c9b38a', shed: '#c8433a', guise: '#e3c4a4',
    chimney: '#b5482f', maw: '#c0202c', yulenight: '#1f4a38', flue: '#8d8a94',
    kagura: '#f3d68a', kekkai: '#f6efe2', harae: '#ffe9b0', homura: '#ff4a2a', muga: '#ffffff', sanzen: '#d8152b',
    guide: '#f0c24a', utter: '#e9e6df', amend: '#ffe7a0', covenant: '#f0c24a',
    judgment: '#e8c66a', torment: '#fff3c4', erase: '#f4f1e6',
    unbind: '#d8203c', orbit: '#a3142c', furioso: '#eef0f7',
    sortie: '#d8a860', champion: '#d23a22',
    adagio: '#7fa6e8', moderato: '#c9d3e6', presto: '#f2f5fb', podium: '#c9d3e6', dacapo: '#9fb8f0',
    condole: '#8a2036', lament: '#bfe4ff', keening: '#cfd6ea',
    resound: '#7fd4ea', rewrite: '#e6d9ff', stillsong: '#eef2f8',
    thrust: '#6fbf5a', giggle: '#f2b632', pop: '#e5484d', climax: '#ff8fb0',
    smokeshot: '#c9d3e6', ramp: '#5cff7a', designate: '#5cff7a',
    decon: '#f4f8ff', escalate: '#9aa3b5', transfix: '#bcd8ff',
    bastion: '#c9d0dc', onrush: '#8b93a6', rage: '#ff5a3c', javelin: '#c9d0dc', lean: '#8b93a6', dragonroar: '#ff5a3c',
    pearl: '#dcebff', rend: '#9cc4f4',
    rectify: '#6fd0ff', purge: '#c8312b', medkit: '#f2f1ec'
  };
  // 附屬技能（aux，按 V）的種類與預設值；被動「古老巫術」「陰影」的預設值
  // flue（V0.21）：鑽到自己放的煙囪（目的地由瀏覽器的選單送來，見 server/yulefiend.js 的 pickFlue）
  var AUX_KINDS = { blink: { range: 260, minRange: 0, recover: 0.2 }, flue: { travel: 0.4, radius: 60, recover: 0.15 },
    podium: { rise: 5, hp: 500, baseHp: 100, hitR: 14, stun: 1.5, broken: 30, minPlay: 15, hold: 0.5, solo: 0.5 },      // V0.47
    medkit: { range: 80, pick: 40, cast: 0.5, castMoveMult: 0.5, heal: 30, regen: 3, time: 10, leash: 110, breakCooldown: 3 } };      // V0.71
  // 終結技（ult，按 R；V0.8.1）的種類與預設值
  var ULT_KINDS = {
    opening: {
      range: 150, pick: 70, holdDist: 14, slashes: 3, interval: 0.3, slashDamage: 10,
      finishAt: 1.3, finishDamage: 20, finishMissing: 0.35, knockback: 260, buffTime: 6, dealt: 1.2, taken: 0.7, moveMult: 1.15
    },
    dacapo: { cast: 1.5, back: 8, revive: 0.3 },     // V0.47
    climax: { radius: 200, damage: 30 }               // V0.62
  };
  var CURSE_DEF = { max: 3, time: 8, damage: 12, cdCut: 0.06, cdCutMax: 0.45 };
  var SHADE_DEF = { delay: 0.5, power: 0.4, hp: 30, reform: 15, follow: 16 };
  var SET_SHIFT = 6, SHADE_BIT = 128;       // 快照的角色狀態（第 9 欄）：第 6 位 = 現在是第幾套技能組、第 7 位 = 陰影還在（有 sets / shade 的角色才看）
  var NEEDS_FEAST = { bloodnight: true, transfuse: true, frenzy: true };
  var CHARGE_KINDS = { hurl: true, rite: true, haze: true };     // 這幾種是「按一下開始蓄力、時間到自動完成」，蓄力的狀態只有一份（伺服器的 p.hw），一個角色最多一個
  // V0.9.4：這幾種也是「按一下開始蓄力、時間到自動完成」，但同一個角色可以有好幾個（蓄的是哪一個看事件和快照送的 uid，不靠 windSkill 猜）
  var WIND_KINDS = { torrent: true, lash: true, pikes: true };
  // 被動「滿斟」「不墜王座」「血稅」「暴君的脈搏」「血之冊封」（V0.9.4）的預設值
  var OVERFLOW_DEF = { max: 150, bleedDps: 10, bleedTime: 4, bleedTick: 0.5 };
  var UNDYING_DEF = { at: 0.3, time: 3, radius: 130, dps: 40, tick: 0.25, cooldown: 40 };
  var HARVEST_DEF = { per: 0.03, max: 20, kill: 5, stainEvery: 30, stainLife: 12, stainMax: 24, reach: 30 };
  var FURY_DEF = { dealt: 1.3, speed: 0.05, max: 5, time: 3 };
  var INVEST_DEF = { radius: 220, time: 1.6 };
  // 快照的角色狀態（第 9 欄）裡，有這幾種被動的角色多用的位元：第 0 位 = 身上有溢血護盾、第 8 位 = 不墜王座的狀態中、
  // 第 9 ~ 11 位 = 暴君的脈搏幾層、第 12 ~ 16 位 = 血稅幾層（第 6 位照舊是第幾套技能組）
  var OV_BIT = 1, UD_BIT = 256, FURY_SHIFT = 9, FURY_MASK = 7, HARVEST_SHIFT = 12, HARVEST_MASK = 31;
  // V0.50：「越戰越勇」幾層——第 9 ~ 11 位（和暴君的脈搏同一格，兩個被動不會在同一個角色身上）
  var WAR_DEF = { max: 5, time: 15, faster: 0.1, damage: 15, horde: 5 }, WAR_SHIFT = 9, WAR_MASK = 7;
  // 被釘住（血之冊封的處決演出）：第 19 位。這一個不分角色——被釘住的可以是任何角色（有「血之歡喜」的角色那一欄是增益減益的位元，只用到第 0~7 位，所以也放得下）。
  // 原本想放在狀態旗標（FL），但 32 位元的旗標已經用完了（最後一個是 V0.9.2 的 FL.MUTE）
  // V0.51（女妖）：淚水幾層（0 ~ 10）放在第 9 ~ 12 位（有 tears 的角色才看；和脈搏、越戰越勇同一塊，不會同時出現在一個角色上）
  var TEAR_SHIFT = 9, TEAR_MASK = 15;
  // V0.53：「你們會活著」的六種正面效果（代號就是 me.bx、vhy 事件的位元順序）；三種現實的名字，伺服器、畫面、夢魘共用
  var BOONS = [{ id: 'move', name: '移速' }, { id: 'haste', name: '攻速' }, { id: 'dealt', name: '傷害' }, { id: 'taken', name: '減傷' }, { id: 'regen', name: '回復' }, { id: 'clear', name: '清除負面' }];
  var TRUTHS = ['從未唱過', '我不在此處', '你們會活著'];
  // V0.64：vehicle 的預設值（每一項的意思寫在最上面的說明和 shared/map.js 的 stepCar）
  var VEHICLE_DEF = { len: 52, wid: 26, accelTime: 3, brake: 170, coast: 45, reverse: 50, turn: 150, turnFast: 80, grip: 8, gripFast: 1.6, crash: 0.8, crashSpeed: 30, slide: 90, assist: 24, slideK: 0.75, keep: 0.6, scrape: 0.6, sight: 1.3 };
  var THRILL_DEF = { time: 8, max: 5, need: 3, heal: 0.05, lock: 8, confuse: 10, extra: 3, taken: 1.3, bossMult: 0.3 };      // V0.62：被動「難以忍受的快感」
  var MOTHS_DEF = { time: 6, need: 4, confuse: 2, taken: 1.3, stun: 0.6, lock: 5, grief: 0.1, griefTime: 2, damage: 45, spread: 70, spreadDamage: 15, spreadStacks: 2, chain: 0.12 };
  var TEARS_DEF = { max: 10, bursts: 2, lose: 0.5, horde: 10 }, ILLS_DEF = { slow: 0.25, sight: 100, bleed: 12, lag: 0.15, heal: 0.5 };
  var TEAR_FX = { range: 0, slow: 0, slowTime: 0, wide: 0, ill: 0, shotIll: 0, shotIlls: 0, splash: 0, splashDamage: 0, haste: 0, endless: 0 };
  var ENDLESS_DEF = { cooldown: 35, duration: 5, every: 1, damage: 25, stacks: 1, moveMult: 0.5 };
  var PIN_BIT = 524288;
  var WITHER_DEF = { max: 5, time: 4, dealt: 0.08, slow: 0.06 };                 // V0.9.1：被動「枯朽法術」
  var RECLAIM_DEF = { radius: 110, heal: 60, life: 8, interval: 0.3 };           // V0.9.1：被動「血肉回收」    // 這幾種技能用到被動「血之歡喜」的層數或減益，要搭配 passive 的 'bloodfeast'
  var PIERCE_DEF = { armor: true, shield: true, noStun: false, burnDamage: 0, burnTime: 4, burnTick: 0.5 };                 // V0.9.2：被動「狼之時刻」這一類（無視防禦）
  var RALLY_DEF = { uses: 1, heal: 0.1, invuln: 1 };                             // V0.9.2：被動「熱身完畢」這一類（致命傷害時不會死）
  // V0.9.5：被動「保存的使命」這一類（domain）、「黑之誓約」這一類（oath）的預設值；兩個被動和「被釘住」在快照的角色狀態（第 9 欄）裡用的位元：
  //   第 20 位 = 被釘子釘住（任何角色都可能被釘住，所以放在其他角色用不到的高位）、第 21~22 位 = domain 幾層、第 23~26 位 = oath 現在追擊幾次
  var DOMAIN_DEF = { start: 1, kill: 1, max: 3, damage: 0.2, attackSpeed: 0.2, move: 0.2, hp: 0.2, range: 0.2 };
  var OATH_DEF = { start: 25, max: 100, per: 10, damage: 10, delay: 0.3, interval: 0.07, leash: 420 };
  var NAIL_BIT = 1 << 20, DOMAIN_SHIFT = 21, DOMAIN_MAX = 3, OATH_SHIFT = 23, OATH_MAX = 15;
  // V0.10.1：被動「約定之錘」這一類（relic）、「保存神域的宣告」這一類（laststand）的預設值；快照的角色狀態（第 9 欄）多用的位元：
  //   第 17 位 = 身上有「釘的標記」（任何角色都可能被標記）、第 18 位 =「誓約」生效中、第 27~28 位 = relic 現在第幾階
  var RELIC_DEF = { every: 10, per: 5, max: 30, step: 10 }, RELIC_TIER = { slamWidth: 1, slamRange: 1, slamDamage: 1, mark: false, always: false };
  var LASTSTAND_DEF = { at: 3, drop: 1, uses: 1 };
  var MARK_BIT = 1 << 17, VOW_BIT = 1 << 18, RELIC_SHIFT = 27, RELIC_MAX = 3;
  // V0.11：騎乘（角色資料的 mount，按 X）的預設值；快照的角色狀態（第 9 欄）多用的位元：第 29 位 = 騎在馬上、第 30 位 = 被破防（暫時不能舉盾；任何角色都可能）
  var MOUNT_DEF = { duration: 5, moveMult: 1.6, ramDamage: 10, ramRadius: 12, ramEvery: 1.5, guardBreak: 1.5, ramKnockback: 150, recoil: 0.35 };
  var MOUNT_BIT = 1 << 29, BREAK_BIT = 1 << 30;
  /*
   * V0.12（魅魔這一類）：
   *   CHARM_DEF    共通狀態「魅惑」：speed 被魅惑的人走向對方的速度（自己基礎速度的幾成）、stop 走到離對方多近就停、immune 結束後幾秒內不會再被魅惑
   *   CRAVING_TIER 被動 craving（貪求）每一階可以有的效果與預設值
   *   ABJECT_DEF   被動 abject（自我卑賤化）
   *   LURE         快照的 sx 清單裡每個人的狀態位元（旗標和角色狀態那一欄都用完了，所以另外開一份）
   */
  var CHARM_DEF = { speed: 0.6, stop: 16, immune: 3 };
  var CRAVING_TIER = { hpAdd: 0, attackSpeed: 1, moveAdd: 0, cooldown: 1, range: 1, damage: 1, abject: 1 };
  var CRAVING_MAX = 3;
  var ABJECT_DEF = { chance: 0.25, time: 3, damage: 15, tick: 0.5, slow: 0.25, lock: 4 };
  var LURE = { CHARM: 1, ABJECT: 2, BOW: 4, ENVIED: 8, DESIRE_SHIFT: 4, DESIRE_MASK: 3, STAGE_SHIFT: 6, STAGE_MASK: 3, NOBLE: 256, ENVY: 512, HAZE: 1024, HEXFIRE: 2048, TOPPLE: 4096, FLEE: 8192,
    PANIC: 16384, EMBER: 32768, TANGLE: 65536, SLED: 131072, TOY: 262144, EMPTY: 524288,
    BOUND: 1 << 20, KNEEL: 1 << 21, SCORCH: 1 << 22, TORII: 1 << 23, HUH: 1 << 24, SCAR: 1 << 25, UNBIND: 1 << 26, VEX: 1 << 27, CHAMP: 1 << 28 };      // V0.21：驚惶、煤炭燒著、被彩燈纏住、坐著雪橇、拿著玩具劍、空盒子的減速（任何角色）
  // V0.27（巫女）：BOUND 被赤紅絲線束縛、KNEEL 被重力壓得跪倒、SCORCH 被荒魂的火燒著（任何角色）；TORII 供奉滿了（身後的鳥居）
  // V0.43（魅影）：SCAR 面具碎了（苦痛的傷痕）、UNBIND 斬斷思維中；VEX 被鞭子、凝固的血緩速（任何角色）
  // V0.45（歌利亞）：CHAMP 勇士歌利亞作用中
  // HEXFIRE（V0.16）：身上燒著魔彈的藍黑色火焰（任何角色）
  // HUH（V0.32）：恍神，停下來轉圈、頭上冒「？」（只有最弱的那一級電腦會，server/maggot.js）
  // V0.16：被動「契約漏洞」這一類（pact）的預設值
  var PACT_DEF = { shots: 6, turn: 0.3, turnSpeed: 560 };
  // V0.17：穿上皮（guise，按 X）的預設值
  var GUISE_DEF = { duration: 20, don: 0.5, donMoveMult: 0.5 };
  // V0.19：被動「巨獸之軀」這一類（scales）的預設值
  var SCALES_DEF = { mult: 3, base: 0, delay: 5, regen: 15 };
  // V0.27：被動 offering（侍神者）、sense（森羅）、hell（地獄變相）的預設值
  var OFFERING_DEF = { max: 10 };
  var SENSE_DEF = { range: 160, keep: 14, summon: 1.3 };
  // V0.33（福爾圖娜）：被動 ties（連結）、foresee（預見）、按右鍵的 covenant（盟約）的預設值
  var TIES_DEF = {
    max: 2, duration: 12, reach: 300, crit: 0.25, heal: 2,
    saveHp: 1, saveInvuln: 0.5, saveLock: 60,      // 金線：致命傷時留下幾點生命、無敵幾秒、同一個人幾秒一次
    move: 0.1, haste: 0.15                         // 銀線：移速、技能冷卻加快
  };
  var FORESEE_DEF = { heal: 40, armor: 30, time: 8, move: 0.25, dealt: 0.15 };
  // V0.43（魅影）：被動 grace（加護）、空白鍵的 slide（滑步）的預設值
  var GRACE_DEF = { crit: 0.03, stamina: 0.05, range: 0.03, haste: 0.03, damage: 1, lose: 0.5 };
  var SLIDE_DEF = { distance: 50, speed: 420, cost: 20, gap: 0.4 };
  var COVENANT_DEF = { duration: 15, range: 260, speed: 560, cutAfter: 3, warn: 3, lock: 40, miss: 4 };
  // 預見的代號（快照、事件用，只能往後加）：下一條線、下一個擊殺獎勵、道破封住哪一格（0 ~ 2 = Q / E / C）
  var FATE = { GOLD: 1, SILVER: 2, HEAL: 1, ARMOR: 2, MOVE: 3, DEALT: 4, LINES: 2, BOONS: 4 };
  // 四種獎勵的名字和說明（c = 福爾圖娜；短的給 HUD，長的給提示和說明）
  var FATE_NAMES = ['', '回復生命', '護甲', '移動速度', '傷害'];
  function fateNote(c, n) { var o = (c && c.foresee) || {}; return n === 1 ? '回復 ' + o.heal + ' 生命' : n === 2 ? '護甲 +' + o.armor : n === 3 ? o.time + ' 秒移速 +' + Math.round(o.move * 100) + '%' : n === 4 ? o.time + ' 秒傷害 +' + Math.round(o.dealt * 100) + '%' : ''; }
  var HELL_DEF = { set: 1, burnDamage: 9, burnTime: 3, burnTick: 0.5 };
  // V0.21：被動 terror、gifts 的預設值。GIFTS 的順序就是代號（快照、事件用：第幾個 + 1），只能往後加
  var TERROR_DEF = { radius: 90, slow: 0.1, taken: 5, dealt: 5, linger: 1, hear: 380 };
  var GIFT_DEF = { max: 4, open: 0.6, openMoveMult: 0.5, badChance: 0.5, reach: 13, life: 60 };
  var GIFTS = [
    { id: 'cocoa', name: '熱可可', note: '回復 {heal} 生命', bad: false, color: '#c98a5a', def: { heal: 40 } },
    { id: 'sled', name: '新雪橇', note: '移速 +{speed%}%，{time} 秒', bad: false, color: '#8fd8ff', def: { speed: 0.4, time: 6 } },
    { id: 'sweater', name: '毛衣', note: '護甲 +{armor}', bad: false, color: '#5fae7a', def: { armor: 40 } },
    { id: 'sword', name: '玩具劍', note: '下一擊傷害 ×{mult}', bad: false, color: '#ffd24a', def: { mult: 2 } },
    { id: 'coal', name: '煤炭', note: '{damage} 傷害並燃燒', bad: true, color: '#ff8a3c', def: { damage: 25, burn: 12, burnTime: 3, burnTick: 0.5 } },
    { id: 'lights', name: '彩燈', note: '定身 {root} 秒', bad: true, color: '#6fe08a', def: { root: 1 } },
    { id: 'empty', name: '空盒子', note: '移速 −{slow%}%，{time} 秒', bad: true, color: '#9a93a0', def: { slow: 0.2, time: 4 } },
    { id: 'prank', name: '整人玩具', note: '爆炸，周圍的人各受 {damage} 傷害', bad: true, color: '#ff4a5a', def: { damage: 40, radius: 60, knockback: 220 } }
  ];
  // 一種禮物的說明（數字照角色資料）；c 是有 gifts 的角色
  function giftNote(c, g) {
    var o = c && c.gifts ? c.gifts[g.bad ? 'bad' : 'good'][g.id] : g.def;
    return g.note.replace(/\{(\w+)(%?)\}/g, function (m, k, pct) { return pct ? Math.round(o[k] * 100) : o[k]; });
  }
  var KIND_HOLD = { collapse: true };      // 這幾種是「按住瞄準、放開施放」
  var DEATHS = {
    fog: { radius: 52, duration: 5, dps: 40, tick: 0.25 },
    realm: { radius: 260, duration: 12, tick: 0.5, grow: 0.8, fade: 1.2, linger: 2, taken: 1.3, burn: 10, bleed: 10, flee: 0.9, ruin: 20, slow: 0.8, wither: 5, witherDealt: 0.08, witherSlow: 0.06 }      // V0.65
  };
  var DEATH_COLORS = { fog: '#0c0b12', realm: '#8c1220' };
  // V0.65（利刃這一類）：被動 nonlinear、paradigm、converge 的數字與預設值
  var BLADE_DEFS = {
    nonlinear: { range: 260, charges: 2, regen: 3, echo: 0.3, sure: 0.5 },
    paradigm: { need: 4, time: 5, radius: 40, hpFrac: 0.25, hole: 20, holeTime: 2 },
    converge: { radius: 120, drain: 0.08, heal: 0.3, tick: 0.25 }
  };
  // 被動：每一種的數字欄位與預設值；增益、減益每一項可以寫的效果與「沒有這個效果」時的值
  var PASSIVES = { bloodfeast: { per: 10, max: 100, starve: 7, stepDown: 0, decay: 2, killHeal: 0, lethal: true } };
  var PASSIVE_COLORS = { bloodfeast: '#c8102e' };
  var EFFECTS = { armorMult: 1, hpMult: 1, hpAdd: 0, moveAdd: 0, damageAdd: 0, meleeRange: 0, attackSpeed: 1, regen: 0, drain: 0, leech: 0, noArmor: false, guard: 0, guardGain: 0, absorbMult: 1 };
  var TIER_MAX = 4;          // 增益、減益各最多幾項（狀態用位元送給瀏覽器：增益佔第 0~3 位，減益佔第 4~7 位）
  // 被動「無止境的飢餓」（hunger，V0.7.2）每一級可以寫的效果與「沒有這個效果」時的值；等級最多 7 級（快照的角色狀態第 3~5 位）
  var HUNGER_EFFECTS = { hpAdd: 0, heal: 0, size: 0, range: 0, damageAdd: 0, moveAdd: 0, attackSpeed: 0, regen: 0, calmRegen: 0, taken: 0, hurlDamage: 0, hurlRange: 0, hurlBlastDamage: 0, hurlBlastRange: 0, hurlZoom: 0, hurlFinal: 0, hurlRadius: 0, hurlRuin: 0 };
  var HUNGER_MIN = { hpAdd: -100000, moveAdd: -0.9, attackSpeed: -0.9 }, HUNGER_CAP = { heal: 10, size: 10, taken: 0.9, hurlZoom: 3 };      // 可以是負的那幾種、有上限的那幾種
  var HUNGER_MAX = 7, HUNGER_SHIFT = 3;

  // ================================================================== 角色清單：新增角色就在這裡加一筆
  var CHARACTERS = [
    /*
     * 基礎體格（V0.4 ~ V0.6 的「預設角色」，V0.7 退役）：沒有武器、沒有技能。選不到也帶不進場，
     * 只留在清單第一個（清單的編號不能變），給伺服器的測試相容房（PA_TEST_HOOKS 才有）當作自由軍火玩家的體格。
     * 舊配置裡選這個角色的，會照原本的武器自動換成一個正式角色（規則在 shared/weapons.js 的 LOADOUT.legacyChar）。
     */
    {
      id: 'default', name: '基礎體格', en: 'Base', retired: true,
      desc: '已退役的「預設角色」：沒有武器和技能，只在測試用的相容房出現。',
      stats: { hp: 100, speed: 80, stamina: 100, staminaRegen: 24, staminaDrain: 36 },
      look: {}           // 全部照玩家編號自動決定
    },
    /*
     * 利刃（測試用角色，test: true）：只給製作者自己測試，數值沒有考慮平衡。
     * 預設不會出現在角色選單；怎麼開啟見上面的 test 說明。所有數字都在這一筆和 shared/weapons.js 的「利刃」長刀。
     */
    {
      id: 'blade', name: '利刃', en: 'Blade', test: true,
      desc: '測試用角色。全身黑色長風衣、防毒面具，頭上和背後接著軟管。只用專屬長刀「利刃」。他站著的地方，周圍的人會慢慢變得和他一樣；他倒下的地方，會打開一個國度。',
      stats: { hp: 200, speed: 104 },                    // 生命 200；移速 = 預設 80 × 1.3
      weapons: ['blade'],                                // 專屬武器（數值在 shared/weapons.js）
      look: {
        head: 'mask', tall: true, coat: '#34333f', longCoat: true, hoses: true, sheath: '#a01426',
        skin: '#1c1b23', hair: '#16151c', boots: '#0e0d13', pack: '#4a4d5a', accent: '#17161d', build: 1.08
      },
      skills: [{
        kind: 'collapse', name: '坍縮恐懼', en: 'Collapsing Dread', color: '#8c1220',
        desc: '按住 Q：視野擴大，準心出現一個圓圈。放開後那裡的空間向內塌陷，圈內的敵人受到等於自己生命上限 100% 的傷害。按住時按右鍵取消。',
        cooldown: 6,            // 冷卻秒數（從放出去開始算）
        radius: 56,             // 坍縮範圍的半徑
        range: 200,             // 圓心最遠離自己多遠
        hpFrac: 1,              // 傷害 = 對方生命上限 × 1（100%）
        delay: 0.45,            // 放開後 0.45 秒才結算（空間塌陷的動畫）
        pull: 260,              // 往圓心拉的力道
        viewZoom: 1.5, holdMoveMult: 0.6, maxHold: 8, cancelCooldown: 0.5, recover: 0.2,
        pure: true,             // 固定傷害：不受護甲、盾牌、模式倍率影響
        walls: false,           // 穿牆
        icon: ['..R..oo..R..', '.R.oooooo.R.', '..ookkkkoo..', '.ookkRRkkoo.', '.okkRooRkko.', 'ookRooooRkoo', 'ookRooooRkoo', '.okkRooRkko.', '.ookkRRkkoo.', '..ookkkkoo..', '.R.oooooo.R.', '..R..oo..R..']
      }],
      // 被動「國度」（V0.65，取代原本死亡留下的黑霧）：使用者指定半徑 260、0.8 秒擴散、12 秒、離開後 2 秒、每一種效果的數字；
      // 凋零直接疊滿、恐懼的速度、消退花 1.2 秒是製作端定的
      death: {
        kind: 'realm', name: '國度', en: 'The Realm', color: '#8c1220',
        desc: '死亡時身體裂開，湧出大量黑色物質，0.8 秒內擴散到半徑 260 px，漫過牆壁，持續 12 秒。裡面的敵人同時混亂、凋零、燃燒、流血、恐懼（往中心跑）、破滅（護甲和護盾崩解）、腐敗（治療變成傷害）、移速 −80%，離開後再持續 2 秒。中心豎著他的長刀，刀倒下，國度才從邊緣往內消退。他復活之後國度照樣有效，自己走進去不受影響。',
        radius: 260, grow: 0.8, duration: 12, fade: 1.2, linger: 2,
        taken: 1.3, burn: 10, bleed: 10, tick: 0.5, flee: 0.9, ruin: 20, slow: 0.8, wither: 5, witherDealt: 0.08, witherSlow: 0.06
      },
      nonlinear: {
        name: '非線性移動', en: 'Nonlinear Motion', color: '#8c1220',
        desc: '空白鍵：直接出現在準心的位置，最遠 260 px，無視牆壁。沒有路徑、沒有殘影。最多存 2 次，每 3 秒回復 1 次。原地的那一個 0.3 秒後才消失，這段時間兩個都是真的：都能揮刀、都會受傷，共用同一條生命。出現後 0.5 秒內的第一刀必定暴擊。',
        range: 260, charges: 2, regen: 3, echo: 0.3, sure: 0.5
      },
      paradigm: {
        name: '坍縮範式', en: 'Collapse Paradigm', color: '#8c1220',
        desc: '長刀每命中一次，就有一行算式寫在對方身上，5 秒內沒再命中就消失，所有人都看得到寫了幾行。寫滿 4 行即成立：以對方為中心坍縮，半徑 40 px 內的敵人被拉向中心，受到自己生命上限 25% 的固定傷害，原地留下 2 秒的空洞，飛進去的子彈會消失。',
        need: 4, time: 5, radius: 40, hpFrac: 0.25, hole: 20, holeTime: 2
      },
      converge: {
        name: '趨同性消耗', en: 'Convergent Drain', color: '#8c1220',
        desc: '120 px 內的敵人，生命比例會逐漸向他靠攏：比他高的人每秒流失生命上限的 8%，直到和他相同。流失的生命有 30% 回復給他。不會直接殺死人；他滿血時沒有作用。',
        radius: 120, drain: 0.08, heal: 0.3, tick: 0.25
      }
    },
    /*
     * 吸血鬼（V0.5，正式角色）：靠造成傷害累積「血宴」，層數越高越強；太久沒打到人就會越來越虛弱。
     * 所有數字都在這一筆和 shared/weapons.js 的「利爪」「夜宴」：被動的門檻與效果在 passive，
     * 跟著武器變的 Q、E 技能在 weaponSkills（V0.7.1），C 鍵「永恆血夜」在 skills（拿哪把武器都能用；V0.7 在 Q、更早是 V）。
     */
    {
      id: 'vampire', name: '吸血鬼', en: 'Vampire',
      desc: '蒼白的皮膚、黑色後梳短髮，披著暗紅內襯的黑色高領披風。帶著近戰的「利爪」和遠程的「夜宴」（按 1、2 切換），技能跟著手上的武器變。打到人就累積「血宴」，層數越高越強；太久沒見血會越來越虛弱。血宴到 90 層「杯中滿溢」：多一條硬血甲冑、解鎖第三把武器「硬血長矛」（按 3）和 R「開幕」，保留到死亡。',
      stats: { hp: 100, speed: 80 },                     // 生命 100、移速正常
      // 專屬武器（V0.7.1）：1 利爪（近戰，V0.5.4 加入）、2 夜宴（遠程，普攻發射血流，不耗彈藥）；
      // 3 硬血長矛（V0.8.1，近戰）要被動的「杯中滿溢」生效才能用（見下面 passive 的 weapon）。數值在 shared/weapons.js
      weapons: ['claws', 'nightfeast', 'lance'],
      // 跟著手上武器變的技能（V0.7.1）：拿利爪時 Q 猩紅之爪、E 體液循環；拿夜宴時 Q 飢餓狂暴、E 血液擴散（V0.8.1）；硬血長矛沒有自己的技能。
      // C 是下面 skills 的永恆血夜，R 是 ult 的開幕（V0.8.1）
      weaponSkills: {
        claws: [
          {
            kind: 'empower', name: '猩紅之爪', en: 'Scarlet Claws', color: '#ff2a3c',
            desc: '5 秒內爪子變成猩紅色：普攻傷害 +8、攻擊距離 +8 px，每打中一下讓對手流血（3 秒共 24 傷害，再打中重新計時），並多得 2 層血宴。',
            cooldown: 14,           // 冷卻秒數（從發動開始算）
            duration: 5,            // 持續秒數
            damageAdd: 8,           // 利爪每一下 +8（15 → 23；V0.8.1 以前是 22 → 30；和血宴的「所有傷害 +2」疊加）
            rangeAdd: 8,            // 攻擊距離 +8 px（18 → 26；和優雅的晚宴的 +6 疊加）
            arcAdd: 20,             // 揮擊角度 +20°（100° → 120°）
            bleedDps: 8,            // 流血：每秒 8（固定傷害，一樣會累積血宴）
            bleedTime: 3,           // 流血 3 秒（再打中就重新計時，不疊加）
            bleedTick: 0.5,         // 每 0.5 秒扣一次（每次 4）
            feastBonus: 2,          // 每打中一下多得 2 層血宴（另外照造成的傷害算的層數照拿）
            icon: ['.........w..', '......w..rw.', '...w..rw.rR.', '...rw.rR.rR.', '..rR.rR.rR..', '..rR.rR.rR..', '.rR.rR.rR...', '.rR.rR.rR...', '.rR.rR.R....', '.R..R..r....', '.......R....', '..r.........']
          },
          {
            kind: 'transfuse', name: '體液循環', en: 'Circulation', color: '#ff6b7a',
            desc: '消耗目前三成的血宴（至少要有 5 層），每消耗 1 層回復 1.2 生命、另外再回復 8。同時重置「沒造成傷害」的計時：減益立刻清除，掉階和飢餓都重新計時。',
            cooldown: 12,           // 冷卻秒數
            costFrac: 0.3,          // 消耗目前層數的三成（無條件進位）
            minCost: 5,             // 至少消耗 5 層：不到 5 層不能用
            heal: 8,                // 基本回復量
            healPer: 1.2,           // 每消耗 1 層多回復 1.2（100 層時消耗 30 層、回復 44；15 層時消耗 5 層、回復 14）
            icon: ['...RRRRRR...', '..R......R..', '.R.rr..rr.RR', 'R.rrrrrrrr.R', 'R.rwrrrrrr.R', 'R.rrrrrrrr.R', 'R..rrrrrr..R', 'RR..rrrr..R.', '.R...rr...R.', '..R......R..', '...RRRRRR...', '............']
          }
        ],
        nightfeast: [
          {
            kind: 'frenzy', name: '飢餓狂暴', en: 'Hunger Frenzy', color: '#ff1f3d',
            desc: '4 秒內血流的射速加倍、獲得的血宴加倍。結束後立刻進入「血渴」（就算還有增益也一樣；再打中人會清除）。',
            cooldown: 16,           // 冷卻秒數（從發動開始算）
            duration: 4,            // 持續秒數
            fireRate: 2,            // 射速 ×2（夜宴 0.12 秒一發 → 0.06 秒一發）
            feastMult: 2,           // 期間獲得的血宴 ×2（打到人、猩紅之爪的額外層數都算）
            after: 1,               // 結束時立刻進入第 1 項減益「血渴」
            icon: ['............', '.oooooooooo.', 'oRRRRRRRRRRo', 'oRwRRRRRRwRo', 'oRwwRRRRwwRo', 'okwwkkkkwwko', 'okkwkkkkwkko', 'okkkkkkkkkko', 'oRkkwkkwkkRo', 'oRRRwRRwRRRo', '.oRRRRRRRRo.', '..oo.r..oo..']
          },
          {
            kind: 'diffuse', name: '血液擴散', en: 'Blood Diffusion', color: '#c8102e',
            desc: '朝準心射出一團濃血，撞到敵人、牆或飛到最遠時炸開成一圈血霧：範圍內的敵人受到 22 傷害並流血（3 秒共 18）。血霧殘留 3 秒，站在裡面的敵人每秒失去 8 生命、移速 −30%。造成的傷害照樣累積血宴。',
            cooldown: 12,           // 冷卻秒數（從射出去開始算）
            speed: 260,             // 血團飛行速度 px/秒（比血流慢，看得到）
            range: 200,             // 最遠飛 200 px（夜宴的射程 210）；不看準心距離，一直飛到撞到東西或飛滿
            hitRadius: 6,           // 血團的大小：離敵人這麼近就炸開
            radius: 44,             // 炸開的半徑
            damage: 22,             // 炸開時範圍內每人受到的傷害
            knockback: 0,
            bleedDps: 6,            // 炸到的人流血：每秒 6、3 秒（和猩紅之爪的流血同一套：固定傷害、再中只重新計時）
            bleedTime: 3,
            bleedTick: 0.5,
            mistTime: 3,            // 血霧殘留 3 秒
            mistRadius: 44,         // 血霧的半徑（和炸開一樣大）
            mistDps: 8,             // 站在血霧裡每秒失去 8 生命
            mistTick: 0.5,          // 每 0.5 秒結算一次（每次 4）
            mistSlow: 0.3,          // 血霧裡的敵人移速 −30%（自己不受影響）
            walls: true,            // 牆擋得住炸開和血霧
            recover: 0.15,          // 射出去後的硬直
            icon: ['..R.....R...', '.R..RRR...R.', '...RrrrR....', 'R.RrrwwrR..R', '..RrwwrrrR..', '.RrrrrrrrrR.', '..RrrrrrrR..', 'R..RrrrrR..R', '....RRRR....', '.R........R.', '...R....R...', '............']
          }
        ]
      },
      // 被動「紅翼蝠王」（V0.5.4）：有血宴時按空白鍵化成蝙蝠朝準心飛一小段，無視障礙、飛的時候不會被攻擊到
      flight: {
        name: '紅翼蝠王', en: 'Crimson Bat King', color: '#c8102e',
        desc: '擁有血宴時，按空白鍵化成紅翼蝙蝠朝準心飛一小段：無視牆與掩體，飛行途中不會被任何攻擊打到。',
        need: 1,                // 至少要有 1 層血宴才能飛
        cost: 0,                // 每飛一次消耗幾層（0 = 不消耗，只看有沒有血宴）
        cooldown: 5,            // 冷卻秒數（從起飛開始算）
        range: 80,              // 最遠飛 80 px（5 格）
        minRange: 24,           // 準心貼在身上時至少也飛這麼遠
        speed: 320,             // 飛行速度 px/秒（飛滿 80 px 是 0.25 秒）
        recover: 0.08           // 落地後的硬直
      },
      look: {
        head: 'slick', tall: true, skin: '#f0ecf2', hair: '#1c1a24', coat: '#34313e', cape: true, lining: '#8e1322',
        boots: '#0f0e14', pack: '#34313e', accent: '#8e1322', build: 0.96
      },
      passive: {
        kind: 'bloodfeast', name: '血之歡喜', en: 'Sanguine Delight', stack: '血宴', color: '#c8102e',
        desc: '每造成 7 點傷害獲得 1 層「血宴」（上限 100 層），層數到門檻就獲得增益；90 層的「杯中滿溢」到過一次就保留到死亡。有增益時，每 10 秒沒造成傷害就掉回上一階段；增益掉光之後，每 14 秒沒造成傷害多一項減益，這時血宴每秒流失 2 層。再次造成傷害時重新計時、清除所有減益。擊殺敵人會回復少量生命。死亡後血宴歸零。',
        killHeal: 15,           // 每擊殺一名敵人回復 15 生命（V0.5.2；不會超過當下的生命上限）
        per: 7,                 // 每造成 7 點傷害得 1 層（V0.74.1 以前 10）
        max: 100,               // 層數上限
        stepDown: 10,           // 有增益時：10 秒沒造成傷害就掉回上一階段（層數降到最高那一項增益的門檻 − 1），然後重新計時（V0.5.3；V0.8.1 7 → 10）
        starve: 14,             // 增益掉光之後：14 秒沒造成傷害 → 第 1 項減益；28 秒 → 第 2 項；42 秒 → 第 3 項（V0.5.1：原本是 7 秒；V0.8.1 11 → 14）
        decay: 2,               // 有減益時每秒流失 2 層
        lethal: true,           // 減益的持續扣血可以把自己扣到死（false = 最少剩 1）
        buffs: [
          { at: 15, name: '硬血術', en: 'Hardened Blood', desc: '護甲 +30%', armorMult: 1.3 },
          { at: 35, name: '飽腹感', en: 'Satiety', desc: '最大生命 +15%，移速 +5%，所有攻擊傷害 +2', hpMult: 1.15, moveAdd: 0.05, damageAdd: 2 },
          { at: 60, name: '優雅的晚宴', en: 'Elegant Supper', desc: '近戰攻擊範圍增加，生命自動恢復，攻擊速度 +25%，所有傷害再 +2，每造成 10 點傷害恢復 1 生命', meleeRange: 6, regen: 2, attackSpeed: 1.25, damageAdd: 2, leech: 0.1 },
          // V0.8.1：第四階段。到過一次就保留到死亡（keep），掉階、層數流失都不會失去；三樣東西：
          //   硬血甲冑 = 特殊護甲條 40（拿到時填滿，每造成 10 點傷害補 1）＋ 護甲的效果 +50%（吸收傷害的比例 ×1.5）
          //   硬血長矛 = 解鎖第三把武器（weapon）；開幕 = 解鎖 R 的終結技（ult）
          {
            at: 90, name: '杯中滿溢', en: 'Overflowing Cup', keep: true,
            desc: '保留到死亡：硬血甲冑（多一條 40 點的特殊護甲，護甲的效果 +50%）、解鎖硬血長矛（按 3）和開幕（R）',
            guard: 40, guardGain: 0.1, absorbMult: 1.5, weapon: 'lance', ult: true
          }
        ],
        debuffs: [
          { name: '血渴', en: 'Thirst', desc: '移速 −10%，最大生命 −10', moveAdd: -0.10, hpAdd: -10 },
          { name: '迫切的飢餓', en: 'Urgent Hunger', desc: '每秒 −2 生命，移除護甲', drain: 2, noArmor: true },
          { name: '劇烈的渴望', en: 'Violent Craving', desc: '最大生命 −30，移速 −20%，每秒 −5 生命', hpAdd: -30, moveAdd: -0.20, drain: 5 }
        ]
      },
      // C：永恆血夜（角色技能，拿哪把武器都能用；V0.7 在 Q，更早是 V）
      skills: [null, null, {
        kind: 'bloodnight', name: '永恆血夜', en: 'Eternal Blood Night', color: '#c8102e',
        desc: '需要 80 層血宴，施放時消耗 80 層。5 秒內以自己為中心不斷向四周散出血河（牆擋得住），碰到的敵人每秒失去 40 生命，失去的生命照樣轉換成血宴。施放期間可以移動，但不能攻擊，自己受到的傷害大幅減少。',
        cooldown: 20,           // 冷卻秒數（從施放開始算）
        cost: 80,               // 需要並消耗的血宴層數
        duration: 5,            // 持續秒數
        radius: 90,             // 血河的半徑（以自己為中心，跟著自己移動）
        dps: 40,                // 碰到的敵人每秒失去的生命
        tick: 0.25,             // 每 0.25 秒結算一次（每次 dps × tick）
        moveMult: 1,            // 施放期間的移動速度倍率（1 = 正常）
        damageTaken: 0.4,       // 施放期間自己受到的傷害 ×0.4（減傷 60%，V0.5.2；固定傷害不受影響）
        pure: true,             // 固定傷害：直接扣生命，不受護甲、盾牌、模式倍率影響
        walls: true,            // 牆與掩體擋得住
        icon: ['....RRRR....', '..RRrrrrRR..', '.RrrrRRrrrR.', '.RrRRkkRRrR.', 'RrrRkkkkRrrR', 'RrRkkwwkkRrR', 'RrRkkwwkkRrR', 'RrrRkkkkRrrR', '.RrRRkkRRrR.', '.RrrrRRrrrR.', '..RRrrrrRR..', '....RRRR....']
      }],
      // R：開幕（V0.8.1，終結技）。被動的「杯中滿溢」生效才能用（那一項寫了 ult: true）；拿哪把武器都能用
      ult: {
        kind: 'opening', name: '開幕', en: 'Curtain Rise', color: '#ff2a3c',
        desc: '「杯中滿溢」之後才能用。自己獲得強化 6 秒（造成的傷害 ×1.2、受到的傷害 ×0.7、移速 +15%），瞬間閃到準心方向（150 px 內）的一名敵人面前，把他壓制在地：先砍三刀（每刀 10），最後一擊 20 傷害再加上對方已經失去的生命的 35%，把人打飛。滿血的 100 生命大約剩 25，殘血的直接處決。準心方向沒有目標就不發動、不進冷卻。',
        cooldown: 20,           // 冷卻秒數（從發動開始算）
        range: 150,             // 目標離自己最遠 150 px（中間不能隔著牆）
        pick: 70,               // 目標離「自己到準心那一段」最遠 70 px（準心指著誰就是誰，沒指著人就挑那條線附近的）
        holdDist: 14,           // 被壓制的人在自己前面 14 px
        slashes: 3,             // 先砍三刀：0.3、0.6、0.9 秒
        interval: 0.3,
        slashDamage: 10,        // 每一刀 10（吃強化的 ×1.2，不吃血宴的「所有傷害 +2」）
        finishAt: 1.3,          // 1.3 秒最後一擊，打完就放開（被壓制的人到這時都倒在地上不能動）
        finishDamage: 20,       // 最後一擊 20
        finishMissing: 0.35,    // 再加上對方已經失去的生命的 35%（越殘越痛；滿血的 100 生命一套下來大約剩 25）
        knockback: 260,         // 最後一擊把人打飛
        buffTime: 6,            // 強化 6 秒（從發動開始算）
        dealt: 1.2,             // 強化期間造成的傷害 ×1.2
        taken: 0.7,             // 強化期間受到的傷害 ×0.7
        moveMult: 1.15,         // 強化期間移速 +15%
        icon: ['yyyyyyyyyyyy', 'RrR......RrR', 'RrRw....wRrR', 'Rr.rw..wr.rR', 'Rr..rwwr..rR', 'Rr...ww...rR', 'Rr..rwwr..rR', 'Rr.rw..wr.rR', 'RrRw....wRrR', 'RrR......RrR', 'RrrR....RrrR', 'RRRR....RRRR']
      }
    },
    /*
     * 溫迪戈（V0.6，正式角色，重裝定位）：披著厚重舊鎧甲的巨人，頭盔上一對鹿角，一手長戟、一手大盾。
     * 所有數字都在這一筆和 shared/weapons.js 的「戟與盾」：被動在 resist、devour、hunger（V0.7.2），
     * 主動技能在 skills：Q「毀滅之戟」（V0.7 以前是 V 鍵）、E「食人巫術」、C「超速進擊」（V0.7.2）。
     */
    {
      id: 'wendigo', name: '溫迪戈', en: 'Wendigo',
      desc: '披著厚重舊鎧甲的巨人戰士，頭盔上長著一對鹿角，一手持長戟、一手持大盾。走得慢、血厚、打不退；殺了人就把對方吃掉回血，同一條命吃得越多就長得越大、越猙獰。用專屬的戟與盾作戰。',
      stats: { hp: 150, speed: 72 },                     // 生命 150；移速 = 基礎 80 × 0.9（−10%）
      weapons: ['halberd'],                              // 專屬武器「戟與盾」：左鍵長戟、右鍵舉盾（數值在 shared/weapons.js）
      look: {
        head: 'antler', tall: true, coat: '#4a4d59', plate: true, size: 1.25, build: 1.2,
        skin: '#2b2a33', hair: '#d8d0bc', boots: '#1c1b22', pack: '#34353f', accent: '#6b4a3a'      // hair = 鹿角的顏色（骨白）；accent = 鏽斑
      },
      // 被動「不屈」：不會被擊退，暈眩和硬直時間減少
      resist: {
        name: '不屈', en: 'Unyielding',
        desc: '不會被擊退；暈眩和受擊硬直的時間減半。',
        knockback: 0,           // 受到的擊退 ×0（完全不會被擊退、也不會被拉走）
        stun: 0.5,              // 暈眩時間 ×0.5
        flinch: 0.5             // 受擊硬直時間 ×0.5
      },
      // 被動「溫迪戈的食人巫術」：殺死敵人時食用對方回血（V0.7.2：殺夠多人生命上限提高的部分，改成下面「無止境的飢餓」的第 1 級）
      devour: {
        name: '溫迪戈的食人巫術', en: 'Wendigo Cannibal Rite', color: '#c8102e',
        desc: '殺死敵人時食用對方，回復生命上限 50% 的生命（「無止境的飢餓」第 1 級起提高到 70%）。吃掉的人數算進「無止境的飢餓」。',
        heal: 0.5,              // 每次擊殺回復生命上限的 50%
        time: 0.8               // 花 0.8 秒吃完（生命在這段時間內回上來）
      },
      // 被動「無止境的飢餓」（V0.7.2）：同一條命用食人巫術吃掉的人數到了門檻就升一級（效果累加，死亡後重置）
      hunger: {
        name: '無止境的飢餓', en: 'Endless Hunger', color: '#c8102e',
        desc: '同一條命用食人巫術吃掉越多敵人，就一級一級成長（效果累加）：體型變大、外觀更猙獰。死亡後重置。',
        regenTick: 1,           // 自動恢復每 1 秒回一次
        calm: 5,                // 5 秒內沒有受傷、也沒有打中敵人 = 脫戰（第 3 級起脫戰時恢復得更快）
        anchor: 2,              // V0.11：第 2 級起是「不動的目標」——強制擊飛（杜拉罕的衝撞）撞不動、不會被它暈眩，衝撞在他面前停下
        tiers: [
          { at: 3, desc: '最大生命 +50；食人巫術的恢復量提高到 70%', hpAdd: 50, heal: 0.7 },
          // V0.44：變大也變慢——移速 −10%（原本攻擊速度也 −20%，V0.64.7 使用者要求拿掉）
          { at: 6, desc: '體型 +25%，攻擊範圍 +20%，所有攻擊傷害 +10；移速 −10%', size: 0.25, range: 0.2, damageAdd: 10, moveAdd: -0.1 },
          // 毀滅之戟：最遠 300 → 450 px、衝擊 +10 傷害、衝擊和寒氣的半徑 60 → 72 px；射程超出平常的畫面，所以蓄力時視野放大
          { at: 10, desc: '體型再 +10%，移速 +15%，每秒恢復 2 生命，脫戰後再 +4；毀滅之戟射程 +50%、衝擊波傷害 +10、範圍 +20%；受到的傷害 −30%', size: 0.1, moveAdd: 0.15, regen: 2, calmRegen: 4, hurlRange: 0.5, hurlBlastDamage: 10, hurlBlastRange: 0.2, hurlZoom: 1.5, taken: 0.3 },
          { at: 15, desc: '體型再 +10%，攻擊範圍再 +15%，所有傷害再 +15，最大生命再 +50；移速 −5%；毀滅之戟直接命中 250 傷害、衝擊和寒氣的半徑 140 px；解鎖主動技能「食人巫術」（E）', size: 0.1, range: 0.15, damageAdd: 15, hpAdd: 50, moveAdd: -0.05, hurlFinal: 250, hurlRadius: 140, hurlRuin: 1 }
        ]
      },
      skills: [{
        kind: 'hurl', name: '毀滅之戟', en: 'Halberd of Ruin', color: '#9fd8ff',
        desc: '蓄力 1 秒後朝準星擲出長戟：直線飛行、穿透路上所有敵人，每人 120 傷害。落地時爆開一圈衝擊（60 傷害、暈眩 1 秒），原地留下寒氣 4 秒，裡面的敵人移速 −40%。長戟 3 秒後自動飛回手上，飛回途中再次傷害路上的敵人。長戟不在手上時不能用長戟攻擊，只能舉盾（超速進擊的盾擊照樣能用）。準心推到畫面邊緣就直接擲到最遠；「無止境的飢餓」第 3 級起蓄力時視野放大。蓄力中按右鍵取消。',
        cooldown: 16,           // 冷卻秒數（從擲出去開始算；V0.8.1 12 → 16）
        charge: 1,              // 蓄力 1 秒後擲出
        chargeMoveMult: 0.5,    // 蓄力時的移動速度倍率
        cancelCooldown: 2,      // 蓄力中取消或被打斷後的冷卻
        recover: 0.25,          // 擲出去後的硬直
        range: 300,             // 最遠飛 300 px（V0.8.1 240 → 300）
        minRange: 60,           // 準心貼在身上時至少也飛這麼遠
        speed: 420,             // 飛行速度 px/秒
        hitRadius: 14,          // 飛行路徑的寬度（離戟尖這麼近就算打中，去程和飛回都是；V0.44 10 → 14）
        damage: 120,            // 飛過去時打中每個人的傷害
        knockback: 160,
        blastRadius: 60,        // 落地衝擊的半徑（V0.8.1 46 → 60）
        blastDamage: 60,        // 衝擊傷害
        blastStun: 1,           // 衝擊暈眩 1 秒
        blastKnockback: 220,
        frostTime: 4,           // 寒氣留 4 秒
        frostRadius: 60,        // 寒氣的半徑（和衝擊一樣大；V0.8.1 46 → 60）
        frostSlow: 0.4,         // 寒氣裡的敵人移速 −40%
        stay: 3,                // 落地 3 秒後自動飛回手上
        returnSpeed: 520,       // 飛回來的速度 px/秒
        returnDamage: 60,       // 飛回途中打中每個人的傷害
        icon: ['.........ww.', '........wwGw', '..c....wGGw.', '.c.c..wGgw..', '..c..oGgo...', '....oGgo.c..', '...oGgo.c.c.', '..oGgo...c..', '.oGgo.......', 'oGgo...c....', 'ogo...c.c...', '.o.....c....']
      }, {
        // E：主動「食人巫術」（V0.7.2）。「無止境的飢餓」第 4 級（吃掉 15 人）才能用
        kind: 'gnaw', name: '食人巫術', en: 'Cannibal Rite', color: '#c8102e',
        desc: '「無止境的飢餓」第 4 級（同一條命吃掉 15 人）才能用。抓住身前近身的一名敵人啃食：分 3 口咬，一共造成對方生命上限 80% ＋ 15 的傷害（固定傷害），並回復自己生命上限 30% 的生命。',
        level: 4,               // 要成長到第 4 級才能用
        cooldown: 15,           // 冷卻秒數（抓到人才算；沒抓到是 whiffCooldown）
        range: 40,              // 抓得到多遠（V0.61 22 → 40）
        arc: 160,               // 正面 160° 內（V0.61 120 → 160）
        nearAim: true,          // 好幾個人在範圍內：抓離準心最近的（V0.61）
        pull: 0.15,             // 抓到之後花 0.15 秒拉到面前（第一口在 0.3 秒）
        duration: 1.2,          // 啃食 1.2 秒（被抓的人倒在地上不能動）
        bites: 3,               // 分 3 口咬（0.3、0.7、1.1 秒）
        hpFrac: 0.8,            // 一共造成對方生命上限 80% 的傷害
        damageAdd: 15,          // 整招再多 15 點（分在幾口裡，不是每一口都加；V0.44）
        heal: 0.3,              // 一共回復自己生命上限 30% 的生命（咬到一口回一口的份）
        pure: true,             // 固定傷害：不受護甲、模式倍率影響
        whiffCooldown: 2,       // 沒抓到人（或被盾擋下）的冷卻
        holdDist: 34,           // 被抓的人在自己前面 34 px（V0.61 12 → 34：第 4 級的體型才不會把他整個蓋住）
        icon: ['b.b......b.b', '.bb......bb.', '..bkkkkkkb..', '.kkgggggggk.', 'kgrrggggrrgk', 'kggggggggggk', 'kowowowowowk', 'kRRRRRRRRRRk', 'kowowowowowk', '.kggggggggk.', '..kRkkkkRk..', '...R....R...']
      }, {
        // C：「超速進擊」（V0.7.2）
        kind: 'onslaught', name: '超速進擊', en: 'Overdrive Onslaught', color: '#9fd8ff',
        desc: '開啟後 6 秒內盾一直舉著（放不下來），移動速度在自己的基礎上 +15%（舉盾的減速不算）。期間按攻擊鍵改成盾擊：用盾往前撞，造成 30 傷害並把敵人撞飛。時間到自動結束，之後才開始冷卻。',
        cooldown: 14,           // 冷卻秒數（從結束開始算）
        duration: 6,            // 持續 6 秒
        moveMult: 1.15,         // 移動速度 = 自己的基礎速度 × 1.15（舉盾的 ×0.5 不套用；不能衝刺）
        bashDamage: 30,         // 盾擊的傷害
        bashKnockback: 320,     // 盾擊的擊退（大約把人撞開 35 px）
        bashStun: 0,            // 盾擊不暈眩
        bashRange: 30,          // 盾擊打得到多遠（比長戟短很多；V0.64.7 22 → 30）
        bashArc: 180,           // 盾擊的角度（V0.64.7 110 → 180，和舉盾一樣；往前衝的時候旁邊的人會落到後面，所以實際比這個窄）
        bashCooldown: 0.55,     // 兩次盾擊的間隔
        bashWindup: 0.06, bashActive: 0.14,      // 判定時間 V0.64.7 0.08 → 0.14：往前衝的途中碰到的人也算
        bashLunge: 10,          // 盾擊時往前衝 10 px
        icon: ['......ooooo.', 'cc...oGGGGgo', '.....oGwGGgo', 'ccc..oGGGGgo', '.....oGGRGgo', 'cccc.oGRRRgo', '.....oGGRGgo', 'ccc..oGGGGgo', '.....oGGGGgo', 'cc....oGGgo.', '.......ogo..', '........o...']
      }]
    },
    /*
     * 巫妖（V0.8，正式角色，遠程法師定位）：枯骨身軀、破舊的深紫長袍、殘缺的王冠，眼窩裡燒著青綠色的火，身邊漂浮著展開的卷軸，離地漂浮移動。
     * 血很薄、普攻弱，輸出靠技能：技能的冷卻偏長、範圍普遍比其他角色大。所有數字都在這一筆和 shared/weapons.js 的「卷軸」：
     * 被動在 curse（古老巫術）、shade（陰影）；兩套技能組在 sets（按 X 換，同一格的兩招共用冷卻）；V 鍵的附屬技能在 aux（空間巫術）。
     */
    {
      id: 'lich', name: '巫妖', en: 'Lich',
      desc: '枯骨身軀披著破舊的深紫長袍，頭戴殘缺的王冠，眼窩裡燒著青綠色的火，身邊漂浮著展開的卷軸，離地漂浮移動。遠程法師：血很薄、普攻弱，輸出靠技能——冷卻偏長，但範圍比誰都大。有兩套技能（按 X 換），身後跟著一道會重複施法的陰影。',
      stats: { hp: 70, speed: 80 },                      // 生命 70、移速正常
      weapons: ['scroll'],                               // 專屬武器「卷軸」：遠程、射速慢、傷害低、不耗彈藥（數值在 shared/weapons.js）
      look: {
        head: 'crown', tall: true, robe: true, float: true, build: 0.94,
        coat: '#3b2a63', lining: '#1c1236',              // 深紫長袍；內襯與破下襬的暗部
        skin: '#d8d2bd', hair: '#b9923a',                // 骨頭的顏色；王冠（發黑的舊金）
        accent: '#5dffc4', boots: '#1c1236', pack: '#2a1c4a'   // accent = 眼窩裡的靈火、袍子上的符文
      },
      // 被動「古老巫術」：咒言（卷軸的普攻）命中刻下咒印，技能命中帶咒印的敵人時引爆
      curse: {
        name: '古老巫術', en: 'Ancient Sorcery', color: '#5dffc4',
        desc: '咒言命中會在敵人身上刻下咒印，最多 3 層（8 秒內沒再刻上就消失）。技能命中帶咒印的敵人時引爆咒印：每一層多 12 傷害，並把那個技能的冷卻縮短 6%（同一次施放最多一共縮短 45%）。',
        max: 3,                 // 最多三層
        time: 8,                // 咒印留 8 秒（再刻一層就重新計時）
        damage: 12,             // 引爆時每一層 12 傷害（三層 36）
        cdCut: 0.06,            // 每一層縮短那個技能冷卻的 6%（三層 18%）
        cdCutMax: 0.45          // 同一次施放（打到好幾個人、持續傷害的每一跳）最多一共縮短 45%
      },
      // 被動「陰影」：身後跟著一道陰影分身，延遲半秒重複普攻和技能，威力四成；可以被打散，15 秒後重新凝聚
      shade: {
        name: '陰影', en: 'Shade', color: '#7a4fd0',
        desc: '身後跟著一道陰影分身，延遲 0.5 秒重複巫妖的普攻和技能，威力是本體的四成。陰影挨 30 傷害會被打散，15 秒後重新凝聚。',
        delay: 0.5,             // 延遲半秒
        power: 0.4,             // 威力四成（傷害、持續傷害、吸力、控制時間都照這個比例）
        hp: 30,                 // 挨 30 傷害就散掉
        reform: 15,             // 15 秒後重新凝聚
        follow: 16              // 跟在身後 16 px
      },
      // 兩套技能組：按 X 換，Q / E / C 跟著換；同一格的兩招共用冷卻
      sets: {
        name: '技能組', shared: true,
        swap: 0.3,              // 換一套之後 0.3 秒內不能再換（不影響技能的冷卻）
        list: [{
          name: '第一套', en: 'Tome I', color: '#5dffc4',
          skills: [{
            kind: 'firewave', name: '燎原烈火', en: 'Wildfire', color: '#5dffc4',
            desc: '朝準星方向放出大片青綠的火浪，扇形向前蔓延（半徑 150 px、70°），掃到的敵人受到 26 傷害。燒過的地面繼續燃燒 4 秒，站在上面每秒失去 12 生命。牆擋得住。',
            cooldown: 13,           // 冷卻秒數（和第二套的 Q 共用）
            range: 150,             // 扇形的半徑
            arc: 70,                // 扇形的角度
            speed: 280,             // 火浪往前蔓延的速度（0.54 秒燒到底）
            damage: 26,             // 火浪掃過時的傷害（每人一次）
            burnTime: 4,            // 燒到底之後地面再燒 4 秒
            burnDps: 12,            // 站在燒過的地面上每秒 12
            burnTick: 0.5,          // 每 0.5 秒結算一次（每次 6）
            walls: true,            // 牆擋得住
            recover: 0.2,
            icon: ['..c......c..', '.cCc..c.cCc.', '.cwc.cCccwc.', 'ccwccCwCcwcc', 'cCwwcCwCwwCc', 'cCwwCcwcCwCc', '.cCwCcwcCwc.', '.cCCwwwwCCc.', '..cCCwwCCc..', '...ccCCcc...', '....cccc....', '............']
          }, {
            kind: 'whisper', name: '古老的窸窣', en: 'Ancient Whispers', color: '#7a4fd0',
            desc: '卷軸裡湧出無數低語的黑影，0.5 秒內向四周擴散到 120 px（穿牆）。碰到的敵人受到 10 傷害，4 秒內視野變暗（只看得到身邊 80 px）、移速 −35%。',
            cooldown: 16,           // 冷卻秒數（和第二套的 E 共用）
            radius: 120,            // 擴散到 120 px
            spread: 0.5,            // 0.5 秒擴散到底
            damage: 10,
            duration: 4,            // 變暗與緩速持續 4 秒
            slow: 0.35,             // 移速 −35%
            sight: 80,              // 變暗的人只看得到身邊 80 px
            walls: false,           // 低語穿牆
            icon: ['............', '..kkk...kk..', '.kPPPk.kPPk.', 'kPcPcPkPPPPk', 'kPPPPPPPcPPk', '.kPPPPPPPPk.', '..kPPkPPPk..', '.kPPk.kPPPk.', 'kPcPk..kPPk.', 'kPPk....kk..', '.kk.........', '............']
          }, {
            kind: 'gravearms', name: '安息之臂', en: 'Arms of Repose', color: '#5dffc4',
            desc: '在準星的位置（最遠 220 px）召喚一大片法陣（半徑 68 px）。0.5 秒後，10 隻枯槁的巨手每隔 0.25 秒一隻從小法陣中伸出來捶下去：每一下 22 傷害、暈眩 0.25 秒。小法陣亮起 0.4 秒後才捶，看到可以躲。',
            cooldown: 22,           // 冷卻秒數（和第二套的 C 共用）
            range: 220,             // 法陣的中心最遠離自己 220 px
            radius: 68,             // 法陣那一片的半徑
            delay: 0.5,             // 施放後 0.5 秒第一隻手才出來
            hands: 10,              // 一共 10 隻手
            interval: 0.25,         // 每 0.25 秒一隻
            handRadius: 20,         // 每隻手捶下去的半徑
            warn: 0.4,              // 小法陣出現 0.4 秒後手才捶下來
            damage: 22,             // 每一下 22
            stun: 0.25,             // 每一下暈眩 0.25 秒
            seek: 0.6,              // 六成的手直接對準範圍內的一名敵人
            icon: ['..b.b.b.....', '..b.b.b.b...', '..b.b.b.b...', '..bbbbb.b...', 'b.bbbbbbb...', 'bbbbbbbb....', '.bbbbbbb....', '..bBBBb.....', 'c.cBBBc.c...', '.ccccccccc..', 'cc.c.c.c.cc.', '.ccccccccc..']
          }]
        }, {
          name: '第二套', en: 'Tome II', color: '#b48cff',
          skills: [{
            kind: 'vortex', name: '扭曲之火', en: 'Warped Flame', color: '#5dffc4',
            desc: '在準星的位置（最遠 200 px）生成一團扭曲空間的火焰漩渦（半徑 72 px），持續 3.5 秒：把周圍的敵人往中心吸，並每秒灼燒 16 生命。牆擋得住。',
            cooldown: 14,           // 冷卻秒數（和第一套的 Q 共用）
            range: 200,
            radius: 72,
            delay: 0.3,             // 施放後 0.3 秒才開始吸
            duration: 3.5,
            pull: 55,               // 往中心吸的速度 px/秒（被動「不屈」的角色吸不動）
            dps: 16,                // 每秒灼燒 16
            tick: 0.5,              // 每 0.5 秒結算一次（每次 8）
            walls: true,
            icon: ['....cccc....', '..cc....cc..', '.c..CCCC..c.', '.c.C....C.c.', 'c.C.cwwc.C.c', 'c.C.wwwc.C.c', 'c.C.cwwc.C..', 'c.C..cc..C..', '.c.CC...C...', '.c...CCC..c.', '..cc.....c..', '....ccccc...']
          }, {
            kind: 'dread', name: '響徹雲霄的恐懼', en: 'Skyrending Dread', color: '#b48cff',
            desc: '以自己為中心大範圍釋放（半徑 150 px，穿牆）。範圍內的敵人受到 8 傷害並陷入混亂 4 秒：受到的傷害 +30%，而且無法施放技能（蓄力中的技能會被打斷）。',
            cooldown: 20,           // 冷卻秒數（和第一套的 E 共用）
            radius: 150,
            damage: 8,
            duration: 4,            // 混亂 4 秒
            taken: 1.3,             // 混亂期間受到的傷害 ×1.3
            walls: false,           // 恐懼穿牆
            icon: ['...bbbbbb...', '..bbbbbbbb..', '.bbbbbbbbbb.', '.bkkbbbbkkb.', '.bkckbbkckb.', '.bkkbbbbkkb.', '.bbbbkkbbbb.', '..bbbbbbbb..', '..bkkkkkkb..', '..bkkkkkkb..', '..bbkkkkbb..', '...bbbbbb...']
          }, {
            kind: 'tether', name: '融合之線', en: 'Threads of Fusion', color: '#b8ffe6',
            desc: '用靈線把準星附近（最遠 200 px、半徑 90 px）最多 5 名敵人串在一起，持續 6 秒：其中一人受到傷害時，另外每一個人都受到那次傷害的 50%（固定傷害，不會再往下傳）。串上的那一下造成 10 傷害。',
            cooldown: 22,           // 冷卻秒數（和第一套的 C 共用）
            range: 200,
            radius: 90,
            max: 5,                 // 最多串 5 個人
            duration: 6,
            share: 0.5,             // 傳給其他每一個人 50%
            damage: 10,
            icon: ['.cc......cc.', 'cwwcCCCCcwwc', 'cwwc....cwwc', '.ccC....Ccc.', '...C....C...', '....C..C....', '....CccC....', '....cwwc....', '....cwwc....', '.....cc.....', '............', '............']
          }]
        }]
      },
      // V：附屬技能「空間巫術」（不佔 Q / E / C，不跟著技能組換）
      aux: {
        kind: 'blink', name: '空間巫術', en: 'Spatial Sorcery', color: '#b48cff',
        desc: '瞬移到準星的位置（最遠 260 px，無視牆與掩體）。出發點和落點各留下一個法陣。陰影半秒後跟過來。',
        cooldown: 18,           // 冷卻秒數
        range: 260,             // 最遠瞬移 260 px（16 格多）
        minRange: 0,
        recover: 0.2,           // 落地後的硬直
        icon: ['..pppp......', '.p....p.....', 'p..ww..p....', 'p.w..w.p....', 'p..ww..pcc..', '.p....pc..c.', '..ppppc.ww.c', '......c.ww.c', '......c....c', '.......c..c.', '........cc..', '............']
      }
    },
    /*
     * ---- V0.9：喪屍模式的敵人（npc: true，玩家選不到；只在喪屍模式由伺服器放進場，見 server/zombies.js）----
     * 每一波的血量、傷害、移速成長倍率在 shared/modes.js 的 zombie.horde；這裡是第 1 波的基本數值。
     * 攻擊是普通的近戰武器（shared/weapons.js 的「撕咬」「抓撓」），所以盾、護甲、受擊硬直、擊殺效果全部照一般規則。
     */
    {
      id: 'zombie', name: '普通喪屍', en: 'Walker', npc: true,
      desc: '走得慢，靠近就抓住你咬下去；被咬到的人會被抓住一下、走不快。',
      stats: { hp: 60, speed: 44, stamina: 100 },        // 生命 60；移速 = 基礎 80 × 0.55
      weapons: ['zbite'],                                // 撕咬：慢、會抓住人（數值在 shared/weapons.js）
      look: {
        head: 'rot', rags: true, reach: true, build: 1.05,
        skin: '#7f9a6a', hair: '#3b3428', accent: '#e8e070', coat: '#5a5f4a', boots: '#2c2a24', pack: '#4a4636'
      }
    },
    {
      id: 'infected', name: '特殊感染者', en: 'Infected', npc: true,
      desc: '血比較少，但跑得很快；離你幾步遠就會直撲上來。',
      stats: { hp: 35, speed: 104, stamina: 100 },       // 生命 35；移速 = 基礎 80 × 1.3（比走路快、比衝刺慢）
      weapons: ['zclaw'],                                // 抓撓：快、傷害低
      look: {
        head: 'rot', rags: true, reach: true, build: 0.88,
        skin: '#a7a89a', hair: '#1d1a18', accent: '#ff4b3a', coat: '#6a2a2a', boots: '#211c1c', pack: '#3a2424'
      },
      skills: [{
        kind: 'dash', name: '直撲', en: 'Pounce', color: '#ff4b3a',
        desc: '朝玩家直撲過去，撞到的人受到傷害並被撞開。',
        cooldown: 2.6,          // 冷卻秒數
        speed: 360,             // 撲出去的速度 px/秒
        distance: 76,           // 最遠撲多遠
        damage: 14,             // 撞到人的傷害
        hitRadius: 10,          // 撞擊半徑
        knockback: 150,         // 擊退
        stun: 0.2,              // 撞到的人暈眩幾秒
        recover: 0.45,          // 撲完後的硬直（落地喘一下，這時最好打）
        icon: ['............', '.......rr...', '......rrrr..', '..rr.rrkkr..', '.rrrrrrkkrr.', 'rrrrrrrrrr..', '.rrrrrrrr...', '..rr..rr....', '.rr....rr...', 'rr......rr..', '............', '............']
      }]
    },
    /*
     * 食腐者之王（V0.9.1，測試用角色，test: true）：只給製作者自己測試，數值沒有考慮平衡。開啟方式和利刃一樣（見上面的 test 說明）。
     * 穿牆漂浮的遠程法師：普攻的亡魂法術打中一個人後會蔓延到附近的敵人身上（群攻），每一下都讓人凋零；
     * 自動吸收身邊的屍體回血；Q 立起召喚小怪的祭壇、E 死亡風暴、C 倒數結束時處決殘血敵人的死亡鐘盤。
     * 所有數字都在這一筆、上面 KINDS 的 rite / blight / doom，和 shared/weapons.js 的「法術」（47）。召喚出來的小怪是清單最後的「食腐者」。
     */
    {
      id: 'carrion', name: '食腐者之王', title: '戰爭之神', en: 'Carrion King', test: true,
      desc: '測試用角色。帶著整片戰場的亡者降臨的神：又高又瘦，層層垂落的黑袍，黑髮像簾子一樣遮住整張臉；手持扭曲的黑杖，杖頂一團灰綠色的魂火，袍角化成霧，身邊的亡魂浮現又消散。離地漂浮，走過的地面短暫枯萎，可以穿過牆和掩體。',
      stats: { hp: 500, speed: 80 },                     // 生命 500；移速正常
      weapons: ['plague'],                               // 法術：拖著殘魂的骷髏，打中後蔓延到附近的敵人（數值在 shared/weapons.js）
      phase: true,                                       // 漂浮移動，可以穿過牆和掩體
      look: {
        head: 'veil', tall: true, float: true, souls: true,      // 64×64 的俯視角色圖（public/js/carrion.js）；身邊有亡魂浮現、走過的地面枯萎（public/js/requiem.js）
        coat: '#3a4a44', hair: '#0d1211',                // 層層的長袍（近黑的墨綠）、長髮
        skin: '#cfc8b2',                                 // 骨冠、枯瘦的手（骨白）
        accent: '#9fb3a2', lining: '#56655c',            // 魂火、下襬的霧（灰綠）；背後的細絲、杖（枯枝）
        boots: '#0a0e0d', pack: '#141b19'
      },
      wither: {
        name: '枯朽法術', en: 'Withering Hex', color: '#869e8b',
        desc: '法術（包含蔓延過去的霧）和死亡風暴命中時讓敵人凋零：每一層讓對方造成的傷害和移動速度降低，最多疊 5 層。',
        max: 5,                 // 最多幾層
        time: 4,                // 每一層留 4 秒（再疊一層就重新計時）
        dealt: 0.08,            // 每一層：對方造成的傷害 −8%（5 層 −40%）
        slow: 0.06              // 每一層：對方移動速度 −6%（5 層 −30%）
      },
      reclaim: {
        name: '血肉回收', en: 'Flesh Reclamation', color: '#d4dccb',
        desc: '自動吸收身邊的屍體（有人死掉的位置）：屍體崩解成灰，化成一縷縷魂絲被吸進長袍裡，回復生命。',
        radius: 110,            // 110 px 以內的屍體（穿牆）
        heal: 60,               // 每一具回復 60 生命
        life: 8,                // 屍體留在地上 8 秒
        interval: 0.3           // 兩次吸收至少隔 0.3 秒
      },
      skills: [
        {
          kind: 'rite', name: '莊嚴儀式', en: 'Solemn Rite', color: '#aebfae',
          desc: '按一下開始蓄力 3 秒，在準心的位置立起一座骸骨與墓碑堆成的祭壇。祭壇留 10 秒、不會被打壞，期間不斷召喚「食腐者」追著敵人打。蓄力中按右鍵取消。',
          cooldown: 24,           // 冷卻（從祭壇立起來開始算）
          charge: 3,              // 蓄力 3 秒
          chargeMoveMult: 0.4,    // 蓄力時移速 ×0.4
          cancelCooldown: 3,      // 取消或被打斷的冷卻
          range: 260,             // 祭壇最遠 260 px
          radius: 90,             // 祭壇那一片的半徑（食腐者從這裡面冒出來）
          duration: 10,           // 祭壇留 10 秒
          first: 2,               // 立起來的那一刻先召喚 2 隻
          every: 1,               // 之後每 1 秒召喚 1 隻
          max: 12,                // 同時最多 12 隻
          life: 15,               // 每一隻最多活 15 秒
          minion: 'scavenger',
          icon: ['.....h......', '.....hh.....', '....hiih....', '....hiih....', '.jj..ii..jj.', 'j..jbbbbj..j', 'j..bkbbkb..j', '.b.bkbbkb.b.', 'jjb.bbbb.bjj', 'lbjbbkkbbjbl', 'jllbjbbjbllj', 'oooooooooooo']
        },
        {
          kind: 'blight', name: '枯朽腐敗', en: 'Blight', color: '#869e8b',
          desc: '在準心的位置捲起一場死亡風暴，持續 5 秒。裡面的敵人每 0.5 秒受到傷害並多疊一層凋零。穿牆。',
          cooldown: 12,
          range: 240,             // 中心最遠 240 px
          radius: 85,             // 風暴半徑
          duration: 5,            // 持續 5 秒
          tick: 0.5,              // 每 0.5 秒一跳
          damage: 10,             // 每一跳 10（每秒 20）
          stacks: 1,              // 每一跳疊 1 層凋零
          recover: 0.25,
          icon: ['...jjjjjj...', '.jjhhhhhhj..', 'jhh....bhhj.', 'j...lll..hj.', '..llhhhl..h.', '.lh.bbbhl.hj', '.l.bkbkbl.hj', 'b.lbbbbbl.h.', '.hl.bkb.l.j.', '.jhl...l.bj.', '..jhhllhhj..', 'b...jjjj....']
        },
        {
          kind: 'doom', name: '即死年', en: 'Year of Death', color: '#d8d2bd',
          desc: '朝準心指定一大片區域，地面展開倒數 5 秒的死亡鐘盤。喪鐘敲響時，區域內生命低於 50% 的敵人直接死亡，其餘的人受到生命上限 40% 的重創。倒數期間自己每打中區域內的敵人一次，倒數縮短 0.25 秒。',
          cooldown: 30,
          range: 300,             // 中心最遠 300 px
          radius: 110,            // 區域半徑
          delay: 5,               // 倒數 5 秒
          cut: 0.25,              // 每打中一次縮短 0.25 秒
          minDelay: 1.2,          // 最少倒數 1.2 秒
          execute: 0.5,           // 生命低於 50% 直接死亡
          damage: 0.4,            // 其餘的人受到生命上限 40% 的傷害（固定傷害）
          pure: true,
          recover: 0.3,
          icon: ['....bbbb....', '..hhbkkbhh..', '.h..bbbb..h.', '.h...h..b.h.', 'h....h.bb..h', 'bh...hbb..hb', 'bh...hb...hb', 'h.....l....h', '.h.....l..h.', '.h........h.', '..hh.bb.hh..', '....hbbh....']
        }
      ]
    },
    /*
     * 食腐者（V0.9.1）：食腐者之王的「莊嚴儀式」召喚出來的近戰小怪（npc + summon：玩家選不到，只由祭壇放進場）。
     * 跟著召喚它的人同一隊，追著最近的敵人打；附近沒有敵人時跟在主人身邊。死了不留屍體、不算擊殺；主人死了、祭壇的時間到了以後活滿 15 秒也會崩散。
     */
    {
      id: 'scavenger', name: '食腐者', en: 'Scavenger', npc: true, summon: true,
      desc: '食腐者之王的祭壇召喚出來的小怪：從祭壇四周的地裡爬出來，駝著背、伸著骨喙，追著敵人抓咬。',
      stats: { hp: 60, speed: 92, stamina: 100 },        // 生命 60；移速 = 基礎 80 × 1.15
      weapons: ['scavclaw'],                             // 食腐者的爪（數值在 shared/weapons.js）
      look: {
        head: 'beak', rags: true, reach: true, build: 0.9,
        skin: '#d8d2bd', hair: '#28332e', accent: '#d4dccb', coat: '#46554c', boots: '#141b19', pack: '#28332e'      // 比主人亮一階：在暗的地上也看得出來
      }
    },
    /*
     * 狼之時刻（V0.9.2）：先做成測試用角色（test: true，開啟方式和利刃一樣），之後會轉成正式角色，所以資料照正式角色的寫法。
     * 又高又瘦的狼頭打手：只用拳腳（專屬武器「拳腳」，shared/weapons.js），拳、拳、踢三段連擊，第三下把人踢退。
     * 被動在 pierce（狼之時刻：攻擊無視護甲和盾牌、自己不會被暈眩）、rally（熱身完畢：第一次受到致命傷害時不會死）；
     * 主動技能在 skills：Q「超速」（可以連衝兩次）、E「恐嚇」、C「暗黑強襲」。所有數字都在這一筆和武器資料裡。
     */
    {
      id: 'wolf', name: '狼之時刻', en: 'Hour of the Wolf', test: true,
      desc: '測試用角色。黑色狼頭、後腦一道長長的黑鬃毛，一隻耳朵掛著金耳環，嘴裡叼著菸；黑皮夾克裡是紫襯衫和紫銀花紋的背心，脖子一條金色粗鍊、腰間垂著一條金鍊，深棕長褲、黑皮鞋，又高又瘦。只用拳腳：血厚、跑得快，攻擊無視護甲和盾牌。',
      stats: { hp: 250, speed: 96 },                     // 生命 250；移速 = 基礎 80 × 1.2（+20%）
      weapons: ['brawl'],                                // 專屬武器「拳腳」：拳、拳、踢（數值在 shared/weapons.js）
      look: {
        head: 'wolf', tall: true, cig: true, pockets: true, build: 0.9,
        hair: '#17151c', skin: '#34313d',                // 狼毛（黑）與毛的亮面
        coat: '#3a3c4b',                                 // 黑皮夾克（畫成偏藍的深灰：比狼頭的黑毛亮一階，從上面看才分得出頭和肩膀）
        shirt: '#6a3fa8', vest: '#8a5cc8', vestTrim: '#c9c6d6',   // 紫襯衫；紫色背心、銀色花紋
        pants: '#4a352e', boots: '#121116',              // 深棕長褲、黑皮鞋
        accent: '#e0b040', pack: '#3a3c4b'               // 金飾：耳環、項鍊、腰鍊
      },
      // 被動「狼之時刻」：攻擊無視防禦（護甲、盾牌），自己不會被暈眩
      pierce: {
        name: '狼之時刻', en: 'Hour of the Wolf', color: '#8a5cc8',
        desc: '攻擊無視防禦：造成的傷害不會被護甲吸收，盾牌也擋不住（舉盾、抓取都一樣）。自己不會被暈眩。',
        armor: true,            // 無視護甲（一般護甲、硬血甲冑這種特殊護甲條都不吸收）
        shield: true,           // 無視盾牌（被動減傷、正面舉盾都不算；抓取技能也擋不住）
        noStun: true            // 自己不會被暈眩
      },
      // 被動「熱身完畢」：第一次受到致命傷害時不會死，回復 10% 生命並無敵 1 秒
      rally: {
        name: '熱身完畢', en: 'Warmed Up', color: '#e0b040',
        desc: '每一條命第一次受到致命傷害時不會死：生命回到上限的 10%，並無敵 1 秒。',
        uses: 1,                // 每一條命一次（重生後補滿）
        heal: 0.1,              // 生命回到上限的 10%（250 → 25）
        invuln: 1               // 無敵 1 秒
      },
      skills: [{
        // Q：「超速」——拳頭技能「超速」（shared/weapons.js 的 rush：衝 120 px、60 傷害、冷卻 8 秒）的加強版：衝得更遠、更痛，可以連衝兩次
        kind: 'dash', name: '超速', en: 'Overdrive', color: '#8a5cc8',
        desc: '化成黑影朝瞄準方向高速衝刺 170 px，撞到第一名敵人造成 80 傷害並擊飛。衝完 3 秒內可以再按一次、再衝一次。冷卻從最後一次衝刺開始算。',
        cooldown: 9,            // 冷卻秒數（從最後一次衝刺開始算）
        speed: 520,             // 衝刺速度 px/秒（原本的超速 440）
        distance: 170,          // 最遠衝 170 px（原本 120）
        damage: 80,             // 撞到人的傷害（原本 60）
        hitRadius: 12,          // 撞擊半徑
        knockback: 360,         // 擊退（原本 340）
        stun: 0.25,             // 撞到的人暈眩 0.25 秒
        pierce: false,          // 撞到第一個人就停
        recover: 0.12,          // 衝完的硬直
        again: 1,               // 衝完還可以再衝 1 次（一共兩次）
        againWindow: 3,         // 衝完 3 秒內可以再按一次
        shadow: true,           // 衝刺時整個人化成黑影
        icon: ['............', '.pp...pp....', '.pPp..pPp...', '.pPPp.pPPp..', '..pPPp.pPPp.', 'k..pPPp.pPPp', 'k..pPPp.pPPp', '..pPPp.pPPp.', '.pPPp.pPPp..', '.pPp..pPp...', '.pp...pp....', '............']
      }, {
        // E：「恐嚇」——震懾範圍內的敵人，3 秒內不能使用技能
        kind: 'intimidate', name: '恐嚇', en: 'Intimidate', color: '#b48cff',
        desc: '一聲低吼震懾周圍 120 px 內的敵人（穿牆）：3 秒內不能使用技能，蓄力、瞄準中的技能會被打斷。不造成傷害。',
        cooldown: 14,           // 冷卻秒數
        radius: 120,            // 震懾的半徑
        duration: 3,            // 3 秒內不能使用技能
        walls: false,           // 吼聲穿牆
        recover: 0.2,           // 吼完的硬直
        icon: ['..m......m..', '.mkm....mkm.', '.mkkmmmmkkm.', 'mkkkkkkkkkkm', 'mkykkkkkkykm', 'mkkkkkkkkkkm', '.mkkkkkkkkm.', '.mwkwkkwkwm.', '..mRRRRRRm..', '..mwRRRRwm..', '...mmmmmm...', '............']
      }, {
        // C：「暗黑強襲」——化成黑影閃到準心附近的敵人身後，連打 5 下，最後一腳把人踢飛；從閃過去到打完都不會被選中
        kind: 'assault', name: '暗黑強襲', en: 'Dark Assault', color: '#8a5cc8',
        desc: '化成一道黑影，瞬間閃到準心附近（離準心 70 px 內、離自己 220 px 內、中間沒有牆）的一名敵人身後，連續打出 5 下拳腳重擊：前 4 下各 16 傷害，最後一腳 36 傷害並把人踢飛。從閃過去到打完這段時間不會被任何攻擊選中。準心附近沒有目標就不發動、不進冷卻。',
        cooldown: 18,           // 冷卻秒數（從發動開始算）
        range: 220,             // 目標離自己最遠 220 px
        pick: 70,               // 目標離準心最遠 70 px
        walls: true,            // 自己和目標中間隔著牆就不能發動
        behind: 12,             // 落在目標身後 12 px
        hits: 5,                // 一共 5 下（4 下重擊 + 最後一腳）
        first: 0.18,            // 閃過去 0.18 秒後第一下
        interval: 0.17,         // 之後每 0.17 秒一下（最後一腳在 0.86 秒）
        damage: 16,             // 前 4 下每下 16
        finishDamage: 36,       // 最後一腳 36（一共 100）
        knockback: 420,         // 最後一腳把人踢飛（大約 45 px）
        recover: 0.2,           // 打完的硬直
        icon: ['kk........pp', 'kkk......ppP', '.kkk....ppP.', '..kkk..ppP..', '...kkkppP...', '....kPPP....', '....pPPk....', '...ppP.kk...', '..ppP...kk..', '.ppP.....kk.', 'ppP.......kk', 'pP.........k']
      }]
    },
    /*
     * 血宴君王（V0.9.4，測試用角色，test: true；名字是暫定的）：只給製作者自己測試，數值沒有考慮平衡。開啟方式和利刃一樣（見上面的 test 說明）。
     * 之後要拿這一筆當模板改成 Boss 模式的 Boss，所以全部寫成資料：兩把武器、五個被動（group 1 / 2）、強化版的飛行、兩套主動技能（sets，X 換）。
     * 這裡的每一個欄位都是通用的（說明在檔案開頭「V0.9.4」那一段），伺服器的邏輯集中在 server/monarch.js，看的是欄位、不是角色 id——
     * 要做 Boss 就複製這一筆、改 id 和數字（拿掉 test、加上 Boss 自己的標記），程式不用跟著改。
     * 數字都在這一筆，和 shared/weapons.js 的「君主之刃」（50）、「凝血矛」（51）。
     */
    {
      id: 'sovereign', name: '血宴君王', title: '長夜之主', en: 'Bloodfeast Monarch', test: true,
      desc: '測試用角色。高大的吸血鬼君王：一圈血晶凝成的王冠、銀白的長髮，蝠翼一樣的大肩甲撐開一襲綴著星點的夜色披風，內襯是血的顏色。帶著近戰的「君主之刃」和遠程的「凝血矛」（按 1、2 切換）；兩套主動技能按 X 切換。',
      stats: { hp: 450, speed: 80, hitR: 11 },           // 生命 450、移速正常；身體大，子彈和近戰普攻的受擊半徑 11 px（一般 6）
      weapons: ['kingsblade', 'clotspear'],              // 1 君主之刃（近戰）、2 凝血矛（遠程，貫穿）
      look: {
        head: 'regal', build: 1,
        coat: '#221b40', lining: '#b0102a', skin: '#ece2dc', hair: '#dcd8ea', accent: '#ff2a3c', trim: '#d9a441', boots: '#0c0a16', pack: '#0c0a16'
      },
      // ---- 被動（第一組）----
      overflow: {
        name: '滿斟', en: 'Brimming Cup', color: '#ff6b7a', group: 1, shield: '溢血護盾',
        desc: '回復的生命超過上限的部分變成「溢血護盾」（最多 150）。身上有護盾時，君主之刃和凝血矛命中會讓敵人流血。',
        max: 150,               // 溢血護盾上限
        bleedDps: 10,           // 流血：每秒 10（固定傷害）
        bleedTime: 4,           // 流血 4 秒（再打中重新計時，不疊加）
        bleedTick: 0.5
      },
      undying: {
        name: '不墜王座', en: 'Unfallen Throne', color: '#ffd0d6', group: 1, state: '重鑄',
        desc: '生命掉到 30% 以下時進入 3 秒「重鑄」：期間不會死，並抽取半徑內所有敵人的血回復自己。冷卻 40 秒。',
        at: 0.3,                // 生命 30% 以下觸發
        time: 3,                // 重鑄 3 秒：生命最少剩 1
        radius: 130,            // 抽血的半徑（穿牆）
        dps: 40,                // 每名敵人每秒被抽走 40 生命（固定傷害），抽到多少回多少
        tick: 0.25,
        cooldown: 40,           // 冷卻（從進入重鑄開始算）
        walls: false, pure: true
      },
      harvest: {
        name: '血稅', en: 'Blood Tithe', color: '#c8102e', group: 1, stack: '血稅',
        desc: '敵人受傷會在地上留下血跡，走近就收割成一層「血稅」：每層造成的傷害 +3%，最多 20 層；每擊殺一名敵人直接 +5 層。死亡後歸零。',
        per: 0.03,              // 每層傷害 +3%（20 層 +60%）
        max: 20,
        kill: 5,                // 擊殺 +5 層
        stainEvery: 30,         // 敵人每受到 30 傷害留下一灘血跡
        stainLife: 12,          // 血跡留 12 秒
        stainMax: 24,           // 場上最多 24 灘
        reach: 30               // 離血跡 30 px 以內就收割
      },
      // ---- 被動（第二組）----
      flight: {
        name: '夜翼君臨', en: 'Nightwing Descent', color: '#c8102e', group: 2,
        desc: '按空白鍵化成一片紅翼的蝠影朝準心飛過去：飛的時候無視牆與掩體、不會被任何攻擊打到，落地時炸開一圈血爆。不需要任何層數。',
        cooldown: 2,            // 冷卻 2 秒
        need: 0, cost: 0,       // 不需要、也不消耗任何層數
        range: 160,             // 最遠 160 px
        minRange: 30, speed: 420, recover: 0.1,
        burstRadius: 50,        // 落地血爆的半徑
        burstDamage: 40,        // 血爆的傷害
        burstKnockback: 240,    // 血爆的擊退
        burstStun: 0.25         // 血爆的暈眩秒數
      },
      fury: {
        name: '暴君的脈搏', en: "Tyrant's Pulse", color: '#ff2a3c', group: 2,
        desc: '造成的所有傷害 +30%。每次命中攻擊速度 +5%，最多疊 5 層；3 秒沒有命中就全部消失。',
        dealt: 1.3,             // 所有傷害 ×1.3（固定傷害不加）
        speed: 0.05,            // 每層攻擊速度 +5%（5 層 +25%）
        max: 5,
        time: 3                 // 3 秒沒命中就消失
      },
      investiture: {
        name: '血之冊封', en: 'Blood Investiture', color: '#f2c037', group: 2,
        desc: '「血稅」疊滿 20 層時自動觸發並消耗全部層數：處決 220 px 內最近的一名敵方玩家。被處決的人復活時強制變成吸血鬼、倒戈到君王這一邊，直到再死一次。',
        radius: 220,            // 220 px 內最近的一名（穿牆；沒有人就留著層數，有人走進來才觸發）
        time: 1.6,              // 處決演出 1.6 秒：目標被釘住不能動，演出結束才死亡
        char: 'vampire',        // 倒戈之後變成吸血鬼
        walls: false
      },
      // ---- 主動技能：兩套，按 X 切換（同一格的兩招共用冷卻）----
      sets: {
        name: '權能', swap: 0.4,
        list: [
          {
            name: '饗宴', en: 'Banquet', color: '#ff6b7a',
            skills: [
              {
                kind: 'feed', name: '御膳', en: 'Royal Repast', color: '#ff6b7a',
                desc: '撲向 180 px 內最近的敵人，咬住吸血 1.5 秒（5 口共 110 傷害）：造成的傷害全部變成自己的回復，超過上限的變成溢血護盾；咬完得到 5 層血稅。',
                cooldown: 10,
                range: 180,             // 180 px 內最近的敵人（中間不能隔著牆）
                speed: 520,             // 撲過去的速度
                leapTime: 0.6,          // 最多撲 0.6 秒
                holdDist: 13,
                duration: 1.5,          // 咬 1.5 秒
                bites: 5,               // 分 5 口
                damage: 110,            // 一共 110（每口 22；吃暴君的脈搏和血稅的加成）
                harvest: 5,             // 咬完 +5 層血稅
                whiffCooldown: 3,       // 沒撲到的冷卻
                icon: ['............', '.RRRRRRRRRR.', 'RrrrrrrrrrrR', 'RwwrrrrrrwwR', 'RwwrrrrrrwwR', 'R.wrrrrrrw.R', 'R.w.rrrr.w.R', '....rRRr....', '.....rr.....', '....rrrr....', '....rRRr....', '.....rr.....']
              },
              {
                kind: 'cocoon', name: '繭中謁見', en: 'Audience in the Cocoon', color: '#c8102e',
                desc: '朝準心方向伸出血絲，選中路徑上第一名敵人，把兩個人一起纏進血繭：4 秒的處刑演出，期間自己無敵、目標不能動，結束時目標死亡。',
                cooldown: 30,
                range: 240,             // 路徑長 240 px（牆擋得住）
                width: 12,              // 離那條線 12 px 以內算在路上
                holdDist: 13,
                duration: 4,            // 處刑 4 秒
                whiffCooldown: 4,       // 路上沒有人的冷卻
                recover: 0.3,
                icon: ['....RRRR....', '..RRrrrrRR..', '.RrrRrrRrrR.', '.RrRrrrrRrR.', 'RrRrrkkrrRrR', 'RrrRkwwkRrrR', 'RrrRkwwkRrrR', 'RrRrrkkrrRrR', '.RrRrrrrRrR.', '.RrrRrrRrrR.', '..RRrrrrRR..', '....RRRR....']
              },
              {
                kind: 'torrent', name: '傾杯成河', en: 'Pour the River', color: '#e5484d',
                desc: '按一下開始蓄力 3 秒（地上顯示路徑預警），接著朝準心方向噴出一道血流，持續 5 秒：路徑上的敵人每秒受到 70 傷害並被推開。噴射時可以慢慢轉向（每秒 50°）。蓄力中按右鍵取消。',
                cooldown: 26,           // 冷卻（從開始噴算）
                charge: 3,              // 蓄力 3 秒
                chargeMoveMult: 0.35, cancelCooldown: 4, recover: 0.3,
                duration: 5,            // 噴 5 秒
                range: 300,             // 血流長 300 px（牆會擋下來）
                width: 44,              // 寬 44 px
                dps: 70,                // 每秒 70（每 0.2 秒一跳 14）
                tick: 0.2,
                push: 150,              // 每秒把人往外推 150 px
                turn: 50,               // 每秒最多轉 50°
                moveMult: 0.35,         // 噴射時移速 ×0.35
                icon: ['yyyy........', 'yrry........', 'yrrry.......', '.yrrrr......', '..yyrrr.....', '..Y..rrr....', '.YY...rrr...', 'YYY....rrr..', '........rrr.', '.......rrrrr', '......rrRrrr', '.....rrRRRrr']
              }
            ]
          },
          {
            name: '統治', en: 'Dominion', color: '#f2c037',
            skills: [
              {
                kind: 'lash', name: '苛政', en: 'Harsh Rule', color: '#ff2a3c',
                desc: '按一下開始蓄力 3 秒，接著升空 5 秒：從身上伸出硬血長鞭，每 0.3 秒抽打 110 px 內的 2 名敵人，每鞭 20 傷害。升空時受到的傷害減半，不會被擊退、暈眩、抓取。蓄力中按右鍵取消。',
                cooldown: 20,           // 冷卻（從升空算）
                charge: 3, chargeMoveMult: 0.4, cancelCooldown: 4, recover: 0.3,
                duration: 5,            // 升空 5 秒
                radius: 110,            // 鞭子打得到 110 px（穿牆）
                whips: 2,               // 每一輪 2 條鞭，各打一個人
                interval: 0.3,          // 每 0.3 秒一輪
                damage: 20,             // 每鞭 20
                stun: 0,
                moveMult: 0.6,          // 升空時移速 ×0.6
                taken: 0.5,             // 升空時受到的傷害 ×0.5
                icon: ['r.........r.', '.r...r...r..', '..r..r..r...', '..r..r..r...', '...r.r.r....', '...rRrRr....', '....RRR.....', '...rRkRr....', '..r.RRR.r...', '.r...r...r..', 'r....r....r.', '.....r......']
              },
              {
                kind: 'pikes', name: '環列儀仗', en: 'Ringed Honor Guard', color: '#ffd0d6',
                desc: '按一下開始蓄力 3 秒，接著升空 4 秒：周身凝出一圈硬血長槍，每 0.5 秒以自己為圓心往外射出 12 支，每支 28 傷害、貫穿敵人。升空時受到的傷害減半。蓄力中按右鍵取消。',
                cooldown: 24,
                charge: 3, chargeMoveMult: 0.4, cancelCooldown: 4, recover: 0.3,
                duration: 4,            // 升空 4 秒（一共 8 輪）
                count: 12,              // 一圈 12 支
                interval: 0.5,          // 每 0.5 秒一輪
                spin: 15,               // 每一輪整圈轉 15°（上一輪的空隙這一輪補上）
                damage: 28,             // 每支 28
                speed: 360, range: 240, knockback: 60,
                moveMult: 0.6, taken: 0.5,
                icon: ['.....ww.....', '.w...rr...w.', '..r..rr..r..', '...r.rr.r...', '....rrrr....', 'wrrrrkkrrrrw', 'wrrrrkkrrrrw', '....rrrr....', '...r.rr.r...', '..r..rr..r..', '.w...rr...w.', '.....ww.....']
              },
              {
                kind: 'lash', name: '暴政', en: 'Tyranny', color: '#f2c037', grand: true,
                desc: '「苛政」的強化版。蓄力 3 秒後升空 6 秒：每 0.22 秒抽打 160 px 內的 4 名敵人，每鞭 30 傷害。蓄力中按右鍵取消。',
                cooldown: 40,
                charge: 3, chargeMoveMult: 0.4, cancelCooldown: 4, recover: 0.3,
                duration: 6,            // 升空 6 秒
                radius: 160,            // 160 px
                whips: 4,               // 每一輪 4 條鞭
                interval: 0.22,
                damage: 30,             // 每鞭 30
                stun: 0,
                moveMult: 0.6, taken: 0.5,
                icon: ['.y..y..y..y.', '.yyyyyyyyyy.', 'r.yyyyyyyy.r', '.r...rr...r.', '..r..rr..r..', 'r..r.rr.r..r', '.r..rRRr..r.', '..rrRkkRrr..', '.r..rRRr..r.', 'r..r.rr.r..r', '..r..rr..r..', '.r...rr...r.']
              }
            ]
          }
        ]
      }
    },
    /*
     * 品牌經理（V0.9.5，測試用角色，test: true；開啟方式和利刃一樣）。之後同一筆資料要做成 Boss 模式的 Boss、最後削數值轉成正式角色，
     * 所以能力全部寫成通用欄位（domain / oath / announce、技能 kind verdict / impale / crusade / sever、技能的 evolve、武器的 slam），
     * 伺服器邏輯集中在 server/brandmgr.js，只看欄位和 kind、不看角色 id。轉成正式角色：拿掉 test: true、把數字改小。
     * 半人馬式的四足：高瘦的黑色重甲、金線、全身發金光；手持比人還高的雙頭巨錘（專屬武器「巨錘」，shared/weapons.js）。角色圖是俯視的 48×48。
     */
    {
      id: 'brandmgr', name: '品牌經理', en: 'Brand Manager', test: true,
      desc: '測試用角色。半人馬式的四足：高瘦的黑色重甲上半身，後面拖著披著金線黑布的後半身和四條腿；甲片邊緣一道道金線，全身的輪廓發著金光、不時竄出細小的電弧。頭冠兩根長尖角、兩側伸出彎曲的枝角，眼睛是兩點金光，破碎的黑披風和下襬往後飄。手持比人還高的雙頭巨錘。',
      stats: { hp: 300, speed: 104 },                    // 生命 300；移速 = 基礎 80 × 1.3（+30%）
      weapons: ['maul'],                                 // 專屬武器「巨錘」：沒打中人就砸在地上，衝擊波沿著揮擊方向往前延伸（數值在 shared/weapons.js）
      announce: true,                                    // 施放技能時畫面上顯示技能名稱
      look: {
        knight: true, cape: true,
        coat: '#1b1a22',                                 // 甲：黑
        accent: '#f2c037',                               // 甲片邊緣的金線、頭冠、錘頭的金飾
        glow: '#ffd84a',                                 // 全身輪廓的金光、電弧、腳下的神域光圈
        lining: '#2a2418', skin: '#3a3742', hair: '#f2c037', boots: '#121116', pack: '#1b1a22'
      },
      // 被動「保存的使命」：每次出生有 1 層「保存神域」，每擊殺一名敵人 +1 層，最多 3 層；每層讓傷害、攻速、移速、生命上限、攻擊範圍各 +20%
      domain: {
        name: '保存的使命', en: 'Mission of Preservation', stack: '保存神域', color: '#ffd84a',
        desc: '每次出生或重生時獲得 1 層「保存神域」，每擊殺一名敵人再多 1 層，最多 3 層，死亡後重置。每一層讓造成的傷害、攻擊速度、移動速度、生命上限、攻擊範圍各 +20%。疊到 3 層時，C 換成強化版。',
        start: 1,               // 每次出生或重生時有 1 層
        kill: 1,                // 每擊殺一名敵人 +1 層
        max: 3,                 // 最多 3 層
        damage: 0.2,            // 每一層：造成的傷害 +20%（固定傷害不加）
        attackSpeed: 0.2,       //         攻擊速度 +20%（巨錘兩次揮擊的間隔 ÷ 1.2 / 1.4 / 1.6）
        move: 0.2,              //         移動速度 +20%
        hp: 0.2,                //         生命上限 +20%（300 → 360 / 420 / 480；提高的那一刻現有生命也加上同樣的量）
        range: 0.2              //         攻擊範圍 +20%（巨錘揮擊的距離、砸地衝擊波的長度、衝鋒時每一錘的距離）
      },
      // 被動「黑之誓約」：每次出生有 25 層「漆黑之神的加護」；每有 10 層，攻擊時就額外追加一次釘子追擊
      oath: {
        name: '黑之誓約', en: 'Black Covenant', stack: '漆黑之神的加護', color: '#f2c037',
        desc: '每次出生或重生時獲得 25 層「漆黑之神的加護」，每釋放一次強化版的 C 再多 25 層，最多 100 層，死亡後重置。每有 10 層，攻擊時就額外追加一次釘子追擊：黑金色的釘子從空中浮現，追著目標釘下去。普通攻擊每一次都觸發，技能每一次施放只觸發一次。',
        start: 25,              // 每次出生或重生時有 25 層（追擊 2 次）
        max: 100,               // 最多 100 層（追擊 10 次）
        per: 10,                // 每 10 層多一次追擊
        damage: 10,             // 每一根釘子 10 傷害（吃「保存神域」的傷害加成；盾擋不住、不暴擊、不擊退）
        delay: 0.3,             // 命中之後 0.3 秒第一根釘下去
        interval: 0.07,         // 之後每 0.07 秒一根
        leash: 420,             // 目標跑到 420 px 以外就追不到
        markTime: 8,            // V0.10.1：「釘的標記」留 8 秒（約定之錘第 2 階的巨錘、Q「啟示」會刻上去）
        markBonus: 0.5          //          釘子追擊釘在被標記的敵人身上：傷害 +50%，而且優先飛向被標記的敵人
      },
      // V0.10.1 被動「約定之錘」：帶有保存神域時，每 10 秒獲得「保存神域層數 × 5」層的「保存」，最多 30 層；每 10 層巨錘升一階
      relic: {
        name: '約定之錘', en: 'Hammer of the Covenant', stack: '保存', color: '#ffd84a',
        desc: '帶有「保存神域」時，每 10 秒獲得「保存神域層數 × 5」層的「保存」，最多 30 層，死亡後重置。每 10 層，巨錘的外觀和效果就提升一階。',
        every: 10,              // 每 10 秒給一次（從出生開始算）
        per: 5,                 // 每一次給「保存神域現在幾層 × 5」層
        max: 30,                // 最多 30 層
        step: 10,               // 每 10 層升一階
        tiers: [
          { name: '裂錘', note: '錘頭裂開，縫隙透出金光。砸地的衝擊波寬 +60%、遠 +40%。', slamWidth: 1.6, slamRange: 1.4 },
          { name: '環釘', note: '錘頭變大，金釘環繞錘身飛轉。巨錘打中的敵人被刻上「釘的標記」8 秒。', mark: true },
          { name: '神錘', note: '巨錘完全展開成黑金交織的巨型神錘。每次揮擊不論有沒有打中人都放出衝擊波，沿路的地面竄出金釘（衝擊波傷害 +50%）。', always: true, slamDamage: 1.5 }
        ]
      },
      // V0.10.1 被動「保存神域的宣告」：保存神域 3 層時受到致命傷不會死，立刻自動施放同名技能；觸發後降回 1 層，每條命一次
      laststand: {
        name: '保存神域的宣告', en: 'Proclamation of the Preserved Domain', color: '#fff2a8',
        desc: '「保存神域」3 層時受到致命傷，不會死，而是立刻自動施放同名技能（不看冷卻），神域結束以前生命鎖在 1 點以上。觸發後「保存神域」降回 1 層，每條命只有一次。',
        at: 3,                  // 保存神域要有 3 層（自己的神域裡「視為 3 層」的不算）
        drop: 1,                // 觸發後降回 1 層
        uses: 1,                // 每條命 1 次
        kind: 'proclaim'        // 自動施放哪一種技能
      },
      // 主動技能：兩套，按 X 切換（同一格的兩招共用冷卻，層數共用）。第一套是 V0.9.5 原本的三招，第二套是 V0.10.1 追加的
      sets: { name: '錘式', swap: 0.3, list: [{ name: '征伐', en: 'Crusade', color: '#ffd84a', skills: [{
        // Q：「審判！」——伸手，在準心位置的小圓形範圍內降下大量金釘
        kind: 'verdict', name: '審判！', en: 'Judgment!', color: '#ffd84a',
        desc: '伸手指向準心的位置（最遠 260 px，可以隔著牆），地上先浮現金色的預警圈，0.5 秒後大量金釘從天而降：半徑 42 px 的圈裡，10 波、每波 9 傷害（一共 90，約 0.8 秒下完）。',
        cooldown: 8,            // 冷卻秒數（從伸手開始算）
        range: 260,             // 圓心最遠 260 px
        radius: 42,             // 釘雨的半徑
        cast: 0.35,             // 伸手的動作 0.35 秒（這段時間不能動）
        warn: 0.5,              // 預警 0.5 秒之後第一波才落下
        nails: 10,              // 一共 10 波
        interval: 0.09,         // 每一波隔 0.09 秒
        damage: 9,              // 每一波打圈裡每個敵人 9
        stun: 0,
        walls: false,           // 從天上落下來：可以放在牆後
        recover: 0.1,
        icon: ['..y...y...y.', '..y...y...y.', '..Y.y.Y.y.Y.', '....y...y...', '.y..Y...Y.y.', '.y........y.', '.Y..yyyy..Y.', '..yy....yy..', '.y..wwww..y.', '.y.w....w.y.', '..yy....yy..', '....yyyy....']
      }, {
        // E：「釘啊，伸長吧」——伸手指定一名敵人，金釘從地面伸長把他釘住；隨後騰空躍起朝他砸下巨錘，落地有範圍衝擊
        kind: 'impale', name: '釘啊，伸長吧', en: 'Nail, Extend', color: '#ffd84a',
        desc: '伸手指定準心附近（離準心 70 px 內、離自己 240 px 內、中間沒有牆）的一名敵人：0.45 秒後金釘從他腳下伸長，把他刺穿（30 傷害）並釘在原地 1.8 秒（不能移動、不能放技能）。隨後騰空躍起（0.6 秒，這段時間打不到），朝他砸下巨錘：落地半徑 62 px 的衝擊，圓心 90、邊緣 45 傷害，擊飛並暈眩 0.5 秒。準心附近沒有目標就不發動、不進冷卻。',
        cooldown: 12,           // 冷卻秒數（從伸手開始算）
        range: 240,             // 目標離自己最遠 240 px
        pick: 70,               // 目標離準心最遠 70 px
        walls: true,            // 中間隔著牆不能發動
        warn: 0.45,             // 預警 0.45 秒之後釘子才刺出來
        track: true,            // 預警跟著目標走（Boss 版可以改成 false：釘在發動當下的位置，走開就躲得掉）
        nailRadius: 16,         // track 是 false 時，釘子刺到多大的範圍
        nailDamage: 30,         // 釘子的傷害
        pin: 1.8,               // 釘住 1.8 秒
        leapTime: 0.6,          // 躍起到落地 0.6 秒
        landDist: 14,           // 落在離目標 14 px 的地方
        slamRadius: 62,         // 落地衝擊的半徑
        slamFull: 22,           // 這個半徑以內吃滿傷害
        slamDamage: 90,         // 圓心的傷害
        slamDamageMin: 45,      // 邊緣的傷害
        slamKnockback: 380,
        slamStun: 0.5,
        recover: 0.4,           // 落地後的硬直
        icon: ['.....yy.....', '.....yy.....', '....kyyk....', '...kkyykk...', '...kkyykk...', '....kyyk....', '....kyyk....', '...k.yy.k...', '..k..yy..k..', '.....yy.....', '.yyyyyyyyyy.', 'YYYYYYYYYYYY']
      }, {
        // C：「神之旨意及價值與吾等同在」——朝準心方向衝鋒，沿路不斷揮落重錘，打擊前方扇形範圍內的敵人
        kind: 'crusade', name: '神之旨意及價值與吾等同在', en: 'The Divine Will and Worth Are With Us', color: '#ffd84a',
        desc: '舉錘 0.3 秒（路徑先顯示金色預警），接著朝準心方向衝鋒 190 px，沿路每 0.16 秒揮落一錘：打身前 40 px、130° 扇形內的敵人，每錘 28 傷害並往前推。撞到牆就停。',
        cooldown: 12,           // 冷卻秒數（從舉錘開始算；和強化版共用冷卻）
        windup: 0.3,            // 舉錘 0.3 秒
        distance: 190,          // 衝 190 px
        speed: 300,             // 衝鋒速度
        strikeEvery: 0.16,      // 每 0.16 秒一錘（衝完整段 4 錘）
        strikeRange: 40,        // 每一錘打身前 40 px
        strikeArc: 130,         // 130° 的扇形
        strikeDamage: 28,
        strikeKnockback: 70,    // 把人往前推（才會一路被打）
        strikeStun: 0.1,
        recover: 0.3,
        icon: ['........yyyy', '.......ykkky', 'y.....yykkky', '.y...yy.yyyy', 'y...yy......', '.y.yy.......', '..yy....y...', '.yy....y.y..', 'yy....y.....', 'y....y.y....', '....y.......', '............'],
        // 強化 C（保存神域 3 層時取代 C）：「幾度揮落，吾將斷絕汝之誕生」——先降下一排金釘釘住前方扇形內的敵人，接著衝鋒連續揮錘，最後高高躍起全力砸下一擊
        evolve: {
          at: 3,                  // 保存神域 3 層
          kind: 'sever', name: '幾度揮落，吾將斷絕汝之誕生', en: 'Blow After Blow, I Sever Thy Birth', color: '#fff2a8',
          desc: '「保存神域」3 層時取代 C。先朝準心方向降下一排金釘（預警 0.5 秒）：前方 170 px、80° 扇形內的敵人各受 20 傷害並被釘住 2.4 秒。接著衝鋒 210 px，沿路每 0.13 秒一錘、每錘 30 傷害。最後高高躍起（0.85 秒，這段時間打不到），全力砸下：半徑 120 px，圓心 220、邊緣 110 傷害，擊飛並暈眩 1 秒。每釋放一次獲得 25 層「漆黑之神的加護」。',
          cooldown: 16,           // 強化版的冷卻（和原本的 C 記在同一格）
          pinWarn: 0.5,           // 預警 0.5 秒之後一排釘子落下
          pinRange: 170,          // 前方 170 px
          pinArc: 80,             // 80° 的扇形
          pinDamage: 20,
          pinTime: 2.4,           // 釘住 2.4 秒
          windup: 0.25,           // 釘子落下之後舉錘 0.25 秒
          distance: 210,
          speed: 320,
          strikeEvery: 0.13,      // 每 0.13 秒一錘（衝完整段 6 錘）
          strikeRange: 44,
          strikeArc: 140,
          strikeDamage: 30,
          strikeKnockback: 60,
          strikeStun: 0.1,
          leapWait: 0.15,         // 衝完之後停 0.15 秒才躍起
          leapTime: 0.85,         // 躍起到落地 0.85 秒
          leapDist: 20,           // 往前跳 20 px（衝鋒不會穿過敵人，所以大約就砸在被頂著打的那個人身上）
          slamRadius: 120,        // 落地那一擊的半徑
          slamFull: 40,
          slamDamage: 220,        // 圓心的傷害
          slamDamageMin: 110,     // 邊緣的傷害
          slamKnockback: 520,
          slamStun: 1,
          oathGain: 25,           // 每釋放一次，「漆黑之神的加護」+25 層
          recover: 0.6,
          icon: ['.yyyyyy.....', '.ykkkky..y..', '.ykkkky..y..', '.yyyyyy..Y..', '...yy.......', '...yy...y...', '...yy...y...', '...yy...Y...', '.w.yy.w.....', '..wyyw..w...', 'yyYwwYyyyyyy', 'Y.Y..Y.Y..Y.']
        }
      }] }, { name: '保存', en: 'Preservation', color: '#fff2a8', skills: [{
        // 第二套 Q：「啟示」——巨錘敲擊地面，一圈金色衝擊波向四周擴散，使周圍所有敵人緩速 90%（3 秒），並刻上釘的標記
        kind: 'revelation', name: '啟示', en: 'Revelation', color: '#ffd84a',
        desc: '舉錘 0.35 秒（地上先顯示金色預警），敲擊地面：一圈金色衝擊波向四周擴散到 130 px（牆擋得住），掃到的敵人受到 20 傷害、移動速度 −90%（3 秒），並被刻上「釘的標記」8 秒。',
        cooldown: 10,           // 冷卻秒數（從舉錘開始算）
        cast: 0.35,             // 舉錘到敲下去 0.35 秒
        radius: 130,            // 衝擊波擴散到 130 px
        speed: 560,             // 擴散的速度（0.23 秒到底）
        damage: 20,
        slow: 0.9,              // 移動速度 −90%
        slowTime: 3,            // 3 秒
        mark: true,             // 刻上釘的標記
        walls: true,            // 牆擋得住
        recover: 0.3,
        icon: ['.....kk.....', '....kyyk....', '....kyyk....', '.....yy.....', '.....yy.....', '.....yy.....', '..y..yy..y..', '.y...YY...y.', 'y..yyyyyy..y', 'y.y......y.y', '.y.yyyyyy.y.', '..yy....yy..']
      }, {
        // 第二套 E：「誓約」——以錘抵地立誓，消耗 10 層漆黑之神的加護。8 秒內受到的傷害 −40%、不會被打斷，釘子追擊命中時回復生命
        kind: 'vow', name: '誓約', en: 'Vow', color: '#f2c037',
        desc: '以錘抵地立誓，消耗 10 層「漆黑之神的加護」（不夠 10 層不能用）。8 秒內受到的傷害 −40%、不會被打斷（不會被擊退、暈眩、釘住、沉默），釘子追擊每命中一根回復 8 生命。',
        cooldown: 20,           // 冷卻秒數（從立誓開始算）
        cast: 0.4,              // 立誓的動作 0.4 秒（效果從按下去的那一刻就開始）
        cost: 10,               // 消耗 10 層漆黑之神的加護
        duration: 8,            // 持續 8 秒
        taken: 0.6,             // 受到的傷害 ×0.6（−40%；固定傷害不減）
        heal: 8,                // 每一根釘子追擊命中回復 8 生命
        recover: 0.1,
        icon: ['...yyyyyy...', '..y......y..', '.y..kyyk..y.', 'y...kyyk...y', 'y....yy....y', 'y....yy....y', 'y..w.yy.w..y', 'y....yy....y', '.y...yy...y.', '..y..YY..y..', '...yyyyyy...', '....Y..Y....']
      }, {
        // 第二套 C：「保存神域的宣告」——把巨錘插進地面，展開巨大的黑金神域 8 秒
        kind: 'proclaim', name: '保存神域的宣告', en: 'Proclamation of the Preserved Domain', color: '#fff2a8',
        desc: '把巨錘插進地面（0.6 秒，地上先顯示金色預警），展開半徑 150 px 的黑金神域 8 秒。神域裡的敵人移動速度 −35%，每 0.45 秒有一波金釘從天而降（對準裡面每個敵人當下的位置，另外隨機落 3 根；每根 14 傷害，落下前 0.45 秒有預警）。自己在神域裡視為「保存神域」3 層。結束時拔起巨錘，地上的金釘和敵人身上的釘的標記同時引爆：神域裡的敵人各受 70 傷害，身上有釘的標記的敵人再受 60。',
        cooldown: 30,           // 冷卻秒數（從插錘開始算）
        cast: 0.6,              // 插錘的動作 0.6 秒
        radius: 150,            // 神域的半徑
        duration: 8,            // 留 8 秒
        slow: 0.35,             // 裡面的敵人移動速度 −35%
        stacks: 3,              // 自己在裡面視為保存神域 3 層
        nailEvery: 0.45,        // 每 0.45 秒一波金釘
        nailWarn: 0.45,         // 每一根落下前預警 0.45 秒
        nailRadius: 15,         // 每一根打半徑 15 px
        nailDamage: 14,
        nailMax: 6,             // 每一波最多對準 6 個敵人
        nailExtra: 3,           // 每一波另外隨機落 3 根
        burstDamage: 70,        // 結束時神域裡的敵人各受 70
        markDamage: 60,         // 結束時身上有釘的標記的敵人再受 60
        burstWarn: 1,           // 結束前 1 秒整片神域亮出引爆的金色預警
        recover: 0.25,
        icon: ['....yyyy....', '..yy....yy..', '.y..kyyk..y.', 'y...kyyk...y', 'y....yy....y', 'y.y..yy..y.y', 'y....yy....y', 'y..y.yy.y..y', '.y...YY...y.', 'YyyyyYYyyyyY', '.Y.Y.YY.Y.Y.', '............']
      }] }] }
    }
    /*
     * 範例（拿掉註解就會多一個角色，大廳會自動出現；新角色只能加在最後）：
     * {
     *   id: 'runner', name: '快腿', en: 'Runner', desc: '血比較薄，但跑得快、體力多。拿手槍和拳頭。',
     *   stats: { hp: 85, speed: 88, stamina: 130 },
     *   weapons: ['pistol', 'fists'],                      // 原本的武器資料都能直接用
     *   look: { head: 'cap', accent: '#3fd2c8', build: 0.9 },
     *   skills: [
     *     { kind: 'dash', name: '滑步', en: 'Slide', desc: '往瞄準方向滑出一段距離，不造成傷害。', cooldown: 6, distance: 90, speed: 480 },   // Q
     *     'rush',                                          // E：沿用 V0.2 的拳頭技能「超速」
     *     'execute'                                        // C：沿用 V0.3 的「全員——處刑！」
     *   ]
     * }
     */
  ];

  /*
   * ==================================================================
   * Boss 模式的 Boss 與小怪（V0.10）。Boss 是「照某個角色改」的：derive(原本的角色 id, 要改的欄位) 把原本那一筆複製一份、只蓋掉寫出來的欄位，
   * 所以外觀、招式的效果都和測試用角色同一份，之後調整原本的角色，Boss 沒寫的欄位會跟著變；要分開就在這裡寫出來。
   *   物件一層一層合併；清單要改其中一項就寫成 { 0: {…}, 2: {…} }（索引）；寫 null = 拿掉那個欄位。
   *
   * Boss 多的欄位：
   *   base   照哪個角色改的（可以拿那個角色的專屬武器）
   *   boss   { epithet 稱號底下那一行、brief 大廳的說明、tips 打法提示、color / dark 血條的顏色、size 畫多大（1 = 原本的大小）、phases 階段 }
   *   phases 由上往下 at 越來越低（生命剩多少比例時進入；第一個一定是 1）。每一階段：
   *     skills  這個階段會用的招式（技能的 kind；'lash+' = 強化版；'flight' = 空白鍵的飛行）。沒寫的就不會用
   *     gap     放完一招之後最少、最多隔幾秒才放下一招（這段時間只會走路和普攻，是打牠的空檔）
   *     dealt   造成的傷害倍率（原本的數字是照「數值不用平衡」寫的，玩家只有 70 ~ 150 生命，所以要打折）
   *     taken   受到的傷害倍率        speed / attack  移動速度、攻擊速度的倍率
   *     volley  「審判！」這一類指定地點的招式同時對準幾個人（1 = 只對準目標）
   *     domain  「保存神域」換成幾層（品牌經理）
   *     relic   進入這個階段時「保存」（被動 relic）至少有幾層（V0.10.1；不夠就補到這個數字——每過一個階段巨錘升一階）
   *     minions { char 哪一種小怪、first 進入階段時一次幾隻、n 之後每一批幾隻（每多一名玩家 +0.34）、every 每隔幾秒一批、max 這一種場上最多幾隻 }
   * 兩隻 Boss 共用的規則（人數、復活次數、時限、換階段的演出）在 shared/modes.js 的 boss。
   * ==================================================================
   */
  function clone(o) {
    if (Array.isArray(o)) return o.map(clone);
    if (o && typeof o === 'object') { var r = {}; for (var k in o) if (o.hasOwnProperty(k)) r[k] = clone(o[k]); return r; }
    return o;
  }
  function merge(a, b) {
    for (var k in b) if (b.hasOwnProperty(k)) {
      var v = b[k];
      if (v === null) { if (Array.isArray(a)) a[k] = null; else delete a[k]; }
      else if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') merge(a[k], v);
      else a[k] = clone(v);
    }
    return a;
  }
  function derive(id, over) {
    // V0.10.1：分兩次合併——原本先把 over 併進 { base, test, npc } 再併到角色上，over 裡寫 null（拿掉那個欄位）的在第一次就不見了
    for (var i = 0; i < CHARACTERS.length; i++) if (CHARACTERS[i].id === id) return merge(merge(clone(CHARACTERS[i]), { base: id, test: false, npc: true }), over);
    throw new Error('derive：找不到角色 ' + id);
  }
  CHARACTERS.push(
    // Boss「血宴君王」：遠近都打得到，靠吸血和血跡越打越強；兩招會抓住一個人（血繭、處決），隊友要在時間內打出足夠的傷害把人救下來
    derive('sovereign', {
      id: 'boss_sovereign', en: 'Bloodfeast Monarch (Boss)',
      desc: 'Boss 模式的 Boss。照測試用角色「血宴君王」改的：血厚很多、傷害打折、大招有預警，分三個階段。',
      stats: { hp: 4200, speed: 72, hitR: 14 },
      resist: { name: '王權', en: 'Sovereignty', desc: '不會被擊退、暈眩、打出硬直；抓取類的招式打得到牠、控制不住牠。', knockback: 0, stun: 0, flinch: 0 },
      announce: true,                                                             // 出招時畫面上打出招式的名字
      overflow: { max: 100 },
      undying: { at: 0.12, time: 3, radius: 120, dps: 22, cooldown: 6000 },       // 快死的時候撐一次：3 秒打不死、抽 120 px 內每個人的血（離遠一點牠就回不了血）
      harvest: { per: 0.015, stainLife: 8, reach: 20, kill: 4 },                  // 走過血跡會疊血稅；疊滿就處決一個人
      flight: { cooldown: 7, range: 170, speed: 330, burstRadius: 54, burstDamage: 45, recover: 0.5 },
      fury: { dealt: 1 },
      investiture: {
        time: 3.2, radius: 190,
        desc: '「血稅」疊滿 20 層時把 190 px 內最近的一名玩家釘在半空中，3.2 秒後處決。隊友在那之前打出足夠的傷害就能把人救下來。只剩一個人站著的時候不會用。'
      },
      sets: {
        swap: 0.1,
        list: {
          0: { skills: {
            0: { cooldown: 11, range: 170, speed: 380, damage: 80, harvest: 3, whiffCooldown: 5 },                       // 御膳
            1: { cooldown: 26, range: 220, duration: 4, damage: 130, slay: false, shell: false, rescue: true, whiffCooldown: 8,
                 desc: '朝準心方向伸出血絲，把第一名敵人纏進血繭。4 秒後血繭爆開造成重傷；隊友在那之前打出足夠的傷害就能把人救下來（Boss 這段時間不能動，也不是無敵）。' },      // 繭中謁見
            2: { cooldown: 20, charge: 1.5, chargeMoveMult: 0, duration: 3.6, range: 280, dps: 64, turn: 34, push: 110, moveMult: 0, recover: 0.8 }      // 傾杯成河
          } },
          1: { skills: {
            0: { cooldown: 20, charge: 1.6, duration: 4, radius: 105, damage: 18, taken: 0.8, moveMult: 0.7, recover: 0.8 },      // 苛政
            1: { cooldown: 20, charge: 1.4, duration: 3.6, count: 12, speed: 170, range: 260, interval: 0.6, damage: 34, taken: 0.8, moveMult: 0, recover: 0.8 },      // 環列儀仗：槍飛得慢，看得到空隙可以鑽
            2: { cooldown: 38, charge: 2.4, duration: 5, radius: 150, whips: 3, interval: 0.26, damage: 24, taken: 0.8, moveMult: 0.5, recover: 1.2 }      // 暴政
          } }
        }
      },
      boss: {
        epithet: '長夜之主', color: '#e5484d', dark: '#5a0c18', size: 1.25,
        brief: '遠近都打得到，靠吸血回復、踩過血跡越打越強。會抓住落單的人——隊友要把他救下來。',
        tips: ['地上的血跡別讓牠踩到，疊滿會處決一個人', '有人被血繭或金冠釘住時，全隊集火 Boss 才救得回來', '升空前地上會亮出範圍，走出圈外就打不到'],
        phases: [
          { at: 1, name: '入席', line: '諸位，請入座。今夜由你們斟滿。', skills: ['feed', 'torrent', 'flight'], gap: [2.4, 3.6], dealt: 0.25, speed: 1, attack: 0.45 },
          { at: 0.66, name: '斟血', line: '杯還沒有滿。', skills: ['feed', 'torrent', 'flight', 'cocoon', 'lash', 'pikes'], gap: [2, 3], dealt: 0.26, speed: 1.08, attack: 0.5,
            minions: { char: 'bloodling', first: 2, n: 1, every: 16, max: 4 } },
          { at: 0.33, name: '長夜', line: '那麼——長夜不必再有黎明。', skills: ['feed', 'torrent', 'flight', 'cocoon', 'pikes', 'lash+'], gap: [1.5, 2.4], dealt: 0.27, speed: 1.16, attack: 0.55,
            minions: { char: 'bloodling', first: 3, n: 2, every: 14, max: 6 } }
        ]
      }
    }),
    // Boss「品牌經理」：貼身的重錘手，每一招都先亮出金色預警；每過一個階段「保存神域」多一層，第三階段 C 換成強化版
    derive('brandmgr', {
      id: 'boss_brandmgr', title: '神域的守門人', en: 'Brand Manager (Boss)',
      desc: 'Boss 模式的 Boss。照測試用角色「品牌經理」改的：血厚很多、傷害打折、預警比較久，分三個階段。',
      stats: { hp: 4400, speed: 78, hitR: 14 },
      resist: { name: '重甲', en: 'Heavy Plate', desc: '不會被擊退、暈眩、打出硬直；抓取類的招式打得到牠、控制不住牠。', knockback: 0, stun: 0, flinch: 0 },
      domain: { start: 1, kill: 0, max: 3, damage: 0.08, attackSpeed: 0.1, move: 0.08, hp: 0, range: 0.12 },      // 層數 = 第幾階段（見 phases 的 domain）
      oath: { start: 10, max: 50, damage: 10, delay: 0.45, interval: 0.12, markBonus: 0.2 },      // V0.10.1：釘在被標記的人身上 +20%（玩家版 +50%）
      // V0.10.1：Boss 也有測試用角色追加的東西（使用者：「Boss 版也要加」）——被動「約定之錘」「保存神域的宣告」、釘的標記、第二套技能組。
      // 約定之錘：「保存」累積得比玩家版慢（每 15 秒給「神域層數 × 1」），但進入第二、三階段時至少有 10、20 層（見 phases 的 relic）——
      // 所以每過一個階段巨錘升一階，第三階段拖太久會升到最後一階「神錘」。三階的效果比玩家版弱一點
      relic: {
        every: 15, per: 1,
        tiers: {
          0: { note: '錘頭裂開，縫隙透出金光。砸地的衝擊波寬 +40%、遠 +30%。', slamWidth: 1.4, slamRange: 1.3 },
          2: { note: '巨錘完全展開成黑金交織的巨型神錘。每次揮擊不論有沒有打中人都放出衝擊波。', slamDamage: 1 }
        }
      },
      // 保存神域的宣告（被動）：第三階段（神域 3 層）被打到沒血的時候不會倒下——自動展開神域，神域結束以前生命鎖在 1。撐過那幾秒再補一下才算打倒
      laststand: { desc: '第三階段被打到沒有生命時不會倒下，而是立刻展開神域：神域結束以前生命鎖在 1 點。撐過去、再打牠一下才算打倒。一場一次。' },
      sets: {
        swap: 0.1,
        list: {
          0: { skills: {
            0: { cooldown: 7, warn: 0.95, radius: 44, nails: 8, damage: 10, range: 300 },                              // 審判！
            1: { cooldown: 13, warn: 0.85, track: false, nailRadius: 22, pin: 1.6, leapTime: 0.9, slamRadius: 66, slamDamage: 90, slamDamageMin: 45, recover: 1,
                 desc: '金釘從目標腳下刺出來——位置在發動的那一刻就固定，看到預警走開就躲得掉。釘中的人被固定 1.6 秒，隨後牠騰空躍起砸下巨錘。' },      // 釘啊，伸長吧
            2: { cooldown: 12, windup: 0.75, distance: 210, speed: 270, strikeDamage: 30, recover: 1,                    // 神之旨意及價值與吾等同在
                 evolve: { cooldown: 17, pinWarn: 1, pinTime: 1.8, windup: 0.5, leapTime: 1.1, slamRadius: 115, slamDamage: 200, slamDamageMin: 90, oathGain: 10, recover: 1.4 } }      // 幾度揮落，吾將斷絕汝之誕生
          } },
          1: { skills: {
            // 啟示：舉錘比較久（看到預警來得及走出圈外），緩速比玩家版輕（被緩速 90% 就躲不掉下一招了）
            0: { cooldown: 16, cast: 0.9, radius: 120, speed: 420, damage: 30, slow: 0.4, slowTime: 2, recover: 0.9,
                 desc: '舉錘 0.9 秒（地上先亮出金色預警），敲擊地面：一圈衝擊波擴散到 120 px。掃到的人受傷、移動速度 −40%（2 秒），並被刻上「釘的標記」。看到預警走出圈外就躲得掉。' },
            // 誓約：要有 20 層加護才會用（第三階段放過「幾度揮落」之後），減傷比玩家版少、時間短
            1: { cooldown: 32, cast: 0.6, cost: 10, duration: 5, taken: 0.8, heal: 30, recover: 0.6,
                 desc: '以錘抵地立誓，消耗 10 層「漆黑之神的加護」。5 秒內受到的傷害 −20%，釘子追擊每命中一根回復 30 生命。' },
            // 保存神域的宣告：插錘比較久、神域小一點短一點；金釘落得慢、預警久；結束前 1.5 秒整片亮出引爆的預警——走出去就沒事
            2: { cooldown: 42, cast: 1.1, radius: 130, duration: 6, slow: 0.15, nailEvery: 0.7, nailWarn: 0.85, nailRadius: 16, nailDamage: 24, nailMax: 3, nailExtra: 2,
                 burstDamage: 60, markDamage: 40, burstWarn: 1.5, recover: 1,
                 desc: '把巨錘插進地面（1.1 秒，地上先亮出金色預警），展開半徑 130 px 的神域 6 秒：裡面的人移動速度 −15%，每 0.7 秒一波金釘對準裡面最多 3 個人腳下（落下前 0.85 秒有預警，走開就躲得掉）。結束前 1.5 秒整片神域亮出預警，接著引爆——走出神域就沒事；身上有釘的標記的人不管在哪裡都會被炸到。' }
          } }
        }
      },
      boss: {
        epithet: '保存的使命', color: '#f2c037', dark: '#4a3a10', size: 1.25,
        brief: '貼身的重錘手，每一招出手前地上都會亮出金色預警。每過一個階段神域多一層、巨錘升一階，最後會用全場最重的一擊；打到沒血還會展開神域撐最後一次。',
        tips: ['金色預警亮起來就走開，放完招牠會停一下，那是反擊的時機', '揮錘落空會砸出往前的衝擊波，別站在牠正前方', '第三階段先降一排釘子再衝鋒，被釘住就躲不掉後面的重擊',
          '牠展開神域的時候往外走：裡面金釘不斷落下，結束時整片引爆', '最後牠不會馬上倒下——撐過神域的那幾秒，再補一下'],
        phases: [
          { at: 1, name: '宣告', line: '本品牌，不接受退貨。', skills: ['verdict', 'crusade', 'revelation'], gap: [2.2, 3.4], dealt: 0.29, speed: 1, attack: 0.6, volley: 1, domain: 1 },
          { at: 0.66, name: '保存', line: '保存。一切，都將被保存。', skills: ['verdict', 'crusade', 'impale', 'revelation', 'proclaim'], gap: [1.8, 2.8], dealt: 0.3, speed: 1.02, attack: 0.62, volley: 2, domain: 2, relic: 10,
            minions: { char: 'nailsworn', first: 2, n: 1, every: 18, max: 3 } },
          { at: 0.33, name: '斷絕', line: '那麼，由我親手落下最後一釘。', skills: ['verdict', 'impale', 'sever', 'crusade', 'revelation', 'proclaim', 'vow'], gap: [1.4, 2.2], dealt: 0.31, speed: 1.04, attack: 0.65, volley: 3, domain: 3, relic: 20,
            minions: { char: 'nailsworn', first: 2, n: 2, every: 16, max: 5 } }
        ]
      }
    }),
    // 兩種小怪：照喪屍模式的「特殊感染者」改的（同一套走路、撲擊），血少、一兩下就倒；倒下會掉東西給角色的擊殺類效果用（算擊殺）
    derive('infected', {
      id: 'bloodling', name: '血僕', en: 'Bloodling',
      desc: '血宴君王從血泊裡喚起來的僕從：跑得快、血很少，會直撲過來。',
      stats: { hp: 30, speed: 88 },
      look: { skin: '#c9a0a4', hair: '#5a0c18', accent: '#ff2a3c', coat: '#6e1020', boots: '#1c0c12', pack: '#3a0c16' },
      skills: { 0: { name: '撲咬', en: 'Lunge', damage: 10, cooldown: 3.4, recover: 0.6 } }
    }),
    derive('infected', {
      id: 'nailsworn', name: '守釘人', en: 'Nailsworn',
      desc: '向品牌經理立過誓的信徒：黑布裹身、眼睛發著金光，走得慢一點、耐打一點，靠近會撲上來。',
      stats: { hp: 48, speed: 70 },
      look: { skin: '#8a8478', hair: '#1b1a22', accent: '#ffd84a', coat: '#24222c', boots: '#121116', pack: '#4a3a10', build: 1.05 },
      skills: { 0: { name: '撲擊', en: 'Lunge', color: '#ffd84a', damage: 12, cooldown: 4, recover: 0.7 } }
    })
  );
  /*
   * 杜拉罕（V0.11，正式角色；編號 16——角色清單只能往後加，所以排在 Boss 模式那四筆後面）：高機動的突擊型近戰。
   * 無頭騎士：頸部的斷口冒著幽藍的火，一身漆黑殘破的盔甲和披風，雙手持一把纏滿荊棘的大劍；夢魘馬平常不在，施放騎乘技能時從藍火裡衝出來。
   * 使用者指定的數字：生命 110、移速 +25%；荊棘大劍 30 傷害／34 px／0.6 秒；Q 180 px、35 傷害、暈眩 0.8 秒、冷卻 10 秒；
   *   E 5 下（10 ×4 + 20）、冷卻 8 秒；X 5 秒、移速再 +60%、撞擊 10 傷害、破防 1.5 秒（同一人 1.5 秒一次）、冷卻 14 秒。其餘是製作端定的（CHANGELOG.md 的 V0.11）。
   * 這一筆用到的欄位都是通用的（說明在檔案開頭「V0.11」那一段），伺服器的邏輯在 server/dullahan.js，看的是欄位和技能的 kind、不看角色 id。
   */
  CHARACTERS.push({
    id: 'dullahan', name: '杜拉罕', en: 'Dullahan',
    desc: '無頭騎士：頸部的斷口冒著幽藍的火，一身漆黑殘破的盔甲與披風，雙手持一把纏滿荊棘的大劍。高機動的突擊型近戰——喚出夢魘馬衝進人群，把擋路的人撞飛、撞開盾牌，再下馬連斬。沒有頭，不會被暴擊。',
    stats: { hp: 110, speed: 100 },                      // 生命 110；移速 = 基礎 80 × 1.25（+25%）
    weapons: ['thornblade'],                             // 專屬武器「荊棘大劍」（數值在 shared/weapons.js）
    look: {
      head: 'headless', tall: true, build: 1.05,
      coat: '#2d3246',                                   // 盔甲（漆黑偏藍，從上面看才分得出甲片）
      lining: '#141722',                                 // 殘破的披風
      accent: '#5fb4ff', glow: '#bfe6ff',                // 幽藍的火、火的芯
      trim: '#5d4763',                                   // 荊棘（暗紫褐）
      hair: '#15161f', skin: '#8f98ad',                  // 夢魘馬的毛色（黑）；劍刃和甲片邊緣的鐵色
      boots: '#101118', pack: '#262a3a'
    },
    // 被動「夢魘騎士」：騎馬衝撞時無視防禦與格擋（護甲、盾牌都無效）
    rider: {
      name: '夢魘騎士', en: 'Nightmare Rider', color: '#5fb4ff',
      desc: '騎馬衝撞（Q「狂野狩獵」、X「奔馳吧」的撞擊）無視防禦與格擋：護甲不吸收，盾牌擋不住。',
      armor: true,              // 無視護甲（一般護甲、硬血甲冑這種特殊護甲條都不吸收）
      shield: true              // 無視盾牌（被動減傷、正面舉盾都不算）
    },
    // 被動「無頭騎士」：沒有頭，不會被暴擊
    headless: {
      name: '無頭騎士', en: 'Headless', color: '#9fd8ff',
      desc: '沒有頭：不會被暴擊（擲骰的暴擊和「瞄準眉心」的必定暴擊都不算）。'
    },
    skills: [{
      // Q：「狂野狩獵」——騎上馬向前衝撞，把沿路的敵人強制擊飛並暈眩
      kind: 'dash', name: '狂野狩獵', en: 'Wild Hunt', color: '#5fb4ff',
      desc: '夢魘馬從藍火裡衝出來，騎上去朝瞄準方向衝撞 180 px：沿路的每個敵人受到 35 傷害、被強制擊飛並暈眩 0.8 秒，1.5 秒內不能舉盾。無視護甲和盾牌。第 2 級以上的溫迪戈和 Boss 撞不動：只受到傷害和破防，衝撞在他們面前停下。',
      cooldown: 10,             // 冷卻秒數（從衝出去開始算）
      speed: 460,               // 衝撞速度 px/秒（0.39 秒衝完）
      distance: 180,            // 衝 180 px
      damage: 35,               // 撞到每個人 35
      hitRadius: 13,            // 離衝撞路徑這麼近就算撞到
      knockback: 420,           // 擊飛（大約 46 px，往路徑的兩旁撞開）
      stun: 0.8,                // 暈眩 0.8 秒
      pierce: true,             // 貫穿：沿路每個人都撞
      recover: 0.18,            // 衝完的硬直
      mounted: true,            // 騎著馬衝（被動「夢魘騎士」：無視護甲和盾牌）
      force: true,              // 強制擊飛：「不屈」這一類的減免不算
      guardBreak: 1.5,          // 撞到的人 1.5 秒內不能舉盾
      icon: ['............', '......kk....', '....kkukk...', '..kkuuUukk..', '.kuuUUkkukk.', 'kuUUkk..kuk.', 'kUkk.c...kk.', 'kk..ccc..k..', '...ccwcc....', '....ccc.c...', '..c..c...c..', '............']
    }, {
      // E：「斬首」——對準心方向的扇形快速連斬 5 下，最後一下重斬
      kind: 'behead', name: '斬首', en: 'Decapitate', color: '#9fd8ff',
      desc: '朝準心方向的扇形（40 px、110°）快速連斬 5 下：前 4 下各 10 傷害，最後一下重斬 20 傷害並把人劈退。按下去方向就鎖住，約 0.6 秒砍完。騎在馬上時會先下馬。',
      cooldown: 8,              // 冷卻秒數（從按下去開始算）
      range: 40,                // 扇形的半徑
      arc: 110,                 // 扇形的角度
      hits: 5,                  // 一共 5 下
      first: 0.07,              // 按下後 0.07 秒第一下
      interval: 0.1,            // 之後每 0.1 秒一下
      finishDelay: 0.14,        // 最後一下之前多停 0.14 秒（舉劍蓄一下）——最後一下在 0.61 秒
      damage: 10,               // 前 4 下每下 10
      finishDamage: 20,         // 最後一下 20（一共 60）
      knockback: 25,            // 前 4 下幾乎不推人（讓人留在扇形裡）
      finishKnockback: 300,     // 最後一下把人劈退（大約 33 px）
      step: 3,                  // 每一下往前踏 3 px
      recover: 0.22,            // 砍完的硬直
      icon: ['.........ww.', '........wGw.', '..u....wGw..', '.u.u..wGw...', 'u...uwGw....', '.u..wGwu....', '..uwGw..u...', '..kGw....u..', '.kTk..u...u.', 'kTk....uuu..', '.k..........', '............']
    }],
    // X：「奔馳吧」——騎上馬 5 秒，移速再 +60%，期間不能普攻；撞到敵人造成傷害並破防
    mount: {
      name: '奔馳吧', en: 'Ride On', color: '#5fb4ff',
      desc: '騎上夢魘馬 5 秒：移速再 +60%，期間不能普攻。撞到敵人造成 10 傷害並破防——1.5 秒內不能舉盾（同一人 1.5 秒內只算一次），無視護甲和盾牌。再按一次 X 提前下馬。騎乘中可以直接放 Q，放 E 會先下馬。被暈眩、被抓住會摔下馬。冷卻從下馬開始算。',
      cooldown: 14,             // 冷卻秒數（從下馬的那一刻開始算）
      duration: 5,              // 最多騎 5 秒
      moveMult: 1.6,            // 移速再 +60%（100 → 160 px/秒；衝刺照樣可以，248 px/秒）
      ramDamage: 10,            // 撞到敵人 10 傷害
      ramRadius: 12,            // 離這麼近算撞到
      ramEvery: 1.5,            // 同一個人 1.5 秒內只算一次
      guardBreak: 1.5,          // 破防：1.5 秒內不能舉盾
      ramKnockback: 150,        // 把人往旁邊推開（大約 17 px）
      recoil: 0.35,             // 撞上不動的目標（第 2 級以上的溫迪戈、Boss）：自己被彈開、頓住 0.35 秒
      icon: ['............', '.....kk.....', '....kukk....', '...kuUukk...', '..kuUUuuuk..', '.kuUkkUuuuk.', '.kUk.kUUuuk.', '..k..kUUUuk.', '....kUUUUk..', '...kUkkUUk..', '...kk..kUk..', '........kk..']
    }
  });

  /*
   * 魅魔（V0.12，正式角色）。寫在 Boss 模式那四筆後面：角色清單的順序不能動（快照和名單送的是編號），新角色只能加在最後。
   * 用到的通用欄位（伺服器邏輯在 server/succubus.js，只看欄位和技能的 kind、不看角色 id）：
   *   charm    共通狀態「魅惑」的數字（任何角色都可能被魅惑）：speed 走向對方的速度（自己基礎速度的幾成）、stop 走到多近就停、immune 結束後幾秒內不會再被魅惑。
   *            被動「不屈」這一類（resist）照暈眩的倍率縮短
   *   craving  被動「貪求」：出生就是第 1 階；用主動技能擊殺的人數每滿 per 人升一階（只算玩家和電腦對手，喪屍、召喚物、Boss 的小怪不算），死亡後重置。
   *            tiers 每一階：hpAdd 生命上限、attackSpeed 普攻速度倍率、moveAdd 移動速度、cooldown 技能冷卻倍率、range 攻擊範圍倍率（近戰的距離、槍的射程）、
   *            damage 造成的傷害倍率、abject 被動 abject 的觸發機率倍率、form 換成第二型態、weapon 解鎖哪一把武器、set 解鎖第二套技能組。效果累加
   *   noble    craving 升到 at 階時獲得的狀態（state 是對戰畫面顯示的名字）：skillRange 技能的範圍與施放距離倍率，持續到死亡。
   *            note 是名稱的註解：角色卡和圖鑑直接顯示在名稱正下方（字比較大、加粗、加底色、不能摺疊）
   *   abject   被動「自我卑賤化」：命中時 chance 的機率施加 state——time 秒內流血共 damage、移動速度 −slow；同一個人 lock 秒內最多觸發一次
   *   sets     兩套技能組（X 換，同一格的兩招共用冷卻）；第二套要 craving 升到解鎖的那一階才換得過去
   * 六種技能 kind：
   *   kiss   飛吻：speed 飛行速度、range 最遠、hitRadius 大小、damage、charm 魅惑幾秒、leech 魅惑期間他受到的傷害有多少轉成自己的生命、walls 牆擋不擋得住
   *   abyss  深淵：range 圓心最遠離自己多遠、radius 半徑、delay 打開要多久、duration 持續、dps／tick 持續傷害、slow 減速、pull 每秒往中心拉多少 px、
   *          stay 在裡面待滿幾秒被魅惑、charm 魅惑幾秒
   *   haze   香霧：charge 蓄力、radius 半徑（跟著自己走）、duration 持續、every 每幾秒累積一層、stacks 滿幾層觸發、charm 魅惑幾秒、
   *          drain 抽走多少生命（固定傷害）、heal 抽走的有多少回到自己身上。每人每次施放最多觸發一次
   *   pride  烙印：range 目標離自己最遠、pick 目標離準心最遠、damage、mark 烙印留幾秒、bonus 自己對他的傷害加多少
   *   wrath  躍起砸地：range 最遠跳多遠、markRange 有烙印目標時最遠跳多遠（直接砸向他）、radius 半徑、damage、lowHp 自己生命越低傷害越高（最多加這麼多）、
   *          knockback／stun 擊飛、leapTime 滯空秒數、landDist 落在離烙印目標多遠的地方
   *   envy   奪取：range／pick 同上、damage、duration 幾秒、weaken 對方傷害與移速減多少、boost 自己加多少、mute 封鎖對方技能幾秒、
   *          stealBonus 每搶到一個限時增益自己再多加多少（最多 stealMax 個）
   * 外觀：head 'succubus' + tall = 俯視 48×48 的角色圖（public/js/lilim.js）：skin 皮膚、hair 頭髮、coat 黑色皮革束身衣、boots 長靴、accent 金屬飾件、
   *       glow 發光的眼睛、shirt 角和尾巴、pack 蝙蝠翼的翼膜、lining 第二型態禮裝的紫、trim 第二型態的鑲金
   */
  CHARACTERS.push({
    id: 'succubus', name: '魅魔', en: 'Succubus',
    desc: '成年女性惡魔：彎角、蝙蝠翼、心形尖端的長尾、尖耳，一雙發光的粉紫色眼睛。黑色皮革束身衣配金屬飾件、過膝長靴。用尾巴抽人；靠主動技能擊殺升階——第二階段換成第二型態（雙角長成王冠狀、雙翼完全展開、黑紫鑲金的禮裝、離地漂浮），多一把武器和第二套技能。',
    stats: { hp: 100, speed: 88 },                       // 生命 100；移速 = 基礎 80 × 1.1（+10%）
    weapons: ['tailwhip', 'gluttony'],                   // 1 惡魔尾鞭、2 暴食的渴望（第二階段解鎖；數值在 shared/weapons.js）
    look: {
      head: 'succubus', tall: true,
      skin: '#f3cdbd', hair: '#4a2c6e',                  // 皮膚；深紫的頭髮
      coat: '#1a1620', boots: '#100d15',                 // 黑色皮革束身衣、過膝長靴
      accent: '#d8b45a',                                 // 金屬飾件（頸環、腰鍊、靴扣）
      glow: '#ff6fe0',                                   // 發光的粉紫色眼睛
      shirt: '#c62b47', pack: '#7d2a5c',                 // 角和尾巴（猩紅）；蝙蝠翼的翼膜（酒紅）
      lining: '#6b2a9a', trim: '#f2c037'                 // 第二型態：禮裝的紫、鑲金
    },
    // 共通狀態「魅惑」：不能操作，不由自主走向魅魔；結束後 3 秒內不會再次被魅惑
    charm: {
      name: '魅惑', en: 'Charmed', color: '#ff6fb5',
      desc: '被魅惑的人不能操作（不能移動、攻擊、放技能、丟投擲物，蓄力和瞄準中的技能被打斷），不由自主走向魅惑他的人，眼睛變成心形、頭上冒出愛心。結束後 3 秒內不會再次被魅惑。「不屈」會讓魅惑的時間減半。',
      speed: 0.6,               // 被魅惑的人用自己基礎移動速度的 60% 走過去
      stop: 16,                 // 走到離對方 16 px 就停下來
      immune: 3                 // 結束後 3 秒內不會再被魅惑
    },
    // 被動「貪求」：出生就有「無止境的渴望」第一階段；用主動技能擊殺的人數每到偶數升一階
    craving: {
      name: '貪求', en: 'Covetousness', stack: '無止境的渴望', color: '#ff6fb5',
      desc: '出生或重生時獲得「無止境的渴望」第一階段。用主動技能擊殺的人數每到偶數就升一階（2 人第二階段、4 人第三階段）。效果累加，死亡後重置。只計算玩家和電腦對手，喪屍等小怪不算。',
      per: 2,                   // 每 2 人升一階
      tiers: [
        { name: '第一階段', note: '生命上限 +25、普攻速度 +20%、移速 +5%。', hpAdd: 25, attackSpeed: 1.2, moveAdd: 0.05 },
        { name: '第二階段', note: '進入第二型態，解鎖第二武器「暴食的渴望」和第二組技能，技能冷卻 −15%。', form: true, weapon: 'gluttony', set: true, cooldown: 0.85 },
        { name: '第三階段', note: '攻擊範圍 +30%、傷害 +15%，「卑賤之物」觸發機率加倍。', range: 1.3, damage: 1.15, abject: 2 }
      ]
    },
    // 被動「陽具享樂」：進入第二階段時獲得「高貴的品格」——轉變為第二型態，技能範圍 +20%，持續到死亡。對戰畫面只顯示「高貴的品格」
    noble: {
      name: '陽具享樂', en: 'Phallic Jouissance', state: '高貴的品格', stateEn: 'Noble Character', color: '#f2c037',
      note: '※ 精神分析術語（拉岡）。『陽具』在此是象徵欲望與權力的符號，不是指性器官；『享樂』指永遠無法真正滿足的追求。',
      desc: '進入第二階段時獲得「高貴的品格」：轉變為第二型態並播放變身特效，技能範圍 +20%，持續到死亡。',
      at: 2,                    // 第二階段
      skillRange: 1.2           // 技能的範圍（半徑）與施放距離 ×1.2
    },
    // 被動「自我卑賤化」：命中時有 25% 機率施加「卑賤之物」
    abject: {
      name: '自我卑賤化', en: 'Self-Abjection', state: '卑賤之物', color: '#b0306a',
      desc: '命中時有 25% 機率施加「卑賤之物」：3 秒內流血共 15 傷害、移速 −25%。同一人 4 秒內最多觸發一次。',
      chance: 0.25,             // 25%（第三階段加倍 = 50%）
      time: 3,                  // 持續 3 秒
      damage: 15,               // 3 秒內流血一共 15（固定傷害）
      tick: 0.5,                // 每 0.5 秒結算一次
      slow: 0.25,               // 移速 −25%
      lock: 4                   // 同一個人 4 秒內最多觸發一次
    },
    // 主動技能：兩套，按 X 切換，同一格的兩招共用冷卻。第二套在第二階段前上鎖
    sets: { name: '姿態', swap: 0.3, list: [{ name: '誘惑', en: 'Temptation', color: '#ff6fb5', skills: [{
      // Q：「誘惑」——送出一記飛吻，第一個命中的敵人受到 25 傷害並被魅惑 1.2 秒；魅惑期間他受到的傷害有 20% 轉成魅魔的生命
      kind: 'kiss', name: '誘惑', en: 'Temptation', color: '#ff6fb5',
      desc: '朝準心送出一記飛吻（最遠 220 px，牆擋得住）：第一個命中的敵人受到 25 傷害並被魅惑 1.2 秒。魅惑期間他受到的傷害，有 20% 轉成魅魔的生命。',
      cooldown: 10,
      speed: 340,               // 飛吻的飛行速度 px/秒
      range: 220,               // 最遠飛 220 px
      hitRadius: 7,             // 飛吻的大小
      damage: 25,
      charm: 1.2,               // 魅惑 1.2 秒
      leech: 0.2,               // 魅惑期間他受到的傷害有 20% 轉成魅魔的生命（誰打的都算）
      walls: true,
      recover: 0.15
    }, {
      // E：「魅惑的深淵」——在準心位置打開粉紫色深淵
      kind: 'abyss', name: '魅惑的深淵', en: 'Abyss of Allure', color: '#c85cff',
      desc: '在準心位置（最遠 200 px，可以隔著牆）打開粉紫色深淵，0.35 秒後成形：半徑 60 px、持續 4 秒。裡面的敵人每秒受到 10 傷害、移速 −40%，並被緩緩拉向中心；待滿 2 秒會被魅惑 1 秒。',
      cooldown: 14,
      range: 200,               // 圓心最遠離自己 200 px
      radius: 60,
      delay: 0.35,              // 打開 0.35 秒後才開始作用（地上先浮現一圈預警）
      duration: 4,
      dps: 10, tick: 0.5,       // 每秒 10（每 0.5 秒結算一次）
      slow: 0.4,                // 移速 −40%
      pull: 26,                 // 每秒往中心拉 26 px
      stay: 2,                  // 在裡面累積待滿 2 秒
      charm: 1,                 // 被魅惑 1 秒
      recover: 0.2
    }, {
      // C：「粉紅慾望」——蓄力 1 秒，散出跟著自己移動的粉紅香霧
      kind: 'haze', name: '粉紅慾望', en: 'Pink Desire', color: '#ff8fc8',
      desc: '蓄力 1 秒（蓄力中右鍵取消），散出粉紅香霧：半徑 100 px，跟著魅魔移動 6 秒。霧裡的敵人每秒累積 1 層「慾望」，滿 3 層被魅惑 2 秒並抽走 40 生命，魅魔回復其中一半。每人每次施放最多觸發一次。',
      cooldown: 26,             // 冷卻秒數（從香霧散出來開始算）
      charge: 1,                // 蓄力 1 秒
      chargeMoveMult: 0.6,      // 蓄力時的移動速度
      cancelCooldown: 3,        // 蓄力中取消（或被打斷）的冷卻
      radius: 100,
      duration: 6,
      every: 1,                 // 每 1 秒累積 1 層慾望
      stacks: 3,                // 滿 3 層觸發
      charm: 2,                 // 被魅惑 2 秒
      drain: 40,                // 抽走 40 生命（固定傷害：不看護甲和盾）
      heal: 0.5,                // 魅魔回復其中一半
      recover: 0.15
    }] }, { name: '七宗罪', en: 'Seven Sins', color: '#b48cff', skills: [{
      // 第二套 Q：「傲慢的指引」——指向一名敵人，烙上「俯首」
      kind: 'pride', name: '傲慢的指引', en: 'Guidance of Pride', color: '#c9a23a',
      desc: '指向準心附近（離準心 60 px 內、離自己 180 px 內、中間沒有牆）的一名敵人：造成 15 傷害並烙上「俯首」5 秒，魅魔對他的傷害 +20%。準心附近沒有目標就不發動、不進冷卻。',
      cooldown: 9,
      range: 180,               // 目標離自己最遠 180 px
      pick: 60,                 // 目標離準心最遠 60 px
      walls: true,
      damage: 15,
      mark: 5,                  // 「俯首」留 5 秒
      bonus: 0.2,               // 魅魔對他的傷害 +20%
      recover: 0.2
    }, {
      // 第二套 E：「暴怒的粉碎」——躍起後俯衝砸地
      kind: 'wrath', name: '暴怒的粉碎', en: 'Shatter of Wrath', color: '#e0182d',
      desc: '躍起後朝準心俯衝砸地（最遠 90 px，可以越過牆和掩體，滯空 0.4 秒、這段時間打不到）：落點半徑 50 px 內造成 40 傷害並擊飛 0.5 秒。自身生命越低傷害越高，最多 +50%。有「俯首」目標（180 px 內）時距離延長到 180 px，直接砸向他。',
      cooldown: 9,
      range: 90,                // 最遠跳 90 px
      markRange: 180,           // 有「俯首」目標時最遠 180 px
      radius: 50,
      damage: 40,
      lowHp: 0.5,               // 自己生命越低傷害越高：傷害 ×（1 + 0.5 × 已損失的生命比例）
      knockback: 300, stun: 0.5,  // 擊飛：往外推並暈眩 0.5 秒
      leapTime: 0.4,            // 躍起到落地 0.4 秒
      landDist: 12,             // 砸向「俯首」目標時落在離他 12 px 的地方
      recover: 0.3
    }, {
      // 第二套 C：「嫉妒的奪取」——影手抓住一名敵人
      kind: 'envy', name: '嫉妒的奪取', en: 'Seizure of Envy', color: '#1f6b4a',
      desc: '影手抓住準心附近（離準心 60 px 內、離自己 120 px 內、中間沒有牆）的一名敵人，造成 20 傷害。6 秒內對方傷害與移速 −20%，魅魔傷害與移速 +20%，並封鎖對方技能 3 秒、搶走他身上的限時增益（每搶到一個，魅魔的加成再 +10%，最多兩個）。角色被動累積的層數和階段不會被搶。準心附近沒有目標就不發動、不進冷卻。',
      cooldown: 24,
      range: 120,
      pick: 60,
      walls: true,
      damage: 20,
      duration: 6,              // 6 秒
      weaken: 0.2,              // 對方造成的傷害與移速 −20%
      boost: 0.2,               // 魅魔造成的傷害與移速 +20%
      mute: 3,                  // 封鎖對方技能 3 秒
      stealBonus: 0.1,          // 每搶到一個限時增益，魅魔的加成再 +10%
      stealMax: 2,              // 最多算兩個
      recover: 0.2
    }] }] }
  });
  /*
   * ================================================================== 劇本《長冬》的角色（V0.13）
   * 只在劇本模式出現（npc：角色選單、圖鑑、電腦對手都選不到）。兩位玩家扮演盾衛、新兵，其餘由 server/story.js 帶著走。
   * 盾衛沿用既有角色的數值和武器，主動技能留 Q、C 兩個；其他人空手，要不要動手由演出決定（server/story-fight.js）。
   * look.cast = 扮相的代號：畫法在 public/js/garrison.js（同一張圖裡有坐下、端碗、搬東西、鏟雪…這些姿勢）。
   */
  CHARACTERS.push(
    derive('wendigo', {
      id: 'st_shield', name: '盾衛', en: 'Shieldbearer', desc: '北境關隘的守軍，隊伍裡塊頭最大的一個。',
      devour: null, hunger: null, skills: { 1: null },            // 兩個技能照舊（什麼時候能用由演出決定）
      look: { cast: 'shield', head: 'helmet', tall: null }      // 圖在 garrison.js
    }),
    {
      id: 'st_recruit', name: '新兵', en: 'Recruit', npc: true, desc: '剛分發到北境關隘。',
      stats: { hp: 100, speed: 80 }, weapons: ['fists'],
      look: { cast: 'recruit', head: 'cap', coat: '#6d6a52', skin: '#e2b48e', hair: '#6b4326', boots: '#2e2722', pack: '#54503c', accent: '#8f4b38', build: 0.9 }
    },
    {
      id: 'st_commander', name: '指揮官', en: 'Commander', npc: true, desc: '北境關隘的指揮官，上任不久。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'commander', head: 'hair', coat: '#3c4a66', skin: '#dcae88', hair: '#2f2a28', boots: '#1f1d22', pack: '#2f3850', accent: '#c9a24c', cape: true, lining: '#7a2f35' }
    },
    {
      id: 'st_veteran', name: '老兵', en: 'Veteran', npc: true, desc: '守了大半輩子的關。',
      stats: { hp: 100, speed: 72 }, weapons: ['fists'],
      look: { cast: 'veteran', head: 'hood', coat: '#5b5348', skin: '#c9977a', hair: '#b9b4aa', boots: '#2b2521', pack: '#4a4239', accent: '#7d6a4c' }
    },
    {
      id: 'st_cook', name: '廚子', en: 'Cook', npc: true, desc: '關隘裡管鍋子的人。',
      stats: { hp: 100, speed: 72 }, weapons: ['fists'],
      look: { cast: 'cook', head: 'cap', coat: '#7a4f3c', skin: '#d9a184', hair: '#3a2a22', boots: '#2a2220', pack: '#c9c0ad', accent: '#d8d0bd', build: 1.15 }
    },
    {
      id: 'st_medic', name: '軍醫', en: 'Medic', npc: true, desc: '關隘裡的軍醫。',
      stats: { hp: 100, speed: 72 }, weapons: ['fists'],
      look: { cast: 'medic', head: 'hair', coat: '#8c9186', skin: '#dcb596', hair: '#7a736a', boots: '#2c2a2a', pack: '#6a4a38', accent: '#a34444', build: 0.95 }
    },
    {
      id: 'st_guard1', name: '守軍', en: 'Guard', npc: true, desc: '北境關隘的守軍。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'guard1', head: 'helmet', coat: '#4d5866', skin: '#d8a782', hair: '#3a2c22', boots: '#25222a', pack: '#3c4450', accent: '#6d7480' }
    },
    {
      id: 'st_guard2', name: '守軍', en: 'Guard', npc: true, desc: '北境關隘的守軍。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'guard2', head: 'hood', coat: '#59564e', skin: '#cf9b78', hair: '#5a3a22', boots: '#28231f', pack: '#46433a', accent: '#5d6a58', build: 1.05 }
    },
    {
      id: 'st_guard3', name: '守軍', en: 'Guard', npc: true, desc: '北境關隘的守軍。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'guard3', head: 'cap', coat: '#54606b', skin: '#e0b594', hair: '#8a5a30', boots: '#25242a', pack: '#424b54', accent: '#7a5a3a', build: 0.95 }
    },
    {
      id: 'st_foe', name: '敵人', en: 'Enemy', npc: true, desc: '',
      stats: { hp: 140, speed: 72 }, weapons: ['fists'],
      look: { cast: 'foe', head: 'mask', coat: '#3a2f33', skin: '#4a3c40', hair: '#1c171b', boots: '#19151a', pack: '#2a2226', accent: '#d8433a', foe: true }
    },
    {
      id: 'st_sentry', name: '哨兵', en: 'Sentry', npc: true, desc: '北境關隘的守軍，守在最北邊的那座哨塔。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'sentry', head: 'cap', coat: '#46584f', skin: '#dbb091', hair: '#27211d', boots: '#25232a', pack: '#39463f', accent: '#b08a4a' }
    },
    // 敵人的三種樣子（look.foe = 打得到的時候頭上有血條）
    {
      id: 'st_raider1', name: '敵人', en: 'Enemy', npc: true, desc: '',
      stats: { hp: 76, speed: 72 }, weapons: ['fists'],
      look: { cast: 'foe', head: 'mask', coat: '#3f3233', skin: '#4a3c40', hair: '#1c171b', boots: '#19151a', pack: '#54463a', accent: '#d8433a', foe: true }
    },
    {
      id: 'st_raider2', name: '敵人', en: 'Enemy', npc: true, desc: '',
      stats: { hp: 76, speed: 72 }, weapons: ['fists'],
      look: { cast: 'foe2', head: 'mask', coat: '#31343b', skin: '#4a4448', hair: '#1a1c22', boots: '#17171c', pack: '#4c4a40', accent: '#d8433a', build: 0.95, foe: true }
    },
    {
      id: 'st_raider3', name: '敵人', en: 'Enemy', npc: true, desc: '',
      stats: { hp: 76, speed: 72 }, weapons: ['fists'],
      look: { cast: 'foe3', head: 'mask', coat: '#4a3a2e', skin: '#4a3c36', hair: '#231b17', boots: '#1b1613', pack: '#5a4836', accent: '#d8433a', build: 1.1, foe: true }
    },
    // 山下來的隊伍：同一套畫法，換一個顏色的大衣
    {
      id: 'st_relief1', name: '援軍', en: 'Relief', npc: true, desc: '從山下來的隊伍。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'guard1', head: 'helmet', coat: '#8c4236', skin: '#dcab86', hair: '#4a3322', boots: '#2b2320', pack: '#6b3a2e', accent: '#d0a650' }
    },
    {
      id: 'st_relief2', name: '援軍', en: 'Relief', npc: true, desc: '從山下來的隊伍。',
      stats: { hp: 100, speed: 76 }, weapons: ['fists'],
      look: { cast: 'guard3', head: 'cap', coat: '#9a5a3c', skin: '#e3b896', hair: '#6d4527', boots: '#2b2320', pack: '#6b3a2e', accent: '#d0a650', build: 0.95 }
    }
  );
  /*
   * ================================================================== 魔彈射手（V0.16；V0.18 起是正式角色）
   * 遠程。使用者指定的：生命 90、移速正常、魔彈的用法與數字、兩個被動、三個主動技能；其餘（製作端定的）列在 CHANGELOG.md 的 V0.16 最後。
   * 左鍵的瞄準、法陣寫在 shared/weapons.js 的 magicbullet（circle）；契約、火焰、三種技能的伺服器邏輯在 server/marksman.js。
   */
  CHARACTERS.push({
    id: 'marksman', name: '魔彈射手', en: 'Magic Marksman',
    desc: '深藍黑長外套、寬簷帽、一把比人還長的獵槍，槍身燒著藍黑色的火。站定不動，讓視線離開身體飛到戰場任何地方，在那裡畫出法陣射出魔彈——但契約規定：前六發要親手殺死「愛人」，第七發會回來找你。',
    stats: { hp: 90, speed: 80 },                        // 生命 90；移速正常
    weapons: ['magicbullet'],                            // 魔彈（數值在 shared/weapons.js）
    look: {
      head: 'marksman', tall: true,
      skin: '#d9b79c', hair: '#8c93a8',                  // 帽簷下露出的臉；灰銀的長髮
      coat: '#1f2740', boots: '#12141f',                 // 深藍黑的長外套；靴子
      accent: '#d8b45a', trim: '#46598c',                // 金屬飾件（帽帶扣、槍機、彈帶）；外套的滾邊
      pack: '#2a2f45',                                   // 寬簷帽
      sheath: '#4a3a34',                                 // 獵槍的木托
      flame: '#3f6bff', glow: '#a9c4ff'                  // 槍身的藍黑色火焰；火心
    },
    // 被動「魔彈」：普攻與技能都貫穿目標、無視防禦，附帶藍黑色火焰
    pierce: {
      name: '魔彈', en: 'Freikugel', color: '#5f8dff',
      desc: '普攻與技能都貫穿目標、無視防禦（護甲、盾牌都無效），並附帶藍黑色火焰：4 秒共 20 傷害。重複命中只重新計時，不疊加。',
      armor: true, shield: true, noStun: false,
      burnDamage: 20,           // 4 秒一共 20
      burnTime: 4,
      burnTick: 0.5             // 每 0.5 秒結算一次
    },
    // 被動「契約漏洞」：六發以內要親手殺死「愛人」
    pact: {
      name: '契約漏洞', en: 'The Loophole', color: '#e8c86a', lover: '愛人',
      desc: '開場隨機選一名敵人當「愛人」（只有你看得到他頭上的標記；他只看得到自己畫面邊緣的藍黑色火焰，你每射一發就更旺）。前六發內親手殺死他：詛咒結束，解鎖三個主動技能，保留到自己死亡。六發內沒殺死：第七次開槍時，魔彈從法陣掉頭射死你自己。死亡後重新抽愛人、發數歸零、技能重新鎖上。沒有敵方玩家的模式不觸發詛咒，技能直接解鎖。',
      shots: 6,                 // 安全的發數
      unlock: true,             // 殺死愛人才解鎖主動技能
      turn: 0.3,                // 第七發先照原本的方向飛 0.3 秒才掉頭
      turnSpeed: 560            // 掉頭之後的飛行速度 px/秒（無視障礙物）
    },
    skills: [{
      // Q：「貫穿魔彈」
      kind: 'seeker', name: '貫穿魔彈', en: 'Piercing Bullet', color: '#5f8dff',
      desc: '選準心附近的一名敵人（瞄準飛到遠處時也能用）：站在原地凝聚法陣 0.8 秒，射出一發自動鎖定的魔彈，無視所有障礙物，造成 40 傷害。飛行較慢，最多追 5 秒，沿路碰到的其他敵人也會被貫穿。準心附近沒有目標就不發動、不進冷卻。',
      cooldown: 8,
      cast: 0.8,                // 原地凝聚 0.8 秒（不能動）
      pick: 120,                // 目標離準心最遠 120 px（挑離準心最近的）
      speed: 210,               // 飛行速度 px/秒（一般人衝刺是 124）
      turn: 260,                // 每秒最多轉 260 度
      life: 5,                  // 最多追 5 秒
      hitRadius: 7,
      damage: 40, knockback: 40,
      through: 0.35,            // 打中鎖定的目標之後再往前飛 0.35 秒才散掉
      cancelCooldown: 2,        // 凝聚中被打斷：冷卻 2 秒
      recover: 0.1
    }, {
      // E：「傾洩魔彈」
      kind: 'downpour', name: '傾洩魔彈', en: 'Outpouring', color: '#e8c86a',
      desc: '在準心的位置指定半徑 110 px 的範圍，上空浮現 8 個大小、高度、傾斜都不同的法陣，地面有影子標出範圍。2.5 秒後所有法陣一起往下掃射 2 秒，越到後面越密：站著不動吃滿共 240 傷害，一開始就往外跑只會受輕傷。不受牆壁影響。',
      cooldown: 25,
      radius: 110,
      circles: 8,               // 8 個法陣（只影響畫面）
      delay: 2.5,               // 2.5 秒後開始掃射
      duration: 2,              // 掃射 2 秒
      tick: 0.2,                // 每 0.2 秒結算一次（一共 10 次）
      damage: 240,              // 吃滿共 240
      curve: 2,                 // 前面很輕、後面很重（每一次 1、2、5、9、15、23、31、40、51、63）：一開始就往外跑只會受輕傷
      knockback: 0,
      recover: 0.3              // 施放的動作 0.3 秒
    }, {
      // C：「第七發魔彈」
      kind: 'seventh', name: '第七發魔彈', en: 'The Seventh Bullet', color: '#9fb8ff',
      desc: '指定一個方向（路徑一定穿過自己）：前搖 0.6 秒，一發魔彈從地圖一端貫穿到另一端，無視所有障礙物、速度極快，造成 150 傷害，不會傷到自己。發射時全場聽到一聲槍響，彈道留下藍黑色火焰 2 秒，碰到就被點著。',
      cooldown: 45,
      cast: 0.6,                // 前搖 0.6 秒（不能動）
      speed: 4200,              // 飛行速度 px/秒（橫越整張地圖大約 0.3 秒）
      hitRadius: 10,            // 彈道的半寬
      damage: 150, knockback: 140,
      trailTime: 2,             // 彈道上的火留 2 秒
      trailWidth: 9,            // 火的半寬
      cancelCooldown: 3,
      recover: 0.3
    }]
  });
  /*
   * ================================================================== 皮行者（V0.17；V0.18 起是正式角色）
   * 近戰、偽裝。使用者指定的：生命 110、移速 +10%、骨爪的傷害與間隔、剝皮、X 穿上（最多 20 秒、攻擊或受傷就露餡、走路沒有腳步聲）、三個技能的效果與數字；
   * 其餘（製作端定的）列在 CHANGELOG.md 的 V0.17 最後。
   * 偽裝、剝皮、學舌、撕皮的伺服器邏輯在 server/skinwalker.js。
   */
  CHARACTERS.push({
    id: 'skinwalker', name: '皮行者', en: 'Skinwalker',
    desc: '披著不合身人皮的瘦長身影，關節反折，手臂過長。殺死一個人，就能剝下他的皮、頂著他的臉走進人群——只有一件事學不會：走路的腳步聲。',
    stats: { hp: 110, speed: 88 },                       // 生命 110；移速 = 80 × 1.1
    weapons: ['boneclaw'],                               // 骨爪（數值在 shared/weapons.js）
    look: {
      head: 'skinwalker', tall: true,
      skin: '#c9a88c', hair: '#3b2b2c',                  // 披在身上的皮；皮上殘留的頭髮
      coat: '#7a2f2c', boots: '#2a1a1c',                 // 皮底下的肉；手腳末端的暗色
      accent: '#e8dcc0', trim: '#4a3a34',                // 骨爪、露出的骨頭；縫線
      glow: '#ffd9a0'                                    // 皮的眼洞裡透出的光
    },
    // 被動「剝皮」
    flay: {
      name: '剝皮', en: 'Flay', color: '#e3c4a4',
      desc: '擊殺玩家（電腦對手也算）後得到他的皮，最多存一張：新的會蓋掉舊的，留到自己死亡。按 X 穿上。'
    },
    // X：「穿上」
    guise: {
      name: '穿上', en: 'Wear', color: '#e3c4a4',
      desc: '穿上剝來的皮：變成那個人的外觀、名字、武器和走路的速度，最多 20 秒。攻擊、丟投擲物、受傷或被控制就露餡，皮也沒了。再按一次 X 自己脫下，剩下的秒數會留著。破綻：走路沒有腳步聲。',
      duration: 20,             // 最多穿 20 秒
      don: 0.5,                 // 穿上要 0.5 秒（被打斷皮還在）
      donMoveMult: 0.5,
      cooldown: 1               // 脫下之後 1 秒才能再穿
    },
    skills: [{
      // Q：「學舌」
      kind: 'mimic', name: '學舌', en: 'Mimicry', color: '#c9b38a',
      desc: '在準心的位置（最遠 260 px）發出假的腳步聲和槍聲，聽起來和真的一模一樣。偽裝中也能用，不會露餡。',
      cooldown: 8,
      range: 260,               // 最遠多遠（隔著牆也可以）
      steps: 1.6,               // 腳步聲走 1.6 秒
      stepSpeed: 80,            // 假裝成一般人走路的速度
      gap: 0.25,                // 停下來 0.25 秒之後
      shots: 3,                 // 開三槍
      lure: 380                 // 這麼近的電腦對手會被引過去看
    }, {
      // E：「四足奔行」
      kind: 'dash', name: '四足奔行', en: 'On All Fours', color: '#e8dcc0', quad: true, topple: true,
      icon: ['..........ww', 'R...RR..RRw.', '.R..RRRRR...', '..RRRssR....', '...RsssssR..', 'g.R.ssssssR.', '..R.ssssssyk', 'g..RsssssR..', '..RRRssR....', '.R..RRRRR...', 'R...RR..RRw.', '..........ww'],
      desc: '趴下來用四肢朝準心方向狂奔，撞到的第一個人被撲倒 0.5 秒。穿著皮時會露餡。',
      cooldown: 9,
      speed: 400, distance: 150, // 一般人衝刺是每秒 124
      damage: 15, hitRadius: 13, knockback: 60,
      stun: 0.5,                // 撲倒 0.5 秒
      recover: 0.1
    }, {
      // C：「撕皮」
      kind: 'shed', name: '撕皮', en: 'Shed', color: '#c8433a',
      desc: '把身上的皮（穿著或收著的都算）撕開丟掉：半徑 90 px 內的敵人恐懼 1.5 秒，不能操作、拔腿往反方向逃；自己回復 30 生命。沒有皮就放不出來。',
      cooldown: 18,
      radius: 90, fear: 1.5, fleeSpeed: 0.9, heal: 30, recover: 0.25
    }]
  });

  /*
   * ================================================================== 環繞世界之蛇（V0.19，測試用角色）
   * 使用者指定的：生命 250、移速正常、只有人形、沒有主動技能、兩把武器的數字、鱗片的倍率與回復、巨尾的落點距離；
   * 其餘（製作端定的）列在 CHANGELOG.md 的 V0.19 最後。踹到牆、巨尾、鱗片的伺服器邏輯在 server/serpent.js。
   */
  CHARACTERS.push({
    id: 'serpent', name: '環繞世界之蛇', en: 'The World Serpent', test: true,
    desc: '嬌小的少女，披著過大的深藍披風。腳下的影子是一條盤繞的巨蛇——她只要抬手往下一指，環繞世界的那條尾巴就會從地底揚起。',
    // body = 受擊形狀（server/body.js）：站著是一根直立的膠囊（腳底到頭頂），躺著是橫的；walk = 走路撞牆的半徑
    stats: { hp: 250, speed: 80, body: { r: 9, from: 3, to: 34, half: 15, flatR: 8, walk: 7 } },
    weapons: ['stomp', 'worldtail'],                     // 1 踹、2 巨尾（數值在 shared/weapons.js）
    look: {
      head: 'serpent', tall: true,
      skin: '#f0d9cc', hair: '#23427e', lining: '#37c2ad',      // 膚色；深藍長髮，髮尾轉青綠
      coat: '#1c2f66', trim: '#3fb8a8', boots: '#16203f',       // 寬大的深藍披風與鑲邊；長靴
      accent: '#57d8c0', glow: '#c8f26a'                        // 臉頰和手臂的細鱗；豎瞳
    },
    // 被動「巨獸之軀」
    scales: {
      name: '巨獸之軀', en: 'Body of the Behemoth', color: '#4fd6bd', armorName: '巨獸鱗片',
      desc: '護甲換成「巨獸鱗片」：裝備給的護甲和撿到的護甲片都是 3 倍，沒穿背心時也有 90。5 秒沒有受傷，鱗片就每秒長回 15。',
      mult: 3, base: 90, delay: 5, regen: 15
    },
    // 被動「名曰耶夢加得」
    omen: {
      name: '名曰耶夢加得', en: 'Its Name Is Jormungandr', color: '#4fd6bd',
      desc: '巨尾的落點由準心決定，最近 40 px、最遠 320 px，牆壁和掩體都擋不住。拿著巨尾時，地上會顯示這一擊的範圍。'
    }
  });
  /*
   * ================================================================== 聖誕魔人（V0.21，正式角色）
   * 近戰、陷阱。使用者指定的：生命 140、移速 −5%、樺樹枝、兩個被動、八種禮物、四個主動技能的效果與數字；
   * 其餘（製作端定的）列在 CHANGELOG.md 的 V0.21。驚惶、禮物、煙囪、禮物盒陷阱、聖誕驚魂夜的伺服器邏輯在 server/yulefiend.js。
   */
  CHARACTERS.push({
    id: 'yulefiend', name: '聖誕魔人', en: 'The Yule Fiend',
    desc: '高大的山羊角惡魔，披著破爛的紅色聖誕袍，背上的大麻袋一直在蠕動。聽見鈴鐺聲的時候，他已經在附近了；至於地上那個禮物盒，最好先想想是誰放的。',
    stats: { hp: 140, speed: 76 },                       // 生命 140；移速 = 80 × 0.95
    weapons: ['birch'],                                  // 樺樹枝（數值在 shared/weapons.js）
    look: {
      head: 'yulefiend', tall: true,
      skin: '#6b5a55', hair: '#2a2326',                  // 毛皮；鬃毛
      coat: '#a3212b', lining: '#d9d2c4',                // 破爛的紅色聖誕袍；髒掉的白毛邊
      boots: '#1d181b', pack: '#6d5638',                 // 羊蹄；大麻袋
      trim: '#1f4a38', accent: '#b9823a',                // 墨綠的腰帶與補丁；生鏽的鈴鐺
      sheath: '#c9b9a0', glow: '#ffd24a'                 // 角；眼睛的光
    },
    // 被動「恐怖至極」
    terror: {
      name: '恐怖至極', en: 'Dread Presence', color: '#c0202c',
      desc: '半徑 90 px 內的敵人「驚惶」：移速 −10%，每次受到的傷害 +5，每次造成的傷害 −5（最低剩 1），離開 1 秒後消失。流血、燃燒這種持續傷害不受影響。附近的人聽得到他的鈴鐺聲，越近越響。',
      radius: 90, slow: 0.1, taken: 5, dealt: 5, linger: 1,
      hear: 380                 // 鈴鐺聲多遠聽得到
    },
    // 被動「禮物」；X 自己打開、R 放在地上
    gifts: {
      name: '禮物', en: 'Naughty or Nice', color: '#c0202c',
      desc: '擊殺得到一個禮物，最多存 4 個，看不出好壞：對方這場的擊殺數比自己多，是壞孩子禮物；否則是好孩子禮物。按 X 自己打開（0.6 秒）；按 R 放在地上，看起來像補給，任何人碰到就會打開。',
      max: 4,
      open: 0.6, openMoveMult: 0.5,
      badChance: 0.5,           // 沒有擊殺數可比的模式（喪屍、Boss）：壞孩子禮物的機率
      reach: 13,                // 碰到地上的盒子多近會打開（和撿補給一樣）
      life: 60,                 // 地上的盒子（禮物和陷阱都是）放幾秒會消失
      good: {
        cocoa: { heal: 40 },                             // 熱可可
        sled: { speed: 0.4, time: 6 },                   // 新雪橇
        sweater: { armor: 40 },                          // 毛衣
        sword: { mult: 2 }                               // 玩具劍：下一擊傷害 × 2
      },
      bad: {
        coal: { damage: 25, burn: 12, burnTime: 3, burnTick: 0.5 },      // 煤炭：25 傷害並燃燒
        lights: { root: 1 },                             // 彩燈：定身
        empty: { slow: 0.2, time: 4 },                   // 空盒子
        prank: { damage: 40, radius: 60, knockback: 220 }      // 整人玩具
      }
    },
    skills: [{
      // Q：「煙囪」
      kind: 'chimney', name: '煙囪', en: 'Chimney', color: '#b5482f',
      desc: '在腳邊放一座煙囪，最多三座，放第四座時最舊的消失。敵人看得到，打 60 傷害可以拆掉。',
      cooldown: 6, max: 3, hp: 60, recover: 0.15
    }, {
      // E：「驚喜禮物」
      kind: 'maw', name: '驚喜禮物', en: 'Surprise!', color: '#c0202c',
      desc: '放一個禮物盒陷阱，最多兩個，1 秒後生效，外觀和地上的禮物一樣。敵人踏進半徑 28 px，盒子就張開長滿牙齒的嘴把他吞進去：2 秒共 60 傷害，期間不能行動，最後吐出來。打盒子 40 傷害可以提早救人。',
      cooldown: 10, max: 2, arm: 1, radius: 28, duration: 2, bites: 4, damage: 60, hp: 40, spit: 150, recover: 0.15
    }, {
      // C：「聖誕驚魂夜」
      kind: 'yulenight', name: '聖誕驚魂夜', en: 'Fright Before Christmas', color: '#1f4a38',
      desc: '全場燈光熄滅、下起黑雪 8 秒：敵人的視野縮小到 110 px，不論距離全部驚惶；自己移速 +20%，鑽煙囪沒有冷卻；每座煙囪伸出長爪，每 2 秒抓一次身邊 60 px 內的敵人，25 傷害並拖近。結束時傳來一聲長長的笑聲。',
      cooldown: 60, duration: 8, sight: 110, speed: 0.2,
      clawEvery: 2, clawFirst: 0.6, clawRadius: 60, clawDamage: 25, clawPull: 40, clawStop: 12, recover: 0.3
    }],
    // V：「鑽煙囪」
    aux: {
      kind: 'flue', name: '鑽煙囪', en: 'Down the Flue', color: '#8d8a94',
      desc: '按 V 叫出選單，滑鼠點選或按 1、2、3，瞬移到那座煙囪：化成黑煙 0.4 秒後鑽出來，噴出一圈煤灰，旁邊的敵人立刻驚惶。',
      cooldown: 24, travel: 0.4, radius: 60, recover: 0.15
    }
  });
  /*
   * ================================================================== 巫女（V0.27，正式角色）
   * 中距離、雙技能組（X 換）。使用者指定的：生命 100、移速 +5%、御幣、三個被動、六個技能的效果與數字；
   * 其餘（製作端定的）列在 CHANGELOG.md 的 V0.27。伺服器邏輯在 server/miko.js；
   * 「負面狀態」「暫時增益」「層數」「召喚物」「地面效果」各包含哪些，寫在 shared/status.js 的分類表。
   */
  CHARACTERS.push({
    id: 'miko', name: '巫女', en: 'Shrine Maiden',
    desc: '白色小袖、緋紅袴，黑長髮用紅白紙繩束起，腳邊飄著幾張符紙。和魂時跳神樂、張結界、清淨四方；按 X 切到荒魂，衣襬轉為黑紅，紙垂燃燒，背後出現一把收在鞘裡的長刀。',
    stats: { hp: 100, speed: 84 },                       // 生命 100；移速 = 80 × 1.05
    weapons: ['gohei'],                                  // 御幣（數值在 shared/weapons.js）
    look: {
      head: 'miko', tall: true,
      skin: '#f3d9c4', hair: '#1d1a24',                  // 黑長髮
      coat: '#f7f2ea', lining: '#cfc6bd',                // 白色小袖；衣褶的陰影
      pants: '#c8202f', boots: '#efe6da',                // 緋紅袴；白足袋
      accent: '#d8152b', trim: '#f3d68a',                // 紅白紙繩；淡金
      sheath: '#241a20', glow: '#ff3a2e'                 // 荒魂的刀鞘；發紅的雙眼
    },
    // 被動「侍神者」
    offering: {
      name: '侍神者', en: 'Servant of the Gods', color: '#f3d68a',
      desc: '普攻命中得 1 層「供奉」，最多 10 層，兩組技能共用，死亡後歸零。滿層時身後浮現淡淡的鳥居。滿 10 層時，下一個技能獲得「神明回應」並消耗全部層數，效果寫在各技能裡。',
      max: 10
    },
    // 被動「森羅」
    sense: {
      name: '森羅', en: 'All Things Seen', color: '#ffe9b0',
      desc: '160 px 內的敵人就算隔著牆，也會顯示微弱的光點；範圍內看得穿偽裝和陷阱。對召喚物傷害 +30%。',
      range: 160,
      keep: 14,                 // 看穿之後要離開到多遠（再加幾 px）才又被騙：站在邊緣不會一直閃
      summon: 1.3               // 對召喚物的傷害倍率
    },
    // 荒魂的專屬被動「地獄變相」
    hell: {
      name: '地獄變相', en: 'Hell Screen', color: '#ff3a2e',
      desc: '只在荒魂時生效。使用技能的期間不會被暈眩、擊退、硬直、打斷，也不會被抓走（照常受傷）。普攻附帶燃燒，3 秒共 9 傷害，不疊加。',
      set: 1,                   // 第幾套技能組時生效（0 = 第一套、1 = 第二套）
      burnDamage: 9, burnTime: 3, burnTick: 0.5
    },
    sets: {
      name: '技能組', shared: true,
      swap: 0.4,                // 切換 0.4 秒：這段時間不能攻擊、不能放技能
      list: [{
        name: '和魂', en: 'Nigimitama', color: '#f6efe2',
        skills: [{
          // Q：「神樂」
          kind: 'kagura', name: '神樂', en: 'Kagura', color: '#f3d68a',
          desc: '跳舞 3 秒，立刻清除自身所有負面狀態，期間新中的也馬上清掉。可以移動（速度 70%），不能攻擊；照常受傷，被抓住會中斷。被定身、緩速、恐懼、混亂時也能施放，暈眩時不行。神明回應：期間共回復 30 生命。',
          cooldown: 14, duration: 3, moveMult: 0.7, ansHeal: 30
        }, {
          // E：「尊神之名」
          kind: 'kekkai', name: '尊神之名', en: 'In the Name of the Exalted', color: '#f6efe2',
          desc: '在準心的位置（最遠 200 px）甩出八張符咒，0.6 秒後落成半徑 95 px 的圓形結界，封鎖 4 秒。敵人不能進出，瞬移、飛行、衝刺和子彈也過不去，碰到邊界受 12 傷害並被彈回；自己和隊友自由進出，隊友的子彈能穿過。結界承受 120 傷害會碎；第 2 級以上的溫迪戈和 Boss 可以硬闖，受 40 傷害並直接撞碎。神明回應：封鎖延長到 6 秒。',
          cooldown: 20, range: 200, talismans: 8, fly: 0.6, radius: 95, duration: 4, ansDuration: 6, hp: 120, damage: 12, smash: 40,
          every: 0.5,           // 同一個人每 0.5 秒最多受一次邊界的傷害
          bounce: 230, recover: 0.2
        }, {
          // C：「清淨事祓」
          kind: 'harae', name: '清淨事祓', en: 'Rite of Purification', color: '#ffe9b0',
          desc: '詠唱 1 秒，揮下御幣，半徑 130 px 內全部淨化。敵人：清除暫時的增益，層數類減半，受 40 傷害，每清掉一種再 +10，最多 90。召喚物：小型的直接消失，大型的受 100 傷害。地面：清掉火焰、毒霧、陷阱等殘留效果。隊友：清除負面狀態。不影響永久成長。神明回應：半徑增加到 180 px。',
          cooldown: 40, charge: 1, chargeMoveMult: 0.5, cancelCooldown: 3, radius: 130, ansRadius: 180, damage: 40, per: 10, damageMax: 90, big: 100, recover: 0.25
        }]
      }, {
        name: '荒魂', en: 'Aramitama', color: '#ff3a2e',
        skills: [{
          // Q：「森羅炎象」
          kind: 'homura', name: '森羅炎象', en: 'Blaze of All Creation', color: '#ff4a2a',
          desc: '揮動御幣，朝扇形（110 px、100°）放出一道烈焰斬擊，35 傷害。地上留下火焰 4 秒，每秒 10 傷害。神明回應：火焰多留 2 秒。',
          cooldown: 10, windup: 0.2, range: 110, arc: 100, damage: 35, knockback: 90, burnTime: 4, ansBurnTime: 6, burnDps: 10, burnTick: 0.5, recover: 0.2
        }, {
          // E：「天殺殺無我」
          kind: 'muga', name: '天殺殺無我', en: 'Heavenly Slaughter, No Self', color: '#ffffff',
          desc: '進入「無我」5 秒：普攻變成每 0.5 秒一下，每下 25 傷害，距離 +16 px，移速 +15%。每一下在空中留下一道斬斷空間的白痕，停留 1 秒，敵人碰到再受 6 傷害，同一人每 0.5 秒最多一次。期間不能放其他技能，也不能切換。神明回應：延長到 7 秒。',
          cooldown: 22, duration: 5, ansDuration: 7, every: 0.5, damage: 25, rangeAdd: 16, moveMult: 1.15, scarTime: 1, scarDamage: 6, scarEvery: 0.5, scarWidth: 5, scarLength: 58
        }, {
          // C：「三千大世界」
          kind: 'sanzen', name: '三千大世界', en: 'Three Thousand Worlds', color: '#d8152b',
          desc: '半徑 120 px，全程約 6 秒，期間自己不能移動、無敵。0.8 秒的神龕與鳥居過後，赤紅絲線束縛範圍內所有敵人：不能移動，也不能攻擊和放技能。蓄力 3 秒，接著三斬：烈焰橫掃 30、重力壓下 30（跪倒）、拔刀錯開空間 60。第 2 級以上的溫迪戈和 Boss 不會被束縛，改為移速 −50%。神明回應：最後一刀 60 → 80。',
          cooldown: 60, radius: 120, warn: 0.8, charge: 3, pause: 1, silence: 0.5, slash1: 30, slash2: 30, slash3: 60, ansSlash3: 80,
          kneel: 0.8,           // 第二斬壓得跪倒幾秒（這段時間不能動、不能出手）
          heavySlow: 0.5, recover: 0.5,
          invuln: 1             // 施放期間無敵（V0.28.1；0 = 照常受傷）
        }]
      }]
    }
  });
  // 劇本模式的角色，後來加的（V0.24；前面的那幾位在上面，編號不能動）
  CHARACTERS.push({
    id: 'st_courier', name: '信使', en: 'Courier', npc: true, desc: '從山下來的。',
    stats: { hp: 100, speed: 72 }, weapons: ['fists'],
    look: { cast: 'courier', head: 'hair', coat: '#8a6238', skin: '#dba488', hair: '#5a3826', boots: '#2e241d', pack: '#5a4630', accent: '#3f6f86', build: 0.95 }
  });
  /*
   * ================================================================== 福爾圖娜（V0.33，正式角色）
   * 純輔助。使用者指定的：生命 120、移速 +10%、絲線、好運、命運女神的加護、盟約、三個技能的效果與數字、外觀；
   * 其餘（製作端定的）列在 CHANGELOG.md 的 V0.33。伺服器邏輯在 server/fortuna.js。
   */
  CHARACTERS.push({
    id: 'fortuna', name: '福爾圖娜', en: 'Fortuna',
    desc: '銀白長髮、金邊白披風的命運女神。用絲線把隊友和自己連在一起，看得到下一條線是金是銀、下一份獎勵是什麼。白襪那一腳踩著銀線，黑襪那一腳踩著金線。',
    stats: { hp: 120, speed: 88 },                       // 生命 120；移速 = 80 × 1.1
    weapons: ['goldthread'],                             // 絲線（數值在 shared/weapons.js）
    look: {
      head: 'fortuna', tall: true,
      skin: '#f3dccb', hair: '#dde2ea',                  // 銀白長直髮
      vest: '#f6f4ef', vestTrim: '#d9a83a', lining: '#a9a3ba',      // 白色短披風、金色滾邊、內襯
      coat: '#26262f', shirt: '#ffffff', pants: '#1b1b23',          // 黑西裝外套、白襯衫、黑百褶裙
      boots: '#121217', accent: '#e8bd52', trim: '#d9a83a', glow: '#5f7a72'      // 黑樂福鞋；金扣；深灰綠色眼睛
    },
    luck: {
      name: '好運', en: 'Good Fortune', color: '#f0c24a',
      desc: '普攻必定暴擊（×1.5），打中時跳出一枚金幣。頭盔會減少暴擊多出來的傷害、無頭騎士不會被暴擊，照原本的規則。'
    },
    ties: {
      name: '命運女神的加護', en: 'Grace of the Goddess', color: '#f0c24a',
      desc: '絲線碰到隊友就把他「連結」：最多同時 2 名，持續 12 秒，相距超過 300 px 會斷，再射一次重新計時。期間暴擊率 +25%，每秒回復 2 生命。金線：受到致命傷時留下 1 生命並無敵 0.5 秒（同一人 60 秒一次）；銀線：移速 +10%，技能冷卻加快 15%。',
      max: 2, duration: 12, reach: 300, crit: 0.25, heal: 2,
      saveHp: 1, saveInvuln: 0.5, saveLock: 60,
      move: 0.1, haste: 0.15
    },
    foresee: {
      name: '預見', en: 'Foresight', color: '#e9e6df',
      desc: '只有自己看得到的小輪盤：下一條線是金線還是銀線、下一個擊殺獎勵、下一次「道破」會封住哪一格。獎勵：回復 40 生命／護甲 +30／8 秒移速 +25%／8 秒傷害 +15%。',
      heal: 40, armor: 30, time: 8, move: 0.25, dealt: 0.15
    },
    skills: [{
      // Q：「指引」
      kind: 'guide', name: '指引', en: 'Guidance', color: '#f0c24a',
      desc: '指定 280 px 內一名敵人為「命運目標」8 秒，頭上出現輪盤標記。自己和被連結的人對他傷害 +20%。期間由自己或被連結的人擊殺他，大家都獲得預見的獎勵。',
      cooldown: 16, range: 280, duration: 8, bonus: 0.2,
      pick: 44                  // 準心離目標多近算指到他
    }, {
      // E：「道破」
      kind: 'utter', name: '道破', en: 'Spoken Fate', color: '#e9e6df',
      desc: '指定 240 px 內一名敵人，使他一個技能立刻進入冷卻（最多 20 秒），並混亂 2 秒（不能使用技能，受到的傷害 ×1.3）。優先封住已經準備好的技能。Boss 不會混亂，改成下一招延後 3 秒。',
      cooldown: 20, range: 240, duration: 2, taken: 1.3, sealMax: 20, bossDelay: 3, pick: 44
    }, {
      // C：「修正」
      kind: 'amend', name: '修正', en: 'Amendment', color: '#ffe7a0',
      desc: '被連結的人所有技能冷卻立刻歸零，身上的線亮起、輪盤倒轉一圈。不能重置任何人的「修正」；沒有人被連結時不能施放。',
      cooldown: 90
    }],
    covenant: {
      name: '盟約', en: 'Covenant', color: '#f0c24a',
      desc: '沒有隊友的模式才能用：按右鍵射出，連結一名敵人 15 秒，兩人互相打不到、視為隊友。3 秒後對方可以按 F 剪斷，最後 3 秒線會轉紅。同一個人 40 秒內不能再結盟。合作模式裡只剩自己一個人的時候，右鍵改成把線繞在自己身上。',
      cooldown: 20, duration: 15, range: 260, cutAfter: 3, warn: 3, lock: 40,
      miss: 4                   // 沒連到人：冷卻縮短成幾秒
    }
  });
  // ------------------------------------------------------------------
  // 「神父」（測試用，V0.36；數值不考慮平衡，之後會做成 Boss，所以能力都寫成資料）
  //   伺服器邏輯在 server/priest.js；角色圖 public/js/priest.js、特效 public/js/liturgy.js。
  //   第一批：外觀、不受動搖、光之巨錘、Close、三個主動技能。第二批：第二階段（「依保存之規律所示」「震怒之日」）與音樂。
  //   第三批：擁有者專屬被動 admin（管理員參考書、控制台）——只有通過管理員代碼的連線用得到、看得到；Boss 版（derive 出來的、npc）一律沒有。
  //   phase = 無視所有障礙物（走路、擊退都不被牆和掩體擋）；silent = 移動沒有腳步聲；look.float = 離地漂浮。
  CHARACTERS.push({
    id: 'priest', name: '神父', en: 'The Priest', test: true,
    desc: '漂浮的寬大黑袍，鑲著金線，六條黑色布帶往外飄。沒有臉——頭的位置是一輪金白色的光，正中央一個漆黑的瞳孔。',
    stats: { hp: 250, speed: 80 },                       // 生命 250；移速正常（和基礎體格一樣）
    phase: true, silent: true,
    weapons: ['lighthammer'],                            // 光之巨錘（數值在 shared/weapons.js）
    look: {
      head: 'priest', tall: true, float: true,
      coat: '#15131c', lining: '#262231',                // 黑袍、袍子的暗面
      trim: '#d9a83a', accent: '#f2d27a',                // 金線、星紋飾帶上的星
      glow: '#fff6d8', hair: '#0a090e',                  // 光輪；瞳孔
      vest: '#878a94', boots: '#0d0c12'                  // 背後石雕光環的灰；布帶
    },
    // 固有能力「不受動搖」：免疫負面效果和強制效果；直接傷害照常承受
    unshaken: {
      name: '不受動搖', en: 'Unshaken', color: '#fff6d8',
      desc: '免疫負面效果（緩速、暈眩、定身、恐懼、混亂、魅惑、流血、燃燒、凋零、驚惶、視野縮小、技能封鎖、強制進入冷卻）和強制效果（擊退、擊飛、抓取、拉扯、吞噬、束縛、強制結盟、轉化陣營）。直接傷害照常承受。被免疫時光輪閃一下，對方看到「無效」。',
      flash: 0.6              // 同一個人最快每隔幾秒顯示一次「無效」
    },
    // 被動「漆黑之神的權能／系統維護工具」：攻擊無視阻擋、命中附加【釘-Close】、滿了就關閉對方一項功能
    close: {
      name: '漆黑之神的權能／系統維護工具', en: 'Authority of the Black God / System Maintenance Tool', color: '#e8c66a',
      desc: '所有攻擊無視阻擋：盾牌、掩體、牆壁、結界都擋不住，護甲照常吸收。每次命中附加一根【釘-Close】，持續 8 秒，再命中重新計時。滿 3 根觸發 Close：隨機關閉對方一項功能 4 秒（一格技能／衝刺／換武器／小地圖與隊友標示），對方畫面跳出系統視窗。',
      nailName: '釘-Close',
      nailTime: 8,            // 一根釘持續幾秒（再命中重新計時）
      need: 3,                // 滿幾根觸發 Close（觸發時釘子用掉）
      time: 4                 // 關閉幾秒
    },
    // 被動「依保存之規律所示」：第一次受到致命傷害時獲得「牧師的職責」——範圍變大、得到不會回復的特殊護盾「保存」
    duty: {
      name: '「依保存之規律所示」', en: 'As the Rule of Preservation Dictates', color: '#f2d27a',
      desc: '第一次受到致命傷害時獲得「牧師的職責」：攻擊與技能範圍 +50%，得到 300 點特殊護盾「保存」——一圈轉動的金色文字，不會回復。',
      buffName: '牧師的職責', shieldName: '保存',
      reach: 1.5,             // 攻擊與技能的範圍 × 多少
      shield: 300             // 護盾幾點（不會回復）
    },
    // 被動「震怒之日」：第一次受到致命傷害時生命鎖定在 1，進入第二階段
    diesirae: {
      name: '「震怒之日」', en: 'Dies Irae', color: '#fff6d8',
      desc: '第一次受到致命傷害時，生命鎖定在 1，進入第二階段：全場安靜 1 秒，光輪熄滅再亮起，瞳孔擴大，布帶全部張開；巨錘變成漆黑錘身、金色裂縫，第三段多一道光柱。護盾還在時生命不會低於 1；護盾打破後，再受任何傷害就死亡。處決和即死算致命傷害：第一階段會觸發這裡，第二階段算 150 傷害。樂曲全場同步播放，直到第二階段結束。',
      silence: 1,             // 進入第二階段時全場安靜幾秒（這段時間他不會受傷、不能動）
      slayAs: 150,            // 第二階段受到處決、即死：算幾點傷害
      pillar: { delay: 0.3, damage: 50, nails: 1 },      // 第三段多的那一道光柱：砸下之後幾秒落在同一個位置、傷害、附加幾根釘（半徑和砸下一樣）
      music: 'diesirae'       // 播哪一首（public/js/diesirae.js）
    },
    // 擁有者專屬被動（V0.36.2）：其他玩家看不到這兩個被動和介面；Boss 版沒有（build() 會拿掉）。指令的清單在 shared/admin.js，伺服器的檢查在 server/admin.js
    admin: {
      book: { name: '管理員參考書', en: "Administrator's Reference", key: 'KeyP', keyName: 'P', color: '#e8c66a', desc: '按 P 打開黑底金字的書：可以用中文、英文、關鍵字搜尋指令，每一條有說明、參數、範例；點一下帶進控制台，不直接執行。' },
      console: { name: '～', en: 'Console', key: 'Backquote', keyName: '～', color: '#f4f1e6', desc: '按 ～ 從上方滑下黑色的控制台：Tab 補完、上下鍵翻歷史，再按一次或 Esc 關閉。打開時角色停住，遊戲不暫停。會影響其他真人的指令要再按一次 Enter 確認。' }
    },
    skills: [{
      // Q：「審判」
      kind: 'judgment', name: '審判', en: 'Judgment', color: '#e8c66a',
      desc: '指定 300 px 內半徑 80 px 的範圍，1 秒預兆後，三根黑金方釘依序從天而降，每根 45 傷害並附加一根釘。三根全中就會觸發 Close。',
      cooldown: 8, range: 300, radius: 80, warn: 1, nails: 3, damage: 45, add: 1,
      gap: 0.25,              // 三根釘一根接一根落下，間隔幾秒
      icon: ['.yyy.yyy.yyy', '.ywy.ywy.ywy', '..Y...Y...Y.', '..Y...Y...Y.', '..Y...Y...Y.', '..Y...Y...Y.', '..Y...Y...Y.', '..Y...Y...Y.', '..w...w...w.', '............', '.YYYYYYYYYY.', '............']
    }, {
      // E：「受刑吧」
      kind: 'torment', name: '受刑吧', en: 'Receive Your Sentence', color: '#fff3c4',
      desc: '指定 250 px 內一名帶釘的敵人，身上的釘子把他固定在半空 1.5 秒，巨錘出現，把釘子一根一根敲進去，每根 60 傷害。正被 Close 的人算 3 根。Boss 和第 2 級以上的溫迪戈不會被固定，只受傷害。',
      cooldown: 14, range: 250, hold: 1.5, damage: 60, closedAs: 3,
      first: 0.35,            // 固定之後多久敲第一下（之後的幾下平均分在剩下的時間裡）
      pick: 48,               // 準心離目標多近算指到他
      icon: ['...wwwwww...', '..wyyyyyyw..', '..wyyooyyw..', '..wyyyyyyw..', '...wwwwww...', '.....yy.....', '.....yy.....', '....yyyy....', '.....YY.....', '.....YY.....', '.....YY.....', '.....ww.....']
    }, {
      // C：Shift+Delete
      kind: 'erase', name: 'Shift+Delete', en: 'Shift+Delete', color: '#f4f1e6',
      desc: '指定 220 px 內一名敵人，3 秒跑滿就直接死亡：不留屍體，不能被食用或吸收，也不觸發免死、復活和保命類效果。期間可以移動，不能攻擊。距離超過 300 px，或自己在這 3 秒內受到 120 傷害，就會中斷。對 Boss 改成 300 傷害。',
      cooldown: 60, range: 220, time: 3, leash: 300, breakDamage: 120, bossDamage: 300, pick: 48,
      failCooldown: 20,       // 中斷（刪除失敗）之後的冷卻
      icon: ['yyyyyyyyyyyy', 'ykkkkkkkkwwy', 'yyyyyyyyyyyy', 'y..........y', 'y..w....w..y', 'y...w..w...y', 'y....ww....y', 'y....ww....y', 'y...w..w...y', 'y..w....w..y', 'y..........y', 'yyyyyyyyyyyy']
    }]
  });
  // ------------------------------------------------------------------
  // 「魅影」（正式角色，V0.43）：手法型近戰。使用者指定的：生命 130、移速 +15%、九種武器的傷害／間隔／距離／效果、滑步、三個被動、三個技能的數字、外觀；
  //   其餘（製作端定的）列在 CHANGELOG.md 的 V0.43。伺服器邏輯在 server/phantom.js；角色圖 public/js/phantom.js、特效 public/js/masque.js。
  CHARACTERS.push({
    id: 'phantom', name: '魅影', en: 'Phantom',
    desc: '黑色晚禮服、暗紅內襯的長披風、白手套，素白面具遮住半張臉。手上那支銀頭短杖，每一次出手都會變成不一樣的東西——連他自己也只能提早知道下一件。',
    stats: { hp: 130, speed: 92 },                       // 生命 130；移速 = 80 × 1.15
    weapons: ['cane'],                                   // 變幻莫測（九種樣子的數值在 shared/weapons.js）
    look: {
      head: 'phantom', tall: true,
      skin: '#e6cdbd', hair: '#1c1a22',                  // 往後梳的黑髮
      coat: '#1b1a22', lining: '#7c1424',                // 黑色晚禮服與披風；暗紅內襯
      shirt: '#f2f1f4', vest: '#f4f2ee', vestTrim: '#c9ccd6',      // 白襯衫；素白面具；銀
      pants: '#16151c', boots: '#0f0e14', accent: '#c9ccd6', glow: '#b8203a'
    },
    fickle: {
      name: '不可預測的變化無常', en: 'Unpredictable Caprice', color: '#c9ccd6',
      desc: '每次攻擊隨機抽一種武器，不會連續兩次相同；揮空也會換。下一把只顯示在自己的準心旁，別人看不到。',
      minGap: 0.12
    },
    mask: {
      name: '追趕著某物的一生', en: 'A Life Spent in Pursuit', color: '#f4f2ee', scarName: '苦痛的傷痕',
      desc: '重生時戴上「面具」：獨立的 50 點護甲，先於其他護甲承受傷害，每條命只有一次，不能修復。面具碎裂後露出「苦痛的傷痕」：移速、攻速 +10%，保留到死亡。',
      armor: 50, move: 0.1, haste: 0.1
    },
    grace: {
      name: '神明的加護', en: 'Divine Grace', color: '#e8c66a', stackName: '加護-赫爾墨斯',
      desc: '開場隨機指定一名敵人，頭上的標記只有自己看得到。親手擊殺他得到 1 層「加護-赫爾墨斯」並指定下一個目標。每層：暴擊率 +3%、體力消耗 −5%、攻擊範圍與攻速 +3%、攻擊力 +1，可以無限疊加；暴擊率超過 100% 的部分變成暴擊傷害。死亡時失去一半（無條件捨去）。',
      crit: 0.03, stamina: 0.05, range: 0.03, haste: 0.03, damage: 1, lose: 0.5
    },
    slide: {
      name: '滑步', en: 'Glide', color: '#c9ccd6',
      desc: '按空白鍵朝移動方向滑 50 px，消耗 20 體力，最快 0.4 秒一次。打出去之後的收尾動作可以直接滑掉，滑完馬上能再出手。',
      distance: 50, speed: 420, cost: 20, gap: 0.4
    },
    skills: [{
      kind: 'unbind', name: '斬斷思維，解放肉體', en: 'Sever Thought, Free the Flesh', color: '#d8203c',
      desc: '6 秒內攻速 +30%、移速 +20%，每次攻擊自動往目標踏近一步，滑步不耗體力。立刻清除並免疫恐懼、混亂、魅惑（被控制時也按得出來）。代價：這段時間看不到下一把武器。',
      cooldown: 16, duration: 6, haste: 0.3, move: 0.2,
      step: 14, seek: 40,       // 踏近幾 px；武器搆得到的距離再多幾 px 以內找目標
      icon: ['............', 'GG........GG', '.GG......GG.', '..GG.rr.GG..', '...GGrrGG...', '....rwwr....', '....rwwr....', '...GGrrGG...', '..GG.rr.GG..', '.RR......RR.', 'RR........RR', '............']
    }, {
      kind: 'orbit', name: '環繞於凝固之血上三百三十圈', en: 'Three Hundred and Thirty Turns', color: '#a3142c',
      desc: '指定 160 px 內一名敵人，化成黑紅色的殘影繞著他旋轉 1.2 秒，造成 11 次傷害、每次 6，並流血 3 秒共 15。期間受到的傷害減半。結束時從準心那一側出來。地上留下一圈凝固的血 4 秒：敵人跨過會緩速 40%，自己踩上去移速 +20%。',
      cooldown: 14, range: 160, duration: 1.2, hits: 11, damage: 6, bleed: 15, bleedTime: 3, taken: 0.5,
      radius: 30, ringTime: 4, ringSlow: 0.4, ringSlowTime: 1, ringMove: 0.2, ringMoveTime: 0.5, ringWidth: 7, pick: 48,
      icon: ['....rrrr....', '..rrRRRRrr..', '.rRR....RRr.', '.rR......RR.', 'rR...GG...R.', 'rR..GwwG..Rr', 'rR..GwwG..Rr', '.R...GG...Rr', '.RR......Rr.', '.rRR....RRr.', '..rrRRRRrr..', '....rrrr....']
    }, {
      kind: 'furioso', name: 'Furioso', en: 'Furioso', color: '#eef0f7',
      desc: '九種武器都命中過一次才能使用，死亡不會清空，使用後重新累積。衝向 140 px 內一名敵人，第一下命中才會發動，沒中只進入 8 秒冷卻。3 秒內依序打出九種武器，每下 14 傷害，越打越快，最後一下大劍 45 傷害並擊飛。期間受到的傷害減半，不會被打斷。Boss 和第 2 級以上的溫迪戈不會被擊飛。',
      cooldown: 40, range: 140, missCooldown: 8, duration: 3, damage: 14, finish: 45, taken: 0.5,
      speed: 640, hitRadius: 15, pick: 48, knockback: 460, stun: 0.4, leash: 220,
      icon: ['G....w....G.', '.G...w...G..', '..G..w..G...', '...G.w.G....', '....Gwr.....', 'wwwwwwwwwwww', '....rwG.....', '...G.w.r....', '..G..w..r...', '.G...w...r..', 'G....w....r.', '.....w......']
    }]
  });
  // ------------------------------------------------------------------
  // 「歌利亞」（正式角色，V0.45）：坦克／主攻手，純數值型。使用者指定的：生命 300、移速 44、碰撞體積（受擊半徑 16、走路半徑 7；V0.48.1）、大劍的所有數字、格擋時的強制擊退、被動、兩個技能的數字、外觀；
  //   其餘（製作端定的）列在 CHANGELOG.md 的 V0.45。伺服器邏輯在 server/goliath.js；角色圖 public/js/goliath.js、特效 public/js/colossus.js。
  CHARACTERS.push({
    id: 'goliath', name: '歌利亞', en: 'Goliath',
    desc: '黑鐵重甲裡的無名巨人，頭盔只有一道細縫，沒有人看過他的臉。大劍拖在地上，一步一道刮痕。血最厚、走最慢、一刀最痛——但他追不上任何人，要靠隊友把人按住。',
    stats: { hp: 300, speed: 40, body: { r: 16, from: 0, to: 0, half: 0, flatR: 16, walk: 7 } },      // 生命 300；移速 40 px/s（80 × 0.5；V0.74.1 以前 44）；V0.48.1 起身體是半徑 16 px 的圓（一般 6；以前 9）、走路撞牆的半徑 7（一般 5）
    weapons: ['colossusblade'],                          // 大劍（數值在 shared/weapons.js）
    look: {
      head: 'goliath', tall: true,
      coat: '#23242b', plate: true, vestTrim: '#4b4e5a', skin: '#0b0b0e', hair: '#17181d', boots: '#121318', pack: '#2f313b', accent: '#5e626f', glow: '#d23a22'      // 一整塊黑鐵；glow = 勇士歌利亞時甲縫透出的暗紅
    },
    resist: {
      name: '歌利亞', en: 'Goliath',
      desc: '不會被擊退、擊飛、緩速，也不會有受擊硬直；衝撞他的人會停下來。暈眩、抓取、魅惑、混亂照樣有效。',
      knockback: 0, stun: 1, flinch: 0, anchor: true, noSlow: true
    },
    plating: {                                           // V0.47.1（使用者指定：不是法術的傷害都少受 40%，V0.48.1 以前是 30%）
      name: '重甲', en: 'Heavy Plate', taken: 0.4,
      desc: '不是法術的傷害都少受 40%：刀劍、槍彈、爆炸、衝撞、撕咬、流血都算。咒語、魔法火、血術、神力、絲線照樣全額（夜宴的血流不算血術）。'
    },
    skills: [{
      kind: 'sortie', name: '出擊', en: 'Sortie', color: '#d8a860',
      desc: '對 40 px 內的一名隊友發出請求，他在 3 秒內按 F 同意，就單手把他抓起來，0.4 秒後朝準心擲出去（最遠 240 px，飛得過掩體、飛不過牆）。飛行中不會受傷。落地時半徑 60 px 內的敵人受到 40 傷害並暈眩 0.8 秒，隊友移速 +25% 持續 3 秒。沒同意只冷卻 1 秒。需要隊友。',
      cooldown: 14, range: 40, ask: 3, denyCooldown: 1, lift: 0.4, liftMoveMult: 0.5,
      throwRange: 240, throwMin: 50, speed: 520, radius: 60, damage: 40, stun: 0.8, boost: 0.25, boostTime: 3,
      icon: ['.........yy.', '........ywwy', '......y.ywwy', '.....y...yy.', '...y....y...', '..y.........', '.oo..oo.....', 'oGGooGGo....', 'oGGGGGGo....', 'oGggggGo....', '.oGGGGo.....', '..oooo......']
    }, {
      kind: 'champion', name: '勇士歌利亞', en: 'Champion Goliath', color: '#d23a22',
      desc: '5.5 秒內移速變成 80 px/s，大劍變成 1 秒一下（舉劍 0.35 秒），揮劍不耗體力、沒有後搖；傷害和範圍不變。冷卻從結束開始算，死亡不會重置。',
      cooldown: 75, duration: 5.5, speed: 80, swing: 1, windup: 0.35,
      icon: ['.....ww.....', '.....ww.....', '....wGGw....', '....wGGw....', '....wGGw....', '....wGGw....', '....wGGw....', '.rr.wGGw.rr.', '.rRRRRRRRRr.', '..r..GG..r..', '.....GG.....', '.....rr.....']
    }]
  });
  // ------------------------------------------------------------------
  // 「樂團指揮」（正式角色，V0.47）：指揮型，兼情報、輔助、干擾，自己很弱。使用者指定的：生命 110、移速正常、指揮棒、指揮台、三個樂章、從頭再奏的數字和外觀；
  //   其餘（製作端定的）列在 CHANGELOG.md 的 V0.47。伺服器邏輯在 server/maestro.js；角色圖 public/js/maestro.js、特效 public/js/ensemble.js、樂曲 public/js/score.js。
  CHARACTERS.push({
    id: 'conductor', name: '樂團指揮', en: 'Conductor',
    command: true,                                       // 指揮型角色：夢魘操作他的時候會替整隊想、下指令（server/mind-lead.js；兩隊對抗的模式才有）
    desc: '銀灰短髮、深藍燕尾服、白手套，手上一支白色指揮棒。登台之後，一整團沒有臉的黑色樂手會在他身後站起來——拿著樂器，一點聲音也沒有，直到他舉起指揮棒。',
    stats: { hp: 110, speed: 80 },
    weapons: ['baton'],
    look: {
      head: 'maestro', tall: true,
      skin: '#e8d2c2', hair: '#b4bac6',                  // 銀灰短髮
      coat: '#1d2a4e', lining: '#c9d3e6',                // 深藍燕尾服；銀線
      shirt: '#f4f5f8', vest: '#e6eaf2', vestTrim: '#c9d3e6',
      pants: '#171c30', boots: '#0e1018', accent: '#c9d3e6', glow: '#9fb8f0'
    },
    aux: {
      kind: 'podium', name: '沉默的樂團', en: 'The Silent Orchestra', color: '#c9d3e6',
      desc: '按 V 原地升起指揮台，5 秒後升到最高，期間不能移動。升到最高才能演奏，效果覆蓋全圖。只能照 Q → E → C → R 的順序，每一首用過就鎖住，從頭再奏之後才全部重新開放；每首至少演奏 15 秒才能提早換下一首。指揮台有 500 生命，替他承受所有傷害（慢板的回復、返始詠嘆調的重置也算在台子上），他在台上不受任何負面狀態影響、不能移動，可以普攻。再按一次 V 下台，冷卻 12 秒；被打碎會中斷演奏、暈眩 1.5 秒，30 秒後才能再升起——正在演奏的那首算用掉，重新升台後從下一首接著演。敵人的小地圖會標出指揮台。沒有隊友的模式，我方效果只給自己、數值減半。',
      cooldown: 12, rise: 5, hp: 500, baseHp: 100, hitR: 14, stun: 1.5, broken: 30, minPlay: 15, hold: 0.5, solo: 0.5,
      aria: {
        name: '返始詠嘆調', en: 'Miserere', color: '#efe6c8',
        desc: '只有從頭再奏之後能用一次：短按 V 演奏（長按 V 下台）；直接開始慢板就視為放棄。開始演奏的那一刻，全隊的技能冷卻歸零、生命回到全滿（從頭再奏自己的冷卻、福爾圖娜的「修正」除外，倒下的人不會復活）。曲子有 45 秒，之後沒有別的效果，演奏 15 秒後就能接著演慢板。',
        duration: 45
      },
      icon: ['.....ww.....', '....wwww....', '....UwwU....', '...UUUUUU...', '...UUwwUU...', '....UUUU....', '..GGGGGGGG..', '..GkkkkkkG..', '.GGGGGGGGGG.', '.GkkkkkkkkG.', 'GGGGGGGGGGGG', '............']
    },
    skills: [{
      kind: 'adagio', name: 'Adagio Cantabile', en: '如歌的慢板', color: '#7fa6e8',
      desc: '演奏 45 秒。我方受到的傷害有 25% 轉成治療；敵方移速 −20%。我方看得到全場所有人的生命。',
      duration: 45, refund: 0.25, slow: 0.2, lag: 0,
      icon: ['............', '.UUUUUUUUUU.', '......w.....', '.UUUUUwwUUU.', '......w.w...', '.UUUUUwUUUU.', '......w.....', '.UUwwwwUUUU.', '..wwwww.....', '.UUwwwUUUUU.', '............', '............']
    }, {
      kind: 'moderato', name: 'Moderato', en: '中板', color: '#c9d3e6',
      desc: '演奏 60 秒，拍子跟著錄音走（大約一秒一個重拍，真人演奏，速度會浮動）。我方移速、攻速 +15%、不受緩速，造成傷害的 5% 轉成自己的治療；攻擊在重拍前後 0.12 秒內命中，暴擊率 +50%。我方每 2 秒看到一次全部敵人的位置，也看得到誰的大招已經好了。',
      duration: 60, window: 0.12, crit: 0.5, move: 0.15, haste: 0.15, leech: 0.05, steady: true, jam: false, ping: 2,
      icon: ['............', '....wwwwwww.', '....w.....w.', '....wwwwwww.', '....w.....w.', '.UUUwUUUUUw.', '....w.....w.', '.UwwwUUUwww.', '.wwww..wwww.', '.UwwUUUUwwU.', '............', '............']
    }, {
      kind: 'presto', name: 'Presto Passionato', en: '熱情的急板', color: '#f2f5fb',
      desc: '演奏 40 秒。我方全體「狂亂」：不會被暈眩、硬直、擊退、擊飛、抓走，也不會中任何負面狀態；傷害照樣會受。生命低於三成的敵人全隊都看得到。開始 15 秒之後就可以從頭再奏。',
      duration: 40, frenzy: true, delay: 0, drag: 0, low: 0.3,
      icon: ['..wwwwwwwww.', '..w.w.w.w.w.', '..wwwwwwwww.', '..w.w.w.w.w.', '..wwwwwwwww.', '..w.w.w.w.w.', '..w.w.w.w.w.', 'UwwUwUwwUwUU', 'ww.ww.ww.ww.', 'UUUUUUUUUUUU', '............', '............']
    }],
    ult: {
      kind: 'dacapo', name: 'Da Capo', en: '從頭再奏', color: '#9fb8f0',
      desc: '在指揮台上舉棒 1.5 秒，全體隊友回到 8 秒前的位置和生命；8 秒內倒下的隊友會復活，生命為三成（被永久刪除的人救不回來）。敵人不受影響。急板開始 15 秒之後才能用。施放後指揮台留著，Q、E、C 全部重新開放，並開放一次返始詠嘆調（短按 V）。沒有隊友的模式：自己的生命和指揮台各補回 8 秒內失去的一半。',
      cooldown: 120, cast: 1.5, back: 8, revive: 0.3,
      icon: ['...wwwwww...', '..w......w..', '.w........w.', 'w..U.U.....w', 'w.......U..w', 'w..U.U..w...', '.......www..', '.w....wwwww.', '..w.....w...', '...w....w...', '....wwww....', '............']
    }
  });
  // ------------------------------------------------------------------
  // 「歌利亞勇士」（測試用角色，V0.50）：歌利亞一族裡最強的那一位，正式角色「歌利亞」是同族的後輩（後輩的 E「勇士歌利亞」就是借他的名號）。
  //   使用者指定的：生命 600、移速 80、受擊半徑 14、走路照一般大小、巨劍和「越戰越勇」的所有數字、被動、出擊和歌利亞完全相同；其餘（製作端定的）列在 CHANGELOG.md 的 V0.50。
  //   伺服器邏輯在 server/goliath.js（和歌利亞同一份）、別人遇到他的反應在 server/awe.js；角色圖 public/js/paragon.js、特效 public/js/colossus.js、public/js/titan.js。
  (function () {
    var G = null, i, sortie = {}, k; for (i = 0; i < CHARACTERS.length; i++) if (CHARACTERS[i].id === 'goliath') G = CHARACTERS[i];
    for (k in G.skills[0]) sortie[k] = G.skills[0][k];      // 出擊：同一筆資料抄過來，歌利亞的改了他也跟著改
    CHARACTERS.push({
      id: 'paragon', name: '歌利亞勇士', title: '真正的那一位', en: 'Champion of Goliath', test: true,
      desc: '測試用角色。歌利亞一族最強的戰士，傳說裡真正的那一位。黑鐵重甲的每一道縫都透著暗紅的光，沒有人看過他的臉。巨劍扛在肩上，比他整個人還長；走過的地方，灰塵會先跳起來。',
      stats: { hp: 600, speed: 80, body: { r: 14, from: 0, to: 0, half: 0, flatR: 14, walk: 5 } },
      weapons: ['titansword'],
      look: {
        head: 'paragon', tall: true,
        coat: '#23242b', plate: true, vestTrim: '#4b4e5a', skin: '#0b0b0e', hair: '#17181d', boots: '#121318', pack: '#2f313b', accent: '#5e626f', glow: '#d23a22'      // 和歌利亞同一套黑鐵；甲縫的光一直亮著
      },
      resist: {
        name: '歌利亞', en: 'Goliath',
        desc: '不會被擊退、擊飛、緩速，也不會有受擊硬直；衝撞他的人會停下來。不會被暈眩，只有揮完劍、正在拔劍的那 2 秒例外。抓取、魅惑、混亂照樣有效，但舉劍到揮完打不斷，揮完才生效。',
        knockback: 0, stun: 1, flinch: 0, anchor: true, noSlow: true, noStun: true
      },
      war: {
        name: '越戰越勇', en: 'Battle-Hardened', color: '#ff7a3c', max: 5, time: 15, faster: 0.1, damage: 15, horde: 5,
        desc: '每殺一個人獲得 1 層，最多 5 層，持續 15 秒，再殺人就重新計時。每層讓舉劍和拔劍縮短 10%、巨劍傷害 +15。時間到一次掉一層；死亡全部清空。喪屍每 5 隻算一次，召喚物不算。'
      },
      awe: {                                               // 每一句最多 10 個字（標點也算）
        pause: 0.6,
        foe: {
          goliath: '……是您', vampire: '這血……不該碰', wendigo: '他……是真的？', lich: '卷軸上寫過他', dullahan: '馬……不肯往前', succubus: '哎呀，這位不好騙呢', marksman: '這一發，先別浪費', skinwalker: '這張皮，剝不下來',
          yulefiend: '名單上……沒有他', miko: '好重的……戰意', fortuna: '這條線，我剪不動', phantom: '終於……等到你了', conductor: '這不在我的樂譜上', banshee: '他的死，我寫不出來', happyrose: '不好玩，他不笑', lindworm: '（鱗片全部豎了起來）', hound: '威脅等級：極高。', lunarknight: '盾，擋不住這一刀', imperial: '鐵殼再厚……也會裂', ruyi: '……連影子都沒有', damagecontrol: '糾正對象，體積過大'
        },
        ally: {
          goliath: '請讓我跟著您', vampire: '今晚，會很豐盛', wendigo: '傳說……站在我旁邊', lich: '今天要寫進卷軸', dullahan: '能與您並肩，值了', succubus: '有你在，我就放心玩囉', marksman: '你開路，我收尾', skinwalker: '好險，你是這邊的',
          yulefiend: '好孩子名單，加一', miko: '戰神……與我們同在', fortuna: '這一局，線很清楚', phantom: '能同台，是我的榮幸', conductor: '最強音，交給你', banshee: '今天有得哭了', happyrose: '嘻嘻，大個子好棒', lindworm: '（把身體盤到他腳邊）', hound: '很榮幸與您同行。', lunarknight: '程序確認：由您先行', imperial: '末將……為您開道', ruyi: '請……別為我斷弦', damagecontrol: '您不需要糾正'
        }
      },
      skills: [sortie]
    });
  })();
  // ------------------------------------------------------------------
  // 「女妖」（正式角色，V0.51）：術士型主攻手，普攻掛蝶、技能引爆、越殺越強。使用者指定的：生命 90、移速 +5%、咒言、兩個被動、三個技能與強化 C 的數字、外觀；
  //   其餘（製作端定的）列在 CHANGELOG.md 的 V0.51。伺服器邏輯在 server/banshee.js；角色圖 public/js/banshee.js、特效 public/js/elegy.js。
  CHARACTERS.push({
    id: 'banshee', name: '女妖', en: 'Banshee', silent: true,
    desc: '黑色蕾絲喪服，黑面紗遮住整張臉，只看得到兩道淚痕。她離地飄著走，沒有腳步聲，身邊總跟著幾隻蝴蝶：白的替活人飛，黑的替死人飛。她先替你哭，然後你才死。',
    stats: { hp: 90, speed: 84 },                        // 生命 90；移速 = 80 × 1.05
    weapons: ['dirge'],
    look: {
      head: 'banshee', tall: true, float: true,
      skin: '#cfd3e2', hair: '#15131c',                  // 面紗下的淚痕、黑髮
      coat: '#1a1720', lining: '#3a3348',                // 喪服；蕾絲
      vest: '#bfe4ff', vestTrim: '#8a2036',              // 生蝶的淡藍、死蝶的暗紅邊
      pants: '#121018', boots: '#0c0a10', accent: '#5a5270', glow: '#bfe4ff'
    },
    moths: {
      name: '四散之蝶', en: 'Scattered Butterflies', color: '#bfe4ff',
      desc: '普攻輪流附上生蝶、死蝶，兩種分開算，各留 6 秒，再附上就重新計時。生蝶滿 4 層：混亂 2 秒並暈眩 0.6 秒，不吃減半類的抗性；同一人 5 秒內不會再累積生蝶。死蝶滿 4 層：引爆 45 傷害，70 px 內的其他敵人各受 15 傷害、沾上 2 層死蝶，可以連鎖。Boss、神父不會混亂和暈眩，改成 2 秒內受到的傷害 +10%。',
      time: 6, need: 4, confuse: 2, taken: 1.3, stun: 0.6, lock: 5, grief: 0.1, griefTime: 2, damage: 45, spread: 70, spreadDamage: 15, spreadStacks: 2, chain: 0.12
    },
    tears: {
      name: '女妖巫術', en: 'Banshee\'s Craft', color: '#9fb8d8',
      desc: '每擊殺一名敵人，或引爆死蝶兩次，獲得 1 層淚水，最多 10 層；3、6、10 層各換一個階段，效果累加。死亡時失去一半（無條件捨去），掉到 10 層以下會自動翻回第一組技能。喪屍每 10 隻算一次，召喚物不算。',
      max: 10, bursts: 2, lose: 0.5, horde: 10,
      ills: { slow: 0.25, sight: 100, bleed: 12, lag: 0.15, heal: 0.5 },
      stages: [
        { at: 0, name: '未編成的輓歌', note: '還沒有加成' },
        { at: 3, name: '哀言', note: '普攻射程 +35%，並緩速 20%，1 秒', range: 0.35, slow: 0.2, slowTime: 1 },
        { at: 6, name: '無人聽聞的悲歌', note: '技能範圍 +20%，每次命中隨機附上一種負面效果 2 秒；普攻在落點炸開（半徑 35 px，打中人、撞牆、飛到最遠都會炸）：旁邊的人受 60%，炸到的每個人隨機附上 2 種負面效果 1 秒', wide: 0.2, ill: 2, shotIll: 1, shotIlls: 2, splash: 35, splashDamage: 0.6 },
        { at: 10, name: '輓歌', note: '攻擊速度 +25%（0.4 秒一發）；第一組的 C 變成「無盡悲嘆」；按 X 翻到手稿背面，換成第二組技能', haste: 0.25, endless: 1 }
      ]
    },
    sets: {
      name: '手稿的兩面', shared: true, swap: 0.3, lockTears: 10,
      list: [{ name: '正面', en: 'Recto', color: '#bfe4ff', skills: [{
      kind: 'condole', name: '予逝者以祝賀', en: 'Congratulations to the Departed', color: '#8a2036',
      desc: '在準心處（最遠 220 px）炸開一群黑蝶，半徑 60 px，30 傷害，附上 2 層死蝶。範圍內 10 秒內有人死過（不分敵我），亡者身上會湧出更多蝴蝶：傷害 +20，死蝶多 1 層。最近的死亡地點會開一朵小白花，只有她看得到。',
      cooldown: 8, range: 220, radius: 60, delay: 0.25, damage: 30, stacks: 2, graveTime: 10, graveDamage: 20, graveStacks: 1,
      icon: ['.R........R.', 'RrR..RR..RrR', 'RrrRRrrRRrrR', '.RrrRrrRrrR.', '..RRRwwRRR..', '...RwwwwR...', '..RRRwwRRR..', '.RrrRrrRrrR.', 'RrrRRrrRRrrR', 'RrR..RR..RrR', '.R........R.', '............']
    }, {
      kind: 'lament', name: '予彌留者以哀悼', en: 'Condolences to the Dying', color: '#bfe4ff',
      desc: '朝前方扇形（130 px、90°）放出白蝶，20 傷害，附上 2 層生蝶，緩速 30%，2 秒。生命低於四成的敵人改成附上 3 層，並且 4 秒內無法回復生命。',
      cooldown: 12, range: 130, arc: 90, damage: 20, stacks: 2, slow: 0.3, slowTime: 2, low: 0.4, lowStacks: 3, noHeal: 4,
      icon: ['............', '.ww......ww.', 'wUUw.ww.wUUw', 'wUUUwUUwUUUw', '.wUUUwwUUUw.', '..wwUwwUww..', '...wUwwUw...', '..wUUwwUUw..', '..wUw..wUw..', '...w....w...', '............', '............']
    }, {
      kind: 'keening', name: '輓歌', en: 'The Elegy', color: '#cfd6ea',
      desc: '吟唱 1 秒後向四周擴散一圈哭聲，半徑 140 px，穿牆，40 傷害，並立刻引爆範圍內所有蝴蝶，不用等滿層：每層死蝶 +12 傷害，每層生蝶讓他混亂 0.4 秒。有死蝶的敵人各算一次引爆，也會傳播。吟唱途中被控制會中斷。',
      cooldown: 20, charge: 1, chargeMoveMult: 0.5, cancelCooldown: 3, radius: 140, damage: 40, perDeath: 12, perLife: 0.4,
      endless: {
        name: '無盡悲嘆', en: 'Endless Wail', color: '#e6ecff',
        desc: '十層淚水時取代輓歌。面紗揚起，持續哭泣 5 秒，期間能以一半速度移動，不能普攻。每秒一聲，半徑 168 px，穿牆：25 傷害，附上生蝶、死蝶各 1 層；最後一聲引爆所有剩下的蝴蝶。被暈眩或抓住會中斷。不消耗淚水。',
        cooldown: 35, duration: 5, every: 1, damage: 25, stacks: 1, moveMult: 0.5,
        icon: ['U.wUwwwwUw.U', '.w.UGGGGU.w.', 'w.wGmmmmGw.w', 'U.GmmmmmmG.U', 'w.GmwmmwmG.w', 'w.GmUmmUmG.w', 'w.GmUwwUmG.w', 'U.GmUwwUmG.U', 'w.wGmwwmGw.w', '.w.UGGGGU.w.', 'U.wUwwwwUw.U', '..w..UU..w..']
      },
      icon: ['....GGGG....', '...GmmmmG...', '..GmmmmmmG..', '..GmwmmwmG..', '..GmUmmUmG..', 'w.GmUmmUmG.w', '..GmUwwUmG..', 'w..GmwwmG..w', '.w..GwwG..w.', 'w.w..GG..w.w', '.w........w.', '..ww....ww..']
    }] }, { name: '背面', en: 'Verso', color: '#8fd8e8', skills: [{
      kind: 'resound', name: '異界的迴響', en: 'Echo from Elsewhere', color: '#7fd4ea',
      desc: '按下立刻生效：以自己為中心、半徑 180 px、穿牆的敵人強制混亂 2 秒、暈眩 0.8 秒，不吃減半類的抗性。沒有傷害。Boss、神父免疫。',
      cooldown: 18, radius: 180, confuse: 2, stun: 0.8,
      icon: ['....UUUU....', '..UU....UU..', '.U..CCCC..U.', 'U..C....C..U', 'U.C..ww..C.U', 'U.C.w..w.C.U', 'U.C.w..w.C.U', 'U.C..ww..C.U', 'U..C....C..U', '.U..CCCC..U.', '..UU....UU..', '....UUUU....']
    }, {
      kind: 'rewrite', name: '扭曲現實的曲調', en: 'A Tune That Bends the Real', color: '#e6d9ff',
      desc: '三行歌詞裡隨機一行成真，機率相同。「從未唱過」：自己隨機一個冷卻中的技能歸零，包括這一招。「我不在此處」：3 秒內無法被攻擊，也不受控制，照常攻擊和放技能。「你們會活著」：半徑 200 px 內的友方（包括自己）各得到 2 ～ 3 種隨機的正面效果，5 秒。',
      cooldown: 14, absent: 3, radius: 200, boonTime: 5, boonMin: 2, boonMax: 3, move: 0.2, haste: 0.2, dealt: 0.15, taken: 0.2, regen: 5,
      icon: ['............', '.GGGGGGGGG..', 'RRRRRRRRRRRR', '.GGGGGGGGG..', '............', '.wwwwwwwww..', '.wwwwwwwww..', '............', '.GGGGGGG....', 'RRRRRRRRRRRR', '.GGGGGGG....', '............']
    }, {
      kind: 'stillsong', name: '沉默的旋律', en: 'The Silent Melody', color: '#eef2f8',
      desc: '吟唱 0.6 秒，範圍內所有聲音突然消失，接著爆出尖銳的噪音。半徑 200 px、穿牆，造成最大生命 30% 的固定傷害（Boss 最多 120）；被打中的人耳鳴 3 秒，其他聲音變得模糊，聽不清腳步聲。吟唱中被控制會中斷。',
      cooldown: 40, charge: 0.6, chargeMoveMult: 0.5, cancelCooldown: 3, radius: 200, percent: 0.3, bossMax: 120, ring: 3,
      icon: ['............', '.....w......', '.....w......', '..w..w..w...', '..w.www.w...', 'wwwwwwwwwwww', 'RRRRRRRRRRRR', '..w.www.w...', '..w..w..w...', '.....w......', '.....w......', '............']
    }] }]
    }
  });
  // V0.56 第 5 批：賭場的警衛（電腦控制，選不到；樣子由 public/js/casinofolk.js 畫，規則在 server/casinolaw.js）。只會抓人，不會打人
  CHARACTERS.push({
    id: 'cz_guard', name: '警衛', en: 'Guard', npc: true, desc: '賭場的警衛。看到犯規的人會追上來。',
    stats: { hp: 160, speed: 76 }, weapons: ['fists'],      // 移速比一般人慢一點點：一直衝刺甩得掉一個，甩不掉一群
    look: { head: 'hair', coat: '#2c3352', skin: '#dba67c', hair: '#2a1d18', boots: '#1c1a22', pack: '#252b47', accent: '#e0b84a', build: 1.1 }
  });
  // ------------------------------------------------------------------
  // 「快樂玫瑰」（正式角色，V0.62）：近戰控制型，用技能把「快感」疊到敵人身上，疊滿三層之後選一個：C 直接殺一個，或 R 讓一群人混亂。
  //   使用者指定的：生命 120、移速 +5%、兩個被動、花尾、三個技能和 R 的數字、外觀（大紅花當頭、黃色花心、兩顆黑眼睛、長滿白色軟刺的綠色藤尾、沒有手腳、浮在空中）；
  //   其餘（製作端定的）列在 CHANGELOG.md 的 V0.62。伺服器邏輯在 server/rose.js；角色圖 public/js/rose.js、特效 public/js/bloom.js。
  //   清單的編號接在賭場的警衛後面（新角色只能加在最後）。
  CHARACTERS.push({
    id: 'happyrose', name: '荊棘公交', en: 'Thorn Bus',
    desc: '一朵比人頭還大的紅花，花瓣一層疊一層，黃色的花心兩邊各有一顆無辜的黑眼睛。花底下沒有手也沒有腳，只有一條彎彎的綠色藤尾，長滿白白軟軟的刺。它浮在半空中，一路輕輕搖著尾巴，看起來只是想跟你玩。被它碰過的人都笑得停不下來。',
    stats: { hp: 120, speed: 84 },                       // 生命 120；移速 = 80 × 1.05
    weapons: ['bloomtail'],
    look: {
      head: 'rose', tall: true, float: true,
      skin: '#d8303a', hair: '#9c1f2a',                  // 花瓣、花瓣的暗面
      coat: '#5fae4c', lining: '#3d7a36',                // 藤尾、藤尾的暗面
      vest: '#f2b632', vestTrim: '#f4f7ea',              // 花心、白色的軟刺
      pants: '#3d7a36', boots: '#2c5a28', accent: '#ff8fb0', glow: '#ffd0dc'
    },
    supple: {
      name: '柔體', en: 'Soft Body', color: '#6fbf5a',
      desc: '身體又軟又滑：免疫所有遠程普攻的傷害和附加效果（子彈、咒言這種射出去的普攻）。技能、爆炸、範圍效果、近戰照常受傷。'
    },
    thrill: {
      name: '難以忍受的快感', en: 'Unbearable Bliss', color: '#ff8fb0', stackName: '快感', dazeName: '狂喜與戒斷',
      desc: '技能命中敵人時附上 1 層「快感」，並回復自己 5% 最大生命（每次施放只回一次）。快感留 8 秒，再疊就重新計時，最多 5 層，頭上的小花瓣就是層數。按 R 引爆身邊滿 3 層的敵人：「狂喜與戒斷」——混亂 10 秒，超過 3 層每多一層 +3 秒。被引爆的人 8 秒內不會再累積快感。',
      time: 8, max: 5, need: 3, heal: 0.05, lock: 8, confuse: 10, extra: 3, taken: 1.3, bossMult: 0.3
    },
    skills: [{
      kind: 'thrust', name: '鑽心之愉', en: 'Heartfelt Delight', color: '#6fbf5a',
      desc: '尾尖向前直刺 130 px，鑽進第一個碰到的人胸口：30 傷害、定身 0.6 秒、附上 1 層快感；對方身上已經有快感時改成附上 2 層。牆和掩體擋得住。',
      cooldown: 9, range: 130, width: 6, damage: 30, root: 0.6, stacks: 1, stacksMore: 2,
      icon: ['..........ww', '.........wnw', '........wnnw', '.......wnNw.', '..w...wnNw..', '.wnw.wnNw...', '.wnNwnNw....', '..wnNNw.rr..', '...wNw.rffr.', '..wnNw..rfr.', '.wnNw....r..', '.ww.........']
    }, {
      kind: 'giggle', name: '嬉皮笑臉', en: 'Giggle Fit', color: '#f2b632',
      desc: '發出一串笑聲，110 px 內的敵人忍不住跟著笑（穿牆）：15 傷害、緩速 40% 共 2 秒、附上 1 層快感。自己移速 +30%，2 秒。',
      cooldown: 14, radius: 110, damage: 15, slow: 0.4, slowTime: 2, stacks: 1, speed: 0.3, speedTime: 2,
      icon: ['...rrrrrr...', '..rRrrrrRr..', '.rrrrrrrrrr.', 'rrkkrrrrkkrr', 'rrkwrryrkwrr', 'rrrrryyrrrrr', 'rrkrrrrrrkrr', '.rrkkkkkkrr.', '..rrkffkrr..', '...rrrrrr...', 'y....yy....y', '.y...yy...y.']
    }, {
      kind: 'pop', name: '小腦袋瓜要爆炸嘍', en: 'Little Head Goes Pop', color: '#e5484d',
      desc: '準心指向 200 px 內一名快感滿 3 層的敵人才能放。蓄力 1.5 秒，他的頭越脹越大，所有人都看得到；時間到炸成滿天花瓣，直接擊殺（保命被動照常生效）。自己被暈眩、抓住或擊殺，他的快感被清掉或掉到 3 層以下，或他跑出 260 px：中斷，冷卻改成 10 秒。',
      cooldown: 60, range: 200, pick: 40, charge: 1.5, chargeMoveMult: 0.5, leash: 260, failCooldown: 10,
      icon: ['f..r....r..f', '..rfr..rfr..', '.r.ssssss.r.', '..ssssssss..', 'r.skksskks.r', '..skwsskws..', '..ssssssss..', 'r.ssrrrrss.r', '..sssrrsss..', '.r.ssssss.r.', '..rfr..rfr..', 'f..r....r..f']
    }],
    ult: {
      kind: 'climax', name: '狂喜與戒斷', en: 'Rapture and Withdrawal', color: '#ff8fb0',
      desc: '引爆 200 px 內所有快感滿 3 層的敵人（穿牆）：30 傷害和「狂喜與戒斷」，清空他們的快感。引爆本身不會再疊快感、也不回血。附近沒有滿 3 層的敵人就放不出來，不進冷卻。',
      cooldown: 3, radius: 200, damage: 30,
      icon: ['.f...rr...f.', '..f.rffr.f..', '...rffffr...', '.rrfffwffrr.', 'rfffwwwwfffr', 'rffwwyywwffr', 'rffwwyywwffr', 'rfffwwwwfffr', '.rrfffwffrr.', '...rffffr...', '..f.rffr.f..', '.f...rr...f.']
    }
  });
  // ------------------------------------------------------------------
  // 「林德蠕龍」（正式角色，V0.63）：坦克／控場——沒有 Q、E、C、終結技，純粹靠手長和硬。頭後面拖著一節一節的身體：敵人走不過去、子彈打在上面算打中他。
  //   使用者指定的：生命 250、移速 −20%（64 px/s）、身體約 7 節共 84 px（頭的受擊半徑 10、身體 8）、擋路與 1.5 秒翻過去、兩把武器的數字、
  //   類龍種（免疫負面狀態、受到的傷害 −30%）、龍鱗（30 點、還在時減傷共 60%、移速再 −15% = 52 px/s、連續 10 秒沒受傷全部長回來）；
  //   其餘（製作端定的）列在 CHANGELOG.md 的 V0.63。伺服器邏輯在 server/lindworm.js；角色圖和身體 public/js/wyrm.js、特效 public/js/wyrmfx.js。
  //   外觀：北歐傳說裡的林德蠕龍——沒有翅膀、只有一對前爪的長蛇龍。造型是自己設計的。
  CHARACTERS.push({
    id: 'lindworm', name: '林德蠕龍', en: 'Lindworm',
    desc: '沒有翅膀，也沒有後腳，只有一對前爪，和拖在後面、怎麼走都走不完的身體。牠趴在路中間的時候，那條路就不再是路。青苔色的鱗片一片壓著一片，敲起來像石頭；鱗片底下的皮很淺，沒幾個人看過。牠不追人——牠只是不讓開。',
    stats: { hp: 350, speed: 64, hitR: 10 },             // 生命 350（V0.74.1 以前 250）；移速 = 80 × 0.8；頭的受擊半徑 10（身體的在 wyrm.r）
    weapons: ['wyrmclaw', 'venombreath'],                // 1 前爪＋尾掃、2 毒液吐息（數值在 shared/weapons.js）
    look: {
      head: 'lindworm', tall: true,
      skin: '#3f5a3a', hair: '#243527',                  // 鱗片、背脊那一排深色的棘
      coat: '#6b8f52', lining: '#a9b78c',                // 鱗片的亮面、鱗片底下比較淺的皮
      vest: '#c9c49a', vestTrim: '#e6dfc4',              // 腹部、爪子和角
      pants: '#2f4630', boots: '#1e2c20', accent: '#7fd04a', glow: '#f2b632'      // 暗面；毒液；眼睛
    },
    wyrm: {
      name: '長身', en: 'Endless Body', color: '#6b8f52',
      desc: '頭後面拖著 7 節身體，一共 84 px，一節一節照著頭走過的路跟上來。每一節都打得到（同一次攻擊只算一次）。敵人走不過牠的身體，子彈打在身體上算打中牠；隊友和隊友的子彈直接穿過。被擋住的人持續往身體上擠 1.5 秒就能翻過去。',
      segs: 7, gap: 12, r: 8, squeeze: 1.5, over: 1, edge: 3
    },
    dragonkin: {
      name: '類龍種', en: 'Dragonkin', color: '#6b8f52',
      desc: '免疫所有負面狀態：緩速、眩暈、恐懼、混亂、魅惑、定身、流血、中毒、視野變暗、無法回復……標示為強制的也一樣。擊退、擊飛、拉扯、抓取照樣有效。蝴蝶、咒印這類層數照樣疊得上去，引爆照樣受傷，只是附帶的混亂與眩暈無效。受到的所有傷害 −30%（固定傷害也算，直接處決不算）。',
      taken: 0.3
    },
    dragonscale: {
      name: '龍鱗', en: 'Dragonscale', color: '#3f5a3a',
      desc: '30 點特殊護甲，受傷時最先扣。龍鱗還在的時候：減傷提高到一共 60%，移速再慢 15%（52 px/s）。扣完整片剝落、露出較淺的皮，移速恢復。連續 10 秒沒受傷，龍鱗從頭到尾一節一節長回來。血條旁邊看得到龍鱗的量，敵我都看得到。',
      max: 30, taken: 0.6, slow: 0.15, regen: 10, wave: 0.12
    }
  });
  // 「獵犬」（正式角色，V0.64）：正子腦步兵戰車 A-01。輔助／主攻手——射程和射速是優勢，生命很少（V0.64.6 起沒有正面裝甲，使用者要求）。
  //   使用者指定的：生命 50、最高移速 120、駕駛的手感（W/S 前進後退、A/D 轉向、靜止到全速約 3 秒、倒車 50、側滑、撞牆歸零、擠開人）、空白鍵全速、
  //   兩個被動、兩把武器的數字、Q 煙霧彈和 E 開啟後門的數字、外觀；其餘（製作端定的，包括整個 C「標定」）列在 CHANGELOG.md 的 V0.64。
  //   伺服器邏輯在 server/hound.js；角色圖 public/js/hound.js、特效 public/js/kennel.js。
  //   清單的編號接在快樂玫瑰後面（新角色只能加在最後）。
  CHARACTERS.push({
    id: 'hound', name: '獵犬', title: '正子腦步兵戰車 A-01', en: 'Hound',
    desc: '東洲聯合防衛軍的獵犬級步兵戰車，編號 A-01。深灰色的裝甲，綠色的識別燈，車身側面漆著狼頭。開車的是一顆正子腦——車上沒有任何乘員，後艙的座位一直空著，燈一直亮著。它說話有禮貌、句子很短，把每一個隊友都當成要護送的步兵。問它車裡為什麼沒有人，它會改談任務。',
    stats: { hp: 50, speed: 120, body: { car: true, r: 13, half: 13, from: 0, to: 0, flatR: 13, walk: 13 } },      // 受擊：沿著車身的長條（長 52、寬 26，四個角是圓的）；撞牆：直徑 26 的圓
    weapons: ['autocannon', 'lightmissile'],
    silent: true,                                          // 沒有腳步聲（聽到的是引擎聲）；夢魘不會因為它沒有腳步聲就懷疑它是穿著皮的皮行者
    look: {
      head: 'hound', tall: true,
      coat: '#4b4e57', lining: '#33353d', plate: true,     // 裝甲、裝甲的暗面
      vest: '#5e626d', vestTrim: '#2a2c33',                // 砲塔、接縫
      skin: '#23252b', hair: '#1a1b20',                    // 履帶、砲管
      boots: '#17181c', pack: '#3c3f47', accent: '#5cff7a', glow: '#b8ffc6'      // accent = 綠色識別燈
    },
    vehicle: {
      name: '駕駛', en: 'Tracked Drive', color: '#9aa3b2',
      desc: 'W／S 前進、倒車，A／D 讓車身往左、往右轉，砲塔跟著準心自己轉（手機：搖桿推哪裡，車頭就轉向哪裡）。從靜止到全速（120 px/s）約 3 秒，倒車最高 50。高速轉彎會側滑，正面撞到牆速度歸零；碰到箱子、柱子這種小東西會自己滑過去。撞到人不造成傷害，只會把人擠開。沒有一般的衝刺。視野比其他角色遠 30%。',
      len: 52, wid: 26, accelTime: 3, brake: 170, coast: 45, reverse: 50, turn: 150, turnFast: 80, grip: 8, gripFast: 1.6, crash: 0.8, crashSpeed: 30, assist: 24, sight: 1.3,
      boost: {
        name: '全速', en: 'Flank Speed', color: '#5cff7a',
        desc: '空白鍵：2 秒內最高速度提高到 160 px/s，加速也變快。冷卻 10 秒。',
        speed: 160, time: 2, cooldown: 10, accel: 2.5
      }
    },
    positronic: {
      name: '正子腦', en: 'Positronic Brain', color: '#5cff7a',
      desc: '開車的不是人：免疫恐懼、魅惑、混亂、流血、中毒。緩速、暈眩、定身照樣有效。'
    },
    skills: [{
      kind: 'smokeshot', name: '煙霧彈', en: 'Smoke Launchers', color: '#c9d3e6',
      desc: '按一下往準心的位置射出一顆（最遠 250 px），落地散開成半徑 55 px 的煙幕，持續 6 秒。一共 6 顆，每顆至少間隔 0.3 秒，可以連成一道煙牆；六顆全部射完才開始冷卻 20 秒，冷卻完一次補滿。敵人看不到煙裡面、對煙裡的人的鎖定會中斷；在煙裡開火會露出砲口的火光。',
      cooldown: 20, charges: 6, gap: 0.3, range: 250, minRange: 30, radius: 55, duration: 6, flight: 0.45, reveal: 20,
      icon: ['....GGww....', '..GGwwwwGG..', '.GwwwwwwwwG.', '.GwwGGwwwwG.', '..GGwwwwGG..', '....GwwG....', '.....gg.....', '....kggk....', '....kgek....', '....kggk....', '....kggk....', '....kkkk....']
    }, {
      kind: 'ramp', name: '開啟後門', en: 'Rear Ramp', color: '#5cff7a',
      desc: '按一下放下車尾的斜坡門，再按一下關上（開、關各 0.5 秒，沒有冷卻）。門開著時最高速度降到 60 px/s，隊友從車尾走進來就上車，最多 2 人，往外走就下車。門關著時乘客不會受傷，也不能攻擊；乘客按 F 可以從裡面開門下車。門開著時從車尾打進來的攻擊會打到乘客。下車的隊友得到 20 點護甲、移速 +20%，持續 3 秒（同一個人 12 秒內只有一次）。車被打爆時乘客彈出來，各受 30 傷害。沒有隊友的模式改成「自動維修」：停車 3 秒回復 20 生命，受傷就中斷，冷卻 20 秒。',
      cooldown: 0.5, openTime: 0.5, seats: 2, openSpeed: 60, armor: 20, haste: 0.2, hasteTime: 3, hasteLock: 12, eject: 30, door: 12,
      repairTime: 3, repairHeal: 20, repairCooldown: 20,
      icon: ['kkkkkkkkkkkk', 'kggggggggggk', 'kgkkkkkkkkgk', 'kgk......kgk', 'kgk..ee..kgk', 'kgk.eeee.kgk', 'kgk..ee..kgk', 'kgk..ee..kgk', 'kgkkkkkkkkgk', '.gGGGGGGGGg.', '..gGGGGGGg..', '...gggggg...']
    }, {
      kind: 'designate', name: '標定', en: 'Designate', color: '#5cff7a',
      desc: '標定準心指著的一名敵人（520 px 內、要看得到他），持續 8 秒：隊友隔著煙也看得到他，頭上有綠色的框；飛彈就算他在畫面外、躲在煙裡也鎖得住，鎖定只要一半的時間。被標定的人自己看得到警告。冷卻 14 秒。',
      cooldown: 14, range: 520, pick: 60, duration: 8, lockMult: 0.5,
      icon: ['.....ee.....', '.....ee.....', '...eeeeee...', '..ee....ee..', '..e..rr..e..', 'eee.rwwr.eee', 'eee.rwwr.eee', '..e..rr..e..', '..ee....ee..', '...eeeeee...', '.....ee.....', '.....ee.....']
    }]
  });
  // ------------------------------------------------------------------
  // 「月面騎士」（正式角色，V0.66）：坦克／盾衛。舉盾擋普攻、用「光澤」吸收法術；強光打斷施法；躍進去打一套；長槍穿牆。
  //   使用者指定的：生命 115、移速 +15%、光澤的數字、劍盾的數字、兩個被動、Q／E／C 的數字、外觀；其餘（製作端定的）列在 CHANGELOG.md 的 V0.66。
  //   伺服器邏輯在 server/lunar.js；角色圖 public/js/lunar.js、特效 public/js/moonlit.js。
  //   清單的編號接在獵犬後面（新角色只能加在最後）。
  CHARACTERS.push({
    id: 'lunarknight', name: '月面騎士', en: 'Lunar Knight',
    desc: '十三區的騎士。從頭盔到鐵靴一整套厚重的銀白板甲，打磨得發亮，沒有任何紋飾，也沒有人看過面甲底下的臉；胸口一顆乳白色的月長石，盾面上也鑲著一顆，背後收著一把摺疊長槍。月長石亮著的時候泛藍白光，任何想鑽進腦袋裡的東西都會被它照散；光用完了它就變得混濁，他也只剩一面普通的盾。他說話像在唸作業程序。',
    stats: { hp: 115, speed: 92 },                       // 生命 115；移速 = 80 × 1.15
    weapons: ['moonblade'],
    look: {
      head: 'lunar', tall: true,
      coat: '#b9c1d0', lining: '#3a3f4c', trim: '#f0f4fa',      // 銀白的板甲（V0.66.2）、鎖子甲和縫隙、甲片邊緣的亮線
      skin: '#c2cad9', hair: '#cdd4e0',                    // 面甲（不露臉）、鋼盔
      vest: '#dfe6ee', vestTrim: '#8f9bb2',                // 月長石、劍和槍的鋼
      pants: '#a6afbf', boots: '#98a1b2', accent: '#bcd8ff', glow: '#eef4ff'      // 腿甲、鐵靴、月光
    },
    luster: {
      name: '光澤', en: 'Luster', color: '#bcd8ff',
      desc: '月長石的亮度。上限 100，進場全滿。沒舉盾時每秒回復 4，劍每砍中一個人回復 5。歸零時進入「混濁」4 秒：盾不能吸收法術，「月長石」和「精神穩定場」失效；結束後回到 30。',
      max: 100, regen: 4, murky: 4, back: 30
    },
    moonstone: {
      name: '月長石', en: 'Moonstone', color: '#eef4ff',
      desc: '免疫恐懼、魅惑、混亂、驚惶，不消耗光澤。暈眩、定身、緩速照樣有效。快感、蝴蝶這類層數照樣疊在身上、引爆照樣受傷，但附帶的混亂和特殊效果無效。混濁時失效。'
    },
    calmfield: {
      name: '精神穩定場', en: 'Stabilizing Field', color: '#bcd8ff',
      desc: '半徑 90 px 內的隊友受到的恐懼、魅惑、混亂、驚惶時間減半（多名月面騎士不疊加）；範圍內敵方的小型召喚物每秒受到 15 傷害。地上一圈很淡的月光，混濁時熄滅。',
      radius: 90, cut: 0.5, summon: 15, tick: 0.5
    },
    skills: [{
      kind: 'decon', name: '有害物清除程序', en: 'Decontamination Procedure', color: '#f4f8ff',
      desc: '舉起月長石，瞬間爆出冷白強光：前方 120°、210 px，牆擋得住。範圍內的敵人致盲、沉默並陷入「恐慌」3 秒（移速 −10%、每次受到的傷害 +5、每次造成的傷害 −5），沒有傷害；正在蓄力、吟唱、引導或持續施放的法術立刻中斷（已經射出去的不受影響）。消耗 25 光澤，光澤不夠放不出來。Boss 不受影響。',
      cooldown: 16, cost: 25, range: 210, arc: 120, blind: 3, mute: 3, panic: 3, panicSlow: 0.1, panicTaken: 5, panicDealt: 5,
      icon: ['w....ww....w', '.w...ww...w.', '..w.wUUw.w..', '...wUwwUw...', '..wUwwwwUw..', 'wwUwwwwwwUww', 'wwUwwwwwwUww', '..wUwwwwUw..', '...wUwwUw...', '..w.wUUw.w..', '.w...GG...w.', 'w....GG....w']
    }, {
      kind: 'escalate', name: '武力升級程序', en: 'Escalation of Force', color: '#9aa3b5',
      desc: '躍向準心的位置（最遠 170 px，騰空 0.4 秒，騰空時打不到）。落地後鎖定 60 px 內最近的一名敵人，1.1 秒內打完一套：兩刀、肘擊、膝撞、反手一刀，最後迴旋踢把人踹飛——前五下各 10 傷害，最後一下 20，每一下都有短硬直。只有騰空時無敵；連擊中被暈眩或抓住會中斷。落點沒有敵人就只當位移，冷卻改成 7 秒。',
      cooldown: 14, range: 170, leapTime: 0.4, lock: 60, damage: 10, lastDamage: 20, emptyCooldown: 7,
      icon: ['.........ww.', '........wGw.', '..kk...wGw..', '.kssk.wGw...', '.kssk.Gw....', '..kkkkk.....', '.kgggkkk....', '.kggk..kk.w.', '..kgk...kw..', '.kk.kk..w...', 'kk...kk.....', '...w.w.w....']
    }, {
      kind: 'transfix', name: '貫穿', en: 'Transfix', color: '#bcd8ff',
      desc: '按住：抽出背後的長槍展開、舉槍瞄準（沒有時間限制），只有自己看得到整條路徑，視野放大，移速 ×0.4。放開：擲出——射程 900 px，穿過所有牆和掩體，貫穿路徑上所有敵人，每人 150 真實傷害（無視護甲、盾牌和減傷）。右鍵取消，冷卻 1 秒；被暈眩、沉默、抓住會中斷，冷卻 5 秒。敵人看不到瞄準線，但看得到槍尖的月光和舉槍的姿勢；被瞄準線掃到的人會聽到一聲低鳴。分層的地圖只打得到同一層。',
      cooldown: 60, range: 900, width: 7, damage: 150, speed: 1500, draw: 0.4, viewZoom: 2, holdMoveMult: 0.4, cancelCooldown: 1, breakCooldown: 5,
      icon: ['..........ww', '.........wUw', '........wUw.', '..kk...wUw..', '..kk..wUw...', '..kk.wUw....', '..kkwUw.....', '..kwUwk.....', '..wUwkk.....', '.wUw.kk.....', 'wUw..kk.....', 'ww...kk.....']
    }]
  });
  // ------------------------------------------------------------------
  // 「禁軍」（正式角色，V0.67）：坦克。每一下最多受 15 傷害、舉盾把周圍的投射物拉過來擋；Q 死守並衝到隊友面前、E 蓄力後橫掃衝鋒、C 暴怒。
  //   使用者指定的：生命 110、移速 −15%、被動、盾與鐧、Q／E／C 的數字、外觀（有參考圖）；其餘（製作端定的）列在 CHANGELOG.md 的 V0.67。
  //   伺服器邏輯在 server/imperial.js；角色圖 public/js/imperial.js、特效 public/js/bulwark.js。
  //   清單的編號接在月面騎士後面（新角色只能加在最後）。
  CHARACTERS.push({
    id: 'imperial', name: '禁軍', en: 'Imperial Guard',
    desc: '守在御座前的最後一道門。一身漆黑的重甲一片壓著一片，再重的一擊落在上面也只剩悶響；左手的巨盾刻著銀龍，箭矢飛到他身邊都會自己轉向盾面；右手一支四稜鋼鐧，不為切開什麼，只為砸碎。他走得很慢，因為從來沒有人能逼他後退。',
    stats: { hp: 110, speed: 68 },                       // 生命 110；移速 = 80 × 0.85
    weapons: ['dragonmace'],
    look: {
      head: 'imperial', tall: true,
      coat: '#2b2e38', lining: '#6e1a1c', trim: '#8b93a6',      // 板甲、暗紅的內襯與甲縫、甲片的亮邊
      skin: '#3a3e4a', hair: '#dfe3ea',                    // 面甲（不露臉）、銀白的盔纓
      vest: '#c9d0dc', vestTrim: '#7b8496',                // 盾面的銀龍、鐧的鋼
      pants: '#23252e', boots: '#1a1b22', pack: '#a7a6a2', // pack = 披風的獸毛邊
      accent: '#c9302c', glow: '#ff5a3c'                   // 暴怒時甲縫和龍紋透出來的紅光
    },
    warplate: {
      name: '禁軍重甲', en: 'Imperial Plate', color: '#c9d0dc',
      desc: '每一次受到的傷害最多 15（流血、燃燒這類持續傷害，每一跳分開算）。真實傷害不算；直接擊殺、摔死、電車照原本的規則。舉盾時，周圍 80 px 內的敵方投射物——包括從背後來的、射向隊友的——都會轉彎打在盾上，被完全擋下。',
      cap: 15, pull: 80
    },
    // 被動「熱血沸騰」（V0.68.1）：每條命第一次的致命傷害——鎖血 lock 秒，結束時恢復 heal 生命、得到 rage 秒「一決雌雄」的暴怒
    seethe: {
      name: '熱血沸騰', en: 'Boiling Blood', color: '#ff5a3c',
      desc: '每條命第一次受到致命傷害時不會死：鎖血 2 秒（生命不會低於 1），結束時恢復 30 生命，接著進入 3 秒「一決雌雄」的暴怒（不佔 C 的冷卻）。直接擊殺、摔死、電車照原本的規則。',
      lock: 2, heal: 30, rage: 3
    },
    // 被動「逆鱗」（V0.68.1）：自己的技能在蓄力或施放中被打斷——time 秒內每次攻擊 +damageAdd
    reversal: {
      name: '逆鱗', en: 'Reversed Scale', color: '#ff3a2c',
      desc: '自己的技能在蓄力或施放中被打斷（暈眩、抓取、沉默、擊飛打斷都算）時觸發：5 秒內每次攻擊傷害 +8，盾上的龍眼亮起紅光。冷卻 30 秒。',
      time: 5, damageAdd: 8, cooldown: 30
    },
    sets: {
      name: '戰法', swap: 0.3,
      list: [{ name: '鎮守', en: 'Hold the Gate', color: '#c9d0dc', skills: [{
      kind: 'bastion', name: '牢不可破', en: 'Unbreakable', color: '#c9d0dc',
      desc: '立刻消除自己身上所有負面狀態，接下來 5 秒盾自動舉著：格檔加寬到 240°，舉盾不減速。這段時間左鍵改成盾擊：25 傷害、30 px、180°、0.6 秒一下，把人撞退並短暫暈眩。準心指著 200 px 內的隊友施放：0.25 秒內衝到他面前，朝準心的方向擋住（中間有牆不能衝）。混亂、沉默、恐懼的時候也放得出來，暈眩、被抓住時不行。',
      cooldown: 12, duration: 5, arc: 240, moveMult: 1, range: 200, dashTime: 0.25, bashDamage: 25, bashRange: 30, bashArc: 180, bashCooldown: 0.6, bashStun: 0.2,
      icon: ['.kkkkkkkkkk.', 'kwwwwwwwwwwk', 'kwggGwwGggwk', 'kwgGwggwGgwk', 'kwGwgGGgwGwk', 'kwGwwGGwwGwk', 'kwgGwGGwGgwk', 'kwggGwwGggwk', '.kwggGGggwk.', '..kwgGGgwk..', '...kwwwwk...', '....kkkk....']
    }, {
      kind: 'onrush', name: '長驅直入', en: 'Onrush', color: '#8b93a6',
      desc: '按住：蓄力 1.5 秒，地上顯示衝鋒的路徑；蓄滿之後可以一直瞄準，放開才衝（沒蓄滿就放開、或按右鍵 = 取消，冷卻 1 秒）。往前衝 240 px，途中沉重地橫掃一鐧，無視格檔：掃到的每個敵人 60 傷害、擊飛、暈眩 1.2 秒；被擊飛的人撞到牆再受 25 傷害、再暈眩 0.8 秒。衝到底重砸地面：半徑 50 px、25 傷害；撞到牆就提早砸下。蓄力的 1.5 秒和整段衝刺打不斷；蓄滿之後還按著的時間可以被打斷（冷卻 5 秒）。',
      cooldown: 14, charge: 1.5, cancelCooldown: 1, breakCooldown: 5, range: 240, damage: 60, stun: 1.2, wallDamage: 25, wallStun: 0.8, blastRadius: 50, blastDamage: 25,
      icon: ['........kGG.', '.......kGwGk', '......kGwGk.', '.....kGwGk..', 'r...kGwGk...', '.r.kGwGk....', 'r.rkkGk..k..', '.r.kkkk.kk..', 'rrkkgkkkk.w.', '..kggkk..w.w', '.kk..kk.w.w.', 'kk....kw.w.w']
    }, {
      kind: 'rage', name: '一決雌雄', en: 'To the Death', color: '#ff5a3c',
      desc: '進入「暴怒」7 秒：移速固定是一般角色的 130%（不吃自己的 −15%）；受到的傷害 −30%（先壓到 15 再減）；每次攻擊傷害 +6、攻速 +30%、擊退與暈眩時間 ×1.5；揮鐧命中附加 0.3 秒暈眩。',
      cooldown: 35, duration: 7, speed: 104, taken: 0.7, damageAdd: 6, attackSpeed: 1.3, force: 1.5, hitStun: 0.3,
      icon: ['.....r......', '....rr..r...', '.r..rfr.rr..', '.rr.rffrrfr.', '.rfrfwffrfr.', 'rrffkkkkffrr', 'rffkrkkrkffr', 'rfkkkkkkkkfr', 'rfkkrrrrkkfr', '.rfkkkkkkfr.', '..rffkkffr..', '....rrrr....']
    }] }, { name: '破陣', en: 'Break the Line', color: '#ff5a3c', skills: [{
      kind: 'javelin', name: '百步穿楊', en: 'Hundred-Pace Shot', color: '#c9d0dc',
      desc: '按住：把鐧舉過肩蓄力 1 秒，之後可以一直瞄準（視野放大），放開才擲；沒蓄滿就放開、或按右鍵 = 取消，冷卻 2 秒。鐧直線飛到準心的位置（最遠 450 px，準心推到畫面邊緣就是最遠），穿透路上所有敵人：剛出手 70 傷害，飛得越遠越痛，飛滿 450 px 是 140。落地震開一圈：半徑 50 px、40 傷害、暈眩 0.8 秒。3 秒後鐧自動飛回手上，飛回途中再打一次（40）。鐧不在手上時不能揮鐧、不能放長驅直入，只能舉盾。',
      cooldown: 12, charge: 1, cancelCooldown: 2, range: 450, damage: 70, farDamage: 140, blastRadius: 50, blastDamage: 40, blastStun: 0.8, stay: 3, returnDamage: 40,
      icon: ['..........ww', '.........wGw', '........kGw.', '.......wGk..', '......kGw...', '.....wGk....', 'G...kGw..G..', '.G.wGk..G...', '..kGw..G....', '.wGk..G.....', 'kGw..G......', 'kk..G.......']
    }, {
      kind: 'lean', name: '鐵山靠', en: 'Iron Mountain Lean', color: '#8b93a6',
      desc: '右腳一踏，朝準心方向撞出去 70 px，肩和盾一起靠上去：50 傷害、無視格檔、強力擊退。衝撞途中盾朝前，正面擋得住投射物和近戰普攻。被撞的人撞到牆：再受 25 傷害、暈眩 1 秒。',
      cooldown: 8, range: 70, damage: 50, wallDamage: 25, wallStun: 1,
      icon: ['............', '....kk......', '...kggk..w..', '...kggk.w...', '..kkkkkkw.w.', '.kgggkkKw...', '.kgggkkKwww.', '..kkgkkKw...', '...kkkkKw.w.', '..kk.kk.w...', '.kk...kk.w..', 'ww.w..w.w...']
    }, {
      kind: 'dragonroar', name: '神龍抬首', en: 'The Dragon Raises Its Head', color: '#ff5a3c',
      desc: '站定 0.5 秒，盾上的龍首化形抬起，朝前方 150°、200 px 一聲龍吼（牆擋得住；方向在按下去的時候就定了）。吼到的敵人被掀到半空 1.2 秒，不能移動、不能出手，落地受 30 傷害。施放中不會被擊退、暈眩，打不斷。',
      cooldown: 38, windup: 0.5, range: 200, arc: 150, lift: 1.2, damage: 30,
      icon: ['.r........r.', '.rr..rr..rr.', '..rrrrrrrr..', '.rrwwrrwwrr.', 'rrwrwrrwrwrr', '.rrwwrrwwrr.', '..rrrrrrrr..', '...rffffr...', '..rfwwwwfr..', '.y.fw..wf.y.', 'y..ffffff..y', '....r..r....']
    }] }]
    }
  });
  // ------------------------------------------------------------------ 如意（V0.68，正式角色，編號 53）：沒有攻擊能力的輔助。伺服器邏輯在 server/ruyi.js，角色圖在 public/js/ruyi.js
  CHARACTERS.push({
    id: 'ruyi', name: '如意', en: 'Ruyi', silent: true,      // silent = 走路沒有聲音
    desc: '一團人形的光。沒有臉，走過的地方也沒有聲音；只有站在他身邊的人聽得見，有一張看不見的琴一直在彈。他從來不傷人——他只是把知音一個一個記在弦上，弦斷的那一天，就把自己也還給他們。',
    stats: { hp: 90, speed: 96 },                        // 生命 90；移速 = 80 × 1.2
    weapons: ['openhand'],                               // 沒有普攻
    look: {
      head: 'ruyi', tall: true, float: true,             // 飄著走：不揚塵、影子淡
      skin: '#ffffff', trim: '#dcebff', glow: '#8fb6e6', // 身體的白、邊緣柔光的內圈與外圈
      accent: '#9cc4f4'                                  // 裂開時縫裡的光
    },
    noArmor: true,                                       // 不能裝備護甲：防彈背心那一格鎖住，也撿不了護甲片
    needMates: true,                                     // 需要隊友：沒有隊友的模式（自由混戰、限時死鬥、近戰競技、高傷害）選不了
    serene: {
      name: '高山流水', en: 'High Mountains, Flowing Water', color: '#dcebff',
      desc: '免疫所有負面效果與特殊狀態：緩速、暈眩、恐懼、混亂、魅惑、沉默、定身、流血、中毒、視野變暗、無法回復……以及擊退、擊飛、抓取、拉扯和強制位移。快感、蝴蝶、咒印這類層數也疊不上去。直接受到的傷害照常承受。'
    },
    strings: {
      name: '伯牙絕弦', en: 'The Broken String', color: '#9cc4f4',
      desc: '隊友倒下時，隨機獲得一個正面狀態，持續 12 秒：移速 +20%、受到的傷害 −20%、每秒回復 4 生命、如意寶珠的冷卻速度加倍、下一次如意寶珠的護甲值 +25。不同的可以並存，抽到相同的重新計時。',
      time: 12, move: 0.2, guard: 0.2, heal: 4, haste: 2, pearl: 25
    },
    skills: [{
      kind: 'pearl', name: '如意寶珠', en: 'Wish Pearl', color: '#dcebff',
      desc: '自己和全場所有隊友各獲得一顆如意寶珠，不限距離。寶珠有 50 點特殊護甲，和一般護甲分開算，受傷時先扣它；寶珠還在時，受到的所有傷害 −15%（真實傷害也算），每次受到攻擊有 10% 機率把這一下的 50% 還給攻擊者（持續傷害不觸發）。沒有時間限制，護甲歸零就碎。再次施放只補滿，不疊加。',
      cooldown: 20, armor: 50, taken: 0.85, reflect: 0.1, reflectDamage: 0.5,
      icon: ['............', '....wwww....', '..wwLLLLww..', '.wLLwwLLLLw.', '.wLwwLLLLLw.', 'wLLwLLLLLLLw', 'wLLLLLLLLLLw', '.wLLLLLLLLw.', '.wLLLLLLLLw.', '..wwLLLLww..', '....wwww....', '............']
    }, {
      kind: 'rend', name: '肝腸寸斷', en: 'Heartrend', color: '#9cc4f4',
      desc: '生命 40% 以上、而且至少有一名隊友活著才能用。自己立刻死亡，20 秒後復活；不算任何人的擊殺，對方不得分，保命的效果也擋不下來。活著的其他隊友獲得「高山流水」20 秒，身上已有的負面狀態立刻清除。',
      cooldown: 60, need: 0.4, respawn: 20, duration: 20,
      icon: ['w..........w', '.w...ww...w.', '..w.wwww.w..', '...wwkwww...', '...wwkkww...', 'wwwwwwkwwwww', '...wwkkww...', '...wkwwww...', '..w.wkww.w..', '.w...ww...w.', 'w....ww....w', '............']
    }, null]
  });
  // ------------------------------------------------------------------ 劇本《神無月》的角色（V0.70，編號 54 ~ 64；圖在 public/js/shrinefolk.js，look.cast = 那個檔案裡的扮相）
  [
    ['st_kaze', '神氣', 'Breath', '坐在本殿裡的那一位。', 84, 'kaze', '#eef4fb', '#eef4fb', '#1a1620'],
    ['st_miko', '巫女', 'Shrine Maiden', '山上神社的巫女。', 80, 'miko', '#f4f0e8', '#f1cdb2', '#17131c'],
    ['st_saeki', '佐伯爺爺', 'Old Saeki', '山腳下的老人家，每個月上來一次。', 50, 'elder', '#5b5648', '#d9ac8a', '#dcd8cf'],
    ['st_natsu', '小夏', 'Natsu', '鎮上的女孩。', 70, 'girl', '#d98a5a', '#efc4a4', '#2c1f1c'],
    ['st_haruka', '遙', 'Haruka', '鎮上開麵包店的。', 66, 'woman', '#7c8fa0', '#ecc3a3', '#4a3026'],
    ['st_mori', '郵差', 'Postman', '山腳下的郵差。', 66, 'man', '#3e5f86', '#dcae8c', '#241d1a'],
    ['st_gonzo', '權藏', 'Gonzo', '住在山另一邊的獵人。', 64, 'hunter', '#6a5136', '#cf9b76', '#3a3330'],
    ['st_deer', '神使', 'Messenger', '從出雲來的。', 60, 'deer', '#f2f0ea', '#f2f0ea', '#e2d7bd'],
    ['st_imp', '小詭異', 'Imp', '', 74, 'imp', '#3b3a4c', '#5a5870', '#211f2c'],
    ['st_andon', '提燈', 'Lantern', '', 60, 'andon', '#c9713a', '#f0b868', '#2a1a14'],
    ['st_brute', '大詭異', 'Brute', '', 44, 'brute', '#4b3a44', '#6c5562', '#1d161c']
  ].forEach(function (q) {
    CHARACTERS.push({
      id: q[0], name: q[1], en: q[2], npc: q[5] !== 'kaze', retired: q[5] === 'kaze', desc: q[3], stats: { hp: 100, speed: q[4] }, weapons: ['fists'], silent: q[5] === 'kaze' || q[5] === 'andon',
      look: { cast: q[5], head: 'hair', coat: q[6], skin: q[7], hair: q[8], boots: '#2a2430', foe: q[5] === 'imp' || q[5] === 'andon' || q[5] === 'brute' }
    });
  });
  // ------------------------------------------------------------------
  // 「傷害控制」（正式角色，V0.71，編號 65）：戰士｜處決、輔助。友愛部的特工，負責法警與行刑。
  //   使用者指定的：生命 100、移速 +15%、兩個被動、斧頭和匕首、Q／E／V 的數字、外觀；其餘（製作端定的）列在 CHANGELOG.md 的 V0.71。
  //   伺服器邏輯在 server/minilove.js；角色圖 public/js/coif.js、特效 public/js/minilove.js。
  CHARACTERS.push({
    id: 'damagecontrol', name: '傷害控制', en: 'Damage Control',
    desc: '友愛部的特工，負責法警與行刑。黑色修女袍，白色頭巾，表情始終平靜。名字聽起來像在減少傷害，做的卻是把犯人一個一個送進西西弗百貨——電梯只往下，貨架永遠補不滿。',
    stats: { hp: 100, speed: 92 },                       // 生命 100；移速 = 80 × 1.15
    weapons: ['redaxe', 'secknife'],                     // 1 消防斧、2 匕首
    look: {
      head: 'coif', tall: true,
      coat: '#2b2c38', lining: '#15151d', trim: '#8f97ad',      // 修女袍、皺褶的暗面與亮邊
      skin: '#ecd0bd', hair: '#f2f1ec',                  // 臉、白色頭巾
      vest: '#ffffff', vestTrim: '#b9c2d0',              // 領巾；斧頭和匕首的鋼
      pants: '#23242e', boots: '#17171f', pack: '#c8312b', // pack = 消防斧的紅柄
      accent: '#c8312b', glow: '#6fd0ff'                 // 電擊器的藍光
    },
    doctrine: {
      name: '老大哥的意志', en: 'The Will of Big Brother', color: '#6fd0ff',
      desc: '免疫燃燒、爆炸、硬直，也免疫暈眩、定身、緩速、魅惑、恐懼、混亂、沉默、束縛。抓取照常有效，擊退照算。'
    },
    triage: {
      name: '傷害控制', en: 'Damage Control', color: '#f2f1ec',
      desc: '受到的遠程攻擊傷害 −45%（射出去的普攻，和技能射出去的東西）；體力消耗 −40%。',
      ranged: 0.45, stamina: 0.4
    },
    skills: [{
      kind: 'rectify', name: '糾正', en: 'Rectification', color: '#6fd0ff',
      desc: '指定準心附近、120 px 內的一名敵人，瞬間移動到他身邊，用電擊器擊暈 1.5 秒。中間有牆不能用；沒指到人不會發動，也不進冷卻。',
      cooldown: 12, range: 120, stun: 1.5,
      icon: ['......qq....', '.....qWq..a.', '....qWq..a..', '...qWq......', '..qWWWWq....', '....qWq..gg.', '...qWq..gkkg', '..qWq...gkkg', '.qWq..a.gkkg', '.qq..a..gkkg', '.....a..gkkg', '.........gg.']
    }, {
      kind: 'purge', name: '處決看不見老大哥恩澤的人', en: 'For Those Who Cannot See His Grace', color: '#c8312b',
      desc: '強制抓住 30 px 內的一名敵人（盾擋不住），1.5 秒內用消防斧瘋狂劈砍 12 下，一共 120 傷害（一般傷害：護甲和減傷照算）。被抓的人不能動、不能出手；這段時間自己無敵，打不斷。沒抓到人冷卻 2 秒。',
      cooldown: 16, range: 30, duration: 1.5, damage: 120, hits: 12,
      icon: ['..ww.....rr.', '.wGGw...rRr.', 'wGGGGw.rRr..', 'wGGGGGrRr...', '.wGGGrRr....', '..wGrRrGw...', '...rRrGGGw..', '..rRrwGGGGw.', '.rRr..wGGGGw', 'rRr....wGGGw', 'rr......wGw.', '.........w..']
    }, null],
    aux: {
      kind: 'medkit', name: '緊急醫療', en: 'Emergency Care', color: '#f2f1ec',
      desc: '對準心附近、80 px 內的一名隊友使用醫療包：施放 0.5 秒（可以慢慢走），他立刻回復 30 生命，接下來 10 秒每秒回復 3。施放中被擊退或抓住就中斷（冷卻 3 秒）。不能對自己用。',
      cooldown: 20, range: 80, cast: 0.5, heal: 30, regen: 3, time: 10,
      icon: ['............', '...kkkkkk...', '...k....k...', '.wwwwwwwwww.', '.wwwwrrwwww.', '.wwwwrrwwww.', '.wwrrrrrrww.', '.wwrrrrrrww.', '.wwwwrrwwww.', '.wwwwrrwwww.', '.wwwwwwwwww.', '.GGGGGGGGGG.']
    },
    awe: {                                               // 她（他們）遇到她說的話（邏輯在 server/awe.js；每一句最多 10 個字）
      pause: 0,
      foe: { priest: '妳信奉的，不是祂', paragon: '刑具……也配稱斧？' },
      ally: { priest: '妳的平靜，是借來的', paragon: '別碰我的獵物' }
    }
  });
  // 遇到神父的反應：只有她會說（神父是測試用角色）
  CHARACTERS.forEach(function (c) {
    if (c.id === 'priest') c.awe = { pause: 0, foe: { damagecontrol: '您的信仰，需要糾正' }, ally: { damagecontrol: '老大哥允許您存在' } };
  });
  // ==================================================================

  var list = [], byId = {};
  var SLOT_KEYS = ['Q', 'E', 'C'];         // 主動技能的三個鍵（skills 的第 0、1、2 個）
  var AUX_KEY = 'V', SET_KEY = 'X';         // 附屬技能的鍵、換技能組的鍵（V0.8）
  var ULT_KEY = 'R';                        // 終結技的鍵（V0.8.1）
  var WEAPON_MAX = 3;                       // 一個角色最多幾把專屬武器（按 1 / 2 / 3 切換）
  // 返始詠嘆調（V0.48；指揮台的 aria）：第四首，不在 Q／E／C 裡，從頭再奏之後短按 V 演奏
  var ARIA = { duration: 45 };
  function ariaOf(a) { var o = { kind: 'aria', piece: 4, name: (a && a.name) || '返始詠嘆調', en: (a && a.en) || '', desc: (a && a.desc) || '', color: color(a && a.color) || '#efe6c8' }, f; for (f in ARIA) o[f] = num(a && a[f], ARIA[f], 0, 1000); o.duration = Math.max(0.5, o.duration); return o; }
  var ONE_PER_CHAR = { rectify: true, purge: true, pearl: true, rend: true, javelin: true, lean: true, dragonroar: true, bastion: true, onrush: true, rage: true, decon: true, escalate: true, transfix: true, behead: true, hurl: true, bloodnight: true, onslaught: true, rite: true, doom: true, assault: true, vow: true, proclaim: true, haze: true, wrath: true, envy: true, seeker: true, downpour: true, seventh: true, mimic: true, shed: true, chimney: true, maw: true, yulenight: true, kagura: true, kekkai: true, harae: true, homura: true, muga: true, sanzen: true, guide: true, utter: true, amend: true, unbind: true, orbit: true, furioso: true, sortie: true, champion: true, adagio: true, moderato: true, presto: true, pop: true, smokeshot: true, ramp: true, designate: true, condole: true, lament: true, keening: true, resound: true, rewrite: true, stillsong: true, judgment: true, torment: true, erase: true };      // 這幾種技能一個角色最多一個（狀態只有一份）
  function num(v, d, lo, hi) { v = typeof v === 'number' && isFinite(v) ? v : d; return Math.max(lo, Math.min(hi, v)); }
  function str(v, d) { return typeof v === 'string' && v ? v : d; }
  function color(v) { return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null; }
  function idStr(v) { return typeof v === 'string' && /^[a-z0-9_]{1,24}$/.test(v); }

  /*
   * Boss 的階段資料（V0.10，角色的 boss 欄位；說明見 CHARACTERS 最後的 boss_sovereign）。整理成：
   *   { epithet, order, color, dark, phases: [{ at, name, line, skills: { 招式代號: true }, gap: [最短, 最長], dealt, taken, speed, attack, volley, domain, minions }] }
   * 招式代號 = 技能的 kind；同一種 kind 的強化版（grand）寫成 'lash+'；空白鍵的飛行寫 'flight'。
   */
  function bossOf(raw) {
    var b = raw.boss, ph = Array.isArray(b.phases) ? b.phases : [];
    if (!raw.npc) throw new Error('Boss「' + raw.id + '」要寫 npc: true（玩家選不到）');
    if (!ph.length || ph.length > 7) throw new Error('Boss「' + raw.id + '」的 phases 要有 1 ~ 7 個階段');
    var out = {
      epithet: str(b.epithet, ''), brief: str(b.brief, ''), color: color(b.color) || '#e5484d', dark: color(b.dark) || '#5a0c18', size: num(b.size, 1, 1, 2),
      tips: (Array.isArray(b.tips) ? b.tips : []).map(String), phases: []
    };
    ph.forEach(function (p, i) {
      var sk = {}, m = p.minions, g = Array.isArray(p.gap) ? p.gap : [];
      (Array.isArray(p.skills) ? p.skills : []).forEach(function (k) {
        if (k !== 'flight' && !KINDS.hasOwnProperty(String(k).replace(/\+$/, ''))) throw new Error('Boss「' + raw.id + '」第 ' + (i + 1) + ' 階段的招式不認得：' + k);
        sk[k] = true;
      });
      out.phases.push({
        at: i === 0 ? 1 : num(p.at, 0.5, 0, 1), name: str(p.name, '第 ' + (i + 1) + ' 階段'), line: str(p.line, ''), skills: sk,
        gap: [num(g[0], 1.5, 0, 60), Math.max(num(g[0], 1.5, 0, 60), num(g[1], 2.5, 0, 60))],
        dealt: num(p.dealt, 0.5, 0, 100), taken: num(p.taken, 1, 0, 10), speed: num(p.speed, 1, 0.1, 5), attack: num(p.attack, 1, 0.1, 10),
        volley: Math.round(num(p.volley, 1, 1, 16)), domain: p.domain === undefined ? 0 : Math.round(num(p.domain, 0, 0, DOMAIN_MAX)), relic: Math.round(num(p.relic, 0, 0, 1000)),
        minions: m && typeof m === 'object' && idStr(m.char) ? { char: m.char, first: Math.round(num(m.first, 2, 0, 30)), n: num(m.n, 1, 0, 30), every: num(m.every, 15, 1, 600), max: Math.round(num(m.max, 4, 0, 30)) } : null
      });
      if (i && out.phases[i].at >= out.phases[i - 1].at) throw new Error('Boss「' + raw.id + '」的 phases 要照 at 從大到小寫');
    });
    return out;
  }

  // 傾洩魔彈（V0.16）每一次結算各打多少：第 i 次（從 1 起）的份量是 i 的 curve 次方，每一次最少 1，四捨五入之後把零頭補在最後幾次，加起來剛好 = damage
  function downpourShares(k) {
    var n = Math.max(1, Math.round(k.duration / k.tick)), out = [], w = [], sum = 0, got = 0, i;
    for (i = 0; i < n; i++) { var v = Math.pow((i + 1) / n, k.curve); w.push(v); sum += v; }
    for (i = 0; i < n; i++) { var d = Math.floor(k.damage * w[i] / sum); if (!d && k.damage >= n) d = 1; out.push(d); got += d; }
    for (i = n - 1; got < Math.round(k.damage); i = (i + n - 1) % n) { out[i]++; got++; }
    if (got > Math.round(k.damage)) out[n - 1] -= got - Math.round(k.damage);
    return out;
  }

  // 把一筆資料整理成完整的角色（補上沒寫的欄位、把數字限制在合理範圍）
  function build(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[a-z0-9_]{1,24}$/.test(raw.id)) throw new Error('角色的 id 只能用小寫英數與底線：' + (raw && raw.id));
    if (raw.skill !== undefined || raw.weapon !== undefined || raw.extraWeapon !== undefined) {
      throw new Error('角色「' + raw.id + '」：V0.7 起技能寫在 skills（清單，照順序放進 Q / E / C）、武器寫在 weapons（清單），不再用 skill / weapon / extraWeapon');
    }
    var s = raw.stats || {}, l = raw.look || {};
    var weapons = [];
    (Array.isArray(raw.weapons) ? raw.weapons : []).forEach(function (w) { if (idStr(w) && weapons.indexOf(w) < 0) weapons.push(w); });
    if (weapons.length > WEAPON_MAX) throw new Error('角色「' + raw.id + '」的專屬武器最多 ' + WEAPON_MAX + ' 把');
    var c = {
      id: raw.id, name: str(raw.name, raw.id), en: str(raw.en, ''), desc: str(raw.desc, ''),
      stats: {
        hp: Math.round(num(s.hp, BASE_STATS.hp, 1, raw.boss ? 1000000 : 1000)),      // Boss（V0.10）不受 1000 的限制
        speed: num(s.speed, BASE_STATS.speed, 10, 400),
        stamina: num(s.stamina, BASE_STATS.stamina, 1, 1000),
        staminaRegen: num(s.staminaRegen, BASE_STATS.staminaRegen, 0, 1000),
        staminaDrain: num(s.staminaDrain, BASE_STATS.staminaDrain, 0, 1000),
        hitR: num(s.hitR, BASE_STATS.hitR, 2, 40),         // 受擊半徑（V0.9.4）
        body: s.body || null                              // 不是小圓的受擊形狀（server/body.js）；沒寫 = 照 hitR 的圓
      },
      look: {
        head: HEADS.indexOf(l.head) >= 0 ? l.head : null,
        skin: color(l.skin), hair: color(l.hair), boots: color(l.boots), pack: color(l.pack), accent: color(l.accent),
        build: num(l.build, 1, 0.85, 1.2),
        coat: color(l.coat), longCoat: l.longCoat ? true : null, hoses: l.hoses ? true : null, sheath: color(l.sheath),
        cape: l.cape ? true : null, lining: color(l.lining),
        size: num(l.size, 1, 1, 1.5), plate: l.plate ? true : null,
        robe: l.robe ? true : null, float: l.float ? true : null,
        rags: l.rags ? true : null, reach: l.reach ? true : null,
        souls: l.souls ? true : null,
        tall: l.tall ? true : null, shirt: color(l.shirt), vest: color(l.vest), vestTrim: color(l.vestTrim), pants: color(l.pants),      // V0.9.2
        cig: l.cig ? true : null, pockets: l.pockets ? true : null,
        trim: color(l.trim),                               // 鑲邊的顏色（V0.9.4，head 'regal'）
        flame: color(l.flame),                             // V0.16
        knight: l.knight ? true : null, glow: color(l.glow),                             // V0.9.5
        cast: idStr(l.cast) ? l.cast : null, foe: l.foe ? true : null                    // V0.13：劇本角色的扮相；foe = 頭上有血條的那一邊
      },
      test: !!raw.test, retired: !!raw.retired, npc: !!raw.npc, command: !!raw.command,      // command：指揮型角色（server/mind-lead.js）
      title: str(raw.title, ''), phase: !!raw.phase, summon: !!raw.summon && !!raw.npc,      // V0.9.1
      wither: null, reclaim: null,
      pierce: null, rally: null,                                                  // V0.9.2
      overflow: null, undying: null, harvest: null, fury: null, investiture: null,      // V0.9.4
      announce: !!raw.announce, domain: null, oath: null,                         // V0.9.5
      relic: null, laststand: null,                                               // V0.10.1
      rider: null, headless: null, mount: null,                                   // V0.11
      charm: null, craving: null, noble: null, abject: null, stageLocks: null,    // V0.12
      pact: null,                                                                 // V0.16
      flay: null, guise: null,                                                    // V0.17
      scales: null, omen: null,                                                   // V0.19
      luck: null, ties: null, foresee: null, covenant: null,                      // V0.33
      unshaken: null, close: null, silent: !!raw.silent,                          // V0.36
      fickle: null, mask: null, grace: null, slide: null,                          // V0.43
      moths: null, tears: null,                                                    // V0.51
      supple: null, thrill: null,                                                  // V0.62
      wyrm: null, dragonkin: null, dragonscale: null,                              // V0.63
      nonlinear: null, paradigm: null, converge: null,                             // V0.65
      vehicle: null, frontArmor: null, positronic: null,                           // V0.64
      luster: null, moonstone: null, calmfield: null,                              // V0.66
      warplate: null, seethe: null, reversal: null,                                // V0.67、V0.68.1
      serene: null, strings: null, noArmor: !!raw.noArmor, needMates: !!raw.needMates,      // V0.68
      doctrine: null, triage: null,                                                // V0.71
      duty: null, diesirae: null,                                                  // V0.36 第二批
      admin: null,                                                                 // V0.36.2：擁有者專屬被動（管理員參考書、控制台）
      weapons: weapons,
      weapon: weapons[0] || null,          // 第一把（進場時拿在手上；'hurl' 擲出去的就是它）
      skills: [null, null, null],          // Q / E / C；角色自己的技能是物件（kind 見上面），沿用 weapons.js 的技能是 { kind: 'weapon', ref }
      death: null, passive: null, flight: null, resist: null, war: null, awe: null, plating: null, devour: null, hunger: null,
      curse: null, shade: null, sets: null, aux: null,
      ult: null, ultTier: -1, locks: null,
      base: idStr(raw.base) ? raw.base : null,      // V0.10：這一筆是照哪個角色改的（可以拿那個角色的專屬武器）
      boss: null
    };
    if (raw.boss) c.boss = bossOf(raw);
    // 被動「枯朽法術」「血肉回收」（V0.9.1）
    var wt = raw.wither;
    if (wt && typeof wt === 'object') {
      c.wither = {
        name: str(wt.name, '凋零'), en: str(wt.en, ''), desc: str(wt.desc, ''), color: color(wt.color) || '#8fd6a8',
        max: Math.round(num(wt.max, WITHER_DEF.max, 1, 9)), time: num(wt.time, WITHER_DEF.time, 0.1, 600),
        dealt: num(wt.dealt, WITHER_DEF.dealt, 0, 1), slow: num(wt.slow, WITHER_DEF.slow, 0, 1)
      };
      c.wither.dealt = Math.min(c.wither.dealt, 0.9 / c.wither.max); c.wither.slow = Math.min(c.wither.slow, 0.9 / c.wither.max);     // 疊滿最多 −90%
    }
    var rc = raw.reclaim;
    if (rc && typeof rc === 'object') {
      c.reclaim = {
        name: str(rc.name, '回收'), en: str(rc.en, ''), desc: str(rc.desc, ''), color: color(rc.color) || '#d4dccb',
        radius: num(rc.radius, RECLAIM_DEF.radius, 8, 2000), heal: num(rc.heal, RECLAIM_DEF.heal, 0, 100000),
        life: num(rc.life, RECLAIM_DEF.life, 0.5, 600), interval: num(rc.interval, RECLAIM_DEF.interval, 0, 60)
      };
    }
    // 被動「狼之時刻」這一類（無視防禦）、「熱身完畢」這一類（致命傷害時不會死）（V0.9.2）
    var pc = raw.pierce;
    if (pc && typeof pc === 'object') {
      c.pierce = {
        name: str(pc.name, '無視防禦'), en: str(pc.en, ''), desc: str(pc.desc, ''), color: color(pc.color) || '#8a5cc8',
        armor: pc.armor === undefined ? PIERCE_DEF.armor : !!pc.armor, shield: pc.shield === undefined ? PIERCE_DEF.shield : !!pc.shield, noStun: !!pc.noStun,
        // V0.16：命中點著對方（魔彈的藍黑色火焰）
        burnDamage: num(pc.burnDamage, PIERCE_DEF.burnDamage, 0, 100000), burnTime: num(pc.burnTime, PIERCE_DEF.burnTime, 0.1, 600), burnTick: num(pc.burnTick, PIERCE_DEF.burnTick, 0.05, 60)
      };
    }
    var ra = raw.rally;
    if (ra && typeof ra === 'object') {
      c.rally = {
        name: str(ra.name, '不倒'), en: str(ra.en, ''), desc: str(ra.desc, ''), color: color(ra.color) || '#d9a441',
        uses: Math.round(num(ra.uses, RALLY_DEF.uses, 1, 99)), heal: num(ra.heal, RALLY_DEF.heal, 0.001, 1), invuln: num(ra.invuln, RALLY_DEF.invuln, 0, 60)
      };
    }
    // 被動「夢魘騎士」這一類（騎著坐騎衝撞無視防禦）、「無頭騎士」這一類（不會被暴擊）（V0.11）
    var rdr = raw.rider;
    if (rdr && typeof rdr === 'object') {
      c.rider = { name: str(rdr.name, '騎士'), en: str(rdr.en, ''), desc: str(rdr.desc, ''), color: color(rdr.color) || '#5fb4ff', armor: rdr.armor !== false, shield: rdr.shield !== false };
    }
    var hdl = raw.headless;
    if (hdl && typeof hdl === 'object') c.headless = { name: str(hdl.name, '無頭'), en: str(hdl.en, ''), desc: str(hdl.desc, ''), color: color(hdl.color) || '#9fd8ff' };
    // 被動「滿斟」「不墜王座」「血稅」「暴君的脈搏」「血之冊封」（V0.9.4）：group = 第幾組（只是標記）
    var grp = function (o) { return o && (o.group === 2 || o.group === 1) ? o.group : 0; };
    var ovf = raw.overflow;
    if (ovf && typeof ovf === 'object') {
      c.overflow = {
        name: str(ovf.name, '溢血'), en: str(ovf.en, ''), desc: str(ovf.desc, ''), color: color(ovf.color) || '#ff6b7a', group: grp(ovf), shield: str(ovf.shield, '護盾'),
        max: Math.round(num(ovf.max, OVERFLOW_DEF.max, 1, 100000)),
        bleedDps: num(ovf.bleedDps, OVERFLOW_DEF.bleedDps, 0, 100000), bleedTime: num(ovf.bleedTime, OVERFLOW_DEF.bleedTime, 0, 600), bleedTick: num(ovf.bleedTick, OVERFLOW_DEF.bleedTick, 0.05, 60)
      };
    }
    var udy = raw.undying;
    if (udy && typeof udy === 'object') {
      c.undying = {
        name: str(udy.name, '不死'), en: str(udy.en, ''), desc: str(udy.desc, ''), color: color(udy.color) || '#ffd0d6', group: grp(udy), state: str(udy.state, '不死'),
        at: num(udy.at, UNDYING_DEF.at, 0.01, 1), time: num(udy.time, UNDYING_DEF.time, 0.1, 600), radius: num(udy.radius, UNDYING_DEF.radius, 0, 5000),
        dps: num(udy.dps, UNDYING_DEF.dps, 0, 100000), tick: num(udy.tick, UNDYING_DEF.tick, 0.05, 60), cooldown: num(udy.cooldown, UNDYING_DEF.cooldown, 0, 6000),
        walls: !!udy.walls, pure: udy.pure !== false
      };
    }
    var hvs = raw.harvest;
    if (hvs && typeof hvs === 'object') {
      c.harvest = {
        name: str(hvs.name, '收割'), en: str(hvs.en, ''), desc: str(hvs.desc, ''), color: color(hvs.color) || '#c8102e', group: grp(hvs), stack: str(hvs.stack, '層'),
        per: num(hvs.per, HARVEST_DEF.per, 0, 10), max: Math.round(num(hvs.max, HARVEST_DEF.max, 1, HARVEST_MASK)), kill: Math.round(num(hvs.kill, HARVEST_DEF.kill, 0, HARVEST_MASK)),
        stainEvery: num(hvs.stainEvery, HARVEST_DEF.stainEvery, 1, 100000), stainLife: num(hvs.stainLife, HARVEST_DEF.stainLife, 0.5, 600),
        stainMax: Math.round(num(hvs.stainMax, HARVEST_DEF.stainMax, 1, 200)), reach: num(hvs.reach, HARVEST_DEF.reach, 4, 500)
      };
    }
    var fry = raw.fury;
    if (fry && typeof fry === 'object') {
      c.fury = {
        name: str(fry.name, '狂怒'), en: str(fry.en, ''), desc: str(fry.desc, ''), color: color(fry.color) || '#ff2a3c', group: grp(fry),
        dealt: num(fry.dealt, FURY_DEF.dealt, 0.1, 100), speed: num(fry.speed, FURY_DEF.speed, 0, 10), max: Math.round(num(fry.max, FURY_DEF.max, 1, FURY_MASK)), time: num(fry.time, FURY_DEF.time, 0.1, 600)
      };
    }
    var ivs = raw.investiture;
    if (ivs && typeof ivs === 'object') {
      if (!c.harvest) throw new Error('角色「' + raw.id + '」的 investiture 要搭配 harvest（層數疊滿才觸發）');
      c.investiture = {
        name: str(ivs.name, '處決'), en: str(ivs.en, ''), desc: str(ivs.desc, ''), color: color(ivs.color) || '#f2c037', group: grp(ivs),
        radius: num(ivs.radius, INVEST_DEF.radius, 8, 5000), time: num(ivs.time, INVEST_DEF.time, 0.1, 30), walls: !!ivs.walls,
        char: idStr(ivs.char) ? ivs.char : null          // 存不存在、是不是正式角色：整份清單建好之後再檢查
      };
    }
    // 被動「古老巫術」「陰影」（V0.8）
    var cu = raw.curse;
    if (cu && typeof cu === 'object') {
      c.curse = {
        name: str(cu.name, '咒印'), en: str(cu.en, ''), desc: str(cu.desc, ''), color: color(cu.color) || '#5dffc4',
        max: Math.round(num(cu.max, CURSE_DEF.max, 1, 3)), time: num(cu.time, CURSE_DEF.time, 0.1, 600), damage: num(cu.damage, CURSE_DEF.damage, 0, 100000),
        cdCut: num(cu.cdCut, CURSE_DEF.cdCut, 0, 1), cdCutMax: num(cu.cdCutMax, CURSE_DEF.cdCutMax, 0, 0.95)
      };
    }
    var sd = raw.shade;
    if (sd && typeof sd === 'object') {
      c.shade = {
        name: str(sd.name, '陰影'), en: str(sd.en, ''), desc: str(sd.desc, ''), color: color(sd.color) || '#7a4fd0',
        delay: num(sd.delay, SHADE_DEF.delay, 0.05, 10), power: num(sd.power, SHADE_DEF.power, 0, 1), hp: Math.round(num(sd.hp, SHADE_DEF.hp, 1, 100000)),
        reform: num(sd.reform, SHADE_DEF.reform, 0.1, 600), follow: num(sd.follow, SHADE_DEF.follow, 0, 100)
      };
    }
    var rs = raw.resist;
    if (rs && typeof rs === 'object') {
      c.resist = { name: str(rs.name, '不屈'), en: str(rs.en, ''), desc: str(rs.desc, ''), knockback: num(rs.knockback, 1, 0, 10), stun: num(rs.stun, 1, 0, 10), flinch: num(rs.flinch, 1, 0, 10), anchor: !!rs.anchor, noSlow: !!rs.noSlow, noStun: !!rs.noStun };
    }
    // V0.50：被動「越戰越勇」；遇到他的人說的話
    var wa = raw.war;
    if (wa && typeof wa === 'object') {
      c.war = {
        name: str(wa.name, '越戰越勇'), en: str(wa.en, ''), desc: str(wa.desc, ''), color: color(wa.color) || '#ff7a3c', max: Math.round(num(wa.max, WAR_DEF.max, 1, WAR_MASK)), time: num(wa.time, WAR_DEF.time, 0.1, 600),
        faster: num(wa.faster, WAR_DEF.faster, 0, 1), damage: num(wa.damage, WAR_DEF.damage, 0, 100000), horde: Math.round(num(wa.horde, WAR_DEF.horde, 1, 1000))
      };
      c.war.faster = Math.min(c.war.faster, 0.9 / c.war.max);      // 疊滿最多快九成
    }
    var aw = raw.awe;
    if (aw && typeof aw === 'object') {
      c.awe = { pause: num(aw.pause, 0, 0, 5), foe: {}, ally: {} };
      ['foe', 'ally'].forEach(function (s) { for (var w in aw[s]) c.awe[s][w] = str(aw[s][w], ''); });
    }
    var pl0 = raw.plating;
    if (pl0 && typeof pl0 === 'object') c.plating = { name: str(pl0.name, '重甲'), en: str(pl0.en, ''), desc: str(pl0.desc, ''), taken: num(pl0.taken, 0.3, 0, 0.95) };      // V0.47.1
    var dv = raw.devour;
    if (dv && typeof dv === 'object') {
      if (dv.after !== undefined || dv.hpBonus !== undefined) {
        throw new Error('角色「' + raw.id + '」：V0.7.2 起 devour 不再有 after / hpBonus，殺夠多人生命上限提高請寫在 hunger 的等級（tiers 的 at、hpAdd）');
      }
      c.devour = {
        name: str(dv.name, '進食'), en: str(dv.en, ''), desc: str(dv.desc, ''), color: color(dv.color) || '#c8102e',
        heal: num(dv.heal, 0.5, 0, 10), time: num(dv.time, 0.8, 0, 30)
      };
    }
    var hg = raw.hunger;
    if (hg && typeof hg === 'object') {
      if (!c.devour) throw new Error('角色「' + raw.id + '」的 hunger 要搭配 devour（吃掉幾個人是食人巫術算的）');
      var ho = {
        name: str(hg.name, '飢餓'), en: str(hg.en, ''), desc: str(hg.desc, ''), color: color(hg.color) || '#c8102e',
        regenTick: num(hg.regenTick, 1, 0.1, 60), calm: num(hg.calm, 5, 0, 600), tiers: [], mods: null,
        anchor: Math.round(num(hg.anchor, 0, 0, HUNGER_MAX))      // V0.11：第幾級起是「不動的目標」（0 = 不會）
      };
      var rawTiers = Array.isArray(hg.tiers) ? hg.tiers : [];
      if (rawTiers.length > HUNGER_MAX) throw new Error('角色「' + raw.id + '」的 hunger 最多 ' + HUNGER_MAX + ' 級');
      rawTiers.forEach(function (t) {
        var o = { at: Math.round(num(t && t.at, 1, 1, 100000)), desc: str(t && t.desc, '') };
        for (var ef in HUNGER_EFFECTS) if (HUNGER_EFFECTS.hasOwnProperty(ef)) {
          o[ef] = num(t && t[ef], HUNGER_EFFECTS[ef], HUNGER_MIN[ef] || 0, HUNGER_CAP[ef] || 100000);
        }
        ho.tiers.push(o);
      });
      ho.tiers.sort(function (a, b) { return a.at - b.at; });
      for (var hi = 1; hi < ho.tiers.length; hi++) if (ho.tiers[hi].at === ho.tiers[hi - 1].at) throw new Error('角色「' + raw.id + '」的 hunger 有兩級的 at 一樣：' + ho.tiers[hi].at);
      // 每一級累加起來的效果先算好（第 0 級 = 什麼都沒有），伺服器每一步都要用
      ho.mods = [hungerSum(ho, 0)];
      for (var hl = 1; hl <= ho.tiers.length; hl++) ho.mods.push(hungerSum(ho, hl));
      c.hunger = ho;
    }
    var fl = raw.flight;
    if (fl && typeof fl === 'object') {
      c.flight = {
        name: str(fl.name, '飛行'), en: str(fl.en, ''), desc: str(fl.desc, ''), color: color(fl.color) || '#c8102e',
        cooldown: num(fl.cooldown, 5, 0, 600), need: Math.round(num(fl.need, 1, 0, 100000)), cost: Math.round(num(fl.cost, 0, 0, 100000)),
        range: num(fl.range, 80, 8, 2000), minRange: num(fl.minRange, 24, 0, 2000), speed: num(fl.speed, 320, 20, 5000), recover: num(fl.recover, 0.08, 0, 5),
        // V0.9.4：落地時炸開一圈（burstRadius 0 = 沒有）；group = 第幾組被動（只是標記）
        burstRadius: num(fl.burstRadius, 0, 0, 2000), burstDamage: num(fl.burstDamage, 0, 0, 100000), burstKnockback: num(fl.burstKnockback, 0, 0, 100000), burstStun: num(fl.burstStun, 0, 0, 30),
        group: grp(fl)
      };
    }
    var pv = raw.passive;
    if (pv && typeof pv === 'object') {
      if (!PASSIVES.hasOwnProperty(pv.kind)) throw new Error('角色「' + raw.id + '」的被動 kind 不認得：' + pv.kind + '（可用：' + Object.keys(PASSIVES).join('、') + '）');
      var pd = PASSIVES[pv.kind], po = {
        kind: pv.kind, name: str(pv.name, '被動'), en: str(pv.en, ''), desc: str(pv.desc, ''), stack: str(pv.stack, '層'),
        color: color(pv.color) || PASSIVE_COLORS[pv.kind], buffs: [], debuffs: []
      };
      for (var pf in pd) if (pd.hasOwnProperty(pf)) po[pf] = typeof pd[pf] === 'boolean' ? (pv[pf] === undefined ? pd[pf] : !!pv[pf]) : num(pv[pf], pd[pf], 0, 100000);
      po.per = Math.max(0.01, po.per); po.max = Math.max(1, Math.round(po.max));
      var tier = function (t, isBuff) {
        var o = { name: str(t && t.name, isBuff ? '增益' : '減益'), en: str(t && t.en, ''), desc: str(t && t.desc, '') };
        if (isBuff) {
          o.at = Math.round(num(t && t.at, 0, 0, po.max));
          o.keep = !!(t && t.keep); o.ult = !!(t && t.ult);                  // V0.8.1：到過一次就保留到死亡、解鎖終結技
          o.weapon = t && idStr(t.weapon) ? t.weapon : null;                  //         解鎖一把專屬武器
        }
        for (var ef in EFFECTS) if (EFFECTS.hasOwnProperty(ef)) {
          if (typeof EFFECTS[ef] === 'boolean') o[ef] = !!(t && t[ef]);
          else o[ef] = num(t && t[ef], EFFECTS[ef], ef === 'hpAdd' || ef === 'moveAdd' ? -100000 : 0, 100000);
        }
        return o;
      };
      (Array.isArray(pv.buffs) ? pv.buffs : []).slice(0, TIER_MAX).forEach(function (t) { po.buffs.push(tier(t, true)); });
      (Array.isArray(pv.debuffs) ? pv.debuffs : []).slice(0, TIER_MAX).forEach(function (t) { po.debuffs.push(tier(t, false)); });
      po.buffs.sort(function (a, b) { return a.at - b.at; });
      // V0.8.1：要第幾項增益生效才能用的專屬武器（c.locks = { 武器 id: 第幾項增益 }）、終結技（c.ultTier，-1 = 不用等）
      c.locks = null; c.ultTier = -1;
      po.buffs.forEach(function (t, i) {
        if (t.weapon) {
          if (weapons.indexOf(t.weapon) < 0) throw new Error('角色「' + raw.id + '」的增益「' + t.name + '」解鎖的武器「' + t.weapon + '」不在 weapons 裡');
          if (t.weapon === weapons[0]) throw new Error('角色「' + raw.id + '」的第一把武器（' + t.weapon + '）不能要增益才能用：進場時拿在手上的就是它');
          (c.locks || (c.locks = {}))[t.weapon] = i;
        }
        if (t.ult) c.ultTier = i;
      });
      c.passive = po;
    }
    var dt = raw.death;
    if (dt && typeof dt === 'object') {
      if (!DEATHS.hasOwnProperty(dt.kind)) throw new Error('角色「' + raw.id + '」的死亡效果 kind 不認得：' + dt.kind + '（可用：' + Object.keys(DEATHS).join('、') + '）');
      var dd = DEATHS[dt.kind], dout = { kind: dt.kind, color: color(dt.color) || DEATH_COLORS[dt.kind] };
      for (var df in dd) if (dd.hasOwnProperty(df)) dout[df] = num(dt[df], dd[df], df === 'tick' ? 0.05 : 0, 100000);
      if (dt.name) { dout.name = str(dt.name, ''); dout.en = str(dt.en, ''); dout.desc = str(dt.desc, ''); }
      c.death = dout;
    }
    // V0.65（利刃這一類）：非線性移動、坍縮範式、趨同性消耗
    for (var bk0 in BLADE_DEFS) if (BLADE_DEFS.hasOwnProperty(bk0) && raw[bk0] && typeof raw[bk0] === 'object') {
      var br0 = raw[bk0], bo0 = { name: str(br0.name, bk0), en: str(br0.en, ''), desc: str(br0.desc, ''), color: color(br0.color) || '#8c1220' };
      for (var bf0 in BLADE_DEFS[bk0]) bo0[bf0] = num(br0[bf0], BLADE_DEFS[bk0][bf0], bf0 === 'tick' ? 0.05 : 0, 10000);
      c[bk0] = bo0;
    }
    if (c.nonlinear) {
      if (raw.flight || raw.slide || raw.vehicle) throw new Error('角色「' + raw.id + '」的 nonlinear 不能和 flight、slide、vehicle 一起用（都是空白鍵）');
      c.nonlinear.charges = Math.max(1, Math.min(9, Math.round(c.nonlinear.charges)));
    }
    if (c.paradigm) c.paradigm.need = Math.max(1, Math.min(9, Math.round(c.paradigm.need)));
    // 被動「保存的使命」這一類、「黑之誓約」這一類（V0.9.5）
    var dm = raw.domain;
    if (dm && typeof dm === 'object') {
      c.domain = {
        name: str(dm.name, '神域'), en: str(dm.en, ''), desc: str(dm.desc, ''), color: color(dm.color) || '#ffd84a', stack: str(dm.stack, '層'),
        start: Math.round(num(dm.start, DOMAIN_DEF.start, 0, DOMAIN_MAX)), kill: Math.round(num(dm.kill, DOMAIN_DEF.kill, 0, DOMAIN_MAX)), max: Math.round(num(dm.max, DOMAIN_DEF.max, 1, DOMAIN_MAX)),
        damage: num(dm.damage, DOMAIN_DEF.damage, 0, 10), attackSpeed: num(dm.attackSpeed, DOMAIN_DEF.attackSpeed, 0, 10), move: num(dm.move, DOMAIN_DEF.move, 0, 10),
        hp: num(dm.hp, DOMAIN_DEF.hp, 0, 10), range: num(dm.range, DOMAIN_DEF.range, 0, 10)
      };
      c.domain.start = Math.min(c.domain.start, c.domain.max);
    }
    var oa = raw.oath;
    if (oa && typeof oa === 'object') {
      c.oath = {
        name: str(oa.name, '誓約'), en: str(oa.en, ''), desc: str(oa.desc, ''), color: color(oa.color) || '#f2c037', stack: str(oa.stack, '層'),
        start: Math.round(num(oa.start, OATH_DEF.start, 0, 1000)), max: Math.round(num(oa.max, OATH_DEF.max, 1, 1000)), per: Math.round(num(oa.per, OATH_DEF.per, 1, 1000)),
        damage: num(oa.damage, OATH_DEF.damage, 0, 100000), delay: num(oa.delay, OATH_DEF.delay, 0, 10), interval: num(oa.interval, OATH_DEF.interval, 0.01, 10),
        leash: num(oa.leash, OATH_DEF.leash, 8, 100000),
        markTime: num(oa.markTime, 8, 0.1, 600), markBonus: num(oa.markBonus, 0.5, 0, 100)      // V0.10.1：釘的標記
      };
      c.oath.start = Math.min(c.oath.start, c.oath.max);
      if (Math.floor(c.oath.max / c.oath.per) > OATH_MAX) throw new Error('角色「' + raw.id + '」的 oath 最多追擊 ' + OATH_MAX + ' 次（max ÷ per）');
    }
    // 被動「約定之錘」這一類（V0.10.1）：mods[第幾階] = 到那一階為止累加起來的效果（第 0 階 = 沒有）
    var rl = raw.relic;
    if (rl && typeof rl === 'object') {
      if (!c.domain) throw new Error('角色「' + raw.id + '」的 relic 要搭配被動 domain（看的是它的層數）');
      var rtiers = Array.isArray(rl.tiers) ? rl.tiers : [];
      if (rtiers.length < 1 || rtiers.length > RELIC_MAX) throw new Error('角色「' + raw.id + '」的 relic.tiers 要有 1 ~ ' + RELIC_MAX + ' 階');
      c.relic = {
        name: str(rl.name, '約定'), en: str(rl.en, ''), desc: str(rl.desc, ''), color: color(rl.color) || '#ffd84a', stack: str(rl.stack, '層'),
        every: num(rl.every, RELIC_DEF.every, 0.5, 600), per: Math.round(num(rl.per, RELIC_DEF.per, 0, 1000)),
        max: Math.round(num(rl.max, RELIC_DEF.max, 1, 1000)), step: Math.round(num(rl.step, RELIC_DEF.step, 1, 1000)), tiers: [], mods: []
      };
      var racc = { slamWidth: 1, slamRange: 1, slamDamage: 1, mark: false, always: false };
      c.relic.mods.push({ slamWidth: 1, slamRange: 1, slamDamage: 1, mark: false, always: false });
      rtiers.forEach(function (rt, ri) {
        rt = rt && typeof rt === 'object' ? rt : {};
        var one = { name: str(rt.name, '第 ' + (ri + 1) + ' 階'), note: str(rt.note, ''), at: c.relic.step * (ri + 1),
          slamWidth: num(rt.slamWidth, 1, 0.1, 20), slamRange: num(rt.slamRange, 1, 0.1, 20), slamDamage: num(rt.slamDamage, 1, 0, 100), mark: !!rt.mark, always: !!rt.always };
        c.relic.tiers.push(one);
        racc = { slamWidth: racc.slamWidth * one.slamWidth, slamRange: racc.slamRange * one.slamRange, slamDamage: racc.slamDamage * one.slamDamage, mark: racc.mark || one.mark, always: racc.always || one.always };
        c.relic.mods.push(racc);
      });
      c.relic.max = Math.max(c.relic.max, c.relic.step * c.relic.tiers.length);
    }
    // V0.12（魅魔這一類）：共通狀態「魅惑」的數字、被動 craving（貪求：用主動技能擊殺的人數到門檻就升一階）、
    // noble（升到某一階時獲得的狀態：技能範圍變大、換成第二型態）、abject（命中時有機率讓對方流血、減速）
    var cmr = raw.charm;
    if (cmr && typeof cmr === 'object') {
      c.charm = {
        name: str(cmr.name, '魅惑'), en: str(cmr.en, ''), desc: str(cmr.desc, ''), color: color(cmr.color) || '#ff6fb5',
        speed: num(cmr.speed, CHARM_DEF.speed, 0, 2), stop: num(cmr.stop, CHARM_DEF.stop, 0, 200), immune: num(cmr.immune, CHARM_DEF.immune, 0, 600)
      };
    }
    var cvr = raw.craving;
    if (cvr && typeof cvr === 'object') {
      var cvT = Array.isArray(cvr.tiers) ? cvr.tiers : [];
      if (cvT.length < 1 || cvT.length > CRAVING_MAX) throw new Error('角色「' + raw.id + '」的 craving.tiers 要有 1 ~ ' + CRAVING_MAX + ' 階');
      var cvo = {
        name: str(cvr.name, '貪求'), en: str(cvr.en, ''), desc: str(cvr.desc, ''), color: color(cvr.color) || '#ff6fb5', stack: str(cvr.stack, '階段'),
        per: Math.round(num(cvr.per, 2, 1, 1000)), tiers: [], mods: [], setStage: 0
      };
      var cacc = { stage: 0, hpAdd: 0, attackSpeed: 1, moveAdd: 0, moveMult: 1, cooldown: 1, range: 1, damage: 1, abject: 1, form: false };
      cvo.mods.push(cacc);
      cvT.forEach(function (t, ti) {
        t = t && typeof t === 'object' ? t : {};
        var one = { name: str(t.name, '第 ' + (ti + 1) + ' 階段'), note: str(t.note, ''), at: cvo.per * ti, form: !!t.form, set: !!t.set, weapon: idStr(t.weapon) ? t.weapon : null };
        for (var cf in CRAVING_TIER) if (CRAVING_TIER.hasOwnProperty(cf)) one[cf] = num(t[cf], CRAVING_TIER[cf], cf === 'hpAdd' ? -100000 : 0, cf === 'hpAdd' ? 100000 : 100);
        cvo.tiers.push(one);
        if (one.weapon) {
          if (weapons.indexOf(one.weapon) < 0) throw new Error('角色「' + raw.id + '」的 craving 第 ' + (ti + 1) + ' 階解鎖的武器「' + one.weapon + '」不在 weapons 裡');
          if (one.weapon === weapons[0]) throw new Error('角色「' + raw.id + '」的第一把武器（' + one.weapon + '）不能要升階才能用：進場時拿在手上的就是它');
          (c.stageLocks || (c.stageLocks = {}))[one.weapon] = ti + 1;
        }
        if (one.set && !cvo.setStage) cvo.setStage = ti + 1;
        cacc = {
          stage: ti + 1, hpAdd: cacc.hpAdd + one.hpAdd, attackSpeed: cacc.attackSpeed * one.attackSpeed, moveAdd: Math.round((cacc.moveAdd + one.moveAdd) * 1e6) / 1e6, moveMult: 1,
          cooldown: cacc.cooldown * one.cooldown, range: cacc.range * one.range, damage: cacc.damage * one.damage, abject: cacc.abject * one.abject, form: cacc.form || one.form
        };
        cacc.moveMult = Math.max(0.1, 1 + cacc.moveAdd);
        cvo.mods.push(cacc);
      });
      c.craving = cvo;
    }
    var nbr = raw.noble;
    if (nbr && typeof nbr === 'object') {
      if (!c.craving) throw new Error('角色「' + raw.id + '」的 noble 要搭配被動 craving（看的是它的階段）');
      c.noble = {
        name: str(nbr.name, '高貴'), en: str(nbr.en, ''), desc: str(nbr.desc, ''), color: color(nbr.color) || '#f2c037',
        state: str(nbr.state, str(nbr.name, '高貴')), stateEn: str(nbr.stateEn, ''), note: str(nbr.note, ''),
        at: Math.round(num(nbr.at, 2, 1, c.craving.tiers.length)), skillRange: num(nbr.skillRange, 1.2, 0.1, 10)
      };
    }
    var abr = raw.abject;
    if (abr && typeof abr === 'object') {
      c.abject = {
        name: str(abr.name, '卑賤'), en: str(abr.en, ''), desc: str(abr.desc, ''), color: color(abr.color) || '#8a2f5c', state: str(abr.state, '卑賤之物'),
        chance: num(abr.chance, ABJECT_DEF.chance, 0, 1), time: num(abr.time, ABJECT_DEF.time, 0.1, 600), damage: num(abr.damage, ABJECT_DEF.damage, 0, 100000),
        tick: num(abr.tick, ABJECT_DEF.tick, 0.05, 60), slow: num(abr.slow, ABJECT_DEF.slow, 0, 0.95), lock: num(abr.lock, ABJECT_DEF.lock, 0, 600)
      };
      c.abject.bleedDps = c.abject.damage / c.abject.time; c.abject.bleedTime = c.abject.time; c.abject.bleedTick = c.abject.tick;      // 流血走既有的那一套（applyBleed 看這三個欄位）
    }
    // V0.16（魔彈射手這一類）：被動 pact（契約漏洞）
    var pct = raw.pact;
    if (pct && typeof pct === 'object') {
      c.pact = {
        name: str(pct.name, '契約'), en: str(pct.en, ''), desc: str(pct.desc, ''), color: color(pct.color) || '#5f8dff', lover: str(pct.lover, '愛人'),
        shots: Math.round(num(pct.shots, PACT_DEF.shots, 1, 12)), unlock: pct.unlock !== false,
        turn: num(pct.turn, PACT_DEF.turn, 0, 10), turnSpeed: num(pct.turnSpeed, PACT_DEF.turnSpeed, 60, 5000)
      };
    }
    // V0.17（皮行者這一類）：被動 flay（剝皮）
    var fly = raw.flay;
    if (fly && typeof fly === 'object') c.flay = { name: str(fly.name, '剝皮'), en: str(fly.en, ''), desc: str(fly.desc, ''), color: color(fly.color) || '#e3c4a4' };
    // V0.19（環繞世界之蛇這一類）：被動 scales（護甲換成會長回來的鱗片）、omen（說明用）
    var scl = raw.scales, omn = raw.omen;
    if (scl && typeof scl === 'object') {
      c.scales = {
        name: str(scl.name, '鱗片'), en: str(scl.en, ''), desc: str(scl.desc, ''), color: color(scl.color) || '#4fd6bd', armorName: str(scl.armorName, '鱗片'),
        mult: num(scl.mult, SCALES_DEF.mult, 1, 20), base: Math.round(num(scl.base, SCALES_DEF.base, 0, 10000)),
        delay: num(scl.delay, SCALES_DEF.delay, 0, 600), regen: num(scl.regen, SCALES_DEF.regen, 0, 1000)
      };
    }
    // V0.21（聖誕魔人這一類）：被動 terror（驚惶）、gifts（禮物；X 打開、R 放下）
    var ter = raw.terror, gif = raw.gifts;
    if (ter && typeof ter === 'object') {
      c.terror = {
        name: str(ter.name, '恐怖'), en: str(ter.en, ''), desc: str(ter.desc, ''), color: color(ter.color) || '#c0202c',
        radius: num(ter.radius, TERROR_DEF.radius, 0, 2000), slow: num(ter.slow, TERROR_DEF.slow, 0, 0.95), taken: num(ter.taken, TERROR_DEF.taken, 0, 1000),
        dealt: num(ter.dealt, TERROR_DEF.dealt, 0, 1000), linger: num(ter.linger, TERROR_DEF.linger, 0, 60), hear: num(ter.hear, TERROR_DEF.hear, 0, 2000)
      };
    }
    if (gif && typeof gif === 'object') {
      if (raw.sets || raw.mount || raw.guise || raw.ult) throw new Error('角色「' + raw.id + '」的 gifts 用到 X 和 R，不能和 sets、mount、guise、ult 一起用');
      c.gifts = {
        name: str(gif.name, '禮物'), en: str(gif.en, ''), desc: str(gif.desc, ''), color: color(gif.color) || '#c0202c',
        max: Math.round(num(gif.max, GIFT_DEF.max, 1, 9)), open: num(gif.open, GIFT_DEF.open, 0.05, 10), openMoveMult: num(gif.openMoveMult, GIFT_DEF.openMoveMult, 0, 5),
        badChance: num(gif.badChance, GIFT_DEF.badChance, 0, 1), reach: num(gif.reach, GIFT_DEF.reach, 4, 100), life: num(gif.life, GIFT_DEF.life, 1, 600), good: {}, bad: {}
      };
      GIFTS.forEach(function (g) { var side = g.bad ? 'bad' : 'good', src = (gif[side] || {})[g.id] || {}, o = {}; for (var gk in g.def) o[gk] = num(src[gk], g.def[gk], 0, 100000); c.gifts[side][g.id] = o; });
    }
    // V0.27（巫女這一類）：被動 offering（供奉與神明回應）、sense（看穿）、hell（第幾套技能組時的霸體與燃燒）
    var ofr = raw.offering, sns = raw.sense, hel = raw.hell;
    if (ofr && typeof ofr === 'object') {
      c.offering = { name: str(ofr.name, '供奉'), en: str(ofr.en, ''), desc: str(ofr.desc, ''), color: color(ofr.color) || '#f3d68a', max: Math.round(num(ofr.max, OFFERING_DEF.max, 1, 99)) };
    }
    if (sns && typeof sns === 'object') {
      c.sense = {
        name: str(sns.name, '感知'), en: str(sns.en, ''), desc: str(sns.desc, ''), color: color(sns.color) || '#ffe9b0',
        range: num(sns.range, SENSE_DEF.range, 0, 4000), keep: num(sns.keep, SENSE_DEF.keep, 0, 200), summon: num(sns.summon, SENSE_DEF.summon, 0, 20)
      };
    }
    if (hel && typeof hel === 'object') {
      if (!raw.sets) throw new Error('角色「' + raw.id + '」的 hell 要搭配 sets（看現在是第幾套技能組）');
      c.hell = {
        name: str(hel.name, '霸體'), en: str(hel.en, ''), desc: str(hel.desc, ''), color: color(hel.color) || '#ff3a2e', set: num(hel.set, HELL_DEF.set, 0, 1) ? 1 : 0,
        burnDamage: num(hel.burnDamage, HELL_DEF.burnDamage, 0, 1000), burnTime: num(hel.burnTime, HELL_DEF.burnTime, 0.1, 60), burnTick: num(hel.burnTick, HELL_DEF.burnTick, 0.05, 10)
      };
    }
    // V0.33（福爾圖娜這一類）：被動 luck（普攻必定暴擊）、ties（絲線碰到隊友就連結）、foresee（只有自己看得到下一次的結果）
    var luk = raw.luck, tis = raw.ties, fse = raw.foresee;
    if (luk && typeof luk === 'object') c.luck = { name: str(luk.name, '好運'), en: str(luk.en, ''), desc: str(luk.desc, ''), color: color(luk.color) || '#f0c24a' };
    if (tis && typeof tis === 'object') {
      if (!fse) throw new Error('角色「' + raw.id + '」的 ties 要搭配 foresee（下一條線是金是銀）');
      c.ties = { name: str(tis.name, '連結'), en: str(tis.en, ''), desc: str(tis.desc, ''), color: color(tis.color) || '#f0c24a' };
      for (var tf in TIES_DEF) c.ties[tf] = num(tis[tf], TIES_DEF[tf], 0, 100000);
      c.ties.max = Math.max(1, Math.min(8, Math.round(c.ties.max))); c.ties.saveHp = Math.max(1, Math.round(c.ties.saveHp));
      c.foresee = { name: str(fse.name, '預見'), en: str(fse.en, ''), desc: str(fse.desc, ''), color: color(fse.color) || '#e9e6df' };
      for (var ff in FORESEE_DEF) c.foresee[ff] = num(fse[ff], FORESEE_DEF[ff], 0, 100000);
    }
    if (omn && typeof omn === 'object') c.omen = { name: str(omn.name, ''), en: str(omn.en, ''), desc: str(omn.desc, ''), color: color(omn.color) || '#4fd6bd' };
    // V0.36（神父這一類）：固有能力 unshaken（免疫負面效果與強制效果）、被動 close（命中附加釘，滿了關閉對方一項功能）
    var ush = raw.unshaken, clo = raw.close, dut = raw.duty, die = raw.diesirae, adm = raw.admin;
    // V0.36.2：擁有者專屬被動——Boss 版、電腦專用的角色（npc）、從別的角色衍生出來的（base）一律沒有，資料裡寫了也不算
    if (adm && typeof adm === 'object' && !raw.npc && !raw.boss && !raw.base) {
      var one = function (o, name, key, keyName) { o = o && typeof o === 'object' ? o : {}; return { name: str(o.name, name), en: str(o.en, ''), desc: str(o.desc, ''), color: color(o.color) || '#e8c66a', key: str(o.key, key), keyName: str(o.keyName, keyName) }; };
      c.admin = { book: one(adm.book, '管理員參考書', 'KeyP', 'P'), console: one(adm.console, '～', 'Backquote', '～') };
    }
    if (dut && typeof dut === 'object') c.duty = { name: str(dut.name, '牧師的職責'), en: str(dut.en, ''), desc: str(dut.desc, ''), color: color(dut.color) || '#f2d27a', buffName: str(dut.buffName, '牧師的職責'), shieldName: str(dut.shieldName, '保存'), reach: num(dut.reach, 1.5, 1, 4), shield: Math.round(num(dut.shield, 300, 0, 100000)) };
    if (die && typeof die === 'object') {
      var pil = die.pillar && typeof die.pillar === 'object' ? die.pillar : null;
      c.diesirae = {
        name: str(die.name, '震怒之日'), en: str(die.en, ''), desc: str(die.desc, ''), color: color(die.color) || '#fff6d8',
        silence: num(die.silence, 1, 0, 10), slayAs: Math.round(num(die.slayAs, 150, 0, 100000)), music: str(die.music, ''),
        pillar: pil ? { delay: num(pil.delay, 0.3, 0, 5), damage: Math.round(num(pil.damage, 50, 0, 100000)), nails: Math.round(num(pil.nails, 1, 0, 9)) } : null
      };
    }
    if (ush && typeof ush === 'object') c.unshaken = { name: str(ush.name, '不受動搖'), en: str(ush.en, ''), desc: str(ush.desc, ''), color: color(ush.color) || '#fff6d8', flash: num(ush.flash, 0.6, 0.1, 10) };
    if (clo && typeof clo === 'object') {
      c.close = {
        name: str(clo.name, 'Close'), en: str(clo.en, ''), desc: str(clo.desc, ''), color: color(clo.color) || '#e8c66a', nailName: str(clo.nailName, '釘'),
        nailTime: num(clo.nailTime, 8, 0.5, 600), need: Math.round(num(clo.need, 3, 1, 9)), time: num(clo.time, 4, 0.5, 600)
      };
    }
    // V0.63（林德蠕龍這一類）：wyrm（長長的身體）、dragonkin（類龍種）、dragonscale（龍鱗）
    var wy0 = raw.wyrm, dk0 = raw.dragonkin, ds0 = raw.dragonscale;
    if (wy0 && typeof wy0 === 'object') {
      c.wyrm = {
        name: str(wy0.name, '長身'), en: str(wy0.en, ''), desc: str(wy0.desc, ''), color: color(wy0.color) || '#6b8f52',
        segs: Math.round(num(wy0.segs, 7, 1, 16)), gap: num(wy0.gap, 12, 4, 40), r: num(wy0.r, 8, 2, 30),
        squeeze: num(wy0.squeeze, 1.5, 0.1, 60), over: num(wy0.over, 1, 0.1, 10), edge: num(wy0.edge, 0, 0, 16)
      };
      c.wyrm.len = c.wyrm.segs * c.wyrm.gap;
    }
    if (dk0 && typeof dk0 === 'object') c.dragonkin = { name: str(dk0.name, '類龍種'), en: str(dk0.en, ''), desc: str(dk0.desc, ''), color: color(dk0.color) || '#6b8f52', taken: num(dk0.taken, 0.3, 0, 0.95) };
    if (ds0 && typeof ds0 === 'object') {
      c.dragonscale = {
        name: str(ds0.name, '龍鱗'), en: str(ds0.en, ''), desc: str(ds0.desc, ''), color: color(ds0.color) || '#3f5a3a',
        max: Math.round(num(ds0.max, 30, 1, 999)), taken: num(ds0.taken, 0.6, 0, 0.95), slow: num(ds0.slow, 0.15, 0, 0.9), regen: num(ds0.regen, 10, 0.5, 600), wave: num(ds0.wave, 0.12, 0, 2)
      };
      c.dragonscale.taken = Math.max(c.dragonscale.taken, c.dragonkin ? c.dragonkin.taken : 0);
    }
    // V0.62（快樂玫瑰這一類）：被動 supple（柔體）、thrill（難以忍受的快感）
    var su0 = raw.supple, th0 = raw.thrill, tf0;
    if (su0 && typeof su0 === 'object') c.supple = { name: str(su0.name, '柔體'), en: str(su0.en, ''), desc: str(su0.desc, ''), color: color(su0.color) || '#6fbf5a' };
    if (th0 && typeof th0 === 'object') {
      c.thrill = { name: str(th0.name, '快感'), en: str(th0.en, ''), desc: str(th0.desc, ''), color: color(th0.color) || '#ff8fb0', stackName: str(th0.stackName, '快感'), dazeName: str(th0.dazeName, '狂喜與戒斷') };
      for (tf0 in THRILL_DEF) c.thrill[tf0] = num(th0[tf0], THRILL_DEF[tf0], 0, 1000);
      c.thrill.max = Math.max(1, Math.min(9, Math.round(c.thrill.max))); c.thrill.need = Math.max(1, Math.min(c.thrill.max, Math.round(c.thrill.need))); c.thrill.time = Math.max(0.2, c.thrill.time); c.thrill.heal = Math.min(1, c.thrill.heal); c.thrill.taken = Math.max(1, c.thrill.taken); c.thrill.bossMult = Math.min(1, c.thrill.bossMult);
    }
    // V0.64（獵犬這一類）：vehicle（車輛的駕駛）、frontArmor（正面裝甲）、positronic（正子腦）
    var vh0 = raw.vehicle, fa0 = raw.frontArmor, po0 = raw.positronic, vf0, bs0;
    if (vh0 && typeof vh0 === 'object') {
      if (!c.stats.body || !c.stats.body.car) throw new Error('角色「' + raw.id + '」的 vehicle 要搭配 stats.body 的 car（受擊的形狀跟著車身轉）');
      if (raw.flight || raw.slide) throw new Error('角色「' + raw.id + '」的 vehicle 不能和 flight、slide 一起用（空白鍵是「全速」）');
      c.vehicle = { name: str(vh0.name, '駕駛'), en: str(vh0.en, ''), desc: str(vh0.desc, ''), color: color(vh0.color) || '#9aa3b2', boost: null };
      for (vf0 in VEHICLE_DEF) c.vehicle[vf0] = num(vh0[vf0], VEHICLE_DEF[vf0], 0, 10000);
      c.vehicle.accelTime = Math.max(0.05, c.vehicle.accelTime); c.vehicle.crash = Math.min(1, c.vehicle.crash); c.vehicle.sight = Math.max(1, Math.min(2, c.vehicle.sight));
      c.vehicle.reverse = Math.min(1, c.vehicle.reverse / c.stats.speed);      // 資料寫的是倒車的最高速度（px/s），存成前進的幾成
      bs0 = vh0.boost;
      if (bs0 && typeof bs0 === 'object') {
        c.vehicle.boost = { name: str(bs0.name, '全速'), en: str(bs0.en, ''), desc: str(bs0.desc, ''), color: color(bs0.color) || '#5cff7a', speed: num(bs0.speed, 160, 10, 1000), time: num(bs0.time, 2, 0.1, 60), cooldown: num(bs0.cooldown, 10, 0, 600), accel: num(bs0.accel, 2.5, 1, 20) };
        c.vehicle.boost.cap = c.vehicle.boost.speed / c.stats.speed;          // 最高速度乘多少（shared/map.js 的 eq.cap）
      }
    }
    if (fa0 && typeof fa0 === 'object') c.frontArmor = { name: str(fa0.name, '正面裝甲'), en: str(fa0.en, ''), desc: str(fa0.desc, ''), color: color(fa0.color) || '#9aa3b2', arc: num(fa0.arc, 120, 1, 360), taken: num(fa0.taken, 0.5, 0, 1) };
    if (po0 && typeof po0 === 'object') c.positronic = { name: str(po0.name, '正子腦'), en: str(po0.en, ''), desc: str(po0.desc, ''), color: color(po0.color) || '#5cff7a' };
    // V0.66（月面騎士這一類）：luster（光澤）、moonstone（月長石）、calmfield（精神穩定場）
    var lu0 = raw.luster, ms0 = raw.moonstone, cf0 = raw.calmfield;
    if (lu0 && typeof lu0 === 'object') c.luster = { name: str(lu0.name, '光澤'), en: str(lu0.en, ''), desc: str(lu0.desc, ''), color: color(lu0.color) || '#bcd8ff', max: Math.round(num(lu0.max, 100, 1, 9999)), regen: num(lu0.regen, 4, 0, 1000), murky: num(lu0.murky, 4, 0.1, 600), back: Math.round(num(lu0.back, 30, 1, 9999)) };
    if (c.luster) c.luster.back = Math.min(c.luster.max, c.luster.back);
    if (ms0 && typeof ms0 === 'object') { if (!c.luster) throw new Error('角色「' + raw.id + '」的 moonstone 要搭配 luster（混濁時失效）'); c.moonstone = { name: str(ms0.name, '月長石'), en: str(ms0.en, ''), desc: str(ms0.desc, ''), color: color(ms0.color) || '#eef4ff' }; }
    if (cf0 && typeof cf0 === 'object') c.calmfield = { name: str(cf0.name, '精神穩定場'), en: str(cf0.en, ''), desc: str(cf0.desc, ''), color: color(cf0.color) || '#bcd8ff', radius: num(cf0.radius, 90, 8, 2000), cut: num(cf0.cut, 0.5, 0, 1), summon: num(cf0.summon, 15, 0, 10000), tick: num(cf0.tick, 0.5, 0.05, 10) };
    // V0.68（如意這一類）：serene（高山流水）、strings（伯牙絕弦）
    var sr0 = raw.serene, sg0 = raw.strings;
    if (sr0 && typeof sr0 === 'object') c.serene = { name: str(sr0.name, '高山流水'), en: str(sr0.en, ''), desc: str(sr0.desc, ''), color: color(sr0.color) || '#dcebff' };
    if (sg0 && typeof sg0 === 'object') c.strings = { name: str(sg0.name, '伯牙絕弦'), en: str(sg0.en, ''), desc: str(sg0.desc, ''), color: color(sg0.color) || '#9cc4f4', time: num(sg0.time, 12, 0.1, 600), move: num(sg0.move, 0.2, 0, 5), guard: num(sg0.guard, 0.2, 0, 0.95), heal: num(sg0.heal, 4, 0, 1000), haste: num(sg0.haste, 2, 1, 20), pearl: Math.round(num(sg0.pearl, 25, 0, 10000)) };
    // V0.71（傷害控制這一類）：doctrine（老大哥的意志）、triage（傷害控制）
    var dt0 = raw.doctrine, tg0 = raw.triage;
    if (dt0 && typeof dt0 === 'object') c.doctrine = { name: str(dt0.name, '老大哥的意志'), en: str(dt0.en, ''), desc: str(dt0.desc, ''), color: color(dt0.color) || '#6fd0ff' };
    if (tg0 && typeof tg0 === 'object') c.triage = { name: str(tg0.name, '傷害控制'), en: str(tg0.en, ''), desc: str(tg0.desc, ''), color: color(tg0.color) || '#f2f1ec', ranged: num(tg0.ranged, 0.45, 0, 1), stamina: num(tg0.stamina, 0.4, 0, 1) };
    // V0.67（禁軍這一類）：warplate（禁軍重甲）
    var wp0 = raw.warplate;
    if (wp0 && typeof wp0 === 'object') c.warplate = { name: str(wp0.name, '禁軍重甲'), en: str(wp0.en, ''), desc: str(wp0.desc, ''), color: color(wp0.color) || '#c9d0dc', cap: Math.round(num(wp0.cap, 15, 1, 100000)), pull: num(wp0.pull, 80, 0, 2000) };
    // V0.68.1：seethe（熱血沸騰）、reversal（逆鱗）
    var se0 = raw.seethe, rv0 = raw.reversal;
    if (se0 && typeof se0 === 'object') c.seethe = { name: str(se0.name, '熱血沸騰'), en: str(se0.en, ''), desc: str(se0.desc, ''), color: color(se0.color) || '#ff5a3c', lock: num(se0.lock, 2, 0.1, 60), heal: num(se0.heal, 30, 0, 100000), rage: num(se0.rage, 3, 0, 600) };
    if (rv0 && typeof rv0 === 'object') c.reversal = { name: str(rv0.name, '逆鱗'), en: str(rv0.en, ''), desc: str(rv0.desc, ''), color: color(rv0.color) || '#ff3a2c', time: num(rv0.time, 5, 0.1, 600), damageAdd: num(rv0.damageAdd, 8, 0, 10000), cooldown: num(rv0.cooldown, 30, 0, 3600) };
    // V0.51（女妖這一類）：被動 moths（四散之蝶）、tears（女妖巫術）
    var mo0 = raw.moths, te0 = raw.tears, mf0;
    if (mo0 && typeof mo0 === 'object') {
      c.moths = { name: str(mo0.name, '四散之蝶'), en: str(mo0.en, ''), desc: str(mo0.desc, ''), color: color(mo0.color) || '#bfe4ff' };
      for (mf0 in MOTHS_DEF) c.moths[mf0] = num(mo0[mf0], MOTHS_DEF[mf0], 0, 5000);
      c.moths.need = Math.max(1, Math.min(9, Math.round(c.moths.need))); c.moths.time = Math.max(0.2, c.moths.time); c.moths.spreadStacks = Math.round(c.moths.spreadStacks); c.moths.chain = Math.max(0.03, c.moths.chain);
    }
    if (te0 && typeof te0 === 'object') {
      if (!c.moths) throw new Error('角色「' + raw.id + '」的被動 tears 要搭配 moths（引爆蝴蝶才有淚水）');
      c.tears = { name: str(te0.name, '淚水'), en: str(te0.en, ''), desc: str(te0.desc, ''), color: color(te0.color) || '#9fb8d8', ills: {}, stages: [] };
      for (mf0 in TEARS_DEF) c.tears[mf0] = num(te0[mf0], TEARS_DEF[mf0], 0, 1000);
      for (mf0 in ILLS_DEF) c.tears.ills[mf0] = num((te0.ills || {})[mf0], ILLS_DEF[mf0], 0, 1000);
      c.tears.max = Math.max(1, Math.min(TEAR_MASK, Math.round(c.tears.max))); c.tears.bursts = Math.max(1, Math.round(c.tears.bursts)); c.tears.horde = Math.max(1, Math.round(c.tears.horde)); c.tears.lose = Math.min(1, c.tears.lose);
      (Array.isArray(te0.stages) ? te0.stages : []).forEach(function (st) { var o = { at: Math.round(num(st.at, 0, 0, TEAR_MASK)), name: str(st.name, ''), note: str(st.note, '') }, f; for (f in TEAR_FX) o[f] = num(+st[f], 0, 0, 1000); c.tears.stages.push(o); });
      c.tears.stages.sort(function (a, b) { return a.at - b.at; });
      if (!c.tears.stages.length || c.tears.stages[0].at > 0) c.tears.stages.unshift(Object.assign({ at: 0, name: '', note: '' }, TEAR_FX));
      // 每一層淚水的效果先算好（累加）：mods[幾層] = { stage 第幾階段, range, … }
      c.tears.mods = [];
      for (var tn = 0; tn <= c.tears.max; tn++) { var tm = Object.assign({ stage: 0 }, TEAR_FX); c.tears.stages.forEach(function (st, si) { if (tn < st.at) return; tm.stage = si; for (var f in TEAR_FX) tm[f] += st[f]; }); c.tears.mods.push(tm); }
    }
    // V0.43（魅影這一類）：被動 fickle（隨機抽武器）、mask（面具與傷痕）、grace（加護）、空白鍵的 slide（滑步）
    var phf = raw.fickle, phm = raw.mask, phg = raw.grace, phs = raw.slide;
    if (phf && typeof phf === 'object') c.fickle = { name: str(phf.name, '變化無常'), en: str(phf.en, ''), desc: str(phf.desc, ''), color: color(phf.color) || '#c9ccd6', minGap: num(phf.minGap, 0.12, 0.05, 5) };
    if (phm && typeof phm === 'object') c.mask = { name: str(phm.name, '面具'), en: str(phm.en, ''), desc: str(phm.desc, ''), color: color(phm.color) || '#f4f2ee', scarName: str(phm.scarName, '傷痕'), armor: Math.round(num(phm.armor, 50, 0, 100000)), move: num(phm.move, 0.1, 0, 5), haste: num(phm.haste, 0.1, 0, 5) };
    if (phg && typeof phg === 'object') {
      c.grace = { name: str(phg.name, '加護'), en: str(phg.en, ''), desc: str(phg.desc, ''), color: color(phg.color) || '#e8c66a', stackName: str(phg.stackName, '加護') };
      for (var gf0 in GRACE_DEF) c.grace[gf0] = num(phg[gf0], GRACE_DEF[gf0], 0, 1000);
      c.grace.stamina = Math.min(0.9, c.grace.stamina); c.grace.lose = Math.min(1, c.grace.lose);
    }
    if (phs && typeof phs === 'object') {
      if (raw.flight) throw new Error('角色「' + raw.id + '」的 slide 不能和 flight 一起用（都是空白鍵）');
      c.slide = { name: str(phs.name, '滑步'), en: str(phs.en, ''), desc: str(phs.desc, ''), color: color(phs.color) || '#c9ccd6' };
      for (var sf0 in SLIDE_DEF) c.slide[sf0] = num(phs[sf0], SLIDE_DEF[sf0], 0, 5000);
      c.slide.speed = Math.max(60, c.slide.speed);
    }
    var rs0 = raw.skills;
    if (rs0 !== undefined && rs0 !== null && !Array.isArray(rs0)) throw new Error('角色「' + raw.id + '」的 skills 要是清單（照順序放進 Q / E / C）');
    if (rs0 && rs0.length > SLOT_KEYS.length) throw new Error('角色「' + raw.id + '」的主動技能最多 ' + SLOT_KEYS.length + ' 個（Q / E / C）');
    var seenKind = {};
    // 把一格技能的寫法整理成完整的技能資料。weapon = 這個技能跟著哪一把武器（null = 固定的，拿什麼都能用）
    function skillOf(k, slot, weapon) {
      var out, where = (weapon ? '武器「' + weapon + '」的' : '') + '第 ' + (slot + 1) + ' 個技能';
      if (typeof k === 'string') {
        // 沿用 shared/weapons.js 的技能：這裡只記代號，名稱、冷卻、數值由 weapons.js 載入時補上（也在那裡檢查代號存不存在）
        if (!idStr(k)) throw new Error('角色「' + raw.id + '」的技能代號不合法：' + k);
        out = { kind: 'weapon', ref: k, name: k, en: '', desc: '', cooldown: 0, color: '#f2c037', icon: null, hold: false };
      } else if (k && typeof k === 'object') {
        if (!KINDS.hasOwnProperty(k.kind)) throw new Error('角色「' + raw.id + '」的技能 kind 不認得：' + k.kind + '（可用：' + Object.keys(KINDS).join('、') + '，或寫 weapons.js 的技能代號字串）');
        if (ONE_PER_CHAR[k.kind] && seenKind[k.kind]) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 最多一個");
        if (CHARGE_KINDS[k.kind]) for (var ck in CHARGE_KINDS) if (ck !== k.kind && seenKind[ck]) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 和 '" + ck + "' 不能放在同一個角色（蓄力的狀態只有一份）");
        seenKind[k.kind] = true;
        if (NEEDS_FEAST[k.kind] && (!c.passive || c.passive.kind !== 'bloodfeast')) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配 passive 的 'bloodfeast'（它用的是被動的層數）");
        var def = KINDS[k.kind];
        out = {
          kind: k.kind, kindName: KIND_NAMES[k.kind], hold: !!KIND_HOLD[k.kind],
          name: str(k.name, KIND_NAMES[k.kind]), en: str(k.en, ''), desc: str(k.desc, ''),
          cooldown: num(k.cooldown, 10, 0.5, 600),
          color: color(k.color) || KIND_COLORS[k.kind],
          icon: Array.isArray(k.icon) && k.icon.length ? k.icon.map(String) : null
        };
        for (var f in def) if (def.hasOwnProperty(f)) out[f] = typeof def[f] === 'boolean' ? !!k[f] : num(k[f], def[f], 0, 100000);
        if (k.kind === 'bloodnight') { out.tick = Math.max(0.05, out.tick); out.cost = Math.round(Math.min(out.cost, c.passive.max)); }
        if (k.kind === 'hurl') {
          if (!c.weapon) throw new Error('角色「' + raw.id + "」的技能 'hurl' 要搭配專屬武器（weapons）：擲出去的是第一把");
          out.speed = Math.max(20, out.speed); out.returnSpeed = Math.max(20, out.returnSpeed); out.minRange = Math.min(out.minRange, out.range); out.frostSlow = Math.min(0.95, out.frostSlow);
        }
        if (k.kind === 'empower') {
          if (!weapon) throw new Error('角色「' + raw.id + "」的技能 'empower' 要放在 weaponSkills（強化的就是那一把武器）");
          out.feastBonus = Math.round(out.feastBonus); out.bleedTick = Math.max(0.05, out.bleedTick); out.duration = Math.max(0.1, out.duration);
          if (out.feastBonus > 0 && (!c.passive || c.passive.kind !== 'bloodfeast')) throw new Error('角色「' + raw.id + "」的技能 'empower' 有 feastBonus，要搭配 passive 的 'bloodfeast'");
        }
        if (k.kind === 'transfuse') { out.costFrac = Math.min(1, out.costFrac); out.minCost = Math.max(1, Math.round(out.minCost)); }
        if (k.kind === 'frenzy') { out.fireRate = Math.max(0.1, out.fireRate); out.duration = Math.max(0.1, out.duration); out.after = Math.round(Math.min(out.after, c.passive.debuffs.length)); }
        if (k.kind === 'diffuse') {
          out.speed = Math.max(20, out.speed); out.range = Math.max(8, out.range); out.radius = Math.max(4, out.radius);
          out.bleedTick = Math.max(0.05, out.bleedTick); out.mistTick = Math.max(0.05, out.mistTick); out.mistSlow = Math.min(0.95, out.mistSlow);
        }
        if (k.kind === 'gnaw') {
          out.level = Math.round(out.level);
          if (out.level > 0 && (!c.hunger || out.level > c.hunger.tiers.length)) {
            throw new Error('角色「' + raw.id + "」的技能 'gnaw' 要第 " + out.level + ' 級才能用，但 hunger ' + (c.hunger ? '只有 ' + c.hunger.tiers.length + ' 級' : '沒有寫'));
          }
          out.bites = Math.max(1, Math.min(20, Math.round(out.bites))); out.duration = Math.max(0.1, out.duration);
          out.range = Math.max(4, out.range); out.arc = Math.max(1, Math.min(360, out.arc)); out.hpFrac = Math.min(10, out.hpFrac); out.heal = Math.min(10, out.heal);
        }
        if (k.kind === 'onslaught') {
          out.duration = Math.max(0.1, out.duration); out.moveMult = Math.max(0.1, Math.min(5, out.moveMult));
          out.bashRange = Math.max(4, out.bashRange); out.bashArc = Math.max(1, Math.min(360, out.bashArc)); out.bashCooldown = Math.max(0.05, out.bashCooldown);
        }
        // V0.8（巫妖）的六種：把數字限制在跑得動的範圍
        if (k.kind === 'firewave') { out.speed = Math.max(20, out.speed); out.arc = Math.max(1, Math.min(360, out.arc)); out.range = Math.max(8, out.range); out.burnTick = Math.max(0.05, out.burnTick); }
        if (k.kind === 'whisper') { out.radius = Math.max(8, out.radius); out.spread = Math.max(0.05, out.spread); out.slow = Math.min(0.95, out.slow); out.sight = Math.max(16, out.sight); }
        if (k.kind === 'gravearms') { out.hands = Math.max(1, Math.min(60, Math.round(out.hands))); out.interval = Math.max(0.05, out.interval); out.radius = Math.max(8, out.radius); out.handRadius = Math.max(4, out.handRadius); out.seek = Math.min(1, out.seek); }
        if (k.kind === 'vortex') { out.radius = Math.max(8, out.radius); out.duration = Math.max(0.1, out.duration); out.tick = Math.max(0.05, out.tick); }
        if (k.kind === 'dread') { out.radius = Math.max(8, out.radius); out.taken = Math.max(1, out.taken); }
        if (k.kind === 'tether') { out.radius = Math.max(8, out.radius); out.max = Math.max(2, Math.min(16, Math.round(out.max))); out.share = Math.min(1, out.share); out.duration = Math.max(0.1, out.duration); }
        // V0.9.1（食腐者之王）
        if (k.kind === 'rite') {
          out.charge = Math.max(0.1, out.charge); out.range = Math.max(8, out.range); out.radius = Math.max(8, out.radius); out.duration = Math.max(0.1, out.duration);
          out.first = Math.min(30, Math.round(out.first)); out.every = Math.max(0.1, out.every); out.max = Math.max(1, Math.min(30, Math.round(out.max))); out.life = Math.max(0.5, out.life);
          out.minion = idStr(k.minion) ? k.minion : 'scavenger';      // 存不存在、是不是召喚物：整份清單建好之後再檢查（見下面 CHARACTERS.forEach）
        }
        if (k.kind === 'blight') { out.radius = Math.max(8, out.radius); out.duration = Math.max(0.1, out.duration); out.tick = Math.max(0.05, out.tick); out.stacks = Math.round(out.stacks); }
        if (k.kind === 'doom') {
          out.radius = Math.max(8, out.radius); out.delay = Math.max(0.1, out.delay); out.minDelay = Math.min(out.delay, out.minDelay);
          out.execute = Math.min(1, out.execute); out.damage = Math.min(10, out.damage);
        }
        // V0.9.2（狼之時刻）
        if (k.kind === 'dash') { out.again = Math.max(0, Math.min(5, Math.round(out.again))); out.againWindow = Math.max(0.1, out.againWindow); out.speed = Math.max(20, out.speed); out.guardBreak = Math.min(30, out.guardBreak); }
        // V0.11（杜拉罕）
        if (k.kind === 'behead') {
          out.range = Math.max(4, out.range); out.arc = Math.max(1, Math.min(360, out.arc)); out.hits = Math.max(1, Math.min(12, Math.round(out.hits)));
          out.first = Math.max(0.03, Math.min(5, out.first)); out.interval = Math.max(0.05, Math.min(5, out.interval)); out.finishDelay = Math.min(5, out.finishDelay); out.step = Math.min(40, out.step);
          out.total = out.first + out.interval * (out.hits - 1) + (out.hits > 1 ? out.finishDelay : 0);      // 從按下去到最後一下一共幾秒
        }
        if (k.kind === 'intimidate') { out.radius = Math.max(8, out.radius); out.duration = Math.max(0.1, out.duration); }
        if (k.kind === 'assault') {
          out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.behind = Math.max(6, out.behind);
          out.hits = Math.max(1, Math.min(20, Math.round(out.hits))); out.first = Math.max(0.05, out.first); out.interval = Math.max(0.05, out.interval);
          out.total = out.first + out.interval * (out.hits - 1);                 // 從閃過去到最後一下一共幾秒
        }
        // V0.9.4（血宴君王）
        if (k.kind === 'feed') {
          out.range = Math.max(8, out.range); out.speed = Math.max(40, out.speed); out.leapTime = Math.max(0.1, out.leapTime); out.duration = Math.max(0.1, out.duration);
          out.bites = Math.max(1, Math.min(30, Math.round(out.bites))); out.harvest = Math.round(out.harvest);
        }
        if (k.kind === 'cocoon') { out.slay = k.slay !== false; out.shell = k.shell !== false; out.rescue = !!k.rescue; out.range = Math.max(8, out.range); out.width = Math.max(1, out.width); out.duration = Math.max(0.1, out.duration); }
        if (WIND_KINDS[k.kind]) { out.charge = Math.max(0.1, out.charge); out.duration = Math.max(0.1, out.duration); out.moveMult = Math.max(0, Math.min(5, out.moveMult)); }
        if (k.kind === 'torrent') { out.range = Math.max(8, out.range); out.width = Math.max(2, out.width); out.tick = Math.max(0.05, out.tick); out.turn = Math.max(1, out.turn); }
        if (k.kind === 'lash') { out.radius = Math.max(8, out.radius); out.whips = Math.max(1, Math.min(16, Math.round(out.whips))); out.interval = Math.max(0.05, out.interval); out.taken = Math.min(10, out.taken); }
        if (k.kind === 'pikes') {
          out.count = Math.max(1, Math.min(48, Math.round(out.count))); out.interval = Math.max(0.1, out.interval); out.speed = Math.max(40, out.speed); out.range = Math.max(8, out.range);
          out.taken = Math.min(10, out.taken);
        }
        // V0.9.5（品牌經理）
        if (k.kind === 'verdict') {
          out.range = Math.max(8, out.range); out.radius = Math.max(4, out.radius); out.nails = Math.max(1, Math.min(60, Math.round(out.nails)));
          out.interval = Math.max(0.03, out.interval); out.cast = Math.min(5, out.cast); out.warn = Math.min(10, out.warn);
          out.total = out.warn + out.interval * (out.nails - 1);                 // 從伸手到最後一波釘子落下一共幾秒
        }
        if (k.kind === 'impale') {
          out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.warn = Math.max(0.05, Math.min(10, out.warn)); out.nailRadius = Math.max(4, out.nailRadius);
          out.pin = Math.min(30, out.pin); out.leapTime = Math.max(0.1, Math.min(5, out.leapTime)); out.slamRadius = Math.max(4, out.slamRadius); out.slamFull = Math.min(out.slamFull, out.slamRadius);
        }
        if (k.kind === 'crusade' || k.kind === 'sever') {
          out.windup = Math.min(5, out.windup); out.distance = Math.max(4, out.distance); out.speed = Math.max(20, out.speed); out.strikeEvery = Math.max(0.05, out.strikeEvery);
          out.strikeRange = Math.max(4, out.strikeRange); out.strikeArc = Math.max(1, Math.min(360, out.strikeArc));
          out.pinArc = Math.min(360, out.pinArc); out.pinTime = Math.min(30, out.pinTime); out.pinWarn = Math.min(10, out.pinWarn);
          out.leapTime = Math.min(5, out.leapTime); out.leapWait = Math.min(5, out.leapWait); out.slamFull = Math.min(out.slamFull, out.slamRadius);
          out.oathGain = Math.round(out.oathGain);
          if (out.oathGain > 0 && !c.oath) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 有 oathGain，要搭配被動 oath");
          out.hasPin = out.pinTime > 0 && out.pinRange > 0; out.hasLeap = out.leapTime > 0 && out.slamRadius > 0;
          out.strikes = Math.max(1, Math.floor(out.distance / out.speed / out.strikeEvery + 1e-6) + 1);       // 衝完整段一共揮幾錘（撞牆提早停就少幾錘）
        }
        // V0.10.1（品牌經理的第二套技能組）
        if (k.kind === 'revelation') {
          out.cast = Math.min(5, out.cast); out.radius = Math.max(8, out.radius); out.speed = Math.max(40, out.speed); out.slow = Math.min(0.95, out.slow); out.slowTime = Math.min(60, out.slowTime);
          if (out.mark && !c.oath) throw new Error('角色「' + raw.id + "」的技能 'revelation' 有 mark，要搭配被動 oath（釘的標記是給釘子追擊用的）");
        }
        if (k.kind === 'vow') {
          if (!c.oath) throw new Error('角色「' + raw.id + "」的技能 'vow' 要搭配被動 oath（消耗的是它的層數）");
          out.cast = Math.min(5, out.cast); out.cost = Math.round(Math.min(c.oath.max, out.cost)); out.duration = Math.max(0.1, Math.min(600, out.duration)); out.taken = Math.min(10, out.taken);
        }
        if (k.kind === 'proclaim') {
          out.cast = Math.min(5, out.cast); out.radius = Math.max(16, Math.min(400, out.radius)); out.duration = Math.max(0.5, Math.min(120, out.duration)); out.slow = Math.min(0.95, out.slow);
          out.stacks = c.domain ? Math.round(Math.min(c.domain.max, out.stacks)) : 0;
          out.nailEvery = Math.max(0.1, out.nailEvery); out.nailWarn = Math.min(10, out.nailWarn); out.nailRadius = Math.max(2, out.nailRadius);
          out.nailMax = Math.round(Math.min(16, out.nailMax)); out.nailExtra = Math.round(Math.min(16, out.nailExtra)); out.burstWarn = Math.min(out.duration, out.burstWarn);
        }
        // V0.12（魅魔）
        if (k.kind === 'kiss') { out.speed = Math.max(40, out.speed); out.range = Math.max(8, out.range); out.hitRadius = Math.max(2, out.hitRadius); out.charm = Math.min(30, out.charm); out.leech = Math.min(10, out.leech); }
        if (k.kind === 'abyss') {
          out.range = Math.max(8, out.range); out.radius = Math.max(8, out.radius); out.delay = Math.min(10, out.delay); out.duration = Math.max(0.1, out.duration);
          out.tick = Math.max(0.05, out.tick); out.slow = Math.min(0.95, out.slow); out.charm = Math.min(30, out.charm);
        }
        if (k.kind === 'haze') {
          out.charge = Math.max(0.1, out.charge); out.radius = Math.max(8, out.radius); out.duration = Math.max(0.1, out.duration); out.every = Math.max(0.1, out.every);
          out.stacks = Math.max(1, Math.min(LURE.DESIRE_MASK, Math.round(out.stacks))); out.charm = Math.min(30, out.charm); out.heal = Math.min(10, out.heal);
        }
        if (k.kind === 'pride') { out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.mark = Math.max(0.1, Math.min(600, out.mark)); out.bonus = Math.min(10, out.bonus); }
        if (k.kind === 'wrath') {
          out.range = Math.max(8, out.range); out.markRange = Math.max(out.range, out.markRange); out.radius = Math.max(4, out.radius); out.lowHp = Math.min(10, out.lowHp);
          out.leapTime = Math.max(0.1, Math.min(5, out.leapTime));
        }
        if (k.kind === 'envy') {
          out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.duration = Math.max(0.1, Math.min(600, out.duration)); out.weaken = Math.min(0.95, out.weaken);
          out.boost = Math.min(10, out.boost); out.mute = Math.min(60, out.mute); out.stealMax = Math.round(Math.min(16, out.stealMax));
        }
        // V0.16（魔彈射手）
        if (k.kind === 'seeker') {
          out.cast = Math.min(5, out.cast); out.pick = Math.max(4, out.pick); out.speed = Math.max(20, out.speed); out.turn = Math.max(1, out.turn);
          out.life = Math.max(0.1, Math.min(60, out.life)); out.hitRadius = Math.max(1, out.hitRadius); out.through = Math.min(5, out.through);
        }
        if (k.kind === 'downpour') {
          out.radius = Math.max(8, out.radius); out.circles = Math.max(1, Math.min(16, Math.round(out.circles))); out.delay = Math.min(30, out.delay);
          out.tick = Math.max(0.05, out.tick); out.duration = Math.max(out.tick, Math.min(60, out.duration)); out.curve = Math.max(0, Math.min(6, out.curve));
          out.shares = downpourShares(out);      // 每一次結算各打多少（整數，加起來剛好 = damage）
        }
        if (k.kind === 'seventh') { out.cast = Math.min(5, out.cast); out.speed = Math.max(200, out.speed); out.hitRadius = Math.max(1, out.hitRadius); out.trailTime = Math.min(60, out.trailTime); }
        // V0.17（皮行者）
        if (k.kind === 'mimic') {
          out.range = Math.max(8, out.range); out.steps = Math.min(10, out.steps); out.stepSpeed = Math.max(10, Math.min(400, out.stepSpeed));
          out.shots = Math.min(12, Math.round(out.shots)); out.gap = Math.min(5, out.gap);
        }
        if (k.kind === 'shed') {
          if (!c.flay) throw new Error('角色「' + raw.id + "」的技能 'shed' 要搭配被動 flay（丟掉的是剝來的皮）");
          out.radius = Math.max(8, out.radius); out.fear = Math.max(0.1, Math.min(30, out.fear)); out.fleeSpeed = Math.min(5, out.fleeSpeed);
        }
        // V0.21（聖誕魔人）
        if (k.kind === 'chimney') { out.max = Math.max(1, Math.min(9, Math.round(out.max))); out.hp = Math.max(1, out.hp); }
        if (k.kind === 'maw') {
          if (!c.gifts) throw new Error('角色「' + raw.id + "」的技能 'maw' 要搭配被動 gifts（陷阱和地上的禮物長一樣）");
          out.max = Math.max(1, Math.min(9, Math.round(out.max))); out.radius = Math.max(4, out.radius); out.duration = Math.max(0.2, Math.min(20, out.duration));
          out.bites = Math.max(1, Math.min(20, Math.round(out.bites))); out.hp = Math.max(1, out.hp);
        }
        if (k.kind === 'yulenight') {
          if (!c.terror) throw new Error('角色「' + raw.id + "」的技能 'yulenight' 要搭配被動 terror（讓全場的敵人驚惶）");
          out.duration = Math.max(0.5, Math.min(120, out.duration)); out.sight = Math.max(16, out.sight); out.clawEvery = Math.max(0.2, out.clawEvery);
        }
        // V0.27（巫女）
        if (k.kind === 'kagura') { out.duration = Math.max(0.2, Math.min(60, out.duration)); out.moveMult = Math.min(5, out.moveMult); }
        if (k.kind === 'kekkai') {
          out.range = Math.max(8, out.range); out.radius = Math.max(16, out.radius); out.hp = Math.max(1, out.hp); out.every = Math.max(0.1, out.every); out.fly = Math.min(10, out.fly);
          out.talismans = Math.max(1, Math.min(24, Math.round(out.talismans))); out.duration = Math.max(0.2, Math.min(120, out.duration)); out.ansDuration = Math.max(out.duration, out.ansDuration);
        }
        if (k.kind === 'harae') { out.charge = Math.max(0.05, Math.min(20, out.charge)); out.radius = Math.max(8, out.radius); out.ansRadius = Math.max(out.radius, out.ansRadius); }
        if (k.kind === 'homura') { out.windup = Math.min(5, out.windup); out.arc = Math.max(5, Math.min(360, out.arc)); out.burnTick = Math.max(0.05, out.burnTick); out.burnTime = Math.min(120, out.burnTime); }
        if (k.kind === 'muga') { out.duration = Math.max(0.2, Math.min(120, out.duration)); out.every = Math.max(0.05, out.every); out.scarEvery = Math.max(0.05, out.scarEvery); }
        if (k.kind === 'sanzen') {
          out.radius = Math.max(16, out.radius); out.warn = Math.min(20, out.warn); out.charge = Math.min(60, out.charge); out.heavySlow = Math.min(0.95, out.heavySlow);
          // 三刀和結束的時間（從施放那一刻算起）
          out.t1 = out.warn + out.charge; out.t2 = out.t1 + out.pause; out.t3 = out.t2 + Math.max(out.pause, out.silence); out.draw = out.t3 - out.silence; out.total = out.t3 + out.recover;
        }
        // V0.43（魅影）
        if (k.kind === 'unbind') out.duration = Math.max(0.2, Math.min(120, out.duration));
        if (k.kind === 'orbit') { out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.duration = Math.max(0.2, Math.min(10, out.duration)); out.hits = Math.max(1, Math.min(60, Math.round(out.hits))); out.radius = Math.max(12, out.radius); out.bleedTime = Math.max(0.5, out.bleedTime); out.ringSlow = Math.min(0.95, out.ringSlow); }
        if (k.kind === 'furioso') {
          if (!c.fickle) throw new Error('角色「' + raw.id + "」的技能 'furioso' 要搭配被動 fickle（九種武器都命中過才能用）");
          out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.speed = Math.max(100, out.speed); out.duration = Math.max(0.5, Math.min(20, out.duration));
        }
        // V0.45（歌利亞）
        if (k.kind === 'sortie') { out.range = Math.max(8, out.range); out.ask = Math.max(0.3, Math.min(30, out.ask)); out.lift = Math.max(0.05, Math.min(5, out.lift)); out.throwRange = Math.max(16, out.throwRange); out.throwMin = Math.min(out.throwMin, out.throwRange); out.speed = Math.max(60, out.speed); out.radius = Math.max(8, out.radius); out.boost = Math.min(5, out.boost); }
        if (k.kind === 'champion') { out.duration = Math.max(0.2, Math.min(120, out.duration)); out.speed = Math.max(10, Math.min(400, out.speed)); out.swing = Math.max(0.2, out.swing); out.windup = Math.max(0.05, Math.min(out.swing * 0.8, out.windup)); }
        // V0.47（樂團指揮）
        if (k.kind === 'adagio' || k.kind === 'moderato' || k.kind === 'presto') {
          if (!raw.aux || raw.aux.kind !== 'podium') throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配 aux 'podium'（站在指揮台上才能演奏）");
          out.duration = Math.max(0.5, Math.min(120, out.duration)); out.piece = k.kind === 'adagio' ? 1 : (k.kind === 'moderato' ? 2 : 3);      // piece：快照、事件裡第幾個樂章
          if (k.kind === 'moderato') { out.window = Math.min(0.4, out.window); out.ping = Math.max(0.2, out.ping); }
          if (k.kind === 'presto') out.drag = Math.min(0.9, out.drag);
          out.cooldown = 0;                                 // V0.48：不看冷卻，照順序開放（server/maestro.js 的 p.opus）
        }
        // V0.62（快樂玫瑰）
        if (k.kind === 'thrust' || k.kind === 'giggle' || k.kind === 'pop') {
          if (!c.thrill) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配被動 thrill");
          if (k.kind === 'thrust') { out.range = Math.max(8, out.range); out.width = Math.max(1, out.width); out.root = Math.min(10, out.root); out.stacks = Math.round(out.stacks); out.stacksMore = Math.max(out.stacks, Math.round(out.stacksMore)); }
          if (k.kind === 'giggle') { out.radius = Math.max(8, out.radius); out.slow = Math.min(0.95, out.slow); out.stacks = Math.round(out.stacks); out.speed = Math.min(5, out.speed); }
          if (k.kind === 'pop') { out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.charge = Math.max(0.05, Math.min(20, out.charge)); out.chargeMoveMult = Math.min(1, out.chargeMoveMult); out.leash = Math.max(out.range, out.leash); out.failCooldown = Math.min(out.cooldown, out.failCooldown); }
        }
        // V0.64（獵犬）
        if (k.kind === 'smokeshot') { out.charges = Math.max(1, Math.min(12, Math.round(out.charges))); out.gap = Math.max(0.05, out.gap); out.range = Math.max(8, out.range); out.minRange = Math.min(out.minRange, out.range); out.radius = Math.max(4, out.radius); out.duration = Math.max(0.2, out.duration); out.flight = Math.max(0.05, out.flight); }
        if (k.kind === 'ramp') {
          if (!c.vehicle) throw new Error('角色「' + raw.id + "」的技能 'ramp' 要搭配 vehicle（開的是車尾的門）");
          out.cooldown = 0; out.openTime = Math.max(0.05, out.openTime); out.seats = Math.max(1, Math.min(4, Math.round(out.seats))); out.repairTime = Math.max(0.1, out.repairTime);
          out.openCap = Math.min(1, out.openSpeed / c.stats.speed);           // 門開著時最高速度乘多少（shared/map.js 的 eq.cap）
        }
        if (k.kind === 'designate') { out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.duration = Math.max(0.2, out.duration); out.lockMult = Math.max(0.05, Math.min(1, out.lockMult)); }
        // V0.66（月面騎士）
        if (k.kind === 'decon') { if (!c.luster) throw new Error('角色「' + raw.id + "」的技能 'decon' 要搭配 luster（它消耗光澤）"); out.cost = Math.round(Math.min(out.cost, c.luster.max)); out.range = Math.max(8, out.range); out.arc = Math.max(1, Math.min(360, out.arc)); out.panicSlow = Math.min(0.9, out.panicSlow); }
        if (k.kind === 'escalate') {
          out.range = Math.max(8, out.range); out.leapTime = Math.max(0.05, Math.min(5, out.leapTime)); out.lock = Math.max(8, out.lock); out.reach = Math.max(out.lock, out.reach); out.emptyCooldown = Math.min(out.cooldown, out.emptyCooldown);
          out.hits = [out.h1, out.h2, out.h3, out.h4, out.h5, out.h6].sort(function (a, b) { return a - b; });      // 每一下在落地後第幾秒
          out.total = out.hits[out.hits.length - 1];
        }
        if (k.kind === 'transfix') { out.range = Math.max(16, out.range); out.width = Math.max(1, out.width); out.speed = Math.max(100, out.speed); out.draw = Math.min(5, out.draw); out.viewZoom = Math.max(1, Math.min(3, out.viewZoom)); out.holdMoveMult = Math.min(1, out.holdMoveMult); out.breakCooldown = Math.min(out.cooldown, out.breakCooldown); out.cancelCooldown = Math.min(out.cooldown, out.cancelCooldown); out.hum = Math.max(0.2, out.hum); }
        // V0.68（如意）
        if (k.kind === 'pearl') { out.armor = Math.max(1, Math.round(out.armor)); out.taken = Math.min(1, out.taken); out.reflect = Math.min(1, out.reflect); out.reflectDamage = Math.min(1, out.reflectDamage); }
        if (k.kind === 'rend') { out.need = Math.min(1, out.need); out.respawn = Math.max(1, out.respawn); out.duration = Math.max(0.5, out.duration); }
        // V0.71（傷害控制）
        if (k.kind === 'rectify') { out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.stun = Math.min(10, out.stun); out.gap = Math.max(8, out.gap); }
        if (k.kind === 'purge') { out.range = Math.max(4, out.range); out.arc = Math.max(1, Math.min(360, out.arc)); out.duration = Math.max(0.2, Math.min(10, out.duration)); out.hits = Math.max(1, Math.min(60, Math.round(out.hits))); out.damage = Math.round(out.damage); out.whiffCooldown = Math.min(out.cooldown, out.whiffCooldown); }
        // V0.67（禁軍）
        if (k.kind === 'bastion') { out.duration = Math.max(0.2, out.duration); out.arc = Math.max(1, Math.min(360, out.arc)); out.dashTime = Math.max(0.05, Math.min(2, out.dashTime)); out.pick = Math.max(4, out.pick); out.bashCooldown = Math.max(0.1, out.bashCooldown); }
        if (k.kind === 'onrush') {
          out.charge = Math.max(0.1, Math.min(10, out.charge)); out.range = Math.max(16, out.range); out.rushTime = Math.max(0.1, Math.min(5, out.rushTime)); out.reach = Math.max(8, out.reach); out.chargeMoveMult = Math.min(1, out.chargeMoveMult);
          out.cancelCooldown = Math.min(out.cooldown, out.cancelCooldown); out.breakCooldown = Math.min(out.cooldown, out.breakCooldown); out.hang = Math.min(0.5, out.hang);
        }
        // V0.68.1（禁軍的第二套）
        if (k.kind === 'javelin') { out.charge = Math.max(0.1, Math.min(10, out.charge)); out.range = Math.max(16, out.range); out.minRange = Math.min(out.minRange, out.range); out.speed = Math.max(60, out.speed); out.returnSpeed = Math.max(60, out.returnSpeed); out.chargeMoveMult = Math.min(1, out.chargeMoveMult); out.viewZoom = Math.max(1, Math.min(3, out.viewZoom)); out.cancelCooldown = Math.min(out.cooldown, out.cancelCooldown); }
        if (k.kind === 'lean') { out.range = Math.max(8, out.range); out.speed = Math.max(60, out.speed); out.reach = Math.max(8, out.reach); out.arc = Math.max(1, Math.min(360, out.arc)); }
        if (k.kind === 'dragonroar') { out.windup = Math.max(0.05, Math.min(5, out.windup)); out.range = Math.max(16, out.range); out.arc = Math.max(1, Math.min(360, out.arc)); out.lift = Math.max(0.1, Math.min(10, out.lift)); }
        if (k.kind === 'rage') { out.duration = Math.max(0.2, out.duration); out.taken = Math.min(1, out.taken); out.attackSpeed = Math.max(0.1, out.attackSpeed); out.force = Math.max(0, out.force); }
        // V0.53（女妖的第二組）
        if (k.kind === 'resound' || k.kind === 'rewrite' || k.kind === 'stillsong') {
          if (!c.moths) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配被動 moths");
          out.radius = Math.max(8, out.radius);
          if (k.kind === 'rewrite') { out.boonMin = Math.max(1, Math.min(BOONS.length, Math.round(out.boonMin))); out.boonMax = Math.max(out.boonMin, Math.min(BOONS.length, Math.round(out.boonMax))); out.taken = Math.min(0.9, out.taken); }
          if (k.kind === 'stillsong') { out.charge = Math.max(0.05, Math.min(10, out.charge)); out.chargeMoveMult = Math.min(1, out.chargeMoveMult); out.percent = Math.min(1, out.percent); }
        }
        // V0.51（女妖）
        if (k.kind === 'condole' || k.kind === 'lament' || k.kind === 'keening') {
          if (!c.moths) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配被動 moths");
          if (k.kind === 'condole') { out.range = Math.max(8, out.range); out.radius = Math.max(4, out.radius); out.delay = Math.min(5, out.delay); out.stacks = Math.round(out.stacks); out.graveStacks = Math.round(out.graveStacks); out.graveTime = Math.min(29, out.graveTime); }
          if (k.kind === 'lament') { out.range = Math.max(8, out.range); out.arc = Math.max(5, Math.min(360, out.arc)); out.stacks = Math.round(out.stacks); out.lowStacks = Math.round(out.lowStacks); out.slow = Math.min(0.95, out.slow); }
          if (k.kind === 'keening') {
            out.charge = Math.max(0.05, Math.min(10, out.charge)); out.radius = Math.max(8, out.radius); out.chargeMoveMult = Math.min(1, out.chargeMoveMult);
            if (k.endless) {
              var en0 = { name: str(k.endless.name, out.name), en: str(k.endless.en, ''), desc: str(k.endless.desc, ''), color: color(k.endless.color) || out.color, icon: Array.isArray(k.endless.icon) ? k.endless.icon : null };
              for (var ef0 in ENDLESS_DEF) en0[ef0] = num(k.endless[ef0], ENDLESS_DEF[ef0], 0, 1000);
              en0.every = Math.max(0.1, en0.every); en0.shouts = Math.max(1, Math.round(en0.duration / en0.every)); en0.stacks = Math.round(en0.stacks); en0.moveMult = Math.min(1, en0.moveMult); out.endless = en0;
            }
          }
        }
        // V0.33（福爾圖娜）
        if (k.kind === 'guide' || k.kind === 'utter' || k.kind === 'amend') {
          if (!c.ties) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配被動 ties");
          if (out.range !== undefined) { out.range = Math.max(8, out.range); out.pick = Math.max(4, out.pick); out.duration = Math.max(0.1, Math.min(120, out.duration)); }
        }
        if (('ansHeal' in out || 'ansDuration' in out || 'ansRadius' in out) && !c.offering) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 要搭配被動 offering（神明回應）");
        if ((k.kind === 'kiss' || k.kind === 'abyss' || k.kind === 'haze') && (out.charm > 0) && !c.charm) throw new Error('角色「' + raw.id + "」的技能 '" + k.kind + "' 會魅惑，要寫 charm（魅惑的數字）");
      } else throw new Error('角色「' + raw.id + '」的' + where + '格式不對');
      out.slot = slot; out.key = SLOT_KEYS[slot]; out.weapon = weapon || null;
      out.set = -1;                        // 第幾套技能組的（-1 = 不屬於技能組；V0.8）
      return out;
    }
    (rs0 || []).forEach(function (k, slot) {
      if (k === null || k === undefined) return;
      var out = skillOf(k, slot, null);
      out.uid = slot;                      // 固定的技能：uid 就是格子編號（0 ~ 2）。冷卻記在玩家的 ccd[uid]
      c.skills[slot] = out;
    });
    /*
     * 跟著武器的技能（V0.7.1）：每一把武器一組 [Q, E, C]，和固定的技能合併成 skillSets[武器 id]。
     * allSkills 的索引就是 uid：0 ~ 2 是固定的那三格（空格是 null），3 以後依序是跟著武器的技能。
     * weaponSkills（整理過）：{ 武器 id: [Q, E, C] }，只有那把武器自己的技能（沒有的格子是 null；大廳的說明用）；沒有就是 null。
     */
    c.allSkills = c.skills.slice();
    c.skillSets = {};
    // 強化版（V0.9.5，技能的 evolve）：被動 domain 疊到 at 層就換成這一招。uid 接在固定的三格後面，冷卻和原本那一招記在同一格
    // V0.10.1：技能組（sets）裡的技能也可以有強化版，所以拆成一個函式——k 原本的寫法、out 整理好的那一招（已經有 uid）
    function addEvolve(k, out, slot) {
      if (!k || typeof k !== 'object' || !k.evolve) return;
      if (typeof k.evolve !== 'object' || typeof k.evolve.kind !== 'string') throw new Error('角色「' + raw.id + '」的 ' + SLOT_KEYS[slot] + ' 的 evolve 要寫成 { at: 幾層, …技能物件 }');
      if (!c.domain) throw new Error('角色「' + raw.id + '」的技能有 evolve，要搭配被動 domain（看的是它的層數）');
      var ev = skillOf(k.evolve, slot, null);
      ev.uid = c.allSkills.length; c.allSkills.push(ev);
      ev.cdUid = out.uid; ev.evolved = true; ev.baseUid = out.uid; ev.set = out.set;
      out.evolve = ev; out.evolveAt = Math.round(num(k.evolve.at, c.domain.max, 1, c.domain.max));
    }
    (rs0 || []).forEach(function (k, slot) { addEvolve(k, c.skills[slot], slot); });
    c.weaponSkills = null;
    var wsk = raw.weaponSkills;
    if (wsk !== undefined && wsk !== null) {
      if (typeof wsk !== 'object' || Array.isArray(wsk)) throw new Error('角色「' + raw.id + '」的 weaponSkills 要寫成 { 武器 id: [Q, E, C] }');
      Object.keys(wsk).forEach(function (wid) {
        var arr = wsk[wid];
        if (weapons.indexOf(wid) < 0) throw new Error('角色「' + raw.id + '」的 weaponSkills 寫了「' + wid + '」，但它不在 weapons 裡');
        if (!Array.isArray(arr)) throw new Error('角色「' + raw.id + '」的 weaponSkills.' + wid + ' 要是清單（照順序放進 Q / E / C）');
        if (arr.length > SLOT_KEYS.length) throw new Error('角色「' + raw.id + '」的 weaponSkills.' + wid + ' 最多 ' + SLOT_KEYS.length + ' 個（Q / E / C）');
        var set = c.skills.slice(), own = [null, null, null];
        arr.forEach(function (k, slot) {
          if (k === null || k === undefined) return;
          if (c.skills[slot]) throw new Error('角色「' + raw.id + '」的 ' + SLOT_KEYS[slot] + ' 已經固定放了「' + c.skills[slot].name + '」，武器「' + wid + '」的技能不能放在同一格');
          var out = skillOf(k, slot, wid);
          out.uid = c.allSkills.length; c.allSkills.push(out);
          set[slot] = out; own[slot] = out;
        });
        c.skillSets[wid] = set;
        (c.weaponSkills || (c.weaponSkills = {}))[wid] = own;
      });
    }
    /*
     * 兩套技能組（V0.8）：c.sets = { name, shared, swap, list: [{ name, en, color, skills: [Q, E, C]（已經和固定的技能合併）, own: [只有這一套自己的] }, …] }。
     * 技能的 uid 接在跟著武器的技能後面；set = 第幾套。cdUid = 冷卻記在哪一格（p.ccd[cdUid]）：
     * 共用冷卻時，同一格的兩招都記在第一套那一招的 uid 上；其他技能的 cdUid 就是自己的 uid。
     */
    var rst = raw.sets;
    if (rst !== undefined && rst !== null) {
      if (typeof rst !== 'object' || !Array.isArray(rst.list) || rst.list.length !== 2) throw new Error('角色「' + raw.id + '」的 sets 要寫成 { list: [第一套, 第二套] }（剛好兩套）');
      if (c.weaponSkills) throw new Error('角色「' + raw.id + '」：sets（兩套技能組）不能和 weaponSkills（技能跟著武器）一起用');
      if (rst.shared === false) throw new Error('角色「' + raw.id + '」的 sets 寫了 shared: false：兩套技能組同一格的兩招一律共用冷卻（V0.73.1），把 shared 拿掉');
      var so = { name: str(rst.name, '技能組'), shared: true, swap: num(rst.swap, 0.3, 0, 60), list: [] };
      rst.list.forEach(function (g, gi) {
        var arr = g && g.skills;
        if (!Array.isArray(arr) || arr.length > SLOT_KEYS.length) throw new Error('角色「' + raw.id + '」的 sets 第 ' + (gi + 1) + ' 套要有 skills 清單（照順序放進 Q / E / C，最多 ' + SLOT_KEYS.length + ' 個）');
        var merged = c.skills.slice(), own = [null, null, null];
        arr.forEach(function (k, slot) {
          if (k === null || k === undefined) return;
          if (typeof k === 'string') throw new Error('角色「' + raw.id + '」的 sets 不能寫武器技能的代號（' + k + '），要寫技能物件');
          if (c.skills[slot]) throw new Error('角色「' + raw.id + '」的 ' + SLOT_KEYS[slot] + ' 已經固定放了「' + c.skills[slot].name + '」，技能組的技能不能放在同一格');
          var out = skillOf(k, slot, null);
          out.uid = c.allSkills.length; c.allSkills.push(out);
          out.set = gi;
          addEvolve(k, out, slot);                         // V0.10.1：技能組裡的強化版（冷卻和原本那一招記在同一格）
          merged[slot] = out; own[slot] = out;
        });
        so.list.push({ name: str(g.name, '第 ' + (gi + 1) + ' 套'), en: str(g.en, ''), color: color(g.color) || '#5dffc4', skills: merged, own: own });
      });
      for (var ss = 0; ss < SLOT_KEYS.length; ss++) {      // 共用冷卻：第二套同一格的那一招（和它的強化版）都記在第一套那一招的格子上
        var k0 = so.list[0].own[ss], k1 = so.list[1].own[ss];
        if (k0 && k1) { k1.cdUid = k0.uid; if (k1.evolve) k1.evolve.cdUid = k0.uid; }
      }
      so.lockTears = c.tears ? Math.round(num(rst.lockTears, 0, 0, c.tears.max)) : 0;      // V0.53：被動 tears 要幾層才能換到第二套
      so.lockStage = c.craving ? c.craving.setStage : 0;      // V0.12：被動 craving 升到第幾階才能換到第二套（0 = 一開始就能換）
      c.sets = so;
    }
    // 附屬技能（V0.8，按 V）：uid 接在最後面，slot 是 3（不在 Q / E / C 裡）
    var ax = raw.aux;
    if (ax && typeof ax === 'object') {
      if (!AUX_KINDS.hasOwnProperty(ax.kind)) throw new Error('角色「' + raw.id + '」的 aux kind 不認得：' + ax.kind + '（可用：' + Object.keys(AUX_KINDS).join('、') + '）');
      var ad = AUX_KINDS[ax.kind], ao = {
        kind: ax.kind, kindName: KIND_NAMES[ax.kind], hold: false, aux: true,
        name: str(ax.name, KIND_NAMES[ax.kind]), en: str(ax.en, ''), desc: str(ax.desc, ''),
        cooldown: num(ax.cooldown, 15, 0.5, 600), color: color(ax.color) || KIND_COLORS[ax.kind],
        icon: Array.isArray(ax.icon) && ax.icon.length ? ax.icon.map(String) : null,
        slot: 3, key: AUX_KEY, weapon: null, set: -1
      };
      for (var af in ad) if (ad.hasOwnProperty(af)) ao[af] = num(ax[af], ad[af], 0, 100000);
      if (ax.kind === 'blink') { ao.range = Math.max(8, ao.range); ao.minRange = Math.min(ao.minRange, ao.range); }
      if (ax.kind === 'flue') {
        if (!c.allSkills.some(function (k) { return k && k.kind === 'chimney'; })) throw new Error('角色「' + raw.id + "」的 aux 'flue' 要搭配技能 'chimney'（鑽的是自己放的煙囪）");
        ao.travel = Math.max(0.05, Math.min(5, ao.travel));
      }
      if (ax.kind === 'medkit') { ao.range = Math.max(8, ao.range); ao.pick = Math.max(4, ao.pick); ao.cast = Math.max(0.05, Math.min(10, ao.cast)); ao.castMoveMult = Math.min(1, ao.castMoveMult); ao.leash = Math.max(ao.range, ao.leash); ao.breakCooldown = Math.min(ao.cooldown, ao.breakCooldown); }      // V0.71
      if (ax.kind === 'podium') { ao.rise = Math.max(0.1, ao.rise); ao.hp = Math.max(1, Math.round(ao.hp)); ao.baseHp = Math.max(1, Math.min(ao.hp, Math.round(ao.baseHp))); ao.solo = Math.min(1, ao.solo); ao.minPlay = Math.min(600, ao.minPlay); ao.hold = Math.max(0.1, ao.hold); ao.aria = ariaOf(ax.aria); }
      ao.uid = c.allSkills.length; c.allSkills.push(ao);
      c.aux = ao;
    }
    // 終結技（V0.8.1，按 R）：uid 接在最後面，slot 是 4；tier = 要第幾項增益生效才能用（-1 = 不用等）
    var ut = raw.ult;
    if (ut && typeof ut === 'object') {
      if (!ULT_KINDS.hasOwnProperty(ut.kind)) throw new Error('角色「' + raw.id + '」的 ult kind 不認得：' + ut.kind + '（可用：' + Object.keys(ULT_KINDS).join('、') + '）');
      var ud = ULT_KINDS[ut.kind], uo = {
        kind: ut.kind, kindName: KIND_NAMES[ut.kind], hold: false, ult: true,
        name: str(ut.name, KIND_NAMES[ut.kind]), en: str(ut.en, ''), desc: str(ut.desc, ''),
        cooldown: num(ut.cooldown, 20, 0.5, 600), color: color(ut.color) || KIND_COLORS[ut.kind],
        icon: Array.isArray(ut.icon) && ut.icon.length ? ut.icon.map(String) : null,
        slot: 4, key: ULT_KEY, weapon: null, set: -1, tier: c.ultTier
      };
      for (var uf in ud) if (ud.hasOwnProperty(uf)) uo[uf] = num(ut[uf], ud[uf], 0, 100000);
      if (ut.kind === 'opening') {
        uo.range = Math.max(8, uo.range); uo.pick = Math.max(4, uo.pick);
        uo.slashes = Math.max(0, Math.min(12, Math.round(uo.slashes))); uo.interval = Math.max(0.05, uo.interval);
        uo.finishAt = Math.max(uo.interval * uo.slashes, Math.min(10, uo.finishAt)); uo.finishMissing = Math.min(5, uo.finishMissing);
        uo.dealt = Math.max(0.1, uo.dealt); uo.taken = Math.max(0, uo.taken); uo.moveMult = Math.max(0.1, Math.min(5, uo.moveMult));
      }
      if (ut.kind === 'climax') { if (!c.thrill) throw new Error('角色「' + raw.id + "」的 ult 'climax' 要搭配被動 thrill"); uo.radius = Math.max(8, uo.radius); }      // V0.62
      if (ut.kind === 'dacapo') { if (!c.aux || c.aux.kind !== 'podium') throw new Error('角色「' + raw.id + "」的 ult 'dacapo' 要搭配 aux 'podium'"); uo.cast = Math.max(0.1, uo.cast); uo.back = Math.max(0.5, Math.min(20, uo.back)); uo.revive = Math.max(0.01, Math.min(1, uo.revive)); }
      uo.uid = c.allSkills.length; c.allSkills.push(uo);
      c.ult = uo;
    } else if (c.ultTier >= 0) throw new Error('角色「' + raw.id + '」的增益寫了 ult: true，但角色沒有 ult（終結技）');
    // 騎乘（V0.11，按 X）：uid 接在最後面，slot 是 5（不在 Q / E / C 裡）
    var mt = raw.mount;
    if (mt && typeof mt === 'object') {
      if (c.sets) throw new Error('角色「' + raw.id + '」的 mount 不能和 sets 一起用（X 已經是換技能組）');
      var mo = {
        kind: 'mount', kindName: KIND_NAMES.mount, hold: false, mount: true,
        name: str(mt.name, KIND_NAMES.mount), en: str(mt.en, ''), desc: str(mt.desc, ''),
        cooldown: num(mt.cooldown, 14, 0.5, 600), color: color(mt.color) || KIND_COLORS.mount,
        icon: Array.isArray(mt.icon) && mt.icon.length ? mt.icon.map(String) : null,
        slot: 5, key: SET_KEY, weapon: null, set: -1
      };
      for (var mf in MOUNT_DEF) if (MOUNT_DEF.hasOwnProperty(mf)) mo[mf] = num(mt[mf], MOUNT_DEF[mf], 0, 100000);
      mo.duration = Math.max(0.2, Math.min(600, mo.duration)); mo.moveMult = Math.max(0.1, Math.min(5, mo.moveMult));
      mo.ramRadius = Math.max(2, mo.ramRadius); mo.ramEvery = Math.max(0.1, mo.ramEvery); mo.guardBreak = Math.min(30, mo.guardBreak); mo.recoil = Math.min(5, mo.recoil);
      mo.uid = c.allSkills.length; c.allSkills.push(mo);
      c.mount = mo;
    }
    // 穿上皮（V0.17，按 X）：和騎乘同一種做法——uid 接在最後面，slot 是 5
    var gz = raw.guise;
    if (gz && typeof gz === 'object') {
      if (c.sets || c.mount) throw new Error('角色「' + raw.id + '」的 guise 不能和 sets、mount 一起用（都是按 X）');
      if (!c.flay) throw new Error('角色「' + raw.id + '」的 guise 要搭配被動 flay（穿的是剝來的皮）');
      var go = {
        kind: 'guise', kindName: KIND_NAMES.guise, hold: false, guise: true,
        name: str(gz.name, KIND_NAMES.guise), en: str(gz.en, ''), desc: str(gz.desc, ''),
        cooldown: num(gz.cooldown, 1, 0, 600), color: color(gz.color) || KIND_COLORS.guise,
        icon: Array.isArray(gz.icon) && gz.icon.length ? gz.icon.map(String) : null,
        slot: 5, key: SET_KEY, weapon: null, set: -1
      };
      for (var gf in GUISE_DEF) if (GUISE_DEF.hasOwnProperty(gf)) go[gf] = num(gz[gf], GUISE_DEF[gf], 0, 100000);
      go.duration = Math.max(0.5, Math.min(600, go.duration)); go.don = Math.min(10, go.don); go.donMoveMult = Math.min(5, go.donMoveMult);
      go.uid = c.allSkills.length; c.allSkills.push(go);
      c.guise = go;
    }
    // 盟約（V0.33，按右鍵）：和騎乘同一種做法——uid 接在最後面，slot 是 6（不在 Q / E / C 裡）
    var cv = raw.covenant;
    if (cv && typeof cv === 'object') {
      if (!c.ties) throw new Error('角色「' + raw.id + '」的 covenant 要搭配被動 ties');
      var co = {
        kind: 'covenant', kindName: KIND_NAMES.covenant, hold: false, covenant: true,
        name: str(cv.name, KIND_NAMES.covenant), en: str(cv.en, ''), desc: str(cv.desc, ''),
        cooldown: num(cv.cooldown, 20, 0.5, 600), color: color(cv.color) || KIND_COLORS.covenant,
        icon: Array.isArray(cv.icon) && cv.icon.length ? cv.icon.map(String) : null,
        slot: 6, key: '右鍵', weapon: null, set: -1
      };
      for (var cf in COVENANT_DEF) co[cf] = num(cv[cf], COVENANT_DEF[cf], 0, 100000);
      co.duration = Math.max(1, Math.min(600, co.duration)); co.speed = Math.max(60, co.speed); co.range = Math.max(8, co.range); co.cutAfter = Math.min(co.duration, co.cutAfter);
      co.uid = c.allSkills.length; c.allSkills.push(co);
      c.covenant = co;
    }
    c.allSkills.forEach(function (k) { if (k && k.cdUid === undefined) k.cdUid = k.uid; });
    // 被動「保存神域的宣告」這一類（V0.10.1）：要等技能都整理好才知道自動施放的是哪一招
    var ls = raw.laststand;
    if (ls && typeof ls === 'object') {
      if (!c.domain) throw new Error('角色「' + raw.id + '」的 laststand 要搭配被動 domain（看的是它的層數）');
      var lk = null;
      c.allSkills.forEach(function (k) { if (k && !lk && k.kind === ls.kind) lk = k; });
      if (!lk || lk.kind !== 'proclaim') throw new Error('角色「' + raw.id + "」的 laststand.kind 要是這個角色有的技能（目前只有 'proclaim'）");
      c.laststand = {
        name: str(ls.name, lk.name), en: str(ls.en, ''), desc: str(ls.desc, ''), color: color(ls.color) || '#fff2a8',
        at: Math.round(num(ls.at, LASTSTAND_DEF.at, 1, c.domain.max)), drop: Math.round(num(ls.drop, LASTSTAND_DEF.drop, 0, c.domain.max)),
        uses: Math.round(num(ls.uses, LASTSTAND_DEF.uses, 1, 9)), kind: lk.kind, uid: lk.uid
      };
      c.laststand.drop = Math.min(c.laststand.drop, c.laststand.at);
    }
    return c;
  }

  // check：加進清單之前再檢查一次（weapons.js 用它檢查武器、補上沿用的武器技能）；丟錯誤的話這個角色不會加進去
  function add(raw, check) {
    var c = build(raw);
    if (byId.hasOwnProperty(c.id)) throw new Error('角色 id 重複：' + c.id);
    if (typeof check === 'function') check(c);
    c.idx = list.length;
    list.push(c); byId[c.id] = c;
    return c;
  }
  CHARACTERS.forEach(function (raw) { add(raw); });
  // 'rite' 召喚的角色要存在、要是召喚物（V0.9.1；召喚物通常寫在召喚它的角色後面，所以整份清單建好才檢查）
  list.forEach(function (c) {
    (c.allSkills || []).forEach(function (k) {
      if (k && k.kind === 'rite' && (!byId[k.minion] || !byId[k.minion].summon)) throw new Error('角色「' + c.id + '」的「' + k.name + "」召喚的 '" + k.minion + "' 不是召喚物（要是 npc: true、summon: true 的角色）");
    });
    // 「血之冊封」倒戈之後變成的角色（V0.9.4）：要存在，而且是正式角色（不是測試用、退役、npc）
    var iv = c.investiture;
    if (iv && (!iv.char || !byId[iv.char] || byId[iv.char].test || byId[iv.char].retired || byId[iv.char].npc)) {
      throw new Error('角色「' + c.id + '」的「' + iv.name + "」倒戈之後的角色 '" + iv.char + "' 要是正式角色");
    }
  });
  if (!byId['default']) add({ id: 'default', name: '基礎體格', retired: true });
  var BASE = byId['default'];
  // 新配置、還沒選過角色的人用哪一個（一定要是正式角色：不是測試用、也沒有退役）
  var DEFAULT_ID = 'vampire';
  if (!byId[DEFAULT_ID] || byId[DEFAULT_ID].test || byId[DEFAULT_ID].retired || byId[DEFAULT_ID].npc) {
    DEFAULT_ID = null;
    for (var di = 0; di < list.length && !DEFAULT_ID; di++) if (!list[di].test && !list[di].retired && !list[di].npc) DEFAULT_ID = list[di].id;
    if (!DEFAULT_ID) throw new Error('至少要有一個正式角色');
  }

  function has(id) { return typeof id === 'string' && byId.hasOwnProperty(id); }
  /*
   * 測試用角色的開關。清單（list）永遠包含所有角色，編號才會每一台都一樣；
   * 「能不能選、能不能帶進場」另外看這裡：allowed(id) 給配置檢查用，visible() 給角色選單用。退役的角色永遠選不到。
   * 伺服器：PA_TEST_CHARS=1 時整台開啟；設成一組通關字串時不開這個總開關，改成逐一檢查加入的人有沒有帶對字串。
   * 瀏覽器：連上伺服器後問一次，伺服器說可以才打開。
   */
  var testOn = false;
  function enableTest(on) { testOn = !!on; return testOn; }
  function allowed(id, test) { return has(id) && !byId[id].retired && !byId[id].npc && (!byId[id].test || (test === undefined ? testOn : !!test)); }
  function visible(test) { return list.filter(function (c) { return allowed(c.id, test); }); }
  // 找不到（角色被拿掉了、資料壞掉）回基礎體格：只有畫面和測試相容房會遇到，配置一律先經過 weapons.js 的 Loadout.normalize 換成正式角色
  function get(id) { return has(id) ? byId[id] : BASE; }
  function at(idx) { return list[idx] || BASE; }
  /*
   * 主動技能：
   *   skillsFor(c, 武器 id)       拿著那一把武器時 Q / E / C 三格放什麼（有跟著武器的技能就合併進來；沒給武器 = 只有固定的）
   *   skillAt(c, slot, 武器 id)   第 slot 格（0 = Q、1 = E、2 = C）
   *   skillByUid(c, uid)          照 uid 找（事件、冷卻用；固定的技能 uid = 格子編號）
   *   skillOfKind(c, kind)        某一種 kind 的第一個（固定的和跟著武器的都找）
   *   holdSkill(c)                第一個「按住瞄準、放開施放」的技能
   *   activeSkills(c)             全部的主動技能（固定的在前、跟著武器的照武器順序在後）
   *   hasWeaponSkills(c)          有沒有跟著武器變的技能
   */
  // gi：有兩套技能組的角色（V0.8）現在是第幾套（不給 = 第一套）
  function skillsFor(c, wid, gi) {
    if (!c || !c.skills) return [null, null, null];
    if (c.sets) return c.sets.list[gi === 1 ? 1 : 0].skills;
    return (wid && c.skillSets && c.skillSets[wid]) || c.skills;
  }
  function skillAt(c, slot, wid, gi) { return (c && c.skills && skillsFor(c, wid, gi)[slot]) || null; }
  // 快照那一列的角色狀態（第 9 欄）→ 現在是第幾套技能組、陰影在不在（沒有 sets / shade 的角色回 0 / false）
  function setOfBits(c, bits) { return c && c.sets ? ((bits || 0) >> SET_SHIFT) & 1 : 0; }
  function shadeOfBits(c, bits) { return !!(c && c.shade && ((bits || 0) & SHADE_BIT)); }
  function skillByUid(c, uid) { return (c && c.allSkills && typeof uid === 'number' && c.allSkills[uid]) || null; }
  function allOf(c) { return c ? (c.allSkills || c.skills || []) : []; }
  function skillOfKind(c, kind) {
    var a = allOf(c);
    for (var i = 0; i < a.length; i++) if (a[i] && a[i].kind === kind) return a[i];
    return null;
  }
  // 「按一下開始蓄力、時間到自動完成」的那一個技能（'hurl' 毀滅之戟、V0.9.1 'rite' 莊嚴儀式；一個角色最多一個）：動作代號 CHAR_WIND 用
  function windSkill(c) {
    var a = allOf(c);
    for (var i = 0; i < a.length; i++) if (a[i] && (CHARGE_KINDS[a[i].kind] || WIND_KINDS[a[i].kind])) return a[i];
    return null;
  }
  // 這個技能是不是「按一下開始蓄力、時間到自動完成」的那一類（V0.9.4：一個角色可以有好幾個，所以要照 uid 找）
  function isWind(k) { return !!k && (!!CHARGE_KINDS[k.kind] || !!WIND_KINDS[k.kind]); }
  // 快照的角色狀態（第 9 欄）→ 有沒有溢血護盾、是不是在「不墜王座」的狀態中、暴君的脈搏幾層、血稅幾層（V0.9.4；沒有那個被動的角色回 false / 0）
  function overflowOfBits(c, bits) { return !!(c && c.overflow && !c.passive && ((bits || 0) & OV_BIT)); }
  function undyingOfBits(c, bits) { return !!(c && c.undying && !c.passive && ((bits || 0) & UD_BIT)); }
  function furyOfBits(c, bits) { return c && c.fury && !c.passive ? ((bits || 0) >> FURY_SHIFT) & FURY_MASK : 0; }
  function harvestOfBits(c, bits) { return c && c.harvest && !c.passive ? ((bits || 0) >> HARVEST_SHIFT) & HARVEST_MASK : 0; }
  function warOfBits(c, bits) { return c && c.war && !c.passive ? ((bits || 0) >> WAR_SHIFT) & WAR_MASK : 0; }      // V0.50
  function warBits(n) { return Math.min(WAR_MASK, n | 0) << WAR_SHIFT; }
  // 重武器（heft）現在的數字：n = 越戰越勇幾層、champ = 勇士歌利亞的技能（沒開就不給）。伺服器、夢魘、畫面共用
  function heftOf(c, w, n, champ) {
    var W = c && c.war, k = W ? 1 - W.faster * (n || 0) : 1, b = w.heft && w.heft.bury ? w.heft.bury.time * k : 0, up = (champ ? champ.windup : w.windup) * k;
    return { up: up, on: w.active, bury: b, cd: champ ? champ.swing : (w.heft && w.heft.bury ? up + w.active + b : w.cooldown), dmg: w.damage + (W ? W.damage * (n || 0) : 0) };
  }
  // 那一欄 → 這個人是不是被釘住了（血之冊封的處決演出；哪個角色都看得出來）
  function tearsOfBits(c, bits) { return c && c.tears && !c.passive ? ((bits || 0) >> TEAR_SHIFT) & TEAR_MASK : 0; }      // V0.51
  function tearBits(n) { return Math.max(0, Math.min(TEAR_MASK, n | 0)) << TEAR_SHIFT; }
  function tearMods(c, n) { return c && c.tears ? c.tears.mods[Math.max(0, Math.min(c.tears.max, n | 0))] : null; }
  function pinOfBits(bits) { return !!((bits || 0) & PIN_BIT); }
  // 伺服器組那一欄用：護盾、狀態、兩種層數 → 位元
  function monarchBits(ov, ud, fury, harvest) {
    return (ov ? OV_BIT : 0) | (ud ? UD_BIT : 0) | ((Math.min(FURY_MASK, fury | 0)) << FURY_SHIFT) | ((Math.min(HARVEST_MASK, harvest | 0)) << HARVEST_SHIFT);
  }
  function holdSkill(c) {
    var a = allOf(c);
    for (var i = 0; i < a.length; i++) if (a[i] && a[i].hold) return a[i];
    return null;
  }
  function activeSkills(c) { return allOf(c).filter(function (k) { return !!k; }); }
  function hasWeaponSkills(c) { return !!c && !!c.skillSets && Object.keys(c.skillSets).length > 0; }

  /*
   * 角色數值換算成移動與體力的倍率（合併進裝備的倍率，伺服器與瀏覽器的移動預測共用）：
   *   maxHp 生命上限、stMax 體力上限、moveMult 移動速度倍率、drainMult / regenMult 體力消耗與回復倍率、phase 可以穿牆（V0.9.1）
   */
  function mods(id) {
    var c = get(id), s = c.stats;
    return {
      maxHp: s.hp, stMax: s.stamina, phase: !!c.phase, r: s.body ? s.body.walk : 0,
      car: c.vehicle || null,                              // V0.64：車輛（shared/map.js 的 stepCar）
      moveMult: s.speed / BASE_STATS.speed,
      drainMult: s.staminaDrain / BASE_STATS.staminaDrain * (c.triage ? 1 - c.triage.stamina : 1),      // V0.71：傷害控制——體力消耗減少
      regenMult: s.staminaRegen / BASE_STATS.staminaRegen
    };
  }

  /*
   * 被動的狀態（伺服器與瀏覽器共用，所以兩邊算出來的生命上限、移動速度一定一樣）。
   * 狀態是一個整數：第 0~3 位 = 第幾項增益生效中，第 4~7 位 = 第幾項減益生效中。
   *   passiveMask(P, 層數, 減益有幾項)  → 狀態
   *   passiveMods(P, 狀態)              → 這個狀態下所有效果加總
   *       { armorMult, noArmor, hpMult, hpAdd, moveMult, damageAdd, meleeRange, attackSpeed, regen, drain }
   *   passiveMaxHp(P, 狀態, 原本的生命上限) → 這個狀態下的生命上限（最少 1）
   */
  // keep（V0.8.1）：到過一次就保留到死亡的那幾項增益（位元，伺服器記在 p.bf.keep），層數不夠也照樣生效
  function passiveMask(P, layers, stage, keep) {
    var m = 0, i;
    if (!P) return 0;
    for (i = 0; i < P.buffs.length; i++) if (layers >= P.buffs[i].at || (keep && (keep & (1 << i)))) m |= (1 << i);
    for (i = 0; i < P.debuffs.length && i < stage; i++) m |= (1 << (TIER_MAX + i));
    return m;
  }
  // 層數到了的增益裡，有幾項是 keep（保留到死亡）的（位元；伺服器用它把 p.bf.keep 記起來）
  function passiveKeep(P, layers) {
    var m = 0;
    if (!P) return 0;
    for (var i = 0; i < P.buffs.length; i++) if (P.buffs[i].keep && layers >= P.buffs[i].at) m |= (1 << i);
    return m;
  }
  var NO_MODS = { armorMult: 1, noArmor: false, hpMult: 1, hpAdd: 0, moveMult: 1, damageAdd: 0, meleeRange: 0, attackSpeed: 1, regen: 0, drain: 0, leech: 0, guard: 0, guardGain: 0, absorbMult: 1 };
  function passiveMods(P, mask) {
    if (!P || !mask) return NO_MODS;
    var o = { armorMult: 1, noArmor: false, hpMult: 1, hpAdd: 0, moveMult: 1, damageAdd: 0, meleeRange: 0, attackSpeed: 1, regen: 0, drain: 0, leech: 0, guard: 0, guardGain: 0, absorbMult: 1 }, i, t;
    for (i = 0; i < TIER_MAX * 2; i++) {
      if (!(mask & (1 << i))) continue;
      t = i < TIER_MAX ? P.buffs[i] : P.debuffs[i - TIER_MAX];
      if (!t) continue;
      o.armorMult *= t.armorMult; o.hpMult *= t.hpMult; o.attackSpeed *= t.attackSpeed; o.absorbMult *= t.absorbMult;
      o.hpAdd += t.hpAdd; o.moveMult += t.moveAdd; o.damageAdd += t.damageAdd; o.meleeRange += t.meleeRange; o.regen += t.regen; o.drain += t.drain; o.leech += t.leech;
      o.guard += t.guard; o.guardGain += t.guardGain;
      if (t.noArmor) o.noArmor = true;
    }
    o.moveMult = Math.max(0.1, o.moveMult); o.attackSpeed = Math.max(0.1, o.attackSpeed);
    return o;
  }
  // 這一把武器現在能不能用（V0.8.1：要某一項增益生效才能用的武器；mask = 被動的狀態）
  function weaponUnlocked(c, wid, mask) {
    if (!c || !c.locks || !c.locks.hasOwnProperty(wid)) return true;
    return !!((mask || 0) & (1 << c.locks[wid]));
  }
  // 終結技現在能不能用（要某一項增益生效的話看狀態；沒有終結技回 false）
  function ultUnlocked(c, mask) {
    if (!c || !c.ult) return false;
    return c.ult.tier < 0 || !!((mask || 0) & (1 << c.ult.tier));
  }
  function passiveMaxHp(P, mask, baseHp) {
    if (!P || !mask) return baseHp;
    var m = passiveMods(P, mask);
    return Math.max(1, Math.round(baseHp * m.hpMult) + m.hpAdd);
  }

  /*
   * 被動「無止境的飢餓」（hunger，V0.7.2；伺服器與瀏覽器共用）：
   *   hungerLevel(H, 吃掉幾人)  → 第幾級（0 = 還沒升級）
   *   hungerNext(H, 吃掉幾人)   → 下一級的門檻（已經滿級 = 0）
   *   hungerMods(H, 等級)       → 到這一級為止累加的效果
   *       { level, hpAdd, heal(0 = 照食人巫術原本的), size, range, damageAdd, moveAdd, regen, hurlDamage, hurlRange,
   *         moveMult, rangeMult, sizeMult, attackSpeedMult, takenMult, hurlDamageMult, hurlRangeMult（上面幾個換算成倍率），其他欄位見檔案開頭的 hunger }
   */
  function hungerSum(H, lv) {
    var o = { level: lv, hpAdd: 0, heal: 0, size: 0, range: 0, damageAdd: 0, moveAdd: 0, attackSpeed: 0, regen: 0, calmRegen: 0, taken: 0, hurlDamage: 0, hurlRange: 0, hurlBlastDamage: 0, hurlBlastRange: 0, hurlZoom: 0, hurlFinal: 0, hurlRadius: 0, hurlRuin: 0, rushAdd: 0 };
    for (var i = 0; i < lv && i < H.tiers.length; i++) {
      var t = H.tiers[i];
      o.hpAdd += t.hpAdd; if (t.heal > o.heal) o.heal = t.heal;
      o.size += t.size; o.range += t.range; o.damageAdd += t.damageAdd; o.moveAdd += t.moveAdd; o.rushAdd += Math.max(0, t.moveAdd); o.regen += t.regen;
      o.hurlDamage += t.hurlDamage; o.hurlRange += t.hurlRange; o.hurlBlastDamage += t.hurlBlastDamage; o.hurlBlastRange += t.hurlBlastRange;
      o.attackSpeed += t.attackSpeed; o.calmRegen += t.calmRegen; o.taken += t.taken; if (t.hurlZoom > o.hurlZoom) o.hurlZoom = t.hurlZoom;
      if (t.hurlFinal > 0) o.hurlFinal = t.hurlFinal; if (t.hurlRadius > 0) o.hurlRadius = t.hurlRadius; if (t.hurlRuin > 0) o.hurlRuin = 1;      // V0.61：後面的級蓋掉前面的
    }
    for (var f in o) if (o.hasOwnProperty(f)) o[f] = Math.round(o[f] * 1e6) / 1e6;      // 0.1 + 0.2 這種小數加起來去掉尾巴
    o.moveMult = Math.max(0.1, 1 + o.moveAdd); o.rushMult = 1 + o.rushAdd;      // rushMult（V0.61）：超速進擊中用的，只算加速、不算飢餓自己的減速
    o.rangeMult = 1 + o.range; o.sizeMult = 1 + o.size;
    o.hurlDamageMult = 1 + o.hurlDamage; o.hurlRangeMult = 1 + o.hurlRange;
    o.attackSpeedMult = Math.max(0.1, 1 + o.attackSpeed); o.takenMult = Math.max(0.1, 1 - o.taken);
    return o;
  }
  /*
   * 'hurl' 這一招（毀滅之戟）在這一級實際的數字：伺服器判定、蓄力時的通道、觸控的落點、電腦對手都問這裡。
   * 每次攻擊的 +傷害（damageAdd）不在裡面——那是打中的時候 server/room.js 的 damage() 加的。
   */
  function hurlStats(k, m) {
    m = m || NO_HUNGER;
    var add = m.damageAdd || 0, rad = m.hurlRadius;                // V0.61：rad = 落地範圍直接指定；final = 直接命中的最終傷害（不再加 damageAdd）；ruin = 黑紅色的特效
    return {
      hit: m.hurlFinal || Math.round(k.damage * m.hurlDamageMult) + add, final: m.hurlFinal, ruin: m.hurlRuin,      // hit = 每人實際吃到多少
      range: k.range * m.hurlRangeMult, damage: m.hurlFinal || Math.round(k.damage * m.hurlDamageMult), returnDamage: Math.round(k.returnDamage * m.hurlDamageMult),
      blastDamage: Math.round(k.blastDamage * m.hurlDamageMult) + m.hurlBlastDamage, blastRadius: rad || k.blastRadius * (1 + m.hurlBlastRange), frostRadius: rad || k.frostRadius * (1 + m.hurlBlastRange)
    };
  }
  var NO_HUNGER = hungerSum({ tiers: [] }, 0);
  function hungerLevel(H, eaten) {
    var lv = 0;
    if (!H) return 0;
    for (var i = 0; i < H.tiers.length; i++) if (eaten >= H.tiers[i].at) lv = i + 1;
    return lv;
  }
  function hungerNext(H, eaten) {
    if (!H) return 0;
    for (var i = 0; i < H.tiers.length; i++) if (eaten < H.tiers[i].at) return H.tiers[i].at;
    return 0;
  }
  function hungerMods(H, lv) { return H && H.mods ? H.mods[Math.max(0, Math.min(H.tiers.length, lv | 0))] : NO_HUNGER; }
  // 快照那一列的角色狀態（第 9 欄）→ 第幾級（有「血之歡喜」的角色那一欄是增益、減益的位元，不是等級）
  /*
   * V0.9.5（品牌經理這一類）：
   *   evolveOf(c, 技能, domain 幾層)   這一格現在是原本那一招還是強化版
   *   domainMods(D, 幾層)              這幾層加起來的倍率 { damage, attackSpeed, move, hp, range }（1 = 沒有）
   *   pursuits(O, 幾層)                被動 oath 現在每一次攻擊追擊幾次
   *   brandBits(被釘住, domain 幾層, 追擊幾次) → 快照的角色狀態裡的那幾個位元；nailedOfBits / domainOfBits / oathOfBits 反過來讀
   */
  function evolveOf(c, k, stacks) { return k && k.evolve && c && c.domain && (stacks || 0) >= k.evolveAt ? k.evolve : (k || null); }
  var NO_DOMAIN = { damage: 1, attackSpeed: 1, move: 1, hp: 1, range: 1 };
  function domainMods(D, n) {
    if (!D || !(n > 0)) return NO_DOMAIN;
    n = Math.min(D.max, n);
    return { damage: 1 + D.damage * n, attackSpeed: 1 + D.attackSpeed * n, move: 1 + D.move * n, hp: 1 + D.hp * n, range: 1 + D.range * n };
  }
  function pursuits(O, stacks) { return O ? Math.min(OATH_MAX, Math.floor(Math.max(0, Math.min(O.max, stacks || 0)) / O.per)) : 0; }
  function brandBits(nailed, domain, chase) {
    return (nailed ? NAIL_BIT : 0) | (Math.max(0, Math.min(DOMAIN_MAX, domain || 0)) << DOMAIN_SHIFT) | (Math.max(0, Math.min(OATH_MAX, chase || 0)) << OATH_SHIFT);
  }
  function nailedOfBits(bits) { return !!((bits || 0) & NAIL_BIT); }
  function domainOfBits(c, bits) { return c && c.domain ? ((bits || 0) >> DOMAIN_SHIFT) & DOMAIN_MAX : 0; }
  function oathOfBits(c, bits) { return c && c.oath ? ((bits || 0) >> OATH_SHIFT) & OATH_MAX : 0; }
  function hungerOfBits(c, bits) { return c && c.hunger && !c.passive ? (bits >> HUNGER_SHIFT) & HUNGER_MAX : 0; }
  /*
   * V0.10.1（品牌經理追加的）：
   *   relicTier(R, 幾層)            被動 relic 現在第幾階（0 = 還沒升階）；relicMods(R, 第幾階) 到那一階為止累加的效果
   *   brandBits2(被標記, 誓約中, relic 第幾階) → 快照的角色狀態裡多的那幾個位元；markOfBits / vowOfBits / relicOfBits 反過來讀
   *   evolving(c)                   這個角色有強化版的那幾招（原本那一招；固定的和技能組裡的都找）
   */
  function relicTier(R, stacks) { return R ? Math.max(0, Math.min(R.tiers.length, Math.floor((stacks || 0) / R.step))) : 0; }
  function relicMods(R, tier) { return R ? R.mods[Math.max(0, Math.min(R.tiers.length, tier | 0))] : RELIC_TIER; }
  function brandBits2(marked, vow, tier) { return (marked ? MARK_BIT : 0) | (vow ? VOW_BIT : 0) | (Math.max(0, Math.min(RELIC_MAX, tier || 0)) << RELIC_SHIFT); }
  function markOfBits(bits) { return !!((bits || 0) & MARK_BIT); }
  function vowOfBits(bits) { return !!((bits || 0) & VOW_BIT); }
  function relicOfBits(c, bits) { return c && c.relic ? ((bits || 0) >> RELIC_SHIFT) & RELIC_MAX : 0; }
  function evolving(c) { var out = [], a = allOf(c); for (var i = 0; i < a.length; i++) if (a[i] && a[i].evolve) out.push(a[i]); return out; }
  /*
   * V0.11（杜拉罕這一類）：
   *   riderBits(騎在馬上, 被破防) → 快照的角色狀態裡的那兩個位元；mountedOfBits / brokenOfBits 反過來讀（被破防的可以是任何角色）
   *   anchored(c, hunger 第幾級)  這個角色成長到這一級是不是「不動的目標」（強制擊飛撞不動；Boss 另外看，不在這裡）
   */
  function riderBits(mounted, broken) { return (mounted ? MOUNT_BIT : 0) | (broken ? BREAK_BIT : 0); }
  function mountedOfBits(bits) { return !!((bits || 0) & MOUNT_BIT); }
  function brokenOfBits(bits) { return !!((bits || 0) & BREAK_BIT); }
  function anchored(c, lv) { return !!(c && c.resist && c.resist.anchor) || !!(c && c.hunger && c.hunger.anchor > 0 && (lv || 0) >= c.hunger.anchor); }
  /*
   * V0.12（魅魔這一類；伺服器與瀏覽器共用）：
   *   cravingStage(C, 用主動技能擊殺幾人)  現在第幾階（出生就是第 1 階；每 per 人升一階）
   *   cravingNext(C, 擊殺幾人)             離下一階還差幾人（已經最高階 = 0）
   *   cravingMods(C, 第幾階)               到那一階為止累加的效果 { stage, hpAdd, attackSpeed, moveMult, cooldown, range, damage, abject, form }
   *   stageWeaponOpen(c, 武器 id, 第幾階)  這把武器現在能不能用；setOpen(c, 第幾階) 第二套技能組能不能換過去
   *   nobleOn(c, 第幾階)                   被動 noble 的狀態生效了沒；skillRangeMult(c, 第幾階) 技能範圍的倍率
   *   lureBits(o) / lureOf(bits)           快照 sx 清單裡的狀態位元 ↔ { charm, abject, bow, envied, desire, stage, noble, envy, haze, hexfire（V0.16）}
   */
  var NO_CRAVING = { stage: 0, hpAdd: 0, attackSpeed: 1, moveAdd: 0, moveMult: 1, cooldown: 1, range: 1, damage: 1, abject: 1, form: false };
  function cravingStage(C, kills) { return C ? Math.max(1, Math.min(C.tiers.length, 1 + Math.floor(Math.max(0, kills || 0) / C.per))) : 0; }
  function cravingNext(C, kills) {
    if (!C) return 0;
    var st = cravingStage(C, kills);
    return st >= C.tiers.length ? 0 : C.per * st - Math.max(0, kills || 0);
  }
  function cravingMods(C, stage) { return C ? C.mods[Math.max(0, Math.min(C.tiers.length, stage | 0))] : NO_CRAVING; }
  function stageWeaponOpen(c, wid, stage) { return !c || !c.stageLocks || !c.stageLocks.hasOwnProperty(wid) || (stage | 0) >= c.stageLocks[wid]; }
  // tears：現在幾層淚水（有 sets.lockTears 的角色才看，V0.53）
  function setOpen(c, stage, tears) { return !!c && !!c.sets && (!c.sets.lockStage || (stage | 0) >= c.sets.lockStage) && (!c.sets.lockTears || (tears | 0) >= c.sets.lockTears); }
  function nobleOn(c, stage) { return !!c && !!c.noble && (stage | 0) >= c.noble.at; }
  function skillRangeMult(c, stage) { return nobleOn(c, stage) ? c.noble.skillRange : 1; }
  function lureBits(o) {
    return (o.charm ? LURE.CHARM : 0) | (o.abject ? LURE.ABJECT : 0) | (o.bow ? LURE.BOW : 0) | (o.envied ? LURE.ENVIED : 0) |
      (Math.max(0, Math.min(LURE.DESIRE_MASK, o.desire | 0)) << LURE.DESIRE_SHIFT) | (Math.max(0, Math.min(LURE.STAGE_MASK, o.stage | 0)) << LURE.STAGE_SHIFT) |
      (o.noble ? LURE.NOBLE : 0) | (o.envy ? LURE.ENVY : 0) | (o.haze ? LURE.HAZE : 0) | (o.hexfire ? LURE.HEXFIRE : 0) |
      (o.panic ? LURE.PANIC : 0) | (o.ember ? LURE.EMBER : 0) | (o.tangle ? LURE.TANGLE : 0) | (o.sled ? LURE.SLED : 0) | (o.toy ? LURE.TOY : 0) | (o.empty ? LURE.EMPTY : 0) |      // V0.21
      (o.bound ? LURE.BOUND : 0) | (o.kneel ? LURE.KNEEL : 0) | (o.scorch ? LURE.SCORCH : 0) | (o.torii ? LURE.TORII : 0) |      // V0.27
      (o.huh ? LURE.HUH : 0) |      // V0.32
      (o.scar ? LURE.SCAR : 0) | (o.unbind ? LURE.UNBIND : 0) | (o.vex ? LURE.VEX : 0) |      // V0.43
      (o.champ ? LURE.CHAMP : 0) |      // V0.45
      (o.topple ? LURE.TOPPLE : 0) | (o.flee ? LURE.FLEE : 0);      // V0.17：被撲倒、被嚇得逃跑（任何角色）
  }
  function lureOf(bits) {
    bits = bits || 0;
    return {
      charm: !!(bits & LURE.CHARM), abject: !!(bits & LURE.ABJECT), bow: !!(bits & LURE.BOW), envied: !!(bits & LURE.ENVIED),
      desire: (bits >> LURE.DESIRE_SHIFT) & LURE.DESIRE_MASK, stage: (bits >> LURE.STAGE_SHIFT) & LURE.STAGE_MASK,
      noble: !!(bits & LURE.NOBLE), envy: !!(bits & LURE.ENVY), haze: !!(bits & LURE.HAZE), hexfire: !!(bits & LURE.HEXFIRE),
      topple: !!(bits & LURE.TOPPLE), flee: !!(bits & LURE.FLEE),
      panic: !!(bits & LURE.PANIC), ember: !!(bits & LURE.EMBER), tangle: !!(bits & LURE.TANGLE), sled: !!(bits & LURE.SLED), toy: !!(bits & LURE.TOY), empty: !!(bits & LURE.EMPTY),
      bound: !!(bits & LURE.BOUND), kneel: !!(bits & LURE.KNEEL), scorch: !!(bits & LURE.SCORCH), torii: !!(bits & LURE.TORII),
      huh: !!(bits & LURE.HUH), scar: !!(bits & LURE.SCAR), unbind: !!(bits & LURE.UNBIND), vex: !!(bits & LURE.VEX), champ: !!(bits & LURE.CHAMP)
    };
  }

  /*
   * V0.17（皮行者這一類）：剝下來的皮要留住哪些「看得出來的樣子」。
   *   skinBits(c, bits)   死掉那一刻的角色狀態 → 只留成長、層數、第幾套技能組這種長期的（正在做的事、別人加的減益都不留）
   *   skinLure(bits)      同一件事，快照 sx 清單的位元：只留魅魔的階段
   */
  function skinBits(c, bits) {
    bits = bits || 0;
    if (c && c.passive) return bits & 15;                                  // 血之歡喜：只留增益
    return bits & ((HUNGER_MAX << HUNGER_SHIFT) | (1 << SET_SHIFT) | (c && c.shade ? SHADE_BIT : 0) | (c && c.harvest ? HARVEST_MASK << HARVEST_SHIFT : 0) | (c && c.war ? WAR_MASK << WAR_SHIFT : 0) | (c && c.tears ? TEAR_MASK << TEAR_SHIFT : 0) |
      (c && c.domain ? DOMAIN_MAX << DOMAIN_SHIFT : 0) | (c && c.oath ? OATH_MAX << OATH_SHIFT : 0) | (c && c.relic ? RELIC_MAX << RELIC_SHIFT : 0));
  }
  // V0.54（歌劇院的半邊面具）：敵人戴著面具的時候，角色狀態那一欄還看得到哪些——武器擲出去了、正在進食、第幾套技能組、陰影在不在、騎著馬；層數、增益、減益都不留
  function plainBits(c, bits) {
    return (bits || 0) & (MOUNT_BIT | (c && c.passive ? 0 : 2 | 4 | (c && c.sets ? 1 << SET_SHIFT : 0) | (c && c.shade ? SHADE_BIT : 0)));
  }
  function skinLure(bits) { return (bits || 0) & ((LURE.STAGE_MASK << LURE.STAGE_SHIFT) | LURE.NOBLE | LURE.SCAR); }

  return {
    skinBits: skinBits, skinLure: skinLure,      // V0.17
    boons: BOONS, truths: TRUTHS,                        // V0.53
    tearsOfBits: tearsOfBits, tearBits: tearBits, tearMods: tearMods,      // V0.51
    warOfBits: warOfBits, warBits: warBits, heftOf: heftOf,      // V0.50
    gifts: GIFTS, giftNote: giftNote,            // V0.21
    list: list, byId: byId, defaultId: DEFAULT_ID, baseId: 'default', base: BASE_STATS, baseLook: BASE_LOOK,
    kinds: KINDS, kindNames: KIND_NAMES, tierMax: TIER_MAX, slotKeys: SLOT_KEYS, weaponMax: WEAPON_MAX,
    has: has, get: get, at: at, mods: mods,
    skillAt: skillAt, skillOfKind: skillOfKind, holdSkill: holdSkill, windSkill: windSkill, activeSkills: activeSkills,
    isWind: isWind, windKinds: WIND_KINDS, overflowOfBits: overflowOfBits, undyingOfBits: undyingOfBits, furyOfBits: furyOfBits, harvestOfBits: harvestOfBits, monarchBits: monarchBits, pinBit: PIN_BIT, pinOfBits: pinOfBits,
    skillsFor: skillsFor, skillByUid: skillByUid, hasWeaponSkills: hasWeaponSkills,
    auxKey: AUX_KEY, setKey: SET_KEY, setShift: SET_SHIFT, shadeBit: SHADE_BIT, setOfBits: setOfBits, shadeOfBits: shadeOfBits,
    passiveMask: passiveMask, passiveMods: passiveMods, passiveMaxHp: passiveMaxHp, passiveKeep: passiveKeep,
    ultKey: ULT_KEY, ultKinds: ULT_KINDS, weaponUnlocked: weaponUnlocked, ultUnlocked: ultUnlocked,
    hungerLevel: hungerLevel, hungerNext: hungerNext, hungerMods: hungerMods, hurlStats: hurlStats, hungerOfBits: hungerOfBits, hungerMax: HUNGER_MAX, hungerShift: HUNGER_SHIFT,
    // V0.9.5（品牌經理這一類）
    evolveOf: evolveOf, domainMods: domainMods, pursuits: pursuits, brandBits: brandBits, nailedOfBits: nailedOfBits, domainOfBits: domainOfBits, oathOfBits: oathOfBits, nailBit: NAIL_BIT,
    relicTier: relicTier, relicMods: relicMods, brandBits2: brandBits2, markOfBits: markOfBits, vowOfBits: vowOfBits, relicOfBits: relicOfBits, evolving: evolving,      // V0.10.1
    mountKey: SET_KEY, riderBits: riderBits, mountedOfBits: mountedOfBits, brokenOfBits: brokenOfBits, anchored: anchored,      // V0.11
    // V0.12（魅魔這一類）
    fateNames: FATE_NAMES, fateNote: fateNote,
    fate: FATE,                                          // V0.33
    plainBits: plainBits,      // V0.54
    lure: LURE, lureBits: lureBits, lureOf: lureOf, cravingStage: cravingStage, cravingNext: cravingNext, cravingMods: cravingMods,
    stageWeaponOpen: stageWeaponOpen, setOpen: setOpen, nobleOn: nobleOn, skillRangeMult: skillRangeMult,
    // V0.68：這個角色在這個模式（shared/modes.js 的一筆）能不能選。能 = ''，不能 = 為什麼
    unfit: function (c, M) { return c && c.needMates && M && !M.coop && !M.teams ? '需要隊友' : ''; },
    enableTest: enableTest, allowed: allowed, visible: visible, get testEnabled() { return testOn; },
    // 執行時再加一個角色（測試用；正式的角色請直接寫在上面的清單）
    define: add
  };
});
