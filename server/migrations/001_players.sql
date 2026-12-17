-- 001：玩家基本資料（最早的資料結構：只有識別 ID 與名稱）
-- V0.1 沒有資料庫，玩家的暱稱只存在瀏覽器裡；V0.2 第一次連線時會用那個暱稱建立這筆資料。
CREATE TABLE players (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  pid         TEXT    NOT NULL UNIQUE,          -- 公開的玩家識別 ID
  token_hash  TEXT    NOT NULL,                 -- 只有本人瀏覽器知道的金鑰（只存雜湊值，沒有密碼）
  name        TEXT    NOT NULL,
  created_at  INTEGER NOT NULL,
  last_seen   INTEGER NOT NULL
);
