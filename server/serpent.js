'use strict';
/*
 * PIXEL ARENA V0.19 - 角色「環繞世界之蛇」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「武器資料、角色資料的欄位」，不看角色 id；數字全部在 shared/weapons.js、shared/characters.js。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.19」就看得到每一個接點）。
 *
 * ── 踹到牆（近戰武器的 wallSlam）────────────────────────────────
 *   真的踹到人就記 q.slam = { o, osid, w, k, until }；接下來的擊退位移（room.js 的 updatePlayer）被牆擋住、而且還夠快 → wallSlam()：
 *   多受 k.damage 傷害、暈眩 k.stun 秒，擊退停下來。一次踹擊最多撞一次。
 * ── 巨尾（武器的 tail）─────────────────────────────────────
 *   tailSwing(p)   按攻擊鍵：落點 = 準心（離自己 min ~ max px，不看牆），本人抬手往下一指（ACT.POINT，照常走動）
 *   this.tails = [{ id, o, osid, x, y, ang, at, w, k }]   還沒砸下來的尾巴；at = 砸下的時間（delay + rise + fall 秒之後）
 *   updateTails()  時間到 → 圓心 k.radius × k.inner 以內 k.damage 傷害、暈眩 k.stun 秒；外圈 k.outer 傷害、往外擊飛。無視牆和掩體
 *   使用者死了照樣砸下來（擊殺算他的）；離開房間就只剩畫面，沒有傷害
 *   tailDanger(q)  給電腦對手用：站在誰的巨尾底下、往哪邊走最快離開
 * ── 巨獸鱗片（角色資料的 scales）───────────────────────────────
 *   護甲（p.armor）照原本的規則吸收，只是數值換算：scaleBase(p) 長得回來的量 = max(base, 裝備的護甲 × mult)、
 *   scaleCap(p) 撿護甲片最多撿到多少、scaleGain(p, n) 撿一片加多少。p.hurtT 最後一次受傷的時間，過 delay 秒之後每秒長回 regen
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['wt', 使用者, 1, 編號, x, y, 方向, 幾秒後砸下]    落點出現影子和地裂。方向：尾巴從落點的哪一邊破土（從落點看出去的角度）
 *   ['wt', 使用者, 2, 編號, x, y, 方向, 打到幾人]      砸下
 *   ['wk', 撞牆的人, x, y, 方向, 誰踹的]              被踹到牆上
 *   被擊飛沿用 ['la', …]（server/dullahan.js）
 * 快照：me.arm = [長得回來的上限, 最多能到多少]（有鱗片的角色才送）
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');

const SLAM_SPEED = 130;          // 撞上牆的那一刻還要這麼快（px/秒）才算「踹到牆上」
const BASE_DIST = 1.12;          // 破土的洞離落點多遠（半徑的倍數）：找方向時確認洞在地圖裡面用

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, nextAttackAt } = T;

  P.serpentClear = function (p) { p.slam = null; p.pointUntil = 0; p.hurtT = -99; p.scAcc = 0; };

  // ------------------------------------------------------------------ 巨獸鱗片
  P.scaleBase = function (p) { const s = p.chr.scales; return s ? Math.max(s.base, Math.round(p.eq.armor * s.mult)) : p.eq.armor; };
  P.scaleCap = function (p) { const n = Math.max(p.eq.armor, CFG.ITEMS.armor.max), s = p.chr.scales; return s ? Math.max(s.base, n * s.mult) : n; };
  P.scaleGain = function (p, n) { return p.chr.scales ? n * p.chr.scales.mult : n; };
  P.tickScales = function (p, now) {
    const s = p.chr.scales, max = this.scaleBase(p);
    if (p.armor >= max || now < p.hurtT + s.delay - EPS) { p.scAcc = 0; return; }
    p.scAcc += s.regen * CFG.DT;
    const n = Math.floor(p.scAcc + EPS);
    if (n > 0) { p.scAcc -= n; p.armor = Math.min(max, p.armor + n); }
  };

  // ------------------------------------------------------------------ 踹到牆
  // 擊退位移之後呼叫：(x0, y0) 移動前的位置、(vx, vy) 這一步的速度
  P.checkSlam = function (q, x0, y0, vx, vy, now) {
    const s = q.slam, sp = Math.hypot(vx, vy);
    if (now > s.until || sp < SLAM_SPEED) { q.slam = null; return; }
    const went = ((q.x - x0) * vx + (q.y - y0) * vy) / sp;      // 沿著擊退方向實際走了多遠
    if (went > sp * CFG.DT * 0.5) return;
    q.slam = null; q.kvx = 0; q.kvy = 0;
    const a = this.byId.get(s.o), own = a && a.sid === s.osid ? a : null, dir = Math.atan2(vy, vx);
    this.events.push(['wk', q.id, r1(q.x), r1(q.y), r2(dir), s.o]);
    this.damage(q, own, s.k.damage, { kind: 'skill', w: s.w, dir, kb: 0, stun: s.k.stun, x: q.x, y: q.y, nocrit: true, nobonus: true, fin: true });
  };

  // ------------------------------------------------------------------ 巨尾
  P.tailSwing = function (p, w, now, want) {
    if (!want || now < p.nextFire[p.w]) return;
    const k = w.tail, map = this.map, c = Math.cos(p.aim), s = Math.sin(p.aim);
    const d = Math.max(k.min, Math.min(k.max, p.aimD || 0));
    const x = Math.max(8, Math.min(map.PW - 8, p.x + c * d)), y = Math.max(8, Math.min(map.PH - 8, p.y + s * d));
    p.firePressT = -1; p.chainStep = -1;
    p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, this.attackCd(p, w));
    p.pointUntil = now + k.point;
    if (p.wr) this.exposeSkin(p, 1);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    // 從落點後方（使用者看過去的另一邊）破土；那裡在地圖外面就往兩旁找
    let ang = p.aim;
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
      const a = p.aim + off, bx = x + Math.cos(a) * k.radius * BASE_DIST, by = y + Math.sin(a) * k.radius * BASE_DIST;
      if (bx > 24 && by > 24 && bx < map.PW - 24 && by < map.PH - 24) { ang = a; break; }
    }
    const id = this.nextTail++; if (this.nextTail > 60000) this.nextTail = 1;
    const wait = k.delay + k.rise + k.fall;
    this.tails.push({ id, o: p.id, osid: p.sid, x, y, ang, at: now + wait, w: p.w, k });
    this.events.push(['wt', p.id, 1, id, r1(x), r1(y), r2(ang), r2(wait)]);
  };

  P.updateTails = function (now) {
    if (!this.tails.length) return;
    const land = this.tails.filter(t => now >= t.at - EPS);
    if (!land.length) return;
    this.tails = this.tails.filter(t => now < t.at - EPS);
    for (const t of land) this.tailLand(t, now);
  };

  P.tailLand = function (t, now) {
    const a = this.byId.get(t.o), own = a && a.sid === t.osid ? a : null, k = t.k, R2 = k.radius * k.radius, in2 = R2 * k.inner * k.inner;
    let n = 0;
    if (own) {
      const at = this.events.length;                       // 'wt' 2 排在它造成的傷害前面：畫面先砸下、再跳數字
      this.aoeShades(own, t.x, t.y, k.radius, k.outer, false);
      for (const q of [...this.players.values()]) {
        if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
        const dx = q.x - t.x, dy = q.y - t.y, d2 = dx * dx + dy * dy;
        if (d2 > R2) continue;
        const inner = d2 <= in2, d = Math.sqrt(d2), dir = d > 1 ? Math.atan2(dy, dx) : t.ang + Math.PI;
        const heavy = this.unmovable(q), free = !q.grabbedBy && !q.pin && !q.nl && !this.aloft(q);
        const res = this.damage(q, own, inner ? k.damage : k.outer, {
          kind: 'skill', w: t.w, dir, x: q.x, y: q.y, nocrit: true, fin: inner,
          kb: heavy || inner ? 0 : k.knockback, stun: heavy ? 0 : (inner ? k.stun : k.launch)
        });
        if (res === 3) continue;
        n++;
        if (q.alive && !inner && !heavy && free && now < q.stunUntil) this.events.push(['la', q.id, r2(q.stunUntil - now), r2(dir), t.o]);
      }
      this.events.splice(at, 0, ['wt', t.o, 2, t.id, r1(t.x), r1(t.y), r2(t.ang), n]);
    } else this.events.push(['wt', t.o, 2, t.id, r1(t.x), r1(t.y), r2(t.ang), 0]);
  };

  P.tailDanger = function (q, now) {
    for (const t of this.tails) {
      const own = this.byId.get(t.o);
      if (!own || own.sid !== t.osid || own === q || this.ally(own, q)) continue;
      const dx = q.x - t.x, dy = q.y - t.y, d = Math.hypot(dx, dy);
      if (d < t.k.radius + 8) return { ang: d > 1 ? Math.atan2(dy, dx) : 0, key: 't' + t.id };
    }
    return null;
  };

  // 收掉還沒砸下來的巨尾（不給 = 全部：換地圖、新的一局）
  P.serpentSweep = function (p) { this.tails = p ? this.tails.filter(t => t.o !== p.id) : []; };

  // 測試指令：tail { x, y, in } 在那裡放一條自己的巨尾（幾秒後砸下）；hurt { ago } 上一次受傷是幾秒前
  P.debugSerpent = function (p, d) {
    const now = this.time;
    if (d.cmd === 'hurt') { p.hurtT = now - (Number.isFinite(d.ago) ? d.ago : 0); return; }
    const w = WEAPONS.findIndex(x => x.tail), k = WEAPONS[w].tail, wait = Number.isFinite(d.in) ? d.in : k.delay + k.rise + k.fall;
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) return;
    const ang = Number.isFinite(d.ang) ? d.ang : p.aim, id = this.nextTail++;
    this.tails.push({ id, o: p.id, osid: p.sid, x: d.x, y: d.y, ang, at: now + wait, w, k });
    this.events.push(['wt', p.id, 1, id, r1(d.x), r1(d.y), r2(ang), r2(wait)]);
  };
  P.debugSerpentState = function (p) {
    return {
      scales: p.chr.scales ? { base: this.scaleBase(p), cap: this.scaleCap(p), since: this.time - p.hurtT } : null, slam: !!p.slam, point: Math.max(0, p.pointUntil - this.time),
      tails: this.tails.map(t => ({ id: t.id, o: t.o, x: t.x, y: t.y, ang: t.ang, left: t.at - this.time }))
    };
  };
}

module.exports = { install };
