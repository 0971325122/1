'use strict';
/*
 * PIXEL ARENA V0.3 - 前端程式的「煙霧測試」（不用另外裝任何套件）
 *
 * 用一個很小的假瀏覽器（假的 DOM、假的畫布、假的音效、虛擬時鐘）把 public/ 裡整套前端程式真的跑起來，
 * 進單機模式跟電腦對手打，然後模擬鍵盤、滑鼠和觸控把 V0.3 的技能一個一個放出來：
 *   配置頁「為拳頭選技能」、技能列跟著武器走、全員——處刑！（視野放大、落點、跳躍、落地）、炎龍貫拳、
 *   拳環暴揍、痛扁在地、超速、抽筋剝皮、瞄準眉心（雷射、必定暴擊）、別人放技能時的畫面、觸控技能按鈕。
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
  ev.stopImmediatePropagation = ev.stopPropagation;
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
  const timers = [], micro = []; let timerId = 0, rafs = [];
  function drain() { let n = 0; while (micro.length && n++ < 10000) { const f = micro.shift(); try { f(); } catch (e) { fail('微任務裡出錯：' + (e.stack || e.message)); } } }
  const sounds = { n: 0 };
  const store = new Map();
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
    location: { search: opts.search === undefined ? '?solo' : opts.search, hash: '', pathname: '/', href: 'http://localhost:3000/?solo', protocol: 'http:', host: 'localhost:3000', hostname: 'localhost', origin: 'http://localhost:3000', reload() {} },
    navigator: { userAgent: 'client-smoke', maxTouchPoints: opts.touch ? 5 : 0, platform: 'test', language: 'zh-TW', vibrate() { return true; } },
    screen: { width: 1280, height: 720, orientation: { type: 'landscape-primary', lock() { return Promise.resolve(); }, unlock() {}, addEventListener() {} } },
    performance: { now: () => now },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    queueMicrotask(f) { micro.push(f); },
    requestAnimationFrame(f) { rafs.push(f); return rafs.length; },
    cancelAnimationFrame() {},
    setTimeout(f, ms) { timers.push({ id: ++timerId, at: now + (ms || 0), f, every: 0 }); return timerId; },
    setInterval(f, ms) { timers.push({ id: ++timerId, at: now + (ms || 0), f, every: Math.max(1, ms || 0) }); return timerId; },
    clearTimeout(id) { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    matchMedia(q) { return { matches: !!opts.touch && /coarse|hover: none/.test(q), media: q, addEventListener() {}, addListener() {}, removeEventListener() {} }; },
    getComputedStyle() { return { getPropertyValue() { return '0px'; }, paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' }; },
    addEventListener(t, f) { (win.__l[t] = win.__l[t] || []).push(f); },
    removeEventListener(t, f) { const l = win.__l[t]; if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } },
    dispatchEvent(ev) { win.__fire(ev); return true; },
    __fire(ev) { for (const f of (win.__l[ev.type] || []).slice()) f.call(win, ev); },
    AudioContext: makeAudio(() => now, sounds),
    Image: function () { const e = new El('img', doc); e._w = 0; e._h = 0; return e; },
    scrollTo() {}, focus() {}, alert() {}, confirm() { return true; }
  });
  win.clearInterval = win.clearTimeout;
  if (opts.touch) win.ontouchstart = null;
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
    win, doc, $, PA: win.PA, sounds,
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
        if (each) each(i);
      }
    },
    secs(s, each) { P.run(Math.round(s * 60), each); },
    text(id) { const el = $(id); return el ? el.textContent.replace(/\s+/g, ' ').trim() : '(沒有 #' + id + ')'; },
    click(el) { if (!el) throw new Error('找不到要按的元件'); el.dispatchEvent(makeEvent('click', {})); },
    key(type, code) { win.dispatchEvent(makeEvent(type, { code, key: code })); },
    mouseMove(x, y) { win.dispatchEvent(makeEvent('mousemove', { clientX: x, clientY: y })); },
    mouseDown(b) { $('stage').dispatchEvent(makeEvent('mousedown', { button: b || 0 })); },
    mouseUp(b) { win.dispatchEvent(makeEvent('mouseup', { button: b || 0 })); },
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

// V0.4：測試用的角色（跟寫在 shared/characters.js 清單裡的格式一樣；只存在這次測試的假頁面裡）
const TEST_CHAR = { id: 't_smoke', name: '煙霧測試員', desc: '測試用的角色', stats: { hp: 130, speed: 88, stamina: 120 }, look: { head: 'helmet', accent: '#3fd2c8', build: 1.1 }, skill: { kind: 'buff', name: '測試強化', desc: '測試用：短時間跑得比較快。', cooldown: 6, duration: 2, moveMult: 1.3 } };

function runDesktop() {
  console.log('\n── 電腦（鍵盤滑鼠），單機模式 ──');
  const P = makePage({ seed: SEED });
  const PA = P.PA, Net = PA.Net;
  check('19 支前端程式都載入了，沒有錯誤', errors.length === 0 && PA && PA.Net && PA.Render && PA.HUD && PA.Touch, errors[0] || '');
  P.run(5);
  check('單機模式啟動了（對戰程式在頁面裡跑）', !!P.srv(), '版本 ' + PA.CFG.VERSION);

  // ---- 配置頁：為拳頭選技能
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]'));
  P.run(2);
  const fist = P.$('lo-fist-skills');
  const cards = fist ? fist.querySelectorAll('.lb-card') : [];
  check('配置頁有「為拳頭選技能」：三欄各列出五個拳頭技能', cards.length === 15, cards.length + ' 張卡片；標題「' + (fist ? fist.querySelector('.lb-group-title').textContent : '') + '」');
  const onBefore = fist.querySelectorAll('.lb-card.on').map((c) => c.getAttribute('data-id'));
  check('預設選的是拳環暴揍、超速、炎龍貫拳', J(onBefore) === J(['barrage', 'rush', 'dragon']), J(onBefore));
  P.click(P.doc.querySelector('#lo-fist-skills [data-slot="k0"][data-id="execute"]'));
  P.run(2);
  let on = P.$('lo-fist-skills').querySelectorAll('.lb-card.on').map((c) => c.getAttribute('data-id'));
  check('Q 欄改選全員——處刑！', J(on) === J(['execute', 'rush', 'dragon']), J(on));
  P.click(P.doc.querySelector('#lo-fist-skills [data-slot="k2"][data-id="execute"]'));
  P.run(2);
  on = P.$('lo-fist-skills').querySelectorAll('.lb-card.on').map((c) => c.getAttribute('data-id'));
  check('把已經在 Q 欄的技能選到 C 欄：兩欄對調，不會重複', J(on) === J(['dragon', 'rush', 'execute']), J(on));
  P.click(P.doc.querySelector('#lo-fist-skills [data-slot="k0"][data-id="execute"]'));
  P.run(2);
  const ws = P.$('lo-weapon-skills');
  const wcards = ws ? ws.querySelectorAll('.lb-codex-card') : [];
  check('配置頁列出武器自帶的技能（匕首、狙擊步槍各一個）', wcards.length === 2 && /抽筋剝皮/.test(ws.textContent) && /瞄準眉心/.test(ws.textContent), wcards.length + ' 個');
  check('配置頁找不到碎顱猛擊', !/碎顱/.test(P.$('pane-loadout').textContent));
  // ---- V0.4：角色選擇。正式清單是預設角色、吸血鬼（V0.5）和溫迪戈（V0.6）；這裡在頁面和頁面裡的對戰程式各加同一筆測試角色，
  //      確認「加一筆資料」之後大廳、HUD、觸控按鈕都會自己長出來
  const chars0 = P.$('lo-chars') ? P.$('lo-chars').querySelectorAll('.lb-char') : [];
  check('配置頁有角色選擇：選單是預設角色、吸血鬼和溫迪戈（測試用角色「利刃」沒開開關看不到），預設角色已經選著', chars0.length === PA.CHARACTERS.visible().length && chars0.length === 3 && !P.$('pane-loadout').textContent.includes('利刃') && chars0[0].classList.contains('on') && chars0[0].getAttribute('data-id') === 'default' && chars0[1].getAttribute('data-id') === 'vampire' && /永恆血夜/.test(chars0[1].textContent) && /血之歡喜/.test(chars0[1].textContent),
    chars0.length + ' 個角色；說明「' + P.text('lo-char-detail').slice(0, 60) + '…」');
  check('預設角色的說明：數值和現在一樣、沒有專屬技能', /生命\s*100/.test(P.text('lo-char-detail')) && /沒有專屬技能/.test(P.text('lo-char-detail')), P.text('lo-char-detail'));
  PA.CHARACTERS.define(TEST_CHAR); P.win.PA_SOLO_SIM.require('/shared/characters.js').define(TEST_CHAR);
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]')); P.run(2);
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]')); P.run(2);
  const chars1 = P.$('lo-chars').querySelectorAll('.lb-char');
  check('加一筆角色資料：配置頁多一張角色卡（有外觀預覽）', chars1.length === 4 && chars1[3].getAttribute('data-id') === 't_smoke' && !!chars1[3].querySelector('canvas') && /煙霧測試員/.test(chars1[3].textContent), chars1.length + ' 張');
  P.click(P.doc.querySelector('#lo-chars [data-id="t_smoke"]')); P.run(2);
  const cdet = P.text('lo-char-detail');
  check('選了新角色：顯示它的數值和專屬技能（V）', P.doc.querySelector('#lo-chars [data-id="t_smoke"]').classList.contains('on') && /生命\s*130/.test(cdet) && /測試強化/.test(cdet) && /冷卻\s*6 秒/.test(cdet) && /移動速度\s*×1\.3/.test(cdet), cdet);
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]')); P.run(2);
  check('對戰頁的配置摘要顯示角色和它的技能', /煙霧測試員/.test(P.$('pane-play').textContent) && /測試強化/.test(P.$('pane-play').textContent));
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="loadout"]')); P.run(2);
  P.click(P.doc.querySelector('#lo-chars [data-id="default"]')); P.run(2);          // 換回預設角色再進場（後面先測預設角色的 HUD）
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="codex"]'));
  P.run(2);
  check('圖鑑有角色一欄（預設角色、吸血鬼、溫迪戈、測試角色）', /角色（4）/.test(P.$('pane-codex').textContent) && /吸血鬼/.test(P.$('pane-codex').textContent) && /血之歡喜/.test(P.$('pane-codex').textContent) && !!P.$('codex-chars'));
  check('圖鑑的溫迪戈：專屬武器「戟與盾」、兩個被動、毀滅之戟的說明都列出來', /溫迪戈/.test(P.$('pane-codex').textContent) && /戟與盾/.test(P.$('pane-codex').textContent) && /不屈/.test(P.$('pane-codex').textContent) && /食人巫術/.test(P.$('pane-codex').textContent) && /毀滅之戟/.test(P.$('pane-codex').textContent) && /免疫攻擊/.test(P.$('pane-codex').textContent));
  const codex = P.$('pane-codex').textContent;
  check('圖鑑列出 7 個技能，沒有碎顱猛擊', /技能（7）/.test(codex) && /全員——處刑！/.test(codex) && /炎龍貫拳/.test(codex) && !/碎顱/.test(codex));
  P.click(P.doc.querySelector('#lobby-tabs [data-tab="play"]'));
  P.run(2);
  check('對戰頁的配置摘要顯示拳頭的三個技能', /全員——處刑！/.test(P.$('pane-play').textContent) && /超速/.test(P.$('pane-play').textContent));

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
  check('預設角色：HUD 沒有角色技能那一格，生命上限 100', P.$('hud-cskill').classList.contains('hidden') && Net.char.id === 'default' && Net.eq.maxHp === 100 && Net.me.cc === -1, 'cc ' + Net.me.cc);
  check('手上是主武器手槍時三個技能欄是空的', J(Net.skillsNow()) === J([null, null, null]), J(Net.skillsNow()));
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2');
  P.secs(1, each);
  check('換成拳頭：技能列變成選好的三個', J(Net.skillsNow()) === J(['execute', 'rush', 'dragon']), J(Net.skillsNow()) + '；畫面上「' + P.text('hud-skill-name-0') + '／' + P.text('hud-skill-name-1') + '／' + P.text('hud-skill-name-2') + '」');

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
  P.dbg({ cmd: 'loadout', loadout: { p: 'sniper', s: 'fists', k: ['barrage', 'pound', 'rush'], t: 'frag' } });
  P.secs(0.5, each);
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2');
  P.dbg({ cmd: 'cd0' }); home();
  P.secs(0.8, each);
  check('換一組拳頭技能：技能列跟著換', J(Net.skillsNow()) === J(['barrage', 'pound', 'rush']), J(Net.skillsNow()));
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
  check('換成狙擊步槍：技能列變成瞄準眉心', J(Net.skillsNow()) === J(['headshot', null, null]), J(Net.skillsNow()) + '；畫面上「' + P.text('hud-skill-name-0') + '」');
  P.key('keydown', 'Digit2'); P.key('keyup', 'Digit2'); P.secs(0.6, each);
  check('換回拳頭：痛扁在地的冷卻沒有被重置', me().cd && me().cd.pound === cdBefore && cdBefore > P.room().time, '還剩 ' + (cdBefore - P.room().time).toFixed(1) + ' 秒');

  // ---- 瞄準眉心
  P.key('keydown', 'Digit1'); P.key('keyup', 'Digit1'); P.secs(0.8, each);
  P.dbg({ cmd: 'cd0' }); home();
  P.mouseMove(1000, 360); P.run(6, each);
  P.key('keydown', 'KeyQ'); P.run(4, each); P.key('keyup', 'KeyQ');
  P.secs(0.8, each);
  check('Q 開啟瞄準眉心：視野放大', Net.myAct() === ACT.FOCUS && PA.View.z > 1.15, 'act ' + Net.myAct() + '，' + PA.View.z.toFixed(2) + ' 倍');
  let crit = false;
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

  // ---- 抽筋剝皮（撿來的匕首也帶技能：直接把匕首放到手上）
  P.dbg({ cmd: 'weapon', id: 'dagger' });
  P.dbg({ cmd: 'cd0' });
  P.secs(0.8, each);
  check('手上換成匕首：技能列變成抽筋剝皮', J(Net.skillsNow()) === J(['flay', null, null]), J(Net.skillsNow()));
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

  // ---- V0.4：角色專屬技能（V）。把自己換成有技能的測試角色（正式環境要在大廳的配置裡選）
  home(); P.dbg({ cmd: 'char', id: 't_smoke' }); P.dbg({ cmd: 'reset' }); P.run(6, each);
  check('換成有技能的角色：HUD 多一格角色技能（V），生命上限跟著角色', !P.$('hud-cskill').classList.contains('hidden') && P.text('hud-cskill-name') === '測試強化' && Net.char.id === 't_smoke' && Net.eq.maxHp === 130 && P.text('hud-hp-num') === '130',
    '技能「' + P.text('hud-cskill-name') + '」，生命 ' + P.text('hud-hp-num') + '／' + Net.eq.maxHp);
  check('名單帶著角色：畫自己的時候用的是這個角色的外觀', (Net.entities(0).find((x) => x.me) || {}).ch === PA.CHARACTERS.get('t_smoke').idx);
  const cs0 = P.evs('cs').length;
  P.key('keydown', 'KeyV'); P.run(4, each); P.key('keyup', 'KeyV'); P.secs(0.5, each);
  check('按 V 放出角色技能：有發動事件、進入冷卻、HUD 顯示冷卻數字', P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1).length === 1 && Net.me.cc > 4 && /\d/.test(P.text('hud-cskill-num')) && P.$('hud-cskill').classList.contains('held'),
    '冷卻 ' + Net.me.cc + ' 秒，畫面上「' + P.text('hud-cskill-num') + '」，事件 ' + (P.evs('cs').length - cs0) + ' 個');
  P.secs(2.2, each);
  check('強化時間到：收到結束事件，HUD 那一格不再亮著', P.evs('cs', (e) => e[1] === Net.myId && e[2] === 2).length === 1 && !P.$('hud-cskill').classList.contains('held'));
  P.dbg({ cmd: 'char', id: 'default' }); P.dbg({ cmd: 'reset' }); P.run(6, each);
  check('換回預設角色：角色技能那一格收起來', P.$('hud-cskill').classList.contains('hidden') && Net.eq.maxHp === 100);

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
  const s0 = hiddenNow();
  // 換成拳頭（預設配置：拳環暴揍、超速、炎龍貫拳）
  P.dbg({ cmd: 'weapon', id: 'fists' }); P.dbg({ cmd: 'cd0' });
  P.secs(0.8, each);
  check('拿手槍時技能按鈕是空的，換成拳頭後三顆都亮起來', s0 === '000' && hiddenNow() === '111', s0 + ' → ' + hiddenNow() + '；' + J(Net.skillsNow()));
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
  P.dbg({ cmd: 'loadout', loadout: { p: 'pistol', s: 'fists', k: ['execute', 'rush', 'dragon'], t: 'frag' } });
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
  // V0.4：角色技能鈕。預設角色沒有技能 → 不顯示；換成有技能的角色 → 出現，點一下就發動
  const csb = P.$('touch-cs');
  check('預設角色：沒有角色技能鈕', !!csb && csb.classList.contains('hidden'));
  PA.CHARACTERS.define(TEST_CHAR); P.win.PA_SOLO_SIM.require('/shared/characters.js').define(TEST_CHAR);
  P.dbg({ cmd: 'char', id: 't_smoke' }); P.dbg({ cmd: 'reset' }); P.secs(0.5, each);
  check('換成有技能的角色：出現角色技能鈕', !csb.classList.contains('hidden') && csb.title === '測試強化', csb.className);
  csb.__rect = [960, 300, 60, 60];
  P.pointer(csb, 'pointerdown', 12, 990, 330); P.run(4, each); P.pointer(csb, 'pointerup', 12, 990, 330);
  P.secs(0.5, each);
  check('點角色技能鈕：技能發動，按鈕顯示冷卻', P.evs('cs', (e) => e[1] === Net.myId && e[2] === 1).length === 1 && /\d/.test(csb.textContent), '按鈕上「' + csb.textContent + '」');
  P.dbg({ cmd: 'char', id: 'default' }); P.dbg({ cmd: 'reset' }); P.secs(0.5, each);
  // 瞄準眉心：點一下開、再點一下關
  P.dbg({ cmd: 'weapon', id: 'sniper' }); P.dbg({ cmd: 'cd0' });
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

try { runDesktop(); } catch (e) { fail('測試流程中斷（電腦）：' + (e.stack || e.message)); }
try { runTouch(); } catch (e) { fail('測試流程中斷（觸控）：' + (e.stack || e.message)); }

console.log('');
if (errors.length) { console.log('前端程式丟出的錯誤（' + errors.length + ' 種）：'); errors.forEach((e) => console.log('  ✗ ' + String(e).split('\n').slice(0, 6).join('\n      '))); }
check('整個過程前端程式沒有丟出任何錯誤或警告', errors.length === 0, errors.length ? errors.length + ' 種' : '');
const bad = checks.filter((c) => !c.ok).length;
console.log('（亂數種子 SEED=' + SEED + '）');
console.log('\n結果：' + (checks.length - bad) + ' 項通過，' + bad + ' 項失敗');
process.exit(bad ? 1 : 0);
