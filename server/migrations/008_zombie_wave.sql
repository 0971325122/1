-- 008：喪屍模式（V0.9）。每位玩家撐到的最高波數（排行榜多一欄），比賽紀錄多記這一場撐到第幾波（其他模式是 0）。
ALTER TABLE player_stats ADD COLUMN best_wave INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN wave INTEGER NOT NULL DEFAULT 0;
