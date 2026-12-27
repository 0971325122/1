-- 011：賭場的千術熟練度（V0.57）。{ 招式: 點數 } 的 JSON；空字串 = 沒練過。
ALTER TABLE casino_members ADD COLUMN knack TEXT NOT NULL DEFAULT '';
