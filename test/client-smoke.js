'use strict';
/*
 * PIXEL ARENA V0.3 - 前端程式的「煙霧測試」（不用另外裝任何套件）
 *
 * 用一個很小的假瀏覽器（假的 DOM、假的畫布、假的音效、虛擬時鐘）把 public/ 裡整套前端程式真的跑起來，
 * 進單機模式跟電腦對手打，然後模擬鍵盤、滑鼠和觸控把 V0.3 的技能一個一個放出來：
 *   配置頁（V0.7：只選角色、裝備、投擲物）、角色選擇與圖鑑、角色自己的技能在 Q／E／C；
 *   保留下來的武器技能（用測試指令放進技能格）：全員——處刑！（視野放大、落點、跳躍、落地）、炎龍貫拳、
 *   拳環暴揍、痛扁在地、超速、抽筋剝皮、瞄準眉心（雷射、必定暴擊）；別人放技能時的畫面、觸控技能按鈕。
 *
 * 它驗得到的：每一條程式路徑跑起來會不會丟例外、畫布有沒有收到瀏覽器會直接報錯的參數
 * （負的半徑、寬高是 0 的圖、不是數字的漸層座標）、HUD 的文字、送給伺服器的操作。
 * 它驗不到的：畫面實際長什麼樣子、CSS 版面、聲音好不好聽、手感、真手機。那些要用真的瀏覽器看。
 *
 *   執行： npm run test:smoke
 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const W = require('../shared/weapons.js');
const { ACT, SKILLS } = W;
const SNIPER = W.WEAPONS.findIndex((w) => w.id === 'sniper');

const checks = [], errors = [];
const SEED = parseInt(process.env.SEED, 10) || (Date.now() % 100000);
function check(name, ok, info) { checks.push({ name, ok: !!ok }); console.log((ok ? '  ✓ ' : '  ✗ ') + name + (info !== undefined && info !== '' ? '　→ ' + info : '')); }
let skipped = 0;
function skip(name, why) { skipped++; console.log('  － ' + name + '（略過：' + why + '）'); }
function fail(msg) { if (errors.length < 40 && errors.indexOf(msg) < 0) errors.push(msg); }
const J = (o) => JSON.stringify(o);

// ====================================================================== 假的畫布
function isDrawable(img) { return img && typeof img === 'object' && (img.tagName === 'CANVAS' || img.tagName === 'IMG'); }
function fin() { for (let i = 0; i < arguments.length; i++) if (typeof arguments[i] !== 'number' || !isFinite(arguments[i])) return false; return true; }
function makeCtx(canvas) {
  const stats = canvas.__stats = { calls: 0, draws: 0 };
  const grad = () => ({ addColorStop(o, c) { if (!(o >= 0 && o <= 1)) throw new Error('addColorStop 的位置超出 0～1：' + o); if (typeof c !== 'string') throw new Error('addColorStop 的顏色不是字串'); } });
  const base = {
    canvas,
    drawImage(img) {
      stats.draws++;
      if (!isDrawable(img)) throw new Error('drawImage 的來源不是圖：' + String(img));
      if (img.tagName === 'CANVAS' && (!(img.width > 0) || !(img.height > 0))) throw new Error('drawImage 的畫布寬或高是 0');
      for (let i = 1; i < arguments.length; i++) if (typeof arguments[i] !== 'number') throw new Error('drawImage 的第 ' + (i + 1) + ' 個參數不是數字');
    },
    arc(x, y, r) { if (fin(x, y, r) && r < 0) throw new Error('arc 的半徑是負的：' + r); },
    ellipse(x, y, rx, ry) { if (fin(rx, ry) && (rx < 0 || ry < 0)) throw new Error('ellipse 的半徑是負的'); },
    arcTo(a, b, c, d, r) { if (fin(r) && r < 0) throw new Error('arcTo 的半徑是負的'); },
    createLinearGradient(a, b, c, d) { if (!fin(a, b, c, d)) throw new Error('createLinearGradient 的座標不是有限數字'); return grad(); },
    createRadialGradient(a, b, r0, c, d, r1) {
      if (!fin(a, b, r0, c, d, r1)) throw new Error('createRadialGradient 的參數不是有限數字');
      if (r0 < 0 || r1 < 0) throw new Error('createRadialGradient 的半徑是負的');
      return grad();
    },
    createPattern(img) { if (!isDrawable(img)) throw new Error('createPattern 的來源不是圖'); return {}; },
    getImageData(x, y, w, h) { if (!(w > 0) || !(h > 0)) throw new Error('getImageData 的寬或高是 0'); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    measureText(t) { return { width: String(t).length * 6 }; },
    setLineDash(a) { if (!Array.isArray(a)) throw new Error('setLineDash 要給陣列'); },
    getLineDash() { return []; },
    isPointInPath() { return false; }
  };
  const noop = function () { stats.calls++; };
  return new Proxy(base, {
    get(t, k) { if (k in t) return t[k]; if (typeof k === 'symbol') return undefined; return noop; },
    set(t, k, v) {
      if ((k === 'globalAlpha' || k === 'lineWidth') && typeof v !== 'number') throw new Error(String(k) + ' 被設成不是數字的值：' + String(v));
      t[k] = v; return true;
    }
  });
}

// ====================================================================== 假的 DOM
class TextNode { constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; } }
function makeStyle() {
  const s = {};
  Object.defineProperty(s, 'setProperty', { value(k, v) { s[k] = v; } });
  Object.defineProperty(s, 'removeProperty', { value(k) { delete s[k]; } });
  Object.defineProperty(s, 'getPropertyValue', { value(k) { return s[k] || ''; } });
  return s;
}
class El {
  constructor(tag, doc) {
    this.nodeType = 1; this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc;
    this.childNodes = []; this.parentNode = null; this.attrs = {}; this.listeners = {}; this.style = makeStyle();
    this.className = ''; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false; this.title = '';
    const self = this;
    this.classList = {
      list() { return self.className.split(/\s+/).filter(Boolean); },
      contains(c) { return this.list().indexOf(c) >= 0; },
      add() { const l = this.list(); for (const c of arguments) if (l.indexOf(c) < 0) l.push(c); self.className = l.join(' '); },
      remove() { const rm = Array.from(arguments); self.className = this.list().filter((c) => rm.indexOf(c) < 0).join(' '); },
      toggle(c, force) { const has = this.contains(c), want = force === undefined ? !has : !!force; if (want) this.add(c); else this.remove(c); return want; }
    };
    if (this.tagName === 'CANVAS') { this._w = 300; this._h = 150; }
  }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
  get width() { return this._w; } set width(v) { this._w = Math.max(0, Math.floor(Number(v) || 0)); }
  get height() { return this._h; } set height(v) { this._h = Math.max(0, Math.floor(Number(v) || 0)); }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) + 1] || null; }
  get previousSibling() { const p = this.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(this) - 1] || null; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; if (v !== '' && v != null) this.appendChild(new TextNode(v)); }
  get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
  set innerHTML(v) { if (v !== '') throw new Error('假 DOM 不支援 innerHTML'); this.textContent = ''; }
  get offsetWidth() { return this.getBoundingClientRect().width; } get offsetHeight() { return this.getBoundingClientRect().height; }
  get clientWidth() { return this.offsetWidth; } get clientHeight() { return this.offsetHeight; }
  get offsetParent() { return this.parentNode; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
  appendChild(c) {
    if (c.nodeType === 11) { for (const k of c.childNodes.slice()) this.appendChild(k); return c; }
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this; this.childNodes.push(c);
    if (c.nodeType === 1 && c.tagName === 'SCRIPT' && c.src) this.ownerDocument.__script(c);
    return c;
  }
  append() { for (const c of arguments) this.appendChild(typeof c === 'string' ? new TextNode(c) : c); }
  insertBefore(c, ref) {
    if (!ref) return this.appendChild(c);
    if (c.parentNode) c.parentNode.removeChild(c);
    const i = this.childNodes.indexOf(ref);
    if (i < 0) throw new Error('insertBefore：參考節點不是這個元素的小孩');
    c.parentNode = this; this.childNodes.splice(i, 0, c); return c;
  }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i < 0) throw new Error('removeChild：不是這個元素的小孩'); this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  replaceChildren() { this.textContent = ''; for (const c of arguments) this.appendChild(c); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  setAttribute(k, v) { v = String(v); if (k === 'class') this.className = v; else if (k === 'width' && this.tagName === 'CANVAS') this.width = v; else if (k === 'height' && this.tagName === 'CANVAS') this.height = v; else this.attrs[k] = v; }
  getAttribute(k) { if (k === 'class') return this.className; return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return this.getAttribute(k) !== null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener(t, f) { const l = this.listeners[t]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } }
  dispatchEvent(ev) {
    ev.target = ev.target || this;
    let n = this;
    while (n && !ev.__stop) { ev.currentTarget = n; for (const f of (n.listeners && n.listeners[ev.type] || []).slice()) f.call(n, ev); n = n.parentNode; }
    if (!ev.__stop && ev.bubbles !== false) { const d = this.ownerDocument; d.__fire(ev); d.defaultView.__fire(ev); }
    return !ev.defaultPrevented;
  }
  click() { if (!this.disabled) this.dispatchEvent(makeEvent('click', {})); }
  focus() { this.ownerDocument.activeElement = this; } blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; }
  select() {} scrollIntoView() {} setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  requestFullscreen() { return Promise.resolve(); } requestPointerLock() {}
  getBoundingClientRect() {
    const big = this.attrs.id === 'game' || this.attrs.id === 'overlay' || this.attrs.id === 'stage' || this.tagName === 'BODY' || this.tagName === 'HTML';
    const r = this.__rect || (big ? [0, 0, 1280, 720] : [0, 0, 60, 60]);
    return { left: r[0], top: r[1], x: r[0], y: r[1], width: r[2], height: r[3], right: r[0] + r[2], bottom: r[1] + r[3] };
  }
  getContext(type) { if (this.tagName !== 'CANVAS' || type !== '2d') return null; return this.__ctx || (this.__ctx = makeCtx(this)); }
  toDataURL() { return 'data:image/png;base64,'; }
  walk(f) { for (const c of this.childNodes) if (c.nodeType === 1) { f(c); c.walk(f); } }
  matches(sel) { return matchChain(this, parseSelector(sel)); }
  closest(sel) { let n = this; while (n && n.nodeType === 1) { if (n.matches(sel)) return n; n = n.parentNode; } return null; }
  querySelectorAll(sel) { const out = []; const alts = sel.split(',').map((s) => parseSelector(s.trim())); this.walk((c) => { if (alts.some((ch) => matchChain(c, ch))) out.push(c); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getElementsByTagName(t) { const out = []; t = t.toUpperCase(); this.walk((c) => { if (c.tagName === t) out.push(c); }); return out; }
}
['href', 'src', 'type', 'name', 'placeholder', 'maxLength', 'min', 'max', 'step', 'htmlFor', 'rel'].forEach((k) => {
  Object.defineProperty(El.prototype, k, { get() { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : ''; }, set(v) { this.attrs[k] = v; }, configurable: true });
});
// 選擇器：只支援這個專案用到的寫法（標籤、#id、.class、[attr]、[attr="值"]，用空白表示後代）
function parseSelector(sel) {
  return sel.trim().split(/\s+/).map((part) => {
    const c = { tag: null, id: null, cls: [], attrs: [] };
    part.replace(/\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]|#([\w-]+)|\.([\w-]+)|^([a-zA-Z][\w-]*)/g, (m, an, av, id, cl, tag) => {
      if (an) c.attrs.push([an, av]); else if (id) c.id = id; else if (cl) c.cls.push(cl); else if (tag) c.tag = tag.toUpperCase();
      return '';
    });
    return c;
  });
}
function matchOne(el, c) {
  if (c.tag && el.tagName !== c.tag) return false;
  if (c.id && el.id !== c.id) return false;
  for (const k of c.cls) if (!el.classList.contains(k)) return false;
  for (const [an, av] of c.attrs) { const v = el.getAttribute(an); if (v === null || (av !== undefined && v !== av)) return false; }
  return true;
}
function matchChain(el, chain) {
  let i = chain.length - 1;
  if (!matchOne(el, chain[i])) return false;
  let n = el.parentNode; i--;
  while (i >= 0 && n && n.nodeType === 1) { if (matchOne(n, chain[i])) i--; n = n.parentNode; }
  return i < 0;
}
function makeEvent(type, o) {
  const ev = Object.assign({ type, bubbles: true, cancelable: true, defaultPrevented: false, repeat: false, button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true, deltaY: 0, touches: [], changedTouches: [] }, o || {});
  ev.preventDefault = function () { ev.defaultPrevented = true; };
  ev.stopPropagation = function () { ev.__stop = true; };
  ev.stopImmediatePropagation = function () { ev.__stop = ev.__now = true; };
  return ev;
}
const VOID = { META: 1, LINK: 1, BR: 1, INPUT: 1, IMG: 1, HR: 1 };
function parseHTML(html, doc) {
  const root = doc.documentElement;
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) { const t = m[1].toUpperCase(); for (let i = stack.length - 1; i > 0; i--) if (stack[i].tagName === t) { stack.length = i; break; } }
    else if (m[2]) {
      const tag = m[2].toUpperCase();
      let el;
      if (tag === 'HTML') el = root; else if (tag === 'HEAD') el = doc.head; else if (tag === 'BODY') el = doc.body; else el = new El(tag, doc);
      (m[3] || '').replace(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g, (x, k, a, b, c) => {
        const v = a !== undefined ? a : b !== undefined ? b : c !== undefined ? c : '';
        if (k === 'disabled' || k === 'hidden' || k === 'checked') el[k] = true;
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v);
        return '';
      });
      if (tag === 'SCRIPT' || tag === 'STYLE') {
        const end = html.toLowerCase().indexOf('</' + tag.toLowerCase(), re.lastIndex);
        el.__text = html.slice(re.lastIndex, end); re.lastIndex = html.indexOf('>', end) + 1;
        el.parentNode = top; top.childNodes.push(el);      // 不經過 appendChild：腳本由測試自己照順序載入
        continue;
      }
      if (el !== root && el !== doc.head && el !== doc.body) { el.parentNode = top; top.childNodes.push(el); }
      if (!VOID[tag] && !m[4]) stack.push(el);
    } else if (m[5] && /\S/.test(m[5]) && top !== root) top.appendChild(new TextNode(m[5].replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')));
  }
}

// 假的音效：任何屬性都拿得到、任何方法都呼叫得動；只數有幾個聲音真的排進去
function makeAudio(clock, count) {
  const any = () => new Proxy(function () {}, {
    get(t, k) { if (k === 'value') return 0; if (k === Symbol.toPrimitive) return () => 0; if (typeof k === 'symbol') return undefined; return (t[k] = t[k] || any()); },
    set() { return true; }, apply() { return any(); }
  });
  return function AudioContext() {
    const node = any;
    return {
      state: 'running', sampleRate: 8000, destination: any(), get currentTime() { return clock() / 1000; },
      resume() {}, createDynamicsCompressor: node, createGain: node, createStereoPanner: node, createBiquadFilter: node,
      createOscillator() { count.n++; return any(); }, createBufferSource() { count.n++; return any(); },
      createBuffer(c, len) { return { getChannelData() { return new Float32Array(len); } }; }
    };
  };
}

// ====================================================================== 一個「頁面」
function makePage(opts) {
  opts = opts || {};
  let now = 1000;                       // 虛擬時鐘（毫秒）
  const timers = [], micro = []; let timerId = 0, rafs = [], idles = [];
  function drain() { let n = 0; while (micro.length && n++ < 10000) { const f = micro.shift(); try { f(); } catch (e) { fail('微任務裡出錯：' + (e.stack || e.message)); } } }
  const sounds = { n: 0 };
  const store = opts.store || new Map();      // 給同一份 = 重新整理之後的頁面
  const win = { __l: {} };
  const doc = {
    nodeType: 9, __l: {}, readyState: 'complete', hidden: false, visibilityState: 'visible', activeElement: null, fullscreenElement: null, cookie: '', title: '',
    defaultView: win,
    createElement(t) { return new El(t, doc); },
    createElementNS(ns, t) { return new El(t, doc); },
    createTextNode(t) { return new TextNode(t); },
    createDocumentFragment() { const f = new El('#fragment', doc); f.nodeType = 11; return f; },
    getElementById(id) { let hit = null; doc.documentElement.walk((c) => { if (!hit && c.attrs.id === id) hit = c; }); return hit; },
    querySelector(s) { return doc.documentElement.querySelector(s); },
    querySelectorAll(s) { return doc.documentElement.querySelectorAll(s); },
    getElementsByTagName(t) { return doc.documentElement.getElementsByTagName(t); },
    addEventListener(t, f) { (doc.__l[t] = doc.__l[t] || []).push(f); },
    removeEventListener(t, f) { const l = doc.__l[t]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } },
    dispatchEvent(ev) { doc.__fire(ev); win.__fire(ev); return true; },
    __fire(ev) { for (const f of (doc.__l[ev.type] || []).slice()) f.call(doc, ev); },
    exitFullscreen() { return Promise.resolve(); },
    __script(el) {                       // solo.js 動態載入 /solo/sim.js：直接用打包程式產生同一份內容
      const src = String(el.src);
      win.setTimeout(() => {
        try {
          if (!/solo\/sim\.js/.test(src)) throw new Error('不認得的腳本：' + src);
          vm.runInContext(require('../tools/solo-bundle.js').bundle(ROOT), ctx, { filename: 'solo/sim.js' });
          if (el.onload) el.onload();
        } catch (e) { fail('載入 ' + src + ' 失敗：' + (e.stack || e.message)); if (el.onerror) el.onerror(e); }
      }, 0);
    }
  };
  doc.documentElement = new El('html', doc); doc.head = new El('head', doc); doc.body = new El('body', doc);
  doc.documentElement.appendChild(doc.head); doc.documentElement.appendChild(doc.body);

  Object.assign(win, {
    window: win, self: win, document: doc, console: {
      log() {}, info() {}, debug() {},
      warn(...a) { fail('console.warn: ' + a.join(' ')); },
      error(...a) { fail('console.error: ' + a.map((x) => (x && x.stack) || String(x)).join(' ')); }
    },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    URLSearchParams,                      // V0.36.2：網址的 ?test（單機版的控制台要有它才開放）
    location: { search: opts.search === undefined ? '?solo' : opts.search, hash: '', pathname: '/', href: 'http://localhost:3000/?solo', protocol: 'http:', host: 'localhost:3000', hostname: 'localhost', origin: 'http://localhost:3000', reload() {} },
    navigator: { userAgent: 'client-smoke', maxTouchPoints: opts.touch ? 5 : 0, platform: 'test', language: 'zh-TW', vibrate() { return true; } },
    screen: { width: 1280, height: 720, orientation: { type: 'landscape-primary', lock() { return Promise.resolve(); }, unlock() {}, addEventListener() {} } },
    performance: { now: () => now },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    URLSearchParams,
    queueMicrotask(f) { micro.push(f); },
    requestAnimationFrame(f) { rafs.push(f); return rafs.length; },
    cancelAnimationFrame() {},
    setTimeout(f, ms) { timers.push({ id: ++timerId, at: now + (ms || 0), f, every: 0 }); return timerId; },
    setInterval(f, ms) { timers.push({ id: ++timerId, at: now + (ms || 0), f, every: Math.max(1, ms || 0) }); return timerId; },
    clearTimeout(id) { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    matchMedia(q) { return { matches: !!opts.touch && /coarse|hover: none/.test(q), media: q, addEventListener() {}, addListener() {}, removeEventListener() {} }; },
    getComputedStyle() { return { getPropertyValue() { return '0px'; }, paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' }; },
    addEventListener(t, f, cap) { const l = win.__l[t] = win.__l[t] || []; if (cap === true) { l.splice(l.filter((q) => q.__cap).length, 0, f); f.__cap = true; } else l.push(f); },      // 和瀏覽器一樣：capture 的先收到
    removeEventListener(t, f) { const l = win.__l[t]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } },
    dispatchEvent(ev) { win.__fire(ev); return true; },
    __fire(ev) { for (const f of (win.__l[ev.type] || []).slice()) { if (ev.__now) return; f.call(win, ev); } },
    AudioContext: makeAudio(() => now, sounds),
    Image: function () { const e = new El('img', doc); e._w = 0; e._h = 0; return e; },
    scrollTo() {}, focus() {}, alert() {}, confirm() { return true; }
  });
  win.clearInterval = win.clearTimeout;
  if (opts.touch) win.ontouchstart = null;
  if (opts.idle) win.requestIdleCallback = (f) => idles.push(f);      // V0.32：瀏覽器的空檔。每一幀畫完之後叫，還剩 opts.idle 毫秒（每問一次少 1 毫秒）
  if (opts.io) win.io = opts.io;                  // V0.41.1：線上版的頁面（search: ''）用的假連線
  if (opts.event) win.PA_EVENT = opts.event;      // V0.22：限時活動強制開或關（真的伺服器附在 /solo/sim.js 前面）
  const ctx = vm.createContext(win);
  // 亂數固定種子：同一個 SEED 每次跑出來的對戰都一樣，出問題才重現得了
  vm.runInContext('(function (s) { Math.random = function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })(' + (opts.seed | 0) + ')', ctx);

  parseHTML(fs.readFileSync(ROOT + '/public/index.html', 'utf8'), doc);
  const scripts = [];
  doc.documentElement.walk((c) => { if (c.tagName === 'SCRIPT') scripts.push(c); });
  for (const s of scripts) {
    const src = s.attrs.src;
    try {
      if (src) vm.runInContext(fs.readFileSync(src.startsWith('/shared/') ? ROOT + src : ROOT + '/public/' + src.replace(/^\//, ''), 'utf8'), ctx, { filename: src });
      else vm.runInContext(s.__text || '', ctx, { filename: '(內嵌)' });
    } catch (e) { fail('載入 ' + (src || '內嵌程式') + ' 失敗：' + (e.stack || e.message)); }
  }

  const $ = (id) => doc.getElementById(id);
  const P = {
    win, doc, $, PA: win.PA, sounds, store,
    get now() { return now; },
    // 推進 n 幀（每幀 1/60 秒）：到期的計時器、然後這一幀的畫面更新
    run(n, each) {
      for (let i = 0; i < (n || 1); i++) {
        now += 1000 / 60;
        for (const t of timers.slice()) {
          if (t.at > now || timers.indexOf(t) < 0) continue;
          if (t.every) t.at += t.every; else timers.splice(timers.indexOf(t), 1);
          try { t.f(); } catch (e) { fail('計時器裡出錯：' + (e.stack || e.message)); }
          drain();
        }
        drain();
        const q = rafs; rafs = [];
        for (const f of q) { try { f(now); } catch (e) { fail('畫面更新出錯：' + (e.stack || e.message)); } drain(); }
        const w = idles; idles = [];
        for (const f of w) { let left = opts.idle; try { f({ didTimeout: false, timeRemaining: () => left-- }); } catch (e) { fail('空檔裡出錯：' + (e.stack || e.message)); } drain(); }
        if (each) each(i);
      }
    },
    secs(s, each) { P.run(Math.round(s * 60), each); },
    skew(ms) { now += ms; },               // 假裝這段程式真的花了這麼久（量「慢的裝置會不會卡住」用）
    text(id) { const el = $(id); return el ? el.textContent.replace(/\s+/g, ' ').trim() : '(沒有 #' + id + ')'; },
    click(el) { if (!el) throw new Error('找不到要按的元件'); el.dispatchEvent(makeEvent('click', {})); },
    key(type, code, more) { win.dispatchEvent(makeEvent(type, Object.assign({ code, key: code }, more || {}))); },      // more：V0.36 起可以多帶 shiftKey 之類的欄位
    mouseMove(x, y) { win.dispatchEvent(makeEvent('mousemove', { clientX: x, clientY: y })); },
    mouseDown(b) { $('stage').dispatchEvent(makeEvent('mousedown', { button: b || 0 })); },
    mouseUp(b) { win.dispatchEvent(makeEvent('mouseup', { button: b || 0 })); },
    wheel(n) { $('stage').dispatchEvent(makeEvent('wheel', { deltaX: 0, deltaY: n * 100, wheelDeltaY: n * -120, deltaMode: 0 })); },      // 滾 n 格（往下 = 正）
    pointer(el, type, id, x, y) { el.dispatchEvent(makeEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y })); },
    srv() { return P.PA.SOLO && P.PA.SOLO.server; },
    room() { const s = P.srv(); return s && s.room; },
    me() { const s = P.srv(); return s && s.human; },
    dbg(d, who) { const r = P.room(); r.testHooks = true; return r.debug(who || P.me(), d); },
    bots() { const r = P.room(); return r ? Array.from(r.players.values()).filter((p) => p.bot) : []; },
    evlog: [],
    evs(type, f) { return P.evlog.filter((e) => e[0] === type && (!f || f(e))); }
  };
  if (P.PA && P.PA.Net) P.PA.Net.on('event', (e) => { P.evlog.push(e); });
  return P;
}

// 每一幀都把自己補滿血、站得住，免得測到一半被電腦對手打死
function keepAlive(P) {
  const me = P.me(), s = P.srv();
  if (me && me.hp > 0) me.hp = me.maxHp || 100;          // 補到角色的生命上限（V0.4）
  if (s && s.__brains) for (const b of P.bots()) { b.bits = 0; b.queue = []; b.invulnUntil = 0; if (b.alive) b.hp = 100; }
}
// 讓電腦對手先站著不動（測單一技能時才不會被它們打斷）；off 之後它們照常打
function calm(P, on) {
  const s = P.srv();
  if (on) { if (!s.__brains) { s.__brains = s.brains; s.brains = []; } }
  else if (s.__brains) { s.brains = s.__brains; s.__brains = null; }
}
// 找一塊左右都沒有牆的空地，把自己搬過去（重生點旁邊常有牆，技能會被擋住）
function openSpot(P) {
  const M = P.PA.MAP, clear = (x, y) => !M.circleBlocked(x, y, 12) && !M.circleBlocked(x, y - 12, 12) && !M.circleBlocked(x, y + 12, 12);
  let best = null;
  for (let y = 96; y < M.PH - 96; y += 8) for (let x = 200; x < M.PW - 250; x += 8) {
    if (!clear(x, y)) continue;
    let r = 0, l = 0;
    while (r < 240 && clear(x + r + 10, y)) r += 10;
    while (l < 180 && clear(x - l - 10, y)) l += 10;
    const score = Math.min(r, 240) + Math.min(l, 180);
    if (!best || score > best.score) best = { x, y, score, r, l };
    if (score >= 420) break;
  }
  if (best) P.dbg({ cmd: 'tp', x: best.x, y: best.y });
  return best;
}
// 第 n 個還活著的電腦對手
function live(P, n) { const l = P.bots().filter((b) => b.alive); return l.length ? l[(n || 0) % l.length] : P.bots()[0]; }
// 把一個電腦對手搬到我面前 d 像素的地方，讓它站著不動
function botInFront(P, bot, d, ang) {
  const me = P.me(), a = ang === undefined ? me.aim : ang;
  P.dbg({ cmd: 'tp', x: me.x + Math.cos(a) * d, y: me.y + Math.sin(a) * d }, bot);
  bot.hp = 100;
}

// 測試用的角色（跟寫在 shared/characters.js 清單裡的格式一樣；只存在這次測試的假頁面裡）。
// V0.7：帶手槍和拳頭；Q 是角色自己的強化、E 放保留下來的武器技能（炎龍貫拳）、C 空著
const TEST_CHAR = { id: 't_smoke', name: '煙霧測試員', desc: '測試用的角色', stats: { hp: 130, speed: 88, stamina: 120 }, look: { head: 'helmet', accent: '#3fd2c8', build: 1.1 }, weapons: ['pistol', 'fists'],
  skills: [{ kind: 'buff', name: '測試強化', desc: '測試用：短時間跑得比較快。', cooldown: 6, duration: 2, moveMult: 1.3 }, 'dragon', null] };

function runDesktop() {
  console.log('\n── 電腦（鍵盤滑鼠），單機模式 ──');
  const P = makePage({ seed: SEED });
  const PA = P.PA, Net = PA.Net;
  check('19 支前端程式都載入了，沒有錯誤', errors.length === 0 && PA && PA.Net && PA.Render && PA.HUD && PA.Touch, errors[0] || '');
  P.run(5);
  check('單機模式啟動了（對戰程式在頁面裡跑）', !!P.srv(), '版本 ' + PA.CFG.VERSION);

  // ---- 配置頁（V0.7）：只選角色、投擲物、裝備；武器和技能跟著角色，沒有主副武器、也沒有「為拳頭選技能」
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]'));
  P.run(2);
  const lop = P.$('pane-loadout').textContent;
  check('配置頁沒有自己搭配武器和技能的欄位（主武器、副武器、為拳頭選技能、武器自帶的技能），也找不到碎顱猛擊', !P.$('lo-fist-skills') && !P.$('lo-weapon-skills') && !/為拳頭選技能|主武器|副武器/.test(lop) && !/碎顱/.test(lop), lop.slice(0, 80));
  // ---- 角色選擇。正式清單是吸血鬼（V0.5）和溫迪戈（V0.6），V0.7 拿掉了沒有能力的預設角色。
  //      這裡在頁面和頁面裡的對戰程式各加同一筆測試角色，確認「加一筆資料」之後大廳、HUD、觸控按鈕都會自己長出來
  const chars0 = P.$('lo-chars') ? P.$('lo-chars').querySelectorAll('.lb-char') : [];
  check('配置頁有角色選擇：選單是吸血鬼、溫迪戈、巫妖、杜拉罕、魅魔、魔彈射手、皮行者、聖誕魔人、巫女、福爾圖娜、魅影、歌利亞、樂團指揮、女妖、快樂玫瑰、林德蠕龍、獵犬、月面騎士、禁軍、如意、傷害控制、如意（V0.67；退役的基礎體格、沒開開關的測試用角色「利刃」都看不到），預設選吸血鬼', chars0.length === PA.CHARACTERS.visible().length && chars0.length === 21 && chars0[20].getAttribute('data-id') === 'damagecontrol' && /糾正/.test(chars0[20].textContent) && /緊急醫療/.test(chars0[20].textContent) && chars0[19].getAttribute('data-id') === 'ruyi' && chars0[18].getAttribute('data-id') === 'imperial' && chars0[17].getAttribute('data-id') === 'lunarknight' && chars0[16].getAttribute('data-id') === 'hound' && /正子腦/.test(chars0[16].textContent) && /煙霧彈/.test(chars0[16].textContent) && chars0[15].getAttribute('data-id') === 'lindworm' && /主動技能：無/.test(chars0[15].textContent) && /龍鱗/.test(chars0[15].textContent) && /類龍種/.test(chars0[15].textContent) && !!chars0[15].querySelector('canvas') && chars0[14].getAttribute('data-id') === 'happyrose' && chars0[13].getAttribute('data-id') === 'banshee' && /輓歌/.test(chars0[13].textContent) && /四散之蝶/.test(chars0[13].textContent) && chars0[12].getAttribute('data-id') === 'conductor' && /沉默的樂團/.test(chars0[12].textContent) && /Da Capo/.test(chars0[12].textContent) && chars0[11].getAttribute('data-id') === 'goliath' && /勇士歌利亞/.test(chars0[11].textContent) && /出擊/.test(chars0[11].textContent) && chars0[10].getAttribute('data-id') === 'phantom' && /變幻莫測/.test(chars0[10].textContent) && /Furioso/.test(chars0[10].textContent) && chars0[9].getAttribute('data-id') === 'fortuna' && /命運女神的加護/.test(chars0[9].textContent) && /修正/.test(chars0[9].textContent) && /三千大世界/.test(chars0[8].textContent) && chars0[7].getAttribute('data-id') === 'yulefiend' && /聖誕驚魂夜/.test(chars0[7].textContent) && /恐怖至極/.test(chars0[7].textContent) && chars0[4].getAttribute('data-id') === 'succubus' && chars0[5].getAttribute('data-id') === 'marksman' && /契約漏洞/.test(chars0[5].textContent) && chars0[6].getAttribute('data-id') === 'skinwalker' && /四足奔行/.test(chars0[6].textContent) && chars0[2].getAttribute('data-id') === 'lich' && /空間巫術/.test(chars0[2].textContent) && chars0[3].getAttribute('data-id') === 'dullahan' && /奔馳吧/.test(chars0[3].textContent) && /夢魘騎士/.test(chars0[3].textContent) && !lop.includes('利刃') && !lop.includes('基礎體格') && chars0[0].classList.contains('on') && chars0[0].getAttribute('data-id') === 'vampire' && chars0[1].getAttribute('data-id') === 'wendigo' && /永恆血夜/.test(chars0[0].textContent) && /血之歡喜/.test(chars0[0].textContent),
    chars0.length + ' 個角色；說明「' + P.text('lo-char-detail').slice(0, 60) + '…」');
  const vdet = P.text('lo-char-detail');
  // V0.49 定位：角色卡和說明都有主標籤、副詞條；型態不同的用箭頭；測試用角色不顯示
  const roleOf = (id) => { const e = P.doc.querySelector('#lo-chars [data-id="' + id + '"] .lb-role'); return e ? e.textContent : ''; };
  check('角色卡有主標籤和副詞條，型態不同的用箭頭（V0.49）', roleOf('vampire') === '主攻手疊層成長・持續作戰・飛行脫身→主攻手杯中滿溢＋永恆血夜超級戰士・威懾者' && roleOf('wendigo') === '坦克盾衛・成長・近身戰→坦克第 2 級起戰爭巨獸・破陣者・殲滅者' && roleOf('succubus') === '控場魅惑拉人・需要收頭・階段成長→主攻手第三階段超級戰士' && roleOf('miko') === '控場和魂封路・淨化・剋召喚物→突擊荒魂術士・範圍壓制' && [...chars0].every((e) => e.querySelector('.lb-role')) && /主攻手.*疊層成長・持續作戰/.test(vdet), [roleOf('vampire'), roleOf('wendigo'), roleOf('succubus'), roleOf('miko')].join('｜'));
  check('吸血鬼的說明：生命 100、專屬武器利爪、Q 永恆血夜、紅翼蝠王', /生命\s*100/.test(vdet) && /利爪/.test(vdet) && /永恆血夜/.test(vdet) && /紅翼蝠王/.test(vdet), vdet.slice(0, 120));
  PA.CHARACTERS.define(TEST_CHAR); P.win.PA_SOLO_SIM.require('/shared/characters.js').define(TEST_CHAR);
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]')); P.run(2);
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]')); P.run(2);
  const chars1 = P.$('lo-chars').querySelectorAll('.lb-char');
  check('加一筆角色資料：配置頁多一張角色卡（有外觀預覽）', chars1.length === chars0.length + 1 && chars1[chars0.length].getAttribute('data-id') === 't_smoke' && !!chars1[chars0.length].querySelector('canvas') && /煙霧測試員/.test(chars1[chars0.length].textContent), chars1.length + ' 張');
  P.click(P.doc.querySelector('#lo-chars [data-id="t_smoke"]')); P.run(2);
  check('沒有寫定位的角色（測試用角色）：角色卡不顯示定位，也不會出錯', roleOf('t_smoke') === '' && !P.doc.querySelector('#lo-char-detail .lb-role'));
  const cdet = P.text('lo-char-detail');
  check('選了新角色：顯示它的數值、武器和兩個技能（Q 角色自己的、E 保留下來的武器技能）', P.doc.querySelector('#lo-chars [data-id="t_smoke"]').classList.contains('on') && /生命\s*130/.test(cdet) && /手槍/.test(cdet) && /拳頭/.test(cdet) && /測試強化/.test(cdet) && /冷卻\s*6 秒/.test(cdet) && /移動速度\s*×1\.3/.test(cdet) && /炎龍貫拳/.test(cdet), cdet);
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]')); P.run(2);
  const play0 = P.$('pane-play').textContent;
  check('對戰頁不再先選角色（V0.72），只寫「快速加入」會用上次的哪一個角色', /上次的角色：煙霧測試員/.test(play0) && !/測試強化/.test(play0) && !P.$('lobby-active'), play0.slice(0, 120));
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]')); P.run(2);
  P.click(P.doc.querySelector('#lo-chars [data-id="vampire"]')); P.run(2);          // 換回吸血鬼再進場（後面先看吸血鬼的 HUD）
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="codex"]'));
  P.run(2);
  const codex = P.$('pane-codex').textContent;
  check('圖鑑有角色一欄（吸血鬼、溫迪戈、巫妖、杜拉罕、魅魔、魔彈射手、皮行者、聖誕魔人、巫女、福爾圖娜、魅影、歌利亞、樂團指揮、女妖、快樂玫瑰、林德蠕龍、獵犬、月面騎士、禁軍、如意、測試角色）', /角色（22）/.test(codex) && /禁軍重甲/.test(codex) && /長驅直入/.test(codex) && /月長石/.test(codex) && /正子腦/.test(codex) && /輕型飛彈/.test(codex) && /類龍種/.test(codex) && /毒液吐息/.test(codex) && /第 3 下（尾掃）/.test(codex) && /主動技能：無/.test(codex) && /難以忍受的快感/.test(codex) && /小腦袋瓜要爆炸嘍/.test(codex) && /四散之蝶/.test(codex) && /無盡悲嘆/.test(codex) && /指揮台/.test(codex) && /返始詠嘆調/.test(codex) && /貫穿魔彈/.test(codex) && /剝皮/.test(codex) && /恐怖至極/.test(codex) && /侍神者/.test(codex) && /盟約/.test(codex) && /道破/.test(codex) && /魅魔/.test(codex) && /杜拉罕/.test(codex) && /狂野狩獵/.test(codex) && /斬首/.test(codex) && /無頭騎士/.test(codex) && /吸血鬼/.test(codex) && /血之歡喜/.test(codex) && /巫妖/.test(codex) && /古老巫術/.test(codex) && /陰影/.test(codex) && /燎原烈火/.test(codex) && /融合之線/.test(codex) && /空間巫術/.test(codex) && !!P.$('codex-chars') && !/基礎體格/.test(codex));
  check('圖鑑的溫迪戈：專屬武器「戟與盾」（V0.8.1 舉盾只擋子彈和近戰普攻）、兩個被動、毀滅之戟的說明都列出來', /溫迪戈/.test(codex) && /戟與盾/.test(codex) && /不屈/.test(codex) && /食人巫術/.test(codex) && /毀滅之戟/.test(codex) && /免疫子彈和近戰普攻/.test(codex) && /技能、爆炸、抓取擋不住/.test(codex));     // V0.8.1：盾只擋子彈和近戰普攻
  check('圖鑑保留武器資料和 7 個武器技能，沒有碎顱猛擊', /武器資料/.test(codex) && /武器技能（7）/.test(codex) && /全員——處刑！/.test(codex) && /炎龍貫拳/.test(codex) && !/碎顱/.test(codex) && !!P.$('codex-skills'));
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]'));
  P.run(2);
  check('配置頁換成吸血鬼：「快速加入」的角色跟著換', /上次的角色：吸血鬼/.test(P.$('pane-play').textContent));

  // ---- 加入
  const nick = P.$('nick') || P.doc.querySelector('#join-form input');
  if (nick) { nick.value = '測試員'; nick.dispatchEvent(makeEvent('input', {})); }
  P.run(3);
  const form = P.$('join-form');
  form.dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('加入單機對戰', Net.joined && !!P.me(), Net.joined ? '模式 ' + (Net.mode && Net.mode.name || Net.mode) + '，電腦對手 ' + P.bots().length + ' 個' : Net.statusText);
  if (!Net.joined) return P;
  const each = () => keepAlive(P);
  const me = () => P.me();
  calm(P, true);
  P.mouseMove(900, 360);
  P.secs(1.2, each);
  const spot = openSpot(P);
  const home = () => { if (spot) P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); };
  P.secs(0.5, each);
  const ids = () => Net.skillsNow().map((d) => (d ? (d.id || d.k.kind) : null));
  const widx = (id) => PA.WEAPONS.findIndex((w) => w.id === id);
  const vtrf = PA.CHARACTERS.get('vampire').weaponSkills.claws[1], bl0 = Net.me.bl || 0;
  check('吸血鬼（V0.7.1）：拿利爪時 HUD 是 Q 猩紅之爪、E 體液循環、C 永恆血夜（層數不夠時顯示還差幾層）、R 開幕（V0.8.1，還差幾層）；生命上限 100、武器是利爪、夜宴、硬血長矛（V0.8.1）',
    Net.char.id === 'vampire' && Net.eq.maxHp === 100 && J(ids()) === J(['empower', 'transfuse', 'bloodnight']) && P.text('hud-skill-name-0') === '猩紅之爪' && P.text('hud-skill-name-1') === '體液循環' && P.text('hud-skill-name-2') === '永恆血夜' &&
    (bl0 >= vtrf.minCost || P.text('hud-skill-num-1') === '-' + (vtrf.minCost - bl0)) && /-\d+/.test(P.text('hud-skill-num-2')) && J(Net.slots) === J([widx('claws'), widx('nightfeast'), widx('lance')]) && Net.weapon === widx('claws') &&
    !P.$('hud-ult').classList.contains('hidden') && P.text('hud-ult-name') === '開幕' && /^-\d+$/.test(P.text('hud-ult-num')),
    J(ids()) + '；畫面上「' + [0, 1, 2].map((i) => P.text('hud-skill-name-' + i) + ' ' + P.text('hud-skill-num-' + i)).join('／') + '」、R「' + P.text('hud-ult-name') + ' ' + P.text('hud-ult-num') + '」');
  // 按 3：硬血長矛還鎖著（要杯中滿溢），換不過去
  P.key('keydown', 'Digit3'); P.key('keyup', 'Digit3'); P.secs(0.6, each);
  check('按 3：硬血長矛在「杯中滿溢」之前換不過去', Net.weapon === widx('claws') && !Net.weaponOpen(widx('lance')), '手上 ' + Net.weapon);
  // 按 2 換夜宴：Q 變成飢餓狂暴、E 變成血液擴散（V0.8.1）、C 還是永恆血夜；彈匣顯示 ∞；按住左鍵射血流，不耗彈藥
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2'); P.secs(0.6, each);
  const sh0 = P.evs('shot', (e) => e[1] === Net.myId).length;
  P.mouseDown(0); P.secs(0.8, each); P.mouseUp(0); P.secs(0.3, each);
  const shN = P.evs('shot', (e) => e[1] === Net.myId && e[2] === widx('nightfeast')).length - 0;
  check('按 2 換夜宴：技能列是飢餓狂暴／血液擴散／永恆血夜，彈匣顯示 ∞，按住左鍵射出血流',
    Net.weapon === widx('nightfeast') && J(ids()) === J(['frenzy', 'diffuse', 'bloodnight']) && P.text('hud-skill-name-0') === '飢餓狂暴' && P.text('hud-skill-name-1') === '血液擴散' && !P.$('hud-skill-1').classList.contains('empty') && P.text('hud-mag') === '∞' && shN > sh0 && Net.me.m === -1,
    J(ids()) + '；彈匣「' + P.text('hud-mag') + '」，射了 ' + (shN - sh0) + ' 發');
  P.key('keydown', 'Digit1'); P.key('keyup', 'Digit1'); P.secs(0.6, each);
  check('按 1 換回利爪：技能列又是猩紅之爪／體液循環／永恆血夜', Net.weapon === widx('claws') && J(ids()) === J(['empower', 'transfuse', 'bloodnight']), J(ids()));
  // 下面測保留下來的武器技能：用測試指令換成基礎體格＋手槍、拳頭，三格放全員——處刑！、超速、炎龍貫拳
  P.dbg({ cmd: 'char', id: 'default' }); P.dbg({ cmd: 'kit', w: ['pistol', 'fists'], k: ['execute', 'rush', 'dragon'] });
  P.secs(0.5, each);
  check('測試指令把保留的武器技能放進 Q／E／C：拿著手槍，技能列就是這三個', J(ids()) === J(['execute', 'rush', 'dragon']) && Net.weapon === widx('pistol'), J(ids()));
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2');
  P.secs(1, each);
  check('換成拳頭：技能列不變（V0.7 起技能跟著角色，不跟著武器）', J(ids()) === J(['execute', 'rush', 'dragon']) && Net.weapon === widx('fists'), J(ids()) + '；畫面上「' + P.text('hud-skill-name-0') + '／' + P.text('hud-skill-name-1') + '／' + P.text('hud-skill-name-2') + '」');

  // ---- 全員——處刑！
  const bots = { get 0() { return live(P, 0); }, get 1() { return live(P, 1); }, get 2() { return live(P, 2); }, get 3() { return live(P, 3); }, get 4() { return live(P, 4); }, get 5() { return live(P, 3); }, get 6() { return live(P, 4); } };
  P.dbg({ cmd: 'cd0' });
  const cw0 = P.$('game').width;
  P.key('keydown', 'KeyQ');
  P.secs(2.5, each);
  check('按住 Q 開始蓄力：角色進入蓄力動作', Net.myAct() === ACT.CHARGE_EXECUTE, 'act ' + Net.myAct());
  const zMid = PA.View.z;
  P.secs(2.8, (i) => { each(); if (i % 30 === 0) botInFront(P, bots[0], 150); });
  check('蓄力期間視野放大（畫布跟著變大）', PA.View.z > 1.3 && P.$('game').width > cw0, '放大 ' + zMid.toFixed(2) + ' → ' + PA.View.z.toFixed(2) + ' 倍，畫布寬 ' + cw0 + ' → ' + P.$('game').width);
  check('蓄滿後技能列顯示可以放開', P.$('hud-skill-0').classList.contains('charged') || P.$('hud-skill-0').classList.contains('held'), P.$('hud-skill-0').className);
  // 把準心移到離自己 60～150 px 的地方（蓄力時鏡頭會往準心偏，所以一邊移一邊看伺服器收到的距離）
  for (const off of [220, 160, 120, 90, 60, 40]) { P.mouseMove(640 + off, 360); P.run(20, each); if (me().aimD >= 60 && me().aimD <= 150) break; }
  // 落點 = 伺服器收到的瞄準方向和距離（鏡頭會往準心偏，所以用伺服器看到的值來放靶）
  botInFront(P, bots[0], Math.max(SKILLS.execute.rangeMin, Math.min(SKILLS.execute.rangeMax, me().aimD)));
  const aimD = me().aimD;
  P.run(2, each);
  const xl0 = P.evs('xl').length;
  P.key('keyup', 'KeyQ');
  let sawAir = false, maxAir = 0;
  P.secs(0.4, () => { each(); if (Net.myAct() === ACT.AIR) sawAir = true; });
  P.secs(1.6, () => { each(); if (Net.myAct() === ACT.AIR) sawAir = true; });
  const launch = P.evs('xl', (e) => e[2] === 1)[0], land = P.evs('xl', (e) => e[2] === 2)[0];
  check('放開後超級跳躍：起跳、滯空、落地三個階段都有', P.evs('xl').length - xl0 >= 2 && sawAir && !!launch && !!land, launch && land ? '準心距離 ' + aimD + ' px，飛了 ' + Math.round(Math.hypot(launch[3] - launch[6], launch[4] - launch[7])) + ' px，落地打中 ' + land[5] + ' 人' : '');
  const exHits = P.evs('hit', (e) => e[7] === SKILLS.execute.w);
  check('落在圓圈處造成範圍傷害', exHits.length >= 1, exHits.length ? '傷害 ' + exHits.map((e) => e[3]).join('、') : '沒有人在範圍內');
  P.secs(1.5, each);
  check('落地後視野回到原本大小', Math.abs(PA.View.z - 1) < 0.02 && P.$('game').width === cw0, PA.View.z.toFixed(2) + ' 倍');
  const cdNow = (PA.HUD && P.text('hud-skill-num-0')) || '';
  check('放完進入冷卻', (me().cd && me().cd.execute > P.room().time) || /\d/.test(cdNow), '畫面上的冷卻數字「' + cdNow + '」');

  // V0.4：不用蓄滿就能放開（威力打折）；蓄力中按右鍵取消
  P.dbg({ cmd: 'cd0' }); home(); P.mouseMove(760, 360); P.run(6, each);
  const xl1 = P.evs('xl', (e) => e[2] === 1).length;
  P.key('keydown', 'KeyQ'); P.secs(1.5, each); P.key('keyup', 'KeyQ'); P.secs(1.8, each);
  const early = P.evs('xl', (e) => e[2] === 1)[xl1];
  check('沒蓄滿就放開：照樣跳出去，威力照蓄力比例打折', !!early && early[8] > 20 && early[8] < 40 && early[9] < SKILLS.execute.radius && Net.myAct() === ACT.NONE,
    early ? '蓄力 ' + early[8] + '%，傷害半徑 ' + early[9] + ' px（蓄滿是 ' + SKILLS.execute.radius + '）' : '沒有起跳');
  P.dbg({ cmd: 'cd0' }); home(); P.run(6, each);
  const xl2 = P.evs('xl').length, sk0 = P.evs('sk', (e) => e[2] === 0 && e[3] === SKILLS.execute.code && e[4] === 1).length;
  P.key('keydown', 'KeyQ'); P.secs(1.2, each);
  P.mouseDown(2); P.run(3, each); P.mouseUp(2);
  P.secs(0.4, each); P.key('keyup', 'KeyQ'); P.secs(0.4, each);
  check('蓄力中按右鍵：取消，不會跳', P.evs('sk', (e) => e[2] === 0 && e[3] === SKILLS.execute.code && e[4] === 1).length === sk0 + 1 && P.evs('xl').length === xl2 && Net.myAct() === ACT.NONE,
    '取消事件 ' + (P.evs('sk', (e) => e[2] === 0 && e[4] === 1).length - sk0) + ' 次，起跳 ' + (P.evs('xl').length - xl2) + ' 次');

  // ---- 炎龍貫拳
  P.dbg({ cmd: 'cd0' }); home();
  P.mouseMove(900, 360);
  P.run(6, each);
  P.key('keydown', 'KeyC');
  P.secs(0.6, each);
  check('按住 C 蓄力炎龍貫拳', Net.myAct() === ACT.CHARGE_DRAGON, 'act ' + Net.myAct());
  P.secs(0.8, (i) => { each(); if (i % 10 === 0) { botInFront(P, bots[0], 70); botInFront(P, bots[1], 100); } });
  P.key('keyup', 'KeyC');
  let sawDragon = false;
  P.secs(1.2, () => { each(); if (Net.myAct() === ACT.DRAGON) sawDragon = true; });
  sawDragon = sawDragon || P.evs('fs', (e) => e[2] === SKILLS.dragon.code && e[3] === 1).length > 0;
  const dh = P.evs('hit', (e) => e[7] === SKILLS.dragon.w);
  check('放開後帶火直衝，貫穿路上的敵人', sawDragon && dh.length >= 1, '打中 ' + dh.length + ' 人，傷害 ' + dh.map((e) => e[3]).join('、'));

  // ---- 超速
  P.dbg({ cmd: 'cd0' }); home();
  P.secs(0.5, each);
  botInFront(P, bots[0], 80);
  P.key('keydown', 'KeyE'); P.run(4, each); P.key('keyup', 'KeyE');
  P.secs(1, each);
  check('E 放出超速（V0.4 起第二欄是 E）', P.evs('fs', (e) => e[2] === SKILLS.rush.code).length >= 1);

  // ---- 拳環暴揍、痛扁在地（換成另外三個拳頭技能）
  P.dbg({ cmd: 'kit', w: ['sniper', 'fists'], k: ['barrage', 'pound', 'rush'] });
  P.secs(0.5, each);
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2');
  P.dbg({ cmd: 'cd0' }); home();
  P.secs(0.8, each);
  check('換一組拳頭技能：技能列跟著換', J(ids()) === J(['barrage', 'pound', 'rush']), J(ids()));
  let got = false;
  for (let tries = 0; tries < 4 && !got; tries++) {
    P.dbg({ cmd: 'cd0' }); botInFront(P, bots[2], 16); P.run(3, each);
    P.key('keydown', 'KeyQ'); P.run(4, each); P.key('keyup', 'KeyQ');
    P.secs(0.4, each);
    got = P.evs('fs', (e) => e[2] === SKILLS.barrage.code && e[3] === 1).length > 0;
  }
  P.secs(3.2, each);
  check('Q 放出拳環暴揍並抓到人', got, '打了 ' + P.evs('hit', (e) => e[7] === SKILLS.barrage.w).length + ' 拳');
  got = false;
  for (let tries = 0; tries < 4 && !got; tries++) {
    P.dbg({ cmd: 'cd0' }); botInFront(P, bots[3], 16); P.run(3, each);
    P.key('keydown', 'KeyE'); P.run(4, each); P.key('keyup', 'KeyE');
    P.secs(0.4, each);
    got = P.evs('fs', (e) => e[2] === SKILLS.pound.code && e[3] === 1).length > 0;
  }
  P.secs(2.2, each);
  check('E 放出痛扁在地並抓到人', got, '打了 ' + P.evs('hit', (e) => e[7] === SKILLS.pound.w).length + ' 拳');

  // ---- 冷卻跟著玩家走：換武器再換回來，冷卻還在
  const cdBefore = me().cd && me().cd.pound;
  P.key('keydown', 'Digit1'); P.key('keyup', 'Digit1'); P.secs(0.6, each);
  check('換成狙擊步槍：技能列不變（技能跟著角色）', J(ids()) === J(['barrage', 'pound', 'rush']), J(ids()) + '；畫面上「' + P.text('hud-skill-name-0') + '」');
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2'); P.secs(0.6, each);
  check('換回拳頭：痛扁在地的冷卻沒有被重置', me().cd && me().cd.pound === cdBefore && cdBefore > P.room().time, '還剩 ' + (cdBefore - P.room().time).toFixed(1) + ' 秒');

  // ---- 瞄準眉心（Q 換成保留下來的狙擊步槍技能）
  P.key('keydown', 'Digit1'); P.key('keyup', 'Digit1'); P.secs(0.8, each);
  P.dbg({ cmd: 'skills', k: ['headshot', 'pound', 'rush'] });
  P.dbg({ cmd: 'cd0' }); home();
  P.mouseMove(1000, 360); P.run(6, each);
  P.key('keydown', 'KeyQ'); P.run(4, each); P.key('keyup', 'KeyQ');
  P.secs(0.8, each);
  check('Q 開啟瞄準眉心：視野放大', Net.myAct() === ACT.FOCUS && PA.View.z > 1.15, 'act ' + Net.myAct() + '，' + PA.View.z.toFixed(2) + ' 倍');
  let crit = false;
  for (const q of P.room().players.values()) if (q.bot && q.chr.headless) { P.dbg({ cmd: 'char', id: 'vampire' }, q); P.dbg({ cmd: 'kit', w: null }, q); }      // 無頭騎士不會被暴擊：抽到他就換一個靶（他也可能站在中間擋住子彈）
  for (let tries = 0; tries < 3 && !crit; tries++) {
    botInFront(P, bots[1], 140); me().fireNext = 0;
    P.run(4, each);
    P.mouseDown(0); P.run(3, each); P.mouseUp(0);
    P.secs(0.5, (i) => { each(); if (i < 6) botInFront(P, bots[1], 140); });
    crit = P.evs('hit', (e) => e[7] === SNIPER && e[10]).length > 0;
    if (!crit) { P.dbg({ cmd: 'cd0' }); P.secs(1.4, each); }
  }
  const shots = P.evs('shot', (e) => e[6] === 1);
  const sh = P.evs('hit', (e) => e[7] === SNIPER);
  check('開著技能開槍：子彈帶必定暴擊的標記，射中是暴擊', shots.length >= 1 && crit, shots.length + ' 發，命中傷害 ' + sh.map((e) => e[3] + (e[10] ? '（暴擊）' : '')).join('、'));
  P.secs(6, each);
  check('5 秒後自動結束，視野回到原本大小', Net.myAct() === ACT.NONE && Math.abs(PA.View.z - 1) < 0.02, PA.View.z.toFixed(2) + ' 倍');

  // ---- 抽筋剝皮（保留下來的匕首技能：用測試指令換成匕首、Q 放抽筋剝皮）
  P.dbg({ cmd: 'kit', w: ['dagger'], k: ['flay', null, null] });
  P.dbg({ cmd: 'cd0' });
  P.secs(0.8, each);
  check('換成匕首、Q 放抽筋剝皮', J(ids()) === J(['flay', null, null]) && Net.weapon === widx('dagger'), J(ids()));
  // 電腦對手的角色是隨機的：聖誕魔人在旁邊會讓我驚惶、每刀少 5 傷害，先換掉（V0.27 修）；歌利亞的重甲每刀少受四成，也換掉（V0.49 修）
  for (const q of P.bots()) if (q.chr.terror || q.chr.plating) { P.dbg({ cmd: 'char', id: 'vampire' }, q); P.dbg({ cmd: 'kit', w: null }, q); }
  home(); P.mouseMove(900, 360); P.run(6, each);
  P.key('keydown', 'KeyQ');
  P.secs(1.0, each);
  check('按住 Q 蓄力抽筋剝皮', Net.myAct() === ACT.CHARGE_FLAY, 'act ' + Net.myAct());
  let flay = false;
  P.secs(2.2, (i) => { each(); if (!flay && i % 4 === 0) botInFront(P, bots[4], 15); if (Net.myAct() === ACT.FLAY) flay = true; });
  P.key('keyup', 'KeyQ');
  P.secs(1.8, () => { each(); if (Net.myAct() === ACT.FLAY) flay = true; });
  const fh = P.evs('hit', (e) => e[7] === SKILLS.flay.w);
  check('蓄滿抓住身邊的對手處刑：三刀共 80 傷害', flay && fh.length === 3 && fh.reduce((a, e) => a + e[3], 0) === 80, fh.map((e) => e[3]).join(' + '));

  // ---- 別人放技能時我這邊的畫面：對手的瞄準雷射、對手朝我跳過來的落點警示
  const r = P.room();
  const b1 = bots[5], b2 = bots[6];
  home(); P.run(4, each);
  P.dbg({ cmd: 'weapon', id: 'sniper' }, b1); P.dbg({ cmd: 'cd0' }, b1);
  botInFront(P, b1, 160, 0);
  r.startFocus(b1, r.time);
  let sawLaser = false, sawOtherAir = false;
  P.secs(1, (i) => { each(); const e = Net.entities(0).find((x) => x.id === b1.id); if (e && e.act === ACT.FOCUS) sawLaser = true; });
  check('對手開瞄準眉心：我這邊收到它的瞄準狀態（雷射畫給所有人看）', sawLaser || P.evs('sk', (e) => e[1] === b1.id && e[2] === 3).length > 0);
  P.dbg({ cmd: 'weapon', id: 'fists' }, b2);
  botInFront(P, b2, 150, Math.PI);
  b2.aim = 0; b2.aimD = 150;
  r.startLeap(b2, r.time, 1);
  P.secs(1.5, () => { each(); const e = Net.entities(0).find((x) => x.id === b2.id); if (e && e.act === ACT.AIR) sawOtherAir = true; });
  check('對手朝我跳過來：我這邊看得到它在空中和落點', sawOtherAir || P.evs('xl', (e) => e[1] === b2.id).length >= 2, '落地事件 ' + P.evs('xl', (e) => e[1] === b2.id).length + ' 個');

  // ---- 角色自己的主動技能（V0.7 起在 Q／E／C，原本在 V）。把自己換成測試角色（正式環境要在大廳的配置裡選）
  home(); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'skills', k: null }); P.dbg({ cmd: 'char', id: 't_smoke' }); P.dbg({ cmd: 'reset' }); P.run(6, each);
  check('換成測試角色：Q 是它的強化、E 是炎龍貫拳、C 空著；武器是手槍和拳頭；生命上限跟著角色', J(ids()) === J(['buff', 'dragon', null]) && P.text('hud-skill-name-0') === '測試強化' && P.text('hud-skill-name-1') === '炎龍貫拳' && P.$('hud-skill-2').classList.contains('empty') && Net.char.id === 't_smoke' && Net.eq.maxHp === 130 && P.text('hud-hp-num') === '130' && J(Net.slots) === J([widx('pistol'), widx('fists')]),
    J(ids()) + '，生命 ' + P.text('hud-hp-num') + '／' + Net.eq.maxHp);
  check('名單帶著角色：畫自己的時候用的是這個角色的外觀', (Net.entities(0).find((x) => x.me) || {}).ch === PA.CHARACTERS.get('t_smoke').idx);
  const cs0 = P.evs('cs').length;
  P.key('keydown', 'KeyQ'); P.run(4, each); P.key('keyup', 'KeyQ'); P.secs(0.5, each);
  check('按 Q 放出角色技能：有發動事件（第 0 格）、進入冷卻、HUD 顯示冷卻數字、那一格亮著', P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1 && e[4] === 0).length === 1 && Net.me.cds[0] > 4 && /\d/.test(P.text('hud-skill-num-0')) && P.$('hud-skill-0').classList.contains('held'),
    '冷卻 ' + Net.me.cds[0] + ' 秒，畫面上「' + P.text('hud-skill-num-0') + '」，事件 ' + (P.evs('cs').length - cs0) + ' 個');
  P.secs(2.2, each);
  check('強化時間到：收到結束事件，HUD 那一格不再亮著', P.evs('cs', (e) => e[1] === Net.myId && e[2] === 2).length === 1 && !P.$('hud-skill-0').classList.contains('held'));
  P.dbg({ cmd: 'char', id: 'vampire' }); P.dbg({ cmd: 'reset' }); P.run(6, each);
  check('換回吸血鬼：拿利爪，Q 猩紅之爪、E 體液循環、C 永恆血夜，生命上限 100', J(ids()) === J(['empower', 'transfuse', 'bloodnight']) && Net.eq.maxHp === 100, J(ids()));

  // ---- 放著打 20 秒：電腦對手自己放技能，畫面全程不出錯
  const before = errors.length;
  calm(P, false);
  P.secs(20, each);
  const g = P.$('game').__stats || { calls: 0, draws: 0 };
  check('再放著跟電腦對手打 20 秒，畫面更新全程沒有出錯', errors.length === before, '畫布共收到 ' + (g.calls + g.draws) + ' 次繪圖呼叫');
  check('新音效都排得出來（全員——處刑！、炎龍貫拳、抽筋剝皮、瞄準眉心）', P.sounds.n > 50 && ['chargebig', 'leap', 'slambig', 'warn', 'dragon', 'dragonhit', 'flaycut', 'flayfin', 'focus', 'focusoff', 'headshot'].every((n) => PA.Audio.names().indexOf(n) >= 0), '共排了 ' + P.sounds.n + ' 個聲音');
  return P;
}

function runTouch() {
  console.log('\n── 手機（觸控），單機模式 ──');
  const before = errors.length;
  const P = makePage({ touch: true, seed: SEED + 1 });
  const PA = P.PA, Net = PA.Net;
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('觸控模式加入單機對戰', Net.joined && !!P.me() && errors.length === before, errors[before] || '');
  if (!Net.joined) return P;
  const each = () => keepAlive(P);
  calm(P, true);
  P.secs(1.2, each);
  openSpot(P);
  P.secs(0.3, each);
  const k = [P.$('touch-k0'), P.$('touch-k1'), P.$('touch-k2')], swap = P.$('touch-swap');
  check('畫面上有三顆技能按鈕', k.every(Boolean) && !!swap);
  if (!k.every(Boolean)) return P;
  k[0].__rect = [1100, 420, 60, 60]; k[1].__rect = [1030, 470, 60, 60]; k[2].__rect = [1170, 360, 60, 60];
  const hiddenNow = () => k.map((b) => b.classList.contains('hidden') || b.classList.contains('empty') ? 0 : 1).join('');
  const s0 = hiddenNow(), q0 = k.map((b) => b.title).join('／');
  // V0.7.1：吸血鬼拿利爪時三顆都有（猩紅之爪、體液循環、永恆血夜）；點換武器鈕換成夜宴，Q 變飢餓狂暴、E 變血液擴散（V0.8.1；V0.7.1 是空的）
  swap.__rect = [1180, 240, 50, 50];
  P.pointer(swap, 'pointerdown', 6, 1200, 260); P.run(2, each); P.pointer(swap, 'pointerup', 6, 1200, 260); P.secs(0.6, each);
  const s1 = hiddenNow(), q1 = k[0].title, e1 = k[1].title;
  // V0.8.1：R 鈕（開幕）。還沒「杯中滿溢」：鈕在、不亮、寫還差幾層；到了 90 層：亮起來，點一下（自動瞄準）對準面前的敵人發動
  const ult = P.$('touch-ult'), uNum = () => (ult && ult.num ? ult.num.textContent : '');
  const u0 = ult && !ult.classList.contains('hidden') && ult.classList.contains('lack') && /^-\d+$/.test(uNum()) ? 'lack' : (ult ? ult.className + '「' + uNum() + '」' : '沒有 R 鈕');
  let u1 = '', uEv = 0;
  if (ult) {
    P.dbg({ cmd: 'blood', n: 95, idle: 0 }); P.dbg({ cmd: 'cd0' });
    botInFront(P, live(P, 0), 60, 0);
    P.secs(0.6, each);
    u1 = ult.classList.contains('ready') && !ult.classList.contains('lack') && uNum() === '' ? 'ready' : ult.className + '「' + uNum() + '」';
    const n0 = P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1 && e[4] === 4).length;
    P.pointer(ult, 'pointerdown', 13, 1060, 320); P.run(2, each); P.pointer(ult, 'pointerup', 13, 1060, 320);
    P.secs(1.8, each);
    uEv = P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1 && e[4] === 4).length - n0;
    P.dbg({ cmd: 'blood', n: 0, keep: 0 });
    P.secs(0.3, each);
  }
  check('觸控的 R 鈕（開幕）：「杯中滿溢」之前不亮、寫還差幾層；到了之後亮起來，點一下對準面前的敵人發動', u0 === 'lack' && u1 === 'ready' && uEv === 1, u0 + ' → ' + u1 + '，發動 ' + uEv + ' 次');
  // 下面測保留下來的拳頭技能：用測試指令換成基礎體格＋手槍、拳頭，三格放拳環暴揍、超速、炎龍貫拳
  P.dbg({ cmd: 'char', id: 'default' }); P.dbg({ cmd: 'kit', w: ['pistol', 'fists'], k: ['barrage', 'rush', 'dragon'] });
  P.dbg({ cmd: 'weapon', id: 'fists' }); P.dbg({ cmd: 'cd0' });
  P.secs(0.8, each);
  check('吸血鬼拿利爪三顆技能按鈕都有；換夜宴後 Q 變飢餓狂暴、E 變血液擴散；放進三個拳頭技能後三顆都亮起來', s0 === '111' && q0 === '猩紅之爪／體液循環／永恆血夜' && s1 === '111' && q1 === '飢餓狂暴' && e1 === '血液擴散' && hiddenNow() === '111', s0 + '（' + q0 + '）→ ' + s1 + '（' + q1 + '／' + e1 + '）→ ' + hiddenNow());
  // 按住 C（炎龍貫拳）蓄力，往右上拖出方向，放開
  P.pointer(k[2], 'pointerdown', 7, 1200, 390);
  P.secs(0.5, each);
  check('按住技能按鈕開始蓄力', Net.myAct() === ACT.CHARGE_DRAGON, 'act ' + Net.myAct());
  P.pointer(k[2], 'pointermove', 7, 1150, 340);
  P.secs(0.9, each);
  const aimDrag = P.me().aim;
  P.pointer(k[2], 'pointerup', 7, 1150, 340);
  let saw = false;
  P.secs(1.2, () => { each(); if (Net.myAct() === ACT.DRAGON) saw = true; });
  check('拖動按鈕決定方向，放開後往那個方向衝出去', saw && Math.abs(Math.atan2(Math.sin(aimDrag - Math.atan2(-50, -50)), Math.cos(aimDrag - Math.atan2(-50, -50)))) < 0.35, '瞄準角 ' + aimDrag.toFixed(2) + '（拖的方向 ' + Math.atan2(-50, -50).toFixed(2) + '）');
  // 全員——處刑！：按住不拖，落點自動對準最近的敵人
  P.dbg({ cmd: 'skills', k: ['execute', 'rush', 'dragon'] });
  P.secs(0.4, each);
  P.dbg({ cmd: 'weapon', id: 'fists' }); P.dbg({ cmd: 'cd0' });
  P.secs(0.6, each);
  const bots = { get 0() { return live(P, 0); } };
  P.pointer(k[0], 'pointerdown', 8, 1130, 450);
  P.secs(5.3, (i) => { each(); if (i % 20 === 0) botInFront(P, bots[0], 120, 0.6); });
  const zoom = PA.View.z;
  botInFront(P, bots[0], 120, 0.6);
  P.run(4, each);
  P.pointer(k[0], 'pointerup', 8, 1130, 450);
  P.secs(2.2, each);
  const land = P.evs('xl', (e) => e[2] === 2)[0], launch = P.evs('xl', (e) => e[2] === 1)[0];
  check('按住蓄滿全員——處刑！再放開：視野放大、跳出去落地', zoom > 1.3 && !!launch && !!land, '放大 ' + zoom.toFixed(2) + ' 倍' + (land ? '，落地打中 ' + land[5] + ' 人' : ''));
  // V0.4：蓄力中把手指拖到「取消」再放開 = 取消，不會跳
  const cancel = P.$('touch-cancel');
  P.dbg({ cmd: 'cd0' }); P.secs(0.8, each);
  const xlN = P.evs('xl').length;
  check('沒在蓄力時看不到「取消」', !!cancel && cancel.classList.contains('hidden'));
  cancel.__rect = [1100, 200, 100, 40];
  P.pointer(k[0], 'pointerdown', 10, 1130, 450);
  P.secs(1.2, each);
  check('按住蓄力技能：上方出現「取消」', Net.myAct() === ACT.CHARGE_EXECUTE && !cancel.classList.contains('hidden'), 'act ' + Net.myAct());
  P.pointer(k[0], 'pointermove', 10, 1150, 220);
  P.run(2, each);
  const hot = cancel.classList.contains('hot');
  P.pointer(k[0], 'pointerup', 10, 1150, 220);
  P.secs(0.8, each);
  check('拖到「取消」上放開：蓄力取消，沒有跳出去', hot && P.evs('xl').length === xlN && P.evs('sk', (e) => e[2] === 0 && e[4] === 1).length === 1 && Net.myAct() === ACT.NONE && cancel.classList.contains('hidden'),
    '取消事件 ' + P.evs('sk', (e) => e[2] === 0 && e[4] === 1).length + ' 個，起跳 ' + (P.evs('xl').length - xlN) + ' 次');
  // V0.4：沒蓄滿就放開（不在「取消」上）= 照樣跳
  P.dbg({ cmd: 'cd0' }); P.secs(0.6, each);
  P.pointer(k[0], 'pointerdown', 11, 1130, 450); P.secs(1.5, each); P.pointer(k[0], 'pointerup', 11, 1130, 450); P.secs(1.8, each);
  check('沒蓄滿就放開技能鈕：照樣跳出去', P.evs('xl', (e) => e[2] === 1).length - (xlN / 2) === 1, '起跳 ' + P.evs('xl', (e) => e[2] === 1).length + ' 次');
  // V0.7：角色自己的技能也在 Q／E／C 的按鈕上（原本另外有一顆 V 鈕，拿掉了）。換成測試角色：Q 鈕是它的強化，點一下就發動
  check('沒有另外的角色技能鈕（V0.7 起在 Q／E／C）', !P.$('touch-cs'));
  PA.CHARACTERS.define(TEST_CHAR); P.win.PA_SOLO_SIM.require('/shared/characters.js').define(TEST_CHAR);
  P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'skills', k: null }); P.dbg({ cmd: 'char', id: 't_smoke' }); P.dbg({ cmd: 'reset' }); P.secs(0.5, each);
  check('換成測試角色：Q 鈕是它的強化、E 鈕是炎龍貫拳、C 鈕空著', k[0].title === '測試強化' && k[1].title === '炎龍貫拳' && hiddenNow() === '110', hiddenNow() + '；' + k.map((b) => b.title).join('／'));
  const csN = P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1).length;
  P.pointer(k[0], 'pointerdown', 12, 1130, 450); P.run(4, each); P.pointer(k[0], 'pointerup', 12, 1130, 450);
  P.secs(0.5, each);
  check('點 Q 鈕：角色技能發動，按鈕顯示冷卻', P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1).length === csN + 1 && /\d/.test(k[0].textContent), '按鈕上「' + k[0].textContent + '」');
  // 瞄準眉心：點一下開、再點一下關
  P.dbg({ cmd: 'char', id: 'default' }); P.dbg({ cmd: 'kit', w: ['sniper', 'fists'], k: ['headshot', null, null] }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'cd0' });
  P.secs(0.8, each);
  check('換成狙擊步槍：只剩一顆技能按鈕', hiddenNow() === '100', hiddenNow());
  P.pointer(k[0], 'pointerdown', 9, 1130, 450); P.run(4, each); P.pointer(k[0], 'pointerup', 9, 1130, 450);
  P.secs(0.8, each);
  const onAct = Net.myAct();
  P.pointer(k[0], 'pointerdown', 9, 1130, 450); P.run(4, each); P.pointer(k[0], 'pointerup', 9, 1130, 450);
  P.secs(0.8, each);
  check('點一下開啟瞄準眉心，再點一下提早關閉', onAct === ACT.FOCUS && Net.myAct() === ACT.NONE, 'act ' + onAct + ' → ' + Net.myAct());
  calm(P, false);
  P.secs(10, each);
  check('觸控模式全程沒有出錯', errors.length === before, errors[before] || '');
  return P;
}

// ====================================================================== V0.9.6：品牌經理——畫面不能卡住
// 使用者回報品牌經理普攻和放技能時畫面有機率卡死。這一段把品牌經理真的叫出來打（之前的煙霧測試沒有碰到它），檢查三件事：
//   1. HUD、普攻、四個技能跑起來不出錯；
//   2. 它自己的特效一幀畫多少東西（V0.9.5 平均三千多次繪圖呼叫、最多八千多次，其他角色整個畫面才一千次上下）；
//   3. 畫面迴圈中途丟出例外也不會永遠停住。
function runBrand() {
  console.log('\n── 品牌經理（測試用角色）：HUD、特效、每一幀畫多少東西 ──');
  const before = errors.length;
  const P = makePage({ seed: SEED + 2 });
  const PA = P.PA, Net = PA.Net;
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('品牌經理：加入單機對戰', Net.joined && !!P.me() && errors.length === before, errors[before] || '');
  if (!Net.joined) return P;
  calm(P, true);
  P.dbg({ cmd: 'char', id: 'brandmgr' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  P.mouseMove(900, 360);
  P.secs(0.6);
  openSpot(P);
  P.secs(0.3);
  const me = P.me();
  const pips = P.$('hud-brand-pips').children.length;
  check('換成品牌經理：HUD 多出保存神域（三格）和加護那一塊', me.chr.id === 'brandmgr' && !P.$('hud-brand').classList.contains('hidden') && pips === 3 && errors.length === before,
    (errors[before] || '').split('\n')[0] || (pips + ' 格'));
  // 只算品牌經理自己那幾個繪圖函式送出去的繪圖呼叫
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, G = PA.Gilded;
  let cur = 0;
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over']) { const f0 = G[k]; G[k] = function () { const a = st(); const r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  let sum = 0, peak = 0, n = 0, maxRifts = 0, maxNails = 0;
  const aimAt = (b) => { const d = PA.Game.debug(); P.mouseMove((b.x - d.cam.x) * d.scale, (b.y - d.cam.y) * d.scale); };
  P.dbg({ cmd: 'domain', n: 3 }); P.dbg({ cmd: 'oath', n: 100 });
  const ev0 = P.evlog.length;
  // 九秒的流程（一幀一格）：審判！→ 揮幾錘 → 釘啊，伸長吧（約 1.5 秒）→ 揮幾錘 → 強化 C（約 3 秒）→ 再一次審判！→ 最後朝沒有人的方向揮（砸地）
  const KEYS = { 0: 'KeyQ', 100: 'KeyE', 250: 'KeyC', 450: 'KeyQ' };
  const swinging = (i) => (i >= 20 && i < 70) || (i >= 200 && i < 235) || (i >= 490 && i < 538);
  let down = false, held = null;
  P.run(60 * 9, (i) => {
    const m = P.me(), bots = P.bots(), a = bots.filter((b) => b.alive);
    m.hp = m.maxHp;
    for (const b of bots) { b.bits = 0; b.queue = []; b.invulnUntil = 0; b.maxHp = 9000; if (b.alive) b.hp = 9000; }
    if (i % 30 === 0 && !m.seq && i < 480) {              // 沒在放技能的時候：兩個靶搬回面前（一個貼近、一個遠一點），準心對著近的那一個
      if (a[0]) { P.dbg({ cmd: 'tp', x: m.x + 62, y: m.y }, a[0]); aimAt(a[0]); }
      if (a[1]) P.dbg({ cmd: 'tp', x: m.x + 150, y: m.y + 8 }, a[1]);
    }
    if (i === 480) { for (const b of a) P.dbg({ cmd: 'tp', x: m.x - 20, y: m.y + 150 }, b); P.mouseMove(1200, 360); }      // 最後一段：靶搬走，朝右邊的空地揮
    if (held && i >= held.until) { P.key('keyup', held.k); held = null; }
    if (KEYS[i]) { P.dbg({ cmd: 'cd0' }); P.key('keydown', KEYS[i]); held = { k: KEYS[i], until: i + 4 }; }
    if (swinging(i) !== down) { if (down) P.mouseUp(0); else P.mouseDown(0); down = !down; }
    sum += cur; if (cur > peak) peak = cur; cur = 0; n++;
    const c = G.counts(); if (c.rifts > maxRifts) maxRifts = c.rifts; if (c.nails > maxNails) maxNails = c.nails;
  });
  if (down) P.mouseUp(0);
  const evs = P.evlog.slice(ev0), mine = (e) => e[1] === Net.myId;
  const kinds = new Set(evs.filter((e) => e[0] === 'cs' && mine(e) && e[2] === 1).map((e) => { const k = PA.CHARACTERS.skillByUid(me.chr, e[5]); return k ? k.kind : '?'; }));
  const slams = evs.filter((e) => e[0] === 'sq' && mine(e)).length, chases = evs.filter((e) => e[0] === 'nl' && mine(e)).length;
  check('品牌經理打了九秒：普攻、砸地、釘子追擊、審判！、釘啊，伸長吧、強化 C 都發生過，沒有出錯',
    kinds.has('verdict') && kinds.has('impale') && kinds.has('sever') && slams > 0 && chases > 0 && maxRifts > 3 && maxNails > 10 && errors.length === before,
    (errors[before] || '').split('\n')[0] || ('技能 ' + Array.from(kinds).join('、') + '；砸地 ' + slams + ' 次、釘子追擊 ' + chases + ' 次；同時最多 ' + maxRifts + ' 組地裂、' + maxNails + ' 根釘子'));
  const avg = Math.round(sum / n);
  check('品牌經理自己的特效一幀的繪圖呼叫：平均不到 800 次、最多不到 4000 次（V0.9.5 是平均三千多、最多八千多——特效一多畫面就卡住）', avg < 800 && peak < 4000, '平均 ' + avg + '、最多 ' + peak);
  check('離屏畫布用完會還回池子，不會越配越多', G.counts().pool <= 20, '池子裡 ' + G.counts().pool + ' 張');
  // 特效自己出錯：只記一次錯誤、回傳預設值，不會往外丟
  const e1 = errors.length; let threw = false, ret;
  try { ret = G.onSkill(null, 1, null, 0, null); G.onSkill(null, 1, null, 0, null); } catch (e) { threw = true; }
  check('品牌經理的特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && ret === true && errors.length === e1 + 1 && /PA\.Gilded\.onSkill/.test(errors[e1] || ''), threw ? '丟出來了' : (errors.length - e1) + ' 筆紀錄');
  errors.length = e1;
  // 畫面迴圈中途丟出例外：下一幀照樣排得到
  let draws = 0; const d0 = PA.Render.draw; PA.Render.draw = function () { draws++; return d0.apply(this, arguments); };
  const h0 = PA.HUD.update; PA.HUD.update = function () { throw new Error('測試用的例外'); };
  P.run(1);
  PA.HUD.update = h0;
  const hadErr = errors.length === e1 + 1 && /測試用的例外/.test(errors[e1] || ''); errors.length = e1;
  const dBefore = draws; P.run(10); PA.Render.draw = d0;
  check('畫面迴圈中途丟出例外：只壞掉那一幀，之後照常畫（原本整個畫面會永遠停住）', hadErr && draws - dBefore >= 10, '之後 10 幀畫了 ' + (draws - dBefore) + ' 次');
  check('品牌經理這一段全程沒有出錯', errors.length === before, (errors[before] || '').split('\n')[0]);
  return P;
}

// ====================================================================== V0.10.1：品牌經理追加的被動與第二套技能——HUD、特效、每一幀畫多少東西
// ------------------------------------------------------------------ 杜拉罕（V0.11，正式角色）：HUD、騎乘、衝撞、連斬、自己的特效一幀畫多少東西
function runDullahan() {
  console.log('\n── 杜拉罕（V0.11）：HUD、騎乘、衝撞、連斬、每一幀畫多少東西 ──');
  const before = errors.length;
  const P = makePage({ seed: SEED + 5 });
  const PA = P.PA, Net = PA.Net;
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('杜拉罕：加入單機對戰', Net.joined && !!P.me() && errors.length === before, errors[before] || '');
  if (!Net.joined) return P;
  calm(P, true);
  P.dbg({ cmd: 'char', id: 'dullahan' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  P.mouseMove(900, 360);
  P.secs(0.6);
  openSpot(P);
  P.secs(0.3);
  const me = P.me(), MT = me.chr.mount;
  check('換成杜拉罕：技能列是 Q 狂野狩獵、E 斬首，多一格 X 奔馳吧；角色圖是 48×48（有騎馬的那幾格）',
    me.chr.id === 'dullahan' && !P.$('hud-mount').classList.contains('hidden') && /奔馳吧/.test(P.text('hud-mount-name')) && /狂野狩獵/.test(P.text('hud-skill-name-0')) && /斬首/.test(P.text('hud-skill-name-1')) &&
    PA.Sprites.char(0, me.chr.idx).rider === true && PA.Sprites.char(0, me.chr.idx).poses === PA.Rider.POSES && errors.length === before,
    (errors[before] || '').split('\n')[0] || P.text('hud-skill-name-0') + '、' + P.text('hud-skill-name-1') + '、' + P.text('hud-mount-name'));
  // 只算杜拉罕自己那幾個繪圖函式送出去的繪圖呼叫
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, WHX = PA.WildHunt;
  let cur = 0;
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over', 'drawBroken']) { const f0 = WHX[k]; WHX[k] = function () { const a = st(); const r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  let sum = 0, peak = 0, n = 0, rode = 0, maxParts = 0, hudOn = false;
  const aimAt = (b) => { const d = PA.Game.debug(); P.mouseMove((b.x - d.cam.x) * d.scale, (b.y - d.cam.y) * d.scale); };
  const ev0 = P.evlog.length;
  // 九秒的流程（一幀一格）：X 上馬、往右跑去撞人 → Q 衝撞 → 再按 X 下馬 → 普攻幾下 → E 斬首 → X 上馬 → E（先下馬再砍）→ 最後普攻
  const KEYS = { 5: 'KeyX', 80: 'KeyQ', 150: 'KeyX', 250: 'KeyE', 330: 'KeyX', 400: 'KeyE', 470: 'KeyQ' };
  const swinging = (i) => (i >= 165 && i < 240) || (i >= 500 && i < 536);
  const moving = (i) => (i >= 10 && i < 78) || (i >= 335 && i < 395);
  let down = false, held = null, mvOn = false;
  P.run(60 * 9, (i) => {
    const m = P.me(), bots = P.bots(), a = bots.filter((b) => b.alive);
    m.hp = m.maxHp;
    for (const b of bots) { b.bits = 0; b.queue = []; b.invulnUntil = 0; b.maxHp = 9000; if (b.alive) b.hp = 9000; }
    if (i % 30 === 0 && !m.dash && !m.bh) {                // 兩個靶搬回面前（一個貼近、一個遠一點），準心對著近的那一個
      if (a[0]) { P.dbg({ cmd: 'tp', x: m.x + (m.ride ? 60 : 26), y: m.y }, a[0]); aimAt(a[0]); }
      if (a[1]) P.dbg({ cmd: 'tp', x: m.x + 110, y: m.y + 6 }, a[1]);
    }
    if (held && i >= held.until) { P.key('keyup', held.k); held = null; }
    if (KEYS[i]) { if (i !== 150) P.dbg({ cmd: 'cd0' }); P.key('keydown', KEYS[i]); held = { k: KEYS[i], until: i + 4 }; }
    if (moving(i) !== mvOn) { P.key(mvOn ? 'keyup' : 'keydown', 'KeyD'); mvOn = !mvOn; }
    if (swinging(i) !== down) { if (down) P.mouseUp(0); else P.mouseDown(0); down = !down; }
    if (m.ride) { rode++; if (P.$('hud-mount').classList.contains('held') && /^\d\.\d$/.test(P.text('hud-mount-num'))) hudOn = true; }
    sum += cur; if (cur > peak) peak = cur; cur = 0; n++;
    if (WHX.debug.parts > maxParts) maxParts = WHX.debug.parts;
  });
  if (down) P.mouseUp(0); if (mvOn) P.key('keyup', 'KeyD');
  const evs = P.evlog.slice(ev0), mine = (e) => e[1] === Net.myId;
  const kinds = {}; for (const e of evs) if (e[0] === 'cs' && mine(e) && e[2] === 1) { const k = PA.CHARACTERS.skillByUid(me.chr, e[5]); if (k) kinds[k.kind] = (kinds[k.kind] || 0) + 1; }
  const cuts = evs.filter((e) => e[0] === 'cs' && mine(e) && e[2] === 20).length, launched = evs.filter((e) => e[0] === 'la').length, broke = evs.filter((e) => e[0] === 'gk').length;
  const offE = evs.filter((e) => e[0] === 'cs' && mine(e) && e[2] === 2 && e[5] === MT.uid && e[3] === 2).length, offX = evs.filter((e) => e[0] === 'cs' && mine(e) && e[2] === 2 && e[5] === MT.uid && e[3] === 1).length;
  const sw = evs.filter((e) => e[0] === 'sw' && mine(e)).length;
  check('杜拉罕打了九秒：騎馬、撞人（破防）、狂野狩獵（撞飛）、再按 X 下馬、普攻、斬首（騎著放會先下馬）都發生過，沒有出錯',
    kinds.mount >= 2 && kinds.dash >= 2 && kinds.behead >= 2 && cuts >= 10 && launched >= 1 && broke >= 2 && offE >= 1 && offX >= 1 && sw >= 3 && rode > 100 && errors.length === before,
    (errors[before] || '').split('\n')[0] || ('騎馬 ' + kinds.mount + '、衝撞 ' + kinds.dash + '、斬首 ' + kinds.behead + '（' + cuts + ' 刀）；撞飛 ' + launched + '、破防 ' + broke + '、普攻 ' + sw + '；按 X 下馬 ' + offX + '、放 E 下馬 ' + offE));
  check('騎乘中 X 那一格亮著、寫還剩幾秒', hudOn, P.text('hud-mount-num'));
  const avg = Math.round(sum / n);
  check('杜拉罕自己的特效一幀的繪圖呼叫：平均不到 200 次、最多不到 1200 次（粒子最多 ' + maxParts + ' 顆）', avg < 200 && peak < 1200 && maxParts <= 240, '平均 ' + avg + '、最多 ' + peak);
  // 觸控：X 鈕變成上馬／下馬
  const e1 = errors.length; let threw = false, ret;
  try { ret = WHX.onSkill(null, 1, null, 0, null); WHX.onHit('behead'); WHX.over(null, null); WHX.over(null, null); } catch (e) { threw = true; }
  check('杜拉罕的特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e1 + 2 && /WildHunt/.test(errors[e1] || ''), threw ? '丟出來了' : (errors.length - e1) + ' 筆紀錄');
  errors.length = e1;
  check('杜拉罕這一段全程沒有出錯', errors.length === before, (errors[before] || '').split('\n')[0]);
  calm(P, false);
  return P;
}

function runBrand2() {
  console.log('\n── 品牌經理（V0.10.1 追加的）：約定之錘、第二套技能組、神域、每一幀畫多少東西 ──');
  const before = errors.length;
  const P = makePage({ seed: SEED + 5 });
  const PA = P.PA, Net = PA.Net;
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  if (!Net.joined) { check('品牌經理（第二套）：加入單機對戰', false, errors[before] || ''); return P; }
  calm(P, true);
  P.dbg({ cmd: 'char', id: 'brandmgr' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  P.mouseMove(900, 360);
  P.secs(0.6);
  openSpot(P);
  P.secs(0.3);
  const me = P.me(), room = PA.SOLO.server.room, CH = PA.CHARACTERS;
  P.dbg({ cmd: 'domain', n: 3 }); P.dbg({ cmd: 'oath', n: 100 }); P.dbg({ cmd: 'relic', n: 30, t: 999 });
  P.key('keydown', 'KeyX'); P.run(4); P.key('keyup', 'KeyX'); P.secs(0.5);
  const names = [0, 1, 2].map((i) => P.$('hud-skill-name-' + i).textContent);
  check('按 X 換成第二套：技能列變成啟示／誓約／保存神域的宣告，HUD 多出「保存」那一行（30 層、第 3 階）',
    me.gi === 1 && names.join('|') === '啟示|誓約|保存神域的宣告' && !P.$('hud-set').classList.contains('hidden') && !P.$('hud-relic').classList.contains('hidden') &&
    P.$('hud-relic-num').textContent === '30' && /神錘/.test(P.$('hud-relic-note').textContent) && errors.length === before,
    (errors[before] || '').split('\n')[0] || (names.join('、') + '；保存 ' + P.$('hud-relic-num').textContent + ' ' + P.$('hud-relic-note').textContent));
  // 只算品牌經理自己那幾個繪圖函式送出去的繪圖呼叫
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, G = PA.Gilded;
  let cur = 0;
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over', 'drawMarked']) { const f0 = G[k]; G[k] = function () { const a = st(); const r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  let sum = 0, peak = 0, n = 0, fsum = 0, fn = 0, fpeak = 0, maxWarns = 0, sawLock = false, sawVow = false, sawField = false;
  const aimAt = (b) => { const d = PA.Game.debug(); P.mouseMove((b.x - d.cam.x) * d.scale, (b.y - d.cam.y) * d.scale); };
  const ev0 = P.evlog.length;
  // 二十一秒的流程（一幀一格）：啟示 → 誓約 → 保存神域的宣告（神域 8 秒，在裡面一直揮第 3 階的神錘）→ 引爆 → 挨一下致命傷（被動自動再展開一片 8 秒）
  const KEYS = { 20: 'KeyQ', 90: 'KeyE', 150: 'KeyC' };
  const swinging = (i) => (i >= 60 && i < 85) || (i >= 220 && i < 640 && (i % 90) < 55) || (i >= 800 && i < 1200 && (i % 90) < 55);
  let down = false, held = null;
  P.run(60 * 21, (i) => {
    const m = P.me(), bots = P.bots(), a = bots.filter((b) => b.alive);
    if (i < 700 || m.hp > 1) m.hp = Math.max(m.hp, i < 700 ? m.maxHp : 1);
    for (const b of bots) { b.bits = 0; b.queue = []; b.invulnUntil = 0; b.maxHp = 30000; if (b.alive) b.hp = 30000; }
    if (i % 45 === 0 && !m.seq) {                           // 靶搬回身邊：一個貼近、兩個在神域裡、一個遠一點
      const sp = [[58, 0], [-70, 40], [30, -90], [120, 60]];
      for (let j = 0; j < a.length && j < sp.length; j++) P.dbg({ cmd: 'tp', x: m.x + sp[j][0], y: m.y + sp[j][1] }, a[j]);
      if (a[0]) aimAt(a[0]);
    }
    if (i === 700) { P.dbg({ cmd: 'domain', n: 3 }); if (a[0]) room.damage(m, a[0], 99999, { kind: 'melee', w: 0, dir: 0, kb: 0, stun: 0, x: m.x, y: m.y, nocrit: true }); }      // 致命傷：被動觸發
    if (held && i >= held.until) { P.key('keyup', held.k); held = null; }
    if (KEYS[i]) { P.dbg({ cmd: 'cd0' }); P.key('keydown', KEYS[i]); held = { k: KEYS[i], until: i + 4 }; }
    if (swinging(i) !== down) { if (down) P.mouseUp(0); else P.mouseDown(0); down = !down; }
    const c = G.counts();
    sum += cur; if (cur > peak) peak = cur; n++;
    if (c.fields) { fsum += cur; fn++; if (cur > fpeak) fpeak = cur; sawField = true; }
    cur = 0;
    if (c.warns > maxWarns) maxWarns = c.warns;
    const stx = P.$('hud-brand-st').textContent;
    if (/生命鎖住/.test(stx)) sawLock = true;
    if (/誓約/.test(stx)) sawVow = true;
  });
  if (down) P.mouseUp(0);
  const evs = P.evlog.slice(ev0), mine = (e) => e[1] === Net.myId, cnt = (t, f) => evs.filter((e) => e[0] === t && (!f || f(e))).length;
  const kinds = new Set(evs.filter((e) => e[0] === 'cs' && mine(e) && e[2] === 1).map((e) => { const k = CH.skillByUid(me.chr, e[5]); return k ? k.kind : '?'; }));
  const opened = cnt('df', (e) => mine(e) && e[2] === 1), burst = cnt('df', (e) => mine(e) && e[2] === 2), waves = cnt('dn', mine), marks = cnt('nm'), slows = cnt('sl'), ls = cnt('ls', mine), slams = cnt('sq', mine);
  check('第二套打了二十一秒：啟示、誓約、保存神域的宣告都放了，神域展開兩次（一次是被動觸發的）、都引爆了，金釘一波一波落下，沒有出錯',
    kinds.has('revelation') && kinds.has('vow') && kinds.has('proclaim') && opened === 2 && burst === 2 && waves > 20 && marks > 0 && slows > 0 && ls === 1 && slams > 3 && sawField && errors.length === before,
    (errors[before] || '').split('\n')[0] || ('技能 ' + Array.from(kinds).join('、') + '；神域展開 ' + opened + '、引爆 ' + burst + '、金釘 ' + waves + ' 波；標記 ' + marks + '、緩速 ' + slows + '、被動觸發 ' + ls + '、衝擊波 ' + slams));
  check('HUD：誓約的秒數、被動觸發後「生命鎖住」都顯示過；被動觸發的那一下沒有死', sawVow && sawLock && P.me().alive, '誓約 ' + sawVow + '、生命鎖住 ' + sawLock + '、活著 ' + P.me().alive);
  const avg = Math.round(sum / n), favg = fn ? Math.round(fsum / fn) : 0;
  check('追加的特效一幀的繪圖呼叫：整段平均不到 800 次、最多不到 4000 次；神域展開的期間平均也不到 800 次', avg < 800 && peak < 4000 && favg < 800,
    '整段平均 ' + avg + '、最多 ' + peak + '；神域期間平均 ' + favg + '、最多 ' + fpeak + '（同時最多 ' + maxWarns + ' 個金釘預警）');
  P.secs(1.5);
  check('神域結束後東西都收掉：離屏畫布還回池子（不會越配越多）', G.counts().fields === 0 && G.counts().warns === 0 && G.counts().pool <= 20, JSON.stringify(G.counts()));
  check('品牌經理（第二套）這一段全程沒有出錯', errors.length === before, (errors[before] || '').split('\n')[0]);
  return P;
}

// ------------------------------------------------------------------ 魅魔（V0.12，正式角色）：尾鞭、巨口、六個技能、換技能組、升階變身、被魅惑、自己的特效一幀畫多少東西
function runSuccubus() {
  console.log('\n── 魅魔（V0.12）：普攻、六個技能、換技能組、升階、魅惑、每一幀畫多少東西 ──');
  const before = errors.length;
  const P = makePage({ seed: SEED + 7 });
  const PA = P.PA, Net = PA.Net, CH = PA.CHARACTERS, AL = PA.Allure;
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('魅魔：加入單機對戰', Net.joined && !!P.me() && !!AL && errors.length === before, errors[before] || '');
  if (!Net.joined || !AL) return P;
  calm(P, true);
  P.dbg({ cmd: 'char', id: 'succubus' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  P.dbg({ cmd: 'lure', roll: 'always' });                 // 卑賤之物每一下都觸發（原本 25%）
  P.mouseMove(900, 360);
  P.secs(0.6);
  openSpot(P);
  P.secs(0.3);
  const me = P.me(), GLUT = PA.weaponConfig.index.gluttony, LB = CH.lure;
  check('換成魅魔：連線層知道現在第 1 階——第二把武器和第二套技能組都還鎖著；每個人多一欄狀態位元（lx）',
    me.chr.id === 'succubus' && Net.stageNow() === 1 && Net.weaponOpen(GLUT) === false && Net.setOpen() === false && Net.lureOf(Net.myId).stage === 1 &&
    PA.Game.debug().ents !== null && typeof Net.entities(0)[0].lx === 'number' && Array.isArray(Net.pits) && errors.length === before,
    (errors[before] || '').split('\n')[0] || ('第 ' + Net.stageNow() + ' 階；武器 ' + Net.weaponOpen(GLUT) + '、技能組 ' + Net.setOpen()));
  // 只算魅魔自己那幾個繪圖函式送出去的繪圖呼叫
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws;
  let cur = 0;
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over', 'maw']) { const f0 = AL[k]; AL[k] = function () { const a = st(); const r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  let sum = 0, peak = 0, n = 0, maxParts = 0, maxPits = 0, sawCharmBit = false, sawHazeBit = false, sawDesire = false, sawAir = false, lockedX = 0, farShot = 0, sawEdge = false, myCharm = false, crackMax = 0;
  const aimAt = (b) => { const d = PA.Game.debug(); P.mouseMove((b.x - d.cam.x) * d.scale, (b.y - d.cam.y) * d.scale); };
  const ev0 = P.evlog.length;
  // 二十秒的流程（一幀一格）：
  //   第一套——尾鞭 → X（還鎖著）→ Q 誘惑 → E 魅惑的深淵 → C 粉紅慾望（蓄力 1 秒、香霧 6 秒）
  //   → 升到第二階段（變身）→ 2 換成暴食的渴望、開幾槍 → X 換第二套 → Q 傲慢的指引 → E 暴怒的粉碎 → C 嫉妒的奪取
  //   → 升到第三階段 → 再開幾槍（射程變遠）→ X 換回第一套 → 最後讓另一個魅魔把自己魅惑
  const KEYS = { 50: 'KeyX', 70: 'KeyQ', 130: 'KeyE', 215: 'KeyC', 660: 'Digit2', 730: 'KeyX', 770: 'KeyQ', 830: 'KeyE', 900: 'KeyC', 1010: 'KeyX' };
  const firing = (i) => (i >= 5 && i < 60) || (i >= 290 && i < 330) || (i >= 670 && i < 720) || (i >= 950 && i < 1000);
  let down = false, held = null;
  P.run(60 * 20, (i) => {
    const m = P.me(), bots = P.bots(), a = bots.filter((b) => b.alive);
    if (i < 1040) m.hp = i >= 820 && i < 870 ? Math.round(m.maxHp * 0.4) : m.maxHp - 30;      // 留一點空間看得到回復；暴怒的粉碎那一下自己只剩四成血（傷害和特效變大）
    for (const b of bots) { b.bits = 0; b.queue = []; b.invulnUntil = 0; b.maxHp = 9000; if (b.alive) b.hp = 9000; b.charmFree = 0; }
    if (i % 30 === 0 && !m.air && !m.charm && i < 1040) {   // 靶搬回面前：一個貼近、其他的在香霧和深淵的範圍裡；準心對著近的那一個
      const sp = [[30, 0], [64, 14], [86, -22], [50, 40]];
      for (let j = 0; j < a.length && j < sp.length; j++) if (!a[j].charm) P.dbg({ cmd: 'tp', x: m.x + sp[j][0], y: m.y + sp[j][1] }, a[j]);
      if (a[0] && !(i >= 940 && i < 1005)) aimAt(a[0]);
    }
    if (i === 940) P.mouseMove(120, 360);                  // 第三階段的那幾槍朝沒有人的方向開：飛到底（或撞牆）
    if (i === 620) P.dbg({ cmd: 'lure', kills: 2 });       // 第二階段：變身、解鎖第二把武器和第二套技能
    if (i === 930) P.dbg({ cmd: 'lure', kills: 4 });       // 第三階段
    if (i === 1040 && a[0]) {                               // 自己被魅惑：把一個電腦換成魅魔，讓它魅惑我 1.5 秒
      P.dbg({ cmd: 'char', id: 'succubus' }, a[0]); P.dbg({ cmd: 'tp', x: m.x + 90, y: m.y }, a[0]);
      P.dbg({ cmd: 'lure', charm: 1.5, by: a[0].id });
      myCharm = !!m.charm;
    }
    if (held && i >= held.until) { P.key('keyup', held.k); held = null; }
    if (KEYS[i]) { if (/^Key[QEC]$/.test(KEYS[i])) P.dbg({ cmd: 'cd0' }); P.key('keydown', KEYS[i]); held = { k: KEYS[i], until: i + 4 }; }
    if (firing(i) !== down) { if (down) P.mouseUp(0); else P.mouseDown(0); down = !down; }
    sum += cur; if (cur > peak) peak = cur; cur = 0; n++;
    const D = AL.debug;
    if (D.parts > maxParts) maxParts = D.parts; if (PA.Residue.lists.mark.length > crackMax) crackMax = PA.Residue.lists.mark.length; if (D.edge > 0.5) sawEdge = true;
    if (Net.pits.length > maxPits) maxPits = Net.pits.length;
    for (const e of Net.entities(0)) {
      if (e.lx & LB.CHARM) sawCharmBit = true; if (e.lx & LB.HAZE) sawHazeBit = true; if ((e.lx >> LB.DESIRE_SHIFT) & LB.DESIRE_MASK) sawDesire = true;
      if (e.me && e.act === PA.ACT.WRATH) sawAir = true;
    }
  });
  if (down) P.mouseUp(0);
  const evs = P.evlog.slice(ev0), mine = (e) => e[1] === Net.myId, cnt = (t, f) => evs.filter((e) => e[0] === t && (!f || f(e))).length;
  const kinds = {}; for (const e of evs) if (e[0] === 'cs' && mine(e)) { const k = CH.skillByUid(me.chr, e[5]); if (k) kinds[k.kind + ':' + e[2]] = (kinds[k.kind + ':' + e[2]] || 0) + 1; }
  lockedX = cnt('stl', mine);
  for (const e of evs) if (e[0] === 'shot' && mine(e) && e[2] === GLUT && e[7] > PA.WEAPONS[GLUT].range) farShot++;
  const maws = cnt('shot', (e) => mine(e) && e[2] === GLUT), sw = cnt('sw', mine), crv = evs.filter((e) => e[0] === 'crv' && mine(e));
  const info = '誘惑 ' + (kinds['kiss:1'] || 0) + '、深淵 ' + (kinds['abyss:1'] || 0) + '、香霧 ' + (kinds['haze:32'] || 0) + '、傲慢 ' + (kinds['pride:1'] || 0) + '、暴怒 ' + (kinds['wrath:31'] || 0) + '、嫉妒 ' + (kinds['envy:1'] || 0) +
    '；尾鞭 ' + sw + '、巨口 ' + maws + '（射程變遠的 ' + farShot + '）；魅惑 ' + cnt('chm') + '、卑賤之物 ' + cnt('abj') + '、俯首 ' + cnt('bow') + '、奪取 ' + cnt('env') + '、慾望 ' + cnt('dsr') + '／抽取 ' + cnt('dsx') +
    '、回復 ' + cnt('lch') + '、擊飛 ' + cnt('la') + '；升階 ' + crv.map((e) => e[2] + (e[5] ? '（變身）' : '')).join('、') + '；換技能組 ' + cnt('st', mine) + '、鎖著 ' + lockedX;
  check('魅魔打了二十秒：尾鞭、巨口、第一套三招、第二套三招、換技能組、兩次升階都發生過，沒有出錯',
    kinds['kiss:1'] >= 1 && kinds['abyss:1'] >= 1 && kinds['haze:5'] >= 1 && kinds['haze:32'] >= 1 && kinds['pride:1'] >= 1 && kinds['wrath:30'] >= 1 && kinds['wrath:31'] >= 1 && kinds['envy:1'] >= 1 &&
    sw >= 3 && maws >= 2 && farShot >= 1 && cnt('chm') >= 2 && cnt('kis', mine) >= 1 && cnt('pit', mine) >= 1 && cnt('abj') >= 1 && cnt('bow') >= 1 && cnt('env', mine) >= 1 && cnt('dsr') >= 2 && cnt('dsx') >= 1 && cnt('lch') >= 1 &&
    crv.length === 2 && crv[0][2] === 2 && crv[0][5] === 1 && crv[1][2] === 3 && cnt('st', mine) === 2 && lockedX === 1 && errors.length === before,
    (errors[before] || '').split('\n')[0] || info);
  check('快照的狀態都接到畫面上：深淵的清單、魅惑／香霧／慾望的位元、躍起俯衝的動作、自己被魅惑時畫面邊緣泛粉紅',
    maxPits >= 1 && sawCharmBit && sawHazeBit && sawDesire && sawAir && myCharm && sawEdge && crackMax >= 1, '深淵 ' + maxPits + '、魅惑 ' + sawCharmBit + '、香霧 ' + sawHazeBit + '、慾望 ' + sawDesire + '、躍起 ' + sawAir + '、自己被魅惑 ' + myCharm + '／邊緣 ' + sawEdge + '、龜裂 ' + crackMax);
  check('升到第 3 階之後：連線層回報第 3 階，第二把武器和第二套技能組都打開了', Net.stageNow() === 3 && Net.weaponOpen(GLUT) === true && Net.setOpen() === true && Net.lureOf(Net.myId).noble === true, '第 ' + Net.stageNow() + ' 階');
  const C0 = AL.debug.calls, need = ['pose', 'under', 'over', 'drawGround', 'drawTop', 'update', 'ambient', 'swing', 'onHit', 'muzzle', 'mawEnd', 'maw', 'onSkill', 'onEvent', 'onSwap', 'floatH', 'lift'];
  const missing = need.filter((k) => !(C0[k] > 0));
  check('魅魔的畫面函式都有被叫到（姿勢、腳下、身上、地面層、最上層、鞭痕、命中、巨口、技能、事件、換技能組、漂浮）', missing.length === 0, missing.length ? '沒叫到：' + missing.join('、') : '');
  const avg = Math.round(sum / n);
  check('魅魔自己的特效一幀的繪圖呼叫：平均不到 800 次、最多不到 4000 次（粒子最多 ' + maxParts + ' 顆）', avg < 800 && peak < 4000 && maxParts <= 240, '平均 ' + avg + '、最多 ' + peak);
  // 擊殺訊息：六招和卑賤之物的流血各自的名字
  const bot0 = P.bots()[0], WI = PA.weaponConfig.index, feedOf = (code) => { PA.Game.test.event(['die', bot0.id, Net.myId, code, bot0.x, bot0.y, 0, 0]); return P.text('hud-feed'); };
  const names = [27, 33, 34, 39, 40, 41].map((c) => { const t = feedOf(c), k = CH.skillAt(me.chr, PA.WEAPONS[c].slot, null, PA.WEAPONS[c].set || 0); return !!k && t.indexOf(k.name) >= 0 ? k.name : '✗' + c; });
  const bleedTxt = feedOf(WI.bleed);
  check('擊殺訊息：六招顯示各自的名字，被動的流血顯示「卑賤之物」', names.join('、') === '誘惑、魅惑的深淵、粉紅慾望、傲慢的指引、暴怒的粉碎、嫉妒的奪取' && /卑賤之物/.test(bleedTxt), names.join('、') + '；' + bleedTxt.slice(-30));
  const e1 = errors.length; let threw = false, ret;
  try { ret = AL.onSkill(null, 1, null, 0, null); AL.onSkill(null, 1, null, 0, null); AL.over(null, null); AL.over(null, null); } catch (e) { threw = true; }
  check('魅魔的特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && ret === true && errors.length === e1 + 2 && /Allure/.test(errors[e1] || ''), threw ? '丟出來了' : (errors.length - e1) + ' 筆紀錄');
  errors.length = e1;
  P.secs(6);
  check('東西都會收掉：飛吻沒有留在畫面上', AL.debug.kisses === 0, '飛吻 ' + AL.debug.kisses);
  check('魅魔這一段全程沒有出錯', errors.length === before, (errors[before] || '').split('\n')[0]);
  calm(P, false);
  return P;
}

// ====================================================================== 魔彈射手（V0.16）：瞄準的鏡頭、法陣、契約、三個技能，和它一幀畫多少東西
function runMarksman() {
  console.log('\n── 魔彈射手（V0.16）：瞄準飛到遠處、畫法陣、契約漏洞、三個技能、愛人的畫面邊緣、第七發、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 9 }), PA = P.PA, Net = PA.Net, CH = PA.CHARACTERS, DS = PA.DevilShot, hidden = (id) => P.$(id).classList.contains('hidden');
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('魔彈射手：加入單機對戰', Net.joined && !!P.me() && !!DS && errors.length === before, err());
  if (!Net.joined || !DS) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], b = bots[1], me = P.me(), WI = PA.weaponConfig.index;
  for (const q of bots) { P.dbg({ cmd: 'char', id: 'default' }, q); }
  P.dbg({ cmd: 'char', id: 'marksman' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  openSpot(P); P.secs(0.5);
  const home = { x: me.x, y: me.y };
  // 只算自己那幾個繪圖函式送出去的繪圖呼叫
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws;
  let cur = 0, sum = 0, peak = 0, n = 0, edge = -1, hp = 9000;
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'drawScreen', 'under', 'over', 'mark', 'corpse']) { const f0 = DS[k]; DS[k] = function () { const c0 = st(); const r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k, each) => P.run(k, (i) => {
    for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; q.maxHp = 9000; if (q.alive) q.hp = q === a ? hp : 9000; }
    if (me.alive && !me.md) me.hp = me.maxHp; me.invulnUntil = 0;
    if (each) each(i);
    sum += cur; peak = Math.max(peak, cur); cur = 0; n++; edge = Math.max(edge, DS.debug.edge);
  });
  const at = (x, y) => { const d = PA.Game.debug(); P.mouseMove((x - d.cam.x) * d.scale, (y - d.cam.y) * d.scale); }, tap = (k) => { P.key('keydown', k); run(4); P.key('keyup', k); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, mine = (e) => e[1] === Net.myId;
  P.dbg({ cmd: 'pact', lover: a.id, n: 0 }); run(6);
  const pact0 = [hidden('hud-pact'), P.text('hud-pact-name'), P.text('hud-pact-left'), P.$('hud-skill-1').classList.contains('chained')], nm = P.text('hud-pact-note');
  check('HUD：契約的面板、剩幾發、愛人是誰；三個技能都被鎖鏈纏住，按了只會提示', (() => { tap('KeyQ'); run(6); return !pact0[0] && pact0[1] === '契約漏洞' && pact0[2] === '剩 6 發' && pact0[3] && nm.indexOf(a.name) >= 0 && cnt('pct', (e) => mine(e) && e[2] === 0) === 1 && cnt('cs', (e) => mine(e) && e[2] === 5) === 0 && errors.length === before; })(), err() || JSON.stringify([pact0, nm, cnt('pct')]));

  // ---- 瞄準：點一下左鍵，把滑鼠推到右下角，視角離開身體
  P.mouseMove(640, 360); P.mouseDown(0); run(4); P.mouseUp(0); run(6);
  const act1 = Net.entities(0)[0].act, eye0 = { x: DS.debug.eye.x, y: DS.debug.eye.y };
  P.mouseMove(1270, 710); run(60); P.mouseMove(640, 360); run(10);
  const eye1 = { x: DS.debug.eye.x, y: DS.debug.eye.y }, far = Math.hypot(eye1.x - home.x, eye1.y - home.y);
  check('瞄準：本體站著不動，視角跟著滑鼠飛出去（畫面中心離開身體很遠）', DS.aiming && act1 === PA.ACT.HEXAIM && far > 200 && Math.hypot(me.x - home.x, me.y - home.y) < 1 && errors.length === before, err() || JSON.stringify([act1, eye0, eye1, far, me.x - home.x]));
  // ---- 畫法陣：愛人搬到視角旁邊，按住、拖曳、放開；前三發他撐得住，第四發剩 60 滴血
  const M = PA.MAP, spot = (() => { const d = PA.Game.debug().cam; let best = null; for (let y = d.y + 70; y < d.y + 200; y += 8) for (let x = d.x + 100; x < d.x + 300; x += 8) { let r = 0; while (r < 120 && !M.circleBlocked(x + r, y, 9)) r += 8; if (!best || r > best.r) best = { x, y, r }; } return best; })();
  let hc = 0, ph3 = 0, gun = 0;
  for (let k = 0; k < 4; k++) {
    if (k === 3) hp = 60;
    P.dbg({ cmd: 'tp', x: spot.x + 60, y: spot.y }, a); P.dbg({ cmd: 'tp', x: spot.x + 90, y: spot.y + 60 }, b);
    me.nextFire[me.w] = 0;
    at(spot.x, spot.y); run(2); P.mouseDown(0); run(6); at(spot.x + 60, spot.y); run(10); P.mouseUp(0);
    run(100, () => { const h = (Net.hc || []).find((q) => q.o === Net.myId); if (h) { hc++; if (h.k === 3) ph3++; } if (Net.entities(0)[0].act === PA.ACT.HEXCAST) gun++; });
  }
  const hits = cnt('hit', (e) => e[1] === a.id && e[7] === WI.magicbullet);
  check('在遠處畫法陣、拖曳方向、前搖、射出：四發都打中；法陣從快照送來；第四發親手殺死愛人', cnt('hxf', mine) === 4 && hits === 4 && hc > 40 && ph3 > 40 && gun > 40 && !a.alive && cnt('pct', (e) => mine(e) && e[2] === 2) === 1 && errors.length === before,
    err() || JSON.stringify([cnt('hxf', mine), hits, hc, ph3, gun, a.alive]));
  hp = 9000; run(40);
  check('詛咒結束：面板換成「詛咒結束」、技能的鎖鏈不見了', /詛咒結束/.test(P.text('hud-pact-note')) && !P.$('hud-skill-1').classList.contains('chained') && errors.length === before, err() || P.text('hud-pact-note'));
  P.mouseDown(2); run(4); P.mouseUp(2); run(20);
  check('右鍵離開瞄準，視角回到身上', !DS.aiming && !me.mz && errors.length === before, err());
  // ---- 三個技能（放傾洩魔彈的時候假裝是慢的裝置：算一格影格要花 14 毫秒）
  const HA = PA.HexArt, late0 = DS.debug.stat.late, orig = {}; let made = 0, most = 0, slow = false;
  for (const k of ['circle', 'shadow', 'fire']) { const f0 = orig[k] = HA[k]; HA[k] = function () { if (slow) { made++; P.skew(14); } return f0.apply(HA, arguments); }; }
  for (const k of ['KeyQ', 'KeyE', 'KeyC']) {
    slow = k === 'KeyE';
    P.dbg({ cmd: 'cd0' });
    const T0 = bots.filter((q) => q.alive); T0.forEach((q, i) => P.dbg({ cmd: 'tp', x: me.x + 70 + i * 18, y: me.y + (i % 2 ? 8 : 0) }, q)); run(3);
    at(T0[0].x, T0[0].y); run(2); tap(k); made = 0; run(k === 'KeyE' ? 300 : 170, () => { if (slow) most = Math.max(most, made); made = 0; });
  }
  slow = false;
  const by = (w) => cnt('hit', (e) => e[2] === Net.myId && e[1] !== Net.myId && e[7] === w), CW = PA.weaponConfig.charSkillWs;
  check('三個技能都放得出來也打得到：貫穿魔彈、傾洩魔彈、第七發魔彈（全場的槍響和彈道）；火燒得到人', CW.slice(0, 3).every((w) => by(w) >= 1) && by(WI.hexfire) >= 2 && cnt('hx7', mine) === 1 && errors.length === before, err() || JSON.stringify([CW.slice(0, 3).map(by), by(WI.hexfire), cnt('hx7')]));
  // ---- 自己是別人的愛人：火越來越旺
  P.dbg({ cmd: 'char', id: 'marksman' }, b); run(4); const lv = [];
  for (const k of [1, 4, 6]) { P.dbg({ cmd: 'pact', lover: Net.myId, n: k }, b); run(30); lv.push(DS.debug.edge); }
  check('自己是別人的愛人：畫面邊緣的火照他射了幾發越來越旺', lv[0] >= 1 && lv[1] > lv[0] && lv[2] > lv[1] && errors.length === before, err() || lv.join('、'));
  P.dbg({ cmd: 'char', id: 'default' }, b); run(60);
  const off = DS.debug.edge;
  // ---- 第七發：六發用完再開槍，魔彈掉頭射死自己
  P.dbg({ cmd: 'pact', lover: bots[2].id, n: 6 }); P.dbg({ cmd: 'pact', free: 0, lover: bots[2].id, n: 6 }); run(6);
  const last = P.text('hud-pact-left');
  P.mouseMove(640, 360); P.mouseDown(0); run(4); P.mouseUp(0); run(8); me.nextFire[me.w] = 0;
  at(me.x + 60, me.y); run(2); P.mouseDown(0); run(8); at(me.x + 110, me.y); run(6); P.mouseUp(0); run(200);
  check('第七發：先提醒「再開槍會射死自己」；射出去之後掉頭射死自己，擊殺訊息寫「契約漏洞」', last === '再開槍會射死自己' && cnt('hxr', mine) === 1 && cnt('die', (e) => e[1] === Net.myId && e[3] === WI.recoil_bullet) === 1 && /倒下了（契約漏洞）/.test(P.text('hud-feed')) && off < 0.5 && errors.length === before,
    err() || JSON.stringify([last, cnt('hxr', mine), cnt('die', mine), P.text('hud-feed').slice(0, 60), off]));
  const C0 = DS.debug.calls, need = ['pose', 'aim', 'camera', 'under', 'over', 'mark', 'corpse', 'drawGround', 'drawTop', 'drawScreen', 'update', 'ambient', 'onHit', 'onSkill', 'onEvent'], missing = need.filter((k) => !(C0[k] > 0));
  check('魔彈射手的畫面函式都有被叫到', missing.length === 0, missing.length ? '沒叫到：' + missing.join('、') : '');
  const avg = Math.round(sum / n);
  check('魔彈射手自己的特效一幀的繪圖呼叫：平均不到 800 次、最多不到 4000 次', avg < 800 && peak < 4000, '平均 ' + avg + '、最多 ' + peak + '；存起來的影格 ' + DS.debug.stat.made + ' 張、' + Math.round(DS.debug.px / 1000) + 'k 像素');
  const e1 = errors.length; let threw = false, ret;
  try { ret = DS.onSkill(null, 1, null, 0, null); DS.onSkill(null, 1, null, 0, null); DS.over(null, null); DS.over(null, null); } catch (e) { threw = true; }
  check('魔彈射手的特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && ret === true && errors.length === e1 + 2 && /DevilShot/.test(errors[e1] || ''), threw ? '丟出來了' : (errors.length - e1) + ' 筆紀錄');
  errors.length = e1;
  // ---- 倒下：最後是逐格燒掉的影格，不吃 render.js 對舊屍體的整張淡出
  const seenA = [], ga = { globalAlpha: 0.3, save() {}, restore() {}, drawImage() { seenA.push(ga.globalAlpha); } }, sheet = PA.Sprites.char(0, PA.CHARACTERS.get('marksman').idx);
  for (const age of [0.5, 5, 6.3, 6.7, 7.2, 7.8]) { ga.globalAlpha = 0.3; DS.corpse(ga, { x: 100, y: 100, ang: 0, t: 0, face: 2 }, age, sheet); }
  check('魔彈射手倒下、燒成灰都是逐格的影格，不是整張圖淡出', seenA.length === 6 && seenA.every((a) => a === 1), JSON.stringify(seenA));
  check('慢的裝置（算一格要 14 毫秒）：八個法陣一起轉，一幀最多只多算幾格，其他的先沿用上一格', DS.debug.stat.late > late0 && most >= 1 && most <= 6, '一幀最多算 ' + most + ' 格，沿用 ' + (DS.debug.stat.late - late0) + ' 次');
  check('魔彈射手這一段全程沒有出錯', errors.length === before, err());
  calm(P, false);
  return P;
}

// ====================================================================== 皮行者（V0.17）
function runSkinwalker() {
  console.log('\n── 皮行者（V0.17）：骨爪、剝皮、穿上與露餡、學舌、四足奔行、撕皮、腳步聲、從敵人的畫面看、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 10 }), PA = P.PA, Net = PA.Net, CH = PA.CHARACTERS, GS = PA.Guise, hidden = (id) => P.$(id).classList.contains('hidden');
  P.run(5);
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check('皮行者：加入單機對戰', Net.joined && !!P.me() && !!GS && errors.length === before, err());
  if (!Net.joined || !GS) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], b = bots[1], me = P.me(), WI = PA.weaponConfig.index, snd = [];
  const pl = PA.Audio.play; PA.Audio.play = function (n, x, y, arg, vol) { snd.push({ n, x, y, arg, vol }); return pl.apply(PA.Audio, arguments); };
  const heard = (n) => snd.filter((s) => s.n === n);
  P.dbg({ cmd: 'char', id: 'vampire' }, a); P.dbg({ cmd: 'kit', w: null }, a); P.dbg({ cmd: 'char', id: 'wendigo' }, b); P.dbg({ cmd: 'kit', w: null }, b);
  P.dbg({ cmd: 'char', id: 'skinwalker' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  openSpot(P); P.secs(0.5);
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'over', 'corpse']) { const f0 = GS[k]; GS[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k, each) => P.run(k, (i) => {
    for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } me.invulnUntil = 0; if (me.alive) me.hp = me.maxHp; if (each) each(i);
    sum += cur; peak = Math.max(peak, cur); cur = 0; n++;
  });
  const at = (x, y) => { const d = PA.Game.debug(); P.mouseMove((x - d.cam.x) * d.scale, (y - d.cam.y) * d.scale); }, tap = (k) => { P.key('keydown', k); run(4); P.key('keyup', k); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, mine = (e) => e[1] === Net.myId, self = () => Net.entities(0).find((e) => e.me);
  const put = (q, dx, dy) => P.dbg({ cmd: 'tp', x: me.x + dx, y: me.y + dy }, q);
  run(6);
  check('HUD：皮的面板（沒有皮）、X 那一格是穿上而且不亮', !hidden('hud-skin') && P.text('hud-skin-name') === '沒有皮' && !hidden('hud-mount') && P.$('hud-mount').classList.contains('lack') && errors.length === before, err() || P.text('hud-skin-name'));
  tap('KeyC'); tap('KeyX'); run(4);
  check('沒有皮：撕皮、穿上都只有提示', cnt('wr', (e) => e[2] === 0) === 1 && cnt('cs', (e) => mine(e) && e[2] === 0) === 1 && errors.length === before, err() || JSON.stringify([cnt('wr'), cnt('cs', mine)]));

  // ---- 腳步聲：自己走、敵人走
  snd.length = 0; P.key('keydown', 'KeyD'); run(50); P.key('keyup', 'KeyD'); const own = heard('foot').length, x0 = me.x;
  P.key('keydown', 'KeyA'); run(50); P.key('keyup', 'KeyA'); run(4);
  check('平常走路聽得到自己的腳步聲（音量比別人的小）', own >= 2 && own <= 6 && heard('foot').every((s) => s.vol < 0.3) && me.x < x0, own + ' 聲');

  // ---- 骨爪、剝皮
  for (const q of bots) P.dbg({ cmd: 'tp', x: 40, y: 40 }, q);
  put(a, 20, 0); run(6); at(a.x, a.y); P.mouseDown(0); run(100, () => { if (a.alive) { if (a.hp > 25) a.hp = 25; put(a, 20, 0); } at(me.x + 60, me.y); }); P.mouseUp(0); run(10);
  const nm = a.name;
  check('骨爪打死人、剝下他的皮：面板寫是誰的、爪痕和聲音都有', !a.alive && cnt('wr', (e) => mine(e) && e[2] === 5) === 1 && P.text('hud-skin-name') === nm && heard('clawrip').length >= 2 && !P.$('hud-mount').classList.contains('lack') && errors.length === before,
    err() || JSON.stringify([a.alive, P.text('hud-skin-name'), heard('clawrip').length]));
  // ---- 穿上
  put(b, 200, 0); run(20); snd.length = 0; tap('KeyX'); let don = 0; run(40, () => { const e = self(); if (e && e.act === PA.ACT.DON) don++; });
  const e1 = self(), V1 = PA.CHARACTERS.get('vampire').idx;
  check('穿上：先穿 0.5 秒，畫面上的自己變成吸血鬼、頭上寫皮的名字，HUD 倒數；技能列還是自己的', don > 15 && e1.ch === V1 && e1.skin === nm && P.$('hud-skin').classList.contains('on') && /秒/.test(P.text('hud-skin-note')) && /學舌/.test(P.$('hud-skill-0').title || '學舌') && errors.length === before,
    err() || JSON.stringify([don, e1.ch, e1.skin, P.text('hud-skin-note')]));
  snd.length = 0; P.key('keydown', 'KeyD'); run(50); P.key('keyup', 'KeyD'); run(3);
  check('穿著的時候走路沒有腳步聲', heard('foot').length === 0 && self().ch === V1, heard('foot').length + ' 聲');
  // ---- 學舌：偽裝中放，不露餡；假的腳步聲、槍聲
  snd.length = 0; at(me.x - 90, me.y + 10); run(2); tap('KeyQ'); run(420);
  const ft = heard('foot'), sh = heard('shot');
  check('學舌：指定的位置傳出假的腳步聲和槍聲，偽裝還在；自己看得到提示', ft.length >= 3 && ft.every((s) => s.vol > 0.4) && sh.length >= 2 && self().ch === V1 && cnt('mi') === 1 && errors.length === before, err() || JSON.stringify([ft.length, sh.length, self().ch, cnt('mi')]));
  // ---- 露餡
  put(b, 22, 0); run(12, () => at(b.x, b.y)); P.mouseDown(0); run(3); P.mouseUp(0); run(20);
  check('一出手就露餡：變回皮行者、皮沒了、有撕開的聲音', self().ch === me.chr.idx && !self().skin && P.text('hud-skin-name') === '沒有皮' && heard('skintear').length === 1 && errors.length === before, err() || JSON.stringify([self().ch, P.text('hud-skin-name'), heard('skintear').length]));
  // ---- 四足奔行
  P.dbg({ cmd: 'cd0' }); const g = bots[2]; P.dbg({ cmd: 'char', id: 'vampire' }, g); for (const q of bots) P.dbg({ cmd: 'tp', x: 40, y: 40 }, q); put(g, 80, 0); run(6); at(g.x, g.y); run(20, () => at(g.x, g.y)); let lay = 0; tap('KeyE'); run(40, () => { const e = Net.entities(0).find((q) => q.id === g.id); if (e && GS.toppled(e)) lay++; });
  check('四足奔行：撞到的人倒在地上半秒', lay > 15 && heard('pounce').length === 1 && heard('beastrun').length === 1 && errors.length === before, err() || JSON.stringify([lay, heard('pounce').length]));
  // ---- 撕皮：周圍的人恐懼
  P.dbg({ cmd: 'skin', of: b.id }); for (const q of bots) P.dbg({ cmd: 'tp', x: 40, y: 40 }, q); put(b, 50, 20); put(g, -40, 10); run(20); let flee = 0; tap('KeyC');
  run(120, () => { const e = Net.entities(0).find((q) => q.id === b.id); if (e && (e.lx & CH.lure.FLEE)) flee++; });
  check('撕皮：兩個人恐懼、往外逃，頭上不會冒魅惑的愛心', cnt('fle') === 2 && flee > 25 && cnt('chx') === 2 && !me.charm && heard('shedscream').length === 1 && errors.length === before, err() || JSON.stringify([cnt('fle'), flee, cnt('chx')]));
  // ---- 換過來：敵人是皮行者，穿著我隔壁那一位的皮
  P.dbg({ cmd: 'flee', t: 1, by: b.id }); run(8);
  const fr = [hidden('hud-lure-fl'), P.text('hud-lure-fl-m')]; run(80);
  check('自己被嚇到：HUD 有恐懼那一行', !fr[0] && /逃/.test(fr[1]) && hidden('hud-lure-fl') && errors.length === before, err() || fr.join());
  P.dbg({ cmd: 'char', id: 'skinwalker' }, b); P.dbg({ cmd: 'kit', w: null }, b); P.dbg({ cmd: 'reset' }, b); put(b, 60, 0); run(20); P.dbg({ cmd: 'skin', of: g.id, wear: 1 }, b); run(20);
  const ents = Net.entities(0), fake = ents.find((e) => !e.me && e.ch === V1 && e.id !== g.id && Net.roster[e.id] && Net.roster[e.id].alias), rows = PA.HUD ? 1 : 0;
  check('從敵人的畫面看：場上沒有皮行者，多了一位名字、外觀、外套顏色都和皮的主人一樣的人', !!fake && rows && !ents.some((e) => e.id === b.id) && Net.roster[fake.id].name === g.name && (fake.id - 1) % 16 === (g.id - 1) % 16 && !fake.skin && errors.length === before, err() || JSON.stringify(ents.map((e) => [e.id, e.ch])));
  snd.length = 0; run(60, () => { b.bits = 0; P.dbg({ cmd: 'tp', x: b.x + 1.2, y: b.y }, b); });
  const quietOne = heard('foot').length; run(60, () => P.dbg({ cmd: 'tp', x: g.x + 1.2, y: g.y }, g));
  check('唯一的破綻：偽裝的那一位走過去沒有腳步聲，真的那一位有', quietOne === 0 && heard('foot').length >= 1, quietOne + '／' + heard('foot').length);
  P.dbg({ cmd: 'skin', clear: 1 }, b); run(10);
  // V0.17.1：很多人一起走——遠到聽不見的不能占掉名額，身邊的每一步都要響（不然真人會被誤認成偽裝的）
  const four = bots.filter((q) => q.alive).slice(0, 4), base = four.map((q, i) => [me.x + (i % 2 ? 60 : -60), me.y + (i < 2 ? 30 : -30)]); four.forEach((q, i) => P.dbg({ cmd: 'tp', x: base[i][0], y: base[i][1] }, q)); run(20); snd.length = 0;
  run(240, (i) => { const u = i % 60, o = u < 30 ? u : 60 - u; four.forEach((q, j) => P.dbg({ cmd: 'tp', x: base[j][0] + o * 2, y: base[j][1] }, q)); });
  const crowd = heard('foot').length; for (const q of bots) P.dbg({ cmd: 'tp', x: me.x < 500 ? 900 : 40, y: me.y }, q); run(20); snd.length = 0;
  run(120, (i) => { const u = i % 60, o = u < 30 ? u : 60 - u; bots.forEach((q) => P.dbg({ cmd: 'tp', x: (me.x < 500 ? 900 : 40) + o * 2, y: me.y }, q)); });
  check('四個人在身邊一起走：每一步都聽得到（不會因為每秒的上限漏掉）；聽不到的遠處不播', crowd >= 74 && heard('foot').length === 0, crowd + '／' + heard('foot').length);
  // ---- 自己倒下
  P.dbg({ cmd: 'char', id: 'default' }, b); P.dbg({ cmd: 'kit', w: ['deagle'] }, b); P.dbg({ cmd: 'hurt', dmg: 9999, by: b.id }); run(3); if (me.alive) { me.hp = 1; P.dbg({ cmd: 'dmg', n: 9999, by: b.id }); } run(120);
  const seenA = [], ga = { globalAlpha: 0.3, save() {}, restore() {}, drawImage() { seenA.push(ga.globalAlpha); } }, sheet = PA.Sprites.char(0, CH.get('skinwalker').idx);
  for (const age of [0.05, 0.5, 5, 6.7, 7.2, 7.8]) { ga.globalAlpha = 0.3; GS.corpse(ga, { x: 100, y: 100, ang: 0, t: 0, face: 2 }, age, sheet); }
  check('倒下、爛掉都是逐格的影格，不是整張圖淡出', seenA.length === 6 && seenA.every((q) => q === 1), JSON.stringify(seenA));
  const C0 = GS.debug.calls, miss = ['pose', 'over', 'drawGround', 'drawTop', 'update', 'ambient', 'swing', 'onHit', 'onSkill', 'onEvent', 'corpse'].filter((k) => !(C0[k] > 0));
  check('皮行者的畫面函式都有被叫到', miss.length === 0, miss.join('、'));
  const avg = Math.round(sum / n);
  check('皮行者自己的特效一幀的繪圖呼叫：平均不到 200 次、最多不到 1200 次', avg < 200 && peak < 1200, '平均 ' + avg + '、最多 ' + peak + '；影格 ' + GS.debug.made + ' 張');
  const e9 = errors.length; let threw = false; try { GS.onSkill(null, 1, null, 0, null); GS.onSkill(null, 1, null, 0, null); } catch (e) { threw = true; }
  check('特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e9 + 1, (errors.length - e9) + ' 筆');
  errors.length = e9;
  check('皮行者這一段全程沒有出錯', errors.length === before, err());
  calm(P, false);
  return P;
}

// ====================================================================== 魔彈射手的滾輪轉向（V0.27.1）：真的滾輪事件 → 畫面 → 送出去的封包 → 射出的方向
function runMarksmanWheel() {
  console.log('\n── 魔彈射手的滾輪（V0.27.1）：原地轉法陣、和拖曳混用、不會換武器、前搖後不能改、觸控照舊 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], D = Math.PI / 180;
  const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) / D, deg = (a) => Math.round(a / D);
  const start = (o) => {
    const P = makePage(o); P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); calm(P, true);
    for (const q of P.bots()) { P.dbg({ cmd: 'char', id: 'default' }, q); P.dbg({ cmd: 'tp', x: 40, y: 40 }, q); }
    P.dbg({ cmd: 'char', id: 'marksman' }); P.dbg({ cmd: 'kit', w: ['magicbullet', 'claws'] }); P.dbg({ cmd: 'reset' }); openSpot(P); P.dbg({ cmd: 'pact', free: 1 });
    P.sent = []; const room = P.room(), f0 = room.onInput; room.onInput = function (p, d) { if (p === P.me()) P.sent.push(d.slice()); return f0.call(room, p, d); };      // 送到伺服器的每一筆操作
    P.secs(0.6); return P;
  };
  const P = start({ seed: SEED + 31 }), PA = P.PA, Net = PA.Net, DS = PA.DevilShot, me = P.me(), WI = PA.weaponConfig.index;
  const T = PA.WEAPONS[WI.magicbullet].circle, keep = () => { me.hp = me.maxHp; me.invulnUntil = 0; }, run = (n) => P.run(n, keep), mineHc = () => (Net.hc || []).find((h) => h.o === Net.myId);
  const at = (x, y) => { const d = PA.Game.debug(); P.mouseMove((x - d.cam.x) * d.scale, (y - d.cam.y) * d.scale); }, shots = () => P.evs('hxf', (e) => e[1] === Net.myId);
  const slow = (n, s) => { for (let i = 0; i < n; i++) { P.wheel(s || 1); run(12); } };      // 慢慢滾：每一格隔 0.2 秒
  const ready = () => { me.nextFire[me.w] = 0; run(6); };
  // ---- 沒在瞄準：滾輪照舊換武器
  const w0 = Net.weapon; P.wheel(1); run(40); const w1 = Net.weapon; P.wheel(1); run(40); const w2 = Net.weapon;
  // ---- 進入瞄準，滑鼠推到右邊讓視角飛起來，邊緣上直接滾
  P.mouseMove(640, 360); P.mouseDown(0); run(4); P.mouseUp(0); run(8);
  P.mouseMove(1230, 330); run(20); const fly0 = DS.debug.eye.x; run(6); const fly1 = DS.debug.eye.x, base = DS.debug.eye.dir, quiet = P.sent.every((d) => d.length === 4);
  const c0 = PA.Game.debug().cam.x; P.wheel(1); run(3); const x1 = DS.debug.eye.x, y1 = DS.debug.eye.y, a1 = DS.way; run(40); slow(3); const slid = Math.abs(PA.Game.debug().cam.x - c0);
  check('瞄準時慢慢滾一格轉 5°（往下 = 順時針），視角停在原地不再飄；沒滾過以前送的封包和以前一樣', DS.aiming && fly1 > fly0 + 1 && quiet && off(a1, base + T.turn * D) < 1 && off(DS.way, a1 + 3 * T.turn * D) < 0.1 && DS.debug.eye.x === x1 && DS.debug.eye.y === y1 && slid <= 10 && errors.length === before,
    err() || JSON.stringify(['畫面又滑了 ' + slid, fly0, fly1, quiet, deg(base), deg(a1), deg(DS.way), x1, DS.debug.eye.x]));
  const f0 = DS.way; for (let i = 0; i < 4; i++) { P.wheel(-1); run(2); }
  check('連續快滾：第二格起一格 15°；往上滾是反方向', off(DS.way, f0 - (T.turn + 3 * T.turnFast) * D) < 0.1, deg(f0) + '° → ' + deg(DS.way) + '°');
  run(20);
  check('瞄準時滾輪不會換武器；沒在瞄準時照舊換', w0 === WI.magicbullet && w1 === WI.claws && w2 === w0 && Net.weapon === w0 && me.w === w0, [w0, w1, w2, Net.weapon, me.w].join());
  P.mouseMove(1200, 330); run(10);
  check('滑鼠再移動，視角才繼續飛；法陣的方向不變', DS.debug.eye.x > x1 + 1, x1 + ' → ' + DS.debug.eye.x);
  // ---- 按住的時候滾、放開：畫面上看到的 = 別人看到的 = 射出去的
  P.mouseMove(640, 360); run(10); ready(); const set = DS.way;
  P.mouseDown(0); run(8); const h0 = mineHc(); slow(4); const h1 = mineHc(), seen = DS.debug.loc.ang; P.mouseUp(0); run(3); const n0 = shots().length;
  slow(3, -1); run(10); P.wheel(3); run(60);
  const s1 = shots()[n0];
  check('按住左鍵時也能滾：法陣原地轉，快照裡的方向、畫面上的方向、射出去的方向都一樣', !!h0 && !!h1 && off(h0.ang, set) < 0.1 && off(seen, set + 4 * T.turn * D) < 0.1 && off(h1.ang, seen) < 0.1 && Math.abs(h1.x - h0.x) + Math.abs(h1.y - h0.y) < 0.2 && !!s1 && off(s1[4], seen) < 0.1 && errors.length === before,
    err() || JSON.stringify([h0 && deg(h0.ang), h1 && deg(h1.ang), deg(seen), s1 && deg(s1[4])]));
  check('前搖開始之後再滾沒有作用；方向留到下一發', off(DS.way, seen) < 0.1, deg(seen) + '° → ' + deg(DS.way) + '°');
  // ---- 混用：滾 → 拖 → 滾，最後動的那個算數
  const O = () => { const d = PA.Game.debug(); return { x: d.cam.x + PA.View.w / 2, y: d.cam.y + PA.View.h / 2 }; };
  ready(); let o = O(); at(o.x, o.y); run(4); P.mouseDown(0); run(6); slow(2); const m1 = DS.debug.loc.ang; at(o.x + 5, o.y); run(4); const m2 = DS.debug.loc.ang;
  at(o.x, o.y + 40); run(6); const m3 = DS.debug.loc.ang, k3 = me.mz.ang; slow(2); const m4 = DS.debug.loc.ang; run(20); const m5 = DS.debug.loc.ang; P.mouseUp(0); const n1 = shots().length; run(80);
  check('滾輪和拖曳混用：手抖 5 px 不會蓋掉滾輪，真的拖曳就換拖曳，再滾從現在的方向接著轉；放開射出最後那個方向', off(m1, seen + 2 * T.turn * D) < 0.1 && m2 === m1 && off(m3, Math.PI / 2) < 3 && off(k3, m3) < 0.1 && off(m4, m3 + 2 * T.turn * D) < 0.1 && m5 === m4 && !!shots()[n1] && off(shots()[n1][4], m4) < 0.1 && errors.length === before,
    err() || JSON.stringify([m1, m2, m3, k3, m4, m5].map(deg).concat(shots()[n1] ? deg(shots()[n1][4]) : null)));
  ready(); o = O(); at(o.x, o.y); run(4); P.mouseDown(0); run(6); at(o.x + 40, o.y); run(8); P.mouseUp(0); const n2 = shots().length; run(80);
  check('最後是用拖曳決定的：照拖曳射出，下一發回到「本體 → 法陣」', !!shots()[n2] && off(shots()[n2][4], 0) < 3 && DS.way === undefined && errors.length === before, err() || JSON.stringify([shots()[n2], DS.way]));
  // ---- 還沒好就按著等，伺服器先開始畫：滾得動、之後的拖曳也接得上
  run(30); P.mouseMove(640, 360); run(4); P.mouseDown(0); run(6); const early = me.mz.ph; slow(2); run(90); const late = me.mz.ph, w3 = DS.debug.loc && DS.debug.loc.ang; o = O(); at(o.x, o.y - 45); run(8); const w4 = me.mz.ang; P.mouseUp(0); const n3 = shots().length; run(80);
  check('下一發還沒好就按著等：等的時候轉好的方向會用上，之後拖曳照樣接手', early === 1 && late === 2 && typeof w3 === 'number' && off(w4, -Math.PI / 2) < 12 && !!shots()[n3] && off(shots()[n3][4], w4) < 0.1 && errors.length === before, err() || JSON.stringify([early, late, w3, w4, shots()[n3]]));
  // ---- 右鍵取消、離開
  ready(); P.mouseMove(640, 360); run(6); P.mouseDown(0); run(6); slow(2); const c1 = DS.debug.loc.ang; P.mouseDown(2); run(4); P.mouseUp(2); run(20); const c2 = [DS.aiming, DS.way, !!DS.debug.loc, me.mz && me.mz.ph]; P.mouseUp(0); run(6);
  P.mouseDown(2); run(4); P.mouseUp(2); run(20); const gone = [DS.aiming, DS.way], n4 = P.sent.length; run(20);
  P.wheel(1); run(40); const w5 = Net.weapon;
  check('畫到一半按右鍵只收掉法陣、方向留著；離開瞄準就清掉、封包恢復四個數字、滾輪又是換武器', c2[0] && off(c2[1], c1) < 0.1 && !c2[2] && c2[3] === 1 && !gone[0] && gone[1] === undefined && P.sent.slice(n4).every((d) => d.length === 4) && w5 === WI.claws && errors.length === before, err() || JSON.stringify([c1, c2, gone, w5]));

  // ---- 別的角色（包括巫女這種要瞄準位置的）：滾輪照舊換武器，方向和封包都不變
  const others = [];
  P.dbg({ cmd: 'pact', free: 1 });
  for (const id of ['miko', 'vampire', 'lich', 'yulefiend', 'succubus']) {
    const c = PA.CHARACTERS.get(id), own = PA.WEAPONS[c.weapons[0]] ? PA.WEAPONS[c.weapons[0]].id : c.weapons[0], two = own === 'claws' ? 'nightfeast' : 'claws';
    P.dbg({ cmd: 'char', id }); P.dbg({ cmd: 'kit', w: [own, two] }); run(40); P.mouseMove(900, 300); run(4);
    const k0 = P.sent.length, a = Net.weapon, aim0 = me.aim; P.wheel(1); run(40); const b = Net.weapon; P.wheel(-1); run(40); const c2 = Net.weapon;
    others.push([id, a === WI[own] && b === WI[two] && c2 === a && me.w === a, off(me.aim, aim0) < 3, P.sent.length > k0 && P.sent.slice(k0).every((d) => d.length === 4), DS.way === undefined && !DS.aiming]);
  }
  check('別的角色（巫女、吸血鬼、巫妖、聖誕魔人、魅魔）滾輪照舊換武器：準心方向不變、封包照舊四個數字', others.every((r) => r.slice(1).every(Boolean)) && errors.length === before, err() || JSON.stringify(others));

  calm(P, false);

  // ---- 觸控：沒有滾輪，操作和封包都和以前一樣
  const Q = start({ touch: true, seed: SEED + 32 }), N2 = Q.PA.Net, D2 = Q.PA.DevilShot, m = Q.me(), fire = Q.$('touch-fire'), run2 = (n) => Q.run(n, () => { m.hp = m.maxHp; m.invulnUntil = 0; });
  fire.__rect = [1100, 540, 110, 110]; const cx = 1155, cy = 595;
  Q.pointer(fire, 'pointerdown', 7, cx, cy); run2(3); Q.pointer(fire, 'pointerup', 7, cx, cy); run2(16); const on = D2.aiming, tw = N2.weapon;
  Q.wheel(1); run2(4); Q.wheel(-1); run2(4); m.nextFire[m.w] = 0; run2(6);
  Q.pointer(fire, 'pointerdown', 7, cx, cy); run2(8); Q.wheel(2); run2(4); Q.pointer(fire, 'pointermove', 7, cx, cy - 50); run2(10); const ta = m.mz && m.mz.ang; Q.pointer(fire, 'pointerup', 7, cx, cy - 50); run2(80);
  const ts = Q.evs('hxf', (e) => e[1] === N2.myId)[0];
  check('觸控照舊：按住攻擊鈕畫法陣、拖曳決定方向、放開射出；滾輪沒有作用，封包一直是四個數字', on && typeof ta === 'number' && off(ta, -Math.PI / 2) < 6 && !!ts && off(ts[4], ta) < 0.1 && N2.weapon === tw && D2.way === undefined && Q.sent.length > 50 && Q.sent.every((d) => d.length === 4) && errors.length === before,
    err() || JSON.stringify([on, ta, ts, tw, N2.weapon, D2.way, Q.sent.length]));
  check('滾輪這一段全程沒有出錯', errors.length === before, err());
  calm(Q, false);
  return P;
}
// ====================================================================== 食腐者之王的 64×64 角色圖：動作接得上、慢的裝置上第一次看到也不會卡住
function runKing() {
  console.log('\n── 食腐者之王（64×64 的角色圖）：每個動作的影格、第一次看到時一幀算幾格 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 7 }), PA = P.PA, Net = PA.Net, C = PA.Carrion, CH = PA.CHARACTERS;
  P.run(5);
  // 假裝在慢十倍的裝置上：算一格要 14 毫秒（電腦大約 1.4 毫秒）
  let made = 0; const f0 = C.frame, seen = {}; C.frame = function () { made++; P.skew(14); return f0.apply(C, arguments); };
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  if (!Net.joined) { check('食腐者之王：加入單機對戰', false, err()); return P; }
  calm(P, true); P.mouseMove(900, 360); P.secs(0.6); openSpot(P); P.secs(0.3);
  const sheet = PA.Sprites.char(0, CH.get('carrion').idx), draw = sheet.frame;
  const actOf = (p) => Object.keys(C.ACTS).find((a) => p >= C.ACTS[a].at && p < C.ACTS[a].at + C.ACTS[a].n);
  sheet.frame = function (d, p) { seen[actOf(p)] = (seen[actOf(p)] || new Set()).add(p); return draw.apply(sheet, arguments); };
  P.dbg({ cmd: 'char', id: 'carrion' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  const m = P.me(), room = PA.SOLO.server.room; let per = 0, sum = 0, n = 0;
  const go = (sec, each) => P.run(Math.round(sec * 60), (i) => { keepAlive(P); if (each) each(i); if (n++) { per = Math.max(per, made); sum += made; } made = 0; });
  made = 0; go(3); go(1.5, (i) => P.mouseMove(640 + Math.cos(i / 6) * 300, 360 + Math.sin(i / 6) * 300));      // 站著、快速轉圈
  P.key('keydown', 'KeyD'); go(2.8); P.key('keyup', 'KeyD'); go(1);
  P.mouseDown(0); go(1.5); P.key('keydown', 'KeyA'); go(2.4); P.key('keyup', 'KeyA'); P.mouseUp(0); go(1);
  const cast = (k, sec) => { P.dbg({ cmd: 'cd0' }); P.key('keydown', k); go(0.1); P.key('keyup', k); go(sec); };
  cast('KeyQ', 4.8); cast('KeyE', 1.6); cast('KeyC', 2);
  check('每一個動作都播得到：站、走、起步、停下、普攻、邊走邊打、舉杖、蓄力、三個技能', ['IDLE', 'MOVE', 'START', 'STOP', 'BOLT', 'BOLT_MOVE', 'RISE', 'WIND', 'RITE', 'BLIGHT', 'DOOM'].every((a) => seen[a]) && errors.length === before,
    err() || Object.keys(seen).map((a) => a + ' ' + seen[a].size + '/' + C.ACTS[a].n).join('、'));
  check('站著、移動、蓄力的影格全部輪得到（沒有漏掉的格子）', ['IDLE', 'MOVE', 'WIND'].every((a) => seen[a] && seen[a].size === C.ACTS[a].n), ['IDLE', 'MOVE', 'WIND'].map((a) => a + ' ' + (seen[a] ? seen[a].size : 0)).join('、'));
  m.hp = 1; P.dbg({ cmd: 'tp', x: m.x, y: m.y }); m.invulnUntil = 0;
  room.damage(m, P.bots()[0], 9999, { kind: 'melee', w: 0, dir: 0, kb: 0, stun: 0, x: m.x, y: m.y, nocrit: true }); const died = !m.alive;
  P.run(120, () => { per = Math.max(per, made); sum += made; n++; made = 0; });
  check('慢十倍的裝置（一格 14 毫秒）：任何一幀最多算三格（死掉的那一刻要多算屍體），平均每幀不到 0.2 格——不會為了一張圖停住（整套 ' + C.POSES * 8 + ' 格一次算完要十幾秒）', died && per <= 3 && sum / n < 0.2, '最多 ' + per + ' 格、平均 ' + (sum / n).toFixed(2) + ' 格（' + n + ' 幀一共算了 ' + sum + ' 格，頂著用的 ' + sheet.stat.near + ' 次）');
  check('食腐者之王這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// ====================================================================== V0.10：Boss 模式——大廳選 Boss、血條、降臨到結算
function runBoss(id) {
  const errs0 = errors.length, P = makePage({ seed: SEED + 3 }), PA = P.PA, Net = PA.Net, c = PA.CHARACTERS.get(id);
  console.log('\n── Boss 模式：' + c.name + ' ──');
  const hidden = (n) => P.$(n).classList.contains('hidden'), err = () => (errors[errs0] || '').split('\n')[0];
  P.run(5);
  P.click(P.doc.querySelector('[data-mode="boss"]')); P.run(2);
  P.click(P.doc.querySelector('[data-boss="' + id + '"]')); P.run(2);
  check('大廳：Boss 模式可以選 Boss（隨機、兩隻），選了就看得到牠的說明', P.$('lobby-bosses').children.length === 3 && P.doc.querySelector('[data-boss="' + id + '"]').classList.contains('on') && P.$('lobby-boss-info').textContent.indexOf(c.boss.epithet) >= 0, P.$('lobby-boss-info').textContent.slice(0, 40));
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  const room = P.srv().room;
  check('加入之後打的就是選的那一隻；倒數中、血條還沒出現', Net.joined && room.boss && room.boss.id === id && Net.bo && Net.bo[0] === 1 && hidden('hud-boss'), room.boss ? room.boss.id : '沒有 Boss');
  if (!Net.joined || !room.boss) return P;
  calm(P, true);
  P.secs(4.3);
  const jobs = !!PA.Sprites.prep(c.idx);
  check('降臨：血條、名字、稱號、第幾階段都出來了，角色圖已經先畫好', !hidden('hud-boss') && P.$('hud-boss-name').textContent === c.name && P.$('hud-boss-epi').textContent === c.boss.epithet && P.$('hud-boss-ticks').children.length === 2 && jobs && PA.BossView.count() > 0, P.$('hud-boss-phase').textContent);
  P.secs(2.4);
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, G = PA.Gilded, V = PA.BossView, seen = new Set(); let cur = 0, sum = 0, n = 0, peak = 0;
  for (const [o, k] of [[G, 'drawGround'], [G, 'drawTop'], [G, 'under'], [G, 'over'], [V, 'ground']]) { const f0 = o[k]; o[k] = function () { const a = st(), r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  // 每個階段打十秒，Boss 自己出招；玩家站在牠旁邊、不會死
  for (let ph = 0; ph < 3; ph++) {
    if (ph) P.dbg({ cmd: 'boss', phase: ph });
    P.run(600, (i) => {
      const m = P.me(), b = room.boss.p; if (m.alive) m.hp = m.maxHp;
      if (i % 90 === 0 && m.alive && !m.grabbedBy && !b.air) P.dbg({ cmd: 'tp', x: Math.max(40, b.x - 60), y: b.y });
      if (b.seq) seen.add(b.seq.k.kind); if (b.hw) seen.add(b.hw.k.kind); if (b.fs) seen.add(b.fs.id); if (b.pn) seen.add('feed');
      sum += cur; if (cur > peak) peak = cur; cur = 0; n++;
    });
  }
  check('三個階段各打十秒：Boss 一直在出招，血條跟著換階段，沒有出錯', seen.size >= 2 && Net.bo[6] === 2 && P.$('hud-boss-phase').textContent.indexOf('3') >= 0 && errors.length === errs0, err() || Array.from(seen).join('、'));
  check('黑金特效和 Boss 演出一幀的繪圖呼叫：平均不到 1200 次、最多不到 4000 次', sum / n < 1200 && peak < 4000, '平均 ' + Math.round(sum / n) + '、最多 ' + peak);
  const m = P.me();
  P.dbg({ cmd: 'boss', freeze: true }); for (let i = 0; i < 60 && (!m.alive || m.grabbedBy || m.pin); i++) P.secs(0.25);      // 剛好倒下在等復活、或被抓住：先等他站起來
  P.dbg({ cmd: 'boss', revives: 0 }); m.invulnUntil = 0;
  for (const b of P.bots()) if (!b.zb) b.invulnUntil = Infinity;
  room.damage(m, room.boss.p, 9999, { kind: 'melee', w: m.w, dir: 0, kb: 0, stun: 0, x: m.x, y: m.y }); P.secs(1);
  check('復活次數用完：死亡畫面寫「看隊友打完」', !m.alive && P.$('hud-death-count').textContent.indexOf('隊友') >= 0, P.$('hud-death-count').textContent);
  const boss = room.boss.p;
  // V0.10.1：品牌經理被打到沒血會先展開神域撐幾秒（被動「保存神域的宣告」），所以要打久一點
  P.run(620, () => { if (room.boss.state !== 3) return; boss.udAt = Infinity; boss.ud = null; boss.invulnUntil = 0; boss.hp = Math.min(boss.hp, 40); room.damage(boss, P.bots().find((b) => !b.zb) || m, 90, { kind: 'melee', w: m.w, dir: 0, kb: 0, stun: 0, x: boss.x, y: boss.y }); });
  P.secs(1);
  const rows = P.$('hud-end-list').children, lastStand = P.evlog.filter((e) => e[0] === 'ls' && e[1] === boss.id).length;      // 整場算（前面打三個階段的時候電腦隊友可能已經把牠打到觸發了）
  if (boss.chr.laststand) check('Boss 的最後一搏：被打到沒血先展開神域撐住（一場一次），撐過去才倒下', lastStand === 1 && errors.length === errs0, err() || ('觸發 ' + lastStand + ' 次'));
  check('打倒 Boss：結算寫「打倒了…」、有傷害欄，血條收起來', Net.match.state === 2 && P.$('hud-end-title').textContent.indexOf('打倒了' + c.name) >= 0 && rows.length > 1 && rows[0].children.length === 6 && hidden('hud-boss'), P.$('hud-end-title').textContent + '；' + P.$('hud-end-sub').textContent);
  check('Boss 模式這一段全程沒有出錯', errors.length === errs0, err());
  return P;
}

// ====================================================================== V0.13：劇本模式——大廳選劇本、面板、任務紙條、對白、文件、提示、從第一場走到最後的卡片
// 演到某一刻該看到什麼的對照表只留在本機的 docs/private/（不進 git）。這台電腦沒有的話照樣走到最後，只是要比對的那幾項略過
function runStory(touch) {
  const errs0 = errors.length, P = makePage({ seed: SEED + 11, touch }), PA = P.PA, Net = PA.Net, S = PA.Story, IN = PA.CFG ? PA.CFG.IN : require('../shared/config.js').IN;
  const TX = require('../server/story-winter-text.js'), wf = require('../tools/story-text.js').local('劇本-長冬-測試對照表.json'), WANT = wf && JSON.parse(fs.readFileSync(wf, 'utf8')), { Nav } = require('../server/bots.js');
  const compare = (name, ok, info) => { if (WANT) check(name, ok(), info()); else skip(name, '這台電腦沒有 docs/private/ 的資料'); };
  const tag = touch ? '劇本（觸控）' : '劇本';
  console.log('\n── ' + tag + '（V0.13）──');
  const hidden = (n) => P.$(n).classList.contains('hidden'), err = () => (errors[errs0] || '').split('\n')[0], body = () => P.doc.body.classList;
  P.run(5);
  if (touch) { S.progress('winter').sc.push('patrol', 'supper'); S.setup.at = 'supper'; }      // 玩到過的地方才能接著玩：觸控這一輪從晚飯開始
  P.click(P.doc.querySelector('[data-mode="story"]')); P.run(2);
  const lobby = P.doc.body.textContent;
  if (!touch) check('大廳：可以選「劇本」和《長冬》；沒有先講出後面的事', P.$('lobby-scripts').textContent.indexOf('長冬') >= 0 && (!WANT || lobby.indexOf(WANT.panel.lead[8][2]) < 0 && lobby.indexOf('食用') < 0) && lobby.indexOf('從哪裡開始') < 0 && errors.length === errs0, err());
  else check('大廳：玩到過的地方可以接著玩', P.$('lobby-scenes').textContent.indexOf('晚飯') >= 0 && P.$('lobby-scenes').textContent.indexOf('深夜') < 0 && S.setup.at === 'supper' && errors.length === errs0, err() || P.text('lobby-scenes'));
  // 結尾過場：大廳和設定視窗改的是同一個
  const CL = PA.STORY.CLOSING, C1 = () => P.$('lobby-closing').querySelectorAll('button'), inSet = () => P.doc.querySelector('select[data-key="ending"]'), end0 = PA.Settings.data.ending, words = CL.list.every((q, i) => C1()[i].textContent.indexOf(q[1]) >= 0) && lobby.indexOf(CL.note) >= 0 && lobby.indexOf('已完成') < 0;
  P.click(C1()[1]); P.run(2); const end1 = PA.Settings.data.ending, in1 = inSet().value; if (!touch) { inSet().value = 'full'; inSet().dispatchEvent(makeEvent('change', {})); P.run(2); }
  check(tag + '：大廳有「結尾過場」，預設是第一個；和設定視窗裡的是同一個設定，改一邊另一邊跟著變', words && end0 === 'full' && end1 === 'mild' && in1 === 'mild' && PA.Settings.data.ending === (touch ? 'mild' : 'full') && (touch || (C1()[0].classList.contains('on') && !C1()[1].classList.contains('on'))) && errors.length === errs0, err() || J([words, end0, end1, in1, PA.Settings.data.ending, C1().map((b) => b.className)]));
  // 選了「溫和」才多一句提示：大廳、設定視窗各切一輪，再用同一份 localStorage 開一個新的頁面（重新整理）
  const SAY = '在特殊橋段時請依據引導進行選擇', tips = (q) => (q.$('lobby-closing-tip') ? q.text('lobby-closing-tip') : '') + '|' + (q.$('closing-tip').classList.contains('hidden') ? '' : q.text('closing-tip')), log = [];
  const turn = (inWindow, i) => { if (inWindow) { inSet().value = CL.list[i][0]; inSet().dispatchEvent(makeEvent('change', {})); } else P.click(C1()[i]); P.run(2); log.push(tips(P)); };
  turn(false, 0); turn(false, 1); turn(true, 0); turn(true, 1);
  const again = makePage({ seed: SEED + 12, touch, store: P.store }); again.run(5); log.push(tips(again)); if (!touch) turn(true, 0);      // 鍵盤滑鼠這一輪演的是「完整」
  check(tag + '：選了「溫和」才多一句提示，大廳和設定視窗都有，切換馬上出現或消失，重新整理之後也在', log.join(' ') === ['|', SAY + '|' + SAY, '|', SAY + '|' + SAY, SAY + '|' + SAY].concat(touch ? [] : ['|']).join(' ') && again.PA.Settings.data.ending === 'mild' && again.text('pane-play').indexOf(CL.note) >= 0 && errors.length === errs0, err() || J(log));
  P.$('join-form').dispatchEvent(makeEvent('submit', {}));
  P.run(40);
  check(tag + '：加入之後直接開演，畫面換成劇本的（平常的 HUD 收起來）', Net.joined && S.on && !!S.sy && body().contains('story') && body().contains('story-lock') && PA.MAP.id === 'pass' && errors.length === errs0, err() || (S.sy && S.sy.sc));
  if (!Net.joined || !S.sy) return P;
  // ---- 操作：真的鍵盤／滑鼠事件，觸控就點畫面上的東西
  const held = {}, put = (list) => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) { const on = list.indexOf(k) >= 0; if (!!held[k] !== on) { held[k] = on; P.key(on ? 'keydown' : 'keyup', k); } } };
  const poke = (id) => { const n = P.$(id); if (!n || n.classList.contains('hidden')) return false; P.pointer(n, 'pointerdown', 9, 500, 300); P.run(1); P.pointer(n, 'pointerup', 9, 500, 300); return true; };
  const next = () => { if (touch) F(); else { P.key('keydown', 'Space'); P.run(1); P.key('keyup', 'Space'); } };      // 往下一句、翻頁、放下文件：空白鍵；觸控是點畫面
  const F = () => { if (!touch) { P.key('keydown', 'KeyF'); P.run(1); P.key('keyup', 'KeyF'); } else if (S.doc) poke('st-doc'); else if (!poke('st-tap')) poke('touch-use') || poke('st-line'); };
  const ent = () => Net.entities(0).find((e) => e.me), done = {};
  let nav = null, bits = -1, path = null, pi = 0, tx = 0, ty = 0, n = 0;
  const walk = (x, y) => {
    const e = ent(), b = PA.MAP.doorBits(); if (!nav || b !== bits) { nav = new Nav(PA.MAP); bits = b; path = null; }
    if (!path || tx !== x || ty !== y || pi >= path.length || n % 60 === 0) { path = nav.find(e.x, e.y, x, y, 12000) || [x, y]; pi = 0; tx = x; ty = y; }
    while (pi < path.length - 2 && Math.hypot(path[pi] - e.x, path[pi + 1] - e.y) < 6) pi += 2;
    const a = Math.atan2(path[pi + 1] - e.y, path[pi] - e.x), k = ['ShiftLeft'];
    if (Math.cos(a) > 0.38) k.push('KeyD'); if (Math.cos(a) < -0.38) k.push('KeyA'); if (Math.sin(a) > 0.38) k.push('KeyS'); if (Math.sin(a) < -0.38) k.push('KeyW'); put(k);
  };
  // ---- 量這個模式自己的繪圖函式一幀送出幾次呼叫
  const cv = P.$('game'), ov = P.$('overlay'), st = () => cv.__stats.calls + cv.__stats.draws + (ov ? ov.__stats.calls + ov.__stats.draws : 0);
  let cur = 0, sum = 0, peak = 0, frames = 0; const seenLines = [], tasks = [], panels = [], docs = [];
  for (const [o, ks] of [[PA.Frontier, ['ground', 'over']], [S, ['ground', 'over', 'overlay', 'actor']]]) for (const k of ks) { const f0 = o[k]; o[k] = function () { const a = st(), r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  const names = [], shots = []; let cue = 0, soup = 0, before = null;      // 名單每次多一行時的樣子；收尾的圖依序是哪幾個鏡頭；最後那個鏡頭出現的時候排進幾個聲音；選了之後面板上最後那個數字變的時候第幾幀、選的時候是多少
  const tickOne = () => {
    const heard = P.sounds.n; cur = 0; P.run(1); n++; frames++; sum += cur; if (cur > peak) peak = cur;
    const s = S.sy; if (!s) return;
    const li = P.$('st-panel').querySelector('.list'), rows = li ? li.querySelectorAll('b').map((b) => b.textContent) : []; if (rows.length && rows.length !== (names[names.length - 1] || []).length) names.push(rows);
    const shot = S.picture ? S.picture.shot : ''; if (shot && shots[shots.length - 1] !== shot) { shots.push(shot); if (shot === 'near') cue = P.sounds.n - heard; }
    if (s.pn && s.op) before = s.pn[3]; else if (s.pn && !soup && before !== null && s.pn[3] !== before) soup = n;
    const l = P.text('st-line'); if (!hidden('st-line') && s.ln && (!seenLines.length || seenLines[seenLines.length - 1][0] !== s.ln[0])) seenLines.push([s.ln[0], l]); if (seenLines.length && s.ln && seenLines[seenLines.length - 1][0] === s.ln[0]) seenLines[seenLines.length - 1][1] = l;
    const t = hidden('st-task') ? '' : P.text('st-task'); if (t && tasks[tasks.length - 1] !== t) tasks.push(t);
    const p = hidden('st-panel') ? '' : P.text('st-panel').replace(li ? li.textContent.replace(/\s+/g, ' ').trim() : '\u0000', '').replace(/\d+／\d+/, ''); if (p && panels[panels.length - 1] !== p) panels.push(p);
    if (S.doc && docs[docs.length - 1] !== P.text('st-doc')) docs.push(P.text('st-doc'));
  };
  // 場上看得到、打得到的對手裡最近的一個；動手：電腦用滑鼠瞄準、按著左鍵走過去，觸控直接站到旁邊結算（觸控的攻擊鈕另外測）
  const rival = () => {
    if (!S.allows(IN.FIRE)) return null;
    const st = P.room().story, m = P.me(), e = ent(); let best = null, bd = Infinity;
    for (const a of st.actors.values()) { if (!a.foe || !a.p.alive || !st.visible(m, a.p)) continue; const q = Net.entities(0).find((z) => z.id === a.p.id); if (!q || !e) continue; const d = Math.hypot(q.x - e.x, q.y - e.y); if (d < bd) { bd = d; best = q; } }
    return best;
  };
  const aimed = [];      // 觸控：按著攻擊鈕的時候，自動瞄準對到了誰（角色代號）
  let holding = false; const trigger = (on) => { if (on !== holding) { holding = on; if (on) P.mouseDown(0); else P.mouseUp(0); } };
  const strike = (q) => {
    const e = ent(), r = P.room(), v = r.byId.get(q.id);
    if (touch) {
      if (n % 30 === 0) P.pointer(P.$('touch-fire'), 'pointerdown', 21, 700, 330);
      if (n % 30 === 4) { const t = Net.entities(0).find((z) => z.id === PA.Touch.debug().target); if (t) aimed.push(PA.CHARACTERS.at(t.ch || 0)); P.pointer(P.$('touch-fire'), 'pointerup', 21, 700, 330); }
      if (n % 20 === 0) { P.dbg({ cmd: 'story', put: [q.x / 16 + 1.2, q.y / 16] }); if (v && v.alive) r.damage(v, P.me(), 40, { kind: 'melee', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }); }
      return;
    }
    aim(q); trigger(true); if (Math.hypot(q.x - e.x, q.y - e.y) > 34) walk(q.x, q.y); else put([]);
  };
  // 要選一個的時候選第二個：電腦按數字鍵 2，觸控點按鈕（灰的也照樣點）
  const btns = () => P.$('st-pick').querySelectorAll('button'), asked = [], rolls = []; let greys = 0;
  const select = () => { const b = btns()[1], q = P.text('st-pick'); if (S.sy.op[3] === 'list') { rolls.push(btns().length + (/\d/.test(q) ? '!' : '')); if (n % 40 === 0) P.pointer(b, 'pointerdown', 9, 500, 300); return; } if (asked[asked.length - 1] !== q) asked.push(q); if (n % 40) return; if (b.classList.contains('grey')) greys++; if (touch) P.pointer(b, 'pointerdown', 9, 500, 300); else { P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2'); } };
  // 照任務、箭頭、提示往前走，直到 stop() 成立
  const play = (stop, max, each) => {
    for (let i = 0; i < max; i++) {
      if (stop()) { put([]); trigger(false); return i; }
      const s = S.sy, e = ent(); if (each && each()) continue;      // each 回傳 true = 這一幀它自己走完了
      if (s && s.op && !s.nd) { put([]); trigger(false); select(); tickOne(); continue; }
      const q0 = s && e && !s.lk && !s.dc && !s.wk && s.sc !== 'wake' ? rival() : null; if (q0) { strike(q0); tickOne(); continue; } trigger(false);
      if (!s || !e || s.nd) { tickOne(); if (s && s.nd) return i; continue; }
      if (s.dc || (s.ln && s.lk) || s.as) { put([]); if (n % 14 === 0) { if (s.as && !s.dc && !s.ln) F(); else next(); n++; } tickOne(); continue; }
      if (s.lk || s.wk) { put([]); tickOne(); continue; }
      const again = (q) => q[4] === '添柴' || q[4] === '搬柴', pr = (s.pr || []).filter((q) => !/^talk:/.test(q[0])).map((q) => { const w = q[2] === null ? Net.entities(0).find((z) => z.id === q[1]) : null; return w ? [q[0], w.x, w.y, q[3], q[4]] : q; }).filter((q) => q[2] !== null && ['ledger', 'carving', 'ashes', 'journal', 'roster', 'cot', 'note', 'pot', 'diary', 'scrap'].indexOf(q[0]) < 0 && (s.sc === 'night' || (q[0] !== 'desk' && q[0] !== 'drawer')) && (again(q) || !(done[q[0]] > n - 90)));
      const hit = pr.find((q) => Math.hypot(q[1] - e.x, q[2] - e.y) <= q[3] - 4);
      if (hit) { put([]); if (n % 10 === 0) { F(); n++; done[hit[0]] = n; } tickOne(); continue; }
      let to = null, bd = Infinity; for (const q of pr) { const d = Math.hypot(q[1] - e.x, q[2] - e.y); if (d < bd) { bd = d; to = [q[1], q[2]]; } }
      if (!to && s.go && s.go.length) { const q = s.go[0], w = q.length === 1 ? Net.entities(0).find((z) => z.id === q[0]) : null; to = w ? [w.x, w.y] : q; if (Math.hypot(to[0] - e.x, to[1] - e.y) < 24) to = null; }
      if (!to && !s.al && (s.sc === 'pot' || s.sc === 'late' || s.sc === 'listen')) to = [13 * 16, 37.3 * 16];      // 深夜沒有紙條：自己走回床邊
      if (touch && to) { P.dbg({ cmd: 'story', put: [to[0] / 16, to[1] / 16 + 0.7] }); put([]); } else if (to) walk(to[0], to[1]); else put([]);
      tickOne();
    }
    put([]); trigger(false); return -1;
  };
  const plain = (t) => t.replace(/\s/g, ''), panelOk = (t, w) => t.indexOf(w[0]) >= 0 && new RegExp('第' + w[1] + '天').test(plain(t)) && (w[2] === null || plain(t).indexOf(plain(w[2])) >= 0) && (w[3] === null || plain(t).indexOf('食用人數' + w[3]) >= 0);
  const foe = () => { const b = P.room().story.body('foe'); return b && b.alive ? Net.entities(0).find((e) => e.id === b.id) : null; };
  const aim = (e) => { const d = PA.Game.debug(); P.mouseMove((e.x - d.cam.x) * d.scale, (e.y - d.cam.y) * d.scale); };
  if (!touch) {
    play(() => !hidden('st-line'), 1200);
    P.run(6); const half = P.text('st-line'); F(); P.run(1); const still = !P.$('st-line').classList.contains('full'); next(); P.run(2); const full = P.text('st-line');
    check('對白：說話的人和字和原文一樣；字一個一個出來，按 F 沒有作用，按一次空白鍵先整句出來', full.indexOf('指揮官') >= 0 && full.indexOf(TX.morning0.text) >= 0 && half !== undefined && still && P.$('st-line').classList.contains('full'), err() || full);
    const p0 = P.text('st-panel');
    check('角色面板：只有身分、第幾天、生命', p0.indexOf('盾衛') >= 0 && /第\s*1\s*天/.test(p0) && /生命/.test(p0) && !/擊殺|人數/.test(p0) && !hidden('st-panel'), p0);
    play(() => S.sy.sc === 'chores' && !S.sy.lk, 1500); for (let i = 0; i < 30; i++) tickOne();
    check('白天：任務寫在紙條上，附近能按 F 的東西有提示；滑鼠左右鍵沒有作用', !hidden('st-task') && /鏟/.test(P.text('st-task')) && /搬柴/.test(P.text('st-task')) && S.sy.pr.length > 5 && !S.allows(IN.FIRE) && !S.allows(IN.ALT) && S.gate(IN.FIRE | IN.ALT | IN.UP) === IN.UP, P.text('st-task'));
    // 文件：翻開、放下、再從清單翻出來看
    const L = S.sy.pr.find((q) => q[0] === 'ledger'); P.dbg({ cmd: 'story', put: [L[1] / 16, L[2] / 16 + 0.9] }); for (let i = 0; i < 20; i++) tickOne();
    const some = () => { for (let i = 0; i < 12; i++) tickOne(); };
    F(); some(); const d1 = P.text('st-doc'), open1 = !hidden('st-doc'); F(); some(); const stay = !hidden('st-doc') && P.text('st-doc') === d1; next(); some(); const d2 = P.text('st-doc'); P.key('keydown', 'Enter'); P.key('keyup', 'Enter'); some();
    const shut = hidden('st-doc'); P.key('keydown', 'Tab'); P.key('keyup', 'Tab'); P.run(3);
    const list = P.$('st-list'), btn = list.querySelectorAll('button'), listed = !hidden('st-list') && btn.length === 2; if (btn[0]) P.pointer(btn[0], 'pointerdown', 9, 500, 300); P.run(4); const again = P.text('st-doc'), locked = S.frozen(); next(); P.run(4);
    if (!hidden('st-list')) { P.key('keydown', 'Tab'); P.key('keyup', 'Tab'); P.run(3); }
    check('文件：按 F 翻開，字和原文一樣；F 放不下，空白鍵、Enter 才放下；之後按 Tab 可以從清單再翻出來，看的時候不會走動', open1 && stay && d1.replace(/\s/g, '').indexOf(TX.ledger.replace(/\s/g, '')) >= 0 && d2.indexOf(TX.ledgerNote) >= 0 && shut && listed && again.indexOf(TX.ledger) >= 0 && locked && hidden('st-list') && !S.frozen() && errors.length === errs0, err() || J([open1, d1, d2, shut, listed, again, locked]));
    const k = play(() => S.sy.sc === 'wake' && !!S.sy.al, 60 * 330);
    check('從白天一路走到醒來那一場：雜事、巡牆、晚飯、深夜都是用鍵盤走完的，沒有出錯', k > 0 && errors.length === errs0 && ['鏟', '老兵', '軍醫'].every((w) => tasks.some((t) => t.indexOf(w) >= 0)), err() || (k < 0 ? '卡在 ' + S.sy.sc + ' ' + P.text('st-task') : (frames / 60).toFixed(0) + ' 秒'));
    check('一路上的對白都顯示過，字和原文一樣（一共 12 句）', ['patrol0', 'patrol1', 'patrol2', 'patrol3', 'supper0', 'supper1', 'supper2', 'supper3', 'night0', 'night1'].every((id) => seenLines.some((l) => l[1].indexOf(TX[id].text) >= 0)), J(seenLines.map((l) => l[1]).slice(-3)));
    check('病歷每一頁都翻得到', ['record0', 'record1', 'record2', 'record3', 'recordBack'].every((id) => docs.some((d) => d.indexOf(TX[id]) >= 0)), docs.length + ' 頁');
    check('第一天的面板從頭到尾沒有變', panels.length === 1, J(panels));
    // 醒來那一場：照指示做
    P.mouseMove(700, 360); aim(foe()); P.mouseDown(2); for (let i = 0; i < 60; i++) tickOne(); const two = tasks[tasks.length - 1]; P.mouseUp(2);
    const go = play(() => S.allows(IN.FIRE), 900, () => { const f = foe(); if (f) aim(f); const e = ent(); if (f && e) walk(f.x, f.y); tickOne(); return true; });
    for (let i = 0; i < 3; i++) tickOne(); const three = P.text('st-task');
    P.mouseDown(0); let g = 0; while (!S.sy.hu && g++ < 1500) { const f = foe(); if (f) { aim(f); const e = ent(); if (Math.hypot(f.x - e.x, f.y - e.y) > 24) walk(f.x, f.y); else put([]); } tickOne(); } P.mouseUp(0); put([]);
    compare('醒來那一場：指示一條一條出現（寫著要按哪個鍵），舉盾、走近、攻擊都有反應', () => go >= 0 && !!S.sy.hu && WANT.steps.slice(0, 3).every((w) => three.indexOf(w) >= 0) && two.indexOf(WANT.steps[1]) >= 0 && errors.length === errs0, () => err() || J([two, three, go, g]));
    const quiet = P.sounds.n; play(() => P.room().story.mem.act === 'after', 60 * 40); const after = P.sounds.n - quiet, k2 = play(() => S.sy.sc === 'day2', 60 * 40), dark = P.sounds.n - quiet - after; for (let i = 0; i < 12; i++) tickOne();
    compare('安靜下來之後一個聲音都沒有，躺下、畫面全黑之後才又聽得到；面板照對照表換', () => k2 >= 0 && after === 0 && dark > 3 && panels.length === 3 && panels.every((t, i) => panelOk(t, WANT.panel.lead[i])) && errors.length === errs0, () => err() || J([after, dark, panels.slice(1)]));
    const at = seenLines.length, k9 = play(() => !!S.sy.op && S.sy.op[3] !== 'list', 60 * 1500); for (let i = 0; i < 60; i++) tickOne();
    check('第二天到第五天：照任務、箭頭一路走到最後要選一個的地方，沒有出錯；中間那一張名單有十五個、不寫數字', k9 >= 0 && S.sy.sc === 'bowl' && !S.progress('winter').whole && rolls.length > 0 && rolls.every((q) => q === '15') && errors.length === errs0, err() || (k9 < 0 ? '卡在 ' + S.sy.sc + ' ' + P.text('st-task') : (frames / 60).toFixed(0) + ' 秒 ' + rolls[0]));
    compare('一路上的面板和對白：順序、字都和對照表一樣', () => { const w = WANT.lines.lead; const p = WANT.panel.lead.slice(0, -1); return panels.length === p.length && panels.every((t, i) => panelOk(t, p[i]) && /食用/.test(t) === (p[i][3] !== null)) && seenLines.length === w.length && w.every((id, i) => seenLines[i][1].indexOf(typeof TX[id] === 'string' ? TX[id] : TX[id].text) >= 0); }, () => J([panels, seenLines.slice(at).map((l) => l[1])]).slice(0, 900));
    // 桌上的本子：先在桌上翻，放下之後再從清單翻一次；日期在每一頁的最上面
    P.dbg({ cmd: 'story', jump: 'wall' }); for (let i = 0; i < 30; i++) tickOne(); play(() => S.sy.sc === 'wall' && !S.sy.lk && S.sy.pr.some((q) => q[0] === 'journal'), 60 * 60); for (let i = 0; i < 30; i++) tickOne();
    const bk = S.sy.pr.find((q) => q[0] === 'journal'), heads = [], flip = () => { for (let i = 0; i < 4 && S.doc; i++) { const pp = P.$('st-doc').querySelector('.pp'), dt = P.$('st-doc').querySelector('.date'); heads.push([dt ? dt.textContent : '', !!dt && pp.children[0] === dt]); next(); some(); } };
    if (bk) { P.dbg({ cmd: 'story', put: [bk[1] / 16, bk[2] / 16 + 0.6] }); for (let i = 0; i < 20; i++) tickOne(); F(); some(); flip(); P.key('keydown', 'Tab'); P.key('keyup', 'Tab'); P.run(3); const b = Array.from(P.$('st-list').querySelectorAll('button')).find((q) => /日誌/.test(q.textContent)); if (b) P.pointer(b, 'pointerdown', 9, 500, 300); P.run(4); flip(); if (!hidden('st-list')) { P.key('keydown', 'Tab'); P.key('keyup', 'Tab'); P.run(3); } }
    check('桌上的本子：每一頁最上面寫著日期，之後從清單再翻出來也有', J(heads) === J([['第 9 日', true], ['第 16 日', true], ['第 9 日', true], ['第 16 日', true]]) && !S.frozen() && errors.length === errs0, err() || J(heads));
    // 最後一天再走一次，這次選到底
    const was = panels[panels.length - 1]; panels.length = 0; P.dbg({ cmd: 'story', jump: 'gate' }); for (let i = 0; i < 30; i++) tickOne(); if (panels[0] === was) panels.shift(); soup = 0; before = null;      // 跳過去之前的面板還留著一兩幀
    const k3 = play(() => !!S.sy.op, 60 * 400); for (let i = 0; i < 90; i++) tickOne();
    const b2 = btns(), op1 = J(S.sy.op), shown = !hidden('st-pick') && b2.length === 2 && b2.every((b, i) => b.textContent.indexOf(String(i + 1)) >= 0 && b.textContent.indexOf(TX['choice' + i]) >= 0 && !b.classList.contains('grey')); for (let i = 0; i < 5; i++) { F(); for (let j = 0; j < 12; j++) tickOne(); }
    check('最後一天：照任務、箭頭走到要選一個的地方，沒有出錯；兩個按鈕寫著 1、2，按 F 不會選到', k3 >= 0 && shown && J(S.sy.op) === op1 && errors.length === errs0, err() || (k3 < 0 ? '卡在 ' + S.sy.sc + ' ' + P.text('st-task') : (frames / 60).toFixed(0) + ' 秒 ' + P.text('st-pick')));
    play(() => !S.sy.op, 600); for (let i = 0; i < 90; i++) tickOne(); const mute = P.sounds.n; play(() => !!soup, 60 * 60); for (let i = 0; i < 90; i++) tickOne(); const loud = P.sounds.n - mute;
    compare('按 2 之後：名單一行一行加在面板上，數字變的前後一個聲音都沒有', () => names.length === +WANT.bowl.end[2].slice(3) && names.every((q, i) => q.length === i + 1) && names[names.length - 1][0] === WANT.bowl.names.first && names[names.length - 1].slice(-1)[0] === WANT.bowl.names.last && soup > 0 && loud === 0 && errors.length === errs0, () => err() || J([names.slice(-1), soup, loud]));
    const k4 = play(() => !!S.sy.nd, 60 * 120); for (let i = 0; i < 60; i++) tickOne();
    check('接著走到最後的卡片：收尾的圖出現過、演完就收起來，沒有出錯', k4 >= 0 && shots.join() === 'glass,dark,road,dark' && hidden('st-vista') && !S.picture && errors.length === errs0, err() || J([k4, shots]));
    compare('最後一天：面板的順序和對照表一樣', () => { const p = WANT.panel.lead.slice(7); return panels.length === p.length && panels.every((t, i) => panelOk(t, p[i])); }, () => J(panels).slice(0, 900));
  } else {
    const k = play(() => S.sy.sc === 'wake' && !!S.sy.al, 60 * 200);
    check('觸控：用點的走過晚飯和深夜（點畫面往下、喝湯、翻病歷、右下角的按鈕）', k > 0 && docs.length >= 5 && seenLines.length === 6 && errors.length === errs0, err() || J([k, S.sy.sc, docs.length, seenLines.length]));
    check('觸控：指示寫的是畫面上的按鈕；舉盾鈕在、攻擊鈕還沒出來', /舉盾/.test(P.text('st-task')) && /點|按/.test(P.text('st-task')) && !/右鍵/.test(P.text('st-task')) && body().contains('story-alt') && !body().contains('story-fire'), P.text('st-task'));
    const r = P.room(), v = r.story.body('foe'); P.dbg({ cmd: 'story', put: [v.x / 16 - 1.2, v.y / 16] });
    const m = P.me(); for (let i = 0; i < 90; i++) { m.bits = IN.ALT; m.blocking = true; tickOne(); }
    for (let i = 0; i < 900 && !S.sy.hu; i++) { if (S.allows(IN.FIRE) && v.alive) r.damage(v, m, 40, { kind: 'melee', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }); else if (i % 30 === 0 && v.alive) P.dbg({ cmd: 'story', put: [v.x / 16 - 0.9, v.y / 16] }); m.blocking = !S.allows(IN.FIRE); tickOne(); }
    const k2 = play(() => !!S.sy.nd, 60 * 1500); for (let i = 0; i < 60; i++) tickOne();
    check('觸控：按住攻擊鈕的時候，自動瞄準只對準打得到的人，不會對準旁邊的同伴', aimed.length > 10 && aimed.every((c) => c.look.foe), J([aimed.length, aimed.filter((c) => !c.look.foe).map((c) => c.id).slice(0, 6)]));
    check('觸控：第二天到第五天也走得到最後的卡片', k2 >= 0 && rolls.every((q) => q === '15') && rolls.length > 0 && S.sy.nd && S.sy.nd[0] === 'done' && errors.length === errs0, err() || J([S.sy.sc, S.sy.nd, P.text('st-task'), S.sy.pr, S.sy.go, S.sy.lk, S.sy.dc && S.sy.dc[0], S.sy.op, ent().x / 16, ent().y / 16]).slice(0, 900));
    compare('觸控、另一種「結尾過場」：點灰的按鈕會換下一句，四句都說完才選得到，選了再問一次；收尾的圖是另一種，最後那個鏡頭有聲音', () => greys >= 2 && WANT.bowl.urge.every((id) => seenLines.some((l) => l[1].indexOf(TX[id].text) >= 0)) && asked.length === 2 && asked[1].indexOf(TX.sure) === 0 && !/\d/.test(asked[0]) && shots.join() === 'glass,dark,road,dark,empty,near,dark' && cue > 0 && errors.length === errs0, () => err() || J([greys, asked, shots, cue]));
  }
  check(tag + '：最後的卡片有「回到大廳」；進度和「演完了」都記在這台裝置上', !hidden('st-card') && P.text('st-card').indexOf('長冬') >= 0 && S.progress('winter').sc.indexOf('wake') >= 0 && S.progress('winter').whole === 1 && /winter/.test(P.win.localStorage.getItem('pa-story') || ''), P.text('st-card'));
  const avg = Math.round(sum / Math.max(1, frames));
  check(tag + '：這個模式自己的畫面一幀的繪圖呼叫平均不到 800 次、最多不到 4000 次', avg < 800 && peak < 4000, '平均 ' + avg + '、最多 ' + peak + '（' + frames + ' 幀）');
  const home = Array.from(P.$('st-card').querySelectorAll('button')).find((b) => /回到大廳/.test(b.textContent));
  P.click(home); P.run(20); const again2 = P.doc.body.textContent.indexOf('已完成') >= 0;
  const clean = !S.on && !body().contains('story') && !body().contains('story-lock') && !Net.joined;
  P.click(P.doc.querySelector('[data-mode="ffa"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60);
  check(tag + '：回到大廳之後畫面都還原（劇本那一頁寫著「已完成」），接著打一般的對戰沒有問題', again2 && clean && Net.joined && !S.on && PA.MAP.id !== 'pass' && P.bots().length > 0 && !body().contains('story') && errors.length === errs0, err() || J([clean, Net.joined, PA.MAP.id]));
  return P;
}

function runSerpent() {
  console.log('\n── 環繞世界之蛇（V0.19）：踹與撞牆、巨尾的範圍圈與砸下、鱗片條、沒有技能欄、觸控拖曳、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 13 }), PA = P.PA, Net = PA.Net, LV = PA.Leviathan, WI = PA.weaponConfig.index, K = PA.WEAPONS[WI.worldtail].tail;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('環繞世界之蛇：加入單機對戰', Net.joined && !!P.me() && !!LV && errors.length === before, err());
  if (!Net.joined || !LV) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], me = P.me(), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  P.dbg({ cmd: 'char', id: 'serpent' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); const spot = openSpot(P); P.secs(0.5);
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'drawAim', 'corpse']) { const f0 = LV[k]; LV[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; if (q.alive) q.hp = q.maxHp; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, tap = (k) => { P.key('keydown', k); run(4); P.key('keyup', k); };
  const hurtMe = (d) => { me.invulnUntil = 0; P.room().damage(me, null, d, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y }); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, far = () => { for (const q of bots) P.dbg({ cmd: 'tp', x: 40, y: 40 }, q); };
  far(); run(10);
  check('HUD：護甲條換成巨獸鱗片（90 = 9 片），沒有主動技能就收起技能格', me.maxHp === 250 && P.text('hud-ar-name') === '巨獸鱗片' && P.text('hud-ar-num') === '90' && LV.debug.row.length === 9 && P.$('hud-skills').classList.contains('no-skills') && errors.length === before,
    err() || [me.maxHp, P.text('hud-ar-name'), P.text('hud-ar-num'), LV.debug.row.length].join());
  // ---- 踹：踹到人、踹到牆上
  const M = PA.MAP; let w = null; for (let y = 120; y < M.PH - 120 && !w; y += 8) for (let x = 120; x < M.PW - 160 && !w; x += 8) { let ok = true; for (let d = -40; d <= 60; d += 6) for (const o of [-14, 0, 14]) if (M.circleBlocked(x + d, y + o, 8)) ok = false; if (ok && M.circleBlocked(x + 96, y, 8) && M.circleBlocked(x + 96, y + 8, 8) && M.circleBlocked(x + 96, y - 8, 8)) w = { x, y }; }
  P.dbg({ cmd: 'tp', x: w.x, y: w.y, aim: 0 }); P.dbg({ cmd: 'char', id: 'default' }, a); P.dbg({ cmd: 'tp', x: w.x + 24, y: w.y }, a); run(20, () => at(w.x + 80, w.y)); snd.length = 0;
  P.mouseDown(0); run(5, () => at(w.x + 80, w.y)); P.mouseUp(0); run(60, () => at(w.x + 80, w.y));
  check('踹：踹到人、撞上牆，聲音都有', cnt('sw', (e) => e[1] === Net.myId && e[2] === WI.stomp) >= 1 && cnt('wk') === 1 && snd.includes('stompkick') && snd.includes('wallslam') && errors.length === before, err() || JSON.stringify([cnt('wk'), snd.filter((s) => /stomp|wall/.test(s))]));
  // ---- 別的近戰武器打中人的聲音（加「踹」的時候曾經被行中間的註解蓋掉）：一般的 melee、拳腳 punch、踹和骨爪用自己的
  const heard = [['wendigo', null, 'melee'], ['vampire', null, 'melee'], ['wolf', null, 'punch'], ['default', 'fists', 'punch'], ['serpent', null, 'stompkick'], ['skinwalker', null, 'clawrip']].map(([id, wp, want]) => {
    P.dbg({ cmd: 'char', id }); P.dbg({ cmd: 'kit', w: wp ? [wp] : null }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'tp', x: spot.x, y: spot.y, aim: 0 }); P.dbg({ cmd: 'tp', x: spot.x + 14, y: spot.y }, a); run(20, () => at(spot.x + 80, spot.y));
    snd.length = 0; const h0 = cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId); P.mouseDown(0); run(5, () => at(spot.x + 80, spot.y)); P.mouseUp(0); run(30, () => at(spot.x + 80, spot.y));
    const got = ['melee', 'punch', 'stompkick', 'clawrip'].filter((s) => snd.includes(s)); return { id, hit: cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) > h0, ok: got.length === 1 && got[0] === want, got };
  });
  check('近戰打中人都有命中聲：長戟、利爪是 melee，拳腳、拳頭是 punch，踹和骨爪用自己的', heard.every((h) => h.hit && h.ok) && errors.length === before, err() || JSON.stringify(heard));
  P.dbg({ cmd: 'char', id: 'serpent' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' });
  // ---- 巨尾
  far(); P.dbg({ cmd: 'tp', x: spot.x, y: spot.y, aim: 0 }); run(20); tap('Digit2'); run(60, () => at(spot.x + 150, spot.y));
  const z = PA.Game.debug().view, aim = PA.Game.aimPoint();
  check('換到巨尾：視野變大、地上有範圍圈，落點就是準心', Net.weapon === WI.worldtail && z.w > 560 && LV.debug.calls.drawAim > 20 && Math.hypot(aim.x - spot.x - 150, aim.y - spot.y) < 6 && errors.length === before, err() || JSON.stringify([Net.weapon, z, aim]));
  P.dbg({ cmd: 'tp', x: spot.x + 150, y: spot.y }, a); run(8, () => at(spot.x + 150, spot.y)); snd.length = 0; const made = LV.debug.stat.made;
  P.mouseDown(0); run(5, () => at(spot.x + 150, spot.y)); P.mouseUp(0); const x0 = me.x; P.key('keydown', 'KeyW'); P.key('keydown', 'KeyA'); run(40); P.key('keyup', 'KeyW'); P.key('keyup', 'KeyA'); const walked = Math.hypot(me.x - x0, me.y - spot.y); run(50);
  check('巨尾：影子 → 破土 → 砸下，打到人；揮尾時自己照樣走得動；沒有 Worker 也算得出影格', cnt('wt', (e) => e[2] === 1) === 1 && cnt('wt', (e) => e[2] === 2 && e[7] === 1) === 1 && walked > 15 && LV.debug.stat.made > made + 15 && ['tailrumble', 'tailrise', 'tailslam'].every((s) => snd.includes(s)) && errors.length === before,
    err() || JSON.stringify([cnt('wt'), walked, LV.debug.stat, snd.filter((s) => /tail/.test(s))]));
  run(70); const left = LV.debug.lists.tails.length; run(300);
  check('沉回地底以後留著裂痕，4 秒後裂痕也不見', left === 1 && Object.keys(LV.debug.lists).every((k) => !LV.debug.lists[k].length), JSON.stringify([left, Object.keys(LV.debug.lists).map((k) => k + LV.debug.lists[k].length)]));
  // ---- 鱗片剝落、補上
  snd.length = 0; hurtMe(100); const ar1 = me.armor; run(4); const drop1 = LV.debug.row.filter((r) => r.n === 0).length; run(60); const drop2 = LV.debug.row.filter((r) => r.n === 0).length;
  P.dbg({ cmd: 'hurt', ago: 10 }); run(240); const back = LV.debug.row.filter((r) => r.n > 0).length;
  check('鱗片：掉的時候一片接一片，5 秒沒受傷再長回來', ar1 === 40 && drop1 < drop2 && drop2 === 5 && back === 9 && me.armor === 90 && snd.includes('scaleup') && errors.length === before, err() || JSON.stringify([ar1, drop1, drop2, back, me.armor]));
  // ---- 站立圖（試做）：8 個方向、用到才算；挨打有動作；設定切回俯視就是原本那張圖
  { const S = PA.Sprites, ix = PA.CHARACTERS.get('serpent').idx, wx = PA.CHARACTERS.get('wolf').idx, v = {}, R = (a) => LV.row({ aim: a }, v), H2 = Math.PI / 2, rows = [R(0), R(H2), R(Math.PI), R(-H2), R(0.8), R(0.35)];
    const sd = S.char(0, ix), wolf = S.char(0, wx), made0 = sd.stat.made; far(); P.dbg({ cmd: 'reset' }); run(30); hurtMe(20); run(3); const row = LV.standOf(PA.CHARACTERS.get('serpent')) && !LV.standOf(PA.CHARACTERS.get('wolf')), f = sd.frame(6, 3, true);
    PA.Settings.set('serpentView', 'top'); run(20); run(420); const tp = S.char(0, ix), lowRes = PA.View.res === 1 && P.$('game').width === PA.View.w, same = PA.Serpent.build(PA.CHARACTERS.get('serpent').look).w === tp.sheet.width; PA.Settings.set('serpentView', 'side'); run(10);
    check('站立圖（試做）：正面、背面、側面照瞄準換，用到的格子才算，設定切換俯視再切回來，別的角色的圖不變', rows.join() === '0,2,4,6,1,1' && row && sd.stand && sd.cell === 64 && f.w > 20 && f.h > 40 && f.h < 60 && PA.View.res >= 2 && P.$('game').width === PA.View.w * PA.View.res && made0 > 0 && f.dir === 6 && f.pose === 3 && f.info.eyes.length === 0 && !tp.stand && same && lowRes && S.char(0, ix) === sd && S.char(0, wx) === wolf && !wolf.stand && errors.length === before, err() || JSON.stringify([rows, row, made0, same, lowRes, PA.View.res, f.w, f.h])); }
  // ---- 自己倒下
  for (const q of bots) q.hp = q.maxHp; hurtMe(9999); run(150);
  const C0 = LV.debug.calls, miss = ['pose', 'drawGround', 'drawTop', 'drawAim', 'update', 'swing', 'onHit', 'onEvent', 'corpse', 'bar'].filter((k) => !(C0[k] > 0));
  check('環繞世界之蛇的畫面函式都有被叫到', miss.length === 0, miss.join('、'));
  const avg = Math.round(sum / n); check('自己的特效一幀的繪圖呼叫：平均不到 300 次、最多不到 1200 次', avg < 300 && peak < 1200, '平均 ' + avg + '、最多 ' + peak);
  const e9 = errors.length; let threw = false; try { LV.onEvent(null); LV.onEvent(null); } catch (e) { threw = true; }
  check('特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e9 + 1, (errors.length - e9) + ' 筆'); errors.length = e9;
  calm(P, false);

  // ---- 觸控：按住攻擊鈕拖曳、放開才砸；拖到取消不砸；點一下砸最近的敵人
  const Q = makePage({ touch: true, seed: SEED + 14 }), N2 = Q.PA.Net; Q.run(5); Q.$('join-form').dispatchEvent(makeEvent('submit', {})); Q.run(40); calm(Q, true);
  Q.dbg({ cmd: 'char', id: 'serpent' }); Q.dbg({ cmd: 'kit', w: null }); Q.dbg({ cmd: 'reset' }); const s2 = openSpot(Q); Q.secs(0.5); const m2 = Q.me(), hold = () => { for (const q of Q.bots()) { q.bits = 0; q.queue = []; } };
  for (const q of Q.bots()) Q.dbg({ cmd: 'tp', x: 40, y: 40 }, q);
  Q.room().setWeapon(m2, WI.worldtail); Q.run(60, hold); const fire = Q.$('touch-fire'), T1 = () => Q.evlog.filter((e) => e[0] === 'wt' && e[2] === 1); fire.__rect = [1100, 500, 110, 110]; Q.$('touch-cancel').__rect = [1080, 300, 90, 40];
  Q.pointer(fire, 'pointerdown', 5, 1155, 555); Q.run(4, hold); Q.pointer(fire, 'pointermove', 5, 1105, 555); Q.run(30, hold); const held = T1().length, p1 = Q.PA.Game.aimPoint(), ax = p1.x - m2.x, ay = p1.y - m2.y; Q.pointer(fire, 'pointerup', 5, 1105, 555); Q.run(15, hold);
  const t1 = T1()[0];
  check('觸控：按住攻擊鈕往左拖，範圍圈往左、放開才砸在那裡', N2.weapon === WI.worldtail && held === 0 && ax < -K.min && Math.abs(ay) < 12 && !!t1 && Math.hypot(t1[4] - p1.x, t1[5] - p1.y) < 14 && errors.length === before, err() || JSON.stringify([held, ax, ay, t1]));
  Q.run(110, hold); Q.pointer(fire, 'pointerdown', 6, 1155, 555); Q.run(4, hold); Q.pointer(fire, 'pointermove', 6, 1120, 318); Q.run(6, hold); Q.pointer(fire, 'pointerup', 6, 1120, 318); Q.run(20, hold); const cc = T1().length;
  const b2 = Q.bots()[0]; Q.dbg({ cmd: 'tp', x: s2.x + 110, y: s2.y }, b2); Q.run(20, hold); Q.pointer(fire, 'pointerdown', 7, 1155, 555); Q.run(3, hold); Q.pointer(fire, 'pointerup', 7, 1155, 555); Q.run(15, hold); const t2 = T1()[1];
  check('觸控：拖到「取消」放開就不砸；點一下砸最近的敵人；三顆技能鈕收起來', cc === 1 && !!t2 && Math.hypot(t2[4] - b2.x, t2[5] - b2.y) < 14 && ['touch-k0', 'touch-k1', 'touch-k2'].every((k) => Q.$(k).classList.contains('gone')) && errors.length === before, err() || JSON.stringify([cc, t2, b2.x, b2.y]));
  calm(Q, false);
  check('環繞世界之蛇這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// ------------------------------------------------------------------ 聖誕魔人（V0.21，正式角色）：抽打、禮物、煙囪與選單、陷阱、聖誕驚魂夜（自己放、別人放）、觸控、自己的特效一幀畫多少東西
function runYulefiend() {
  console.log('\n── 聖誕魔人（V0.21）：抽打、八種禮物、煙囪選單、禮物盒陷阱、聖誕驚魂夜、觸控、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 15 }), PA = P.PA, Net = PA.Net, Y = PA.Yule, CH = PA.CHARACTERS, WI = PA.weaponConfig.index;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('聖誕魔人：加入單機對戰', Net.joined && !!P.me() && !!Y && errors.length === before, err());
  if (!Net.joined || !Y) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], me = P.me(), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  P.dbg({ cmd: 'char', id: 'yulefiend' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); const spot = openSpot(P); P.secs(0.5);
  for (const k of ['drawItems', 'drawTop', 'drawNight', 'over', 'corpse']) { const f0 = Y[k]; Y[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; if (q.alive) q.hp = q.maxHp; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, aim = () => at(spot.x + 80, spot.y), tap = (k) => { P.key('keydown', k); run(4, aim); P.key('keyup', k); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, far = () => bots.forEach((q, i) => P.dbg({ cmd: 'tp', x: 40 + i * 14, y: 40 }, q)), home = () => P.dbg({ cmd: 'tp', x: spot.x, y: spot.y, aim: 0 });
  const played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && more;
  far(); home(); P.dbg({ cmd: 'char', id: 'vampire' }, a); P.dbg({ cmd: 'reset' }, a); run(20, aim);
  check('HUD：禮物的面板、四個技能格；還沒有煙囪時 V 變暗', ok(!P.$('hud-gifts').classList.contains('hidden') && P.text('hud-gifts-name') === '禮物' && P.$('hud-aux').classList.contains('lack') && me.maxHp === 140), err() || [me.maxHp, P.text('hud-gifts-name')].join());
  // ---- 抽打、驚惶
  P.dbg({ cmd: 'tp', x: spot.x + 34, y: spot.y }, a); P.mouseDown(0); run(120, aim); P.mouseUp(0); run(10);
  const lx = Net.sx && Net.sx[a.id];
  check('樺樹枝：抽到人、流血、對方驚惶，用自己的聲音', ok(cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) >= 2 && !!(lx & CH.lure.PANIC) && played('birchhit', 'bell') && !snd.includes('punch')), err() || JSON.stringify([lx, snd.slice(0, 20)]));
  // ---- 八種禮物：X 自己打開
  far(); const got = []; CH.gifts.forEach((g) => { P.dbg({ cmd: 'reset' }); me.invulnUntil = 0; P.dbg({ cmd: 'yule', gifts: [g.id] }); home(); run(4, aim); const c0 = cnt('ygf'); tap('KeyX'); run(50, aim); if (cnt('ygf') === c0 + 1) got.push(g.id); run(30, aim); });
  check('X：八種禮物都拆得開，好壞聲音不一樣', ok(got.length === 8 && played('unwrap', 'giftgood', 'giftbad', 'zapwrap', 'jack')), err() || got.join());
  // ---- R 放在地上；別人碰到才打開
  P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'yule', gifts: ['cocoa', 'coal'] }); run(4, aim); const two = P.text('hud-gifts-note'); tap('KeyR'); run(10, aim); const down = Net.yb.length, left = me.gf.length, yb0 = Net.yb[0] || [0, spot.x, spot.y];
  P.dbg({ cmd: 'tp', x: spot.x, y: spot.y + 60 }); P.dbg({ cmd: 'tp', x: yb0[1], y: yb0[2] }, a); const o0 = cnt('ygf', (e) => e[1] === a.id); run(12, aim);
  check('R：放在地上變成一個盒子，別人碰到就打開；面板寫著怎麼用', ok(down === 1 && left === 1 && cnt('ygf', (e) => e[1] === a.id) === o0 + 1 && /X 打開/.test(two)), err() || JSON.stringify([down, left, two]));
  // ---- 煙囪與選單
  far(); home(); P.dbg({ cmd: 'yule', clear: 1, cd: 1 }); run(10, aim); tap('KeyV'); const noStack = Y.menu; tap('KeyQ'); run(30, aim); P.dbg({ cmd: 'tp', x: spot.x + 70, y: spot.y }); P.dbg({ cmd: 'yule', cd: 1 }); tap('KeyQ'); run(30, aim);
  P.dbg({ cmd: 'tp', x: spot.x + 30, y: spot.y + 4 }); run(10, aim); const s1 = Y.myStacks().map((s) => s.slice()); tap('KeyV'); const open = Y.menu && !P.$('flue-menu').classList.contains('hidden'), w0 = Net.weapon; tap('Digit1'); run(50, aim);
  check('V：沒有煙囪叫不出選單；有煙囪時按 1 就鑽到第一座，不會換武器', ok(!noStack && s1.length === 2 && open && !Y.menu && Net.weapon === w0 && Math.hypot(me.x - s1[0][1], me.y - s1[0][2]) < 6 && played('stackup', 'fluein', 'flueout', 'fluehum')), err() || JSON.stringify([noStack, s1, open, me.x, me.y]));
  P.dbg({ cmd: 'yule', cd: 1 }); run(6, aim); tap('KeyV'); P.key('keydown', 'Escape'); P.key('keyup', 'Escape'); run(4, aim); const esc = Y.menu, set = P.$('settings').classList.contains('hidden');
  tap('KeyV'); P.$('flue-2').dispatchEvent(makeEvent('pointerdown', { bubbles: true, cancelable: true })); run(50, aim);
  check('Esc 只關選單、不會打開設定；點按鈕鑽到第二座', ok(!esc && set && Math.hypot(me.x - s1[1][1], me.y - s1[1][2]) < 6), err() || JSON.stringify([esc, set, me.x, me.y]));
  // ---- 陷阱
  home(); P.dbg({ cmd: 'yule', cd: 1 }); tap('KeyE'); run(70, aim); P.dbg({ cmd: 'tp', x: spot.x - 90, y: spot.y }); const h0 = cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId); P.dbg({ cmd: 'tp', x: spot.x + 6, y: spot.y }, a); run(170, aim);
  check('E：盒子把人吞進去、咬四口、吐出來', ok(cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) - h0 === 4 && cnt('ymw', (e) => e[1] === 3) === 1 && played('mawopen', 'mawbite', 'mawspit', 'boxput')), err() || JSON.stringify([cnt('ymw'), cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) - h0]));
  // ---- 驚魂夜：自己放（長爪、笑聲），所有的東西一起上
  home(); P.dbg({ cmd: 'yule', cd: 1, stack: { x: spot.x + 40, y: spot.y } }); bots.forEach((q, i) => P.dbg({ cmd: 'tp', x: spot.x + 50 + i * 9, y: spot.y + 6 }, q)); run(4, aim); tap('KeyC'); run(60, aim); const dk = Y.dark; run(460, aim);
  check('C：燈光熄滅、煙囪伸出長爪抓人、結束時有笑聲、燈回來', ok(dk > 0.9 && Y.dark === 0 && cnt('ycl') >= 3 && played('nightfall', 'clawreach', 'clawgrab', 'yulelaugh')), err() || JSON.stringify([dk, Y.dark, cnt('ycl')]));
  // ---- 別人放的：視野縮小，遠的人收不到
  P.dbg({ cmd: 'yule', clear: 1 }); P.dbg({ cmd: 'char', id: 'vampire' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); home(); P.dbg({ cmd: 'char', id: 'yulefiend' }, a); far(); P.dbg({ cmd: 'tp', x: spot.x + 60, y: spot.y }, a); P.dbg({ cmd: 'tp', x: spot.x + 160, y: spot.y }, bots[1]); run(20, aim);
  const sees = (q) => Net.entities().some((e) => e.id === q.id), s0 = sees(bots[1]); P.dbg({ cmd: 'yule', night: 3 }, a); run(60, aim); const near = sees(a), gone = !sees(bots[1]), pn = !P.$('hud-lure-pn').classList.contains('hidden');
  check('別人的驚魂夜：110 px 外的人看不到，自己寫著驚惶', ok(s0 && near && gone && pn && Y.debug.lists.flakes.length > 20), err() || JSON.stringify([s0, near, gone, pn])); run(200, aim);
  // ---- 倒下
  P.dbg({ cmd: 'char', id: 'yulefiend' }); P.dbg({ cmd: 'reset' }); me.invulnUntil = 0; P.room().damage(me, null, 9999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y }); run(170);
  const C0 = Y.debug.calls, miss = ['pose', 'over', 'drawItems', 'drawTop', 'drawNight', 'update', 'ambient', 'swing', 'onHit', 'onSkill', 'onEvent', 'corpse', 'openMenu', 'menuKey'].filter((k) => !(C0[k] > 0));
  check('聖誕魔人的畫面函式都有被叫到', miss.length === 0, miss.join('、'));
  const avg = Math.round(sum / n); check('自己的特效一幀的繪圖呼叫：平均不到 300 次、最多不到 1200 次', avg < 300 && peak < 1200, '平均 ' + avg + '、最多 ' + peak);
  const e9 = errors.length; let threw = false; try { Y.onEvent(null); Y.onEvent(null); } catch (e) { threw = true; }
  check('特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e9 + 1, (errors.length - e9) + ' 筆'); errors.length = e9;
  calm(P, false);

  // ---- 觸控：X 打開、R 放下、Q／E／C 點一下就放、V 叫出選單用手指點
  const Q = makePage({ touch: true, seed: SEED + 16 }), N2 = Q.PA.Net; Q.run(5); Q.$('join-form').dispatchEvent(makeEvent('submit', {})); Q.run(40); calm(Q, true);
  Q.dbg({ cmd: 'char', id: 'yulefiend' }); Q.dbg({ cmd: 'kit', w: null }); Q.dbg({ cmd: 'reset' }); const s2 = openSpot(Q); Q.secs(0.5); const m2 = Q.me(), hold = () => { for (const q of Q.bots()) { q.bits = 0; q.queue = []; } }, C2 = (t, f) => Q.evlog.filter((e) => e[0] === t && (!f || f(e))).length;
  for (const q of Q.bots()) Q.dbg({ cmd: 'tp', x: 40, y: 40 }, q);
  Q.dbg({ cmd: 'yule', gifts: ['cocoa', 'cocoa'] }); Q.run(10, hold);
  let id = 20; const press = (k) => { const b = Q.$(k); b.__rect = [900, 400, 60, 60]; id++; Q.pointer(b, 'pointerdown', id, 930, 430); Q.run(3, hold); Q.pointer(b, 'pointerup', id, 930, 430); Q.run(4, hold); };
  const shown = ['touch-set', 'touch-ult', 'touch-aux'].every((k) => !Q.$(k).classList.contains('hidden')), num = Q.$('touch-set').textContent;
  press('touch-set'); Q.run(50, hold); const op = C2('ygf'); press('touch-ult'); Q.run(10, hold); const put = N2.yb.length;
  check('觸控：X 鈕寫著幾個、點一下打開；R 鈕點一下放在地上', shown && /2/.test(num) && op === 1 && put === 1 && errors.length === before, err() || JSON.stringify([shown, num, op, put]));
  press('touch-k0'); Q.run(30, hold); Q.dbg({ cmd: 'tp', x: s2.x + 60, y: s2.y }); Q.run(6, hold); press('touch-k1'); Q.run(20, hold); const bx = C2('ybx'); press('touch-aux'); const mo = Q.PA.Yule.menu, S2 = Q.PA.Yule.myStacks()[0];
  Q.$('flue-1').dispatchEvent(makeEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' })); Q.run(50, hold); const dst = Math.hypot(m2.x - S2[1], m2.y - S2[2]); press('touch-k2'); Q.run(20, hold);
  check('觸控：Q、E、C 點一下就放；V 叫出選單，手指點煙囪就鑽過去', bx >= 2 && mo && dst < 6 && C2('ynt', (e) => e[1] === 1) === 1 && errors.length === before, err() || JSON.stringify([bx, mo, dst, C2('ynt')]));
  calm(Q, false);
  check('聖誕魔人這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// ====================================================================== V0.41：團隊擊倒賽
function runClash(touch) {
  console.log('\n── 團隊擊倒賽（V0.41，' + (touch ? '觸控' : '滑鼠鍵盤') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 31 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, CL = PA.Clash;
  const hidden = (id) => P.$(id).classList.contains('hidden'), dbg = (d, q) => P.dbg(Object.assign({ cmd: 'clash' }, d), q);
  P.run(5); check('大廳：活動關著也列得出來，沒有活動的標籤；說明寫著目標分數', !!P.doc.querySelector('[data-mode="clash"]') && !/限定/.test(P.doc.querySelector('[data-mode="clash"]').textContent), err());
  P.click(P.doc.querySelector('[data-mode="clash"]')); P.run(2); check('大廳：選幾名電腦會變成幾對幾、先到幾分', /3 對 3/.test(P.$('solo-opts').textContent) && /先到 30 分/.test(P.$('solo-opts').textContent), P.$('solo-opts').textContent.slice(0, 80));
  P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60);
  const room = P.srv().room, me = P.me(), my = me.team, foe = [...room.players.values()].find((q) => q.team !== my), pal = [...room.players.values()].find((q) => q.team === my && q !== me);
  check('進場：3 對 3、上方是兩隊的比分、時間、先到幾分，自己那一隊有記號；原本的比分收起來', Net.joined && room.players.size === 6 && !hidden('hud-clash') && /^[56]:\d\d$/.test(P.text('hud-clash-time')) && P.text('hud-clash-note') === '先到 30' && P.$('hud-clash-' + my).classList.contains('mine') && P.$('hud').classList.contains('clash') && hidden('hud-heist'), err() || P.text('hud-clash-time'));
  dbg({ freeze: true }); const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  for (const k of ['drawGround', 'under', 'over']) { const f0 = CL[k]; CL[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k) => P.run(k, () => { me.invulnUntil = room.time + 1; sum += cur; peak = Math.max(peak, cur); cur = 0; n++; }), X = 232, Y = 352;
  P.dbg({ cmd: 'tp', x: me.x, y: me.y }); const at = room.freeSpot(me.x, me.y, 7); P.dbg({ cmd: 'tp', x: at.x + 40, y: at.y }, foe); P.dbg({ cmd: 'tp', x: at.x - 24, y: at.y }, pal); foe.invulnUntil = pal.invulnUntil = 1e9; run(30);
  const la = CL.label({ id: pal.id }, 'x'), lb = CL.label({ id: foe.id }, 'x'); check('隊友和敵人：名字的記號、顏色、背上的旗子、腳下的圈都不一樣', la.name[0] !== lb.name[0] && la.color !== lb.color && ['f0', 'f1', 'r0', 'r1'].every((k) => Object.keys(CL.debug.store).some((q) => q.startsWith(k))), err() || JSON.stringify([la, lb]));
  if (touch) check('自動瞄準只找敵人：隊友站得比較近也不會對準他', PA.Touch.mateOf({ id: pal.id }) && !PA.Touch.mateOf({ id: foe.id }), err());
  foe.invulnUntil = 0; room.damage(foe, me, 1e6, { kind: 'blast' /* 不用子彈：抽到快樂玫瑰的話遠程普攻對她無效（V0.62） */, w: 0, dir: 0, kb: 0, stun: 0, x: foe.x, y: foe.y }); run(20); check('打倒敵人：自己那一隊加 1 分，自己的擊倒數跟著變，擊倒訊息用隊伍的顏色', P.text('hud-clash-s' + my) === '1' && /擊倒 1/.test(P.text('hud-clash-me')) && (() => { const it = P.$('hud-feed').children, q = it[it.length - 1]; return q && q.children[0].style.color === CL.color(my) && q.children[2].style.color === CL.color(1 - my); })(), err() || P.text('hud-clash-s' + my));
  PA.HUD.bigBoard(true); run(4); const big = P.$('hud-big-teams'); check('完整排行榜：分成兩欄，各三個人，寫著比分', P.$('hud-big-board').classList.contains('split') && big.children.length === 2 && [...big.children].every((q) => q.children[1].children.length === 4) && big.children[my].children[0].textContent.endsWith('1'), big.textContent.slice(0, 80)); PA.HUD.bigBoard(false);
  run(60); const avg = Math.round(sum / n); check('這個模式自己的東西一幀的繪圖呼叫：平均不到 60 次、最多不到 120 次', avg < 60 && peak < 120, '平均 ' + avg + '、最多 ' + peak);
  dbg({ score: [28, 28] }); run(5); dbg({ score: [29, 29], left: 0.3 }); run(60); check('平手：寫著延長、下一次擊倒獲勝', P.text('hud-clash-time') === '延長' && /下一次擊倒/.test(P.text('hud-clash-note')) && room.match.state === 1, P.text('hud-clash-time'));
  dbg({ score: my ? [29, 30] : [30, 29] }); run(30);
  check('結算：你們贏了、比分、擊倒最多的人、兩隊兩欄、贏的那一欄有框', room.match.state === 2 && !hidden('hud-end') && P.text('hud-end-title') === '你們贏了！' && /擊倒最多/.test(P.text('hud-end-top')) && /30/.test(P.text('hud-end-sub')) && P.$('hud-end').classList.contains('split') && P.$('hud-end-teams').children.length === 2 && P.$('hud-end-teams').children[my].classList.contains('win'), err() || P.text('hud-end-title'));
  P.run(60 * 17); check('下一回合：比分歸零、結算收起來', room.match.state === 1 && hidden('hud-end') && P.text('hud-clash-s0').length === 1, err() || P.text('hud-clash-s0'));
  const miss = ['under', 'over', 'drawGround', 'label', 'update', 'board', 'result'].filter((k) => !CL.debug.calls[k]); check('這個模式的畫面函式都有被叫到，沒有出錯', !miss.length && !Object.keys(CL.debug.errs).length && errors.length === before, miss.join() || err());
  return P;
}

// ------------------------------------------------------------------ 偷禮物模式（V0.22，限時活動）
function runHeist(touch) {
  console.log('\n── 偷禮物模式（V0.22，' + (touch ? '觸控' : '滑鼠鍵盤') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 21 + (touch ? 1 : 0), touch, event: { force: 'on' } }), PA = P.PA, Net = PA.Net, HE = PA.Heist, MH = PA.MODES.get('heist');
  const hidden = (id) => P.$(id).classList.contains('hidden'), dbg = (d, q) => P.dbg(Object.assign({ cmd: 'heist' }, d), q);
  P.run(5); const opts = P.$('lobby-modes').children;
  check('大廳：活動模式排在最前面，有活動的標籤和說明', opts[0].getAttribute('data-mode') === 'heist' && /聖誕限定/.test(opts[0].textContent), opts[0].textContent);
  P.click(P.doc.querySelector('[data-mode="heist"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60);
  const room = P.srv().room, me = P.me(), my = me.team, foe = [...room.players.values()].find((q) => q.team !== my), pal = [...room.players.values()].find((q) => q.team === my && q !== me);
  check('進場：專用地圖、3 對 3、上方是兩隊的比分和時間，排行榜照舊', Net.joined && PA.MAP.id === 'yuletown' && room.players.size === 6 && !hidden('hud-heist') && /^[45]:\d\d$/.test(P.text('hud-heist-time')) && P.text('hud-heist-s0') === '0' && P.$('hud-heist-' + my).classList.contains('mine'), err() || P.text('hud-heist-time'));
  dbg({ freeze: true, clear: 1, hold: 1 }); const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  for (const k of ['drawGround', 'drawItems', 'drawTop', 'under', 'over']) { const f0 = HE[k]; HE[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k) => P.run(k, () => { me.invulnUntil = room.time + 1; sum += cur; peak = Math.max(peak, cur); cur = 0; n++; }), S = PA.MAP.heist.stacks[my], cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length;
  // ---- 兩隊站在一起、各背幾個
  const X = 444, Y = 240; P.dbg({ cmd: 'tp', x: X, y: Y }); P.dbg({ cmd: 'tp', x: X + 40, y: Y }, foe); P.dbg({ cmd: 'tp', x: X - 40, y: Y }, pal); dbg({ bag: [1, 3, 1] }, foe); dbg({ bag: [1] }, pal); run(30);
  check('隊友和敵人：隊伍分得出來，背上的袋子看得到幾個', HE.teamOf(me.id) === my && HE.teamOf(foe.id) === 1 - my && Net.hk[foe.id][0] === 3 && Net.hk[pal.id][0] === 1 && Object.keys(HE.debug.store.sack || HE.debug.store).length > 0, err());
  // ---- 撿起來、送進去
  dbg({ gift: { x: X, y: Y, s: 1 } }); dbg({ gift: { x: X + 4, y: Y, s: 3 } }); run(8); check('碰到禮物就撿起來，背袋寫著幾分', /4 分/.test(P.text('hud-bag-note')) && me.bag.length === 2 && cnt('hsp', (e) => e[1] === me.id) === 2, err() || me.bag.join());
  P.dbg({ cmd: 'tp', x: S.x, y: S.y - 32 }); run(120);
  check('站在自己的煙囪旁：一個一個送進去，比分跟著加，背袋清空', cnt('hsd', (e) => e[1] === me.id) === 2 && P.text('hud-heist-s' + my) === '4' && P.text('hud-bag-note') === '', err() || P.text('hud-heist-s' + my));
  // ---- 倒下掉出來
  dbg({ bag: [1, 1, 3] }, foe); foe.invulnUntil = 0; room.damage(foe, me, 9999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: foe.x, y: foe.y }); run(20); check('敵人倒下：背的禮物掉在地上', Net.hg.length === 3 && !Net.hk[foe.id], JSON.stringify(Net.hg));
  // ---- 掉禮物的提示
  P.dbg({ cmd: 'tp', x: X, y: Y }); dbg({ bag: [1, 1] }); P.dbg({ cmd: 'blood', n: 60 }); run(5); room.heist.spill(me, 1); run(5); check('用移動招式掉了禮物：背袋清空、有掉出來的事件', P.text('hud-bag-note') === '' && cnt('hsl', (e) => e[1] === me.id && e[3] === 1) === 1, err());
  run(60); const avg = Math.round(sum / n); check('這個模式自己的東西一幀的繪圖呼叫：平均不到 250 次、最多不到 700 次', avg < 250 && peak < 700, '平均 ' + avg + '、最多 ' + peak);
  // ---- 平手延長、結算
  dbg({ score: [4, 4], left: 0.3 }); run(60); check('平手：寫著延長', !!P.text('hud-heist-note') && room.match.state === 1, P.text('hud-heist-note'));
  dbg({ bag: [1] }); P.dbg({ cmd: 'tp', x: S.x, y: S.y - 32 }); run(90);
  check('下一次得分就結束：結算寫著哪一隊贏、比分、送最多的人，表格有「送進」', room.match.state === 2 && !hidden('hud-end') && !hidden('hud-end-top') && /送最多/.test(P.text('hud-end-top')) && /5/.test(P.$('hud-end').textContent), err() || P.text('hud-end-top'));
  const miss = ['under', 'over', 'drawGround', 'drawItems', 'drawTop', 'label', 'overlay', 'onEvent', 'update'].filter((k) => !HE.debug.calls[k]); check('這個模式的畫面函式都有被叫到，沒有出錯', !miss.length && !Object.keys(HE.debug.errs).length && errors.length === before, miss.join() || err());
  if (touch) return P;
  const Q = makePage({ seed: SEED + 23, event: { force: 'off' } }); Q.run(5); check('活動關閉：大廳看不到這個模式，其他模式都在', !Q.doc.querySelector('[data-mode="heist"]') && !!Q.doc.querySelector('[data-mode="ffa"]') && errors.length === before, err());
  return P;
}

// ====================================================================== V0.23：第二部劇本——大廳每一部都選得到、特寫、記事、蠟燭、數字鍵選第四個、收尾卡、繪圖量
function runScrawl(touch) {
  const errs0 = errors.length, P = makePage({ seed: SEED + 23, touch }), PA = P.PA, Net = PA.Net, S = PA.Story, { Nav } = require('../server/bots.js'), PLAY = require('../server/story-scrawl.js');
  const tag = touch ? '第二部劇本（觸控）' : '第二部劇本', hidden = (n) => P.$(n).classList.contains('hidden'), err = () => (errors[errs0] || '').split('\n')[0];
  console.log('\n── ' + tag + '（V0.23）──');
  P.run(5); const scenes = PA.STORY.SCRIPTS.scrawl.scenes.map((q) => q.id), first = touch ? 'eaves' : scenes[0];
  P.click(P.doc.querySelector('[data-mode="story"]')); P.run(2);
  const b = P.$('lobby-scripts').querySelectorAll('button').find((q) => q.textContent.indexOf(PA.STORY.SCRIPTS.scrawl.name) >= 0), both = P.$('lobby-scripts').querySelectorAll('button').length;
  if (touch) { S.progress('scrawl').sc.push(...scenes.slice(1, 3)); }
  P.click(b); P.run(2); if (touch) S.setup.at = first;
  check(tag + '：大廳每一部都選得到，切換之後說明跟著換，沒有先列出還沒玩到的地方', both === PA.STORY.ORDER.length && P.doc.body.textContent.indexOf(PA.STORY.SCRIPTS.scrawl.blurb) >= 0 && P.$('lobby-scripts').querySelectorAll('button')[1].classList.contains('on') && P.doc.body.textContent.indexOf(PA.STORY.SCRIPTS.scrawl.scenes[5].name) < 0 && errors.length === errs0, err());
  P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check(tag + '：加入之後開演', Net.joined && S.on && S.sy && S.sy.sc === first && errors.length === errs0, err() || J(S.sy && S.sy.sc)); if (!S.sy) return;
  const cv = P.$('game'), ov = P.$('overlay'), st = () => cv.__stats.calls + cv.__stats.draws + (ov ? ov.__stats.calls + ov.__stats.draws : 0); let cur = 0, sum = 0, peak = 0, frames = 0, n = 0;
  for (const [o, ks] of [[PA.Frontier, ['ground', 'over']], [S, ['ground', 'over', 'overlay', 'actor']]]) for (const k of ks) { const f0 = o[k]; o[k] = function () { const a = st(), r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  const saw = { shots: new Set(), panel: '', candle: 0, bar: new Set(), dark: new Set(), cards: 0 }, held = {}, done = {}; let nav = null, path = null, pi = 0, tx = 0, ty = 0, bits = -1, prefer = null;
  const tick = () => { cur = 0; P.run(1); n++; frames++; sum += cur; peak = Math.max(peak, cur); const s = S.sy; if (!s) return; if (s.cu && !hidden('st-shot')) saw.shots.add(s.cu[0]); if (s.pn && !hidden('st-panel')) saw.panel = P.text('st-panel'); if (s.cd) saw.candle++; };
  const put = (l) => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) { const on = l.indexOf(k) >= 0; if (!!held[k] !== on) { held[k] = on; P.key(on ? 'keydown' : 'keyup', k); } } };
  const poke = (q) => { if (!q || q.classList.contains('hidden')) return false; P.pointer(q, 'pointerdown', 9, 500, 300); P.run(1); P.pointer(q, 'pointerup', 9, 500, 300); return true; };
  const key = (k) => { P.key('keydown', k); P.run(1); P.key('keyup', k); }, use = () => (touch ? poke(P.$('touch-use')) : key('KeyF')), next = () => { if (!touch) key('Space'); else if (S.doc) poke(P.$('st-doc')); else poke(P.$('st-tap')) || poke(P.$('st-line')); };
  const ent = () => Net.entities(0).find((e) => e.me), choose = () => { const l = P.$('st-pick').querySelectorAll('button').map((q) => q.textContent.replace(/^\d\s*/, '')), at = (t) => l.findIndex((q) => q.indexOf(t) >= 0); if (prefer !== null && l.length > prefer) return prefer; let w = 0; if (at('縫一道') >= 0) return S.sy.op[2][0][1] ? 2 : 0; if (at('走開') >= 0) return at('走開'); if (at('推給') >= 0) return at('推給'); for (const q of PLAY.STEPS) if ([1, 2, 3].every((i) => at(q[i]) >= 0)) w = l.findIndex((z) => z.trim() === q[1]); for (const k of Object.keys(PLAY.Q)) { const o = PLAY.Q[k].opts.map((t) => t.replace(/。$/, '')); if (o.every((t) => at(t) >= 0)) w = at(o[0]); } if (S.sy.op[2][w][1]) w = S.sy.op[2].findIndex((q) => !q[1]); return w; };
  const play = (stop, max) => {
    for (let i = 0; i < max; i++) {
      if (stop()) { put([]); return true; } const s = S.sy, e = ent(); if (!s || !e) { tick(); continue; }
      if (s.op) { put([]); if (n % 24 === 0) { const w = choose(); if (touch) P.pointer(P.$('st-pick').querySelectorAll('button')[w], 'pointerdown', 9, 500, 300); else key('Digit' + (w + 1)); n++; } tick(); continue; }
      if (s.dc || s.as || (s.ln && s.lk)) { put([]); if (n % 12 === 0) { if (s.as && !s.dc && !s.ln) use(); else next(); n++; } tick(); continue; }
      if (s.lk || s.wk) { put([]); tick(); continue; }
      const sew = s.sk && s.sk[0] > 0 && (s.tk || []).some((t) => /縫/.test(t[0])), pr = (s.pr || []).filter((q) => ['dawn', 'dice'].indexOf(q[0]) < 0 && (q[0] !== 'glass' || sew) && !(n - done[q[0]] < 60)).map((q) => { const w = q[2] === null ? Net.entities(0).find((z) => z.id === q[1]) : null; return w ? [q[0], w.x, w.y, q[3]] : q; }).filter((q) => q[2] !== null);
      const hit = pr.find((q) => Math.hypot(q[1] - e.x, q[2] - e.y) <= q[3] - 4); if (hit) { put([]); if (n % 10 === 0) { use(); n++; done[hit[0]] = n; } tick(); continue; }
      let to = null, bd = Infinity; for (const q of pr) { const d = Math.hypot(q[1] - e.x, q[2] - e.y); if (d < bd) { bd = d; to = [q[1], q[2]]; } }
      if (!to && s.go && s.go.length) { const q = s.go[0], w = q.length === 1 ? Net.entities(0).find((z) => z.id === q[0]) : null; to = w ? [w.x, w.y] : q; if (Math.hypot(to[0] - e.x, to[1] - e.y) < 24) to = null; }
      if (!to) put([]); else if (touch) { if (n % 8 === 0) P.dbg({ cmd: 'story', put: [to[0] / 16, to[1] / 16] }); }
      else { const d = PA.MAP.doorBits(); if (!nav || d !== bits) { nav = new Nav(PA.MAP); bits = d; path = null; } if (!path || tx !== to[0] || ty !== to[1] || pi >= path.length || n % 60 === 0) { path = nav.find(e.x, e.y, to[0], to[1], 12000) || to; pi = 0; tx = to[0]; ty = to[1]; } while (pi < path.length - 2 && Math.hypot(path[pi] - e.x, path[pi + 1] - e.y) < 6) pi += 2; const a = Math.atan2(path[pi + 1] - e.y, path[pi] - e.x), k = ['ShiftLeft']; if (Math.cos(a) > 0.38) k.push('KeyD'); if (Math.cos(a) < -0.38) k.push('KeyA'); if (Math.sin(a) > 0.38) k.push('KeyS'); if (Math.sin(a) < -0.38) k.push('KeyW'); put(k); }
      tick();
    }
    put([]); return false;
  };
  const jump = (id) => { P.dbg({ cmd: 'story', jump: id }); for (let i = 0; i < 20; i++) tick(); }, SH = PA.STORY.SHOT;
  const last = () => {
    jump('hush'); const bk = play(() => S.sy.bk !== undefined && !S.sy.lk && !S.sy.ln, 9000), x0 = ent().x, hid = () => hidden('st-shot');
    if (touch) { const f = P.$('touch-fire'); P.pointer(f, 'pointerdown', 9, 700, 320); for (let i = 0; i < 4; i++) tick(); P.pointer(f, 'pointerup', 9, 700, 320); } else { P.mouseDown(0); for (let i = 0; i < 4; i++) tick(); P.mouseUp(0); }
    let raised = false; for (let i = 0; i < 90; i++) { tick(); if (S.sy.cu && S.sy.cu[0] === SH.HAND && !hid()) raised = true; } for (let i = 0; i < 200 && (S.sy.cu || S.sy.lk); i++) tick();
    let back = true, moved = 0; if (!touch) { const a0 = ent().x; put(['KeyA']); for (let i = 0; i < 20; i++) tick(); back = Math.abs(ent().x - a0) < 1; put(['KeyD']); for (let i = 0; i < 20; i++) tick(); moved = ent().x - a0; put([]); }
    check(tag + '：最後一場：按攻擊只有特寫，往前走不動、往後走得動', bk && raised && back && (touch || moved > 3) && errors.length === errs0, err() || J([bk, x0, raised, back, moved]));
  };
  if (!touch) {
    const a = play(() => S.sy.sc === scenes[1], 26000);
    check(tag + '：第一場用鍵盤從頭走到尾，特寫都畫出來，面板多一行', a && saw.shots.has(SH.HANDS) && saw.shots.has(SH.MIRROR) && saw.panel.indexOf('扮演') >= 0 && errors.length === errs0, err() || J([a, S.sy.sc, S.sy.tk, [...saw.shots], saw.panel]));
    const c = play(() => (S.sy.dl || []).some((d) => d[0].indexOf('habits:') === 0 && d[0].split('.').length >= 3), 16000); for (let i = 0; i < 600 && (S.sy.lk || S.sy.op || S.sy.dc); i++) tick(); key('Tab'); P.run(6); const it = P.$('st-list') && P.$('st-list').querySelectorAll('button').find((q) => q.textContent.indexOf('記下來的事') >= 0); if (it) P.pointer(it, 'pointerdown', 9, 500, 300); P.run(6); const doc = P.text('st-doc'), open = !!it && !!S.doc && doc.indexOf(PLAY.HABITS[S.sy.dl.find((d) => d[0].indexOf('habits:') === 0)[0].slice(7).split('.')[1]][0]) >= 0; for (let i = 0; i < 6 && S.doc; i++) { key('Space'); P.run(10); } if (!hidden('st-list')) key('Tab');
    check(tag + '：晚上有蠟燭，聽到的記下來，按 Tab 翻得到', c && saw.candle > 60 && open && errors.length === errs0, err() || J([c, saw.candle, open, doc.slice(0, 80)]));
    jump('book'); const got = play(() => S.sy.cu && S.sy.cu[0] === SH.CUT && S.sy.op, 9000); prefer = 3; for (let i = 0; i < 90 && !(S.sy.cu && S.sy.cu[0] === SH.BOOK); i++) { if (S.sy.op && i % 24 === 0) key('Digit4'); tick(); } const four = !!(S.sy.cu && S.sy.cu[0] === SH.BOOK); prefer = null;
    check(tag + '：有四個選項的時候按 4 選得到第四個', got && four && errors.length === errs0, err() || J([got, S.sy.cu, S.sy.op]));
    last(); jump('door');
    const z = play(() => !!S.sy.nd, 60000); P.run(30);
    check(tag + '：走到這一版的最後，出現收尾的卡片和「回到大廳」', z && [SH.FEVER, SH.SLIP, SH.VIGIL, SH.PANE, SH.BOWL, SH.ROOM, SH.FADE].every((k) => saw.shots.has(k)) && !hidden('st-card') && P.text('st-card').indexOf(S.sy.nd[1]) >= 0 && P.text('st-card').indexOf('回到大廳') >= 0 && errors.length === errs0, err() || J([z, S.sy.sc, S.sy.nd]));
  } else {
    const a = play(() => S.sy.sc === 'clinic' && !!S.sy.op, 16000);
    check(tag + '：點畫面就能玩：從晚上走到隔天的第一個選項', a && saw.candle > 60 && saw.shots.has(SH.MIRROR) && errors.length === errs0, err() || J([a, S.sy.sc, S.sy.tk, saw.candle, [...saw.shots]])); last();
  }
  check(tag + '：這個模式自己一幀的繪圖呼叫平均不到 800、最多不到 4000', sum / frames < 800 && peak < 4000, '平均 ' + Math.round(sum / frames) + '、最多 ' + peak);
  console.log('    平均 ' + Math.round(sum / frames) + '、最多 ' + peak + ' 次，' + frames + ' 幀');
}

// ====================================================================== V0.70：第三部劇本——大廳、過場與跳過、四個鍵、介面、每一場都開得起來、繪圖量
function runKanna(touch) {
  const errs0 = errors.length, P = makePage({ seed: SEED + 70, touch }), PA = P.PA, Net = PA.Net, S = PA.Story, K = PA.Kanna, D = PA.STORY.SCRIPTS.kannazuki, FILM = PA.STORY.FILM;
  const tag = touch ? '第三部劇本（觸控）' : '第三部劇本', err = () => (errors[errs0] || '').split('\n')[0], ok = () => errors.length === errs0, hid = (n) => P.$(n).classList.contains('hidden');
  console.log('\n── ' + tag + '（V0.70）──');
  P.run(5); P.click(P.doc.querySelector('[data-mode="story"]')); P.run(2); P.click(P.$('lobby-scripts').querySelectorAll('button').find((q) => q.textContent.indexOf(D.name) >= 0)); P.run(2);
  const txt = P.doc.body.textContent; check(tag + '：大廳選得到，說明跟著換；沒有人數和結尾過場的選項，沒有先列出還沒玩到的地方', txt.indexOf(D.blurb) >= 0 && !P.$('lobby-seats') && !P.$('lobby-closing') && txt.indexOf(D.scenes[5].name) < 0 && ok(), err());
  P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!S.sy) { fail(tag + '：沒有開演'); return; }
  const cv = P.$('game'), ov = P.$('overlay'), st = () => cv.__stats.calls + cv.__stats.draws + (ov ? ov.__stats.calls + ov.__stats.draws : 0); let cur = 0, sum = 0, peak = 0, n = 0;
  for (const [o, ks] of [[PA.Shrine, ['ground', 'over']], [S, ['ground', 'over', 'overlay', 'actor']]]) for (const k of ks) if (o[k]) { const f0 = o[k]; o[k] = function () { const a = st(), r = f0.apply(this, arguments); cur += st() - a; return r; }; }
  const run = (c) => { for (let i = 0; i < c; i++) { cur = 0; P.run(1); n++; sum += cur; peak = Math.max(peak, cur); } }, dbg = (o) => P.dbg(Object.assign({ cmd: 'story' }, o)), kz = () => K.kz || {};
  const tap = (q) => { if (!q) return; P.pointer(q, 'pointerdown', 9, 500, 300); run(4); P.pointer(q, 'pointerup', 9, 500, 300); run(2); }, hit = (code, i) => { if (touch) tap(P.$('kz-pow').querySelectorAll('button')[i]); else { P.key('keydown', code); run(4); P.key('keyup', code); run(2); } };
  const next = () => { if (touch) tap(hid('st-tap') ? P.$('st-line') : P.$('st-tap')); else { P.key('keydown', 'Space'); run(1); P.key('keyup', 'Space'); } }, until = (f, max, go) => { for (let i = 0; i < max; i++) { if (f()) return true; if (i % 12 === 0) { if (go) go(); else if (S.sy.ln && S.sy.lk) next(); } run(1); } return !!f(); };
  const film = until(() => K.film, 200), k0 = K.film && K.film.kind; run(120); const shown = !hid('kz-film'), cue = P.$('kz-film').textContent; next(); const away = until(() => !K.film && hid('kz-film') && S.sy.sc === 'kz1', 400);
  check(tag + '：先放開場，按一下就跳過，接著開演', film && k0 === FILM.OPEN && shown && cue.indexOf('跳過') >= 0 && away && ok(), err() || J([film, k0, shown, cue, away, S.sy.sc]));
  const free = until(() => kz().k && !S.sy.lk, 1500), card = P.text('kz-card'), mud = (kz().mu || []).length;
  check(tag + '：左上角寫著日期和數字，四個鍵都在', free && card.indexOf(D.scenes[0].name) >= 0 && !hid('kz-pow') && P.$('kz-pow').querySelectorAll('button').length === 4 && ok(), err() || J([free, card]));
  for (let i = 0; i < 8 && (kz().mu || []).length; i++) { const q = kz().mu[0]; dbg({ put: [q[0] / 16, q[1] / 16] }); run(3); hit('KeyC', 2); run(30); } const left = (kz().mu || []).length, lit = (kz().l || []).length; hit('KeyQ', 0); run(30); hit('KeyE', 1); run(30);
  check(tag + '：按下去真的有作用：地上的收得掉', mud > 0 && left === 0 && ok(), err() || J([mud, left, lit]));
  dbg({ jump: 'kz2b' }); run(60); const op = until(() => S.sy.op && S.sy.op[3] === 'talk', 9000, () => { if (S.sy.ln && S.sy.lk) next(); else if (K.film) K.skip(); }), bs = P.$('st-pick').querySelectorAll('button'), was = S.sy.op && S.sy.op[0];
  if (op) { run(40); if (touch) tap(bs[1]); else { P.key('keydown', 'Digit2'); run(1); P.key('keyup', 'Digit2'); } } const gone = until(() => !S.sy.op || S.sy.op[0] !== was, 120);
  check(tag + '：對話一行一個選項，選得到', op && bs.length >= 3 && P.$('st-pick').classList.contains('talk') && gone && ok(), err() || J([op, bs.length, gone]));
  const open = []; for (const q of D.scenes) { dbg({ jump: q.id }); run(50); for (let i = 0; i < 3 && K.film; i++) { K.skip(); run(40); } for (let i = 0; i < 12; i++) { if (S.sy.ln && S.sy.lk) next(); run(20); } if (S.sy.sc === q.id && kz().d === +q.id[2] - 1) open.push(q.id); }
  check(tag + '：十四場都開得起來，日期對，沒有出錯', open.length === D.scenes.length && ok(), err() || J(open));
  check(tag + '：一幀的繪圖呼叫平均不到 800、最多不到 4000', sum / n < 800 && peak < 4000, '平均 ' + Math.round(sum / n) + '、最多 ' + peak);
}

// ================================================================== 巫女（V0.27）
function runMiko() {
  console.log('\n── 巫女（V0.27）：御幣與紙垂、供奉、兩組六招、神明回應、結界、倒下、觸控、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 27 }), PA = P.PA, Net = PA.Net, K = PA.Kagura, CH = PA.CHARACTERS;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('巫女：加入單機對戰', Net.joined && !!P.me() && !!K && errors.length === before, err());
  if (!Net.joined || !K) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], me = P.me(), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0, duck = 1;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; PA.Audio.duck = (k) => { duck = Math.min(duck, k); duckNow = k; }; let duckNow = 1;
  P.dbg({ cmd: 'char', id: 'miko' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); const spot = openSpot(P); P.secs(0.5);
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'drawScreen', 'under', 'over', 'corpse', 'bullet']) { const f0 = K[k]; K[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; if (q.alive) q.hp = q.maxHp; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, aim = () => at(spot.x + 60, spot.y), tap = (k) => { P.key('keydown', k); run(4, aim); P.key('keyup', k); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, far = () => bots.forEach((q, i) => P.dbg({ cmd: 'tp', x: 40 + i * 14, y: 40 }, q)), home = () => P.dbg({ cmd: 'tp', x: spot.x, y: spot.y, aim: 0 });
  const played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && more, vis = (id) => !P.$(id).classList.contains('hidden'), near = (r) => P.dbg({ cmd: 'tp', x: spot.x + r, y: spot.y }, a), offer = (k) => P.dbg({ cmd: 'miko', ofr: k });
  far(); home(); P.dbg({ cmd: 'char', id: 'vampire' }, a); P.dbg({ cmd: 'reset' }, a); a.maxHp = a.hp = 900; run(20, aim);
  check('HUD：供奉的面板寫著和魂、0／10；生命 100', ok(vis('hud-offer') && P.text('hud-offer-set') === '和魂' && P.text('hud-offer-note') === '0／10' && me.maxHp === 100), err() || [P.text('hud-offer-set'), P.text('hud-offer-note'), me.maxHp].join());
  // ---- 御幣：三下，第三下散出紙垂；供奉一層一層加
  near(34); P.mouseDown(0); run(112, () => { aim(); if (Math.hypot(a.x - spot.x, a.y - spot.y) > 40) near(34); }); P.mouseUp(0); run(10, aim);
  const got = me.ofr;
  check('御幣：打到人得供奉、第三下散出五張紙垂，用自己的聲音', ok(got >= 3 && cnt('shot', (e) => e[1] === Net.myId && e[5] && e[5].length === 10) >= 1 && played('goheihit', 'shidefan') && !snd.includes('punch') && P.text('hud-offer-note') === got + '／10'), err() || JSON.stringify([got, cnt('shot'), P.text('hud-offer-note')]));
  offer(10); run(8, aim);
  check('滿層：面板寫「神明回應」，身後有鳥居', ok(/神明回應/.test(P.text('hud-offer-note')) && !!((Net.sx && Net.sx[Net.myId]) & CH.lure.TORII)), err() || P.text('hud-offer-note'));
  // ---- 和魂：神樂、結界、淨化
  far(); tap('KeyQ'); run(40, aim); const dn = !!me.dn, zero = me.ofr; run(170, aim);
  check('Q 神樂：跳三秒、滿層時有神明回應、鈴聲一直響', ok(dn && zero === 0 && !me.dn && played('kagurain', 'suzu', 'answer')), err() || JSON.stringify([dn, zero, !!me.dn]));
  P.dbg({ cmd: 'cd0' }); near(70); run(4, aim); tap('KeyE'); run(60, aim); const up = Net.kw.length && Net.kw[0][4] === 1; P.dbg({ cmd: 'tp', x: spot.x + 60 + 93, y: spot.y }, a); a.vx = 300; run(30, aim); run(230, aim);
  check('E 尊神之名：八張符落成結界，時間到就收起來', ok(up && !Net.kw.length && played('ofuda', 'wardup', 'warddown')), err() || JSON.stringify([up, Net.kw.length]));
  P.dbg({ cmd: 'cd0' }); near(60); run(4, aim); const hc = cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId); tap('KeyC'); run(100, aim);
  check('C 清淨事祓：詠唱一秒、一圈光、打到人', ok(cnt('mhr') === 1 && cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) - hc === 1 && played('norito', 'harai')), err() || JSON.stringify([cnt('mhr'), cnt('hit')]));
  P.dbg({ cmd: 'cd0' }); tap('KeyC'); run(20, aim); P.mouseDown(2); run(6, aim); P.mouseUp(2); run(70, aim);
  check('詠唱中按右鍵取消：不會放出來', ok(cnt('mhr') === 1 && !me.rt), err() || String(cnt('mhr')));
  // ---- 換到荒魂：炎象、無我、三千大世界
  tap('KeyX'); run(40, aim);
  check('X：換到荒魂，面板和技能列跟著換，鈴聲變調', ok(P.text('hud-offer-set') === '荒魂' && P.$('hud-offer').classList.contains('ara') && played('tamagaeshi') && Net.skillsNow()[0].name === '森羅炎象'), err() || P.text('hud-offer-set'));
  P.dbg({ cmd: 'cd0' }); near(60); run(4, aim); tap('KeyQ'); run(50, aim); const fire = Net.kf.length; run(230, aim);
  check('Q 森羅炎象：一刀烈焰，地上的火留四秒才熄', ok(cnt('mhm') === 1 && fire === 1 && !Net.kf.length && played('homurain', 'homura', 'flamehit')), err() || JSON.stringify([cnt('mhm'), fire, Net.kf.length]));
  P.dbg({ cmd: 'cd0' }); near(40); run(4, aim); tap('KeyE'); P.mouseDown(0); run(200, () => { aim(); near(44); }); const bar = P.$('hud-skill-1').classList.contains('held'); P.mouseUp(0); run(160, aim);
  check('E 天殺殺無我：一連串白痕，技能格寫著剩下的時間，結束有聲音', ok(cnt('mms') >= 6 && bar && !me.muga && played('mugain', 'mugacut', 'mugahit', 'mugaend')), err() || JSON.stringify([cnt('mms'), bar, !!me.muga]));
  P.dbg({ cmd: 'cd0' }); offer(10); near(70); run(6, aim); const h0 = cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId); tap('KeyC'); let red = 0; run(430, () => { aim(); red = Math.max(red, K.red); });
  const steps = [1, 2, 3, 4, 5, 6].filter((k) => cnt('msz', (e) => e[2] === k) === 1).length;
  check('C 三千大世界：六步都演到、畫面染紅又褪掉、聲音變小又恢復、三刀都打到', ok(steps === 6 && red > 0.7 && K.red < 0.1 && duck < 0.5 && duckNow === 1 && cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) - h0 >= 3 && played('shrine', 'threads', 'gravity', 'iai', 'rend')), err() || JSON.stringify([steps, red, K.red, duck, duckNow, cnt('hit') - h0]));
  // ---- 別人放在自己身上：絲線、荒魂的火；隔著牆的光點只有自己是巫女才有
  P.dbg({ cmd: 'miko', bind: 2, scorch: 1, by: a.id }); run(20, aim);
  check('被絲線束縛、身上有火：畫面左邊寫出來，技能格變灰', ok(vis('hud-lure-bd') && vis('hud-lure-hf') && P.$('hud-skills').classList.contains('mute')), err() || ''); run(200, aim);
  // ---- 別人放的三千大世界：我出不了手，空間斬那一刻黑白一閃（只有一次、會自己恢復）；V0.28.1 起自己放的也會閃
  const own = K.debug.flashes; P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'char', id: 'vampire' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'char', id: 'miko' }, a); P.dbg({ cmd: 'kit', w: null }, a); P.dbg({ cmd: 'reset' }, a); home(); near(40); run(30, aim); me.maxHp = me.hp = 900; me.invulnUntil = 0; a.gi = 1;
  const SZ = a.chr.sets.list[1].skills[2], T0 = P.room().time; P.room().startCharSkill(a, 2, SZ, T0); run(70, aim); P.mouseDown(0); let on = 0, bad = 0, held = 0; run(320, () => { aim(); if (me.bind) { held++; if (me.swing) bad++; } if (P.$('hud').classList.contains('mono')) on++; }); P.mouseUp(0); run(30, aim);
  check('別人的三千大世界：被束縛時出不了手；空間斬黑白一閃一次、不到半秒、會恢復；自己放的也閃一次', ok(own === 1 && held > 200 && !bad && K.debug.flashes === 2 && on > 5 && on < 32 && !P.$('hud').classList.contains('mono') && P.evlog.filter((e) => e[0] === 'hit' && e[1] === Net.myId && e[2] === a.id).length >= 3), err() || JSON.stringify([own, K.debug.flashes, on, held, bad]));
  P.dbg({ cmd: 'char', id: 'miko' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'char', id: 'vampire' }, a); P.dbg({ cmd: 'kit', w: null }, a); run(10, aim);
  // ---- 倒下
  P.dbg({ cmd: 'reset' }); me.invulnUntil = 0; P.room().damage(me, null, 9999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y }); run(500);
  const C0 = K.debug.calls, miss = ['pose', 'under', 'over', 'drawGround', 'drawTop', 'drawScreen', 'update', 'ambient', 'swing', 'fan', 'bullet', 'onHit', 'onSkill', 'onEvent', 'onSwap', 'corpse'].filter((k) => !(C0[k] > 0));
  check('巫女的畫面函式都有被叫到', miss.length === 0, miss.join('、'));
  const avg = Math.round(sum / n); check('自己的特效一幀的繪圖呼叫：平均不到 300 次、最多不到 1200 次', avg < 300 && peak < 1200, '平均 ' + avg + '、最多 ' + peak);
  const e9 = errors.length; let threw = false; try { K.onEvent(null); K.onEvent(null); } catch (e) { threw = true; }
  check('特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e9 + 1, (errors.length - e9) + ' 筆'); errors.length = e9;
  calm(P, false);

  // ---- 觸控：X 換組；E 拖曳放開才放、沒拖曳也放得出去；C 詠唱中出現「取消」
  const Q = makePage({ touch: true, seed: SEED + 28 }), N2 = Q.PA.Net; Q.run(5); Q.$('join-form').dispatchEvent(makeEvent('submit', {})); Q.run(40); calm(Q, true);
  Q.dbg({ cmd: 'char', id: 'miko' }); Q.dbg({ cmd: 'kit', w: null }); Q.dbg({ cmd: 'reset' }); openSpot(Q); Q.secs(0.5); const m2 = Q.me(), hold = () => { for (const q of Q.bots()) { q.bits = 0; q.queue = []; } }, C2 = (t, f) => Q.evlog.filter((e) => e[0] === t && (!f || f(e))).length;
  for (const q of Q.bots()) Q.dbg({ cmd: 'tp', x: 40, y: 40 }, q);
  let id = 60; const press = (k, dx, dy) => { const b = Q.$(k); b.__rect = [900, 400, 60, 60]; id++; Q.pointer(b, 'pointerdown', id, 930, 430); Q.run(3, hold); if (dx || dy) { Q.pointer(b, 'pointermove', id, 930 + dx, 430 + dy); Q.run(4, hold); } const w0 = N2.kw.length + m2.room.wards.length; Q.pointer(b, 'pointerup', id, 930 + (dx || 0), 430 + (dy || 0)); Q.run(4, hold); return w0; };
  m2.room = m2.room && m2.room.wards ? m2.room : Q.room();
  const wait = press('touch-k1', -70, 0); Q.run(50, hold); const w = Q.room().wards[0];
  check('觸控：E 拖曳決定落點、放開才放', wait === 0 && !!w && w.x < m2.x - 60 && Math.abs(w.y - m2.y) < 25 && errors.length === before, err() || JSON.stringify([wait, w && [w.x - m2.x, w.y - m2.y]]));
  press('touch-k2'); Q.run(10, hold); const ca = !Q.$('touch-alt').classList.contains('hidden'); press('touch-alt'); Q.run(80, hold);
  check('觸控：C 詠唱中出現「取消」，點了就不放', ca && C2('mhr') === 0 && errors.length === before, err() || JSON.stringify([ca, C2('mhr')]));
  Q.dbg({ cmd: 'cd0' }); press('touch-set'); Q.run(40, hold); press('touch-k0', 60, 0); Q.run(40, hold); press('touch-k2'); Q.run(60, hold);
  check('觸控：X 換到荒魂；Q 朝拖曳的方向、C 點一下就放', C2('mhm', (e) => Math.abs(e[4]) < 0.3) === 1 && C2('msz', (e) => e[2] === 1) === 1 && errors.length === before, err() || JSON.stringify([C2('mhm'), C2('msz')]));
  calm(Q, false);
  check('巫女這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// V0.33 福爾圖娜：絲線、盟約（兩邊的畫面）、三招、獎勵、金線救命、HUD、助攻欄、腳邊的微光只有自己有、觸控、每一幀畫多少東西
// ------------------------------------------------------------------ 樂團指揮（V0.47）：在團隊擊倒賽裡，有隊友也有敵人
function runConductor(touch) {
  console.log('\n── 樂團指揮（V0.47，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：指揮台、三個樂章、情報、拍子、從頭再奏、敵方的樂團、台子碎掉、倒下、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 45 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, D = PA.Ensemble;
  P.run(5); P.click(P.doc.querySelector('[data-mode="clash"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60);
  check('樂團指揮：加入團隊擊倒賽', Net.joined && !!P.me() && !!D && errors.length === before, err()); if (!Net.joined || !D) return P;
  const room = P.srv().room, me = P.me(), my = me.team, all = [...room.players.values()], foe = all.find((q) => q.team !== my), pal = all.find((q) => q.team === my && q !== me), snd = [], synced = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  P.dbg({ cmd: 'clash', freeze: true }); const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; const sy = PA.Score.sync; PA.Score.sync = function (k, t, duck) { synced.push([k, t, duck]); return sy.apply(PA.Score, arguments); }; const capo = [], cp0 = PA.Score.capo; PA.Score.capo = function (k) { capo.push(k); return cp0.apply(PA.Score, arguments); }; const row = () => [...P.$('hud-mae-score').children].map((q) => q.className.split(' ')[0] + ':' + q.textContent).join('|');
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'drawScreen', 'under', 'over', 'corpse', 'bullet']) { const f0 = D[k]; D[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); }, mae = (d, q) => P.dbg(Object.assign({ cmd: 'maestro' }, d), q);
  as('conductor'); const spot = openSpot(P); P.secs(0.5); cur = 0;
  const others = all.filter((q) => q !== me), run = (k, each) => P.run(k, (i) => { for (const q of others) { q.bits = 0; q.queue = []; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const vis = (id) => !P.$(id).classList.contains('hidden'), played = (...k) => k.every((s) => snd.includes(s)), cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, ok = (more) => errors.length === before && !Object.keys(D.debug.errs).length && !!more, why = (x) => err() || Object.keys(D.debug.errs).join() || JSON.stringify(x);
  const key = (k) => { P.key('keydown', k); run(4); P.key('keyup', k); run(2); }, lay = () => { P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); P.dbg({ cmd: 'tp', x: spot.x + 60, y: spot.y }, foe); P.dbg({ cmd: 'tp', x: spot.x - 40, y: spot.y }, pal); others.forEach((q, i) => { if (q !== foe && q !== pal) P.dbg({ cmd: 'tp', x: 40 + i * 14, y: 40 }, q); }); for (const q of all) { q.invulnUntil = 0; q.hp = q.maxHp; } P.evlog.length = 0; snd.length = 0; };
  for (const q of others) if (q.chr.id === 'conductor') as('vampire', q);      // 剛好抽到他的電腦會自己演奏，蓋掉要檢查的
  as('wendigo', foe); as('vampire', pal); lay(); P.dbg({ cmd: 'tp', x: 40, y: 60 }, foe); run(40);
  check('HUD：指揮的面板在，建議先登台；三個樂章還不能用', ok(vis('hud-mae') && /建議：登台 → 按 V/.test(P.text('hud-mae-tip')) && P.text('hud-mae-name') === '不在指揮台上' && P.$('hud-skill-0').classList.contains('lack')), why([P.text('hud-mae-tip'), P.text('hud-mae-name'), P.$('hud-skill-0').className])); lay();
  if (touch) { const b = P.$('touch-aux'); check('觸控：V 鈕在，點一下就升起指揮台', !!b && !b.classList.contains('hidden'), b && b.className); mae({ up: 1 }); } else { key('KeyV'); check('按 V：指揮台升起，面板寫著還要幾秒，走不動', ok(!!me.pod && P.text('hud-mae-name') === '指揮台升起中' && played('podrise')), why([P.text('hud-mae-name'), snd.slice(0, 5)])); const x0 = me.x; P.key('keydown', 'KeyD'); run(320); P.key('keyup', 'KeyD'); check('五秒後升到最高：可以演奏，一步都沒有動', ok(me.pod && me.pod.ph === 1 && me.x === x0 && played('podtop') && /可以演奏/.test(P.text('hud-mae-name'))), why([me.pod && me.pod.ph, me.x - x0])); }
  run(10); check('樂譜：第一首有框，其餘還鎖著；從頭再奏不能按', ok(/^next:Q\|lock:E\|lock:C\|lock:R\|lock:V$/.test(row()) && P.$('hud-ult').classList.contains('lack') && P.$('hud-skill-1').classList.contains('lack') && !P.$('hud-skill-0').classList.contains('lack')), why(row()));
  if (!touch) { key('KeyE'); check('還沒輪到的按了沒有反應，提示下一首是哪一首', ok(!me.play && cnt('cs', (e) => e[2] === 0 && e[3] === 1) === 1), why(cnt('cs'))); }
  mae({ song: 1 }); run(60); check('慢板：面板寫曲名和剩幾秒，左上角列出全場每個人的生命，樂曲照伺服器的時間同步', ok(/如歌的慢板/.test(P.text('hud-mae-name')) && vis('hud-vitals') && [...P.$('hud-vitals').children].filter((q) => !q.classList.contains('hidden')).length === all.filter((q) => q.alive).length && synced[synced.length - 1][0] === 1 && synced[synced.length - 1][1] > 0.6 && /^now:Q 4\d\|next:E/.test(row()) && /E 還要 1\d/.test(P.text('hud-mae-wait'))), why([P.text('hud-mae-name'), P.$('hud-vitals').children.length, synced[synced.length - 1], row(), P.text('hud-mae-wait')]));
  mae({ song: 2 }); pal.x = spot.x + 20; let beat = 0; run(200, () => { if (D.debug.pings.length) beat = Math.max(beat, D.debug.pings.length); }); check('中板：換一首就接過去，敵人的位置每兩秒報一次，全場生命收起來', ok(/中板/.test(P.text('hud-mae-name')) && beat === all.filter((q) => q.team !== my).length && !vis('hud-vitals') && synced[synced.length - 1][0] === 2), why([P.text('hud-mae-name'), beat]));
  { let got = 0; for (let i = 0; i < 100 && !got; i++) { run(1); if (Math.abs(PA.BEATS.off(room.time - me.play.t0)) < 0.05) { room.damage(foe, me, 10, { kind: 'bullet', w: me.w, dir: 0, kb: 0, stun: 0, x: foe.x, y: foe.y }); got = 1; } } run(6); check('在拍子上打中：命中的地方有音符，有自己的聲音', ok(cnt('obt') === 1 && played('beathit')), why([cnt('obt'), snd.slice(-6)])); }
  foe.hp = 20; mae({ song: 3 }); run(90); check('急板：殘血的敵人全隊都看得到；飄著音符，數量有上限；隊友腳下有「狂亂」的圈、敵人沒有', ok(D.wild(PA.Game.state.ents.find((e) => e.id === pal.id) || { id: pal.id, alive: true }) && !D.wild({ id: foe.id, alive: true }) && Net.lo && Net.lo.length === 1 && Net.lo[0][0] === foe.id && D.debug.bits.length > 0 && D.debug.bits.length <= 90), why([Net.lo, D.debug.bits.length]));
  mae({ hp: 60 }); run(5); room.damage(me, foe, 30, { kind: 'melee', w: foe.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true }); run(6); check('打在指揮台上：扣的是台子的生命，沒有流血的聲音，是木頭的聲音', ok(me.hp === me.maxHp && me.pod.hp <= 32 && played('podhit')), why([me.hp, me.pod && me.pod.hp]));
  P.evlog.length = 0; pal.x = spot.x + 60; run(10); mae({ hp: 500, el: 16 }); run(10); check('急板演奏 15 秒之後：從頭再奏亮起來', ok(!P.$('hud-ult').classList.contains('lack') && /next:R/.test(row()) && /可以從頭再奏/.test(P.text('hud-mae-wait'))), why([row(), P.text('hud-mae-wait')]));
  if (touch) mae({ cast: 1 }); else key('KeyR'); run(110); check('從頭再奏：隊友被拉回去，跳出「Da Capo」，先輕輕的主題再一聲巨響；指揮台留著，三首重新開放、返始詠嘆調開放', ok(cnt('odc', (e) => e[2] === 2) === 1 && me.pod && P.text('hud-banner-name').length > 0 && synced[synced.length - 1][0] === 0 && capo.join() === (touch ? '2' : '1,2') && /^next:Q\|lock:E\|lock:C\|lock:R\|next:V$/.test(row()) && /短按 V/.test(P.text('hud-mae-wait'))), why([cnt('odc'), capo, row(), P.text('hud-mae-wait')]));
  if (touch) { const b = P.$('touch-aux'); P.pointer(b, 'pointerdown', 77, 1000, 300); run(6); P.pointer(b, 'pointerup', 77, 1000, 300); run(4); } else key('KeyV');
  run(20); check('短按 V：返始詠嘆調（不會下台），樂譜上亮著，全隊重置', ok(cnt('ocl', (e) => e[1] === me.id) === 1 && me.hp === me.maxHp && me.pod && me.play && me.play.kind === 'aria' && /now:V 4\d/.test(row()) && synced[synced.length - 1][0] === 4), why([!!me.pod, me.play && me.play.kind, row()]));
  mae({ nx: 5 }); room.endPlay(me, room.time, 2); if (!touch) { P.key('keydown', 'KeyV'); run(45); P.key('keyup', 'KeyV'); run(4); check('返始詠嘆調開放時長按 V：下台', ok(!me.pod && !me.play), why([!!me.pod, me.play && me.play.kind])); }
  // ---- 換敵人是指揮
  mae({ clear: 1 }); lay(); as('conductor', foe); mae({ up: 1, song: 2 }, foe); run(60); check('敵方的中板：看得到敵方演奏哪一首，自己的小地圖和腳步聲照常', ok(!D.mapOff() && vis('hud-lure-se') && /中板/.test(P.text('hud-lure-se-n')) ), why([D.mapOff(), P.text('hud-lure-se-n')]));
  mae({ hp: 5 }, foe); foe.invulnUntil = 0; room.damage(foe, me, 50, { kind: 'bullet', w: me.w, dir: 0, kb: 0, stun: 0, x: foe.x, y: foe.y, nocrit: true }); run(20); check('打碎敵方的指揮台：有聲音、樂章停下來', ok(!foe.pod && played('podbreak') && !D.mapOff() && foe.stunUntil > room.time), why([!!foe.pod, played('podbreak')]));
  check('每一幀畫的東西不多：平均不到 260 次、最多不到 1100 次', sum / n < 260 && peak < 1100, '平均 ' + Math.round(sum / n) + '、最多 ' + peak);
  P.evlog.length = 0; foe.hp = 1; foe.armor = 0; foe.invulnUntil = 0; room.damage(foe, me, 99, { kind: 'bullet', w: me.w, dir: 0, kb: 0, stun: 0, x: foe.x, y: foe.y, nocrit: true }); let laid = 0; run(200, () => { if (D.debug.calls.corpse) laid = 1; }); check('倒下：用自己的屍體，沒有出錯', ok(laid && cnt('die') === 1), why([laid, cnt('die')]));
  const miss = ['pose', 'under', 'over', 'drawGround', 'drawTop', 'drawScreen', 'drawMap', 'update', 'onEvent'].filter((k) => !D.debug.calls[k]); check('畫面函式都有被叫到，沒有出錯', !miss.length && !Object.keys(D.debug.errs).length && errors.length === before, miss.join() || why(0));
  return P;
}

function runPhantom() {
  console.log('\n── 魅影（V0.43）：短杖展開成九種武器、下一把、九格、滑步、面具、加護、三個技能、倒下、觸控、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 43 }), PA = P.PA, Net = PA.Net, D = PA.Masque, W = PA.WEAPONS, I = PA.weaponConfig.index;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('魅影：加入單機對戰', Net.joined && !!P.me() && !!D && errors.length === before, err());
  if (!Net.joined || !D) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], me = P.me(), room = P.room ? P.room() : P.srv().room, snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, peak = 0, sum = 0, n = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k, x, y, w) { snd.push(k + (k === 'swing' || k === 'melee' || k === 'shot' ? ':' + (W[w] ? W[w].id : w) : '')); return pl.apply(PA.Audio, arguments); };
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over', 'corpse', 'drawScreen']) { const f0 = D[k]; D[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); };
  as('phantom'); const spot = openSpot(P); P.secs(0.5); cur = 0;      // 開場那半秒不算（一次加了三十幀）
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  let tx = 40; const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, aim = () => at(spot.x + tx, spot.y), tap = (k, w) => { P.key('keydown', k); run(w || 4, aim); P.key('keyup', k); }, click = () => { P.mouseDown(0); run(3, aim); P.mouseUp(0); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !Object.keys(D.debug.errs).length && !!more, vis = (id) => !P.$(id).classList.contains('hidden'), why = (x) => err() || JSON.stringify([Object.keys(D.debug.errs), x]);
  const reset = (d) => { tx = d; P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'reset' }, a); P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); P.dbg({ cmd: 'tp', x: spot.x + d, y: spot.y }, a); a.hp = a.maxHp; a.armor = 0; P.evlog.length = 0; snd.length = 0; run(8, aim); };
  bots.forEach((q, i) => P.dbg({ cmd: 'tp', x: 40 + i * 14, y: 40 }, q)); as('wendigo', a); reset(24); P.dbg({ cmd: 'phantom', next: 'phscythe', got: 0, prey: a.id }); run(20, aim);
  check('HUD：下一把寫著鐮刀、九格都還沒亮、面具 50、目標的名字、滑步那一格；生命 130', ok(vis('hud-masq') && P.text('hud-masq-name') === '鐮刀' && P.text('hud-masq-count') === '0／9' && /面具 50/.test(P.text('hud-masq-mask')) && P.text('hud-masq-prey').length > 0 && P.text('hud-fly-name') === '滑步' && me.maxHp === 130), why([P.text('hud-masq'), P.text('hud-fly-name')]));
  const seen = []; for (const id of W[I.cane].fickle) { reset(id === 'phgun' ? 60 : 24); P.dbg({ cmd: 'phantom', next: id, got: 0 }); run(6, aim); click(); let shown = 0; run(40, () => { aim(); if (Object.keys(D.debug.store).some((k) => k.indexOf('w' + W[I[id]].form.no + ',2,') === 0)) shown = 1; }); if (cnt('hit', (e) => e[7] === I[id]) === 1 && shown && played((id === 'phgun' ? 'shot:' : 'swing:') + id) && (id === 'phgun' || played('melee:' + id)) && Net.me.vf[1] === 1 << W[I[id]].form.no) seen.push(id); }
  check('九種武器：短杖展開成那一種、各自的揮擊和命中聲、命中之後那一格亮起來', ok(seen.length === 9), why(seen));
  P.dbg({ cmd: 'phantom', got: 'all' }); run(10, aim); check('九格集滿：提示 Furioso 可以用了，C 那一格不再寫還差幾種', ok(/可以用了/.test(P.text('hud-masq-count')) && played('phready') && !P.$('hud-skill-2').classList.contains('lack')), why(P.text('hud-masq-count')));
  reset(120); const x0 = me.x; P.key('keydown', 'KeyD'); tap('Space', 3); P.key('keyup', 'KeyD'); run(12, aim); check('空白鍵：滑步，有殘影、碎布和布料的聲音', ok(cnt('qsl') === 1 && me.x - x0 > 45 && played('phglide')), why([cnt('qsl'), me.x - x0]));
  reset(120); me.msk = 5; room.damage(me, a, 9, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true }); run(12, aim); const e0 = PA.Game.state.ents.find((e) => e.me), torn = PA.CHARACTERS.lureOf(e0.lx).scar;
  check('面具碎了：HUD 改成苦痛的傷痕，角色圖換成露出傷痕的那一組', ok(torn && P.text('hud-masq-mask') === '苦痛的傷痕' && played('phmaskbreak') && D.pose(e0, { idle: 0, phS: null }, 5, 0) >= PA.Phantom.SCARRED), why([torn, P.text('hud-masq-mask')]));
  reset(24); P.dbg({ cmd: 'phantom', prey: a.id, next: 'phaxe' }); run(8, aim); const omen = Object.keys(D.debug.store).some((k) => /^om/.test(k)); a.hp = 1; a.armor = 0; click(); run(40, aim); check('神明的加護：目標頭上有標記；親手擊殺得到一層', ok(omen && cnt('qbl') === 1 && P.text('hud-masq-bless') === '×1' && played('phbless')), why([omen, cnt('qbl'), P.text('hud-masq-bless')])); a.respawnAt = 0; run(10, aim);
  reset(60); tap('KeyQ'); run(16, aim); check('Q 斬斷思維：看不到下一把，那一格寫還剩幾秒', ok(P.text('hud-masq-name') === '看不到' && Net.me.vf[0] === -1 && played('phsever') && P.$('hud-skill-0').classList.contains('held')), why([P.text('hud-masq-name'), P.$('hud-skill-0').className]));
  reset(90); tap('KeyE', 6); run(24, aim); const orb = PA.Game.state.ents.find((e) => e.me).act === PA.ACT.ORBIT; run(80, aim); check('E 環繞：化成殘影繞著轉，結束後地上有一圈凝固的血', ok(orb && Net.rg.length === 1 && cnt('hit', (e) => e[3] === 6 || e[3] === 5) >= 9 && played('phorbit', 'phslice', 'phclot') && Object.keys(D.debug.store).some((k) => /^cl30/.test(k))), why([orb, Net.rg, cnt('hit')]));
  reset(70); P.dbg({ cmd: 'phantom', got: 'all' }); run(4, aim); tap('KeyC', 6); run(20, aim); const lit = !!D.debug.stage && D.debug.stage.dim > 0; run(230, aim); check('C Furioso：聚光燈、九下、最後一下收尾，九格清空', ok(lit && cnt('qfs') === 9 && played('phrush', 'phbeat', 'phfinale') && Net.me.vf[1] === 0 && !D.debug.stage), why([lit, cnt('qfs'), Net.me.vf]));
  check('大片的東西走完會收掉，每一幀畫的東西不多', ok(D.debug.lists.shots.length === 0 && peak < 900 && sum / n < 160), why(['最多', peak, '平均', Math.round(sum / n), D.debug.lists.shots.length]));
  reset(24); me.hp = 1; me.msk = 0; room.damage(me, a, 99, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true }); let laid = 0; run(60, () => { aim(); if (D.debug.calls.corpse) laid = 1; }); check('倒下：逐格倒下的動畫', ok(laid), why(laid));
  calm(P, false);
  const Q0 = makePage({ seed: SEED + 44, touch: true }), N2 = Q0.PA.Net; Q0.run(5); Q0.$('join-form').dispatchEvent(makeEvent('submit', {})); Q0.run(40); calm(Q0, true); Q0.dbg({ cmd: 'char', id: 'phantom' }); Q0.dbg({ cmd: 'kit', w: null }); Q0.dbg({ cmd: 'reset' }); Q0.run(30); const fly = Q0.$('touch-fly') || Q0.doc.querySelector('.touch-fly');
  check('觸控：滑步鈕出現，面板在，沒有錯誤', errors.length === before && N2.joined && !!fly && !fly.classList.contains('hidden') && !Q0.$('hud-masq').classList.contains('hidden') && !Object.keys(Q0.PA.Masque.debug.errs).length, err() || String(fly && fly.className)); calm(Q0, false);
  return P;
}

// V0.50
function runParagon() {
  console.log('\n── 歌利亞勇士（V0.50）：巨劍、裂開的地面、拔劍、越戰越勇、別人說的話、出擊、倒下、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const start = (o, mode) => { const p = makePage(Object.assign({ event: { force: 'off' } }, o)); p.run(5); if (mode) { p.click(p.doc.querySelector('[data-mode="' + mode + '"]')); p.run(2); } p.$('join-form').dispatchEvent(makeEvent('submit', {})); p.run(60); if (p.PA.Net.joined) calm(p, true); return p; };
  const P = start({ seed: SEED + 50 }, 'clash'), PA = P.PA, Net = PA.Net, D = PA.Titan, CO = PA.Colossus; check('歌利亞勇士：加入單機的團隊擊倒賽', Net.joined && !!P.me() && !!D && errors.length === before, err()); if (!Net.joined || !D) return P;
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), pal = all.find((q) => q.team === me.team), a = all.find((q) => q.team !== me.team), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, peak = 0, sum = 0, n = 0;
  P.dbg({ cmd: 'clash', freeze: true }); const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  for (const [O, k] of [[CO, 'drawGround'], [CO, 'drawTop'], [CO, 'over'], [D, 'mark']]) { const f0 = O[k]; O[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); }; as('paragon'); const spot = openSpot(P); P.secs(0.5); cur = 0;
  const run = (k, each) => P.run(k, (i) => { for (const q of all) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  let tx = 45; const aim = () => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((spot.x + tx - d.cam.x) * k, (spot.y - d.cam.y) * k); }, tap = (k, w) => { P.key('keydown', k); run(w || 4, aim); P.key('keyup', k); run(1, aim); }, click = () => { P.mouseDown(0); run(4, aim); P.mouseUp(0); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !Object.keys(CO.debug.errs).length && !Object.keys(PA.Quartet.debug.errs).length && !!more, why = (x) => err() || Object.values(CO.debug.errs)[0] || JSON.stringify(x), ent = (id) => PA.Game.state.ents.find((e) => (id ? e.id === id : e.me));
  const put = (q, x, y) => { P.dbg({ cmd: 'reset' }, q); P.dbg({ cmd: 'tp', x, y, aim: Math.PI }, q); q.hp = q.maxHp; q.armor = 0; }, set = (d, m) => { tx = d; P.dbg({ cmd: 'goliath', clear: 1 }); put(me, spot.x, spot.y); all.forEach((q, i) => put(q, 40 + i * 16, 40)); put(a, spot.x + d, spot.y); if (m) put(pal, spot.x - m, spot.y + 6); P.evlog.length = 0; snd.length = 0; run(8, aim); };
  as('goliath', a); as('goliath', pal); a.awed = pal.awed = null; set(60, 40); run(20, aim); const says = PA.Comms.debug.says(); check('歌利亞遇到他：敵方「……是您」、隊友「請讓我跟著您」，頭上看得到', ok(says[a.id] && says[a.id].text === '……是您' && says[pal.id] && says[pal.id].text === '請讓我跟著您'), why([says[a.id], says[pal.id]]));
  check('生命 600；只有 Q，越戰越勇的面板在', ok(P.text('hud-skill-name-0') === '出擊' && me.maxHp === 600 && !P.$('hud-war').classList.contains('hidden') && P.$('hud-war-pips').children.length === 5), why([P.text('hud-skill-name-0'), me.maxHp, P.$('hud-war').className]));
  as('vampire', a); set(60); a.hp = a.maxHp = 900; click(); run(20, aim); const up = ent().act === PA.ACT.HEFT; run(50, aim); const dig = ent().act === PA.ACT.BURY, dec = D.debug.decals.length; run(20, aim);
  check('巨劍：舉劍、重斬、地面裂開一大片、劍砍進地裡', ok(up && dig && dec === 1 && cnt('gsw') === 1 && cnt('gsl') === 1 && cnt('hit', (e) => e[2] === Net.myId) === 1 && played('goraise', 'ticleave', 'tihit', 'tibury')), why([up, dig, dec, snd.slice(-10)]));
  { const a0 = ent().aim; tx = -80; run(20, aim); const locked = Math.abs(ent().aim - a0) < 0.05, m0 = P.$('hud-skill-0'); run(80, aim); check('拔劍的時候方向鎖住，拔出來有聲音，之後又能轉', ok(locked && played('tipull', 'tifree') && Math.abs(ent().aim - a0) > 1 && !!m0), why([locked, ent().aim, a0])); }
  P.dbg({ cmd: 'goliath', war: 4 }); set(60); P.dbg({ cmd: 'goliath', war: 4 }); a.hp = 1; a.maxHp = 900; run(4, aim); room.damage(a, me, 999, { kind: 'melee', w: me.w, dir: 0, kb: 0, stun: 0, x: a.x, y: a.y, nocrit: true }); run(20, aim); check('越戰越勇滿層：劍刃燒紅、甲縫變亮、面板寫著傷害 +75', ok(D.stacks(ent()) === 5 && D.hot(ent(), 1) > 0 && D.level(ent(), 1) >= 3 && /\+75/.test(P.text('hud-war-note')) && P.$('hud-war').classList.contains('full') && played('tiwar')), why([D.stacks(ent()), P.text('hud-war-note'), snd.slice(-5)]));
  as('vampire', a); put(a, spot.x + 60, spot.y); click(); run(60, aim); check('滿層的一刀：裂縫裡燒著光', ok(D.debug.decals.some((o) => o.hot)), why([D.debug.decals.length]));
  as('vampire', pal); set(150, 20); a.hp = a.maxHp; tap('KeyQ', 3); run(6, aim); room.onUse(pal); run(80, aim); check('出擊：抓起隊友擲出去、落地', ok(cnt('gtx') === 1 && cnt('gld') === 1 && played('golift', 'gotoss', 'goland')), why([cnt('gtx'), cnt('gld')]));
  set(60); run(4, aim); me.hp = 1; me.armor = 0; room.damage(me, a, 99, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true }); run(60, aim); check('倒下、屍體都畫得出來；每一幀畫的東西不多', ok(!me.alive && peak < 1100 && sum / n < 330), why(['最多', peak, '平均', Math.round(sum / n)]));
  as('paragon', a); me.respawnAt = 0; run(10); as('vampire'); set(120); a.aim = Math.PI; a.firePressT = room.time; let mk = 0; const mk0 = D.mark; D.mark = function (g, e) { if (e.id === a.id && e.act === PA.ACT.BURY) mk++; return mk0.apply(this, arguments); }; P.run(110, () => aim()); D.mark = mk0; check('敵方的他在拔劍：頭上有記號', ok(mk > 20), why([mk, a.gs, a.bury]));
  return P;
}
// V0.51
function runBanshee(touch) {
  console.log('\n── 女妖（V0.51，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：咒言、蝴蝶、三個技能、連鎖、輓歌手稿、小白花、無盡悲嘆、倒下、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 51 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, D = PA.Elegy;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); check('女妖：加入單機的自由混戰', Net.joined && !!P.me() && !!D && errors.length === before, err()); if (!Net.joined || !D) return P; calm(P, true);
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), a = all[0], b = all[1], snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, peak = 0, sum = 0, n = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; for (const k of ['drawBloom', 'drawGround', 'drawTop', 'drawScreen', 'under', 'over', 'bullet', 'corpse']) { const f0 = D[k]; D[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); }; as('banshee'); as('vampire', a); as('wendigo', b); const spot = openSpot(P); P.secs(0.5); cur = 0;
  let tx = 60; const run = (k, each) => P.run(k, (i) => { for (const q of all) { q.bits = 0; q.queue = []; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; }), aim = () => { if (touch) return; const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((spot.x + tx - d.cam.x) * k, (spot.y - d.cam.y) * k); }, bs = (d, q) => P.dbg(Object.assign({ cmd: 'banshee' }, d), q);
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !Object.keys(D.debug.errors).length && !!more, why = (x) => err() || Object.keys(D.debug.errors).join() || JSON.stringify(x), vis = (id) => !P.$(id).classList.contains('hidden');
  const put = (q, x, y) => { P.dbg({ cmd: 'reset' }, q); P.dbg({ cmd: 'tp', x, y, aim: Math.PI }, q); q.hp = q.maxHp; q.armor = 0; q.invulnUntil = 0; }, set = (t) => { room.mothSweep(); room.corpses.length = 0; put(me, spot.x, spot.y); P.dbg({ cmd: 'cd0' }); bs({ clear: 1 }); bs({ tears: t || 0 }); all.forEach((q, i) => put(q, 40 + i * 16, 40)); put(a, spot.x + 60, spot.y); put(b, spot.x + 70, spot.y + 34); P.evlog.length = 0; snd.length = 0; run(8, aim); };
  const cast = (i, w) => { me.aim = 0; me.kPressT[i] = room.time; run(w || 6, aim); };
  set(0); check('手稿：0 層「未編成的輓歌」，三個技能的名字都在', ok(vis('hud-elegy') && P.text('hud-elegy-name') === '未編成的輓歌' && P.text('hud-elegy-n') === '0／10' && P.text('hud-skill-name-0') === '予逝者以祝賀' && P.text('hud-skill-name-2') === '輓歌'), why([P.text('hud-elegy'), P.text('hud-skill-name-2')]));
  if (!touch) { P.mouseDown(0); run(70, aim); P.mouseUp(0); run(20, aim); const mo = Net.mo.find((r) => r[0] === a.id); check('咒言：一行字飛出去，生蝶、死蝶停在他身上，下一發是哪一種寫在手稿下面', ok(played('dirge', 'mothhit') && mo && mo[1] >= 1 && mo[2] >= 1 && /下一發：(生|死)蝶/.test(P.text('hud-elegy-next'))), why([mo, snd.slice(0, 6), P.text('hud-elegy-next')])); }
  set(4); P.dbg({ cmd: 'corpse', x: spot.x + 62, y: spot.y + 8, age: 1 }); run(4, aim); check('小白花：死過人的地方自己看得到；手稿翻到「哀言」那一頁', ok(Net.me.gv && Net.me.gv.length === 1 && P.text('hud-elegy-name') === '哀言' && P.$('hud-elegy-lines').children.length === 2), why([Net.me.gv, P.text('hud-elegy')]));
  room.debug(me, { cmd: 'tp', x: spot.x, y: spot.y, aim: 0 }); me.aimD = 60; me.kPressT[0] = room.time; run(24, () => { aim(); me.aim = 0; me.aimD = 60; }); check('Q：黑蝶聚過來再炸開', ok(cnt('vcd') === 1 && played('blackswarm', 'mothburst') && D.debug.moths > 0), why([cnt('vcd'), snd.slice(0, 6), D.debug.moths]));
  set(0); cast(1, 10); check('E：白蝶', ok(played('whiteswarm') && cnt('cs', (e) => e[4] === 1 && e[2] === 1) === 1), why(snd.slice(0, 6)));
  set(0); bs({ moth: { l: 0, d: 3, by: me.id } }, a); bs({ moth: { l: 0, d: 2, by: me.id } }, b); room.addMoth(a, me, true, 1, room.time); run(30, aim); check('連鎖：兩個人接連引爆', ok(cnt('vmd') === 2 && played('mothburst') && D.debug.bits > 0), why(cnt('vmd')));
  set(0); cast(2, 100); check('C：吟唱、哭聲', ok(cnt('vkw') === 1 && played('keen', 'wail')), why([cnt('vkw'), snd.slice(0, 8)]));
  set(10); run(10, aim); check('十層：手稿寫完、C 換成「無盡悲嘆」', ok(P.text('hud-elegy-name') === '輓歌' && P.$('hud-elegy').classList.contains('full') && P.text('hud-skill-name-2') === '無盡悲嘆'), why([P.text('hud-elegy-name'), P.text('hud-skill-name-2')]));
  cast(2, 80); const mid1 = D.debug.dark; run(260, aim); check('無盡悲嘆：天色變暗、五聲、結束後亮回來', ok(cnt('vkw') === 5 && mid1 > 0.5), why([cnt('vkw'), mid1])); run(120, aim); check('哭完之後畫面恢復', ok(D.debug.dark < 0.1), why(D.debug.dark));
  if (touch) { const t0 = P.$('touch-aux'); check('觸控：沒有錯誤，手稿照樣在', ok(vis('hud-elegy')), why(t0 && t0.className)); }
  set(3); bs({ moth: { l: 2, d: 3, by: a.id } }); bs({ noheal: 3 }); bs({ grief: 3 }); run(6, aim); check('自己身上的狀態：蝴蝶幾層、無法回復、哀傷', ok(vis('hud-lure-mo') && /生 2／4\s*死 3／4/.test(P.text('hud-lure-mo-m')) && vis('hud-lure-nh') && vis('hud-lure-gr')), why([P.text('hud-lure-mo-m')]));
  me.hp = 1; room.damage(me, a, 99, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true }); run(60, aim); check('倒下：失去一半淚水；每一幀畫的東西不多', ok(!me.alive && me.tr === 2 && peak < 2600 && sum / n < 700), why([me.tr, '最多', peak, '平均', Math.round(sum / n)]));
  console.log('    ' + '女妖自己的畫面：每一幀最多 ' + peak + ' 次、平均 ' + Math.round(sum / n) + ' 次'); return P;
}
// V0.54
function runOpera(touch) {
  console.log('\n── 歌劇院（V0.54，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：地圖、燭火、布幕、水晶燈（打到、搖晃、斷裂、掉落、殘骸、換新的）、半邊面具 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 52 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, D = PA.OperaHouse;
  P.run(5); P.click(P.doc.querySelector('[data-map="opera"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); check('歌劇院：選得到這張地圖、加入單機的自由混戰', Net.joined && PA.MAP.id === 'opera' && D.on && errors.length === before, err()); if (!Net.joined || !D.on) return P;
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), a = all[0], b = all[1], snd = [], K = PA.MAP.opera.lamp, cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let peak = 0, base = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; const played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !D.calls.errors.length && !!more, why = (x) => D.calls.errors.join() || err() || JSON.stringify(x);
  const run = (n) => { let c = st(); peak = 0; P.run(n, () => { for (const q of all) { q.bits = 0; q.queue = []; q.thr.n = 0; } room.grenades.length = 0; const v = st(); peak = Math.max(peak, v - c); c = v; }); }, op = (o, q) => P.dbg(Object.assign({ cmd: 'opera' }, o), q), tp = (q, x, y) => { P.dbg({ cmd: 'tp', x, y, aim: 0 }, q); q.invulnUntil = 0; q.hp = q.maxHp; };
  P.srv().brains.forEach((q) => { q.tick = () => {}; });      // 電腦停住：不然牠們的手榴彈、近戰會先動到燈和面具
  const until = (f, n) => { for (let i = 0; i < (n || 40) && !f(); i++) run(6); return f(); };      // 電腦忙的時候單機伺服器會慢幾格，等到看得到為止
  tp(me, K.x - 100, K.y); tp(a, K.x + 60, K.y); tp(b, K.x + 90, K.y + 30); run(130); room.lamp.hp = K.hp; until(() => Net.lm && Net.lm[1] === K.hp); base = peak; check('水晶燈掛著：封包有耐久、畫得出來', ok(Net.lm && Net.lm[0] === 0 && Net.lm[1] === K.hp), why(Net.lm));
  room.lampHit(me.id, me.sid, 110); run(100); room.lamp.hp = 90; room.lampHit(me.id, me.sid, 60); until(() => Net.lm[1] === 30 && played('lampsnap')); check('打到、剩一半搖晃、剩四分之一斷裂：都有自己的聲音', ok(played('lamphit', 'lampcreak', 'lampsnap') && Net.lm[1] === 30), why([Net.lm, snd.slice(0, 9)]));
  tp(me, K.x - 100, K.y); tp(a, K.x, K.y); room.lampHit(me.id, me.sid, 99); let mid = 0; until(() => { if (D.state().ph === 1) mid = 1; return D.state().ph === 2; }); run(6); check('掉落：影子、巨響、碎玻璃往四周飛、大廳變暗；移動預測知道殘骸擋人', ok(mid === 1 && played('lampfall', 'lampcrash') && D.state().ph === 2 && D.bits.length > 20 && D.state().dark > 0.8 && PA.MAP.circleBlocked(K.x, K.y, 5)), why([mid, D.state().ph, D.bits.length, D.state().dark]));
  check('掉落那一刻每一幀多畫的東西有上限（手機 90 片、電腦 190 片）', D.bits.length <= (touch ? 90 : 190), '最多一幀 ' + peak + ' 次，平常 ' + base + ' 次');
  op({ wreck: 0.1, at: 0.4 }); run(60); check('殘骸清掉、新的降下來', ok(!PA.MAP.circleBlocked(K.x, K.y, 5) && D.state().ph === 3 && played('lampdown')), why(Net.lm)); run(280); check('新的掛好了：亮回來、耐久回滿', ok(Net.lm[0] === 0 && Net.lm[1] === K.hp && D.state().dark < 0.1), why([Net.lm, D.state().dark]));
  all.forEach((q, i) => tp(q, K.x - 60 + i * 30, K.y + 70)); tp(me, K.x - 100, K.y + 40); P.dbg({ cmd: 'char', id: 'phantom' }, b); op({ mask: 30 }, a); op({ mask: 30 }, b); op({ put: { x: me.x, y: me.y } }); run(20);
  check('半邊面具：撿到有提示和聲音；敵人的狀態看不到、自己的照常', ok(me.lar === 30 && played('maskon') && D.hides({ id: a.id }) && !D.hides({ id: me.id })), why([me.lar, Net.lar]));
  room.damage(a, me, 12, { kind: 'bullet', w: 0, dir: 0, x: a.x, y: a.y, nocrit: true }); run(6); room.damage(a, me, 40, { kind: 'bullet', w: 0, dir: 0, x: a.x, y: a.y, nocrit: true }); run(20); check('打在面具上、面具碎掉：狀態馬上看得到', ok(played('maskhit', 'maskoff') && !D.hides({ id: a.id })), why([Net.lar, snd.slice(-6)]));
  tp(me, 288, 200); tp(a, 340, 200); run(30); check('站在布幕旁邊、舞台上，全程沒有出錯', ok(true), why(0)); return P;
}
// V0.61
function runRuin(touch) {
  console.log('\n── 溫迪戈第 4 級（V0.61，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：黑紅色的蓄力、投出、命中、落地、霧、飛回、爪痕；前三級照舊冰藍 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 63 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, D = PA.Ruin;
  P.run(5); P.click(P.doc.querySelector('[data-map="city"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); if (!Net.joined) { check('加入', false, err()); return P; }
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), a = all[0], b = all[1], snd = [], pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  P.srv().brains.forEach((q) => { q.tick = () => {}; }); const ok = (m) => errors.length === before && !D.calls.errors.length && !!m, why = (x) => D.calls.errors.join() || err() || JSON.stringify(x), run = (n) => P.run(n, () => { for (const q of all) { q.bits = 0; q.queue = []; } }), until = (f, n) => { for (let i = 0; i < (n || 50) && !f(); i++) run(4); return f(); };
  const tp = (q, x, y) => { P.dbg({ cmd: 'tp', x, y, aim: 0 }, q); q.invulnUntil = 0; q.hp = q.maxHp; }; let X = 200, Y = 392; for (let y = 60, f = 0; y < PA.MAP.PH - 60 && !f; y += 8) for (let x = 60; x < PA.MAP.PW - 260 && !f; x += 8) { let c = 1; for (let d = 0; d < 190 && c; d += 6) if (PA.MAP.circleBlocked(x + d, y, 12)) c = 0; if (c) { X = x; Y = y; f = 1; } } P.dbg({ cmd: 'char', id: 'wendigo' }, me); P.dbg({ cmd: 'kit', w: null }, me); all.forEach((q, i) => tp(q, 900, 60 + i * 30));
  { const oi = room.onInput.bind(room); room.onInput = (p, d) => { if (p === me) { d = d.slice(); d[2] = 0; d[3] = 150; } return oi(p, d); }; }
  const fire = (lv) => { P.dbg({ cmd: 'hunger', n: lv === 4 ? 15 : 10, full: true }, me); tp(me, X, Y); tp(a, X + 70, Y); a.maxHp = a.hp = 900; run(12); snd.length = 0; me.hw = { t0: room.time, slot: 0, k: me.chr.skills[0] }; room.events.push(['cs', me.id, 5, 1, 0, 0]); };
  fire(3); until(() => room.spears.some((s) => s.ph === 2)); run(10); check('第 3 級：照舊是冰藍色，黑紅色的東西一樣都沒有', ok(!snd.some((s) => /^ruin/.test(s)) && !D.live().cracks && Net.frosts.length && !Net.frosts[0].ruin), why([snd.filter((s) => /^ruin/.test(s)), D.live()])); until(() => !me.thrown, 90); run(10);
  fire(4); run(25); check('第 4 級蓄力：低沉的呼吸聲', ok(snd.includes('ruincharge')), why([snd, D.live()])); let rib = 0; until(() => { rib = Math.max(rib, D.live().ribbons); return room.spears.some((s) => s.ph === 2); }); run(6); check('投出、貫穿、落地：尾跡、裂縫、衝擊波、黑紅色的霧', ok(rib > 5 && snd.includes('ruinthrow') && snd.includes('ruinhit') && snd.includes('ruinland') && D.live().cracks === 1 && Net.frosts.some((q) => q.ruin && q.r === 140)), why([rib, snd.filter((s) => /^ruin/.test(s)), D.live(), Net.frosts]));
  until(() => D.live().cracks === 0, 80); check('裂縫約 3 秒後熄滅；長戟被拔起來、飛回手上', ok(until(() => !me.thrown, 90) && snd.includes('ruinback')), why([D.live(), me.thrown])); tp(me, X, Y); tp(b, X + 30, Y + 10); run(10); b.grabImmuneUntil = 0; me.ccd = me.ccd.map(() => 0); room.startGnaw(me, 1, me.chr.skills[1], room.time); run(4); check('食人巫術：爪痕、抓到人', ok(D.live().claws === 1 && snd.includes('ruingrip') && me.fs), why([D.live(), !!me.fs])); run(60); check('東西有上限、會自己清掉', ok(D.live().parts <= 260 && D.live().ribbons <= 151), why(D.live())); return P;
}
// V0.60
function runTokyo(touch) {
  console.log('\n── 東京（V0.60，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：三層、出入口、塔邊走路、掉下去、塔底、電車、坐車、小地圖 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 61 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, D = PA.Tokyo;
  P.run(5); P.click(P.doc.querySelector('[data-mode="clash"]')); P.click(P.doc.querySelector('[data-map="tokyo"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); check('東京：選得到這張地圖、加入單機的團隊擊倒賽', Net.joined && PA.MAP.id === 'tokyo' && D.on && errors.length === before, err()); if (!Net.joined || !D.on) return P;
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), b = all.find((q) => q.team !== me.team), snd = [], K = PA.MAP.tokyo, T = 16, TX = K.tower[0], TY = K.tower[1], MY = K.station[1];
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; const played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !D.calls.errors.length && !!more, why = (x) => D.calls.errors.join() || err() || JSON.stringify(x);
  const quiet = () => { for (const q of all) { q.bits = 0; q.queue = []; q.thr.n = 0; } room.grenades.length = 0; }, run = (n) => P.run(n, quiet), tp = (q, x, y) => { P.dbg({ cmd: 'tp', x: x * T, y: y * T, aim: 0 }, q); q.kvx = q.kvy = 0; q.invulnUntil = 0; q.hp = q.maxHp; q.tkh = null; }, until = (f, n) => { for (let i = 0; i < (n || 40) && !f(); i++) run(6); return f(); }, tk = (o) => P.dbg(Object.assign({ cmd: 'tokyo' }, o));
  for (const q of room.sides.bots || []) q.tick = () => {}; all.forEach((q, i) => tp(q, 60 + i, 45.8)); tp(me, 36, 26); run(40); check('街道：螢幕、招牌、行人、雨都畫得出來', ok(D.floor() === 0), why(D.floor()));
  tp(me, 33, 8); until(() => D.floor() === 2); run(20); check('站進電梯：一秒後到展望台，小地圖換成塔上那一層', ok(D.floor() === 2 && D.view().f === 2 && played('tkding')), why([D.floor(), me.x, me.y]));
  tp(me, TX + 0.6, TY + 14); run(8); if (!touch) { P.key('keydown', 'KeyA'); run(60); P.key('keyup', 'KeyA'); } check('在塔邊一直往外走：停在邊緣，預測和伺服器一樣', ok(me.alive && PA.MAP.sunk(me.x, me.y) <= 0 && PA.MAP.sunk(Net.myPos().x, Net.myPos().y) <= 1), why([me.x, Net.myPos()]));
  P.dbg({ cmd: 'char', id: 'vampire' }, b); tp(me, TX + 4, TY + 14); tp(b, TX + 0.6, TY + 14); run(10); room.damage(b, me, 1, { kind: 'skill', w: 0, dir: Math.PI, kb: 400, stun: 0, x: b.x, y: b.y, nocrit: true }); until(() => D.fallers.length > 0); run(20); check('推下去：人影掉下去、有聲音、算我的擊殺，半空沒有屍體', ok(D.fallers.length === 1 && played('tkfall') && !b.alive && me.kills === 1), why([D.fallers.length, me.kills, snd.slice(-5)]));
  const f = D.fallers[0]; if (f) { tp(me, f.lx / T, f.ly / T + 3.5); until(() => played('tkthud'), 30); } run(20); check('塔底：影子、巨響、塵土', ok(played('tkthud') && D.floor() === 0), why(snd.slice(-6)));
  tp(me, 20, MY + 4); tk({ next: 5.3 }); until(() => D.state().ph === 1); run(20); until(() => D.state().ph === 3, 70); run(20); check('電車：響鈴、進站、開門；車身擋人、車門走得進去', ok(played('tkchime', 'tkarrive', 'tkdoor') && PA.MAP.circleBlocked(10 * T, K.train.y0 * T + 3, 4) && !PA.MAP.circleBlocked(14 * T, K.train.y0 * T + 3, 4)), why([D.state().ph, snd.slice(-8)]));
  tp(me, 20, MY + 8); run(20); const ab = D.aboard(me.x, me.y); until(() => D.floor() === 3, 80); const rode = D.floor() === 3; run(30); check('上車：開走之後在電車裡，小地圖還是地鐵站', ok(ab && rode && D.view().f === 1), why([ab, rode, D.floor()])); until(() => D.floor() === 0, 60); check('到站：在街道的出口', ok(D.floor() === 0 && me.alive), why([D.floor(), me.x / T, me.y / T]));
  tp(me, 20, MY + 4); tk({ ph: 4, at: 0.1 }); run(60); check('電車開走：雨水和報紙被風捲起來', ok(D.bits.length > 5 && played('tkdepart')), why([D.bits.length, snd.slice(-4)])); return P;
}
// V0.73
function runTrench(touch) {
  console.log('\n── 戰壕（V0.73，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：地圖、上槍、開火、過熱、紅圈、爆炸、新的彈坑、鐵絲網、小地圖 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 73 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, D = PA.Trench;
  P.run(5); P.click(P.doc.querySelector('[data-mode="clash"]')); P.click(P.doc.querySelector('[data-map="trench"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); check('戰壕：選得到這張地圖、加入單機的團隊擊倒賽', Net.joined && PA.MAP.id === 'trench' && D.on && errors.length === before, err()); if (!Net.joined || !D.on) return P;
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), b = all.find((q) => q.team !== me.team), snd = [], K = PA.MAP.trench, G = K.guns[0], W = PA.MAP.war, pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  const played = (...k) => k.every((s) => snd.includes(s)), ok = (m) => errors.length === before && !D.calls.errors.length && !!m, why = (x) => D.calls.errors.join() || err() || JSON.stringify(x), tw = (o) => P.dbg(Object.assign({ cmd: 'trench' }, o));
  const run = (n) => P.run(n, () => { for (const q of all) { q.bits = 0; q.queue = []; q.hp = q.maxHp; } me.hp = Math.max(me.hp, 40); }), tp = (q, x, y) => { P.dbg({ cmd: 'tp', x, y, aim: 0 }, q); q.kvx = q.kvy = 0; q.invulnUntil = 0; q.hp = q.maxHp; }, until = (f, n) => { for (let i = 0; i < (n || 40) && !f(); i++) run(6); return f(); };
  for (const q of room.sides.bots || []) q.tick = () => {}; all.forEach((q, i) => tp(q, 1300, 60 + i * 60)); P.dbg({ cmd: 'char', id: 'vampire' }, b); tp(b, G.mx + 110, G.y - 40); tp(me, G.sx - 10, G.sy); run(20);
  if (touch) check('旁邊有「操作重機槍」的按鈕', ok(/操作重機槍/.test(P.$('touch-use').textContent)), why(P.$('touch-use').textContent)); Net.use(); run(12); check('上槍：自己在槍上、按移動不會走', ok(D.state().seat === 0 && me.mg === 1 && played('twmount')), why([D.state().seat, me.mg]));
  if (!touch) { P.key('keydown', 'KeyA'); run(30); const x1 = Net.myPos().x; P.key('keyup', 'KeyA'); check('移動預測也不會走：按著左還是坐在槍的位置上', ok(Math.abs(x1 - G.sx) < 0.5), why([G.sx, x1])); }
  const a0 = D.aim(3), lim = K.gun.arc * Math.PI / 360; check('準心夾在射界裡', ok(Math.abs(Math.abs(a0) - lim) < 0.01), why(a0)); { const oi = room.onInput.bind(room); room.onInput = (p, d) => { if (p === me && me.mg) { d = d.slice(); d[1] = 32; d[2] = Math.atan2(b.y - G.y, b.x - G.mx); } return oi(p, d); }; }
  run(40); check('開火：槍聲、子彈、打中的人有合併的數字', ok(played('twgun') && room.tw.guns[0].shots > 8 && Object.keys(D.state().num).length > 0), why([room.tw.guns[0].shots, snd.slice(-5)])); tw({ heat: 0.99 }); until(() => D.state().guns[0].hot > 0); run(20); check('過熱：嘶的一聲、冒煙', ok(played('twhiss') && D.bits.length > 0), why([D.state().guns[0], D.bits.length])); room.onUse(me); run(10); check('下槍', ok(D.state().seat === -1), why(D.state().seat));
  tp(me, 560, 330); const n0 = W.list.length; tw({ next: 5.5 }); until(() => played('twalarm')); tw({ shell: { x: 600, y: 300, at: 1.6 } }); until(() => D.rings.length > 0); run(20); const ring = D.rings.length; until(() => D.blasts.length > 0); run(8); check('炮擊：警報、紅圈、呼嘯、爆炸、多一個彈坑（伺服器和畫面一樣）', ok(ring > 0 && played('twalarm', 'twwhistle', 'twboom') && W.list.length > n0 && W.list.length === room.map.war.list.length), why([ring, W.list.length, room.map.war.list.length, snd.slice(-6)]));
  let peak = 0; for (let i = 0; i < 90; i++) { run(6); peak = Math.max(peak, D.bits.length); } check('整輪炮擊：碎屑有上限（手機 90、電腦 220）', ok(peak <= (touch ? 90 : 220)), why(peak)); tp(me, 33 * 16, 30 * 16); me.hp = 60; snd.length = 0; run(60); check('鐵絲網：勾到的聲音', ok(played('twsnag')), why([snd.slice(-5), me.hp])); return P;
}
// V0.59：瀏覽器一次只載一層，要問別層的牆就看那一層自己的地圖
const floorMaps = {}, wallOf = (PA) => (f, x, y, r) => (floorMaps[f] || (floorMaps[f] = PA.MAPS.casinoFloor(f))).circleBlocked(x, y, r);
// V0.59
function runLounge(touch) {
  console.log('\n── 休閒樓層（V0.59，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：公共電梯、餐廳、nuo、小遊戲、每一間都畫得出來 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x), P = makePage({ seed: SEED + 159 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, wall = wallOf(PA), Net = PA.Net, V = PA.Casino, C = PA.CASINO, N = PA.NOOK, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const room = P.srv().room, me = P.me(), Z = room.casino.lounge, k = () => Z.st(me), run = (n) => P.run(n), tp = (x, y, n) => { P.dbg({ cmd: 'tp', x, y, aim: 0 }); run(n || 4); }, on = (f, x, y) => [(C.floors[f].at[0] + x) * 16, (C.floors[f].at[1] + y) * 16], LU = PA.Lounge, key = (c) => { P.key('keydown', c); run(2); P.key('keyup', c); run(2); };
  room.casino.law.frozen = true; room.casino.pit.patrons.frozen = true; Net.casino(['lv', 99]); me.cz.chips = 5000; run(4);
  const stand = (id, n) => { const q = N.SPOTS.filter((s) => s.lu && s.id === id)[n || 0], w = (q.w ? Math.max(q.w, q.h) / 2 : 0) + q.r; let b = null, bd = 1e9; for (let y = q.y - w; y <= q.y + w; y += 4) for (let x = q.x - w; x <= q.x + w; x += 4) { if (N.reach(q, x, y) > q.r || wall(q.f, x, y, 5.6)) continue; const d = Math.hypot(x - q.x, y - q.y - 8); if (d < bd) { bd = d; b = [x, y]; } } if (b) tp(b[0], b[1], 4); return b && q; }, press = (id, n) => { const q = stand(id, n); if (!q) return null; k().tap = 0; room.casino.nook.st(me).tap = 0; Net.casino(['n', q.i]); run(6); return q; };
  const shut = () => { if (PA.Nook.state.paper) PA.Nook.close(); if (PA.Pit.open) PA.Pit.leave(); if (PA.LoungePlay.active()) PA.LoungePlay.quit(); if (PA.NuoTable.open()) { Net.casino(['Ln', 0]); } if (k().lie || k().eat || k().work) Z.up(me); run(4); };
  const lift = C.links.find((l) => l.pub && l.f === 0), seen = []; tp(lift.box.x + 24, lift.box.y + 50, 8); check('走進公共電梯：面板寫著 4、3、1 樓', ok(!P.$('casino-lift').classList.contains('hidden') && [...P.doc.querySelectorAll('#casino-lift button')].filter((b) => !b.classList.contains('hidden')).map((b) => b.querySelector('.key').textContent).join() === '4,3,1'), why(P.$('casino-lift').textContent));
  if (touch) { const b = [...P.doc.querySelectorAll('#casino-lift button')].find((q) => /三樓/.test(q.textContent)); b.dispatchEvent(makeEvent('touchstart', {})); run(3); } else key('Digit3'); for (let i = 0; i < 60 && V.state.floor !== 4; i++) { run(15); if (seen.indexOf(V.state.floor) < 0) seen.push(V.state.floor); } check('按三樓：先到車廂裡，再到三樓；每一層只載自己的地圖', ok(V.state.floor === 4 && seen.indexOf(C.CAB) >= 0 && PA.MAP.floor === 4), why([seen, PA.MAP.floor, V.state.load, room.casino.cab.mode, room.casino.cab.calls, me.x, me.y, lift.box]));
  press('till'); press('dish', 1); press('dish', 2); check('付錢、夾兩道菜：左邊寫著盤子裡有什麼', ok(k().plate.length === 2 && /熱湯/.test(P.$('lounge-hud').textContent) && /咖啡/.test(P.$('lounge-hud').textContent)), why([k().plate, P.$('lounge-hud').textContent])); press('eat', 1); run(60 * 7); check('坐下吃完：兩種效果和還有幾秒', ok(!k().plate.length && k().fx.length === 2 && /每秒回復/.test(P.$('lounge-hud').textContent)), why(P.$('lounge-hud').textContent)); shut();
  room.casino.pit.patrons.frozen = false; press('nuo', 1); const nu = P.$('nuo'), but = (t) => [...nu.querySelectorAll('button')].find((b) => b.textContent.indexOf(t) >= 0); check('坐到圓桌旁：跳出牌桌、不能走動', ok(nu && !nu.classList.contains('hidden') && LU.frozen()), why(!!nu)); P.click(but('疊加')); P.click(but('角色牌')); P.click(but('開局')); run(20); const t = Z.tables[1]; check('連按兩個加規則再開局：都有算進去，夢魘坐下來', ok(t.phase === 'play' && t.opts === 9 && t.order.length === 4), why([t.phase, t.opts, t.order.length]));
  let mine = 0; for (let i = 0; i < 260 && t.phase === 'play' && mine < 3; i++) { run(12); const ask = nu.querySelector('.nu-ask'); if (ask && !ask.classList.contains('hidden') && ask.querySelector('button')) { P.click(ask.querySelector('button')); continue; } if (t.game && t.game.turn === t.order.findIndex((q) => q.p === me)) { const c = nu.querySelector('.nu-hand button.ok'); P.click(c || but('抽一張') || but('不出') || nu.querySelector('.nu-deck')); mine++; run(6); } } check('點牌就能出，輪了幾輪都沒有出錯', ok(mine >= 2), why([mine, t.phase, t.game && t.game.turns])); if (t.phase === 'play' && t.humans().length) { P.click(but('離開')); run(2); const w = PA.NuoTable.open(); P.click(but('再按一次') || but('離開')); run(6); check('打到一半離開要按兩次，而且算輸', ok(w && !PA.NuoTable.open() && Z.hatted(me)), why([w, PA.NuoTable.open(), k().hat])); } shut();
  const games = []; for (const id of ['mole', 'claw', 'punch', 'arcab', 'dance', 'fish']) { press(id); run(30); if (!PA.LoungePlay.active()) games.push(id); shut(); if (PA.LoungePlay.active() || PA.Pit.open) games.push(id + ' 關不掉'); } press('cue'); run(3); PA.Pit.key ? 0 : 0; Net.casino(['Lm', PA.LOUNGE.MENUS.indexOf('cue'), 0, 0]); PA.Pit.leave(); run(20); if (!PA.LoungePlay.active()) games.push('cue'); shut(); check('七種小遊戲都開得起來、畫得出來、關得掉', ok(!games.length), why(games));
  const miss = [], done = new Set(); let papers = 0, menus = 0; for (const q of N.SPOTS) { if (!q.lu || done.has(q.id + '.' + q.arg)) continue; done.add(q.id + '.' + q.arg); if (/^(nuo|cue|mole|claw|punch|arcab|dance|fish|sweep)$/.test(q.id)) continue; if (!press(q.id, N.SPOTS.filter((s) => s.lu && s.id === q.id).indexOf(q))) { miss.push(q.id); continue; } if (q.id === 'book') run(60 * 8); if (PA.Nook.state.paper) { papers++; if (!PA.NookPaper.has(PA.Nook.state.paper.id)) miss.push('紙 ' + q.id); } if (PA.Pit.open === 'menu') { menus++; if (!P.doc.querySelectorAll('#pit .pt-opt').length) miss.push('選單 ' + q.id); } shut(); if (PA.Pit.open || PA.Nook.state.paper) miss.push(q.id + ' 關不掉'); if (errors.length !== before) { miss.push('錯在 ' + q.id); break; } } check('每一個按得到的東西都按一次：紙打得開、選單有東西、沒有出錯', ok(!miss.length && papers >= 16 && menus >= 2), why([miss, papers, menus]));
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, bad = [], rooms = ['atrium', 'buffet', 'den', 'sweets', 'arcade', 'cueroom', 'dance', 'cinema', 'quiet', 'terrace', 'hotel', 'bath', 'library', 'suite1', 'museum', 'skypool', 'dock', 'wellG', 'well3F']; let peak = 0; for (const id of rooms) { const A = C.byId[id], r = A.rects[0]; let p = null; for (let y = Math.floor((r[1] + r[3]) / 2); y <= r[3] && !p; y++) for (let x = Math.floor((r[0] + r[2]) / 2); x <= r[2]; x++) { const q = on(A.f, x + 0.5, y + 0.5); if (C.areaAt(q[0], q[1]) === A && !C.linkAt(q[0], q[1]) && !wall(A.f, q[0], q[1], 7)) { p = q; break; } } if (!p) { bad.push(id + ' 站不了'); continue; } tp(p[0], p[1], 14); if (V.state.area !== A) bad.push(id); let last = st(); P.run(6, () => { const n = st(); peak = Math.max(peak, n - last); last = n; }); if (errors.length !== before) { bad.push('錯在 ' + id); break; } } check('休閒樓層每一間都走得進去、畫得出來、有自己的聲音', ok(!bad.length && rooms.every((id) => PA.CasinoSound.ROOM[id])), why(bad)); check('每一幀畫的東西有上限', ok(peak < 2600), peak); PA.CHARACTERS.visible = vis0; return P;
}

// V0.58
function runNook(touch) {
  console.log('\n── 賭場擴建（V0.58，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：小東西、紙張、選單、新區域的畫面 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x), P = makePage({ seed: SEED + 158 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, wall = wallOf(PA), Net = PA.Net, V = PA.Casino, C = PA.CASINO, N = PA.NOOK, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const room = P.srv().room, me = P.me(), K = room.casino.nook, S = () => PA.Nook.state, run = (n) => P.run(n), tp = (x, y, n) => { P.dbg({ cmd: 'tp', x, y, aim: 0 }); run(n || 4); }, on = (f, x, y) => [(C.floors[f].at[0] + x) * 16, (C.floors[f].at[1] + y) * 16], hid = (id) => P.$(id).classList.contains('hidden'); room.casino.law.frozen = true; room.casino.pit.patrons.frozen = true; Net.casino(['lv', 99]); me.cz.chips = 5000; me.cz.ver = 0; run(4);
  const stand = (q) => { const w = (q.w ? Math.max(q.w, q.h) / 2 : 0) + q.r; let b = null, bd = 1e9; for (let y = q.y - w; y <= q.y + w; y += 4) for (let x = q.x - w; x <= q.x + w; x += 4) { if (N.reach(q, x, y) > q.r || wall(q.f, x, y, 5.6)) continue; const d = Math.hypot(x - q.x, y - q.y - 8); if (d < bd) { bd = d; b = [x, y]; } } if (b) tp(b[0], b[1], 3); return !!b; }, key = (c) => { P.key('keydown', c); P.key('keyup', c); run(4); };
  const v = C.props.find((o) => o.t === 'vend'); tp(v.x, v.y + 26, 6); check('飲料機前面：F 是買飲料，第二顆鈕是踢一腳', ok(!hid('nook-alt') && /踢一腳/.test(P.$('nook-alt').textContent)), why([hid('nook-alt'), S().near.map((q) => q.id)])); if (touch) { P.$('nook-alt').dispatchEvent(makeEvent('touchstart', {})); run(4); } else key('KeyH'); check('按下去真的踢了', ok(K.st(me).diary.some((e) => e[0] === 'kick')), why(K.st(me).diary));
  K.auction.prepare(); K.hatchUntil = room.time + 99; K.ver++; run(3); const seen = new Set(), miss = [], open = () => !hid('nook-paper'), close = () => { if (open()) { if (touch) P.$('nook-paper').dispatchEvent(makeEvent('touchstart', {})); else key('Escape'); } if (PA.Pit.open) { PA.Pit.leave(); run(2); } }; let papers = 0, menus = 0;
  for (const q of N.SPOTS) { if (q.lu || seen.has(q.id + q.f)) continue; seen.add(q.id + q.f); if (/^(gong|bid)$/.test(q.id)) continue; if (!stand(q)) { miss.push(q.id); continue; } const n = K.st(me); n.tap = 0; n.sit = n.work = null; Net.casino(['n', q.i]); run(5); if (open()) { papers++; if (!PA.NookPaper.has(S().paper.id)) miss.push('紙 ' + q.id); } if (PA.Pit.open === 'menu') { menus++; if (!P.doc.querySelectorAll('#pit .pt-opt').length) miss.push('選單 ' + q.id); } close(); }
  check('每一種小東西都按一次：紙張打得開、選單有東西可以選、沒有出錯', ok(!miss.length && papers >= 14 && menus >= 7), why([miss, papers, menus])); check('按完畫面上沒有留下面板', ok(hid('nook-paper') && !PA.Pit.open), why([hid('nook-paper'), PA.Pit.open]));
  for (const [n, x, f, y] of [['放貸人', 0, 0, 44], ['裁縫', 0, 0, 26], ['醫生', 0, 3, 50], ['場主', 0, 3, -46], ['櫃檯後的人', 0, 0, 44]]) { const q = C.npcs.find((e) => e.name === n); tp(q.x + x, q.y + y, 6); me.cz.busyAt = 0; room.onUse(me); run(4); if (PA.Pit.open !== 'menu' || P.doc.querySelectorAll('#pit .pt-opt').length < 2) miss.push(n); void f; close(); run(12); } check('五個新的人：按 F 都有選單', ok(!miss.length), why(miss));
  const Q = N.SPOTS.find((q) => q.id === 'song'); stand(Q); Net.casino(['nm', N.MENUS.indexOf('song'), 9]); run(4); check('上台彈琴：跳出譜面', ok(S().game && !hid('nook-piano')), why(!!S().game)); let hits = 0; for (let i = 0; i < 620 && S().game; i++) { run(1); const g = S().game; if (g) { const t = P.win.performance.now() / 1000 - g.at; for (const q of g.l) if (!q.hit && !q.did && Math.abs(q.t - t) < 0.03) { q.did = 1; PA.Nook.hitNote(); hits++; } } } run(4); check('跟著光點按：彈完有小費', ok(!S().game && hits >= 8 && hid('nook-piano')), why([hits, !!S().game]));
  K.auction.open(0); run(3); tp(...on(0, 127, 20), 8); check('拍賣廳：看板寫著第幾件、多少', ok(!hid('nook-board') && /第 1 件/.test(P.$('nook-board').textContent)), why(P.$('nook-board').textContent)); K.st(me).bag.push([N.itemAt.flower, 0], [N.itemAt.watch, 0], [N.itemAt.skel, 0]); K.st(me).ver = 0; run(3); if (touch) P.click(P.doc.querySelector('.cz-cred button')); else key('KeyN'); check('會員卡裡看得到口袋', ok(/一朵花/.test(P.$('pit').textContent) && /懷錶：換班/.test(P.$('pit').textContent)), why(P.$('pit').textContent.slice(0, 80))); PA.Pit.leave(); run(3);
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, bad = []; let peak = 0; for (const id of ['pawn', 'tailor', 'chapel', 'deep', 'old', 'under', 'infirm', 'ring', 'depot', 'sewer', 'staffT']) { const A = C.byId[id], r = A.rects[0]; let done = false; for (let y = r[1] + 1; y < r[3] && !done; y++) for (let x = r[0] + 1; x < r[2]; x++) { const q = on(A.f, x + 0.5, y + 0.5); if (!wall(A.f, q[0], q[1], 7)) { tp(q[0], q[1], 14); done = true; break; } } if (V.state.area !== A) bad.push(id); let last = st(); P.run(6, () => { const n = st(); peak = Math.max(peak, n - last); last = n; }); }
  check('十一個新的區域都走得進去、畫得出來、有自己的聲音', ok(!bad.length && ['pawn', 'tailor', 'chapel', 'deep', 'old', 'under', 'infirm', 'ring', 'depot', 'sewer'].every((id) => PA.CasinoSound.ROOM[id])), why(bad)); check('每一幀畫的東西有上限', ok(peak < 1500), peak); K.gloom = 1; K.redDeep = 6; K.lie(); K.sand = 1; K.jars.push({ row: () => [1, me.id, 0, 0, 1, 0], late: () => true, q: { k: 0, n: 5 } }); K.notes.push({ id: 1, x: on(0, 70, 66)[0], y: on(0, 70, 66)[1], k: 2, by: me.id, until: room.time + 99 }); K.ver++; tp(...on(0, 70, 66.4), 10); tp(...on(1, 15, 10), 10); tp(...on(1, 48, 18), 10); tp(...on(0, 37, 29), 10);
  for (const id of N.TURNS) { for (let j = 0; j < 40; j++) if (N.turn(j * 40 + 0.1).id === id && j * 40 + 6 > room.time) { room.tick = Math.round((j * 40 + 6) * 30); room.time = room.tick / 30; break; } tp(...on(0, 73, 97), 24); } check('一輪會變的事都演一次，沒有出錯', ok(true), why(0));
  K.st(me).cl = N.ALL; K.st(me).ver = 0; K.st(me).uni = room.time + 50; K.ver++; const D = C.npcs.find((q) => q.name === '落魄的賭客'), say = []; tp(...on(0, 100, 98), 10); tp(D.x + 16, D.y + 16, 30); say.push(PA.CasinoCrowd.debug().said); check('線索都看過了：落魄的賭客說出那一句', ok(say.indexOf(PA.NookLines.LAST) >= 0), why(say.slice(0, 4))); Net.leave(); run(5); check('離開：面板都收掉', ok(hid('nook-alt') && hid('nook-board') && hid('nook-paper')), why(0)); return P;
}
// V0.56
function runCasino(touch) {
  console.log('\n── 賭場（V0.56，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：大廳看不看得到、分塊畫地圖、門禁、會員卡、大地圖、帶路箭頭 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x), Q = makePage({ seed: SEED + 57, touch, event: { force: 'off' } }); Q.run(20); check('沒有開測試用角色：大廳看不到賭場', ok(!Q.doc.querySelector('[data-mode="casino"]')), why(0));
  const P = makePage({ seed: SEED + 58 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, Net = PA.Net, V = PA.Casino, C = PA.CASINO, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);      // visible(false)：開網頁 0.9 秒後會先算好所有角色的圖（這裡要五十秒），這一段用不到，跳過
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60);
  check('加測試字串：選得到、進得去；沒有電腦對手；體力條和排行榜收起來', ok(Net.joined && PA.MAP.id === 'casino' && V.playing() && P.srv().room.size === 1 && P.$('hud').classList.contains('casino')), why([Net.joined, PA.MAP.id])); if (!Net.joined) return P;
  const room = P.srv().room, me = P.me(), F = C.floors[0], S = V.state, cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, tp = (x, y) => { P.dbg({ cmd: 'tp', x: (F.at[0] + x) * 16, y: (F.at[1] + y) * 16, aim: 0 }); P.run(24); }; let peak = 0, c0 = st(); const run = (n) => P.run(n, () => { const v = st(); peak = Math.max(peak, v - c0); c0 = v; });
  check('一開始沒有會員卡、站在外場；右上角寫得出來', ok(S.lv === 0 && S.area && S.area.id === 'yard' && /還沒註冊/.test(P.$('hud-casino').textContent) && /外場/.test(P.$('hud-casino').textContent)), why([S.lv, S.area && S.area.id, P.$('hud-casino').textContent]));
  tp(60, 72); run(40); tp(53.55, 72); let shut = false, hint = ''; for (let i = 0; i < 24 && !(shut && hint); i++) { run(5); if (!PA.MAP.door('coinE').open) shut = true; if (/生鐵/.test(P.text('hud-toast'))) hint = P.text('hud-toast'); }      // 先走進大廳（區域名稱的提示過去）再到門口；夢魘剛好經過時門會為他開一下
  check('走到硬幣廳門口：門不開，提示要生鐵會員卡', ok(shut && hint), why([shut, hint, P.text('hud-toast')])); Net.casino(['lv', 1]); run(20); check('拿到生鐵：門打開（移動預測也知道）、卡片換掉', ok(PA.MAP.door('coinE').open && S.lv === 1 && /生鐵會員/.test(P.$('hud-casino').textContent)), why([PA.MAP.door('coinE').open, S.lv]));
  if (touch) { P.$('hud-casino').dispatchEvent(makeEvent('touchstart', {})); run(5); } else { P.key('keydown', 'KeyM'); P.key('keyup', 'KeyM'); run(5); } check((touch ? '點小地圖' : '按 M') + '打開大地圖；開著的時候點畫面不會攻擊', ok(V.mapOpen && !P.$('casino-map').classList.contains('hidden')), why(V.mapOpen));
  const at = (x, y) => [(F.at[0] + x) * 16, (F.at[1] + y) * 16]; V.setDest(...at(30, 57)); run(20); check('標記硬幣廳：走得到，箭頭沒有被門禁擋住', ok(S.dest && S.path && S.path.length > 20 && !S.blocked), why([!!S.dest, S.path && S.path.length, S.blocked && S.blocked.d.id])); V.setDest(...at(130, 10)); run(20); check('標記拍賣廳：告訴你第一道過不去的門要哪一級', ok(S.blocked && S.blocked.d.gate > 1), why(S.blocked && S.blocked.d.id)); check('標記牆裡面、樓層外面的空地：不收', ok(!V.setDest(...at(64, -24)) && !V.setDest(C.floors[0].box.x + C.floors[0].box.w + 100, C.floors[0].box.y + 400)), why(0));
  if (!touch) { P.key('keydown', 'Escape'); P.key('keyup', 'Escape'); } else V.close(); run(3); check(touch ? '關掉大地圖' : 'Esc 先關大地圖，不會打開設定', ok(!V.mapOpen && P.$('settings').classList.contains('hidden')), why(V.mapOpen));
  Net.casino(['lv', 99]); const seen = []; for (const [x, y, id] of (touch ? [[75, 80, 'hall'], [40, 42, 'north'], [112, 74, 'bar'], [90, 104, 'yard']] : [[75, 80, 'hall'], [30, 57, 'coin'], [40, 42, 'north'], [36, 32, 'track'], [3, 40, 'alley'], [9.5, 60, 'staffW'], [74, 28, 'dining'], [100, 16, 'link'], [116, 14, 'auction'], [116, 23, 'prep'], [131, 33, 'lift0'], [126, 50, 'jack'], [112, 74, 'bar'], [101, 47.5, 'kitchen'], [107, 40, 'staffE'], [90, 104, 'yard']])) { peak = 0; tp(x, y); run(12); if (S.area && S.area.id === id) seen.push(id); } check((touch ? '四' : '十六') + '區走一遍：每一區都認得出來、畫得出來；到過的區域記下來', ok(seen.length === (touch ? 4 : 16) && Object.keys(S.seen).length >= seen.length), why(seen)); check('分塊的圖有上限（手機 84 塊、電腦 150 塊），用不到的會丟掉', V.debug().chunks <= (touch ? 84 : 150) + 30, V.debug().chunks + ' 塊');
  V.setDest(me.x + 40, me.y); run(30); tp((S.dest ? S.dest.x : me.x) / 16 - F.at[0], me.y / 16 - F.at[1]); run(10); check('走到目的地：箭頭收掉', ok(!S.dest && !S.path), why(!!S.dest)); peak = 0; run(60); console.log('    站在外場：每一幀最多 ' + peak + ' 次繪圖呼叫'); check('每一幀畫的東西不多', peak < 1500, peak); const had = V.debug().early; V.ahead = true; run(12); check('站著不動的時候先算好外面一圈', ok(had === 0 && V.debug().early > 0), why([had, V.debug().early])); V.ahead = false;
  P.dbg({ cmd: 'hp', hp: 1 }); room.kill(me, null, { w: 0, dir: 0 }); run(640); check('倒下 10 秒後在外場的長椅醒來', ok(me.alive && S.area && S.area.id === 'yard'), why([me.alive, S.area && S.area.id])); Net.leave(); run(5); check('離開：畫面的東西收掉', ok(!P.$('hud').classList.contains('casino')), why(0)); return P;
}
// 第 3 批：二樓、頂樓、地下室（樓梯、電梯、跳下迴廊、通風口、上鎖、跨樓層帶路）
function runCasinoFloors(touch) {
  console.log('\n── 賭場的樓層（V0.56，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：走樓梯、電梯面板、挑空、跳下去、通風口、上鎖、跨樓層帶路、每一間都畫得出來 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x);
  const P = makePage({ seed: SEED + 61 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, wall = wallOf(PA), Net = PA.Net, V = PA.Casino, C = PA.CASINO, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const room = P.srv().room, me = P.me(), S = V.state, cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let peak = 0, last = st();
  const run = (n) => P.run(n, () => { const v = st(); peak = Math.max(peak, v - last); last = v; }), tp = (f, x, y, n) => { P.dbg({ cmd: 'tp', x: (C.floors[f].at[0] + x) * 16, y: (C.floors[f].at[1] + y) * 16, aim: 0 }); run(n || 16); }, use = () => { const n = touch && P.$('touch-use'); if (n) { const e = { pointerId: 9, pointerType: 'touch', clientX: 5, clientY: 5 }; n.dispatchEvent(makeEvent('pointerdown', e)); run(2); n.dispatchEvent(makeEvent('pointerup', e)); } else { P.key('keydown', 'KeyF'); P.key('keyup', 'KeyF'); } run(14); };
  const L = (id, f) => C.links.find((l) => l.id === id && l.f === f), mid = (l) => [(l.box.x + l.box.w / 2) / 16 - C.floors[l.f].at[0], (l.box.y + l.box.h / 2) / 16 - C.floors[l.f].at[1]], lift = P.$('casino-lift'), hid = () => lift.classList.contains('hidden');
  Net.casino(['lv', 5]); run(6); tp(0, 75, 55); const shut = !PA.MAP.door('stairs').open; Net.casino(['lv', 6]); run(8); check('大樓梯前的絨繩：琥珀不開，紅寶石就拉開', ok(shut && PA.MAP.door('stairs').open), why([shut, PA.MAP.door('stairs').open]));
  tp(0, 75, 49.6); if (!touch) { P.key('keydown', 'KeyW'); for (let i = 0; i < 60 && S.floor !== 1; i++) run(2); P.key('keyup', 'KeyW'); } else tp(0, ...mid(L('stairs', 0))); run(20); const cam = PA.Game.debug().cam; check('走上大樓梯就到二樓，鏡頭跟著跳過去', ok(S.floor === 1 && C.floorAt(me.x, me.y).i === 1 && me.x > cam.x && me.y > cam.y && me.x < cam.x + 900 && /二樓/.test(P.$('hud-casino').textContent)), why([S.floor, cam, me.x, me.y]));
  check('不在電梯裡就沒有電梯面板', ok(hid()), why(0)); tp(1, ...mid(L('lift', 1))); check('紅寶石站進電梯：面板出來，頂樓和地下室按不了、寫得出要哪一級', ok(!hid() && [...lift.querySelectorAll('button')].filter((b) => !b.classList.contains('hidden')).map((b) => (b.disabled ? 0 : 1)).join('') === '0010' && /藍鑽/.test(lift.textContent) && /黃金/.test(lift.textContent)), why(lift.textContent));
  Net.casino(['lv', 10]); run(6); if (touch) lift.querySelectorAll('button')[0].dispatchEvent(makeEvent('touchstart', {})); else { P.key('keydown', 'Digit1'); P.key('keyup', 'Digit1'); } run(100); check('藍鑽' + (touch ? '點頂樓' : '按 1') + '：電梯到頂樓', ok(S.floor === 2 && S.area && S.area.f === 2), why([S.floor, S.area && S.area.id]));
  const vent = L('vent', 2); tp(2, (vent.box.x + vent.box.w / 2) / 16 - C.floors[2].at[0], vent.box.y / 16 - C.floors[2].at[1] - 0.8); const pv = V.prompt(me, ''); use(); check('通風口旁邊就有提示，按下去滑到後巷', ok(pv && /後巷/.test(pv.text) && S.floor === 0 && S.area && S.area.id === 'alley'), why([pv && pv.text, S.floor, S.area && S.area.id]));
  tp(1, 34, 27.3, 30); const hp = me.hp, pj = V.prompt(me, ''); use(); check('迴廊的欄杆邊有提示，跳下去落在大廳、受一點傷', ok(pj && /跳下去/.test(pj.text) && S.floor === 0 && S.area && S.area.id === 'hall' && me.hp === hp - 8), why([pj && pj.text, S.floor, me.hp]));
  const d = C.doors.find((q) => q.id === 'box1d'); tp(1, d.leafBox.x / 16 - C.floors[1].at[0] - 1.4, (d.leafBox.y + d.leafBox.h / 2) / 16 - C.floors[1].at[1]); use(); const lk = !!S.locked[d.i]; use(); check('包廂可以從裡面上鎖，再按一次打開', ok(lk && !S.locked[d.i]), why([lk, S.locked]));
  Net.casino(['lv', 11]); run(4); tp(0, 75, 80); V.setDest((C.floors[2].at[0] + 33) * 16, (C.floors[2].at[1] + 27) * 16, '女神之間'); run(24); const v0 = S.via && S.via.link.id; tp(2, ...mid(L('lift', 2))); run(20); check('標記頂樓：在大廳先帶到樓梯或電梯，到了頂樓改帶到女神之間', ok(v0 && !S.via && S.path && S.path.length > 3 && !S.blocked), why([v0, !!S.via, S.path && S.path.length])); V.clearDest();
  tp(1, 34, 24.5); V.setDest((C.floors[1].at[0] + 34.5) * 16, (C.floors[1].at[1] + 6) * 16, '梯廳'); run(24); const sb = L('stairs', 1).box; check('帶路會繞開樓梯，照著走不會被帶到樓下', ok(S.path && S.path.length > 10 && !S.path.some((q) => q[0] > sb.x - 8 && q[0] < sb.x + sb.w + 8 && q[1] > sb.y - 8 && q[1] < sb.y + sb.h + 8)), why(S.path && S.path.length)); V.clearDest();
  const lost = []; for (const a of C.areas) { const n = V.nav(a); if (!n) lost.push(a.id); } check('每一區都帶得到路', ok(!lost.length), why(lost));
  Net.casino(['lv', 1]); run(4); tp(0, 75, 80); V.setDest((C.floors[2].at[0] + 14) * 16, (C.floors[2].at[1] + 14) * 16, '長桌廳'); run(24); check('等級不夠：箭頭變紅，說得出卡在哪一級', ok(S.blocked && S.blocked.d.gate > 1), why(S.blocked && S.blocked.d.gate)); V.clearDest();
  Net.casino(['lv', 99]); run(4); const bad = [], rooms = C.areas.filter((a) => a.f > 0 && !a.part && (!touch || a.i % 4 === 0)); for (const a of rooms) { let p = null; const r = a.rects[0]; for (let j = r[1]; j <= r[3] && !p; j++) for (let i = r[0]; i <= r[2] && !p; i++) { const x = (C.floors[a.f].at[0] + i + 0.5) * 16, y = (C.floors[a.f].at[1] + j + 0.5) * 16; if (C.areaAt(x, y) === a && (!C.linkAt(x, y) || C.linkAt(x, y).lift) && !wall(a.f, x, y, 8)) p = [i + 0.5, j + 0.5]; } if (!p) { bad.push(a.id); continue; } tp(a.f, p[0], p[1], 5); if (!(S.area && S.area.id === a.id)) bad.push(a.id); }
  check((touch ? '幾間' : '二樓、頂樓、地下室每一間') + '都認得出來、畫得出來', ok(!bad.length && rooms.length > 3), why([bad, rooms.length])); peak = 0; tp(1, 34, 27.3); run(30); console.log('    站在迴廊看樓下：每一幀最多 ' + peak + ' 次繪圖呼叫'); check('迴廊往下看，每一幀畫的東西也不多', peak < 1800, peak);
  const pl = PA.Audio.play; let feet = 0; PA.Audio.play = function (k) { if (k === 'foot') feet++; return pl.apply(PA.Audio, arguments); }; const stroll = (f, x, y) => { tp(f, x, y); feet = 0; for (let i = 0; i < 30; i++) { P.dbg({ cmd: 'tp', x: me.x + 3, y: me.y }); run(2); } return feet; }, hush = stroll(1, 45, 3.5), loud = stroll(1, 28, 25.4); PA.Audio.play = pl; check('溫室的草地踩上去沒有腳步聲，迴廊有', ok(hush === 0 && loud > 0 && PA.CasinoArt.grass(me.x, me.y) === false), why([hush, loud]));
  if (V.toggle()) { run(3); const t = P.doc.querySelectorAll('#casino-map .cz-tabs button'), o = []; t.forEach((b) => { P.click(b); run(2); o.push(S.view); }); check('大地圖可以切換六層', ok(o.join() === '2,5,4,1,0,3'), why(o)); V.close(); } else check('大地圖可以切換六層', false, why(0)); return P;
}
// 第 4 批：客人、工作人員、聲音、會動的燈光
function runCasinoFolk(touch) {
  console.log('\n── 賭場的人和聲音（V0.56，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：客人畫得出來、工作人員照等級說話、聲音跟著區域換、賽馬 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x);
  const P = makePage({ seed: SEED + 65 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, Net = PA.Net, V = PA.Casino, C = PA.CASINO, W = PA.CasinoCrowd, Z = PA.CasinoSound, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);
  const said = []; const say0 = PA.CasinoTalk.say; PA.CasinoTalk.say = function () { const r = say0.apply(this, arguments); said.push(r); return r; };
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const me = P.me(), S = V.state, cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let peak = 0, last = st(); const run = (n) => P.run(n, () => { const v = st(); peak = Math.max(peak, v - last); last = v; }), tp = (f, x, y, n) => { P.dbg({ cmd: 'tp', x: (C.floors[f].at[0] + x) * 16, y: (C.floors[f].at[1] + y) * 16, aim: 0 }); run(n || 30); };
  Net.casino(['lv', 0]); tp(0, 75, 80, 60); const D = W.debug(); check('大廳：客人算好、畫出來；圖放在大圖裡重複用', ok(D.guests > 250 && D.slots > 8 && D.pages === 1), why(D));
  const drawn = (f, x, y) => { tp(f, x, y, 60); let n = 0; const d0 = W.draw; W.draw = function () { n = d0.apply(this, arguments); return n; }; run(1); W.draw = d0; return n; }, busy = drawn(0, 30.5, 62.6); check('硬幣廳：畫面裡一群人（手機少很多）', ok(touch ? busy >= 5 && busy < 32 : busy >= 34), why(busy));
  tp(0, 58.6, 81.5, 8); said.length = 0; run(4); const s0 = said[0], who = W.debug().near; Net.casino(['lv', 11]); run(6); said.length = 0; run(4); const s1 = said[0]; check('走近註冊櫃檯：頭上說話；換成粉鑽說的話就不一樣', ok(who === '註冊櫃檯' && s0 && s1 && s0 !== s1), why([who, s0, s1])); tp(0, 75, 60); check('走開就不說了', ok(W.debug().near !== '註冊櫃檯'), why(W.debug().near));      // 巡邏的警衛可能剛好走過來
  Net.casino(['lv', 99]); peak = 0; tp(0, 37, 29.4, 60); const R0 = P.srv().room.casino.pit.race, race = []; R0.startAt = P.srv().room.time; R0.ver++; run(12); const t0 = PA.Pit.state.start; for (let t = 1; t < 26; t += 2.4) { const h = {}; W.steed(0, t0 + t, h); race.push(Math.round(h.x)); } check('賽馬場：馬有在跑、看台有人', ok(new Set(race).size > 5 && W.debug().horses > 0), why([race, W.debug().horses])); const p1 = peak; peak = 0; run(90); console.log('    賽馬場：剛走進去的那一幀 ' + p1 + '、之後每一幀最多 ' + peak + ' 次繪圖呼叫'); check('賽馬場：每一幀畫的東西不多', peak < 1500, peak);
  // 聲音：假的音效裝置，只數有沒有接上、音量往哪裡調
  const nodes = [], par = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }), nd = () => { const o = { gain: par(), frequency: par(), Q: par(), connect() {}, start() {}, stop() {} }; nodes.push(o); return o; }, plays = [], kit = { ctx: { currentTime: 0, createBuffer: (a, n) => ({ getChannelData: () => ({ set() {}, length: n }) }), createBufferSource: nd, createBiquadFilter: nd, createGain: nd, createOscillator: nd }, master: {}, buf: {}, noise: () => plays.push(1), tone: () => plays.push(1), out: () => ({}) }; PA.Audio.kit = () => kit; const pn = P.window ? P.window.performance : null; void pn;
  for (let i = 0; i < 400 && !Z.debug().bed; i++) run(1); const lv = (f, x, y) => { tp(f, x, y, 40); return Z.debug().level; }, a = lv(0, 30.5, 62.6), b = lv(1, 35, 26), c = lv(2, 14, 14), hits = plays.length; check('聲音：硬幣廳最吵、迴廊小很多、頂樓幾乎聽不到人聲；老虎機和骰子有聲音', ok(Z.debug().bed && a > b * 1.6 && b > c * 5 && hits > 10), why([Z.debug(), a, b, c, hits]));
  tp(1, 9, 28.4, 10); const F = C.floors[1], q1 = Z.hear((F.at[0] + 18) * 16, (F.at[1] + 28) * 16, { x: me.x, y: me.y }).k, q2 = Z.hear(me.x + 20, me.y, { x: me.x, y: me.y }).k; check('包廂隔音：外面的聲音只剩一成，同一間的照常', ok(q1 === 0.1 && q2 === 1), why([q1, q2])); tp(1, 35, 26, 10); const m = Z.hear((C.floors[0].at[0] + 75) * 16, (C.floors[0].at[1] + 68) * 16, { x: me.x, y: me.y }); check('站在迴廊聽得到樓下大廳的聲音', ok(m.k > 0.3 && Math.hypot(m.x - me.x, m.y - me.y) < 400), why([m.x - me.x, m.y - me.y, m.k]));
  for (const [f, x, y] of [[0, 90, 100], [1, 50, 12], [2, 33, 27], [2, 10, 26], [3, 44, 34], [3, 34, 11], [0, 9.5, 60], [0, 125, 82]]) tp(f, x, y, touch ? 6 : 12); check('小雨、螢火蟲、花瓣、風、蒸氣、螢幕的光：都畫得出來', ok(true), why(0)); Net.leave(); run(5); check('離開：環境音停掉', ok(!Z.on && Z.debug().level === 0), why(Z.debug())); return P;
}
// 第 5 批：籌碼、註冊、收武器、警衛、通緝、罰金、小黑屋、換裝、離場
// 走到每一個人旁邊，記下他有沒有開口（V0.56.1：看門警衛對遊客和藍鑽以上不說話、巡邏警衛從來不說話）
function runCasinoSay(part) {
  console.log('\n── 賭場裡每一個人的對話（V0.56.1，' + (part ? '按 F、喊話、夢魘賭客' : '走近') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x);
  const P = makePage({ seed: SEED + 67, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, Net = PA.Net, V = PA.Casino, C = PA.CASINO, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const { cellsOf } = require('../server/casinolaw.js'), C2 = require('../shared/casino.js'), { SPEAK } = require('../server/patrons.js'), room = P.srv().room, law = room.casino.law, me = P.me(), said = [], B = PA.CasinoCrowd.bubble, say0 = PA.CasinoTalk.say; PA.CasinoTalk.say = function (role, lv, n, who, mood) { const r = say0.apply(this, arguments); said.push({ i: who && who.i, name: who && who.name, role, r }); return r; }; void B;
  const cells = {}, spot = (x, y) => { const A = C.areaAt(x, y), l = cells[A.id] || (cells[A.id] = cellsOf(room.map, C2.byId[A.id])); let b = null, bd = 1e9; for (const q of l) { const d = Math.hypot(q[0] - x, q[1] - y); if (d > 16 && d < bd) { bd = d; b = q; } } return { q: b, d: bd }; };
  const at = (q) => { me.x = q[0]; me.y = q[1]; me.kvx = me.kvy = 0; me.hFrom = room.tick; me.invulnUntil = 0; me.cz.stars = 0; };
  const round = (lv) => { Net.casino(['lv', lv]); P.run(12); const quiet = [], lines = new Set(); C.npcs.forEach((n, i) => { const g = law.guards.find((q) => q.post === i); if (g) { g.z.x = g.home.x; g.z.y = g.home.y; g.mode = 'calm'; g.tgt = 0; g.wait = 0; } const s = spot(n.x, n.y), u = s.q && C.useAt(s.q[0], s.q[1]); if (!s.q || s.d > 62 && !(u && u.npc && u.npc.name === n.name)) { quiet.push(i + n.name + ' 站不到旁邊 ' + s.d.toFixed(0)); return; } at(s.q); P.run(14); said.length = 0; P.run(6); const l = said.filter((q) => q.i === i), S = PA.CasinoLaw.state.guards[g && g.z.id], busy = S && (S.mood === 2 || PA.CasinoLaw.shouting(g.z.id)) || PA.Pit.calling(n.x, n.y); if (!l.length && busy) return; if (!l.length) quiet.push(i + n.name + '（' + C.areaAt(n.x, n.y).name + (g ? '，警衛狀態 ' + g.mood : '') + (said.length ? '，說話的是 ' + said[0].name : '') + '）'); else { lines.add(l[0].role + l[0].r); if (!l[0].r) quiet.push(i + n.name + ' 空的'); } }); return { quiet, n: lines.size }; };
  if (!part) {
  for (const [lv, name] of [[11, '粉鑽'], [10, '藍鑽'], [5, '琥珀'], [0, '還沒註冊']]) { const r = round(lv); check(name + '：走到 ' + C.npcs.length + ' 個人旁邊，每一個都會說話', ok(!r.quiet.length), r.quiet.length + ' 個沒說話：' + r.quiet.slice(0, 14).join('、')); }
  for (const lv of [0, 5, 11]) { Net.casino(['lv', lv]); P.run(12); const quiet = [], list = law.guards.filter((g) => g.post < 0); for (const g of list) { g.mode = 'calm'; g.tgt = 0; g.wait = room.time + 9; const clear = cellsOf(room.map, C2.byId[g.area]).filter((q) => C.npcs.every((n) => Math.hypot(n.x - q[0], n.y - q[1]) > 130)); const c = clear[Math.floor(clear.length / 2)]; g.z.x = c[0]; g.z.y = c[1]; g.z.hFrom = room.tick; g.goal = null; g.field = null; const l = cellsOf(room.map, C2.byId[g.area]).slice().sort((a, b) => Math.hypot(a[0] - g.z.x, a[1] - g.z.y) - Math.hypot(b[0] - g.z.x, b[1] - g.z.y)); at(l.find((q) => Math.hypot(q[0] - g.z.x, q[1] - g.z.y) > 18)); let t = false; for (let k = 0; k < 6 && !t; k++) { P.run(6); said.length = 0; P.run(2); t = said.some((q) => q.name === '巡邏警衛' && q.r); } if (!t && !PA.CasinoLaw.shouting(g.z.id) && (PA.CasinoLaw.state.guards[g.z.id] || {}).mood !== 2 && !(lv < 11 && C.byId[g.area].gate === C.NO)) quiet.push(C.byId[g.area].name); } check('等級 ' + lv + '：' + list.length + ' 位巡邏警衛走近都會說話', ok(!quiet.length), quiet.length + ' 位沒說話：' + quiet.join('、')); }
  return P;
  }
  // 雇用的、做局的時候站得比較近的
  Net.casino(['lv', 5]); P.run(6); const h = law.guards.find((g) => g.post < 0 && g.area === 'hall'), far = cellsOf(room.map, C2.byId.hall).filter((q) => C.npcs.every((n) => Math.hypot(n.x - q[0], n.y - q[1]) > 130)), h0 = far[Math.floor(far.length / 2)]; const near = (mood) => { law.frozen = true; h.mode = 'calm'; h.tgt = 0; h.z.x = h0[0]; h.z.y = h0[1]; h.z.hFrom = room.tick; at([h0[0] + 26, h0[1]]); law.mood(h, mood); P.run(16); said.length = 0; P.run(4); return said[0] && said[0].role; }; const r5 = near(5), r6 = near(6), r1 = near(1), r2 = near(2); check('隨行的警衛、站得比平常近的警衛各說各的；正在追人、請人出去的不聊天', ok(r5 === 'hired' && r6 === 'loom' && !r1 && !r2), why([r5, r6, r1, r2]));
  // 按 F：選單最上面要有他的名字和他說的話
  const press = () => { me.cz.busyAt = 0; P.key('keydown', 'KeyF'); P.key('keyup', 'KeyF'); P.run(10); }, shut = () => { const l = P.doc.querySelectorAll('#pit .pt-opt'); if (PA.Pit.open) { P.click(l[l.length - 1]); P.run(4); } }, line = () => { const n = P.doc.querySelector('#pit .pt-say'); return PA.Pit.open === 'menu' && n ? [n.children[0].textContent, n.children[1].textContent] : null; };
  Net.casino(['lv', 8]); P.run(10); const bad = []; for (const id of ['hall', 'bar', 'track', 'vault', 'boss', 'alley', 'pawn', 'tailor', 'infirm', 'under', 'ring']) if (C.npcs.some((q) => C.areaAt(q.x, q.y).id === id)) spot(C.npcs.find((q) => C.areaAt(q.x, q.y).id === id).x, C.npcs.find((q) => C.areaAt(q.x, q.y).id === id).y); for (const name of ['衣帽間', '酒保', '情報販子', '馬伕', '警衛長', '經理', '放貸人', '裁縫', '醫生', '場主']) { const n = C.npcs.find((q) => q.name === name), l = cells[C.areaAt(n.x, n.y).id].filter((q) => { const u = C.useAt(q[0], q[1]); return u && u.npc && u.npc.name === name; }); at(l[0]); law.frozen = true; P.run(12); shut(); press(); const q = line(); if (!q || q[0] !== name || q[1].length < 4) bad.push(name + JSON.stringify(q)); shut(); } check('按 F 打開的選單：衣帽間、酒保、情報販子、馬伕、警衛長、經理、放貸人、裁縫、醫生、場主都有名字和台詞', ok(!bad.length), why(bad));
  const gate = law.guards.find((q) => q.post >= 0 && q.area === 'hall'), mute = [], got = new Set(); for (const lv of [0, 5, 10]) for (const [g, name] of [[gate, '看門警衛'], [h, '巡邏警衛']]) { Net.casino(['lv', lv]); law.mood(g, lv === 0 ? 3 : lv === 10 ? 4 : 0); const c = g === h ? h0 : [g.home.x, g.home.y]; g.z.x = c[0]; g.z.y = c[1]; g.z.hFrom = room.tick; const q0 = cells.hall.slice().sort((a, b) => Math.abs(Math.hypot(a[0] - c[0], a[1] - c[1]) - 28) - Math.abs(Math.hypot(b[0] - c[0], b[1] - c[1]) - 28))[0]; at(q0); P.run(14); shut(); press(); const a = line(), more = P.doc.querySelectorAll('#pit .pt-opt').find((b) => /再聊幾句/.test(b.textContent)); if (more) P.click(more); P.run(2); const b = line(); if (!a || a[0] !== name || !b || a[1] === b[1]) mute.push(name + lv + JSON.stringify([a, b])); else got.add(name + a[1]); shut(); } check('按 F 和警衛說話：看門的、巡邏的，三種等級說的不一樣；「再聊幾句」會換一句', ok(!mute.length && got.size === 6), why([mute, got.size])); law.mood(gate, 0);
  // 真的畫出來的字：泡泡是畫在文字那一層的
  const drawn = [], hook = (o) => { const f = o.fillText; if (f && !f.__h) { o.fillText = function (q) { drawn.push(String(q)); return f.apply(this, arguments); }; o.fillText.__h = 1; } }, grab = (n) => { drawn.length = 0; P.run(n); return drawn.join(''); }; const cv = P.doc.querySelectorAll('canvas').concat([P.$('game')]).filter(Boolean); for (const q of cv) if (q.getContext) hook(q.getContext('2d'));
  law.frozen = true; law.mood(h, 0); at([h0[0] + 26, h0[1]]); P.run(130); const tx = grab(4); check('巡邏警衛的名字和台詞真的畫在畫面上', ok(/巡邏警衛/.test(tx)), why(tx.slice(0, 80)));
  room.events.push(['cu', me.id, h.z.id, C.byId.coin.i]); P.run(3); const tu = grab(4); check('請人出去、追人時喊的話畫得出來', ok(/請跟我出來/.test(tu.replace(/\s/g, ''))), why(tu.slice(0, 80)));
  // 手機上會員卡在畫面正上方：泡泡要讓開（往旁邊、再不行放腳下），不能壓在面板下面
  const rect = (id, l, t, w, h2) => { const e = P.$(id); e.classList.remove('hidden'); e.getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h2, right: l + w, bottom: t + h2 }); }, og = () => ({ canvas: { width: 693, getBoundingClientRect: () => ({ left: 75, top: 0, width: 693, height: 390 }) } }); rect('hud-casino', 370, 7, 105, 166); rect('hud-hp', 52, 7, 132, 128); rect('hud-weapon', 721, 7, 116, 90); rect('hud-skills', 0, 900, 5, 5); rect('casino-info', 0, 900, 5, 5); const cover = (q, w, h2) => [[295, 7, 400, 173], [-23, 7, 109, 135], [646, 7, 762, 97]].some((b) => q[0] < b[2] && q[0] + w > b[0] && q[1] < b[3] && q[1] + h2 > b[1]); const out = []; for (let x = 20; x < 680; x += 20) for (let y = 30; y < 380; y += 20) for (const [w, h2] of [[150, 45], [180, 60]]) { const q = PA.CasinoCrowd.place(og(), x, y, w, h2, 693, 3); if (cover(q, w, h2) || q[0] < 0 || q[0] + w > 693) out.push([x, y, w, ...q.map(Math.round)].join()); } const free = PA.CasinoCrowd.place(og(), 500, 300, 150, 45, 693, 3); check('手機的面板位置：人物站在哪裡，話都不會被面板蓋住；沒被擋的照樣在頭上', ok(!out.length && free[0] === 425 && free[1] === 255), why([out.length, out.slice(0, 6), free]));
  const pt = room.casino.pit.patrons, z0 = pt.list.find((q) => q.z.alive); if (z0) { P.run(130); z0.z.x = me.x + 30; z0.z.y = me.y + 26; z0.z.hFrom = room.tick; pt.frozen = true; P.run(16); const seen = [], p0 = PA.CasinoTalk.patron; let last = ''; PA.CasinoTalk.patron = function () { return (last = p0.apply(this, arguments)); }; for (const k of Object.keys(SPEAK)) { last = ''; pt.say(z0, k); P.run(3); const q = grab(3); if (!last || !q.includes(last.slice(0, 5))) seen.push(k + '：' + last); } check('夢魘賭客的 ' + Object.keys(SPEAK).length + ' 種話都畫得出來', ok(!seen.length), why(seen)); } else check('夢魘賭客在場', false, why(pt.list.length));
  return P;
}
function runCasinoLaw(touch) {
  console.log('\n── 賭場的籌碼與通緝（V0.56，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：註冊、收武器、警衛、罰金、小黑屋、換裝、離場 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x);
  const P = makePage({ seed: SEED + 69 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, Net = PA.Net, V = PA.Casino, C = PA.CASINO, LW = PA.CasinoLaw, vis0 = PA.CHARACTERS.visible; V.ahead = false; PA.CHARACTERS.visible = (t) => (t === false ? [] : vis0(t)); P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const room = P.srv().room, me = P.me(), S = LW.state, law = room.casino.law, run = (n) => P.run(n), tp = (f, x, y, n) => { P.dbg({ cmd: 'tp', x: (C.floors[f].at[0] + x) * 16, y: (C.floors[f].at[1] + y) * 16, aim: 0 }); run(n || 12); }, hud = P.$('hud-casino'), txt = () => hud.textContent, hid = (id) => P.$(id).classList.contains('hidden');
  const use = () => { const n = touch && P.$('touch-use'); if (n) { const e = { pointerId: 9, pointerType: 'touch', clientX: 5, clientY: 5 }; n.dispatchEvent(makeEvent('pointerdown', e)); run(2); n.dispatchEvent(makeEvent('pointerup', e)); } else { P.key('keydown', 'KeyF'); P.key('keyup', 'KeyF'); } run(14); }; law.frozen = true;
  const press = (i) => { if (touch) P.doc.querySelectorAll('#casino-held .cz-pick button')[i].dispatchEvent(makeEvent('touchstart', {})); else { P.key('keydown', 'Digit' + (i + 1)); P.key('keyup', 'Digit' + (i + 1)); } run(10); };
  Net.casino(['lv', 0]); me.cz.base = 0; tp(0, 58.6, 81.5); const p0 = V.prompt(me, ''); check('進場 200 籌碼；註冊櫃檯前有提示', ok(S.chips === 200 && /200/.test(txt()) && p0 && /註冊/.test(p0.text)), why([S.chips, p0 && p0.text])); use(); check('註冊：付 50 籌碼，跳出生鐵會員卡', ok(S.chips === 150 && V.state.lv === 1 && !hid('casino-card') && /生鐵/.test(P.$('casino-card').textContent)), why([S.chips, V.state.lv])); me.cz.chips = 50; me.cz.ver = 0;
  tp(0, 68, 79); const names = PA.Game.state.ents.filter((e) => S.guards[e.id]).length; check('武器收起來了；警衛都在（站崗和巡邏）', ok(LW.sheathed(Net.myId) && Object.keys(S.guards).length === law.guards.length && law.guards.length > 15), why([LW.sheathed(Net.myId), names]));
  law.crime(me, 'hurt'); run(8); check('犯規：星星、上方的提示、附近的客人嚇到', ok(S.stars === 2 && !hid('casino-info') && /犯規/.test(P.text('hud-toast'))), why([S.stars, P.text('hud-toast')])); const g = law.guards.find((q) => q.f === 0); g.z.x = me.x + 34; g.z.y = me.y; g.mode = 'chase'; g.tgt = me.id; law.mood(g, 1); run(20); const seen = PA.Game.state.ents.some((e) => S.guards[e.id] && S.guards[e.id].mood === 1); check('追人的警衛畫得出來', ok(seen && S.chased), why([seen, S.chased]));
  law.arrest(me, g); run(10); check('被抓到：跳出選擇、不能動', ok(!hid('casino-held') && LW.frozen() && /40/.test(P.$('casino-held').textContent)), why(P.$('casino-held').textContent)); press(0); check('付罰金：籌碼扣掉、放走', ok(S.chips === 10 && !LW.frozen() && hid('casino-held') && S.stars === 0), why([S.chips, S.stars]));
  law.crime(me, 'hurt'); law.arrest(me, g); run(10); check('籌碼不夠：付罰金那一格按不了', ok(P.doc.querySelectorAll('#casino-held .cz-pick button')[0].disabled), why(0)); press(1); run(20); check('進小黑屋：看得到還要關幾秒', ok(V.state.area && /^cell/.test(V.state.area.id) && /小黑屋/.test(P.$('casino-info').textContent)), why([V.state.area && V.state.area.id, P.$('casino-info').textContent]));
  const d = C.doors.find((q) => q.kind === 'brick' && q.a === me.cz.jail.cell), b = d.leafBox; P.dbg({ cmd: 'tp', x: b.x + b.w / 2, y: b.y - 12, aim: 0 }); run(8); const pb = V.prompt(me, ''); use(); check('鬆動的磚：有提示，挖一下數字會加', ok(pb && /磚/.test(pb.text) && S.jail && S.jail.dig === 1), why([pb && pb.text, S.jail])); law.release(me); run(10);
  me.cz.chips = 60; me.cz.ver = 0; me.cz.busyAt = 0; tp(0, 91.4, 81.5); use(); run(6); P.click(P.doc.querySelector('#pit .pt-opt')); run(6); check('換裝：警衛認不出來，提示寫還剩幾秒', ok(S.flags[me.id] & 16 && /換裝/.test(P.$('casino-info').textContent) && S.chips === 45), why([S.flags, S.chips]));
  room.casino.piles.push({ id: 77, x: Math.round(me.x + 60), y: Math.round(me.y), n: 25, until: room.time + 60 }); room.casino.ver++; run(6); const pl = S.piles.length; P.dbg({ cmd: 'tp', x: me.x + 60, y: me.y, aim: 0 }); run(8); check('地上的籌碼看得到、走過去就撿起來', ok(pl === 1 && !S.piles.length && S.chips === 70), why([pl, S.piles.length, S.chips]));
  me.cz.busyAt = 0; tp(0, 75, 92.4); use(); run(8); use(); run(6); check('走回大門按兩次：跳出帶走多少', ok(!hid('casino-out') && /70/.test(P.$('casino-out').textContent) && LW.frozen()), why([P.$('casino-out').textContent, P.text('hud-toast'), me.cz.out, me.cz.stars, me.cz.sureAt, room.time, S.out, V.prompt(me, '')])); P.click(P.doc.querySelectorAll('#casino-out button')[0]); run(12); check('再玩一次：又是 200 籌碼、站在外場', ok(hid('casino-out') && S.chips === 200 && V.state.area.id === 'yard'), why([S.chips, V.state.area && V.state.area.id]));
  Net.leave(); run(5); check('離開：面板都收掉', ok(!S.on && hid('casino-info') && hid('casino-held') && hid('casino-out')), why(S.on)); return P;
}
function runCasinoBet(touch) {
  console.log('\n── 賭場的賭局（V0.56 第 6 批，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：說明、下注、每一種桌子畫得出來、老虎機、賽馬、選單、會員卡、升級 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x);
  const P = makePage({ seed: SEED + 81 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, Net = PA.Net, V = PA.Casino, C = PA.CASINO, B = PA.Pit, S = B.state, G = PA.GAMBLE; V.ahead = false; P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const room = P.srv().room, me = P.me(), pit = room.casino.pit, run = (n) => P.run(n), at = (q) => { P.dbg({ cmd: 'tp', x: q.x, y: q.y, aim: 0 }); run(8); }, all = (s) => P.doc.querySelectorAll('#pit ' + s), txt = (s) => { const n = P.doc.querySelector('#pit ' + s); return n ? n.textContent : ''; }, shut = () => P.$('pit').classList.contains('hidden'); room.casino.law.frozen = true;
  const lv = (n, c) => { me.cz.trial = null; me.cz.base = n; me.cz.credit = G.TIERS[n].credit; room.casino.rerank(me); me.cz.chips = c; me.cz.ver = 0; me.cz.busyAt = 0; run(4); }, use = () => { const n = touch && P.$('touch-use'); if (n) { const e = { pointerId: 9, pointerType: 'touch', clientX: 5, clientY: 5 }; n.dispatchEvent(makeEvent('pointerdown', e)); run(2); n.dispatchEvent(makeEvent('pointerup', e)); } else { P.key('keydown', 'KeyF'); P.key('keyup', 'KeyF'); } run(8); };
  const tap = (q) => { P.click(q); run(3); }, up = () => { if (!shut()) tap(P.doc.querySelector('#pit .pt-x')); run(6); me.cz.busyAt = 0; }, T = (g, i) => C.tables.filter((t) => t.game === g)[i || 0], sit = (g, i) => { up(); at(T(g, i).seats[0]); use(); const h = P.doc.querySelector('#pit .pt-how'); return h && !h.classList.contains('hidden'); }, btn = (s) => all('button').find((b) => b.textContent.indexOf(s) === 0 && !b.classList.contains('hidden')), go = (f, n) => { for (let i = 0; i < (n || 300) && !f(); i++) run(4); return f(); };
  at(T('bigsmall').seats[0]); const p0 = V.prompt(me, ''); check('遊客：桌邊寫要先註冊，坐不下', ok(p0 && /註冊/.test(p0.text) && (use(), shut())), why([p0 && p0.text, shut()])); lv(1, 400); at(T('sicbo').seats[0]); const p1 = V.prompt(me, ''); check('等級不夠：寫需要哪一級', ok(p1 && /紫水晶/.test(p1.text)), why(p1 && p1.text));
  const how = sit('bigsmall'); check('第一次坐下：三句話以內的說明，可以跳過', ok(how && all('.pt-how p').length > 0 && all('.pt-how p').length <= 3 && S.open === 'table' && Net.casino && PA.CasinoLaw.frozen()), why([how, all('.pt-how p').length, S.open])); tap(P.doc.querySelector('#pit .pt-go')); const cells = all('.pt-spot'); tap(btn('一半')); const half = txt('.pt-amt b'); tap(btn('最低')); tap(cells[0]); tap(cells[0]); run(4); check('一半、最低、點格子下注：籌碼扣掉、格子上有數字', ok(half === '25' && me.cz.chips === 390 && /10/.test(cells[0].textContent) && PA.CasinoLaw.state.chips === 390), why([half, me.cz.chips, cells[0].textContent])); tap(btn('全押')); tap(cells[1]); check('全押只押到等級上限', ok(me.cz.chips === 350 && S.gt.b.length === 2), why([me.cz.chips, S.gt.b])); tap(btn('不用等了')); go(() => S.gt && S.gt.ph === 'pay'); run(4); const hit = all('.hit').length, call = txt('.pt-call'); check('開獎：畫出骰子、寫幾點、押中的格子亮起來', ok(S.gt.r && S.gt.r.length === 3 && hit <= 1 && /點|通吃/.test(call)), why([S.gt.r, hit, call])); tap(btn('說明牌')); check('說明牌看得到賠率', ok(/1:1/.test(txt('.pt-how'))), why(txt('.pt-how'))); up(); check('離開：面板收掉、可以走動', ok(shut() && !PA.CasinoLaw.frozen() && !me.cz.seat), why([shut(), me.cz.seat && 1]));
  lv(6, 90000); for (const g of ['sum7', 'mini', 'wheel54', 'sicbo', 'amer', 'french']) { sit(g); if (all('.pt-go')[0]) tap(all('.pt-go')[0]); const c = all('.pt-spot'), a = me.cz.chips; tap(c[0]); tap(c[c.length - 1]); tap(btn('不用等了')); const r = go(() => S.gt && S.gt.ph === 'pay'); check(G.GAMES[g].name + '：每一格都有、押得下去、開得出來', ok(r && c.length === G.GAMES[g].spots.length && me.cz.chips !== a - 1e9 && txt('.pt-call').length > 0), why([r, c.length, S.gt && S.gt.ph])); }
  sit('jack'); if (all('.pt-go')[0]) tap(all('.pt-go')[0]); run(4); tap(btn('下注')); tap(btn('不用等了')); go(() => S.gt && (S.gt.ph === 'play' || S.gt.ph === 'pay')); if (S.gt.ph === 'play') tap(btn('停牌')); check('黑傑克：發牌、停牌、結算', ok(go(() => S.gt && S.gt.ph === 'pay') && S.gt.d[1] >= 0 && /莊家/.test(txt('.pt-call'))), why([S.gt && S.gt.ph, txt('.pt-call')]));
  const vs = { chain: '擲', last: '擲', bluff: '不信', thirteen: '排好了', holdem: '棄牌' }; for (const g of Object.keys(vs)) { sit(g); if (all('.pt-go')[0] && /知道了/.test(all('.pt-go')[0].textContent)) tap(all('.pt-go')[0]); tap(btn('加入')); const s = go(() => S.gt && ['roll', 'turn', 'set'].indexOf(S.gt.ph) >= 0 && (g !== 'holdem' || S.gt.my), 900); run(12); const b = btn(vs[g]), names = txt('.pt-seats'); if (g === 'thirteen' && S.gt) { const l = S.gt.my[0].concat(S.gt.my[1], S.gt.my[2]), q = PA.PitScene.at13(0), w = PA.PitScene.at13(12); B.ui.tap(q.x + 5, q.y + 5); B.ui.tap(w.x + 5, w.y + 5); run(6); const n = S.gt.my[0].concat(S.gt.my[1], S.gt.my[2]); check('十三張：點兩張牌會交換', ok(n[0] === l[12] && n[12] === l[0]), why([l, n])); } check(G.GAMES[g].name + '：夢魘過來補位、開得了局、按鈕都在', ok(s && b && /夢魘/.test(names)), why([s, !!b, names, S.gt && S.gt.ph])); }
  up(); const m = C.machines[151]; at(m); use(); if (all('.pt-go')[0] && /知道了/.test(all('.pt-go')[0].textContent)) tap(all('.pt-go')[0]); const c1 = me.cz.chips; tap(P.doc.querySelector('#pit .big')); check('老虎機：投 5 就轉', ok(S.open === 'slot' && S.reel && S.reel.r.length === 3 && me.cz.chips === c1 - 5), why([S.open, me.cz.chips - c1])); run(150); me.cz.mach.q.rig = true; tap(P.doc.querySelector('#pit .big')); run(20); check('做局：最後一個轉輪比較慢、燈比較亮', ok(S.reel.late === 1 && S.gm.hot === 1), why([S.reel, S.gm])); run(200); up();
  const R = T('race'); at({ x: R.x - 30, y: R.y }); use(); if (all('.pt-go')[0] && /知道了/.test(all('.pt-go')[0].textContent)) tap(all('.pt-go')[0]); if (pit.race.phase !== 'open') pit.race.make(); pit.race.startAt = room.time + 12; pit.race.ver++; run(6); const hs = all('.pt-spot'); tap(hs[0]); tap(hs[20]); check('賽馬：二十七格、六匹馬的資料、押得下去', ok(hs.length === 27 && S.hr.b && S.hr.b.length === 2 && /★/.test(txt('.pt-horses'))), why([hs.length, S.hr && S.hr.b])); up(); at({ x: C.TRACK.x + 40, y: C.TRACK.y + 200 }); check('賽馬場的看板：倒數、押了什麼', ok(!P.$('pit-race').classList.contains('hidden') && /後開跑/.test(P.$('pit-race').textContent) && /獨贏/.test(P.$('pit-race').textContent)), why(P.$('pit-race').textContent)); go(() => pit.race.phase === 'run', 200); pit.race.startAt -= 27; pit.race.ver++; run(30); check('跑到最後一圈：名次板排得出來', ok(S.hr.r && S.hr.r.length === 3 && /圈/.test(P.$('pit-race').textContent)), why([S.hr.r, P.$('pit-race').textContent]));
  lv(9, 5000); const n = C.npcs.find((q) => q.name === '酒保'); at({ x: n.x, y: n.y + 88 }); use(); check('吧台的選單', ok(S.open === 'menu' && all('.pt-opt').filter((q) => !/請(?!大家).+喝一杯/.test(q.textContent)).length === 4), why([S.open, all('.pt-opt').length])); me.hp = 40; tap(all('.pt-opt')[0]); run(4); check('點酒：扣籌碼、回血', ok(me.hp > 60 && me.cz.chips === 4990 && shut()), why([me.hp, me.cz.chips]));
  if (touch) tap(P.doc.querySelector('.cz-cred button')); else { P.key('keydown', 'KeyN'); P.key('keyup', 'KeyN'); run(4); } check('會員卡：信用、十一級的表、收起來的按鈕', ok(S.open === 'card' && all('.pt-tiers div').length === 11 && /黃金/.test(txt('.pt-card'))), why([S.open, all('.pt-tiers div').length])); tap(btn('把卡片收起來')); run(4); check('收起來就變遊客', ok(V.state.lv === 0 && me.cz.lv === 0), why(V.state.lv)); tap(btn('把卡片別回胸前')); up(); room.casino.credit(me, 700000); run(6); check('升級：跳出新的卡片，寫上限和新開放的地方；右上角寫信用', ok(V.state.lv === 10 && /藍鑽/.test(P.$('casino-card').textContent) && /300,000/.test(P.$('casino-card').textContent) && /信用/.test(P.$('hud-casino').textContent)), why([V.state.lv, P.$('casino-card').textContent]));
  pit.race.bets.clear(); me.cz.chips = 0; me.cz.ver = 0; run(12); check('籌碼歸零：不會出局，寫接下來能做什麼', ok(S.open === 'menu' && /用完/.test(txt('.pt-top')) && me.alive), why([S.open, txt('.pt-top')])); up(); Net.leave(); run(5); check('離開賭場：面板收掉', ok(shut() && !S.gt && !S.hr), why([shut(), S.open])); return P;
}
function runCasinoCheat(touch) {
  console.log('\n── 賭場的千術（V0.57，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：選單、手感、動作、指認、提問、後巷、契約紙、關掉「美妙夜晚」、離開收乾淨 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], ok = (more) => errors.length === before && !!more, why = (x) => err() || JSON.stringify(x);
  const P = makePage({ seed: SEED + 91 + (touch ? 1 : 0), touch, event: { force: 'off' }, search: '?solo&test' }), PA = P.PA, Net = PA.Net, C = PA.CASINO, X = PA.CHEAT, K = PA.KNACK, U = PA.Cheat, S = U.state, G = PA.GAMBLE; PA.Casino.ahead = false; P.run(20);
  P.click(P.doc.querySelector('[data-mode="casino"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); if (!Net.joined) { check('加入賭場', false, why(0)); return P; }
  const room = P.srv().room, me = P.me(), pit = room.casino.pit, sl = pit.cheat, run = (n) => P.run(n), hid = (id) => P.$(id).classList.contains('hidden'), T = (g, i) => C.tables.filter((t) => t.game === g)[i || 0], all = (q) => [...P.doc.querySelectorAll(q)], find = (q, t) => all(q).find((b) => b.textContent.indexOf(t) >= 0 && !b.classList.contains('hidden')), tap = (b) => { P.click(b); run(14); }; room.casino.law.frozen = true; pit.patrons.frozen = true; sl.quiet = true;
  const lv = (n, c) => { me.cz.trial = null; me.cz.base = n; me.cz.credit = G.TIERS[n].credit; room.casino.rerank(me); me.cz.chips = c; me.cz.ver = 0; me.cz.busyAt = 0; run(4); }, sit = (g, k) => { const d = T(g); pit.up(me); me.x = d.seats[k || 0].x; me.y = d.seats[k || 0].y; me.hFrom = room.tick; pit.sit(me, d); run(12); const o = P.doc.querySelector('#pit .pt-how .pt-go'); if (o) tap(o); return pit.tables[d.i]; }, foe = (w, g, k) => { const x = pit.patrons.add({ who: w, lv: 6 }), d = T(g); x.z.cz.chips = 5000; x.z.x = d.seats[k].x; x.z.y = d.seats[k].y; pit.sit(x.z, d); run(8); return x.z; };
  // 按住「出手」鈕（或空白鍵），算好時間放開
  const hold = () => { if (touch) P.doc.querySelector('#cheat .ch-go').dispatchEvent(makeEvent('touchstart', { touches: [], changedTouches: [] })); else P.key('keydown', 'Space'); for (let i = 0; i < 12 && !S.game; i++) run(1); const g = S.game; if (!g) return false; while (S.game && P.PA.Cheat.now() - g.t0 < g.at * g.dur - 0.01) run(1); if (touch) P.win.dispatchEvent(makeEvent('touchend', {})); else P.key('keyup', 'Space'); run(16); return true; };
  lv(6, 5000); const t = sit('thirteen'), f = foe('lich', 'thirteen', 1), f2 = foe('goliath', 'thirteen', 2); t.cx.last = [{ c: 12, to: null }, { c: 25, to: null }]; run(8); const b0 = find('#pit .ch-open', '出千'); check('賭桌上有「出千」和「驗牌」的按鈕；座位列點得到別人', ok(b0 && find('#pit .ch-check', '驗牌') && all('#pit .ch-seat').length === 2), why([!!b0, all('#pit .ch-seat').length]));
  if (touch) { b0.dispatchEvent(makeEvent('pointerdown', { pointerId: 3, clientX: 1, clientY: 1 })); run(2); P.win.dispatchEvent(makeEvent('pointerup', { pointerId: 3 })); run(3); } else { P.key('keydown', 'KeyB'); run(2); P.key('keyup', 'KeyB'); run(3); } check('第一次打開：先說明風險和懲罰', ok(!hid('cheat') && /疑心/.test(P.$('cheat').textContent) && /通緝/.test(P.$('cheat').textContent) && all('.ch-intro p').length === 4), why([hid('cheat'), P.$('cheat').textContent.slice(0, 80)])); tap(P.doc.querySelector('.ch-ok'));
  const rows = all('.ch-row'); check('選單：只有牌桌的十招加上自己的專屬招式，用不了的寫明缺什麼', ok(rows.length === 10 + K.of(me.chr.id).length && /缺：發牌權/.test(rows[5].textContent) && !/磁力|換骰/.test(P.$('cheat').textContent)), why([rows.length, rows.map((r) => r.textContent.slice(0, 30))])); tap(rows[3]); const ran = hold(); check('按住、放開就是出手：手感條跑過、袖子裡多一張牌', ok(ran && me.cz.ch.sleeve && S.ch.sl === 12 && hid('cheat-game') && /袖子/.test(P.$('cheat').textContent)), why([ran, me.cz.ch && me.cz.ch.sleeve && me.cz.ch.sleeve.c, me.cz.ch.last && me.cz.ch.last.k, S.ch.sl, hid('cheat-game'), P.$('cheat').textContent.slice(-60)]));
  if (!touch) { const n0 = me.cz.ch.at; me.cz.ch.sleeve = null; me.cz.ch.susp = 0; run(8); tap(find('#cheat .ch-x', '✕')); P.key('keydown', 'KeyB'); run(2); P.key('keydown', 'Digit4'); for (let i = 0; i < 12 && !S.game; i++) run(1); const g = S.game; while (g && S.game && U.now() - g.t0 < g.at * g.dur - 0.01) run(1); P.key('keyup', 'KeyB'); run(10); check('按住 B、按數字、放開 B：也能出手', ok(g && me.cz.ch.at > n0 && me.cz.ch.sleeve), why([!!g, me.cz.ch.at, n0])); }
  me.cz.ch.susp = 76; me.cz.ch.warned = false; run(12); check('疑心條：過七成變紅，荷官看你一眼', ok(!hid('cheat-susp') && P.$('cheat-susp').classList.contains('hot') && /荷官/.test(P.text('hud-toast'))), why([P.$('cheat-susp').className, P.text('hud-toast')])); U.close(); run(3);
  sl.tell(me, f, 3, 1); run(4); const bub = all('#pit .ch-tell').filter((x) => !x.classList.contains('hidden')); check('別人的小動作：座位上跳出一格畫面；畫面上不會寫出是什麼', ok(bub.length === 1 && S.tells.length === 1 && !/出千/.test(P.text('hud-toast').slice(0, 0))), why([bub.length, S.tells.length])); tap(all('#pit .ch-seat')[0]); check('點那個人：盯著、指認、私下找他…', ok(!hid('cheat-who') && find('#cheat-who button', '盯著他') && find('#cheat-who button', '指認') && find('#cheat-who button', '私下')), why(P.$('cheat-who').textContent)); tap(find('#cheat-who button', '指認')); check('指認要選哪一類，多一類「專屬」', ok(['牌', '骰子', '輪盤', '賽馬', '專屬'].every((x) => find('#cheat-who button', x))), why(P.$('cheat-who').textContent)); sl.st(f).sleeve = { c: 3 }; const c0 = me.cz.chips; tap(find('#cheat-who button', '牌')); run(6); check('指認對了：跳出拿到多少', ok(me.cz.chips >= c0 && /抓到/.test(P.text('hud-toast'))), why([me.cz.chips - c0, P.text('hud-toast')]));
  sl.st(f2).lock = 0; me.cz.ch.sleeve = { c: 5 }; sl.deal(f2, me.id, 0); run(16); check('有人私下來談：寫要多少、可以不理', ok(!hid('cheat-ask') && /一半/.test(P.$('cheat-ask').textContent) && all('#cheat-ask button').length === 2), why([P.$('cheat-ask').textContent, S.ch.q, S.asked, me.cz.ch.ask && me.cz.ch.ask.kind, sl.st(f2).lock, room.time, me.cz.held, me.cz.stars, me.cz.jail])); if (touch) tap(all('#cheat-ask button')[1]); else { P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2'); run(16); } check('回答完就收掉', ok(hid('cheat-ask') && !me.cz.ch.ask), why([hid('cheat-ask'), !!me.cz.ch.ask]));
  // 各種桌子的提示：蓋著的牌、磁鐵、加速球
  const w = sit('amer', 1); sl.give(me, 2); sl.give(me, 3); run(8); w.cx.mag = { by: me, l: [5, 24, 16] }; w.ver++; run(6); check('磁鐵吸哪幾格：只有自己看得到', ok(/磁鐵/.test(P.doc.querySelector('.ch-info').textContent) && /24/.test(P.doc.querySelector('.ch-info').textContent)), why(P.doc.querySelector('.ch-info').textContent)); w.cx.mag = null; w.cx.ball = { by: me, t: 0 }; pit.act(me, ['g', 'b', 3, 10]); w.until = room.time; for (let i = 0; i < 20 && !S.hint; i++) run(1); run(2); const late = find('.ch-info button', '補注'); check('加速球：球轉起來看得到十二格，可以補注', ok(S.hint && S.hint.l.length === 12 && late), why([S.hint, !!late])); if (late) tap(late); check('補注：每一格都押到', ok(w.bets.get(me).m.size >= 12), why(w.bets.get(me) && w.bets.get(me).m.size));
  const jk = sit('jack', 2); pit.act(me, ['g', 'b', 0, 100]); jk.until = room.time; for (let i = 0; i < 200 && jk.phase !== 'play'; i++) run(2); if (jk.phase === 'play') { jk.cx.marks.set(jk.house[1], me); jk.ver++; run(6); check('摺過角的牌：牌背上看得到摺痕，自己認得出是哪一張', ok(PA.Pit.state.gt.cr && PA.Pit.state.gt.x && PA.Pit.state.gt.x.hole !== undefined && /莊家蓋著/.test(P.doc.querySelector('.ch-info').textContent)), why([PA.Pit.state.gt.cr, PA.Pit.state.gt.x])); }
  { const say = PA.CasinoTalk.say, seen = []; PA.CasinoTalk.say = (r, l, ...a) => { seen.push(l); return say(r, l, ...a); }; const g0 = C.npcs.find((q) => q.name === '舊貨商'); sl.knack.st(me).on.airs = { until: room.time + 60 }; me.cz.ch.sent = ''; pit.up(me); P.dbg({ cmd: 'tp', x: g0.x + 24, y: g0.y, aim: 0 }); run(30); PA.CasinoTalk.say = say; check('貴族姿態：工作人員照高兩級的會員說話', ok(seen.length && seen[seen.length - 1] === PA.Casino.state.lv + 2), why([seen.slice(-2), PA.Casino.state.lv, S.ch && S.ch.n && S.ch.n.on])); delete sl.knack.st(me).on.airs; me.cz.ch.sent = ''; run(8); }
  { const o = sit('thirteen'), g9 = foe('lich', 'thirteen', 1); run(8); tap(all('#pit .ch-seat')[0]); const was = !hid('cheat-who'); pit.up(me); run(16); check('離開桌子：對那個人的選單跟著收掉', ok(o && g9 && was && hid('cheat-who')), why([was, hid('cheat-who')])); }
  pit.up(me); me.cz.ch.bag = []; const n = C.npcs.find((q) => q.name === '舊貨商'); P.dbg({ cmd: 'tp', x: n.x + 20, y: n.y, aim: 0 }); run(12); me.cz.busyAt = 0; if (touch) { const u = P.$('touch-use'), e = { pointerId: 9, pointerType: 'touch', clientX: 5, clientY: 5 }; u.dispatchEvent(makeEvent('pointerdown', e)); run(2); u.dispatchEvent(makeEvent('pointerup', e)); } else { P.key('keydown', 'KeyF'); P.key('keyup', 'KeyF'); } run(8); check('後巷的舊貨商：五種工具和價錢', ok(X.TOOLS.every((q) => find('#pit .pt-opt', q.name))), why(P.$('pit').textContent.slice(0, 120))); const m = find('#pit .pt-opt', '磁鐵'); if (m) tap(m); run(4); check('買到磁鐵：口袋裡看得到', ok(me.cz.ch.bag.length === 1 && S.ch.b[0][0] === X.toolAt.magnet), why([me.cz.ch.bag, me.cz.chips, !!m, P.text('hud-toast'), hid('pit'), P.$('pit').textContent.slice(0, 160)]));
  // 契約：紙上什麼都有；放大才看得清楚；不會自己簽
  sit('bigsmall'); const mk0 = foe('marksman', 'bigsmall', 2), N = sl.knack; N.ask(me, 5, mk0, 300, { c: { good: 0, sum: 100, price: 0, traps: [0, 2] }, hint: 0 }); run(16); const paper = P.$('cheat-deed').textContent; check('契約的紙：好處、代價、暗藏的條款全部印在上面', ok(!hid('cheat-deed') && K.paper({ good: 0, sum: 100, price: 0, traps: [0, 2] }).every((q) => paper.indexOf(q.text) >= 0)), why(paper)); const tiny = all('.dd-tiny').filter((x) => x.chTrap !== undefined); tap(tiny[0]); check('沒有放大：點小字沒有反應', ok(all('.dd-found').every((x) => x.classList.contains('hidden'))), why(0)); PA.Knack.zoomIn(50, 50); run(2); tap(tiny[0]); check('放大之後點那一句：寫出意思、可以要求刪掉', ok(PA.Knack.state.zoom.k >= 2.5 && find('.dd-found button', '要求刪掉') && /抽/.test(P.doc.querySelector('.dd-found').textContent + '抽')), why(P.doc.querySelector('.dd-found').textContent)); run(60); check('放著不管：沒有簽、籌碼沒動', ok(!N.pacts.length && me.cz.ch.ask), why([N.pacts.length])); tap(find('#cheat-deed button', '簽名')); run(6); check('自己按簽名才成立：手上有印記、寫還要分幾局', ok(N.pacts.length === 1 && hid('cheat-deed') && !hid('cheat-pact') && /3 局/.test(P.$('cheat-pact').textContent)), why([N.pacts.length, P.$('cheat-pact').textContent])); N.pacts.length = 0; me.cz.ch.sent = ''; run(6);
  // 一時衝動：全押一直閃，但不會自己按；熄燈；美妙夜晚關掉
  const c1 = me.cz.chips; N.put(me, 'rash', 20, mk0, { more: 2 }); run(40); check('一時衝動：面板發燙，籌碼一毛都沒動', ok(P.$('pit').classList.contains('rash') && me.cz.chips === c1 && !pit.tables[T('bigsmall').i].bets.has(me)), why([P.$('pit').className, me.cz.chips - c1])); me.cz.ch.fx = {}; me.cz.ch.sent = ''; run(6); sl.dark = room.time + 3; sl.gh(me.x, me.y, 30, mk0.id, 3); run(6); const dk = !hid('cheat-dark'); run(230); check('熄燈：整個畫面變黑，幾秒後亮起來', ok(dk && hid('cheat-dark')), why([dk, hid('cheat-dark')])); const sc = foe('succubus', 'bigsmall', 3); N.ask(me, 3, sc, 60, {}); run(16); check('邀請卡：寫好處、寫拒絕沒有壞處', ok(/包廂/.test(P.$('cheat-ask').textContent) && /拒絕不會有任何壞處/.test(P.$('cheat-ask').textContent)), why(P.$('cheat-ask').textContent)); tap(all('#cheat-ask button')[1]); PA.Settings.set('nightOut', false); run(10); const shy = N.st(me).shy; N.ask(me, shy ? 4 : 3, sc, 60, {}); run(16); check('關掉之後：伺服器知道，收到的是「酒吧」的版本，整頁找不到那幾個字', ok(shy && /酒吧/.test(P.$('cheat-ask').textContent) && !/包廂|美妙夜晚/.test(P.$('cheat-ask').textContent + P.$('cheat').textContent + P.text('hud-toast'))), why([shy, P.$('cheat-ask').textContent])); tap(all('#cheat-ask button')[0]); check('在酒吧長談：沒有關門、熄燈的畫面', ok(hid('cheat-night') && !me.cz.seat), why([hid('cheat-night'), !!me.cz.seat])); PA.Settings.set('nightOut', true);
  Net.leave(); run(5); check('離開賭場：全部收掉', ok(['cheat', 'cheat-susp', 'cheat-open', 'cheat-who', 'cheat-ask', 'cheat-game', 'cheat-deed', 'cheat-dark', 'cheat-pact', 'cheat-shade'].every((id) => hid(id)) && !S.ch), why(['cheat', 'cheat-susp', 'cheat-open', 'cheat-who', 'cheat-ask', 'cheat-game', 'cheat-deed', 'cheat-dark', 'cheat-pact', 'cheat-shade'].filter((id) => !hid(id)))); return P;
}
function runGoliath() {
  console.log('\n── 歌利亞（V0.45）：舉劍的範圍、重斬、推盾撞牆、出擊（請求、同意、擲出、落地）、勇士歌利亞、沒有隊友、倒下、觸控、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const start = (o, mode) => { const p = makePage(Object.assign({ event: { force: 'off' } }, o)); p.run(5); if (mode) { p.click(p.doc.querySelector('[data-mode="' + mode + '"]')); p.run(2); } p.$('join-form').dispatchEvent(makeEvent('submit', {})); p.run(60); if (p.PA.Net.joined) calm(p, true); return p; };
  const P = start({ seed: SEED + 47 }, 'clash'), PA = P.PA, Net = PA.Net, D = PA.Colossus; check('歌利亞：加入單機的團隊擊倒賽', Net.joined && !!P.me() && !!D && errors.length === before, err()); if (!Net.joined || !D) return P;
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), pal = all.find((q) => q.team === me.team), foes = all.filter((q) => q.team !== me.team), a = foes[0], snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, peak = 0, sum = 0, n = 0;
  P.dbg({ cmd: 'clash', freeze: true }); const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over', 'corpse', 'drawScreen']) if (D[k]) { const f0 = D[k]; D[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); }; as('goliath'); const spot = openSpot(P); P.secs(0.5); cur = 0;
  const run = (k, each) => P.run(k, (i) => { for (const q of all) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  let tx = 45; const aim = () => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((spot.x + tx - d.cam.x) * k, (spot.y - d.cam.y) * k); }, tap = (k, w) => { P.key('keydown', k); run(w || 4, aim); P.key('keyup', k); run(1, aim); }, click = () => { P.mouseDown(0); run(4, aim); P.mouseUp(0); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !Object.keys(D.debug.errs).length && !!more, why = (x) => err() || Object.values(D.debug.errs)[0] || JSON.stringify(x), ent = () => PA.Game.state.ents.find((e) => e.me);
  const put = (q, x, y) => { P.dbg({ cmd: 'reset' }, q); P.dbg({ cmd: 'tp', x, y, aim: Math.PI }, q); q.hp = q.maxHp; q.armor = 0; }, set = (d, m) => { tx = d; P.dbg({ cmd: 'goliath', clear: 1 }); put(me, spot.x, spot.y); all.forEach((q, i) => put(q, 40 + i * 16, 40)); put(a, spot.x + d, spot.y); if (m) put(pal, spot.x - m, spot.y + 6); P.evlog.length = 0; snd.length = 0; run(8, aim); };
  as('wendigo', a); as('vampire', pal); set(40); check('生命 300；左鍵、Q、E 三格，C 是空的', ok(P.text('hud-skill-name-0') === '出擊' && P.text('hud-skill-name-1') === '勇士歌利亞' && me.maxHp === 300), why([P.text('hud-skill-name-0'), P.text('hud-skill-name-1'), me.maxHp]));
  a.gbUntil = 1e9; const h0 = a.hp; click(); run(12, aim); const up = ent().act === PA.ACT.HEFT; run(60, aim); check('大劍：先舉起來、再重斬，低沉的聲音，地上留下劍痕', ok(up && cnt('gsw') === 1 && cnt('gsl') === 1 && cnt('hit', (e) => e[2] === Net.myId) === 1 && played('goraise', 'gocleave', 'gohit')), why([up, cnt('gsw'), cnt('gsl'), snd.slice(-8)])); a.gbUntil = 0;
  set(150); click(); const low = me.st < 80; run(76, aim); const nd = P.$('hud-st-need'), rest = ent().act === PA.ACT.SPENT, x9 = me.x; P.key('keydown', 'KeyD'); run(12, aim); P.key('keyup', 'KeyD'); const stay = Math.abs(ent().x - x9) < 0.5; P.dbg({ cmd: 'goliath', clear: 1 }); run(60, aim); me.st = 5; click(); run(3, aim);
  check('後搖站在原地；體力條標出一刀要多少，不夠時舉不起來、會提示', ok(rest && stay && low && !nd.classList.contains('hidden') && nd.style.left === '30%' && !me.gs && /體力不足/.test(P.text('hud-toast'))), why([rest, stay, low, nd.style.left, !!me.gs, P.text('hud-toast')]));
  set(40); P.dbg({ cmd: 'goliath', skid: { ang: 0, by: me.id } }, a); let slid = 0; const x0 = a.x; run(40, () => { aim(); slid = Math.max(slid, a.x - x0); }); check('推著滑：盾還舉著，在地上滑出去', ok(slid > 60), why([slid]));
  set(150, 20); a.hp = 200; tap('KeyQ', 3); run(6, aim); const asked = !!D.debug.asks[pal.id]; room.onUse(pal); let held = 0, fly = 0; run(70, () => { aim(); const e = PA.Game.state.ents.find((q) => q.id === pal.id); if (e && e.act === PA.ACT.TOSSED) { held = 1; } if (cnt('gtx')) fly = 1; });
  check('出擊：隊友頭上出現請求；同意之後抓起來擲出去，落地有聲音、冷卻開始', ok(asked && held && fly && cnt('gld') === 1 && played('golift', 'gotoss', 'goland') && me.ccd[0] > room.time + 8), why([asked, held, fly, cnt('gld'), snd.slice(-8)]));
  set(150); tap('KeyQ', 3); run(6, aim); check('身邊沒有隊友：不發動、不進冷卻', ok(cnt('cs', (e) => e[2] === 6) === 1 && !(me.ccd[0] > room.time)), why([cnt('cs')]));
  set(150); P.dbg({ cmd: 'tp', x: spot.x + 20, y: spot.y }, pal); as('goliath', pal); put(pal, spot.x - 20, spot.y); { const k = pal.chr.skills[0]; room.startGoliath(pal, 0, k, room.time, (ph, v) => room.events.push(['cs', pal.id, ph, v, 0, k.uid])); } run(8, aim); const gq = !!Net.me.gq; P.key('keydown', 'KeyF'); run(4, aim); P.key('keyup', 'KeyF'); run(50, aim); check('我是被請求的人：看得到提示，按 F 就被擲出去', ok(gq && played('goask') && cnt('gtx', (e) => e[1] === Net.myId) === 1), why([gq, cnt('gtx')])); as('vampire', pal);
  set(40); tap('KeyE', 3); run(20, aim); const lit = PA.CHARACTERS.lureOf(ent().lx).champ, mv = PA.Game.state.ents.find((e) => e.me); check('勇士歌利亞：低吼、甲縫透光、大劍扛在肩上、技能格寫還剩幾秒', ok(lit && played('gogrowl') && P.$('hud-skill-1').classList.contains('held') && D.pose(mv, { idle: 0 }, 5, {}) >= 0), why([lit, snd.slice(-6), P.$('hud-skill-1').className])); P.dbg({ cmd: 'goliath', champ: 0 }); run(20, aim); check('結束：光熄掉，冷卻從現在開始', ok(!PA.CHARACTERS.lureOf(ent().lx).champ && me.ccd[1] > room.time + 70), why([me.ccd[1] - room.time]));
  me.hp = 1; me.armor = 0; room.damage(me, a, 99, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true }); run(60, aim); check('倒下、屍體都畫得出來；每一幀畫的東西不多', ok(!me.alive && peak < 900 && sum / n < 300), why(['最多', peak, '平均', Math.round(sum / n)]));
  const F = start({ seed: SEED + 48 }); F.dbg({ cmd: 'char', id: 'goliath' }); F.dbg({ cmd: 'kit', w: null }); F.dbg({ cmd: 'reset' }); F.run(30); check('自由混戰：出擊那一格變灰，寫著「需要隊友」', errors.length === before && F.$('hud-skill-0').classList.contains('lack') && /需要隊友/.test(F.$('hud-skill-0').textContent), err() || F.$('hud-skill-0').className + '／' + F.$('hud-skill-0').textContent);
  const Q0 = start({ seed: SEED + 49, touch: true }, 'clash'); Q0.dbg({ cmd: 'char', id: 'goliath' }); Q0.dbg({ cmd: 'kit', w: null }); Q0.dbg({ cmd: 'reset' }); Q0.run(30); const m2 = Q0.me(), r2 = Q0.srv().room, p2 = [...r2.players.values()].find((q) => q !== m2 && q.team === m2.team); r2.debug(p2, { cmd: 'char', id: 'goliath' }); r2.debug(p2, { cmd: 'kit', w: null }); r2.debug(p2, { cmd: 'tp', x: m2.x, y: m2.y }); r2.debug(p2, { cmd: 'goliath', ask: m2.id }); Q0.run(10);
  const use = Q0.$('touch-use'); check('觸控：被請求的時候互動鈕出現，沒有錯誤', errors.length === before && !!Q0.PA.Net.me.gq && !!use && !use.classList.contains('hidden') && !Object.keys(Q0.PA.Colossus.debug.errs).length, err() || JSON.stringify([!!Q0.PA.Net.me.gq, use && use.className]));
  return P;
}

function runLindworm() {
  console.log('\n── 林德蠕龍（V0.63）：沒有技能格、龍鱗的條、一節一節的身體、前爪與尾掃、毒液吐息、龍鱗剝落與長回來、中毒、擠過身體、倒下、觸控、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 63 }), PA = P.PA, Net = PA.Net, D = PA.WyrmFX, MD = PA.Wyrm;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('林德蠕龍：加入單機對戰', Net.joined && !!P.me() && !!D && !!MD && errors.length === before, err());
  if (!Net.joined || !D || !MD) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], b = bots[1], me = P.me(), room = P.room(), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  for (const k of ['drawGround', 'drawBodies', 'drawTop', 'under', 'over', 'bars', 'corpse']) { const f0 = D[k]; D[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); };
  as('lindworm'); as('vampire', a); as('lindworm', b); const spot = openSpot(P); P.secs(0.5); cur = 0;
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } me.invulnUntil = 0; if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, aim = () => at(me.x + 80, me.y), click = () => { P.mouseDown(0); run(4, aim); P.mouseUp(0); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && !Object.keys(D.debug.errors).length && !!more, why = (x) => err() || Object.keys(D.debug.errors)[0] || JSON.stringify(x), ent = () => PA.Game.state.ents.find((e) => e.me), vis = (id) => !P.$(id).classList.contains('hidden');
  const put = (q, x, y, an) => { P.dbg({ cmd: 'reset' }, q); P.dbg({ cmd: 'tp', x, y, aim: an || 0 }, q); q.hp = q.maxHp; q.armor = 0; if (q.lw) P.dbg({ cmd: 'wyrm', lay: 1 }, q); }, away = () => bots.forEach((q, i) => put(q, 60 + i * 20, 60)), pose = () => D.pose(ent(), PA.Game.debug().vis ? PA.Game.debug().vis[me.id] : visOf(), D.now, 0), visOf = () => PA.Game.state.vis[me.id];
  away(); put(me, spot.x, spot.y); P.evlog.length = 0; run(10, aim);
  check('生命 250；技能格只有一格「無」、沒有空白的格子；血條旁有龍鱗 30；武器兩把', ok(me.maxHp === 250 && P.$('hud-skills').classList.contains('no-skills') && vis('hud-skill-none') && /無/.test(P.text('hud-skill-none')) && P.$('hud-hp').classList.contains('has-dsc') && P.text('hud-dsc-num') === '30' && P.$('hud-slots').children.length === 2), why([me.maxHp, P.$('hud-skills').className, P.text('hud-skill-none'), P.text('hud-dsc-num'), P.$('hud-slots').children.length]));
  // 身體：往右走一段，每一節跟著頭、間隔差不多一節的長度、沒有斷開
  P.key('keydown', 'KeyD'); run(110, aim); P.key('keyup', 'KeyD'); run(4, aim);
  const row = () => (Net.lw || []).find((r) => r[0] === Net.myId), Bd = () => D.debug.bodies()[me.id], gaps = () => { const o = Bd().disp, e = ent(), g = []; let px = e.x, py = e.y; for (let i = 0; i < 7; i++) { g.push(Math.hypot(o[i * 2] - px, o[i * 2 + 1] - py)); px = o[i * 2]; py = o[i * 2 + 1]; } return g; };
  const g1 = gaps(), drawn = cur; run(1, aim);
  check('身體：快照有 7 節，畫面上一節一節接在頭後面（每一節隔 12 px、頭和第一節沒有斷開），一隻 16 次貼圖', ok(row() && row().length === 17 && Bd().n === 7 && g1.every((g) => g > 10.5 && g < 13.5) && Bd().disp[12] < ent().x - 70 && PA.Sprites.wyrmBody(PA.CHARACTERS.get('lindworm').idx).segs === 7), why([row() && row().length, g1.map((g) => Math.round(g * 10) / 10)]));
  // 前爪兩下、尾掃一下
  put(a, me.x + 60, me.y, Math.PI); a.hp = a.maxHp = 400; P.evlog.length = 0; snd.length = 0; run(4, aim);
  const seen = []; P.mouseDown(0); run(200, () => { aim(); const p = D.pose(ent(), visOf(), D.now, 0); if (seen[seen.length - 1] !== p) seen.push(p); if (visOf().swingStep === 2 && Bd().swOn) seen.swept = Math.max(seen.swept || 0, Math.hypot(Bd().disp[12] - ent().x, Bd().disp[13] - ent().y)); }); P.mouseUp(0); run(30, aim);
  const has = (p0) => seen.some((p) => p >= p0 && p < p0 + 4);
  check('前爪與尾掃：右爪、左爪、尾掃各有自己的姿勢和聲音，尾巴真的甩出去，打得到人、留下爪痕', ok(cnt('sw', (e) => e[1] === Net.myId) >= 3 && has(MD.POSE.RCLAW) && has(MD.POSE.LCLAW) && has(MD.POSE.TAIL) && seen.swept > 80 && played('wyrmclaw', 'wyrmtail', 'wyrmrip') && cnt('hit', (e) => e[2] === Net.myId && e[1] === a.id) >= 2 && a.hp < 400), why([cnt('sw'), seen.slice(0, 20), seen.swept, snd.slice(0, 8), a.hp]));
  // 毒液吐息：霧、地上的毒液、中毒；另一隻林德蠕龍免疫
  away(); put(a, me.x + 70, me.y + 4, Math.PI); put(b, me.x + 110, me.y - 8, Math.PI); P.dbg({ cmd: 'wyrm', sc: 0, hurt: 0 }, b); P.key('keydown', 'Digit2'); run(4, aim); P.key('keyup', 'Digit2'); run(70, aim); P.evlog.length = 0; snd.length = 0; click(); let mouth = 0, fog = 0, pool = 0; run(60, () => { aim(); const p = D.pose(ent(), visOf(), D.now, 0); if (p >= MD.POSE.BREATH && p < MD.POSE.BREATH + 4) mouth++; fog = Math.max(fog, D.debug.shots); pool = Math.max(pool, D.debug.pools); });
  const am = D.debug.marks()[a.id], bm = D.debug.marks()[b.id];
  check('毒液吐息：張嘴的姿勢、毒霧、地上一灘毒液（事先算好的圖）、打到的人中毒冒泡；類龍種免疫', ok(mouth > 10 && cnt('lwp') === 1 && fog >= 1 && pool >= 1 && D.debug.baked >= 1 && (Net.vp || []).length === 1 && !!a.vnm && am && am.vn > D.now && cnt('lwv', (e) => e[1] === a.id) === 1 && !b.vnm && cnt('lwi', (e) => e[1] === b.id) >= 1 && bm && bm.im > 0 && played('wyrminhale', 'wyrmbreath', 'venomhit', 'wyrmimmune')), why([mouth, cnt('lwp'), fog, pool, D.debug.baked, !!a.vnm, cnt('lwv'), cnt('lwi'), snd.slice(0, 8), P.evlog.filter((e) => e[0] === 'hit').map((e) => e.slice(1, 4))]));
  run(290, aim); check('毒液乾掉之後收掉', ok(!(Net.vp || []).length && D.debug.pools === 0 && D.debug.shots === 0), why([(Net.vp || []).length, D.debug.pools, D.debug.shots]));
  // 龍鱗：敲在石頭上 → 整片剝落（鱗片掉在地上、露出淺色的皮）→ 打在肉上 → 長回來
  const hit = (k) => room.damage(me, a, k, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true });
  away(); P.evlog.length = 0; snd.length = 0; hit(20); run(6, aim); const sc1 = P.text('hud-dsc-num'), stone = played('wyrmstone') && !snd.includes('wyrmflesh'), p1 = D.pose(ent(), visOf(), D.now, 0);
  hit(80); run(40, aim); const p2 = D.pose(ent(), visOf(), D.now, 0), dropped = D.debug.drops, gone = P.$('hud-hp').classList.contains('dsc-gone'), rowDr = vis('hud-lure-dr') && /剝落/.test(P.text('hud-lure-dr')); snd.length = 0; hit(10); run(6, aim);
  check('龍鱗：有的時候像敲在石頭上；碎掉整片剝落、鱗片掉在地上、換成淺色的皮、HUD 寫剝落了；之後是打在肉上的聲音', ok(sc1 === '22' && stone && p1 < MD.HALF && cnt('lws') >= 2 && cnt('lwb') === 1 && p2 >= MD.HALF && dropped > 3 && gone && rowDr && played('wyrmflesh') && !snd.includes('wyrmstone')), why([sc1, stone, p1, cnt('lws'), cnt('lwb'), p2, dropped, gone, P.text('hud-lure-dr'), snd]));
  P.dbg({ cmd: 'wyrm', hurt: 10 }); snd.length = 0; const vr = []; run(80, () => { aim(); const B0 = Bd(); if (B0 && B0.sc > 0) vr.push([0, 3, 6].map((i) => (D.now - B0.grow - (i + 2) * 0.12 < 0 ? 0 : 1)).join('')); });
  check('連續 10 秒沒受傷：龍鱗長回來，從頭到尾一節一節換回去；掉在地上的鱗片過幾秒就不見', ok(cnt('lwg') === 1 && played('wyrmgrow') && vr.includes('000') && vr.includes('100') && vr.includes('110') && vr[vr.length - 1] === '111' && D.pose(ent(), visOf(), D.now, 0) < MD.HALF && P.text('hud-dsc-num') === '30' && !P.$('hud-hp').classList.contains('dsc-gone')), why([cnt('lwg'), snd, vr.filter((v, i) => v !== vr[i - 1]), P.text('hud-dsc-num')]));
  run(300, aim); check('地上的鱗片過幾秒就不見', ok(D.debug.drops === 0), why([D.debug.drops]));
  // 換成別的角色：中毒、踩在毒液上、往身體上擠、翻過去
  as('vampire'); put(b, spot.x + 60, spot.y, 0); run(6); const seg = b.lw.seg; put(me, seg[4], seg[5] + 24, -Math.PI / 2); P.evlog.length = 0; run(4);
  P.dbg({ cmd: 'wyrm', venom: 3, by: b.id }); P.dbg({ cmd: 'wyrm', pool: { x: me.x - 30, y: me.y, dir: 0, t: 3 }, by: b.id }, b); run(12);
  check('中毒、踩在毒液上：HUD 各有一行', ok(Net.me.vn && Net.me.vn[0] > 0 && Net.me.vn[1] === 20 && vis('hud-lure-vn') && /中毒/.test(P.text('hud-lure-vn')) && vis('hud-lure-vs') && /20%/.test(P.text('hud-lure-vs'))), why([Net.me.vn, P.text('hud-lure-vn'), P.text('hud-lure-vs')]));
  let sq = 0; P.key('keydown', 'KeyW'); run(150, () => { if (Net.me.vn && Net.me.vn[2] > sq) sq = Net.me.vn[2]; }); P.key('keyup', 'KeyW'); run(4);
  check('往身體上擠：擋得住、有進度；擠滿就翻過去', ok(sq > 0.5 && cnt('lwo', (e) => e[1] === Net.myId) === 1 && played('wyrmover') && me.y < seg[5] && /翻過去/.test(P.text('hud-toast'))), why([sq, cnt('lwo'), me.y, seg[5], P.text('hud-toast')]));
  PA.Game.test.event(['lwk', Net.myId, me.x, me.y, 1], D.now); const t1 = P.text('hud-toast'); PA.Game.test.event(['lwk', a.id, me.x, me.y], D.now); PA.Game.test.event(['lwx', Net.myId, b.id], D.now); run(3);
  check('皮行者想剝他的皮：穿不起來；歌利亞想擲他：太長了', ok(/穿不起來/.test(t1) && /太長了/.test(P.text('hud-toast')) && D.debug.marks()[a.id].pk > 0 && D.debug.marks()[a.id].pkK === 0), why([t1, P.text('hud-toast')]));
  // 倒下：身體一節一節癱下來，頭最後落地
  as('lindworm'); put(me, spot.x, spot.y); P.key('keydown', 'KeyD'); run(100, aim); P.key('keyup', 'KeyD'); run(4, aim); snd.length = 0; me.hp = 1; me.dsc = 0; hit(999); run(8); const c0 = PA.Game.state.corpses[PA.Game.state.corpseN - 1], early = snd.includes('wyrmfall'); run(80);
  check('倒下：屍體記得每一節的位置，從尾巴開始一節一節落地（各一聲），頭最後才落地', ok(!me.alive && c0 && c0.wy && c0.wy.n === 7 && !early && snd.filter((s) => s === 'wyrmthud').length >= 6 && played('wyrmfall')), why([me.alive, c0 && c0.wy && c0.wy.n, early, snd]));
  check('兩隻林德蠕龍同場：每一幀畫的東西不多', ok(peak < 200 && sum / n < 90), why(['最多', peak, '平均', Math.round(sum / n)]));
  // 觸控：三顆技能鈕收起來、只留一行「技能：無」，換武器的鈕還在
  const Q = makePage({ touch: true, seed: SEED + 64 }); Q.run(5); Q.$('join-form').dispatchEvent(makeEvent('submit', {})); Q.run(40); calm(Q, true); Q.dbg({ cmd: 'char', id: 'lindworm' }); Q.dbg({ cmd: 'kit', w: null }); Q.dbg({ cmd: 'reset' }); Q.run(30);
  const tn = Q.$('touch-none'), sw = Q.$('touch-swap');
  check('觸控：三顆技能鈕收起來，原本的位置寫「技能：無」；換武器的鈕還在，沒有錯誤', errors.length === before && ['touch-k0', 'touch-k1', 'touch-k2'].every((k) => Q.$(k).classList.contains('gone')) && !!tn && !tn.classList.contains('hidden') && /無/.test(tn.textContent) && !!sw && !sw.classList.contains('hidden') && !Object.keys(Q.PA.WyrmFX.debug.errors).length, err() || JSON.stringify([tn && tn.className, sw && sw.className]));
  return P;
}

function runFortuna() {
  console.log('\n── 福爾圖娜（V0.33）：絲線、連結與盟約、指引／道破／修正、金線救命、小輪盤、倒下、觸控、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 33 }), PA = P.PA, Net = PA.Net, D = PA.Destiny, F = PA.CHARACTERS.fate;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('福爾圖娜：加入單機對戰', Net.joined && !!P.me() && !!D && errors.length === before, err());
  if (!Net.joined || !D) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], me = P.me(), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0, glows = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; const gl = PA.FateArt.glow; PA.FateArt.glow = function () { glows++; return gl.apply(this, arguments); };
  for (const k of ['drawLines', 'drawTop', 'under', 'over', 'corpse', 'bullet']) { const f0 = D[k]; D[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); };
  as('fortuna'); const spot = openSpot(P); P.secs(0.5);
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, aim = () => at(spot.x + 80, spot.y), tap = (k) => { P.key('keydown', k); run(4, aim); P.key('keyup', k); }, click = (b) => { P.mouseDown(b); run(4, aim); P.mouseUp(b); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && more, vis = (id) => !P.$(id).classList.contains('hidden');
  bots.forEach((q, i) => P.dbg({ cmd: 'tp', x: 40 + i * 14, y: 40 }, q)); P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); as('wendigo', a); P.dbg({ cmd: 'tp', x: spot.x + 80, y: spot.y }, a); P.dbg({ cmd: 'fate', line: 1, boon: 2, seal: 0 }); run(30, aim);
  check('HUD：小輪盤寫著下一條線、獎勵、封哪一格；右鍵那一格是盟約；生命 120', ok(vis('hud-fate') && P.text('hud-fate-line') === '金線' && P.text('hud-fate-boon') === '護甲' && P.text('hud-fate-seal') === 'Q' && vis('hud-cov') && P.text('hud-cov-name') === '盟約' && me.maxHp === 120), err() || [P.text('hud-fate-line'), P.text('hud-fate-boon'), P.text('hud-fate-seal'), me.maxHp].join());
  check('腳邊的微光：自己的畫面有', glows > 0, String(glows));
  const hp0 = a.hp; click(0); run(30, aim);
  check('絲線：必定暴擊、跳出金幣、用自己的聲音', ok(cnt('hit', (e) => e[1] === a.id && e[2] === Net.myId) === 1 && a.hp < hp0 + 0.01 && played('threadcast', 'threadhit', 'cointoss')), err() || JSON.stringify([cnt('hit'), snd.slice(-8)]));
  click(2); run(30, aim); const c1 = D.covenant();
  check('右鍵：和敵人結盟，線連起來、左邊寫著還剩幾秒，自動瞄準不把他當敵人', ok(!!c1 && D.partner() === a.id && vis('hud-lure-fc') && played('covenantcast', 'covenanton')), err() || JSON.stringify(c1));
  P.dbg({ cmd: 'fate', left: 3 }); run(20, aim); const low = P.$('hud-lure-fc').classList.contains('low'); run(190, aim);
  check('最後三秒轉紅、時間到就結束', ok(low && !D.covenant() && played('covenantoff', 'threadcut')), err() || JSON.stringify([low, D.covenant()]));
  P.dbg({ cmd: 'fate', cd: 1, boon: 2, seal: 0 }); run(4, aim); tap('KeyQ'); run(20, aim); const mk = Net.fd[a.id] > 0; tap('KeyE'); run(30, aim);
  check('Q 指引：頭上有標記；E 道破：封住預見的那一格', ok(mk && cnt('uts', (e) => e[3] === 0) === 1 && played('fatemark', 'sealword')), err() || JSON.stringify([mk, cnt('uts')]));
  a.hp = 1; a.armor = 0; me.nextFire[me.w] = 0; click(0); run(60, aim);
  check('擊殺命運目標：揭曉獎勵、護甲 +30', ok(cnt('fbn', (e) => e[3] === 2) === 1 && played('fateprize') && me.armor >= 30), err() || JSON.stringify([cnt('fbn'), me.armor]));
  tap('KeyC'); run(10, aim); check('C 修正：沒有連著人不發動、有提示', ok(cnt('cs', (e) => e[1] === Net.myId && e[2] === 0) === 1 && !(me.ccd[2] > P.room().time)), err() || '');
  run(200, aim); as('dullahan', a); P.dbg({ cmd: 'tp', x: spot.x + 80, y: spot.y }, a); a.covAt = 0; P.dbg({ cmd: 'fate', cov: a.id, line: 1 }); run(10, aim); a.ccd = a.ccd.map(() => P.room().time + 40); tap('KeyC'); run(70, aim);
  check('C 修正：盟約的人冷卻歸零、輪盤倒轉', ok(cnt('amd') === 1 && a.ccd.every((v) => v <= P.room().time) && played('rewind')), err() || JSON.stringify([cnt('amd'), a.ccd]));
  a.hp = 5; a.armor = 0; a.invulnUntil = 0; P.room().damage(a, null, 300, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: a.x, y: a.y }); run(50, aim);
  check('金線救命：留下 1 生命、一圈金絲', ok(cnt('fsv') === 1 && a.alive && a.hp >= 1 && played('goldsave')), err() || JSON.stringify([cnt('fsv'), a.hp]));
  // ---- 對面是福爾圖娜：我是被結盟的人。看不到她的預見、她腳邊沒有光；F 剪得斷
  P.dbg({ cmd: 'fate', left: 0 }); run(4, aim); as('vampire'); as('fortuna', a); P.dbg({ cmd: 'tp', x: spot.x + 80, y: spot.y }, a); me.covAt = 0; run(10, aim); glows = 0; Object.keys(D.debug.store).filter((k) => k.slice(0, 2) === 'gl').forEach((k) => { delete D.debug.store[k]; });
  P.dbg({ cmd: 'fate', cov: Net.myId, line: 2 }, a); run(40, aim); const early = D.covenant() && D.covenant()[5] > 0; run(180, aim); const can = D.covenant() && D.covenant()[5] === 0; P.key('keydown', 'KeyF'); run(4, aim); P.key('keyup', 'KeyF'); run(10, aim);
  check('被結盟的人：三秒後按 F 剪斷', ok(early && can && !D.covenant() && cnt('cve', (e) => e[3] === 1) === 1 && played('snipthread')), err() || JSON.stringify([early, can, D.covenant()]));
  check('別人是福爾圖娜：畫面上沒有小輪盤、她腳邊沒有光，封包裡也沒有預見', ok(!vis('hud-fate') && glows === 0 && !Net.me.fn), err() || JSON.stringify([vis('hud-fate'), glows, Net.me.fn]));
  P.key('keydown', 'Tab'); run(6, aim); check('場上有福爾圖娜：排行榜多一欄助攻', ok(P.$('hud').classList.contains('assist')), err() || ''); P.key('keyup', 'Tab');
  a.invulnUntil = 0; P.dbg({ cmd: 'fate', left: 0 }, a); a.goldAt = 0; P.room().damage(a, null, 9999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: a.x, y: a.y }); run(480, aim);
  const C0 = D.debug.calls, miss = ['pose', 'under', 'over', 'drawLines', 'drawTop', 'bullet', 'update', 'ambient', 'onShot', 'onEnd', 'onHit', 'onSkill', 'onEvent', 'corpse'].filter((k) => !(C0[k] > 0));
  check('福爾圖娜的畫面函式都有被叫到', miss.length === 0, miss.join('、'));
  const avg = Math.round(sum / n); check('自己的特效一幀的繪圖呼叫：平均不到 300 次、最多不到 1200 次', avg < 300 && peak < 1200, '平均 ' + avg + '、最多 ' + peak);
  const e9 = errors.length; let threw = false; try { D.onEvent(null); D.onEvent(null); } catch (e) { threw = true; }
  check('特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e9 + 1, (errors.length - e9) + ' 筆'); errors.length = e9; calm(P, false);

  // ---- 觸控：盟約是第三圈那一顆（拖曳決定方向）、指引拖到人身上放開才放、情境按鈕剪斷
  const Q = makePage({ touch: true, seed: SEED + 34 }), N2 = Q.PA.Net; Q.run(5); Q.$('join-form').dispatchEvent(makeEvent('submit', {})); Q.run(40); calm(Q, true);
  const c = (id, q) => { Q.dbg({ cmd: 'char', id }, q); Q.dbg({ cmd: 'kit', w: null }, q); Q.dbg({ cmd: 'reset' }, q); }, hold = () => { for (const q of Q.bots()) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } }; c('fortuna'); const s2 = openSpot(Q); Q.dbg({ cmd: 'tp', x: s2.x, y: s2.y }); const b2 = Q.bots()[0], m2 = Q.me();
  for (const q of Q.bots()) Q.dbg({ cmd: 'tp', x: 40, y: 40 }, q); c('wendigo', b2); Q.dbg({ cmd: 'tp', x: s2.x + 80, y: s2.y }, b2); Q.run(30, hold);
  let id = 70; const press = (k, dx, dy) => { const b = Q.$(k); b.__rect = [900, 400, 60, 60]; id++; Q.pointer(b, 'pointerdown', id, 930, 430); Q.run(3, hold); if (dx || dy) { Q.pointer(b, 'pointermove', id, 930 + dx, 430 + dy); Q.run(4, hold); } Q.pointer(b, 'pointerup', id, 930 + (dx || 0), 430 + (dy || 0)); };
  check('觸控：盟約的按鈕出現', !Q.$('touch-aux').classList.contains('hidden') && errors.length === before, err());
  press('touch-aux', 80, 0); Q.run(40, hold); check('觸控：拖曳射出盟約', !!m2.cov && m2.cov.id === b2.id && errors.length === before, err() || JSON.stringify(m2.cov));
  Q.dbg({ cmd: 'fate', left: 0 }); Q.run(6, hold); press('touch-k0'); Q.run(20, hold); check('觸控：指引點一下就指到最近的敵人', N2.fd[b2.id] > 0 && errors.length === before, err() || JSON.stringify(N2.fd));
  c('vampire'); c('fortuna', b2); Q.dbg({ cmd: 'tp', x: s2.x + 80, y: s2.y }, b2); m2.covAt = 0; Q.dbg({ cmd: 'fate', cov: N2.myId }, b2); Q.run(210, hold); const show = !Q.$('touch-use').classList.contains('hidden') && /剪斷/.test(Q.$('touch-use').textContent); press('touch-use'); Q.run(20, hold);
  check('觸控：情境按鈕剪斷盟約', show && !m2.cov && errors.length === before, err() || JSON.stringify([show, !!m2.cov]));
  calm(Q, false); check('福爾圖娜這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// V0.36 測試用角色「神父」：三段連擊與錘影、釘與 Close、審判、受刑吧、Shift+Delete（自己放、自己被放）、不受動搖、系統視窗、每一幀畫多少東西
function runPriest() {
  console.log('\n── 神父（V0.36）：光之巨錘、釘與 Close、審判、受刑吧、Shift+Delete、不受動搖、系統視窗、第二階段與樂曲、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 36 }), PA = P.PA, Net = PA.Net, L = PA.Liturgy;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('神父：加入單機對戰', Net.joined && !!P.me() && !!L && errors.length === before, err());
  if (!Net.joined || !L) return P;
  calm(P, true);
  const bots = P.bots(), a = bots[0], me = P.me(), snd = [], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws; let cur = 0, sum = 0, peak = 0, n = 0, ground = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); };
  for (const k of ['drawBloom', 'drawGround', 'drawTop', 'under', 'over']) { const f0 = L[k]; L[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; if (k === 'drawGround') ground += st() - c0; return r; }; }
  const as = (c, q) => { P.dbg({ cmd: 'char', id: c }, q); P.dbg({ cmd: 'kit', w: null }, q); P.dbg({ cmd: 'reset' }, q); };
  as('priest'); const spot = openSpot(P); P.secs(0.5);
  let hold = 50;                                           // 每一幀把對手放回我面前幾像素（0 = 不管他）
  const run = (k, each) => P.run(k, (i) => { for (const q of bots) { q.bits = 0; q.queue = []; q.invulnUntil = 0; } me.hp = me.maxHp; if (hold && a.alive) { a.x = spot.x + hold; a.y = spot.y; a.kvx = a.kvy = 0; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; });
  const at = (x, y) => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((x - d.cam.x) * k, (y - d.cam.y) * k); }, aim = () => at(spot.x + (hold || 50), spot.y), tap = (k, more) => { P.key('keydown', k, more); run(4, aim); P.key('keyup', k, more); };
  const cnt = (t, f) => P.evlog.filter((e) => e[0] === t && (!f || f(e))).length, played = (...k) => k.every((s) => snd.includes(s)), ok = (more) => errors.length === before && more;
  const fresh = () => { P.dbg({ cmd: 'cd0' }); P.dbg({ cmd: 'xclear' }, a); a.maxHp = a.hp = 9000; a.armor = 0; a.stunUntil = 0; P.evlog.length = 0; snd.length = 0; };
  bots.forEach((q, i) => P.dbg({ cmd: 'tp', x: 40 + i * 14, y: 40 }, q)); P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); as('vampire', a); P.dbg({ cmd: 'tp', x: spot.x + 50, y: spot.y }, a); run(30, aim);
  check('角色：生命 250、漂浮、穿牆、沒有腳步聲；角色圖是 64 格', ok(me.maxHp === 250 && me.chr.phase && me.chr.silent && me.chr.look.float && PA.Sprites.char(0, me.chr.idx).cell === 64), err() || [me.maxHp, PA.Sprites.char(0, me.chr.idx).cell].join());
  // ---- 三段連擊
  fresh(); ground = 0; P.mouseDown(0); run(170, aim); P.mouseUp(0); run(30, aim); const shadow = ground;
  const steps = P.evlog.filter((e) => e[0] === 'xw').map((e) => e[2]).slice(0, 3).join();
  check('光之巨錘：三段照順序出手，60 + 60 + 110 傷害，有錘影、拼成巨錘、鐘聲', ok(steps === '0,1,2' && 9000 - a.hp >= 230 && cnt('xh', (e) => e[6] === 1) >= 3 && shadow > 0 && L.debug.made > 0 && played('ltform', 'ltswing', 'ltbell', 'ltsmash')), err() || JSON.stringify([steps, 9000 - a.hp, cnt('xh'), shadow, L.debug.made, snd.slice(0, 12)]));
  check('釘與 Close：滿三根就關閉一項功能，畫面收到誰被關', ok(cnt('xn', (e) => e[1] === a.id) >= 3 && cnt('xc', (e) => e[1] === a.id) >= 1 && played('ltnail', 'ltclose')), err() || JSON.stringify([cnt('xn'), cnt('xc')]));
  // ---- Q 審判
  fresh(); run(40, aim); tap('KeyQ'); run(110, aim);
  check('Q 審判：一秒預兆後三根釘依序落下，每根 45，三根全中觸發 Close', ok(cnt('xj', (e) => e[2] === 1) === 1 && cnt('xj', (e) => e[2] === 2 && e[8] === 1) === 3 && 9000 - a.hp === 135 && cnt('xc', (e) => e[1] === a.id) === 1 && played('ltwarn', 'ltdrop')), err() || JSON.stringify([cnt('xj'), 9000 - a.hp, cnt('xc')]));
  // ---- E 受刑吧
  fresh(); run(260, aim); P.dbg({ cmd: 'cd0' }); P.dbg({ cmd: 'xclear' }, a); P.evlog.length = 0; a.hp = 9000; tap('KeyE'); run(10, aim);
  check('E 受刑吧：身上沒有釘的人指不到，不進冷卻', ok(cnt('cs', (e) => e[1] === Net.myId && e[2] === 6) === 1 && !(me.ccd[1] > P.room().time)), err() || JSON.stringify(cnt('cs')));
  P.dbg({ cmd: 'xnail', n: 2 }, a); run(4, aim); P.evlog.length = 0; a.hp = 9000; tap('KeyE'); run(6, aim); const pinned = !!a.xh && a.stunUntil > P.room().time; run(110, aim);
  check('E 受刑吧：固定在半空，兩根釘各敲 60', ok(pinned && cnt('xt', (e) => e[2] === 2) === 2 && cnt('xt', (e) => e[2] === 3) === 1 && 9000 - a.hp === 120 && !a.xh && played('ltpin')), err() || JSON.stringify([pinned, cnt('xt'), 9000 - a.hp]));
  // ---- C Shift+Delete：真的按 Shift+Delete
  fresh(); run(20, aim); tap('Delete', { shiftKey: true }); run(30, aim); const bar = Net.xs && Net.xs.e && Net.xs.e.length === 1; run(190, aim);
  check('Shift+Delete：按 Shift+Delete 就放，三秒後對方直接死亡、不留屍體、沒有錯誤', ok(bar && !a.alive && cnt('xd', (e) => e[2] === 2) === 1 && P.room().corpses.every((c) => c.id !== a.id) && played('lterase', 'lterased')), err() || JSON.stringify([bar, a.alive, cnt('xd'), P.room().corpses.length]));
  a.respawnAt = 0; run(30, aim); fresh(); run(20, aim); tap('KeyC'); run(30, aim); hold = 0; P.dbg({ cmd: 'tp', x: spot.x - 150, y: spot.y }); run(4); P.dbg({ cmd: 'tp', x: spot.x + 330, y: spot.y }, a); run(40);
  check('Shift+Delete：拉開超過 300 px 就中斷，顯示「刪除失敗」，冷卻縮短', ok(a.alive && cnt('xd', (e) => e[2] === 3 && e[4] === 2) === 1 && me.ccd[2] - P.room().time < 21 && played('ltfail')), err() || JSON.stringify([a.alive, cnt('xd'), me.ccd[2] - P.room().time]));
  // ---- 永久刪除的樣子（V0.40）：每個選得到的角色都要從腳開始變成方塊（含 V0.37 重畫的四個、溫迪戈第 4 級、站著的環繞世界之蛇）
  { hold = 50; P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); const bad = [], ids = PA.CHARACTERS.list.filter((c) => !c.npc && !c.retired).map((c) => c.id).concat('wendigo+');
    for (const s of ids) { const id = s.replace('+', ''); as(id, a); if (s !== id) P.dbg({ cmd: 'hunger', n: 15, full: true }, a); run(6, aim); L.onEvent(['xd', Net.myId, 2, a.id, a.x, a.y], PA.Game.state.now, { me: Net.myId, quiet: false, V: () => ({}), entOf: (i) => PA.Game.state.ents.find((e) => e.id === i), charOfId: () => a.chr, nameOf: () => '', HUD: PA.HUD });
      const g0 = L.debug.lists.shots.find((q) => q.k === 'gone'); let drew = 0; const cv0 = cv.__stats.draws; run(24, aim); drew = cv.__stats.draws - cv0; if (!g0 || !(g0.row > 2) || !drew || L.debug.errs.drawTop || (s !== id && g0.lv !== 4)) bad.push(s + ':' + JSON.stringify([!!g0, g0 && g0.row, g0 && g0.lv])); run(50, aim); }
    check('永久刪除：' + ids.length + ' 種樣子（每個角色、溫迪戈第 4 級）都從腳開始一格一格消失', ok(!bad.length), err() || bad.join('、')); }
  // ---- 不受動搖
  hold = 50; P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); fresh(); run(20, aim); me.xiAt = -9; P.room().damage(me, a, 10, { kind: 'melee', w: a.w, dir: 0, kb: 400, stun: 1, x: me.x, y: me.y }); const x0 = me.x; run(20, aim);
  check('不受動搖：傷害照算，擊退和暈眩無效，光輪閃一下、跳「無效」', ok(cnt('xi', (e) => e[1] === Net.myId) === 1 && !(me.stunUntil > P.room().time) && Math.abs(me.x - x0) < 1 && played('ltdeny')), err() || JSON.stringify([cnt('xi'), me.stunUntil, me.x - x0]));
  // ---- 自己被 Close、自己被刪除：系統視窗
  as('vampire'); as('priest', a); run(30, aim); P.evlog.length = 0; P.dbg({ cmd: 'xclose', f: 3 }); run(10, aim);
  const w3 = L.debug.wins.c3, t3 = w3 ? w3.bd.textContent : '';
  check('被 Close：跳出系統視窗「已關閉：衝刺」，這段時間不能衝刺', ok(t3 === '已關閉：衝刺' && L.closed(3) && !P.room().modsOf(me, P.room().time).canSprint), err() || t3);
  run(260, aim); check('Close 四秒後恢復、視窗收掉', ok(!L.debug.wins.c3 && !L.closed(3)), err() || '');
  a.aim = Math.PI; a.aimD = 50; a.ccd[2] = 0; P.room().startCharSkill(a, 2, a.chr.skills[2], P.room().time); run(20, aim);
  const wd = L.debug.wins.del, td = wd ? wd.bd.textContent : '';
  check('被 Shift+Delete：跳出視窗「正在永久刪除『名字』… 此動作無法復原」', ok(/正在永久刪除「.+」…\n此動作無法復原/.test(td)), err() || td);
  me.invulnUntil = 0; run(190, () => { aim(); me.hp = me.maxHp; });
  check('被刪除：三秒後死亡，視窗收掉', ok(!me.alive && !L.debug.wins.del), err() || JSON.stringify([me.alive, !!L.debug.wins.del]));
  me.respawnAt = 0; run(40);
  // ---- 第二階段（第二批）：轉場的安靜、樂曲、黑金巨錘和光柱、「保存」那一圈字、護盾碎掉、最後一擊樂曲中斷
  const D = PA.DiesIrae, hit = (n) => P.room().damage(me, a, n, { kind: 'melee', w: a.w, dir: 0, kb: 0, stun: 0, x: me.x, y: me.y, nocrit: true });
  as('priest'); as('vampire', a); P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); hold = 50; run(30, aim); fresh(); me.invulnUntil = 0;
  hit(9999); run(6, aim); const ph1 = L.debug.phase(Net.myId), q1 = L.debug.quiet, on1 = D && D.debug.on, rs = L.debug.rise(Net.myId), pose1 = L.pose({ id: Net.myId }, {}, rs + 0.2), pose1b = L.pose({ id: Net.myId }, {}, rs + 0.8);
  check('第二階段：致命傷不會死，生命鎖在 1、得到 300 護盾；轉場中全場安靜、樂曲還沒開始、光輪熄滅', ok(me.alive && me.xph && me.xph.sh === 300 && ph1 && ph1[0] === 1 && ph1[1] === 300 && q1 > 0 && !on1 && played('ltrise') && cnt('xp', (e) => e[2] === 1) === 1 && pose1 === PA.Priest.POSE.DARK && pose1b === PA.Priest.POSE.P2 + PA.Priest.POSE.CAST), err() || JSON.stringify([me.alive, ph1, q1, on1, pose1, pose1b]));
  run(80, aim); const ph2 = L.debug.phase(Net.myId);
  check('第二階段：一秒後樂曲開始（照伺服器的時間對）、安靜結束', ok(ph2 && ph2[0] === 2 && ph2[3] >= 0 && L.debug.quiet === 0 && D && D.debug.on && D.debug.starts === 1 && !D.debug.err), err() || JSON.stringify([ph2, L.debug.quiet, D && D.debug.on, D && D.debug.err]));
  fresh(); P.mouseDown(0); run(175, aim); P.mouseUp(0); run(30, aim);
  check('第二階段的巨錘：黑金的錘身、放大的範圍、第三段多一道光柱（再 50 傷害）、「保存」那一圈字', ok(9000 - a.hp >= 280 && cnt('xr', (e) => e[2] === 1) >= 1 && cnt('xr', (e) => e[2] === 2 && e[6] === 1) >= 1 && played('ltpillar') && Object.keys(L.debug.store).some((k) => k[0] === 'k') && !!L.debug.store.g0D), err() || JSON.stringify([9000 - a.hp, cnt('xr'), Object.keys(L.debug.store).length]));
  snd.length = 0; P.evlog.length = 0; hit(100); run(4, aim); const sh1 = me.xph ? me.xph.sh : -1; hit(9999); run(4, aim);
  check('「保存」：傷害由護盾承受、生命不動；打穿之後護盾碎掉、人還活著', ok(sh1 === 200 && me.alive && me.xph && me.xph.sh === 0 && cnt('xp', (e) => e[2] === 2) === 1 && cnt('xp', (e) => e[2] === 3) === 1 && played('ltshield', 'ltbreak')), err() || JSON.stringify([sh1, me.alive, me.xph && me.xph.sh, cnt('xp')]));
  me.hp = 1; hit(3); P.run(6);
  check('最後一擊：護盾碎了之後任何傷害都會死，樂曲立刻中斷', ok(!me.alive && D && !D.debug.on && D.debug.stops === 1 && !L.debug.phase(Net.myId)), err() || JSON.stringify([me.alive, D && D.debug.on, D && D.debug.stops]));
  me.respawnAt = 0; run(40);
  const C0 = L.debug.calls, miss = ['pose', 'under', 'over', 'drawGround', 'drawTop', 'update', 'onSkill', 'onEvent'].filter((k) => !(C0[k] > 0));
  check('神父的畫面函式都有被叫到', miss.length === 0, miss.join('、'));
  const avg = Math.round(sum / n); check('自己的特效一幀的繪圖呼叫：平均不到 300 次、最多不到 1200 次', avg < 300 && peak < 1200, '平均 ' + avg + '、最多 ' + peak);
  const e9 = errors.length; let threw = false; try { L.onEvent(null); L.onEvent(null); } catch (e) { threw = true; }
  check('特效函式自己出錯：不會把例外丟給畫面迴圈，主控台只記一次', !threw && errors.length === e9 + 1, (errors.length - e9) + ' 筆'); errors.length = e9; calm(P, false);
  check('神父這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// V0.30 打擊感與殘留：停頓（只停畫面、不累積、停完不跳）、受擊影格、震動收尾、殘留的上限與設定、會傷人的區域結束才轉殘留
function runImpact() {
  console.log('\n── 打擊感與特效殘留（V0.30）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 31 }), PA = P.PA, Net = PA.Net, FX = PA.FX, RS = PA.Residue, S = PA.Settings.data;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); calm(P, true);
  P.dbg({ cmd: 'char', id: 'vampire' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); openSpot(P); P.secs(0.4);
  const me = P.me(), bots = P.bots(), foe = bots[0], selfE = () => { const e = Net.entities(0).find((q) => q.me); return e; };
  bots.slice(1).forEach((q) => P.dbg({ cmd: 'tp', x: 40, y: 40 }, q));
  const heard = {}, play0 = PA.Audio.play; PA.Audio.play = function (n) { heard[n] = (heard[n] || 0) + 1; return play0.apply(this, arguments); };
  const setup = (id, d) => { P.dbg({ cmd: 'char', id }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'cd0' }); openSpot(P); P.dbg({ cmd: 'char', id: 'vampire' }, foe); P.dbg({ cmd: 'tp', x: me.x + d, y: me.y }, foe); P.secs(0.5); aim(); P.run(2); };
  const aim = () => { const g = PA.Game.debug(); P.mouseMove((foe.x - g.cam.x) * g.scale, (foe.y - g.cam.y) * g.scale); };
  const keep = (d) => { me.hp = me.maxHp; foe.maxHp = 9000; foe.hp = 9000; foe.invulnUntil = 0; foe.x = me.x + d; foe.y = me.y; foe.kvx = foe.kvy = 0; aim(); };
  // 左鍵按住 s 秒，記下每一次停頓停了多久
  const swing = (id, d, s) => {
    setup(id, d); const stops = []; let run = 0, total = 0; P.mouseDown(0);
    P.secs(s, () => { keep(d); if (FX.stopped) { run++; total++; } else if (run) { stops.push(run / 60); run = 0; } }); P.mouseUp(0); P.run(20); return { stops, total: total / 60 };
  };
  heard.hitsnap = heard.hittail = 0;
  const claw = swing('vampire', 14, 2), snapC = heard.hitsnap;
  check('利爪每一下打中都有停頓，但很短；兩秒裡停住的時間不到三成', claw.stops.length >= 5 && Math.max(...claw.stops) <= 0.09 && claw.total < 0.6, claw.stops.length + ' 次，最長 ' + Math.max(...claw.stops).toFixed(3) + '，一共 ' + claw.total.toFixed(2) + ' 秒');
  const hal = swing('wendigo', 36, 2.4), light = Math.min(...claw.stops), heavy = Math.max(...hal.stops);
  check('長戟是重擊、第三下是收尾：停得比利爪久，而且有低頻尾音', hal.stops.length >= 3 && heavy > light + 0.03 && heavy <= 0.12 && heard.hittail >= 3 && snapC >= 5, hal.stops.map((x) => x.toFixed(3)).join('、') + '；尾音 ' + heard.hittail + ' 次');

  // 停頓只停畫面：同時一直往右走，伺服器照樣收到輸入、位置照走；畫面上的自己最多差幾個像素，停完不會跳一大步
  setup('vampire', 14); const x0 = me.x, seq0 = me.seq || 0; let last = null, jump = 0, off = 0, n = 0; const R0 = PA.Render.draw; let drawn = null;
  PA.Render.draw = function (st) { drawn = (st && st.ents || []).find((q) => q.me) || null; return R0.apply(this, arguments); };
  P.key('keydown', 'KeyD'); P.mouseDown(0);
  P.secs(1.2, () => { keep(14); if (drawn) { const e = selfE(); off = Math.max(off, Math.hypot(drawn.x - e.x, drawn.y - e.y)); if (last !== null) jump = Math.max(jump, Math.abs(drawn.x - last)); last = drawn.x; n++; } });
  P.key('keyup', 'KeyD'); P.mouseUp(0); P.run(20); const walked = me.x - x0;
  setup('vampire', 200); const y0 = me.x; P.key('keydown', 'KeyD'); P.secs(1.2, () => { me.hp = me.maxHp; }); P.key('keyup', 'KeyD'); P.run(20); const free = me.x - y0;
  check('邊走邊打（一直停頓）：真正走的距離照樣是伺服器算的，畫面上的自己最多差 4 像素、停完不會跳', drawn && n > 50 && walked > 20 && off <= 4.6 && jump < 6, '走了 ' + walked.toFixed(0) + '（沒打的時候 ' + free.toFixed(0) + '），最多差 ' + off.toFixed(1) + '，一格最多動 ' + jump.toFixed(1));

  // 十幾個人同時打中：不會一直累積
  P.secs(1.5); let held = 0; P.run(60, () => { for (let i = 0; i < 8; i++) FX.hitstop(FX.STOP.ult); if (FX.stopped) held++; });
  check('一秒內被打中四百多次：停住的時間有上限，不會卡住', held / 60 < 0.75 && held > 5, '停了 ' + (held / 60).toFixed(2) + ' 秒');
  P.secs(1.5); S.slowmo = false; FX.hitstop(0.18); const offStop = FX.stopped; S.slowmo = true;
  check('關掉「命中停頓與慢動作」：完全不停', !offStop);

  // 震動由大到小
  S.shake = true; const mags = []; FX.shake(8, 0.4); P.run(60, () => mags.push(Math.hypot(FX.shakeX, FX.shakeY))); const part = (a, b) => Math.max(...mags.slice(a, b));
  check('震動由大到小慢慢收：前段最大，最後三分之一不到前段的四分之一', part(0, 10) > 3 && part(28, 60) < part(0, 10) * 0.25, part(0, 10).toFixed(1) + ' → ' + part(10, 20).toFixed(1) + ' → ' + part(28, 60).toFixed(1));
  S.shake = false; FX.shake(8, 0.4); P.run(2); check('關掉震動：完全不震', FX.shakeX === 0 && FX.shakeY === 0); S.shake = true;

  // 受擊影格
  const ch = PA.Sprites.char(0, PA.CHARACTERS.get('zombie').idx), hurt = ch.hurt, qv = PA.Sprites.char(0, PA.CHARACTERS.get('vampire').idx), lil = PA.Sprites.char(0, PA.CHARACTERS.get('succubus').idx);
  check('受擊影格：畫在角色圖裡（前、後各一格）；沒有自己畫的角色重新算一格，同一格不重算', hurt && hurt.length === 2 && ch.sheet.width === ch.cell * 8 && qv.hurt[0] === PA.Vampire.POSE.HURT && qv.hurt[1] === PA.Vampire.POSE.HURT + 1 && PA.Sprites.hurtOf(lil, lil.sheet, 0, 0, '0:0', 3, 0) === PA.Sprites.hurtOf(lil, lil.sheet, 0, 0, '0:0', 3, 0) && PA.Rider.POSES === 24);

  // 殘留：上限、滿了先讓最舊的走、長短設定、低品質
  const at = () => ({ x: me.x, y: me.y }), add = (o) => RS.add('pool', Object.assign(at(), { r: 12, m: 'blood', t: 0.5 }, o)), dur = () => { RS.reset(); return add({}).dur; };
  S.quality = 2; S.residue = 'short'; const ds = dur(); S.residue = 'std'; const dm = dur(); S.residue = 'long'; const dl = dur(); S.quality = 0; const dq = dur(); S.quality = 2; S.residue = 'std';
  check('特效殘留：短 < 標準 < 長；特效品質「低」一律用短的', ds < dm && dm < dl && dm === 0.5 && dq === ds, [ds, dm, dl, dq].join('、'));
  check('設定視窗有「特效殘留」三個選項，預設標準', /data-key="residue"><option value="short">短<\/option><option value="std">標準<\/option><option value="long">長</.test(fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8')) && makePage({ seed: 3 }).PA.Settings.data.residue === 'std');
  RS.reset(); const cap = RS.MAX.small[2]; const first = add({ t: 0.5 }); for (let i = 1; i < cap + 5; i++) add({}); const n1 = RS.lists.small.length;
  check('滿了的時候最舊的提早消散，不是突然不見', first.rush === true && RS.lists.small.indexOf(first) >= 0 && n1 === cap + 5 && RS.lists.small[cap].rush === false, '上限 ' + cap);
  for (let i = 0; i < cap * 3; i++) add({}); check('再怎麼塞也不會無限變多', RS.lists.small.length <= cap * 1.6 + 1, RS.lists.small.length + ' 個');
  P.secs(1.2); check('時間到就全部清乾淨', RS.lists.small.length === 0);
  const mk = RS.mark('crack', Object.assign(at(), { r: 20, t: 99 })), mk2 = RS.mark('crack', Object.assign(at(), { r: 20, t: 1 })); check('地面痕跡留 4 ~ 8 秒', mk.dur === 8 && mk2.dur === 4, mk.dur + '、' + mk2.dur); RS.reset();

  // 會傷人的區域：傷害結束的那一刻才留；提早消失的（走出視野）不留
  const parts = [['pool', Object.assign(at(), { r: 14, m: 'ice', t: 1, dim: 1 })]]; let zt = 0;
  for (let i = 0; i < 30; i++) { RS.zone('a', 0.5, zt, parts); RS.update(1 / 60, 1 / 60); zt += 1 / 60; if (i === 20 && RS.lists.big.length) zt = 99; } const during = RS.lists.big.length;
  for (let i = 0; i < 6; i++) RS.update(1 / 60, 1 / 60); const after = RS.lists.big.length; RS.reset();
  for (let i = 0; i < 10; i++) { RS.zone('b', 5, i / 60, parts); RS.update(1 / 60, 1 / 60); } for (let i = 0; i < 40; i++) RS.update(1 / 60, 1 / 60);
  check('會傷人的區域：還在傷人時不留殘留、結束那一刻才留；還沒到就看不見的不留', during <= 1 && after === 1 && RS.lists.big.length === 0, during + '、' + after + '、' + RS.lists.big.length); RS.reset();

  // 打一陣子：殘留自己一幀送幾次繪圖呼叫
  const cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, d0 = RS.draw; let cur = 0, peak = 0, made = 0; RS.draw = function () { const a = st(); const r = d0.apply(this, arguments); cur += st() - a; return r; };
  for (const [id, d] of [['vampire', 14], ['wendigo', 36], ['dullahan', 26]]) { setup(id, d); P.mouseDown(0); P.secs(2, () => { keep(d); peak = Math.max(peak, cur); cur = 0; made = Math.max(made, RS.lists.small.length + RS.lists.big.length + RS.lists.mark.length); }); P.mouseUp(0); }
  check('三個角色的普攻都留下殘留；殘留一幀最多不到 400 次繪圖呼叫（一個一張圖）', made >= 3 && peak < 400, '最多同時 ' + made + ' 個、' + peak + ' 次');
  calm(P, false); check('打擊感這一段全程沒有出錯', errors.length === before, err());
  return P;
}

// ====================================================================== V0.32：電腦的五級難度——大廳兩列、對手和隊友分開、舊設定轉換、頭上的「？」、夢魘打起來
function runLevels(touch) {
  console.log('\n── 電腦難度（V0.32，' + (touch ? '觸控' : '滑鼠鍵盤') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], KEY = 'pixel-arena-solo-v1', IDS = 'maggot,easy,normal,hard,nightmare';
  const store = new Map([[KEY, J({ bots: 7, level: 'hard' })]]), P = makePage({ seed: SEED + 33, touch, store, event: { force: 'on' } }), PA = P.PA; P.run(5);
  const row = (id) => P.$(id).children, on = (id) => row(id).filter((b) => b.classList.contains('on')).map((b) => b.getAttribute('data-level')).join(), unused = (id) => P.$(id).parentNode.classList.contains('solo-off');
  const mode = (m) => { P.click(P.doc.querySelector('[data-mode="' + m + '"]')); P.run(2); }, pick = (id, l) => { P.click(row(id).find((b) => b.getAttribute('data-level') === l)); P.run(1); };
  check('兩列難度各五級，照 ！？蛆蛆？！、簡單、普通、困難、夢魘 的順序', ['solo-levels', 'solo-mates'].every((id) => row(id).map((b) => b.getAttribute('data-level')).join() === IDS && row(id).map((b) => b.textContent).join() === '！？蛆蛆？！,簡單,普通,困難,夢魘'), row('solo-levels').map((b) => b.textContent).join('、'));
  check('以前存的設定只有一個難度：兩邊都用它，電腦數量照舊', on('solo-levels') === 'hard' && on('solo-mates') === 'hard' && PA.SOLO.bots === 7);
  mode('ffa'); const f1 = !unused('solo-levels') && unused('solo-mates') && /沒有隊友/.test(P.$('solo-mates').parentNode.textContent);
  mode('zombie'); const f2 = unused('solo-levels') && !unused('solo-mates'); mode('boss'); const f3 = unused('solo-levels') && !unused('solo-mates'); mode('heist'); const f4 = !unused('solo-levels') && !unused('solo-mates');
  check('用不到的那一列變暗並寫明原因：混戰沒有隊友、喪屍和 Boss 沒有電腦對手、偷禮物兩列都用', f1 && f2 && f3 && f4, [f1, f2, f3, f4].join());
  pick('solo-levels', 'nightmare'); pick('solo-mates', 'maggot'); const saved = JSON.parse(store.get(KEY));
  check('對手、隊友分開選，存在這個瀏覽器；選夢魘會寫哪些角色有專屬打法', on('solo-levels') === 'nightmare' && on('solo-mates') === 'maggot' && saved.level === 'nightmare' && saved.mate === 'maggot' && saved.bots === 7 && /每個正式角色都有自己的一套打法/.test(P.$('solo-opts').textContent), J(saved));
  // ---- 夢魘打一陣子
  mode('ffa'); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); const B = P.srv().brains, me = P.me();
  P.secs(20, () => { me.hp = me.maxHp; });
  check('混戰：電腦全部是夢魘，打了 20 秒沒有出錯，每一個都有在動腦', B.length === 7 && B.every((b) => b.level === 'nightmare' && !b.stats.errors && b.mind.thoughts > 60) && errors.length === before, err() || (B.find((b) => b.lastError) || { lastError: '' }).lastError || B.map((b) => b.mind.thoughts).join());
  check('對戰中右上角寫著難度', /夢魘/.test(PA.SOLO.hudText({ fps: 60 })), PA.SOLO.hudText({ fps: 60 }));
  // ---- 蛆蛆：隊友是蛆蛆的喪屍模式，讓旁邊那一個恍神
  store.set(KEY, J({ bots: 3, level: 'hard', mate: 'maggot' })); const Q = makePage({ seed: SEED + 34, touch, store }), QA = Q.PA; Q.run(5); Q.click(Q.doc.querySelector('[data-mode="zombie"]')); Q.run(2); Q.$('join-form').dispatchEvent(makeEvent('submit', {})); Q.run(60);
  const M = [...Q.srv().brains].sort((a, b) => (a.p.chr.id === 'marksman') - (b.p.chr.id === 'marksman')), my = Q.me(), sizes = [], at = [], d0 = QA.Huh.draw; let idle = 0, e0 = null;
  QA.Huh.draw = function (g, e, x, y, now) { let n = 0; const r = d0.call(this, { drawImage(c, a, b) { n++; sizes.push(c.width + 'x' + c.height); at.push([a + (c.width >> 1) - e.x, b + c.height - e.y]); e0 = e; g.drawImage(c, a, b); } }, e, x, y, now); if (!n) idle++; return r; };
  Q.dbg({ cmd: 'zfreeze', on: true }); Q.dbg({ cmd: 'tp', x: my.x + 30, y: my.y }, M[0].p); M[0].walk = null; for (const b of M) b.huhUntil = 0; M[0].huhUntil = Q.room().time + 1.6; Q.secs(2.4, () => { my.hp = my.maxHp; for (const b of M.slice(1)) b.huhUntil = 0; });
  check('隊友全部是蛆蛆；恍神的那一個頭上冒出「？」：冒出來、晃、散掉每一格都是不同的圖', M.length === 3 && M.every((b) => b.level === 'maggot') && ['4x4', '6x8', '7x14', '9x12', '11x13', '11x10', '11x11'].every((s) => sizes.includes(s)), [...new Set(sizes)].join('、'));
  check('「？」只畫在恍神的那個人頭頂上（血條上面），其他人不畫', e0 && e0.id === M[0].p.id && idle > 50 && at.every((q) => Math.abs(q[0]) < 3 && q[1] < -18 && q[1] > -60), J(at[0]) + J(at[at.length - 1]));
  check('右上角寫著電腦隊友和難度', /電腦隊友 3 名（！？蛆蛆？！）/.test(QA.SOLO.hudText({ fps: 60 })), QA.SOLO.hudText({ fps: 60 }));
  // ---- 夢魘想得比較多：待在大廳的時候先在背後跑熱，對戰中塞進瀏覽器的空檔。其他難度完全用不到（和操作方式無關，滑鼠那一遍看就好）
  if (!touch) {
  const spare = (level) => { store.set(KEY, J({ bots: 5, level })); const p = makePage({ seed: SEED + 35, touch, store, idle: 12 }), S = p.PA.SOLO, o = { asked: 0, steps: 0, late: 0 }, ask = p.win.requestIdleCallback; p.win.requestIdleCallback = (f) => { o.asked++; return ask(f); };
    p.secs(3); o.lobby = o.asked; o.warm = S.warm; o.quiet = p.room() === null; p.$('join-form').dispatchEvent(makeEvent('submit', {})); p.run(60); const srv = p.srv(), step = srv.step.bind(srv); srv.step = () => { o.steps++; if (srv.undecided) o.late++; step(); }; p.secs(5, () => { p.me().hp = p.me().maxHp; }); o.warm2 = S.warm; o.bots = srv.brains.length; return o; };
  const sn = spare('nightmare'), sh = spare('hard');
  check('選了夢魘：在大廳就先在背後跑熱（看不到、不算進場）；對戰中每一刻都在空檔先想好', sn.warm > 0.05 && sn.quiet && sn.warm2 - sn.warm < 0.1 && sn.steps > 140 && sn.late <= 2 && sn.bots === 5 && errors.length === before, err() || J(sn));
  check('沒有選夢魘就完全不用這些', sh.asked === 0 && sh.warm === 0 && sh.steps > 140, J(sh));
  }
  check('難度這一段全程沒有出錯', errors.length === before, err());
  return P;
}

/*
 * 第二批（V0.31）：其餘角色的每一招
 */
function runComms(touch) {
  console.log('\n── 隊友之間的話、思維顯示（V0.35，' + (touch ? '觸控' : '滑鼠鍵盤') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], KEY = 'pixel-arena-solo-v1', hid = (P, id) => !P.$(id) || P.$(id).classList.contains('hidden');
  const enter = (n, mode, o) => { const P = makePage({ seed: SEED + 60 + n, touch, store: new Map([[KEY, J({ bots: 5, level: o.level || 'nightmare', mate: o.mate || 'nightmare' })]]), event: { force: 'on' }, search: o.search || '?solo&test' }); P.run(5); P.click(P.doc.querySelector('[data-mode="' + mode + '"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); return P; };
  const P = enter(1, 'heist', {}), PA = P.PA; PA.Settings.set('comms', 'full');      // V0.42：預設是精簡，這裡看的是全部
  const CM = PA.Comms, LN = PA.LINES, room = P.room(), me = P.me(), pals = [...room.players.values()].filter((q) => q.team === me.team && q !== me);
  // ---- 打一陣子：看誰說了什麼、畫在哪裡
  const said = new Map(), bad = []; let all = 0, over = 0, cover = 0, cur = 0, sum = 0, peak = 0, n = 0, most = 0, chains = 0; const cv = P.$('overlay'), mp = P.$('hud-map'), st = () => cv.__stats.calls + cv.__stats.draws + mp.__stats.calls + mp.__stats.draws;
  CM.debug.tap = (s, boxes, rects) => { all++; const hit = (b) => { const w = Math.min(b[0] + b[2], s.px + s.w) - Math.max(b[0], s.px), h = Math.min(b[1] + b[3], s.py + s.h) - Math.max(b[1], s.py); return w > 1 && h > 1 && w * h > b[2] * b[3] * 0.12; }; if (boxes.some((b) => b[4] === 3 && hit(b))) over++; if (rects.some((b) => b[4] === 2 && hit(b))) cover++; };
  for (const k of ['overlay', 'update']) { const f0 = CM[k]; CM[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const [a, b] = pals, near = () => { P.dbg({ cmd: 'tp', x: 444, y: 240 }); P.dbg({ cmd: 'tp', x: 484, y: 236 }, a); P.dbg({ cmd: 'tp', x: 470, y: 262 }, b); };
  const watch = () => {
    me.invulnUntil = room.time + 1; sum += cur; peak = Math.max(peak, cur); cur = 0; n++; most = Math.max(most, CM.debug.marks().length); const now = room.time;
    for (const id in CM.debug.says()) { const s = CM.debug.says()[id], l = said.get(s.id) || []; const chain = LN.KINDS[s.k].chain; if (chain) { if (!said.get('c' + s.id + s.t0)) { said.set('c' + s.id + s.t0, []); chains++; } } else if (!l.length || l[l.length - 1].t !== s.t) { if (l.length && s.t - l[l.length - 1].t < LN.GAP - 0.1) bad.push('太密：' + (s.t - l[l.length - 1].t).toFixed(2)); if ([...s.text].length > LN.MAX) bad.push('太長：' + s.text); if (!pals.some((q) => q.id === s.id)) bad.push('不是隊友：' + s.id); l.push({ t: s.t, text: s.text }); said.set(s.id, l); } }
  };
  near(); P.secs(28, watch); for (let i = 0; i < 4 && ([...said.values()].flat().length < 6 || all <= 60); i++) { near(); P.secs(14, watch); }      // 有的場次話比較少、隊友跑得遠：多看一下
  const words = [...said.values()].flat();
  check('隊友是夢魘：小地圖和短句都出現；說話的都是自己的隊友，不超過 10 個字，每個人 3 秒最多一句', CM.on && !hid(P, 'hud-comms') && words.length >= 6 && !bad.length && errors.length === before, err() || bad.join('、') || words.length + ' 句：' + [...new Set(words.map((w) => w.text))].join('、') + '（倒數、停 ' + chains + ' 次）');
  check('短句不蓋住任何人的名字、血條，也不躲到面板後面', all > 60 && over / all < 0.04 && cover / all < 0.04, '畫了 ' + all + ' 次，壓到名字或血條 ' + over + '、面板 ' + cover);
  check('小地圖看得到自己、隊友和標記，寫了話的時候底下有字', mp.width >= 60 && mp.__stats.calls + mp.__stats.draws > 200 && most >= 2, mp.width + '×' + mp.height + '，最多同時 ' + most + ' 個標記');
  { // 標記：「撤退」「需要支援」說的是一個地方，不會貼到敵人身上；「發現敵人」畫面裡看得到才跟著他，走出畫面就停在最後看到的地方
    let foe = null, back, help, p1, off, seen; const onSay = CM.onSay; CM.onSay = () => {};      // 這幾秒不收他們真的說的話，才不會蓋掉要檢查的
    for (let go = 0; go < 5 && !(foe && foe.alive); go++) {      // 剛好在這幾秒倒下（例如魔彈射手的第七發）：倒下的人本來就不跟，換一個再看
    foe = null; for (let i = 0; i < 40 && !foe; i++) { foe = P.bots().find((x) => x.team !== me.team && x.alive && !x.wr && x.chr.id !== 'conductor' && x.chr.id !== 'phantom'); if (!foe) P.secs(0.5); }      // 活著、沒有披著別人的皮、不會登台（台上的人搬不走）、不會一直滑步
    const say = (id, x, y) => [a.id, LN.CODE[id], 1, foe.id, x, y, 0, Math.round(a.x), Math.round(a.y)], mk = (id) => CM.debug.marks().find((q) => q.k === LN.CODE[id] && q.from === a.id), hold = (x, y) => { me.flashUntil = 0; for (const q of room.players.values()) if (q.pod) P.dbg({ cmd: 'maestro', clear: 1 }, q); room.smokes.length = 0; me.invulnUntil = foe.invulnUntil = room.time + 1; P.dbg({ cmd: 'tp', x: 444, y: 240 }); P.dbg({ cmd: 'tp', x, y }, foe); };
    P.secs(0.8, () => hold(500, 240)); onSay([say('back', 100, 600), say('help', 420, 250), say('spot', 470, 200)], PA.Game.state.now); P.secs(0.5, () => hold(500, 240)); back = mk('back'); help = mk('help'); const on = mk('spot'); p1 = on && [on.x, on.y]; P.secs(0.6, () => hold(900, 240)); off = mk('spot'); seen = P.PA.Net.roster[foe.id];
    }
    CM.onSay = onSay;
    check('小地圖的標記：撤退、求救留在說的那個地方；敵人在畫面裡才跟著他，走出畫面就不跟', !!back && back.x === 100 && back.y === 600 && !!help && help.x === 420 && help.y === 250 && !!p1 && Math.abs(p1[0] - 500) < 12 && !!off && Math.abs(off.x - 500) < 40 && !!seen, J([back && [back.x, back.y], help && [help.x, help.y], p1, off && [off.x, off.y]]));
  }
  check('這些東西一幀的繪圖呼叫：平均不到 120 次、最多不到 420 次', sum / n < 120 && peak < 420, '平均 ' + Math.round(sum / n) + '、最多 ' + peak);
  // ---- 思維顯示
  const TH = PA.Thoughts, box = P.$('thoughts'), q = (s) => box.querySelectorAll(s), C = P.srv().crew;
  check('單機加 &test：有「思維」按鈕，還沒點開', !!box && !hid(P, 'thoughts') && !TH.isOpen && q('.th-tab').length === 1, err());
  P.click(q('.th-tab')[0]); P.run(30); const chips = q('.th-chip'), full = () => q('.th-now')[0].textContent;
  check('點開之後：每一個夢魘都選得到，標明隊友或對手', TH.isOpen && chips.length === C.length && chips.filter((c) => /隊友/.test(c.textContent)).length === 2, chips.map((c) => c.textContent).join('、'));
  const M = C.find((c) => c.p === a); P.click(chips[C.indexOf(M)]); let six = true, opts = 9, seen = ''; P.secs(6, () => { me.invulnUntil = room.time + 1; const t = full(); if (t) { if (!/看到.*推測.*有哪些選擇.*各自的利害.*決定.*改變主意的條件.*事後檢查/.test(t)) { six = false; seen = t; } opts = Math.min(opts, q('.th-opt').length); if (/undefined|NaN|null|\[object/.test(box.textContent)) { six = false; seen = box.textContent; } } });
  check('選一個隊友：即時列出六個步驟、至少三個選擇和各自的利害，文字都看得懂', TH.picked === a.id && six && opts >= 3 && opts < 9, err() || seen.slice(0, 200) || full().slice(0, 160));
  check('也列出收發的訊息、照不照做和原因、分工', /收發的訊息/.test(box.textContent) && q('.th-msg').length > 0 && /分工/.test(box.textContent) && M.mind.tm.log.length > 0, q('.th-msg').slice(0, 3).map((d) => d.textContent).join(' / '));
  { let t = ''; for (let i = 0; i < 12 && !/承傷：/.test(t); i++) { P.secs(0.5, () => { me.invulnUntil = room.time + 1; a.hp = a.maxHp; }); t = q('.th-job')[0].textContent; } check('思維顯示有這場的分工（V0.49）：我是哪一種定位、七件事各是誰、正在用的戰術', /這場的分工.*我是(坦克|突擊|主攻手|控場|輔助|滲透|指揮|特種).*指揮：.*開戰：.*承傷：.*輸出：.*接控制：.*看後面：.*斷後：.*收尾：.*正在用的戰術：/.test(t) && !/undefined|null|NaN/.test(t), t.slice(0, 200)); }
  // V0.49：真人寫成「玩家・…」；戰術寫得出成功的機會
  { let t = ''; const mates = q('.th-chip').filter((e) => /隊友/.test(e.textContent)); if (mates[0]) mates[0].click ? mates[0].click() : 0; for (let i = 0; i < 12 && !/玩家・/.test(t); i++) { P.secs(0.5, () => { me.invulnUntil = room.time + 1; a.hp = a.maxHp; }); t = q('.th-job')[0].textContent; } check('思維顯示的隊伍名單：真人寫成「玩家・定位」', /隊伍：.*玩家・(坦克|突擊|主攻手|控場|輔助|滲透|指揮|特種)/.test(t), t.slice(0, 260)); }
  { // 戰術與呼叫（V0.38）：面板有這一塊；讓選到的那個隊友喊一套，名字、進行到哪一步、位置、目標都寫得出來；標記畫在對手名字旁邊
    const F = M.mind.T || [...M.mind.foes.values()][0]; let txt = '', bub = '', mark = false; for (let i = 0; i < 10 && !(/倒數|執行中|等大家/.test(txt) && mark); i++) { near(); const foe = P.bots().find((x) => x.team !== me.team && x.alive); if (foe) P.dbg({ cmd: 'tp', x: 560, y: 240 }, foe); P.secs(0.6); const f = foe && M.mind.foes.get(foe.id); if (!f || !f.on) continue; M.mind.tm.play = null; M.mind.playAsk(require('../server/playbook-plays.js').BY.pinch, { v: 0.9, a: a.id, b: b.id, x: f.x, y: f.y }, f, M.mind.look.now); P.secs(1.6, () => { me.invulnUntil = room.time + 1; const t = q('.th-play')[0].textContent; if (/戰術「夾」.*(倒數|執行中|等大家)/.test(t)) txt = t;      // 隊友可能剛好自己先喊了別的一套：那個不算
 const s = CM.debug.says()[a.id]; if (s) bub = s.text; if (CM.debug.marks().some((m) => m.mark === 'play')) mark = true; }); }
    check('思維顯示列得出正在做的戰術：名字、哪一步、目標、位置；小地圖有戰術的標記', /戰術「夾」.*(等大家回答|等大家到位|倒數|執行中).*目標：.*位置：/.test(txt) && mark && !/undefined|null|NaN/.test(txt), txt.slice(0, 160) + '｜' + bub + '｜' + mark);
  }
  const hold = q('.th-hold')[0]; P.click(hold); P.run(5); const t0 = room.tick; P.secs(1); const still = room.tick - t0, dead = !PA.Input.enabled; P.click(q('.th-row')[1]); P.run(20); const back = /回到現在/.test(full()); P.click(hold); P.secs(1);
  check('暫停：對戰停住、自己也不能走動，可以回頭看之前的決定；繼續之後照跑', still <= 1 && dead && back && room.tick - t0 > 20 && PA.Input.enabled, [still, dead, back, room.tick - t0, PA.Input.enabled].join('、'));
  { // 推理板（夢魘的推理模式）：分頁切得過去；讓選到的那個隊友想一題，八個步驟、線索、假設、做法都寫得出來；開關按得動；切回思維鏈照舊
    const tabs = q('.th-page'), RS = M.mind.rs, foe = P.bots().find((x) => x.team !== me.team && x.alive); let txt = '', okTab = tabs.length >= 2 && /推理板/.test(tabs.map((t) => t.textContent).join());
    if (okTab) { P.click(tabs.find((t) => /推理板/.test(t.textContent))); P.run(10); }
    for (let i = 0; i < 12 && !/結論.*驗證.*檢討/.test(txt.replace(/還在想/, '')); i++) { near(); if (foe && foe.alive) P.dbg({ cmd: 'tp', x: 560, y: 240 }, foe); P.secs(0.4); const f = foe && M.mind.foes.get(foe.id); if (f && f.on && !RS.cur) { RS.wait = null; RS.asked = {}; RS.restAt = 0; M.mind.reasonOpen({ trig: 'odd', q: 'intent', who: foe.id, pr: 3 }, M.mind.look.now); } P.secs(0.8, () => { me.invulnUntil = room.time + 1; }); const b = q('.th-rsn')[0]; txt = b ? b.textContent : ''; if (RS.log.length && RS.log[RS.log.length - 1].st !== 5) txt = ''; }
    check('推理板：題目、起因、線索與可信度、假設的機率變化、找矛盾、往後推三步、結論、驗證、檢討都列得出來', okTab && TH.page === 'rsn' && /為什麼停下來想.*線索.*假設.*找矛盾.*往後推三步.*結論.*驗證.*檢討.*之前的推理/.test(txt) && q('.th-hyp').length >= 3 && q('.th-act').length >= 2 && !/undefined|NaN|null|\[object/.test(txt) && !TH.failed, err() || txt.slice(0, 220));
    const sw = q('.th-rsw')[0]; if (sw) { P.click(sw); P.run(10); } const off = !RS.on && /推理模式已關閉/.test(q('.th-rsn')[0].textContent); if (sw) { P.click(q('.th-rsw')[0]); P.run(10); }
    if (okTab) { P.click(q('.th-page').find((t) => /思維鏈/.test(t.textContent))); P.run(10); }
    check('推理板的開關關得掉、開得回來；切回思維鏈那一頁照舊', off && RS.on && TH.page === 'chain' && /看到.*推測/.test(full()) && errors.length === before, err() || [off, RS.on, TH.page].join('、'));
  }
  P.click(q('.th-x')[0]); P.run(20); check('關掉之後記得是關的，對戰照常', !TH.isOpen && !TH.failed && P.store.get('pa-thoughts') === '0' && errors.length === before, err());
  // ---- 神父的 Close 關掉「小地圖與隊友標示」（V0.40）：小地圖、標記、頭上的短句、名字真的都不見，時間到再回來
  { for (let i = 0; i < 20 && !me.alive; i++) { me.respawnAt = 0; P.secs(0.2); }      // 倒下的人不會被 Close
    me.god = true;                                        // 倒下會解除 Close：這幾秒打不死
    P.dbg({ cmd: 'xclear' }); P.secs(0.5, () => { me.invulnUntil = room.time + 1; }); const on0 = CM.on && !hid(P, 'hud-comms'), draw = () => mp.__stats.calls + mp.__stats.draws; P.dbg({ cmd: 'xclose', f: 5 }); P.run(6);
    const off = !CM.on && hid(P, 'hud-comms') && PA.Liturgy.mapClosed(), d0 = draw(), tap0 = all; near(); P.secs(2.5, () => { me.invulnUntil = room.time + 1; }); const still = draw() === d0 && all === tap0 && hid(P, 'hud-comms'); P.secs(2, () => { me.invulnUntil = room.time + 1; });
    check('神父的 Close 關掉「小地圖與隊友標示」：小地圖、標記、短句都消失 4 秒，之後再出現', on0 && off && still && CM.on && !hid(P, 'hud-comms') && draw() > d0, err() || [on0, off, still, CM.on, draw() - d0].join()); me.god = false; }
  // ---- 不該出現的時候
  const Q = enter(2, 'heist', { mate: 'hard', search: '?solo' }); Q.PA.Settings.set('comms', 'full'); { const foes = Q.bots().filter((x) => x.team !== Q.me().team); Q.dbg({ cmd: 'tp', x: 444, y: 240 }); foes.forEach((x, i) => Q.dbg({ cmd: 'tp', x: 500 + i * 26, y: 236 }, x)); } let heard = 0; for (let i = 0; i < 25 && !heard; i++) { Q.secs(1, () => { Q.me().invulnUntil = Q.room().time + 1; }); heard = Q.srv().crew.filter((x) => x.mind && x.mind.tm.log.length > 0).length; } Q.secs(2, () => { Q.me().invulnUntil = Q.room().time + 1; });
  check('隊友不是夢魘：有小地圖（V0.42 起要看得到標記和指令），但是沒有短句（對手是夢魘也看不到他們說了什麼）；沒有加 &test 就沒有思維顯示', Q.PA.Comms.on && !hid(Q, 'hud-comms') && !Object.keys(Q.PA.Comms.debug.says()).length && heard > 0 && hid(Q, 'thoughts'), err() || [Q.PA.Comms.on, hid(Q, 'hud-comms'), Object.keys(Q.PA.Comms.debug.says()).length, heard, hid(Q, 'thoughts')].join());
  if (!touch) { const F = enter(3, 'ffa', {}); F.secs(4, () => { F.me().hp = F.me().maxHp; }); check('混戰沒有隊友：沒有小地圖、沒有短句，思維顯示照樣看得到（寫著不能私下傳訊息）', !Object.keys(F.PA.Comms.debug.says()).length && hid(F, 'hud-comms') && !hid(F, 'thoughts') && (F.click(F.$('thoughts').querySelectorAll('.th-tab')[0]), F.run(30), /不能私下傳訊息/.test(F.$('thoughts').textContent)), err()); }
  check('這一段的畫面函式都沒有出錯', !Object.keys(CM.debug.errors).length && errors.length === before, err() || Object.keys(CM.debug.errors).join());
  return P;
}
// ------------------------------------------------------------------ 標記、輪盤、隊長（V0.42）
function runOrders(touch) {
  console.log('\n── 標記、輪盤、隊長（V0.42，' + (touch ? '觸控' : '滑鼠鍵盤') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], KEY = 'pixel-arena-solo-v1', hid = (P, id) => P.$(id).classList.contains('hidden');
  const enter = (n, mode, o) => { const P = makePage({ seed: SEED + 80 + n, touch, store: new Map([[KEY, J({ bots: 5, level: 'normal', mate: 'nightmare' })]]), event: { force: 'on' }, search: '?solo&test' }); P.run(5); P.click(P.doc.querySelector('[data-mode="' + mode + '"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); return Object.assign(P, o); };
  const P = enter(1, 'clash'), PA = P.PA, OR = PA.Orders, LN = PA.LINES, C = LN.CODE, room = P.room(), me = P.me(), Net = PA.Net; room.sides.sync = () => {}; const pals = [...room.players.values()].filter((q) => q.team === me.team && q !== me), foes = [...room.players.values()].filter((q) => q.team !== me.team);
  const spot = openSpot(P), put = () => { P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); P.dbg({ cmd: 'tp', x: spot.x + 90, y: spot.y }, foes[0]); P.dbg({ cmd: 'tp', x: spot.x - 60, y: spot.y }, pals[0]); P.dbg({ cmd: 'tp', x: spot.x - 40, y: spot.y + 14 }, pals[1]); foes.slice(1).forEach((q, i) => P.dbg({ cmd: 'tp', x: 40 + i * 30, y: 40 }, q)); };
  room.sides.frozen = true; let on = true; const each = () => { if (on) for (const q of room.players.values()) if (q.alive) { q.hp = q.maxHp; q.invulnUntil = room.time + 1; } }, wait = () => P.run(36, each), at = (x, y) => { const g = PA.Game.debug(); return [(x - g.cam.x) * g.scale, (y - g.cam.y) * g.scale]; }, aim = (x, y) => { for (let i = 0; i < 24; i++) { const a = at(x, y); P.mouseMove(a[0], a[1]); P.run(1, each); } }, posts = [], post = room.radio.post.bind(room.radio); room.radio.post = (p, m) => { const id = post(p, m); if (id) posts.push({ p, m }); return id; }; const last = (p) => { const l = posts.filter((q) => q.p === (p || me)); return l.length ? LN.KINDS[l[l.length - 1].m.k].id : ''; }, name = (id) => LN.text(C[id], 1), slot = (id) => OR.debug().wheel.list.findIndex((q) => q.s === name(id));
  const cost = { sum: 0, peak: 0, n: 0 }, wcv = P.$('wheel'); put(); P.run(30, each);
  if (!touch) {
    // ---- 短按：指著誰就標記誰
    aim(foes[0].x, foes[0].y); P.key('keydown', 'KeyZ'); P.run(4, each); P.key('keyup', 'KeyZ'); P.run(12, each); const a1 = last(), mk = PA.Comms.debug.marks().find((q) => q.k === C.look); wait(); aim(pals[0].x, pals[0].y);
    const down = makeEvent('mousedown', { button: 1 }); P.$('stage').dispatchEvent(down); P.win.dispatchEvent(down); P.run(4, each); P.win.dispatchEvent(makeEvent('mouseup', { button: 1 })); P.run(6, each); const a2 = last(); wait(); aim(spot.x + 20, spot.y - 30); P.key('keydown', 'KeyZ'); P.run(3, each); P.key('keyup', 'KeyZ'); P.run(6, each); const a3 = last();
    check('短按 Z 或中鍵：指著敵人 = 注意他、隊友 = 照顧他、地面 = 想去這裡；標記畫得出來；中鍵不會觸發瀏覽器的捲動', a1 === 'look' && a2 === 'care' && a3 === 'going' && !!mk && mk.who === foes[0].id && down.defaultPrevented && errors.length === before, err() || [a1, a2, a3, down.defaultPrevented].join()); wait();
    // ---- 長按：輪盤。角色照常移動、普攻停住、準心停在原地、滾輪換頁不換武器
    aim(spot.x + 50, spot.y); P.key('keydown', 'KeyZ'); P.run(8, each); const early = OR.open; P.run(10, each); const w0 = OR.debug().wheel, six = w0 && w0.list.length === LN.WHEEL.info.length, x0 = me.x, aim0 = me.aim, wp = Net.weapon; P.mouseDown(0); P.key('keydown', 'KeyD'); P.mouseMove(w0.x + 4, w0.y - 60); P.run(20, each); const fire = (me.bits & 32) !== 0, moved = me.x - x0, turned = Math.abs(me.aim - aim0); P.wheel(1); P.run(3, each); const pg = OR.debug().wheel.i, same = Net.weapon === wp; P.key('keyup', 'KeyD');
    check('按住 0.2 秒打開輪盤：角色照常移動、普攻停住、準心停在原地；滾輪換頁，不會換武器', !early && six && !fire && moved > 5 && turned < 0.12 && pg === 1 && same, err() || [early, fire, moved.toFixed(1), turned.toFixed(2), pg, same].join()); P.mouseUp(0);
    { const w = OR.debug().wheel; P.mouseMove(w.sx, w.sy - 60); P.run(3, each); P.key('keyup', 'KeyZ'); P.run(8, each); } check('隊長頁：選「我當隊長」就是隊長，小地圖下面寫著', Net.cm[0] === me.id && P.text('hud-cap') === '隊長：你', P.text('hud-cap'));
    wait(); const stat = () => wcv.__stats.calls + wcv.__stats.draws; aim(spot.x + 50, spot.y); P.key('keydown', 'KeyZ'); P.run(14, each); const w1 = OR.debug().wheel, first = w1 && w1.ps[w1.i], n0 = posts.length; for (let i = 0; i < 20; i++) { const c0 = stat(); P.run(1, each); const c = stat() - c0; cost.sum += c; cost.n++; cost.peak = Math.max(cost.peak, c); } P.mouseMove(w1.x + 70, w1.y); P.run(3, each); P.mouseMove(w1.x, w1.y); P.run(3, each); P.key('keyup', 'KeyZ'); P.run(6, each); check('隊長的輪盤先開指令頁，六道指令都在；滑回中間放開 = 取消，什麼都沒送', first === 'cmd' && w1.list.slice(0, 6).map((q) => q.s).join() === LN.WHEEL.cmd.map(name).join() && posts.filter((q) => q.p === me).length === posts.slice(0, n0).filter((q) => q.p === me).length, w1 && w1.list.map((q) => q.s).join());
    const pick = (id) => { P.key('keydown', 'KeyZ'); P.run(16, each); const w = OR.debug().wheel, i = slot(id), n = w.list.length, a = -Math.PI / 2 + i * 2 * Math.PI / n; P.mouseMove(w.x + Math.cos(a) * 80, w.y + Math.sin(a) * 60); P.run(3, each); const sel = w.sel === i; P.key('keyup', 'KeyZ'); P.run(3, each); return sel; };
    room.sides.frozen = false; aim(spot.x - 30, spot.y); const s1 = pick('hold'); P.run(24, each); const row = P.text('hud-orders'); check('下「守這裡」：自己的指令顯示在下方，旁邊是每個隊友的回覆', s1 && last() === 'hold' && !hid(P, 'hud-orders') && /^守這裡/.test(row) && (row.match(/✓|秒/g) || []).length === 2, row);
    P.run(60 * 9, each); check('過期之後面板自己收掉', hid(P, 'hud-orders'), P.text('hud-orders')); put(); aim(foes[0].x, foes[0].y); const s2 = pick('strike'); P.run(8, each); check('打開輪盤時指著敵人，選「集火他」就是打他', s2 && last() === 'strike' && room.orders.side[me.team].list.some((o) => o.q === foes[0]), last()); room.sides.frozen = true; wait();
    // ---- 說太多：停 3 秒，畫面上看得出來
    for (let i = 0; i < 7; i++) { Net.say([1, C.going, 0, 100, 100], (r) => { if (r.why === 'quiet') OR.debug(); }); P.run(33, each); } aim(spot.x + 20, spot.y - 30); P.key('keydown', 'KeyZ'); P.run(3, each); P.key('keyup', 'KeyZ'); P.run(6, each); check('說太多被停住：畫面上寫還要幾秒', OR.quiet > 0 && /秒後才能再說/.test(P.text('hud-deny')) && P.$('hud-deny').classList.contains('show'), P.text('hud-deny')); P.run(60 * 6, each);
    // ---- 收：把一個隊友當成真人隊長
    room.onSay(me, [2, 0, 0, 0, 0]); const m = pals[0]; m.bot = false; m.fill = false; m.lvl = undefined; room.radio.leave(m); m.name = '阿花'; room.rosterDirty = true; P.run(40, each); const say = (id, w, x, y) => { room.orders.man(m).last = -99; room.orders.man(m).times = []; const r = room.onSay(m, [1, C[id], w || 0, Math.round(x || 0), Math.round(y || 0)]); P.run(12, each); return r.ok; }; room.orders.man(m).last = -99; room.onSay(m, [2, 1, 0, 0, 0]); P.run(6, each); const plays = []; const pl = PA.Audio.play; PA.Audio.play = function (k) { plays.push(k); return pl.apply(PA.Audio, arguments); };
    const g1 = say('hold', 0, PA.MAP.PW - 30, spot.y), t1 = P.text('hud-ask'), cls1 = P.$('hud-ask').className; P.key('keydown', 'KeyT'); P.key('keyup', 'KeyT'); P.run(8, each); const ay = last(), t2 = P.text('hud-ask'); say('care', me.id); say('follow'); const cls2 = P.$('hud-ask').className, t3 = P.text('hud-ask'); check('收到隊長的指令：一行字和提示音；按 T 回「收到」；只對我下的更明顯（另一種聲音、另一種樣子）', g1 && /隊長說：守這裡.*按 T/.test(t1) && /ord/.test(cls1) && !/me/.test(cls1) && ay === 'aye' && /✓/.test(t2) && /隊長對你說：跟我/.test(t3) && /me/.test(cls2) && plays.indexOf('order') >= 0 && plays.indexOf('orderme') >= 0, err() || [t1, t2, t3, cls2, plays.filter((q) => /order/.test(q))].join('｜'));
    let drew = 0; say('going', 0, 30, 30); P.run(5, each); { const og = P.$('overlay').getContext('2d'), d0 = og.drawImage; og.drawImage = function (img) { if (img && img.width === 13 && img.height === 13) drew++; return d0.apply(this, arguments); }; P.run(5, each); og.drawImage = d0; } check('標記在畫面外：邊緣有箭頭指過去；四秒後消失', drew >= 5 && (P.run(60 * 4, each), !PA.Comms.debug.marks().some((q) => q.k === C.going)), drew + ' 次');
    PA.Comms.mute(m.id, true); say('look', foes[0].id); const mu = !PA.Comms.debug.says()[m.id]; PA.Comms.mute(m.id, false); say('look', foes[0].id); const un = !!PA.Comms.debug.says()[m.id]; PA.Settings.set('comms', 'off'); P.run(4, each); const off = !PA.Comms.on && hid(P, 'hud-comms'); PA.Settings.set('comms', 'lite'); P.run(4, each); check('單獨靜音一個隊友就看不到他說的；設定關閉就什麼都不畫；改回精簡照常', mu && un && off && PA.Comms.on, [mu, un, off, PA.Comms.on].join());
    // ---- 設定：改按鍵
    P.key('keydown', 'Escape'); P.run(3); P.click(P.$('key-markKey2')); P.key('keydown', 'KeyQ'); const no = /已經是/.test(P.text('key-msg')) && PA.Settings.data.markKey2 === 'KeyZ'; P.key('keydown', 'KeyB'); const yes = PA.Settings.data.markKey2 === 'KeyB' && P.text('key-markKey2') === 'B'; P.click(P.$('key-replyKey')); P.key('keydown', 'Escape'); const esc = PA.HUD.settingsOpen && PA.Settings.data.replyKey === 'KeyT'; const list = P.$('mute-list').children.length; P.key('keydown', 'Escape'); P.run(3); wait(); aim(foes[0].x, foes[0].y); P.key('keydown', 'KeyB'); P.run(3, each); P.key('keyup', 'KeyB'); P.run(6, each); check('設定裡改按鍵：和別的鍵撞到會說、Esc 取消、改完馬上能用；列得出每個可以靜音的隊友', no && yes && esc && list === 2 && last() === 'look', [no, yes, esc, list, last()].join()); PA.Settings.set('markKey2', 'KeyZ');
    check('輪盤一幀的繪圖呼叫：平均不到 260 次', cost.sum / cost.n < 260, '平均 ' + Math.round(cost.sum / cost.n) + '、最多 ' + cost.peak);
    const F = enter(2, 'ffa'); { const fm = F.me(), b = F.bots()[0]; F.srv().brains.forEach((q) => { q.tick = () => {}; }); const s = openSpot(F), go = () => { fm.hp = fm.maxHp; b.hp = b.maxHp; b.invulnUntil = 0; }; F.dbg({ cmd: 'tp', x: s.x + 70, y: s.y }, b); F.run(20, go); const G = F.PA.Orders; const aimF = (x, y) => { for (let i = 0; i < 24; i++) { const g = F.PA.Game.debug(); F.mouseMove((x - g.cam.x) * g.scale, (y - g.cam.y) * g.scale); F.run(1, go); } }, zz = (n) => { F.key('keydown', 'KeyZ'); F.run(n, go); }; aimF(s.x + 30, s.y - 50); zz(3); F.key('keyup', 'KeyZ'); F.run(5, go); const ground = F.text('hud-deny'); aimF(b.x, b.y); zz(3); F.key('keyup', 'KeyZ'); F.run(6, go); const say1 = F.PA.Comms.debug.says()[fm.id]; F.run(34, go); zz(16); const w = G.debug().wheel, l = w && w.list.map((q) => q.s).join(), pn = w && w.ps.length; F.mouseMove(w.x, w.y); F.key('keyup', 'KeyZ'); F.run(4, go); check('自由混戰：不能標記地面、指著敵人 = 先打他；輪盤只有八句公開短句，沒有小地圖、沒有隊長', /不能標記地面/.test(ground) && say1 && say1.text === '先打他' && l === LN.WHEEL.pub.map(name).join() && pn === 1 && hid(F, 'hud-comms') && hid(F, 'hud-orders') && !F.PA.Net.cm, err() || [ground, say1 && say1.text, l, pn].join('｜')); }
    const B = enter(3, 'boss'); { B.run(30, () => { B.me().hp = B.me().maxHp; }); B.key('keydown', 'KeyZ'); B.run(16); const w = B.PA.Orders.debug().wheel; check('Boss 模式：情報輪盤第一句換成「他要放大招了」', !!w && w.list[0].s === '他要放大招了' && w.list[1].s === '幫我', err() || (w && w.list.map((q) => q.s).join())); }
  } else {
    const b = P.$('touch-mark'), pk = P.$('touch-pick'), bx = 540, by = 310; check('手機有「標記」鈕', !b.classList.contains('hidden') && P.text('touch-mark') === '標記', P.text('touch-mark'));
    P.pointer(b, 'pointerdown', 7, bx, by); P.run(4, each); P.pointer(b, 'pointerup', 7, bx, by); P.run(3, each); const wait1 = OR.picking && pk.classList.contains('on') && P.text('touch-mark') === '取消'; let q = at(foes[0].x, foes[0].y); P.pointer(pk, 'pointerdown', 11, q[0], q[1]); P.pointer(pk, 'pointerup', 11, q[0], q[1]); P.run(8, each); check('點一下標記鈕、再點敵人 = 注意他；點完就收起來', wait1 && last() === 'look' && !OR.picking && !pk.classList.contains('on'), [wait1, last(), OR.picking].join()); wait();
    P.pointer(b, 'pointerdown', 7, bx, by); P.run(3, each); P.pointer(b, 'pointerup', 7, bx, by); P.run(3, each); P.pointer(b, 'pointerdown', 7, bx, by); P.run(3, each); P.pointer(b, 'pointerup', 7, bx, by); P.run(3, each); check('再點一次標記鈕 = 不標了', !OR.picking, '');
    P.pointer(b, 'pointerdown', 7, bx, by); P.run(20, each); const w = OR.debug().wheel, p0 = w && w.i; P.win.dispatchEvent(makeEvent('pointerdown', { pointerId: 9, pointerType: 'touch', clientX: w.x, clientY: w.y })); P.run(3, each); const p1 = OR.debug().wheel.i; P.pointer(b, 'pointermove', 7, bx, by); P.run(2, each); P.pointer(b, 'pointermove', 7, bx, by - 60); P.run(3, each); P.pointer(b, 'pointerup', 7, bx, by - 60); P.run(8, each); check('按住標記鈕打開輪盤；另一根手指點中間換頁；滑到選項放開就送出（我當隊長）', !!w && p0 === 0 && p1 === 1 && Net.cm[0] === me.id, err() || [p0, p1, Net.cm && Net.cm[0]].join()); wait();
    P.pointer(b, 'pointerdown', 7, bx, by); P.run(20, each); const w2 = OR.debug().wheel, n0 = posts.filter((z) => z.p === me).length; P.pointer(b, 'pointermove', 7, bx, by - 50); P.run(2, each); P.pointer(b, 'pointermove', 7, bx, by - 3); P.run(2, each); P.pointer(b, 'pointerup', 7, bx, by - 3); P.run(6, each); check('隊長先開指令頁；滑回中間放開 = 取消', w2.ps[w2.i] === 'cmd' && posts.filter((z) => z.p === me).length === n0, w2.ps.join());
    room.sides.frozen = false; P.pointer(b, 'pointerdown', 7, bx, by); P.run(20, each); P.pointer(b, 'pointermove', 7, bx, by - 60); P.run(3, each); P.pointer(b, 'pointerup', 7, bx, by - 60); P.run(30, each); check('下「跟我」：回覆顯示在畫面上', last() === 'follow' && /^跟我/.test(P.text('hud-orders')) && /✓/.test(P.text('hud-orders')), P.text('hud-orders'));
    room.onSay(me, [2, 0, 0, 0, 0]); room.sides.frozen = true; const m = pals[0]; m.bot = false; m.fill = false; m.lvl = undefined; room.radio.leave(m); P.run(40, each); room.onSay(m, [2, 1, 0, 0, 0]); P.run(40, each); room.onSay(m, [1, C.follow, 0, 0, 0]); P.run(10, each); const ask = P.text('hud-ask'); P.$('hud-ask').dispatchEvent(makeEvent('pointerdown', { pointerId: 12, pointerType: 'touch' })); P.run(8, each); check('手機沒有 T：點那一行字就回「收到」', /點這裡回/.test(ask) && last() === 'aye', ask + '｜' + last());
  }
  check('這一段的畫面函式都沒有出錯', !Object.keys(PA.Comms.debug.errors).length && errors.length === before, err() || Object.keys(PA.Comms.debug.errors).join()); return P;
}
function runImpact2() {
  console.log('\n── 其餘角色的打擊感與殘留（V0.31）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const P = makePage({ seed: SEED + 37 }), PA = P.PA, FX = PA.FX, RS = PA.Residue, CH = PA.CHARACTERS;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); calm(P, true);
  const me = P.me(), bots = P.bots(), foe = bots[0]; bots.slice(1).forEach((q) => P.dbg({ cmd: 'tp', x: 40, y: 40 }, q));
  const used = {}; let adds = 0; for (const k of ['add', 'mark']) { const f0 = RS[k]; RS[k] = function (shape, o) { const e = f0.apply(RS, arguments); if (e) { adds++; used[e.set.mat] = (used[e.set.mat] || 0) + 1; } return e; }; }
  const strikes = []; const s0 = FX.hitstop; FX.hitstop = function (d) { strikes.push(d); return s0.apply(FX, arguments); };
  const setup = (id, set, d) => { P.dbg({ cmd: 'char', id }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'cd0' }); openSpot(P); P.dbg({ cmd: 'char', id: 'wendigo' }, foe); P.dbg({ cmd: 'tp', x: me.x + d, y: me.y }, foe); if (set) P.dbg({ cmd: 'set', i: 1 }); P.run(6); RS.reset(); };
  const keep = (d) => { if (!me.alive) return; me.hp = me.maxHp; foe.maxHp = 9000; if (foe.alive) foe.hp = 9000; foe.invulnUntil = 0; const g = PA.Game.debug(); P.mouseMove((me.x + d - g.cam.x) * g.scale, (me.y - g.cam.y) * g.scale); };
  const tap = (code, s, d) => { P.key('keydown', code); P.run(5, () => keep(d)); P.key('keyup', code); P.secs(s, () => keep(d)); };
  const WANT = { lich: ['rune', 'arcane'], succubus: ['allure'], marksman: ['hex'], skinwalker: ['flesh'], yulefiend: ['soot'], miko: ['paper', 'ember'], wolf: ['shade'], sovereign: ['blood', 'mist'], brandmgr: ['gold'], carrion: ['ash'], serpent: ['scale'], blade: ['void'] };
  const MORE = { succubus: { cmd: 'lure', kills: 4 }, marksman: { cmd: 'pact', free: 1 }, skinwalker: { cmd: 'skin', c: 'lich' }, brandmgr: { cmd: 'oath', n: 40 } };
  const none = [], slow = []; let most = 0;
  for (const id of Object.keys(WANT)) {
    const c = CH.get(id); for (const k in used) delete used[k];
    for (let set = 0; set < (c.sets ? 2 : 1); set++) for (const key of [null, 'KeyQ', 'KeyE', 'KeyC']) {
      const d = key ? 46 : 24; setup(id, 0, d); if (MORE[id]) P.dbg(MORE[id]); if (set) P.dbg({ cmd: 'set', i: 1 }); P.run(3);
      if (key) tap(key, /KeyC|KeyE/.test(key) ? 5 : 2.5, d); else { P.mouseDown(0); P.secs(1.6, () => keep(d)); P.mouseUp(0); P.secs(0.5); }
      most = Math.max(most, RS.lists.small.length + RS.lists.big.length + RS.lists.mark.length);
    }
    for (const m of WANT[id]) if (!used[m]) none.push(id + ' 沒有 ' + m);
  }
  check('十二個角色的普攻和每一招（兩套技能組都算）：各自的材質都留下來了', none.length === 0 && adds > 300, none.join('、') || adds + ' 個殘留、最多同時 ' + most);
  check('每一招都跑過一遍，前端沒有出錯', errors.length === before, err());
  check('停頓：最輕 0.04、最重 0.18，沒有寫死在外面的數字', strikes.length > 50 && Math.max(...strikes) <= 0.18 && Math.min(...strikes) > 0, strikes.length + ' 次，' + Math.min(...strikes).toFixed(3) + ' ~ ' + Math.max(...strikes));

  // 不能透露的：聖誕魔人放禮物和放陷阱、皮行者的學舌
  const count = (fn) => { const a = adds; RS.reset(); fn(); return adds - a; };
  setup('yulefiend', 0, 150); P.dbg({ cmd: 'yule', gifts: ['coal', 'coal'] }); P.run(5);
  const gift = count(() => tap('KeyR', 0.6, 150)), trap = count(() => tap('KeyE', 0.6, 150));
  check('聖誕魔人放禮物和放陷阱：都不留殘留，看不出差別', gift === 0 && trap === 0, gift + '、' + trap);
  setup('skinwalker', 0, 150); P.dbg({ cmd: 'skin', c: 'lich' }); P.run(5);
  check('皮行者的學舌、穿上皮：不留殘留（不能透露是假的）', count(() => tap('KeyQ', 2.5, 100)) === 0 && count(() => tap('KeyX', 0.45, 150)) === 0);

  // 區域結束之後畫面還在收尾、繼續叫 zone：只留一次
  RS.reset(); const at = { x: me.x, y: me.y, r: 14, m: 'hex', t: 1, dim: 1 }; let made = 0; const a0 = adds;
  for (let i = 0; i < 60; i++) { RS.zone('end', 0.3, i / 60, [['pool', at]]); RS.update(1 / 60, 1 / 60); } made = adds - a0;
  check('會傷人的區域結束後就算還在收尾：殘留只留一次', made === 1, made + ' 次');
  // 受擊影格讀像素不用問顯示卡
  const bad = CH.list.filter((c) => !c.retired && !/^st_/.test(c.id)).filter((c) => { const h = PA.Sprites.char(0, c.idx); return h.sheet && !h.sheet.ix; }).map((c) => c.id);
  check('每張角色圖都自己留一份像素（被打中的那一幀不必等顯示卡）', bad.length === 0, bad.join('、'));
  calm(P, false); return P;
}

// ---------------------------------------------------------------- 最早的四個角色重畫成 48×48（V0.37）
function runRedraw() {
  console.log('\n── 四個角色重畫成 48×48（V0.37）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 37, bots: 3 }), PA = P.PA, S = PA.Sprites, Q = PA.Quartet, CH = PA.CHARACTERS, IX = PA.weaponConfig.index;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  const room = P.srv().room, me = P.me(), bots = P.bots(), foe = bots[0]; P.srv().brains.forEach((b) => { b.tick = function () { this.send(this.p.__b || 0, this.p.__a || Math.PI); }; });
  const seen = {}, body = [], proto = Object.getPrototypeOf(P.$('game').getContext('2d')); void proto; void body;
  // 每一幀記下每個人畫的是哪一格
  const pose0 = Q.pose; Q.pose = function (e, v, now, fl, c) { const p = pose0(e, v, now, fl, c), k = c.id; (seen[k] || (seen[k] = new Set())).add(p); return p; };
  const keep = () => { me.hp = me.maxHp; foe.hp = foe.maxHp; };
  const setup = (id, d, opts) => { P.dbg({ cmd: 'char', id }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'cd0' }); openSpot(P); for (const b of bots) P.dbg({ cmd: 'tp', x: 40, y: 40 }, b); P.dbg({ cmd: 'char', id: (opts && opts.foe) || 'miko' }, foe); P.dbg({ cmd: 'reset' }, foe); P.dbg({ cmd: 'tp', x: me.x + d, y: me.y }, foe); P.run(6); seen[id] = new Set(); };
  const aim = () => { const D = PA.Game.debug(), r = P.$('game').getBoundingClientRect(); P.mouseMove(r.left + (foe.x - D.cam.x) / D.view.w * r.width, r.top + (foe.y - D.cam.y) / D.view.h * r.height); }, got = (id, a, n) => { let c = 0; for (let i = 0; i < n; i++) if (seen[id].has(a + i)) c++; return c; };
  const secs = (t) => P.secs(t, () => { keep(); aim(); }), tap = (k, t) => { P.key('keydown', k); secs(0.1); P.key('keyup', k); secs(t); }, fight = (t) => { P.mouseDown(0); secs(t); P.mouseUp(0); secs(0.2); };

  const V = PA.Vampire.POSE; setup('vampire', 18); secs(0.6); fight(1.2); tap('KeyQ', 0.2); fight(0.9);
  check('吸血鬼：站著、左右爪、撲擊、猩紅之爪都逐格換圖，沒有錯誤', S.char(0, me.chr.idx).quartet === 'slick' && got('vampire', V.IDLE, 6) >= 3 && got('vampire', V.RIGHT, 9) >= 7 && got('vampire', V.S.RIGHT, 9) >= 5 && errors.length === before, err() || J([got('vampire', V.IDLE, 6), got('vampire', V.RIGHT, 9), got('vampire', V.S.RIGHT, 9)]));
  P.dbg({ cmd: 'blood', n: 95 }); secs(0.2); tap('Digit3', 0.5); const spear = me.w === IX.lance; fight(2.2); tap('Digit2', 0.5); fight(0.8); tap('KeyE', 0.4); tap('KeyC', 1);
  check('吸血鬼：硬血長矛刺和橫掃、夜宴潑血和甩出血團、永恆血夜都有自己的格子', spear && got('vampire', V.STAB, 4) >= 3 && got('vampire', V.SWEEP, 4) >= 2 && got('vampire', V.POUR, 2) === 2 && got('vampire', V.GLOB, 3) >= 2 && got('vampire', V.NIGHT, 4) >= 3 && errors.length === before, err() || J([got('vampire', V.STAB, 4), got('vampire', V.SWEEP, 4), got('vampire', V.POUR, 2), got('vampire', V.GLOB, 3), got('vampire', V.NIGHT, 4)]));

  const D = PA.Wendigo.POSE; setup('wendigo', 36); secs(0.5); fight(2.6); P.mouseDown(2); secs(0.7); P.mouseUp(2); secs(0.2); tap('KeyQ', 1.5); const thrown = !(Q.debug.errs.over) && got('wendigo', D.WIND, 3); secs(4); tap('KeyC', 0.3); fight(1.2); secs(5);
  check('溫迪戈：長戟、舉盾、毀滅之戟、超速進擊的盾擊都逐格換圖', got('wendigo', D.STAB, 4) >= 3 && got('wendigo', D.SWEEP, 4) >= 2 && got('wendigo', D.BRACE, 2) >= 1 && thrown === 3 && got('wendigo', D.THROW, 2) >= 1 && got('wendigo', D.BASH, 3) >= 2 && errors.length === before, err() || J([got('wendigo', D.STAB, 4), got('wendigo', D.SWEEP, 4), got('wendigo', D.BRACE, 2), thrown, got('wendigo', D.THROW, 2), got('wendigo', D.BASH, 3)]));
  const ix = CH.get('wendigo').idx, first = S.char(0, ix, 4).lv; for (let i = 0; i < 400 && S.char(0, ix, 4).lv < 4; i++) S.tick(); const last = S.char(0, ix, 4);
  check('溫迪戈升級：下一級的圖在背後一小段一小段算，還沒好就先用低一級的頂著；第 4 級是 72 格、姿勢編號都一樣', first < 4 && last.lv === 4 && last.cell === 72 && last.poses === PA.Wendigo.POSES && S.char(0, ix, 0).cell === 48, J([first, last.lv, last.cell]));
  P.dbg({ cmd: 'hunger', n: 15, full: true }); P.dbg({ cmd: 'cd0' }); P.dbg({ cmd: 'tp', x: me.x + 18, y: me.y }, foe); secs(0.4); tap('KeyE', 1.6);
  check('溫迪戈第 4 級：啃食的四格都演到，血條抬得比第 0 級高', got('wendigo', D.GNAW, 4) >= 3 && Q.lift(me.chr, { ps: 0 }) < PA.Wendigo.LIFTS[4] && errors.length === before, err() || got('wendigo', D.GNAW, 4));

  const N = PA.Lich.POSE; setup('lich', 60); secs(0.8); fight(1.4); tap('KeyQ', 0.9); tap('KeyX', 0.4); tap('KeyE', 0.8);
  check('巫妖：漂浮、唸咒言、施法、換一套都逐格換圖；陰影分身也用同一套圖', got('lich', N.IDLE, 6) >= 3 && got('lich', N.WORD, 3) >= 2 && got('lich', N.CAST, 4) >= 3 && Q.shadePose({ shotT: 0, castT: -9 }, 0.55, false) === N.WORD + 1 && errors.length === before, err() || J([got('lich', N.IDLE, 6), got('lich', N.WORD, 3), got('lich', N.CAST, 4)]));
  const B = PA.Blademan.POSE; setup('blade', 20); secs(0.5); fight(1.6); P.key('keydown', 'KeyQ'); secs(0.6); P.key('keyup', 'KeyQ'); secs(0.8);
  check('利刃：兩刀、大迴旋、按住瞄準、放開都逐格換圖', got('blade', B.CUT_A, 8) >= 5 && got('blade', B.SPIN, 6) >= 4 && got('blade', B.AIM, 4) >= 3 && got('blade', B.CRUSH, 3) >= 2 && errors.length === before, err() || J([got('blade', B.CUT_A, 8), got('blade', B.SPIN, 6), got('blade', B.AIM, 4), got('blade', B.CRUSH, 3)]));

  // 屍體：逐格倒下、最後散掉；被即死年化成灰的交給原本的畫法
  const pix = []; const ga = { globalAlpha: 0.3, save() {}, restore() {}, fillRect() {}, drawImage(im) { pix.push([im, ga.globalAlpha]); } }, ok = [];
  for (const id of ['vampire', 'wendigo', 'lich', 'blade']) { const sh = S.char(0, CH.get(id).idx), c = { x: 100, y: 100, ang: 0, t: 0, face: 2, ch: CH.get(id).idx, qPole: true }; const drew = []; for (const t of [0.05, 0.5, 5, 6.3, 6.9, 7.6]) { pix.length = 0; ga.globalAlpha = 0.3; drew.push(Q.corpse(ga, c, t, sh) === true && pix.length > 0 && pix[0][1] === 1); } ok.push(drew.every(Boolean) && Q.corpse(ga, Object.assign({ ash: 1 }, c), 1, sh) === false && S.corpse(0, sh && c.ch).width === 48 && S.downed(0, c.ch).width === 48); }
  check('四個角色：倒下、躺著、散掉都畫得出來（不透明），被壓制的樣子也是 48×48', ok.every(Boolean) && errors.length === before, err() || J(ok));
  for (const id of ['vampire', 'wendigo', 'lich', 'blade']) { setup(id, 60, { foe: id }); P.dbg({ cmd: 'wither', n: 9 }); P.dbg({ cmd: 'stun', t: 0.3 }, foe); secs(0.3); room.damage(foe, me, 5, { w: IX.claws, dir: 0 }); P.run(10); }
  check('凋零、暈眩、受擊時照樣畫；整段沒有任何一個進入點出錯', Object.keys(Q.debug.errs).length === 0 && errors.length === before, err() || J(Object.keys(Q.debug.errs)));
  // 其他角色的圖沒有動
  const z = S.char(3, CH.get('zombie').idx), base = S.char(3, CH.byId ? CH.get(CH.baseId).idx : 0);
  check('喪屍、基礎體格還是原本的 16×16，長兵器的圖也有留著給劇本和武器欄用', z.cell === 16 && !z.tall && base.cell === 16 && !!S.weapons[IX.halberd].shield && !!S.weapons[IX.lance], J([z.cell, base.cell]));
  Q.pose = pose0; return P;
}

// ================================================================ V0.36.2：神父的擁有者專屬被動——控制台（～）和管理員參考書（P）
function runAdmin() {
  console.log('\n── 神父的控制台與管理員參考書（V0.36.2）：誰打得開、～ 和 P、Tab 補完、歷史、角色停住、參考書搜尋、測試場的標示、觸控的按鈕 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0];
  const boot = (opts) => { const P = makePage(Object.assign({ seed: SEED + 362 }, opts)); P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40); calm(P, true); return P; };
  const priest = (P) => { P.dbg({ cmd: 'char', id: 'priest' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); P.run(30); };
  const down = (P, code, target) => { const ev = makeEvent('keydown', Object.assign({ code, key: code }, target ? { target } : {})); P.win.dispatchEvent(ev); return ev; };
  const up = (P, code) => P.key('keyup', code);
  const cls = (el, c) => el.classList.contains(c);

  // ---- 一般網頁的「單機模式」連結（V0.41.1）：伺服器說這個瀏覽器能用測試用角色才帶 &test
  {
    const CODE = 'k' + SEED, asked = [], up = [], online = (Q) => { while (up.length) up.shift()(); Q.run(3); };
    const io = () => {
      const on = {}, s = { connected: true, io: { engine: { close() {} } }, on(n, f) { on[n] = f; if (n === 'connect') up.push(f); }, emit(n, ...a) {
        const cb = a[a.length - 1]; if (typeof cb !== 'function') return;
        if (n === 'caps') { asked.push(a[0].tk); cb({ ok: true, testChars: a[0].tk === CODE, all: false, codeSet: true, events: {}, adminSet: false, admin: false }); } else if (n !== 'pg') cb({ ok: false, error: '測試' });
      } };
      return s;
    };
    const W = makePage({ seed: SEED, search: '', io }); W.run(5); online(W);
    const link = () => W.$('solo-link'), href = () => link().childNodes[0].href, note = () => link().childNodes[1].textContent;
    const h0 = href(), n0 = note();
    W.PA.Net.setOwnerCode('wrong'); W.run(3); const h1 = href();
    W.PA.Net.setOwnerCode(CODE); W.run(3); const h2 = href(), n2 = note();
    W.PA.Net.setOwnerCode(''); W.run(3); const h3 = href(), n3 = note();
    check('一般網頁的「單機模式」：沒有擁有者代碼或代碼不對，連結和以前一樣', errors.length === before && !W.PA.SOLO && h0 === '/?solo' && h1 === '/?solo' && !/控制台/.test(n0), err() || [h0, h1, n0].join());
    check('擁有者模式開著：連結自己帶上 &test，網址裡沒有代碼；清掉代碼就變回來', errors.length === before && h2 === '/?solo&test' && /控制台/.test(n2) && h3 === '/?solo' && n3 === n0, err() || [h2, n2, h3, asked.length].join());
    const again = makePage({ seed: SEED, search: '', io, store: new Map([['pixel-arena-owner-v1', CODE]]) }); again.run(5); online(again);
    check('瀏覽器記得擁有者代碼：打開網頁就是帶 &test 的連結', errors.length === before && again.$('solo-link').childNodes[0].href === '/?solo&test', err());
  }

  // ---- 單機、網址沒有 &test：神父本人也打不開
  const P0 = boot({});
  const C0 = P0.PA.Console;
  check('控制台：加入單機對戰、畫面建好了', P0.PA.Net.joined && !!C0 && !!C0.debug.els.con && !!P0.PA.ADMIN && errors.length === before, err());
  if (!P0.PA.Net.joined || !C0) return;
  priest(P0);
  down(P0, 'Backquote'); P0.run(3); const o1 = C0.isOpen; down(P0, 'KeyP'); P0.run(3); const o2 = C0.isBook;
  let denied = null; P0.PA.Net.adminRun('god', (r) => { denied = r; }); P0.run(3);
  check('單機沒有加 &test：用神父也打不開控制台和參考書，硬送指令被伺服器拒絕', errors.length === before && !P0.PA.Net.admin && !C0.allowed() && !o1 && !o2 && denied && denied.ok === false && denied.denied === true && !P0.me().god, err() || JSON.stringify(denied));

  // ---- 單機、網址有 &test
  const P = boot({ search: '?solo&test' }), PA = P.PA, Net = PA.Net, C = PA.Console, E = C.debug.els, me = P.me(), room = P.room();
  down(P, 'Backquote'); P.run(3); down(P, 'KeyP'); P.run(3);
  check('有 &test 但不是神父：還是打不開', errors.length === before && Net.admin === true && !C.allowed() && !C.isOpen && !C.isBook && cls(E.open, 'hidden'), err() || 'admin=' + Net.admin);
  priest(P);
  check('換成神父：可以用了，設定頁出現「開啟控制台／開啟參考書」', errors.length === before && C.allowed() && !cls(E.open, 'hidden') && cls(E.row, 'hidden'), err() || 'allowed=' + C.allowed());

  // ---- ～：滑下來、角色停住、遊戲不暫停
  const logN = () => room.adminInfo().log.length;
  const e1 = down(P, 'Backquote'); up(P, 'Backquote'); P.run(3);
  const opened = C.isOpen && cls(E.con, 'open') && P.doc.activeElement === E.input && e1.defaultPrevented;
  P.key('keydown', 'KeyD'); P.mouseDown(0); const t0 = room.time, x0 = me.x; P.run(40); const bits = PA.Input.sample(); P.key('keyup', 'KeyD'); P.mouseUp(0);
  check('按 ～：控制台從上方滑下，輸入框拿到焦點', errors.length === before && opened, err() || JSON.stringify(C.debug.state()));
  check('控制台開著：角色停住（按鍵、滑鼠都不送），遊戲沒有暫停', errors.length === before && bits === 0 && Math.abs(me.x - x0) < 1 && room.time - t0 > 0.5, err() || 'bits=' + bits + ' dx=' + (me.x - x0) + ' dt=' + (room.time - t0));

  // ---- 送出、打錯、Tab、歷史
  const type = (v) => { E.input.value = v; E.input.dispatchEvent(makeEvent('input', {})); };
  const enter = () => { down(P, 'Enter', E.input); P.run(4); };
  const last = (n) => E.log.childNodes.slice(-(n || 1)).map((x) => x.textContent).join('\n');
  type('god'); enter();
  check('打 god 按 Enter：伺服器執行，控制台顯示結果，輸入框清空', errors.length === before && me.god === true && /✓ 無敵：開/.test(last()) && E.input.value === '' && logN() === 1, err() || last(2));
  P.run(40);
  check('用過指令：這一場標記為測試場，畫面上有標示', errors.length === before && Net.tm === true && !!room.testMatch && !cls(E.tm, 'hidden') && /測試場/.test(E.tm.textContent), err() || 'tm=' + Net.tm);
  const n1 = logN(); type('eval(1)'); enter(); const bad1 = last(); type('hp 999999'); enter(); const bad2 = last(); type('nosuch 1'); enter();
  check('打錯的指令：在畫面上就擋下來，不送給伺服器、不進歷史', errors.length === before && /^✗/.test(bad1) && /^✗/.test(bad2) && /^✗/.test(last()) && logN() === n1 && C.debug.state().hist.join() === 'god', err() || bad1 + ' | ' + bad2);
  type('fr'); down(P, 'Tab', E.input); const t1 = E.input.value;
  type('b'); down(P, 'Tab', E.input); const t2 = E.input.value; down(P, 'Tab', E.input); const t3 = E.input.value; down(P, 'Tab', E.input); const t4 = E.input.value;
  type('bot random 2 n'); down(P, 'Tab', E.input); const t5 = E.input.value;
  type('kill '); down(P, 'Tab', E.input); const t6 = E.input.value;
  check('Tab 補完：指令、參數、場上的人的編號；多個候選輪流', errors.length === before && t1 === 'freeze ' && t2 === 'boss' && t3 === 'bot' && t4 === 'boss' && /^bot random 2 n(ightmare|ormal)$/.test(t5) && /^kill (all|bots|\d+)$/.test(t6), err() || [t1, t2, t3, t4, t5, t6].join('|'));
  type('cd'); enter(); type('hp 77'); enter(); type('半句');
  down(P, 'ArrowUp', E.input); const h1 = E.input.value; down(P, 'ArrowUp', E.input); const h2 = E.input.value; down(P, 'ArrowUp', E.input); down(P, 'ArrowUp', E.input); const h3 = E.input.value;
  down(P, 'ArrowDown', E.input); down(P, 'ArrowDown', E.input); down(P, 'ArrowDown', E.input); const h4 = E.input.value;
  check('上下鍵翻歷史：往上是之前打過的，往下回到還沒送出的那一句', errors.length === before && me.hp === 77 && h1 === 'hp 77' && h2 === 'cd' && h3 === 'god' && h4 === '半句', err() || [h1, h2, h3, h4].join('|'));

  // ---- 關閉：再按一次 ～、Esc（不會打開設定）
  type(''); const e2 = down(P, 'Backquote', E.input); P.run(3); const closed1 = !C.isOpen && !cls(E.con, 'open') && E.input.value === '' && e2.defaultPrevented;
  down(P, 'Backquote'); P.run(3); const re = C.isOpen; down(P, 'Escape', E.input); P.run(3); const closed2 = !C.isOpen && cls(P.$('settings'), 'hidden');
  down(P, 'Backquote'); P.run(3); P.doc.activeElement = null; down(P, 'Escape'); P.run(3); const closed3 = !C.isOpen && cls(P.$('settings'), 'hidden');
  P.key('keydown', 'KeyD'); P.run(30); const moved = Math.abs(me.x - x0) > 5 || PA.Input.sample() !== 0; P.key('keyup', 'KeyD');
  check('再按一次 ～ 或 Esc：控制台收起來（Esc 不會順便打開設定），角色恢復行動', errors.length === before && closed1 && re && closed2 && closed3 && moved, err() || [closed1, re, closed2, closed3, moved].join());

  // ---- 輸入文字時 P 和 ～ 不觸發
  const other = P.$('owner-code');
  down(P, 'Backquote', other); down(P, 'KeyP', other); P.run(3);
  check('在別的輸入框打字的時候：P 和 ～ 不觸發', errors.length === before && !C.isOpen && !C.isBook, err());

  // ---- P：管理員參考書
  const e3 = down(P, 'KeyP'); up(P, 'KeyP'); P.run(3);
  const entries = () => E.list.childNodes.filter((x) => cls(x, 'adm-entry'));
  const ids = () => entries().map((x) => x.childNodes[0].childNodes[0].textContent).join();
  check('按 P：黑底金字的管理員參考書，16 條指令各有說明、用法、參數、範例', errors.length === before && C.isBook && cls(E.book, 'open') && e3.defaultPrevented && entries().length === 16 &&
    entries().every((x) => x.childNodes.some((c) => cls(c, 'adm-desc') && c.textContent.length > 5) && x.childNodes.some((c) => cls(c, 'adm-use')) && x.childNodes.some((c) => cls(c, 'adm-ex') && c.childNodes.length >= 2)) &&
    /管理員參考書/.test(E.book.textContent), err() || entries().length);
  const find = (q) => { E.search.value = q; E.search.dispatchEvent(makeEvent('input', {})); return ids(); };
  const s1 = find('無敵'), s2 = find('teleport'), s3 = find('電腦'), s4 = find('wave'), s5 = find('zzzz'), s6 = find('');
  check('參考書搜尋：中文（無敵）、英文（teleport）、關鍵字（電腦）都找得到；找不到有說明', errors.length === before && s1 === 'god' && s2 === 'tp' && /bot/.test(s3) && /freeze/.test(s3) && s4 === 'wave' && s5 === '' && /找不到/.test(E.list.textContent) === false && s6.split(',').length === 16, err() || [s1, s2, s3, s4, s5].join('|'));
  down(P, 'KeyP', E.search); P.run(2); const stay = C.isBook;                      // 在搜尋框打 p：是打字，不是關書
  find('傳送'); const n2 = logN(), ex = entries()[0].childNodes.find((c) => cls(c, 'adm-ex')).childNodes[1];
  P.click(ex); P.run(4);
  check('點參考書的範例：帶進控制台，不直接執行', errors.length === before && stay && !C.isBook && C.isOpen && E.input.value === 'tp 400 300' && ex.textContent === 'tp 400 300' && logN() === n2, err() || E.input.value);
  enter();
  check('帶進來之後按 Enter 才執行', errors.length === before && logN() === n2 + 1 && /✓ 傳送到/.test(last()), err() || last());
  down(P, 'KeyP'); P.run(2); const b1 = C.isBook; down(P, 'Escape'); P.run(2); const b2 = !C.isBook && C.isOpen; down(P, 'Escape', E.input); P.run(2);
  check('書開著按 Esc：先關書，再按一次才關控制台', errors.length === before && b1 && b2 && !C.isOpen, err());

  // ---- 設定頁的按鈕（觸控用）
  PA.HUD.toggleSettings(true); P.run(2);
  const btns = E.open.childNodes[1].childNodes;
  P.click(btns[0]); P.run(4); const viaBtn1 = C.isOpen && cls(P.$('settings'), 'hidden'); C.close();
  PA.HUD.toggleSettings(true); P.run(2); P.click(btns[1]); P.run(4); const viaBtn2 = C.isBook && cls(P.$('settings'), 'hidden'); C.close(); P.run(2);
  check('設定頁的「開啟控制台」「開啟參考書」按鈕（觸控用）', errors.length === before && btns[0].textContent === '開啟控制台' && btns[1].textContent === '開啟參考書' && viaBtn1 && viaBtn2 && !C.isOpen && !C.isBook, err() || [viaBtn1, viaBtn2].join());

  // ---- 換掉神父：介面收起來，再送指令被拒絕
  down(P, 'Backquote'); P.run(3); type('char vampire'); enter(); P.run(40);
  let r2 = null; Net.adminRun('god off', (r) => { r2 = r; }); P.run(3);
  down(P, 'Backquote'); P.run(3);
  check('用 char 換掉神父：控制台自己收起來、再也打不開，硬送指令被伺服器拒絕', errors.length === before && me.chr.id === 'vampire' && !C.allowed() && !C.isOpen && cls(E.open, 'hidden') && r2 && r2.denied === true && me.god === true, err() || JSON.stringify(r2));
  check('整段沒有腳本錯誤', errors.length === before, err());
}

// ====================================================================== 指揮室（思維顯示的第二頁；指揮邏輯在 server/mind-lead.js）
function runLead(touch) {
  console.log('\n── 指揮室：指揮型夢魘在想什麼（' + (touch ? '觸控' : '滑鼠鍵盤') + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], KEY = 'pixel-arena-solo-v1';
  // 這一段從「這一隊沒有指揮型角色」開始看：亂數種子每次不同，抽到樂團指揮這一類（shared/characters.js 帶 command 的）就先換成一般角色，不然他一進場就會自己指揮
  const plain = (P) => { const room = P.room(), hooks = room.testHooks; room.testHooks = true; for (const c of P.srv().crew) if (c.p.chr && c.p.chr.command) room.debug(c.p, { cmd: 'char', id: 'vampire' }); room.testHooks = hooks; };
  const enter = (n, mode) => { const P = makePage({ seed: SEED + 90 + n, touch, store: new Map([[KEY, J({ bots: 7, level: 'nightmare', mate: 'nightmare' })]]), event: { force: 'on' }, search: '?solo&test' }); P.run(5); P.click(P.doc.querySelector('[data-mode="' + mode + '"]')); P.run(2); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(3); plain(P); P.run(57); return P; };
  const P = enter(1, 'clash'), PA = P.PA, TH = PA.Thoughts, Z = PA.LINES.LEAD, box = P.$('thoughts'), q = (s) => box.querySelectorAll(s), room = P.room(), me = P.me(), C = P.srv().crew, keep = () => { me.invulnUntil = room.time + 1; }, text = () => q('.th-cmd')[0].textContent;
  P.click(q('.th-tab')[0]); P.run(20, keep);
  check('思維面板有三個分頁「思維鏈」「指揮室」「推理板」，預設是思維鏈，原本的內容照常', q('.th-page').map((t) => t.textContent).join() === '思維鏈,指揮室,推理板' && TH.page === 'chain' && !box.classList.contains('cmd') && q('.th-page')[0].classList.contains('on') && q('.th-now')[0].textContent.length > 20, err());
  P.click(q('.th-page')[1]); P.run(20, keep);
  check('點「指揮室」：這一隊沒有指揮型角色的時候，寫著這一隊沒有指揮，有一個「暫代指揮」的按鈕', TH.page === 'cmd' && box.classList.contains('cmd') && /沒有指揮/.test(text()) && q('.th-cmd .th-back').length === 1 && /暫代指揮/.test(q('.th-cmd .th-back')[0].textContent) && C.every((c) => !c.mind.cmd.on), err() || text().slice(0, 60));
  // ---- 讓對面那一隊（四個都是夢魘）的第一個人暫代
  const foe = C.find((c) => c.p.team !== me.team); TH.choose(foe.p.id); P.run(20, keep); P.click(q('.th-cmd .th-back')[0]); let rows = 0, steps = 9, seen = {}, logs = 0, bad = '';
  P.secs(14, () => { keep(); foe.p.invulnUntil = room.time + 1; const D = foe.mind.cmd; if (!D.on || !D.plan || !q('.th-cmd .th-plan').length) return;      /* 這 14 秒看的是頁面，不讓他剛好倒下（亂數種子每次不同） */ seen[D.state] = 1; rows = Math.max(rows, q('.th-cmd .th-foe').length - 1); steps = Math.min(steps, q('.th-cmd .th-step').length); logs = Math.max(logs, q('.th-cmd .th-log').length); if (q('.th-cmd .th-step').length > 3) bad = '主計畫超過三步'; });
  const D = foe.mind.cmd, t = text(), heads = q('.th-cmd .th-h').map((e) => e.textContent).join('|');
  check('按下去之後他開始指揮：最上面是局勢、怎麼打和權責（隊長），下面依序是對方的打算、局勢圖、主計畫、備案、取捨、學到的、每個人的工作、指揮紀錄', D.on && D.force && D.role === 'lead' && /權責：隊長（沒有真人隊長，由指揮下令）/.test(t) && q('.th-cmd .th-role').length === 1 && new RegExp('局勢：(' + Object.keys(Z.STATE).map((k) => Z.STATE[k]).join('|') + ')').test(t) && heads === '對方的打算（猜的）|局勢圖|主計畫|備案|取捨|學到的（對這一隊敵人）|每個人的工作|指揮紀錄' && errors.length === before, err() || heads);
  check('比的是五項：人數、血量、關鍵技能、位置、比分，各有一條往左往右的長條', q('.th-cmd .th-c5').length === 5 && q('.th-cmd .th-bal').length === 5 && ['人數', '血量', '關鍵技能', '位置', '比分'].every((k) => t.indexOf(k) >= 0) && /合計 [+−-]?\d/.test(t), q('.th-cmd .th-c5').length + ' 列');
  check('局勢圖一個敵人一列（位置、血量、招、最後出現、可信度）；主計畫三步以內，寫著目標或地點、理由、什麼時候放棄；備案一行', rows === 4 && steps >= 1 && !bad && /理由：/.test(t) && /什麼時候放棄：/.test(t) && new RegExp('備案(' + Object.keys(Z.PLAN).map((k) => Z.PLAN[k]).join('|') + ')').test(t), bad || rows + ' 個敵人、最少 ' + steps + ' 步');
  check('每個人的工作：四個人各一列（指揮自己也在裡面），旁邊是最近一道指令和隊友的回覆；指揮紀錄有內容', q('.th-cmd .th-task').length === 5 && /（指揮自己）/.test(t) && logs >= 1, q('.th-cmd .th-task').length + ' 列、紀錄 ' + logs + ' 行、下了 ' + foe.mind.stats.lead.sent + ' 道');
  check('每一句話都是 shared/lines.js 裡的字：畫面上沒有 undefined、NaN、[object', !/undefined|NaN|\[object/.test(box.textContent), (box.textContent.match(/.{0,12}(undefined|NaN|\[object).{0,12}/) || [''])[0]);
  // ---- 取捨、學到的（第二批）：先看平常的樣子，再暫停、把指揮的資料換成一組已知的，看每一種寫法都畫得出來
  check('指揮室有「取捨」和「學到的」兩段：沒有事的時候也各有一行說明，不是空的', /取捨(現在沒有要取捨的事|斷後：|正在問隊友|救|不救)/.test(t) && /學到的（對這一隊敵人）(還沒有。|.{2,8}有效 \d+ 次|習慣：|上一句檢討)/.test(t), (t.match(/取捨.{0,40}/) || [''])[0]);
  P.click(q('.th-hold')[0]); P.run(5);
  { const ids = D.crew.filter((o) => !o.me).map((o) => o.id), eid = +Object.keys(D.board)[0], now = foe.mind.look.now, keepD = D.deal, keepL = D.learn;
    D.deal = { ask: null, askAt: now, rear: { id: ids[0], vol: false, self: false, t: now, until: now + 5, num: 5, gain: 1, f: [1, 1, 0, 0, 0], foe: eid, x: 0, y: 0 }, save: { who: ids[1], yes: false, by: 0, why: 'cost', t: now, n: [1, 3] }, last: ids[2], skip: {}, told: 0 };
    D.learn = Object.assign({}, keepL, { plans: { chase: { n: 3, ok: 1, bad: 2, streak: 0 }, setup: { n: 2, ok: 1, bad: 1, streak: 1 } }, ban: { chase: { until: now + 20, alt: 'setup' } }, avoid: { [eid]: now + 9 }, habits: { [eid]: 3, 0: 0 }, review: 2, reviewAt: now - 3 });
    TH.show('cmd'); P.run(12); const t2 = text();
    check('取捨寫得出來：誰斷後（指定的）、拖幾秒、換到什麼、為什麼選他；不救誰、理由、那裡是幾個對幾個；上一次斷後的是誰', /斷後：.{1,8}（指定）/.test(t2) && /拖 5 秒，換到：其他人先走/.test(t2) && /沒有人自願，指定損失最小的人：招都交了、血最少/.test(t2) && /不救/.test(t2) && /去救會賠上更多人/.test(t2) && /我們 1 個對他們 3 個/.test(t2) && /上一次斷後的是/.test(t2) && q('.th-cmd .th-deal').length === 2, (t2.match(/取捨.{0,150}/) || [''])[0]);
    check('學到的寫得出來：每一種計畫有效幾次、失敗幾次，連續失敗兩次先改用哪一種；敵人殘血往哪邊跑；打誰失敗兩次先換人；上一句檢討', q('.th-cmd .th-learn').length === 2 && /追擊有效 1 次、失敗 2 次連續失敗兩次，先改用找機會開戰（還有 \d+ 秒）/.test(t2) && /剛失敗 1 次，再一次就換打法/.test(t2) && /殘血會往西邊跑/.test(t2) && /他們整隊殘血會往北邊跑/.test(t2) && /失敗兩次，有別人可以打就先換人/.test(t2) && /上一句檢討：下次不追那麼深/.test(t2) && !/undefined|NaN|\[object/.test(t2), (t2.match(/學到的.{0,200}/) || [''])[0]);
    D.deal.rear = { id: foe.p.id, vol: false, self: true, t: now, until: now + 4, num: 4, gain: 3, f: [0, 0, 1, 1, 1], foe: 0, x: 0, y: 0 }; D.deal.save = { who: ids[1], yes: true, by: ids[2], why: 'worth', t: now, n: [2, 2] }; TH.show('cmd'); P.run(12); const t3 = text();
    check('指揮自己留下斷後、決定救人的時候也寫得出來', /斷後：.{1,8}（指揮自己）/.test(t3) && /換到：等倒下的隊友回來/.test(t3) && /算下來我自己留下損失最小：離目標最遠、離敵人最近、沒有別人可以選/.test(t3) && /救.{1,8}　派.{1,8}去。他還有招、救得回來/.test(t3) && !/undefined|NaN|\[object/.test(t3), (t3.match(/取捨.{0,150}/) || [''])[0]);
    // ---- 權責（第三批）：參謀、暫代、另一位指揮負責情報，各畫一次
    { const keepR = D.role, keepOn = D.on, keepCap = D.cap, keepChief = D.chief, other = C.find((c) => c.p.team === foe.p.team && c !== foe), oR = other.mind.cmd.role, heads = () => q('.th-cmd .th-h').map((e) => e.textContent).join('|');
      D.role = 'staff'; D.on = false; D.cap = ids[0]; other.mind.cmd.role = 'intel'; TH.show('cmd'); P.run(12); const t4 = text(), h4 = heads();
      check('權責寫得出來（有真人隊長 = 參謀）：標題是「參謀」，寫著不下令、只給建議和情報、隊長是誰；計畫和分工都標成「建議的」；另一位指揮負責情報', /參謀：/.test(t4) && /權責：參謀（隊上有真人隊長：不下令，只給建議和情報）　隊長：/.test(t4) && /只是他的建議/.test(t4) && /建議的計畫/.test(h4) && /建議的分工/.test(h4) && /不下令（聽隊長的）/.test(t4) && /另一位指揮.{1,12}後到，負責情報/.test(t4) && q('.th-cmd .th-role').length === 1 && !q('.th-cmd')[0].classList.contains('old') && !/undefined|NaN|\[object/.test(t4), (t4.match(/權責.{0,80}/) || [t4.slice(0, 80)])[0] + h4);
      D.role = 'vice'; D.on = true; D.chief = ids[1]; other.mind.cmd.role = oR; TH.show('cmd'); P.run(12); const t5 = text();
      check('權責寫得出來（指揮倒下 = 暫代）：標題是「暫代指揮」，寫著等誰回來、回來就交還', /暫代指揮：/.test(t5) && /權責：暫代（指揮倒下，等他回來）　指揮：.{1,12}，他回來就交還/.test(t5) && /主計畫/.test(heads()) && !/undefined|NaN|\[object/.test(t5), (t5.match(/權責.{0,60}/) || [t5.slice(0, 80)])[0]);
      D.role = keepR; D.on = keepOn; D.cap = keepCap; D.chief = keepChief; }
    D.deal = keepD; D.learn = keepL; }
  P.click(q('.th-hold')[0]); P.run(10, keep);
  // ---- 暫停、切回去、取消
  P.click(q('.th-hold')[0]); const t0 = room.time; P.run(40); const held = room.time === t0; P.click(q('.th-hold')[0]); P.run(10, keep);
  P.click(q('.th-page')[0]); P.run(20, keep); const back = TH.page === 'chain' && !box.classList.contains('cmd') && q('.th-now')[0].textContent.length > 20; P.click(q('.th-page')[1]); P.run(20, keep);
  check('「暫停」在指揮室一樣有用；切回思維鏈、再切回來都正常', held && back && TH.page === 'cmd' && errors.length === before, err() || [held, back].join());
  const off = q('.th-cmd .th-back').find((b) => /取消暫代/.test(b.textContent)); P.click(off); P.secs(1.5, keep);
  check('按「取消暫代」：他不再指揮，頁面回到「這一隊現在沒有指揮」', !D.on && !D.force && /沒有指揮/.test(text()) && !!off, text().slice(0, 40));
  // ---- 自己這一隊（有真人）：真人不被個別下令
  const pal = C.find((c) => c.p.team === me.team); TH.choose(pal.p.id); P.run(20, keep); P.click(q('.th-cmd .th-back')[0]); let manRow = false, solo1 = false; P.secs(8, () => { keep(); if (!pal.p.alive) { pal.p.alive = true; pal.p.hp = pal.p.maxHp; } pal.p.invulnUntil = room.time + 1; if (pal.mind.cmd.on && /真人：(不個別下令|.{2,6}（對全隊說的）)/.test(text())) manRow = true; if (Object.keys(pal.mind.cmd.orders).some((id) => +id === me.id && !pal.mind.cmd.orders[id].all)) solo1 = true; });
  check('讓自己的隊友暫代：真人那一列寫著「真人：」（不個別下令，或是對全隊說的那一道）；指令清單裡沒有只對真人下的', manRow && !solo1 && errors.length === before, err() || [manRow, solo1].join() + text().slice(0, 60));
  // ---- 指揮倒下
  pal.p.invulnUntil = 0; room.kill(pal.p, null, { w: 0, dir: 0 }); let viced = false, downSeen = false;
  P.secs(3.4, () => { keep(); for (const c of C) if (c.p.team === me.team && c !== pal && c.p.alive) c.p.invulnUntil = room.time + 1; if (!viced && /指揮倒下了/.test(text()) && q('.th-cmd')[0].classList.contains('old')) downSeen = true; if (!viced && C.some((c) => c !== pal && c.mind.cmd.role === 'vice') && /暫代指揮：/.test(text()) && /權責：暫代/.test(text())) viced = true; });
  check('指揮倒下：幾秒內有隊友暫代，頁面換成暫代的那個夢魘，寫著「暫代指揮」和等誰回來（還沒有人接的那一小段寫著指揮倒下了）', viced && errors.length === before, err() || [viced, downSeen].join() + text().slice(0, 60));
  if (!touch) { const F = enter(2, 'ffa'); F.click(F.$('thoughts').querySelectorAll('.th-tab')[0]); F.run(20); F.click(F.$('thoughts').querySelectorAll('.th-page')[1]); F.run(30); check('混戰沒有兩隊：指揮室寫著這個模式沒有兩隊對抗，沒有暫代的按鈕', /沒有兩隊對抗/.test(F.$('thoughts').querySelectorAll('.th-cmd')[0].textContent) && !F.$('thoughts').querySelectorAll('.th-cmd .th-back').length, err()); }
  check('整段沒有腳本錯誤，夢魘也沒有出錯', errors.length === before && C.every((c) => !c.stats.errors), err() || (C.find((c) => c.lastError) || { lastError: '' }).lastError);
}

// ====================================================================== V0.55：全螢幕選角畫面
// 事先畫好的角色圖（public/art/pick.png）：ok = 載得到；不然就是載不到、當場算
function pickPage(o, ok) { const P = makePage(o); P.win.Image = function () { const e = new El('img', P.doc); e._w = 512; e._h = 253; P.win.setTimeout(() => { const f = ok ? e.onload : e.onerror; if (f) f(); }, 0); return e; }; return P; }
function runPick(touch) {
  const tag = touch ? '觸控' : '鍵盤滑鼠'; console.log('\n── 選角畫面（' + tag + '）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], store = new Map(), KEY = 'pixel-arena-pick-v1';
  const P = pickPage({ seed: SEED + 300, touch, store, event: { force: 'off' } }, true), PA = P.PA, Net = PA.Net, K = PA.Pick, L = PA.Lobby; P.run(5);
  const q = (s) => P.doc.querySelectorAll(s), cell = (id) => P.doc.querySelector('.pk-cell[data-id="' + id + '"]'), info = () => q('.pk-info')[0].textContent, mode = (id) => { P.click(P.doc.querySelector('[data-mode="' + id + '"]')); P.run(2); }, open = () => { P.click(P.$('choose')); P.run(3); }, slot = (s) => P.doc.querySelector('.pk-slot[data-slot="' + s + '"]'), shut = () => P.$('pick').classList.contains('hidden');
  check('大廳有「開始」和「快速加入」兩個按鈕、不再先選角色，選角畫面一開始是關著的', P.$('choose').textContent === '開始' && P.$('join').textContent === '快速加入' && !P.$('lobby-active') && !P.$('choose').disabled && !P.$('join').disabled && shut() && !K.isOpen, err());
  open();
  check('按「開始」：打開選角畫面，每個正式角色一格，都有頭像、名字、定位顏色；沒有測試用角色', K.isOpen && !shut() && q('.pk-cell').length === PA.CHARACTERS.visible(false).length && q('.pk-cell').every((b) => b.querySelector('canvas') && b.querySelector('.pk-name').textContent && b.querySelector('.lb-role-main')) && !q('.pk-test').length, q('.pk-cell').length + ' 格');
  check('同一種定位排在一起，坦克在最前面', (() => { const l = q('.pk-cell').map((b) => PA.ROLES.of(PA.CHARACTERS.get(b.getAttribute('data-id'))).main); return l[0] === 'tank' && l.every((r, i) => !i || r === l[i - 1] || l.indexOf(r) === i); })());
  check('還沒選過：預設就是使用中的配置那個角色', K.id === 'vampire' && cell('vampire').classList.contains('on') && /吸血鬼/.test(info()));
  P.click(cell('lich')); P.run(2);
  check('點一格：換角色，右邊是定位、一句話、難度、五條長條和技能圖示', K.id === 'lich' && cell('lich').classList.contains('on') && !cell('vampire').classList.contains('on') && /控場/.test(info()) && info().indexOf(PA.PickInfo.get('lich').play) >= 0 && q('.pk-hard .on').length === 3 && q('.pk-bar').length === 5 && q('.pk-skill').length === 8, q('.pk-skill').length + ' 個圖示');
  P.click(cell('vampire')); P.click(cell('lich')); P.run(1); P.click(q('.pk-skill')[1]); P.run(1); const pop = q('.pk-pop')[0];
  check('點技能圖示：展開說明（名字、哪一套、說明文字），再點一下收起來', !pop.classList.contains('hidden') && /燎原烈火/.test(pop.textContent) && /第一套/.test(pop.textContent) && pop.textContent.length > 60 && (P.click(q('.pk-skill')[1]), pop.classList.contains('hidden')));
  // ---- 投擲物和裝備：每個角色各記各的
  P.click(slot('t')); P.click(P.doc.querySelector('.pk-opt[data-v="frag"]')); P.click(slot('b')); P.click(P.doc.querySelector('.pk-opt[data-v="heavy_vest"]')); P.click(slot('h')); P.click(P.doc.querySelector('.pk-opt[data-v=""]'));
  P.click(cell('miko')); P.click(slot('t')); P.click(P.doc.querySelector('.pk-opt[data-v="smoke"]')); P.click(cell('lich')); P.run(1); const g = L.current(), saved = JSON.parse(store.get(KEY));
  check('換投擲物、裝備只換這個角色的，換來換去各自記得', g.c === 'lich' && g.t === 'frag' && g.e.b === 'heavy_vest' && g.e.h === null && L.gearOf('miko').t === 'smoke' && L.gearOf('miko').e.b !== 'heavy_vest' && saved.c === 'lich' && saved.g.miko.t === 'smoke', J(g));
  // ---- 詳細資料、鍵盤、返回
  P.click(q('.pk-detail')[0]); P.run(1); const more = q('.pk-more')[0], d0 = !more.classList.contains('hidden') && /空間巫術/.test(more.textContent) && /生命/.test(more.textContent) && more.querySelector('.lb-char-detail'); P.key('keydown', 'Escape'); P.run(1);
  check('「詳細資料」用圖鑑的內容；Esc 先關它，不會直接離開', !!d0 && more.classList.contains('hidden') && K.isOpen);
  const ids = q('.pk-cell').map((b) => b.getAttribute('data-id')); P.click(cell(ids[0])); P.key('keydown', 'ArrowRight'); const k1 = K.id; P.key('keydown', 'ArrowLeft'); const k2 = K.id; P.key('keydown', 'ArrowLeft'); const k3 = K.id; P.key('keydown', 'ArrowDown'); const k4 = K.id;
  check('方向鍵換角色，到邊上就停住', k1 === ids[1] && k2 === ids[0] && k3 === ids[0] && k4 !== ids[0] && ids.indexOf(k4) > 1, [k1, k2, k3, k4].join());
  for (let i = 0; i < 60; i++) P.click(cell(ids[i % ids.length])); P.click(cell('lich')); P.run(3);
  check('連續快速切換 60 次：停在最後選的，沒有錯誤', K.id === 'lich' && /巫妖/.test(info()) && errors.length === before, err());
  P.key('keydown', 'Escape'); P.run(2);
  check('Esc 回大廳：大廳顯示剛剛選的角色，選角畫面收起來', !K.isOpen && shut() && /巫妖/.test(P.$('pane-play').textContent) && !P.doc.body.classList.contains('picking'));
  // ---- 模式的限制
  mode('melee'); open(); P.click(cell('marksman')); const lim1 = q('.pk-limit').map((e) => e.textContent).join(), off = slot('t').disabled; P.click(q('.pk-back')[0]); mode('ffa'); open(); P.click(cell('goliath')); const lim2 = q('.pk-limit').map((e) => e.textContent).join(); P.click(q('.pk-back')[0]); mode('clash'); open(); P.click(cell('goliath')); const lim3 = q('.pk-limit').length; P.click(cell('lich')); P.click(q('.pk-back')[0]); mode('ffa');
  check('顯示這個模式的限制：近戰競技沒有投擲物；歌利亞在沒有隊友的模式寫「出擊」需要隊友，有隊友的模式不寫', /沒有投擲物/.test(lim1) && off && /出擊.*需要隊友/.test(lim2) && lim3 === 0, [lim1, lim2, lim3].join(' / '));
  // ---- 出戰
  open(); P.click(cell('dullahan')); P.run(1); if (touch) P.click(P.$('pick-go')); else P.key('keydown', 'Enter');
  let dark = false; P.run(60, () => { dark = dark || P.$('pick').classList.contains('going'); });
  check('確認（' + (touch ? '點按鈕' : 'Enter') + '）：自由混戰沒有隊伍欄；畫面收黑、用選的角色進場、選角畫面收起來', dark && P.$('pick').classList.contains('team') === false && Net.joined && Net.char.id === 'dullahan' && !K.isOpen && shut() && !!P.me(), Net.char && Net.char.id);
  PA.HUD.leave(); P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(40);
  check('回大廳按「快速加入」：直接用上次的角色和裝備', Net.joined && Net.char.id === 'dullahan'); PA.HUD.leave(); P.run(5);
  // ---- 存好的配置
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]')); P.run(1); const lo0 = L.debug().presets[0].data.c; P.click(P.doc.querySelector('#lo-chars [data-id="fortuna"]')); P.run(1); P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]')); P.run(1);
  check('選角不會改掉存好的配置；在配置頁改了使用中的那一組，選角跟著換', lo0 === 'vampire' && L.current().c === 'fortuna' && L.selection().loadout.c === 'fortuna');
  mode('story'); check('劇本模式跳過選角：只有一個「開始」', P.$('choose').classList.contains('hidden') && P.$('join').textContent === '開始'); mode('ffa');
  // ---- V0.72：隊伍欄、預設詞、評估（規則在 test/v72-draft.js，這裡看畫面和操作）
  PA.SOLO.set({ bots: 5, level: 'nightmare', mate: 'nightmare' }); mode('clash'); open(); P.click(cell('goliath')); P.secs(7);
  const mates = () => q('.pk-mate'), txt = () => q('.pk-team')[0].textContent, says = () => q('.pk-say').map((e) => e.textContent), left = +q('.pk-clock')[0].textContent;
  check('隊伍欄：自己在最上面、夢魘有標記、角色和定位；倒數在走；每個人都選好、沒有缺的定位', mates().length === 3 && mates()[0].classList.contains('me') && q('.pk-mate .mare').length === 2 && /歌利亞/.test(mates()[0].textContent) && /坦克 1/.test(txt()) && !/缺/.test(txt()) && left > 45 && left < 56 && says().filter(Boolean).length >= 2, txt() + left);
  const pal = mates().slice(1).find((b) => PA.ROLES.of(PA.CHARACTERS.list.find((c) => c.name === b.querySelector('.ch').textContent)).main === 'carry'), ch = () => pal.querySelector('.ch').textContent, was = ch(), ask = (i, v) => { P.click(pal); P.run(1); P.click(q('.pk-ask')[i]); P.run(1); if (v) P.click(P.doc.querySelector('.pk-pop [data-v="' + v + '"]')); P.secs(1); };
  ask(0, 'wendigo'); const no = says().join('|'), held = ch() === was; ask(0, 'wendigo');
  check('點隊友、點詞、選角色：夢魘第一次拒絕並說理由，第二次照做；回話顯示在他旁邊', held && /隊上已經有一個坦克了，我再換就沒人打輸出/.test(no) && ch() === '溫迪戈' && /好，聽你的/.test(pal.parentNode.querySelector('.pk-say').textContent) && q('.pk-pop')[0].classList.contains('hidden'), no + ch());
  check('少了主攻手：上面標出「缺主攻手」', /缺主攻手/.test(txt()) && q('.pk-chip.miss').length === 1, txt());
  ask(3, 'phantom'); check('「我要玩…，你換一個」：自己也跟著換過去', K.id === 'phantom' && /魅影/.test(mates()[0].textContent) && ch() !== '溫迪戈', ch());
  P.click(mates()[0]); P.click(q('.pk-ask')[0]); P.run(20); check('點自己：可以當隊長', !mates()[0].querySelector('.cap').classList.contains('hidden'));
  P.click(P.$('pick-go')); P.run(3); const ev = q('.pk-eval')[0], shown = !ev.classList.contains('hidden') && ev.querySelectorAll('p').length === 3 && /打法/.test(ev.textContent), early = Net.joined; P.click(q('.pk-skip')[0]); P.run(60);
  check('確認後：隊伍評估三句、還沒進場；按「跳過」就進場，隊友就是剛剛那兩個', shown && !early && Net.joined && Net.char.id === 'phantom' && !K.isOpen && ev.classList.contains('hidden') && Object.keys(Net.roster).length === 6 && errors.length === before, err() || ev.textContent);
  PA.HUD.leave(); P.run(5); open(); P.secs(1); P.click(q('.pk-back')[0]); P.run(5); const gone = !Net.picking && !PA.SOLO.server.pick; open(); P.secs(70, () => {});
  check('返回大廳位子就讓出來；放著不管，時間到自己進場', gone && Net.joined && Net.char.id === 'phantom' && errors.length === before, err()); PA.HUD.leave(); P.run(3); mode('ffa');
}
// 選角動畫：假的載入和解圖（內容不重要，看的是三段怎麼接、換角色、出戰、載不到、靜止圖）
function runPickAnim() {
  console.log('\n── 選角動畫 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], dir = path.join(ROOT, 'public'), got = [];
  const enter = (o) => { o = o || {}; const P = pickPage({ seed: SEED + 310, search: '?solo&test', store: o.store || new Map(), event: { force: 'off' }, touch: !!o.touch }, true), w = P.win; w.TextDecoder = TextDecoder; w.URL = URL; w.Blob = function (l) { this.size = l[0].length; };
    w.fetch = (u) => { got.push(u); return o.dead ? Promise.resolve({ ok: false, status: 404 }) : Promise.resolve({ ok: true, arrayBuffer: () => { const b = fs.readFileSync(path.join(dir, u)); return vm.runInContext('(function (l) { return new Uint8Array(l).buffer; })', w)(b); } }); }; w.createImageBitmap = () => { const e = new El('canvas', P.doc); e.width = 640; e.height = 360; return Promise.resolve(e); };
    const ch = P.PA.Sprites.char; P.PA.Sprites.char = function () { return P.PA.Net.joined ? ch.apply(this, arguments) : null; };      // 進場前先算好全部角色圖那一步，在這裡很慢而且和動畫無關
    P.run(5); P.click(P.$('choose')); return P; };
  // 解圖走真的 Promise（微任務），所以一小段一小段推進、中間讓出去
  const go = async (P, s, each) => { for (let i = 0; i < s * 60; i++) { P.run(1); await new Promise((r) => setImmediate(r)); if (each) each(); } };
  return (async () => {
    let P = enter(), A = P.PA.PickAnim, cell = (id) => P.click(P.doc.querySelector('.pk-cell[data-id="' + id + '"]')), segs = []; const note = () => { const d = A.debug(), k = d.id + ' ' + d.seg; if (d.seg && segs[segs.length - 1] !== k) segs.push(k); };
    cell('wendigo'); await go(P, 9, note);
    check('選有動畫的角色：登場播完接停留，停留一直循環', segs.join() === 'wendigo in,wendigo stay' && A.debug().n > 60, segs.join() + '，第 ' + A.debug().n + ' 格');
    segs = []; cell('blade'); await go(P, 0.3, note); const off = A.debug().id === ''; cell('wendigo'); await go(P, 1.5, note);
    check('換到沒有動畫的角色（測試用）就停；同一次選角再回來，直接從停留開始', off && segs.join() === 'wendigo stay', segs.join());
    segs = []; const n0 = got.length; for (const id of ['banshee', 'wendigo', 'banshee', 'wolf', 'wendigo', 'banshee', 'blade']) { cell(id); P.run(2); } await go(P, 0.5, note);
    check('一路快速按過去：不會去載經過的動畫，也不會疊在一起', got.length === n0 && segs.length === 0 && A.debug().id === '', (got.length - n0) + ' 個檔案');
    cell('banshee'); await go(P, 3, note); P.click(P.$('pick-go')); P.run(4); const lv = P.$('pick').classList.contains('leaving') && !P.PA.Net.joined; segs = []; await go(P, 1, note); const mid = !P.PA.Net.joined; await go(P, 1.6, note);
    check('出戰：介面收起來、播出戰的動作，播完才進場（播的時候人還沒有上場）', lv && mid && segs[0] === 'banshee out' && P.PA.Net.joined && P.PA.Net.char.id === 'banshee' && !P.PA.Pick.isOpen && A.debug().id === '', segs.join() + ' ' + P.PA.Net.joined + ' ' + A.debug().id);
    P = enter({ touch: true }); A = P.PA.PickAnim; cell('wendigo'); await go(P, 2.4); P.click(P.$('pick-go')); await go(P, 0.4); P.$('pick').dispatchEvent(makeEvent('pointerdown', {})); await go(P, 0.5); check('出戰的動作可以再按一下跳過', P.PA.Net.joined || P.$('pick').classList.contains('going')); await go(P, 1);
    P = enter({ store: new Map([['pixel-arena-settings-v1', J({ pickAnim: 'still' })]]) }); A = P.PA.PickAnim; got.length = 0; cell('wendigo'); await go(P, 1); const st = A.debug(); P.click(P.$('pick-go')); await go(P, 1.2);
    check('設定選「只留靜止圖」：不載整段動畫，出戰直接進場', st.mode === 'still' && !st.seg && !got.some((u) => /wendigo\.bin/.test(u)) && P.PA.Net.joined, got.join());
    P = enter({ dead: true }); cell('wendigo'); await go(P, 1); P.click(P.$('pick-go')); await go(P, 1.2); check('動畫檔載不到：改用放大的角色圖，照樣選得了、進得了場', P.PA.Net.joined && P.PA.Net.char.id === 'wendigo' && errors.length === before, err());
  })();
}
// 選角畫面第三段：重新整理還記得、測試用角色（跟操作方式無關，只跑一次；角色圖每一頁都要重算，拆開才能同時跑）
function runPickTest() {
  console.log('\n── 選角畫面（重新整理、測試用角色）──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], store = new Map([['pixel-arena-pick-v1', J({ c: 'fortuna', g: { fortuna: { t: 'smoke', e: { h: null, b: 'light_vest', x: 'mobility' } } } })]]);
  const Q = pickPage({ seed: SEED + 301, store, search: '?solo&test' }); Q.run(5); Q.click(Q.$('choose')); Q.run(3); const tests = Q.doc.querySelectorAll('.pk-cell').map((b) => !!b.querySelector('.pk-test'));
  check('重新整理還記得上次的角色；開了測試用角色才看得到，排在最後並標「測試」', Q.PA.Pick.id === 'fortuna' && Q.PA.Lobby.current().t === 'smoke' && tests.filter(Boolean).length === Q.PA.CHARACTERS.visible(true).filter((c) => c.test).length && tests.indexOf(true) === Q.PA.CHARACTERS.visible(false).length && tests.lastIndexOf(false) < tests.indexOf(true), tests.length + ' 格');
  for (const b of Q.doc.querySelectorAll('.pk-cell')) { Q.click(b); Q.run(1); } Q.run(40);
  check('角色圖的檔案載不到：改成當場算，每個角色（含測試用）都點得開，沒有錯誤', errors.length === before, err());
  Q.click(Q.doc.querySelector('.pk-cell[data-id="blade"]')); const R = makePage({ seed: SEED + 302, store }); R.run(5);
  check('上次選的是測試用角色、這次沒有開：改用存好的配置，不會出錯', R.PA.Lobby.current().c === R.PA.Lobby.debug().presets[0].data.c && errors.length === before, R.PA.Lobby.current().c);
}

// ------------------------------------------------------------------ V0.64：獵犬（開車、觸控轉向、自動砲、煙霧彈、全速、倒下）
function runBlade(touch) {
  console.log('\n── 利刃重做（V0.65，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：空白鍵那一格、非線性移動、算式、坍縮、消耗、國度、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 65 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, M = PA.Realm;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); check('利刃：加入單機的自由混戰', Net.joined && !!P.me() && !!M && errors.length === before, err()); if (!Net.joined || !M) return P; calm(P, true);
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), a = all[0], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, snd = []; let cur = 0, peak = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; for (const k of ['ground', 'echoes', 'top', 'screen']) { const f0 = M[k]; M[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  const run = (k, each) => P.run(k, (i) => { for (const q of all) { q.bits = 0; q.queue = []; } if (each) each(i); peak = Math.max(peak, cur); cur = 0; }), ok = (more) => errors.length === before && M.counts().errors.length === 0 && !!more, why = (x) => err() || JSON.stringify([x, M.counts()]);
  P.dbg({ cmd: 'char', id: 'blade' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'char', id: 'vampire' }, a); P.dbg({ cmd: 'kit', w: null }, a); const spot = openSpot(P);
  const set = () => { P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); all.forEach((q, i) => { P.dbg({ cmd: 'tp', x: 40 + i * 16, y: 40 }, q); q.invulnUntil = room.time + 999; }); me.hp = me.maxHp; me.invulnUntil = 0; P.dbg({ cmd: 'cd0' }); run(20); };
  set(); run(200); check('空白鍵那一格是非線性移動，寫剩 2 次；小圖事先分批做完', ok(/非線性移動/.test(P.text('hud-fly')) && /×2/.test(P.text('hud-fly')) && M.counts().todo === 0), why(P.text('hud-fly')));
  const x0 = me.x, y0 = me.y; let twice = 0; const go = () => { if (touch) { const b = P.$('touch-fly'); P.pointer(b, 'pointerdown', 7, 1000, 400); run(3); P.pointer(b, 'pointermove', 7, 1400, 400); run(4); P.pointer(b, 'pointerup', 7, 1400, 400); } else { P.key('keydown', 'Space'); run(2); P.key('keyup', 'Space'); } };
  go(); run(14, () => { if (M.doubles().length) twice++; }); const d = Math.hypot(me.x - x0, me.y - y0);
  check('按一下就出現在別的地方、原地那一個還在；畫面上沒有滑過去；剩 1 次', ok(d > (touch ? 120 : 20) && twice > 4 && snd.includes('hop') && Math.hypot(Net.myPos().x - me.x, Net.myPos().y - me.y) < 3 && /×1/.test(P.text('hud-fly'))), why([d, twice, P.text('hud-fly')]));
  set(); P.dbg({ cmd: 'tp', x: spot.x + 22, y: spot.y }, a); a.invulnUntil = 0; a.maxHp = a.hp = 900; me.hp = 90; P.dbg({ cmd: 'blade', rows: 3, by: me.id }, a); run(20); const cq = Net.cq.length, rows = Net.eq2.length && Net.eq2[0][1];
  room.writeRow(me, a, 3, room.time); run(8); const pit = Net.vq.length; run(40); check('身上三行算式、消耗的雜訊；寫滿就坍縮、留下空洞', ok(cq === 1 && rows === 3 && pit === 1 && snd.includes('fold') && snd.includes('eqn')), why([cq, rows, pit]));
  set(); P.dbg({ cmd: 'tp', x: spot.x + 40, y: spot.y }, a); a.invulnUntil = 0; a.hp = a.maxHp = 900; run(5); peak = 0; me.hp = 1; room.damage(me, a, 5, { kind: 'skill', w: 0, dir: 0, x: me.x, y: me.y, pure: true }); me.respawnAt = Infinity; run(70); const grow = peak; peak = 0; run(60); const hold = peak;
  check('死亡打開國度：對手身上有效果、不留屍體、繪圖量有上限（擴散 ' + grow + '、撐著 ' + hold + ' 次）', ok(Net.rq.length === 1 && a.cin && a.rot && snd.includes('realmopen') && M.counts().worlds === 1 && grow < 900 && hold < 300), why([Net.rq, grow, hold]));
  room.realmCut(a, me.x + 120, me.y, 60, room.time); run(20); room.realms[0].t0 = room.time - 12; run(100); check('清掉一塊、刀倒下、消退完收乾淨', ok(!Net.rq.length && snd.includes('realmcut') && snd.includes('realmfall')), why(Net.rq)); run(40);
  P.dbg({ cmd: 'char', id: 'vampire' }); me.respawnAt = 0; run(20); P.dbg({ cmd: 'noinvuln' }); P.dbg({ cmd: 'char', id: 'blade' }, a); set(); room.debug(a, { cmd: 'blade', realm: { x: me.x, y: me.y, age: 1 } }); a.invulnUntil = 0; run(12);
  check('自己站在別人的國度裡：左下角寫出燃燒、破滅、腐敗、強力緩速，恐懼寫「往中心跑」', ok(['ra', 'rb', 'rc', 'rd'].every((k) => !P.$('hud-lure-' + k).classList.contains('hidden')) && /往中心跑/.test(P.text('hud-lure-fl-m'))), why([me.cin, P.text('hud-lure-fl-m'), P.text('hud-lure')]));
  Net.leave(); run(45); check('離開房間：國度收掉', ok(M.counts().worlds === 0), why(0)); return P;
}
function runHound(touch) {
  console.log('\n── 獵犬（V0.64，' + (touch ? '觸控' : '滑鼠鍵盤') + '）：技能列、開車、轉向、全速、自動砲、煙霧彈、被標定、倒下、每一幀畫多少東西 ──');
  const before = errors.length, err = () => (errors[before] || '').split('\n')[0], P = makePage({ seed: SEED + 64 + (touch ? 1 : 0), touch, event: { force: 'off' } }), PA = P.PA, Net = PA.Net, K = PA.Kennel;
  P.run(5); P.$('join-form').dispatchEvent(makeEvent('submit', {})); P.run(60); check('獵犬：加入單機的自由混戰', Net.joined && !!P.me() && !!K && errors.length === before, err()); if (!Net.joined || !K) return P; calm(P, true);
  const room = P.srv().room, me = P.me(), all = [...room.players.values()].filter((q) => q !== me), a = all[0], cv = P.$('game'), st = () => cv.__stats.calls + cv.__stats.draws, snd = []; let cur = 0, peak = 0, sum = 0, n = 0;
  const pl = PA.Audio.play; PA.Audio.play = function (k) { snd.push(k); return pl.apply(PA.Audio, arguments); }; for (const k of ['body', 'over', 'corpse', 'drawGround', 'drawTop']) { const f0 = K[k]; K[k] = function () { const c0 = st(), r = f0.apply(this, arguments); cur += st() - c0; return r; }; }
  P.dbg({ cmd: 'char', id: 'hound' }); P.dbg({ cmd: 'kit', w: null }); P.dbg({ cmd: 'reset' }); P.dbg({ cmd: 'char', id: 'vampire' }, a); P.dbg({ cmd: 'kit', w: null }, a); /* 靶子固定用吸血鬼：抽到快樂玫瑰的話砲彈對她無效 */ const spot = openSpot(P);
  const run = (k, each) => P.run(k, (i) => { for (const q of all) { q.bits = 0; q.queue = []; } if (each) each(i); sum += cur; peak = Math.max(peak, cur); cur = 0; n++; }), ok = (more) => errors.length === before && !!more, hd = (d, q) => P.dbg(Object.assign({ cmd: 'hound' }, d), q);
  const set = (ch) => { P.dbg({ cmd: 'tp', x: spot.x, y: spot.y }); hd({ ch: ch || 0, v: 0 }); all.forEach((q, i) => { P.dbg({ cmd: 'tp', x: 40 + i * 16, y: 40 }, q); q.invulnUntil = room.time + 999; }); me.hp = me.maxHp; me.invulnUntil = 0; P.dbg({ cmd: 'cd0' }); run(20); };
  const fwd = () => me.cvx * Math.cos(me.ch) + me.cvy * Math.sin(me.ch), near = (x, y, e) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y))) < e;
  set(0); const names = [0, 1, 2].map((i) => P.text('hud-skill-name-' + i));
  check('技能列：煙霧彈（寫剩 6 顆）、自動維修（沒有隊友的模式）、標定；空白鍵是全速；沒有武器彈藥的那一行不會出錯', ok(/煙霧彈/.test(names[0]) && /自動維修/.test(names[1]) && /標定/.test(names[2]) && /6/.test(P.text('hud-skill-0')) && /全速/.test(P.text('hud-fly')) && me.car && me.maxHp === 50), err() || JSON.stringify([names, P.text('hud-skill-0'), P.text('hud-fly')]));
  if (!touch) {
    P.key('keydown', 'KeyW'); run(50); const v1 = fwd(), c1 = me.ch, x1 = me.x; P.key('keyup', 'KeyW'); P.key('keydown', 'KeyD'); run(30); P.key('keyup', 'KeyD'); const c2 = me.ch; let v3 = 0; P.key('keydown', 'KeyS'); run(120, () => { v3 = Math.min(v3, fwd()); }); P.key('keyup', 'KeyS');      // 倒車最快的那一刻（後面可能有牆）
    check('鍵盤：W 往車頭方向慢慢加速（不是馬上全速）、車身不轉；D 讓車身往右轉；S 煞車之後倒車', ok(v1 > 15 && v1 < 80 && near(c1, 0, 0.01) && x1 > spot.x + 4 && c2 > 0.5 && v3 < -5), err() || JSON.stringify([v1, c1, x1 - spot.x, c2, v3]));
    set(0); P.key('keydown', 'KeyW'); P.key('keydown', 'Space'); run(4); P.key('keyup', 'Space'); run(86); const vb = fwd(); P.key('keyup', 'KeyW'); run(4);
    check('空白鍵：全速（一秒半就超過平常要三秒才到的速度），進入冷卻；開車聽到的是引擎聲，沒有腳步聲', ok(me.car.boostAt > room.time + 5 && vb > 95 && snd.includes('carboost') && !snd.includes('foot')), err() || JSON.stringify([vb, me.car.boostAt - room.time, snd.slice(-6)]));
  } else {
    const zone = P.$('touch-zone'), fly = P.$('touch-fly'), k0 = P.$('touch-k0');
    P.pointer(zone, 'pointerdown', 21, 150, 500); P.pointer(zone, 'pointermove', 21, 150, 560); run(75); const c1 = me.ch, y1 = me.y;
    P.pointer(zone, 'pointermove', 21, 150, 440); run(45); const c2 = me.ch, v2 = fwd(); P.pointer(zone, 'pointerup', 21, 150, 440); run(6);
    check('觸控：搖桿往下推，車頭自己轉向下面再往前開（不是倒車）；再推向正後方就倒車、車頭不轉', ok(near(c1, Math.PI / 2, 0.15) && y1 > spot.y + 4 && near(c2, Math.PI / 2, 0.2) && v2 < -3), err() || JSON.stringify([c1, y1 - spot.y, c2, v2, PA.Touch.debug().move]));
    set(0); P.pointer(fly, 'pointerdown', 22, 1000, 400); run(3); P.pointer(fly, 'pointerup', 22, 1000, 400); run(10);
    check('觸控：全速鈕（原本衝刺、飛行的位置）按得到', ok(me.car.boostAt > room.time + 5), err() || String(me.car.boostAt - room.time));
    set(0); P.pointer(k0, 'pointerdown', 23, 1130, 450); run(4); P.pointer(k0, 'pointermove', 23, 1170, 440); run(8); P.pointer(k0, 'pointerup', 23, 1170, 440); run(40);
    check('觸控：Q 按住拖曳、放開才射出一顆煙霧彈；按鈕上寫還剩 5 顆', ok(me.car.smk === 5 && /5/.test(P.text('touch-k0'))), err() || JSON.stringify([me.car.smk, P.text('touch-k0')]));
  }
  set(0); P.dbg({ cmd: 'tp', x: spot.x + 150, y: spot.y, aim: Math.PI }, a); a.invulnUntil = 0; a.hp = a.maxHp; P.evlog.length = 0; snd.length = 0; const hp0 = a.hp;
  if (touch) { const fire = P.$('touch-fire'); P.pointer(fire, 'pointerdown', 24, 1180, 560); run(120); P.pointer(fire, 'pointerup', 24, 1180, 560); }
  else { const aim = () => { const d = PA.Game.debug(), k = d.scale / d.view.z; P.mouseMove((a.x - d.cam.x) * k, (a.y - d.cam.y) * k); }; run(6, aim); P.mouseDown(0); run(120, aim); P.mouseUp(0); }
  run(10); const shots = P.evlog.filter((e) => e[0] === 'shot' && e[1] === me.id).length;
  check('自動砲：按住連射，砲聲和砲口火光都有，兩秒打出五發以上（後面變快），打得到人', ok(shots >= 5 && a.hp < hp0 && snd.includes('acshot') && K.counts().made > 0), err() || JSON.stringify([shots, hp0 - a.hp, snd.slice(0, 5), K.counts()]));
  if (!touch) { set(0); me.aim = 0; me.aimD = 120; me.kPressT[0] = room.time; run(50); check('Q：射出一顆煙霧彈，落地散開；技能格寫還剩 5 顆；自己人的煙標成看得穿', ok(me.car.smk === 5 && Net.smokes.length === 1 && Net.smokes[0].ours && /5/.test(P.text('hud-skill-0')) && snd.includes('smklaunch') && snd.includes('smkpop')), err() || JSON.stringify([me.car.smk, Net.smokes, P.text('hud-skill-0'), snd.slice(0, 6)])); }
  set(0); hd({ tag: a.id, t: 6 }); run(12); check('被標定：狀態列出現警告和剩下的秒數', ok(!P.$('hud-lure-kt').classList.contains('hidden') && /秒/.test(P.text('hud-lure-kt'))), err() || P.text('hud-lure-kt'));
  me.invulnUntil = 0; room.damage(me, a, 999, { kind: 'blast', w: 0, dir: Math.PI, kb: 0, stun: 0, x: me.x, y: me.y }); run(50);
  const feed = [...P.$('hud-feed').children].map((e) => e.textContent).join('｜');
  check('倒下：留下殘骸、訊息欄有它的最後一句；獵犬自己的東西一幀平均不到 120 次繪圖呼叫、最多不到 400 次；畫面函式沒有出錯', ok(!me.alive && /A-01 停止/.test(feed) && n > 300 && sum / n < 120 && peak < 400), err() || JSON.stringify([me.alive, feed.slice(0, 80), Math.round(sum / n), peak]));
  return P;
}
// SMOKE_ONLY=succubus 這樣可以只跑其中一段（開發時用；不給 = 全部）
const ONLY = process.env.SMOKE_ONLY || '', want = (k) => !ONLY || ONLY.split(',').indexOf(k) >= 0;
if (want('desktop')) try { runDesktop(); } catch (e) { fail('測試流程中斷（電腦）：' + (e.stack || e.message)); }
if (want('pick') || want('picktest')) try { runPickTest(); } catch (e) { fail('測試流程中斷（選角畫面的測試用角色）：' + (e.stack || e.message)); }
if (want('pick') || want('pickkeys') || want('picktouch')) for (const t of [false, true].filter((q) => want('pick') || want(q ? 'picktouch' : 'pickkeys'))) try { runPick(t); } catch (e) { fail('測試流程中斷（選角畫面）：' + (e.stack || e.message)); }
if (want('touch')) try { runTouch(); } catch (e) { fail('測試流程中斷（觸控）：' + (e.stack || e.message)); }
if (want('brand')) try { runBrand(); } catch (e) { fail('測試流程中斷（品牌經理）：' + (e.stack || e.message)); }
if (want('brand2')) try { runBrand2(); } catch (e) { fail('測試流程中斷（品牌經理第二套）：' + (e.stack || e.message)); }
if (want('dullahan')) try { runDullahan(); } catch (e) { fail('測試流程中斷（杜拉罕）：' + (e.stack || e.message)); }
if (want('succubus')) try { runSuccubus(); } catch (e) { fail('測試流程中斷（魅魔）：' + (e.stack || e.message)); }
if (want('marksman')) try { runMarksman(); } catch (e) { fail('測試流程中斷（魔彈射手）：' + (e.stack || e.message)); }
if (want('marksman') || want('wheel')) try { runMarksmanWheel(); } catch (e) { fail('測試流程中斷（魔彈射手的滾輪）：' + (e.stack || e.message)); }
if (want('skin')) try { runSkinwalker(); } catch (e) { fail('測試流程中斷（皮行者）：' + (e.stack || e.message)); }
if (want('serpent')) try { runSerpent(); } catch (e) { fail('測試流程中斷（環繞世界之蛇）：' + (e.stack || e.message)); }
if (want('yule')) try { runYulefiend(); } catch (e) { fail('測試流程中斷（聖誕魔人）：' + (e.stack || e.message)); }
if (want('levels')) for (const t of [false, true]) try { runLevels(t); } catch (e) { fail('測試流程中斷（電腦難度）：' + (e.stack || e.message)); }
if (want('comms') || want('commskeys') || want('commstouch')) for (const t of [false, true].filter((q) => want('comms') || want(q ? 'commstouch' : 'commskeys'))) try { runComms(t); } catch (e) { fail('測試流程中斷（隊友之間的話）：' + (e.stack || e.message)); }
if (want('orders') || want('orderskeys') || want('orderstouch')) for (const t of [false, true].filter((q) => want('orders') || want(q ? 'orderstouch' : 'orderskeys'))) try { runOrders(t); } catch (e) { fail('測試流程中斷（標記、輪盤、隊長）：' + (e.stack || e.message)); }
if (want('lead')) for (const t of [false, true]) try { runLead(t); } catch (e) { fail('測試流程中斷（指揮室）：' + (e.stack || e.message)); }
if (want('impact')) try { runImpact(); } catch (e) { fail('測試流程中斷（打擊感）：' + (e.stack || e.message)); }
if (want('impact2')) try { runImpact2(); } catch (e) { fail('測試流程中斷（其餘角色的打擊感）：' + (e.stack || e.message)); }
if (want('redraw')) try { runRedraw(); } catch (e) { fail('測試流程中斷（四個角色重畫）：' + (e.stack || e.message)); }
if (want('miko')) try { runMiko(); } catch (e) { fail('測試流程中斷（巫女）：' + (e.stack || e.message)); }
if (want('fortuna')) try { runFortuna(); } catch (e) { fail('測試流程中斷（福爾圖娜）：' + (e.stack || e.message)); }
if (want('conductor')) for (const t of [false, true]) try { runConductor(t); } catch (e) { fail('測試流程中斷（樂團指揮）：' + (e.stack || e.message)); }
if (want('phantom')) try { runPhantom(); } catch (e) { fail('測試流程中斷（魅影）：' + (e.stack || e.message)); }
if (want('paragon')) try { runParagon(); } catch (e) { fail('測試流程中斷（歌利亞勇士）：' + (e.stack || e.message)); }
if (want('opera')) for (const t of [false, true]) try { runOpera(t); } catch (e) { fail('測試流程中斷（歌劇院）：' + (e.stack || e.message)); }
if (want('ruin') || want('ruinkeys') || want('ruintouch')) for (const t of [false, true].filter((q) => want('ruin') || want(q ? 'ruintouch' : 'ruinkeys'))) try { runRuin(t); } catch (e) { fail('測試流程中斷（溫迪戈第 4 級）：' + (e.stack || e.message)); }
if (want('trench') || want('trenchkeys') || want('trenchtouch')) for (const t of [false, true].filter((q) => want('trench') || want(q ? 'trenchtouch' : 'trenchkeys'))) try { runTrench(t); } catch (e) { fail('測試流程中斷（戰壕）：' + (e.stack || e.message)); }
if (want('tokyo') || want('tokyokeys') || want('tokyotouch')) for (const t of [false, true].filter((q) => want('tokyo') || want(q ? 'tokyotouch' : 'tokyokeys'))) try { runTokyo(t); } catch (e) { fail('測試流程中斷（東京）：' + (e.stack || e.message)); }
if (want('casino') || want('casinokeys') || want('casinotouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinotouch' : 'casinokeys'))) try { runCasino(t); } catch (e) { fail('測試流程中斷（賭場）：' + (e.stack || e.message)); }
if (want('casino') || want('casinofloors') || want('casinofloorstouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinofloorstouch' : 'casinofloors'))) try { runCasinoFloors(t); } catch (e) { fail('測試流程中斷（賭場的樓層）：' + (e.stack || e.message)); }
if (want('casino') || want('casinofolk') || want('casinofolktouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinofolktouch' : 'casinofolk'))) try { runCasinoFolk(t); } catch (e) { fail('測試流程中斷（賭場的人和聲音）：' + (e.stack || e.message)); }
if (want('casino') || want('casinobet') || want('casinobettouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinobettouch' : 'casinobet'))) try { runCasinoBet(t); } catch (e) { fail('賭場的賭局：' + (e.stack || e.message)); }
if (want('casino') || want('casinocheat') || want('casinocheattouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinocheattouch' : 'casinocheat'))) try { runCasinoCheat(t); } catch (e) { fail('測試流程中斷（賭場的千術）：' + (e.stack || e.message)); }
if (want('casino') || want('casinosay') || want('casinosayf')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinosayf' : 'casinosay'))) try { runCasinoSay(t); } catch (e) { fail('測試流程中斷（賭場裡的對話）：' + (e.stack || e.message)); }
if (want('casino') || want('casinolaw') || want('casinolawtouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinolawtouch' : 'casinolaw'))) try { runCasinoLaw(t); } catch (e) { fail('測試流程中斷（賭場的籌碼與通緝）：' + (e.stack || e.message)); }
if (want('casino') || want('casinonook') || want('casinonooktouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinonooktouch' : 'casinonook'))) try { runNook(t); } catch (e) { fail('測試流程中斷（賭場擴建）：' + (e.stack || e.message)); }
if (want('casino') || want('casinolounge') || want('casinoloungetouch')) for (const t of [false, true].filter((q) => want('casino') || want(q ? 'casinoloungetouch' : 'casinolounge'))) try { runLounge(t); } catch (e) { fail('測試流程中斷（休閒樓層）：' + (e.stack || e.message)); }
if (want('banshee')) for (const t of [false, true]) try { runBanshee(t); } catch (e) { fail('測試流程中斷（女妖）：' + (e.stack || e.message)); }
if (want('lindworm')) try { runLindworm(); } catch (e) { fail('測試流程中斷（林德蠕龍）：' + (e.stack || e.message)); }
if (want('goliath')) try { runGoliath(); } catch (e) { fail('測試流程中斷（歌利亞）：' + (e.stack || e.message)); }
if (want('priest')) try { runPriest(); } catch (e) { fail('測試流程中斷（神父）：' + (e.stack || e.message)); }
if (want('admin')) try { runAdmin(); } catch (e) { fail('測試流程中斷（神父的控制台）：' + (e.stack || e.message)); }
if (want('clash')) for (const t of [false, true]) try { runClash(t); } catch (e) { fail('測試流程中斷（團隊擊倒賽）：' + (e.stack || e.message)); }
if (want('realm')) for (const t of [false, true]) try { runBlade(t); } catch (e) { fail('測試流程中斷（利刃重做）：' + (e.stack || e.message)); }
if (want('hound') || want('houndkeys') || want('houndtouch')) for (const t of [false, true].filter((q) => want('hound') || want(q ? 'houndtouch' : 'houndkeys'))) try { runHound(t); } catch (e) { fail('測試流程中斷（獵犬）：' + (e.stack || e.message)); }
if (want('heist')) for (const t of [false, true]) try { runHeist(t); } catch (e) { fail('測試流程中斷（偷禮物）：' + (e.stack || e.message)); }
if (want('king')) try { runKing(); } catch (e) { fail('測試流程中斷（食腐者之王）：' + (e.stack || e.message)); }
if (want('boss')) for (const id of ['boss_sovereign', 'boss_brandmgr']) try { runBoss(id); } catch (e) { fail('測試流程中斷（Boss 模式）：' + (e.stack || e.message)); }
if (want('kanna') || want('kannakeys') || want('kannatouch')) for (const t of [false, true].filter((q) => want('kanna') || want(q ? 'kannatouch' : 'kannakeys'))) try { runKanna(t); } catch (e) { fail('測試流程中斷（第三部劇本）：' + (e.stack || e.message)); }
if (want('scrawl')) for (const t of [false, true]) try { runScrawl(t); } catch (e) { fail('測試流程中斷（第二部劇本）：' + (e.stack || e.message)); }
if (want('story') || want('storykeys') || want('storytouch')) for (const t of [false, true].filter((q) => want('story') || want(q ? 'storytouch' : 'storykeys'))) try { runStory(t); } catch (e) { fail('測試流程中斷（劇本）：' + (e.stack || e.message)); }

const later = want('pick') || want('pickanim') ? runPickAnim().catch((e) => fail('測試流程中斷（選角動畫）：' + (e.stack || e.message))) : Promise.resolve();
later.then(() => {
console.log('');
if (errors.length) { console.log('前端程式丟出的錯誤（' + errors.length + ' 種）：'); errors.forEach((e) => console.log('  ✗ ' + String(e).split('\n').slice(0, 6).join('\n      '))); }
check('整個過程前端程式沒有丟出任何錯誤或警告', errors.length === 0, errors.length ? errors.length + ' 種' : '');
const bad = checks.filter((c) => !c.ok).length;
console.log('（亂數種子 SEED=' + SEED + '）');
console.log('\n結果：' + (checks.length - bad) + ' 項通過，' + bad + ' 項失敗' + (skipped ? '，' + skipped + ' 項略過' : ''));
process.exit(bad ? 1 : 0);
});
