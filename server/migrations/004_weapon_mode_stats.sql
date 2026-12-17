-- 004：武器統計（使用次數、擊殺數）與各遊戲模式成績
CREATE TABLE weapon_stats (
  player_id INTEGER NOT NULL REFERENCES players(id),
  weapon    TEXT    NOT NULL,                   -- 武器、技能或投擲物的 id
  kills     INTEGER NOT NULL DEFAULT 0,
  uses      INTEGER NOT NULL DEFAULT 0,         -- 開火、揮擊、施放或投擲的次數
  PRIMARY KEY (player_id, weapon)
);
CREATE TABLE mode_stats (
  player_id  INTEGER NOT NULL REFERENCES players(id),
  mode       TEXT    NOT NULL,
  kills      INTEGER NOT NULL DEFAULT 0,
  deaths     INTEGER NOT NULL DEFAULT 0,
  matches    INTEGER NOT NULL DEFAULT 0,
  wins       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, mode)
);
