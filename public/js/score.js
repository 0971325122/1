/*
 * PIXEL ARENA - 樂團指揮的樂曲（V0.48，PA.Score）
 *
 * 四首都是真人的錄音（FILES，public/audio/；出處、授權在 CREDITS.txt，設定頁和 README 也有——**一定要標示**）：
 *   1 慢板 貝多芬《悲愴》第二樂章    2 中板 比才〈鬥牛士之歌〉的副歌    3 急板 舒曼 Presto passionato    4 返始詠嘆調 阿雷格里 Miserere
 *   剪在完整的樂句，比遊戲裡的演奏時間長一點點：演完之後最後一個音還在散掉。怎麼剪的在 tools/conductor-audio.js。
 * 場上有樂團指揮才下載（warm，public/js/ensemble.js 叫的）。拿不到、或演奏開始 WAIT 秒內還沒載完，這一首就用**合成版**（TUNES），不會中途換。
 *   合成版的旋律是自己寫的（第一首開頭的走向參考《悲愴》第二樂章，公共財），三首用同一個動機；第四首是參考 Miserere 高音段落走向的合唱。
 * 從頭再奏（capo）：舉棒 1.5 秒是很輕的海頓《驚愕》第二樂章主題（公共財，用程式合成），完成的瞬間全樂團一聲巨響，疊上約 0.6 秒的蜂鳴器。蜂鳴器有自己的上限（BUZZ 加一個限幅器），一樣受音量設定控制。
 *
 * 中板的重拍：真人的速度會浮動，第幾秒是重拍寫在 shared/beats.js（伺服器判定用同一份）。合成版的中板也照那張表走，不是固定的間隔。
 * 同步：伺服器的快照 msg.pd 帶著「這一首演奏了幾秒」，public/js/ensemble.js 每一幀呼叫 sync(第幾首, 幾秒)；所以晚進場、切回分頁的人也對得上，重拍一定和判定同一個時間軸。
 *   MP3 前面會多出編碼器的空白（ENC 秒）：有的瀏覽器會自己拿掉，有的不會——看解出來的長度就知道（比 len 長 = 沒拿掉），播的時候跳過。
 *   換下一首：新的從頭進來，舊的 XF 秒內退掉。
 * 音量：自己的一條（設定頁「樂章音量」，PA.Settings 的 music），接在總音量後面；神父的〈震怒之日〉正在播的時候自動降到 DUCK。
 * TUNES、FILES 是純資料，Node 也能載入（測試用）。
 */
(function (root, factory) {
  var api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else { root.PA.Score = api.player(root.PA); root.PA.ScoreMake = function () { return api.player(root.PA); }; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var XF = 0.35, DUCK = 0.22, AHEAD = 0.4, GAIN = 0.34, WAIT = 4, ENC = 0.025, LOUD = 2, SYN = 1.7, BUZZ = 0.3;
  // len = 剪好的長度（tools/conductor-audio.js 印出來的）
  var FILES = [null, { src: 'audio/conductor-adagio.mp3', len: 47.35 }, { src: 'audio/conductor-moderato.mp3', len: 61.35 }, { src: 'audio/conductor-presto.mp3', len: 41.55 }, { src: 'audio/conductor-aria.mp3', len: 45.55 }];
  var BEATS = typeof module === 'object' && module.exports ? require('../../shared/beats.js') : (typeof PA !== 'undefined' && PA.BEATS) || (typeof self !== 'undefined' && self.PA && self.PA.BEATS);
  // 音名 → 頻率
  var STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function hz(n) { var m = /^([A-G])(b|#)?(\d)$/.exec(n), k = STEP[m[1]] + (m[2] === 'b' ? -1 : (m[2] === '#' ? 1 : 0)) + 12 * (+m[3] + 1); return 440 * Math.pow(2, (k - 69) / 12); }
  // 一串「音:長度」（長度的單位 = 這一首的格子；. = 休息）→ [[音, 第幾格, 幾格]]
  function line(s, at) { var o = [], t = at || 0; s.split(/\s+/).forEach(function (q) { if (!q || q === '|') return; var p = q.split(':'), d = +p[1]; if (p[0] !== '.') o.push([p[0], t, d]); t += d; }); o.len = t - (at || 0); return o; }
  function broken(list, each) { var o = [], t = 0; list.forEach(function (ch) { var c = ch.split(' '); for (var i = 0; i < c.length; i++) { o.push([c[i], t, each]); t += each; } }); return o; }

  var TUNES = [null,
    // 一格 = 一拍（1 秒）。12 拍一圈
    { grid: 1, len: 12, voices: [
      { v: 'sing', g: 0.3, n: line('C5:1.5 Bb4:0.5 | Eb5:1 Db5:1 | C5:0.75 Eb5:0.25 Ab5:1 | G5:0.75 F5:0.25 Eb5:1 | F5:1 Db5:0.5 Bb4:0.5 | C5:1 Bb4:1') },
      { v: 'soft', g: 0.075, n: broken(['Ab3 Eb4 C4 Eb4', 'Ab3 Eb4 C4 Eb4', 'G3 Eb4 Db4 Eb4', 'G3 Eb4 Bb3 Eb4', 'Ab3 Eb4 C4 Eb4', 'F3 C4 Ab3 C4', 'C4 G4 Eb4 G4', 'C4 Ab4 Eb4 Ab4', 'Bb3 F4 Db4 F4', 'Bb3 F4 Db4 F4', 'Ab3 Eb4 C4 Eb4', 'G3 Eb4 Db4 Eb4'], 0.25) },
      { v: 'pad', g: 0.05, n: line('Ab2:2 | Eb3:2 | Ab2:1 F2:1 | C3:1 Ab2:1 | Bb2:2 | Ab2:1 Eb3:1') }] },
    // 一格 = 一個八分音符；每三格一個重拍，重拍在第幾秒照 BEATS（grid 只是平均的長度）。24 格 = 八拍一圈
    { grid: 0.965 / 3, len: 24, pulse: 3, beats: true, voices: [
      { v: 'reed', g: 0.2, n: line('F5:2 C5:1 | Ab5:1 G5:1 F5:1 | E5:2 G5:1 | C5:3 | Db5:2 F5:1 | Bb5:1 Ab5:1 G5:1 | Ab5:1 G5:1 E5:1 | F5:3') },
      { v: 'pluck', g: 0.17, n: broken(['F3 C4 Ab4', 'F3 C4 Ab4', 'C3 G3 E4', 'C3 G3 E4', 'Bb2 F3 Db4', 'Bb2 F3 Db4', 'C3 G3 Bb3', 'F3 C4 Ab4'], 1) },
      { v: 'drum', g: 0.6, n: line('F2:3 F2:3 C2:3 C2:3 Bb1:3 Bb1:3 C2:3 F2:3') }] },
    // 一格 = 一拍（1/3 秒）。16 拍一圈
    { grid: 1 / 3, len: 16, voices: [
      { v: 'run', g: 0.11, n: broken(['F5 C5 Ab4 C5', 'F5 G5 Ab5 F5', 'Db5 Ab4 F4 Ab4', 'Db5 Eb5 F5 Db5', 'Bb4 Db5 F5 Bb5', 'Ab5 G5 F5 Db5', 'C5 E5 G5 Bb5', 'Ab5 G5 F5 E5'], 0.5) },
      { v: 'horn', g: 0.15, n: line('F4:3 C5:1 | Db5:3 Ab4:1 | Bb4:2 Db5:2 | C5:1 Bb4:1 G4:1 E4:1') },
      { v: 'pluck', g: 0.2, n: line('F2:1 C3:1 F2:1 C3:1 Db2:1 Ab2:1 Db2:1 Ab2:1 Bb1:1 F2:1 Bb1:1 F2:1 C2:1 G2:1 C2:1 E2:1') },
      { v: 'drum', g: 0.34, n: line('F2:2 F2:2 Db2:2 Db2:2 Bb1:2 Bb1:2 C2:1 C2:1 C2:1 C2:1') }] },
    // 一格 = 一拍（1.5 秒）：無伴奏合唱，女高音慢慢爬到最高的 C 再走下來。15 拍一圈
    { grid: 1.5, len: 15, voices: [
      { v: 'choir', g: 0.12, n: line('G4:2 Bb4:1 Bb4:1 C5:1 | Eb5:1 D5:1 G5:1 C6:2 | B5:0.5 A5:0.5 G5:1 F#5:1 G5:2') },
      { v: 'choir', g: 0.08, n: line('D4:2 F4:1 F4:1 G4:1 | G4:1 G4:1 Bb4:1 Eb5:2 | D5:1 D5:1 D5:1 D5:2') },
      { v: 'choir', g: 0.08, n: line('Bb3:2 D4:1 D4:1 Eb4:1 | C4:1 B3:1 D4:1 G4:2 | G4:1 Bb3:1 A3:1 B3:2') },
      { v: 'choir', g: 0.09, n: line('G2:2 Bb2:1 Bb2:1 C3:1 | C3:1 G2:1 G2:1 C3:2 | G2:1 D3:1 D3:1 G2:2') }] }
  ];
  var END = [null, ['Ab2', 'Eb3', 'C4', 'Ab4', 'C5'], ['F2', 'C3', 'Ab3', 'F4', 'C5'], ['F2', 'C3', 'Ab3', 'F4', 'Ab4', 'F5'], ['G2', 'D4', 'B3', 'G5']];
  // 第 g 格在第幾秒
  function when(T, g) { return T.beats && BEATS ? BEATS.at(g / T.pulse) : g * T.grid; }

  // 海頓《驚愕》第二樂章的主題（前兩小節）、那一聲巨響的和弦
  var CAPO = ['C4', 'C4', 'E4', 'E4', 'G4', 'G4', 'E4'], STEP8 = 1.5 / 8, BANG = ['G2', 'D3', 'G3', 'B3', 'D4', 'G4', 'B4', 'G5'];

  function player(PA) {
    var now = 0, on = 0, bus = null, seg = null, live = [], made = 0, errs = '', starts = 0, ducked = false, lost = 0;
    function vol() { var d = PA.Settings && PA.Settings.data; return d && typeof d.music === 'number' ? d.music : 0.7; }
    function note(dst, v, f, at, dur, g0) {
      var c = bus.ctx, g = c.createGain(), L = { sing: [['triangle', 1, 1], ['sine', 2, 0.22]], soft: [['triangle', 1, 1]], pad: [['sawtooth', 1, 1], ['sawtooth', 1.004, 0.8]], reed: [['triangle', 1, 1], ['square', 1, 0.13]], pluck: [['triangle', 1, 1], ['sine', 2, 0.4]], run: [['sawtooth', 1, 1]], choir: [['sawtooth', 1, 0.6], ['sawtooth', 1.006, 0.6], ['triangle', 1, 0.8]], horn: [['sawtooth', 1, 0.7], ['triangle', 1, 0.8]], drum: [['sine', 1, 1]] }[v],
        at0 = { choir: 0.18, sing: 0.05, soft: 0.01, pad: 0.12, reed: 0.03, pluck: 0.004, run: 0.006, horn: 0.03, drum: 0.003 }[v], hold = { choir: 1.12, sing: 1.05, soft: 1.6, pad: 1.05, reed: 0.95, pluck: 0.9, run: 0.95, horn: 0.98, drum: 1 }[v], cut = { choir: 1300, pad: 520, run: 2400, horn: 1500, soft: 1800 }[v], end = at + (v === 'drum' ? 0.42 : Math.max(0.08, dur * hold)), out = g, i, o, p;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(g0, at + at0);
      if (v === 'choir' || v === 'sing' || v === 'pad' || v === 'horn' || v === 'reed') g.gain.setValueAtTime(g0 * 0.8, Math.max(at + at0, end - 0.12)); g.gain.exponentialRampToValueAtTime(0.0001, end);
      if (cut) { out = c.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = cut; out.Q.value = 0.6; out.connect(g); }
      g.connect(dst);
      for (i = 0; i < L.length; i++) { o = c.createOscillator(); o.type = L[i][0]; o.frequency.setValueAtTime(f * L[i][1] * (v === 'drum' ? 1.5 : 1), at); if (v === 'drum') o.frequency.exponentialRampToValueAtTime(f, at + 0.07); p = o; if (L[i][2] !== 1) { p = c.createGain(); p.gain.value = L[i][2]; o.connect(p); } p.connect(out); o.start(at); o.stop(end + 0.03); live.push([o, end + 0.05]); made++; }
    }
    // ---- 錄音：0 還沒要、1 下載中、2 可以播、-1 沒有
    var got = [null, {}, {}, {}, {}], want = false, since = 0, capoG = null, hushed = 0;
    function warm() {
      if (want) return; want = true;
      for (var i = 1; i <= 4; i++) (function (q, F) {
        q.st = -1; if (!F.len || typeof window.fetch !== 'function') return; q.st = 1;
        window.fetch(window.PA && window.PA.asset ? window.PA.asset(F.src) : F.src).then(function (r) { if (!r.ok) throw new Error('沒有錄音'); return r.arrayBuffer(); }).then(function (b) { q.raw = b; }).catch(function () { q.st = -1; });
      })(got[i], FILES[i]);
    }
    // 下載好了就解（要等瀏覽器讓聲音開始才能解）。一次解一首
    function decode(b) { for (var i = 1; i <= 4; i++) (function (q, F) { if (!q.raw) return; var d = q.raw; q.raw = null; b.ctx.decodeAudioData(d, function (o) { if (o && o.duration >= F.len - 0.5) { q.buf = o; q.skip = o.duration > F.len + 0.02 ? ENC : 0; q.st = 2; } else q.st = -1; }, function () { q.st = -1; }); })(got[i], FILES[i]); }
    function startFile(piece, t) {
      var q = got[piece], c = bus.ctx, n = c.currentTime + 0.01, g = c.createGain(), src = c.createBufferSource(); g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(LOUD, n + (t > 0.5 ? 0.3 : 0.03)); g.connect(master());
      src.buffer = q.buf; src.connect(g); if (t + q.skip < q.buf.duration) src.start(n, t + q.skip); seg = { piece: piece, g: g, t0: n - t, done: t, src: src }; starts++; return true;
    }
    function start(piece, t) {
      bus = PA.Audio && PA.Audio.bus ? PA.Audio.bus() : null; if (!bus) return false; var q = got[piece];
      if (q.st === 2) return startFile(piece, t); if (q.st === 1 && Date.now() - since < WAIT * 1000) return false;      // 還在下載：先等一下，太久就用合成的
      var c = bus.ctx, g = c.createGain(), n = c.currentTime; g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(SYN, n + (t > 0.5 ? 0.3 : 0.05)); g.connect(master()); seg = { piece: piece, g: g, t0: n - t, done: t - 0.02 }; starts++; return true;
    }
    var mg = null, mgOf = null;
    function master() { if (!mg || mgOf !== bus.ctx) { mg = bus.ctx.createGain(); mg.gain.value = level(); mg.connect(bus.out); mgOf = bus.ctx; } return mg; }
    function level() { return GAIN * vol() * (ducked ? DUCK : 1); }
    // 退場：慢慢變小，還沒開始的音不用一個一個停（增益已經是 0）
    function leave(s, secs) { if (!s || !bus) return; var n = bus.ctx.currentTime, g = s.g; try { g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), n); g.gain.exponentialRampToValueAtTime(0.0001, n + secs); setTimeout(function () { try { if (s.src) s.src.stop(); } catch (e0) { /* 已經停了 */ } try { g.disconnect(); } catch (e) { /* 已經拔掉了 */ } }, secs * 1000 + 200); } catch (e) { /* 聲音失敗不影響遊戲 */ } }
    // 排接下來 AHEAD 秒裡要開始的音
    function fill() {
      if (seg.src) return; var T = TUNES[seg.piece], c = bus.ctx, to = c.currentTime - seg.t0 + AHEAD, span = T.len * T.grid, k0 = Math.max(0, Math.floor(Math.max(0, seg.done) / span) - 1), k1 = Math.floor(to / span) + 1, k, i, j, V, q, at, a1;
      for (k = k0; k <= k1; k++) for (i = 0; i < T.voices.length; i++) { V = T.voices[i]; for (j = 0; j < V.n.length; j++) { q = V.n[j]; at = when(T, k * T.len + q[1]); if (at > seg.done && at <= to) { a1 = when(T, k * T.len + q[1] + q[2]); note(seg.g, V.v, hz(q[0]), Math.max(c.currentTime + 0.005, seg.t0 + at), a1 - at, V.g); } } }
      seg.done = to;
    }
    // piece 0 = 沒有人在演奏；t 這一首演奏了幾秒（伺服器說的）
    function sync(piece, t, duck) {
      if (!!duck !== ducked) { ducked = !!duck; if (mg) mg.gain.setTargetAtTime(level(), mgOf.currentTime, 0.25); }
      if (piece !== on) since = Date.now(); on = piece; if (!piece || vol() <= 0) { if (seg) { leave(seg, 0.6); seg = null; } return; }
      var b = PA.Audio && PA.Audio.bus ? PA.Audio.bus() : null; if (!b) { seg = null; return; } decode(b);
      if (seg && (seg.piece !== piece || bus.ctx !== b.ctx)) { leave(seg, XF); seg = null; }
      if (seg && Math.abs(b.ctx.currentTime - seg.t0 - t) > 0.12) { if (++lost > 6) { leave(seg, 0.12); seg = null; } } else lost = 0;      // 差太多（卡住、切走分頁）：重新對一次
      if (!seg && !start(piece, t)) return; fill(); now = t;
      for (var i = live.length - 1, n = b.ctx.currentTime; i >= 0; i--) if (live[i][1] < n) live.splice(i, 1);
    }
    // 演完：錄音自己會收尾（回傳還要多久）；合成版補最後一個和弦
    function finale(piece) { if (!seg || !bus || vol() <= 0) return 0; if (seg.src) return Math.max(0, FILES[piece].len - (bus.ctx.currentTime - seg.t0)); var c = bus.ctx.currentTime + 0.01, g = bus.ctx.createGain(), L = END[piece]; g.connect(master()); for (var i = 0; i < L.length; i++) note(g, piece === 1 ? 'sing' : 'horn', hz(L[i]), c + (piece === 1 ? i * 0.05 : 0), piece === 1 ? 1.6 : 0.9, piece === 1 ? 0.13 : 0.1); if (piece !== 1) note(g, 'drum', hz('F2'), c, 0.5, 0.6); leave(seg, 0.25); seg = null; }
    // 從頭再奏：1 舉棒（很輕的主題）、2 完成（全樂團巨響＋蜂鳴器）、3 中斷
    function capo(st) {
      var b = PA.Audio && PA.Audio.bus ? PA.Audio.bus() : null, c, n, i, g, L, o, lim, lp, env; if (capoG) { try { capoG.gain.setTargetAtTime(0.0001, capoG.context.currentTime, 0.03); } catch (e) { /* 換過聲音了 */ } capoG = null; }
      if (seg && bus && seg.g) { n = bus.ctx.currentTime; seg.g.gain.cancelScheduledValues(n); seg.g.gain.setTargetAtTime((seg.src ? LOUD : SYN) * (st === 1 ? 0.12 : 1), n, 0.12); }
      if (!b || vol() <= 0) return; bus = b; c = b.ctx; n = c.currentTime + 0.02; g = c.createGain(); g.connect(master());
      if (st === 1) { capoG = g; g.gain.value = 1.8; L = CAPO; for (i = 0; i < L.length; i++) { note(g, 'pluck', hz(L[i]), n + i * STEP8, STEP8 * 0.8, 0.2); note(g, 'soft', hz(L[i]) / 2, n + i * STEP8, STEP8 * 0.7, 0.12); } return; }
      if (st !== 2) return; g.gain.value = 1.3; L = BANG; for (i = 0; i < L.length; i++) note(g, i < 3 ? 'pluck' : 'horn', hz(L[i]), n, 0.75, 0.24); note(g, 'drum', hz('G1'), n, 0.9, 1.5); note(g, 'run', hz('G5'), n, 0.4, 0.16);
      lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.08; lim.connect(master());      // 蜂鳴器：先過限幅器，再怎麼疊都不會超過上限
      env = c.createGain(); env.gain.setValueAtTime(0.0001, n); env.gain.linearRampToValueAtTime(BUZZ, n + 0.008); env.gain.setValueAtTime(BUZZ, n + 0.54); env.gain.linearRampToValueAtTime(0.0001, n + 0.6); env.connect(lim);
      lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(env); [[118, 'square'], [119.6, 'square'], [236, 'sawtooth']].forEach(function (q) { o = c.createOscillator(); o.type = q[1]; o.frequency.value = q[0]; o.connect(lp); o.start(n); o.stop(n + 0.62); }); buzzes++;
    }
    var buzzes = 0;
    function stop() { if (capoG) capo(3); if (seg) { leave(seg, 0.15); seg = null; } on = 0; }
    function guard(f) { return function () { try { return f.apply(null, arguments); } catch (e) { if (!errs) { errs = String(e && e.message || e); if (typeof console !== 'undefined') console.error('[Score]', e); } } }; }
    if (PA.Settings && PA.Settings.on) PA.Settings.on(function (k) { if (k === 'music' && mg) mg.gain.setTargetAtTime(level(), mgOf.currentTime, 0.05); });
    return { sync: guard(sync), finale: guard(finale), stop: guard(stop), warm: guard(warm), capo: guard(capo), TUNES: TUNES, FILES: FILES, debug: { got: got, get src() { return !!(seg && seg.src); }, get buzzes() { return buzzes; }, get on() { return on; }, get piece() { return seg ? seg.piece : 0; }, get made() { return made; }, get live() { return live.length; }, get starts() { return starts; }, get ducked() { return ducked; }, get errs() { return errs; }, get at() { return now; } } };
  }
  return { player: player, TUNES: TUNES, FILES: FILES, hz: hz, END: END, when: when, CAPO: CAPO, BANG: BANG, STEP8: STEP8, BUZZ: BUZZ };
});
