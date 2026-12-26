'use strict';
/*
 * PIXEL ARENA V0.2.2 - 把「本機伺服器」打包成瀏覽器能直接載入的一個檔案
 *
 * 單機模式在瀏覽器裡跑的就是伺服器那一份對戰程式（server/room.js、server/bots.js、server/local.js
 * 加上 shared/ 的設定、武器、地圖、模式），一行都不另外改寫。這裡把它們包成一個 <script>，
 * 裡面附一個很小的 require()（只認得打包進來的檔案），最後把 server/local.js 的內容放在 window.PA_SOLO_SIM。
 *
 * 包進來的檔案：server/ 底下除了 index.js（HTTP 與 Socket.IO）、store.js（資料庫）、
 * story-winter-two.js、story-winter-text-two.js（V0.13：劇本兩個人玩才用得到的那一段）以外的所有 .js，
 * 以及 shared/ 底下所有的 .js（含子資料夾，例如之後裝上的技能模組庫 shared/skills/）。
 * 程式裡用到的 fs.existsSync、path.join、__dirname 也有對應的替身，所以「依檔名動態 require」的寫法照樣能用。
 *
 * 用法：
 *   node tools/solo-bundle.js            印出打包結果
 *   node tools/solo-bundle.js 輸出檔.js   寫進檔案
 *   require('./tools/solo-bundle.js').bundle(專案根目錄)   回傳字串（server/index.js 的 /solo/sim.js 就是這樣產生的）
 */
const fs = require('fs');
const path = require('path');

const SKIP_SERVER = new Set(['index.js', 'store.js', 'admin-gate.js', 'story-winter-two.js', 'story-winter-text-two.js', 'story-scrawl-two.js']);
const ENTRY = '/server/local.js';

function walk(dir, rel, out) {
  let names;
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  names.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const d of names) {
    const full = path.join(dir, d.name);
    const r = rel + '/' + d.name;
    if (d.isDirectory()) { if (d.name !== 'node_modules' && d.name[0] !== '.') walk(full, r, out); }
    else if (d.isFile() && d.name.endsWith('.js')) out.push([r, full]);
  }
  return out;
}

// 要包進來的檔案：[虛擬路徑, 實際路徑]
function collect(root) {
  const files = [];
  for (const [r, full] of walk(path.join(root, 'server'), '/server', [])) {
    if (r.split('/').length !== 3) continue;                    // server/ 只取第一層
    if (SKIP_SERVER.has(path.basename(r))) continue;
    files.push([r, full]);
  }
  walk(path.join(root, 'shared'), '/shared', files);
  return files;
}

// 打包進來的程式只在 Node 用到這幾個內建模組；瀏覽器裡用替身
const RUNTIME = String.raw`
  var hasOwn = Object.prototype.hasOwnProperty;
  function normalize(p) {
    var parts = String(p).split('/'), out = [], i;
    for (i = 0; i < parts.length; i++) {
      var s = parts[i];
      if (!s || s === '.') continue;
      if (s === '..') out.pop(); else out.push(s);
    }
    return '/' + out.join('/');
  }
  function dirname(p) { p = normalize(p); var i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  var pathShim = {
    sep: '/', delimiter: ':',
    normalize: normalize, dirname: dirname,
    join: function () { return normalize([].slice.call(arguments).join('/')); },
    resolve: function () {
      var p = '/', i;
      for (i = 0; i < arguments.length; i++) { var a = String(arguments[i]); p = a.charAt(0) === '/' ? a : p + '/' + a; }
      return normalize(p);
    },
    basename: function (p, ext) { var b = normalize(p).split('/').pop(); if (ext && b.slice(-ext.length) === ext) b = b.slice(0, -ext.length); return b; },
    extname: function (p) { var b = normalize(p).split('/').pop(), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
    isAbsolute: function (p) { return String(p).charAt(0) === '/'; },
    relative: function (a, b) { return normalize(b).slice(normalize(a).length + 1); }
  };
  function find(p) {
    p = normalize(p);
    if (hasOwn.call(FILES, p)) return p;
    if (hasOwn.call(FILES, p + '.js')) return p + '.js';
    if (hasOwn.call(FILES, p + '/index.js')) return p + '/index.js';
    return null;
  }
  function isDir(p) { p = normalize(p) + '/'; for (var k in FILES) if (hasOwn.call(FILES, k) && k.indexOf(p) === 0) return true; return false; }
  var fsShim = {
    existsSync: function (p) { return !!find(p) || isDir(p); },
    readdirSync: function (p) {
      var dir = normalize(p) + '/', seen = {}, out = [], k;
      for (k in FILES) if (hasOwn.call(FILES, k) && k.indexOf(dir) === 0) {
        var name = k.slice(dir.length).split('/')[0];
        if (!seen[name]) { seen[name] = true; out.push(name); }
      }
      return out.sort();
    },
    readFileSync: function (p) { throw new Error('單機模式不能讀檔案：' + p); }
  };
  var BUILTIN = { fs: fsShim, path: pathShim };
  var cache = {};
  function load(file) {
    if (cache[file]) return cache[file].exports;
    var module = { id: file, filename: file, exports: {}, loaded: false };
    cache[file] = module;                                   // 先放進快取：互相 require 時拿到還沒填完的 exports（和 Node 一樣）
    var dir = dirname(file);
    FILES[file].call(module.exports, function (req) { return requireFrom(dir, req); }, module, module.exports, file, dir);
    module.loaded = true;
    return module.exports;
  }
  function requireFrom(dir, req) {
    req = String(req);
    if (req.indexOf('node:') === 0) req = req.slice(5);
    if (hasOwn.call(BUILTIN, req)) return BUILTIN[req];
    var f = req.charAt(0) === '/' ? find(req) : (req.charAt(0) === '.' ? find(dir + '/' + req) : null);
    if (!f) throw new Error('單機模式找不到模組：' + req + '（從 ' + dir + '）');
    return load(f);
  }
`;

function bundle(root) {
  root = root || path.join(__dirname, '..');
  const files = collect(root);
  if (!files.some(([r]) => r === ENTRY)) throw new Error('找不到 server/local.js');
  let version = '';
  try { version = require(path.join(root, 'shared', 'config.js')).VERSION || ''; } catch (e) { version = ''; }
  const parts = [];
  parts.push('/* PIXEL ARENA ' + (version ? 'V' + version + ' ' : '') + '單機模式：在瀏覽器裡跑的本機伺服器。\n' +
    ' * 由 tools/solo-bundle.js 從 server/、shared/ 的原始檔產生，不要手動修改；改原始檔後重新產生。\n' +
    ' * 包含：' + files.map(([r]) => r.slice(1)).join('、') + ' */');
  parts.push('(function (global) {');
  parts.push('  \'use strict\';');
  parts.push('  var FILES = {};');
  for (const [r, full] of files) {
    let src = fs.readFileSync(full, 'utf8');
    if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
    if (src.startsWith('#!')) src = '//' + src;
    parts.push('  FILES[' + JSON.stringify(r) + '] = function (require, module, exports, __filename, __dirname) {\n' + src + '\n};');
  }
  parts.push(RUNTIME);
  parts.push('  var api = load(' + JSON.stringify(ENTRY) + ');');
  parts.push('  api.files = Object.keys(FILES);');
  parts.push('  api.require = function (p) { return requireFrom(\'/\', p); };');
  parts.push('  global.PA_SOLO_SIM = api;');
  parts.push('})(typeof window !== \'undefined\' ? window : typeof self !== \'undefined\' ? self : this);');
  return parts.join('\n') + '\n';
}

module.exports = { bundle, collect };

if (require.main === module) {
  const out = bundle(path.join(__dirname, '..'));
  const dest = process.argv[2];
  if (dest) { fs.writeFileSync(dest, out); console.log('已寫入 ' + dest + '（' + Math.round(out.length / 1024) + ' KB）'); }
  else process.stdout.write(out);
}
