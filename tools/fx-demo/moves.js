/*
 * 展示頁的招式表：c 角色、w 第幾把武器、steps 什麼時候按什麼（秒），at 三個靶的位置（相對於自己）、pre 開場前的測試指令、go 開演那一刻的測試指令、len 播多久
 * fire = 左鍵、alt = 右鍵、key = 鍵盤、foe: [第幾個靶, 按鍵位元]（32 = 攻擊）
 */
(function () {
  var Q = 'KeyQ', E = 'KeyE', C = 'KeyC', X = 'KeyX', R = 'KeyR', V = 'KeyV', SP = 'Space', D = 'KeyD';
  function hold(a, b) { return [{ t: a, fire: true }, { t: b, fire: false }]; }
  function tap(k, t) { return { t: t === undefined ? 0.3 : t, key: k }; }
  var near = [[20, 0], [150, 70], [160, -70]], mid = [[70, 0], [84, 26], [84, -26]], line = [[60, 0], [100, 4], [140, -4]], ring = [[30, 4], [-24, 26], [6, -38]];
  var full = { cmd: 'blood', n: 60 }, over = { cmd: 'blood', n: 95 };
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
    { g: '其他角色（這一批只有共用底層）', c: 'lich', list: [
      ['lich', '巫妖', 100], ['succubus', '魅魔', 24], ['skinwalker', '皮行者', 20], ['yulefiend', '聖誕魔人', 32], ['miko', '巫女', 32], ['marksman', '魔彈射手', 60]
    ].reduce(function (out, o) {
      var at = o[2] > 40 ? mid : [[o[2], 0], [o[2] + 4, 24], [150, -70]], aim = [o[2] > 40 ? 76 : o[2], 0];
      out.push({ id: o[0] + '-a', n: o[1] + '　普攻', c: o[0], at: at, aim: aim, steps: o[0] === 'marksman' ? hold(0.3, 0.4).concat(hold(0.8, 1.2)) : hold(0.3, 1.9), len: 5 });
      [[Q, 'Q'], [E, 'E'], [C, 'C']].forEach(function (k) { out.push({ id: o[0] + '-' + k[1].toLowerCase(), n: o[1] + '　' + k[1], c: o[0], at: at, aim: aim, pre: o[0] === 'marksman' ? [{ cmd: 'pact', free: 1 }] : [], steps: [tap(k[0])], len: 7 }); });
      return out;
    }, []) }
  ];
})();
