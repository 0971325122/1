-- 003：玩家裝備配置（多組可命名的預設）。data 是 JSON：主武器、副武器、三個技能、投擲物、頭部／身體／特殊裝備。
CREATE TABLE loadouts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id  INTEGER NOT NULL REFERENCES players(id),
  slot       INTEGER NOT NULL,                  -- 第幾組（0 起算）
  name       TEXT    NOT NULL,
  data       TEXT    NOT NULL,
  uses       INTEGER NOT NULL DEFAULT 0,        -- 用這組進入對戰的次數（用來算最常使用的配置）
  updated_at INTEGER NOT NULL,
  UNIQUE (player_id, slot)
);
-- 舊欄位一律保留，只新增欄位；沒有這個欄位的舊玩家自動得到預設值 0（第一組）
ALTER TABLE players ADD COLUMN active_loadout INTEGER NOT NULL DEFAULT 0;
