/*
 * PIXEL ARENA - Boss 模式的畫面（V0.10）：降臨、換階段、倒下的演出；Boss 或被抓住的隊友在畫面外時，邊緣的箭頭和救人進度。
 * Boss 自己的招式照原本角色的畫法（effects.js、gilded.js、render.js），血條和提示文字在 hud.js、game.js。
 * 伺服器那一邊是 server/boss.js，事件 'bo' 和快照 bo 的格式寫在那個檔案開頭。
 * 大的圓都用畫布的圓弧一次畫完，不要一格一格點（V0.9.6 的教訓）；同時最多留 8 個演出。
 */
(function () {
  'use strict';
  var PA = window.PA, TAU = Math.PI * 2;
  var View = PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H };
  var list = [];                                        // { kind, x, y, t0, dur, r, c 主色, d 暗色 }
  function k01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function add(kind, x, y, t, dur, r, B) { if (list.length >= 8) list.shift(); list.push({ kind: kind, x: x, y: y, t0: t, dur: dur, r: r, c: B.color, d: B.dark }); }
  function circle(g, x, y, r, w) { if (r <= 0.5) return; g.lineWidth = w; g.beginPath(); g.arc(Math.round(x) + 0.5, Math.round(y) + 0.5, r, 0, TAU); g.stroke(); }
  function disc(g, x, y, r) { if (r <= 0.5) return; g.beginPath(); g.arc(Math.round(x) + 0.5, Math.round(y) + 0.5, r, 0, TAU); g.fill(); }
  // 一圈往外（或往內）的短刻痕，像符文
  function ticks(g, x, y, r, n, len, rot) {
    g.lineWidth = 1; g.beginPath();
    for (var i = 0; i < n; i++) { var a = rot + i * TAU / n, c = Math.cos(a), s = Math.sin(a); g.moveTo(x + c * r, y + s * r); g.lineTo(x + c * (r + len), y + s * (r + len)); }
    g.stroke();
  }
  function arrow(og, x, y, a, s, col) {
    og.save(); og.translate(x, y); og.rotate(a);
    og.beginPath(); og.moveTo(s, 0); og.lineTo(-s * 0.7, -s * 0.8); og.lineTo(-s * 0.3, 0); og.lineTo(-s * 0.7, s * 0.8); og.closePath();
    og.lineWidth = Math.max(3, s * 0.35); og.strokeStyle = '#14121c'; og.stroke(); og.fillStyle = col; og.fill(); og.restore();
  }

  PA.BossView = {
    reset: function () { list.length = 0; },
    count: function () { return list.length; },
    arrive: function (x, y, t, dur, B) { add('arrive', x, y, t, dur + 0.5, 46, B); },
    shift: function (x, y, t, dur, r, B) { add('shift', x, y, t, dur, r, B); },
    slain: function (x, y, t, B) { add('slain', x, y, t, 2.6, 150, B); },

    // 畫在人的下面（世界座標；g 已經平移到鏡頭）
    ground: function (g, now) {
      for (var i = list.length - 1; i >= 0; i--) {
        var o = list[i], t = now - o.t0, k = k01(t / o.dur);
        if (t > o.dur) { list.splice(i, 1); continue; }
        if (o.kind === 'arrive') {                      // 法陣從外往內收，收到底就是降臨完成；中間一道光柱由上往下
          var fade = t > o.dur - 0.5 ? k01((o.dur - t) / 0.5) : k01(t / 0.25);
          g.globalAlpha = 0.45 * fade; g.fillStyle = o.d; disc(g, o.x, o.y, o.r * 0.8);
          g.globalAlpha = 0.9 * fade; g.strokeStyle = o.c; circle(g, o.x, o.y, o.r, 2); circle(g, o.x, o.y, o.r + 40 * (1 - k), 1);
          ticks(g, o.x, o.y, o.r - 8, 12, 6, now * 0.9);
          g.globalAlpha = 0.7 * fade * (1 - 0.6 * k); g.fillStyle = o.c; g.fillRect(Math.round(o.x) - 7, Math.round(o.y) - 170, 15, 172);
          g.fillStyle = '#fffbe0'; g.fillRect(Math.round(o.x) - 2, Math.round(o.y) - 170, 5, 172);
        } else if (o.kind === 'shift') {                // 震波：往外一圈，接著原地一個轉動的圈（還在無敵）
          var w = k01(t / 0.45);
          if (w < 1) { g.globalAlpha = 0.9 * (1 - w * 0.6); g.strokeStyle = '#fffbe0'; circle(g, o.x, o.y, o.r * w, 3); g.strokeStyle = o.c; circle(g, o.x, o.y, o.r * w * 0.86, 4); }
          g.globalAlpha = 0.7 * (1 - k01((k - 0.8) / 0.2)); g.strokeStyle = o.c; circle(g, o.x, o.y, 30, 1); ticks(g, o.x, o.y, 32, 16, 5, -now * 3);
        } else {                                        // 倒下：三圈往外的光、一片淡掉的底
          for (var j = 0; j < 3; j++) { var q = k01((t - j * 0.35) / 1.3); if (q > 0 && q < 1) { g.globalAlpha = 0.9 * (1 - q); g.strokeStyle = j & 1 ? '#fffbe0' : o.c; circle(g, o.x, o.y, 8 + o.r * q, 3 - j * 0.5); } }
          g.globalAlpha = 0.35 * (1 - k); g.fillStyle = o.c; disc(g, o.x, o.y, 26 * (1 - k) + 6);
        }
      }
      g.globalAlpha = 1; g.lineWidth = 1;
    },

    /*
     * 覆蓋層：b = Net.bo；k = 世界像素 → 覆蓋層像素。
     * Boss 在畫面外 → 邊緣一個箭頭；被抓住的隊友 → 頭上「救他！」和救人進度，在畫面外也指過去
     */
    overlay: function (og, k, cam, ents, b, now, myId) {
      if (!b || b[0] < 2 || b[0] > 4) return;
      var C = PA.CHARACTERS.at(b[3]), B = C.boss || { color: '#e5484d' }, i, e, W = View.w, H = View.h;
      function edge(wx, wy, col, text) {
        var sx = wx - cam.x, sy = wy - cam.y;
        if (sx >= -6 && sy >= -6 && sx <= W + 6 && sy <= H + 6) return false;
        // 上面讓開血條、下面讓開技能列
        var cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, m = Math.min((cx - 16) / Math.max(1, Math.abs(dx)), (cy - H * 0.2) / Math.max(1, Math.abs(dy)));
        var px = (cx + dx * m) * k, py = (cy + dy * m) * k, s = Math.max(9, k * 4.5);
        arrow(og, px, py, Math.atan2(dy, dx), s, col);
        if (text) {
          og.font = '700 ' + Math.max(10, Math.round(k * 3.6)) + 'px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; og.textAlign = 'center';
          og.lineWidth = Math.max(2, k * 0.9); og.strokeStyle = '#14121c'; og.strokeText(text, px, py - s * 1.3); og.fillStyle = col; og.fillText(text, px, py - s * 1.3);
        }
        return true;
      }
      for (i = 0; i < ents.length; i++) {
        e = ents[i];
        if (!e.alive) continue;
        if (e.id === b[2]) edge(e.x, e.y, B.color, 'BOSS');
        else if (b[8] && e.id === b[8]) {
          var blink = Math.floor(now * 6) & 1, col = blink ? '#fffbe0' : '#8fffb0';
          if (edge(e.x, e.y, col, '救人！')) continue;
          var bx = (e.x - cam.x) * k, by = (e.y - cam.y - 30) * k, w = 34 * k, h = Math.max(4, 3 * k), txt = e.id === myId ? '等隊友打 Boss 來救你' : '集火 Boss 救他！';
          og.font = '700 ' + Math.max(11, Math.round(k * 4)) + 'px "Noto Sans TC", "Microsoft JhengHei", sans-serif'; og.textAlign = 'center';
          og.lineWidth = Math.max(2, k); og.strokeStyle = '#14121c'; og.strokeText(txt, bx, by - h); og.fillStyle = col; og.fillText(txt, bx, by - h);
          og.fillStyle = '#14121c'; og.fillRect(bx - w / 2 - 2, by - 2, w + 4, h + 4);
          og.fillStyle = '#26392e'; og.fillRect(bx - w / 2, by, w, h);
          og.fillStyle = '#8fffb0'; og.fillRect(bx - w / 2, by, w * k01(b[9] / 100), h);
        }
      }
    }
  };
})();
