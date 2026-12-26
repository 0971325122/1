/*
 * PIXEL ARENA - 〈震怒之日〉（V0.36 第二批；神父進入第二階段之後全場同步播放的樂曲）
 *
 * 曲子：威爾第《安魂曲》的〈震怒之日〉（Dies irae，1874 年；作品本身是公有領域）。
 * 這個檔案裡的是**用程式合成的改編**：照開頭那一段的樣子編的——四記全體奏的重擊配上反拍的大鼓、合唱從高音半音階往下、弦樂的快速音階，
 * 16 小節循環。不是照總譜逐音、也不是真人的錄音；沒有用到任何錄音檔，所以沒有錄音的授權問題。
 *
 * 要換成真正的錄音：把有授權的檔案放在 public/audio/dies-irae.mp3（網址 audio/dies-irae.mp3）。有這個檔案就改播它，沒有就播合成的。
 * 錄音各有版權（曲子是公有領域，演奏和錄製不是），放進去以前要確認那一份錄音可以用在公開的網站上。
 *
 * 同步：伺服器的快照 xs.p 帶著「樂曲已經播了幾秒」，public/js/liturgy.js 每一幀呼叫 sync(on, 秒數)——
 *   on 變成 true：從那個秒數開始播（晚進場的人也對得上）；on 變成 false：立刻中斷（最後一擊）。
 * 聲音接在 PA.Audio 的總音量後面（bus()）；瀏覽器還沒讓聲音開始（還沒有任何操作）就先不播，之後能播的時候照時間接上。
 */
(function () {
  'use strict';
  var PA = window.PA;
  var FILE = 'audio/dies-irae.mp3';
  var BEAT = 0.375, BAR = 4, BARS = 16, LOOP = BEAT * BAR * BARS;     // 四分音符 160 一分鐘；16 小節 = 24 秒
  var N = { G2: 98, A2: 110, Bb2: 116.54, B2: 123.47, C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, F3: 174.61, Fs3: 185, G3: 196, A3: 220, Bb3: 233.08, C4: 261.63, D4: 293.66, Eb4: 311.13, F4: 349.23, Fs4: 369.99, G4: 392, A4: 440, Bb4: 466.16, C5: 523.25, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880, Bb5: 932.33 };
  var GM = [N.G2, N.D3, N.G3, N.Bb3, N.D4, N.G4, N.Bb4, N.D5], D7 = [N.D3, N.A3, N.C4, N.Fs4, N.A4, N.D5], CM = [N.C3, N.G3, N.C4, N.Eb4, N.G4, N.C5], GMD = [N.D3, N.G3, N.Bb3, N.D4, N.G4, N.Bb4];
  var DOWN = [N.G5, N.F5, N.Eb5, N.D5, N.C5, N.Bb4, N.A4, N.G4], UP = [N.G4, N.A4, N.Bb4, N.C5, N.D5, N.Eb5, N.Fs5, N.G5];
  // 一小節一筆：s 重擊（和弦）、d 大鼓落在第幾拍、c 合唱 [[音, 第幾拍, 幾拍]]、r 弦樂的音階、b 低音 [[音, 第幾拍, 幾拍]]
  var SCORE = [
    { s: GM, d: [2] }, { s: GM, d: [2] }, { s: GM, d: [2] }, { s: GM, d: [2, 3, 3.5] },
    { s: GM, d: [2], c: [[N.G5, 0, 4]], r: DOWN, b: [[N.G2, 0, 4]] },
    { d: [2], c: [[N.G5, 0, 2], [N.Fs5, 2, 2]], r: UP, b: [[N.A2, 0, 4]] },
    { s: GMD, d: [2], c: [[N.F5, 0, 2], [N.E5, 2, 2]], r: DOWN, b: [[N.Bb2, 0, 2], [N.B2, 2, 2]] },
    { d: [2, 3], c: [[N.Eb5, 0, 2], [N.D5, 2, 2]], r: UP, b: [[N.C3, 0, 2], [N.Cs3, 2, 2]] },
    { s: GMD, d: [2], c: [[N.D5, 0, 4]], r: DOWN, b: [[N.D3, 0, 4]] },
    { s: D7, d: [2], c: [[N.D5, 0, 2], [N.C5, 2, 2]], r: UP, b: [[N.D3, 0, 4]] },
    { s: GM, d: [2], c: [[N.Bb4, 0, 2], [N.D5, 2, 2]], r: DOWN, b: [[N.G2, 0, 4]] },
    { s: D7, d: [1, 2, 3], c: [[N.A4, 0, 4]], r: UP, b: [[N.D3, 0, 4]] },
    { s: CM, d: [2], c: [[N.Eb5, 0, 2], [N.G5, 2, 2]], r: DOWN, b: [[N.C3, 0, 4]] },
    { s: GMD, d: [2], c: [[N.G5, 0, 2], [N.D5, 2, 2]], r: UP, b: [[N.D3, 0, 4]] },
    { s: D7, d: [1, 2, 3], c: [[N.Fs5, 0, 3], [N.A5, 3, 1]], r: DOWN, b: [[N.D3, 0, 4]] },
    { s: GM, d: [0, 2, 2.5, 3, 3.5], c: [[N.G5, 0, 3]], b: [[N.G2, 0, 3]] }
  ];
  var on = false, mode = '', gain = null, bus = null, t0 = 0, nextBar = 0, live = [], el = null, fileOK = 0, made = 0, starts = 0, stops = 0, pos0 = 0;

  function vol() { return PA.Settings && PA.Settings.data ? PA.Settings.data.volume : 1; }
  function keep(node, end) { live.push([node, end]); made++; }
  function osc(type, f, at, dur, peak, attack, dst, detune) {
    var c = bus.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, at); if (detune) o.detune.setValueAtTime(detune, at);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(dst); o.start(at); o.stop(at + dur + 0.03); keep(o, at + dur + 0.05);
  }
  function filt(type, f, q) { var c = bus.ctx, n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q || 0.7; n.connect(gain); return n; }
  // 全體奏的一記重擊
  function stab(at, ch, dur) { var lp = filt('lowpass', 2400, 0.8), i; for (i = 0; i < ch.length; i++) { osc('sawtooth', ch[i], at, dur, 0.085, 0.006, lp, i & 1 ? 7 : -7); } osc('square', ch[0] / 2, at, dur * 1.2, 0.12, 0.006, lp, 0); }
  // 大鼓（反拍）
  function drum(at) { var c = bus.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(92, at); o.frequency.exponentialRampToValueAtTime(34, at + 0.32); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.75, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.42); o.connect(g); g.connect(gain); o.start(at); o.stop(at + 0.46); keep(o, at + 0.5); osc('triangle', 180, at, 0.05, 0.2, 0.002, gain, 0); }
  // 合唱：兩個稍微走音的鋸齒波過一個「啊」的共鳴
  function choir(at, f, dur) { var bp = filt('bandpass', 1050, 1.1); osc('sawtooth', f, at, dur, 0.13, 0.05, bp, -9); osc('sawtooth', f, at, dur, 0.13, 0.05, bp, 9); osc('sawtooth', f / 2, at, dur, 0.09, 0.05, bp, 4); }
  // 弦樂的快速音階：一拍兩個音
  function run(at, notes) { var lp = filt('lowpass', 3200, 0.7), i; for (i = 0; i < notes.length; i++) osc('square', notes[i], at + i * BEAT / 2, BEAT * 0.48, 0.035, 0.004, lp, 0); }
  function bass(at, f, dur) { var lp = filt('lowpass', 520, 0.9); osc('sawtooth', f, at, dur, 0.16, 0.01, lp, 0); }
  function bar(i, at) {
    var B = SCORE[i % BARS], k;
    if (B.s) stab(at, B.s, BEAT * 1.6);
    for (k = 0; B.d && k < B.d.length; k++) drum(at + B.d[k] * BEAT);
    for (k = 0; B.c && k < B.c.length; k++) choir(at + B.c[k][1] * BEAT, B.c[k][0], B.c[k][2] * BEAT * 0.98);
    if (B.r) run(at, B.r);
    for (k = 0; B.b && k < B.b.length; k++) bass(at + B.b[k][1] * BEAT, B.b[k][0], B.b[k][2] * BEAT * 0.98);
  }
  function startSynth(pos) {
    bus = PA.Audio && PA.Audio.bus ? PA.Audio.bus() : null;
    if (!bus) return false;                              // 聲音還不能播：下一幀再試
    gain = bus.ctx.createGain(); gain.gain.value = 0.42; gain.connect(bus.out);
    t0 = bus.ctx.currentTime - pos; nextBar = Math.ceil(pos / (BEAT * BAR) - 0.02); mode = 'synth'; live.length = 0;
    return true;
  }
  function stopSynth() {
    var i;
    if (gain) { try { gain.disconnect(); } catch (e) { /* 已經拔掉了 */ } }
    for (i = 0; i < live.length; i++) { try { live[i][0].stop(); } catch (e2) { /* 已經停了 */ } }
    live.length = 0; gain = null; bus = null;
  }
  // 有沒有放真正的錄音：只問一次
  function probe() {
    if (fileOK || typeof window.Audio !== 'function') { if (!fileOK) fileOK = -1; return; }
    fileOK = 1;
    try {
      el = new window.Audio(); el.preload = 'auto'; el.loop = true;
      el.addEventListener('canplaythrough', function () { if (fileOK === 1) { fileOK = 2; if (on) swapToFile(); } });
      el.addEventListener('error', function () { fileOK = -1; el = null; });
      el.src = FILE;
    } catch (e) { fileOK = -1; el = null; }
  }
  function now() { return mode === 'synth' && bus ? bus.ctx.currentTime - t0 : pos0 + (Date.now() - starts0) / 1000; }
  var starts0 = 0;
  function swapToFile() {
    var pos = now(), p;
    if (!el || !(el.duration > 0)) return;
    if (mode === 'synth') stopSynth();
    try { el.currentTime = pos % el.duration; el.volume = Math.max(0, Math.min(1, vol() * 0.8)); p = el.play(); mode = 'file'; if (p && p.catch) p.catch(function () { mode = ''; fileOK = -1; }); } catch (e) { mode = ''; fileOK = -1; }
  }
  function sync(want, pos) {
    if (!want) { if (on) stop(); return; }
    if (!on) { on = true; starts++; pos0 = Math.max(0, pos || 0); starts0 = Date.now(); mode = ''; probe(); }
    if (vol() <= 0) { if (mode) { stopSynth(); if (el && mode === 'file') el.pause(); mode = ''; } return; }
    if (!mode) { if (fileOK === 2) swapToFile(); else startSynth(now()); }
    if (mode === 'file' && el) el.volume = Math.max(0, Math.min(1, vol() * 0.8));
    if (mode !== 'synth' || !bus) return;
    // 排接下來 0.4 秒裡要開始的小節
    var t = bus.ctx.currentTime, i;
    while (t0 + nextBar * BEAT * BAR < t + 0.4) { bar(nextBar, Math.max(t + 0.01, t0 + nextBar * BEAT * BAR)); nextBar++; }
    for (i = live.length - 1; i >= 0; i--) if (live[i][1] < t) live.splice(i, 1);
  }
  // 立刻中斷（最後一擊、對戰結束、離開）
  function stop() {
    if (!on) return;
    on = false; stops++;
    if (mode === 'synth') stopSynth();
    if (el && mode === 'file') { try { el.pause(); } catch (e) { /* 沒在播 */ } }
    mode = '';
  }
  PA.DiesIrae = {
    sync: function (want, pos) { try { sync(want, pos); } catch (e) { if (!PA.DiesIrae.debug.err) { PA.DiesIrae.debug.err = String(e && e.message || e); if (window.console && console.error) console.error('[DiesIrae]', e); } } },
    stop: function () { try { stop(); } catch (e) { on = false; mode = ''; } },
    LOOP: LOOP, FILE: FILE,
    debug: { get on() { return on; }, get mode() { return mode; }, get made() { return made; }, get starts() { return starts; }, get stops() { return stops; }, get live() { return live.length; }, get pos() { return on ? now() : -1; }, err: '', score: SCORE }
  };
})();
