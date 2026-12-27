-- 009：賭場（V0.56）。會員等級（0 = 還沒註冊）、信用（賭局做好之後才會用到）、離場時最多帶走多少籌碼、一共帶走多少。
CREATE TABLE casino_members (
  player_id INTEGER PRIMARY KEY REFERENCES players(id),
  level INTEGER NOT NULL DEFAULT 0,
  credit INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
