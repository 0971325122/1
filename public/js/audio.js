/*
 * PIXEL ARENA - 音效（全部用 Web Audio 即時合成，不需要任何音檔）
 * 距離越遠越小聲，左右聲道依相對位置偏移。
 *
 * V0.2：'shot' / 'swing' / 'melee' / 'reload' 的 arg 是武器索引，0–16 每把武器各有自己的聲音；
 *       新增 punch grab slam dash dashhit throw explode flashbang smoke crit combo item armor start end unlock gg。
 */
(function () {
  'use strict';
  var PA = window.PA;
  var ctx = null, master = null, comp = null, noiseBuf = null;
  var ear = { x: 0, y: 0 };
  var lastPlay = {};

  var veilF = null, veilG = null, harshG = null, harshC = null, veilOn = -1, CLEAR = 20000, HARSH_MAX = 0.3;      // HARSH_MAX：蜂鳴、耳鳴最大只到這裡，音量開到最大也一樣
  function harshVol() { return Math.min(HARSH_MAX, PA.Settings.data.volume * 0.5); }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
      master = ctx.createGain(); master.gain.value = PA.Settings.data.volume;
      mute = ctx.createGain(); mute.gain.value = silent ? 0 : 1;      // V0.13：hush()，劇本用來把聲音全部關掉、再打開
      // V0.53：veilF、veilG = 沉默和耳鳴的時候把其他聲音關小、變模糊；harshG → harshC 是蜂鳴和耳鳴自己的一條路（有上限，不經過 veil）
      veilF = ctx.createBiquadFilter(); veilF.type = 'lowpass'; veilF.frequency.value = CLEAR; veilG = ctx.createGain(); veilG.gain.value = 1;
      harshG = ctx.createGain(); harshG.gain.value = harshVol(); harshC = ctx.createDynamicsCompressor(); harshC.threshold.value = -30; harshC.ratio.value = 20; harshC.attack.value = 0.001; harshC.release.value = 0.1;
      master.connect(comp); comp.connect(veilF); veilF.connect(veilG); veilG.connect(mute); harshG.connect(harshC); harshC.connect(mute); mute.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }
  PA.Settings.on(function (k, v) { if (k === 'volume' && master) { master.gain.value = v; harshG.gain.value = harshVol(); } });

  // 依世界座標算音量與左右偏移；x 為 undefined 表示介面音（不衰減）
  // range（V0.17）：聽得到多遠，不給就是 520
  function out(x, y, vol, range) {
    var g = ctx.createGain(), pan = 0, k = 1;
    if (x !== undefined) {
      if (PA.CasinoSound && PA.CasinoSound.on) { var cz = PA.CasinoSound.hear(x, y, ear); x = cz.x; y = cz.y; vol *= cz.k; }      // V0.56（賭場）：包廂隔音、迴廊聽得到樓下
      var dx = x - ear.x, dy = y - ear.y, d = Math.sqrt(dx * dx + dy * dy);
      k = Math.max(0, 1 - d / (range || 520)); k = k * k;
      pan = Math.max(-1, Math.min(1, dx / 260));
    }
    g.gain.value = vol * k;
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); }
    else g.connect(master);
    return k > 0.004 ? g : null;
  }

  // 一段濾過的噪音：o = {dur, f0, f1, type, q, vol, attack}
  function noise(dst, o, at) {
    var t = ctx.currentTime + (at || 0);
    var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7;
    f.frequency.setValueAtTime(o.f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1 || o.f0), t + o.dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + (o.attack || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(dst);
    src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.02);
  }
  // 一個音：o = {dur, f0, f1, wave, vol, attack}
  function tone(dst, o, at) {
    var t = ctx.currentTime + (at || 0);
    var osc = ctx.createOscillator(); osc.type = o.wave || 'sine';
    osc.frequency.setValueAtTime(o.f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 || o.f0), t + o.dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + (o.attack || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(dst);
    osc.start(t); osc.stop(t + o.dur + 0.02);
  }

  // 古琴的一聲（V0.68）：基音和幾個泛音，越高的暗得越快；f 基音、at 幾秒後、dur 餘音多長
  function qin(d, f, at, dur, vol) { [[1, 1], [2, 0.55], [3, 0.3], [4.02, 0.16], [5.03, 0.08]].forEach(function (h) { tone(d, { dur: dur / (0.6 + h[0] * 0.4), f0: f * h[0] * 1.006, f1: f * h[0], wave: 'sine', vol: vol * h[1], attack: 0.002 }, at); }); noise(d, { dur: 0.025, f0: 2600, f1: 900, type: 'bandpass', q: 1.2, vol: vol * 0.5, attack: 0.001 }, at); }

  // ---------------------------------------------------------------- 每把武器自己的聲音（索引 = 武器索引 0..16）
  // 槍聲：5 手槍、6 步槍、7 狙擊、8 霰彈（以上同 V0.1）、14 衝鋒槍、15 輕機槍、16 左輪
  var SHOT = {
    5: function (d) { noise(d, { dur: 0.11, f0: 5200, f1: 900, vol: 0.8 }); tone(d, { dur: 0.09, f0: 420, f1: 110, wave: 'square', vol: 0.35 }); },                                   // 手槍：短促
    6: function (d) { noise(d, { dur: 0.08, f0: 6500, f1: 1400, vol: 0.7 }); tone(d, { dur: 0.06, f0: 300, f1: 90, wave: 'sawtooth', vol: 0.3 }); },                                  // 步槍：乾、連續
    7: function (d) { noise(d, { dur: 0.5, f0: 3800, f1: 180, vol: 1.0 }); tone(d, { dur: 0.3, f0: 180, f1: 38, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.7, f0: 900, f1: 200, vol: 0.25, attack: 0.08 }, 0.05); }, // 狙擊：重、有尾音
    8: function (d) { noise(d, { dur: 0.28, f0: 2600, f1: 240, vol: 1.0 }); tone(d, { dur: 0.2, f0: 150, f1: 45, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.06, f0: 1800, f1: 1200, type: 'bandpass', q: 3, vol: 0.4 }, 0.34); }, // 霰彈：轟一聲加上膛
    14: function (d) { noise(d, { dur: 0.05, f0: 7400, f1: 2200, vol: 0.55 }); tone(d, { dur: 0.04, f0: 560, f1: 200, wave: 'square', vol: 0.24 }); noise(d, { dur: 0.02, f0: 3000, f1: 2600, type: 'bandpass', q: 6, vol: 0.2 }, 0.03); },   // 衝鋒槍：又尖又碎，帶一點機件聲
    15: function (d) { noise(d, { dur: 0.13, f0: 4200, f1: 520, vol: 0.85 }); tone(d, { dur: 0.11, f0: 210, f1: 58, wave: 'sawtooth', vol: 0.5 }); tone(d, { dur: 0.09, f0: 120, f1: 50, wave: 'sine', vol: 0.5 }); noise(d, { dur: 0.03, f0: 2200, f1: 1600, type: 'bandpass', q: 5, vol: 0.25 }, 0.06); }, // 輕機槍：低沉厚重，後面跟著彈鏈聲
    16: function (d) { noise(d, { dur: 0.2, f0: 4600, f1: 420, vol: 0.95 }); tone(d, { dur: 0.16, f0: 300, f1: 62, wave: 'triangle', vol: 0.75 }); tone(d, { dur: 0.05, f0: 1500, f1: 700, wave: 'square', vol: 0.18 }); noise(d, { dur: 0.3, f0: 1200, f1: 260, vol: 0.2, attack: 0.05 }, 0.04); }, // 左輪：比手槍響、有金屬的「鏘」跟回音
    35: function (d) { noise(d, { dur: 0.07, f0: 1500, f1: 360, vol: 0.4 }); tone(d, { dur: 0.06, f0: 300, f1: 140, wave: 'sine', vol: 0.28 }); noise(d, { dur: 0.05, f0: 900, f1: 620, type: 'bandpass', q: 4, vol: 0.16 }, 0.02); },   // 夜宴（V0.7.1）：濕濕的「噗」一聲，射出去的是血
    37: function (d) { tone(d, { dur: 0.16, f0: 520, f1: 1040, wave: 'triangle', vol: 0.3, attack: 0.01 }); tone(d, { dur: 0.22, f0: 1560, f1: 780, wave: 'sine', vol: 0.16, attack: 0.02 }, 0.03); noise(d, { dur: 0.12, f0: 2400, f1: 5200, type: 'bandpass', q: 5, vol: 0.12 }); }   // 卷軸（V0.8）：一句咒言——往上滑的空靈音，帶一點氣音
  };

  // 揮擊的風聲：先放 V0.1 的那一段，再依武器疊上自己的特徵
  function whoosh(d, dur, f0, f1, vol, q, at) { noise(d, { dur: dur, f0: f0, f1: f1, type: 'bandpass', q: q || 1.2, vol: vol, attack: Math.min(0.03, dur * 0.4) }, at); }
  var SWING = {
    0: function (d) { whoosh(d, 0.2, 500, 1700, 0.5); },                                                        // 球棍：粗、慢
    1: function (d) { whoosh(d, 0.13, 900, 3200, 0.35); whoosh(d, 0.09, 4200, 7000, 0.14, 3, 0.02); },          // 武士刀：俐落，尾巴有一絲高音
    2: function (d) { whoosh(d, 0.07, 900, 3200, 0.35); },                                                      // 匕首：很短
    3: function (d) { whoosh(d, 0.2, 500, 1700, 0.5); whoosh(d, 0.1, 2400, 4200, 0.16, 2.5, 0.04); },           // 砍刀：重，帶刀刃聲
    4: function (d) { whoosh(d, 0.13, 900, 3200, 0.35); whoosh(d, 0.16, 220, 520, 0.3, 0.8); },                 // 盾：一大片東西推出去
    9: function (d) { whoosh(d, 0.2, 500, 1700, 0.5); whoosh(d, 0.26, 160, 620, 0.4, 0.8); },                   // 大鎚
    10: function (d) { whoosh(d, 0.05, 1300, 2600, 0.22, 1.6); },                                               // 拳頭：很輕很快
    11: function (d) { whoosh(d, 0.24, 380, 1400, 0.55); whoosh(d, 0.1, 1900, 3600, 0.14, 2.5, 0.07); },        // 消防斧：最重的一揮
    12: function (d) { whoosh(d, 0.18, 320, 1000, 0.5, 0.9); },                                                 // 鐵鎚：悶
    13: function (d) { whoosh(d, 0.1, 1400, 5200, 0.34, 2.2); whoosh(d, 0.14, 600, 1500, 0.2, 1, 0.03); }       // 長柄武器：往前刺，音高上衝
  };
  SWING[32] = function (d) { whoosh(d, 0.14, 900, 4200, 0.4, 1.8); whoosh(d, 0.2, 320, 1100, 0.34, 0.9, 0.02); };                                 // 戟與盾：又長又重的一刺
  function gunSwing(d) { whoosh(d, 0.12, 700, 2000, 0.3); }                                                     // 槍不會揮，保險用

  // 近戰命中：0–4 同 V0.1
  function bladeHit(d, a) { noise(d, { dur: a === 2 ? 0.06 : 0.12, f0: 5200, f1: 1100, type: 'highpass', vol: a === 2 ? 0.3 : 0.5 }); tone(d, { dur: 0.09, f0: a === 3 ? 150 : 220, f1: 60, wave: 'sine', vol: a === 3 ? 0.9 : 0.5 }); noise(d, { dur: 0.1, f0: 700, f1: 200, vol: 0.4 }, 0.015); }
  var MELEE = {
    0: function (d) { tone(d, { dur: 0.13, f0: 210, f1: 60, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.05, f0: 2400, f1: 500, vol: 0.5 }); tone(d, { dur: 0.05, f0: 880, f1: 600, wave: 'triangle', vol: 0.2 }); },
    1: function (d) { bladeHit(d, 1); },
    2: function (d) { bladeHit(d, 2); },
    3: function (d) { bladeHit(d, 3); },
    4: function (d) { tone(d, { dur: 0.14, f0: 160, f1: 55, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.08, f0: 900, f1: 300, vol: 0.5 }); },
    10: function (d) { tone(d, { dur: 0.08, f0: 230, f1: 90, wave: 'sine', vol: 0.7 }); noise(d, { dur: 0.04, f0: 1600, f1: 500, vol: 0.35 }); },                                                    // 拳頭：短短的一聲悶響
    11: function (d) { noise(d, { dur: 0.1, f0: 4200, f1: 700, type: 'highpass', vol: 0.5 }); tone(d, { dur: 0.2, f0: 120, f1: 42, wave: 'sine', vol: 1.0 }); noise(d, { dur: 0.16, f0: 600, f1: 140, vol: 0.55 }, 0.01); tone(d, { dur: 0.05, f0: 340, f1: 220, wave: 'triangle', vol: 0.25 }, 0.02); }, // 消防斧：劈進去
    12: function (d) { tone(d, { dur: 0.16, f0: 170, f1: 50, wave: 'sine', vol: 1.0 }); tone(d, { dur: 0.07, f0: 1250, f1: 900, wave: 'triangle', vol: 0.22 }); noise(d, { dur: 0.06, f0: 1800, f1: 400, vol: 0.5 }); },   // 鐵鎚：鈍擊加一點金屬聲
    13: function (d) { noise(d, { dur: 0.05, f0: 6200, f1: 2400, type: 'highpass', vol: 0.4 }); tone(d, { dur: 0.1, f0: 260, f1: 95, wave: 'sine', vol: 0.6 }); noise(d, { dur: 0.08, f0: 900, f1: 260, vol: 0.4 }, 0.02); }   // 長柄武器：刺穿
  };

  MELEE[32] = function (d) { MELEE[13](d); tone(d, { dur: 0.16, f0: 150, f1: 48, wave: 'sine', vol: 0.7 }); };      // 戟與盾：長柄的刺入聲再加一記悶響
  // V0.9.4（血宴君王）：君主之刃——砍刀的命中聲再加一記悶響、揮起來多一道低沉的破風；凝血矛、環列儀仗的長槍——擲出去的破風聲
  MELEE[50] = function (d) { bladeHit(d, 3); tone(d, { dur: 0.14, f0: 130, f1: 44, wave: 'sine', vol: 0.6 }); };
  SWING[50] = function (d) { (SWING[1] || gunSwing)(d); tone(d, { dur: 0.16, f0: 300, f1: 110, wave: 'sine', vol: 0.25 }); };
  SHOT[51] = function (d) { noise(d, { dur: 0.2, f0: 500, f1: 2600, type: 'bandpass', q: 1.5, vol: 0.5, attack: 0.04 }); tone(d, { dur: 0.12, f0: 420, f1: 140, wave: 'triangle', vol: 0.25 }); };
  SHOT[52] = function (d) { noise(d, { dur: 0.14, f0: 900, f1: 3600, type: 'bandpass', q: 2, vol: 0.4, attack: 0.02 }); tone(d, { dur: 0.1, f0: 880, f1: 300, wave: 'triangle', vol: 0.2 }); };

  // V0.11（杜拉罕）：荊棘大劍——又寬又重的一揮，帶一絲金屬的顫音；命中是砍刀的聲音再加一記悶響。代號照武器 id 找
  (function () {
    var ti = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index.thornblade : -1;
    if (ti < 0) return;
    SWING[ti] = function (d) { whoosh(d, 0.22, 420, 1900, 0.5, 1.1); whoosh(d, 0.12, 2600, 5200, 0.14, 3, 0.05); tone(d, { dur: 0.18, f0: 260, f1: 90, wave: 'sine', vol: 0.22 }); };
    MELEE[ti] = function (d) { bladeHit(d, 3); tone(d, { dur: 0.16, f0: 140, f1: 46, wave: 'sine', vol: 0.7 }); noise(d, { dur: 0.05, f0: 6000, f1: 2400, type: 'highpass', vol: 0.25 }); };
  })();

  // V0.27（巫女）：御幣——紙垂被甩開的沙沙聲，柄上的小鈴鐺輕輕帶一下；命中的聲音是下面的 goheihit（kagura.js 播）
  (function () {
    var go = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index.gohei : -1;
    if (go >= 0) SWING[go] = function (d) { noise(d, { dur: 0.17, f0: 2400, f1: 6400, type: 'bandpass', q: 1.1, vol: 0.5, attack: 0.04 }); noise(d, { dur: 0.1, f0: 5200, f1: 3000, type: 'bandpass', q: 1.6, vol: 0.3, attack: 0.02 }, 0.07); tone(d, { dur: 0.16, f0: 3140, f1: 3100, wave: 'sine', vol: 0.06 }, 0.05); };
  })();

  // V0.21（聖誕魔人）：樺樹枝——五、六根細枝一起破風；命中的聲音是下面的 birchhit（yulenight.js 播）
  (function () {
    var bi = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index.birch : -1;
    if (bi >= 0) SWING[bi] = function (d) { noise(d, { dur: 0.2, f0: 1500, f1: 5200, type: 'bandpass', q: 1.6, vol: 0.7, attack: 0.05 }); [0.03, 0.06, 0.1].forEach(function (at) { noise(d, { dur: 0.08, f0: 4200, f1: 2600, type: 'bandpass', q: 3, vol: 0.3 }, at); }); };
  })();

  // V0.43（魅影）：短杖展開的一聲喀，接著九種武器各自的破風；命中的聲音也各自不同，閉著眼睛也聽得出來是哪一種
  (function () {
    var ix = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index : {};
    if (!(ix.phaxe >= 0)) return;
    function snap(d, f) { noise(d, { dur: 0.025, f0: f, f1: f * 0.6, type: 'bandpass', q: 6, vol: 0.5 }); noise(d, { dur: 0.02, f0: f * 1.5, f1: f, type: 'bandpass', q: 7, vol: 0.35 }, 0.03); }
    var SW = {
      phaxe: function (d) { snap(d, 2600); whoosh(d, 0.13, 420, 1500, 0.55, 1); }, phawl: function (d) { snap(d, 5200); whoosh(d, 0.05, 3400, 8200, 0.36, 3); },
      phsword: function (d) { snap(d, 3400); whoosh(d, 0.14, 1100, 4200, 0.42, 1.6); tone(d, { dur: 0.22, f0: 2350, f1: 2280, wave: 'sine', vol: 0.07 }, 0.04); }, phhammer: function (d) { snap(d, 1500); whoosh(d, 0.24, 160, 640, 0.62, 0.8); },
      phgreat: function (d) { snap(d, 1900); whoosh(d, 0.3, 240, 1500, 0.68, 0.9); tone(d, { dur: 0.42, f0: 880, f1: 860, wave: 'triangle', vol: 0.1 }, 0.06); }, phlance: function (d) { snap(d, 3000); whoosh(d, 0.11, 700, 6400, 0.46, 2.4, 0.03); },
      phwhip: function (d) { snap(d, 2200); whoosh(d, 0.16, 500, 5200, 0.34, 3); noise(d, { dur: 0.03, f0: 8200, f1: 2600, type: 'highpass', vol: 0.75, attack: 0.001 }, 0.15); }, phscythe: function (d) { snap(d, 2800); whoosh(d, 0.26, 2600, 500, 0.5, 1.4); tone(d, { dur: 0.3, f0: 1650, f1: 1240, wave: 'sine', vol: 0.08 }, 0.05); }
    }, HT = {
      phaxe: function (d) { noise(d, { dur: 0.07, f0: 3600, f1: 600, vol: 0.6 }); tone(d, { dur: 0.13, f0: 170, f1: 62, wave: 'sine', vol: 0.8 }); clickAt(d, 0.015, 900, 3, 0.6); }, phawl: function (d) { noise(d, { dur: 0.035, f0: 9000, f1: 4200, type: 'highpass', vol: 0.5 }); tone(d, { dur: 0.05, f0: 1400, f1: 500, wave: 'triangle', vol: 0.3 }); },
      phsword: function (d) { bladeHit(d, 1); tone(d, { dur: 0.16, f0: 1900, f1: 1750, wave: 'triangle', vol: 0.12 }); }, phhammer: function (d) { tone(d, { dur: 0.24, f0: 120, f1: 38, wave: 'sine', vol: 1.1 }); tone(d, { dur: 0.3, f0: 690, f1: 660, wave: 'triangle', vol: 0.2 }); noise(d, { dur: 0.06, f0: 1300, f1: 260, vol: 0.7 }); },
      phgreat: function (d) { bladeHit(d, 3); tone(d, { dur: 0.32, f0: 105, f1: 34, wave: 'sine', vol: 1 }); noise(d, { dur: 0.22, f0: 2400, f1: 420, type: 'bandpass', q: 0.9, vol: 0.55 }); }, phlance: function (d) { noise(d, { dur: 0.05, f0: 6800, f1: 2000, type: 'highpass', vol: 0.5 }); tone(d, { dur: 0.1, f0: 340, f1: 110, wave: 'sine', vol: 0.65 }); noise(d, { dur: 0.09, f0: 1100, f1: 300, vol: 0.4 }, 0.04); },
      phwhip: function (d) { noise(d, { dur: 0.04, f0: 7600, f1: 1800, type: 'bandpass', q: 1.2, vol: 1, attack: 0.001 }); tone(d, { dur: 0.06, f0: 620, f1: 180, wave: 'triangle', vol: 0.35 }); }, phscythe: function (d) { noise(d, { dur: 0.16, f0: 1200, f1: 5200, type: 'bandpass', q: 1.8, vol: 0.55, attack: 0.02 }); tone(d, { dur: 0.18, f0: 420, f1: 130, wave: 'sine', vol: 0.55 }); }
    };
    Object.keys(SW).forEach(function (k) { SWING[ix[k]] = SW[k]; MELEE[ix[k]] = HT[k]; });
    SHOT[ix.phgun] = function (d) { snap(d, 4200); noise(d, { dur: 0.22, f0: 4400, f1: 300, vol: 0.95 }, 0.03); tone(d, { dur: 0.16, f0: 260, f1: 52, wave: 'triangle', vol: 0.8 }, 0.03); noise(d, { dur: 0.4, f0: 900, f1: 240, vol: 0.18, attack: 0.03 }, 0.08); };
  })();

  // V0.12（魅魔）：惡魔尾鞭——一聲又細又快的破風，尾巴收在一記鞭響；命中是清脆的抽打聲。代號照武器 id 找（暴食的渴望的聲音是下面的 mawshot / mawbite）
  (function () {
    var ix = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index : {}, tw = ix.tailwhip;
    if (tw >= 0) {
      SWING[tw] = function (d) { whoosh(d, 0.11, 1800, 6200, 0.4, 2.6); noise(d, { dur: 0.03, f0: 7000, f1: 2400, type: 'highpass', vol: 0.3 }, 0.09); };
      MELEE[tw] = function (d) { noise(d, { dur: 0.05, f0: 6400, f1: 1800, type: 'bandpass', q: 1.6, vol: 0.7, attack: 0.002 }); tone(d, { dur: 0.07, f0: 420, f1: 140, wave: 'triangle', vol: 0.4 }); noise(d, { dur: 0.06, f0: 1200, f1: 300, vol: 0.3 }, 0.015); };
    }
  })();

  // V0.71（傷害控制）：消防斧——掄起來又慢又沉，砍到是鋼刃劈進去加一口火；匕首——手腕一甩的短促風聲。其他聲音是下面 dc 開頭的那一排
  (function () {
    var ix = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index : {}, ax = ix.redaxe, kn = ix.secknife;
    if (!(ax >= 0)) return;
    SWING[ax] = function (d) { whoosh(d, 0.28, 240, 1600, 0.66, 1, 0.14); tone(d, { dur: 0.2, f0: 92, f1: 140, wave: 'triangle', vol: 0.22, attack: 0.08 }, 0.1); };
    MELEE[ax] = function (d) { bladeHit(d, 2); tone(d, { dur: 0.22, f0: 130, f1: 42, wave: 'sine', vol: 1 }); noise(d, { dur: 0.34, f0: 900, f1: 2600, type: 'bandpass', q: 0.8, vol: 0.3, attack: 0.03 }, 0.05); };
    SHOT[kn] = function (d) { whoosh(d, 0.1, 1600, 5200, 0.4, 2.2); noise(d, { dur: 0.03, f0: 6400, f1: 3000, type: 'highpass', vol: 0.25, attack: 0.001 }, 0.04); };
  })();

  // V0.67（禁軍）：重盾與鐧——一根沒有刃的鋼棍慢慢掄過去，低沉的風；命中是鐵砸在鐵上，骨頭一起碎的悶響。其他聲音是下面 ig 開頭的那一排
  (function () {
    var dm = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index.dragonmace : -1;
    if (!(dm >= 0)) return;
    SWING[dm] = function (d) { whoosh(d, 0.34, 180, 900, 0.7, 0.9, 0.12); tone(d, { dur: 0.3, f0: 70, f1: 110, wave: 'triangle', vol: 0.3, attack: 0.1 }, 0.1); };
    MELEE[dm] = function (d) { tone(d, { dur: 0.3, f0: 120, f1: 32, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.12, f0: 1800, f1: 200, vol: 0.8, attack: 0.001 }); tone(d, { dur: 0.22, f0: 310, f1: 240, wave: 'square', vol: 0.2 }); tone(d, { dur: 0.35, f0: 742, f1: 700, wave: 'triangle', vol: 0.12 }); };
  })();

  // V0.66（月面騎士）：月長石劍盾——單手直劍乾淨的一聲破風，尾巴帶一絲鋼的顫音；命中是刀刃切進去再加一記短的悶響。代號照武器 id 找（其他聲音是下面 lk 開頭的那一排）
  (function () {
    var mb = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index.moonblade : -1;
    if (!(mb >= 0)) return;
    SWING[mb] = function (d) { whoosh(d, 0.13, 1300, 5200, 0.42, 1.8); tone(d, { dur: 0.2, f0: 2640, f1: 2560, wave: 'sine', vol: 0.06 }, 0.05); };
    MELEE[mb] = function (d) { bladeHit(d, 1); tone(d, { dur: 0.12, f0: 160, f1: 56, wave: 'sine', vol: 0.6 }); tone(d, { dur: 0.18, f0: 2100, f1: 1980, wave: 'triangle', vol: 0.1 }); };
  })();

  // 換彈：依換彈時間排三段聲音（同 V0.1），再依槍種加料
  function clickAt(d, at, f, q, vol) { noise(d, { dur: 0.04, f0: f, f1: f * 0.7, type: 'bandpass', q: q || 5, vol: vol || 0.5 }, at); }
  function reloadBase(d, dur) {
    noise(d, { dur: 0.04, f0: 2600, f1: 1500, type: 'bandpass', q: 5, vol: 0.5 }, 0.05);
    noise(d, { dur: 0.05, f0: 1800, f1: 900, type: 'bandpass', q: 4, vol: 0.5 }, dur * 0.55);
    noise(d, { dur: 0.05, f0: 3200, f1: 2200, type: 'bandpass', q: 6, vol: 0.6 }, Math.max(0.2, dur - 0.14));
    tone(d, { dur: 0.04, f0: 520, f1: 300, wave: 'square', vol: 0.15 }, Math.max(0.2, dur - 0.14));
  }
  var RELOAD = {
    7: function (d, dur) { reloadBase(d, dur); clickAt(d, dur * 0.3, 1200, 3, 0.4); tone(d, { dur: 0.08, f0: 260, f1: 180, wave: 'triangle', vol: 0.14 }, Math.max(0.2, dur - 0.3)); },            // 狙擊：多一段拉槍機
    8: function (d, dur) { var n = 4, i; clickAt(d, 0.05, 2200, 5, 0.4); for (i = 0; i < n; i++) { clickAt(d, dur * (0.18 + 0.15 * i), 1500, 3, 0.45); tone(d, { dur: 0.03, f0: 300, f1: 200, wave: 'square', vol: 0.08 }, dur * (0.18 + 0.15 * i)); } noise(d, { dur: 0.07, f0: 1800, f1: 1100, type: 'bandpass', q: 3, vol: 0.55 }, Math.max(0.2, dur - 0.16)); }, // 霰彈：一發一發塞
    14: function (d, dur) { reloadBase(d, dur); clickAt(d, dur * 0.3, 3600, 7, 0.35); },                                                                                                        // 衝鋒槍：清脆
    15: function (d, dur) { var i; clickAt(d, 0.05, 1400, 3, 0.5); for (i = 0; i < 7; i++) clickAt(d, dur * (0.2 + 0.07 * i), 2400 + (i & 1) * 500, 8, 0.22); tone(d, { dur: 0.09, f0: 190, f1: 110, wave: 'triangle', vol: 0.3 }, dur * 0.75); noise(d, { dur: 0.07, f0: 1500, f1: 700, type: 'bandpass', q: 3, vol: 0.6 }, Math.max(0.2, dur - 0.16)); }, // 輕機槍：彈鏈、蓋上機匣蓋
    16: function (d, dur) { var i; clickAt(d, 0.05, 2000, 4, 0.45); for (i = 0; i < 6; i++) { clickAt(d, dur * (0.2 + 0.1 * i), 3000, 9, 0.28); tone(d, { dur: 0.02, f0: 1700, f1: 1500, wave: 'square', vol: 0.05 }, dur * (0.2 + 0.1 * i)); } tone(d, { dur: 0.06, f0: 900, f1: 500, wave: 'triangle', vol: 0.18 }, Math.max(0.2, dur - 0.16)); clickAt(d, Math.max(0.2, dur - 0.12), 2600, 6, 0.55); } // 左輪：六發子彈、甩回彈巢
  };

  var S = {
    shot: function (d, a) { (SHOT[a] || SHOT[5])(d); },
    swing: function (d, a) { (SWING[a] || gunSwing)(d); },
    hit: function (d, a) {       // 子彈打在身上
      noise(d, { dur: 0.07, f0: 1500, f1: 300, vol: 0.5 }); tone(d, { dur: 0.08, f0: 190, f1: 70, wave: 'sine', vol: 0.5 });
      if (a > 50) tone(d, { dur: 0.16, f0: 120, f1: 45, wave: 'sine', vol: 0.7 });
    },
    melee: function (d, a) {     // a: 武器索引（0 球棍 1 武士刀 2 匕首 3 砍刀 4 盾 10 拳頭 11 消防斧 12 鐵鎚 13 長柄武器）
      if (MELEE[a]) MELEE[a](d); else bladeHit(d, a);
    },
    // V0.30 打擊感：snap 打中身體的那一下（短、亮、有一點濕），疊在武器自己的聲音上面——揮空只有氣流聲，一聽就知道有沒有打到。a = 1 重的
    hitsnap: function (d, a) {
      noise(d, { dur: a ? 0.045 : 0.03, f0: 5200, f1: 1800, type: 'bandpass', q: 0.9, vol: a ? 0.55 : 0.38 });
      tone(d, { dur: a ? 0.07 : 0.045, f0: a ? 340 : 420, f1: a ? 90 : 150, wave: 'triangle', vol: a ? 0.5 : 0.3 });
    },
    // V0.30 尾音：a = 1 重擊（低頻餘震）、2 連段收尾（更長）、3 大招（餘震加上三次越來越遠、越來越悶的回音）
    hittail: function (d, a) {
      var i, L = a === 3 ? 0.95 : (a === 2 ? 0.6 : 0.4), V0 = a === 3 ? 0.85 : (a === 2 ? 0.7 : 0.5);
      tone(d, { dur: L, f0: 82, f1: 30, wave: 'sine', vol: V0, attack: 0.012 }, 0.03);
      noise(d, { dur: L * 0.8, f0: 260, f1: 60, vol: V0 * 0.4, attack: 0.03 }, 0.05);
      if (a === 3) for (i = 1; i <= 3; i++) {
        noise(d, { dur: 0.22 + 0.08 * i, f0: 1500 / i, f1: 180 / i, vol: 0.34 / i, attack: 0.015 }, 0.17 * i + 0.02);
        tone(d, { dur: 0.3, f0: 120 - 14 * i, f1: 42, wave: 'sine', vol: 0.42 / i, attack: 0.012 }, 0.17 * i);
      }
    },
    whiff: function (d) { tone(d, { dur: 0.3, f0: 110, f1: 34, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.22, f0: 1200, f1: 150, vol: 0.6 }); },
    charge: function (d) { tone(d, { dur: 0.8, f0: 70, f1: 240, wave: 'sawtooth', vol: 0.16, attack: 0.3 }); noise(d, { dur: 0.8, f0: 300, f1: 2400, type: 'bandpass', q: 2, vol: 0.12, attack: 0.5 }); },
    charged: function (d) { tone(d, { dur: 0.12, f0: 880, f1: 1320, wave: 'square', vol: 0.18 }); },
    release: function (d) { noise(d, { dur: 0.22, f0: 300, f1: 1500, type: 'bandpass', q: 1, vol: 0.6, attack: 0.08 }); },
    shield: function (d) { tone(d, { dur: 0.16, f0: 1250, f1: 720, wave: 'square', vol: 0.3 }); tone(d, { dur: 0.22, f0: 1870, f1: 1500, wave: 'triangle', vol: 0.25 }); noise(d, { dur: 0.05, f0: 4000, f1: 1500, vol: 0.4 }); },
    wall: function (d) { noise(d, { dur: 0.045, f0: 3200, f1: 900, type: 'bandpass', q: 2, vol: 0.4 }); },
    splat: function (d) { noise(d, { dur: 0.06, f0: 1100, f1: 300, vol: 0.35 }); tone(d, { dur: 0.04, f0: 180, f1: 90, wave: 'sine', vol: 0.2 }); },   // 血流打到牆（V0.7.1）
    reload: function (d, a) {
      var w = PA.WEAPONS[a], dur = (w && w.reload) || PA.WEAPONS[5].reload;
      if (RELOAD[a]) RELOAD[a](d, dur); else reloadBase(d, dur);
    },
    dry: function (d) { noise(d, { dur: 0.03, f0: 3000, f1: 2400, type: 'bandpass', q: 8, vol: 0.5 }); },
    swap: function (d) { noise(d, { dur: 0.05, f0: 1400, f1: 2600, type: 'bandpass', q: 3, vol: 0.3 }); },
    death: function (d) { tone(d, { dur: 0.35, f0: 240, f1: 48, wave: 'sawtooth', vol: 0.4 }); noise(d, { dur: 0.3, f0: 800, f1: 120, vol: 0.6 }); tone(d, { dur: 0.18, f0: 90, f1: 40, wave: 'sine', vol: 0.8 }, 0.12); },
    spawn: function (d) { tone(d, { dur: 0.1, f0: 392, wave: 'triangle', vol: 0.25 }); tone(d, { dur: 0.1, f0: 523, wave: 'triangle', vol: 0.25 }, 0.08); tone(d, { dur: 0.2, f0: 784, wave: 'triangle', vol: 0.25 }, 0.16); },
    pickup: function (d) { tone(d, { dur: 0.08, f0: 660, wave: 'square', vol: 0.16 }); tone(d, { dur: 0.16, f0: 990, wave: 'square', vol: 0.16 }, 0.07); },
    kill: function (d) { tone(d, { dur: 0.1, f0: 880, wave: 'square', vol: 0.2 }); tone(d, { dur: 0.25, f0: 1320, wave: 'square', vol: 0.2 }, 0.09); },
    hurt: function (d) { tone(d, { dur: 0.12, f0: 150, f1: 70, wave: 'square', vol: 0.3 }); },
    // V0.42 隊長的指令：短短兩聲往上；只對我下的多一聲、更亮
    order: function (d) { tone(d, { dur: 0.07, f0: 587, wave: 'square', vol: 0.16 }); tone(d, { dur: 0.12, f0: 880, wave: 'square', vol: 0.16 }, 0.075); },
    orderme: function (d) { tone(d, { dur: 0.07, f0: 587, wave: 'square', vol: 0.22 }); tone(d, { dur: 0.07, f0: 880, wave: 'square', vol: 0.22 }, 0.07); tone(d, { dur: 0.2, f0: 1175, wave: 'square', vol: 0.24 }, 0.14); tone(d, { dur: 0.2, f0: 2350, wave: 'triangle', vol: 0.1 }, 0.14); },
    ui: function (d) { tone(d, { dur: 0.05, f0: 700, f1: 900, wave: 'square', vol: 0.12 }); },
    step: function (d) { noise(d, { dur: 0.04, f0: 500, f1: 200, vol: 0.12 }); },

    // ---------------------------------------------------------------- V0.2 新增
    // 拳頭命中：a = 0 左拳、1 右拳（音高略有不同，連打才聽得出左右）、2 重拳
    punch: function (d, a) {
      if (a === 2) { tone(d, { dur: 0.18, f0: 170, f1: 48, wave: 'sine', vol: 1.0 }); noise(d, { dur: 0.07, f0: 2200, f1: 400, vol: 0.6 }); tone(d, { dur: 0.06, f0: 420, f1: 180, wave: 'triangle', vol: 0.3 }); return; }
      var hi = a === 1;
      tone(d, { dur: 0.07, f0: hi ? 280 : 230, f1: hi ? 110 : 85, wave: 'sine', vol: 0.75 });
      noise(d, { dur: 0.035, f0: hi ? 2300 : 1700, f1: 600, vol: 0.4 });
    },
    // 抓住對手（痛扁在地的起手）：布料摩擦加一聲悶哼似的低音
    grab: function (d) { noise(d, { dur: 0.12, f0: 700, f1: 1900, type: 'bandpass', q: 1.5, vol: 0.45, attack: 0.03 }); tone(d, { dur: 0.1, f0: 140, f1: 90, wave: 'triangle', vol: 0.4 }, 0.06); noise(d, { dur: 0.05, f0: 1200, f1: 300, vol: 0.4 }, 0.09); },
    // 痛扁在地的收尾重拳：比一般拳重很多，帶地面的震動
    slam: function (d) {
      tone(d, { dur: 0.45, f0: 110, f1: 30, wave: 'sine', vol: 1.2, attack: 0.004 });
      noise(d, { dur: 0.12, f0: 2400, f1: 300, vol: 0.8 });
      noise(d, { dur: 0.35, f0: 380, f1: 70, vol: 0.5, attack: 0.02 }, 0.03);
      tone(d, { dur: 0.08, f0: 520, f1: 200, wave: 'triangle', vol: 0.3 });
    },
    // 衝刺突進：一道由低到高的氣流
    dash: function (d) { noise(d, { dur: 0.26, f0: 400, f1: 3800, type: 'bandpass', q: 1.4, vol: 0.55, attack: 0.05 }); tone(d, { dur: 0.2, f0: 160, f1: 520, wave: 'sawtooth', vol: 0.12, attack: 0.05 }); },
    // 衝刺撞到人
    dashhit: function (d) { tone(d, { dur: 0.2, f0: 190, f1: 52, wave: 'sine', vol: 1.0 }); noise(d, { dur: 0.09, f0: 2800, f1: 500, vol: 0.65 }); tone(d, { dur: 0.07, f0: 700, f1: 380, wave: 'square', vol: 0.16 }); },
    // 丟出投擲物：拔插銷的「叮」加一下甩手
    throw: function (d) { tone(d, { dur: 0.04, f0: 2400, f1: 1900, wave: 'triangle', vol: 0.18 }); noise(d, { dur: 0.13, f0: 600, f1: 2200, type: 'bandpass', q: 1.3, vol: 0.32, attack: 0.04 }, 0.03); },
    // 破片手榴彈爆炸
    explode: function (d) {
      tone(d, { dur: 0.7, f0: 120, f1: 24, wave: 'sine', vol: 1.4, attack: 0.003 });
      noise(d, { dur: 0.5, f0: 3600, f1: 140, vol: 1.2 });
      noise(d, { dur: 0.08, f0: 6000, f1: 2000, type: 'highpass', vol: 0.5 });
      noise(d, { dur: 1.1, f0: 500, f1: 60, vol: 0.45, attack: 0.08 }, 0.08);
      tone(d, { dur: 0.3, f0: 70, f1: 40, wave: 'triangle', vol: 0.6 }, 0.05);
    },
    // 閃光彈：尖銳的爆裂聲接一段耳鳴
    flashbang: function (d) {
      noise(d, { dur: 0.09, f0: 9000, f1: 2500, type: 'highpass', vol: 1.1 });
      tone(d, { dur: 0.12, f0: 1800, f1: 400, wave: 'square', vol: 0.45 });
      tone(d, { dur: 1.3, f0: 3900, f1: 3700, wave: 'sine', vol: 0.16, attack: 0.05 }, 0.05);
      tone(d, { dur: 1.0, f0: 5200, f1: 5000, wave: 'sine', vol: 0.07, attack: 0.08 }, 0.07);
    },
    // 煙霧彈：「啵」一聲之後持續洩氣
    smoke: function (d) { tone(d, { dur: 0.07, f0: 320, f1: 120, wave: 'sine', vol: 0.6 }); noise(d, { dur: 1.4, f0: 5200, f1: 1800, type: 'bandpass', q: 0.8, vol: 0.3, attack: 0.12 }, 0.04); noise(d, { dur: 0.8, f0: 900, f1: 400, vol: 0.15, attack: 0.2 }, 0.1); },
    // 暴擊：命中聲之外多一聲清脆的高音
    crit: function (d) { tone(d, { dur: 0.06, f0: 1760, f1: 2340, wave: 'square', vol: 0.2 }); tone(d, { dur: 0.14, f0: 2640, f1: 2640, wave: 'triangle', vol: 0.2 }, 0.04); noise(d, { dur: 0.05, f0: 7000, f1: 3000, type: 'highpass', vol: 0.3 }); },
    // 連擊：a = 連擊數，數字越大音越高（最多升到 12 階）
    combo: function (d, a) {
      var n = Math.max(1, Math.min(12, (a | 0) || 1)), f = 520 * Math.pow(2, (n - 1) / 12);
      tone(d, { dur: 0.07, f0: f, f1: f * 1.02, wave: 'square', vol: 0.15 });
      if (n >= 3) tone(d, { dur: 0.1, f0: f * 1.5, f1: f * 1.5, wave: 'triangle', vol: 0.14 }, 0.04);
      if (n >= 6) tone(d, { dur: 0.14, f0: f * 2, f1: f * 2, wave: 'triangle', vol: 0.12 }, 0.08);
    },
    // 撿到地上的物品：a = 1 武器、2 彈藥、3 急救包、4 護甲、5 投擲物
    item: function (d, a) {
      if (a === 1) { noise(d, { dur: 0.05, f0: 1600, f1: 2800, type: 'bandpass', q: 3, vol: 0.4 }); noise(d, { dur: 0.04, f0: 3000, f1: 2200, type: 'bandpass', q: 6, vol: 0.5 }, 0.08); tone(d, { dur: 0.05, f0: 440, f1: 330, wave: 'square', vol: 0.12 }, 0.08); }
      else if (a === 2) { clickAt(d, 0, 2600, 7, 0.35); clickAt(d, 0.05, 3100, 7, 0.35); clickAt(d, 0.1, 2300, 7, 0.4); tone(d, { dur: 0.06, f0: 1400, f1: 1500, wave: 'triangle', vol: 0.1 }, 0.1); }
      else if (a === 3) { tone(d, { dur: 0.09, f0: 523, wave: 'triangle', vol: 0.2 }); tone(d, { dur: 0.09, f0: 659, wave: 'triangle', vol: 0.2 }, 0.08); tone(d, { dur: 0.2, f0: 784, wave: 'triangle', vol: 0.2 }, 0.16); }
      else if (a === 4) { noise(d, { dur: 0.1, f0: 700, f1: 1600, type: 'bandpass', q: 1.5, vol: 0.4, attack: 0.03 }); tone(d, { dur: 0.08, f0: 300, f1: 220, wave: 'triangle', vol: 0.25 }, 0.07); tone(d, { dur: 0.12, f0: 880, f1: 880, wave: 'triangle', vol: 0.12 }, 0.1); }
      else if (a === 5) { tone(d, { dur: 0.04, f0: 2200, f1: 1800, wave: 'triangle', vol: 0.16 }); noise(d, { dur: 0.05, f0: 1200, f1: 700, type: 'bandpass', q: 3, vol: 0.4 }, 0.05); tone(d, { dur: 0.08, f0: 330, f1: 260, wave: 'square', vol: 0.1 }, 0.05); }
      else { S.pickup(d); }
    },
    // 護甲吸收了傷害：悶悶的一聲加防彈板的金屬聲
    armor: function (d) { tone(d, { dur: 0.09, f0: 260, f1: 120, wave: 'triangle', vol: 0.5 }); noise(d, { dur: 0.05, f0: 2600, f1: 900, type: 'bandpass', q: 2.5, vol: 0.45 }); tone(d, { dur: 0.07, f0: 1500, f1: 1100, wave: 'triangle', vol: 0.14 }); },
    // 對戰開始
    start: function (d) { tone(d, { dur: 0.12, f0: 440, wave: 'square', vol: 0.16 }); tone(d, { dur: 0.12, f0: 440, wave: 'square', vol: 0.16 }, 0.18); tone(d, { dur: 0.4, f0: 880, wave: 'square', vol: 0.2 }, 0.36); noise(d, { dur: 0.2, f0: 2000, f1: 6000, type: 'bandpass', q: 1, vol: 0.12, attack: 0.1 }, 0.36); },
    // 對戰結束：a = 1 我贏（上行的號角）；否則是平穩收尾的下行音
    end: function (d, a) {
      var i, win = [523, 659, 784, 1047], lose = [523, 466, 392, 330];
      if (a === 1) { for (i = 0; i < 4; i++) { tone(d, { dur: i === 3 ? 0.6 : 0.14, f0: win[i], wave: 'square', vol: 0.18 }, i * 0.13); tone(d, { dur: i === 3 ? 0.6 : 0.14, f0: win[i] * 1.5, wave: 'triangle', vol: 0.1 }, i * 0.13); } }
      else { for (i = 0; i < 4; i++) tone(d, { dur: i === 3 ? 0.55 : 0.18, f0: lose[i], wave: 'triangle', vol: 0.2 }, i * 0.17); }
    },
    // 解鎖新東西（升級獎勵）
    unlock: function (d) { tone(d, { dur: 0.08, f0: 784, wave: 'triangle', vol: 0.2 }); tone(d, { dur: 0.08, f0: 988, wave: 'triangle', vol: 0.2 }, 0.07); tone(d, { dur: 0.08, f0: 1175, wave: 'triangle', vol: 0.2 }, 0.14); tone(d, { dur: 0.35, f0: 1568, wave: 'triangle', vol: 0.22 }, 0.21); tone(d, { dur: 0.35, f0: 2349, f1: 2349, wave: 'sine', vol: 0.08 }, 0.21); },
    // 武器輪替升到下一把：上膛聲加兩個上行的音
    gg: function (d) { noise(d, { dur: 0.04, f0: 2400, f1: 1500, type: 'bandpass', q: 5, vol: 0.45 }); noise(d, { dur: 0.05, f0: 3200, f1: 2200, type: 'bandpass', q: 6, vol: 0.5 }, 0.07); tone(d, { dur: 0.08, f0: 660, wave: 'square', vol: 0.16 }, 0.1); tone(d, { dur: 0.22, f0: 1320, wave: 'square', vol: 0.16 }, 0.18); },

    // ---------------------------------------------------------------- V0.3 新增：跟著武器走的技能
    // 全員——處刑！蓄力：很長的一段低鳴，越來越高、越來越吵
    chargebig: function (d) {
      tone(d, { dur: 5.0, f0: 42, f1: 150, wave: 'sawtooth', vol: 0.2, attack: 1.2 });
      tone(d, { dur: 5.0, f0: 63, f1: 226, wave: 'triangle', vol: 0.16, attack: 2.0 });
      noise(d, { dur: 5.0, f0: 180, f1: 3200, type: 'bandpass', q: 1.6, vol: 0.2, attack: 3.2 });
      var i; for (i = 1; i <= 4; i++) tone(d, { dur: 0.09, f0: 300 + i * 110, f1: 340 + i * 110, wave: 'square', vol: 0.07 }, i);
    },
    // 超級跳躍起跳：地面一震，接一道往上衝的氣流
    leap: function (d) {
      tone(d, { dur: 0.22, f0: 150, f1: 46, wave: 'sine', vol: 1.1, attack: 0.004 });
      noise(d, { dur: 0.1, f0: 2200, f1: 500, vol: 0.6 });
      noise(d, { dur: 0.55, f0: 500, f1: 5200, type: 'bandpass', q: 1.2, vol: 0.5, attack: 0.08 }, 0.04);
      tone(d, { dur: 0.5, f0: 180, f1: 880, wave: 'sawtooth', vol: 0.1, attack: 0.1 }, 0.04);
    },
    // 處刑落地：全遊戲最重的一聲，比手榴彈還沉，後面拖著碎石
    slambig: function (d) {
      tone(d, { dur: 1.1, f0: 105, f1: 20, wave: 'sine', vol: 1.6, attack: 0.003 });
      tone(d, { dur: 0.5, f0: 210, f1: 36, wave: 'triangle', vol: 0.9 });
      noise(d, { dur: 0.3, f0: 4200, f1: 160, vol: 1.3 });
      noise(d, { dur: 0.07, f0: 7000, f1: 2400, type: 'highpass', vol: 0.5 });
      noise(d, { dur: 1.3, f0: 520, f1: 50, vol: 0.6, attack: 0.06 }, 0.06);
      tone(d, { dur: 0.4, f0: 62, f1: 34, wave: 'triangle', vol: 0.7 }, 0.12);
      var i; for (i = 0; i < 5; i++) clickAt(d, 0.3 + i * 0.11, 900 + (i & 1) * 600, 4, 0.3);
    },
    // 有人正朝你這裡跳過來：三聲急促的警示
    warn: function (d) { var i; for (i = 0; i < 3; i++) tone(d, { dur: 0.07, f0: 1240, f1: 1180, wave: 'square', vol: 0.16 }, i * 0.12); },
    // 炎龍貫拳出拳：一團火衝出去
    dragon: function (d) {
      noise(d, { dur: 0.5, f0: 260, f1: 2600, type: 'bandpass', q: 0.9, vol: 0.85, attack: 0.04 });
      noise(d, { dur: 0.6, f0: 900, f1: 140, vol: 0.5, attack: 0.1 }, 0.05);
      tone(d, { dur: 0.42, f0: 120, f1: 330, wave: 'sawtooth', vol: 0.2, attack: 0.05 });
      tone(d, { dur: 0.3, f0: 80, f1: 52, wave: 'sine', vol: 0.7 });
    },
    // 炎龍貫拳打到人：重拳加一下爆燃
    dragonhit: function (d) {
      tone(d, { dur: 0.3, f0: 180, f1: 40, wave: 'sine', vol: 1.2, attack: 0.004 });
      noise(d, { dur: 0.12, f0: 3000, f1: 400, vol: 0.8 });
      noise(d, { dur: 0.45, f0: 1600, f1: 200, type: 'bandpass', q: 0.8, vol: 0.6, attack: 0.03 }, 0.03);
      tone(d, { dur: 0.08, f0: 640, f1: 260, wave: 'square', vol: 0.18 });
    },
    // 抽筋剝皮的前兩刀：短而尖的切割聲
    flaycut: function (d) {
      noise(d, { dur: 0.08, f0: 5200, f1: 1500, type: 'bandpass', q: 2.5, vol: 0.6, attack: 0.008 });
      tone(d, { dur: 0.05, f0: 2100, f1: 900, wave: 'triangle', vol: 0.2 });
      noise(d, { dur: 0.06, f0: 900, f1: 260, vol: 0.4 }, 0.03);
    },
    // 抽筋剝皮的最後一刀：拉長的一刀，收在一聲低音
    flayfin: function (d) {
      noise(d, { dur: 0.22, f0: 6400, f1: 900, type: 'bandpass', q: 2, vol: 0.8, attack: 0.01 });
      tone(d, { dur: 0.12, f0: 2600, f1: 600, wave: 'triangle', vol: 0.25 });
      tone(d, { dur: 0.35, f0: 150, f1: 38, wave: 'sine', vol: 1.0 }, 0.1);
      noise(d, { dur: 0.25, f0: 700, f1: 120, vol: 0.5 }, 0.1);
    },
    // 瞄準眉心開啟：瞄具鎖定的兩聲高音
    focus: function (d) {
      clickAt(d, 0, 2400, 6, 0.4);
      tone(d, { dur: 0.07, f0: 1480, f1: 1480, wave: 'square', vol: 0.12 }, 0.05);
      tone(d, { dur: 0.16, f0: 2220, f1: 2220, wave: 'square', vol: 0.12 }, 0.13);
      tone(d, { dur: 0.5, f0: 3300, f1: 3300, wave: 'sine', vol: 0.05, attack: 0.1 }, 0.13);
    },
    // 瞄準眉心結束
    focusoff: function (d) { tone(d, { dur: 0.08, f0: 1480, f1: 980, wave: 'square', vol: 0.1 }); clickAt(d, 0.07, 1800, 5, 0.3); },
    // 開著瞄準眉心開槍：槍聲之外多一聲又脆又尖的破空
    headshot: function (d) {
      tone(d, { dur: 0.1, f0: 3200, f1: 1200, wave: 'square', vol: 0.16 });
      noise(d, { dur: 0.16, f0: 8000, f1: 2600, type: 'highpass', vol: 0.4 });
      tone(d, { dur: 0.3, f0: 2640, f1: 2640, wave: 'triangle', vol: 0.12 }, 0.05);
    },
    // ---------------------------------------------------------------- V0.11（杜拉罕）
    // 馬蹄聲：a = 0 ~ 3（四隻蹄輪流，音高和輕重略有不同，連起來才像奔跑）。一聲短促的「喀」加一記悶在地上的低音
    hoof: function (d, a) {
      var i = (a | 0) & 3, f = [150, 128, 168, 118][i], v = [1, 0.75, 0.9, 0.7][i];
      tone(d, { dur: 0.07, f0: f, f1: f * 0.45, wave: 'sine', vol: 0.75 * v, attack: 0.002 });
      noise(d, { dur: 0.035, f0: 1500 + i * 180, f1: 420, type: 'bandpass', q: 2.2, vol: 0.5 * v });
      noise(d, { dur: 0.06, f0: 420, f1: 120, vol: 0.3 * v }, 0.012);
    },
    // 馬的嘶鳴（夢魘馬從藍火裡衝出來）：一道先往上竄、再抖著往下掉的尖聲，底下墊一層噴氣
    neigh: function (d) {
      var t = ctx.currentTime, osc = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.setValueAtTime(520, t); osc.frequency.exponentialRampToValueAtTime(1500, t + 0.12); osc.frequency.exponentialRampToValueAtTime(980, t + 0.32); osc.frequency.exponentialRampToValueAtTime(380, t + 0.62);
      lfo.type = 'sine'; lfo.frequency.setValueAtTime(15, t); lfo.frequency.linearRampToValueAtTime(8, t + 0.6); lg.gain.value = 110; lfo.connect(lg); lg.connect(osc.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2, t + 0.04); g.gain.exponentialRampToValueAtTime(0.09, t + 0.34); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.66);
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.9;
      osc.connect(f); f.connect(g); g.connect(d); osc.start(t); lfo.start(t); osc.stop(t + 0.7); lfo.stop(t + 0.7);
      noise(d, { dur: 0.3, f0: 900, f1: 2600, type: 'bandpass', q: 1.2, vol: 0.2, attack: 0.05 });
      noise(d, { dur: 0.22, f0: 500, f1: 220, vol: 0.25, attack: 0.04 }, 0.42);
    },
    // 幽藍的火竄起來（上馬、下馬、衝出去）：一口往上吸的氣，裡面有一點發顫的高音
    ghostfire: function (d) {
      noise(d, { dur: 0.42, f0: 260, f1: 3400, type: 'bandpass', q: 1.1, vol: 0.5, attack: 0.1 });
      tone(d, { dur: 0.36, f0: 180, f1: 620, wave: 'triangle', vol: 0.14, attack: 0.08 });
      tone(d, { dur: 0.5, f0: 1320, f1: 990, wave: 'sine', vol: 0.06, attack: 0.1 }, 0.05);
    },
    // 被馬撞上：又沉又悶的一記重擊（比衝刺撞人重），後面拖著地面的震動和鐵甲的碰撞聲
    trample: function (d) {
      tone(d, { dur: 0.5, f0: 125, f1: 28, wave: 'sine', vol: 1.3, attack: 0.003 });
      tone(d, { dur: 0.22, f0: 250, f1: 60, wave: 'triangle', vol: 0.6 });
      noise(d, { dur: 0.13, f0: 2600, f1: 320, vol: 0.85 });
      noise(d, { dur: 0.4, f0: 420, f1: 70, vol: 0.5, attack: 0.02 }, 0.03);
      tone(d, { dur: 0.09, f0: 980, f1: 520, wave: 'square', vol: 0.12 }, 0.01);
      clickAt(d, 0.07, 2100, 5, 0.25);
    },
    // 連斬的每一揮：又快又尖的破風，一下比一下高一點（a = 第幾下）
    slash: function (d, a) {
      var k = 1 + (((a | 0) - 1) & 3) * 0.09;
      whoosh(d, 0.085, 1500 * k, 5200 * k, 0.42, 2.2); whoosh(d, 0.06, 4400 * k, 7600, 0.16, 3, 0.015);
    },
    // 最後一下重斬的揮擊：拉長、往下沉的一大揮
    slashbig: function (d) {
      whoosh(d, 0.26, 2600, 380, 0.7, 0.9); whoosh(d, 0.16, 5200, 1400, 0.22, 2.4, 0.02);
      tone(d, { dur: 0.3, f0: 320, f1: 62, wave: 'sawtooth', vol: 0.16, attack: 0.02 });
    },
    // 連斬砍在人身上：短而脆的切割聲，一點鐵器的顫音
    beheadhit: function (d) {
      noise(d, { dur: 0.07, f0: 5600, f1: 1500, type: 'bandpass', q: 2.4, vol: 0.62, attack: 0.004 });
      tone(d, { dur: 0.05, f0: 2300, f1: 1100, wave: 'triangle', vol: 0.2 });
      tone(d, { dur: 0.08, f0: 210, f1: 80, wave: 'sine', vol: 0.55 });
      noise(d, { dur: 0.05, f0: 900, f1: 260, vol: 0.35 }, 0.02);
    },
    // 重斬砍中：拉長的一刀收在一記很沉的低音上，尾巴是一聲清脆的鐵鳴
    beheadfin: function (d) {
      noise(d, { dur: 0.2, f0: 6800, f1: 800, type: 'bandpass', q: 1.8, vol: 0.9, attack: 0.006 });
      tone(d, { dur: 0.12, f0: 2800, f1: 700, wave: 'triangle', vol: 0.26 });
      tone(d, { dur: 0.5, f0: 150, f1: 30, wave: 'sine', vol: 1.25, attack: 0.004 }, 0.03);
      noise(d, { dur: 0.32, f0: 760, f1: 110, vol: 0.55 }, 0.04);
      tone(d, { dur: 0.45, f0: 1760, f1: 1720, wave: 'sine', vol: 0.07, attack: 0.01 }, 0.05);
    },
    // ---------------------------------------------------------------- V0.12（魅魔）
    // 飛吻：輕輕的一聲「啾」——一個往上滑的短音，前面一點點氣聲
    kiss: function (d) {
      noise(d, { dur: 0.04, f0: 2600, f1: 5200, type: 'bandpass', q: 3, vol: 0.25 });
      tone(d, { dur: 0.09, f0: 900, f1: 2100, wave: 'sine', vol: 0.3, attack: 0.005 }, 0.02);
      tone(d, { dur: 0.16, f0: 2640, f1: 2640, wave: 'sine', vol: 0.07, attack: 0.01 }, 0.08);
    },
    // 被魅惑：三個往上飄的鈴音，尾巴拖著一層發暈的顫音
    charm: function (d) {
      [[1320, 0], [1760, 0.07], [2217, 0.14]].forEach(function (p) { tone(d, { dur: 0.3, f0: p[0], f1: p[0] * 1.01, wave: 'sine', vol: 0.13, attack: 0.006 }, p[1]); });
      tone(d, { dur: 0.5, f0: 660, f1: 700, wave: 'triangle', vol: 0.06, attack: 0.1 }, 0.1);
    },
    // 放出巨口：一口低沉的吸氣，底下一聲悶悶的咕嚕
    mawshot: function (d) {
      noise(d, { dur: 0.22, f0: 260, f1: 1700, type: 'bandpass', q: 1.3, vol: 0.5, attack: 0.05 });
      tone(d, { dur: 0.24, f0: 140, f1: 62, wave: 'sawtooth', vol: 0.2, attack: 0.02 });
    },
    // 巨口咬合：上下兩排牙「喀」地合上，後面一點濕濕的撕咬聲
    mawbite: function (d) {
      clickAt(d, 0, 2600, 4, 0.6); clickAt(d, 0.025, 1700, 4, 0.5);
      tone(d, { dur: 0.09, f0: 240, f1: 80, wave: 'sine', vol: 0.5 });
      noise(d, { dur: 0.09, f0: 900, f1: 260, vol: 0.35 }, 0.03);
    },
    // 升階：一串往上爬的琶音收在一個亮亮的和弦上，底下墊一口往上吸的氣
    stageup: function (d) {
      [[523, 0], [659, 0.06], [784, 0.12], [1047, 0.18], [1319, 0.26]].forEach(function (p) { tone(d, { dur: 0.34, f0: p[0], f1: p[0], wave: 'triangle', vol: 0.14, attack: 0.008 }, p[1]); });
      [1047, 1319, 1568].forEach(function (f) { tone(d, { dur: 0.8, f0: f, f1: f * 1.003, wave: 'sine', vol: 0.08, attack: 0.04 }, 0.34); });
      noise(d, { dur: 0.5, f0: 400, f1: 4200, type: 'bandpass', q: 1.1, vol: 0.3, attack: 0.15 });
    },
    // ---------------------------------------------------------------- V0.16（魔彈射手）
    // 進入瞄準：拉開槍機，魂離開身體的一口氣
    hexaim: function (d) { clickAt(d, 0, 2100, 5, 0.45); clickAt(d, 0.07, 1300, 4, 0.5); noise(d, { dur: 0.42, f0: 300, f1: 1500, type: 'bandpass', q: 1.4, vol: 0.3, attack: 0.18 }, 0.05); tone(d, { dur: 0.5, f0: 330, f1: 495, wave: 'sine', vol: 0.12, attack: 0.15 }, 0.06); },
    // 畫法陣：金屬線一圈一圈亮起來
    hexdraw: function (d) { [[1175, 0], [1397, 0.05], [1760, 0.1]].forEach(function (p) { tone(d, { dur: 0.3, f0: p[0], f1: p[0] * 1.004, wave: 'triangle', vol: 0.11, attack: 0.01 }, p[1]); }); noise(d, { dur: 0.26, f0: 2400, f1: 5200, type: 'bandpass', q: 2.2, vol: 0.13, attack: 0.08 }); },
    // 前搖：越來越高的一聲蓄力（a = 1 是第七發魔彈，短而沉）
    hexcharge: function (d, a) {
      var n = a ? 0.58 : 0.96;
      tone(d, { dur: n, f0: a ? 70 : 110, f1: a ? 260 : 440, wave: 'sawtooth', vol: 0.13, attack: n * 0.7 }); tone(d, { dur: n, f0: a ? 280 : 440, f1: a ? 1120 : 1320, wave: 'sine', vol: 0.12, attack: n * 0.8 });
      noise(d, { dur: n, f0: 500, f1: a ? 5200 : 3600, type: 'bandpass', q: 1.6, vol: 0.26, attack: n * 0.85 });
    },
    // 魔彈射出：一聲又尖又重的槍響，後面拖著火焰劃過空氣的聲音
    hexshot: function (d) { noise(d, { dur: 0.3, f0: 5600, f1: 260, vol: 0.95 }); tone(d, { dur: 0.24, f0: 230, f1: 44, wave: 'sine', vol: 0.8 }); tone(d, { dur: 0.16, f0: 1900, f1: 420, wave: 'triangle', vol: 0.2 }); noise(d, { dur: 0.75, f0: 2600, f1: 500, type: 'bandpass', q: 1.2, vol: 0.28, attack: 0.05 }, 0.06); },
    // 有人靠近本體：一聲靴子踩在地上（只有這個，沒有別的提示）
    // ---- V0.17：所有人的腳步聲（a = 0 一般、1 沉重、2 離地漂浮：衣襬拖過地面）。短而悶，低頻為主，走在一起也不會吵
    foot: function (d, a) {
      var r = 0.9 + Math.random() * 0.2;
      if (a === 2) { noise(d, { dur: 0.13, f0: 900 * r, f1: 500, type: 'bandpass', q: 1.2, vol: 0.3, attack: 0.045 }); return; }
      if (a === 1) { tone(d, { dur: 0.1, f0: 92 * r, f1: 40, wave: 'sine', vol: 1.0 }); noise(d, { dur: 0.06, f0: 620 * r, f1: 200, vol: 0.6 }); return; }
      tone(d, { dur: 0.06, f0: 140 * r, f1: 64, wave: 'sine', vol: 0.75 }); noise(d, { dur: 0.045, f0: 1050 * r, f1: 340, vol: 0.55 });
    },
    // ---- V0.19（環繞世界之蛇）
    // 踹：靴底正中的悶響
    stompkick: function (d) { tone(d, { dur: 0.2, f0: 170, f1: 38, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.08, f0: 2400, f1: 420, vol: 0.8 }); noise(d, { dur: 0.16, f0: 700, f1: 180, vol: 0.5 }, 0.02); },
    // 撞上牆：石頭裂開、碎塊掉下來
    wallslam: function (d) { tone(d, { dur: 0.26, f0: 120, f1: 32, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.22, f0: 3200, f1: 240, vol: 0.9 }); [0.12, 0.19, 0.27, 0.38].forEach(function (at) { clickAt(d, at, 900 + Math.random() * 1400, 3, 0.35); }); },
    // 地底有東西在動：越來越近的低鳴
    tailrumble: function (d) { tone(d, { dur: 0.75, f0: 34, f1: 62, wave: 'sine', vol: 0.9, attack: 0.3 }); noise(d, { dur: 0.7, f0: 120, f1: 420, vol: 0.55, attack: 0.35 }); [0.12, 0.27, 0.4, 0.49].forEach(function (at) { clickAt(d, at, 500 + Math.random() * 700, 2, 0.3); }); },
    // 破土而出：土石炸開，鱗片刮過石頭，最後一陣往上竄的風
    tailrise: function (d) { noise(d, { dur: 0.35, f0: 1800, f1: 160, vol: 0.9 }); tone(d, { dur: 0.4, f0: 58, f1: 112, wave: 'sawtooth', vol: 0.22, attack: 0.08 }); noise(d, { dur: 0.4, f0: 500, f1: 2600, type: 'bandpass', q: 1.6, vol: 0.5, attack: 0.2 }, 0.08); },
    // 砸下：先是空氣被壓開，接著整個地面一沉，水花往外灑
    tailslam: function (d) {
      tone(d, { dur: 0.7, f0: 96, f1: 22, wave: 'sine', vol: 1.3 }); tone(d, { dur: 0.3, f0: 190, f1: 40, wave: 'triangle', vol: 0.7 }); noise(d, { dur: 0.3, f0: 5200, f1: 160, vol: 1 });
      noise(d, { dur: 0.9, f0: 900, f1: 120, vol: 0.55, attack: 0.03 }, 0.06); noise(d, { dur: 0.75, f0: 4200, f1: 1500, type: 'bandpass', q: 0.8, vol: 0.4, attack: 0.08 }, 0.1); tone(d, { dur: 0.6, f0: 48, f1: 26, wave: 'sine', vol: 0.7 }, 0.2);
    },
    // 鱗片剝落、長回來一片
    scalebreak: function (d) { [0, 0.03, 0.065].forEach(function (at) { var f = 1500 + Math.random() * 900; clickAt(d, at, f * 1.5, 6, 0.45); tone(d, { dur: 0.07, f0: f, f1: f * 0.8, wave: 'triangle', vol: 0.2 }, at); }); },
    scaleup: function (d) { tone(d, { dur: 0.09, f0: 880, f1: 1175, wave: 'triangle', vol: 0.13, attack: 0.01 }); },
    // ---- V0.17（皮行者）
    clawrip: function (d, a) { noise(d, { dur: a ? 0.15 : 0.09, f0: 3400, f1: 700, type: 'bandpass', q: 1.4, vol: 0.8 }); tone(d, { dur: 0.08, f0: 210, f1: 80, wave: 'triangle', vol: 0.6 }); if (a) noise(d, { dur: 0.12, f0: 1500, f1: 300, vol: 0.6 }, 0.05); },
    beastrun: function (d) { [0, 0.05, 0.13, 0.18, 0.26, 0.31].forEach(function (at) { tone(d, { dur: 0.05, f0: 150, f1: 60, wave: 'sine', vol: 0.7 }, at); noise(d, { dur: 0.04, f0: 2600, f1: 900, vol: 0.3 }, at); }); tone(d, { dur: 0.35, f0: 120, f1: 74, wave: 'sawtooth', vol: 0.28, attack: 0.05 }); },
    pounce: function (d) { tone(d, { dur: 0.2, f0: 130, f1: 38, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.16, f0: 2000, f1: 260, vol: 0.7 }); noise(d, { dur: 0.1, f0: 3800, f1: 1200, type: 'bandpass', q: 2, vol: 0.4 }, 0.03); },
    skingain: function (d) { noise(d, { dur: 0.3, f0: 600, f1: 2600, type: 'bandpass', q: 2.4, vol: 0.5, attack: 0.08 }); tone(d, { dur: 0.3, f0: 196, f1: 233, wave: 'triangle', vol: 0.3, attack: 0.05 }, 0.12); },
    skinwear: function (d) { [0, 0.11, 0.2, 0.31].forEach(function (at, i) { noise(d, { dur: 0.1, f0: 700 + i * 260, f1: 1500 + i * 200, type: 'bandpass', q: 2.2, vol: 0.5, attack: 0.03 }, at); }); tone(d, { dur: 0.45, f0: 82, f1: 98, wave: 'sine', vol: 0.4, attack: 0.1 }); },
    skindone: function (d) { tone(d, { dur: 0.1, f0: 311, wave: 'triangle', vol: 0.22 }); tone(d, { dur: 0.22, f0: 294, wave: 'triangle', vol: 0.22 }, 0.09); },
    skintear: function (d, a) { noise(d, { dur: 0.22, f0: 2800, f1: 420, type: 'bandpass', q: 1.1, vol: 0.9 }); noise(d, { dur: 0.09, f0: 1200, f1: 3200, type: 'bandpass', q: 2, vol: 0.5 }, 0.08); if (a) tone(d, { dur: 0.3, f0: 280, f1: 90, wave: 'sawtooth', vol: 0.35 }, 0.03); },
    mimiccast: function (d) { [262, 247, 277].forEach(function (f, i) { tone(d, { dur: 0.07, f0: f, f1: f * 0.94, wave: 'triangle', vol: 0.24 }, i * 0.07); }); noise(d, { dur: 0.2, f0: 900, f1: 1900, type: 'bandpass', q: 3, vol: 0.2, attack: 0.05 }); },
    shedscream: function (d) {
      tone(d, { dur: 0.6, f0: 520, f1: 1150, wave: 'sawtooth', vol: 0.34, attack: 0.03 }); tone(d, { dur: 0.6, f0: 554, f1: 1010, wave: 'sawtooth', vol: 0.3, attack: 0.03 });
      noise(d, { dur: 0.55, f0: 3600, f1: 900, type: 'bandpass', q: 1.2, vol: 0.7, attack: 0.02 }); noise(d, { dur: 0.25, f0: 2400, f1: 300, vol: 0.8 }); tone(d, { dur: 0.35, f0: 96, f1: 36, wave: 'sine', vol: 0.9 });
    },
    // ---- V0.45（歌利亞）---- 全部壓在低頻：鐵塊、石頭、胸腔
    goraise: function (d, quick) { var k = quick ? 0.34 : 0.85; noise(d, { dur: k, f0: 1900, f1: 700, type: 'bandpass', q: 5, vol: 0.28, attack: 0.02 }); tone(d, { dur: k, f0: 48, f1: 92, wave: 'sawtooth', vol: 0.2, attack: k * 0.5 }); [0, 0.07, 0.13].forEach(function (at) { clickAt(d, at, 1700 + Math.random() * 900, 7, 0.32); }); noise(d, { dur: k * 0.8, f0: 160, f1: 520, vol: 0.3, attack: k * 0.5 }, 0.05); },
    gocleave: function (d) { noise(d, { dur: 0.34, f0: 170, f1: 1300, type: 'bandpass', q: 0.7, vol: 1, attack: 0.05 }); noise(d, { dur: 0.4, f0: 90, f1: 420, vol: 0.6, attack: 0.06 }); tone(d, { dur: 0.36, f0: 74, f1: 40, wave: 'sine', vol: 0.7, attack: 0.03 }); tone(d, { dur: 0.6, f0: 610, f1: 585, wave: 'triangle', vol: 0.08 }, 0.1); noise(d, { dur: 0.4, f0: 1500, f1: 380, type: 'bandpass', q: 1.4, vol: 0.4 }, 0.13); },
    gohit: function (d) { tone(d, { dur: 0.55, f0: 86, f1: 21, wave: 'sine', vol: 1.4 }); tone(d, { dur: 0.3, f0: 160, f1: 38, wave: 'triangle', vol: 0.8 }); noise(d, { dur: 0.05, f0: 3400, f1: 700, vol: 0.9 }); noise(d, { dur: 0.3, f0: 800, f1: 110, vol: 0.9 }); clickAt(d, 0.02, 420, 2, 1); clickAt(d, 0.05, 260, 2, 0.8); tone(d, { dur: 0.7, f0: 44, f1: 24, wave: 'sine', vol: 0.7 }, 0.08); },
    gobang: function (d) { tone(d, { dur: 0.9, f0: 392, f1: 370, wave: 'triangle', vol: 0.34 }); tone(d, { dur: 0.7, f0: 587, f1: 561, wave: 'triangle', vol: 0.22 }); tone(d, { dur: 0.5, f0: 1330, f1: 1290, wave: 'sine', vol: 0.12 }); noise(d, { dur: 0.06, f0: 4600, f1: 1500, vol: 0.9 }); tone(d, { dur: 0.45, f0: 96, f1: 26, wave: 'sine', vol: 1.2 }); noise(d, { dur: 0.55, f0: 2600, f1: 900, type: 'bandpass', q: 3, vol: 0.32, attack: 0.05 }, 0.06); },
    gocrash: function (d) { tone(d, { dur: 0.45, f0: 104, f1: 24, wave: 'sine', vol: 1.3 }); noise(d, { dur: 0.3, f0: 2600, f1: 170, vol: 1 }); tone(d, { dur: 0.4, f0: 430, f1: 400, wave: 'triangle', vol: 0.16 }); [0.14, 0.2, 0.27, 0.36, 0.45, 0.58].forEach(function (at, i) { clickAt(d, at, 500 + (i * 7 % 4) * 260, 2.5, 0.5 - i * 0.05); }); noise(d, { dur: 0.7, f0: 700, f1: 200, vol: 0.28, attack: 0.05 }, 0.15); },
    goask: function (d) { [330, 440].forEach(function (f, i) { tone(d, { dur: 0.22, f0: f, f1: f, wave: 'triangle', vol: 0.34 }, i * 0.11); }); clickAt(d, 0, 900, 4, 0.5); clickAt(d, 0.11, 1200, 4, 0.5); },
    golift: function (d) { noise(d, { dur: 0.2, f0: 300, f1: 1100, type: 'bandpass', q: 1, vol: 0.6, attack: 0.04 }); tone(d, { dur: 0.22, f0: 70, f1: 120, wave: 'sine', vol: 0.8 }); [0, 0.05].forEach(function (at) { clickAt(d, at, 1500, 6, 0.4); }); },
    gotoss: function (d) { noise(d, { dur: 0.4, f0: 260, f1: 2400, type: 'bandpass', q: 0.8, vol: 0.9, attack: 0.05 }); tone(d, { dur: 0.25, f0: 120, f1: 52, wave: 'sine', vol: 0.9 }); },
    goland: function (d) { tone(d, { dur: 0.45, f0: 110, f1: 26, wave: 'sine', vol: 1.2 }); noise(d, { dur: 0.35, f0: 2200, f1: 150, vol: 0.9 }); [0.1, 0.17, 0.26].forEach(function (at) { clickAt(d, at, 600 + Math.random() * 600, 3, 0.35); }); },
    gogrowl: function (d) { tone(d, { dur: 1.15, f0: 62, f1: 41, wave: 'sawtooth', vol: 0.5, attack: 0.18 }); tone(d, { dur: 1.1, f0: 66, f1: 39, wave: 'sawtooth', vol: 0.42, attack: 0.22 }); tone(d, { dur: 1, f0: 124, f1: 78, wave: 'triangle', vol: 0.24, attack: 0.2 }); noise(d, { dur: 1.1, f0: 210, f1: 120, type: 'bandpass', q: 2.2, vol: 0.9, attack: 0.2 }); for (var i = 0; i < 12; i++) clickAt(d, 0.12 + i * 0.075, 150 + (i & 1) * 40, 1.6, 0.4); },
    gocool: function (d) { noise(d, { dur: 0.9, f0: 3200, f1: 700, type: 'bandpass', q: 0.9, vol: 0.28, attack: 0.05 }); tone(d, { dur: 0.7, f0: 58, f1: 34, wave: 'sine', vol: 0.5 }); [0.2, 0.42, 0.66].forEach(function (at) { clickAt(d, at, 1900, 8, 0.25); }); },
    // ---- V0.50（歌利亞勇士）---- 和歌利亞同一種鐵，再低半個八度、尾音更長
    ticleave: function (d) { noise(d, { dur: 0.5, f0: 120, f1: 1000, type: 'bandpass', q: 0.6, vol: 1.1, attack: 0.05 }); noise(d, { dur: 0.6, f0: 70, f1: 320, vol: 0.8, attack: 0.06 }); tone(d, { dur: 0.5, f0: 58, f1: 30, wave: 'sine', vol: 0.9, attack: 0.03 }); tone(d, { dur: 0.8, f0: 41, f1: 19, wave: 'sine', vol: 1.2 }, 0.16); noise(d, { dur: 0.5, f0: 1500, f1: 90, vol: 0.9 }, 0.16); [0.2, 0.27, 0.35, 0.46, 0.6, 0.78].forEach(function (at, i) { clickAt(d, at, 380 + (i * 7 % 4) * 190, 2.2, 0.7 - i * 0.08); }); },
    tihit: function (d) { tone(d, { dur: 0.8, f0: 70, f1: 17, wave: 'sine', vol: 1.5 }); tone(d, { dur: 0.4, f0: 130, f1: 30, wave: 'triangle', vol: 1 }); noise(d, { dur: 0.06, f0: 3000, f1: 500, vol: 1 }); noise(d, { dur: 0.45, f0: 620, f1: 80, vol: 1 }); [0.02, 0.06, 0.11].forEach(function (at, i) { clickAt(d, at, 340 - i * 70, 2, 1); }); },
    tibury: function (d) { tone(d, { dur: 0.4, f0: 88, f1: 24, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.22, f0: 2400, f1: 200, vol: 0.8 }); tone(d, { dur: 0.9, f0: 233, f1: 221, wave: 'triangle', vol: 0.14 }); clickAt(d, 0, 700, 3, 0.9); },
    tipull: function (d) { noise(d, { dur: 0.32, f0: 700, f1: 1700, type: 'bandpass', q: 6, vol: 0.4, attack: 0.06 }); tone(d, { dur: 0.3, f0: 52, f1: 74, wave: 'sawtooth', vol: 0.24, attack: 0.08 }); [0.05, 0.12, 0.2].forEach(function (at) { clickAt(d, at, 900 + Math.random() * 500, 5, 0.35); }); },
    tifree: function (d) { noise(d, { dur: 0.24, f0: 900, f1: 4200, type: 'bandpass', q: 2.4, vol: 0.6, attack: 0.02 }); tone(d, { dur: 0.8, f0: 330, f1: 322, wave: 'triangle', vol: 0.2 }); [0, 0.05, 0.12].forEach(function (at) { clickAt(d, at, 600 + Math.random() * 600, 3, 0.6); }); },
    tistep: function (d) { tone(d, { dur: 0.3, f0: 62, f1: 23, wave: 'sine', vol: 1 }); noise(d, { dur: 0.12, f0: 420, f1: 90, vol: 0.6 }); clickAt(d, 0.03, 520, 3, 0.3); },
    tiwar: function (d, n) { var f = 55 * Math.pow(2, (n || 1) / 12); tone(d, { dur: 0.7, f0: f, f1: f * 1.5, wave: 'sawtooth', vol: 0.3, attack: 0.05 }); tone(d, { dur: 0.6, f0: f * 2, f1: f * 3, wave: 'triangle', vol: 0.24, attack: 0.08 }); noise(d, { dur: 0.5, f0: 500, f1: 2200, type: 'bandpass', q: 1, vol: 0.3, attack: 0.1 }); },
    // ---- V0.47（樂團指揮）---- 木頭、弦、定音鼓。樂章本身在 public/js/score.js
    // ---- V0.51（女妖）---- 紙的沙沙聲、翅膀、哭聲。wail 的 n = 第幾聲：從一個人慢慢疊成許多人
    dirge: function (d) { var f = 230 + Math.random() * 40; noise(d, { dur: 0.22, f0: 2400, f1: 5200, type: 'bandpass', q: 3.2, vol: 0.2, attack: 0.05 }); noise(d, { dur: 0.09, f0: 3600, f1: 1800, type: 'bandpass', q: 4, vol: 0.18 }, 0.1); tone(d, { dur: 0.24, f0: f, f1: f * 0.88, wave: 'triangle', vol: 0.09, attack: 0.05 }); },
    mothhit: function (d) { noise(d, { dur: 0.05, f0: 3400, f1: 900, type: 'bandpass', q: 1.6, vol: 0.45 }); tone(d, { dur: 0.09, f0: 300, f1: 140, wave: 'sine', vol: 0.35 }); },
    mothland: function (d, n) { var f = 660 * Math.pow(1.26, Math.max(0, (n || 1) - 1)); [0, 0.035, 0.07].forEach(function (at) { noise(d, { dur: 0.02, f0: 5200, f1: 3600, type: 'bandpass', q: 5, vol: 0.22 }, at); }); tone(d, { dur: 0.2, f0: f, f1: f * 0.99, wave: 'sine', vol: 0.12 }, 0.04); },
    mothbloom: function (d) { for (var i = 0; i < 9; i++) noise(d, { dur: 0.05, f0: 3000 + i * 420, f1: 5200 + i * 300, type: 'bandpass', q: 4, vol: 0.24 }, i * 0.045); [880, 1175, 1480, 1760].forEach(function (f, i) { tone(d, { dur: 0.6, f0: f, f1: f * 1.02, wave: 'sine', vol: 0.12, attack: 0.02 }, i * 0.06); }); },
    // ---------------------------------------------------------------- 歌劇院（V0.54）：水晶燈、半邊面具
    lamphit: function (d) { [0, 0.03, 0.07].forEach(function (at, i) { var f = 2600 + Math.random() * 2200; tone(d, { dur: 0.22 - i * 0.04, f0: f, f1: f * 0.985, wave: 'sine', vol: 0.16 }, at); }); noise(d, { dur: 0.05, f0: 7200, f1: 4200, type: 'highpass', vol: 0.12 }); },
    lampcreak: function (d, hard) { var f = 170 + Math.random() * 50; tone(d, { dur: 0.42, f0: f, f1: f * 1.32, wave: 'sawtooth', vol: 0.05, attack: 0.08 }); tone(d, { dur: 0.36, f0: f * 2.02, f1: f * 2.5, wave: 'triangle', vol: 0.05, attack: 0.1 }, 0.05); if (hard) { clickAt(d, 0.12, 1500, 6, 0.35); clickAt(d, 0.3, 1200, 6, 0.3); } for (var i = 0; i < 4; i++) { var g = 3100 + Math.random() * 2600; tone(d, { dur: 0.12, f0: g, f1: g * 0.99, wave: 'sine', vol: 0.05 }, 0.1 + i * 0.08); } },
    lampsnap: function (d) { clickAt(d, 0, 1900, 3, 1.4); clickAt(d, 0.05, 900, 3, 1.1); tone(d, { dur: 0.5, f0: 620, f1: 190, wave: 'sawtooth', vol: 0.16 }, 0.02); noise(d, { dur: 0.18, f0: 5200, f1: 1200, vol: 0.5 }); [0.16, 0.24, 0.33, 0.45].forEach(function (at) { clickAt(d, at, 1500 + Math.random() * 900, 5, 0.6); }); for (var i = 0; i < 8; i++) { var f = 2800 + Math.random() * 3200; tone(d, { dur: 0.2, f0: f, f1: f * 0.985, wave: 'sine', vol: 0.07 }, 0.06 + Math.random() * 0.4); } },
    lampfall: function (d) { clickAt(d, 0, 1300, 3, 1.5); noise(d, { dur: 0.6, f0: 700, f1: 3600, type: 'bandpass', q: 0.8, vol: 0.55, attack: 0.3 }); tone(d, { dur: 0.58, f0: 880, f1: 150, wave: 'triangle', vol: 0.2 }); for (var i = 0; i < 9; i++) clickAt(d, 0.05 + i * 0.055, 1700 + Math.random() * 1500, 6, 0.42); },
    lampcrash: function (d, light) {                       // light = 手機：碎片聲少一半
      tone(d, { dur: 1.1, f0: 92, f1: 22, wave: 'sine', vol: 1.7 }); tone(d, { dur: 0.5, f0: 190, f1: 40, wave: 'square', vol: 0.4 }); noise(d, { dur: 0.32, f0: 9000, f1: 700, vol: 1.5 }); noise(d, { dur: 1.3, f0: 1500, f1: 90, vol: 0.75, attack: 0.01 }, 0.03);
      [523, 811, 1187, 1731].forEach(function (f, i) { tone(d, { dur: 1.5 - i * 0.2, f0: f * 0.7, f1: f * 0.69, wave: 'triangle', vol: 0.16 }, 0.01 * i); });      // 銅環的餘音
      for (var i = 0; i < (light ? 15 : 34); i++) { var at = Math.pow(Math.random(), 1.6) * 2.1, f = 2400 + Math.random() * 5200; tone(d, { dur: 0.09 + Math.random() * 0.2, f0: f, f1: f * 0.97, wave: 'sine', vol: 0.16 * (1 - at / 2.6) }, 0.04 + at); if (i % 3 === 0) noise(d, { dur: 0.05, f0: 8000, f1: 5000, type: 'highpass', vol: 0.2 * (1 - at / 2.6) }, 0.04 + at); }      // 玻璃一片一片落地
    },
    lampdown: function (d) { for (var i = 0; i < 13; i++) clickAt(d, i * 0.27, 760 + (i & 1) * 180, 7, 0.26); tone(d, { dur: 3.4, f0: 96, f1: 74, wave: 'triangle', vol: 0.06, attack: 0.4 }); for (i = 0; i < 9; i++) { var f = 3000 + Math.random() * 2400; tone(d, { dur: 0.24, f0: f, f1: f * 0.99, wave: 'sine', vol: 0.035 }, 0.5 + i * 0.32); } },
    // ---------------------------------------------------------------- 溫迪戈第 4 級（V0.61）：比平常低沉，帶著像呼吸的雜音
    ruincharge: function (d) { tone(d, { dur: 1.1, f0: 34, f1: 62, wave: 'sawtooth', vol: 0.3, attack: 0.5 }); tone(d, { dur: 1.1, f0: 51, f1: 47, wave: 'sine', vol: 0.9, attack: 0.4 }); noise(d, { dur: 0.55, f0: 240, f1: 760, type: 'bandpass', q: 1.6, vol: 0.55, attack: 0.4 }); noise(d, { dur: 0.5, f0: 820, f1: 210, type: 'bandpass', q: 1.6, vol: 0.6, attack: 0.08 }, 0.56); },
    ruinthrow: function (d) { tone(d, { dur: 0.7, f0: 96, f1: 28, wave: 'sawtooth', vol: 0.35 }); noise(d, { dur: 0.6, f0: 1100, f1: 130, type: 'bandpass', q: 0.8, vol: 1, attack: 0.03 }); noise(d, { dur: 0.7, f0: 300, f1: 520, type: 'bandpass', q: 2.4, vol: 0.4, attack: 0.3 }, 0.12); },
    ruinhit: function (d) { tone(d, { dur: 0.42, f0: 130, f1: 26, wave: 'sine', vol: 1.5 }); noise(d, { dur: 0.16, f0: 2600, f1: 240, vol: 1 }); noise(d, { dur: 0.4, f0: 620, f1: 170, type: 'bandpass', q: 2, vol: 0.5, attack: 0.05 }, 0.06); },
    ruinland: function (d) { tone(d, { dur: 1.7, f0: 74, f1: 17, wave: 'sine', vol: 2 }); tone(d, { dur: 0.9, f0: 41, f1: 30, wave: 'sawtooth', vol: 0.4 }, 0.05); noise(d, { dur: 0.5, f0: 1500, f1: 90, vol: 1.3 }); for (var i = 0; i < 6; i++) clickAt(d, 0.1 + i * 0.09, 420 + Math.random() * 500, 3, 0.5); noise(d, { dur: 1, f0: 260, f1: 640, type: 'bandpass', q: 1.8, vol: 0.4, attack: 0.7 }, 0.6); noise(d, { dur: 0.9, f0: 640, f1: 190, type: 'bandpass', q: 1.8, vol: 0.45, attack: 0.08 }, 1.65); },
    ruinback: function (d) { for (var i = 0; i < 4; i++) clickAt(d, i * 0.05, 300 + i * 70, 3, 0.8); tone(d, { dur: 0.6, f0: 30, f1: 104, wave: 'sawtooth', vol: 0.3, attack: 0.2 }); noise(d, { dur: 0.6, f0: 180, f1: 900, type: 'bandpass', q: 1.5, vol: 0.7, attack: 0.35 }); },
    ruingrip: function (d) { [0, 0.03, 0.06].forEach(function (at) { noise(d, { dur: 0.13, f0: 1500, f1: 300, type: 'bandpass', q: 1.8, vol: 0.5, attack: 0.02 }, at); }); tone(d, { dur: 0.25, f0: 110, f1: 46, wave: 'triangle', vol: 0.5 }); },
    // ---------------------------------------------------------------- 戰壕（V0.73）：炮擊、重機槍、遠處的炮聲
    twalarm: function (d) { for (var i = 0; i < 3; i++) { tone(d, { dur: 0.42, f0: 1480, f1: 1400, wave: 'square', vol: 0.06, attack: 0.02 }, i * 0.55); tone(d, { dur: 0.42, f0: 1505, f1: 1420, wave: 'sine', vol: 0.14, attack: 0.02 }, i * 0.55); noise(d, { dur: 0.4, f0: 1700, f1: 1500, type: 'bandpass', q: 7, vol: 0.25, attack: 0.03 }, i * 0.55); } for (i = 0; i < 5; i++) tone(d, { dur: 0.3, f0: 88, f1: 46, wave: 'sine', vol: 0.55 }, 0.5 + i * 0.32 + Math.random() * 0.12); },
    twwhistle: function (d) { var f = 1500 + Math.random() * 500; tone(d, { dur: 1.42, f0: f, f1: f * 0.3, wave: 'sine', vol: 0.3, attack: 0.75 }); tone(d, { dur: 1.42, f0: f * 1.02, f1: f * 0.305, wave: 'triangle', vol: 0.12, attack: 0.9 }); noise(d, { dur: 1.42, f0: 2600, f1: 620, type: 'bandpass', q: 3, vol: 0.34, attack: 1 }); },
    twboom: function (d, far) { if (far) { tone(d, { dur: 0.9, f0: 70, f1: 26, wave: 'sine', vol: 1.3, attack: 0.015 }, 0.05); noise(d, { dur: 0.7, f0: 320, f1: 60, vol: 0.6, attack: 0.02 }, 0.05); return; } tone(d, { dur: 0.8, f0: 130, f1: 24, wave: 'sine', vol: 2 }); noise(d, { dur: 0.16, f0: 5200, f1: 500, vol: 1.6 }); noise(d, { dur: 1, f0: 900, f1: 70, vol: 1.1, attack: 0.01 }, 0.02); for (var i = 0; i < 10; i++) noise(d, { dur: 0.05, f0: 900 + Math.random() * 900, f1: 300, type: 'bandpass', q: 1.4, vol: 0.3 }, 0.28 + Math.random() * 0.75); },
    twgun: function (d) { noise(d, { dur: 0.045, f0: 3800, f1: 700, vol: 0.62 }); tone(d, { dur: 0.06, f0: 210 + Math.random() * 20, f1: 74, wave: 'square', vol: 0.22 }); noise(d, { dur: 0.03, f0: 2400, f1: 1800, type: 'bandpass', q: 5, vol: 0.2 }, 0.022); },
    twhiss: function (d) { noise(d, { dur: 1.5, f0: 6200, f1: 2600, type: 'highpass', vol: 0.5, attack: 0.02 }); noise(d, { dur: 2.2, f0: 3400, f1: 1500, type: 'bandpass', q: 0.9, vol: 0.34, attack: 0.1 }, 0.1); clickAt(d, 0, 900, 4, 1); clickAt(d, 0.09, 620, 4, 0.8); tone(d, { dur: 0.3, f0: 190, f1: 90, wave: 'triangle', vol: 0.3 }); },
    twcool: function (d) { [0, 0.09, 0.2].forEach(function (at, i) { clickAt(d, at, [700, 1100, 1700][i], 4, 0.8); }); tone(d, { dur: 0.16, f0: 420, f1: 620, wave: 'triangle', vol: 0.12 }, 0.2); },
    twmount: function (d, on) { clickAt(d, 0, on ? 520 : 760, 3, 1); clickAt(d, on ? 0.13 : 0.08, on ? 1300 : 480, 4, 0.8); if (on) { clickAt(d, 0.3, 900, 3, 1); noise(d, { dur: 0.1, f0: 2200, f1: 900, type: 'bandpass', q: 2, vol: 0.4 }, 0.28); } },
    twsnag: function (d) { [0, 0.03].forEach(function (at) { noise(d, { dur: 0.05, f0: 4200, f1: 2600, type: 'bandpass', q: 6, vol: 0.4 }, at); }); tone(d, { dur: 0.12, f0: 1900 + Math.random() * 500, f1: 1700, wave: 'triangle', vol: 0.05 }); },
    twfar: function (d) { var n = 1 + (Math.random() * 3 | 0); for (var i = 0; i < n; i++) { var at = i * (0.25 + Math.random() * 0.4); tone(d, { dur: 1.1, f0: 58 + Math.random() * 14, f1: 28, wave: 'sine', vol: 0.5, attack: 0.05 }, at); noise(d, { dur: 0.9, f0: 190, f1: 60, vol: 0.28, attack: 0.06 }, at); } },
    twflare: function (d) { tone(d, { dur: 0.16, f0: 240, f1: 90, wave: 'sine', vol: 0.4 }); noise(d, { dur: 1.3, f0: 900, f1: 2600, type: 'bandpass', q: 2.4, vol: 0.16, attack: 0.5 }, 0.05); noise(d, { dur: 2.2, f0: 5200, f1: 4200, type: 'highpass', vol: 0.05, attack: 0.3 }, 1.3); },
    // ---------------------------------------------------------------- 東京（V0.60）：末班電車、墜落、街道
    tkchime: function (d) { [0, 0.42, 0.84, 1.26, 1.9, 2.32, 2.74].forEach(function (at, i) { var f = [784, 988, 880, 659, 784, 988, 1175][i]; tone(d, { dur: 0.5, f0: f, f1: f * 0.998, wave: 'triangle', vol: 0.22, attack: 0.01 }, at); tone(d, { dur: 0.4, f0: f * 2, f1: f * 1.99, wave: 'sine', vol: 0.07 }, at); }); for (var i = 0; i < 10; i++) { tone(d, { dur: 0.16, f0: i & 1 ? 620 : 740, f1: i & 1 ? 620 : 740, wave: 'square', vol: 0.05 }, 3.1 + i * 0.18); } noise(d, { dur: 4.8, f0: 60, f1: 260, vol: 0.7, attack: 3.6 }); },
    tkarrive: function (d) { noise(d, { dur: 0.5, f0: 1600, f1: 260, vol: 1.6, attack: 0.02 }); tone(d, { dur: 0.7, f0: 120, f1: 44, wave: 'sine', vol: 1.3 }); tone(d, { dur: 1, f0: 2300, f1: 1500, wave: 'sawtooth', vol: 0.05, attack: 0.05 }, 0.08); for (var i = 0; i < 6; i++) clickAt(d, i * 0.07, 380, 2, 1); noise(d, { dur: 0.7, f0: 5200, f1: 2600, type: 'highpass', vol: 0.18 }, 0.55); },
    tkdoor: function (d, shut) { noise(d, { dur: 0.32, f0: shut ? 1800 : 3600, f1: shut ? 3600 : 1500, type: 'bandpass', q: 0.8, vol: 0.5, attack: 0.03 }); clickAt(d, 0.3, 320, 2, 1.1); [0, 0.14].forEach(function (at) { tone(d, { dur: 0.13, f0: shut ? 660 : 880, f1: shut ? 660 : 880, wave: 'triangle', vol: 0.16 }, at); }); },
    tkdepart: function (d) { tone(d, { dur: 2.2, f0: 70, f1: 420, wave: 'sawtooth', vol: 0.1, attack: 0.3 }); noise(d, { dur: 2.4, f0: 220, f1: 1500, type: 'bandpass', q: 0.6, vol: 1, attack: 0.7 }); for (var i = 0; i < 12; i++) clickAt(d, 0.5 + i * (0.2 - i * 0.008), 300, 2, 0.7); },
    tkfall: function (d) { tone(d, { dur: 0.95, f0: 900, f1: 120, wave: 'triangle', vol: 0.16, attack: 0.03 }); noise(d, { dur: 0.95, f0: 2600, f1: 300, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.05 }); },
    tkthud: function (d, far) { if (far) { tone(d, { dur: 0.7, f0: 66, f1: 28, wave: 'sine', vol: 1.1 }, 0.05); noise(d, { dur: 0.5, f0: 240, f1: 60, vol: 0.4 }, 0.05); return; } tone(d, { dur: 0.9, f0: 104, f1: 24, wave: 'sine', vol: 2 }); noise(d, { dur: 0.3, f0: 3200, f1: 180, vol: 1.7 }); noise(d, { dur: 0.9, f0: 700, f1: 60, vol: 0.7 }, 0.04); for (var i = 0; i < 9; i++) clickAt(d, 0.08 + Math.random() * 0.6, 500 + Math.random() * 1600, 4, 0.4); },
    tkding: function (d) { tone(d, { dur: 0.7, f0: 1320, f1: 1318, wave: 'sine', vol: 0.18 }); tone(d, { dur: 0.9, f0: 1056, f1: 1054, wave: 'sine', vol: 0.16 }, 0.2); },
    tkstep: function (d) { for (var i = 0; i < 4; i++) { clickAt(d, i * 0.09, 260 + i * 30, 3, 0.6); noise(d, { dur: 0.05, f0: 900, f1: 300, vol: 0.25 }, i * 0.09); } },
    tkcar: function (d) { noise(d, { dur: 2.6, f0: 240, f1: 900, type: 'bandpass', q: 0.6, vol: 0.6, attack: 1.1 }); noise(d, { dur: 2.2, f0: 3200, f1: 2200, type: 'highpass', vol: 0.12, attack: 0.9 }); if (Math.random() < 0.18) [0, 0.22].forEach(function (at) { tone(d, { dur: 0.14, f0: 415, f1: 415, wave: 'square', vol: 0.07 }, 0.8 + at); }); },
    tkdrip: function (d) { [0, 0.16, 0.3].forEach(function (at, i) { tone(d, { dur: 0.12, f0: 1500 - i * 180, f1: 900, wave: 'sine', vol: 0.14 / (i + 1) }, at); }); },
    // 街上的廣告音樂：四面螢幕各一小段（自己編的）
    tkjingle: function (d, n) { var m = [[0, 4, 7, 12, 7, 12, 16], [7, 5, 4, 0, 4, 5, 7], [0, 0, 7, 5, 7, 9, 7], [12, 11, 7, 4, 5, 9, 12]][n || 0], b = [523, 440, 587, 494][n || 0], w = ['square', 'triangle', 'square', 'triangle'][n || 0]; m.forEach(function (s, i) { var f = b * Math.pow(2, s / 12); tone(d, { dur: 0.17, f0: f, f1: f, wave: w, vol: 0.055 }, i * 0.16); if (i % 2 === 0) tone(d, { dur: 0.2, f0: b / 2, f1: b / 2, wave: 'triangle', vol: 0.07 }, i * 0.16); }); },
    tkbell: function (d) { for (var i = 0; i < 9; i++) { var f = 1900 + Math.random() * 700; tone(d, { dur: 0.16, f0: f, f1: f * 0.98, wave: 'sine', vol: 0.14 }, i * 0.05 + Math.random() * 0.02); } tone(d, { dur: 1.3, f0: 2093, f1: 2088, wave: 'sine', vol: 0.1 }, 0.42); },
    maskon: function (d) { tone(d, { dur: 0.5, f0: 392, f1: 390, wave: 'triangle', vol: 0.16, attack: 0.02 }); tone(d, { dur: 0.55, f0: 466, f1: 464, wave: 'triangle', vol: 0.12, attack: 0.02 }, 0.07); tone(d, { dur: 0.7, f0: 587, f1: 585, wave: 'sine', vol: 0.12, attack: 0.03 }, 0.15); clickAt(d, 0, 2100, 5, 0.4); },
    maskhit: function (d) { clickAt(d, 0, 2500 + Math.random() * 500, 5, 0.55); tone(d, { dur: 0.08, f0: 1250, f1: 900, wave: 'triangle', vol: 0.12 }); },
    maskoff: function (d) { clickAt(d, 0, 3300, 4, 1); clickAt(d, 0.04, 2300, 5, 0.8); noise(d, { dur: 0.14, f0: 6000, f1: 1900, vol: 0.45 }); [0.07, 0.13, 0.2, 0.29].forEach(function (at) { tone(d, { dur: 0.12, f0: 1900 + Math.random() * 1200, f1: 1500, wave: 'triangle', vol: 0.12 }, at); }); },
    mothburst: function (d, n) { var k = 1 + Math.min(4, n || 0) * 0.12; noise(d, { dur: 0.3, f0: 2600 * k, f1: 260, vol: 0.7, attack: 0.003 }); tone(d, { dur: 0.26, f0: 150 * k, f1: 44, wave: 'sine', vol: 0.8 }); [0.02, 0.06, 0.1, 0.15, 0.21].forEach(function (at, i) { clickAt(d, at, 3800 - i * 420, 6, 0.36); }); tone(d, { dur: 0.4, f0: 233 * k, f1: 220 * k, wave: 'triangle', vol: 0.13 }, 0.03); },
    blackswarm: function (d) { for (var i = 0; i < 10; i++) noise(d, { dur: 0.045, f0: 1400 + (i * 370) % 1500, f1: 900, type: 'bandpass', q: 3, vol: 0.3 }, i * 0.024); tone(d, { dur: 0.36, f0: 98, f1: 147, wave: 'triangle', vol: 0.3, attack: 0.1 }); },
    whiteswarm: function (d) { for (var i = 0; i < 12; i++) noise(d, { dur: 0.05, f0: 3200 + (i * 610) % 2600, f1: 5600, type: 'bandpass', q: 3.4, vol: 0.24 }, i * 0.028); tone(d, { dur: 0.5, f0: 587, f1: 784, wave: 'sine', vol: 0.16, attack: 0.08 }); tone(d, { dur: 0.5, f0: 880, f1: 1175, wave: 'sine', vol: 0.09, attack: 0.1 }, 0.05); },
    keen: function (d) { [0, 0.26, 0.5, 0.7].forEach(function (at, i) { noise(d, { dur: 0.16, f0: 1500, f1: 3200, type: 'bandpass', q: 2, vol: 0.2, attack: 0.08 }, at); tone(d, { dur: 0.22, f0: 330 + i * 34, f1: 294 + i * 34, wave: 'triangle', vol: 0.2, attack: 0.05 }, at); }); tone(d, { dur: 1, f0: 165, f1: 330, wave: 'sine', vol: 0.22, attack: 0.7 }); },
    wail: function (d, n) { n = Math.max(1, Math.min(5, n || 1)); var V = [1, 0.75, 1.19, 0.5, 1.5, 0.89, 1.33, 0.667, 1.06], c = [1, 3, 5, 7, 9][n - 1], i, f, at, v; for (i = 0; i < c; i++) { f = 640 * V[i]; at = i * 0.045 + (i % 2) * 0.03; v = 0.26 / Math.sqrt(c); tone(d, { dur: 0.34, f0: f * 0.82, f1: f * 1.24, wave: 'triangle', vol: v, attack: 0.07 }, at); tone(d, { dur: 0.72, f0: f * 1.24, f1: f * 0.66, wave: 'triangle', vol: v, attack: 0.05 }, at + 0.26); tone(d, { dur: 0.6, f0: f * 2.5, f1: f * 1.3, wave: 'sine', vol: v * 0.3, attack: 0.08 }, at + 0.28); } noise(d, { dur: 0.95, f0: 900, f1: 2600, type: 'bandpass', q: 1.1, vol: 0.26 + n * 0.05, attack: 0.18 }); tone(d, { dur: 0.7, f0: 82, f1: 52, wave: 'sine', vol: 0.45 }); },
    teardrop: function (d) { tone(d, { dur: 0.16, f0: 1320, f1: 660, wave: 'sine', vol: 0.3 }); tone(d, { dur: 0.3, f0: 1760, f1: 1740, wave: 'sine', vol: 0.12 }, 0.08); noise(d, { dur: 0.18, f0: 2600, f1: 4200, type: 'bandpass', q: 3, vol: 0.14, attack: 0.04 }, 0.14); },
    // ---- V0.65（利刃）---- 國度湧出來、刀倒下、被清掉一塊、憑空出現（很短的一聲，沒有移動的聲音）、寫上一行算式（a = 第幾行，越多越高）、坍縮、子彈被吃掉
    realmopen: function (d) { noise(d, { dur: 0.22, f0: 1600, f1: 90, vol: 0.7, attack: 0.002 }); tone(d, { dur: 1.5, f0: 70, f1: 28, wave: 'sine', vol: 0.95, attack: 0.06 }); noise(d, { dur: 1.2, f0: 120, f1: 620, type: 'lowpass', q: 1.2, vol: 0.55, attack: 0.25 }, 0.05); tone(d, { dur: 1.1, f0: 47, f1: 44, wave: 'sawtooth', vol: 0.14, attack: 0.3 }, 0.1); },
    realmfall: function (d) { clickAt(d, 0.3, 2100, 9, 0.7); tone(d, { dur: 0.7, f0: 1480, f1: 1440, wave: 'triangle', vol: 0.22 }, 0.3); tone(d, { dur: 0.5, f0: 2230, f1: 2210, wave: 'sine', vol: 0.12 }, 0.3); noise(d, { dur: 1.2, f0: 500, f1: 90, type: 'lowpass', q: 0.8, vol: 0.4, attack: 0.3 }, 0.35); },
    realmcut: function (d) { noise(d, { dur: 0.3, f0: 900, f1: 3800, type: 'bandpass', q: 1.2, vol: 0.4, attack: 0.02 }); },
    hop: function (d) { clickAt(d, 0, 320, 3, 0.9); tone(d, { dur: 0.035, f0: 90, f1: 90, wave: 'square', vol: 0.4 }); clickAt(d, 0.03, 2600, 8, 0.35); },
    eqn: function (d, a) { var i; for (i = 0; i < 4; i++) clickAt(d, i * 0.032, 2400 + (a || 1) * 260 + i * 130, 7, 0.3); tone(d, { dur: 0.12, f0: 180 + (a || 1) * 40, f1: 170 + (a || 1) * 40, wave: 'triangle', vol: 0.14 }); },
    fold: function (d) { noise(d, { dur: 0.3, f0: 260, f1: 3600, type: 'bandpass', q: 1.1, vol: 0.5, attack: 0.2 }); tone(d, { dur: 0.5, f0: 120, f1: 30, wave: 'sine', vol: 1 }, 0.26); noise(d, { dur: 0.16, f0: 1400, f1: 80, vol: 0.7, attack: 0.002 }, 0.27); },
    gulp1: function (d) { tone(d, { dur: 0.09, f0: 420, f1: 90, wave: 'sine', vol: 0.3 }); },
    // ---- V0.68（如意）---- 古琴：一聲撥弦 = 幾個泛音一起亮、各自慢慢暗下去，前面一點指甲碰弦的雜音。寶珠（五聲往上）、免疫的水滴、斷弦、反彈、寶珠碎、肝腸寸斷的底音、崩斷的第 a 根弦
    rypearl: function (d) { [147, 196, 220, 294, 392].forEach(function (f, i) { qin(d, f, i * 0.085, 1.5, 0.34); }); qin(d, 588, 0.5, 1.8, 0.16); },
    stgqin1: function (d) { qin(d, 147, 0, 2.2, 0.5); qin(d, 220, 0.03, 1.8, 0.16); },
    stgqin2: function (d) { qin(d, 196, 0, 2, 0.46); qin(d, 294, 0.03, 1.6, 0.14); },      // 選角動畫裡一根根亮起來的弦
    rybless: function (d) { qin(d, 294, 0, 1.6, 0.3); qin(d, 440, 0.09, 1.6, 0.24); tone(d, { dur: 1.1, f0: 587, f1: 590, wave: 'sine', vol: 0.1, attack: 0.2 }, 0.14); },      // 高山流水落到身上
    rywave: function (d) { tone(d, { dur: 0.22, f0: 620, f1: 980, wave: 'sine', vol: 0.2 }); tone(d, { dur: 0.4, f0: 440, f1: 430, wave: 'sine', vol: 0.12, attack: 0.03 }, 0.05); },
    rysnap: function (d) { qin(d, 196, 0, 0.3, 0.5); noise(d, { dur: 0.05, f0: 5200, f1: 1400, type: 'bandpass', q: 1.5, vol: 0.7, attack: 0.001 }, 0.1); tone(d, { dur: 0.34, f0: 520, f1: 90, wave: 'triangle', vol: 0.4, attack: 0.001 }, 0.1); qin(d, 98, 0.12, 1.8, 0.3); },
    ryback: function (d) { qin(d, 440, 0, 0.5, 0.36); tone(d, { dur: 0.12, f0: 1300, f1: 700, wave: 'triangle', vol: 0.16 }); },
    rybreak: function (d) { [2093, 2794, 3520, 4186].forEach(function (f, i) { tone(d, { dur: 0.5 - i * 0.07, f0: f, f1: f * 0.995, wave: 'sine', vol: 0.2 - i * 0.03, attack: 0.001 }, i * 0.028); }); noise(d, { dur: 0.05, f0: 7600, f1: 3200, type: 'highpass', vol: 0.3, attack: 0.001 }); },
    ryrend: function (d) { qin(d, 73.4, 0, 2.6, 0.7); qin(d, 110, 0.03, 2.4, 0.4); tone(d, { dur: 1, f0: 110, f1: 440, wave: 'sine', vol: 0.12, attack: 0.7 }); qin(d, 147, 0.92, 2.8, 0.4); },
    rystring: function (d, a) { var f = [294, 262, 220, 196, 165, 147, 110][a || 0]; qin(d, f, 0, 0.9, 0.42); noise(d, { dur: 0.03, f0: 5600, f1: 2000, type: 'bandpass', q: 1.4, vol: 0.4, attack: 0.001 }); tone(d, { dur: 0.16, f0: f * 2.4, f1: f * 0.7, wave: 'triangle', vol: 0.18, attack: 0.001 }); },
    // ---- V0.71（傷害控制）---- 電擊（一串劈啪加高壓的嗡聲）、抓住、處決的每一下（a = 第幾下，越來越急）、匕首釘進去、免疫（短短一聲鈴）、打開醫療包、治療、倒下
    dczap: function (d) { tone(d, { dur: 0.5, f0: 120, f1: 116, wave: 'sawtooth', vol: 0.42, attack: 0.004 }); tone(d, { dur: 0.46, f0: 240, f1: 236, wave: 'square', vol: 0.16, attack: 0.004 }); [0, 0.035, 0.08, 0.11, 0.17, 0.24, 0.29, 0.37, 0.43].forEach(function (at, i) { noise(d, { dur: 0.03, f0: 9000 - i * 500, f1: 2600, type: 'highpass', vol: 0.75 - i * 0.05, attack: 0.001 }, at); clickAt(d, at + 0.008, 2400 + (i % 3) * 900, 4, 0.5); }); tone(d, { dur: 0.1, f0: 1800, f1: 260, wave: 'square', vol: 0.3, attack: 0.001 }); },
    dcgrab: function (d) { tone(d, { dur: 0.22, f0: 150, f1: 62, wave: 'triangle', vol: 0.8 }); noise(d, { dur: 0.1, f0: 1400, f1: 300, vol: 0.6, attack: 0.001 }); tone(d, { dur: 0.7, f0: 311, f1: 308, wave: 'sine', vol: 0.22, attack: 0.02 }, 0.04); tone(d, { dur: 0.7, f0: 330, f1: 327, wave: 'sine', vol: 0.16, attack: 0.02 }, 0.04); },
    dcchop: function (d, a) { var q = (a || 0) % 4; whoosh(d, 0.07, 500 + q * 160, 3200 + q * 400, 0.5, 1.6); noise(d, { dur: 0.05, f0: 4200 - q * 400, f1: 700, vol: 0.55, attack: 0.001 }, 0.02); tone(d, { dur: 0.1, f0: 190 - q * 18, f1: 60, wave: 'sine', vol: 0.75 }, 0.02); },
    dcstick: function (d) { noise(d, { dur: 0.03, f0: 7200, f1: 2200, type: 'highpass', vol: 0.5, attack: 0.001 }); tone(d, { dur: 0.07, f0: 300, f1: 110, wave: 'triangle', vol: 0.5 }); },
    dcimm: function (d) { tone(d, { dur: 0.34, f0: 1244, f1: 1240, wave: 'sine', vol: 0.22, attack: 0.002 }); tone(d, { dur: 0.2, f0: 1865, f1: 1860, wave: 'sine', vol: 0.09, attack: 0.002 }); },
    dcopen: function (d) { clickAt(d, 0, 1800, 5, 0.5); clickAt(d, 0.05, 2600, 5, 0.4); noise(d, { dur: 0.3, f0: 2400, f1: 5200, type: 'bandpass', q: 1.4, vol: 0.28, attack: 0.05 }, 0.1); },
    dcheal: function (d) { [523, 659, 784].forEach(function (f, i) { tone(d, { dur: 0.4, f0: f, f1: f, wave: 'sine', vol: 0.3, attack: 0.008 }, i * 0.07); }); noise(d, { dur: 0.12, f0: 3000, f1: 1200, vol: 0.2 }); },
    dcfall: function (d) { tone(d, { dur: 0.18, f0: 110, f1: 44, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.16, f0: 600, f1: 160, vol: 0.4 }); [0.06, 0.15, 0.21].forEach(function (at, i) { tone(d, { dur: 0.16, f0: 1480 - i * 160, f1: 1440 - i * 160, wave: 'triangle', vol: 0.18 - i * 0.04, attack: 0.001 }, at); }); },
    // ---- V0.67（禁軍）---- 揮鐧、鐧砸中在上面（SWING / MELEE）。這一排：盾擋下投射物、傷害壓到上限（沉悶的金屬聲）、牢不可破、衝到隊友面前、盾擊、蓄力（鐧在地上拖、越來越高的鳴聲）、
    //   蓄滿、放下、衝出去、掃中（a = 幾個人）、砸地、沉重的一步、暴怒
    igblock: function (d) { tone(d, { dur: 0.2, f0: 420, f1: 300, wave: 'square', vol: 0.22 }); tone(d, { dur: 0.42, f0: 1180, f1: 1150, wave: 'sine', vol: 0.16 }); tone(d, { dur: 0.16, f0: 170, f1: 90, wave: 'triangle', vol: 0.5 }); noise(d, { dur: 0.04, f0: 3400, f1: 1000, vol: 0.4, attack: 0.001 }); },
    igcap: function (d) { tone(d, { dur: 0.24, f0: 150, f1: 74, wave: 'triangle', vol: 0.8 }); tone(d, { dur: 0.13, f0: 250, f1: 190, wave: 'square', vol: 0.18 }); noise(d, { dur: 0.07, f0: 900, f1: 250, vol: 0.5, attack: 0.001 }); clickAt(d, 0.03, 2100, 6, 0.22); },
    igbastion: function (d) { [0, 0.06, 0.13].forEach(function (at, i) { clickAt(d, at, 900 - i * 180, 3, 0.9); tone(d, { dur: 0.14, f0: 200 - i * 30, f1: 90, wave: 'triangle', vol: 0.5 }, at); }); tone(d, { dur: 0.7, f0: 392, f1: 388, wave: 'sine', vol: 0.2, attack: 0.01 }, 0.13); tone(d, { dur: 0.7, f0: 196, f1: 194, wave: 'triangle', vol: 0.3, attack: 0.01 }, 0.13); },
    igdash: function (d) { whoosh(d, 0.26, 200, 1500, 0.7, 0.9); [0, 0.09, 0.18].forEach(function (at) { tone(d, { dur: 0.1, f0: 110, f1: 45, wave: 'sine', vol: 0.8 }, at); }); },
    igbash: function (d) { tone(d, { dur: 0.18, f0: 180, f1: 60, wave: 'sine', vol: 1 }); tone(d, { dur: 0.16, f0: 520, f1: 380, wave: 'square', vol: 0.18 }); noise(d, { dur: 0.08, f0: 1600, f1: 300, vol: 0.6, attack: 0.001 }); },
    igwind: function (d) { noise(d, { dur: 1.5, f0: 700, f1: 2400, type: 'bandpass', q: 2.4, vol: 0.3, attack: 0.3 }); tone(d, { dur: 1.55, f0: 46, f1: 92, wave: 'sawtooth', vol: 0.18, attack: 0.5 }); [0.1, 0.42, 0.7, 0.95, 1.15, 1.32].forEach(function (at, i) { clickAt(d, at, 1500 + i * 220, 5, 0.3); }); },
    igfull: function (d) { tone(d, { dur: 0.5, f0: 587, f1: 580, wave: 'triangle', vol: 0.3 }); tone(d, { dur: 0.3, f0: 98, f1: 70, wave: 'sine', vol: 0.9 }); clickAt(d, 0, 2600, 5, 0.6); },
    igdrop: function (d) { tone(d, { dur: 0.18, f0: 130, f1: 60, wave: 'triangle', vol: 0.5 }); clickAt(d, 0.05, 700, 3, 0.5); },
    igrush: function (d) { noise(d, { dur: 0.9, f0: 160, f1: 900, type: 'bandpass', q: 0.8, vol: 0.9, attack: 0.1 }); tone(d, { dur: 0.9, f0: 42, f1: 78, wave: 'sawtooth', vol: 0.3, attack: 0.08 }); tone(d, { dur: 0.3, f0: 110, f1: 34, wave: 'sine', vol: 1 }); whoosh(d, 0.5, 140, 1100, 0.7, 0.8, 0.2); },
    igsweep: function (d, a) { tone(d, { dur: 0.42, f0: 105, f1: 26, wave: 'sine', vol: 1.25 }); noise(d, { dur: 0.2, f0: 2600, f1: 160, vol: 1, attack: 0.001 }); tone(d, { dur: 0.5, f0: 330, f1: 300, wave: 'square', vol: 0.16 }); tone(d, { dur: 0.6, f0: 880, f1: 860, wave: 'triangle', vol: 0.12 }); if (a > 1) tone(d, { dur: 0.3, f0: 80, f1: 24, wave: 'sine', vol: 1 }, 0.06); },
    igslam: function (d) { tone(d, { dur: 0.7, f0: 90, f1: 20, wave: 'sine', vol: 1.4 }); noise(d, { dur: 0.5, f0: 1400, f1: 70, vol: 1, attack: 0.002 }); noise(d, { dur: 0.9, f0: 420, f1: 60, vol: 0.5, attack: 0.05 }, 0.1); tone(d, { dur: 0.5, f0: 260, f1: 220, wave: 'square', vol: 0.14 }); [0.18, 0.27, 0.4, 0.52].forEach(function (at) { clickAt(d, at, 500 + at * 300, 2, 0.5); }); },
    igstep: function (d) { tone(d, { dur: 0.2, f0: 82, f1: 30, wave: 'sine', vol: 1 }); noise(d, { dur: 0.12, f0: 700, f1: 120, vol: 0.5 }); clickAt(d, 0.02, 1100, 4, 0.2); },
    igrage: function (d) { tone(d, { dur: 0.9, f0: 58, f1: 96, wave: 'sawtooth', vol: 0.5, attack: 0.12 }); tone(d, { dur: 0.8, f0: 87, f1: 130, wave: 'sawtooth', vol: 0.3, attack: 0.14 }); noise(d, { dur: 0.9, f0: 500, f1: 2600, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.25 }); tone(d, { dur: 0.35, f0: 120, f1: 34, wave: 'sine', vol: 1.1 }, 0.05); [0.5, 0.78].forEach(function (at) { tone(d, { dur: 0.16, f0: 66, f1: 40, wave: 'sine', vol: 1 }, at); }); },
    // V0.68.1：舉起鐧、擲出、落地、拔起來飛回；踏地、撞上；龍首抬起、龍吼；鎖血的低吼、逆鱗
    igcanewind: function (d) { noise(d, { dur: 0.9, f0: 320, f1: 1500, type: 'bandpass', q: 2, vol: 0.25, attack: 0.3 }); tone(d, { dur: 1, f0: 70, f1: 140, wave: 'triangle', vol: 0.3, attack: 0.4 }); clickAt(d, 0.02, 1300, 5, 0.3); },
    igcane: function (d) { whoosh(d, 0.4, 240, 2600, 0.9, 1); tone(d, { dur: 0.3, f0: 150, f1: 48, wave: 'sine', vol: 1 }); tone(d, { dur: 0.45, f0: 740, f1: 520, wave: 'triangle', vol: 0.16, attack: 0.02 }); },
    igcaneland: function (d) { tone(d, { dur: 0.5, f0: 100, f1: 26, wave: 'sine', vol: 1.3 }); noise(d, { dur: 0.3, f0: 1800, f1: 90, vol: 0.9, attack: 0.001 }); tone(d, { dur: 0.6, f0: 494, f1: 486, wave: 'triangle', vol: 0.24 }); clickAt(d, 0.14, 620, 2, 0.5); clickAt(d, 0.24, 480, 2, 0.4); },
    igcaneback: function (d) { tone(d, { dur: 0.25, f0: 330, f1: 620, wave: 'triangle', vol: 0.24 }); [0.08, 0.24, 0.4, 0.56].forEach(function (at) { whoosh(d, 0.15, 400, 1500, 0.9, 0.4, at); }); },
    iglean: function (d) { tone(d, { dur: 0.3, f0: 96, f1: 24, wave: 'sine', vol: 1.4 }); noise(d, { dur: 0.16, f0: 900, f1: 90, vol: 0.9, attack: 0.001 }); whoosh(d, 0.2, 200, 1300, 0.8, 0.8, 0.06); },
    igleanhit: function (d) { tone(d, { dur: 0.45, f0: 130, f1: 24, wave: 'sine', vol: 1.5 }); noise(d, { dur: 0.1, f0: 3200, f1: 240, vol: 1, attack: 0.001 }); tone(d, { dur: 0.22, f0: 290, f1: 210, wave: 'square', vol: 0.22 }); noise(d, { dur: 0.35, f0: 500, f1: 70, vol: 0.6, attack: 0.01 }, 0.05); },
    igdrgup: function (d) { tone(d, { dur: 0.55, f0: 40, f1: 88, wave: 'sawtooth', vol: 0.45, attack: 0.3 }); noise(d, { dur: 0.55, f0: 200, f1: 1700, type: 'bandpass', q: 1.2, vol: 0.5, attack: 0.35 }); [0.1, 0.22, 0.34, 0.43].forEach(function (at, i) { clickAt(d, at, 420 + i * 60, 2, 0.45); }); },
    igroar: function (d) { tone(d, { dur: 1.1, f0: 150, f1: 58, wave: 'sawtooth', vol: 0.75, attack: 0.03 }); tone(d, { dur: 1, f0: 226, f1: 84, wave: 'sawtooth', vol: 0.45, attack: 0.04 }); tone(d, { dur: 0.9, f0: 61, f1: 36, wave: 'square', vol: 0.3, attack: 0.02 }); noise(d, { dur: 1.1, f0: 2400, f1: 380, type: 'bandpass', q: 0.7, vol: 1, attack: 0.04 }); tone(d, { dur: 0.5, f0: 100, f1: 22, wave: 'sine', vol: 1.3 }); },
    iggrowl: function (d) { tone(d, { dur: 0.9, f0: 74, f1: 46, wave: 'sawtooth', vol: 0.6, attack: 0.08 }); tone(d, { dur: 0.85, f0: 79, f1: 50, wave: 'sawtooth', vol: 0.45, attack: 0.08 }); noise(d, { dur: 0.8, f0: 420, f1: 200, type: 'bandpass', q: 1.4, vol: 0.6, attack: 0.1 }); [0.02, 0.3].forEach(function (at) { tone(d, { dur: 0.16, f0: 64, f1: 38, wave: 'sine', vol: 1.1 }, at); }); },
    igscale: function (d) { tone(d, { dur: 0.35, f0: 210, f1: 560, wave: 'sawtooth', vol: 0.25, attack: 0.02 }); tone(d, { dur: 0.5, f0: 932, f1: 920, wave: 'triangle', vol: 0.2 }, 0.06); clickAt(d, 0, 1900, 6, 0.5); tone(d, { dur: 0.22, f0: 98, f1: 50, wave: 'sine', vol: 0.9 }); },
    // ---- V0.66（月面騎士）---- 揮劍、劍砍中在上面（SWING / MELEE）。這一排：盾擋下普攻、吸收法術（a = 吸收多少，越多越低）、進入混濁、混濁結束、月長石擋下控制、
    //   光澤不夠、強光、施法被打斷、躍起、落地（a = 1 有鎖定到人）、連擊沒打到的破風和六下（a = 第幾下：斬、斬、肘、膝、反手斬、迴旋踢——越後面越重）、
    //   抽槍展開、收槍、擲出、穿牆、貫穿、化成月光、被瞄準線掃到的低鳴
    lkblock: function (d) { tone(d, { dur: 0.12, f0: 620, f1: 380, wave: 'square', vol: 0.26 }); tone(d, { dur: 0.16, f0: 240, f1: 150, wave: 'triangle', vol: 0.4 }); noise(d, { dur: 0.04, f0: 3000, f1: 900, vol: 0.4 }); },
    lkabsorb: function (d, a) { var f = 990 - Math.min(40, a || 0) * 4; noise(d, { dur: 0.18, f0: 2400, f1: 600, type: 'bandpass', q: 1.6, vol: 0.3, attack: 0.06 }); tone(d, { dur: 0.14, f0: f, f1: f * 1.5, wave: 'sine', vol: 0.22, attack: 0.01 }); tone(d, { dur: 0.3, f0: f * 2, f1: f * 1.5, wave: 'sine', vol: 0.1, attack: 0.02 }, 0.05); },
    lkmurk: function (d) { tone(d, { dur: 0.5, f0: 1320, f1: 330, wave: 'sine', vol: 0.3 }); tone(d, { dur: 0.6, f0: 990, f1: 240, wave: 'triangle', vol: 0.18 }, 0.03); noise(d, { dur: 0.5, f0: 1800, f1: 200, vol: 0.3, attack: 0.03 }); [0.12, 0.2, 0.3].forEach(function (at, i) { clickAt(d, at, 2600 - i * 500, 7, 0.3); }); },
    lkclear: function (d) { tone(d, { dur: 0.25, f0: 660, f1: 1320, wave: 'sine', vol: 0.22, attack: 0.02 }); tone(d, { dur: 0.4, f0: 1320, f1: 1980, wave: 'sine', vol: 0.14, attack: 0.03 }, 0.1); noise(d, { dur: 0.3, f0: 5000, f1: 7000, type: 'bandpass', q: 3, vol: 0.08, attack: 0.1 }, 0.05); },
    lkward: function (d) { tone(d, { dur: 0.25, f0: 1568, f1: 1560, wave: 'sine', vol: 0.16 }); tone(d, { dur: 0.3, f0: 2093, f1: 2080, wave: 'sine', vol: 0.1 }, 0.04); },
    lkdeny: function (d) { clickAt(d, 0, 500, 4, 0.4); clickAt(d, 0.08, 380, 4, 0.4); },
    lkflash: function (d) { noise(d, { dur: 0.05, f0: 9000, f1: 5000, type: 'highpass', vol: 0.8, attack: 0.001 }); noise(d, { dur: 0.35, f0: 6000, f1: 1200, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.004 }); tone(d, { dur: 0.5, f0: 2400, f1: 2350, wave: 'sine', vol: 0.12 }); tone(d, { dur: 0.2, f0: 180, f1: 60, wave: 'sine', vol: 0.5 }); },
    lkbreak: function (d) { clickAt(d, 0, 2400, 5, 0.7); tone(d, { dur: 0.1, f0: 900, f1: 200, wave: 'square', vol: 0.2 }); noise(d, { dur: 0.09, f0: 6000, f1: 2000, type: 'highpass', vol: 0.3 }, 0.02); },
    lkleap: function (d) { clickAt(d, 0, 700, 3, 0.5); noise(d, { dur: 0.22, f0: 500, f1: 2600, type: 'bandpass', q: 1.2, vol: 0.45, attack: 0.08 }); tone(d, { dur: 0.16, f0: 160, f1: 320, wave: 'triangle', vol: 0.2 }); },
    lkland: function (d, a) { tone(d, { dur: 0.2, f0: 130, f1: 40, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.12, f0: 1500, f1: 200, vol: 0.5 }); if (a) tone(d, { dur: 0.18, f0: 1700, f1: 1650, wave: 'triangle', vol: 0.08 }, 0.02); },
    lkwhiff: function (d, a) { a = a || 0; whoosh(d, 0.09 + a * 0.012, 900, 4200 - a * 300, 0.3 + a * 0.03, 1.6); },
    lkhit: function (d, a) {
      a = a || 0;
      if (a === 0) bladeHit(d, 1);
      else if (a === 1) { bladeHit(d, 1); tone(d, { dur: 0.1, f0: 2300, f1: 2100, wave: 'triangle', vol: 0.1 }); }
      else if (a === 2) { clickAt(d, 0, 1200, 3, 0.7); tone(d, { dur: 0.1, f0: 210, f1: 80, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.05, f0: 1800, f1: 500, vol: 0.4 }); }
      else if (a === 3) { tone(d, { dur: 0.16, f0: 150, f1: 50, wave: 'sine', vol: 1 }); noise(d, { dur: 0.08, f0: 900, f1: 200, vol: 0.6 }); clickAt(d, 0.005, 800, 3, 0.6); }
      else if (a === 4) { whoosh(d, 0.07, 1800, 6000, 0.3, 2); bladeHit(d, 3); tone(d, { dur: 0.22, f0: 2050, f1: 1900, wave: 'triangle', vol: 0.14 }, 0.01); noise(d, { dur: 0.06, f0: 6500, f1: 2600, type: 'highpass', vol: 0.3 }); }
      else { clickAt(d, 0, 700, 3, 0.9); tone(d, { dur: 0.34, f0: 110, f1: 30, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.2, f0: 2400, f1: 200, vol: 0.8, attack: 0.002 }); tone(d, { dur: 0.4, f0: 70, f1: 40, wave: 'triangle', vol: 0.4 }, 0.05); whoosh(d, 0.25, 400, 1800, 0.4, 0.9, 0.06); }
    },
    lkdraw: function (d) { noise(d, { dur: 0.16, f0: 1800, f1: 4200, type: 'bandpass', q: 2.2, vol: 0.3, attack: 0.05 }); clickAt(d, 0.16, 2600, 8, 0.6); clickAt(d, 0.3, 3400, 9, 0.7); tone(d, { dur: 0.25, f0: 1900, f1: 1850, wave: 'triangle', vol: 0.08 }, 0.3); },
    lkstow: function (d) { clickAt(d, 0, 2400, 8, 0.5); noise(d, { dur: 0.12, f0: 4200, f1: 1500, type: 'bandpass', q: 2.2, vol: 0.24, attack: 0.02 }, 0.02); clickAt(d, 0.14, 1700, 7, 0.5); },
    lkthrow: function (d) { clickAt(d, 0, 3000, 6, 0.8); whoosh(d, 0.18, 700, 7000, 0.7, 2); tone(d, { dur: 0.22, f0: 200, f1: 55, wave: 'sine', vol: 0.9 }); tone(d, { dur: 0.5, f0: 2800, f1: 2600, wave: 'sine', vol: 0.1 }, 0.03); noise(d, { dur: 0.08, f0: 8000, f1: 5000, type: 'highpass', vol: 0.4, attack: 0.002 }); },
    lkwall: function (d) { clickAt(d, 0, 2200, 4, 0.8); noise(d, { dur: 0.16, f0: 3800, f1: 1200, type: 'bandpass', q: 1.2, vol: 0.5 }); tone(d, { dur: 0.14, f0: 1400, f1: 700, wave: 'triangle', vol: 0.2 }); tone(d, { dur: 0.08, f0: 2600, f1: 2500, wave: 'sine', vol: 0.1 }, 0.05); tone(d, { dur: 0.08, f0: 3100, f1: 3000, wave: 'sine', vol: 0.08 }, 0.1); },
    lkpierce: function (d) { noise(d, { dur: 0.05, f0: 7000, f1: 3000, type: 'highpass', vol: 0.8, attack: 0.001 }); tone(d, { dur: 0.26, f0: 170, f1: 45, wave: 'sine', vol: 1 }); tone(d, { dur: 0.4, f0: 2300, f1: 2200, wave: 'triangle', vol: 0.14 }); noise(d, { dur: 0.12, f0: 1400, f1: 300, vol: 0.5 }, 0.01); },
    lkfade: function (d) { [1200, 1500, 1800, 2100, 2400].forEach(function (f, i) { tone(d, { dur: 0.22, f0: f, f1: f * 1.04, wave: 'sine', vol: 0.09 - i * 0.012, attack: 0.02 }, i * 0.06); }); noise(d, { dur: 0.45, f0: 4200, f1: 7600, type: 'bandpass', q: 3, vol: 0.07, attack: 0.12 }); },
    lkhum: function (d) { tone(d, { dur: 0.9, f0: 82, f1: 78, wave: 'sine', vol: 0.5, attack: 0.12 }); tone(d, { dur: 0.8, f0: 123, f1: 117, wave: 'triangle', vol: 0.16, attack: 0.2 }); tone(d, { dur: 0.9, f0: 41, f1: 40, wave: 'sine', vol: 0.4, attack: 0.2 }); tone(d, { dur: 0.7, f0: 164, f1: 156, wave: 'sine', vol: 0.1, attack: 0.25 }); },
    // ---- V0.64（獵犬）---- 自動砲（a = 1 連射加速之後：短一點、高一點，聽起來更密）、飛彈、鎖定的嗶聲、煙霧彈、後門的油壓、中彈（正面厚、側面薄）、撞牆、全速、車毀、引擎
    acshot: function (d, a) { noise(d, { dur: a ? 0.045 : 0.07, f0: a ? 2600 : 2000, f1: 500, vol: 0.55 }); tone(d, { dur: a ? 0.06 : 0.09, f0: a ? 190 : 150, f1: 60, wave: 'square', vol: 0.34 }); tone(d, { dur: 0.05, f0: 900, f1: 300, wave: 'triangle', vol: 0.12 }, 0.01); },
    mslfire: function (d) { noise(d, { dur: 0.5, f0: 900, f1: 3600, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.03 }); tone(d, { dur: 0.4, f0: 140, f1: 420, wave: 'sawtooth', vol: 0.2, attack: 0.02 }); clickAt(d, 0, 700, 4, 0.7); },
    mslboom: function (d) { noise(d, { dur: 0.4, f0: 2400, f1: 120, vol: 0.9, attack: 0.002 }); tone(d, { dur: 0.45, f0: 150, f1: 38, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.7, f0: 500, f1: 90, type: 'lowpass', q: 0.7, vol: 0.35, attack: 0.05 }, 0.08); },
    acboom: function (d) { noise(d, { dur: 0.16, f0: 1900, f1: 160, vol: 0.6, attack: 0.002 }); tone(d, { dur: 0.18, f0: 170, f1: 48, wave: 'sine', vol: 0.55 }); },      // 自動砲的砲彈炸開（V0.64.2）
    msllock: function (d) { tone(d, { dur: 0.045, f0: 1560, f1: 1560, wave: 'square', vol: 0.16 }); },
    msllocked: function (d) { tone(d, { dur: 0.32, f0: 1960, f1: 1960, wave: 'square', vol: 0.18 }); tone(d, { dur: 0.32, f0: 2940, f1: 2940, wave: 'sine', vol: 0.08 }); },
    mslwarn: function (d) { tone(d, { dur: 0.07, f0: 880, f1: 880, wave: 'square', vol: 0.22 }); tone(d, { dur: 0.07, f0: 660, f1: 660, wave: 'square', vol: 0.22 }, 0.09); },
    smklaunch: function (d) { tone(d, { dur: 0.12, f0: 220, f1: 70, wave: 'sine', vol: 0.6 }); noise(d, { dur: 0.1, f0: 1400, f1: 400, vol: 0.4 }); clickAt(d, 0, 900, 5, 0.5); },
    smkpop: function (d) { noise(d, { dur: 0.08, f0: 1800, f1: 600, vol: 0.5 }); noise(d, { dur: 1.1, f0: 4200, f1: 1500, type: 'bandpass', q: 1, vol: 0.26, attack: 0.06 }, 0.04); },
    rampopen: function (d) { tone(d, { dur: 0.5, f0: 90, f1: 150, wave: 'sawtooth', vol: 0.2, attack: 0.04 }); noise(d, { dur: 0.5, f0: 700, f1: 1500, type: 'bandpass', q: 3, vol: 0.2, attack: 0.05 }); clickAt(d, 0, 500, 4, 0.5); },
    rampclose: function (d) { tone(d, { dur: 0.5, f0: 150, f1: 85, wave: 'sawtooth', vol: 0.2, attack: 0.04 }); noise(d, { dur: 0.45, f0: 1500, f1: 700, type: 'bandpass', q: 3, vol: 0.2, attack: 0.05 }); tone(d, { dur: 0.1, f0: 130, f1: 60, wave: 'sine', vol: 0.6 }, 0.48); clickAt(d, 0.48, 900, 4, 0.6); },
    rampdown: function (d) { tone(d, { dur: 0.12, f0: 120, f1: 55, wave: 'sine', vol: 0.7 }); noise(d, { dur: 0.08, f0: 2200, f1: 700, type: 'bandpass', q: 2, vol: 0.4 }); },
    board: function (d) { clickAt(d, 0, 420, 5, 0.6); clickAt(d, 0.11, 520, 5, 0.6); tone(d, { dur: 0.12, f0: 660, f1: 880, wave: 'sine', vol: 0.14 }, 0.2); },
    unboard: function (d) { clickAt(d, 0, 520, 5, 0.6); clickAt(d, 0.1, 380, 5, 0.6); noise(d, { dur: 0.08, f0: 900, f1: 400, type: 'bandpass', q: 2, vol: 0.25 }, 0.12); },
    armorfront: function (d) { tone(d, { dur: 0.3, f0: 210, f1: 150, wave: 'triangle', vol: 0.75 }); tone(d, { dur: 0.42, f0: 523, f1: 506, wave: 'sine', vol: 0.26 }); tone(d, { dur: 0.3, f0: 784, f1: 770, wave: 'sine', vol: 0.12 }); noise(d, { dur: 0.06, f0: 3000, f1: 800, type: 'bandpass', q: 2, vol: 0.5 }); },
    armorside: function (d) { tone(d, { dur: 0.08, f0: 1320, f1: 990, wave: 'triangle', vol: 0.34 }); noise(d, { dur: 0.05, f0: 4200, f1: 1800, type: 'bandpass', q: 3, vol: 0.4 }); tone(d, { dur: 0.06, f0: 300, f1: 180, wave: 'sine', vol: 0.25 }); },
    carbump: function (d) { tone(d, { dur: 0.16, f0: 110, f1: 45, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.1, f0: 900, f1: 200, vol: 0.5 }); tone(d, { dur: 0.1, f0: 420, f1: 300, wave: 'triangle', vol: 0.2 }, 0.02); },
    carboost: function (d) { tone(d, { dur: 0.7, f0: 70, f1: 190, wave: 'sawtooth', vol: 0.32, attack: 0.05 }); noise(d, { dur: 0.6, f0: 300, f1: 1400, type: 'bandpass', q: 1, vol: 0.3, attack: 0.05 }); },
    carwreck: function (d) { noise(d, { dur: 0.5, f0: 3000, f1: 100, vol: 1, attack: 0.002 }); tone(d, { dur: 0.5, f0: 130, f1: 34, wave: 'sine', vol: 1 }); tone(d, { dur: 1.6, f0: 120, f1: 28, wave: 'sawtooth', vol: 0.3, attack: 0.02 }, 0.3); [0.5, 0.72, 0.9, 1.05, 1.18, 1.3, 1.4].forEach(function (at, i) { clickAt(d, at, 300 - i * 24, 6, 0.4 - i * 0.04); }); },
    tagged: function (d) { tone(d, { dur: 0.06, f0: 1320, f1: 1320, wave: 'square', vol: 0.18 }); tone(d, { dur: 0.06, f0: 1760, f1: 1760, wave: 'square', vol: 0.18 }, 0.08); tone(d, { dur: 0.14, f0: 2640, f1: 2640, wave: 'sine', vol: 0.14 }, 0.16); },
    repair: function (d) { [0, 0.16, 0.34, 0.5].forEach(function (at, i) { clickAt(d, at, 1400 + (i % 2) * 500, 6, 0.4); }); tone(d, { dur: 0.6, f0: 440, f1: 660, wave: 'sine', vol: 0.1, attack: 0.2 }); },
    carengine: function (d, a) { a = a || 0; tone(d, { dur: 0.09, f0: 52 + a * 40, f1: 44 + a * 30, wave: 'sawtooth', vol: 0.1 + a * 0.08 }); noise(d, { dur: 0.05, f0: 200 + a * 300, f1: 120, type: 'lowpass', q: 1, vol: 0.06 + a * 0.05 }); },
    // ---- V0.62（快樂玫瑰）---- 藤尾抽出去、刺進去、笑聲、快感、引爆、越脹越緊的頭、炸開、柔體把子彈彈開。swell 的 n = 蓄力幾秒；blissadd 的 n = 現在幾層
    rosewhip: function (d) { noise(d, { dur: 0.16, f0: 900, f1: 5200, type: 'bandpass', q: 1.6, vol: 0.5, attack: 0.05 }); clickAt(d, 0.15, 3600, 5, 0.7); tone(d, { dur: 0.1, f0: 520, f1: 240, wave: 'triangle', vol: 0.16 }, 0.14); },
    rosestab: function (d) { noise(d, { dur: 0.07, f0: 2400, f1: 500, vol: 0.5 }); tone(d, { dur: 0.16, f0: 300, f1: 90, wave: 'sine', vol: 0.5 }); tone(d, { dur: 0.2, f0: 1320, f1: 1760, wave: 'sine', vol: 0.12 }, 0.06); },
    giggle: function (d) { [0, 0.09, 0.18, 0.29, 0.38, 0.47, 0.6].forEach(function (at, i) { var f = [880, 1047, 988, 1175, 1047, 1319, 1175][i]; tone(d, { dur: 0.07, f0: f, f1: f * 1.18, wave: 'triangle', vol: 0.22 - i * 0.015, attack: 0.008 }, at); tone(d, { dur: 0.05, f0: f * 2, f1: f * 2.3, wave: 'sine', vol: 0.06 }, at + 0.01); }); noise(d, { dur: 0.5, f0: 3000, f1: 5200, type: 'bandpass', q: 2, vol: 0.08, attack: 0.1 }); },
    blissadd: function (d, n) { var f = 660 * Math.pow(1.122, Math.max(0, Math.min(5, n || 1) - 1)); tone(d, { dur: 0.12, f0: f, f1: f * 1.26, wave: 'sine', vol: 0.24, attack: 0.01 }); tone(d, { dur: 0.2, f0: f * 1.5, f1: f * 1.5, wave: 'sine', vol: 0.1 }, 0.07); },
    blissburst: function (d, n) { noise(d, { dur: 0.26, f0: 1800, f1: 6400, type: 'bandpass', q: 1.2, vol: 0.5, attack: 0.02 }); [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(d, { dur: 0.5, f0: f, f1: f * 0.94, wave: 'triangle', vol: 0.16, attack: 0.01 }, i * 0.035); }); tone(d, { dur: 0.3, f0: 180, f1: 60, wave: 'sine', vol: 0.5 }); },
    swell: function (d, n) { n = Math.max(0.3, n || 1.5); tone(d, { dur: n, f0: 110, f1: 330, wave: 'sine', vol: 0.3, attack: n * 0.8 }); tone(d, { dur: n, f0: 440, f1: 1320, wave: 'triangle', vol: 0.12, attack: n * 0.9 }); for (var i = 0; i < 8; i++) clickAt(d, n * (1 - Math.pow(0.72, i + 1)), 900 + i * 220, 8, 0.25 + i * 0.05); noise(d, { dur: n, f0: 300, f1: 2600, type: 'bandpass', q: 3, vol: 0.16, attack: n * 0.9 }); },
    headpop: function (d) { clickAt(d, 0, 2600, 3, 1); noise(d, { dur: 0.22, f0: 5200, f1: 300, vol: 0.9, attack: 0.002 }); tone(d, { dur: 0.3, f0: 210, f1: 40, wave: 'sine', vol: 0.9 }); [0.12, 0.2, 0.3, 0.42, 0.56].forEach(function (at, i) { tone(d, { dur: 0.3, f0: 1568 - i * 180, f1: 1480 - i * 180, wave: 'sine', vol: 0.1 }, at); noise(d, { dur: 0.08, f0: 4200, f1: 6800, type: 'bandpass', q: 3, vol: 0.12, attack: 0.03 }, at); }); },
    softbody: function (d) { tone(d, { dur: 0.09, f0: 240, f1: 420, wave: 'sine', vol: 0.3 }); noise(d, { dur: 0.05, f0: 900, f1: 400, type: 'bandpass', q: 2, vol: 0.2 }); },
    // ---- V0.63（林德蠕龍）---- 前爪（n = 前搖幾秒：先一口氣、再撕過去）、爪子撕到人、尾掃（低吼、一圈風、落地）、吸氣、吐息（嘶——再幾顆泡泡破掉）、毒液濺到人、中毒的一跳；
    //   挨打：敲在龍鱗上像敲石頭（wyrmstone）、打在肉上是悶的（wyrmflesh）；龍鱗整片碎掉、一節一節長回來（n = 幾節）、免疫、被人翻過去、倒下時一節一節落地（n = 第幾節）、頭最後落地
    wyrmclaw: function (d, n) { n = n || 0.32; noise(d, { dur: 0.2, f0: 300, f1: 900, type: 'bandpass', q: 1.2, vol: 0.18, attack: 0.15 }); noise(d, { dur: 0.14, f0: 1400, f1: 5200, type: 'bandpass', q: 1.4, vol: 0.5, attack: 0.03 }, Math.max(0, n - 0.05)); tone(d, { dur: 0.12, f0: 160, f1: 70, wave: 'sine', vol: 0.3 }, Math.max(0, n - 0.03)); },
    wyrmrip: function (d) { [0, 0.025, 0.05].forEach(function (at, i) { noise(d, { dur: 0.07, f0: 3800 - i * 500, f1: 900, type: 'bandpass', q: 2, vol: 0.4 }, at); }); tone(d, { dur: 0.14, f0: 220, f1: 80, wave: 'sine', vol: 0.4 }); },
    wyrmtail: function (d, n) { n = n || 0.32; tone(d, { dur: n, f0: 60, f1: 110, wave: 'sine', vol: 0.3, attack: n * 0.8 }); noise(d, { dur: 0.3, f0: 200, f1: 2600, type: 'bandpass', q: 0.9, vol: 0.6, attack: 0.1 }, Math.max(0, n - 0.1)); tone(d, { dur: 0.4, f0: 120, f1: 36, wave: 'sine', vol: 0.8 }, n + 0.08); noise(d, { dur: 0.5, f0: 500, f1: 120, vol: 0.35, attack: 0.02 }, n + 0.1); },
    wyrminhale: function (d, n) { n = n || 0.4; noise(d, { dur: n, f0: 2400, f1: 500, type: 'bandpass', q: 1.6, vol: 0.22, attack: n * 0.7 }); tone(d, { dur: n, f0: 90, f1: 60, wave: 'sine', vol: 0.2, attack: n * 0.6 }); },
    wyrmbreath: function (d) { noise(d, { dur: 0.9, f0: 5200, f1: 900, type: 'bandpass', q: 0.8, vol: 0.5, attack: 0.04 }); noise(d, { dur: 0.7, f0: 700, f1: 260, type: 'bandpass', q: 1.5, vol: 0.3, attack: 0.05 }); [0.5, 0.74, 0.95, 1.2, 1.5].forEach(function (at, i) { tone(d, { dur: 0.06, f0: 300 + i * 70, f1: 620 + i * 60, wave: 'sine', vol: 0.12 }, at); }); },
    venomhit: function (d) { noise(d, { dur: 0.16, f0: 2600, f1: 700, type: 'bandpass', q: 2, vol: 0.35 }); tone(d, { dur: 0.1, f0: 380, f1: 620, wave: 'sine', vol: 0.14 }, 0.04); },
    venomtick: function (d) { tone(d, { dur: 0.07, f0: 320, f1: 560, wave: 'sine', vol: 0.16 }); tone(d, { dur: 0.05, f0: 520, f1: 760, wave: 'sine', vol: 0.1 }, 0.06); },
    wyrmstone: function (d) { clickAt(d, 0, 1900, 9, 0.8); clickAt(d, 0.012, 3100, 12, 0.45); tone(d, { dur: 0.09, f0: 620, f1: 540, wave: 'triangle', vol: 0.22 }); noise(d, { dur: 0.05, f0: 4200, f1: 2200, type: 'highpass', vol: 0.2 }); },
    wyrmflesh: function (d) { tone(d, { dur: 0.16, f0: 170, f1: 55, wave: 'sine', vol: 0.6 }); noise(d, { dur: 0.09, f0: 900, f1: 220, vol: 0.5 }); noise(d, { dur: 0.05, f0: 1800, f1: 700, type: 'bandpass', q: 1.5, vol: 0.2 }, 0.02); },
    wyrmcrack: function (d) { clickAt(d, 0, 2400, 6, 1); [0.03, 0.07, 0.12, 0.18, 0.26, 0.36].forEach(function (at, i) { clickAt(d, at, 3600 - i * 300, 10, 0.6 - i * 0.07); }); noise(d, { dur: 0.4, f0: 5200, f1: 1400, type: 'highpass', vol: 0.35, attack: 0.01 }); tone(d, { dur: 0.3, f0: 300, f1: 90, wave: 'triangle', vol: 0.4 }); },
    wyrmgrow: function (d, n) { n = Math.max(1, Math.min(12, n || 8)); for (var i = 0; i < n; i++) { clickAt(d, i * 0.12, 1500 + i * 160, 10, 0.4); tone(d, { dur: 0.08, f0: 520 + i * 45, f1: 620 + i * 45, wave: 'triangle', vol: 0.1 }, i * 0.12); } },
    wyrmimmune: function (d) { clickAt(d, 0, 2600, 12, 0.5); tone(d, { dur: 0.16, f0: 880, f1: 860, wave: 'triangle', vol: 0.12 }); },
    wyrmover: function (d) { noise(d, { dur: 0.22, f0: 600, f1: 1800, type: 'bandpass', q: 1.2, vol: 0.3, attack: 0.05 }); clickAt(d, 0.2, 700, 4, 0.4); },
    wyrmthud: function (d, n) { tone(d, { dur: 0.12, f0: 120 - Math.min(7, n || 1) * 6, f1: 44, wave: 'sine', vol: 0.5 }); noise(d, { dur: 0.06, f0: 500, f1: 160, vol: 0.3 }); },
    wyrmfall: function (d) { tone(d, { dur: 0.4, f0: 110, f1: 30, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.3, f0: 700, f1: 120, vol: 0.5 }); noise(d, { dur: 0.6, f0: 1600, f1: 300, type: 'bandpass', q: 1.2, vol: 0.18, attack: 0.1 }, 0.1); },
    // ---- V0.53（女妖的第二組）---- 倒著放的回音（越來越大聲、突然斷掉，再遠遠地回來）；三種現實：n 0 從未唱過、1 我不在此處、2 你們會活著
    echoback: function (d) { [523, 392, 294].forEach(function (f, i) { tone(d, { dur: 0.26, f0: f, f1: f * 1.5, wave: 'triangle', vol: 0.2, attack: 0.24 }, i * 0.02); }); noise(d, { dur: 0.28, f0: 500, f1: 3400, type: 'bandpass', q: 1.4, vol: 0.5, attack: 0.25 }); tone(d, { dur: 0.3, f0: 120, f1: 46, wave: 'sine', vol: 0.8 }, 0.27); [0.42, 0.66, 0.9].forEach(function (at, i) { tone(d, { dur: 0.24, f0: 784, f1: 523, wave: 'sine', vol: 0.16 / (i + 1), attack: 0.03 }, at); noise(d, { dur: 0.16, f0: 2200, f1: 900, type: 'bandpass', q: 2, vol: 0.16 / (i + 1), attack: 0.03 }, at); }); },
    truth: function (d, n) { [0, 0.05, 0.1].forEach(function (at) { noise(d, { dur: 0.05, f0: 3200, f1: 5200, type: 'bandpass', q: 4, vol: 0.25 }, at); }); noise(d, { dur: 0.12, f0: 5200, f1: 1200, type: 'bandpass', q: 1.5, vol: 0.45 }, 0.32); noise(d, { dur: 0.1, f0: 4600, f1: 1000, type: 'bandpass', q: 1.5, vol: 0.4 }, 0.42); [[659, 440, 587], [880, 831, 1245], [523, 659, 784]][n || 0].forEach(function (f, i) { tone(d, { dur: 0.9, f0: f, f1: f * (n === 1 ? 0.97 : 1.002), wave: n === 2 ? 'triangle' : 'sine', vol: 0.2, attack: 0.02 }, 0.55 + i * 0.09); }); },
    elegypage: function (d) { noise(d, { dur: 0.32, f0: 900, f1: 5200, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.08 }); noise(d, { dur: 0.08, f0: 2400, f1: 800, vol: 0.4 }, 0.3); [220, 262, 330, 440].forEach(function (f, i) { tone(d, { dur: 1.1, f0: f, f1: f * 0.997, wave: 'triangle', vol: 0.13, attack: 0.03 }, 0.3 + i * 0.09); }); },
    batonwave: function (d) { noise(d, { dur: 0.09, f0: 2200, f1: 6400, type: 'bandpass', q: 2.2, vol: 0.3, attack: 0.02 }); tone(d, { dur: 0.22, f0: 880, f1: 874, wave: 'triangle', vol: 0.16 }); tone(d, { dur: 0.16, f0: 1319, f1: 1312, wave: 'sine', vol: 0.1 }, 0.03); },
    batonhit: function (d) { tone(d, { dur: 0.14, f0: 587, f1: 392, wave: 'triangle', vol: 0.32 }); noise(d, { dur: 0.05, f0: 3000, f1: 900, vol: 0.35 }); },
    beathit: function (d) { tone(d, { dur: 0.16, f0: 110, f1: 55, wave: 'sine', vol: 0.7 }); tone(d, { dur: 0.24, f0: 1047, f1: 1044, wave: 'triangle', vol: 0.2 }); clickAt(d, 0, 3000, 5, 0.4); },
    hesitate: function (d) { clickAt(d, 0, 1900, 8, 0.8); clickAt(d, 0.15, 1500, 8, 0.7); },
    podrise: function (d) { noise(d, { dur: 1.6, f0: 140, f1: 420, vol: 0.4, attack: 0.3 }); [0, 0.35, 0.7, 1.05].forEach(function (at, i) { clickAt(d, at, 500 + i * 90, 3, 0.6); tone(d, { dur: 0.16, f0: 82 + i * 8, f1: 60, wave: 'sine', vol: 0.4 }, at); }); },
    podtop: function (d) { clickAt(d, 0, 1500, 6, 0.9); clickAt(d, 0.16, 1500, 6, 0.9); [220, 277, 330, 440].forEach(function (f, i) { tone(d, { dur: 1.1, f0: f, f1: f * 0.998, wave: 'triangle', vol: 0.09, attack: 0.12 }, 0.3 + i * 0.02); }); },
    poddown: function (d) { noise(d, { dur: 0.5, f0: 420, f1: 120, vol: 0.4, attack: 0.03 }); tone(d, { dur: 0.3, f0: 92, f1: 52, wave: 'sine', vol: 0.5 }, 0.28); },
    podhit: function (d) { tone(d, { dur: 0.1, f0: 190, f1: 90, wave: 'triangle', vol: 0.6 }); clickAt(d, 0, 1100, 3, 0.7); noise(d, { dur: 0.05, f0: 1800, f1: 500, vol: 0.4 }); },
    podbreak: function (d) { noise(d, { dur: 0.5, f0: 3000, f1: 200, vol: 1 }); tone(d, { dur: 0.5, f0: 96, f1: 30, wave: 'sine', vol: 1 }); [0.03, 0.09, 0.15, 0.24, 0.35].forEach(function (at, i) { clickAt(d, at, 900 + (i * 7 % 4) * 260, 3, 0.8); }); [311, 330, 466].forEach(function (f) { tone(d, { dur: 0.7, f0: f, f1: f * 0.82, wave: 'sawtooth', vol: 0.1 }, 0.04); }); },
    // ---- V0.43（魅影）---- 布料、瓷器、金屬；大招像指揮棒敲譜架，一下比一下高、一下比一下近
    phglide: function (d) { noise(d, { dur: 0.16, f0: 500, f1: 2600, type: 'bandpass', q: 0.8, vol: 0.5, attack: 0.02 }); noise(d, { dur: 0.09, f0: 3200, f1: 1200, type: 'bandpass', q: 1.4, vol: 0.22 }, 0.05); },
    phmaskbreak: function (d) { clickAt(d, 0, 3600, 4, 1); clickAt(d, 0.03, 2600, 5, 0.9); [0.06, 0.1, 0.13, 0.19, 0.24, 0.33].forEach(function (at, i) { tone(d, { dur: 0.16, f0: 3100 - i * 210 + (i * 7 % 3) * 260, f1: 2700 - i * 180, wave: 'triangle', vol: 0.16 }, at); clickAt(d, at, 4800 - i * 300, 7, 0.4); }); tone(d, { dur: 0.5, f0: 98, f1: 46, wave: 'sine', vol: 0.8 }); },
    phbless: function (d) { [659, 880, 1109, 1319, 1760].forEach(function (f, i) { tone(d, { dur: 0.7, f0: f, f1: f * 0.998, wave: 'triangle', vol: 0.17 }, i * 0.07); }); noise(d, { dur: 0.4, f0: 1800, f1: 6800, type: 'bandpass', q: 1, vol: 0.28, attack: 0.1 }); },
    phready: function (d) { [523, 784, 1047].forEach(function (f, i) { tone(d, { dur: 0.35, f0: f, f1: f, wave: 'triangle', vol: 0.2 }, i * 0.08); }); clickAt(d, 0.24, 2400, 6, 0.6); },
    phsever: function (d) { noise(d, { dur: 0.3, f0: 5200, f1: 500, type: 'bandpass', q: 1.1, vol: 0.8, attack: 0.004 }); [0, 0.04, 0.09].forEach(function (at) { clickAt(d, at, 5200, 6, 0.7); }); tone(d, { dur: 0.6, f0: 220, f1: 55, wave: 'sawtooth', vol: 0.24 }, 0.05); tone(d, { dur: 0.7, f0: 73, f1: 70, wave: 'sine', vol: 0.7 }, 0.05); },
    phorbit: function (d) { for (var i = 0; i < 9; i++) noise(d, { dur: 0.13, f0: 700 + (i & 1) * 700, f1: 3000 + i * 160, type: 'bandpass', q: 1.8, vol: 0.4, attack: 0.03 }, i * 0.128); tone(d, { dur: 1.25, f0: 130, f1: 260, wave: 'sawtooth', vol: 0.12, attack: 0.1 }); },
    phslice: function (d) { noise(d, { dur: 0.045, f0: 6200, f1: 2600, type: 'bandpass', q: 1.8, vol: 0.5 }); },
    phclot: function (d) { noise(d, { dur: 0.2, f0: 900, f1: 220, vol: 0.5 }); [0.02, 0.06, 0.11, 0.17].forEach(function (at, i) { clickAt(d, at, 1500 + i * 420, 5, 0.5); }); tone(d, { dur: 0.25, f0: 160, f1: 70, wave: 'sine', vol: 0.6 }); },
    phrush: function (d) { noise(d, { dur: 0.24, f0: 400, f1: 4200, type: 'bandpass', q: 0.9, vol: 0.8, attack: 0.03 }); tone(d, { dur: 0.22, f0: 180, f1: 420, wave: 'sawtooth', vol: 0.14 }); },
    phmiss: function (d) { noise(d, { dur: 0.18, f0: 1800, f1: 400, type: 'bandpass', q: 1, vol: 0.4 }); tone(d, { dur: 0.3, f0: 196, f1: 147, wave: 'triangle', vol: 0.25 }); },
    phbeat: function (d, n) { var f = [147, 165, 175, 196, 220, 247, 262, 294, 147][Math.max(0, Math.min(8, (n || 1) - 1))]; tone(d, { dur: 0.22, f0: f, f1: f * 0.99, wave: 'sawtooth', vol: 0.2 }); tone(d, { dur: 0.26, f0: f * 1.5, f1: f * 1.49, wave: 'triangle', vol: 0.18 }); tone(d, { dur: 0.12, f0: 92, f1: 44, wave: 'sine', vol: 0.7 }); clickAt(d, 0, 2600, 5, 0.5); },
    phfinale: function (d) { [73, 147, 220, 294, 349, 440].forEach(function (f, i) { tone(d, { dur: 1.3, f0: f, f1: f * 0.995, wave: i < 2 ? 'sawtooth' : 'triangle', vol: 0.18, attack: 0.004 }); }); tone(d, { dur: 0.5, f0: 88, f1: 28, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.6, f0: 3800, f1: 240, vol: 0.7 }); [0.12, 0.2, 0.31, 0.42].forEach(function (at, i) { tone(d, { dur: 0.14, f0: 3000 - i * 240, f1: 2500, wave: 'triangle', vol: 0.1 }, at); }); },
    // ---- V0.33（福爾圖娜）---- 撥弦、錢幣、齒輪轉動的木頭聲
    threadcast: function (d) { tone(d, { dur: 0.3, f0: 1318, f1: 1312, wave: 'triangle', vol: 0.24 }); tone(d, { dur: 0.16, f0: 2637, f1: 2620, wave: 'sine', vol: 0.12 }); noise(d, { dur: 0.09, f0: 2600, f1: 7200, type: 'bandpass', q: 1.6, vol: 0.34, attack: 0.012 }); },
    threadhit: function (d) { noise(d, { dur: 0.05, f0: 5200, f1: 1500, vol: 0.6 }); tone(d, { dur: 0.09, f0: 340, f1: 130, wave: 'triangle', vol: 0.45 }); tone(d, { dur: 0.22, f0: 1760, f1: 1750, wave: 'triangle', vol: 0.18 }); },
    cointoss: function (d) { [[2794, 0], [3520, 0.05]].forEach(function (n) { tone(d, { dur: 0.32, f0: n[0], f1: n[0] * 0.998, wave: 'sine', vol: 0.2 }, n[1]); tone(d, { dur: 0.1, f0: n[0] * 1.51, f1: n[0] * 1.5, wave: 'triangle', vol: 0.08 }, n[1]); }); },
    threadtie: function (d, a) { var f = a === 2 ? [1175, 1480, 1760] : [784, 988, 1175]; f.forEach(function (n, i) { tone(d, { dur: 0.5, f0: n, f1: n * 0.998, wave: 'triangle', vol: 0.22 }, i * 0.055); tone(d, { dur: 0.2, f0: n * 2, f1: n * 2, wave: 'sine', vol: 0.08 }, i * 0.055); }); },
    threadcut: function (d) { tone(d, { dur: 0.13, f0: 1900, f1: 620, wave: 'triangle', vol: 0.34 }); noise(d, { dur: 0.05, f0: 6400, f1: 2400, type: 'bandpass', q: 2, vol: 0.5 }); tone(d, { dur: 0.3, f0: 392, f1: 340, wave: 'triangle', vol: 0.16 }, 0.03); },
    covenantcast: function (d) { [0, 0.04, 0.08].forEach(function (at, i) { tone(d, { dur: 0.3, f0: 660 + i * 220, f1: 655 + i * 220, wave: 'triangle', vol: 0.22 }, at); }); noise(d, { dur: 0.16, f0: 1500, f1: 6200, type: 'bandpass', q: 1.2, vol: 0.45, attack: 0.03 }); },
    covenantmiss: function (d) { tone(d, { dur: 0.2, f0: 520, f1: 240, wave: 'triangle', vol: 0.32 }); noise(d, { dur: 0.08, f0: 2600, f1: 900, type: 'bandpass', q: 1.5, vol: 0.35 }); },
    covenanton: function (d) { [[196, 0], [392, 0], [587, 0.08], [784, 0.16], [1175, 0.24]].forEach(function (n) { tone(d, { dur: 1.1, f0: n[0], f1: n[0] * 0.998, wave: 'triangle', vol: 0.22, attack: 0.01 }, n[1]); }); clickAt(d, 0, 700, 5, 0.8); clickAt(d, 0.24, 1100, 5, 0.6); },
    covenantoff: function (d) { [[1175, 0], [784, 0.09], [554, 0.18]].forEach(function (n) { tone(d, { dur: 0.5, f0: n[0], f1: n[0] * 0.96, wave: 'triangle', vol: 0.24 }, n[1]); }); noise(d, { dur: 0.1, f0: 4200, f1: 1200, vol: 0.4 }); },
    // ---- V0.36（神父）---- 低沉的鐘：基音加上幾個不成倍數的泛音，尾音很長；方塊碎掉是乾的短音
    ltform: function (d) { [0, 0.04, 0.08].forEach(function (at, i) { tone(d, { dur: 0.16, f0: 880 + i * 440, f1: 1320 + i * 440, wave: 'sine', vol: 0.12 }, at); }); noise(d, { dur: 0.15, f0: 2400, f1: 7200, type: 'bandpass', q: 2, vol: 0.2, attack: 0.05 }); },
    ltswing: function (d) { noise(d, { dur: 0.22, f0: 300, f1: 1400, type: 'bandpass', q: 0.9, vol: 0.6, attack: 0.05 }); tone(d, { dur: 0.2, f0: 150, f1: 70, wave: 'sine', vol: 0.4 }); },
    ltbell: function (d, n) { var f = [110, 98, 82][(n || 0) % 3]; [[1, 0.6, 1.5], [2, 0.3, 1.1], [2.76, 0.2, 0.8], [5.4, 0.1, 0.4]].forEach(function (h) { tone(d, { dur: h[2], f0: f * h[0], f1: f * h[0] * 0.995, wave: 'sine', vol: h[1], attack: 0.004 }); }); noise(d, { dur: 0.05, f0: 2600, f1: 600, vol: 0.5 }); },
    ltsmash: function (d) { tone(d, { dur: 0.4, f0: 120, f1: 36, wave: 'sine', vol: 1 }); [[65, 0.55, 2.2], [130, 0.3, 1.6], [179, 0.2, 1.2], [351, 0.1, 0.7]].forEach(function (h) { tone(d, { dur: h[2], f0: h[0], f1: h[0] * 0.993, wave: 'sine', vol: h[1], attack: 0.004 }, 0.02); }); noise(d, { dur: 0.3, f0: 1800, f1: 120, vol: 0.8 }); },
    ltshatter: function (d) { for (var i = 0; i < 6; i++) clickAt(d, i * 0.022, 3200 + ((i * 5) % 4) * 700, 6, 0.3); },
    ltnail: function (d, n) { clickAt(d, 0, 1900, 7, 0.8); tone(d, { dur: 0.3, f0: 392 * (1 + (n || 1) * 0.12), f1: 390 * (1 + (n || 1) * 0.12), wave: 'triangle', vol: 0.16 }, 0.01); },
    ltclose: function (d) { tone(d, { dur: 0.16, f0: 880, f1: 880, wave: 'square', vol: 0.1 }); tone(d, { dur: 0.3, f0: 587, f1: 587, wave: 'square', vol: 0.1 }, 0.13); [[98, 0.45, 1.4], [196, 0.2, 1], [270, 0.14, 0.7]].forEach(function (h) { tone(d, { dur: h[2], f0: h[0], f1: h[0] * 0.995, wave: 'sine', vol: h[1], attack: 0.004 }, 0.13); }); },
    ltdeny: function (d) { tone(d, { dur: 0.5, f0: 220, f1: 219, wave: 'sine', vol: 0.3, attack: 0.004 }); tone(d, { dur: 0.3, f0: 607, f1: 604, wave: 'sine', vol: 0.12 }); clickAt(d, 0, 1200, 4, 0.5); },
    ltwarn: function (d) { [[73, 0.5, 1.8], [146, 0.25, 1.3], [201, 0.16, 1]].forEach(function (h) { tone(d, { dur: h[2], f0: h[0], f1: h[0] * 0.996, wave: 'sine', vol: h[1], attack: 0.02 }); }); },
    ltdrop: function (d, n) { var f = [98, 87, 73][(n || 0) % 3]; tone(d, { dur: 0.22, f0: 180, f1: 50, wave: 'sine', vol: 0.9 }); [[1, 0.5, 1.2], [2, 0.24, 0.9], [2.76, 0.16, 0.6]].forEach(function (h) { tone(d, { dur: h[2], f0: f * h[0], f1: f * h[0] * 0.995, wave: 'sine', vol: h[1], attack: 0.004 }, 0.01); }); noise(d, { dur: 0.12, f0: 2200, f1: 300, vol: 0.6 }); },
    ltpin: function (d) { for (var i = 0; i < 3; i++) clickAt(d, i * 0.07, 2100 - i * 250, 7, 0.7); tone(d, { dur: 0.8, f0: 147, f1: 146, wave: 'sine', vol: 0.35, attack: 0.01 }, 0.14); },
    lterase: function (d) { tone(d, { dur: 0.12, f0: 660, f1: 660, wave: 'square', vol: 0.1 }); tone(d, { dur: 1.6, f0: 55, f1: 58, wave: 'sine', vol: 0.4, attack: 0.3 }); },
    lterased: function (d) { for (var i = 0; i < 9; i++) tone(d, { dur: 0.07, f0: 1320 - i * 110, f1: 1300 - i * 110, wave: 'square', vol: 0.09 }, i * 0.06); [[55, 0.6, 2.4], [110, 0.3, 1.8], [152, 0.2, 1.3]].forEach(function (h) { tone(d, { dur: h[2], f0: h[0], f1: h[0] * 0.994, wave: 'sine', vol: h[1], attack: 0.01 }, 0.56); }); },
    // V0.36 第二批（神父的第二階段）：進入第二階段的那一聲、「保存」護盾受擊與碎掉、巨錘第三段的光柱
    ltrise: function (d) { [[1, 0.7, 3.2], [2, 0.35, 2.4], [2.76, 0.25, 1.8], [4.07, 0.14, 1.2], [5.4, 0.08, 0.8]].forEach(function (h) { tone(d, { dur: h[2], f0: 65.4 * h[0], f1: 65.4 * h[0] * 0.992, wave: 'sine', vol: h[1], attack: 0.006 }); }); noise(d, { dur: 0.5, f0: 900, f1: 90, vol: 0.5 }); },
    ltshield: function (d) { tone(d, { dur: 0.22, f0: 1568, f1: 1560, wave: 'sine', vol: 0.16, attack: 0.002 }); tone(d, { dur: 0.3, f0: 392, f1: 388, wave: 'triangle', vol: 0.2, attack: 0.002 }); noise(d, { dur: 0.04, f0: 5200, f1: 2600, type: 'highpass', vol: 0.18 }); },
    ltbreak: function (d) { [0, 0.05, 0.11, 0.18].forEach(function (at, i) { tone(d, { dur: 0.5 - i * 0.08, f0: 1976 - i * 330, f1: 988 - i * 160, wave: 'triangle', vol: 0.16 }, at); }); tone(d, { dur: 1.2, f0: 98, f1: 92, wave: 'sine', vol: 0.5, attack: 0.004 }); noise(d, { dur: 0.35, f0: 7200, f1: 900, type: 'highpass', vol: 0.3 }); },
    ltpillar: function (d) { noise(d, { dur: 0.28, f0: 600, f1: 5200, type: 'bandpass', q: 1.6, vol: 0.3, attack: 0.12 }); tone(d, { dur: 0.9, f0: 130.8, f1: 129, wave: 'sine', vol: 0.5, attack: 0.004 }, 0.02); tone(d, { dur: 0.6, f0: 392, f1: 389, wave: 'sine', vol: 0.22, attack: 0.004 }, 0.02); },
    ltfail: function (d) { tone(d, { dur: 0.14, f0: 196, f1: 185, wave: 'square', vol: 0.14 }); tone(d, { dur: 0.22, f0: 147, f1: 139, wave: 'square', vol: 0.14 }, 0.16); },
    snipthread: function (d) { noise(d, { dur: 0.045, f0: 6800, f1: 4200, type: 'bandpass', q: 3, vol: 0.9 }); noise(d, { dur: 0.05, f0: 5200, f1: 2600, type: 'bandpass', q: 3, vol: 1 }, 0.09); clickAt(d, 0.09, 2400, 5, 0.9); tone(d, { dur: 0.35, f0: 988, f1: 420, wave: 'triangle', vol: 0.28 }, 0.1); },
    fatemark: function (d) { for (var i = 0; i < 7; i++) clickAt(d, i * i * 0.011 + i * 0.012, 1500 - i * 70, 5, 0.6); tone(d, { dur: 0.7, f0: 294, f1: 292, wave: 'triangle', vol: 0.4 }, 0.5); tone(d, { dur: 0.7, f0: 440, f1: 438, wave: 'triangle', vol: 0.26 }, 0.5); },
    sealword: function (d) { tone(d, { dur: 0.3, f0: 1480, f1: 370, wave: 'triangle', vol: 0.3 }); clickAt(d, 0.17, 520, 4, 1); clickAt(d, 0.21, 380, 4, 1); noise(d, { dur: 0.1, f0: 1400, f1: 500, type: 'bandpass', q: 2, vol: 0.6 }, 0.17); tone(d, { dur: 0.5, f0: 147, f1: 139, wave: 'triangle', vol: 0.5 }, 0.18); },
    rewind: function (d) { for (var i = 0; i < 14; i++) clickAt(d, 0.03 + i * 0.05, 700 + i * 90, 5, 0.55); [1760, 1480, 1175, 988, 784, 988, 1175, 1760].forEach(function (f, i) { tone(d, { dur: 0.45, f0: f, f1: f, wave: 'triangle', vol: 0.17 }, i * 0.09); }); [392, 587, 784, 1175].forEach(function (f) { tone(d, { dur: 1.5, f0: f, f1: f * 0.998, wave: 'triangle', vol: 0.17, attack: 0.02 }, 0.78); }); },
    goldsave: function (d) { tone(d, { dur: 0.3, f0: 180, f1: 60, wave: 'sine', vol: 0.8 }); [1047, 1319, 1568, 2093].forEach(function (f, i) { tone(d, { dur: 1, f0: f, f1: f * 0.998, wave: 'sine', vol: 0.24 }, 0.03 + i * 0.03); }); noise(d, { dur: 0.3, f0: 2200, f1: 7600, type: 'bandpass', q: 1.2, vol: 0.5, attack: 0.02 }); },
    fateprize: function (d) { [0, 0.05, 0.09, 0.14, 0.2, 0.24, 0.31].forEach(function (at, i) { tone(d, { dur: 0.3, f0: 2637 + (i * 7 % 5) * 220, f1: 2630 + (i * 7 % 5) * 220, wave: 'sine', vol: 0.15 }, at); }); [784, 988, 1175, 1568].forEach(function (f, i) { tone(d, { dur: 0.6, f0: f, f1: f, wave: 'triangle', vol: 0.2 }, 0.1 + i * 0.07); }); },
    // ---- V0.27（巫女）---- 和魂是乾淨的鈴與木頭，荒魂是低沉的鼓、火和鋼
    suzu: function (d, n) { var f = [1568, 1760, 2093, 1760][n || 0]; [0, 0.035, 0.08].forEach(function (at, i) { tone(d, { dur: 0.34, f0: f * (1 + i * 0.012), f1: f, wave: 'sine', vol: 0.2 }, at); tone(d, { dur: 0.16, f0: f * 2.76, f1: f * 2.74, wave: 'sine', vol: 0.09 }, at); }); noise(d, { dur: 0.09, f0: 7200, f1: 5200, type: 'bandpass', q: 3, vol: 0.18 }); },
    kagurain: function (d) { [0, 0.07, 0.14, 0.2, 0.25, 0.29].forEach(function (at) { tone(d, { dur: 0.24, f0: 1976 + Math.random() * 90, f1: 1976, wave: 'sine', vol: 0.17 }, at); }); tone(d, { dur: 1.1, f0: 587, f1: 585, wave: 'triangle', vol: 0.2, attack: 0.08 }, 0.1); tone(d, { dur: 1.1, f0: 880, f1: 878, wave: 'sine', vol: 0.12, attack: 0.1 }, 0.1); },
    answer: function (d) { [[1175, 0], [1760, 0.09], [2349, 0.18]].forEach(function (n) { tone(d, { dur: 0.9, f0: n[0], f1: n[0] * 0.998, wave: 'sine', vol: 0.24 }, n[1]); tone(d, { dur: 0.4, f0: n[0] * 2.76, f1: n[0] * 2.75, wave: 'sine', vol: 0.07 }, n[1]); }); tone(d, { dur: 1, f0: 294, f1: 293, wave: 'sine', vol: 0.24, attack: 0.05 }); },
    cleanse: function (d) { noise(d, { dur: 0.3, f0: 1800, f1: 6800, type: 'bandpass', q: 1.4, vol: 0.32, attack: 0.08 }); [988, 1319, 1976].forEach(function (f, i) { tone(d, { dur: 0.3, f0: f, f1: f, wave: 'sine', vol: 0.16 }, 0.05 + i * 0.05); }); },
    tamagaeshi: function (d, a) { var i, f = a ? [2093, 1760, 1397, 1047, 698] : [698, 1047, 1397, 1760, 2093]; for (i = 0; i < 5; i++) { tone(d, { dur: 0.3, f0: f[i], f1: f[i] * (a ? 0.9 : 1), wave: 'sine', vol: 0.22 }, i * 0.06); tone(d, { dur: 0.14, f0: f[i] * 2.76, f1: f[i] * 2.6, wave: 'sine', vol: 0.07 }, i * 0.06); } if (a) { tone(d, { dur: 0.55, f0: 110, f1: 46, wave: 'sine', vol: 0.8 }, 0.2); noise(d, { dur: 0.45, f0: 500, f1: 1700, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.1 }, 0.2); } },
    shidefan: function (d) { [0, 0.02, 0.045, 0.065, 0.09].forEach(function (at) { noise(d, { dur: 0.08, f0: 3600 + Math.random() * 1800, f1: 2200, type: 'bandpass', q: 1.5, vol: 0.3, attack: 0.01 }, at); }); },
    goheihit: function (d, a) { noise(d, { dur: 0.06, f0: 4800, f1: 1200, vol: 0.7 }); clickAt(d, 0.004, 1150, 3, 0.7); tone(d, { dur: 0.1, f0: 230, f1: 82, wave: 'triangle', vol: 0.5 }); tone(d, { dur: a ? 0.4 : 0.18, f0: a ? 1760 : 2093, f1: a ? 1756 : 2090, wave: 'sine', vol: a ? 0.2 : 0.1 }, 0.01); },
    ofuda: function (d) { for (var i = 0; i < 8; i++) noise(d, { dur: 0.07, f0: 3000 + i * 320, f1: 1900 + i * 200, type: 'bandpass', q: 1.8, vol: 0.38, attack: 0.01 }, i * 0.04); },
    wardup: function (d) { clickAt(d, 0, 820, 5, 1); clickAt(d, 0.13, 820, 5, 0.8); tone(d, { dur: 0.9, f0: 440, f1: 439, wave: 'sine', vol: 0.3, attack: 0.02 }); tone(d, { dur: 0.9, f0: 659, f1: 658, wave: 'sine', vol: 0.22, attack: 0.02 }); tone(d, { dur: 0.35, f0: 1976, f1: 1970, wave: 'sine', vol: 0.12 }); },
    warddown: function (d) { [1319, 988, 740].forEach(function (f, i) { tone(d, { dur: 0.32, f0: f, f1: f * 0.98, wave: 'sine', vol: 0.18 }, i * 0.08); }); },
    wardbreak: function (d) { noise(d, { dur: 0.3, f0: 5600, f1: 900, vol: 0.8 }); [0, 0.03, 0.07, 0.12, 0.2].forEach(function (at) { tone(d, { dur: 0.16, f0: 2400 + Math.random() * 1500, f1: 1800, wave: 'triangle', vol: 0.18 }, at); }); tone(d, { dur: 0.3, f0: 180, f1: 60, wave: 'sine', vol: 0.8 }); },
    wardbump: function (d) { tone(d, { dur: 0.22, f0: 330, f1: 180, wave: 'triangle', vol: 0.5 }); tone(d, { dur: 0.3, f0: 1480, f1: 1470, wave: 'sine', vol: 0.18 }); noise(d, { dur: 0.09, f0: 2600, f1: 700, vol: 0.5 }); },
    wardhit: function (d) { tone(d, { dur: 0.16, f0: 1865, f1: 1840, wave: 'sine', vol: 0.18 }); noise(d, { dur: 0.05, f0: 4200, f1: 1600, vol: 0.4 }); },
    norito: function (d) { [196, 220, 196, 175].forEach(function (f, i) { tone(d, { dur: 0.3, f0: f, f1: f * 0.99, wave: 'triangle', vol: 0.3, attack: 0.06 }, i * 0.23); noise(d, { dur: 0.22, f0: 700, f1: 520, type: 'bandpass', q: 4, vol: 0.18, attack: 0.05 }, i * 0.23); }); tone(d, { dur: 1, f0: 1175, f1: 1760, wave: 'sine', vol: 0.1, attack: 0.5 }); },
    harai: function (d) { noise(d, { dur: 0.34, f0: 1600, f1: 7400, type: 'bandpass', q: 0.9, vol: 0.8, attack: 0.04 }); [[587, 0.5], [1175, 0.36], [1760, 0.28], [2637, 0.14]].forEach(function (n) { tone(d, { dur: 1.7, f0: n[0], f1: n[0] * 0.997, wave: 'sine', vol: 0.5 * n[1] }, 0.06); }); clickAt(d, 0.05, 900, 4, 0.9); },
    homurain: function (d) { noise(d, { dur: 0.24, f0: 260, f1: 1400, type: 'bandpass', q: 0.8, vol: 0.7, attack: 0.16 }); },
    homura: function (d) { noise(d, { dur: 0.6, f0: 2600, f1: 180, vol: 1, attack: 0.02 }); noise(d, { dur: 0.4, f0: 700, f1: 260, type: 'bandpass', q: 0.8, vol: 0.9, attack: 0.05 }, 0.04); tone(d, { dur: 0.45, f0: 130, f1: 38, wave: 'sine', vol: 1 }); [0.12, 0.2, 0.31].forEach(function (at) { clickAt(d, at, 1500 + Math.random() * 1500, 3, 0.4); }); },
    flamehit: function (d) { noise(d, { dur: 0.16, f0: 2200, f1: 340, vol: 0.9 }); tone(d, { dur: 0.16, f0: 150, f1: 48, wave: 'sine', vol: 0.8 }); },
    mugain: function (d) { tone(d, { dur: 0.7, f0: 3520, f1: 3500, wave: 'sine', vol: 0.2 }); tone(d, { dur: 0.5, f0: 98, f1: 49, wave: 'sine', vol: 0.8, attack: 0.02 }); noise(d, { dur: 0.35, f0: 6400, f1: 900, type: 'bandpass', q: 1, vol: 0.5, attack: 0.1 }); },
    mugacut: function (d, a) { noise(d, { dur: 0.09, f0: a ? 7600 : 6400, f1: a ? 2600 : 3400, type: 'bandpass', q: 1.8, vol: 0.55, attack: 0.008 }); tone(d, { dur: 0.1, f0: a ? 2960 : 3300, f1: a ? 2300 : 2700, wave: 'sine', vol: 0.09 }); },
    mugahit: function (d) { tone(d, { dur: 0.12, f0: 240, f1: 70, wave: 'triangle', vol: 0.6 }); noise(d, { dur: 0.05, f0: 5200, f1: 1100, vol: 0.6 }); clickAt(d, 0, 2100, 3, 0.4); },
    mugaend: function (d) { tone(d, { dur: 0.5, f0: 1760, f1: 880, wave: 'sine', vol: 0.18 }); noise(d, { dur: 0.3, f0: 2400, f1: 600, type: 'bandpass', q: 1, vol: 0.25 }); },
    // 三千大世界：神龕展開是一記大鼓加上木頭一根一根立起來；絲線是繃緊的弦；第二斬把聲音壓到最低；拔刀只有一聲很細的刃鳴，安靜半秒之後才裂開
    shrine: function (d) { tone(d, { dur: 0.9, f0: 88, f1: 34, wave: 'sine', vol: 1.2 }); noise(d, { dur: 0.7, f0: 320, f1: 120, vol: 0.7, attack: 0.05 }); [0.1, 0.2, 0.3, 0.4, 0.5, 0.6].forEach(function (at) { clickAt(d, at, 420, 3, 0.7); }); tone(d, { dur: 1.4, f0: 208, f1: 196, wave: 'triangle', vol: 0.26, attack: 0.2 }, 0.1); },
    threads: function (d) { [0, 0.04, 0.09, 0.13, 0.19, 0.24].forEach(function (at, i) { tone(d, { dur: 0.5, f0: 1300 - i * 130, f1: 1220 - i * 130, wave: 'triangle', vol: 0.2 }, at); }); noise(d, { dur: 0.26, f0: 7800, f1: 1800, type: 'bandpass', q: 1.6, vol: 0.5, attack: 0.02 }); },
    gravity: function (d) { noise(d, { dur: 0.05, f0: 3200, f1: 500, vol: 1.3 }); tone(d, { dur: 0.16, f0: 210, f1: 40, wave: 'triangle', vol: 1.3 }); tone(d, { dur: 1.1, f0: 84, f1: 18, wave: 'sine', vol: 1.8 }); tone(d, { dur: 0.5, f0: 152, f1: 30, wave: 'triangle', vol: 0.8 }); noise(d, { dur: 0.8, f0: 520, f1: 80, vol: 1, attack: 0.01 }); [0.08, 0.17, 0.3].forEach(function (at) { clickAt(d, at, 360, 2, 0.8); }); },
    iai: function (d) { noise(d, { dur: 0.06, f0: 9000, f1: 5200, type: 'highpass', vol: 0.3 }); tone(d, { dur: 0.5, f0: 4186, f1: 4150, wave: 'sine', vol: 0.18 }); tone(d, { dur: 0.3, f0: 6272, f1: 6200, wave: 'sine', vol: 0.07 }); },
    rend: function (d) { noise(d, { dur: 0.04, f0: 9000, f1: 3000, type: 'highpass', vol: 1.2 }); tone(d, { dur: 0.2, f0: 260, f1: 38, wave: 'triangle', vol: 1.3 }); noise(d, { dur: 0.7, f0: 8200, f1: 240, vol: 1.2 }); tone(d, { dur: 0.8, f0: 120, f1: 26, wave: 'sine', vol: 1.3 }); tone(d, { dur: 0.35, f0: 2093, f1: 311, wave: 'sawtooth', vol: 0.18 }); [0.05, 0.13, 0.22, 0.36].forEach(function (at) { clickAt(d, at, 900 + Math.random() * 1700, 3, 0.7); }); },
    // ---- V0.21（聖誕魔人）----
    // 生鏽的鈴鐺：不準的金屬聲，走路時（a = 1）多晃一下。伺服器只送位置，左右和遠近照一般的規則（越近越響）
    bell: function (d, a) {
      (a ? [0, 0.1] : [0]).forEach(function (at, i) {
        var f = (i ? 1.12 : 1) * (0.97 + Math.random() * 0.06), v = i ? 0.55 : 1;
        tone(d, { dur: 0.55, f0: 1730 * f, f1: 1690 * f, wave: 'sine', vol: 0.34 * v }, at); tone(d, { dur: 0.4, f0: 2590 * f, f1: 2520 * f, wave: 'sine', vol: 0.2 * v }, at);
        tone(d, { dur: 0.22, f0: 4310 * f, f1: 4200 * f, wave: 'triangle', vol: 0.12 * v }, at); noise(d, { dur: 0.1, f0: 5200, f1: 2600, type: 'bandpass', q: 3, vol: 0.4 * v }, at);
      });
    },
    birchhit: function (d, a) {
      noise(d, { dur: 0.05, f0: 6200, f1: 1800, vol: 0.9 }); [0.012, 0.03, 0.045].forEach(function (at) { clickAt(d, at, 2600 + Math.random() * 1600, 4, 0.5); });
      tone(d, { dur: 0.08, f0: 260, f1: 80, wave: 'triangle', vol: 0.5 }); if (a) { noise(d, { dur: 0.14, f0: 1800, f1: 300, vol: 0.6 }, 0.02); clickAt(d, 0.07, 900, 3, 0.6); }
    },
    clawreach: function (d) { noise(d, { dur: 0.4, f0: 300, f1: 1500, type: 'bandpass', q: 1.2, vol: 0.8, attack: 0.12 }); [0, 0.09, 0.17].forEach(function (at) { tone(d, { dur: 0.09, f0: 1300, f1: 700, wave: 'sawtooth', vol: 0.1 }, 0.08 + at); }); },
    clawgrab: function (d) { noise(d, { dur: 0.14, f0: 3200, f1: 500, type: 'bandpass', q: 1.3, vol: 0.9 }); tone(d, { dur: 0.16, f0: 150, f1: 46, wave: 'sine', vol: 0.9 }); },
    mawopen: function (d) { noise(d, { dur: 0.08, f0: 3000, f1: 900, vol: 0.7 }); tone(d, { dur: 0.42, f0: 90, f1: 190, wave: 'sawtooth', vol: 0.5, attack: 0.04 }); noise(d, { dur: 0.36, f0: 500, f1: 1300, type: 'bandpass', q: 1.1, vol: 0.7, attack: 0.06 }); },
    mawbite: function (d) { clickAt(d, 0, 1500, 2.4, 1); clickAt(d, 0.025, 900, 2.4, 0.9); noise(d, { dur: 0.13, f0: 900, f1: 220, vol: 0.8 }, 0.01); tone(d, { dur: 0.1, f0: 140, f1: 60, wave: 'sine', vol: 0.7 }); },
    mawspit: function (d) { tone(d, { dur: 0.3, f0: 95, f1: 240, wave: 'sawtooth', vol: 0.45, attack: 0.02 }); noise(d, { dur: 0.32, f0: 1500, f1: 260, vol: 0.9, attack: 0.05 }, 0.05); clickAt(d, 0.2, 480, 2, 0.7); },
    unwrap: function (d) { [0, 0.09, 0.2, 0.33, 0.44].forEach(function (at) { noise(d, { dur: 0.09, f0: 5600 - Math.random() * 1500, f1: 2600, type: 'bandpass', q: 0.9, vol: 0.55, attack: 0.02 }, at); }); },
    giftget: function (d) { [880, 1175, 1568].forEach(function (f, i) { tone(d, { dur: 0.22, f0: f, f1: f, wave: 'triangle', vol: 0.32 }, i * 0.07); }); },
    giftgood: function (d) { [659, 784, 988, 1319].forEach(function (f, i) { tone(d, { dur: 0.3, f0: f, f1: f, wave: 'sine', vol: 0.36 }, i * 0.075); tone(d, { dur: 0.18, f0: f * 2.99, f1: f * 2.97, wave: 'sine', vol: 0.08 }, i * 0.075); }); },
    giftbad: function (d) { [659, 622, 466].forEach(function (f, i) { tone(d, { dur: i === 2 ? 0.6 : 0.24, f0: f, f1: i === 2 ? f * 0.82 : f, wave: 'triangle', vol: 0.38 }, i * 0.13); }); tone(d, { dur: 0.5, f0: 494, f1: 380, wave: 'sine', vol: 0.2 }, 0.26); },
    zapwrap: function (d) { [0, 0.06, 0.13, 0.22].forEach(function (at) { noise(d, { dur: 0.05, f0: 6500, f1: 3000, type: 'bandpass', q: 2, vol: 0.5 }, at); tone(d, { dur: 0.05, f0: 1900, f1: 900, wave: 'square', vol: 0.12 }, at); }); tone(d, { dur: 0.35, f0: 118, f1: 112, wave: 'sawtooth', vol: 0.22 }); },
    jack: function (d) { tone(d, { dur: 0.3, f0: 240, f1: 1250, wave: 'triangle', vol: 0.45 }); [0, 0.09, 0.18].forEach(function (at) { tone(d, { dur: 0.08, f0: 1050, f1: 620, wave: 'square', vol: 0.12 }, 0.2 + at); }); },
    // V0.22（偷禮物）：撿到（背得越多音越高）、掉一地、自己這一隊送進煙囪、對方送進去
    // ---- V0.69（奪旗）---- a = 1 對我們是好事、0 是壞事：拿旗（往上兩聲／警報）、掉旗（布落地）、送回旗台（一聲鐘）、得分（號角／低沉的兩聲）
    flagtake: function (d, a) { if (a) { [[523, 0], [784, 0.1], [1047, 0.2]].forEach(function (q) { tone(d, { dur: 0.16, f0: q[0], f1: q[0], wave: 'square', vol: 0.2 }, q[1]); }); } else [0, 0.18, 0.36].forEach(function (w) { tone(d, { dur: 0.15, f0: 880, f1: 620, wave: 'square', vol: 0.26 }, w); }); noise(d, { dur: 0.2, f0: 700, f1: 2600, type: 'bandpass', q: 0.9, vol: 0.3, attack: 0.05 }); },
    flagdrop: function (d, a) { noise(d, { dur: 0.22, f0: 1800, f1: 260, vol: 0.5, attack: 0.01 }); tone(d, { dur: 0.2, f0: a ? 392 : 330, f1: a ? 523 : 196, wave: 'triangle', vol: 0.4 }, 0.06); },
    flagback: function (d, a) { var f = a ? 784 : 440; [[1, 0.4], [2.01, 0.2], [3.02, 0.1]].forEach(function (q) { tone(d, { dur: 0.8 / q[0] + 0.2, f0: f * q[0], f1: f * q[0], wave: 'sine', vol: q[1], attack: 0.002 }); }); if (a) tone(d, { dur: 0.5, f0: 1175, f1: 1175, wave: 'sine', vol: 0.22, attack: 0.002 }, 0.14); },
    flagcap: function (d, a) { (a ? [[523, 0, 0.14], [523, 0.15, 0.1], [784, 0.26, 0.2], [1047, 0.46, 0.55]] : [[294, 0, 0.3], [220, 0.28, 0.6]]).forEach(function (q) { tone(d, { dur: q[2] + 0.1, f0: q[0], f1: q[0], wave: 'sawtooth', vol: 0.2, attack: 0.02 }, q[1]); tone(d, { dur: q[2] + 0.1, f0: q[0] * 1.5, f1: q[0] * 1.5, wave: 'triangle', vol: 0.16, attack: 0.02 }, q[1]); }); },
    giftup: function (d, n) { var b = [1, 1.122, 1.335][Math.max(0, Math.min(2, (n || 1) - 1))]; noise(d, { dur: 0.05, f0: 3200, f1: 1200, vol: 0.3 }); tone(d, { dur: 0.09, f0: 784 * b, f1: 800 * b, wave: 'triangle', vol: 0.45 }); tone(d, { dur: 0.14, f0: 1175 * b, f1: 1180 * b, wave: 'triangle', vol: 0.4 }, 0.07); },
    giftdrop: function (d) { [0, 0.07, 0.15].forEach(function (at, i) { noise(d, { dur: 0.07, f0: 1200 - i * 200, f1: 300, vol: 0.6 }, at); tone(d, { dur: 0.08, f0: 210 - i * 40, f1: 80, wave: 'sine', vol: 0.5 }, at); }); },
    giftin: function (d) { noise(d, { dur: 0.16, f0: 900, f1: 180, vol: 0.5 }); [[1047, 0.04], [1319, 0.11], [1568, 0.18]].forEach(function (q) { tone(d, { dur: 0.22, f0: q[0], f1: q[0], wave: 'triangle', vol: 0.34 }, q[1]); }); },
    giftfoe: function (d) { tone(d, { dur: 0.16, f0: 494, f1: 490, wave: 'triangle', vol: 0.3 }); tone(d, { dur: 0.22, f0: 392, f1: 370, wave: 'triangle', vol: 0.3 }, 0.12); },
    boxput: function (d) { noise(d, { dur: 0.09, f0: 1300, f1: 260, vol: 0.7 }); tone(d, { dur: 0.1, f0: 170, f1: 70, wave: 'sine', vol: 0.6 }); clickAt(d, 0.05, 2400, 3, 0.2); },
    stackup: function (d) { [0, 0.08, 0.17, 0.27].forEach(function (at, i) { noise(d, { dur: 0.1, f0: 1100 - i * 120, f1: 240, vol: 0.7 }, at); clickAt(d, at + 0.01, 700, 2, 0.6); }); tone(d, { dur: 0.35, f0: 78, f1: 40, wave: 'sine', vol: 0.8, attack: 0.05 }); },
    stackdown: function (d) { noise(d, { dur: 0.6, f0: 1500, f1: 160, vol: 0.9 }); [0.02, 0.09, 0.15, 0.24, 0.33].forEach(function (at) { clickAt(d, at, 500 + Math.random() * 700, 2, 0.8); }); tone(d, { dur: 0.3, f0: 95, f1: 38, wave: 'sine', vol: 0.8 }); },
    brickhit: function (d) { clickAt(d, 0, 1250, 2.4, 1); noise(d, { dur: 0.1, f0: 2000, f1: 420, vol: 0.6 }); },
    fluehum: function (d) { noise(d, { dur: 0.5, f0: 260, f1: 620, type: 'bandpass', q: 2, vol: 0.9, attack: 0.16 }); tone(d, { dur: 0.45, f0: 70, f1: 96, wave: 'sine', vol: 0.5, attack: 0.1 }); },
    fluein: function (d) { noise(d, { dur: 0.36, f0: 2600, f1: 260, type: 'bandpass', q: 0.9, vol: 1, attack: 0.03 }); tone(d, { dur: 0.32, f0: 300, f1: 60, wave: 'sine', vol: 0.5 }); },
    flueout: function (d) { noise(d, { dur: 0.45, f0: 3200, f1: 200, vol: 1 }); tone(d, { dur: 0.3, f0: 120, f1: 34, wave: 'sine', vol: 1 }); },
    // 聖誕驚魂夜：燈泡一顆一顆熄掉，接著一記走音的大鐘
    nightfall: function (d) {
      [0, 0.12, 0.2, 0.34].forEach(function (at) { clickAt(d, at, 3200, 5, 0.6); noise(d, { dur: 0.05, f0: 6000, f1: 2400, type: 'bandpass', q: 2, vol: 0.35 }, at); });
      [[196, 1], [207.6, 0.6], [392, 0.4], [554, 0.35]].forEach(function (n) { tone(d, { dur: 2.4, f0: n[0], f1: n[0] * 0.985, wave: 'sine', vol: 0.5 * n[1], attack: 0.01 }, 0.42); });
      noise(d, { dur: 2.2, f0: 240, f1: 700, type: 'bandpass', q: 1.2, vol: 0.5, attack: 0.7 }, 0.3); tone(d, { dur: 1.6, f0: 62, f1: 34, wave: 'sine', vol: 0.8, attack: 0.05 }, 0.4);
    },
    // 結束時長長的笑聲：十三聲「呵」，一聲比一聲低、最後拖長——每一聲是兩道低沉的鋸齒加上氣音
    yulelaugh: function (d) {
      var at = 0, i, f, len;
      for (i = 0; i < 13; i++) {
        f = i < 3 ? 104 + i * 9 : 122 - (i - 3) * 5.6; len = i === 12 ? 0.85 : 0.17 + i * 0.006;
        tone(d, { dur: len, f0: f * 1.16, f1: f * 0.84, wave: 'sawtooth', vol: 0.5, attack: 0.025 }, at); tone(d, { dur: len, f0: f * 2.34, f1: f * 1.66, wave: 'triangle', vol: 0.34, attack: 0.025 }, at);
        noise(d, { dur: len, f0: 860, f1: 520, type: 'bandpass', q: 2.2, vol: 0.7, attack: 0.03 }, at); noise(d, { dur: 0.07, f0: 2600, f1: 1500, type: 'bandpass', q: 1.2, vol: 0.28, attack: 0.02 }, at);
        at += i < 3 ? 0.31 : 0.215 + i * 0.004;
      }
    },
    hexstep: function (d) { [0, 0.17].forEach(function (at) { tone(d, { dur: 0.09, f0: 118, f1: 52, wave: 'sine', vol: 0.75 }, at); noise(d, { dur: 0.06, f0: 1300, f1: 380, vol: 0.42 }, at); clickAt(d, at + 0.012, 2300, 3, 0.16); }); },
    // 第七發魔彈（C）：全場都聽得到的一聲槍響——又重又遠，拖著長長的回音
    hexboom: function (d) {
      noise(d, { dur: 0.6, f0: 6200, f1: 140, vol: 1 }); tone(d, { dur: 0.55, f0: 150, f1: 28, wave: 'sine', vol: 1 }); tone(d, { dur: 0.12, f0: 900, f1: 120, wave: 'square', vol: 0.2 });
      [0.24, 0.5, 0.82].forEach(function (at, i) { noise(d, { dur: 0.5, f0: 1700 - i * 420, f1: 160, vol: 0.34 / (i + 1), attack: 0.03 }, at); });
      noise(d, { dur: 1.3, f0: 3600, f1: 300, type: 'bandpass', q: 1, vol: 0.24, attack: 0.08 }, 0.05);
    },
    // 貫穿魔彈（Q）：比較輕的一發，音高往上勾
    hexseek: function (d) { noise(d, { dur: 0.16, f0: 4800, f1: 700, vol: 0.6 }); tone(d, { dur: 0.13, f0: 260, f1: 70, wave: 'sine', vol: 0.55 }); tone(d, { dur: 0.42, f0: 520, f1: 1240, wave: 'triangle', vol: 0.16, attack: 0.04 }, 0.04); },
    // 傾洩魔彈（E）：a = 1 開始掃射的那一下，0 = 一道一道落下來
    hexrain: function (d, a) {
      if (a) { noise(d, { dur: 0.5, f0: 4200, f1: 240, vol: 0.8 }); tone(d, { dur: 0.45, f0: 130, f1: 36, wave: 'sine', vol: 0.9 }); return; }
      var f = 0.8 + Math.random() * 0.5; noise(d, { dur: 0.08, f0: 5200 * f, f1: 900, vol: 0.32 }); tone(d, { dur: 0.09, f0: 360 * f, f1: 80, wave: 'sine', vol: 0.36 });
    },
    // 傾洩魔彈：八座法陣一座一座在頭上亮起來
    hexcall: function (d) { [392, 494, 587, 740, 784, 988, 1175, 1480].forEach(function (f, i) { tone(d, { dur: 0.7, f0: f, f1: f * 1.006, wave: 'triangle', vol: 0.075, attack: 0.03 }, i * 0.12); }); tone(d, { dur: 1.5, f0: 62, f1: 124, wave: 'sawtooth', vol: 0.12, attack: 0.9 }); noise(d, { dur: 1.4, f0: 300, f1: 2600, type: 'bandpass', q: 1.2, vol: 0.18, attack: 1 }); },
    // 被魔彈貫穿（a = 1 重的一下：第七發）
    hexhit: function (d, a) { noise(d, { dur: 0.14, f0: 4600, f1: 420, vol: 0.7 }); tone(d, { dur: a ? 0.32 : 0.18, f0: a ? 180 : 210, f1: a ? 34 : 56, wave: 'sine', vol: 0.95 }); tone(d, { dur: 0.1, f0: 1500, f1: 500, wave: 'triangle', vol: 0.18 }); noise(d, { dur: 0.4, f0: 1500, f1: 360, type: 'bandpass', q: 0.9, vol: 0.3, attack: 0.03 }, 0.05); },
    hexwall: function (d) { noise(d, { dur: 0.16, f0: 2600, f1: 300, vol: 0.55 }); tone(d, { dur: 0.13, f0: 160, f1: 52, wave: 'sine', vol: 0.6 }); clickAt(d, 0.03, 3400, 5, 0.3); },
    hexburn: function (d) { noise(d, { dur: 0.18, f0: 700, f1: 1500, type: 'bandpass', q: 1, vol: 0.4, attack: 0.03 }); clickAt(d, 0.05, 2600, 4, 0.2); },
    // 纏住技能的鎖鏈：a = 0 扯了一下沒扯開、1 = 碎開
    hexchain: function (d, a) {
      var i, n = a ? 7 : 3;
      for (i = 0; i < n; i++) { var at = i * (a ? 0.035 : 0.06), f = 1500 + Math.random() * 1700; clickAt(d, at, f, 7, 0.45); tone(d, { dur: 0.12, f0: f * 0.8, f1: f * 0.76, wave: 'triangle', vol: 0.12 }, at); }
      if (a) { [587, 880, 1175, 1760].forEach(function (p, j) { tone(d, { dur: 0.8, f0: p, f1: p * 1.004, wave: 'sine', vol: 0.12, attack: 0.02 }, 0.16 + j * 0.05); }); tone(d, { dur: 0.3, f0: 120, f1: 40, wave: 'sine', vol: 0.7 }); }
    },
    // 契約挑到愛人：兩下心跳，上面一個不諧和的音
    hexlover: function (d) { [0, 0.2].forEach(function (at) { tone(d, { dur: 0.16, f0: 92, f1: 44, wave: 'sine', vol: 0.95 }, at); }); [622, 659].forEach(function (f) { tone(d, { dur: 1.1, f0: f, f1: f * 0.985, wave: 'sine', vol: 0.09, attack: 0.25 }, 0.1); }); },
    // 第七發掉頭：法陣倒轉的一聲怪響
    hexdoom: function (d) { noise(d, { dur: 0.35, f0: 5200, f1: 300, vol: 0.8 }); tone(d, { dur: 0.7, f0: 880, f1: 98, wave: 'sawtooth', vol: 0.2, attack: 0.02 }); tone(d, { dur: 0.7, f0: 932, f1: 104, wave: 'sawtooth', vol: 0.16, attack: 0.02 }); tone(d, { dur: 0.5, f0: 70, f1: 34, wave: 'sine', vol: 0.9 }, 0.05); },
    // 喪鐘（食腐者之王的即死年）：一口又低又沉的大鐘——敲擊的悶響，加上幾個不成整數倍的泛音，拖得很長；半秒多以後再敲一聲比較遠的
    toll: function (d) {
      noise(d, { dur: 0.09, f0: 1400, f1: 200, vol: 0.5 });
      [[98, 3.4, 0.5], [196, 2.6, 0.34], [235, 2.2, 0.26], [294, 1.7, 0.18], [392, 1.3, 0.12], [533, 0.8, 0.07]].forEach(function (p) { tone(d, { dur: p[1], f0: p[0], f1: p[0] * 0.995, wave: 'sine', vol: p[2], attack: 0.004 }); });
      [[98, 2.4, 0.2], [235, 1.6, 0.11], [294, 1.2, 0.08]].forEach(function (p) { tone(d, { dur: p[1], f0: p[0], f1: p[0] * 0.995, wave: 'sine', vol: p[2], attack: 0.01 }, 0.75); });
    },
    // ---------------------------------------------------------------- V0.13（劇本：北境關隘）
    // 哨塔上的小鐘：敲兩下，亮而短
    bell: function (d) {
      [0, 0.62].forEach(function (at) {
        noise(d, { dur: 0.03, f0: 5200, f1: 2600, type: 'bandpass', q: 3, vol: 0.3 }, at);
        [[523, 1.7, 0.26], [1187, 1.1, 0.14], [1570, 0.8, 0.09], [2489, 0.4, 0.05]].forEach(function (p) { tone(d, { dur: p[1], f0: p[0], f1: p[0] * 0.998, wave: 'sine', vol: p[2], attack: 0.003 }, at); });
      });
    },
    snow: function (d) { noise(d, { dur: 0.24, f0: 1900, f1: 420, vol: 0.5, attack: 0.02 }); noise(d, { dur: 0.16, f0: 900, f1: 260, vol: 0.4 }, 0.08); },      // 雪堆散開
    // 鏟雪：鐵鏟刮過石板、插進雪裡、往旁邊一甩，兩次
    shovel: function (d) {
      [0, 0.56].forEach(function (at) {
        noise(d, { dur: 0.16, f0: 2700, f1: 1500, type: 'bandpass', q: 2.2, vol: 0.3, attack: 0.03 }, at);
        noise(d, { dur: 0.12, f0: 1100, f1: 420, vol: 0.4 }, at + 0.15);
        noise(d, { dur: 0.2, f0: 1700, f1: 600, vol: 0.2, attack: 0.05 }, at + 0.32);
      });
    },
    wood: function (d) { [[0, 310], [0.07, 250], [0.17, 350]].forEach(function (p) { tone(d, { dur: 0.07, f0: p[1], f1: p[1] * 0.6, wave: 'triangle', vol: 0.4 }, p[0]); clickAt(d, p[0], p[1] * 5, 3, 0.3); }); },      // 木柴互相碰
    flare: function (d) { noise(d, { dur: 0.7, f0: 340, f1: 1200, type: 'bandpass', q: 0.8, vol: 0.4, attack: 0.16 }); for (var i = 0; i < 5; i++) clickAt(d, 0.1 + i * 0.11 + Math.random() * 0.05, 2400 + Math.random() * 1600, 4, 0.26); },      // 火竄起來
    pour: function (d) { noise(d, { dur: 0.9, f0: 620, f1: 1050, type: 'bandpass', q: 2.6, vol: 0.3, attack: 0.1 }); for (var i = 0; i < 6; i++) tone(d, { dur: 0.07, f0: 380 + Math.random() * 260, f1: 620 + Math.random() * 260, wave: 'sine', vol: 0.12 }, 0.08 + i * 0.13); },      // 舀湯
    sip: function (d) { noise(d, { dur: 0.26, f0: 900, f1: 2300, type: 'bandpass', q: 2.4, vol: 0.2, attack: 0.09 }); tone(d, { dur: 0.09, f0: 230, f1: 130, wave: 'sine', vol: 0.34 }, 0.34); tone(d, { dur: 0.08, f0: 210, f1: 120, wave: 'sine', vol: 0.26 }, 0.62); },      // 喝一口、吞下去
    door: function (d) { noise(d, { dur: 0.05, f0: 1500, f1: 500, vol: 0.4 }); tone(d, { dur: 0.13, f0: 135, f1: 58, wave: 'sine', vol: 0.75 }); clickAt(d, 0.09, 1700, 5, 0.3); },      // 木門
    // 門慢慢推開：木軸一格一格地響
    creak: function (d) {
      for (var i = 0; i < 9; i++) { var f = 240 + i * 21 + Math.random() * 34; tone(d, { dur: 0.07, f0: f, f1: f * 1.16, wave: 'sawtooth', vol: 0.09, attack: 0.01 }, i * 0.085 + Math.random() * 0.02); }
      noise(d, { dur: 0.7, f0: 700, f1: 1100, type: 'bandpass', q: 3, vol: 0.1, attack: 0.2 });
    },
    cloth: function (d) { noise(d, { dur: 0.22, f0: 1500, f1: 700, type: 'bandpass', q: 0.9, vol: 0.24, attack: 0.05 }); noise(d, { dur: 0.16, f0: 1900, f1: 900, type: 'bandpass', q: 0.9, vol: 0.18, attack: 0.04 }, 0.2); },      // 毯子掀開
    thud: function (d) { tone(d, { dur: 0.26, f0: 96, f1: 36, wave: 'sine', vol: 1 }); noise(d, { dur: 0.1, f0: 460, f1: 130, vol: 0.5 }); },      // 隔著牆的悶響
    // 聽不懂的話：喉音，每個音都往下掉、含含糊糊的
    voice: function (d) {
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 640; f.Q.value = 1.4; f.connect(d);
      for (var i = 0, at = 0; i < 6; i++) { var b = 92 + Math.random() * 46, l = 0.11 + Math.random() * 0.13; tone(f, { dur: l, f0: b * 1.25, f1: b * 0.72, wave: 'sawtooth', vol: 0.6, attack: 0.03 }, at); noise(f, { dur: l, f0: 900, f1: 500, vol: 0.2, attack: 0.03 }, at); at += l * 0.8 + (i === 1 ? 0.3 : 0.02); }
    },
    talk: function (d, a) { var f = 178 * (a || 1); tone(d, { dur: 0.05, f0: f, f1: f * 0.88, wave: 'triangle', vol: 0.2, attack: 0.006 }); },      // 台詞一個字一個字出來的聲音（a = 這個人的嗓子高低）
    // 遠處有人在閒聊，聽不清楚說什麼
    mutter: function (d, a) {
      var f = ctx.createBiquadFilter(), n = 2 + (Math.random() * 4 | 0), at = 0; f.type = 'lowpass'; f.frequency.value = 760; f.connect(d);
      for (var i = 0; i < n; i++) { var b = 128 * (a || 1) * (0.88 + Math.random() * 0.3), l = 0.08 + Math.random() * 0.1; tone(f, { dur: l, f0: b, f1: b * (0.86 + Math.random() * 0.24), wave: 'sawtooth', vol: 0.17, attack: 0.025 }, at); at += l * 0.95; }
    },
    step: function (d, a) {      // 腳步：0 雪、1 木地板、2 石頭
      if (a === 0) { noise(d, { dur: 0.09, f0: 1700 + Math.random() * 500, f1: 620, vol: 0.26, attack: 0.012 }); noise(d, { dur: 0.06, f0: 2600, f1: 1300, type: 'bandpass', q: 1.6, vol: 0.12 }, 0.045); }
      else if (a === 1) { tone(d, { dur: 0.07, f0: 118 + Math.random() * 18, f1: 62, wave: 'sine', vol: 0.34 }); noise(d, { dur: 0.03, f0: 760, f1: 300, vol: 0.16 }); }
      else { noise(d, { dur: 0.05, f0: 1050 + Math.random() * 260, f1: 420, vol: 0.2 }); tone(d, { dur: 0.045, f0: 150, f1: 80, wave: 'sine', vol: 0.14 }); }
    },
    swish: function (d) { noise(d, { dur: 0.13, f0: 700, f1: 2100, type: 'bandpass', q: 1.3, vol: 0.4, attack: 0.03 }); },      // 東西揮過去
    drop: function (d) { tone(d, { dur: 0.2, f0: 104, f1: 40, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.22, f0: 1500, f1: 340, vol: 0.4, attack: 0.015 }); clickAt(d, 0.12, 1300, 4, 0.18); },      // 人倒在雪上
    // V0.23
    skin: function (d) { var i, n = 2 + (Math.random() * 3 | 0); for (i = 0; i < n; i++) { var at = i * (0.09 + Math.random() * 0.08), f = 330 + Math.random() * 200; tone(d, { dur: 0.09, f0: f, f1: f * 1.24, wave: 'sawtooth', vol: 0.05, attack: 0.03 }, at); noise(d, { dur: 0.08, f0: 900 + Math.random() * 500, f1: 1900, type: 'bandpass', q: 7, vol: 0.5, attack: 0.03 }, at); } },      // 很緊的東西被拉著，一小段一小段
    rip: function (d) { noise(d, { dur: 0.26, f0: 900, f1: 2700, type: 'bandpass', q: 2.4, vol: 0.55, attack: 0.02 }); for (var i = 0; i < 5; i++) clickAt(d, i * 0.045, 1500 + i * 260, 3, 0.2); },      // 線一針一針斷掉
    wheel: function (d) { [0, 0.62, 1.24].forEach(function (at, i) { tone(d, { dur: 0.34, f0: 620 + i * 14, f1: 880, wave: 'triangle', vol: 0.09, attack: 0.1 }, at); noise(d, { dur: 0.5, f0: 420, f1: 260, type: 'lowpass', vol: 0.3, attack: 0.08 }, at); clickAt(d, at + 0.44, 300, 3, 0.2); }); },      // 輪子轉過去，缺油的
    thread: function (d) { noise(d, { dur: 0.3, f0: 2400, f1: 4200, type: 'bandpass', q: 3, vol: 0.16, attack: 0.08 }); clickAt(d, 0.3, 2600, 4, 0.12); },
    pen: function (d) { for (var i = 0, at = 0; i < 9; i++) { noise(d, { dur: 0.05 + Math.random() * 0.07, f0: 3000 + Math.random() * 900, f1: 2300, type: 'bandpass', q: 1.8, vol: 0.2, attack: 0.012 }, at); at += 0.12 + Math.random() * 0.12; } },      // 筆在紙上刮
    tread: function (d) { [0, 0.42, 0.85].forEach(function (at, i) { noise(d, { dur: 0.12, f0: 1200, f1: 460, vol: 0.34 - i * 0.05, attack: 0.02 }, at); }); },      // 外面有人踩著雪走過去
    cut: function (d) { tone(d, { dur: 0.12, f0: 150, f1: 58, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.05, f0: 900, f1: 260, vol: 0.4 }); },      // 刀落在木板上，很短的一下
    knock: function (d) { [0, 0.2, 0.41].forEach(function (at) { tone(d, { dur: 0.1, f0: 208, f1: 96, wave: 'sine', vol: 0.9 }, at); noise(d, { dur: 0.035, f0: 1500, f1: 480, vol: 0.45 }, at); }); },      // 敲門，三下
    // 整扇門被撞了一下：很低的一聲，木頭跟著震，門上的鐵片喀啦響
    ram: function (d) {
      tone(d, { dur: 0.42, f0: 82, f1: 30, wave: 'sine', vol: 1.1 }); noise(d, { dur: 0.13, f0: 900, f1: 170, vol: 0.8 });
      [[0.03, 190], [0.09, 152], [0.17, 171]].forEach(function (p) { tone(d, { dur: 0.09, f0: p[1], f1: p[1] * 0.7, wave: 'triangle', vol: 0.4 }, p[0]); });
      for (var i = 0; i < 4; i++) clickAt(d, 0.06 + i * 0.055, 2100 + Math.random() * 1500, 6, 0.18);
    },
    // 門破掉：一聲悶的、一片裂開的，碎木頭掉一地
    smash: function (d) {
      tone(d, { dur: 0.6, f0: 96, f1: 26, wave: 'sine', vol: 1.2 }); noise(d, { dur: 0.5, f0: 3200, f1: 240, vol: 0.95 });
      for (var i = 0; i < 12; i++) { var at = 0.04 + Math.random() * 0.75, f = 210 + Math.random() * 380; tone(d, { dur: 0.06, f0: f, f1: f * 0.55, wave: 'triangle', vol: 0.34 }, at); clickAt(d, at, f * 6, 3, 0.26); }
    },
    // 很重的木頭家具在石板上拖：一格一格地顫，中間停一下
    drag: function (d) {
      [[0, 0.95], [1.25, 0.6]].forEach(function (p) {
        noise(d, { dur: p[1], f0: 420, f1: 560, type: 'bandpass', q: 3.2, vol: 0.5, attack: 0.08 }, p[0]); noise(d, { dur: p[1], f0: 170, f1: 210, type: 'bandpass', q: 2, vol: 0.5, attack: 0.08 }, p[0]);
        for (var t = 0; t < p[1]; t += 0.043) tone(d, { dur: 0.03, f0: 128 + Math.random() * 34, f1: 92, wave: 'sawtooth', vol: 0.12 }, p[0] + t);
        tone(d, { dur: 0.12, f0: 150, f1: 62, wave: 'sine', vol: 0.6 }, p[0] + p[1]);
      });
    },
    scrape: function (d) {      // 硬的東西刮過門框的木頭
      noise(d, { dur: 0.5, f0: 1500, f1: 2700, type: 'bandpass', q: 5, vol: 0.4, attack: 0.06 }); noise(d, { dur: 0.42, f0: 800, f1: 1250, type: 'bandpass', q: 6, vol: 0.4, attack: 0.05 }, 0.06);
      for (var i = 0; i < 7; i++) clickAt(d, 0.05 + i * 0.062 + Math.random() * 0.02, 1500 + Math.random() * 900, 5, 0.22);
    },
    // 很多人一起喊，隔著風
    roar: function (d) {
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.8; f.connect(d);
      noise(d, { dur: 2.2, f0: 380, f1: 300, type: 'bandpass', q: 0.9, vol: 0.5, attack: 0.5 });
      for (var i = 0; i < 9; i++) { var b = 98 + Math.random() * 96, at = Math.random() * 0.7; tone(f, { dur: 0.9 + Math.random() * 0.8, f0: b * 0.9, f1: b * (1.05 + Math.random() * 0.2), wave: 'sawtooth', vol: 0.2, attack: 0.3 }, at); }
    },
    growl: function (d, a) {      // 喉嚨深處低低的一聲，越後面越沉（a = 第幾級）
      var b = 74 - (a || 1) * 7, f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.connect(d);
      tone(f, { dur: 1.3, f0: b, f1: b * 0.7, wave: 'sawtooth', vol: 0.6, attack: 0.25 }); tone(f, { dur: 1.2, f0: b * 1.51, f1: b * 0.98, wave: 'sawtooth', vol: 0.3, attack: 0.3 }); noise(d, { dur: 1.1, f0: 300, f1: 190, type: 'bandpass', q: 1.2, vol: 0.4, attack: 0.3 });
    },
    chew: function (d) { [0, 0.3, 0.62].forEach(function (at) { noise(d, { dur: 0.07, f0: 900 + Math.random() * 500, f1: 500, type: 'bandpass', q: 1.8, vol: 0.34 }, at); noise(d, { dur: 0.05, f0: 1700, f1: 1100, type: 'bandpass', q: 2.4, vol: 0.18 }, at + 0.07); }); },      // 嚼很硬的東西
    hush: function (d) { noise(d, { dur: 0.42, f0: 3600, f1: 4300, type: 'bandpass', q: 1.1, vol: 0.24, attack: 0.07 }); },      // 噓
    // 有人笑了：一聲一聲往下掉、越來越小，後面跟著換氣
    laugh: function (d) {
      var f = ctx.createBiquadFilter(), n = 4 + (Math.random() * 4 | 0), b = 150 + Math.random() * 120, at = 0, i; f.type = 'bandpass'; f.frequency.value = 780; f.Q.value = 0.9; f.connect(d);
      for (i = 0; i < n; i++) { var k = 1 - i / n * 0.6; tone(f, { dur: 0.1, f0: b * (1.18 - i * 0.045), f1: b * (0.86 - i * 0.03), wave: 'sawtooth', vol: 0.3 * k, attack: 0.014 }, at); noise(f, { dur: 0.08, f0: 1500, f1: 900, type: 'bandpass', q: 0.8, vol: 0.2 * k, attack: 0.012 }, at); at += 0.125 + Math.random() * 0.03; }
      noise(d, { dur: 0.2, f0: 1200, f1: 1900, type: 'bandpass', q: 1.2, vol: 0.05, attack: 0.08 }, at + 0.05);
    },
    clink: function (d) { [0, 0.045 + Math.random() * 0.03].forEach(function (at) { var f = 330 + Math.random() * 130; tone(d, { dur: 0.09, f0: f, f1: f * 0.7, wave: 'triangle', vol: 0.4 }, at); clickAt(d, at, f * 4.6, 4, 0.32); }); noise(d, { dur: 0.1, f0: 1500, f1: 700, vol: 0.08, attack: 0.02 }, 0.06); },      // 兩個木杯碰在一起
    // 一桌人一起喊了一聲，杯子跟著碰
    cheer: function (d) {
      var f = ctx.createBiquadFilter(), i; f.type = 'bandpass'; f.frequency.setValueAtTime(560, ctx.currentTime); f.frequency.linearRampToValueAtTime(980, ctx.currentTime + 0.35); f.Q.value = 0.7; f.connect(d);
      for (i = 0; i < 8; i++) { var b = 118 + Math.random() * 150; tone(f, { dur: 0.5 + Math.random() * 0.35, f0: b * 0.86, f1: b * (1.06 + Math.random() * 0.1), wave: 'sawtooth', vol: 0.2, attack: 0.07 }, Math.random() * 0.12); }
      noise(f, { dur: 0.6, f0: 900, f1: 1300, type: 'bandpass', q: 0.7, vol: 0.2, attack: 0.09 });
      for (i = 0; i < 6; i++) { var at = 0.2 + Math.random() * 0.4, p = 320 + Math.random() * 180; tone(d, { dur: 0.08, f0: p, f1: p * 0.7, wave: 'triangle', vol: 0.2 }, at); clickAt(d, at, p * 4.6, 4, 0.16); }
    },
    // 很近的一口氣，喉嚨裡跟著低低的震動；一秒整就停
    breath: function (d) {
      var t = ctx.currentTime, g = ctx.createGain(), osc = ctx.createOscillator(), sub = ctx.createOscillator(), lp = ctx.createBiquadFilter(), am = ctx.createGain(), lfo = ctx.createOscillator(), dep = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.78, t + 0.05); g.gain.setValueAtTime(0.78, t + 0.93); g.gain.linearRampToValueAtTime(0.0001, t + 1); g.connect(d);
      noise(g, { dur: 1.3, f0: 1500, f1: 420, type: 'bandpass', q: 0.6, vol: 0.75, attack: 0.06 }); noise(g, { dur: 1.2, f0: 420, f1: 190, vol: 0.6, attack: 0.08 });
      osc.type = 'sawtooth'; osc.frequency.setValueAtTime(66, t); osc.frequency.linearRampToValueAtTime(47, t + 1); sub.type = 'sawtooth'; sub.frequency.setValueAtTime(99.5, t); sub.frequency.linearRampToValueAtTime(68, t + 1);
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(420, t); lp.frequency.linearRampToValueAtTime(760, t + 0.4); lp.frequency.linearRampToValueAtTime(360, t + 1); lp.Q.value = 1.2;
      am.gain.value = 0.42; lfo.type = 'triangle'; lfo.frequency.setValueAtTime(27, t); lfo.frequency.linearRampToValueAtTime(19, t + 1); dep.gain.value = 0.3; lfo.connect(dep); dep.connect(am.gain);
      osc.connect(lp); sub.connect(lp); lp.connect(am); am.connect(g); [osc, sub, lfo].forEach(function (o) { o.start(t); o.stop(t + 1.02); });
    },
    blow: function (d) { noise(d, { dur: 0.22, f0: 2600, f1: 700, type: 'bandpass', q: 0.8, vol: 0.22, attack: 0.05 }); },      // 吹熄一盞燈
    boil: function (d) { for (var i = 0; i < 7; i++) tone(d, { dur: 0.06, f0: 170 + Math.random() * 130, f1: 300 + Math.random() * 180, wave: 'sine', vol: 0.2 }, Math.random() * 0.9); noise(d, { dur: 1, f0: 700, f1: 760, type: 'bandpass', q: 1.4, vol: 0.07, attack: 0.3 }); },      // 水滾著
    snap: function (d) { noise(d, { dur: 0.05, f0: 2600, f1: 700, vol: 0.7 }); [[0, 240], [0.05, 170], [0.13, 205]].forEach(function (p) { tone(d, { dur: 0.09, f0: p[1], f1: p[1] * 0.5, wave: 'triangle', vol: 0.5 }, p[0]); clickAt(d, p[0], p[1] * 6, 3, 0.4); }); tone(d, { dur: 0.3, f0: 90, f1: 38, wave: 'sine', vol: 0.8 }, 0.06); },      // 木板斷掉
    bump: function (d) { tone(d, { dur: 0.16, f0: 150, f1: 62, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.05, f0: 900, f1: 300, vol: 0.4 }); },      // 頭撞到門框
    bolt: function (d) { noise(d, { dur: 0.3, f0: 900, f1: 1300, type: 'bandpass', q: 4, vol: 0.2, attack: 0.08 }); tone(d, { dur: 0.1, f0: 190, f1: 90, wave: 'triangle', vol: 0.5 }, 0.3); clickAt(d, 0.3, 1100, 4, 0.3); },      // 木閂推進去
    // 自己的呼吸：吸進去、吐出來；a = 多重（1～5），越重越低、越粗
    gasp: function (d, a) {
      var k = Math.max(1, Math.min(5, a || 1)), v = 0.035 + k * 0.03, f = 1000 - k * 110;
      noise(d, { dur: 0.85, f0: f * 0.8, f1: f * 1.35, type: 'bandpass', q: 0.8, vol: v * 0.7, attack: 0.45 }); noise(d, { dur: 1.25, f0: f * 1.1, f1: f * 0.55, type: 'bandpass', q: 0.7, vol: v, attack: 0.3 }, 0.95);
      if (k > 2) tone(d, { dur: 1, f0: 82 - k * 5, f1: 58 - k * 3, wave: 'triangle', vol: (k - 2) * 0.05, attack: 0.3 }, 1);
    },
    tread: function (d) { tone(d, { dur: 0.17, f0: 74, f1: 40, wave: 'sine', vol: 0.75 }); noise(d, { dur: 0.09, f0: 300, f1: 140, vol: 0.2 }); },      // 隔著牆聽到的腳步
    run: function (d) { noise(d, { dur: 0.05, f0: 620, f1: 240, vol: 0.34 }); tone(d, { dur: 0.06, f0: 130, f1: 70, wave: 'sine', vol: 0.4 }); },      // 跑起來的腳步
    // 食堂裡的一支舞曲，6/8 拍，一次放一小節（a = 第幾小節）：撥弦的旋律、低音、拍手跺腳
    jig: function (d, a) {
      var B = 1.41 / 6, base = 293.66, n = function (s) { return base * Math.pow(2, s / 12); }, i, q;
      var TUNE = [[0, 4, 7, 12, 11, 9], [7, 4, 7, 9, 7, 4], [5, 9, 12, 7, 11, 14], [9, 7, 4, 2, 4, 2], [0, 4, 7, 12, 11, 9], [7, 4, 7, 9, 7, 4], [5, 7, 9, 11, 7, 11], [12, null, 12, 12, null, null]];
      var TUNE2 = [[16, 14, 12, 14, 12, 9], [12, 9, 7, 9, 7, 4], [5, 9, 12, 14, 12, 9], [11, 7, 11, 14, null, 14], [16, 14, 12, 14, 12, 9], [12, 9, 7, 9, 7, 4], [5, 9, 7, 11, 9, 11], [12, null, 7, 12, null, null]], BASS = [[0, 7], [0, 7], [5, 7], [2, 7], [0, 7], [0, 7], [5, 7], [0, 0]];
      var m = (a >> 3) % 2 ? TUNE2[a % 8] : TUNE[a % 8];
      for (i = 0; i < 6; i++) if (m[i] !== null) { q = n(m[i]) * (1 + (Math.random() - 0.5) * 0.004); tone(d, { dur: i % 3 ? 0.24 : 0.36, f0: q, f1: q * 0.998, wave: 'triangle', vol: i % 3 ? 0.13 : 0.19, attack: 0.006 }, i * B + 0.02); tone(d, { dur: 0.13, f0: q * 2, f1: q * 2, wave: 'sine', vol: 0.045, attack: 0.004 }, i * B + 0.02); }
      for (i = 0; i < 2; i++) { q = n(BASS[a % 8][i] - 24); tone(d, { dur: 0.42, f0: q, f1: q * 0.99, wave: 'triangle', vol: 0.3, attack: 0.012 }, i * 3 * B + 0.02); [4, 7].forEach(function (s) { var p = n(BASS[a % 8][i] - 12 + s); tone(d, { dur: 0.16, f0: p, f1: p, wave: 'triangle', vol: 0.045, attack: 0.006 }, (i * 3 + 2) * B + 0.02); }); }
      if (a > 1) { tone(d, { dur: 0.1, f0: 96, f1: 46, wave: 'sine', vol: 0.34 }, 0.02); noise(d, { dur: 0.06, f0: 1700, f1: 900, type: 'bandpass', q: 1, vol: 0.2 }, 3 * B + 0.02); noise(d, { dur: 0.05, f0: 2100, f1: 1200, type: 'bandpass', q: 1, vol: 0.12 }, 3 * B + 0.045); }
    },
    // 隔著門，很小聲地哭：吸兩下鼻子、一聲拖長的氣音
    sob: function (d) {
      var f = 330 + Math.random() * 60, v = 0.07;
      noise(d, { dur: 0.13, f0: 1500, f1: 2300, type: 'bandpass', q: 3, vol: 0.08, attack: 0.05 }); noise(d, { dur: 0.1, f0: 1600, f1: 2500, type: 'bandpass', q: 3, vol: 0.07, attack: 0.04 }, 0.2);
      tone(d, { dur: 0.3, f0: f, f1: f * 0.8, wave: 'triangle', vol: v, attack: 0.06 }, 0.42); tone(d, { dur: 0.2, f0: f * 0.92, f1: f * 0.76, wave: 'triangle', vol: v * 0.8, attack: 0.04 }, 0.74); tone(d, { dur: 0.42, f0: f * 0.86, f1: f * 0.62, wave: 'triangle', vol: v * 0.7, attack: 0.05 }, 0.98);
      noise(d, { dur: 0.6, f0: 900, f1: 600, type: 'bandpass', q: 2, vol: 0.05, attack: 0.1 }, 0.45);
    },
    held: function (d) { noise(d, { dur: 0.12, f0: 1500, f1: 1100, type: 'bandpass', q: 3, vol: 0.09, attack: 0.02 }); tone(d, { dur: 0.1, f0: 190, f1: 150, wave: 'sine', vol: 0.06 }, 0.05); noise(d, { dur: 0.3, f0: 800, f1: 1000, type: 'bandpass', q: 3, vol: 0.04, attack: 0.12 }, 0.55); },      // 憋著氣
    // V0.55 選角動畫：重甲踩進雪裡、長戟拖過雪地、戟尾頓在地上、砸進雪地、手掌貼上玻璃、玻璃裂開
    stgstep: function (d) { tone(d, { dur: 0.3, f0: 74, f1: 30, wave: 'sine', vol: 0.8 }); noise(d, { dur: 0.2, f0: 1500, f1: 380, vol: 0.34, attack: 0.02 }); noise(d, { dur: 0.12, f0: 2700, f1: 1100, type: 'bandpass', q: 1.4, vol: 0.14 }, 0.07); clickAt(d, 0.05, 1500, 5, 0.1); clickAt(d, 0.13, 1150, 5, 0.07); },
    stgdrag: function (d) { noise(d, { dur: 1.1, f0: 900, f1: 520, type: 'bandpass', q: 1.2, vol: 0.24, attack: 0.3 }); noise(d, { dur: 0.9, f0: 2600, f1: 1900, type: 'bandpass', q: 4, vol: 0.06, attack: 0.3 }); },
    stgplant: function (d) { tone(d, { dur: 0.34, f0: 112, f1: 40, wave: 'sine', vol: 0.9 }); noise(d, { dur: 0.16, f0: 1300, f1: 300, vol: 0.4 }); tone(d, { dur: 0.6, f0: 432, f1: 424, wave: 'triangle', vol: 0.07 }); },
    stgslam: function (d) { tone(d, { dur: 0.9, f0: 92, f1: 24, wave: 'sine', vol: 1.2 }); noise(d, { dur: 0.35, f0: 2200, f1: 180, vol: 0.9 }); noise(d, { dur: 1.3, f0: 1700, f1: 500, type: 'bandpass', q: 0.6, vol: 0.34, attack: 0.12 }); tone(d, { dur: 0.7, f0: 318, f1: 300, wave: 'triangle', vol: 0.1 }); },
    stgpalm: function (d) { tone(d, { dur: 0.16, f0: 168, f1: 78, wave: 'sine', vol: 0.7 }); noise(d, { dur: 0.06, f0: 1100, f1: 420, vol: 0.25 }); noise(d, { dur: 0.5, f0: 1900, f1: 2500, type: 'bandpass', q: 7, vol: 0.07, attack: 0.14 }, 0.05); },
    stgcrack: function (d) { for (var i = 0; i < 7; i++) clickAt(d, i * 0.014 + Math.random() * 0.05, 3000 + Math.random() * 4200, 7, 0.42 - i * 0.03); noise(d, { dur: 0.09, f0: 6800, f1: 3400, type: 'highpass', vol: 0.3 }); tone(d, { dur: 0.22, f0: 2900 + Math.random() * 600, f1: 2500, wave: 'triangle', vol: 0.06 }); },
    stgrune: function (d) { [523, 784, 1047].forEach(function (f, i) { tone(d, { dur: 0.9 - i * 0.12, f0: f, f1: f * 1.012, wave: 'sine', vol: 0.12, attack: 0.05 }, i * 0.05); }); noise(d, { dur: 0.6, f0: 900, f1: 5200, type: 'bandpass', q: 3, vol: 0.12, attack: 0.18 }); },      // 法陣、符文亮起
    stgneck: function (d) { for (var i = 0; i < 4; i++) { clickAt(d, i * 0.05 + Math.random() * 0.03, 420 + Math.random() * 520, 4, 0.5 - i * 0.06); tone(d, { dur: 0.04, f0: 190 - i * 18, f1: 90, wave: 'triangle', vol: 0.3 }, i * 0.05); } },      // 脖子轉過頭
    stgsnuff: function (d) { noise(d, { dur: 0.3, f0: 1300, f1: 260, vol: 0.34, attack: 0.03 }); noise(d, { dur: 0.7, f0: 4200, f1: 2600, type: 'highpass', vol: 0.04, attack: 0.1 }, 0.12); },      // 火被吹熄
    stgdrape: function (d) { noise(d, { dur: 0.75, f0: 700, f1: 1500, type: 'bandpass', q: 0.7, vol: 0.3, attack: 0.2 }); noise(d, { dur: 0.5, f0: 2600, f1: 1700, type: 'bandpass', q: 1.1, vol: 0.1, attack: 0.15 }, 0.12); },      // 一層紗簾滑過去
    stgcurtain: function (d) { noise(d, { dur: 1.7, f0: 420, f1: 700, type: 'bandpass', q: 0.8, vol: 0.4, attack: 0.4 }); for (var i = 0; i < 9; i++) clickAt(d, 0.1 + i * 0.16 + Math.random() * 0.04, 1500 + Math.random() * 700, 6, 0.09); },      // 厚布幕沿著軌道拉開
    stgwing: function (d) { noise(d, { dur: 0.42, f0: 260, f1: 620, type: 'bandpass', q: 0.9, vol: 0.45, attack: 0.12 }); },      // 皮翼張開
    stglamp: function (d) { clickAt(d, 0, 1700, 5, 0.5); tone(d, { dur: 0.09, f0: 210, f1: 120, wave: 'square', vol: 0.12 }); tone(d, { dur: 0.7, f0: 100, f1: 99, wave: 'sawtooth', vol: 0.025, attack: 0.05 }, 0.04); },      // 聚光燈的開關
    stgcane: function (d) { tone(d, { dur: 0.13, f0: 260, f1: 120, wave: 'triangle', vol: 0.8 }); clickAt(d, 0, 2100, 5, 0.5); noise(d, { dur: 0.9, f0: 900, f1: 500, type: 'bandpass', q: 0.8, vol: 0.07, attack: 0.02 }, 0.05); },      // 短杖敲一下木地板，空劇院的回音
    stgwood: function (d) { tone(d, { dur: 0.08, f0: 124, f1: 62, wave: 'sine', vol: 0.5 }); noise(d, { dur: 0.04, f0: 900, f1: 320, vol: 0.2 }); },      // 皮鞋踩在木頭上
    stgtune: function (d) { [220, 293.7, 440, 659.3].forEach(function (f, i) { var w = 1 + (Math.random() - 0.5) * 0.02; tone(d, { dur: 1.15, f0: f * w * 0.985, f1: f * (1 + (Math.random() - 0.5) * 0.004), wave: 'sawtooth', vol: 0.035, attack: 0.3 }, i * 0.11); }); },      // 各自在調音
    stgbows: function (d) { [98, 146.8, 196, 293.7, 440, 587.3].forEach(function (f, i) { [1, 1.004].forEach(function (k) { tone(d, { dur: 1.1, f0: f * k, f1: f * k, wave: 'sawtooth', vol: 0.075 - i * 0.006, attack: 0.03 }); }); }); noise(d, { dur: 0.16, f0: 2600, f1: 1400, type: 'bandpass', q: 0.8, vol: 0.2, attack: 0.01 }); },      // 所有的弓一起落下
    stgglass: function (d) { [2350, 3520, 5270].forEach(function (f, i) { tone(d, { dur: 0.5 - i * 0.12, f0: f * (1 + Math.random() * 0.01), f1: f * 0.995, wave: 'sine', vol: 0.16 - i * 0.04 }); }); clickAt(d, 0, 3200, 7, 0.5); clickAt(d, 0.11, 2700, 7, 0.25); clickAt(d, 0.19, 2900, 8, 0.14); noise(d, { dur: 0.5, f0: 900, f1: 420, type: 'bandpass', q: 0.9, vol: 0.16, attack: 0.06 }, 0.08); },      // 酒杯倒在木桌上，酒流出來
    stgtick: function (d) { clickAt(d, 0, 2600, 9, 0.5); tone(d, { dur: 0.05, f0: 720, f1: 540, wave: 'triangle', vol: 0.16 }); clickAt(d, 0.06, 1500, 8, 0.12); },      // 大時鐘走一格
    stgscale: function (d) { tone(d, { dur: 0.5, f0: 140, f1: 66, wave: 'triangle', vol: 0.5 }); [1720, 2480].forEach(function (f, i) { tone(d, { dur: 0.6 - i * 0.2, f0: f, f1: f * 0.99, wave: 'sine', vol: 0.1 }, 0.03 + i * 0.03); }); for (var i = 0; i < 5; i++) clickAt(d, 0.04 + i * 0.05 + Math.random() * 0.02, 3000 + Math.random() * 1400, 9, 0.16); },      // 秤盤沉下去，鍊子抖了一下
    stgchime: function (d) { [98, 196.5, 261, 392, 587].forEach(function (f, i) { tone(d, { dur: 2.2 - i * 0.32, f0: f, f1: f * 0.998, wave: 'sine', vol: 0.34 - i * 0.055, attack: 0.004 }); }); clickAt(d, 0, 900, 4, 0.5); },      // 十二點，「噹」一聲
    stgpages: function (d) { for (var i = 0; i < 4; i++) noise(d, { dur: 0.16, f0: 2400 + Math.random() * 1200, f1: 1300, type: 'bandpass', q: 0.9, vol: 0.2, attack: 0.05 }, i * 0.16 + Math.random() * 0.04); },      // 書頁自己翻動
    stgbell: function (d) { [2093, 2637, 3322, 4186].forEach(function (f, i) { tone(d, { dur: 1.1 - i * 0.18, f0: f * (1 + Math.random() * 0.004), f1: f, wave: 'sine', vol: 0.11 - i * 0.02 }, i * 0.012); }); [0.09, 0.17, 0.28].forEach(function (at) { clickAt(d, at, 5200 + Math.random() * 1500, 9, 0.1); }); },      // 神樂鈴
    paper: function (d) { noise(d, { dur: 0.12, f0: 3600, f1: 5200, type: 'bandpass', q: 1.1, vol: 0.26, attack: 0.03 }); noise(d, { dur: 0.1, f0: 2500, f1: 3900, type: 'bandpass', q: 1.4, vol: 0.18, attack: 0.02 }, 0.1); }
  };

  // ---------------------------------------------------------------- V0.13：一直在的環境音（風、火、一群人說話的嗡嗡聲），和把所有聲音關掉的開關
  var amb = null, mute = null, silent = false, popAt = 0;
  function ambient(o) {
    if (!ctx || ctx.state !== 'running') return;
    var t = ctx.currentTime, k;
    if (!o) { if (amb) for (k in amb) amb[k].gain.setTargetAtTime(0, t, 0.25); return; }
    if (!amb) {
      var n = ctx.sampleRate * 7, buf = ctx.createBuffer(1, n, ctx.sampleRate), c = buf.getChannelData(0), i;
      for (i = 0; i < n; i++) c[i] = Math.random() * 2 - 1;
      var layer = function (type, f, q, at) { var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(0, at); return { g: g, f: fl }; };
      var sway = function (param, hz, depth) { var os = ctx.createOscillator(), g = ctx.createGain(); os.frequency.value = hz; g.gain.value = depth; os.connect(g); g.connect(param); os.start(); };
      var rn = layer('highpass', 2300, 0.4, 3), rn2 = layer('bandpass', 620, 0.8, 6);      // V0.55：雨打在玻璃上
      var rm = layer('lowpass', 120, 0.5, 2);      // V0.55：大房間裡很低的空氣聲
      var w = layer('bandpass', 430, 1.1, 0), w2 = layer('bandpass', 980, 3.2, 2), f = layer('lowpass', 210, 0.6, 4), p = layer('bandpass', 430, 1.3, 5), p2 = layer('bandpass', 760, 1.6, 1);
      sway(w.f.frequency, 0.09, 170); sway(w2.f.frequency, 0.063, 260); sway(p.f.frequency, 3.1, 120); sway(p2.f.frequency, 4.3, 170);
      amb = { wind: w.g, wind2: w2.g, fire: f.g, crowd: p.g, crowd2: p2.g, rain: rn.g, rain2: rn2.g, room: rm.g };
    }
    amb.wind.gain.setTargetAtTime(o.wind * 0.42, t, 0.5); amb.wind2.gain.setTargetAtTime(o.wind * 0.12, t, 0.7);
    amb.rain.gain.setTargetAtTime((o.rain || 0) * 0.055, t, 0.4); amb.rain2.gain.setTargetAtTime((o.rain || 0) * 0.13, t, 0.4); amb.room.gain.setTargetAtTime((o.room || 0) * 0.5, t, 0.5);
    if (o.rain > 0.05 && !silent) for (k = 0; k < 9; k++) { var dr = out(undefined, undefined, o.rain); if (dr) clickAt(dr, 0.3 + k * 0.6 + Math.random() * 0.5, 900 + Math.random() * 1500, 6, 0.1); }      // 幾滴比較大的雨珠
    amb.fire.gain.setTargetAtTime(o.fire * 0.9, t, 0.3);
    amb.crowd.gain.setTargetAtTime(o.crowd * 0.13, t, 0.5); amb.crowd2.gain.setTargetAtTime(o.crowd * 0.06, t, 0.5);
    if (o.fire > 0.05 && t > popAt && !silent) { popAt = t + 0.12 + Math.random() * 0.7; var d = out(undefined, undefined, o.fire * 1.6); if (d) clickAt(d, 0, 1700 + Math.random() * 2600, 4, 0.3); }      // 柴火劈啪
  }
  // 關掉（或打開）全部的聲音：接在總音量後面，和玩家調的音量無關
  function hush(on) { silent = !!on; if (mute) mute.gain.setTargetAtTime(on ? 0 : 1, ctx.currentTime, on ? 0.015 : 0.6); }
  // V0.27（三千大世界）：聲音變小（k = 剩幾成，1 = 恢復）。和 hush() 用同一個音量；劇本把聲音關掉的時候不動它
  function duck(k) { if (mute && ctx && !silent) mute.gain.setTargetAtTime(k, ctx.currentTime, 0.12); }

  // V0.53（女妖的「沉默的旋律」）。mode：0 正常、1 耳鳴（其他聲音變模糊，left = 1 剛開始 ~ 0 快好了）、2 站在沉默裡（全部聽不到）
  function veil(mode, left) {
    if (!veilG || !ctx) return; var key = mode === 1 ? 1 + Math.ceil(left * 6) / 10 : mode; if (key === veilOn) return; veilOn = key; var t = ctx.currentTime, lift = mode === 1 ? Math.max(0, 1 - left / 0.5) : 1;      // 後半段慢慢變清楚
    veilG.gain.setTargetAtTime(mode === 2 ? 0 : mode === 1 ? 0.45 + 0.4 * lift : 1, t, mode === 2 ? 0.015 : 0.08);
    veilF.frequency.setTargetAtTime(mode === 1 ? 420 + 2600 * lift : CLEAR, t, 0.05);
  }
  // 蜂鳴（burst）、耳鳴（ring，n = 幾秒）：走自己的那一條路，音量有上限。設定開了「減少刺耳音效」就改成低沉的悶響
  function harsh(kind, x, y, n) {
    if (!ctx || ctx.state !== 'running' || PA.Settings.data.volume <= 0 || silent) return;
    try {
      var g = ctx.createGain(), d = x === undefined ? 0 : Math.hypot(x - ear.x, y - ear.y), k = Math.max(0, 1 - d / 520), soft = !!PA.Settings.data.softNoise, f; if (k <= 0.05) return; g.gain.value = k; g.connect(harshG);
      if (kind === 'ring') {
        if (soft) { tone(g, { dur: n, f0: 96, f1: 74, wave: 'sine', vol: 0.2, attack: 0.15 }); return; }
        tone(g, { dur: n, f0: 2960, f1: 2900, wave: 'sine', vol: 0.16, attack: 0.05 }); tone(g, { dur: n * 0.8, f0: 3010, f1: 2990, wave: 'sine', vol: 0.08, attack: 0.1 }); return;
      }
      if (soft) { tone(g, { dur: 0.7, f0: 86, f1: 40, wave: 'sine', vol: 1 }); noise(g, { dur: 0.5, f0: 260, f1: 90, vol: 0.5, attack: 0.02 }); return; }
      f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; f.connect(g);
      [0, 0.1, 0.2, 0.32].forEach(function (at, i) { tone(f, { dur: 0.09 + (i === 3 ? 0.3 : 0), f0: 311, f1: 305, wave: 'square', vol: 0.4 }, at); tone(f, { dur: 0.09 + (i === 3 ? 0.3 : 0), f0: 330, f1: 326, wave: 'sawtooth', vol: 0.3 }, at); });
      noise(f, { dur: 0.75, f0: 2400, f1: 900, type: 'bandpass', q: 0.6, vol: 0.8, attack: 0.003 }); tone(g, { dur: 0.5, f0: 92, f1: 44, wave: 'sine', vol: 0.7 });
    } catch (e) { /* 聲音失敗不影響遊戲 */ }
  }

  PA.Audio = {
    veil: veil, harsh: harsh, harshMax: HARSH_MAX,      // V0.53
    init: init,
    get ready() { return !!ctx; },
    names: function () { return Object.keys(S); },
    setEar: function (x, y) { ear.x = x; ear.y = y; },
    earDist: function (x, y) { return Math.hypot(x - ear.x, y - ear.y); },      // V0.17.1：離聽的位置多遠
    ear: function () { return ear; },
    kit: function () { return ctx && ctx.state === 'running' && !silent && PA.Settings.data.volume > 0 ? { ctx: ctx, master: master, noise: noise, tone: tone, out: out, buf: noiseBuf } : null; },      // V0.56：賭場的環境音自己安排（casinosound.js）
    ambient: ambient, hush: hush, duck: duck,
    bus: function () { return ctx && ctx.state === 'running' && !silent ? { ctx: ctx, out: master } : null; },      // V0.36：樂曲（public/js/diesirae.js）接在同一個音量後面
    // name: 音效名稱；x, y: 世界座標（省略 = 介面音）；arg: 該音效的參數；vol: 額外音量倍率
    play: function (name, x, y, arg, vol, range) {
      if (!ctx || ctx.state !== 'running' || !S[name] || PA.Settings.data.volume <= 0 || silent) return;
      // 同一種聲音太密集時略過，避免 16 人混戰爆音
      var key = name + (arg === undefined ? '' : arg), now = ctx.currentTime;
      if (lastPlay[key] && now - lastPlay[key] < 0.018) return;
      lastPlay[key] = now;
      if (name === 'foot' && veilOn >= 1 && veilOn < 2) vol = (vol === undefined ? 1 : vol) * 0.3;      // 耳鳴的時候聽不清腳步聲（V0.53）
      try { var d = out(x, y, vol === undefined ? 1 : vol, range); if (d) S[name](d, arg); } catch (e) { /* 聲音失敗不影響遊戲 */ }
    }
  };
})();
