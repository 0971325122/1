-- 006：經驗值與解鎖項目。舊的統計資料列自動得到 xp = 0。
ALTER TABLE player_stats ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
CREATE TABLE unlocks (
  player_id   INTEGER NOT NULL REFERENCES players(id),
  item        TEXT    NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, item)
);
