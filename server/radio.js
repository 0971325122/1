'use strict';
/*
 * PIXEL ARENA V0.35 - 隊友之間傳話的線路（只有有隊友的模式才有：喪屍、Boss、偷禮物）
 *
 * 這個檔案只管「送」：誰說的、什麼時候說的、誰聽得到、多久之後才聽到、畫面上什麼時候顯示。不看內容對不對，也不替任何人補充。
 * 說什麼、聽到之後怎麼想在 server/mind-talk.js；有哪幾種話、怎麼寫在 shared/lines.js。
 *
 * 一句話只能裝數字（KEEP 列出來的那幾欄），全部由說話的人自己填：他看到的、推測的、自己打算做的。線路只加上「誰說的」和「第幾刻說的」，
 * 不會拿房間裡的真實資料去對照或修正——說話的人被騙了（例如把穿著皮的皮行者當成別人），送出去的就是被騙的內容。
 *
 *   k     哪一種話（shared/lines.js 的 KINDS）      sure  1 看到的、0 猜的
 *   who   說的是誰（說話的人看到的編號）            x, y  在哪裡
 *   uid   哪一招（對方的或自己的）                  cd    那一招幾秒前放的（spent）、還要幾秒（ready 是 0）
 *   why   「做不到」的原因                          re    回答哪一種話（那一種的代號）
 *   mx, my, hp, n   說話的人自己在哪裡、血剩幾成（百分比）、身邊看到幾個敵人
 *   pts, bag        偷禮物：說話的人身上背著幾分、說的那個人背上看得到幾分
 *   num             這句話帶的數字：剩幾發、幾秒後好、哪一套戰術（V0.38，shared/lines.js 的 num）
 *   play, v, a, b, c, tx, ty   戰術：哪一套、喊的人估的好處（0 ~ 99）、各個位置由誰來、要去的地方（V0.38，server/mind-play.js）
 *   cc, tank, save  分工：誰先控制、誰站前面、誰留著救人（編號，0 = 沒有）        eta  自己幾秒後到
 * 線路加上去的：id 這一句的編號、from 誰說的、t 第幾刻說的。
 *
 * 規則：
 *   - 說出來 DELAY 刻（0.2 秒）之後，同一隊的人才聽得到。倒下的人不能說話，但是聽得到。
 *   - 敵人聽不到：說的那一刻就只放進隊友的信箱，敵方的信箱、封包裡從頭到尾都沒有這句話。
 *   - 顯示給真人看的（頭上短句、小地圖標記）：每個人 GAP 秒最多一句，同時想說好幾句的時候最急的先；等超過 LATE 就不顯示了，免得講的是過去的事。
 *     不急的話（收到、做不到、發現敵人…）離上一句要 QUIET 才說：留空檔給急的，畫面也不會一直在跳。說的那個人已經倒下了（大家都看得到的事）也不顯示。
 *     送給畫面的格式（封包的 rd，只有這一刻新的；自己這一隊裡有會說話的人才有這一欄，沒有新的就是空的）：
 *       [說話的人, 哪一種, 看到的 1／猜的 0, 說的是誰, x, y, 原因, 說話的人的 x, y（, 帶的數字）]      最後一欄有帶數字才有
 *   - 倒數、停（chain）是接著自己上一句說下去：不算新的一句，不用等 GAP，也不會讓下一句等更久。
 *
 * 之後的批次可以直接接上：真人說話（標記、輪盤、隊長的指令）一樣呼叫 post(玩家, 內容)，會走同一條路、送到同一批人手上。
 */
const LINES = require('../shared/lines.js');
const CFG = require('../shared/config.js');

const RATE = CFG.TICK_RATE;
const DELAY = Math.round(0.2 * RATE);
const GAP = Math.round(LINES.GAP * RATE);
const QUIET = 6 * RATE;                 // 不急的話（u 2 以下）離上一句至少這麼久
const LATE = RATE;                      // 急的話（u 4 以上）最多等這麼久
const KEEP = ['who', 'x', 'y', 'uid', 'cd', 'why', 're', 'mx', 'my', 'hp', 'n', 'cc', 'tank', 'save', 'eta', 'pts', 'bag', 'num', 'play', 'v', 'a', 'b', 'c', 'tx', 'ty'];
const MOST = 40;                        // 一個信箱最多放幾句（不會放到這麼多；防呆）

class Radio {
  constructor(room) {
    this.room = room; this.seq = 1; this.at = -1; this.out = [];
    this.on = !!(room.mode.coop || room.mode.teams) && !room.mode.story;      // 有隊友的模式才有
    this.ears = new Map();              // 誰在聽 → 他的信箱
    this.mouths = new Map();            // 說過話的人 → 排隊等著顯示的話
    this.said = 0;                      // 一共說了幾句（量測用）
  }
  // 會聽、會說的人。mute = 關掉（量「沒有交流」的時候用）
  join(p) { if (!this.on) return; this.ears.set(p, { box: [], mute: false }); this.mouths.set(p, { wait: [], last: -1e9 }); }
  leave(p) { this.ears.delete(p); this.mouths.delete(p); }      // 換成不會說話的電腦了
  mute(p, on) { const e = this.ears.get(p); if (e) { e.mute = !!on; e.box.length = 0; } }
  gone(p) { return p.gone || this.room.byId.get(p.id) !== p; }
  // 同一隊的另一個人（召喚物、喪屍、Boss 不算）
  mates(a, b) { return a !== b && !a.zb && !b.zb && this.room.ally(a, b); }

  // 說一句話。回傳這一句的編號（0 = 沒有說出去）
  post(p, m) {
    const room = this.room, K = m && LINES.KINDS[m.k], me = this.ears.get(p);
    if (!this.on || !K || !p.alive || this.gone(p) || (me && me.mute) || room.match.state !== 1) return 0;
    const o = { id: this.seq++, from: p.id, t: room.tick, k: m.k, sure: m.sure ? 1 : 0 };
    for (const f of KEEP) { const v = m[f]; if (typeof v === 'number' && Number.isFinite(v)) o[f] = Math.round(v * 100) / 100; }
    for (const [q, e] of this.ears) {
      if (this.gone(q)) { this.ears.delete(q); continue; }
      if (!e.mute && this.mates(p, q) && e.box.length < MOST) e.box.push(Object.assign({}, o));      // 每個人拿到自己的一份
    }
    let s = this.mouths.get(p); if (!s) this.mouths.set(p, (s = { wait: [], last: -1e9 }));
    // 急的可以等一下；不急的先等一下下（馬上有更急的就讓給它），輪不到就算了
    if (K.chain) { s.link = { m: o, till: room.tick + 6 }; this.said++; return o.id; }      // 接著上一句說：馬上換字
    s.wait.push({ m: o, u: K.u, from: room.tick + (K.u <= 2 ? 5 : 0), till: room.tick + (K.u >= 4 ? LATE : 20) });
    this.said++;
    return o.id;
  }
  // 到這一刻為止聽到了什麼
  take(p, tick) {
    const e = this.ears.get(p); if (!e || !e.box.length || e.box[0].t + DELAY > tick) return null;
    const out = []; while (e.box.length && e.box[0].t + DELAY <= tick) out.push(e.box.shift());
    return out;
  }

  // 這一刻有哪幾句要顯示：每個人排隊的話裡挑最急的（一樣急就挑新的）
  flush() {
    const now = this.room.tick; if (this.at === now) return; this.at = now; this.out.length = 0;
    for (const [p, s] of this.mouths) {
      if (this.gone(p)) { this.mouths.delete(p); continue; }
      // 接著說：前一句（那套戰術的名字）有顯示出來才接；沒有顯示的話就當作新的一句，照舊要離上一句夠久
      if (s.link) { const l = s.link; s.link = null; if (l.till >= now && p.alive && (s.play || now - s.last >= GAP)) { if (!s.play) s.last = now; s.play = LINES.KINDS[l.m.k].id !== 'halt'; this.put(p, l.m); continue; } }
      if (!s.wait.length) continue;
      const stale = (w) => { if (w.till < now) return true; const q = w.m.who ? this.room.byId.get(w.m.who) : null; return !!q && !q.alive; };
      if (s.wait.some(stale)) s.wait = s.wait.filter((w) => !stale(w));
      if (!s.wait.length || now - s.last < GAP || !p.alive) continue;
      let b = null; for (const w of s.wait) if ((w.u > 2 || now - s.last >= QUIET) && (!b || w.u >= b.u)) b = w; if (!b || now < b.from) continue;
      const m = b.m; s.last = now; s.play = LINES.KINDS[m.k].id === 'play'; s.wait = s.wait.filter((w) => w !== b && w.u >= 4);      // 不急的就不補說了，免得講的是過去的事
      this.put(p, m);
    }
  }
  put(p, m) { const row = [m.from, m.k, m.sure, m.who || 0, Math.round(m.x || 0), Math.round(m.y || 0), m.why || 0, Math.round(m.mx || 0), Math.round(m.my || 0)]; if (m.num !== undefined) row.push(m.num); this.out.push({ p, row }); }
  // room.broadcast：這一位真人看得到哪幾句（電腦走 take，不用再送一次）
  snap(p, msg) {
    if (!this.on || p.bot || p.fill || this.ears.has(p)) return;
    this.flush(); let any = false; for (const q of this.mouths.keys()) if (this.mates(q, p)) { any = true; break; }
    if (!any) return;
    msg.rd = this.out.length ? this.out.filter((o) => o.p === p || this.mates(o.p, p)).map((o) => o.row) : [];
  }
}

module.exports = { Radio, DELAY, GAP, QUIET, LATE, KEEP };
