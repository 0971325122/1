/*
 * PIXEL ARENA V0.36.2 - 管理員指令的清單（神父的擁有者專屬被動：控制台、管理員參考書）
 *
 * 伺服器（server/admin.js）和畫面（public/js/console.js）共用這一份：
 *   ・伺服器只執行這份清單裡的指令，每個參數照這裡的型別和範圍檢查——清單以外的字一律拒絕，沒有任何一條路會把收到的文字當成程式執行。
 *   ・畫面的參考書、Tab 補完、說明文字也是從這裡來的。
 *
 * 一條指令：
 *   id      打的字（英文小寫）          zh  中文名字（也可以直接打中文）
 *   keys    搜尋用的關鍵字              desc 說明                    ex  範例
 *   args    參數 [{ n 名字, t 型別, opt 可以不給, def 沒給的時候, min, max, v 可以選的字 }]
 *           型別：int 整數（min ~ max）、enum（v 裡的其中一個）、player 玩家編號（1 ~ 64）、target 玩家編號或 all / bots、
 *                 char 角色 id、botchar 角色 id 或 random、level 電腦的難度、map 地圖 id、cmd 指令的名字
 *   affects true = 會影響對戰：用了以後這一場標記為「測試場」，所有人不計戰績和排行榜
 *   others  會不會影響其他真人：'no' 不會；'room' 房間裡有其他真人就要再按一次 Enter 確認；'target' 指定的對象是其他真人才要確認
 *
 * 誰可以用（伺服器每一次都檢查，server/admin.js）：這條連線通過了管理員代碼，而且正在使用有 console 被動的角色（神父；Boss 版沒有）。
 * 管理員代碼只存在主機的環境變數（PA_ADMIN_CODE），不在這個檔案、也不在任何檔案裡。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.ADMIN = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LEVELS = ['maggot', 'easy', 'normal', 'hard', 'nightmare'];
  var LEVEL_NAMES = { maggot: '！？蛆蛆？！', easy: '簡單', normal: '普通', hard: '困難', nightmare: '夢魘' };
  var CLOSE_FN = ['q', 'e', 'c', 'sprint', 'switch', 'map', 'random'];      // close 的第二個參數：前六個照 server/priest.js 的 FN 0 ~ 5
  var MAX_LINE = 120, MAX_TOKENS = 6;
  var TOKEN = /^[A-Za-z0-9_\-\u3400-\u9fff\uff01\uff1f]{1,24}$/;

  var COMMANDS = [
    { id: 'help', zh: '說明', keys: ['幫助', '指令', '清單', 'list', 'commands', '?'], desc: '列出所有指令；後面接指令的名字就看那一條的用法。',
      args: [{ n: '指令', t: 'cmd', opt: true }], ex: ['help', 'help tp'], affects: false, others: 'no' },
    { id: 'god', zh: '無敵', keys: ['不會受傷', '不死', 'invincible', 'invulnerable'], desc: '自己不會受傷。不寫開關就是切換；重生之後還在，要自己關掉。',
      args: [{ n: '開關', t: 'enum', v: ['on', 'off'], opt: true }], ex: ['god', 'god off'], affects: true, others: 'no' },
    { id: 'hp', zh: '生命', keys: ['血量', '補血', 'health', 'heal'], desc: '把生命設成指定的數值（最多到生命上限）。不寫目標就是自己。',
      args: [{ n: '數值', t: 'int', min: 1, max: 99999 }, { n: '目標', t: 'player', opt: true }], ex: ['hp 250', 'hp 1 3'], affects: true, others: 'target' },
    { id: 'cd', zh: '冷卻歸零', keys: ['冷卻', '技能', 'cooldown', 'reset'], desc: '自己所有技能、投擲物的冷卻馬上歸零。',
      args: [], ex: ['cd'], affects: true, others: 'no' },
    { id: 'tp', zh: '傳送', keys: ['瞬移', '位置', '座標', 'teleport', 'move'], desc: '自己移到地圖上的座標（像素）。超出地圖會被拉回邊界裡。',
      args: [{ n: 'x', t: 'int', min: 0, max: 20000 }, { n: 'y', t: 'int', min: 0, max: 20000 }], ex: ['tp 400 300'], affects: true, others: 'no' },
    { id: 'char', zh: '換角色', keys: ['角色', '變身', 'character', 'switch'], desc: '馬上換成另一個角色。不寫目標就是自己——換掉神父之後就不能再下指令，要回大廳選回來。',
      args: [{ n: '角色', t: 'char' }, { n: '目標', t: 'player', opt: true }], ex: ['char vampire 2', 'char lich'], affects: true, others: 'target' },
    { id: 'bot', zh: '新增電腦', keys: ['電腦', '對手', '機器人', 'bots', 'add', 'npc'], desc: '放電腦進場：角色（random = 隨機）、數量（1 ~ 8）、難度（maggot、easy、normal、hard、nightmare）。',
      args: [{ n: '角色', t: 'botchar', opt: true, def: 'random' }, { n: '數量', t: 'int', min: 1, max: 8, opt: true, def: 1 }, { n: '難度', t: 'level', opt: true, def: 'normal' }],
      ex: ['bot', 'bot vampire 3 hard', 'bot random 5 nightmare'], affects: true, others: 'room' },
    { id: 'freeze', zh: '電腦停住', keys: ['停住', '不動', '凍結', '暫停', 'stop', 'pause'], desc: '所有電腦（對手、喪屍、召喚物、Boss）停在原地不動，還是打得到。不寫開關就是切換。',
      args: [{ n: '開關', t: 'enum', v: ['on', 'off'], opt: true }], ex: ['freeze', 'freeze off'], affects: true, others: 'room' },
    { id: 'kill', zh: '擊殺', keys: ['殺', '死亡', '打倒', 'slay', 'die'], desc: '指定的對象馬上倒下：玩家編號、bots（所有電腦）或 all（自己以外的所有人）。',
      args: [{ n: '目標', t: 'target' }], ex: ['kill 3', 'kill bots', 'kill all'], affects: true, others: 'target' },
    { id: 'clear', zh: '清場', keys: ['清除', '清空', '移除', 'remove', 'clean'], desc: '場上的電腦、喪屍、召喚物全部收掉。真人不受影響。',
      args: [], ex: ['clear'], affects: true, others: 'room' },
    { id: 'wave', zh: '跳波次', keys: ['波', '喪屍', '屍潮', 'zombie', 'horde'], desc: '喪屍模式直接跳到第幾波開始前。別的模式不能用。',
      args: [{ n: '第幾波', t: 'int', min: 1, max: 999 }], ex: ['wave 10'], affects: true, others: 'room' },
    { id: 'boss', zh: 'Boss 階段與生命', keys: ['魔王', '階段', '血量', 'phase', 'health'], desc: 'Boss 模式：phase 直接進入第幾階段（從 1 算），hp 把 Boss 的生命設成幾成（1 ~ 100）。別的模式不能用。',
      args: [{ n: '項目', t: 'enum', v: ['phase', 'hp'] }, { n: '數值', t: 'int', min: 1, max: 100 }], ex: ['boss phase 2', 'boss hp 50'], affects: true, others: 'room' },
    { id: 'map', zh: '換地圖', keys: ['地圖', '場地', 'level', 'stage'], desc: '馬上換到指定的地圖，重新開始一局。地圖固定的模式不能用。',
      args: [{ n: '地圖', t: 'map' }], ex: ['map base'], affects: true, others: 'room' },
    { id: 'end', zh: '結束', keys: ['結束對戰', '結算', '收場', 'finish', 'stop'], desc: '這一局馬上結束，進結算畫面。',
      args: [], ex: ['end'], affects: true, others: 'room' },
    { id: 'phase2', zh: '進入第二階段', keys: ['第二階段', '震怒之日', '保存', 'dies', 'irae', 'wrath'], desc: '自己直接進入第二階段（「震怒之日」）。已經在第二階段就沒有作用。',
      args: [], ex: ['phase2'], affects: true, others: 'no' },
    { id: 'close', zh: '關閉功能', keys: ['Close', '關閉', '釘', '封鎖', 'disable', 'lock'], desc: '指定關閉某人的一項功能（照 Close 的秒數）：q、e、c、sprint 衝刺、switch 換武器、map 小地圖與隊友標示；不寫或 random = 隨機。',
      args: [{ n: '目標', t: 'player' }, { n: '功能', t: 'enum', v: CLOSE_FN, opt: true, def: 'random' }], ex: ['close 3 sprint', 'close 2'], affects: true, others: 'target' }
  ];
  var BY = Object.create(null), ALIAS = Object.create(null);      // 沒有原型的表：'__proto__'、'constructor' 這種字查不到東西
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  COMMANDS.forEach(function (c) { BY[c.id] = c; ALIAS[c.id] = c.id; ALIAS[c.zh.replace(/\s+/g, '')] = c.id; });

  function fail(msg) { return { ok: false, error: msg }; }
  function usage(c) {
    return c.id + c.args.map(function (a) { return ' ' + (a.opt ? '[' : '<') + a.n + (a.opt ? ']' : '>'); }).join('');
  }
  // 一個參數。ctx = { chars: 角色 id → true, maps: 地圖 id → true }（沒給就只檢查樣子，名單由伺服器再查一次）
  function arg(a, s, ctx) {
    var n;
    switch (a.t) {
      case 'int':
        if (!/^-?\d{1,6}$/.test(s)) return fail('「' + a.n + '」要是整數');
        n = parseInt(s, 10);
        if (n < a.min || n > a.max) return fail('「' + a.n + '」要在 ' + a.min + ' ~ ' + a.max + ' 之間');
        return { ok: true, v: n };
      case 'player':
        if (!/^\d{1,2}$/.test(s) || +s < 1 || +s > 64) return fail('「' + a.n + '」要是玩家編號（計分板上的號碼）');
        return { ok: true, v: +s };
      case 'target':
        s = s.toLowerCase();
        if (s === 'all' || s === 'bots') return { ok: true, v: s };
        if (!/^\d{1,2}$/.test(s) || +s < 1 || +s > 64) return fail('「' + a.n + '」要是玩家編號、bots 或 all');
        return { ok: true, v: +s };
      case 'enum':
        s = s.toLowerCase();
        if (a.v.indexOf(s) < 0) return fail('「' + a.n + '」只能是 ' + a.v.join('、'));
        return { ok: true, v: s };
      case 'level':
        s = s.toLowerCase();
        if (LEVELS.indexOf(s) < 0) return fail('「' + a.n + '」只能是 ' + LEVELS.join('、'));
        return { ok: true, v: s };
      case 'char': case 'botchar': case 'map':
        s = s.toLowerCase();
        if (!/^[a-z0-9_]{1,24}$/.test(s)) return fail('「' + a.n + '」的寫法不對');
        if (a.t === 'botchar' && s === 'random') return { ok: true, v: s };
        if (ctx) { var list = a.t === 'map' ? ctx.maps : ctx.chars; if (list && !own(list, s)) return fail('沒有「' + s + '」這個' + (a.t === 'map' ? '地圖' : '角色')); }
        return { ok: true, v: s };
      case 'cmd':
        s = s.toLowerCase();
        if (typeof ALIAS[s] !== 'string') return fail('沒有「' + s + '」這個指令');
        return { ok: true, v: ALIAS[s] };
    }
    return fail('不認得的參數');
  }
  /*
   * 把一行字拆成 { ok, id, args: { 參數名字: 值 }, list: [值…], key }；不合規定就 { ok: false, error }。
   * key = 整理過的寫法（「再按一次 Enter 確認」時比對是不是同一條）。這裡只做字串比對和數字換算。
   */
  function parse(line, ctx) {
    if (typeof line !== 'string') return fail('格式不正確');
    line = line.replace(/\s+/g, ' ').trim();
    if (!line) return fail('沒有輸入指令');
    if (line.length > MAX_LINE) return fail('指令太長');
    var tk = line.split(' '), i;
    if (tk.length > MAX_TOKENS) return fail('參數太多');
    for (i = 0; i < tk.length; i++) if (!TOKEN.test(tk[i]) && !(i === 1 && tk[i] === '?')) return fail('有不能用的字：只能用字母、數字、中文、- 和 _');
    var id = ALIAS[tk[0].toLowerCase()] || ALIAS[tk[0]];
    if (typeof id !== 'string') return fail('沒有「' + tk[0] + '」這個指令，打 help 看清單');
    var c = BY[id], args = {}, list = [];
    if (tk.length - 1 > c.args.length) return fail('參數太多。用法：' + usage(c));
    for (i = 0; i < c.args.length; i++) {
      var a = c.args[i], s = tk[i + 1];
      if (s === undefined) {
        if (!a.opt) return fail('少了「' + a.n + '」。用法：' + usage(c));
        args[a.n] = a.def === undefined ? null : a.def; list.push(args[a.n]);
        continue;
      }
      var r = arg(a, s, ctx);
      if (!r.ok) return r;
      args[a.n] = r.v; list.push(r.v);
    }
    return { ok: true, id: id, cmd: c, args: args, list: list, key: id + ' ' + list.join(' ') };
  }
  // 參考書的搜尋：中文、英文、關鍵字、說明裡有這些字就算（空白分開的每一個字都要有）
  function search(q) {
    q = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!q) return COMMANDS.slice();
    var words = q.split(' ');
    return COMMANDS.filter(function (c) {
      var hay = (c.id + ' ' + c.zh + ' ' + c.keys.join(' ') + ' ' + c.desc + ' ' + c.ex.join(' ')).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    });
  }
  // Tab 補完：回傳這一行最後一個字可以補成哪些（照字母排）。ctx 同 parse
  function complete(line, ctx) {
    line = String(line || '').replace(/^\s+/, '');
    var tk = line.split(/\s+/), last = tk[tk.length - 1].toLowerCase(), pool = [], c;
    if (tk.length <= 1) pool = COMMANDS.map(function (x) { return x.id; });
    else {
      c = BY[ALIAS[tk[0].toLowerCase()] || ALIAS[tk[0]]];
      var a = c && c.args[tk.length - 2];
      if (!a) return [];
      if (a.t === 'enum') pool = a.v.slice();
      else if (a.t === 'level') pool = LEVELS.slice();
      else if (a.t === 'cmd') pool = COMMANDS.map(function (x) { return x.id; });
      else if (a.t === 'target') pool = ['all', 'bots'];
      else if ((a.t === 'char' || a.t === 'botchar') && ctx && ctx.chars) pool = Object.keys(ctx.chars).concat(a.t === 'botchar' ? ['random'] : []);
      else if (a.t === 'map' && ctx && ctx.maps) pool = Object.keys(ctx.maps);
    }
    return pool.filter(function (s) { return s.indexOf(last) === 0; }).sort();
  }

  return { COMMANDS: COMMANDS, byId: BY, LEVELS: LEVELS, LEVEL_NAMES: LEVEL_NAMES, CLOSE_FN: CLOSE_FN, MAX_LINE: MAX_LINE, parse: parse, usage: usage, search: search, complete: complete };
});
