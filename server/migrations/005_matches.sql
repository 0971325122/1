-- 005：比賽紀錄（每場結算寫一筆）
CREATE TABLE matches (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  room          TEXT    NOT NULL,
  mode          TEXT    NOT NULL,
  map           TEXT    NOT NULL,
  reason        TEXT    NOT NULL,               -- time 時間到 | score 達到擊殺上限 | sequence 完成武器序列
  duration      INTEGER NOT NULL,
  ended_at      INTEGER NOT NULL,
  winner_id     INTEGER REFERENCES players(id), -- 沒有登記資料的玩家獲勝時是 NULL
  winner_name   TEXT,
  players       TEXT    NOT NULL                -- JSON：[{ name, kills, deaths }]
);
CREATE INDEX matches_ended_at ON matches (ended_at);
