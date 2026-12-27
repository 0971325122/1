-- 012：賭場的線索、舊硬幣、保管箱裡的東西、還沒贖的抵押（V0.58）。一段 JSON（格式在 server/nook.js 的 dump）；空字串 = 沒有。
ALTER TABLE casino_members ADD COLUMN nook TEXT NOT NULL DEFAULT '';
