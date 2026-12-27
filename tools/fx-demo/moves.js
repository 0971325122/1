/*
 * 展示頁的招式表：c 角色、w 第幾把武器、steps 什麼時候按什麼（秒），at 三個靶的位置（相對於自己）、pre 開場前的測試指令、go 開演那一刻的測試指令、len 播多久
 * fire = 左鍵、alt = 右鍵、key = 鍵盤、foe: [第幾個靶, 按鍵位元]（32 = 攻擊）
 */
(function () {
  var Q = 'KeyQ', E = 'KeyE', C = 'KeyC', X = 'KeyX', R = 'KeyR', V = 'KeyV', SP = 'Space', D = 'KeyD';
  function hold(a, b) { return [{ t: a, fire: true }, { t: b, fire: false }]; }
  function tap(k, t) { return { t: t === undefined ? 0.3 : t, key: k }; }
  var near = [[20, 0], [150, 70], [160, -70]], mid = [[70, 0], [84, 26], [84, -26]], line = [[60, 0], [100, 4], [140, -4]], ring = [[30, 4], [-24, 26], [6, -38]];
  var full = { cmd: 'blood', n: 60 }, over = { cmd: 'blood', n: 95 }, far = [[150, 0], [150, 70], [160, -70]], set2 = { cmd: 'set', i: 1 }, st2 = { cmd: 'lure', kills: 2 }, free = { cmd: 'pact', free: 1 };
  window.FX_MOVES = [
    { g: '吸血鬼', c: 'vampire', list: [
      { id: 'v-claw', n: '利爪連段', w: 0, at: near, steps: hold(0.3, 1.6), len: 3 },
      { id: 'v-miss', n: '利爪揮空', w: 0, at: [[150, 0], [150, 70], [160, -70]], steps: hold(0.3, 1.6), len: 3 },
      { id: 'v-scarlet', n: 'Q 猩紅之爪', w: 0, at: near, steps: [tap(Q)].concat(hold(0.7, 2.2)), len: 4 },
      { id: 'v-trans', n: 'E 體液循環', w: 0, at: near, pre: [full], go: [{ cmd: 'hp', hp: 40 }], steps: [tap(E)], len: 3 },
      { id: 'v-feast', n: '夜宴血流', w: 1, at: line, steps: hold(0.3, 1.8), aim: [100, 0], len: 3 },
      { id: 'v-frenzy', n: 'Q 飢餓狂暴（夜宴）', w: 1, at: line, steps: [tap(Q)].concat(hold(0.7, 2.6)), aim: [100, 0], len: 4 },
      { id: 'v-diffuse', n: 'E 血液擴散（夜宴）', w: 1, at: mid, steps: [tap(E)], aim: [80, 0], len: 7 },
      { id: 'v-night', n: 'C 永恆血夜', w: 0, at: ring, pre: [{ cmd: 'blood', n: 85 }], steps: [tap(C)], len: 9.5 },
      { id: 'v-over', n: '杯中滿溢（90 層）', w: 0, at: near, go: [over], steps: [], len: 4 },
      { id: 'v-lance', n: '硬血長矛', w: 2, at: near, pre: [over], steps: hold(0.3, 2.3), len: 4 },
      { id: 'v-open', n: 'R 開幕', w: 0, at: [[60, 0], [150, 70], [160, -70]], pre: [over], steps: [tap(R)], aim: [60, 0], len: 7 },
      { id: 'v-fly', n: '空白鍵 紅翼蝠王', w: 0, at: [[60, 40], [150, 70], [160, -70]], pre: [full], steps: [tap(SP)], aim: [80, 0], len: 3 } ] },
    { g: '溫迪戈', c: 'wendigo', list: [
      { id: 'w-hal', n: '長戟連段', at: [[40, 0], [36, 26], [160, -70]], steps: hold(0.3, 2.6), len: 4 },
      { id: 'w-guard', n: '舉盾擋下攻擊', at: [[28, 0], [150, 70], [160, -70]], foes: ['dullahan'], steps: [{ t: 0.1, alt: true }, { t: 0.5, foe: [0, 32] }, { t: 2.2, foe: [0, 0] }, { t: 2.6, alt: false }], len: 3.4 },
      { id: 'w-hurl', n: 'Q 毀滅之戟', at: [[70, 0], [120, 6], [180, 20]], steps: [tap(Q)], aim: [170, 0], len: 9 },
      { id: 'w-gnaw', n: 'E 食人巫術', at: [[18, 0], [150, 70], [160, -70]], pre: [{ cmd: 'hunger', n: 14, full: true }], steps: [tap(E)], len: 4 },
      { id: 'w-rush', n: 'C 超速進擊＋盾擊', at: [[40, 0], [90, 6], [160, -70]], steps: [tap(C), { t: 0.6, key: D, hold: 1.2 }].concat(hold(0.7, 2.6)), len: 8.5 },
      { id: 'w-eat', n: '進食＋升級', at: near, foes: ['miko'], mortal: 1, pre: [{ cmd: 'hunger', n: 2 }], go: [{ who: 0, cmd: 'hp', hp: 10 }], steps: hold(0.3, 0.7), len: 5 } ] },
    { g: '杜拉罕', c: 'dullahan', list: [
      { id: 'd-sword', n: '荊棘大劍連段', at: [[26, 0], [24, 22], [160, -70]], steps: hold(0.3, 2.2), len: 7 },
      { id: 'd-behead', n: 'E 斬首', at: [[28, 0], [28, 22], [160, -70]], steps: [tap(E)], len: 9 },
      { id: 'd-hunt', n: 'Q 狂野狩獵', at: line, steps: [tap(Q)], aim: [120, 0], me: [-40, 0], len: 6 },
      { id: 'd-ride', n: 'X 奔馳吧（上馬、撞人、下馬）', at: [[80, 0], [150, 70], [160, -70]], steps: [tap(X), { t: 0.6, key: D, hold: 1.1 }, tap(X, 2.2)], me: [-40, 0], len: 7 } ] },
    { g: '被打中（自己）', c: 'vampire', list: [
      { id: 'h-v', n: '吸血鬼挨長戟', at: [[40, 0], [150, 70], [160, -70]], foes: ['wendigo'], steps: [{ t: 0.3, foe: [0, 32] }, { t: 2.6, foe: [0, 0] }], len: 3.6 },
      { id: 'h-w', n: '溫迪戈挨大劍', c: 'wendigo', at: [[28, 0], [150, 70], [160, -70]], foes: ['dullahan'], aim: [0, 40], steps: [{ t: 0.3, foe: [0, 32] }, { t: 2.2, foe: [0, 0] }], len: 3.4 },
      { id: 'h-d', n: '杜拉罕挨利爪', c: 'dullahan', at: [[18, 0], [150, 70], [160, -70]], foes: ['vampire'], steps: [{ t: 0.3, foe: [0, 32] }, { t: 1.6, foe: [0, 0] }], len: 3 } ] },
    { g: '巫妖', c: 'lich', list: [
      { id: 'l-a', n: '卷軸的咒言', at: mid, aim: [80, 0], steps: hold(0.3, 2.4), len: 4 },
      { id: 'l-fire', n: 'Q 燎原烈火', at: mid, aim: [80, 0], steps: [tap(Q)], len: 8 },
      { id: 'l-whis', n: 'E 古老的窸窣', at: ring, steps: [tap(E)], len: 5 },
      { id: 'l-arms', n: 'C 安息之臂', at: mid, aim: [80, 0], steps: [tap(C)], len: 9 },
      { id: 'l-swap', n: 'X 換技能組', at: far, steps: [tap(X)], len: 2.6 },
      { id: 'l-vort', n: 'Q 扭曲之火（第二套）', at: mid, aim: [80, 0], pre: [set2], steps: [tap(Q)], len: 8 },
      { id: 'l-dread', n: 'E 響徹雲霄的恐懼（第二套）', at: ring, pre: [set2], steps: [tap(E)], len: 5 },
      { id: 'l-link', n: 'C 融合之線（第二套）', at: mid, aim: [80, 0], pre: [set2], steps: [tap(C)], len: 9 },
      { id: 'l-boom', n: '引爆咒印（3 層）', at: ring, pre: [{ who: 0, cmd: 'mark', n: 3 }, set2], steps: [tap(E)], len: 5 },
      { id: 'l-blink', n: 'V 空間巫術', at: far, me: [-40, 0], aim: [70, 0], steps: [tap(V)], len: 4 } ] },
    { g: '魅魔', c: 'succubus', list: [
      { id: 's-a', n: '惡魔尾鞭連段', at: near, steps: hold(0.3, 2.2), len: 4 },
      { id: 's-kiss', n: 'Q 誘惑', at: mid, aim: [70, 0], steps: [tap(Q)], len: 5 },
      { id: 's-pit', n: 'E 魅惑的深淵', at: mid, aim: [80, 0], steps: [tap(E)], len: 8 },
      { id: 's-haze', n: 'C 粉紅慾望', at: ring, steps: [tap(C)], len: 11 },
      { id: 's-maw', n: '暴食的渴望（第 2 把）', at: mid, aim: [80, 0], pre: [st2], w: 1, steps: hold(0.3, 2.4), len: 4 },
      { id: 's-swap', n: 'X 換技能組', at: far, pre: [st2], steps: [tap(X)], len: 2.6 },
      { id: 's-pride', n: 'Q 傲慢的指引（第二套）', at: mid, aim: [70, 0], pre: [st2, set2], steps: [tap(Q)], len: 4 },
      { id: 's-wrath', n: 'E 暴怒的粉碎（第二套）', at: mid, aim: [74, 0], pre: [st2, set2], steps: [tap(E)], len: 9 },
      { id: 's-envy', n: 'C 嫉妒的奪取（第二套）', at: mid, aim: [70, 0], pre: [st2, set2], steps: [tap(C)], len: 5 } ] },
    { g: '魔彈射手', c: 'marksman', list: [
      { id: 'm-a', n: '魔彈（瞄準、法陣、射出）', at: mid, aim: [50, 0], steps: hold(0.3, 0.4).concat(hold(0.8, 1.2)), len: 5 },
      { id: 'm-q', n: 'Q 貫穿魔彈', at: mid, aim: [70, 0], pre: [free], steps: [tap(Q)], len: 5 },
      { id: 'm-e', n: 'E 傾洩魔彈', at: mid, aim: [84, 0], pre: [free], steps: [tap(E)], len: 9 },
      { id: 'm-c', n: 'C 第七發魔彈', at: line, aim: [100, 0], pre: [free], steps: [tap(C)], len: 7 },
      { id: 'm-back', n: '第七發反噬自己', at: mid, aim: [50, 0], mortal: 1, pre: [{ cmd: 'pact', n: 6 }], steps: hold(0.3, 0.4).concat(hold(0.8, 1.2)), len: 7 } ] },
    { g: '皮行者', c: 'skinwalker', list: [
      { id: 'k-a', n: '骨爪連段', at: near, steps: hold(0.3, 2.2), len: 4 },
      { id: 'k-e', n: 'E 四足奔行', at: [[90, 0], [150, 70], [160, -70]], me: [-30, 0], aim: [90, 0], steps: [tap(E)], len: 7 },
      { id: 'k-c', n: 'C 撕皮', at: ring, pre: [{ cmd: 'skin', c: 'lich' }], steps: [tap(C)], len: 7 },
      { id: 'k-x', n: 'X 穿上、出手露餡', at: near, pre: [{ cmd: 'skin', c: 'lich' }], steps: [tap(X)].concat(hold(1.6, 2.2)), len: 4 },
      { id: 'k-q', n: 'Q 學舌（沒有殘留）', at: far, aim: [70, 0], steps: [tap(Q)], len: 5 } ] },
    { g: '聖誕魔人', c: 'yulefiend', list: [
      { id: 'y-a', n: '樺樹枝連段', at: [[30, 0], [28, 22], [160, -70]], steps: hold(0.3, 2.4), len: 4 },
      { id: 'y-q', n: 'Q 煙囪', at: far, steps: [tap(Q)], len: 3 },
      { id: 'y-v', n: 'V 鑽煙囪', at: [[60, 24], [150, 70], [160, -70]], steps: [tap(Q, 0.2), { t: 0.6, key: 'KeyA', hold: 0.9 }, tap(V, 1.7), tap('Digit1', 2.1)], len: 7 },
      { id: 'y-e', n: 'E 驚喜禮物（盒子咬人）', at: [[10, 0], [150, 70], [160, -70]], steps: [tap(E)], len: 7 },
      { id: 'y-c', n: 'C 聖誕驚魂夜＋長爪', at: ring, steps: [tap(Q, 0.2), tap(C, 0.8)], len: 11 },
      { id: 'y-coal', n: 'X 拆到煤炭', at: far, pre: [{ cmd: 'yule', gifts: ['coal'] }], steps: [tap(X)], len: 5 },
      { id: 'y-prank', n: 'X 拆到整人玩具', at: ring, pre: [{ cmd: 'yule', gifts: ['prank'] }], steps: [tap(X)], len: 8 },
      { id: 'y-cocoa', n: 'X 拆到熱可可', at: far, pre: [{ cmd: 'yule', gifts: ['cocoa'] }], steps: [tap(X)], len: 4 } ] },
    { g: '巫女', c: 'miko', list: [
      { id: 'i-a', n: '御幣連段（和魂）', at: [[30, 0], [28, 22], [120, 0]], steps: hold(0.3, 2.2), len: 4 },
      { id: 'i-kagura', n: 'Q 神樂', at: far, steps: [tap(Q)], len: 5 },
      { id: 'i-ward', n: 'E 尊神之名', at: mid, aim: [80, 0], steps: [tap(E)], len: 7.5 },
      { id: 'i-harae', n: 'C 清淨事祓', at: ring, steps: [tap(C)], len: 5 },
      { id: 'i-swap', n: 'X 換到荒魂', at: far, steps: [tap(X)], len: 2.6 },
      { id: 'i-a2', n: '御幣連段（荒魂）', at: [[30, 0], [28, 22], [120, 0]], pre: [set2], steps: hold(0.3, 2.2), len: 4 },
      { id: 'i-fire', n: 'Q 森羅炎象（荒魂）', at: [[50, 0], [60, 34], [60, -34]], pre: [set2], steps: [tap(Q)], len: 7 },
      { id: 'i-muga', n: 'E 天殺殺無我（荒魂）', at: [[34, 0], [36, 20], [160, -70]], pre: [set2], steps: [tap(E)].concat(hold(0.6, 3)), len: 7 },
      { id: 'i-world', n: 'C 三千大世界（荒魂）', at: ring, pre: [set2], steps: [tap(C)], len: 12 } ] },
    { g: '福爾圖娜（V0.33 的新角色，左邊的舊版沒有她）', c: 'fortuna', list: [
      { id: 'f-a', n: '絲線', at: line, aim: [100, 0], steps: hold(0.3, 2.8), len: 5 },
      { id: 'f-cov', n: '右鍵 盟約', at: far, aim: [150, 0], pre: [{ cmd: 'fate', line: 1 }], steps: [{ t: 0.3, alt: true }, { t: 0.5, alt: false }], len: 18 },
      { id: 'f-q', n: 'Q 指引', at: far, aim: [150, 0], steps: [tap(Q)], len: 5 },
      { id: 'f-kill', n: '擊殺命運目標', at: far, aim: [150, 0], mortal: 1, go: [{ who: 0, cmd: 'hp', hp: 8 }], pre: [{ cmd: 'fate', boon: 1 }], steps: [tap(Q)].concat(hold(0.9, 1.2)), len: 5 },
      { id: 'f-e', n: 'E 道破', at: far, aim: [150, 0], steps: [tap(E)], len: 4 },
      { id: 'f-c', n: 'C 修正', at: far, aim: [150, 0], steps: [{ t: 0.3, alt: true }, { t: 0.5, alt: false }, tap(C, 1.6)], len: 7 } ] },
    { g: '魅影（V0.43 的新角色，左邊的舊版沒有他）', c: 'phantom', list: [
      { id: 'p-a', n: '變幻莫測', at: near, steps: hold(0.3, 5), len: 6.5 },
      { id: 'p-slide', n: '空白鍵 滑步（取消收尾）', at: near, pre: [{ cmd: 'phantom', next: 'phgreat' }], steps: hold(0.3, 1.6).concat([tap(SP, 0.7)]), len: 4 },
      { id: 'p-q', n: 'Q 斬斷思維', at: near, steps: [tap(Q)].concat(hold(0.7, 3)), len: 7 },
      { id: 'p-e', n: 'E 環繞', at: mid, aim: [70, 0], steps: [tap(E)], len: 7 },
      { id: 'p-c', n: 'C Furioso', at: mid, aim: [70, 0], pre: [{ cmd: 'phantom', got: 'all' }], steps: [tap(C)], len: 7 },
      { id: 'p-mask', n: '面具碎裂', at: [[26, 0], [150, 70], [160, -70]], foes: ['wendigo'], steps: [{ t: 0.3, foe: [0, 32] }, { t: 2, foe: [0, 0] }], len: 5 } ] },
    { g: '歌利亞（V0.45 的新角色，左邊的舊版沒有他）', c: 'goliath', list: [
      { id: 'g-a', n: '大劍', at: near, steps: hold(0.3, 5.5), len: 7 },
      { id: 'g-guard', n: '大劍砍在盾上', at: near, foes: ['wendigo'], steps: [{ t: 0.3, foe: [0, 64] }].concat(hold(0.5, 0.4)), len: 4 },
      { id: 'g-e', n: 'E 勇士歌利亞', at: near, steps: [tap(E)].concat(hold(0.7, 4)), len: 11 } ] },
    { g: '樂團指揮（V0.47 的新角色，左邊的舊版沒有他）', c: 'conductor', list: [
      { id: 'c-a', n: '指揮棒', at: mid, steps: hold(0.3, 4), len: 5.5 },
      { id: 'c-v', n: 'V 指揮台升起', at: mid, pre: [{ cmd: 'maestro', clear: 1 }], steps: [tap(V)], len: 8 },
      { id: 'c-q', n: 'Q 如歌的慢板', at: mid, pre: [{ cmd: 'maestro', up: 1 }], steps: [tap(Q)], len: 12 },
      { id: 'c-e', n: 'E 中板', at: mid, pre: [{ cmd: 'maestro', up: 1, nx: 2 }], steps: [tap(E)].concat(hold(0.7, 8)), len: 12 },
      { id: 'c-c', n: 'C 熱情的急板', at: mid, pre: [{ cmd: 'maestro', up: 1, nx: 3 }], steps: [tap(C)], len: 12 },
      { id: 'c-r', n: 'R 從頭再奏', at: mid, pre: [{ cmd: 'maestro', up: 1, nx: 4 }], steps: [tap(R)], len: 5 } ,
      { id: 'c-v2', n: 'V 返始詠嘆調', at: mid, pre: [{ cmd: 'maestro', up: 1, nx: 5 }], steps: [tap(V)], len: 12 } ] },
    { g: '女妖（V0.51 的新角色，左邊的舊版沒有她）', c: 'banshee', list: [
      { id: 'b-a', n: '咒言', at: mid, steps: hold(0.3, 5), len: 6.5 },
      { id: 'b-q', n: 'Q 予逝者以祝賀', at: mid, aim: [70, 0], steps: [tap(Q)], len: 4 },
      { id: 'b-e', n: 'E 予彌留者以哀悼', at: mid, aim: [70, 0], steps: [tap(E)], len: 4 },
      { id: 'b-c', n: 'C 輓歌', at: mid, steps: hold(0.3, 2.4).concat([tap(C, 3)]), len: 7 },
      { id: 'b-c2', n: 'C 無盡悲嘆（十層淚水）', at: mid, pre: [{ cmd: 'banshee', tears: 10 }], steps: [tap(C)], len: 8 } ] },
    { g: '狼之時刻（測試用）', c: 'wolf', list: [
      { id: 'o-a', n: '拳、拳、踢', at: near, steps: hold(0.3, 2.2), len: 4 },
      { id: 'o-q', n: 'Q 超速（連衝兩次）', at: [[70, 0], [150, 0], [160, -70]], me: [-30, 0], aim: [140, 0], steps: [tap(Q), tap(Q, 1.1)], len: 4 },
      { id: 'o-e', n: 'E 恐嚇', at: ring, steps: [tap(E)], len: 4 },
      { id: 'o-c', n: 'C 暗黑強襲', at: [[80, 0], [150, 70], [160, -70]], aim: [80, 0], steps: [tap(C)], len: 8 },
      { id: 'o-rally', n: '熱身完畢', at: [[18, 0], [150, 70], [160, -70]], foes: ['vampire'], mortal: 1, go: [{ cmd: 'hp', hp: 5 }], steps: [{ t: 0.3, foe: [0, 32] }, { t: 0.6, foe: [0, 0] }], len: 5 } ] },
    { g: '血宴君王（測試用、Boss）', c: 'sovereign', list: [
      { id: 'g-a', n: '君主之刃連段', at: [[34, 0], [30, 24], [160, -70]], steps: hold(0.3, 2.4), len: 4 },
      { id: 'g-spear', n: '凝血矛', at: line, aim: [100, 0], w: 1, steps: hold(0.3, 2.4), len: 4 },
      { id: 'g-fly', n: '空白鍵 夜翼君臨', at: [[100, 20], [150, 70], [160, -70]], me: [-40, 0], aim: [110, 0], steps: [tap(SP)], len: 5 },
      { id: 'g-feed', n: 'Q 御膳', at: [[50, 0], [150, 70], [160, -70]], aim: [50, 0], steps: [tap(Q)], len: 5 },
      { id: 'g-coc', n: 'E 繭中謁見', at: [[60, 0], [150, 70], [160, -70]], aim: [60, 0], steps: [tap(E)], len: 10 },
      { id: 'g-tor', n: 'C 傾杯成河', at: mid, aim: [100, 0], steps: [tap(C)], len: 13 },
      { id: 'g-lash', n: 'Q 苛政（第二套）', at: ring, pre: [set2], steps: [tap(Q)], len: 11 },
      { id: 'g-pike', n: 'E 環列儀仗（第二套）', at: ring, pre: [set2], steps: [tap(E)], len: 11 },
      { id: 'g-grand', n: 'C 暴政（第二套）', at: ring, pre: [set2], steps: [tap(C)], len: 13 },
      { id: 'g-und', n: '不墜王座', at: ring, go: [{ cmd: 'monarch', ud: true }], steps: [], len: 7 } ] },
    { g: '品牌經理（測試用、Boss）', c: 'brandmgr', list: [
      { id: 'b-a', n: '巨錘打中', at: near, steps: hold(0.3, 2.6), len: 5 },
      { id: 'b-miss', n: '巨錘砸地的衝擊波', at: [[90, 0], [150, 70], [160, -70]], steps: hold(0.3, 1.2), len: 6 },
      { id: 'b-relic', n: '第 3 階神錘', at: near, pre: [{ cmd: 'domain', n: 3 }], go: [{ cmd: 'relic', n: 30 }], steps: hold(0.8, 2.6), len: 5 },
      { id: 'b-q', n: 'Q 審判！', at: mid, aim: [80, 0], steps: [tap(Q)], len: 8 },
      { id: 'b-e', n: 'E 釘啊，伸長吧', at: [[80, 0], [150, 70], [160, -70]], aim: [80, 0], steps: [tap(E)], len: 8 },
      { id: 'b-c', n: 'C 衝鋒連錘', at: line, me: [-40, 0], aim: [120, 0], steps: [tap(C)], len: 7 },
      { id: 'b-c3', n: 'C 強化版（3 層）', at: line, me: [-40, 0], aim: [120, 0], pre: [{ cmd: 'domain', n: 3 }], steps: [tap(C)], len: 11 },
      { id: 'b-rev', n: 'Q 啟示（第二套）', at: ring, pre: [set2], steps: [tap(Q)], len: 6 },
      { id: 'b-vow', n: 'E 誓約（第二套）', at: near, pre: [{ cmd: 'oath', n: 40 }, set2], steps: [tap(E)], len: 10 },
      { id: 'b-field', n: 'C 保存神域的宣告（第二套）', at: ring, pre: [set2], steps: [tap(C)], len: 13 } ] },
    { g: '食腐者之王（測試用）', c: 'carrion', list: [
      { id: 'c-a', n: '法術', at: mid, aim: [80, 0], steps: hold(0.3, 2.4), len: 4 },
      { id: 'c-q', n: 'Q 莊嚴儀式', at: far, aim: [70, 0], steps: [tap(Q)], len: 17 },
      { id: 'c-e', n: 'E 枯朽腐敗', at: mid, aim: [80, 0], steps: [tap(E)], len: 12 },
      { id: 'c-c', n: 'C 即死年', at: mid, aim: [80, 0], steps: [tap(C)], len: 11 },
      { id: 'c-die', n: '倒下', at: [[18, 0], [150, 70], [160, -70]], foes: ['vampire'], mortal: 1, go: [{ cmd: 'hp', hp: 5 }], steps: [{ t: 0.3, foe: [0, 32] }, { t: 0.6, foe: [0, 0] }], len: 5 } ] },
    { g: '環繞世界之蛇（測試用）', c: 'serpent', list: [
      { id: 'e-kick', n: '踹', at: near, steps: hold(0.3, 1.6), len: 3 },
      { id: 'e-tail', n: '巨尾', at: [[110, 0], [140, 50], [160, -70]], me: [-50, 0], aim: [110, 0], w: 1, steps: hold(0.3, 0.5), len: 8 } ] },
    { g: '利刃（測試用）', c: 'blade', list: [
      { id: 'z-a', n: '長刀', at: near, steps: hold(0.3, 2), len: 4 },
      { id: 'z-q', n: 'Q 坍縮恐懼', at: mid, aim: [84, 0], steps: [{ t: 0.3, key: Q, hold: 0.6 }], len: 9 } ] },
    { g: '投擲物', c: 'vampire', list: [
      { id: 't-frag', n: '破片手榴彈', at: mid, aim: [80, 0], pre: [{ cmd: 'thr', id: 'frag' }], steps: [tap('KeyG')], len: 8 } ] }
  ];
})();
