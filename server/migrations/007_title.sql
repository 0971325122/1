-- 007：玩家選用的稱號（只是顯示用，沒有任何戰鬥效果）。舊玩家自動得到空字串 = 不顯示稱號。
ALTER TABLE players ADD COLUMN title TEXT NOT NULL DEFAULT '';
