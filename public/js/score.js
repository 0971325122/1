/*
 * PIXEL ARENA - 樂團指揮的三個樂章（V0.47，PA.Score）：全部用 Web Audio 即時合成，沒有任何錄音檔
 *
 * 旋律是自己寫的；第一樂章開頭的走向參考貝多芬《悲愴》第二樂章 Adagio cantabile（公共財），沒有照譜抄。三首用同一個動機（往下、再往上跳），所以接在一起像同一首曲子的三段。
 *   1 Adagio Cantabile    降 A 大調、4/4，四分音符 60：唱的線條、底下是十六分音符的分解和弦
 *   2 Moderato            F 小調、6/8，**每 0.8 秒一個重拍**（= 遊戲的拍子，定音鼓加撥弦，落在 server/maestro.js 判定的同一刻）。八分音符 0.267 秒，換算成四分音符大約 112
 *   3 Presto Passionato   F 小調、2/4，四分音符 180：一直跑的八分音符
 *
 * 同步：伺服器的快照 msg.pd 帶著「這一首演奏了幾秒」，public/js/ensemble.js 每一幀呼叫 sync(第幾首, 幾秒)；所以晚進場、切回分頁的人也對得上，中板的重拍一定和判定同一個時間軸。
 *   換下一首：新的從頭進來，舊的 XF 秒內退掉（兩首疊在一起過去）；演完：最後一個和弦留著慢慢散掉。
 * 音量：自己的一條（設定頁「樂章音量」，PA.Settings 的 music），接在總音量後面；神父的〈震怒之日〉正在播的時候自動降到 DUCK。
 * TUNES 是純資料，Node 也能載入（測試用）。
 */
(function (root, factory) {
  var api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PA.Score = api.player(root.PA);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var XF = 0.35, DUCK = 0.22, AHEAD = 0.4, GAIN = 0.34;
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
    // 一格 = 一個八分音符（0.8 / 3 秒）；每三格一個重拍。24 格 = 八拍一圈
    { grid: 0.8 / 3, len: 24, pulse: 3, voices: [
      { v: 'reed', g: 0.2, n: line('F5:2 C5:1 | Ab5:1 G5:1 F5:1 | E5:2 G5:1 | C5:3 | Db5:2 F5:1 | Bb5:1 Ab5:1 G5:1 | Ab5:1 G5:1 E5:1 | F5:3') },
      { v: 'pluck', g: 0.17, n: broken(['F3 C4 Ab4', 'F3 C4 Ab4', 'C3 G3 E4', 'C3 G3 E4', 'Bb2 F3 Db4', 'Bb2 F3 Db4', 'C3 G3 Bb3', 'F3 C4 Ab4'], 1) },
      { v: 'drum', g: 0.6, n: line('F2:3 F2:3 C2:3 C2:3 Bb1:3 Bb1:3 C2:3 F2:3') }] },
    // 一格 = 一拍（1/3 秒）。16 拍一圈
    { grid: 1 / 3, len: 16, voices: [
      { v: 'run', g: 0.11, n: broken(['F5 C5 Ab4 C5', 'F5 G5 Ab5 F5', 'Db5 Ab4 F4 Ab4', 'Db5 Eb5 F5 Db5', 'Bb4 Db5 F5 Bb5', 'Ab5 G5 F5 Db5', 'C5 E5 G5 Bb5', 'Ab5 G5 F5 E5'], 0.5) },
      { v: 'horn', g: 0.15, n: line('F4:3 C5:1 | Db5:3 Ab4:1 | Bb4:2 Db5:2 | C5:1 Bb4:1 G4:1 E4:1') },
      { v: 'pluck', g: 0.2, n: line('F2:1 C3:1 F2:1 C3:1 Db2:1 Ab2:1 Db2:1 Ab2:1 Bb1:1 F2:1 Bb1:1 F2:1 C2:1 G2:1 C2:1 E2:1') },
      { v: 'drum', g: 0.34, n: line('F2:2 F2:2 Db2:2 Db2:2 Bb1:2 Bb1:2 C2:1 C2:1 C2:1 C2:1') }] }
  ];
  var END = [null, ['Ab2', 'Eb3', 'C4', 'Ab4', 'C5'], ['F2', 'C3', 'Ab3', 'F4', 'C5'], ['F2', 'C3', 'Ab3', 'F4', 'Ab4', 'F5']];

  function player(PA) {
    var now = 0, on = 0, bus = null, seg = null, live = [], made = 0, errs = '', starts = 0, ducked = false, lost = 0;
    function vol() { var d = PA.Settings && PA.Settings.data; return d && typeof d.music === 'number' ? d.music : 0.7; }
    function note(dst, v, f, at, dur, g0) {
      var c = bus.ctx, g = c.createGain(), L = { sing: [['triangle', 1, 1], ['sine', 2, 0.22]], soft: [['triangle', 1, 1]], pad: [['sawtooth', 1, 1], ['sawtooth', 1.004, 0.8]], reed: [['triangle', 1, 1], ['square', 1, 0.13]], pluck: [['triangle', 1, 1], ['sine', 2, 0.4]], run: [['sawtooth', 1, 1]], horn: [['sawtooth', 1, 0.7], ['triangle', 1, 0.8]], drum: [['sine', 1, 1]] }[v],
        at0 = { sing: 0.05, soft: 0.01, pad: 0.12, reed: 0.03, pluck: 0.004, run: 0.006, horn: 0.03, drum: 0.003 }[v], hold = { sing: 1.05, soft: 1.6, pad: 1.05, reed: 0.95, pluck: 0.9, run: 0.95, horn: 0.98, drum: 1 }[v], cut = { pad: 520, run: 2400, horn: 1500, soft: 1800 }[v], end = at + (v === 'drum' ? 0.42 : Math.max(0.08, dur * hold)), out = g, i, o, p;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(g0, at + at0);
      if (v === 'sing' || v === 'pad' || v === 'horn' || v === 'reed') g.gain.setValueAtTime(g0 * 0.8, Math.max(at + at0, end - 0.12)); g.gain.exponentialRampToValueAtTime(0.0001, end);
      if (cut) { out = c.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = cut; out.Q.value = 0.6; out.connect(g); }
      g.connect(dst);
      for (i = 0; i < L.length; i++) { o = c.createOscillator(); o.type = L[i][0]; o.frequency.setValueAtTime(f * L[i][1] * (v === 'drum' ? 1.5 : 1), at); if (v === 'drum') o.frequency.exponentialRampToValueAtTime(f, at + 0.07); p = o; if (L[i][2] !== 1) { p = c.createGain(); p.gain.value = L[i][2]; o.connect(p); } p.connect(out); o.start(at); o.stop(end + 0.03); live.push([o, end + 0.05]); made++; }
    }
    function start(piece, t) {
      bus = PA.Audio && PA.Audio.bus ? PA.Audio.bus() : null; if (!bus) return false;
      var c = bus.ctx, g = c.createGain(), n = c.currentTime; g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(1, n + (t > 0.5 ? 0.3 : 0.05)); g.connect(master()); seg = { piece: piece, g: g, t0: n - t, done: t - 0.02 }; starts++; return true;
    }
    var mg = null, mgOf = null;
    function master() { if (!mg || mgOf !== bus.ctx) { mg = bus.ctx.createGain(); mg.gain.value = level(); mg.connect(bus.out); mgOf = bus.ctx; } return mg; }
    function level() { return GAIN * vol() * (ducked ? DUCK : 1); }
    // 退場：慢慢變小，還沒開始的音不用一個一個停（增益已經是 0）
    function leave(s, secs) { if (!s || !bus) return; var n = bus.ctx.currentTime, g = s.g; try { g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), n); g.gain.exponentialRampToValueAtTime(0.0001, n + secs); setTimeout(function () { try { g.disconnect(); } catch (e) { /* 已經拔掉了 */ } }, secs * 1000 + 200); } catch (e) { /* 聲音失敗不影響遊戲 */ } }
    // 排接下來 AHEAD 秒裡要開始的音
    function fill() {
      var T = TUNES[seg.piece], c = bus.ctx, to = c.currentTime - seg.t0 + AHEAD, span = T.len * T.grid, k0 = Math.floor(Math.max(0, seg.done) / span), k1 = Math.floor(to / span), k, i, j, V, q, at;
      for (k = k0; k <= k1; k++) for (i = 0; i < T.voices.length; i++) { V = T.voices[i]; for (j = 0; j < V.n.length; j++) { q = V.n[j]; at = k * span + q[1] * T.grid; if (at > seg.done && at <= to) note(seg.g, V.v, hz(q[0]), Math.max(c.currentTime + 0.005, seg.t0 + at), q[2] * T.grid, V.g); } }
      seg.done = to;
    }
    // piece 0 = 沒有人在演奏；t 這一首演奏了幾秒（伺服器說的）
    function sync(piece, t, duck) {
      if (!!duck !== ducked) { ducked = !!duck; if (mg) mg.gain.setTargetAtTime(level(), mgOf.currentTime, 0.25); }
      on = piece; if (!piece || vol() <= 0) { if (seg) { leave(seg, 0.6); seg = null; } return; }
      var b = PA.Audio && PA.Audio.bus ? PA.Audio.bus() : null; if (!b) { seg = null; return; }
      if (seg && (seg.piece !== piece || bus.ctx !== b.ctx)) { leave(seg, XF); seg = null; }
      if (seg && Math.abs(b.ctx.currentTime - seg.t0 - t) > 0.12) { if (++lost > 6) { leave(seg, 0.12); seg = null; } } else lost = 0;      // 差太多（卡住、切走分頁）：重新對一次
      if (!seg && !start(piece, t)) return; fill(); now = t;
      for (var i = live.length - 1, n = b.ctx.currentTime; i >= 0; i--) if (live[i][1] < n) live.splice(i, 1);
    }
    // 演完：最後一個和弦
    function finale(piece) { if (!seg || !bus || vol() <= 0) return; var c = bus.ctx.currentTime + 0.01, g = bus.ctx.createGain(), L = END[piece]; g.connect(master()); for (var i = 0; i < L.length; i++) note(g, piece === 1 ? 'sing' : 'horn', hz(L[i]), c + (piece === 1 ? i * 0.05 : 0), piece === 1 ? 1.6 : 0.9, piece === 1 ? 0.13 : 0.1); if (piece !== 1) note(g, 'drum', hz('F2'), c, 0.5, 0.6); leave(seg, 0.25); seg = null; }
    function stop() { if (seg) { leave(seg, 0.15); seg = null; } on = 0; }
    function guard(f) { return function () { try { return f.apply(null, arguments); } catch (e) { if (!errs) { errs = String(e && e.message || e); if (typeof console !== 'undefined') console.error('[Score]', e); } } }; }
    if (PA.Settings && PA.Settings.on) PA.Settings.on(function (k) { if (k === 'music' && mg) mg.gain.setTargetAtTime(level(), mgOf.currentTime, 0.05); });
    return { sync: guard(sync), finale: guard(finale), stop: guard(stop), TUNES: TUNES, debug: { get on() { return on; }, get piece() { return seg ? seg.piece : 0; }, get made() { return made; }, get live() { return live.length; }, get starts() { return starts; }, get ducked() { return ducked; }, get errs() { return errs; }, get at() { return now; } } };
  }
  return { player: player, TUNES: TUNES, hz: hz, END: END };
});
