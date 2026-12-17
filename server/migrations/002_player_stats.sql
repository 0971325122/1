-- 002：玩家統計（總擊殺、總死亡、最高連殺、遊玩時間、場數、勝場）。K/D 由擊殺與死亡即時算出，不另外存。
CREATE TABLE player_stats (
  player_id    INTEGER PRIMARY KEY REFERENCES players(id),
  kills        INTEGER NOT NULL DEFAULT 0,
  deaths       INTEGER NOT NULL DEFAULT 0,
  best_streak  INTEGER NOT NULL DEFAULT 0,
  play_seconds INTEGER NOT NULL DEFAULT 0,
  matches      INTEGER NOT NULL DEFAULT 0,
  wins         INTEGER NOT NULL DEFAULT 0
);
