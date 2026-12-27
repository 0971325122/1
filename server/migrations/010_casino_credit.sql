-- 010：賭場的信用與欠債（V0.56 第 6 批）。credit 在 009 就有了，這裡補上欠債、經理記恨、寫入的先後（rev：比較舊的不會蓋掉比較新的）。
--      total 從這一版起是「每一趟淨賺的總和」，可以是負的；best 是一趟最多淨賺多少。
ALTER TABLE casino_members ADD COLUMN debt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE casino_members ADD COLUMN grudge INTEGER NOT NULL DEFAULT 0;
ALTER TABLE casino_members ADD COLUMN rev INTEGER NOT NULL DEFAULT 0;
