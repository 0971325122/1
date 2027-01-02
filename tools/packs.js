'use strict';
/*
 * PIXEL ARENA - 前端程式分成哪幾包（V0.74）。tools/build-web.js 照這份打包，public/js/packs.js 照打包結果載，server/index.js 送。
 * 檔案清單和先後一律以 public/index.html 為準；這裡只寫「哪些不要一開始就載」。沒寫到的檔案自動歸進一開始就載的兩包，所以加新檔案不會漏、只是會早點載。
 *   core     大廳要用的：共用設定、角色圖、音效、連線、大廳、選角（index.html 裡 BATTLE_FROM 之前的）
 *   battle   對戰共用的（BATTLE_FROM 之後的）
 *   MODES    某個模式才用得到的：{ 包名: { modes: 哪幾個模式, js: 檔案 } }
 *   CHARS    某個角色才用得到的：{ 角色 id: { px: 算角色圖的檔案（背景執行緒也要用，所以一個一個放）, fx: 其他畫面 } }；with = 還要哪個角色的那一包
 * 要放進 MODES、CHARS 的檔案，別的地方用它之前都要先檢查有沒有（if (PA.某某)）；game.js 開頭抓著不放的那幾個，要加進 game.js 的 late()。
 */
const S = (...a) => a.map((n) => '/shared/' + n + '.js'), J = (...a) => a.map((n) => 'js/' + n + '.js');
module.exports = {
  BATTLE_FROM: 'js/gilded.js',
  MODES: {
    casino: { modes: ['casino'], js: S('casinomore', 'casinofloors', 'casino', 'lounge', 'nuo', 'cue', 'nook', 'gamble', 'cheat', 'knack').concat(J('casinoartmore', 'loungeart', 'casinoart', 'casinofolk', 'nooklines', 'nookpaper', 'nookscene', 'nook', 'loungelines',
      'loungepaper', 'loungescene', 'loungeplay', 'nuo', 'lounge', 'casinotalk', 'casinocrowd', 'casinosound', 'casinolight', 'casinolaw', 'pitart', 'pit', 'pitscene', 'cheatart', 'cheat', 'knack', 'casino')) },
    story: { modes: ['story'], js: J('garrison', 'frontier', 'tableau', 'vista', 'closeup', 'molt', 'shrineart', 'shrinefolk', 'shrine', 'kannaart', 'kanna', 'story') },
    xmas: { modes: ['heist'], js: J('yuletown', 'heistart', 'heist') },
    boss: { modes: ['boss'], js: J('bossview') }
  },
  CHARS: {
    dullahan: { px: J('rider'), fx: J('wildhunt') },
    succubus: { px: J('lilim'), fx: J('allure') },
    marksman: { px: J('marksman'), fx: J('devilshot') },
    skinwalker: { px: [], fx: J('guise') },
    serpent: { px: J('serpent', 'serpentstand'), fx: J('tailart', 'leviathan') },
    yulefiend: { px: J('yulefiend'), fx: J('yulenight') },
    miko: { px: J('miko'), fx: J('kagura') },
    fortuna: { px: J('fortuna'), fx: J('fortunabust', 'fateart', 'destiny') },
    phantom: { px: J('phantom'), fx: J('phantomart', 'masque') },
    goliath: { px: [], fx: J('goliathart', 'colossus') },
    paragon: { px: [], fx: J('titanart', 'titan'), with: 'goliath' },
    conductor: { px: J('maestro'), fx: J('ensembleart', 'score', 'ensemble') },
    banshee: { px: J('banshee'), fx: J('verso', 'elegy') },
    happyrose: { px: J('rose'), fx: J('bloom') },
    lindworm: { px: J('wyrm'), fx: J('wyrmfx') },
    hound: { px: J('hound'), fx: J('kennel') },
    lunarknight: { px: J('lunar'), fx: J('moonlit') },
    imperial: { px: J('imperial'), fx: J('bulwark') },
    ruyi: { px: J('ruyi'), fx: J('qin') },
    damagecontrol: { px: J('coif'), fx: J('minilove') },
    blade: { px: [], fx: J('realm') },
    priest: { px: J('priest'), fx: J('liturgy') },
    brandmgr: { px: J('knight'), fx: J('gilded') }
  }
};
