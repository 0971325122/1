'use strict';
/*
 * PIXEL ARENA V0.50 - 別的角色遇到「歌利亞勇士」這一類角色的反應（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看角色資料的 awe（shared/characters.js），不看角色 id：
 *   awe = { foe: { 角色id: 一句話 }, ally: { 角色id: 一句話 }, pause 幾秒 }
 * 第一次看到他的時候（活著、在畫面裡、中間沒有牆、NEAR px 以內）頭上冒一句話；敵人和隊友說的不一樣，同一場裡每個人對同一個他只說一次，倒下、重生都不會再說。
 *   敵方是 HALT 裡的角色（歌利亞）而且是電腦操作的：停 pause 秒，什麼都不做（真人不會被搶走操作）。
 *   其他角色只有說話，不影響數值、不影響打法。
 * Boss 模式、劇本不觸發；喪屍、召喚物不會說話。穿著皮的人看外表：披著他的皮一樣嚇得到人，披著別人的皮就說別人會說的話。
 *
 * 事件：['awe', 說話的人, 他, 0 敵人 1 隊友, 說話的人看起來是哪個角色（編號）, 他看起來是哪個角色]      文字由畫面照角色資料查
 */
const CHARS = require('../shared/characters.js');
const Sight = require('./sight.js');

const NEAR = 260, EVERY = 6;            // 每 0.2 秒看一次
const HALT = { goliath: 1 };            // 敵方是這幾個角色才會停一下

function install(Room) {
  const P = Room.prototype, looks = (p) => (p.wr ? CHARS.at(p.wr.skin.ch) : p.chr);

  P.aweTick = function (now) {
    if (this.tick % EVERY || this.boss || this.story || this.match.state !== 1) return;
    for (const p of this.players.values()) {
      const c = looks(p); if (!c.awe || !p.alive || p.gone || p.zb) continue;
      for (const q of this.players.values()) {
        if (q === p || q.zb || q.gone || !q.alive) continue;
        const t = looks(q), side = this.ally(p, q) ? 1 : 0, line = c.awe[side ? 'ally' : 'foe'][t.id]; if (!line) continue;
        const key = p.sid + ':' + this.match.round; if (q.awed && q.awed.has(key)) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) > NEAR || !Sight.seen(this, q, p, -4) || !this.map.lineOfSight(q.x, q.y, p.x, p.y)) continue;
        (q.awed || (q.awed = new Set())).add(key);
        if (!side && HALT[t.id] && q.bot && c.awe.pause > 0) q.aweTo = now + c.awe.pause;
        this.events.push(['awe', q.id, p.id, side, t.idx, c.idx]);
      }
    }
  };
  // 停住的電腦：這一刻的按鍵、準心都不算
  P.aweHeld = function (p) { return this.time < p.aweTo && !!p.bot; };
}

module.exports = { install };
