# PIXEL ARENA

多人即時 PvP 像素風戰鬥遊戲（Node + socket.io）。從 V0.3 之後主要在這個資料夾開發，不再由雲端做好壓縮檔再套進來。

## 沿革

- V0.1、V0.2、V0.2.1（手機觸控）、V0.2.2（單機模式，網址加 `/?solo`）、V0.3（技能跟著武器走，commit `335a69b`）。
- 以上都是雲端做好壓縮檔後套進 repo。
- V0.4（角色系統；處刑可以提早放開、可以取消）：第一個直接在這個資料夾開發的版本。
- V0.4.1：測試用角色「利刃」（預設關閉）。已 commit（`2d662ce`），V0.4.1、V0.4.2 都已 push 部署。
- V0.5：正式角色「吸血鬼」（`VERSION` 0.5.0）。已 commit（`68e0ac7`）並 push，2026-12-19 部署到 Render（`/healthz` 回報 0.5.0，主頁、`/?solo` 都開得起來）。
- V0.5.1：吸血鬼的減益間隔 7 → 11 秒（`VERSION` 0.5.1）。已 commit 並 push（2026-12-19）。
- V0.5.4：吸血鬼的飛行「紅翼蝠王」（空白鍵）和專屬武器「利爪」（`VERSION` 0.5.4）。已 commit 並 push（2026-12-19，和 V0.5.3 同一個 commit）。
- V0.5.3：吸血鬼的優雅的晚宴加強、沒造成傷害改成掉階（`VERSION` 0.5.3）。沒有單獨部署，和 V0.5.4 一起 commit、push。
- V0.5.2：吸血鬼擊殺回血、永恆血夜期間減傷（`VERSION` 0.5.2）。已 commit 並 push（2026-12-19）。
- V0.6：正式角色「溫迪戈」（`VERSION` 0.6.0）。已 commit（`54735d9`）並 push，2026-12-19 部署到 Render（`/healthz` 回報 0.6.0，主頁、`/?solo` 都開得起來）。
- V0.7：核心系統改成以角色為主（`VERSION` 0.7.0）。沒有單獨部署，和 V0.7.1 一起 commit（`62dd108`）、push。
- V0.7.1：吸血鬼更新，兩把武器（利爪、新的遠程「夜宴」，按 1、2 切換），技能跟著武器（`VERSION` 0.7.1）。使用者同意後和 V0.7 一起 commit（`62dd108`）並 push，2026-12-19 部署到 Render。`/healthz` 回報 0.7.1；主頁、`/?solo` 回 200，內容和本機一樣（用 curl 檢查，沒有開瀏覽器）。
- V0.7.2：溫迪戈更新：舉盾 220°、新被動「無止境的飢餓」（吃掉 3／5／9／14 人逐級成長）、E 主動食人巫術、C 超速進擊（`VERSION` 0.7.2）。使用者同意後 commit（`bc987c6`）並 push，2026-12-19 部署到 Render。`/healthz` 回報 0.7.2；主頁、`/?solo` 回 200，線上的 14 個靜態檔（index.html、shared、js、css）和本機一樣（用 Node 抓下來比對，沒有開瀏覽器）。

- V0.8：正式角色「巫妖」（`VERSION` 0.8.0）。使用者說「部署 V0.8」後 commit（`bdf8f44`）並 push，2026-12-19 部署到 Render。`/healthz` 回報 0.8.0；主頁、`/?solo` 回 200，線上的 23 個靜態檔（index.html、css、js、shared）和本機一樣（用 Node 抓下來比對，沒有開瀏覽器）。這一行是部署後才補的，和 V0.8.1 一起 push。
- V0.8.1：吸血鬼與溫迪戈平衡調整（`VERSION` 0.8.1）：溫迪戈舉盾 180°、只擋普攻和子彈，毀滅之戟加大加長；吸血鬼利爪削弱、夜宴的 E「血液擴散」、掉階 10 秒、減益 14 秒、第四階段「杯中滿溢」（硬血甲冑、硬血長矛、R 開幕）。需求沒寫的數字列給使用者確認，使用者回「照這版定」（2026-12-19）；使用者同意後 commit（`06bc724`）並 push，2026-12-19 部署到 Render。`/healthz` 回報 0.8.1；主頁、`/?solo`、`/solo/sim.js` 回 200，線上的 23 個靜態檔（index.html、css、js、shared）和 commit 裡的一樣（用 Node 抓下來比對，沒有開瀏覽器）。這一行是部署後才補的，和 V0.9 一起 push。
- V0.9：新模式「喪屍模式」（合作 PvE、無盡波次；`VERSION` 0.9.0）。需求沒寫的數字列給使用者，使用者回「照這版定」；使用者說「PUSH」後 commit（`9ce85b4`）並 push，2026-12-19 部署到 Render。`/healthz` 回報 0.9.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js` 回 200，線上的 23 個靜態檔（index.html、css、js、shared）和 commit 裡的一樣，`/api/leaderboard?sort=wave` 回應正常（用 Node 抓下來比對，沒有開瀏覽器）。這一行是部署後才補的，和 V0.9.1 一起 push。
- V0.9.1：測試用角色「食腐者之王」（稱號「戰爭之神」；`VERSION` 0.9.1）。和利刃同一個開關、預設關閉。需求沒寫的數字列給使用者（`CHANGELOG.md` 的 V0.9.1 最後），使用者回「照定」（2026-12-19）；使用者說「Push」後 commit（`cd6ee1b`）並 push，2026-12-19 部署到 Render。`/healthz` 回報 0.9.1、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 23 個靜態檔（index.html、css、js、shared）和 commit 裡的一樣（用 Node 抓下來比對，沒有開瀏覽器）。部署結果是部署後才補的，只改在本機、還沒 push。
- V0.9.2：角色「狼之時刻」（`VERSION` 0.9.2）——先做成測試用角色（和利刃同一個開關、預設關閉），之後會轉成正式角色。在分支 `claude/wolf-hour-c48fde`（worktree）製作，從 main 的 V0.9.1（`cd6ee1b`）開始（同一時間另一個對話在主資料夾做測試角色「血宴君王」，要併在狼之時刻後面；角色編號、武器代號、旗標位元、版本號可能撞在一起，我用掉的列在下面「角色「狼之時刻」」那一節）。需求沒寫的數字和細節（`CHANGELOG.md` 的 V0.9.2 最後）列給使用者後，使用者回「照定」（2026-12-22），**已確認**；commit 是 `15ba8d0`（角色本體）和 `ccfc1b8`（確認的紀錄）。使用者說「push」，問過要推到哪裡後選「推到 main 並部署」：2026-12-22 把這兩個 commit 快轉推到 GitHub 的 main（`cd6ee1b` → `ccfc1b8`），部署到 Render。`/healthz` 回報 0.9.2、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js` 回 200，線上的 24 個靜態檔（index.html、css、js、shared；多了 `tall.js`）和 commit 裡的一樣，`/api/leaderboard?sort=wave` 回應正常（用 Node 抓下來比對，沒有開瀏覽器）；線上問 `caps` 回 `testChars: false`（預設看不到測試角色）、`codeSet: true`。推的時候沒有動主資料夾的本機 main（當時還停在 `cd6ee1b`、另一個對話正在用）。這一句是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.9.3：狼之時刻的 48×48 角色圖重畫成俯視（`VERSION` 0.9.3）。V0.9.2 部署後使用者說「重畫人物，應該為俯視角」（2026-12-22）——V0.9.2 的圖是從斜上方看的全身，改成和其他角色一樣從正上方看；只改畫面，規則、數值、協定沒變。在同一個分支 `claude/wolf-hour-c48fde` 上做，commit 是 `2fe2d45`，接在 `8021beb`（V0.9.2 部署紀錄的文件 commit，還沒 push）後面。這一版製作端定的細節（大小、位置、顏色，`CHANGELOG.md` 的 V0.9.3 最後 6 條）連同預覽圖列給使用者後，使用者回「可以」（2026-12-22），**已確認**（確認的紀錄是 `a938d00`）。接著問使用者要不要推到 main 部署，使用者回「是」：2026-12-22 把分支上的 `8021beb`、`2fe2d45`、`213b2a5`、`a938d00` 快轉推到 GitHub 的 main（`ccfc1b8` → `a938d00`），部署到 Render。`/healthz` 回報 0.9.3、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js` 回 200，線上的 24 個靜態檔（index.html、css、js、shared）和 commit 裡的一樣，`/api/leaderboard?sort=wave` 回應正常（用 Node 抓下來比對，沒有開瀏覽器）；線上問 `caps` 回 `testChars: false`（預設看不到測試角色）、`codeSet: true`。推之前在分支上重跑 `test/v092-wolf.js`（27 項）和前端煙霧測試（69 項）都過，整套沒有重跑（上一次整套是在 `2fe2d45` 的程式上跑的，之後只改了文件）。推的時候沒有動主資料夾的本機 main。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。另一個對話的「血宴君王」原本也用 0.9.2，併進來時版本號要再往後排。
- V0.9.4：測試用角色「血宴君王」（稱號「長夜之主」；`VERSION` 0.9.4）。和利刃同一個開關、預設關閉；之後要拿來當 Boss 模式的 Boss 的模板。由總指揮對話派工（需求在下面的「V0.9.4 需求」）。名稱和造型是自己的設計；需求沒寫的數字和改過的名稱列在 `CHANGELOG.md` 的 V0.9.4 最後；列給使用者後，使用者回「照這版，可以部署」（2026-12-22），**已確認**。原本寫成 V0.9.2、在主資料夾（本機 main，停在 `cd6ee1b`）製作；要部署時 GitHub 的 main 已經有狼之時刻的 V0.9.2、V0.9.3，所以 rebase 接在 `a938d00` 後面、改成 V0.9.4，編號重排（見下面「測試用角色「血宴君王」」那一節）。接上去時另外定的幾條（和狼之時刻互相作用的地方）部署時還沒確認；之後總指揮把重點列給使用者，使用者回「是」（2026-12-22，和 V0.9.5 的合併一起問的），**已確認**。commit `ba80e00`，2026-12-22 push、部署到 Render：`/healthz` 回報 0.9.4、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 24 個靜態檔（index.html、css、js、shared）和 commit 裡的一樣，`/solo/sim.js` 裡有血宴君王和狼之時刻的程式（用 Node 抓下來比對，沒有開瀏覽器看線上）。部署結果這一句是部署後才補的，只 commit 在本機、還沒 push。版本號：部署後總指揮提醒 0.9.4 原本是品牌經理預定的，使用者一度回「血宴君王改號」；動手前查到品牌經理的分支（`claude/brand-manager-bd0f65`）已經自己改成 0.9.5 並把 main 併進去，問過使用者後選「維持 0.9.4」（2026-12-22），沒有改號、沒有再部署。
- V0.9.5：測試用角色「品牌經理」＋食腐者之王的角色圖和全部特效重做（`VERSION` 0.9.5）。兩件事原本各自在分支上做（品牌經理：`claude/brand-manager-bd0f65`，從 `8021beb` 開始；食腐者之王重做：`claude/carrion-redraw` 的 `9b5aae9`，從 `a938d00` 開始，只改畫面），由「總指揮」對話派工、驗收。總指揮把三份「製作端定的」的重點列給使用者（品牌經理 19 條、食腐者之王重做 10 條、血宴君王接在狼之時刻後面時定的互動規則；列的是重點，不是逐條全文），問「以上都照這版定，並把食腐者之王和品牌經理合併、部署成 0.9.5 嗎？」，使用者回「是」（2026-12-22）——三份都**已確認**，並且同意這一次合併、push、部署（只限 0.9.5 這一次）。合併在品牌經理的 worktree 裡做：先把分支上的 0.9.4 全部改成 0.9.5，再依序併進 GitHub 的 main（`ba80e00`：V0.9.3、V0.9.4）、`claude/carrion-redraw`、主資料夾本機 main 上沒推的兩個文件 commit（`dbba4e3`、`b3a1954`）、狼之時刻分支上沒推的 `d11f865`。已上線的編號都不動，品牌經理排到後面（角色 11、武器代號 56 ~ 58）；合併時定的幾條（兩邊的東西碰在一起的地方）在 `CHANGELOG.md` 的 V0.9.5 最上面。合併後的 commit 是 `4307b76`。第一次 `git push origin HEAD:main` 被自動模式的安全檢查擋下（同意是總指揮轉述的）；回報後使用者直接在品牌經理的對話裡說「推上去並部署」（2026-12-22），才快轉推到 GitHub 的 main（`ba80e00` → `4307b76`），Render 部署 0.9.5。`/healthz` 回報 0.9.5、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 28 個靜態檔（index.html、css、js、shared；比 0.9.4 多 `knight.js`、`gilded.js`、`carrion.js`、`requiem.js`）和 commit 裡的一樣，`/solo/sim.js` 裡有四個測試角色的程式（用 Node 和 curl 抓下來比對，沒有開瀏覽器看線上）。推的時候沒有動主資料夾的本機 main（`b3a1954`）、`claude/wolf-hour-c48fde`（`d11f865`）、`claude/carrion-redraw`（`9b5aae9`）——它們都已經包含在 `4307b76` 裡，各自 `git merge --ff-only origin/main` 就會跟上。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.9.6：品牌經理的特效畫得太多、畫面會卡住的修正（`VERSION` 0.9.6）。V0.9.5 上線後使用者回報「品牌經理普攻和使用技能時都有概率讓螢幕卡死」（原話在下面的「V0.9.6 回報」）。**沒有重現「卡死」本身**（亂按四十幾分鐘的遊戲時間、真的瀏覽器一萬九千幀都沒有例外）；查到的是品牌經理一幀的繪圖指令是其他角色的好幾倍（平均五六千、最多三萬多），改成預先畫好、每幀只貼圖，降到十分之一左右；另外把畫面迴圈改成中途出錯也不會永遠停住。只改畫面，伺服器、規則、數值沒動。細節和「看起來的差別」6 條（**還沒跟使用者確認**）在 `CHANGELOG.md` 的 V0.9.6。在分支 `claude/brand-manager-bd0f65` 上做。commit `6f64b35`。回報後問使用者要不要部署，使用者回「是」（2026-12-22）：快轉推到 GitHub 的 main（`4307b76` → `6f64b35`，連同前一個只改文件的 `b6f277f`），Render 部署 0.9.6。`/healthz` 回報 0.9.6、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 28 個靜態檔和 commit 裡的一樣（抓下來比對，沒有開瀏覽器看線上）。**使用者還沒回報部署後還會不會卡。**這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.10：新模式「Boss 模式」（`VERSION` 0.10.0）：合作打倒 Boss「血宴君王」或「品牌經理」，單機和連線都能玩。由總指揮對話派工（需求在下面的「V0.10 需求」），在分支 `claude/boss-mode-d819ab`（worktree，從 `8e3dd4c` 開始）製作。使用者沒有寫規則和數字，全部是製作端定的，清單 21 條在 `CHANGELOG.md` 的 V0.10；列給使用者後，使用者回「照這版定」（2026-12-22），**已確認**（確認的紀錄是 `9bf2a77`）。commit 是 `4617024`。接著問使用者要不要推到 main 並部署，使用者回「可以」（2026-12-22）：快轉推到 GitHub 的 main（`6f64b35` → `9bf2a77`，連同只改文件的 `8e3dd4c`），Render 部署 0.10.0。`/healthz` 回報 0.10.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 29 個靜態檔（比 0.9.6 多 `bossview.js`）和 commit 裡的一樣，`/solo/sim.js` 裡有兩隻 Boss 的程式（用 Node 抓下來比對，沒有開瀏覽器看線上）。主資料夾本機 main 上的 `be3bb72`（只改文件）沒有帶進來：會衝突，而且同一件事 V0.9.5 合併時已經寫進來了；所以主資料夾的本機 main 不能直接快轉。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.10.1：品牌經理追加兩個被動和第二套主動技能（`VERSION` 0.10.1）。由總指揮對話派工（使用者 2026-12-22 在總指揮對話提出，原話在下面的「V0.10.1 需求」），在分支 `claude/brand-manager-bd0f65` 上做，先快轉到 `origin/main` 的 V0.10.0（`b60aae3`）再開始。追加：被動「約定之錘」（`relic`）、「保存神域的宣告」（`laststand`）、「釘的標記」、第二套技能組（X 換；Q 啟示、E 誓約、C 保存神域的宣告）。**原有的被動和技能沒有動。**Boss 版（`boss_brandmgr`）一開始照總指揮的交代維持原樣（commit `0b21c76`）；之後總指揮問使用者「新的被動和第二組技能，Boss 版也要加嗎？」，使用者回「Boss 版也要加」（2026-12-22，總指揮轉來的），所以**Boss 也加了**（第二個 commit，見 `git log`）：哪個階段用哪些招、數字怎麼調是製作端定的，勝率量過和原本差不多。血宴君王 Boss 不在範圍、沒有動。需求沒寫的細節和數字是製作端定的，35 條（玩家版 27 條、Boss 版 8 條）在 `CHANGELOG.md` 的 V0.10.1 最後；把重點和 Boss 改動前後的勝率列給使用者後，使用者回「照這版定」（2026-12-22，直接在品牌經理的對話裡說的），**已確認**（Boss 版的 commit 是 `93d1be5`）。確認的紀錄是 `e21bba5`。接著問使用者要不要推到 main 並部署，使用者回「push」（2026-12-22，直接在品牌經理的對話裡說的）：快轉推到 GitHub 的 main（`b60aae3` → `e21bba5`，四個 commit），Render 部署 0.10.1。`/healthz` 回報 0.10.1、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 29 個靜態檔和 `e21bba5` 裡的一樣，`/solo/sim.js` 裡有新的被動和技能的程式（用 Node 和 curl 抓下來比對，沒有開瀏覽器看線上）。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。第一個 commit 是 `0b21c76`。
- V0.10.2：測試用角色「食腐者之王」的角色圖從 48×48 升級到 64×64（`VERSION` 0.10.2）。另一個對話在 `claude/carrion-redraw` 做的，只改畫面（`server/` 沒動、協定沒變、沒有佔用編號）；使用者的原話、改了哪些、製作端定的 9 條（使用者已確認）都在 `CHANGELOG.md` 的 V0.10.2——那個對話沒有動 `CLAUDE.md`，這一行是杜拉罕的對話合併時補的，內容照 `CHANGELOG.md`、`git log` 和共用筆記。commit `db03e9b`（本體）、`5f86762`，2026-12-23 推到 GitHub 的 main 並部署；補這一行時問過線上的 `/healthz`，回報 0.10.2、資料庫結構版本 8。要注意的：`PA.Sprites.char()` 對食腐者之王回傳的是「用到哪一格才算哪一格」的東西（`lazy: true`，沒有 `sheet`；`sprites.js` 的 `lazySheet`），會直接拿 `ch.sheet` 畫任何角色的新程式要先看 `ch.lazy`；`render.js` 每一幀要叫一次 `PA.Sprites.tick()`。
- V0.11：正式角色「杜拉罕」（`VERSION` 0.11.0）：無頭騎士，高機動的突擊型近戰。由總指揮對話派工（使用者 2026-12-22 提出，原話在下面的「V0.11 需求」），在分支 `claude/dullahan-a9d0ce`（worktree，從 `claude/brand-manager-bd0f65` 的 `aa88089` 切出）製作。做到一半時 main 多了 V0.10.2，所以在這個分支把 `origin/main`（`5f86762`）併了進來（杜拉罕排在它後面，維持 0.11.0）——**這個分支現在可以直接快轉推到 main**。需求沒寫的細節和數字是製作端定的，21 條在 `CHANGELOG.md` 的 V0.11 最後；把 21 條列給使用者後，使用者回「照定」（2026-12-23，直接在杜拉罕的對話裡說的），**已確認**（確認的紀錄是 `6b58f9c`）。commit：`46872e6`（做到一半的）、`4f3aa74`（併入 V0.10.2）、`a4673bf`（完成）。接著問使用者「要把杜拉罕（V0.11）推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「是」（2026-12-23，直接在杜拉罕的對話裡說的）：快轉推到 GitHub 的 main（`5f86762` → `6b58f9c`，五個 commit），Render 部署 0.11.0。`/healthz` 回報 0.11.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 31 個靜態檔（index.html、css、js、shared；比 0.10.2 多 `rider.js`、`wildhunt.js`）和 `6b58f9c` 裡的一樣，`/solo/sim.js` 裡有杜拉罕的程式（用 Node 抓下來比對）；另外用瀏覽器開線上的 `/?solo`：角色清單是吸血鬼、溫迪戈、巫妖、杜拉罕，console 沒有錯誤（只開到大廳，沒有在線上打一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.12：正式角色「魅魔」（`VERSION` 0.12.0）：靠主動技能擊殺升階、兩個型態、兩套技能、新的共通狀態「魅惑」。使用者 2026-12-23 直接貼在魅魔的對話裡（原話在下面的「V0.12 需求」）；開始做沒多久使用者說「先暫停，讓杜拉罕做」，杜拉罕（V0.11）部署後回「繼續」才接著做。在分支 `claude/succubus-819672`（worktree；先把杜拉罕分支的 `0772a10` 併進來——`origin/main` 的 `6b58f9c` 再加一個只改文件的部署紀錄）製作。需求沒寫的細節和數字是製作端定的，34 條在 `CHANGELOG.md` 的 V0.12 最後；把重點 18 條連同角色圖的預覽（`docs/screenshot-v12-succubus.png`）列給使用者，問「這些細節照這版定嗎？」，使用者回「是」（2026-12-23），**已確認**。接著問「要 commit 並推到 main 部署嗎？」，使用者回「是」（2026-12-23，直接在魅魔的對話裡說的）：commit 後快轉推到 GitHub 的 main（連同合併杜拉罕的 merge commit `49a79db` 和它帶進來的兩個只改文件的 commit `72907ac`、`0772a10`）。commit 是 `dac5def`，2026-12-23 快轉推到 main（`6b58f9c` → `dac5def`），Render 部署 0.12.0。`/healthz` 回報 0.12.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 33 個靜態檔（index.html、css、js、shared；比 0.11 多 `lilim.js`、`allure.js`）和 commit 裡的一樣，`/solo/sim.js` 裡有魅魔的程式（用 Node 抓下來比對，沒有開瀏覽器看線上）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.13：新模式「劇本」，第一部《長冬》（`VERSION` 0.13.0），**整部做完，可以從頭玩到尾**（一個人、兩個人；連線、單機、觸控）。由總指揮對話派工，在分支 `claude/long-winter-996415`（worktree，從 `claude/succubus-819672` 的 `973d612` 切出，也就是線上的 V0.12 再加一個只改文件的 commit）製作。使用者一開始要求分階段做、先做開頭；第一階段驗收後在總指揮對話說「可以讓他開始第二與第三階段」，接著又說「連結局一起做」（都是 2026-12-23）。**需求在本機的 `docs/private/`，不進 git**。commit：`3d9c665` 第一階段（更早的一次帶著製作資料，沒有推出去過，已經重做乾淨）、`906db14` 第二天、`89ae84b` 第三天、`5994c80` 在瀏覽器玩過之後的修正、`5da34aa` 最後一場到收尾、`6cd5c58` 選「溫和」多一句提示；`39e1702` 只改測試用的假玩家，其他的（`7276fdd`、`725b381`、`a259ead`、部署後補紀錄的這一個）只改文件。`CLAUDE.md` 的這幾段都是問過使用者才寫的：第一階段時使用者回「加進去」；整部做完後問「要把它更新成整部做完，並 commit 在本機嗎？」，使用者回「更新」（都是 2026-12-23，直接在這個對話裡說的）。自己決定的細節一共 93 條，列給使用者了，使用者還沒對任何一條表示意見，**不要當成已確認**；使用者也還沒試玩。整部做完之後，使用者在總指揮對話要求「在開啟溫和後加一句“在特殊橋段時請依據引導進行選擇”」（2026-12-23），做在 `6cd5c58`。部署：總指揮轉述使用者說「可以部署」之後，製作端仍在這個對話裡問「要把《長冬》V0.13（含這句提示）推到 GitHub 的 main、部署到 Render，並在部署後把結果記進 CLAUDE.md（只 commit 在本機）嗎？」，使用者回「推上去並部署」（2026-12-23）：快轉推到 GitHub 的 main（`dac5def` → `6cd5c58`，11 個 commit），Render 部署 0.13.0。`/healthz` 回報 0.13.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 40 個靜態檔（index.html、css、js、shared；比 0.12 多 7 個：`story.css`、`frontier.js`、`garrison.js`、`vista.js`、前端和 `shared/` 的 `story.js`、`shared/pass.js`）和 commit 裡的一樣，`/solo/sim.js` 和這個 commit 打包出來的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）。另外用瀏覽器開線上的大廳（選「溫和」那一句會出現、切回「完整」就不見），連線版和單機版各開一場《長冬》，第一天早晨都演得起來，console 沒有錯誤（只看開頭，沒有在線上玩下去）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.14：《長冬》改成五天，**第一批做到第三天結束**（`VERSION` 0.14.0）。由總指揮對話派工（使用者 2026-12-23 要求，分兩批：先做第一批讓使用者試玩確認，再做後面的部分），在分支 `claude/long-winter-five-days-13bd94`（同一個 worktree，從 `f7cfec5` 切出）製作。沒有單獨部署，和 V0.15 一起 push。需求和自己決定的細節在本機的 `docs/private/`（製作筆記第 0 節），使用者都還沒確認。`CLAUDE.md` 的五天版段落是問過使用者才寫的，使用者回「更新」（2026-12-23，直接在這個對話裡說的）。commit 是 `bf8f371`（前面兩個 WIP：`9bcd443`、`72f3070`）。V0.13 就有的一個錯誤在這一版修了：正在搭話的那一位剛好離線時演出會中斷。
- V0.15：《長冬》五天版第二批，**第四天到結局接上，整部可以從頭玩到尾**（`VERSION` 0.15.0）。由總指揮對話派工（使用者 2026-12-23 說「可以第二批」），和 V0.14 在同一個分支 `claude/long-winter-five-days-13bd94`。commit：`c8a5172` 本體、`297b708` 動畫全部改成逐格的像素圖（使用者 2026-12-23 要求）、`6e7e93a` 收尾的平視畫面重畫成同一種畫風（使用者 2026-12-24 直接在這個對話裡要求）。自己決定的細節（兩批都是）在本機的製作筆記第 0 節，**使用者還沒確認**。製作端問要不要更新 `CLAUDE.md`，使用者回「更新並push」（2026-12-24，直接在這個對話裡說的）。快轉推到 GitHub 的 main（`6cd5c58` → `84e75ee`，11 個 commit，V0.14 和 V0.15 一起），Render 部署 0.15.0。`/healthz` 回報 0.15.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 42 個靜態檔（index.html、css、js、shared；比 0.13 多 `molt.js`、`tableau.js`）和 commit 裡的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；另外用瀏覽器開線上的單機版進《長冬》，看到第一天的標題就停了，沒有錯誤（沒有在線上玩下去）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.16：測試用角色「魔彈射手」（`VERSION` 0.16.0）：視線離開身體、在遠處畫法陣射擊的遠程角色，被動「契約漏洞」。和利刃同一個開關、預設關閉，調好平衡再轉正式。由總指揮對話派工（原話在下面的「V0.16 需求」），在分支 `claude/magic-marksman-5faa18`（worktree，從 `f7cfec5` 切出）製作；做完時把 `origin/main`（`84e75ee`，V0.15）和劇本分支上沒推的部署紀錄（`8592606`）併了進來，所以**這個分支可以直接快轉推到 main**。需求沒寫的細節是製作端定的，26 條在 `CHANGELOG.md` 的 V0.16 最後，**使用者已確認**（2026-12-24，列給使用者後回「照定」）。接著問使用者「要把魔彈射手（V0.16）推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「部署」（2026-12-24，直接在魔彈射手的對話裡說的）：快轉推到 GitHub 的 main（`84e75ee` → `8678a27`，14 個 commit，連同劇本分支上只改文件的 `8592606`），Render 部署 0.16.0。`/healthz` 回報 0.16.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 45 個靜態檔（index.html、css、js、shared；比 0.15 多 `marksman.js`、`hexart.js`、`devilshot.js`）和 `8678a27` 裡的一樣，`/solo/sim.js` 和這個 commit 打包出來的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`（預設看不到測試角色）、`codeSet: true`。另外用瀏覽器開線上的 `/?solo&test`，選魔彈射手進自由混戰、進入瞄準、畫了一個法陣，沒有錯誤（只試到這裡，沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.17：測試用角色「皮行者」（`VERSION` 0.17.0）：剝皮、穿上變成那個人、學舌、四足奔行、撕皮；為了讓「走路沒有腳步聲」能當破綻，**一般模式裡所有角色走路都有腳步聲了**。和利刃同一個開關、預設關閉。由總指揮對話派工（原話在下面的「V0.17 需求」），在分支 `claude/skinwalker-3d56c3`（worktree，從 `1a6b454` 切出，也就是線上的 V0.16 再加一個只改文件的 commit）製作，**可以直接快轉推到 main**。需求沒寫的細節是製作端定的，19 條在 `CHANGELOG.md` 的 V0.17；把其中影響較大的 10 條和腳步聲的做法列給使用者後，使用者回「照定」（2026-12-24，直接在皮行者的對話裡說的），**已確認**。接著問使用者「要把皮行者和全角色腳步聲（V0.17）推到 GitHub 的 main、部署到 Render 嗎？」，使用者回「推上去並部署」（2026-12-24，直接在皮行者的對話裡說的）：快轉推到 GitHub 的 main（`8678a27` → `3e4a639`，六個 commit），Render 部署 0.17.0。`/healthz` 回報 0.17.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 47 個靜態檔（index.html、css、js、shared；比 0.16 多 `skinwalker.js`、`guise.js`）和 commit 裡的一樣，`/solo/sim.js` 裡有皮行者的程式，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`（預設看不到測試角色）、`codeSet: true`。另外用瀏覽器開線上的 `/?solo&test`，選皮行者進自由混戰走了幾步，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句是部署後才補的，和 V0.17.1 一起 push。
- V0.17.1：腳步聲修正（`VERSION` 0.17.1）：V0.17 部署後在線上量到每秒 14 聲的上限被聽不見的遠處玩家占掉，人多時身邊的真人會漏掉腳步聲、像偽裝的皮行者。改成 170 px 以內每一步都響、聽不到的不算。只改前端。問使用者「要把腳步聲修正（V0.17.1）推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「推上去並部署」（2026-12-24，直接在皮行者的對話裡說的）：快轉推到 GitHub 的 main（`3e4a639` → `0d9aa7d`），Render 部署 0.17.1。`/healthz` 回報 0.17.1；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 47 個靜態檔和 commit 裡的一樣（用 Node 抓下來比對），`caps` 回 `testChars: false`；用瀏覽器開線上的 `/?solo&test` 走了幾步，沒有錯誤。這幾句是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.18：「魔彈射手」「皮行者」轉成正式角色（`VERSION` 0.18.0）。使用者在皮行者的對話裡要求「把魔彈射手和皮行者都改成正式角色」（2026-12-24），在分支 `claude/skinwalker-3d56c3` 上做，可以直接快轉推到 main。數值、技能、編號都沒動。製作端定的一條——Boss 模式的電腦隊友不用這兩個角色（量過，用了勝率會掉，`CHANGELOG.md` 的 V0.18）——列給使用者了，使用者沒有對這一條表示意見，**不要當成已確認**。問使用者「要把魔彈射手和皮行者轉正式的這一版（V0.18）推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「推上去並部署」（2026-12-24，直接在皮行者的對話裡說的）：快轉推到 GitHub 的 main（`0d9aa7d` → `979689b`，連同只改文件的 `a2fa03c`），Render 部署 0.18.0。`/healthz` 回報 0.18.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 47 個靜態檔和 commit 裡的一樣（用 Node 抓下來比對），`caps` 回 `testChars: false`；用瀏覽器開線上的 `/?solo`（沒開測試開關），選單有七個角色，選魔彈射手進得了自由混戰，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.19：測試用角色「環繞世界之蛇」（`VERSION` 0.19.0）：踹（踹到牆上）、巨尾（準心指哪裡、蛇尾從哪裡的地底砸下）、會自己長回來的巨獸鱗片。和利刃同一個開關、預設關閉。由總指揮對話派工（原話在下面的「V0.19 需求」），在分支 `claude/world-serpent-5f4adc`（worktree，從 `claude/skinwalker-3d56c3` 的 `396d09e` 切出，也就是線上的 V0.18 再加一個只改文件的 commit）製作，**可以直接快轉推到 main**。電腦對手不會用她、也選不到（見下面「V0.19 需求」最後的更正）。需求沒寫的細節是製作端定的，17 條在 `CHANGELOG.md` 的 V0.19；巨尾照使用者的要求重畫後，問「這版巨尾，加上我自己決定的 17 條細節，要照這版定嗎？」，使用者回「照定」（2026-12-24，直接在這個對話裡說的），**已確認**。接著問使用者「要把 V0.19 推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「部署」（2026-12-24，直接在這個對話裡說的）：推之前整套測試分組重跑，只剩 Windows 上已知的 3 項；快轉推到 GitHub 的 main（`979689b` → `5605f09`，七個 commit，連同只改文件的 `396d09e`），Render 部署 0.19.0。`/healthz` 回報 0.19.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 50 個靜態檔（index.html、css、js、shared；比 0.18 多 `serpent.js`、`tailart.js`、`leviathan.js`）和 commit 裡的一樣，`/solo/sim.js` 裡有這個角色的程式，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`（預設看不到測試角色）、`codeSet: true`。另外用瀏覽器開線上的 `/?solo&test`，換成環繞世界之蛇砸了一次巨尾，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.20：環繞世界之蛇的角色圖改成站著的 256×256（正面／背面／側面），碰撞體積跟著改（`VERSION` 0.20.0）。使用者的要求依序是「嘗試將角色外觀改為側視角」「加入正視與背視，像素畫為128*128，地圖我後面會改成適配新版的」「讓對話畫256*256，參考角色設定的年輕的嬌小少女畫，碰撞體積也要改」。只有這一個角色是站著的，**其他角色照舊俯視**（使用者沒有說要一起改）。在分支 `claude/serpent-side-view` 製作（`6d42ee7`）。製作端定的細節在 `CHANGELOG.md` 的 V0.20，列給使用者後回「照定」（2026-12-24），**已確認**。要注意的：受擊範圍在 `server/body.js`，角色資料寫 `stats.body` 才有（`r`／`from`／`to`／`half`／`flatR`／`walk`）；**之後新加「誰在範圍裡、打不打得到」的判定，要用 `closest`／`distTo`／`nearArc`／`nearLine`／`sweep`／`losTo`，不要直接拿 `q.x`、`q.y` 算**，不然打她的頭會沒反應；移動要用 `stepEq(p)`（走路半徑）。圖在 `public/js/serpentstand.js`（同一個檔案也是 Web Worker），4 個圖的像素 = 1 個世界像素；場上有她時主畫布的解析度會提高（`PA.View.res`），直接對主畫布 `setTransform` 的新程式要乘上它。問使用者「要把這版改成 0.20.0，推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「推上去並部署」（2026-12-24，直接在這個對話裡說的）：推之前整套測試分組重跑，只剩 Windows 上已知的 3 項；快轉推到 GitHub 的 main（`5605f09` → `2bde05b`，五個 commit），Render 部署 0.20.0。`/healthz` 回報 0.20.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 51 個靜態檔和 commit 裡的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`（預設看不到測試角色）、`codeSet: true`。另外用瀏覽器開線上的 `/?solo&test`，用測試指令換成環繞世界之蛇，站立圖正常、沒有錯誤（沒有在線上打完一場）。瀏覽器把畫面真正畫出來的時間另外量過（部署後在線上的單機版，1440×810 的畫布，畫完讀回一個像素）：中位數約 8 毫秒一幀、九成在 14 毫秒內，俯視版約 2.5 毫秒——解析度提高的代價，螢幕像素多的手機可能會慢。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.21：正式角色「聖誕魔人」（`VERSION` 0.21.0）：近戰、陷阱；驚惶、看不出好壞的禮物、煙囪、會咬人的禮物盒、聖誕驚魂夜。由總指揮對話派工（原話在下面的「V0.21 需求」），在分支 `claude/christmas-fiend-356ff6`（worktree，從 `claude/serpent-side-view` 的 `2103e9f` 切出，也就是線上的 V0.20 再加一個只改文件的 commit）製作，可以直接快轉推到 main。需求沒寫的細節是製作端定的，30 條在 `CHANGELOG.md` 的 V0.21；列給使用者後，使用者回「照定」（2026-12-25，直接在聖誕魔人的對話裡說的），**已確認**。接著問使用者「要把聖誕魔人（V0.21）commit、推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「推上去並部署」（2026-12-25，直接在聖誕魔人的對話裡說的）：commit `4cc4d14`，快轉推到 GitHub 的 main（`2bde05b` → `4cc4d14`，連同只改文件的 `2103e9f`），Render 部署 0.21.0。`/healthz` 回報 0.21.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 54 個靜態檔（index.html、css、js、shared；比 0.20 多 `yulefiend.js`、`yuleart.js`、`yulenight.js`）和 commit 裡的一樣，`/solo/sim.js` 裡有聖誕魔人的程式，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`、`codeSet: true`。另外用瀏覽器開線上的 `/?solo`，用測試指令換成聖誕魔人放了一次聖誕驚魂夜，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.22：聖誕限定模式「偷禮物」**第一批**（`VERSION` 0.22.0）：分隊、撿禮物、送禮物、計分；第二批（偷對方的、電腦操控的聖誕魔人、驚魂夜）要等使用者試玩後說可以才做。由總指揮對話派工（原話在下面的「V0.22 需求」），在分支 `claude/gift-heist-a9fdb4`（worktree，從 `4cc4d14` 切出，也就是線上的 V0.21）製作。需求沒寫的細節是製作端定的，26 條在 `CHANGELOG.md` 的 V0.22，列給使用者了，使用者沒有對任何一條表示意見，**不要當成已確認**。問使用者要先 commit 在本機、推上線並部署、還是推上線但先關著活動，使用者回「推上線並部署」（2026-12-25，直接在這個對話裡說的）。commit `00e270f`，快轉推到 GitHub 的 main（`4cc4d14` → `00e270f`），Render 部署 0.22.0。`/healthz` 回報 0.22.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 58 個靜態檔（比 0.21 多 `shared/yuletown.js`、`heist.js`、`heistart.js`、`yuletown.js`）和 commit 裡的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`、`events: { heist: true }`（活動開著，照日期）。另外用瀏覽器開線上的連線版和 `/?solo`，各進一場偷禮物幾秒，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.27：正式角色「巫女」（`VERSION` 0.27.0；0.23 ~ 0.26 是另一個對話還沒上線的劇本，在分支 `claude/ugly-handwriting-d86386`）：中距離，X 切換和魂／荒魂兩套技能；供奉與神明回應、看穿、結界、淨化、三千大世界。由總指揮對話派工（原話在下面的「V0.27 需求」），在分支 `claude/shrine-maiden-34d536`（worktree，從 `77b0cac` 切出，也就是線上的 V0.22 再加一個只改文件的 commit）製作。需求沒寫的 33 條細節、分類表、和原本規則衝突的處理在 `CHANGELOG.md` 的 V0.27，列給使用者後回「照定」（2026-12-25，直接在巫女的對話裡說的），**已確認**。使用者同意後 commit（`4e8f59c`）。使用者回「照定」的同一則訊息說「Push」（2026-12-25，直接在巫女的對話裡說的）：快轉推到 GitHub 的 main（`00e270f` → `577d54b`，三個 commit，連同只改文件的 `77b0cac`），Render 部署 0.27.0。`/healthz` 回報 0.27.0、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 62 個靜態檔（比 0.22 多 `shared/status.js`、`miko.js`、`mikoart.js`、`kagura.js`）和 commit 裡的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；`caps` 回 `testChars: false`、偷禮物活動開著。另外用瀏覽器開線上的 `/?solo`，選單有九個角色，用測試指令換成巫女放了一次三千大世界，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。版本號從 0.22 直接跳到 0.27：0.23 ~ 0.26 是劇本分支用掉、還沒上線的。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.27.1：魔彈射手瞄準時用滾輪在原地轉動法陣（`VERSION` 0.27.1）。使用者 2026-12-25 的要求，由總指揮對話轉來（原話在下面的「V0.27.1 需求」），在分支 `claude/marksman-wheel-aim` 上做。一開始從 `77b0cac`（V0.22）切出、叫 0.22.1；要推的時候 main 已經是巫女的 0.27.0，所以 rebase 接在 `577d54b` 後面、改成 0.27.1，衝突只有版本號和文件。需求沒寫的細節是製作端定的，9 條在 `CHANGELOG.md` 的 V0.27.1，列給使用者了，使用者沒有對任何一條表示意見，**不要當成已確認**。問使用者「要我把這版 commit 在本機，並在 `CLAUDE.md` 補一筆 V0.22.1 的紀錄嗎？還是你想先試玩再決定？（這一步不會推上線。）」，使用者回「Push」（2026-12-25，直接在這個對話裡說的），照以前的慣例推到 GitHub 的 main、由 Render 部署：快轉（`577d54b` → `d909b0f`，一個 commit）。`/healthz` 回報 0.27.1、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 62 個靜態檔（index.html、css、js、shared）和 `d909b0f` 裡的一樣，`/solo/sim.js` 和這個 commit 打包出來的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）；線上問 `caps` 回 `testChars: false`、`codeSet: true`。另外用瀏覽器開線上的 `/?solo`，用測試指令換成魔彈射手，滾一格轉 5°、照那個方向射出、離開瞄準後滾輪照舊換武器，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的；使用者又回了一次「Push」（2026-12-25），所以這個只改文件的 commit 單獨推了一次。
- V0.27.2：巫女調整（`VERSION` 0.27.2），使用者直接在巫女的對話裡提出（原話在下面「V0.27 需求」最後）：三千大世界束縛中完全禁止攻擊、壓下到空間斬隔 1 秒、加重打擊感、其他人黑白一閃；天殺殺無我改成 0.5 秒一下、25 傷害。製作端定的 4 條在 `CHANGELOG.md` 的 V0.27.2，列給使用者後回「照定，推上去並部署」（2026-12-25，直接在巫女的對話裡說的），**已確認**。原本叫 0.27.1（commit `e85594f`），要推的時候 main 已經是魔彈射手滾輪的 0.27.1，所以把 `deed26c` 併進來、改成 0.27.2（`b3c1538`），整套重跑只剩 Windows 上已知的 3 項。快轉推到 GitHub 的 main（`deed26c` → `b3c1538`），Render 部署 0.27.2：`/healthz` 回報 0.27.2、資料庫結構版本 8；主頁、`/?solo`、`/solo/sim.js`、`/api/leaderboard?sort=wave` 回 200，線上的 62 個靜態檔和 commit 裡的一樣，`/docs/private/` 和 `server/` 的原始檔都讀不到（404；用 Node 抓下來比對）。另外用瀏覽器開線上的 `/?solo`，用測試指令讓電腦當巫女放一次三千大世界，看到黑白一閃，沒有錯誤（沒有在線上打完一場）。推的時候沒有動主資料夾的本機 main 和別的分支。這幾句部署紀錄是部署後才補的，只改文件所以沒有 push，等下一版一起推。
- V0.28.1：巫女的三千大世界（`VERSION` 0.28.1），使用者直接在巫女的對話裡提出（原話在下面「V0.27 需求」最後）：黑白一閃巫女自己也看得到、施放期間無敵。先把線上的 V0.28（`1c6ef5e`）併進巫女的分支再改。製作端定的 4 條在 `CHANGELOG.md` 的 V0.28.1；列給使用者，問「要照這 4 條定下來，把 V0.28.1 commit、推到 GitHub 的 main 並部署到 Render 嗎？」，使用者回「push」（2026-12-25，直接在巫女的對話裡說的），**已確認**。
- V0.30：打擊感與特效殘留**第一批**（`VERSION` 0.30.0；0.29 是另一個對話的）：共用底層＋吸血鬼、溫迪戈、杜拉罕的每一招；只改前端。第二批（其餘角色）要等使用者試玩後說可以才做。由總指揮對話派工（原話在下面的「V0.30 需求」），在分支 `claude/impact-fx-6f8761`（worktree，從 `fd70e4c` 切出）製作。製作端定的 11 條在 `CHANGELOG.md` 的 V0.30，**使用者還沒確認**。還沒 push、沒有部署。

## 線上與部署

- 網址：https://pixel-arena-i10j.onrender.com（Render 免費方案；GitHub repo `0971325122/1`）。
- 閒置約 15 分鐘會休眠；重啟或重新部署，戰績都會歸零（沒有掛磁碟）。
- **push 到 main 就會自動部署**，所以只改文件時不要 push，等下次真的要發版再一起推。
- `render.yaml`、`.node-version` 要保留；`dist/` 不進 git（已在 .gitignore）。
- 部署後要確認：`/healthz` 回報的版本（來自 `shared/config.js` 的 `VERSION`）、主頁、`/?solo` 都開得起來。

## 按鍵（V0.7 起）

- 角色的主動技能 Q／E／C（數量看角色）；V 鍵不再有作用（V0.4 ~ V0.6 是角色專屬技能，輸入位元 2048 照收但伺服器不看）。互動 F 只剩補給箱（地上沒有武器）。
- 1／2／3 在角色的專屬武器之間切換（V0.7.1 起吸血鬼有兩把：1 利爪、2 夜宴；溫迪戈只有一把）。
- 蓄力中按右鍵取消；觸控是把手指拖到「✕ 取消」上放開。
- 空白鍵 = 角色的飛行（V0.5.4，目前只有吸血鬼的紅翼蝠王）。
- V0.8：**X** = 換技能組（輸入位元 `IN.SWAP` 8192，有 `sets` 的角色才有作用）、**V** = 角色的附屬技能（`IN.CSKILL` 2048 重新有作用，有 `aux` 的角色才有）。
- V0.8.1：**R** = 角色的終結技（輸入位元 `IN.ULT` 16384，`IN_MAX` 32767；有 `ult` 的角色才有，目前只有吸血鬼的開幕）。R 同時照舊送裝填。**3** = 吸血鬼的硬血長矛（杯中滿溢之前換不過去）。
- 品牌經理（V0.9.5，測試用）：左鍵巨錘（沒打中人就砸地，衝擊波往前延伸）；Q 審判！（準心的位置降下釘雨）、E 釘啊，伸長吧（準心要指在敵人附近）、C 神之旨意及價值與吾等同在（朝準心方向衝鋒連錘；保存神域 3 層時換成強化版「幾度揮落，吾將斷絕汝之誕生」）。
- 狼之時刻（V0.9.2，測試用）：左鍵拳腳（拳、拳、踢）；Q 超速（衝完 3 秒內再按一次可以再衝一次）、E 恐嚇、C 暗黑強襲（準心要指在敵人附近）。
- 吸血鬼（V0.7.1）：1 利爪（Q 猩紅之爪、E 體液循環）、2 夜宴（左鍵射血流；Q 飢餓狂暴、E 血液擴散（V0.8.1；V0.7.1 是空的））、3 硬血長矛（V0.8.1，杯中滿溢之後；Q、E 空著），C 永恆血夜三把都能用，R 開幕（V0.8.1，杯中滿溢之後）。溫迪戈：左鍵長戟、右鍵舉盾（V0.8.1 起 180°、只擋子彈和近戰普攻）、Q 毀滅之戟（按一下蓄力 1 秒自動擲出，蓄力中右鍵取消）、E 食人巫術（V0.7.2，無止境的飢餓第 4 級才能用；原話寫 F，製作端放 E）、C 超速進擊（V0.7.2，6 秒內左鍵改成盾擊）。利刃：Q 坍縮恐懼。血宴君王（V0.9.4，測試用）：1 君主之刃、2 凝血矛；空白鍵夜翼君臨；X 換技能組——第一套「饗宴」Q 御膳、E 繭中謁見、C 傾杯成河，第二套「統治」Q 苛政、E 環列儀仗、C 暴政（傾杯成河、苛政、環列儀仗、暴政是按一下蓄力 3 秒自動放出去，蓄力中右鍵取消）。巫妖（V0.8）：左鍵卷軸的咒言；第一套 Q 燎原烈火、E 古老的窸窣、C 安息之臂；按 X 換第二套 Q 扭曲之火、E 響徹雲霄的恐懼、C 融合之線；V 空間巫術。
- 杜拉罕（V0.11，正式角色）：左鍵荊棘大劍；Q 狂野狩獵（朝準心方向騎馬衝撞）、E 斬首（朝準心方向連斬 5 下，按一下就放）、**C 是空的**；**X** = 奔馳吧（上馬，再按一次下馬）。X 送的還是 `IN.SWAP`——伺服器看角色：有 `sets` 的是換技能組，有 `mount` 的是上馬／下馬（兩個不能同時有）。
- 魅魔（V0.12，正式角色）：左鍵惡魔尾鞭；1／2 換武器（2「暴食的渴望」要第二階段）；**X** 換技能組（有 `sets`，第二套要第二階段——還鎖著時按了只會提示）。第一套「誘惑」Q 誘惑（飛吻）、E 魅惑的深淵（準心的位置）、C 粉紅慾望（按一下蓄力 1 秒自動放，蓄力中右鍵取消）；第二套「七宗罪」Q 傲慢的指引、C 嫉妒的奪取（準心要指在敵人附近）、E 暴怒的粉碎（躍向準心的位置）。
- 品牌經理（V0.10.1 追加）：**X** 換技能組——第一套「征伐」是上面那三招，第二套「保存」Q 啟示（敲擊地面的一圈衝擊波）、E 誓約（要 10 層加護）、C 保存神域的宣告（原地展開神域 8 秒）。三招都是按一下就放，不用拖準心。
- 皮行者（V0.17，正式角色）：左鍵骨爪；**X** = 穿上／脫下剝來的皮（送的還是 `IN.SWAP`；角色有 `guise` 就是這個，不能和 `sets`、`mount` 同時有）；Q 學舌（準心的位置）、E 四足奔行（朝準心方向衝）、C 撕皮（要身上有皮）。
- 聖誕魔人（V0.21，正式角色）：左鍵樺樹枝；**X** = 拆禮物（送的還是 `IN.SWAP`；角色有 `gifts` 就是這個，不能和 `sets`、`mount`、`guise` 同時有）、**R** = 把禮物放在地上（`IN.ULT`；不能和 `ult` 同時有）；Q 煙囪、E 驚喜禮物、C 聖誕驚魂夜（三招都是按一下就放在腳邊）；**V** = 打開煙囪選單（只在瀏覽器裡，選好才送訊息 `k`），選單開著時 1／2／3 是選煙囪、不是換武器，再按 V 或 Esc 關掉。
- 巫女（V0.27，正式角色）：左鍵御幣；**X** 換技能組（有 `sets`，切換 0.4 秒不能出手）。和魂 Q 神樂、E 尊神之名（準心的位置，觸控拖曳放開才放）、C 清淨事祓（詠唱 1 秒，右鍵取消）；荒魂 Q 森羅炎象（朝準心）、E 天殺殺無我、C 三千大世界。
- 環繞世界之蛇（V0.19，測試用）：1 踹、2 巨尾（左鍵砸在準心的位置，40 ~ 320 px；拿著時地上有範圍圈、視野放大）；沒有主動技能。觸控拿巨尾時按住攻擊鈕拖曳、放開才砸、拖到「取消」不砸、點一下砸最近的敵人。
- 魔彈射手（V0.16，正式角色）：**左鍵點一下進入瞄準**（本體站定），滑鼠推向畫面邊緣或 WASD 移動視角；在目標處按住左鍵畫法陣、拖曳或滾輪（V0.27.1，原地轉、這時候不換武器）決定方向、放開射出；右鍵取消法陣、再按離開瞄準。Q 貫穿魔彈（準心要指在敵人附近）、E 傾洩魔彈（準心的位置）、C 第七發魔彈（朝準心方向），瞄準中也能放；契約解除之前鎖著，按了只會提示。
- 劇本模式（V0.13；V0.14 改了台詞的按鍵）：WASD 走路；**F** = 說話、翻東西、做事；**空白鍵、Enter、點畫面** = 台詞往下、翻頁、關文件；**Tab** = 看找到的文件；**1／2**（或直接點）= 畫面上出現選項時選哪一個，F 不會選到；Esc = 設定、回到大廳。平常的左鍵、右鍵、Q、C 只有要動手的那幾段才開放（紙條上會寫），觸控的按鈕也是用到才出現。哪些按鍵有用由演出決定（伺服器的 `gate`、前端 `PA.Story.gate`，兩邊同一套規則）。

## 角色系統（V0.4；V0.7 起以角色為主）

- 角色資料全部在 `shared/characters.js`：加一筆資料就多一個角色（外觀、數值、專屬武器 `weapons`、被動、主動技能 `skills`），其他檔案不用改。
- V0.7 的資料格式：`weapons` = 武器代號清單（1 ~ 3 把，第一把進場拿在手上）；`skills` = [Q, E, C]，每一格是角色自己的技能物件（kind `dash`／`heal`／`buff`／`blast`／`collapse`／`bloodnight`／`hurl`；V0.7.1 加 `empower`／`transfuse`／`frenzy`，V0.7.2 加 `gnaw`／`onslaught`）、保留下來的武器技能代號字串（例如 `'execute'`），或 `null`。V0.6 以前的 `weapon`／`extraWeapon`／`skill` 合併進這兩個清單。要全新的效果才需要改 `server/room.js` 的 `startCharSkill`／`updateCharSkill` 和 `public/js/game.js` 的 `cs` 事件。
- 正式角色：「吸血鬼」（V0.5）和「溫迪戈」（V0.6）；之後加了「巫妖」（V0.8）、「杜拉罕」（V0.11）、「魅魔」（V0.12）、「魔彈射手」（V0.16）、「皮行者」（V0.17）（這兩個先做成測試用，V0.18 轉正式）、「聖誕魔人」（V0.21）、「巫女」（V0.27）。V0.7 把沒有能力的「預設角色」退役成「基礎體格」（`retired: true`，選不到、帶不進場；`CHARACTERS.baseId`），`CHARACTERS.defaultId` = `'vampire'`。之後的正式角色要等使用者決定。
- 配置 = `{ c, t, e }`（角色、投擲物、裝備）；舊配置（有 `p`／`s`／`k`、或 `c` 是預設角色）照 `LOADOUT.legacyChar` 換成溫迪戈或吸血鬼（`shared/weapons.js` 的 `legacyChar()`、`normalize()`）。
- 原有的武器資料和七個武器技能（拳頭五招、抽筋剝皮、瞄準眉心）都保留在 `shared/weapons.js`，但不再跟著武器：角色在 `skills` 寫代號才會有。目前沒有正式角色用。`PA.slotSkills(char, ks)` 把一個角色的三格整理成 HUD／觸控用的格式。
- 角色清單的順序不能動（快照和名單送的是編號）：`default`、`blade`、`vampire`、`wendigo`、`lich`、`zombie`、`infected`、`carrion`、`scavenger`、`wolf`（V0.9.2）、`sovereign`（V0.9.4）、`brandmgr`（V0.9.5）、`boss_sovereign`、`boss_brandmgr`、`bloodling`、`nailsworn`（V0.10，編號 12 ~ 15，都是 `npc`）、`dullahan`（V0.11，編號 16，正式角色——排在 Boss 模式那四筆後面，資料寫在 `derive()` 那一段的後面）、`succubus`（V0.12，編號 17，正式角色，接在杜拉罕後面）、`st_*`（劇本的演員，編號 18 ~ 33，都是 `npc`）、`marksman`（V0.16，編號 34）、`skinwalker`（V0.17，編號 35）、`serpent`（V0.19，編號 36）、`yulefiend`（V0.21，編號 37，正式角色）、`miko`（V0.27，編號 38，正式角色；劇本的分支也用了 38，合併時要重排），新角色只能加在最後。
- V0.8：角色可以多寫 `sets`（兩套技能組，X 換；`shared` = 同一格共用冷卻，技能的 `cdUid` 是冷卻記在 `p.ccd` 的哪一格）、`aux`（附屬技能，V）、`curse`、`shade`。`skillsFor(c, 武器, 第幾套)`、`slotSkills(c, ks, 武器, 第幾套)` 多一個參數；現在是第幾套在快照的角色狀態第 6 位元（`CH.setOfBits()`）。
- V0.8.1：角色可以多寫 `ult`（終結技，R；kind `opening`，`slot` 4，吸血鬼的 uid 7）；被動增益可以多寫 `keep`（到過一次就保留到死亡，`p.bf.keep`）、`guard`／`guardGain`／`absorbMult`（特殊護甲條 `p.hb`、`p.pm`）、`weapon`（解鎖哪一把武器 → `build()` 整理成 `c.locks`）、`ult`（解鎖終結技 → `c.ultTier`）。判斷用 `CHARACTERS.weaponUnlocked(c, 武器, mask)`、`ultUnlocked(c, mask)`；伺服器的 `canCarry`／`weaponOpen`。盾牌武器可以多寫 `guards`（只擋哪幾種傷害）。
- V0.7.1：角色可以多寫 `weaponSkills: { 武器 id: [Q, E, C] }`，格子裡的技能跟著手上的武器變；和固定的 `skills` 放在同一格會報錯。
  - `build()` 幫每個技能編號 `uid`（0 ~ 2 = 固定的三格，3 起 = 跟著武器的），也整理出 `allSkills`、`skillSets`、`weaponSkills`。
  - 冷卻存在 `p.ccd[uid]`、照技能算，換武器不重置。
  - 協定：`cs` 事件第 6 欄是 uid；快照給自己的多 `cdu`／`cfu`／`em`／`emu`／`fz`／`fzu`。
  - 新 kind：`empower`／`transfuse`／`frenzy`。槍的新欄位：`noAmmo`、`stream`。武器代號 35 = 夜宴、36 = 流血；旗標 `EMPOWER`／`FRENZY`／`BLEED`。
- 武器輪替模式 V0.7 拿掉（`shared/modes.js` 只留 `retired` 名字給舊紀錄）；近戰競技把角色的槍拿掉，一把都不剩給拳頭。地圖的武器刷新點留著但 `setupMap` 跳過。

## 劇本模式（V0.13，目前有一部《長冬》；V0.15 起是完整的五天）

- **五天版的現況（和下面不一樣的地方以這一條為準）**：大廳列 20 場，`shared/story.js` 的 `rev` 是 2（場次重排過才加一，瀏覽器的舊進度會清掉；只往後加不用動）。場次在 `server/story-winter.js`（第一天）、`story-winter-day2.js` ～ `story-winter-day5.js`、`story-winter-end.js`，每天開場的共用部分在 `story-winter-common.js`；沒有 `LATER` 了。`offer(…, 'list')` = 一整份名單（只能點，沒有數字鍵）。收尾的圖 `VISTA` 有 7 種：1、2 在 `vista.js`，3 以後交給 `public/js/tableau.js`（`PA.Tableau`，平視畫面，只算像素，Node 也能載入）；每一種的秒數 `SHOW` 要比 `LENGTH` 長一點。用掉的新東西：痕跡代號 12 ~ 17、地圖擺設 `frame`。測試指令 `story` 的 `put` 可以多寫 `key`（移動哪一位）。改了需求原文之後照樣跑 `node tools/story-text.js`。
- **動畫一律逐格的像素圖**（使用者 2026-12-23 要求）：人物的動作要畫不同的影格，不要把一張圖平移、縮放、淡入淡出。裂開、剝落的影格在 `public/js/molt.js`（`PA.Molt`）；平視畫面在 `tableau.js`（姿勢表 `key`／`loop`，每秒 8.51 格）；小人的姿勢加在 `garrison.js` 的 `anim()`。平視畫面的畫風全部和凝視同一套（使用者 2026-12-24 要求）：每個場景一條 12 階色階、4×4 網點、從深度打光、沒有描邊。

- **先讀本機的 `docs/private/`**（不進 git；worktree 裡沒有的話看主資料夾的那一份）：`劇本-長冬-製作筆記.md`（做到哪裡、自己決定的 93 條細節、怎麼接著改、還沒決定的事）、`劇本-長冬-需求原文.md`（使用者原話，正本在主資料夾，不要改）、`劇本-長冬-測試對照表.json`（自動測試拿來比對的答案）、`劇本-長冬-預覽/`（預覽圖）。在 worktree 裡改了這些檔案要收一份到主資料夾：worktree 被刪掉時它們會跟著不見，git 不會提醒。
- **保密**：使用者 2026-12-23 決定，會透露劇情的製作資料只留在自己的電腦、不放上 GitHub。這些資料只能放 `docs/private/`，不要用 `git add -f`。`shared/`、`public/`、`server/` 的程式和註解（`tools/solo-bundle.js` 會連註解一起打包成公開的 `/solo/sim.js`）、測試檔與測試名稱、`docs/` 的其他檔案、`README.md`、`CHANGELOG.md`、這個檔案、commit 訊息都是公開的，**不要寫演了什麼、也不要把需求抄過來**；遊戲裡的大廳和提示也不要先講出後面的事。`test/v13-story.js` 有兩項會檢查，但只抓得到照抄的片段，換句話講出來的要自己留意。
- **對白和文件不要重打**：都在 `server/story-winter-text.js` 和 `story-winter-text-two.js`（兩個人玩才用得到的），由 `node tools/story-text.js` 從需求原文產生；`--check` 比對兩邊。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.13.0；角色 18 ~ 33（`st_*`，都是 `npc`；清單的順序不能動，之後的新角色從 34 起）；模式 `story`（排在 `MODES.order` 最後）；外觀欄位 `look.cast`／`look.foe`；快照 `sy`、事件 `sy`、訊息 `y`（V0.12 的 `sx` 是另一個）、`join` 的 `story`；玩家欄位 `sy`（真人）／`sa`（演員）／`ending`；設定的 `ending`；測試指令 `story`；localStorage `pa-story`。沒有新的武器代號、動作代號、`FL` 旗標、輸入位元、角色狀態位元。HTML／CSS：`#story` 底下的 `st-*`、大廳的 `lobby-scripts`／`lobby-seats`／`lobby-code`／`lobby-scenes`／`lobby-closing`／`lobby-closing-tip`、設定視窗的 `closing-tip`；`index.html` 多載入 `shared/pass.js`（`maps.js` 前）、`shared/story.js`、`garrison.js`（`sprites.js` 前）、`frontier.js`／`vista.js`／`story.js`（`render.js` 前）、`css/story.css`。
- 伺服器：
  - `server/story.js`：引擎，不寫任何一部劇本的內容；`sy` 的格式和所有工具寫在檔案開頭。演出是 generator（`run`／`yield 秒數`／`yield 條件`）；演員是 NPC 玩家（`p.sa`）；每位玩家一份 `p.sy`；時鐘是 `story.clock`（有人斷線就停）；畫面上的選項是 `offer()`。**每個人收到的東西各自過濾**（`visible`／`rows`／`roster`／`sees`）：之後加會送給前端的東西，要先想另一位該不該收到。
  - `server/story-fight.js`：演員那一邊的對打（追人、出手、守在一個位置、從旁邊繞過去）；玩家那一邊照 `room.js` 的一般規則。
  - `server/story-winter.js`：《長冬》共用的部分（角色、文件、站位、閒聊、小工具 `kit`、`SCENES`、`ORDER`）和第一天到醒來；`story-winter-day2.js`、`story-winter-day3.js`、`story-winter-end.js` 是第二天、第三天、最後一場到收尾；`story-winter-two.js` 是兩個人玩才用得到的那幾段（和 `story-winter-text-two.js` 一起不打包進單機版，`tools/solo-bundle.js` 的 `SKIP_SERVER`）。
  - **要多一場**：`shared/story.js` 的 `scenes` 加一筆（大廳才列得出來）→ 新的 `server/story-winter-*.js`（照 `-end.js` 的樣子）→ `story-winter.js` 的 `SCENES`、`ORDER` 各加一行。要多一部劇本：`shared/story.js` 的 `SCRIPTS`、`ORDER` 和 `server/story.js` 的 `SCRIPTS`。引擎本身不用動。
  - `room.js` 只有接點（找「V0.13」）：`enter`／`spawnAt`／`leave`／`back`、`gate`、`moveMult`、`frozen`、`ally`／`canHurt`／`hurt`／`killed`、`use`、`sees`、`roster`／`rows`、`snap`、`tick`。`index.js` 的 `findStory` 分房間；`local.js` 的劇本固定一個人、沒有電腦對手。
  - 劇本房間沒有勝負、不記戰績、沒有補給、不能換武器和裝填。
- 「結尾過場：完整／溫和」：選項和說明的字在 `shared/story.js` 的 `CLOSING`（照需求原文，測試會比對），`tips` = 選了那一個才多顯示的一句（`6cd5c58`，文字是使用者指定的，不要改寫；大廳放在按鈕旁邊，設定視窗放在說明下面）；存在瀏覽器的設定 `ending`（預設 `full`），大廳的劇本頁和設定視窗改的是同一個；進場時跟著 `join` 的 `story` 送，玩到一半改了再送一次（訊息 `y` 的 `['ending', …]`），伺服器記在 `p.ending`，兩個人各用各的。
- 地圖：`shared/pass.js`（字元的意思寫在檔案裡）。`shared/map.js` 多 `deco`／`lamp`／`zone`／`door`；`shared/maps.js` 的 `extra`、`fresh(id)`——伺服器每個房間要用 `fresh`（門的狀態各自一份），不要用 `get`。
- 畫面：`public/js/story.js`（`PA.Story`，介面）、`frontier.js`（`PA.Frontier`，地圖與光線）、`garrison.js`（`PA.Garrison`，32×32 俯視的角色圖，Node 也能載入）、`vista.js`（`PA.Vista`，收尾用的單獨一個小場景，Node 也能載入；整個模式只有這一張不是俯視）、`public/css/story.css`；其他檔案只有接點（找「V0.13」）。`PA.Story.on` = 正在演。`net.js` 的移動預測用的地圖會跟著 `sy.dr` 開關門。繪圖量照 V0.9.6 的規矩：從頭走到最後，一幀平均四百多次、最多一千出頭次繪圖呼叫（觸控三百多、七百左右；測試的上限 800／4000）。紙條的手寫字用裝置內建的標楷體（`story.css` 的 `--st-hand`），手機上多半沒有；要不要放一套免費字體進遊戲還沒決定（要下載，先問使用者）。
- 在瀏覽器看：直接在這個資料夾開伺服器再用瀏覽器開網址就好。改了 `server/`、`shared/` 要重開伺服器（單機的打包檔只在啟動後第一次要的時候打包）；只改 `public/` 重新整理就好。要從某一場開始：大廳的「從哪裡開始」只列玩到過的，在主控台貼 `localStorage.setItem('pa-story', JSON.stringify({ got: { winter: { rev: 2, sc: PA.STORY.SCRIPTS.winter.scenes.map(s => s.id), dc: [] } } })); location.reload()` 就會全部列出來（只改這個瀏覽器的進度）；或 `PA_TEST_HOOKS=1` 時用測試指令 `{ cmd: 'story', jump: 場景代號 }`。

## 偷禮物模式（V0.22，聖誕限定，第一批）

- 使用者的原話在下面的「V0.22 需求」。製作端定的 26 條在 `CHANGELOG.md` 的 V0.22，**還沒跟使用者確認**。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.22.0；模式 `heist`（`MODES.order` 最後）；地圖 `yuletown`、theme `yule`（`MAPS.get` 拿得到，不在 `MAPS.order`）；事件 `hsp`／`hsl`／`hsd`／`hsf`／`hso`；快照 `hs`／`hg`／`hk`、`me.hq`／`me.hd`；名單第 12（隊伍）、13 欄（送進幾分）；`end` 第 6 欄；玩家欄位 `team`／`fill`／`bag`／`bagT`／`bagAt`／`bagHint`／`ht`／`hn`／`hgSig`；房間 `heist`／`nb`／`shut`；測試指令 `heist`；音效 `giftup`／`giftdrop`／`giftin`／`giftfoe`；環境變數 `PA_EVENT`、`PA_EVENT_NOW`。沒有新的角色、武器、動作代號、`FL` 旗標、輸入位元。HTML／CSS：`#hud-heist*`、`#hud-bag*`、`#hud-end-top`、`th.gift`；`index.html` 多載入 `/shared/yuletown.js`、`heistart.js`、`heist.js`、`yuletown.js`。
- 伺服器：`server/heist.js`（分隊、禮物、勝負；機制、事件、快照格式、測試指令都寫在檔案開頭）、`server/heistbot.js`（電腦的目標）；`room.js` 等檔案只有接點（找「V0.22」）。數字在 `shared/modes.js` 的 `heist`。
- **隊伍**：`p.team`（0 紅、1 冰藍）。之後加新招式照舊先問 `ally()`／`allyOwner()` 就對了，不要自己比隊伍。
- **之後加「會飛起來、瞬移、穿牆」的招式**：起飛時呼叫 `room.heist && room.heist.spill(p, 1)`，`heist.js` 的 `AIR_KINDS` 加上那個 kind（電腦背著禮物時才不會用）。
- **聖誕魔人的盒子不能被認出來**：在這個模式裡走同一份 `hg`，不送 `yb`，`ybx` 只給自己人。之後動禮物的欄位或事件，兩種要一起改；`test/v22-heist.js` 有一項在檢查。
- 限時活動：模式寫 `event: { name, until, tz }` 就會照日期開關（`MODES.open`），大廳、連線、單機都看它；連線版由伺服器判斷，單機照伺服器附在 `/solo/sim.js` 最前面的那一行。過了日期要測試就設 `PA_EVENT=on`；測試檔已經自己指定，不受日期影響。
- 補位的電腦（`p.fill`）連線版也有，由 `heist.sync()` 管，不算房間人數；**先後順序會影響公平**，所以兩隊輪流補，改這裡之後要重跑電腦對電腦的勝率。
- 給第二批留的位置：`heist.mult`（得分倍率）、`map.heist.stacks`（兩座煙囪）、結算 `summary()` 的陣列往後加、`spill()` 的 `why`。
- 地圖：`shared/yuletown.js` 只寫左半邊，有 M 的函式自動鏡射；資料來自 `shared/maps.js` 的「都市街區」左半邊，那一張沒有動。環繞世界之蛇的走路半徑 7 走得到每個位置（測試有檢查）。
- 量勝率、量每幀時間、整場加速截圖的小工具都在對話的暫存資料夾，沒有進 repo。每幀時間照「聖誕魔人」那一節的方法用無視窗的 Edge 量。
- 預覽伺服器：這個 worktree 的 `.claude/launch.json` 有 `pixel-arena-heist`（連接埠 3326，沒有進 git）。

## 打擊感與特效殘留（V0.30）

- 三段式：爆發是原本的特效，停留和消散在 `public/js/residue.js`（`PA.Residue`，用法、新角色怎麼設定都寫在檔案開頭）。**加新角色要在 `BY_CHAR` 補一筆**，不補就照招式的顏色。
- 命中一律走 `game.js` 的 `strike(有多重 0 ~ 4, x, y, 方向, mine, { onMe, every, col, soft, mute, tick })`；自己檔案裡處理命中的（例如 `wildhunt.js`）用 `FX.hitstop(FX.STOP.heavy)`、`FX.contact`，不要自己寫秒數。
- 停頓時畫面上的位置在 `holdEnts()`：`state.ents` 每幀照樣更新，只加一個偏移。`FX.stopped` 期間新生的粒子不畫，等停完才噴。
- 會傷人的區域：畫的時候叫 `RS.zone(代號, 結束時間, 現在, 形狀)`，結束那一刻自動轉殘留；提早消失（走出視野）不留，免得透露位置。
- 受擊影格：`genCharSheet` 的角色圖第 6、7 格；`rider.js` 的 21 ~ 23；其他角色用 `PA.Sprites.hurtOf()` 重新取樣。角色圖多了兩格，寬度是 `cell * 8`。
- 展示頁：`npm run fx-demo`（`tools/fx-demo.js`，連接埠 3399），舊版是 `REV` 那個 commit 從 git 取出來的。招式表在 `tools/fx-demo/moves.js`，第二批要加招式就加在那裡。也可以拿來逐格截圖檢查。
- **殘留的影格一定要整條一起算**：一格一格存成小畫布的話，每多一格就要上傳一張新圖，大亂鬥時一幀多花 10 毫秒（做到一半量到的）。要的東西種類也要少：方向 16 個、大小取整、朝左的用翻面。
- 量每幀時間：展示頁的網址加 `?perf`（例如 `http://localhost:3399/new/?perf`）就是固定亂數、時鐘自己推的遊戲，新舊兩邊能打出一模一樣的一場架，再用無視窗的 Edge 量真實間隔。讓兩邊各打各的，數字會差到兩倍。

## 角色「巫女」（V0.27，正式角色）

- 使用者的原話在下面的「V0.27 需求」。製作端定的 33 條、分類表、和原本規則碰在一起的地方在 `CHANGELOG.md` 的 V0.27，使用者已確認（2026-12-25）。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.27.0；角色 38（**和劇本分支的 `st_courier` 撞號**，後合併的往後排；程式一律用 id 找，要改的只有測試和文件）；武器代號 72 `gohei`、73 `shide`、74 `hellfire`（之後從 75 起）；動作代號 `ACT.KAGURA` 51 ~ `TURN` 56（之後從 57 起）；外觀的 `HEADS` 最後 `'miko'`；`sx` 的位元 `LURE.BOUND` 1<<20、`KNEEL`、`SCORCH`、`TORII` 1<<23（下一個從 1<<24 起）；事件 `mcl`／`mwd`／`mhr`／`mhm`／`mms`／`msz`／`mth`；快照 `kw`／`kf`／`kz`、`me.of`／`mm`／`sn`／`sg`；玩家欄位 `ofr`／`dn`／`rt`／`muga`／`turnUntil`／`bind`／`kneel`／`scorch`／`seen`；房間 `wards`／`flames`／`scars`／`worlds`／`nextMiko`；測試指令 `miko`。沒有新的 `FL` 旗標、輸入位元、角色狀態位元。HTML／CSS：`#hud-offer*`、`#hud-lure-bd`／`hf`；`index.html` 多載入 `miko.js`、`mikoart.js`、`kagura.js`。
- **`shared/status.js` 是分類表：之後加新角色、新狀態、新的場上東西、新的位移招式，要在這裡補一筆**，不然神樂清不掉、淨化不掉、絲線綁不住。`test/v27-miko.js` 有一項檢查表裡的欄位都真的存在，但抓不到漏補的。
- 伺服器：`server/miko.js`（機制、事件、快照格式寫在檔案開頭），其他檔案只有接點（找「V0.27」）。
  - 結界在 `mikoAfter()`（`step()` 裡所有位移都算完之後）看有沒有人換邊，所以新的移動招式不用另外接；新的**飛行物**要自己呼叫 `wardBlock()`，新的範圍攻擊走 `aoeProps`／`arcProps` 就會扣結界耐久。
  - 看穿接在 `server/skinwalker.js` 的 `maskFor`（`p.seen`）。`test/v17-skinwalker.js` 的實戰那一項排除了正在看穿的巫女。
  - 荒魂「使用技能的期間不會被控制」看 `steadfast(p)`；之後加會控制人的招式要一起看。
- 束縛（V0.27.2）：`disarmed(p)` = 被絲線綁住、不能攻擊；擋在 `room.js` 的兩個地方（`updateSkills` 混亂那一段、投擲物和攻擊之前），束縛那一刻由 `disarm()` 把正在做的事停掉。之後加「不經過這兩個地方」的攻擊方式要自己問 `disarmed`；`test/v27-miko.js` 有一項讓每個角色都按一遍。
- 黑白一閃在 `kagura.js` 的 `drawMono`（整張畫布蓋幾個合成色塊，不讀像素），介面、傷害數字、受傷紅邊是另外的圖層，用 CSS 的 `.mono`。V0.28.1 起放招的巫女自己也看得到。
- 三千大世界的無敵（V0.28.1）：技能資料的 `invuln`，用狼之時刻那一個 `p.wuUntil`（所以找目標的地方本來就會跳過），`riteDone()` 收回；畫面用 `PA.Kagura.sure(e)` 改成金圈、不閃爍。
- 電腦對手在 `server/bots.js`（`mikoTurn`／`mikoWorth`／`mikoCrowd`／`dodgeMiko`），`ARCHETYPES` 最後兩組 `boss: false`。電腦對電腦時電腦巫女偏弱（48 場合計擊殺大約是死亡的三成）。
- 畫面：`miko.js`（`PA.Miko`，94 個姿勢，荒魂的在 `POSE.A`）、`mikoart.js`（`PA.MikoArt`，只算像素）、`kagura.js`（`PA.Kagura`，其他全部；大的影格走 `big()`，換組或開打時 `warmUp()`）。聲音變小用 `Audio.duck(幾成)`。
- 預覽伺服器：這個 worktree 的 `.claude/launch.json` 有 `pixel-arena-miko`（連接埠 3327，沒有進 git）。

## 角色「聖誕魔人」（V0.21，正式角色）

- 使用者的原話在下面的「V0.21 需求」。製作端定的 30 條在 `CHANGELOG.md` 的 V0.21，使用者已確認（2026-12-25）。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.21.0；角色 37（之後從 38 起）；武器代號 69 `birch`、70 `gift_coal`、71 `gift_prank`（之後從 72 起；程式用 `weaponConfig.index.birch`、`coalW`、`prankW` 找）；動作代號 `ACT.UNWRAP` 48、`GULP` 49、`FLUE` 50；外觀的 `HEADS` 最後 `'yulefiend'`；`sx` 的位元 `LURE.PANIC` 16384、`EMBER`、`TANGLE`、`SLED`、`TOY`、`EMPTY` 524288（下一個從 1048576 起）；訊息 `k`；事件 `ybl`／`ygs`／`ygf`／`yts`／`ybx`／`ych`／`ycx`／`yp`／`ymw`／`yfl`／`yfr`／`yfn`／`ynt`／`ycl`；快照 `yc`／`yb`／`yx`／`yn`、`me.yu`／`yt`／`yd`／`yl`；玩家欄位 `pan`／`gf`／`unw`／`sled`／`empt`／`tangle`／`toy`／`ember`／`fw`／`bellAt`、`p.air.gulp`／`flue`；房間 `stacks`／`boxes`／`nights`／`nextYule`；測試指令 `yule`。沒有新的 `FL` 旗標、輸入位元、角色狀態位元。HTML／CSS：`#hud-gifts*`、`#hud-lure-pn`／`tg`／`cl`／`eb`／`sd`／`ty`、`#flue-menu`、`.gift`；`index.html` 多載入 `yulefiend.js`、`yuleart.js`、`yulenight.js`。
- **不能洩漏的**（`server/yulefiend.js`，格式寫在檔案開頭）：禮物的好壞連持有者自己都不送（`me.yu` 只有幾個）；放禮物和放陷阱的事件一模一樣（陷阱不送 `cs`），哪個是陷阱只在 `me.yt` 告訴放的人和隊友。之後動這裡，`test/v21-yulefiend.js` 有一項會翻每個人的封包。
- **視野**：`room.sightOf(p)` = 這個人看得到多遠（巫妖的窸窣和驚魂夜取短的；0 = 沒有限制）。之後加會送給前端的東西要照它過濾；加新的「視野變短」也接在這裡。
- 之後加新的範圍、直線攻擊：煙囪和咬著人的盒子跟巫妖的陰影走同一條路（`aoeShades`／`meleeArc`／子彈），叫了那些就打得到。加會控制人的效果要記得 `dropUnwrap`。
- 每次傷害的加減（驚惶、玩具劍）在 `yuleAmount`，`o.nocombo`（持續傷害）不算；要不吃玩具劍的加 `o.notoy`。
- 電腦對手在 `server/bots.js`（找「V0.21」）；`ARCHETYPES` 最後兩組 `boss: false`。
- 畫面：`yulefiend.js`（`PA.Yulefiend` 角色圖，用 `skinwalker.js` 匯出的 `kit`；一個姿勢的八個方向一起算，比一個方向一個方向算快三倍）、`yuleart.js`（只算像素）、`yulenight.js`（`PA.Yule`，其他全部）。大的影格走 `big()`（一幀花太久就沿用上一格），開打後 `warmUp()` 先算好。
- **量每幀時間的注意事項**：Browser 面板被藏到背景時數字沒有意義；一幀一幀推進、每幀 `getImageData` 讀回的量法，跑幾百幀之後瀏覽器會把畫布降成軟體繪圖，數字一路往上漲（連吸血鬼也是），會誤以為是特效變慢。這次改成自己開無視窗的 Edge（`--headless=new --disable-gpu-vsync --disable-frame-rate-limit`，用 DevTools 協定執行腳本），讓遊戲自己的迴圈照真實時間跑，量 `requestAnimationFrame` 的間隔；`Emulation.setCPUThrottlingRate` 模擬慢的裝置。

## 測試用角色「環繞世界之蛇」（V0.19）

- 使用者的原話在下面的「V0.19 需求」。測試用（`test: true`），數值不考慮平衡；轉正式：拿掉 `test: true`、`server/bots.js` 的 `ARCHETYPES` 加配置、改清單的測試。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.19.0；角色 36（之後從 37 起）；武器代號 67 `stomp`、68 `worldtail`（之後從 69 起；程式用 `weaponConfig.index` 找）；動作代號 `ACT.POINT` 47；外觀的 `HEADS` 最後 `'serpent'`；事件 `wt`／`wk`；快照 `me.arm`；玩家欄位 `slam`／`pointUntil`／`hurtT`／`scAcc`；房間 `tails`；測試指令 `tail`（`{ x, y, in, ang }`）／`hurt`（`{ ago }`）；音效 `stompkick`／`wallslam`／`tailrumble`／`tailrise`／`tailslam`／`scalebreak`／`scaleup`。沒有新的 `FL` 旗標、輸入位元、`sx` 位元、角色狀態位元。HTML／CSS：`#hud-ar-name`、`#hud-scales`（canvas）、`#hud-skills.no-skills`、`.tbtn.gone`；`index.html` 多載入 `serpent.js`（`garrison.js` 前）、`tailart.js`、`leviathan.js`（`guise.js` 後、`bossview.js` 前）。
- 資料：武器的 `wallSlam`（踹到牆再加多少）、`tail`（巨尾的所有數字，`viewZoom`／`look` = 拿著時視野放大幾倍、鏡頭往準心靠多少）；角色的 `scales`（護甲 × `mult`、沒背心的 `base`、`delay` 秒後每秒長 `regen`）、`omen`（只有說明文字）。
- 伺服器：**`server/serpent.js`**（機制、事件、快照格式寫在檔案開頭），`room.js` 只有接點（找「V0.19」）。之後加會改護甲的東西，上限要用 `scaleBase(p)`／`scaleCap(p)`、撿到的量用 `scaleGain`。`server/bots.js` 沒有動（電腦不會用她，也沒有教它們躲巨尾）。
- 畫面：
  - `public/js/serpent.js`（`PA.Serpent`）：48×48 俯視、8 個方向 × 33 個姿勢；`coil(方向, 格)` = 盤蛇影子（100×100、12 格）。Node 也能載入。
  - `public/js/tailart.js`（`PA.TailArt`）：巨尾 16 個方向 × 30 格（`LEN` 480 = 舉到最高時露出的長度，躺平是 `LIE` 0.75 倍），加上落點的影子 `omen(方向, 格)`（形狀就是躺平那一格的尾巴）、地裂、塵土水花、破土、範圍圈，只算像素。砸下的每一格露出多長在 `VIS`（算好讓尾尖一直停在落點上方，改了 `LEN`、`up`、`curl` 要重算）；洞離落點 `HOLE` 236 要和 `server/serpent.js` 的 `BASE_DIST`（半徑的倍數）一致。**同一個檔案也是 Web Worker**（檔尾的 `onmessage`）。
  - `public/js/leviathan.js`（`PA.Leviathan`）：其他全部；每個進入點包 `guard()`。影格交給 Worker 先算，最多存 70 張；沒有 Worker 或 1.5 秒沒回應就在畫面執行緒算（一幀最多 4 毫秒，`debug.noWorker()` 可以強制走這條）。
  - 盤蛇影子畫在地面層（所有人的腳下），不是 `drawPlayer` 裡。
- 在瀏覽器用假時鐘快轉時，Worker 來不及算、看不到尾巴：看巨尾要照真實時間推進。
- 預覽伺服器：`.claude/launch.json` 的 `pixel-arena-serpent`（連接埠 3320，沒有進 git；主資料夾和 worktree 各有一份）。

## 角色「皮行者」（V0.17，V0.18 起是正式角色）

- 使用者的原話在下面的「V0.17 需求」。V0.18 轉成正式角色。電腦對手的配置在 `server/bots.js` 的 `ARCHETYPES` 最後四組（和魔彈射手共用），`boss: false` = Boss 模式的電腦隊友不用（`pickLoadout` 的第三個參數是模式）；`TEST_ARCHETYPES`、`pickTestLoadout` 拿掉了。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.17.0；角色 35（之後從 36 起）；武器代號 66 `boneclaw`（之後從 67 起；程式用 `weaponConfig.index.boneclaw` 找）；動作代號 `ACT.DON` 46；外觀的 `HEADS` 最後 `'skinwalker'`；`sx` 的位元 `LURE.TOPPLE` 4096、`LURE.FLEE` 8192（下一個從 16384 起）；事件 `wr`／`mi`／`fle`；快照 `wr`、`me.wr`／`fl`；名單第 11 欄 = 化名；玩家欄位 `skin`／`don`／`wr`／`topUntil`／`sawSkin`；房間 `decoys`；測試指令 `skin`／`flee`；音效 `foot` 和 `clawrip`／`beastrun`／`pounce`／`skingain`／`skinwear`／`skindone`／`skintear`／`mimiccast`／`shedscream`。沒有新的 `FL` 旗標、輸入位元、角色狀態位元。HTML：`#hud-skin`（＋`-icon`／`-name`／`-note`／`-bar`）、`#hud-lure-fl`；`index.html` 多載入 `skinwalker.js`（`sprites.js` 前）、`guise.js`（`devilshot.js` 後、`render.js` 前）。
- **偽裝是伺服器藏的**（`server/skinwalker.js`，機制、事件、快照格式寫在檔案開頭）：`broadcast()` 送出前的最後一步 `maskFor(觀看者, 封包)` 把偽裝中的人換成化名（皮的主人的編號 + 65536 × 第幾次，所以 `(編號 - 1) % 16` 的顏色一樣）。**之後加新的事件或清單，裡面只要有玩家編號，就要看一下那個檔案開頭的 `EV` 表**；`test/v17-skinwalker.js` 有一項把每個封包整個翻一遍抓漏。
- 自己和隊友看到的是真的編號，另外收到 `msg.wr`，由 `net.js` 的 `dress()` 換成皮的樣子（`e.rw` 真的武器、`e.cid` 外套顏色照誰、`e.skin` 皮主人的名字）。所以**畫面上判斷「這個人看起來是哪個角色」要用 `e.ch`（`game.js` 的 `shownAs(e)`），顏色用 `e.cid || e.id`**，不要用 `charOfId(e.id)`。
- 露餡的接點在 `room.js`（找「V0.17」）：`exposeSkin(p, 原因)`。之後加新的攻擊方式或會控制人的技能，要記得在出手、被控制的地方呼叫它。
- 恐懼沿用魅惑（`p.charm` 多 `flee: true`）；撲倒 = 暈眩加 `topUntil`（只影響畫面）。
- **腳步聲**（所有角色）：`game.js` 的 `footsteps()`／`foot()`，照移動的距離在瀏覽器算，伺服器不送；步距、聽得到的距離、每秒上限在 `STRIDE`／`STRIDE_RUN`／`HEAR`／`STEP_MAX`（V0.17.1：`NEAR` 以內不受上限管，漏掉一步就會被當成偽裝），不出聲的動作在 `MUTE_ACT`。學舌的假腳步用同一個 `foot()`，之後改音量兩邊會一起變。`Audio.play` 多第 6 個參數（聽得到多遠）。
- 電腦對手：`bots.js` 的 `canSee`（看穿以前不當成對手）、`spot`／`lure` 兩個難度數字、`wantSkin`、`charSkillMove`。電腦對電腦時電腦操作的皮行者偏弱（擊殺大約是死亡的四分之一）。
- 畫面：`public/js/skinwalker.js`（`PA.Skinwalker`，37 個姿勢在 `POSE`，Node 也能載入）、`guise.js`（`PA.Guise`，影格 `img()` 第一次用到才算）。**不能對「偽裝中的敵人」多畫任何東西**——瀏覽器也沒有資料可以畫。
- 預覽伺服器：這個 worktree 的 `.claude/launch.json` 有 `pixel-arena-skinwalker`（連接埠 3317，沒有進 git），從 worktree 開的對話 `preview_start` 直接讀得到。

## 角色「魔彈射手」（V0.16，V0.18 起是正式角色）

- 使用者的原話在下面的「V0.16 需求」。V0.18 轉成正式角色（電腦對手的配置見「皮行者」那一節）。
- 需求沒寫的細節是製作端定的，26 條在 `CHANGELOG.md` 的 V0.16 最後，**使用者已確認**（2026-12-24，列給使用者後回「照定」）。比較大的幾個決定：被火燒死、用技能或投擲物殺死愛人都算親手；第七發一定死、什麼能力都擋不住；射完還留在瞄準；沒拖曳就照「本體 → 法陣」的方向；喪屍、Boss、劇本模式直接解鎖。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.16.0；角色 34（`marksman`，接在劇本的 `st_*` 後面，之後從 35 起）；武器代號 63 `magicbullet`、64 `hexfire`、65 `recoil_bullet`（**程式一律用 id 找**：`weaponConfig.index.magicbullet`、`hexfireW`、`recoilW`）；動作代號 `ACT.HEXAIM` 42／`HEXCAST` 43／`HEXSKILL` 44／`HEXDOOM` 45；外觀的 `HEADS` 最後 `'marksman'`、`look.flame`；`sx` 的位元 `LURE.HEXFIRE` 2048（下一個從 4096 起）；事件 `hxa`／`hxn`／`hxf`／`hxr`／`hxe`／`hx7`／`pct`；快照 `hc`／`hb`／`hp`、`me.pt`／`hr`／`lf`／`hf`；玩家欄位 `mz`／`mc`／`md`／`pt`／`hxf`；房間 `bolts`／`pours`／`trails`；測試指令 `pact`／`hexfire`／`hexload`；音效 `hex*` 十五種。**沒有新的 `FL` 旗標、輸入位元、角色狀態位元。**`index.html` 多載入 `marksman.js`（`sprites.js` 前）、`hexart.js`、`devilshot.js`（`allure.js` 後、`render.js` 前）。
- 資料：`shared/characters.js` 最後的 `marksman`——被動 `pierce` 多 `burnDamage`／`burnTime`／`burnTick`（真的打到人就點火）、被動 `pact`、技能 kind `seeker`／`downpour`（`build()` 照 `curve` 算好每一次多少在 `shares`）／`seventh`；`shared/weapons.js` 的武器欄位 `circle`（瞄準、畫法陣才射得出去）。
- 伺服器：**`server/marksman.js`**（新；`install(Room, 工具)`，機制、事件、快照格式寫在檔案開頭），`room.js` 只有接點（找「V0.16」）。
  - 瞄準不用新的輸入：瀏覽器照樣送準心相對於身體的角度和距離，本體不動，`hexPoint()` 還原出世界座標。按下、放開左鍵的那一筆輸入直接在 `applyInput` 裡處理（`hexInput`）。`p.mz.ph`：1 瞄準、2 按著畫、3 前搖。
  - **滾輪轉法陣（V0.27.1）**：輸入封包可以有第 5 個數字 = 法陣現在的角度，只有瞄準中滾過滾輪才送（觸控、電腦對手、沒滾過都是四個）；`onInput` 檢查是正常的數字，只有 `hexInput` 會看，前搖開始後不看。之後別的功能要在輸入後面加數字，從第 6 個起。滾輪和拖曳誰算數是瀏覽器決定的（最後動的那個；`devilshot.js` 的 `aim()`、`turn()`、`facing()`）。一格幾度在 `magicbullet.circle` 的 `turn`／`turnFast`／`turnGap`。滾輪事件先問 `Input.on('wheel')`（回傳 true = 用掉了），沒人要才換武器。沒有新的編號。
  - 契約 `p.pt.st`：0 沒有對象、1 詛咒中、2 解除、3 不觸發。抽 `pactDraw`、解除 `pactKill`（在 `kill()`）、第七發 `hexFire` → `p.md` → `recoilHit`（直接 `hp = 0`，不走 `damage()`）。
  - 之後加「會中斷施放」的東西：呼叫 `interrupt()` 就會連瞄準一起中斷（`hexBreak`）。加「指定得到誰」的條件時，`hexTarget`、`updateTrails` 也要一起看。
  - **每個人收到的東西不一樣**：誰是愛人只送給射手（`pct`、`me.pt`），愛人只收到自己的火焰幾級（`me.lf`）；瞄準中的人事件多用準心的位置算一次（`evVisible` → `hexEye`）。
- 電腦對手：`server/hexbot.js`（新）；手上的武器有 `circle` 就走那裡。別的電腦躲法陣是 `bots.js` 的 `dodgeHex` ＋ `marksman.js` 的 `hexDanger`。
- 畫面：
  - `public/js/marksman.js`（`PA.Marksman`）：48×48、8 個方向 × 30 個姿勢（`POSE`），和 `rider.js` 同一種做法；`pick(狀態)` 挑姿勢。Node 也能載入。
  - `public/js/hexart.js`（`PA.HexArt`）：法陣 `circle`／`stack`、火焰 `fire`、光束、鎖鏈、子彈圖示的像素影格，只算像素。
  - `public/js/devilshot.js`（`PA.DevilShot`）：其他全部——鏡頭 `aim`／`camera`、`drawGround`／`drawTop`／`drawScreen`、愛人的標記和畫面邊緣、屍體 `corpse`。每個進入點包了 `guard()`。
  - **影格的規矩**：`img(key, make, slot, may)` 第一次用到才算、存成小畫布；一幀花在算影格的時間超過 `SPEND`（4 毫秒）就先沿用同一個東西的上一格。加新的特效要給 `slot`，不然慢的手機會頓一下。`debug.stat.late` 是沿用了幾次。
  - 觸控：瞄準中 `PA.DevilShot.aiming`，準心在畫面中央、左搖桿推視角（`touch.js` 的 `hexing()`／`hexPoint()`）。
- 效能（製作端的電腦，真的瀏覽器一幀一幀量）：E 最重，平均 0.9 毫秒一幀、最慢 4.8；自己的特效一幀最多約 316 次繪圖呼叫。模擬慢 10 倍的裝置最慢一幀多花約 17 ~ 19 毫秒。真的低階手機沒有試過。
- 預覽伺服器：這個 worktree 的 `.claude/launch.json` 有 `pixel-arena-marksman`（連接埠 3316，開著測試角色和測試指令；沒有進 git）。在 worktree 裡開的對話，`preview_start` 讀的是 worktree 自己的那一份。

## 角色「魅魔」（V0.12，正式角色）

- 使用者的原話在下面的「V0.12 需求」。正式角色（沒有 `test`），選單現在是吸血鬼、溫迪戈、巫妖、杜拉罕、魅魔。
- 需求沒寫的細節是製作端定的，34 條在 `CHANGELOG.md` 的 V0.12 最後；列給使用者的是其中的重點 18 條（不是逐條全文），使用者回「是」（2026-12-23），**已確認**。比較大的幾個決定：「主動技能擊殺」只算 Q／E／C 六招的最後一下；第一階段的攻速 +20% 兩把武器都算（巨口實際 0.75 秒一發）；「技能範圍 +20%」= 半徑和施放距離都乘（第二套實際上都是加過的數字）；被魅惑的人用 60% 速度走過去、受傷不會解除；Q 的吸取誰打的都算；嫉妒的奪取「搶走增益」= 對方失去、魅魔每個再 +10%（不把效果本身搬過來）；角色圖加了長手套、頭髮畫成深紫。
- **對戰畫面只能顯示「高貴的品格」（`chr.noble.state`）**，被動的名稱「陽具享樂」（`chr.noble.name`）和它的註解（`chr.noble.note`）只在角色卡和圖鑑出現；註解要直接顯示在名稱正下方、字比較大、粗體、有底色、不能摺疊（使用者指定）。之後改 HUD 或提示文字時不要把 `noble.name` 放進對戰畫面。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.12.0；角色 17（`succubus`）；武器代號 61 `tailwhip`、62 `gluttony`（**程式一律用 id 找**）；動作代號 `ACT.WRATH` 40、`ACT.LURE` 41；外觀的 `HEADS` 最後 `'succubus'`。**沒有新的 `FL` 旗標、輸入位元、角色狀態位元**（都用完了）：這一類的狀態放在快照另外的 `sx` 清單（`[[玩家, 位元], …]`，位元見 `CHARS.lure`／`lureBits`／`lureOf`）——**之後別的角色要加「每個人身上看得到的狀態」可以在 `LURE` 後面接著用位元（現在用到第 10 位），不用再擠旗標**。事件名 `crv`／`stl`／`chm`／`chx`／`lch`／`abj`／`bow`／`env`／`dsr`／`dsx`／`kis`／`pit`；`cs` 的階段 30 ~ 33；快照 `sx`／`ab`、`me.cv`／`cz`／`aj`／`bw`／`ed`／`eb`／`hz`／`ds`；`shot` 第 8 欄；玩家欄位 `cvK`／`cvS`／`charm`／`charmFree`／`abj`／`abjAt`／`bow`／`envd`／`envy`／`hz`／`des`／`pitS`、`p.air.wrath`；房間 `kisses`／`pits`／`abjRoll`；測試指令 `lure`；傷害的 `o.act`（這一下是主動技能造成的）。技能的傷害沿用既有代號（第一套 27／33／34、第二套 39／40／41、流血 36）。HTML／CSS：`#hud-crave*`、`#hud-lure*`、`#hud-stageup*`、`#hud-slot-lock`；`index.html` 多載入 `lilim.js`（`sprites.js` 前）、`allure.js`（`wildhunt.js` 後、`render.js` 前）。
- **`me.cm` 的意思擴大了**：V0.12 起是「減速 × 加速」合起來的移動速度倍率，不是 1 就送；`net.js` 的 `chillMove()` 改成有送就乘、不看 `FL.CHILL`／`WHISPER` 旗標。之後加會改移動速度的東西：伺服器接在 `slowOf`（減速）或 `lureMove`（加速）那一類的地方，快照的 `cm` 會自己帶過去，前端不用改。
- 資料：
  - `shared/characters.js` 最後的 `CHARACTERS.push({ id: 'succubus' … })`（前面的註解列了每個欄位）。新的通用欄位：`charm`（魅惑的 `speed`／`stop`／`immune`）、被動 `craving`（`per`、`tiers`；`build()` 算好 `mods[第幾階]`、`setStage`，並整理出 `c.stageLocks`、`c.sets.lockStage`）、`noble`（`state`／`note`／`at`／`skillRange`）、`abject`（`build()` 補 `bleedDps`／`bleedTime`／`bleedTick` 給既有的 `applyBleed` 用）；技能 kind `kiss`／`abyss`／`haze`（在 `CHARGE_KINDS`：先蓄力、共用 `p.hw`）／`pride`／`wrath`／`envy`。
  - `shared/weapons.js`：`tailwhip`（`body: true`）、`gluttony`（槍的新欄位 `maw`、`hitHeal`）；`moveMods` 把 `ACT.WRATH`／`ACT.LURE` 當作不能動。範例配置多一組「夜之女王」。
- 伺服器：**`server/succubus.js`**（新；`install(Room, 工具)`，機制、事件、快照格式寫在檔案開頭），`server/room.js` 只有接點（找「V0.12」）：
  - 階段：`equip()` 裡的 `lureEquip`（生命上限、鎖著的技能組換回第一套）、`kill()` 的 `lureKill`（`o.act` 而且對方不是 `zb`）、`lureStageUp`、`lureClear`（死亡、重生）；`weaponOpen` 多看 `lureWeaponOpen`；`trySwap` 鎖著時送 `stl`；`attackCd`、近戰揮擊的距離、`fire()` 的射程（`lureReach`）、`modsOf` 的 `eqMove`（`lureMove`）、`slowOf`（`lureSlow`）、`damage()` 的倍率（`lureDealt`）。冷卻打折在 `lureCd`（只有這個檔案裡設冷卻的地方會乘）。
  - 魅惑：`applyCharm`／`tickCharm`／`endCharm`／`charmable`。`updatePlayer` 開頭 `tickLure`，接著 `stunned = now < p.stunUntil || !!p.charm`——**被魅惑在 `updatePlayer` 裡一律當成被暈眩**（所以新加的「被暈眩會中斷」的東西自動也會被魅惑中斷）；`actOf` 最前面回 `ACT.LURE`；`applyInput` 的 `locked`。`damage()` 扣完血之後 `charmLeech`。
  - 技能：`startCharSkill` 交給 `startLure`；`updateHurlWind` 蓄力完成交給 `lureRelease`；`updateAir` 落地交給 `wrathLand`；`step()` 的 `updateKisses`／`updatePits`。被擊飛的人沿用杜拉罕的 `la` 事件。
  - `damage()` 還多了：`tryAbject`（`dealt > 0`、攻擊者有 `abject`、不是 `nocombo`）、武器的 `hitHeal`。
  - `broadcast()`：`sx`、`ab`、`lureMe`（給自己的欄位）、`cm`。`evVisible` 多 `stl`／`kis`／`pit`／`env`／`dsx`（其餘新事件是以玩家為中心的，走預設那一條）。
  - `server/bots.js`：`ARCHETYPES` 最後兩組；`charSkillMove` 六種 kind；換技能組多看 `setOpen`；`chooseWeapon` 血少於六成時換成有 `hitHeal` 的槍；`BAND.gluttony`。
- 畫面：
  - `public/js/lilim.js`（新，`PA.Lilim`）：和 `rider.js` 同一種做法。59 個姿勢在 `POSE`（第一型態 0 ~ 21，第二型態同名的 = `POSE.F2` + 編號，只有第二型態有的是 44 ~ 58）；`pick(狀態)` 挑姿勢（`form`／`set`／`t`／`moving`／`swing`／`cast`／`charge`／`air`）；`info[方向][姿勢]`（`head`／`eyes`／`hand`／`tail`／`wingL`／`wingR`）；`UP` 0／`LIFT` 9／`RING` 15／`FLOAT` 5。只投影 0° 和 45° 兩個方向，其餘是像素轉 90° 再打光。Node 也能載入。
  - `public/js/allure.js`（新，`PA.Allure`）：魅魔這一類的畫面全部在這裡——`pose`／`lift`／`floatH`、`under`／`over`、`maw`（巨口子彈）、`drawGround`／`drawTop`／`update`／`ambient`、`onSkill`／`onEvent`／`onSwap`／`onHit`／`swing`／`muzzle`／`mawEnd`／`onDeath`／`reset`。自己的一小池粒子（最多 240）；深淵、香霧、地裂畫一次存起來。每個進入點包了 `guard()`（順便數呼叫次數：`PA.Allure.debug.calls`）。
  - 其他檔案只有接點（找「V0.12」）：`sprites.js`（`genTallSheet` 看到 `head: 'succubus'` 用 `PA.Lilim`，回傳多 `lilim`／`float`／`info`；`drawLilimDown`；武器圖；圖示 `weapon:tailwhip`／`weapon:gluttony`／`passive:craving`／`noble`／`abject`／`charm`／`ckind:*` 六個／`cset:succubus:0`／`1`；圖示調色盤多 `f`／`F`／`d`／`v`／`V`）、`render.js`（`liftOf`、`tallPose`、`riseOf`、`floatOf`、`drawPlayer` 的 `under`／`over`——條件是「角色有 `craving` 或 `e.lx` 不是 0」，所以任何角色被魅惑都會畫；`draw` 的兩層；`drawWeapon` 遇到 `maw` 不畫；巫妖腳下的小法陣改成 `cdef.sets && !cdef.craving`）、`game.js`（`AL`／`ACTX`、`onHit`、`shot` 的第 8 欄、`cs` 交給 `AL.onSkill`、12 個新事件、`st`、`die` 的流血顯示成 `abject.state`、給 HUD 的 `h.cv` 等）、`net.js`（`Net.sx`／`lureOf`／`pits`／`stageNow`／`setOpen`、`weaponOpen` 多看 `stageLocks`、`entities()` 每個人多 `lx`、`carried()` 多兩個動作、`chillMove`）、`effects.js`（子彈的 `b.mw`）、`hud.js`／`index.html`／`style.css`（`HUD.stageUp(階段, 角色, 是否獲得 noble)`）、`lobby.js`／`lobby.css`（`nameNote`、`lurePassives`、`formPreviews`；`.lb-name-note`）、`touch.js`／`touch.css`、`audio.js`（`kiss`／`charm`／`mawshot`／`mawbite`／`stageup`）、`wildhunt.js`（`onLaunch` 的提示字：對方不是會騎乘的角色就寫「擊飛」）。
- 預覽伺服器：preview 工具讀的是**主資料夾**的 `.claude/launch.json`（worktree 裡的那一份它讀不到）；這次在主資料夾那一份加了 `pixel-arena-succubus`（連接埠 3312，`process.chdir` 到這個 worktree 再啟動；沒有進 git）。看角色圖不用開瀏覽器：`PA.Lilim.build(look)` 的結果用 Node 寫成放大的 PNG（小工具在這次對話的暫存資料夾，沒有進 repo）。

## 角色「杜拉罕」（V0.11，正式角色）

- 使用者的原話在下面的「V0.11 需求」。正式角色（沒有 `test`），選單現在是吸血鬼、溫迪戈、巫妖、杜拉罕。
- 需求沒寫的細節是製作端定的，21 條在 `CHANGELOG.md` 的 V0.11 最後；使用者回「照定」（2026-12-23），**已確認**。比較大的幾個決定：按鍵照原話用 X（杜拉罕沒有兩套技能組，C 空著）；騎乘的冷卻從下馬開始算；Q 也破防；「強制擊飛」蓋過不屈和狼之時刻的不會被暈眩，但第 2 級以上的溫迪戈和 Boss 撞不動；被暈眩、被抓住會摔下馬；騎乘中可以衝刺。
- 用掉的編號（合併時可能撞到的）：`VERSION` 0.11.0；角色 16（`dullahan`）；武器代號 59 `thornblade`、60 `char_skill_mount`（**程式一律用 id 找**：`weaponConfig.index.thornblade`、`mountW`；`audio.js` 和 `sprites.js` 也是）；動作代號 `ACT.BEHEAD` 33；外觀的 `HEADS` 最後 `'headless'`；快照的角色狀態那一欄（`charBits`）第 29 位（騎在馬上）、第 30 位（被破防，任何角色，連有「血之歡喜」的也會 OR 上去）：`CHARS.riderBits`／`mountedOfBits`／`brokenOfBits`——那一欄現在只剩第 31 位沒用（位元運算裡是負數，不要用）。事件名 `la`／`gk`；`cs` 的階段 20、21；快照 `me.mt`／`gk`；玩家欄位 `ride`／`bh`／`gbUntil`；測試指令 `ride`／`gbreak`；傷害的 `o.pc`／`o.force`。**沒有新的 `FL` 旗標、輸入位元**。HTML／CSS：`#hud-mount`（＋`-icon`／`-cd`／`-num`／`-name`）、`#touch-set.mount`；`index.html` 多載入 `rider.js`（`sprites.js` 前）、`wildhunt.js`（`gilded.js` 後、`render.js` 前）。
- 資料：
  - `shared/characters.js` 最後的 `CHARACTERS.push({ id: 'dullahan' … })`。新的通用欄位：`mount`（騎乘，按 X；`build()` 整理成 `c.mount`，放進 `allSkills`——uid 接在最後、`slot` 5、`kind` `'mount'`；不能和 `sets` 一起用）、被動 `rider`（`armor`／`shield`）、`headless`；技能 kind `behead`（`total` 是 `build()` 算的）；`dash` 多 `mounted`／`force`／`guardBreak`；`hunger.anchor`（溫迪戈 2）、`CHARS.anchored(c, 等級)`。
  - `shared/weapons.js` 的 `thornblade`（`body: true`）、`char_skill_mount`（`ofKind: 'mount'`）；`moveMods` 把 `ACT.BEHEAD` 當作不能動。範例配置多一組「狂獵」。
- 伺服器：**`server/dullahan.js`**（新；`install(Room, 工具)`，事件格式寫在檔案開頭），`server/room.js` 只有接點（找「V0.11」）：
  - 騎乘：`trySwap()` 看到沒有 `sets`、有 `mount` 就交給 `tryMount`；`mountUp`／`dismount(p, now, 原因)`（原因 0 時間到、1 自己按、2 放了別的技能、3 被控制、4 死亡）；`tickRide`（`updatePlayer` 前段：到期、被控制下馬；走動中的撞擊，`p.ride.hit` 記同一人的間隔）。移動速度在 `modsOf` 的 `eqMove`；不能普攻在攻擊那一段前面；`startCharSkill` 裡放的不是 `mounted` 的技能就先下馬。冷卻記在 `p.ccd[mount.cdUid]`（上馬時先記「持續 + 冷卻」，下馬時改成「現在 + 冷卻」）。
  - 衝撞：`updateDash` 的貫穿那一條路，`cfg.mounted` 就交給 `dashRam` → `ramHit`（傷害帶 `o.pc` = 角色的 `rider`、`o.force`；回傳 true = 撞上 `unmovable(q)`（`q.bo` 或 `CHARS.anchored`）→ `endDash` ＋ `dashBlocked`）。
  - `damage()`：`o.pc` 蓋過攻擊者的 `chr.pierce`（只有這一下無視護甲／盾牌）；`o.force` 讓受害者的 `resist`、`pierce.noStun` 不算（升空、誓約、被抓住、被釘住照舊不會被擊退暈眩）；受害者有 `headless` 就不暴擊（`forceCrit` 也不算）。
  - 破防：`guardBreak(q, a, 秒, now)` 設 `q.gbUntil`；`updatePlayer` 算 `p.blocking` 的那一行多看它。
  - 連斬：`p.bh`（`startBehead`／`updateBehead`／`endBehead`）——`busy`、`modsOf` 的 `frozen`、`applyInput` 的 `locked`、`actOf`、`interrupt`、`releaseAll` 都有它；`updatePlayer` 在擊退位移之後、抓取之前處理（所以會被擊退，不像品牌經理的 `p.seq`）。
  - `server/bots.js`：`ARCHETYPES` 最後兩組（加在最後，前面的索引沒變）；`fight()` 的上馬（技能那一段前面）和騎乘中的走位／下馬（一般攻擊那一段的 `p.ride` 分支）；`charSkillMove` 的 `behead`。
- 畫面：
  - `public/js/rider.js`（新，`PA.Rider`）：和 `knight.js` 同一種做法（只取樣表面），單位 = 像素。21 個姿勢在 `POSE`（0 ~ 12 走路的、13 ~ 20 騎馬的）；回傳的格式和 `PA.Tall.build()` 一樣，多 `info[方向][姿勢]`（`neck`／`tip`／`hilt`，騎馬的多 `mane`／`tail`／`hooves`／`eyes`）、`LIFT_RIDE`。Node 也能載入。**格子只有 48：劍尖、尾巴離中心不能超過 22 px 左右**，改姿勢後用測試的「沒有碰到格子的邊」檢查。
  - `public/js/wildhunt.js`（新，`PA.WildHunt`）：姿勢 `pose`、`under`／`over`（會動的藍火）、`drawBroken`、`launchH`、`drawGround`／`drawTop`、`ambient`（火星、馬蹄印和馬蹄聲、速度線）、`swing`、`onHit`（頓幀、震動、火花都在這裡調）、`onSkill`／`onLaunch`／`onGuardBreak`。自己的一小池粒子（最多 240）；刀光用畫布的圓弧；斬痕、腳下的光暈存成圖。每個進入點包了 `guard()`。
  - 其他檔案只有接點：`sprites.js`（`genTallSheet` 看到 `head: 'headless'` 用 `PA.Rider`，回傳多 `info`／`rider`；`drawRiderDown`；`stillBlue`；圖示 `weapon:thornblade`／`passive:rider`／`passive:headless`／`ckind:behead`／`ckind:mount`）、`render.js`（`liftOf`、`tallPose`、`drawPlayer` 的撞飛高度／騎馬的影子／`under`／`over`／`drawBroken`、`draw` 的兩層）、`game.js`（`WH`／`wctx`、`onHit` 的技能和普攻、`cs` 交給 `WH.onSkill`、`la`／`gk`、`swingFx`、`updateVis` 的 `ambient`、`h.mt`／`h.gk`、開機後先把正式角色的 48×48 圖算好）、`net.js`（移動預測：`rideMove`、`guardBroken`、`carried` 多 `ACT.BEHEAD`）、`hud.js`／`index.html`／`style.css`（`#hud-mount`）、`touch.js`／`touch.css`（X 鈕）、`lobby.js`（`dash` 的騎馬衝撞、`behead`、`mount` 的說明，兩個被動的卡片）、`audio.js`（八個新音效、大劍的揮擊與命中）。
- 頓幀：`FX.hitstop` 一次最長 0.12 秒，而且設定裡關掉「慢動作」就沒有（既有的行為）。
- 在瀏覽器看的方法照巫妖那一段。這次的預覽伺服器是 worktree 裡的 `.claude/launch.json`（`pixel-arena-dullahan`，連接埠 3311，沒有進 git）；看角色圖不用開瀏覽器：`PA.Rider.build(look)` 的結果用 Node 寫成放大的 PNG（小工具在這次對話的暫存資料夾，沒有進 repo）。

## Boss 模式（V0.10）

- 使用者的原話在下面的「V0.10 需求」。規則、數字、台詞都是製作端定的（`CHANGELOG.md` 的 V0.10，21 條），使用者回「照這版定」，**已確認**。
- 資料：
  - `shared/modes.js` 的 `boss`（`coop`；`boss` 欄位是規則的數字，每一項旁邊有說明）。
  - `shared/characters.js` 最後的四筆：`boss_sovereign`（12）、`boss_brandmgr`（13）、`bloodling`（14）、`nailsworn`（15）。用 `derive(來源 id, 不同的地方)` 從測試用角色的原始資料深層合併出來——**改測試用角色的數字，Boss 沒有自己寫的那些也會跟著變**。
  - 角色的 `boss` 欄位（`epithet`／`brief`／`tips`／`phases`）由 `bossOf()` 整理；每個階段：`at` 剩多少生命進入、`skills`（招式代號 = kind，強化版寫 `'lash+'`，空白鍵的飛行寫 `'flight'`）、`gap` 出招間隔、`dealt` 傷害倍率、`speed`、`attack`、`volley`、`domain`、`minions`。
  - 沒有新的武器代號、`FL` 旗標、角色狀態位元。
- 伺服器：`server/boss.js`（新，狀態、事件 `bo`、快照 `bo`／`bd` 的格式寫在檔案開頭）。
  - `BossFight`：流程、復活次數、救人、小怪、傷害統計；`BossBrain`：繼承 `bots.js` 的 `Bot`，自己挑目標（仇恨）和出招（`allowed`／`fight`／`volley`／`watchCast`）。
  - Boss 是 `addPlayer(…, { npc })` 加進來的玩家（`p.zb = 1`、`p.bo = true`，編號 `maxPlayers + 1`），所以招式、傷害、隊伍判斷都照一般規則。
  - 其他檔案只有接點（搜尋「V0.10」）：`room.js`（一次最多扣多少、控制免疫、減速上限、復活、結算）、`monarch.js`（血繭、處決可以救）、`brandmgr.js`、`bots.js`（`dodgeWarn`：電腦隊友閃預警）、`index.js`（照選的 Boss 分房間）、`store.js`（贏了算勝場）。
  - 測試指令 `boss`（`{ phase, hp, revives, freeze, rest, tp, use, on }`，都可以省略；回傳現在的狀態）。Boss 不會對無敵的人放招，測出招時玩家不要設 `invulnUntil`。
- 畫面：`public/js/bossview.js`（新，`PA.BossView`）；`hud.js` 的 `HUD.boss`、`game.js` 的 `onBoss`、`lobby.js` 的 `setBoss`、`render.js`（Boss 照 `cdef.boss.size` 畫大、不畫頭上的血條）、`PA.Settings` 的 `boss`。`PA.Sprites.prep(編號)` 一次畫一格角色圖，倒數時用。
- 難度的量法：在 Node 裡開 `Room`、放電腦玩家、不接網路跑到結算，每組 20 場看勝率（一場不到一秒）。調的是 `phases` 的 `dealt`。
- **V0.10.1 品牌經理 Boss 多了東西**（兩個新被動、第二套技能、最後一搏；血宴君王 Boss 沒動）：見「測試用角色「品牌經理」」那一節最後的「V0.10.1 追加的」。階段多一個欄位 `relic`。那一次量勝率改成每組 60 場（20 場的誤差有 ±11 個百分點），數字也在那裡。

## 測試用角色「品牌經理」（V0.9.5）

- 使用者的原話在下面的「V0.9.5 需求之一」。和利刃一樣預設關閉、數值先不管平衡。**之後同一筆資料要做成 Boss 模式的 Boss、最後削數值轉成正式角色**，所以能力都寫成設定檔裡的通用欄位，伺服器邏輯只看欄位和技能的 kind、不看角色 id。轉成正式角色：拿掉 `brandmgr` 的 `test: true`、把數字改小（電腦對手的 `ARCHETYPES` 要另外加）。
- 需求沒寫的數字和細節是製作端定的，完整清單在 `CHANGELOG.md` 的「V0.9.5 之一」最後（19 條）；總指揮把重點列給使用者（不是逐條全文）後，使用者回「是」（2026-12-22），**已確認**。
- **角色圖是使用者後來指定的**：俯視角、48×48、半人馬式的四足（第一版做成 104×104 斜上方看的兩足全身，被退回重畫）。
- 用掉的編號（原本在分支上是版本 0.9.4、角色 10、武器 50 ~ 52；2026-12-22 合併時排到血宴君王後面）：
  - 角色編號 11（`brandmgr`）；`VERSION` 0.9.5；測試檔 `test/v095-brandmgr.js`、程式裡的標記是「V0.9.5」。
  - 武器代號 56 `maul`、57 `nail_pursuit`、58 `char_skill_sever`——**程式一律用 id 找**（`weaponConfig.index.maul`、`nailW`、`severW`，`sprites.js` 的武器圖也是），所以合併時往後挪沒有改別的地方。`audio.js` 沒有巨錘專屬的聲音（用預設的）。
  - 動作代號 `ACT.DECREE` 30、`CRUSADE` 31、`VAULT` 32（故意從 30 起跳；血宴君王用 19 ~ 23）。
  - **沒有新增 `FL` 旗標**（32 位元用完了）：改用快照每位玩家那一列的第 9 欄（角色狀態，`charBits`）的第 20 位（被金釘釘住，任何角色；血宴君王的「被釘住」是另一回事，在第 19 位）、第 21～22 位（保存神域幾層）、第 23～26 位（釘子追擊幾次）；`CHARS.brandBits`／`nailedOfBits`／`domainOfBits`／`oathOfBits`。有「血之歡喜」的角色那一欄是增益減益的位元（第 0～7 位），高位照樣 OR 上去。
  - 事件名 `tg`／`sq`／`nl`／`np`／`gd`／`ob`；`cs` 的階段 10～16；快照 `me.gd`／`ob`／`nd`（`mh` 也送）；玩家欄位 `gd`／`ob`／`seq`／`nl`、`p.air.vault`；房間 `hails`／`rifts`／`nailQ`；測試指令 `domain`／`oath`／`nail`；傷害的 `o.chase`。
  - HTML／CSS：`#hud-brand`（＋`-icon`／`-name`／`-pips`／`-note`）、`#hud-oath-*`、`#hud-banner`（＋`-who`／`-name`／`-en`）；`index.html` 多載入 `knight.js`（在 `sprites.js` 前）、`gilded.js`（在 `render.js` 前）。
- 資料：
  - `shared/characters.js` 的 `brandmgr`。新的通用欄位：被動 `domain`（`start`／`kill`／`max`、`damage`／`attackSpeed`／`move`／`hp`／`range` 每層多少）、`oath`（`start`／`max`／`per`、釘子的 `damage`／`delay`／`interval`／`leash`）；技能 kind `verdict`／`impale`／`crusade`／`sever`（後兩種欄位一樣，`sever` 是強化版，`pin*`／`leap*`／`slam*` 填 0 就沒有那一段）；技能的 `evolve`（`{ at, …技能 }`：`build()` 做成另一個技能，uid 接在固定三格後面、`cdUid` 指回原本那一格；`skillsFor()` 不管它，要用 `CHARS.evolveOf(c, 技能, 層數)` 換，`slotSkills` 多第 5 個參數）；`announce`；外觀 `knight`／`glow`。
  - `shared/weapons.js` 的 `maul`（近戰武器的 `slam`：`range`／`width`／`speed`／`damage`／`knockback`／`stun`；`body: true`）；`moveMods` 把三個新動作當作不能動。
- 伺服器：**`server/brandmgr.js`**（新；`install(Room, 工具)` 把函式加到 `Room.prototype`，事件格式寫在檔案開頭），`server/room.js` 只有接點（找「V0.9.5」）：
  - 被動：`brandMods`／`brandHp`／`brandSpawn`（`spawn` 裡 `equip` 之後呼叫）／`brandGain`（`kill()`）／`oathGain`；`damage()` 的傷害倍率、`attackCd()`、`modsOf()`、近戰揮擊的距離。
  - 釘子追擊：`damage()` 的 `o.chase`（一次攻擊的記號物件：揮擊的 `p.swing`、技能的 `seq.tok`）→ `oathChase` → `this.nailQ` → `updateNails`。
  - 砸地：揮擊判定結束、`s.hit` 是空的 → `groundSlam` → `this.rifts` → `updateRifts`。
  - 技能：`startBrand`（`startCharSkill` 交過來）、`updateBrand`（`updatePlayer` 裡 `p.seq` 那一段；階段 `cast`／`mark`／`pin`／`windup`／`charge`／`wait`／`vault`／`recover`）、`brandStrike`、`brandVault`（`p.air = { vault: true }`，`updateAir` 落地時呼叫 `brandLand`）、`brandEnd`；釘雨 `this.hails`／`updateHails`。
  - 被釘住：`nailDown`／`tickNailed`（`q.nl`）；`updateSkills`／`updateFlight` 和混亂、震懾走同一條路；`seize()` 會把釘子弄碎；`interrupt()` 會中斷施放。
  - 預警：`telegraph(施放者, 形狀, x, y, a, b, 方向, 幾秒, 跟著誰)` 只送 `tg` 事件。
  - 和血宴君王碰在一起的地方（合併時加的）：`nailProof(q)`（`q.pin`、`aloft(q)`、`shellOf(q)` 其中一個成立就釘不住、也指定不到；`nailable`／`nailDown` 都看它）、`tickNailed` 看到 `p.pin` 就把金釘拿掉。`room.js` 裡兩邊都加東西的地方（`busy`、`modsOf` 的 `frozen`、`applyInput` 的 `locked`、`charBits`、`damage()` 的擊退）兩個條件都留著。
  - `server/bots.js`：`charSkillMove` 的四種 kind；被釘住、施放中不按技能。
- 畫面：
  - `public/js/knight.js`（新，`PA.Knight`）：俯視 48×48 的半人馬角色圖。和 `tall.js` 同一種做法（立體形狀投影），鏡頭在正上方、只取樣表面；16 個姿勢在 `POSE`；回傳多 `info`（頭、錘頭、左手、胸口、後半身尾端、四隻蹄在每一格裡的位置）。Node 也能載入。
  - `public/js/gilded.js`（新，`PA.Gilded`）：這個角色的畫面全部在這裡——自己的一小池粒子、`drawGround`／`drawTop`、預警、釘雨、地裂、釘子追擊、`pose`、`under`／`over`（神域光圈、輪廓的金光、背後的釘子）、`ambient`、`drawNailed`、`onSkill` 等事件處理。
  - **V0.9.6 起 `gilded.js` 的畫法**（效能）：留在場上的東西不再每一幀一格一格重畫。地裂是一組一組的（`pushRift`／`bakeRift`：第一次要畫時畫到離屏畫布，左半亮金、右半暗金，之後只貼圖；裂開的過程用圓形裁切）；大法陣 `addSigil`／`bakeSigil`（不借用 `FX.sigilAt`）；神域光圈 `auraOf(層數)`；大的震波 `waves`（`ring()` 看半徑自己決定要不要借用 `FX.ring`）、揮擊的弧光 `sweeps`（`addSweep`，不借用 `FX.arc`）用畫布的圓弧；預警用 `disc`／`seg`／`ringAt`（半徑固定的像素圓存起來重複貼）；釘子 `spikeAt`／`nailImg`。離屏畫布放在 `pool`（`takeCanvas`／`giveCanvas`）。`PA.Gilded` 的每個進入點都包了 `guard()`（出錯只記一次、畫布狀態還回去）。**之後在這個檔案加特效：半徑或長度超過二三十像素的東西不要每一幀用 `FX.pring`／`pline`／`pdisc` 重畫**（一格一次 `fillRect`，一圈半徑 120 的圓就是七百次）；`test/client-smoke.js` 的「品牌經理」那一段會量它自己一幀的繪圖呼叫（平均要低於 800、最多低於 4000）。
  - 其他檔案只有接點：`sprites.js`（`genKnightSheet`：回傳的格式和高個子角色一樣 `tall: true`，多 `knight`／`halo`／`info`；`drawKnightDown`；武器圖；圖示 `passive:domain`／`passive:oath`／`ckind:*`／`weapon:maul`）、`render.js`（`tallPose` 開頭、`liftOf`、`drawPlayer` 的 `under`／`over`／被釘住、`VAULT` 的高度、血條的生命上限）、`game.js`（`GD`／`GK`／`gctx`、六個新事件、`cs` 交給 `GD.onSkill`、`onHit` 的釘子和四種技能、`swingFx`、`updateVis` 的 `ambient`）、`net.js`（移動預測：`domainMove`、`nailed`、三個新動作；`skillsNow` 照層數換強化版）、`hud.js`（`#hud-brand`、`HUD.banner`）、`lobby.js`、`touch.js`。
- 在瀏覽器看的方法照巫妖那一段（把 `requestAnimationFrame` 換掉、用假的時鐘一格一格推）。要注意：`Net.step` 每兩格才送一次輸入，所以用程式按左鍵要讓 `PA.Input.mouse.left` 維持三格以上；Q／E／C 可以直接送 `KeyboardEvent`。預覽伺服器用 `.claude/launch.json` 的 `pixel-arena-3294`（沒有進 git）。

### V0.10.1 追加的（兩個被動、釘的標記、第二套技能組）

- 使用者的原話在下面的「V0.10.1 需求」。原有的被動和技能不能動。
- **Boss 版也有**（使用者後來說「Boss 版也要加」；細節是製作端定的，`CHANGELOG.md` 第 28 ~ 35 條；使用者回「照這版定」，已確認）：
  - `shared/characters.js` 的 `boss_brandmgr`：技能改成 `sets`（第一套照舊用索引蓋掉 Boss 自己的數字，第二套三招各寫 Boss 的數字——預警久、緩速輕、神域小而短）；`relic`（`every: 15, per: 1`，三階的效果弱一點）；`laststand` 沿用；`oath.markBonus: 0.2`；`phases` 的 `skills` 加 `revelation`／`proclaim`／`vow`（第三階段另外加 `crusade`：被動觸發後神域降回 1 層，C 會變回原本那一招），多一個欄位 `relic`（進入這個階段時「保存」至少幾層：0／10／20）。**Boss 的 uid 也變了**（0 ~ 3 → 3 ~ 9）。
  - `server/boss.js`：`applyPhase` 補「保存」、`brandGain` 改成看 `b.gdb`（真正的層數）；`BossBrain.choose` 的技能組那一條路照層數換強化版（`CHARS.evolveOf`）。Boss 本來就會自己換技能組（血宴君王用的那一套）。
  - `server/brandmgr.js`：神域結束前 `burstWarn` 秒送一個整片的 `tg`（玩家版 1 秒、Boss 1.5 秒）；Boss 的神域每一根金釘另外記進 `this.boss.onWarn`（不送事件，只給電腦隊友躲）。
  - Boss 的最後一搏就是被動 `laststand`：第三階段（真正 3 層）被打到沒血 → 生命 1、神域馬上展開、6 秒鎖血 → 神域結束後再一下才倒下。`BossFight` 不用改（牠只看 `kill()`）。前端在 `gilded.js` 的 `onLastStand` 對全隊打一行提示。
  - **Boss 的難度**：量法照 V0.10（Node 裡開 `Room`、只放電腦玩家、跑到結算）。這次寫的腳本在對話的暫存資料夾（沒有進 repo）：`new Room('sim', { mode: 'boss', boss: 'boss_brandmgr', maxPlayers: 16, hooks: {} })`、`Bots.pickLoadout(rnd, i)` 加電腦、每個 tick `brain.tick()` → `room.step()` → 把 `hit` 事件餵給 `brain.hurt` → `room.broadcast()`，看 `end` 事件的第 3 欄（`slain`／`wiped`／`time`）；把 `Math.random` 換成有種子的才比得起來。**每組 20 場誤差很大（±11 個百分點），這次用 60 場**。普通電腦 1／2／4／8 人：改動前 26／37／47／53 場（43%／62%／78%／88%），改動後 25／38／48／48（42%／63%／80%／80%）；簡單前後都是 3／0／0／0（20 場）；困難改動前 16／17／20／20、改動後 13／17／20／20 場（20 場）。第一版太強（4 人 40%、8 人 5%），調了三輪，調的都是新東西的數字（神域的引爆和金釘、啟示的傷害、約定之錘的速度），原本的 `dealt` 沒動。人多的時候神域引爆和衝擊波一次打到很多人，所以 8 人掉得最多。
- 製作端定的 35 條（玩家版 27、Boss 版 8）在 `CHANGELOG.md` 的 V0.10.1 最後；使用者回「照這版定」（2026-12-22），**已確認**。玩家版比較大的幾個決定：啟示加了 20 傷害（原話沒寫）；「不會被打斷」不含抓取；神域位置固定、人可以走開照常打；被動只看「真正的」3 層；被動觸發的那一次神域馬上展開、鎖血 8 秒；標記只對刻的人有用；第 3 階的衝擊波傷害 ×1.5。
- 用掉的編號：`VERSION` 0.10.1；測試檔 `test/v101-brandmgr.js`、程式裡的標記是「V0.10.1」。**沒有新的角色、武器代號、動作代號、`FL` 旗標**。角色狀態那一欄（`charBits`）多用第 17 位（身上有釘的標記，任何角色）、第 18 位（誓約生效中）、第 27 ~ 28 位（約定之錘第幾階）：`CHARS.brandBits2`／`markOfBits`／`vowOfBits`／`relicOfBits`。事件名 `pv`／`nm`／`nmx`／`sl`／`vw`／`ls`／`df`／`dn`；`cs` 多階段 7（誓約層數不夠）、19（啟示敲下去）；快照 `me.pv`／`vw`／`ls`／`nk`、`gf`；玩家欄位 `gdb`／`gdx`／`pv`／`pvAt`／`vow`／`nmk`／`bsl`／`fsl`／`lsN`／`lsUntil`；房間 `shocks`／`fields`；測試指令 `relic`／`nmark`／`laststand`／`bslow`；傷害的 `o.hammer`。
- 資料（`shared/characters.js`）：
  - `brandmgr` 的技能從 `skills` 改成 `sets`（`shared: false`）：`sets.list[0]`「征伐」= 原本的三招（C 的 `evolve` 照舊）、`sets.list[1]`「保存」= 新的三招。所以 **uid 變了**（第一套 3 ~ 5、強化版 6、第二套 7 ~ 9；Boss 還是 0 ~ 3），`c.skills` 是三個 `null`——要拿三格用 `CHARS.skillsFor(c, null, 第幾套)`，要找有強化版的那一招用 `CHARS.evolving(c)`。技能組裡的技能可以有 `evolve`（`build()` 的 `addEvolve`）。
  - 新欄位：`relic`（`every`／`per`／`max`／`step`／`tiers`，`build()` 算好 `mods[第幾階]` = 累加的效果；`CHARS.relicTier`／`relicMods`）、`laststand`（`at`／`drop`／`uses`／`kind`，`build()` 補 `uid`）、`oath.markTime`／`markBonus`；技能 kind `revelation`／`vow`／`proclaim`。
  - `derive()` 原本先把 `over` 併進 `{ base, test, npc }` 再併到角色上，`over` 裡寫 `null` 的在第一次就不見了（「寫 null = 拿掉」其實沒作用）——改成分兩次併。
- 伺服器（`server/brandmgr.js`，說明在檔案開頭「V0.10.1 追加」那一段）：
  - **`p.gd` 現在是「算幾層」**= max(`p.gdb` 真正有的, `p.gdx` 站在自己的神域裡當作的)；改層數一律走 `brandGain`（改 `gdb`）或 `domainSync`。其他地方照舊只看 `p.gd`。走進自己的神域 `brandHp(p, false)`（不補血，不然走進走出可以一直補）。
  - 約定之錘：`tickBrand` → `tickRelic` → `relicGain`；效果 `relicMods(p)`（`groundSlam` 的寬、長、傷害；`room.js` 揮擊判定結束那一行的 `always`；`damage()` 裡 `o.hammer` 或有 `slam` 的近戰武器打到人就 `nailMark`）。
  - 釘的標記：`nailMark`／`markedBy`；`oathChase` 挑目標和加成。啟示：`this.shocks`／`updateShocks`（`q.bsl`）。誓約：`p.vow`（`damage()` 的倍率、擊退暈眩硬直、`nailDown`、`updateSkills` 的沉默；回復在 `updateNails`）。神域：`openField`／`updateFields`／`endField`（`q.fsl`、`f.pend`）。減速接在 `room.js` 的 `slowOf`（所以移動預測靠原本的 `me.cm`，前端不用改）。
  - 被動：`lastStandGuard`（`damage()` 扣完生命之後）、`lastStandTry`（`monarch.js` 的 `slay`）、`lastStand`；死亡時 `brandDeath`（`kill()` 原本那一行 `v.nl = null; v.gd = 0; v.ob = 0` 換成它）。
  - `server/bots.js`：`charSkillMove` 多三種 kind（電腦本來就會每隔幾秒換技能組）。
- 畫面（`public/js/gilded.js` 後半「V0.10.1」那一段；其他檔案只有接點）：
  - 錘頭的三種樣子 `headPixel`／`headImg(第幾階, 角度, 只留發光的)`（一格一格算、24 個方向各存一張，蓋在角色圖的錘頭上：位置和角度用 `knight.js` 的 `info.hammer`／`info.butt`）、`drawRelic`；`drawMarked`（`render.js` 畫完人之後呼叫：標記圖示、緩速的鎖鏈）；`drawVow`；`shockwave`；神域 `fields`／`bakeField`／`stickNail`／`godImg`／`drawFields`（最底下，預警和地裂蓋在它上面）／`drawFieldTops`／`updateFields`（和快照的 `Net.gf` 對）；小預警 `warns`。`PA.Gilded.debug` 拿得到那幾張存起來的圖（調外觀時用）。
  - 照 V0.9.6 的規矩：大的、留在場上的都是畫一次存起來。`ringAt` 改成半徑 4 以上都存（原本 26 以下每一幀一格一格點）。
  - `hud.js`／`index.html`／`style.css`（`#hud-relic`、`#hud-relic-wrap`、`#hud-brand-st`；誓約的技能格層數不夠寫還差幾層——`hud.js` 和 `touch.js` 的 `lack`）、`lobby.js`（三種 kind 的說明、兩個被動的卡片、釘的標記、技能組裡的強化版）、`sprites.js`（圖示 `passive:relic`／`passive:laststand`／`ckind:*`／`cset:brandmgr:0`／`1`）、`game.js`（八個新事件、`h.pv`／`vw`／`ls`／`nk`）、`net.js`（`Net.gf`）。觸控不用改（三招都是按一下就放，X 鈕本來就有）。
- 畫面效能（2026-12-22 量的。假瀏覽器數繪圖呼叫（`test/client-smoke.js`，只算 `PA.Gilded` 自己的繪圖函式）：原本那一段九秒 平均 476、最多 1600；新的二十一秒（第 3 階神錘、100 層加護、啟示、誓約、神域開兩次、一直揮錘）平均 573 ~ 587、最多 1167 ~ 1180，神域開著的期間平均 623 ~ 639——上限照舊定在平均 800、最多 4000。真的瀏覽器（製作端的電腦，一幀一幀推進、每一幀讓出事件迴圈，數字含讓出去的那一段所以只能互相比）：站著不動 7.1 毫秒一幀；一直揮錘 7.2；神域開著不揮 6.9；**神域開著＋第 3 階＋100 層加護一直揮 8.5（最慢一幀 19.2，420 幀裡 11 幀超過 16.7）**；同樣的量法巫妖輪流放三個技能是 11.2（最慢 34.8，82 幀超過 16.7）。`PA.Gilded` 自己的 JavaScript 時間一幀只有 0.3 毫秒左右，多出來的在別的地方（單機的伺服器模擬、`FX.zap` 的電弧、畫布真正畫出來的時間））。

## 測試用角色「血宴君王」（V0.9.4）

- 需求是總指揮對話轉來的，在下面的「V0.9.4 需求」。和利刃、食腐者之王同一個開關（`/?solo&test`、`PA_TEST_CHARS`、擁有者模式）、預設關閉、數值不考慮平衡。**之後要以它為模板做 Boss 模式的 Boss**，所以伺服器邏輯獨立成一個檔、每個被動和技能都是「角色資料有那個欄位就有那個效果」。
- **名稱和造型是自己的設計**：使用者原本想借鑑別的遊戲的一個角色，這個遊戲不做現成角色的翻版，所以沒有去查、也沒有照著做；需求裡的招式名稱全部換成自己取的（對照表在 `CHANGELOG.md` 的 V0.9.4）。之後使用者提到「杯中滿溢／重建的責任／收穫／紅翼蝠王／殷紅狂怒／紅魔覺醒／食欲／令血凝固…／赤紅洗禮／貪求／自我卑賤化／閹割」時，對應的是「滿斟／不墜王座／血稅／夜翼君臨／暴君的脈搏／血之冊封／御膳／繭中謁見／傾杯成河／苛政／環列儀仗／暴政」。吸血鬼原本的「杯中滿溢」（第四階段）和「紅翼蝠王」（飛行）是另外兩個東西，沒有動。
- 需求沒寫的數字和細節是製作端定的，完整清單在 `CHANGELOG.md` 的 V0.9.4 最後（README 第 5 節「測試用角色：血宴君王」也有一份）；列給使用者後，使用者回「照這版，可以部署」（2026-12-22），**已確認**。比較大的幾個決定：兩組被動同時生效（不跟著 X 換，資料上標了 `group`）；兩套技能的冷卻各算各的；受擊半徑 11 px（走路撞牆的大小不變）；眷屬強制用吸血鬼、和君王同一隊。
- **接在狼之時刻後面**（2026-12-22）：編號重排成 角色 10、武器代號 50 ~ 55、動作代號 19 ~ 23；狀態旗標已經用完（最後一個是 `FL.MUTE`），「被釘住」改放在快照的角色狀態那一欄第 19 位（`CH.pinBit`／`pinOfBits()`，不分角色；`room.charBits()` 連有「血之歡喜」的角色也會 OR 上去）。品牌經理（V0.9.5）合併時排在後面：角色 11、武器 56 ~ 58、角色狀態第 20 ~ 26 位。兩個角色互相作用的地方是接上去時定的；總指揮把重點列給使用者後，使用者回「是」（2026-12-22），**已確認**（`CHANGELOG.md` 的 V0.9.4 最後「接在狼之時刻後面時定的」）：處決（`slay`）遇到 `rally` 算一次致命傷害、`seizable` 多看 `wuUntil`；狼之時刻的 `pierce` 不穿過溢血護盾；`assaultTarget` 跳過被釘住、升空中、在血繭裡的人；恐嚇照常打斷蓄力（`silence` → `cancelHurl`，蓄力共用 `p.hw`）。
- 資料：
  - `shared/characters.js` 的 `sovereign`（編號 10）。新的通用欄位：`stats.hitR`、`look.trim`、外觀 `head: 'regal'`（48×48）；被動 `overflow`／`undying`／`harvest`／`fury`／`investiture`（各有 `group`）；`flight.burstRadius`／`burstDamage`／`burstKnockback`／`burstStun`；技能 kind `feed`／`cocoon`／`torrent`／`lash`／`pikes`；`WIND_KINDS`（先蓄力、時間到自己放出去的 kind，可以同一個角色好幾個；`isWind()`、`windKinds`）；角色狀態位元 `overflowOfBits()`（1）、`undyingOfBits()`（256）、`furyOfBits()`（第 9 ~ 11 位元）、`harvestOfBits()`（第 12 ~ 16 位元）、`monarchBits()`。
  - `shared/weapons.js`：`kingsblade`（50，`arcColor2`）、`clotspear`（51，槍的新欄位 `pierce`、`spear`）；52 ~ 55 是事件代號（環列儀仗的長槍、不墜王座、夜翼君臨的血爆、血之冊封）；`ACT.POUNCE`／`FEED`／`COCOON`／`SPRAY`／`ALOFT`（19 ~ 23）；`moveMods()` 的 `holdMove`。「被釘住」不是旗標：`shared/characters.js` 的 `pinBit`（524288）。
- 伺服器：
  - `server/monarch.js`（新）：`install(Room, …)` 把方法裝到 `Room.prototype`；事件格式寫在檔案開頭。主要的方法：`heal`（所有回復都走這裡，溢出的變護盾）、`tickMonarch`、`undyingGuard`／`startUndying`／`tickUndying`、`leaveStain`／`collectStains`／`updateStains`／`addHarvest`、`tryInvest`／`tickPin`／`slay`、`thrallSpawn`／`thrallEnd`、`flightBurst`、`startMonarch`（五種 kind 的入口）、`updatePounce`、`releaseWind`／`tickChan`／`tickTorrent`／`lashVolley`／`pikeVolley`、`hitROf`／`bodyR`／`aloft`／`shellOf`／`seizable`／`dealtMult`。
  - `server/room.js` 只有掛勾（搜尋「V0.9.4」）。要記得的：`ally()` 改成比 `teamOf(p)`（眷屬 = 君王的編號、召喚物 = 主人那一隊）；`damage()` 的順序是 繭的無敵 → 增傷 → 升空減傷 → 血甲 → 護甲 → 溢血護盾 → 不墜王座 → 扣血，`this.lastDealt` 在函式最後才設（中間會再呼叫 `damage()`）；子彈改成每顆自己帶速度、傷害、擊退（`b.sp`／`b.dmg`／`b.kb`）和貫穿（`b.hit`）；抓取類技能的設定多 `slay`（結束時處決）、`leech`（傷害變回復）。
  - 玩家欄位：`ov`（護盾）、`ud`／`udAt`（重鑄、冷卻）、`hv`（血稅）、`fu`（脈搏）、`ivAt`、`pn`（撲擊）、`chan`（施放中的血河／升空）、`pin`（被釘住）、`thrall`／`thrallNext`（眷屬）。場上的血跡在 `this.stains`。
  - `server/bots.js`：電腦怎麼操作這一類角色（`charSkillMove` 的五種 kind、落地會炸的飛行、`p.pn`／`p.chan` 時的走位）；換近戰的距離改成看近戰武器的長度。電腦不會自己選血宴君王。
  - 測試指令：`monarch`（`{ ov, hv, fury, ud, udcd }`）、`stain`（`{ x, y, n, life }`）、`thrall`（`{ lord, c }`，`lord: 0` 解除）。
- 協定：事件 `ov`／`ud`／`hv`／`iv`／`tl`／`ws`、`cs` 的新階段、`fy` 的階段 2（落地血爆）；`hit` 第 16 欄（護盾擋下多少）；快照 `bs`（血跡）、`me.ov`／`hv`／`fu`／`ud`／`tl`／`pn`；名單的眷屬那一列第 10 欄 = 君王的編號。
- 畫面：`sprites.js`（`genRegalSheet` 48×48、武器 50／51、圖示 `passive:overflow`／`undying`／`harvest`／`fury`／`investiture`、`cfly:wing`、`cset:sovereign:0`／`1`、`wings()`／`wingsBig()`、`scale2x`、`hasIcon`）；`effects.js`（`GOLD` 配色、`whips`／`pins`、矛形子彈、一批 `kingSlash`／`spear*`／`shield*`／`undying*`／`harvest*`／`invest*`／`wing*`／`pounce`／`feed*`／`cocoon*`／`torrent*`／`lash*`／`pikeVolley`）；`render.js`（`drawRegalGround`／`drawRegalTop`／`drawWings`／`drawMonarchGround`、`windOf`／`chanOf`／`aloftH`／`riseOf`、眷屬的鎖鏈和小冠）；`game.js`（`onMonarch`、新事件、`MONARCH`）；`hud.js`／`index.html`／`style.css`（`hud-sov`、`hud-ov-*`、`hud-thrall`）；`lobby.js`（五種 kind 的說明、五個被動的卡片、48 px 的預覽）；`touch.js`（繭中謁見放開才施放；蓄力中的「取消」鈕）；`net.js`（`Net.stains`、`holdMove`、`aimLocked`）。

## 角色「狼之時刻」（V0.9.2，先做成測試用角色；V0.9.3 角色圖改成俯視）

- 使用者的原話在下面的「V0.9.2 需求（使用者原話）」。**先做成測試角色（和利刃一樣預設關閉），之後會轉成正式角色**，所以能力都寫成設定檔裡的通用欄位；轉正只要拿掉 `wolf` 的 `test: true`（電腦對手的 `ARCHETYPES` 要另外加）。
- 需求沒寫的數字和細節是製作端定的，完整清單在 `CHANGELOG.md` 的 V0.9.2 最後（README 第 5 節「測試用角色：狼之時刻」也有一份）；列給使用者後，使用者回「照定」，**已確認**。
- 合併時可能撞到的編號：角色編號 9（`wolf`）、武器代號 49（`brawl`）、旗標 `FL.MUTE` = 1073741824（第 30 位；第 31 位在位元運算裡是負數，沒用）、動作代號 `ACT.ASSAULT` = 18、`VERSION` 0.9.2 和 0.9.3（V0.9.3 是角色圖重畫）、外觀的 `HEADS` 第 11 個 `'wolf'`、事件名 `mu`／`ry`、快照 `me.mu`／`dg`／`ry`／`wu`、玩家欄位 `rd`／`ry`／`wuUntil`／`mute`、測試指令 `mute`／`rally`、武器圖調色盤的 `M`。
- 資料：
  - `shared/characters.js` 的 `wolf`（編號 9）。新的通用欄位：被動 `pierce`（`armor` 無視護甲、`shield` 無視盾牌、`noStun` 不會被暈眩）、`rally`（`uses`／`heal`／`invuln`：致命傷害時不會死）；技能 kind `intimidate`（恐嚇）、`assault`（暗黑強襲，`total` = 連擊一共幾秒，`build()` 算的）；`dash` 的 `again`／`againWindow`（連衝）、`shadow`；外觀 `tall`（48×48 的圖）、`head: 'wolf'`、`shirt`／`vest`／`vestTrim`／`pants`／`cig`／`pockets`。
  - `shared/weapons.js` 的 `brawl`（拳腳，武器代號 49）；近戰連段每一段多 `dmg`／`range`／`cd`／`kick`；武器的 `body`（動作畫在角色圖裡）；`ACT.ASSAULT`（18，`moveMods` 當作不能動）。`shared/config.js` 的 `FL.MUTE`。
- 伺服器（`server/room.js`）：
  - 「狼之時刻」那一段（事件格式寫在那一段開頭）：`applyMute`、`assaultTarget`、`startAssault`。暗黑強襲重用抓取（`p.fs.id = 'assault'`、`updateGrab`／`endGrab`）和滯空的狀態（`p.air = { ghost: true }`：所有找目標的地方本來就跳過 `q.air`，所以不會被選中；`updatePlayer` 裡 ghost 走 `updateGrab`、`endGrab` 把它清掉）。
  - `dashDone`（衝完還可以再衝：`p.rd = { k, slot, uid, left, until }`；`startCharSkill` 的 `again`、`cdOf` 回 0）。
  - `damage()`：攻擊者的 `pierce`（盾、護甲都跳過）、受害者的 `pierce.noStun`、`rally`（`v.ry` 用掉幾次、`v.wuUntil` 無敵到什麼時候；`dealt` 改成在把生命拉回來之前先算）。無敵的判斷多了 `wuUntil`（`damage`、`findGrabTarget`、`ultTarget`、`flagsOf`）。
  - 震懾：`p.mute`，`updateSkills`／`updateFlight` 和混亂（`p.fear`）走同一條路。
  - 近戰連段的 `st.dmg`／`st.range`／`st.cd` 在揮擊判定和出手的地方。
  - 測試指令：`mute`（`{ t, by }`）、`rally`（`{ n, wu }`）；`debug` 回傳多 `rd`／`ry`／`wu`／`mute`／`ghost`。
  - `server/bots.js`：`charSkillMove` 的 `intimidate`／`assault`，再衝的那一次不用等冷卻。
- 協定：新事件 `mu`（被震懾）、`ry`（熱身完畢發動）；暗黑強襲的 `cs`（階段 1 多出發點和落點、階段 6 = 沒目標、階段 2 = 結束）；超速再衝的那一次 `cs` 階段 1 的數字是 1；`me.mu`／`dg`／`ry`／`wu`。
- 畫面：
  - `public/js/tall.js`（新，`PA.Tall`）：48×48 的高個子角色圖。把身體拆成立體的形狀（`capsule`／`ball`／`dot`／`line`），照 `poseOf()` 擺好姿勢，朝 8 個方向投影、打光、描框；只算像素不碰 canvas，Node 也能載入（測試用）。16 個姿勢在 `POSE`。`index.html` 要在 `sprites.js` 前面載入它。
    - **V0.9.3 起是俯視**（使用者要求）：`TILT` = 0（從正上方投影；V0.9.2 是 58°、從斜上方看的全身）、`AX`／`AY` = 24（玩家的位置在格子正中間 = 肩膀的中心；V0.9.2 在腳底）、`SC` 1.4。輸出多了 `UP`（身上的特效往上移幾個像素，0）、`LIFT`（血條抬高，8）、`RING`（身邊的圈，15），`render.js`／`game.js` 照這三個數字畫，所以之後要再換視角只要改 `tall.js`。
    - 一身黑的角色從上面看很容易糊成一團，這一版調過的重點：夾克畫成偏藍的深灰（`look.coat` `#3a3c4b`）、狼頭深炭灰、鬃毛最黑；頭（`pid` 15、16）的邊描深一點；背心和襯衫的顏色標 `ns`（不被內框壓暗）；明暗的門檻（`T_LIGHT`／`T_DARK`）調到大部分是中間那一階。
    - 檢查用的小工具（都在這次對話的暫存資料夾，沒有進 repo）：把圖集寫成放大的 PNG、把每個像素屬於哪一節印成字元圖、列出碰到格子邊或畫出來一樣的格子。要重做的話照 `PA.Tall.build(look)` 的回傳自己寫就好。
  - `sprites.js`：`genTallSheet`（回傳多 `tall`、`ax`／`ay`、`up`／`ring`、`cig`、`head`、`dark` 黑影）、`drawWolfDown`（倒地和屍體）、`charPortrait`（取中間 24×24）／`drawChar`（身體正中間對著框的正中間，倍率照框的大小算）的高個子分支、武器圖 49、圖示 `passive:pierce`／`passive:rally`／`ckind:intimidate`／`ckind:assault`／`weapon:brawl`。
  - `render.js`：`tallPose`（挑姿勢）、`drawMute`、`liftOf` 的高個子（`PA.Tall.LIFT`，V0.9.3 是 8；V0.9.2 是 26）、`drawPlayer` 的 `tall`／`up`（V0.9.3 是 0）／`shadowForm`；`drawWeapon` 遇到 `body` 的武器直接不畫。
  - `effects.js`：`smokeWisp`、`shadowTrail`／`shadowBurst`／`shadowDash`、`roar`、`muteHit`、`assaultHit`、`kickSweep`、`rally`／`rallyMote`；`ghost` 多了格子大小和位置的參數。
  - `game.js`：`onAssault`、`mu`／`ry` 事件、`chestUp`（高個子被打中的特效往上移多少：`PA.Tall.UP`，俯視 = 0）、`swingFx` 的拳腳、菸（`v.smokeAt`）；`hud.js`／`index.html`／`style.css`（`hud-rally`、技能格的 `again`）；`lobby.js`（兩個被動、兩種技能、連衝、踢擊的說明，高個子的預覽框放大：96 和 56）；`touch.js`（暗黑強襲放開才施放、`skillReach`）。
- 在瀏覽器看 48×48 的圖以外，也可以不開瀏覽器：`PA.Tall.build(look)` 的結果用 Node 寫成 PNG 放大來看（這一版就是這樣調的）。

## 測試用角色「食腐者之王」（V0.9.1；V0.9.5 角色圖和全部特效重做）

- **V0.9.5 重做了角色圖和全部特效**（使用者的原話在下面的「V0.9.5 需求之二」；在分支 `claude/carrion-redraw` 做的，`9b5aae9`，合併進 V0.9.5）。以死亡為主題：灰綠（偏灰、低飽和）、骨白、近黑的墨綠，拿掉原本的紅色和青色；角色圖改成 48×48、從正上方看。**技能效果、數值、判定範圍都沒有變，`server/` 一行都沒動，協定也沒變**（合併後拿 `origin/main` 的資料逐欄比對過：`carrion`、`scavenger`、`plague`、`scavclaw` 不一樣的只有外觀、顏色、圖示、說明文字）。這一節下面「畫面」那一條講的是 V0.9.1 的舊畫法，現在以這一條為準：
  - `public/js/carrion.js`（新，`PA.Carrion`）：48×48 的俯視角色圖，8 個方向 × 28 個姿勢（`POSE`：站著 0 ~ 7、漂浮移動 8 ~ 15、施法 16／17、蓄力 18 ~ 21、死亡 22 ~ 27）。回傳的格式和 `PA.Tall.build()` 一樣，多 `tip`（杖頂魂火的位置）、`fire`；`UP`／`LIFT`（9）／`RING`（17）。只算像素，Node 也能載入。角色資料是 `look.tall` ＋ `head: 'veil'`，新的外觀欄位 `souls`（`layers`、`sparks` 拿掉了）。`index.html` 在 `sprites.js` 前面載入。
  - `public/js/requiem.js`（新，`PA.Requiem`）：全部特效（法術的骷髏與殘魂、血肉回收、凋零的褪色圖 `withered`、祭壇、死亡風暴、即死年的鐘盤與骷髏虛影、天色變暗 `sky`、自己死亡 `kingFall`、身邊的亡魂 `ambient`）。`effects.js`／`render.js`／`game.js` 在固定的幾個地方呼叫它（清單寫在檔案開頭）。`index.html` 在 `effects.js` 後面載入。
  - `effects.js` 的 `PLAGUE`／`RAGE`／`ASH`、雷球、雷電、`drawCarrionZone`，`render.js` 的 `drawStaff` 都拿掉了（杖畫在角色圖裡，魂火由 `PA.Requiem.over` 補）。**例外**：`effects.js` 的 `flows`（一串血珠沿弧線流進身體）原本是血肉回收用的，血宴君王的 `FX.bloodFlow` 也在用，所以合併時留著（顏色放在 `FLOW`）。
  - 畫地上的東西的順序（`render.js`）：天色變暗（`PA.Requiem.sky`）→ 食腐者之王的三種場上法術（`FX.drawZones` 最後一個參數 `true`）→ 寒氣、血霧、其他人的法術。這個順序要保住，不然鐘盤會蓋掉別人的預警。
  - 新音效：喪鐘（`audio.js` 的 `toll`）。`test/v091-carrion.js` 21 → 23 項（多的兩項檢查角色圖；喪屍模式那一項改成固定在空地上）。
  - 製作端定的 10 條細節在 `CHANGELOG.md` 的「V0.9.5 之二」最後；總指揮把重點列給使用者後，使用者回「是」（2026-12-22），**已確認**。
- 使用者的原話在下面的「V0.9.1 需求（使用者原話）」。和利刃一樣只給使用者測試用、預設關閉（同一個開關：`/?solo&test`、`PA_TEST_CHARS`、擁有者模式）、數值不考慮平衡。
- 需求沒寫的數字和細節是製作端定的，完整清單在 `CHANGELOG.md` 的 V0.9.1 最後（README 第 5 節「測試用角色：食腐者之王」也有一份）；列給使用者後，使用者回「照定」，**已確認**。按鍵照原話 Q／E／C。
- 資料：
  - `shared/characters.js` 的 `carrion`（編號 7；新欄位 `title` 稱號、`phase` 穿牆、`wither` 凋零、`reclaim` 血肉回收；技能 kind `rite`／`blight`／`doom`；外觀 `head: 'veil'`、`layers`、`sparks`、`build`）和召喚物 `scavenger`（編號 8，`npc`、`summon`，`head: 'beak'`）；`windSkill()`／`CHARGE_KINDS`（蓄力型角色技能：`hurl`、`rite`）。
  - `shared/weapons.js` 的 `plague`（武器代號 47；槍的新欄位 `jump` 雷電跳躍、`bolt`、`staff`）、`scavclaw`（48）。`shared/map.js` 的 `movePhase`（`stepPlayer` 看 `eq.phase`）。`shared/config.js` 的 `FL.WITHER1`／`WITHER2`。
- 伺服器：
  - `server/room.js` 的「食腐者之王」那一段（事件格式寫在那一段開頭）：`applyWither`、`jumpBolt`、`tickReclaim`（屍體在 `this.corpses`）、`startRite`／`raiseAltar`／`altarSummon`、`startCarrion`、`carrionZone`／`tickCarrionZone`（場上的東西在 `this.zones`，kind 5 祭壇、6 風暴、7 即死年）、`doomCut`。`damage()` 裡凋零的減傷、疊凋零、`doomCut`；`kill()` 裡召喚物崩散、召喚物的擊殺算主人、留屍體。玩家欄位 `wt`（凋零）。
  - `server/brood.js`（新）：召喚物（`Brood`）。召喚物是 `addPlayer(…, { npc })` 加進來的玩家，`p.zb = 2`、`p.mo`／`p.mos` = 主人的 id／sid、`p.until`。NPC 的編號統一由 `room.nextNpcId()` 發（喪屍和召喚物共用）。找路用 `server/zombies.js` 的 `Field`／`pursue`／`sendInput`。
  - 隊伍：`ally()`／`allyOwner()` 多了召喚物和主人同一隊（自由混戰也是）；喪屍只追 `!q.zb` 的人，所以不主動追召喚物。
  - 測試指令：`wither`（`{ n, t }`）、`corpse`（`{ x, y, age, id }`）、`summon`（`{ x, y, n }` 回傳 `{ ids }`）、`bfreeze`（`{ on }`）、`bclear`。
- 協定：新事件 `zc`／`rc`／`al`／`dk`／`dy`／`sv`；`cs` 階段 5 的莊嚴儀式多祭壇位置（第 7、8 欄）、階段 1 的枯朽腐敗和即死年多落點；`zn` 多 5 ~ 7；名單的召喚物那一列多第 9 欄主人；`me.wt`。
- 畫面（**V0.9.1 的舊畫法，V0.9.5 已經重做——見這一節最上面那一條**；這裡提到的 `effects.js` 函式、`drawStaff`、`layers`／`sparks` 大多已經不在了）：`effects.js`（`PLAGUE`／`RAGE`／`ASH` 配色、`zap`、`carrionSpark`、`boltMuzzle`／`boltHit`／`chainZap`、`witherMote`／`witherHit`、`reclaim`、`riteCall`／`altarRise`／`altarFall`、`broodRise`／`broodCrumble`、`stormCall`、`doomCall`／`doomCut`／`doomFall`／`doomMark`、`drawCarrionZone`、雷球子彈）；`render.js`（`drawStaff`、`drawWither`、穿牆時半透明、召喚物腳下的圈）；`sprites.js`（`veil` 長髮、`layers` 層層的袍、`beak`、圖示 `passive:wither`／`passive:reclaim`、武器 47／48）；`game.js`（新事件、屍體 `takeCorpse`、雷球的槍口和命中、`sparks`、凋零的特效）；`hud.js`／`index.html`／`style.css`（`hud-wither`）；`lobby.js`（稱號、群攻、移動、三個技能和兩個被動的說明）；`touch.js`（三個技能放開才施放）。

## 喪屍模式（V0.9）

- 使用者的原話在下面的「V0.9 需求（使用者原話）」。需求沒寫的數字和細節都是製作端定的，清單在 `CHANGELOG.md` 的 V0.9 最後；列給使用者後，使用者回「照這版定」，**已確認**。
- 資料：`shared/modes.js` 的 `zombie`（模式新欄位 `coop`、`respawn`、`minPlayers`、`horde`）；`shared/characters.js` 清單最後的 `zombie`（5）、`infected`（6），`npc: true`（選不到、`allowed()`／`visible()` 排除），外觀 `head: 'rot'`／`rags`／`reach`；`shared/weapons.js` 的 `zbite`（45，`grip`）、`zclaw`（46）；`shared/progress.js` 的 `XP.wave`。
- 伺服器：
  - `server/zombies.js`（新）：`Horde`（波次、出喪屍的地點、`countOf`／`specialOf`／`growth`）、`Field`（多起點 Dijkstra 距離場，格子用 `bots.js` 的 `Nav`）、每隻喪屍的操作（`think`）。
  - `server/room.js`：喪屍是 `addPlayer(…, { npc, zid })` 加進來的玩家（`p.zb = 1`、`p.bot = true`，編號從 `maxPlayers + 1` 起，倒下後 `respawnAt = Infinity` 留著名額重複用，不送快照）；`this.nz` 讓 `size`／`full` 不算喪屍。`ally(a, b)`、`allyOwner(oid, osid, q)`：**所有找目標的地方都先問它**（之後加新技能要記得），`damage()` 開頭也擋一次（回傳 3）。全員倒下 → `endMatch(…, 'wiped')`；`flushStats` 多交 `wave`（`p.zw` 在每一波開始時記給在場的人）。連殺事件喪屍一律 0。
  - `server/store.js`：`best_wave`、`sort=wave`；喪屍模式的擊殺、死亡、連殺、武器擊殺不加進總數。`server/migrations/008_zombie_wave.sql`。
  - `server/bots.js`：`canSee`、拉人、找目標都跳過隊友（單機的電腦在喪屍模式是隊友）。
  - 測試指令：`zspawn`（`{ x, y, kind, aim }` 回傳 `{ id }`）、`zfreeze`（`{ on }`）、`zclear`、`wave`（`{ n }`）、`zhp`（`{ id, hp }`）。
- 協定：事件 `zw`、快照 `zw`、名單第 8 欄（1 = 喪屍）、喪屍模式的 `end` 第 6 欄 `[波數, 秒數]`，格式寫在 `server/zombies.js` 開頭。
- 畫面：`game.js`（`isNpc`、喪屍不標名字不上擊殺訊息、`zw` 提示、`spawn` 的 `FX.zombieRise`、撕咬的 `FX.zombieBite`）；`hud.js`（波次、`wiped`、結算標題、記分板排除喪屍）；`render.js`（`zombieMaxHp` 跟著波數畫血條、不標名字）；`sprites.js`（`rot` 頭、`rags`、`reach`、屍體、武器 45／46）；`lobby.js`（最高波數的排序和欄、`modeFacts` 的 coop）；`solo.js`（電腦是隊友的說明）。

## 吸血鬼與溫迪戈平衡調整（V0.8.1）

- 使用者的原話在下面的「V0.8.1 需求（使用者原話）」，最後一句是「沒寫到的數值和細節先出一版，做完列出來讓我確認」——製作端定的列給使用者後，使用者回「照這版定」，**已確認**；完整清單在 `CHANGELOG.md` 的 V0.8.1，README 第 5 節「吸血鬼」「溫迪戈」最後也各有一份。
- 溫迪戈：`shared/weapons.js` 的 `halberd.braceArc` 180、`guards: ['bullet', 'melee']`（`server/room.js` 的 `damage()` 和 `findGrabTarget` 看它）；`shared/characters.js` 的 `wendigo.skills[0]` `range` 300、`blastRadius`／`frostRadius` 60、`cooldown` 16。
- 吸血鬼：利爪 `damage` 15；`passive.stepDown` 10、`starve` 14；`passive.buffs[3]` 杯中滿溢（90 層，`keep`、`guard` 40、`guardGain` 0.1、`absorbMult` 1.5、`weapon: 'lance'`、`ult: true`）；`weapons` 第三把 `lance`（武器代號 42）；`weaponSkills.nightfeast[1]` 血液擴散（kind `diffuse`）；`ult` 開幕（kind `opening`）。事件代號 43 = R 的終結技、44 = 血液擴散的炸開與血霧（`ofKind` 照技能種類找名字）；`ACT.OPENING` 17；`FL.HBLOOD`。
- 伺服器：`server/room.js` 的 `launchGlob`／`globTouch`／`updateGlobs`／`burstGlob`／`updateMists`（場上的在 `this.globs`、`this.mists`，快照清單 `ms`）、`tryUlt`／`ultTarget`／`startOpening`（重用抓取 `p.fs.id = 'opening'`、`updateGrab` 的 `exec`／`endOnLast`）、`syncFeast` 的 `keep` 與硬血甲冑（`p.hb`、`damage()` 先扣 `p.hb`、`hit` 事件第 15 欄）、`canCarry`／`weaponOpen`（長矛鎖住時換不過去、失去時換回第一把）。電腦對手在 `server/bots.js`（`charSkillMove` 的 `diffuse`、`fight` 開頭的 R）。
- 畫面：`effects.js` 的 `globLaunch`／`addGlob`／`globBurst`／`mistHit`／`overflow`／`hardblood`／`openingStart`／`openingSlash`、`drawMists`；`render.js` 的 `drawOpening`、杯中滿溢的金色杯緣、硬血甲冑的晶體；`game.js` 的 `gb` 事件、`onOpening`、`cs` 的 diffuse；`hud.js` 的 R 格（`hud-ult`）、血甲條（`hud-hb-*`）、鎖住的武器格；`touch.js` 的 `touch-ult`；`sprites.js` 的長矛（42）；`lobby.js` 的角色卡和圖鑑。
- 測試指令 `blood` 多 `keep`（0 = 清掉杯中滿溢；層數還在 90 以上會馬上再拿到）、`hb`。

## 巫妖（V0.8）

- 使用者給的是完整規格，原話在下面的「V0.8 需求（使用者原話）」。原話寫 Q／F／C，製作端照前例把第二格放在 E，**還沒跟使用者確認**。
- 資料：`shared/characters.js` 的 `lich`（新欄位 `curse`、`shade`、`sets`、`aux`；六種 kind `firewave`／`whisper`／`gravearms`／`vortex`／`dread`／`tether`；外觀 `head: 'crown'`、`robe`、`float`）；`shared/weapons.js` 的 `scroll`（武器代號 37；38 = 咒印、39 ~ 41 = 第二套技能組的 Q／E／C；槍的新欄位 `rune`、`float`）；`shared/config.js` 的 `IN.SWAP`（8192，`IN_MAX` 16383）、`FL.CURSE1`／`CURSE2`／`WHISPER`／`FEAR`／`LINK`。
- 伺服器：`server/room.js` 的「巫妖」那一段，事件格式寫在那一段開頭。
  - 技能組與瞬移：`trySwap`／`tryAux`；混亂的沉默 `silence`。
  - 咒印：`applyMark`（`damage()` 的 `o.mark`）、`detonate`。
  - 陰影：`newShade`／`tickShade`／`shadeAct`／`shadeQueue`／`hitShade`／`breakShade`／`aoeShades`（子彈在 `updateBullets`、近戰在 `meleeArc` 的第 8 個參數）。
  - 技能：`startLich`／`lichCast`／`castCtx`／`lichHit`／`castTether`／`shareLink`／`updateZones`／`updateLinks`／`armSpot`；場上的東西在 `this.zones`、靈線在 `this.links`。
  - 玩家欄位：`gi`（第幾套）、`sh`（陰影）、`mk`／`dim`／`fear`／`link`（別人加在身上的）。快照：陰影位置在那一列的第 10、11 欄，角色狀態第 6 位元 = 第二套、第 7 位元 = 陰影在；清單 `zn`、`lk`；`me.vc`／`sr`／`sh`／`dm`／`fe`。
  - 電腦對手：`server/bots.js` 的 `charSkillMove`（六種 kind）、`fight` 裡的空間巫術和換技能組；`ARCHETYPES` 多兩組巫妖。
- 畫面：`sprites.js`（`genCharSheet` 的 crown／robe／float、卷軸 37、圖示 `passive:curse`／`passive:shade`／`cset:0`／`cset:1`、`shadeSheet`、`graveHand`）；`effects.js`（`sigil`／`glyph`、粒子 `soul`／`arc`／`rune`、`drawZones`／`drawLinks`／`drawDim`、`hand` 和一批一次性特效）；`render.js`（`drawShades`、`drawLichStatus`、`floatOf`、`drawWeapon` 的 `Wp.float`）；`game.js`（`st`／`bk`／`sc`／`sd`／`mk`／`mkx`／`zh`／`dr`／`lk`／`dm`／`fr` 事件、`LICH`）；`hud.js`（`hud-aux`、`hud-set`、`hud-lich`）；`touch.js`（`touch-aux`、`touch-set`，巫妖的技能放開才施放）；`lobby.js`（角色卡的技能組、附屬技能、兩個被動）。
- 製作端定的（使用者沒寫，還沒確認），完整清單在 `CHANGELOG.md` 的 V0.8：
  - 卷軸 12 傷害／0.5 秒／250 px、不暴擊；近戰競技不帶卷軸。
  - 咒印留 8 秒、每層 12 傷害、每層縮短 6%、同一次施放最多 45%；持續傷害的每一跳也算命中；被盾完全擋下不引爆。
  - 陰影 30 生命、跟在身後 16 px；陰影的咒言也刻咒印、陰影的技能也引爆；巫妖死了陰影跟著消失。
  - 六個技能和空間巫術的所有數字（冷卻 13／16／22、14／20／22、V 18）。
  - 「混亂」= 受傷 ×1.3 ＋ 不能放技能，沒有做移動顛倒；X 換技能組不算放技能。
  - 「視野變暗」= 伺服器不送 80 px 外的敵人。
  - 控制效果只給真的被打到的人；指定地點的技能可以放在牆後。
  - 融合之線傳過去的傷害算巫妖的；陰影那一次把比例提高到 70%。
  - 技能組死亡後不換回第一套。

## 溫迪戈（V0.6；V0.7.2 更新）

- 使用者給的是完整規格，原話在下面的「V0.6 需求（使用者原話）」。
- 資料在 `shared/characters.js` 的 `wendigo` 和 `shared/weapons.js` 的 `halberd`（戟與盾，武器代號 32）。這一版新增的通用欄位：角色的 `resist`（不屈）、`devour`（食人巫術）、技能 kind `hurl`（毀滅之戟）、外觀 `head: 'antler'`／`plate`／`size`；盾牌武器的 `passiveArc: 0`（沒舉起來不擋）和 `brace*` = 0（免疫）。
- 製作端自己定的（使用者沒寫，還沒確認）：長戟 38 傷害／0.75 秒／50 px；舉盾完全免疫（連蓄滿的處刑也不會破防；V0.8.1 起只擋子彈和近戰普攻）、舉盾移速 ×0.5；暈眩和硬直各 ×0.5；回復的是「生命上限」的 50%、0.8 秒吃完、進食不鎖操作；「超過三名」照字面 = 第 4 個擊殺、只加一次（V0.7.2 拿掉 `devour.after`／`hpBonus`，改成無止境的飢餓第 1 級 = 吃掉 3 人）；毀滅之戟落點 = 準星的位置（60 ~ 240 px）、「3 秒後」從落地算、回程傷害 60、回程穿牆、蓄力可以右鍵取消（冷卻 2 秒）、長戟不在手上不能攻擊；體型只是畫大（1.25 倍，圖是 24×24），判定大小不變。清單在 `CHANGELOG.md` 和 README 第 5 節「溫迪戈」。
- V0.7：毀滅之戟從 V 改到 Q（`skills[0]`）。
- 伺服器邏輯在 `server/room.js` 的 `updateHurlWind`／`throwSpear`／`updateSpears`／`landSpear`／`updateFrosts`／`devourKill`／`tickEat`／`charBits`，不屈和舉盾免疫在 `damage()`；畫面在 `render.js` 的 `drawGuard`／`drawHurlAim`／`drawFrosts`／`drawSpears`、`effects.js` 的 `spear*`／`drawFrost`／`devour`／`chew`／`gorge`、`game.js` 的 `hl`／`eat` 事件、`hud.js` 的食人巫術格子、`sprites.js` 的 `genCharSheet`（`cell` = 格子邊長）。
- 沒有「血之歡喜」的角色，快照第 9 欄是角色狀態位元（2 長戟擲出去了、4 進食中、第 3 ~ 5 位元 = 無止境的飢餓的等級，`CH.hungerOfBits()`；1 是 V0.6 的上限加成，V0.7.2 起不用）；畫吸血鬼的增益減益前要先看角色有沒有 `passive`。
- V0.7.2 更新，原話在下面的「V0.7.2 需求（使用者原話）」。主動食人巫術原話寫 F 鍵，製作端照 V0.7.1 的前例（使用者回「用 E」）放在 E，**還沒跟使用者確認**。
  - 資料：`shared/characters.js` 的 `wendigo.hunger`（`tiers` 3／5／9／14 人，效果欄位 `HUNGER_EFFECTS`，累加結果先算好在 `hunger.mods`）、`skills[1]` kind `gnaw`、`skills[2]` kind `onslaught`；`shared/weapons.js` 的 `halberd.braceArc: 220`、`ACT.GNAW`（16）、`moveMods()` 的 `rush`；`shared/config.js` 的 `FL.ONSLAUGHT`。
  - 伺服器：`server/room.js` 的 `startGnaw`（重用抓取：`p.fs.id = 'gnaw'`、`updateGrab`／`endGrab`）、`tryBash`／`bashHit`、`endOnslaught`、`devourKill`（升級、`eat` 事件第 7 欄 = 升到第幾級）、`tickHunger`、`hungerNeed`；玩家欄位 `hl`（等級）、`hg`（累加的效果）、`od`（超速進擊）、`bashAt`。飢餓的 +傷害在 `damage()`（`nobonus` 不加，啃食用）；移速在 `modsOf`；長戟距離 × `hg.rangeMult`。電腦對手在 `server/bots.js` 的 `charSkillMove`（`gnaw`、`onslaught`）和 `fight` 的 `p.od` 分支。
  - 畫面：`sprites.js` 的 `genCharSheet(…, lv, grow)`（等級 0 ~ 4 的外觀、第 2 級起格子 32）、`passive:hunger` 圖示；`render.js` 的 `hungerLv`／`sizeOf`／`liftOf`、`drawGuard` 的盾擊和啃食姿勢、超速進擊的光；`effects.js` 的 `hungerUp`／`hungerMote`／`gnawGrab`／`gnawBite`／`onslaught`／`rushWind`／`bash`；`game.js` 的 `onGnaw`、`eat`／`sw`／`cs` 事件；`hud.js` 的飢餓面板（`hud-devour-*`）；`lobby.js` 的 `hungerPreview`。
  - 製作端定的（使用者沒寫，還沒確認）：
    - 主動食人巫術：E；冷卻 15 秒、沒抓到 2 秒；22 px、正面 120°；1.2 秒分 3 口；固定傷害；正面舉盾擋得住；不加飢餓的 +傷害；咬死算食用；回血分到每一口。
    - 超速進擊：冷卻 14 秒、從結束或死亡開始算；盾擊 30 傷害、擊退 320（約 40 px）、不暈眩、22 px、110°、每 0.55 秒、往前衝 10 px、不暴擊；期間不能放 Q、E，投擲物照丟；移速再乘裝備和飢餓的移速。
    - 「每次自動恢復的生命 +2」= 每 1 秒回 2（溫迪戈原本沒有自動恢復）。
    - 「毀滅之戟的傷害與射程增強」= 傷害（貫穿、落地、飛回）和最遠距離各 +25%，半徑不變。
    - 「攻擊範圍」= 近戰距離（長戟、盾擊），角度不變；「每次攻擊傷害」= 溫迪戈造成的每一下都加，食人巫術除外。
    - 體型累加在 1.25 倍上（1.5／1.625／1.75），只影響畫面。
    - 升級的效果先套上，再算那一次食用的回復；吃掉的人數死亡後歸零。
    - 電腦溫迪戈：140 px 內、中間沒牆就開超速進擊。

## 吸血鬼（V0.5）

- 使用者給的是完整規格，原話在下面的「V0.5 需求（使用者原話）」。
- V0.7.1 加了兩把武器和三個跟著武器的技能，原話在下面的「V0.7.1 需求（使用者原話）」。按鍵：原話寫 Q、F，問過使用者後用 E（使用者回「用 E」）。
  - 資料：`shared/characters.js` 的 `vampire.weaponSkills`，`shared/weapons.js` 的 `nightfeast`、`bleed`。
  - 伺服器：`server/room.js` 的 `syncSkills`／`empowerHit`／`applyBleed`／`tickBleed`／`endFrenzy`，以及 `startCharSkill` 的 empower／transfuse／frenzy。
  - 畫面：
    - `effects.js` 的 `streamMuzzle`／`splat`／`scarlet`／`scarletHit`／`transfuse`／`frenzy`
    - `sprites.js` 的高腳杯（35）和 `weaponsAlt`（猩紅的爪）
    - `render.js` 的強化／狂暴／流血
    - `game.js` 的 `cs` 事件
- V0.7.1 製作端定的（使用者沒寫，還沒確認）：
  - 夜宴：8 傷害／0.12 秒／210 px；近戰競技沒有夜宴。
  - 猩紅之爪：
    - 5 秒、+8 傷害、+8 px、+20°、每打中 +2 層、冷卻 14 秒。
    - 流血每秒 8 共 3 秒：固定傷害、不疊加只重新計時、施放者死了照流、擊殺算吸血鬼的（代號 36）。
    - 強化跨換武器照算時間。
  - 體液循環：
    - 消耗三成（至少 5 層），回 8 + 每層 1.2，冷卻 12 秒，滿血也能用。
    - 「重置」 = 減益清除、掉階和飢餓重新計時。
  - 飢餓狂暴：
    - 4 秒、射速 ×2（只管槍）、血宴 ×2（所有來源）、冷卻 16 秒。
    - 結束後強制血渴：有增益也出現，再造成傷害或體液循環清除。
  - 冷卻照技能各算各的。
  - 電腦對手揮擊中也會先按角色技能，所有角色都是。
- V0.5.4：使用者原話「吸血鬼加入被動與武器／紅翼蝠王：擁有血宴時可進行短距離飛行，無視障礙，不會被攻擊到／近戰武器-利爪：傷害一般，攻擊速度快，能夠吸血」。做法：角色新欄位 `flight`（空白鍵，沿用處刑滯空的 `p.air`，所以飛行中打不到）和 `extraWeapon: 'claws'`（多帶一把，第三格）；近戰武器新欄位 `leech`。製作端定的、使用者還沒確認：空白鍵、80 px、冷卻 5 秒、不消耗血宴；利爪 22 傷害／0.2 秒／吸血 15%，是多帶不是取代。
- V0.5.3：使用者原話「優雅的晚宴給所有傷害額外+2，同時每造成10點傷害恢復1點生命值」「超過七秒沒造成傷害改為掉回上一階段，而非一次性直接變回血渴」。做法：晚宴加 `damageAdd: 2`、`leech: 0.1`；新欄位 `passive.stepDown: 7`——有增益時每 7 秒沒造成傷害掉一階（層數 = 門檻 − 1），增益掉光後才照 `starve`（11 秒）算減益。製作端的解讀、使用者還沒確認：7 秒只管掉階、減益仍是每 11 秒；掉階後層數是門檻 − 1（滿層會掉到 59）。
- V0.5.2：使用者原話「吸血鬼擊殺能夠恢復少量生命值」「使用永恆血夜時大幅度減傷」。數字是製作端定的、使用者還沒確認：擊殺回復 15（`passive.killHeal`）、施放期間受到的傷害 ×0.4（`skill.damageTaken`，固定傷害不減）。
- V0.5.1：使用者部署後說「將獲得減益的速度改為每十一秒」→ `passive.starve` 7 → 11（減益在 11／22／33 秒；滿血不打人約 42 秒餓死）。原話那一段的 7／14／21 秒是最初的規格，以這一條為準。
- 資料全部在 `shared/characters.js` 的 `vampire`。這一版新增的通用欄位：`passive`（kind `bloodfeast`）、技能 kind `bloodnight`、外觀 `head: 'slick'`／`cape`／`lining`。
- 製作端自己定的（使用者沒寫，還沒確認）：護甲 +30% = 護甲值 ×1.3（沒護甲時沒效果）；近戰範圍 +6 px；自動恢復每秒 2；傷害 +2 是每次命中；減益扣血會餓死（滿血不打人約 42 秒，`lethal`）；等人時飢餓不計時；永恆血夜是固定傷害（不看護甲和盾）、每 0.25 秒一跳、不算連擊。清單在 `CHANGELOG.md` 和 README 第 5 節。
- V0.7：永恆血夜從 V 改到 Q；利爪從多帶的第三把變成唯一的武器（`weapons: ['claws']`）。
- 伺服器邏輯在 `server/room.js` 的 `newFeast`／`syncFeast`／`feed`／`tickFeast`／`tickBloodNight`；畫面在 `render.js` 的 `drawStatusGround`／`drawStatusTop`／`drawBloodNight`、`effects.js` 的 `bloodNight`／`bloodRiver`、`game.js` 的 `bf` 事件、`hud.js` 的血宴面板。

## 測試用角色「利刃」（V0.4.1）

- 使用者原話：「這是只給我自己測試用的角色，數值不用保守，也不用考慮平衡。用環境變數或開關控制，預設不出現在一般玩家的角色選單。」
- V0.4.2 擁有者模式：使用者要求「直接輸入固定的擁有者代碼就能進入線上的擁有者遊玩系統」。做法：主機環境變數 `PA_OWNER_CODE`，遊戲「設定 → 擁有者模式」輸入代碼。代碼不寫死在程式裡（repo 和前端都公開）。目前擁有者模式的內容只有測試用角色。**Render 上要使用者自己去設 `PA_OWNER_CODE`**，製作端沒有 Render 的權限。
- 開關：單機 `/?solo&test`；伺服器 `PA_TEST_CHARS=1`（全部人）或 `PA_TEST_CHARS=<通關字串>` + 網址 `/?test=<通關字串>`（只有自己）。Render 上沒有設這個變數，所以線上預設看不到。
- 使用者指定的：生命 200、移速 +30%、只能用專屬長刀（不能帶槍、不能撿武器）、V「坍縮恐懼」（按住視野擴大＋準心圓圈，放開後圈內敵人受最大生命 100% 傷害，特效黑色為主、向內塌陷）、死亡原地黑霧 5 秒持續傷害。
- 製作端定的（使用者說「你來定，放進設定檔」）：普攻 60、坍縮半徑 56／最遠 200／延遲 0.45 秒／冷卻 6 秒、黑霧半徑 52／每秒 40。另外自己判斷的：坍縮無視護甲與盾牌、穿牆、自己不受傷；投擲物和裝備照帶。細節在 `CHANGELOG.md`。
- 資料在 `shared/characters.js` 的 `blade` 和 `shared/weapons.js` 的 `id: 'blade'`；新的技能種類 `collapse`、死亡效果 `fog`、武器的 `charOnly` 之後別的角色也能用。V0.7 起坍縮恐懼在 Q。

## 測試

- V0.30 起**三十四套**加地圖檢查，多的是 `test/v30-residue.js`（`npm run test:residue`，7 項）；前端煙霧測試多 `runImpact()`（17 項），一共 311 項，`SMOKE_ONLY` 多一個 `impact`。整套拆成六組同時跑（2026-12-25，Windows，約 8 分鐘）：不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）。改過的既有測試：`v11-dullahan.js`（姿勢 21 → 24 個）。
- V0.27.1：`test/v16-marksman.js` 35 → 38 項；前端煙霧測試多 `runMarksmanWheel()`（13 項），一共 280 項，`SMOKE_ONLY` 多一個 `wheel`（`marksman` 會連這一段一起跑）；假瀏覽器多 `P.wheel(格數)`。`test/v03-skills.js` 的「五個數字要擋掉」改成第 5 個要是正常的數字、六個擋掉。整套分成八組同時跑過（2026-12-25，Windows，接到 V0.27 之後的程式，33 套加地圖檢查，約 7 分鐘）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的），和 `v02-systems.js` 的「16 個人…混戰 8 秒」（單獨重跑兩次都過；和 V0.14 遇過的偶發一樣，擊殺數和擊倒事件差一筆）。
- V0.27 起**三十三套**加地圖檢查，多的是 `test/v27-miko.js`（`npm run test:miko`，V0.27.2 起 30 項）；前端煙霧測試多 `runMiko()`（V0.27.2 起 21 項），一共 268 項，`SMOKE_ONLY` 多一個 `miko`。測試指令 `miko`：`{ ofr, bind: 幾秒, scorch: 1, by, muga: 幾秒, ward: { x, y, t }, clear, cd: 1 }`。整套拆成 40 幾份、6 份同時跑（2026-12-25，Windows，約 9 分鐘）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）、已知偶發的 1 項（`v071-vampire.js` 的「電腦吸血鬼」，單獨重跑 4 次過 3 次）；另外抓到樺樹枝命中多播一次拳頭聲（已修）、角色清單和狀態位元表的測試沒跟著加（已改）、皮行者的封包檢查把「巫女看穿」當成外漏（那一項改成排除正在看穿的巫女），改完那幾套單獨重跑都過。推上去之前整套又完整跑了一次：只剩已知的 3 項，另外前端煙霧測試的「處刑三刀共 80 傷害」不過一次（`SEED=79007`）——被抓的那個電腦對手剛好是聖誕魔人，「驚惶」讓每刀少 5；是測試的問題不是遊戲的錯。部署後修好了：處刑前先把會讓人驚惶的電腦換成吸血鬼（同一個種子和另外 7 個種子都是 52 項全過）。V0.27.2 整套（2026-12-25，拆開同時跑約 9 分鐘）：只剩已知的 3 項；另外 `solo-sim.js` 的「電腦對手不會長時間卡著不動」抓到電腦巫女放三千大世界時本來就約 6 秒不能動，那一項改成不算施放中和被絲線綁住的，單獨重跑過。
- V0.22 起**三十二套**加地圖檢查，多的是 `test/v22-heist.js`（`npm run test:heist`，32 項）；前端煙霧測試多 `runHeist()`（滑鼠鍵盤、觸控各一遍，23 項），一共 247 項，`SMOKE_ONLY` 多一個 `heist`。`makePage` 多 `event`（活動強制開關）。整套分六組同時跑過（2026-12-25，Windows，32 套加地圖檢查，約 7 分鐘）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）、已知偶發的 2 項（`v071-vampire.js` 的「電腦吸血鬼」、`v101-brandmgr.js` 的「神域裡的敵人減速…」，各單獨重跑 3 次都過）、電腦忙不過來的 2 項（`run-tests.js` 的「16 人同時移動開火」、`v02-systems.js` 的「重型防彈背心」，單獨重跑都過）；另外抓到結算表格多了一欄（已修）和一項測試寫錯（已修），改完重跑相關的幾套都過。
- V0.21 起**三十一套**加地圖檢查（V0.20 多了 `test/v19-body.js`），多的是 `test/v21-yulefiend.js`（`npm run test:yulefiend`，21 項）；前端煙霧測試多 `runYulefiend()`（17 項），一共 224 項，`SMOKE_ONLY` 多一個 `yule`。煙霧測試整套要五分鐘以上，可以用 `SMOKE_ONLY` 拆成幾段同時跑（每一段最後各多一項「沒有丟出錯誤」，加起來要扣掉）。測試指令 `yule`：`{ gifts: ['cocoa', …], n, bad, pan, toy, night: 幾秒, stack: { x, y }, box: { x, y, trap, code }, clear, cd: 1 }`（`clear` 只清自己的）。V0.21 整套分組跑過（2026-12-25，Windows，31 套加地圖檢查）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的），和 `v071-vampire.js` 本來就偶發的「電腦吸血鬼」（單獨重跑 6 次過 5 次）。
- V0.19 起**二十九套**加地圖檢查，多的是 `test/v19-serpent.js`（`npm run test:serpent`，15 項；最後三項直接載入 `serpent.js`、`tailart.js` 檢查影格）；前端煙霧測試多 `runSerpent()`（14 項），一共 207 項，`SMOKE_ONLY` 多一個 `serpent`（假瀏覽器沒有 Worker，走的是畫面執行緒那一條）。寫測試時要注意：拿巨尾時視野是放大的，滑鼠換算要除以 `PA.Game.debug().view.z`。V0.19 整套（2026-12-24，Windows，29 套加地圖檢查，分四組同時跑）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的），和 `v02-combat.js` 的「普通武器的暈眩不該超過 0.35 秒」（巨尾的資料多寫了一個沒作用的 `stun`，拿掉後單獨重跑 41 項全過；之後另外重跑 `v19-serpent.js`、`v13-story.js`、前端煙霧測試的 desktop／touch／serpent，都過，整套沒有再重跑）。
- V0.18：項數不變（28 套加地圖檢查、前端煙霧 193）。加正式角色時要改清單的測試：`v11-dullahan.js`、`v12-succubus.js`、`client-smoke.js`（配置頁、圖鑑）和新角色自己的那一套。`ARCHETYPES` 的內容和順序會影響 Boss 模式的勝率（主要看隊伍裡有幾個吸血鬼），加角色或重排前後都要量。`v09-zombie.js` 的「不會互相打」不再把被自己手榴彈炸到算進去（以前的偶發）。整套（2026-12-24，Windows，28 套加地圖檢查，分組同時跑）不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的），另外 `v11-dullahan.js` 的清單和 `v09-zombie.js` 那一項改好後單獨重跑都過。
- V0.17 起**二十八套**加地圖檢查，多的是 `test/v17-skinwalker.js`（`npm run test:skinwalker`，13 項）；前端煙霧測試多 `runSkinwalker()`（V0.17.1 起 20 項），一共 193 項，`SMOKE_ONLY` 多一個 `skin`。測試指令多 `skin`（`{ of: 玩家編號 | c: 角色 id, name, wear, left, clear }`）、`flee`（`{ t, by }`）。寫測試時要注意：準心照畫面座標換算，鏡頭還在移動時要每一格重新指一次；其他電腦對手先搬遠，不然四足奔行會先撞到別人。
- V0.17 整套重跑過（2026-12-24，Windows，28 套加地圖檢查，分四組同時跑約 6 分鐘）：不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）。跑完之後只調了腳步聲的音量、拿掉一個重複的提示字和文件，重跑 `client-smoke.js`、`v13-story.js`、`v17-skinwalker.js` 都過。改過的既有測試只有清單：`v094-sovereign.js`、`v095-brandmgr.js`、`v11-dullahan.js`、`v12-succubus.js`、`v13-story.js`。
- V0.16 起**二十七套**加地圖檢查，多的是 `test/v16-marksman.js`（`npm run test:marksman`，35 項；最後兩項直接載入 `public/js/marksman.js` 檢查角色圖）；前端煙霧測試多 `runMarksman()`（15 項），一共 173 項，`SMOKE_ONLY` 多一個 `marksman`。測試指令多 `pact`（`{ n: 射了幾發, lover: 編號, free: 1 解鎖, redraw: 1 重抽 }`）、`hexfire`（`{ t: 幾秒（0 = 熄滅）, by }`）、`hexload`（下一發馬上好）。寫這一套測試時要注意：`reset` 會把契約清掉、下一個 tick 重新抽，所以 `pact` 要在 `reset` 之後下；愛人抽到誰是隨機的，要指定就用 `lover`。
- V0.16 整套（2026-12-24，Windows，併入 V0.15 之後的程式；28 個檔案分四組、不同 `TEST_PORT` 同時跑，約 4 分鐘）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）、`v071-vampire.js` 偶發的「電腦吸血鬼」（單獨重跑 16 次有 3 次不過，和以前一樣），和 `v13-story.js` 的角色清單（寫死「劇本角色是清單最後」，後面多了魔彈射手；只改清單，重跑 36 項全過）。其餘都過：劇本 36、30、21，client-smoke 172，其他各套的項數不變。整套跑完之後只改了屍體的畫法（`devilshot.js` 一行：不吃 `render.js` 的淡出）、傾洩魔彈的傷害曲線（`curve`）和兩項測試，重跑 `client-smoke.js`（173）、`v16-marksman.js`（35）、`v13-story.js`（36）、`solo-sim.js`（23）；`client-smoke.js` 有一次遇到「開著技能開槍…射中是暴擊」那一項偶發（下面記過），整套沒有再重跑。改過的既有測試只有清單：`v094-sovereign.js`、`v095-brandmgr.js`、`v11-dullahan.js`、`v12-succubus.js`、`v13-story.js`。
- V0.15：劇本三套的項數是 36、30、21，前端煙霧測試 158 項。推上去之前的整套（2026-12-24，Windows，27 個檔案分四組、不同 `TEST_PORT` 同時跑）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的），另外 3 項是下面記過的偶發：`v071-vampire.js` 的「電腦吸血鬼」、`v101-brandmgr.js` 的「神域裡的敵人減速…」（各單獨重跑 3 次，都有 2 次過）、前端煙霧測試的「開著技能開槍…射中是暴擊」（單獨重跑 2 次都過）。
- V0.14 整套（2026-12-23，Windows，27 個檔案分四組、不同 `TEST_PORT` 同時跑，約 5 分鐘）：不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）。那一次另外有 2 項：保密檢查抓到文件裡兩句和需求原文一樣的話（改寫後 36 項全過）；`v02-systems.js` 的「16 個人…混戰 8 秒」（擊殺 14、擊倒事件 13，單獨重跑就過）。劇本三套的項數改成 36、24、19；`SMOKE_ONLY` 多 `storykeys`、`storytouch`。
- V0.13 起**二十六套**加地圖檢查，多的是劇本模式的三套，都用會照著任務走的假玩家去玩（`test/story-player.js`，只看伺服器送給自己的東西）：`test/v13-story.js`（`npm run test:story`，35 項：一個人、兩個人各從頭玩到尾，加上地圖、對白逐字比對、斷線重連、暗號配對、打包檔、角色圖、保密檢查）、`test/v13-story-days.js`（`npm run test:story2`，21 項：第二天起）、`test/v13-story-end.js`（`npm run test:story3`，19 項：最後一場到收尾；一個人、兩個人 × 每個選項 × 每個人的「結尾過場」設定，12 種組合都走到最後）。前端煙霧測試多 `runStory()`（鍵盤滑鼠、觸控各一遍，33 項），一共 155 項，`SMOKE_ONLY` 多一個 `story`。演到哪一刻該看到什麼的對照表在本機的 `docs/private/`，**測試檔和測試名稱不寫劇情**；沒有那份資料的電腦上，要拿來比對的項目會略過（照上面的順序是 10、20、14、5 項；`test/harness.js` 的 `skip`）。改過的既有測試只有清單：`v02-systems.js`（模式）、`v05-vampire.js`、`v11-dullahan.js`、`solo-sim.js`。
- V0.13 整套（2026-12-23，Windows；27 個檔案分成 4 組、各用不同的 `TEST_PORT` 同時跑，大約 4 分鐘，各檔案的時間加起來約 11 分鐘；最久的四個 `v02-combat.js`、`v02-systems.js`、`run-tests.js`、`client-smoke.js` 要分在不同組）：最後一次是部署前、`6cd5c58` 的程式（跑完之後只改了 `CHANGELOG.md` 的一句，重跑 `v13-story.js` 過），不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）。其餘都過，項數和 V0.12 一樣，加上劇本 35、21、19，client-smoke 155。再前一次（`5da34aa` commit 之前）多一項 `v071-vampire.js` 的「電腦吸血鬼」（下面記過的偶發，單獨重跑 12 次有 2 次不過）。寫 `a259ead` 的時候又重跑劇本的三套，`v13-story-days.js` 的「六種玩法都走得到下一場…」有一次不過（「技能沒有放出來」）：假玩家每 90 格按一次技能，剛好是揮擊間隔（22.5 格）的 4 倍，卡到那個時間點就整場都按在揮擊途中（揮擊中不能放技能是全遊戲原本的規則），大約 2% 會遇到，是測試的問題不是遊戲的；改成 97 格（`39e1702`）之後那一場跑 1000 次都放得出來，三套各重跑 3、24、7 次都過。之前幾次另外遇過的，也和這一版無關：前端煙霧測試的「開著技能開槍：子彈帶必定暴擊的標記，射中是暴擊」——三發剛好都打在杜拉罕身上（不會被暴擊）就會不過，同一個亂數種子（`SEED=62411`）在 V0.12 也不過，**這一項還沒修**；`v09-zombie.js` 的「單機的喪屍模式…不會互相打」（和 V0.12 各單獨跑 30 次，不過 5 次和 6 次）；電腦正忙的時候 `run-tests.js` 有十幾項看時間的不過，單獨重跑就過。
- V0.12 起**二十三套**加地圖檢查，多的是 `test/v12-succubus.js`（`npm run test:succubus`，30 項；最後兩項直接載入 `public/js/lilim.js` 檢查角色圖）；前端煙霧測試多 `runSuccubus()`（12 項），一共 122 項，並多了環境變數 `SMOKE_ONLY`（只跑某幾段，逗號分隔：desktop、touch、brand、brand2、dullahan、succubus、king、boss）。測試指令多 `lure`（`{ kills, charm, by, leech, free, abject, bow, bonus, envied, envy, m, roll }`：`kills` 直接設用主動技能擊殺幾人（階段跟著變，往下調也可以）、`roll: 'always' | 'off' | 'normal'` 是整個房間「卑賤之物」的機率）。寫這一套測試時要注意：`place()` 會下 `reset`，階段會回到第一階——要第二階段以上的項目用 `setA(x, y, 方向, 階段, 第幾套)`；卑賤之物的機率在開頭就用 `roll: 'off'` 關掉，要測的那兩項自己打開；第二套的距離和半徑都要乘 `RM`（1.2）。
- V0.12 整套（2026-12-23，Windows，`TEST_PORT=4140 npm test`，跑的時候沒有同時跑別的）：二十三套加地圖檢查，不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）。項數：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 24、溫迪戈更新 26、巫妖 29、平衡調整 18、喪屍 22、食腐者之王 28、狼之時刻 27、血宴君王 34、品牌經理 35、品牌經理追加 26、Boss 20、杜拉罕 26、魅魔 30、run-tests 54／55、combat 41、solo 23、systems 61／63、client-smoke 122。前一次（三個 subagent 同時在跑、搶 CPU 的時候）單獨跑 `run-tests.js` 多不過一項「16 人同時移動開火 6 秒：伺服器維持每秒 30 次同步」、`v02-combat.js` 不過已知偶發的「施放者中途死亡」，這一次整套都過——**有別的東西在吃 CPU 時這兩項會不過，不算新問題**。
- 改過的既有測試（只有清單）：`v11-dullahan.js`（杜拉罕後面多了魅魔、選單 5 個）、`v094-sovereign.js`、`v095-brandmgr.js`（角色清單多認一個魅魔）、`client-smoke.js`（正式角色 4 → 5 的三項）。
- V0.11 起**二十二套**加地圖檢查，多的是 `test/v11-dullahan.js`（`npm run test:dullahan`，26 項；最後兩項直接載入 `public/js/rider.js` 檢查角色圖）；前端煙霧測試多 `runDullahan()`（7 項），合併 V0.10.2 之後是 111 項（V0.10.2 自己多了 `runKing()` 4 項）。測試指令多 `ride`（`{ t }`：騎幾秒，0 = 下馬；不看冷卻）、`gbreak`（`{ t }`）。寫這一套時遇到的：近戰揮擊的判定在 `hitTo` 以前每個 tick 都會再找一次人，所以「甲打完乙」之後馬上把丙擺到甲旁邊，丙會被同一下揮擊打到——要先等那一下揮完；普攻有擊退，量「兩下的間隔」要每個 tick 把靶拉回原地；騎乘的撞擊要 `p.moving`（真的有送方向鍵）才算。
- 改過的既有測試（只有清單和人數）：`client-smoke.js`（配置頁、圖鑑的正式角色 3 → 4）、`v094-sovereign.js`／`v095-brandmgr.js`（清單後面多認一個 `dullahan`）。
- V0.11 的整套（2026-12-23，Windows）跑了兩次：
  - 合併 V0.10.2 以前（`TEST_PORT=3955 npm test`）：不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）和當時還沒改的兩項角色清單（改完單獨重跑 34、35 項都過）。
  - 合併以後（`TEST_PORT=3956 npm test`）：已知的 3 項之外，另外有 2 項那一次不過——`v101-brandmgr.js` 的「神域裡的敵人減速 35%、每 0.45 秒一波金釘…」和 `run-tests.js` 的「16 人同時移動開火 6 秒」。兩項都查過：
    - `v101` 那一項**本來就偶發**：單獨重跑，線上的 main（`5f86762`，用 `git archive` 解到暫存資料夾、`NODE_PATH` 指到主資料夾的 `node_modules`）60 次有 3 次不過，這個分支 60 次有 6 次，失敗訊息一樣（「走開就躲得掉那一根」或釘子的傷害全部是 22）。不是杜拉罕造成的（那一段程式沒有動），**這一項還沒修**。
    - 「16 人同時移動開火」是 16 個人隨機亂打、看運氣的那一項（README 第 9 節）：那一次是 47 次命中、7 次擊倒、0 次重生；`TEST_PORT=3957 node test/run-tests.js` 單獨重跑是 54／55（只剩 SIGTERM）。之後再單獨跑兩次也都是 54／55（一共 4 次裡 1 次不過）。
  - 其餘都過，項數：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 24、溫迪戈更新 26、巫妖 29、平衡調整 18、喪屍 22、食腐者之王 28、狼之時刻 27、血宴君王 34、品牌經理 35、品牌經理追加 25／26、Boss 20、杜拉罕 26、run-tests 53／55、combat 41、solo 23、systems 61／63、client-smoke 111。
  - 整套跑完之後只改了 `server/dullahan.js` 沒用到的匯出和文件；改完重跑了 `v11-dullahan.js`（26）、`solo-sim.js`（23）、`client-smoke.js`（111）都過，整套沒有再重跑。
  - 那時候順手單獨跑 `v10-boss.js`，有一次「不站在 Boss 面前也會被追；Boss 自己會走路、出招、換招（20 秒）」不過（血宴君王走了 67、出招 0 次）；接著這個分支和線上的 main 各再跑 12 次都是 20 項全過——偶發，13 次裡 1 次，原因沒查。
- V0.10.1 起**二十一套**加地圖檢查，多的是 `test/v101-brandmgr.js`（`npm run test:brandmgr2`，26 項，最後 5 項加設定檔 1 項是 Boss 版）；前端煙霧測試多 `runBrand2()`（6 項）和 Boss 的最後一搏（1 項），93 → 100。這個檔案的 `run(room, n, each)`：`each` 回傳 `true` 就提早停。測 Boss 的神域時先 `dbg({ freeze: true })` 把 Boss 停住（不然牠會走動、揮錘把人打出神域，結果每次不一樣）。前端煙霧測試打倒品牌經理 Boss 的那一段要打久一點（最後一搏會多撐 6 秒）。`test/v095-brandmgr.js` 只改了拿技能的那一行（`CH.skillsFor(BM, null, 0)`），35 項照過。測試指令多 `relic`（`{ n, t }`）、`nmark`（`{ t, by }`）、`laststand`（`{ n }`）、`bslow`（`{ t, m }`）。寫這一套測試時要注意：算某一招打了幾下要把釘子追擊的那幾根濾掉（武器代號 `nailW`）；附近的人也收得到別人的 `sl`／`nm` 事件。
- V0.10.1 加了 Boss 版之後的整套（2026-12-22，Windows，`TEST_PORT=3974 npm test`）：二十一套加地圖檢查。不過的：已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）；`v09-zombie.js` 已知偶發的「單機的喪屍模式…不會互相打」（電腦被自己的手榴彈炸到，單獨重跑 22 項都過）；前端煙霧測試新加的「Boss 的最後一搏」（那一個種子真人離 Boss 太遠、收不到觸發的事件——查出來是 `ls` 事件只送給附近的人，改成 Boss 的那一次全隊都送，同一個種子和另外幾個種子重跑都是 100 項全過）。其餘都過：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 24、溫迪戈更新 26、巫妖 29、平衡調整 18、喪屍 21／22、食腐者之王 23、狼之時刻 27、血宴君王 34、品牌經理 35、品牌經理追加 26、Boss 20、run-tests 54／55、combat 41、solo 23、systems 61／63、client-smoke 99／100。整套跑完之後只改了那個事件送給誰（`room.js` 的 `evVisible`）、前端煙霧測試數觸發次數的方式、大廳說明多一句引爆前的預警，改完重跑了 `v101-brandmgr.js`、`v10-boss.js`、`client-smoke.js`，整套沒有再重跑。
- V0.10.1 第一個 commit（`0b21c76`，Boss 還沒加）的整套（2026-12-22，Windows，`TEST_PORT=3968 npm test`）：二十一套加地圖檢查，不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）和 `v071-vampire.js` 偶發的「電腦吸血鬼」；其餘都過，項數：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 23／24、溫迪戈更新 26、巫妖 29、平衡調整 18、喪屍 22、食腐者之王 23、狼之時刻 27、血宴君王 34、品牌經理 35、品牌經理追加 21、Boss 20、run-tests 54／55、combat 41、solo 23、systems 61／63、client-smoke 99。
- V0.10 起二十套加地圖檢查，多的是 `test/v10-boss.js`（`npm run test:boss`，20 項）；前端煙霧測試多 `runBoss()`（兩隻 Boss 各 8 項，77 → 93）。
- V0.10 整套（2026-12-22，Windows；分成四組、不同的 `TEST_PORT` 同時跑）：不過的有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）、`v071-vampire.js` 偶發的「電腦吸血鬼」，和前端煙霧測試的「復活次數用完」（測試沒有先等玩家復活；改好後用 6 個亂數種子重跑都是 93 項全過）。其餘都過：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 23／24、溫迪戈更新 26、巫妖 29、平衡調整 18、喪屍 22、食腐者之王 23、狼之時刻 27、血宴君王 34、品牌經理 35、Boss 20、run-tests 54／55、combat 41、solo 23、systems 61／63。「電腦吸血鬼」單獨跑 100 次有 31 次不過，改之前的版本（`8e3dd4c`）同樣跑 100 次有 38 次，不是這一版造成的。
- 改過的既有測試（只有版本和清單）：`v02-systems.js` 的模式清單多 `boss`、`v09-zombie.js` 的版本檢查、`v094-sovereign.js` 和 `v095-brandmgr.js` 的角色清單。
- V0.9.5 起**十九套**加地圖檢查（V0.9.4 多了血宴君王那一套、V0.9.5 多了品牌經理這一套；兩邊在各自的分支上原本都寫「十八套」），這一版多的是 `test/v095-brandmgr.js`（`npm run test:brandmgr`，35 項；最後兩項直接載入 `public/js/knight.js` 檢查俯視 48×48 的圖）。測試指令多 `domain`（`{ n, full }`）、`oath`（`{ n }`）、`nail`（`{ t, by }`）。這一套的測試在同一個行程裡連續按同一個鍵時，要先把伺服器那邊的 `p.bits` 清掉才算「剛按下」（`place()` 會做）。
- V0.9.6：前端煙霧測試多一段 `runBrand()`（品牌經理，8 項，69 → 77）：用測試指令把自己換成品牌經理、HUD、九秒的普攻和技能、它自己的特效一幀送出幾次繪圖呼叫（假畫布的 `cv.__stats.calls + draws`，把 `PA.Gilded` 的繪圖函式包一層來算）、離屏畫布的池子、特效函式自己出錯不往外丟、畫面迴圈丟例外之後照樣畫。假 DOM 不支援 `innerHTML`（設成非空字串會丟例外），前端程式不要用。
- V0.9.6 整套（2026-12-22，Windows，`TEST_PORT=3963 npm test`）：十九套加地圖檢查，不過的只有已知的 3 項和 `v071-vampire.js` 偶發的「電腦吸血鬼」；前端煙霧測試 77 項都過，其餘各套的項數和 V0.9.5 一樣。
- 找「畫面卡住」這一類問題的做法（V0.9.6 用過）：(1) 把 `test/client-smoke.js` 裡 `function runDesktop()` 以前那一段（假瀏覽器）拿來用，進單機模式後用測試指令 `char`／`kit` 換角色，亂數按鍵盤滑鼠或觸控幾千幀，看有沒有例外、某一幀有沒有特別久；(2) 每一幀量主畫布收到幾次繪圖呼叫，和別的角色比；(3) 真的瀏覽器裡一幀一幀推進時，**每一幀之間要讓出事件迴圈再量時間**（不讓出的話畫布的繪圖會攢到某一幀一次算，量到的 200 毫秒是假的）。遊戲的畫面迴圈（`game.js` 的 `frame`）V0.9.6 以前只要丟一次例外就永遠停住，「整個畫面不動」先懷疑這個。
- **V0.9.5 合併後的整套**（2026-12-22，Windows，`TEST_PORT=3961 npm test`——別的對話可能同時在跑測試，換一個連接埠才不會互搶 3977）：十九套加地圖檢查，不過的只有已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）和 `v071-vampire.js` 偶發的「電腦吸血鬼」那一項；項數：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 24、溫迪戈更新 26、巫妖 29、平衡調整 18、喪屍 22、食腐者之王 23、狼之時刻 27、血宴君王 34、品牌經理 35、run-tests 55、combat 41、solo 23、systems 63、client-smoke 69。「電腦吸血鬼」那一項各單獨跑 40 次：合併後 8 次不過、線上的 main（`ba80e00`）10 次、V0.9.2 的 `8021beb` 15 次——本來就這樣，不是合併造成的。改過的測試：`v094-sovereign.js` 的編號檢查（血宴君王後面現在多了品牌經理）、`v095-brandmgr.js` 多檢查編號 11、清單順序、武器代號 56 ~ 58。
- 合併前在品牌經理的分支上跑的整套（2026-12-22，Windows；那時還叫 0.9.4、十八套）：除了已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）和 `v071-vampire.js` 偶發的「電腦吸血鬼」那一項，其餘都過；項數是前面各套不變，加上品牌經理 35。「電腦吸血鬼」那一項這一版單獨跑 12 次有 4 次不過，在起點 `8021beb` 上同樣跑 12 次也是 4 次不過，不是這一版造成的。最後一次整套跑到 `run-tests.js` 時，那一套自己啟動的伺服器中途不見了（原因沒查到；同一段時間製作端停過預覽伺服器、另一個對話也在跑測試），那一套就卡住不結束——停掉之後把還沒跑的五套（`run-tests.js`、`v02-combat.js`、`solo-sim.js`、`v02-systems.js`、`client-smoke.js`）各自單獨跑完。之後遇到某一套跑了平常好幾倍的時間，先看它的伺服器子行程還在不在。
- 在瀏覽器用程式測左鍵時，直接改 `PA.Input.mouse.left` 會繞過 `input.js` 的 `latch.fire`（真正的滑鼠按下會記住、點一下一定送得出去），只改一格會被 `Net.step` 漏掉；這不是遊戲的問題。
- V0.9.4 起十八套加地圖檢查，多的是 `test/v094-sovereign.js`（`npm run test:sovereign`，34 項；「遇到狼之時刻」那一組 2 項是接在狼之時刻後面時加的）。最後一項「電腦操作的血宴君王」把 `bp.ivAt` 往後推、不讓血之冊封觸發（兩個靶被冊封成眷屬之後電腦就沒有對手，會站著不動）。
- V0.9.2 起十七套加地圖檢查，多的是 `test/v092-wolf.js`（`npm run test:wolf`，27 項；最後兩項直接載入 `public/js/tall.js` 檢查 48×48 的圖——V0.9.3 改成檢查俯視：位置在格子正中間、朝右和朝下是同一個輪廓轉 90 度、每個方向都看得到背心／金鍊／兩隻眼睛／菸頭、128 格都不一樣）。前端煙霧測試照 `index.html` 的 `<script>` 載入，所以新加的 `tall.js` 不用另外登記。
- `v09-zombie.js` 的「單機的喪屍模式：電腦對手是隊友…不會互相打」偶爾不過：電腦對手被**自己的**手榴彈炸到（受害者和攻擊者是同一個人）也被那一項算成隊友互打。不是 V0.9.2 造成的（在 V0.9.1 的 commit `cd6ee1b` 上單獨跑 6 次也有 1 次不過）；遇到就單獨重跑 `npm run test:zombie`。這一項還沒修。
- V0.9.3 整套（2026-12-22，Windows）：除了已知的 3 項，另外有 2 項那一次不過、單獨重跑就過——`v071-vampire.js` 的「電腦吸血鬼」（已知偶發）和 `v02-systems.js` 的「移動輔助裝備…體力回復 × 1.25」（量到每秒 28.16，預期 30 ± 1.5；那時候製作端同時在跑另一套測試搶 CPU，單獨重跑 `node test/v02-systems.js` 是 61／63、只剩已知的 2 項）。**整套在跑的時候不要同時跑別的測試**。其餘都過：狼之時刻 27、前端煙霧 69。
- V0.9.2 整套（2026-12-22，Windows）：除了已知的 3 項（SIGTERM 正常關閉、重啟後資料還在、stderr 是空的）和上面那一項偶發的（那次整套跑剛好遇到，單獨重跑就過），其餘都過；項數是前面各套不變，加上狼之時刻 27。
- V0.9.1 起十六套加地圖檢查，多的是 `test/v091-carrion.js`（`npm run test:carrion`，21 項）。`v09-zombie.js` 的版本檢查改成 0.9.x。V0.9.1 整套除了 Windows 上已知的 3 項，`v071-vampire.js` 的「電腦吸血鬼」那一項也偶爾不過（貼身沒換利爪；V0.9 的 commit 上單獨跑 20 次也有 5 次不過，不是這一版造成的），遇到就單獨重跑 `npm run test:vampire2`。
- V0.9 起十五套加地圖檢查，多的是 `test/v09-zombie.js`（`npm run test:zombie`，22 項）。資料庫結構版本 8（`v02-systems.js` 的 Migration 那幾項跟著改）。
- V0.9 的項數：前面各套不變，加上喪屍 22；整套除了 Windows 上已知的 3 項都過。`v02-systems.js` 改了模式清單（多 `zombie`）、排行榜那一列（多 `bestWave`）、資料庫結構版本 8；`solo-sim.js` 的「五種模式」改成照清單數。
- V0.8.1 起十四套加地圖檢查，多的是 `test/v081-balance.js`（`npm run test:balance`，18 項）。測試指令 `blood` 多 `keep`、`hb`。
- V0.8 起十三套加地圖檢查，多的是 `test/v08-lich.js`（`npm run test:lich`，29 項）。測試指令多 `mark`（`{ n }` 咒印層數）、`set`（`{ i }` 第幾套）、`shade`（`{ hp, down, t, up }`）。
- `npm test`（`test/run-all.js`，V0.7.2 起十二套加地圖檢查；V0.4.1 多的是 `test/v041-blade.js`，V0.5 多的是 `test/v05-vampire.js`，V0.6 多的是 `test/v06-wendigo.js`，V0.7.1 多的是 `test/v071-vampire.js`（`npm run test:vampire2`），V0.7.2 多的是 `test/v072-wendigo.js`（`npm run test:wendigo2`））。
- 測試指令 `hunger`（V0.7.2）：`{ n: 吃掉幾人, full: true }` 直接設定無止境的飢餓的人數與等級（不送升級事件）。`char` 換角色時會留著原本的武器（例如從沒有武器的角色換成溫迪戈還是拿拳頭），要照新角色拿武器就再下一次 `kit`（`{ w: null }`）。
- V0.7 起正式角色只有近戰武器、沒有武器技能，所以測槍、舊武器、武器技能時，測試先用測試指令 `char`（換成 `CH.baseId` 基礎體格）再用 `kit`（`{ w: [武器], k: [技能] }`）或 `skills`（`{ k }`，`null` 清掉）給要測的東西；`v02-systems.js` 包成 `gear(b, w)`。這兩個指令只在 `testHooks` 時存在（`room.debug`）。
- V0.8.1 的項數：v03 18、v04 17、利刃 16、吸血鬼 50、溫迪戈 27、吸血鬼更新 24、溫迪戈更新 26、巫妖 29、平衡調整 18、run-tests 55、combat 41、solo 23、systems 63、client-smoke 69。在 Windows 上，跟關閉伺服器有關的 3 項從 V0.2.2 起就不過（SIGTERM 正常關閉、重啟後資料還在、關閉時 stderr 是空的），不算新問題；比對時看是否多出其他失敗。
- 整套大約 8–10 分鐘，建議在背景跑。
- 伺服器每條連線每秒最多收 40 筆非輸入的訊息，超過的直接丟掉、不回應。測試一口氣送很多訊息（例如把每個武器代號各切一次）會讓後面的呼叫「伺服器沒有回應」；V0.8 武器代號變成 42 個時遇過，`v02-systems.js` 改成分批送。之後再加武器代號要留意。
- `v02-combat.js` 的「施放者中途死亡：技能中止，目標只吃到已經發生的那幾下」靠固定等待 0.52 秒抓時機，整套一起跑時偶爾會不過（V0.4.2 遇過一次，單獨重跑兩次都過）。遇到就單獨重跑 `npm run test:combat`。
- 原本三套瀏覽器測試（`test/browser-sim.js`、`test/touch-sim.js`、`test/solo-client.js`，要 jsdom、@napi-rs/canvas、Playwright）仍是 V0.2 規則，沒改寫也沒跑。

## V0.30 需求（使用者原話，總指揮對話轉來的）

> 全面加強打擊感與技能特效的殘留。只改前端畫面和聲音，不動伺服器、判定、傷害和冷卻。先改 effects.js 共用的底層，讓所有角色一起受益，再個別調整。
>
> 【特效三段式】每個攻擊和技能特效都要有：
> 1. 爆發：維持現在的速度，最亮、最快
> 2. 停留：形狀保持 0.1～0.25 秒，慢慢變形，不要一直線縮小
> 3. 消散：顏色由亮到暗逐級變化，邊緣一塊一塊剝落成像素碎屑，再飄散。不要只是整張變透明
>
> 【殘留時間】從爆發結束算起
> - 普攻刀光、彈道：0.3～0.5 秒
> - 一般技能：0.8～1.2 秒
> - 大招、終結技：2～3 秒
> - 地面痕跡（裂痕、焦痕、血跡、符紙、冰霜）：4～8 秒，最後 1.5 秒慢慢淡掉
> 每個角色的殘留要有自己的材質：吸血鬼是血霧和血珠、溫迪戈是寒氣和碎冰、巫妖是飄散的符文、杜拉罕是幽藍火星、魅魔是粉紫煙霧、魔彈射手是藍黑火焰、聖誕魔人是煤灰和黑雪、巫女是紙屑和火星
>
> 【打擊感】
> - 每一下普攻打中都有停頓：輕 0.04、重 0.07、連段最後一下 0.1、大招 0.14～0.18 秒。攻速極快的招式縮短，避免一直卡住
> - 被打中的人：先整身閃白，再切到受擊影格，往受力方向頓一下
> - 停頓結束後才噴出血、碎屑和衝擊波，方向跟著攻擊方向
> - 震動由大到小慢慢收，不要突然停
> - 聲音加尾音：重擊有低頻餘震，大招有回音。命中聲和揮空聲要明顯不同
> - 停頓只影響自己的畫面，連線時不能造成位置跳動或操作延遲
>
> 【不能影響判斷】
> - 殘留只是裝飾，顏色要變暗、沒有清楚的邊界，和真的會傷人的區域一眼分得出來
> - 會傷人的區域（火焰、毒霧、寒氣）在傷害結束的那一刻就轉成殘留的樣子
> - 殘留畫在角色腳下，不能蓋住人物、子彈和預警
> - 尊重「減少震動」和「慢動作」設定，不連續閃爍
>
> 【設定與效能】
> - 設定新增「特效殘留：短／標準／長」，預設標準
> - 達到數量上限時，先讓最舊的殘留提早消散，不要突然不見
> - 低特效品質自動用「短」，手機不能掉幀，改之前和之後各量一次給我看
>
> 【分批】
> 1. 共用底層、普攻打擊感，先調吸血鬼、溫迪戈、杜拉罕，讓我試玩
> 2. 其餘角色
> 做一個前後對照的展示頁，同一招舊版和新版並排播放。

- 總指揮轉給這個工作對話時另外交代：這次只做第一批，做完停下來等使用者試玩；殘留不能透露原本看不到的位置；展示頁的舊版要真的是改之前的程式，要不要上線由使用者決定；commit 前先問使用者，push 要使用者在這個對話裡親口說。

## V0.27.1 需求（使用者原話，總指揮對話轉來的）

> 修改-
> 魔彈射手進入瞄準時滑動滾輪可在原地改變法陣的指向

- 總指揮轉給這個工作對話時另外交代：法陣位置不變、視角不要跟著飄，畫面上看得出指向哪裡；拖曳照舊可用，混用的規則、一格幾度、方向要不要留到下一發由製作端決定；瞄準時滾輪不能換武器，離開後恢復；前搖開始後不能再改；觸控不能改壞；別人看到的方向和射出的要一致、角度由伺服器檢查；commit 前先問使用者，push 要使用者在這個對話裡親口說。

## V0.27 需求（使用者原話，總指揮對話轉來的）

> 新增正式角色「巫女」，中距離，雙技能組。生命 100，移速 +5%。沒寫到的細節先出一版。
>
> 【外觀】角色圖 48×48、俯視角，造型原創
> 白色小袖、緋紅袴、黑長髮用紅白紙繩束起，腳邊飄著幾張符紙。
> 切到荒魂時：衣襬轉為黑紅，雙眼發紅，紙垂燃燒，背後出現一把收在鞘裡的長刀。
>
> 【武器：御幣】
> - 左鍵揮動，18 傷害，0.5 秒一下，距離 44 px、110°，白色紙垂跟著甩開
> - 連續第三下往前散出五張紙垂，飛 160 px，每張 8 傷害
>
> 【被動：侍神者】
> - 普攻命中得 1 層「供奉」，最多 10 層，兩組技能共用，死亡後歸零。滿層時身後浮現淡淡的鳥居
> - 滿 10 層時，下一個技能獲得「神明回應」並消耗全部層數，效果寫在各技能裡
>
> 【被動：森羅】
> - 160 px 內的敵人就算隔著牆，也會顯示微弱的光點
> - 範圍內看得穿偽裝和陷阱，例如穿著皮的皮行者、聖誕魔人的假禮物
> - 對召喚物傷害 +30%
>
> 【技能組】按 X 切換，切換 0.4 秒。同一格的兩招共用冷卻，放了哪一招就照那一招算
>
> ━━━━━━━━━━
> 第一組「和魂」
>
> Q 神樂，冷卻 14 秒
>   跳舞 3 秒，立刻清除自身所有負面狀態，期間新中的也馬上清掉。可以移動（速度 70%），不能攻擊。照常受傷，被抓住會中斷。被定身、緩速、恐懼、混亂時也能施放，暈眩時不行
>   神明回應：期間共回復 30 生命
>
> E 尊神之名，冷卻 20 秒
>   指定最遠 200 px 的位置，甩出八張符咒，0.6 秒後落成半徑 95 px 的圓形結界，封鎖 4 秒
>   - 敵人不能進出，瞬移、飛行、衝刺和子彈也過不去。碰到邊界受 12 傷害並被彈回
>   - 巫女和隊友自由進出，隊友的子彈能穿過
>   - 結界承受 120 傷害會碎。第 2 級以上的溫迪戈和 Boss 可以硬闖，受 40 傷害並直接撞碎
>   神明回應：封鎖延長到 6 秒
>
> C 清淨事祓，冷卻 40 秒
>   詠唱 1 秒，揮下御幣，半徑 130 px 內全部淨化：
>   - 敵人：清除暫時的增益，層數類減半，受 40 傷害，每清掉一種再 +10，最多 90
>   - 召喚物：小型的直接消失，大型的受 100 傷害
>   - 地面：清掉火焰、毒霧、陷阱等殘留效果
>   - 隊友：清除負面狀態
>   不影響永久成長，例如溫迪戈吃人的等級、吸血鬼的「杯中滿溢」
>   神明回應：半徑增加到 180 px
>
> ━━━━━━━━━━
> 第二組「荒魂」
>
> 【專屬被動：地獄變相】只在荒魂時生效
> - 使用技能的期間不會被暈眩、擊退、硬直、打斷，也不會被抓走。照常受傷
> - 普攻附帶燃燒，3 秒共 9 傷害，不疊加
>
> Q 森羅炎象，冷卻 10 秒
>   揮動御幣，朝扇形（110 px、100°）放出一道烈焰斬擊，35 傷害。地上留下火焰 4 秒，每秒 10 傷害
>   神明回應：火焰多留 2 秒
>
> E 天殺殺無我，冷卻 22 秒
>   進入「無我」5 秒：普攻變成每 0.18 秒一下，每下 8 傷害，距離 +16 px，移速 +15%
>   每一下在空中留下一道斬斷空間的白痕，停留 1 秒，敵人碰到再受 6 傷害，同一人每 0.5 秒最多一次
>   期間不能放其他技能，也不能切換
>   神明回應：延長到 7 秒
>
> C 三千大世界，冷卻 60 秒，半徑 120 px，全程約 6 秒，自己不能移動
>   1. 0.8 秒：腳下展開神龕，四周升起鳥居，範圍清楚可見，這時還跑得掉
>   2. 天上降下赤紅絲線，束縛範圍內所有敵人。他們不能移動、衝刺或瞬移，但仍然可以攻擊和放技能
>   3. 蓄力 3 秒，畫面慢慢染紅，聲音變小
>   4. 第一斬：烈焰橫掃，30 傷害
>   5. 停頓 1 秒。第二斬：揮下御幣，重力壓下，地面下沉，30 傷害，敵人被壓得跪倒
>   6. 停頓 1 秒。從身後拔刀：一條白線劃過整個範圍，安靜半秒，空間沿著線錯開，60 傷害
>   絲線在拔刀後消失。第 2 級以上的溫迪戈和 Boss 不會被束縛，改為移速 -50%
>   神明回應：最後一刀傷害 60 → 80
>
> ━━━━━━━━━━
> 【特效】
> - 和魂：白、緋紅、淡金，搭配鈴聲、符紙和鳥居，乾淨莊重
> - 荒魂：赤紅、黑、白，搭配火焰、絲線和刀光，壓迫感強
> - 切換時鈴聲變調，兩組要一眼分得出來
> - 拔刀的白光只有一次，畫面不要一直閃，尊重「減少震動」設定。不能讓低階手機掉幀
>
> 【電腦對手】會用兩組技能：對方增益多或召喚物多時用和魂，貼身或人群密集時用荒魂
>
> 做完列出自己決定的數值和細節讓我確認。

- 上面「畫面不要一直閃」那半句和原話用字不同（意思一樣）：原話剛好和劇本需求裡的一句相同，會被保密檢查擋下。
- 部署之後使用者直接在巫女的對話裡說（2026-12-25）：「開三千大世界時範圍內被束縛的其他人完全禁止攻擊／壓下與空間斬有1秒的間隔，加重打擊感與空間斬時的其他人全屏黑白一閃特效／"天殺殺無我"開啟後的空間斬強化普攻攻擊速度變為0.5秒一下，傷害25」→ V0.27.2；和上面原文不一樣的地方（絲線、第三斬前的停頓、無我的數字）以這一條為準。
- 再之後（2026-12-25，同一個對話）：「三千大世界空間斬的黑白特效巫女也要能看到，同時三千大世界技能期間巫女改為無敵」→ V0.28.1。
- 總指揮轉給這個工作對話時另外交代：不要從劇本的分支切；版本號用 0.27.0；結界、淨化、清除負面狀態、看穿要對每一個角色、召喚物、地上的東西和模式逐一想過，整理成一份明確的分類放在資料裡；看穿只能送給巫女自己；和現有規則衝突的地方不要默默改掉，列給使用者決定；commit 前先問使用者，push 要使用者本人在這個對話裡說。

## V0.22 需求（使用者原話，總指揮對話轉來的）

> 新增聖誕限定模式「偷禮物」，兩隊對抗，5 分鐘。先用聖誕佈置的「都市街區」：積雪、彩燈、中央一棵大聖誕樹。沒寫到的細節先出一版。
>
> 【隊伍】
> - 最多 6 對 6，人不夠由電腦補到至少 3 對 3，隨機分隊，隊友互相打不到
> - 紅隊戴聖誕帽，冰藍隊戴鹿角，不能只靠顏色分辨
> - 倒下後 5 秒在自己的煙囪旁復活
>
> 【禮物】
> - 聖誕樹下每 8 秒出現一個，另外散落在地圖各處，場上最多 12 個
> - 小禮物 1 分，大禮物 3 分
> - 碰到就撿，每人最多背 3 個。每背一個移速 -6%，背上的袋子越大，大家都看得到
> - 倒下時禮物全部掉出來，誰都能撿
> - 背著禮物時使用飛行、瞬移、鑽煙囪，禮物會留在原地
>
> 【煙囪】兩隊各一座，在地圖兩端
> - 在自己的煙囪旁停留，每 0.8 秒送進一個，得分
> - 可以偷：在對方煙囪旁停留 3 秒偷出一個，對方扣 1 分，要帶回自己的煙囪才算分。被打中就中斷，對方全隊會聽到警鈴
>
> 【聖誕魔人】電腦操控，每 60 秒出現一次，停留 20 秒
> - 出現前 5 秒全場聽到鈴鐺聲，專抓身上禮物最多的人，那個人頭上會出現標記
> - 被抓到：塞進麻袋 2 秒，受 30 傷害，禮物全被吞掉，再被丟出來
> - 生命 600。兩隊都可以打他，打倒後吐出這次吞掉的所有禮物，外加一個 5 分的金色禮物
> - 時間到就鑽煙囪離開，禮物也帶走
>
> 【最後一分鐘：聖誕驚魂夜】
> 燈光變暗，下起黑雪，聖誕魔人不再離開，所有得分加倍
>
> 【結束】
> 分數高的隊伍獲勝，平手就延長到下一次得分。結算顯示：送最多、偷最多、被魔人抓最多次的人
>
> 【其他】
> - 上方顯示兩隊分數、剩餘時間、魔人下次出現的倒數
> - 玩家也可以選聖誕魔人，他的陷阱盒子和場上的禮物長得一樣
> - 電腦對手會撿、會送、會偷，也會攔截背滿禮物的人
> - 做成活動開關，預設開到 1 月 6 日，之後從大廳隱藏，不刪除
>
> 【分兩批】
> 1. 分隊、撿禮物、送禮物、計分，先讓我試玩
> 2. 偷禮物、聖誕魔人、驚魂夜

- 總指揮轉給這個工作對話時另外交代：只做第一批，做完停下來給使用者試玩，畫面上不要預告還沒有的東西；聖誕魔人自己的禮物和要運送的禮物不要混在一起，盒子從畫面和封包都不能分辨；逐一檢查每個角色的移動招式；頭飾在每個角色身上都要看得出來；活動日期以台灣時間 1 月 6 日結束為準、由伺服器判斷、能手動強制開關；別的模式和角色的規則、數值不要變；commit 前先問使用者，push 要使用者本人在這個對話裡說。
- 總指揮說「遊戲裡沒有叫都市街區的地圖」，其實有（`shared/maps.js` 的 `city`，V0.2 就有），所以新地圖以它為底。

## V0.21 需求（使用者原話，總指揮對話轉來的）

> 新增正式角色「聖誕魔人」，近戰、陷阱。生命 140，移速 -5%。沒寫到的細節先出一版。
> 外觀：高大的山羊角惡魔，破爛的紅色聖誕袍，長舌、羊蹄，背著不斷蠕動的大麻袋，腰間掛著生鏽鈴鐺。角色圖 48×48、俯視角，造型原創。
>
> 【武器：樺樹枝】22 傷害，0.6 秒一下，距離 46 px，命中流血 3 秒共 9 傷害
>
> 【被動：恐怖至極】
> 半徑 90 px 內的敵人「驚惶」：移速 -10%，每次受到的傷害 +5，每次造成的傷害 -5（最低剩 1）。離開 1 秒後消失
> 流血、燃燒等持續傷害不受影響。敵人聽得到鈴鐺聲，越近越響
>
> 【被動：禮物】最多存 4 個，所有盒子外觀相同，不顯示好壞
> - 擊殺得到一個：對方這場擊殺數比自己多，是壞孩子禮物；否則是好孩子禮物
> - X 自行開啟（0.6 秒），R 放在地上，偽裝成補給，任何人碰到就會打開
> 好孩子禮物（隨機）
>   熱可可：回復 40 生命｜新雪橇：移速 +40%，6 秒｜毛衣：護甲 +40｜玩具劍：下一擊傷害 ×2
> 壞孩子禮物（隨機）
>   煤炭：25 傷害並燃燒｜彩燈：定身 1 秒｜空盒子：移速 -20%，4 秒｜整人玩具：爆炸，周圍的人各受 40 傷害
>
> 【主動技能】
> Q 煙囪，冷卻 6 秒
>   在腳邊放一座煙囪，最多三座，放第四座時最舊的消失。敵人看得到，打 60 傷害可以拆掉
> V 鑽煙囪，冷卻 24 秒
>   按 V 叫出選單，滑鼠點選或按 1、2、3，瞬移到那座煙囪。化成黑煙 0.4 秒後鑽出來，噴出一圈煤灰，旁邊的敵人立刻驚惶
> E 驚喜禮物，冷卻 10 秒
>   放一個禮物盒陷阱，最多兩個，1 秒後生效，外觀和地上的禮物一樣
>   敵人踏進半徑 28 px，盒子張開長滿牙齒的嘴把他吞進去，2 秒共 60 傷害，期間不能行動，最後吐出來。隊友打盒子 40 傷害可以提早救人
> C 聖誕驚魂夜，冷卻 60 秒，持續 8 秒
>   全場燈光熄滅，下起黑雪，敵人的視野縮小到 110 px，不論距離全部驚惶
>   期間鑽煙囪沒有冷卻，自己移速 +20%
>   每座煙囪伸出長爪，每 2 秒抓一次身邊 60 px 內的敵人，25 傷害並拖近
>   結束時傳來一聲長長的笑聲
>
> 特效以紅、墨綠、煤黑為主，歡樂的聖誕裝飾配上陰森的氣氛。鈴鐺和笑聲要能聽出方向。不能讓低階手機掉幀。
> 在沒有擊殺數可比的模式（喪屍、Boss），禮物好壞各一半。
> 電腦對手要會用。做完列出自己決定的細節讓我確認。

- 總指揮轉給這個工作對話時另外交代：禮物好壞、哪個是陷阱不要送到不該知道的瀏覽器（包括持有者自己的禮物）；視野縮小由伺服器決定送什麼；X、R、V、1／2／3 不要影響別的角色，手機每一招都要能用；別的角色的判定和數值不要變；動畫逐格畫；要量有他在場、開著驚魂夜時每一幀的時間；commit 前先問使用者，不要 push。

## V0.19 需求（使用者原話，總指揮對話轉來的）

> 新增測試角色「環繞世界之蛇」，英文名 The World Serpent。數值不考慮平衡。
> 生命 250，移速正常。只有人形，不會變成巨蛇。沒有任何主動技能，HUD 不顯示技能欄。
>
> 【外觀】
> 嬌小的少女，青綠與深藍配色。深藍長髮，髮尾轉青綠，豎瞳，臉頰和手臂有細小鱗片，穿寬大的深藍披風和長靴。平常看不到尾巴，只有腳下的影子是一條盤繞的巨蛇。
> 角色圖 48×48、俯視角，造型為原創。
>
> 【武器】1、2 切換
> 1 踹｜近戰，40 傷害，0.5 秒一下，距離 30 px。擊退極強，把人踹到牆上再加 20 傷害、暈眩 0.5 秒
> 2 巨尾｜1.6 秒一下
>   - 落點先出現巨大的影子和地裂，0.5 秒後，蛇尾從落點後方破土而出，高高揚起，再從上往下砸
>   - 半徑 100 px。中心一半範圍 200 傷害、暈眩 1 秒；外圈 100 傷害並擊飛
>   - 無視牆壁和掩體。砸完後尾巴沉回地底，地上留下裂痕 4 秒，純粹是視覺效果
>   - 揮尾時她本人可以繼續移動，只抬手往下一指
>
> 【被動：巨獸之軀】
> - 裝備給的護甲改成「巨獸鱗片」，數值是原本的 3 倍，撿護甲片也是 3 倍，吸收比例不變。沒穿背心時也有 90
> - 5 秒沒有受傷後，每秒長回 15
> - HUD 護甲條換成青綠色鱗片，被打中時一片一片剝落，長回來時一片一片補上
>
> 【被動：名曰耶夢加得】
> 巨尾的落點由準心決定，最近 40 px、最遠 320 px。瞄準時地上顯示範圍圈
> 觸控時拖曳攻擊鈕決定方向和距離
>
> 【特效】
> 巨尾要有壓倒性的份量與打擊感：青綠鱗片、深藍背脊，粗度接近落點範圍的一半，砸下時畫面震動、塵土和水花往外炸開。距離越近的玩家震動越強，尊重「減少震動」設定。

- 總指揮轉給這個工作對話時另外交代：沒寫到的細節由製作端決定、做完列出來讓使用者確認；沿用測試角色的開關、預設關閉；電腦對手會用，也會躲或受到巨尾影響（**這一條之後取消**，見下一條）；巨尾破土、揚起、砸下、沉回去也要逐格畫；不做性感化的呈現。可以 commit 在自己的分支，push 到 main 要等使用者在這個對話裡親口說。
- 更正（2026-12-24，總指揮轉來的）：使用者原話「電腦對手目前不需要會用」。所以電腦操作她和躲巨尾的程式都拿掉，開了測試開關也不讓電腦選到她；電腦對手照常會被踹和巨尾打中、擊飛、暈眩。
- 第一版做完後，使用者直接在這個對話裡說（2026-12-24）：「巨尾長一點。巨尾應該要從上面落下，有陰影表示落點」→ 尾巴加長、整條懸在落點上方再砸下、影子改成尾巴的形狀（`CHANGELOG.md` 的 V0.19「巨尾重畫過一次」）。破土和傷害、範圍、時間（1.1 秒）照舊是製作端的解讀；列給使用者後，使用者回「照定」（2026-12-24），已確認。

## V0.17 需求（使用者原話，總指揮對話轉來的）

> 新增角色「皮行者」，近戰、偽裝。生命 110，移速 +10%，俯視角。
> 外觀：披著不合身人皮的瘦長身影，關節反折，手臂過長。造型為原創，不使用任何真實部族的服飾或圖騰。
> 武器：骨爪，18 傷害，0.45 秒一下
> 被動「剝皮」：擊殺後得到對方的皮，最多存一張
> X 穿上：變成那個人的外觀和名字，最多 20 秒，攻擊或受傷就露餡。破綻：走路沒有腳步聲
> Q 學舌：在指定位置發出假的腳步聲和槍聲
> E 四足奔行：趴下快速衝刺，撞到人撲倒 0.5 秒
> C 撕皮：丟掉身上的皮，周圍敵人恐懼 1.5 秒，自己回復 30 生命
> 沒寫到的細節先出一版。

- 總指揮轉給這個工作對話時另外交代：先做成測試角色（和利刃、魔彈射手同一個開關）；當時一般模式所有角色走路都沒有腳步聲，要讓破綻和學舌成立就要所有人都聽得到，假的要和真的聽起來一樣，音量和距離由製作端拿捏、回報時單獨說明；偽裝要真的騙得到人，送給其他玩家瀏覽器的資料也不能洩漏；和現有模式、角色互相作用的地方先定一版；電腦對手要會用也會被騙；手機觸控也要能玩；版本號 0.17.0、角色從 35、武器從 66、動作代號從 46 起。可以 commit 在自己的分支，push 到 main 要等使用者在這個對話裡親口說。
- 製作端把重點 10 條、腳步聲的做法、預覽圖和還沒驗證的事列給使用者後，使用者回：「照定」（2026-12-24）。這一句只確認細節，沒有說要 push 或部署。

## V0.16 需求（使用者原話，總指揮對話轉來的）

> 新增角色「魔彈射手」，遠程。先做測試角色，調好平衡再轉正式。
> 生命 90，移速正常。角色圖 48×48、俯視角，造型為原創：深藍黑長外套、寬簷帽、長獵槍，槍身有藍黑色火焰。沒寫到的細節先出一版。
>
> 【武器：魔彈】
> - 左鍵進入瞄準：本體站定不動，視角離開身體，跟著滑鼠飛到地圖任何地方。右鍵取消
> - 在目標處按住左鍵畫出法陣，拖曳決定方向，放開後前搖 1 秒，魔彈從法陣沿路徑射出
> - 法陣和路徑所有人都看得到。瞄準時本體旁有人靠近，只給一聲腳步聲
> - 傷害 70，射程全地圖，被牆擋下。射完 2 秒生成下一發
>
> 【被動：魔彈】
> 普攻與技能都貫穿目標、無視防禦，附帶藍黑色火焰，4 秒共 20 傷害。重複命中只重新計時，不疊加
>
> 【被動：契約漏洞】
> - 開場隨機選一名敵人當「愛人」，射手看得到他頭上的標記
> - 愛人的畫面邊緣有一圈藍黑色火焰。射手每射一發，火焰就更旺一點，不能遮住血量和技能欄
> - 必須親手殺死愛人，別人殺的不算
> - 前六發內殺死：火焰熄滅，詛咒結束，解鎖三個主動技能，保留到自己死亡
> - 六發內沒殺死：第七次開槍時，魔彈從法陣掉頭，射死自己
> - 射手死亡後重新抽愛人，發數歸零，技能重新鎖上
> - 愛人離開遊戲或被永久淘汰：重新抽，發數歸零
> - 沒有敵方玩家的模式：不觸發詛咒，技能直接解鎖
> - HUD 用六顆子彈顯示剩餘發數，最後一顆是紅色
>
> 【主動技能】解鎖前圖示被鎖鏈纏住
> Q 貫穿魔彈，冷卻 8 秒
>   選擇畫面內一名目標，瞄準飛到遠處時也能用。原地凝聚法陣 0.8 秒，射出一發自動鎖定的魔彈，無視所有障礙物。傷害 40，飛行較慢，最多追 5 秒
>
> E 傾洩魔彈，冷卻 25 秒
>   指定半徑 110 px 的範圍，上空浮現 8 個大小、高度、傾斜角度都不同的立體法陣，緩慢轉動，地面有影子標出範圍
>   延遲 2.5 秒後，所有法陣一起往下掃射 2 秒。站著不動吃滿共 240 傷害，會死；一開始就往外跑只會受輕傷。不受牆壁影響
>
> C 第七發魔彈，冷卻 45 秒
>   指定一個方向，路徑一定穿過自己。前搖 0.6 秒，從地圖一端貫穿到另一端，無視所有障礙物，速度極快。傷害 150，不會傷到自己
>   發射時全場聽到一聲槍響，彈道留下藍黑色火焰 2 秒
>
> 特效華麗，以藍黑色為主，法陣是細緻的金色與藍色線條。立體法陣用橢圓和影子表現高度，不能讓低階手機掉幀。
> 電腦對手要會用。做完列出自己決定的數值和細節讓我確認。

- 總指揮轉給這個工作對話時另外交代：怎麼實作、沒寫到的數值和細節由製作端決定；和現有模式、角色、技能互相作用的地方也先定一版、列進清單；手機觸控也要能玩；版本號用 0.16.0（0.14、0.15 是劇本五天版）；可以 commit 在自己的分支，push 到 main 要等使用者在這個對話裡親口說。做到一半總指揮停下來過一次，是為了把思考強度換成使用者指定的 xhigh，需求沒有變。
- 製作端把 26 條細節（`CHANGELOG.md` 的 V0.16 最後）連同預覽圖、量到的效能、還沒驗證的事列給使用者後，使用者回：「照定」（2026-12-24，直接在魔彈射手的對話裡說的）。這一句只確認細節；製作端接著問要不要推到 main 並部署，使用者回：「部署」（同一天、同一個對話），才 push。

## V0.13 需求

- 需求在本機的 `docs/private/`，不進 git。

## V0.12 需求（使用者原話）

> 新增正式角色「魅魔」。
>
> 【外觀】48×48，成年女性惡魔：彎角、蝙蝠翼、心形尖端的長尾、尖耳、發光的粉紫色眼睛。黑色皮革束身衣、高衩、露背、過膝長靴，配金屬飾件。造型暴露但不裸露，動作嫵媚撩人，不出現性行為。
> 第二型態：雙角長成王冠狀，雙翼完全展開，換上黑紫鑲金的華麗禮裝，離地漂浮。
>
> 【數值】生命 100，移速 +10%。
>
> 【武器】
> - 1「惡魔尾鞭」：近戰，傷害 18，距離 40 px，0.5 秒一下
> - 2「暴食的渴望」：第二階段解鎖。遠程，射出一張長滿利齒的暗紫色巨口咬向敵人，傷害 22，距離 200 px，0.9 秒一發，命中回復 4 生命，不耗彈藥
>
> 【被動】
> 貪求：出生或重生時獲得「無止境的渴望」第一階段。用主動技能擊殺的人數每到偶數就升一階（2 人第二階段、4 人第三階段）。效果累加，死亡後重置。只計算玩家和電腦對手，喪屍等小怪不算。
> - 第一階段：生命上限 +25、普攻速度 +20%、移速 +5%
> - 第二階段：進入第二型態，解鎖第二武器和第二組技能，技能冷卻 −15%
> - 第三階段：攻擊範圍 +30%、傷害 +15%，「卑賤之物」觸發機率加倍
>
> 陽具享樂：進入第二階段時獲得「高貴的品格」，轉變為第二型態並播放變身特效，技能範圍 +20%，持續到死亡。
> 註解在角色卡和圖鑑裡直接顯示在名稱正下方，字比一般說明大、加粗、加底色，不能摺疊：
> 「※ 精神分析術語（拉岡）。『陽具』在此是象徵欲望與權力的符號，不是指性器官；『享樂』指永遠無法真正滿足的追求。」
> 對戰畫面只顯示「高貴的品格」。
>
> 自我卑賤化：命中時有 25% 機率施加「卑賤之物」，3 秒內流血共 15 傷害、移速 −25%。同一人 4 秒內最多觸發一次。
>
> 【共通狀態】魅惑：不能操作，不由自主走向魅魔，眼睛變成心形，頭上冒出愛心。結束後 3 秒內不會再次被魅惑。溫迪戈的「不屈」會讓時間減半。
>
> 【主動技能】兩組按 X 切換，冷卻分開計算。第二組在第二階段前顯示上鎖。
>
> 第一組（傳統魅魔，誘惑與吸取精氣）：
> - Q「誘惑」：送出一記飛吻，第一個命中的敵人受到 25 傷害並被魅惑 1.2 秒。魅惑期間他受到的傷害，有 20% 轉成魅魔的生命。冷卻 10 秒
> - E「魅惑的深淵」：在準心位置打開粉紫色深淵，半徑 60 px，持續 4 秒。敵人每秒受到 10 傷害、移速 −40%，並被緩緩拉向中心，待滿 2 秒會被魅惑 1 秒。冷卻 14 秒
> - C「粉紅慾望」：蓄力 1 秒，散出粉紅香霧，半徑 100 px，跟著魅魔移動 6 秒。霧裡的敵人每秒累積 1 層「慾望」，滿 3 層被魅惑 2 秒並抽走 40 生命，魅魔回復其中一半。每人每次施放最多觸發一次。冷卻 26 秒
>
> 第二組（七宗罪）：
> - Q「傲慢的指引」：指向 180 px 內的一名敵人，造成 15 傷害並烙上「俯首」5 秒，魅魔對他的傷害 +20%。冷卻 9 秒
> - E「暴怒的粉碎」：躍起後俯衝砸地，最遠 90 px，半徑 50 px 內造成 40 傷害並擊飛 0.5 秒。自身生命越低傷害越高，最多 +50%。有「俯首」目標時距離延長到 180 px，直接砸向他。冷卻 9 秒
> - C「嫉妒的奪取」：影手抓住 120 px 內的一名敵人，造成 20 傷害。6 秒內對方傷害與移速 −20%，魅魔傷害與移速 +20%，並封鎖對方技能 3 秒、搶走他身上的限時增益。角色被動累積的層數和階段不會被搶。冷卻 24 秒
>
> 【特效】第一組以粉紅、玫紅為主：愛心、香霧、唇印、飄落的光點。第二組每招有自己的主色：傲慢暗金、暴怒猩紅、嫉妒墨綠。按 X 切換時愛心碎裂成黑羽，眼神從嫵媚轉為冷冽，站姿也跟著改變。「暴怒的粉碎」要有地面龜裂、頓幀和畫面震動。升階時有明顯提示，HUD 顯示目前階段和離下一階還差幾人。
>
> 電腦對手也要會用這個角色，包括切換武器和技能組。沒寫到的細節先出一版，做完列出來讓我確認。

- 使用者 2026-12-23 直接貼在魅魔的對話裡的（整段是貼上的，沒有另外的說明）。開始做沒多久使用者說「先暫停，讓杜拉罕做」；杜拉罕（V0.11）部署之後使用者回「繼續」，才接著做。

## V0.11 需求（使用者原話，總指揮對話轉來的）

> 新增正式角色「杜拉罕」，定位是高機動的突擊型近戰。
>
> 外觀（48×48）：無頭騎士，頸部斷口冒出幽藍火焰，漆黑殘破的盔甲與披風，雙手持一把纏滿荊棘的大劍。夢魘馬平時不出現，施放騎乘技能時從藍火中衝出來，鬃毛和馬蹄燃著藍火。騎乘時換成騎馬的角色圖。
>
> 數值：生命 110，移速 +25%。
>
> 武器「荊棘大劍」：傷害 30，攻擊距離 34 px，0.6 秒一下。
>
> 被動：
> - 夢魘騎士：騎馬衝撞時無視防禦與格擋（護甲、盾牌都無效）
> - 無頭騎士：沒有頭，不會被暴擊
>
> 主動技能：
> - Q「狂野狩獵」：騎上馬向前衝撞 180 px，把沿路的敵人強制擊飛並暈眩 0.8 秒，造成 35 傷害。冷卻 10 秒
> - E「斬首」：對準心方向的扇形範圍快速連斬 5 下，前 4 下各 10 傷害，最後一下重斬 20 傷害。冷卻 8 秒
> - X「奔馳吧」：騎上馬 5 秒，移速再 +60%，期間不能普攻。撞到敵人造成 10 傷害並破防，使其 1.5 秒內不能舉盾（同一人 1.5 秒內只算一次）。再按一次 X 提前下馬。騎乘中可以直接放 Q，放 E 會先下馬。冷卻 14 秒
>
> 第 2 級以上的溫迪戈和 Boss 不會被擊飛或暈眩，只受到傷害和破防，衝撞會在他們面前停下。
>
> 打擊感是重點，尤其是「斬首」：每一刀命中都有短暫頓幀、刀光、火花和音效，最後一刀頓幀更長、畫面震動更強，並甩出一道荊棘形的斬痕。衝撞要有馬蹄聲、速度線和沉重的撞擊音。
>
> 特效以黑色、幽藍火焰和暗色荊棘為主。電腦對手也要會用這個角色。沒寫到的細節先出一版，做完列出來讓我確認。

- 使用者 2026-12-22 在總指揮對話提出的，總指揮轉給這個工作對話（中途把模型換成使用者指定的 Fable 5.2 high）。總指揮另外交代：沒寫到的由製作端決定；不用開測試開關就能選到，單機、連線、觸控都能玩；要有自動測試、畫面在瀏覽器實際看過；角色圖一律俯視角（騎馬的圖也一樣）；使用者回報過品牌經理的特效會讓畫面卡死，做特效時留意繪圖量；可以在自己的分支 commit，不要 push、不要合併到 main、不要部署。
- 製作端把自己決定的 21 條細節（`CHANGELOG.md` 的 V0.11 最後）連同預覽圖、量到的效能、還沒驗證的事列給使用者後，使用者回：「照定」（2026-12-23，直接在杜拉罕的對話裡說的）。這一句只確認細節，沒有說要 push 或部署；製作端接著問要不要推到 main 並部署，使用者回：「是」（2026-12-23，同一個對話），才 push。

## V0.10.1 需求（使用者原話，總指揮對話轉來的）

> 追加角色「品牌經理」的被動和第二組主動技能。原有的被動和技能不變。
>
> 被動「約定之錘」：
> - 帶有保存神域時，每 10 秒獲得「保存神域層數 × 5」層的「保存」，最多 30 層，死亡後重置
> - 每 10 層，巨錘的外觀和效果就提升一階：
>   - 10 層：錘頭裂開，縫隙透出金光。砸地的衝擊波更寬、更遠
>   - 20 層：錘頭變大，金釘環繞錘身飛轉。命中的敵人會被刻上「釘的標記」
>   - 30 層：巨錘完全展開，化成黑金交織的巨型神錘，揮動時帶著雷鳴般的金色電弧。每次揮擊不論有沒有打中人都會放出衝擊波，沿路的地面竄出金釘
> - 升階時播放明顯的變形特效，HUD 顯示目前的保存層數
>
> 「釘的標記」：持續 8 秒，釘子追擊會優先飛向被標記的敵人，並造成更高傷害
>
> 被動「保存神域的宣告」：
> - 保存神域 3 層時受到致命傷，不會死，而是立刻自動施放同名技能，期間生命鎖在 1 點以上
> - 觸發後保存神域降回 1 層，每條命只有一次
>
> 第二組主動技能（按 X 切換，兩組冷卻分開計算，層數共用）：
> - Q「啟示」：巨錘敲擊地面，一圈金色衝擊波向四周擴散，使周圍所有敵人緩速 90%（3 秒），並刻上釘的標記
> - E「誓約」：以錘抵地立誓，消耗 10 層漆黑之神的加護。8 秒內受到的傷害 −40%、不會被打斷，釘子追擊命中時回復生命。鎖鏈與金色符文環繞全身
> - C「保存神域的宣告」：把巨錘插進地面，展開巨大的黑金神域 8 秒。領域內的敵人減速，不斷有金釘從天而降；自己在領域內視為保存神域 3 層。結束時拔起巨錘，地上的金釘和敵人身上的標記同時引爆
>
> 特效延續黑、金主題，「保存神域的宣告」要和強化 C 同等華麗。沒寫到的細節先出一版，做完列出來讓我確認。

- 使用者 2026-12-22 在總指揮對話提出的（指定用 Fable 5.2 high），總指揮轉給品牌經理的對話。總指揮一開始交代：Boss 版（`boss_brandmgr`）這一版維持原樣——使用者這次沒提到 Boss，而 Boss 模式的規則他剛確認「照這版」；要不要也給 Boss 用由總指揮另外問。**之後更正**（總指揮轉來的，2026-12-22）：總指揮問使用者「新的被動和第二組技能，Boss 版也要加嗎？」，使用者回：「Boss 版也要加」。使用者沒說 Boss 在哪個階段用哪些招、數值怎麼調，由製作端決定、和其他細節一起列出來確認；要讓 Boss 戰仍然打得贏，並回報改動前後量到的勝率；血宴君王 Boss 不在這次範圍。又交代：使用者回報過品牌經理會讓畫面卡死、0.9.6 修過之後還沒回報結果，這次多出大型特效要留意繪圖量並實際量過；可以 commit 在分支，不要 push、不要部署。

## V0.10 需求（使用者原話）

> 開新對話做boss模式，opus5.6high

- 使用者只說了這一句（2026-12-22，在總指揮對話），沒有寫規則或數值。總指揮派工時另外整理了使用者以前說過、和 Boss 模式有關的話：血宴君王「之後要以這個角色為模板改成 Boss 模式的 Boss，所以資料和技能的寫法請方便之後沿用」（V0.9.4 需求）；品牌經理「同一套資料之後也要做成 Boss 模式的 Boss，最後再削數值轉成正式角色」「範圍技能先顯示金色預警，之後 Boss 版直接沿用」（V0.9.5 需求之一）。
- 總指揮交代：其餘（規則、人數、怎麼選 Boss、階段、血量、勝負、復活、結算）由製作端自行設計，先出一版完整可玩的，單機和連線都能玩，做完列出來讓使用者確認；不要 push、不要合併到 main、不要部署，等使用者開口。
- 製作端把規則和數字列給使用者（對話裡列 17 點，全部 21 條在 `CHANGELOG.md`）後，使用者回：「照這版定」（2026-12-22）。

## V0.9.6 回報（使用者原話）

> 發現一個問題，品牌經理普攻和使用技能時都有概率讓螢幕卡死

- V0.9.5 部署之後，使用者直接在品牌經理的對話裡說的（2026-12-22）。沒有說裝置、單機或連線、卡住之後會不會自己恢復。

## V0.9.5 的確認與合併（使用者和總指揮的問答）

- 品牌經理、食腐者之王重做各自做完後，總指揮對話把三份「製作端定的」的重點列給使用者（品牌經理 19 條裡影響玩法較大的 8 條、食腐者之王重做自己決定的主要 5 條、血宴君王和狼之時刻的互動規則 4 條；不是逐條全文），最後問：

> 以上都照這版定，並把食腐者之王和品牌經理合併、部署成 0.9.5 嗎？

- 使用者回：「是」（2026-12-22）。
- 總指揮轉給品牌經理的對話統一處理（commit、合併、push 到 GitHub 的 main，只限這一次 0.9.5）；品牌經理的對話動手前在總指揮的對話紀錄裡核對過這一問一答。總指揮定的：已上線的編號都不動（血宴君王維持 0.9.4、角色 10、武器 50 ~ 55），品牌經理往後排；食腐者之王重做的技能效果、數值、判定範圍不能變。

## V0.9.5 需求之二：食腐者之王重做（使用者原話，總指揮對話轉來的）

> 重做測試角色「食腐者之王」的角色圖和全部特效。技能效果、數值、判定範圍都不變。
>
> 整體方向：以死亡為主題，灰綠色為主色，搭配骨白和近黑的墨綠，拿掉原本的紅色與青色。要華麗、壯闊，像一位帶著整片戰場亡者降臨的神，氣氛莊嚴而沉重。灰綠要偏灰、低飽和，和巫妖明亮的青綠火焰區分開來。
>
> 角色圖（像素48×48，一樣俯視角）：
> - 高瘦身形，層層垂落的黑色長袍，黑色長髮像簾子一樣遮住整張臉，手持扭曲的黑杖，杖頂是一團灰綠色的魂火
> - 袍角化成灰綠色的霧氣，枯枝般的細絲從背後向外伸展
> - 閒置動畫：長髮、袍角和細絲緩緩飄動，魂火明滅，身邊有亡魂的輪廓浮現又消散
> - 移動時離地漂浮，經過的地面短暫枯萎，留下灰燼與骨屑
>
> 技能特效：
> - 普攻：射出一道拖著殘魂的灰綠色法術，命中時炸開成骷髏形的霧，再蔓延到周圍的敵人
> - 血肉回收：屍體崩解成灰，化成一縷縷灰綠色的魂絲，被吸進他的長袍
> - 枯朽法術（凋零狀態）：敵人身上褪成灰色，爬滿枯萎的紋路，不斷掉落灰屑
> - Q 莊嚴儀式：蓄力時地面浮現巨大的灰綠色法陣，亡魂繞著他盤旋上升。接著由骸骨與墓碑堆成的祭壇破土而出，魂火沖天，食腐者從四周的地面爬出來
> - E 枯朽腐敗：捲起一場灰綠色的死亡風暴，風裡夾著骨片、灰燼和哀嚎的亡魂，範圍內的地面逐漸枯黑
> - C 即死年：地面展開巨大的死亡鐘盤，指針隨倒數轉動，天色跟著變暗。倒數結束時喪鐘敲響，巨大的骷髏虛影從天空俯身壓下，區域內升起成片墓碑。被直接處死的敵人瞬間化成灰燼
> - 自己死亡時：長袍塌落，體內的亡魂一次全部衝上天空
>
> 大型特效不要蓋住敵人的位置和攻擊預警。做完列出改了哪些地方，讓我確認。

- 這一段是總指揮對話轉給食腐者之王的對話時引的「使用者的原話」（從那個對話的紀錄裡抄來的）；使用者另外附了一張參考圖，總指揮交代「配色以文字為準」。

## V0.9.5 需求之一：品牌經理（使用者原話）

> 新增測試角色「品牌經理」，和利刃一樣預設關閉，數值先不管平衡。同一套資料之後也要做成 Boss 模式的 Boss，最後再削數值轉成正式角色，寫法請方便沿用。
>
> 外觀（附參考圖）：高瘦的黑色重甲，甲片邊緣是金色線條，全身輪廓發出金光並冒出細小電弧。頭冠有兩根直立的長尖角，兩側伸出彎曲的枝角，眼睛發金光。破碎的黑色披風和下襬向後飄。手持比人還高的雙頭巨錘。
>
> 特效：以黑、金為主，要做到全角色中數一數二華麗。揮錘有金色拖尾，砸地時地面裂開金色紋路，並有電弧和碎光四散。
>
> 數值：生命 300，移速 +30%。
>
> 武器：巨錘（近戰）。揮擊沒打中人時會砸在地上，衝擊波沿揮擊方向往前延伸，打傷路徑上的敵人。
>
> 被動「保存的使命」：
> - 每次出生或重生時獲得 1 層「保存神域」，每擊殺一名敵人 +1 層，最高 3 層，死亡後重置
> - 每層讓傷害、攻速、移速、生命上限、攻擊範圍各 +20%
> - 層數越高，金光、電弧和腳下的神域光圈越大越華麗
> - 第 3 層時，C 技能換成強化版
>
> 被動「黑之誓約」：
> - 每次出生或重生時獲得 25 層「漆黑之神的加護」，死亡後重置
> - 每有 10 層，攻擊時就額外追加一次釘子追擊：黑金色的釘子從空中浮現，追著目標釘下去。普攻每次都觸發，技能每次施放只觸發一次
> - 每次釋放強化 C 時再獲得 25 層，最高 100 層
> - 層數越高，身上延伸出的金色特效越多，背後浮現的釘子數量等於目前的追擊次數
>
> 主動技能：
> - Q「審判！」：伸手，在準心位置的小圓形範圍內，降下大量金釘
> - E「釘啊，伸長吧」：伸手指定範圍內一名敵人，金釘從地面伸長，把他刺穿並固定在原地。隨後角色騰空躍起，朝他砸下巨錘，落地有範圍衝擊
> - C「神之旨意及價值與吾等同在」：朝準心方向衝鋒，沿路不斷揮落重錘，打擊前方扇形範圍內的敵人
> - 強化 C「幾度揮落，吾將斷絕汝之誕生」（保存神域 3 層時取代 C）：先降下一排金釘釘住前方扇形內的敵人，接著衝鋒連續揮錘，最後高高躍起，全力砸下一擊，造成大範圍的巨大傷害。要是全角色最華麗的一招
>
> 施放技能時，畫面上顯示技能名稱。範圍技能先顯示金色預警，之後 Boss 版直接沿用。沒寫到的細節先出一版，做完列出來讓我確認。

- 使用者附了一張參考圖（黑金重甲、兩根直立的長尖角和彎曲的枝角、比人還高的雙頭巨錘；身後一大片金線黑布底下是後半身和另一對腳）。
- 這一版是由「總指揮」對話把需求交給工作對話製作的。
- 第一版的角色圖做成 104×104、斜上方看的兩足全身；做到一半時使用者回：「人物像素應該為俯視角，48*48，而且人物為半人馬式的四足，參考圖片」→ 重畫成現在的樣子。

## V0.9.4 需求（總指揮對話轉來的）

> 新增測試角色「血宴君王」，和利刃一樣預設關閉，只給我測試用，數值不用考慮平衡。之後要以這個角色為模板改成 Boss 模式的 Boss，所以資料和技能的寫法請方便之後沿用。
>
> 外觀：原創的吸血鬼君王，高大、有壓迫感，血和夜色的華麗風格，48*48 解析度。造型細節自由設計。
>
> 數值：生命 450，移速正常。
>
> 武器（按 1、2 切換）：
> - 1 君主之刃：近戰，血凝成的長劍，揮砍範圍寬
> - 2 凝血矛：遠程，擲出會貫穿敵人的血矛
>
> 被動（第一組）：
> - 杯中滿溢：回血超過上限的部分轉成「溢血護盾」（最多 150），有護盾時攻擊會讓敵人流血
> - 重建的責任：生命掉到 30% 以下時進入 3 秒「重建」，期間不會死，並抽取半徑內所有敵人的血回復自己（冷卻 40 秒）
> - 收穫：敵人受傷會在地上留下血跡，靠近就收割成「收穫」層數，每層傷害 +3%，最多 20 層，擊殺 +5 層
>
> 被動（第二組）：
> - 紅翼蝠王：吸血鬼飛行的強化版（空白鍵），不需要血宴，冷卻 2 秒、距離 160 px，落地炸開血爆
> - 殷紅狂怒：所有傷害 +30%；每次命中攻速 +5%，疊 5 層，3 秒沒命中就消失
> - 紅魔覺醒：收穫疊滿 20 層時自動觸發並消耗全部層數，直接處決範圍內最近的一名玩家（播放處決動畫），該玩家復活時強制變成吸血鬼、倒戈到君王這邊，直到再死一次
>
> 主動技能有兩組，按 X 切換：
>
> 第一組：
> - Q 食欲：撲向最近的敵人，咬住吸血 1.5 秒，傷害全數轉為回血（溢出的變溢血護盾），咬完 +5 層收穫
> - E 令血凝固，纏繞於你我身周：朝準心方向選中路徑上第一名敵人，血液把兩人纏進血繭，進行 4 秒處刑演出，期間自己無敵、目標不能動，結束時目標死亡
> - C 赤紅洗禮：蓄力 3 秒（顯示路徑預警），朝指定路徑噴出大量血液，持續 5 秒，路徑上的敵人持續受傷並被推開，噴射時可以慢慢轉向
>
> 第二組：
> - Q 貪求：蓄力 3 秒後升空，從身體伸出大量硬血長鞭，不斷攻擊下方的敵人
> - E 自我卑賤化：蓄力 3 秒後升空，周身凝出一圈硬血長槍，以自己為圓心自動向外發射
> - C 閹割：Q 的強化版，長鞭更多、範圍更大、傷害更高，特效更華麗
>
> 特效要極為華麗。沒寫到的細節先出一版，做完列出來讓我確認。

- 機制、數值和技能效果是使用者的原話；角色名稱和外觀那一段由總指揮改寫過（使用者原本想借鑑《明日方舟》的一個角色，這個遊戲不做現成遊戲角色的翻版）。總指揮另外交代：名稱、造型、配色、台詞都要自己設計，不要去查或模仿那個角色；招式名稱如果是那個遊戲的用語就換成自己取的，效果照寫，回報時列出新舊對照。
- 製作端沒有去查哪幾個名字是那個遊戲的用語，所以被動和技能的名字全部換掉，只留下「血宴君王」「君主之刃」「凝血矛」「溢血護盾」。

## V0.9.3 需求（使用者原話）

> 重畫人物，應該為俯視角

- V0.9.2 部署之後，使用者直接在工作對話裡說的（2026-12-22）。沒有說大小、顏色等細節；製作端定的列在 `CHANGELOG.md` 的 V0.9.3 最後。
- 製作端定的 6 條細節連同預覽圖（`docs/screenshot-v092-wolf.png`）列給使用者後，使用者回：「可以」（2026-12-22）。

## V0.9.2 需求（使用者原話）

> 新增角色「狼之時刻」：先做成測試角色（和利刃一樣預設關閉），之後會轉成正式角色，所以資料寫法照正式角色的標準來做。
>
> 外觀（遊戲內角色圖用 48×48）：
> - 黑色狼頭，後腦有長長的黑色鬃毛，一隻耳朵掛金色耳環，嘴裡叼著菸
> - 黑色皮夾克，裡面是紫色襯衫，加一件紫色與銀色花紋的背心
> - 脖子掛金色粗鍊，腰間垂著一條金鍊
> - 深棕色長褲、黑皮鞋，身形高瘦
> - 閒置動畫：雙手插口袋，菸偶爾冒出一縷煙
>
> 數值：生命 250，移速 +20%。
>
> 武器：拳腳（近戰）。普攻是拳、拳、踢的三段連擊，第三下的踢擊會把人踢退。
>
> 被動：
> - 狼之時刻：攻擊無視防禦（護甲、盾牌），自己不會被暈眩
> - 熱身完畢：第一次受到致命傷害時不會死，回復 10% 生命並無敵 1 秒
>
> 主動技能：
> - Q 超速：現有拳頭技能「超速」的加強版，衝刺距離更長、傷害更高，可以連續衝兩次
> - E 恐嚇：震懾範圍內的敵人，讓他們 3 秒內不能使用技能
> - C 暗黑強襲：化成一道黑影，瞬間衝到準心附近的敵人身後，連續打出 5 下拳腳重擊，最後一腳把人踢飛；衝刺和連擊期間不會被選中
>
> 沒寫到的細節先出一版，做完列出來讓我確認。

- 使用者附了一張參考圖（正面站姿的全身圖：黑狼頭、鬃毛、金耳環、叼菸、黑皮夾克、紫襯衫與花紋背心、金鍊、腰鍊、深棕長褲、黑皮鞋，雙手插口袋）。
- 這一版是由「總指揮」對話把需求交給工作對話製作的；製作端定的數字和細節（`CHANGELOG.md` 的 V0.9.2 最後那一份）列給使用者後，使用者回：「照定」。

## V0.9.1 需求（使用者原話）

> 新增測試角色「食腐者之王」，稱號「戰爭之神」。和利刃一樣預設關閉、只給我測試用，數值不用考慮平衡。
>
> 外觀：又高又瘦，穿層層垂落的黑色長袍，黑色長髮像帘子一樣蓋住整張臉。手上一根扭曲的黑杖，杖頂纏著一團青色的光，身邊不時竄出紅色和青色的雷絲。
>
> 數值：生命 500，移速正常。漂浮移動，可以穿過牆和掩體。
>
> 武器：法術（遠程），普攻可以群攻。
>
> 被動：
> - 血肉回收：自動吸收自身一定範圍內的屍體（有人死掉的位置），並回復生命
> - 枯朽法術：命中後讓敵人凋零，降低攻擊力和移速
>
> 主動技能：
> - Q 莊嚴儀式：蓄力 3 秒，在大範圍內立起一座祭壇，持續 10 秒、不會被打壞，期間不斷召喚「食腐者」（近戰小怪，會追著敵人打）
> - E 枯朽腐敗：在範圍內掀起一場侵蝕風暴，持續一段時間，裡面的敵人持續受到傷害並疊加凋零
> - C 即死年：朝準心指定一大片區域，地上浮現倒數的刻印。倒數 5 秒結束時，區域內生命低於 50% 的敵人直接死亡，其餘的人受到重創。倒數期間被我打中的敵人，倒數會縮短
>
> 特效要華麗。沒寫到的細節先出一版，做完列出來讓我確認。

- 使用者附了一張參考圖（高瘦、黑袍、長髮蓋臉、黑杖頂端一團青光、紅青的線）。
- 製作端定的數字和細節（`CHANGELOG.md` 的 V0.9.1 最後那一份）列給使用者後，使用者回：「照定」。

## V0.9 需求（使用者原話）

> PIXEL ARENA：新增遊戲模式「喪屍模式」。
> - 合作 PvE：房間裡的玩家同一隊，互相不會傷到，一起對抗電腦控制的喪屍。
> - 無盡波次：喪屍一波一波從地圖邊緣和各處出現，每波數量更多。沒有終點，比撐到第幾波、撐了多久。
> - 初版只有兩種喪屍：
>   - 普通喪屍：走得慢，近身抓咬。
>   - 特殊感染者：跑得快、血較少，會直撲玩家。
> - 玩家死亡後 15 秒復活。所有玩家同時處於死亡狀態時遊戲結束，顯示結算（波數、存活時間、每人擊殺數）。
> - 沒有商店、沒有 Boss。角色、技能、裝備、地圖物品照一般模式。
> - 喪屍會找路繞過牆和掩體，追最近的玩家。擊殺喪屍同樣能觸發角色的擊殺類效果（例如溫迪戈的食人巫術、吸血鬼的血宴）。
> - 排行榜加一欄記錄最高波數。
>
> 數值（每波數量、喪屍血量與傷害、成長幅度）放進設定檔方便調整。完成後更新 README 和 CHANGELOG。

- 製作端定的數字和細節（`CHANGELOG.md` 的 V0.9 最後那一份）列給使用者後，使用者回：「照這版定」。

## V0.8.1 需求（使用者原話）

> 吸血鬼與溫迪戈平衡調整：
>
> 【溫迪戈】
> - 舉盾的防禦角度縮小（目前 220°）
> - 舉盾不再擋技能和爆炸，只擋普攻和子彈
> - 毀滅之戟：射程和落地範圍加大，冷卻變長
>
> 【吸血鬼】
> - 利爪削弱（目前每秒約 110 傷害，太高）
> - 夜宴的 E 新增技能「血液擴散」：朝準心射出一團濃血，撞到敵人、牆或飛到最遠時炸開成一圈血霧。範圍內的敵人受到傷害並流血，血霧殘留約 3 秒，持續傷害並讓敵人減速。造成的傷害照樣累積血宴。
> - 沒造成傷害的懲罰變慢：掉階 7 → 10 秒，減益 11 → 14 秒
> - 被動新增第四階段增益「杯中滿溢」（90 層）。達到後獲得下面三樣，保留到死亡，掉階也不會失去：
>   - 硬血甲冑：多一條特殊護甲條，而且護甲的效果 +50%
>   - 硬血長矛：新武器，按 3 切換。攻速較慢，射程和傷害較高，命中時回復生命
>   - 開幕：新技能，按 R。自身獲得強化，對一名敵人進行華麗的處決
>
> 沒寫到的數值和細節先出一版，做完列出來讓我確認。

- 製作端定的數字和細節（`CHANGELOG.md` 的 V0.8.1 最後那一份）列給使用者後，使用者回：「照這版定」。

## V0.8 需求（使用者原話）

> PIXEL ARENA：新增正式角色「巫妖」，遠程法師定位。
>
> 設計方向
> - 目前全遊戲特效最華麗的角色：每個技能都要有大型法陣、符文和青綠色靈火的演出。
> - 技能冷卻偏長、範圍普遍比其他角色大；普攻弱，輸出主要靠技能。
>
> 外觀
> - 枯骨身軀，破舊的深紫長袍，頭戴殘缺的王冠，眼窩裡燒著青綠色的火，身邊漂浮著展開的卷軸。離地漂浮移動。俯視像素風。
>
> 數值
> - 生命 70，移速正常。
>
> 武器：卷軸
> - 遠程，射速較慢，傷害偏低。普攻是唸出咒言，發光的符文字句從卷軸飛向敵人。
>
> 被動「古老巫術」
> - 咒言命中會在敵人身上刻下咒印，最多三層。技能命中帶咒印的敵人時引爆咒印，造成額外傷害，並依層數縮短該技能的冷卻。
>
> 被動「陰影」
> - 身後跟著一道陰影分身，延遲半秒重複巫妖的普攻和技能，威力約四成。可以被打散，15 秒後重新凝聚。
>
> 兩套技能組
> - 按 X 切換，Q／F／C 對應的技能跟著換。同一個鍵位的兩招共享冷卻。HUD 要顯示目前是哪一套。
>
> 第一套
> - Q「燎原烈火」：朝準星方向放出大片火浪，扇形向前蔓延，燒過的地面持續燃燒。
> - F「古老的窸窣」：卷軸裡湧出無數低語的黑影向四周擴散，範圍內的敵人視野變暗、移速降低。
> - C「安息之臂」：在指定地點召喚大量法陣，一隻隻枯槁的巨手從法陣中伸出，連續捶打範圍內的敵人。
>
> 第二套
> - Q「扭曲之火」：在指定地點生成一團扭曲空間的火焰漩渦，把周圍的敵人往中心吸並持續灼燒。
> - F「響徹雲霄的恐懼」：大範圍釋放，範圍內的敵人陷入混亂，期間受到的傷害增加，且無法施放技能。
> - C「融合之線」：用靈線把範圍內的多名敵人串在一起，其中一人受到的傷害會部分傳給其他人，持續數秒。
>
> 附屬技能
> - V「空間巫術」：瞬移到指定地點，可指定的範圍很大，冷卻較長。出發點和落點各留下一個法陣特效。
>
> 數值放進設定檔方便調整。完成後更新 README 和 CHANGELOG。

- 原話寫 Q／F／C，製作端沒有問、照前例把 F 那一格放在 E（F 是補給箱）。

## V0.7.2 需求（使用者原話）

> PIXEL ARENA：更新角色「溫迪戈」。
>
> 盾
> - 舉盾時正面免疫攻擊的角度再加大（約 220°）。
>
> 被動「溫迪戈的食人巫術」
> - 殺死敵人時食用對方，恢復 50% 生命值。
>
> 新被動「無止境的飢餓」
> - 依同一條命內用食人巫術吃掉的敵人數，逐級成長（效果累加，死亡後重置）：
>   - 3 人：最大生命 +50；食人巫術的恢復量提高到 70%。
>   - 5 人：體型 +20%，攻擊範圍 +20%，每次攻擊傷害 +5。
>   - 9 人：體型再 +10%，移速 +15%，每次自動恢復的生命 +2，「毀滅之戟」的傷害與射程增強。
>   - 14 人：體型再 +10%，攻擊範圍再 +15%，每次攻擊傷害再 +10，並解鎖主動版食人巫術。
> - 主動「食人巫術」（F 鍵，14 人後才能用）：抓住近身的一名敵人啃食，造成對方最大生命 80% 的傷害，並恢復自己 30% 生命。
> - 每升一級要有明顯的變化：體型變大、外觀更猙獰，並有升級特效。HUD 顯示目前吃了幾人和下一級門檻。
>
> （下面這一段是使用者貼上的）
> 新增技能。
>
> C「超速進擊」
> - 開啟後自動維持舉盾，期間無法放下盾。
> - 移動速度在自身基礎上 +15%（舉盾原本的減速不套用）。
> - 期間按攻擊鍵改為盾擊：用盾向前撞，造成傷害並擊退敵人。
> - 持續 6 秒後自動結束，進入冷卻。
> - 開啟時盾面要有發光或衝刺氣流的特效，讓對手看得出狀態。
>
> 其餘（數值、不屈、毀滅之戟）照先前的設計。數值放進設定檔方便調整。完成後更新 README 和 CHANGELOG。

- 主動食人巫術的按鍵：原話寫 F，製作端沒有問、照 V0.7.1 的前例放在 E（F 是補給箱）。

## V0.7.1 需求（使用者原話）

> PIXEL ARENA：更新角色「吸血鬼」。
>
> 武器：兩把都帶，戰鬥中按 1、2 切換
> - 利爪：近戰。
> - 夜宴：遠程，普通攻擊是發射血流，不消耗彈藥或任何資源。
>
> 技能跟著手上的武器變（Q、F），「永恆血夜」是角色技能，固定在 C，拿哪把都能用。
>
> 利爪的技能
> - Q「猩紅之爪」：短時間內強化利爪，爪子變成猩紅色，普攻傷害和攻擊範圍提高，每次命中讓敵人流血並多獲得血宴。
> - F「體液循環」：消耗一部分血宴層數，恢復生命並重置「未造成傷害」的減益計時。
>
> 夜宴的技能
> - Q「飢餓狂暴」：短時間內血流射速大增、獲得的血宴加倍；結束後立刻進入「血渴」減益。
>
> 被動「血之歡喜」和「永恆血夜」照先前的設計不變。數值放進設定檔方便調整。完成後更新 README 和 CHANGELOG。

- 製作端問：F 在 V0.7 是補給箱、技能鍵是 Q／E／C，第二個技能鍵用 E 還是 F？使用者回：「用 E」。

## V0.7 需求（使用者原話）

> PIXEL ARENA：核心系統改成以角色為主。
>
> 規則
> - 玩家在大廳選一個角色。每個角色有固定的專屬武器、數值、被動和主動技能，主動技能數量依角色不同，按 Q／E／C 施放。
> - 取消自由搭配武器、武器技能、地上撿武器，也取消無能力的預設角色。地圖物品只留彈藥、急救包、護甲、投擲物。
> - 裝備（頭部、身體、特殊）和投擲物保留，照舊在配置裡選。
> - 配置改成：角色＋裝備＋投擲物。舊配置自動轉換成一個合理的角色。
> - 原有的武器資料保留在程式裡，之後新角色會用到。
>
> 原本的武器技能先保留
>
> 其他角色
> - 吸血鬼、溫迪戈、利刃（測試用）：照先前的設計，原本放在 V 鍵的技能改到 Q。
>
> 武器輪替模式和這套系統衝突，拿掉。大廳的配置、圖鑑和 HUD 跟著改。完成後更新 README 和CHANGELOG。

- 「原本的武器技能先保留」製作端的解讀（還沒確認）：七個武器技能的資料和伺服器判定都留著，但不再跟著武器；角色在 `skills` 寫代號就能用。目前沒有角色用。
- 製作端自己定的（使用者沒寫，還沒確認）：預設角色 = 吸血鬼；舊配置先看副武器、再看主武器（重型、有盾、長距離、輕機槍、霰彈槍 → 溫迪戈，其他 → 吸血鬼）；退役的預設角色留成基礎體格保住編號；地圖武器點留著不放東西；近戰競技拿掉槍、沒武器給拳頭；舊 V 鍵位元照收不理；E、C 格的角色技能擊殺代號 33、34；鐵拳、處刑人、剝皮刀三個稱號暫時拿不到；兩個正式角色都沒有槍，彈藥相關的東西暫時沒用。清單在 `CHANGELOG.md` 和 README 第 12 節。

## V0.6 需求（使用者原話）

> PIXEL ARENA：新增正式角色「溫迪戈」，重裝定位。做完後commit 並 push 部署
>
> 外觀
> - 披著厚重舊鎧甲的巨人戰士，頭盔上有一對鹿角，一手持長戟、一手持大盾。體型比一般角色大一圈，灰黑色為主，俯視像素風。
>
> 數值
> - 生命 150，移速 −10%。
>
> 武器
> - 只能用專屬的戟與盾，不能帶槍、不能撿其他武器。
> - 左鍵用長戟攻擊：攻擊距離很長，比長柄武器還遠。
> - 右鍵舉盾：正面大範圍內免疫攻擊，角度比防暴盾更寬（約 180°）。
>
> 被動「不屈」
> - 不會被擊退，暈眩和硬直時間減少。
>
> 被動「溫迪戈的食人巫術」
> - 殺死敵人時食用對方，恢復 50% 生命值，要有進食的動作與特效。
> - 同一條命殺死超過三名敵人後，最大生命值 +50。
>
> 主動「毀滅之戟」（V 鍵）
> - 蓄力 1 秒後朝準星方向擲出長戟，直線飛行並穿透路徑上所有敵人，每人 120 傷害。
> - 長戟落地時爆開一圈衝擊，範圍內敵人受到 60 傷害並暈眩 1 秒，原地留下寒氣 4 秒，裡面的敵人移速 −40%。
> - 長戟 3 秒後自動飛回手上，飛回途中再次傷害路徑上的敵人。冷卻 12 秒。
> - 蓄力時要有明顯的動作和方向提示。
>
> 數值放進設定檔方便調整。完成後更新 README 和 CHANGELOG。

## V0.5 需求（使用者原話）

> PIXEL ARENA：新增正式角色「吸血鬼」。
>
> 外觀
> - 蒼白皮膚、黑色後梳短髮、暗紅內襯的黑色高領披風，俯視像素風。
>
> 數值
> - 生命 100，移速正常。
>
> 被動「血之歡喜」
> - 每造成 10 點傷害獲得 1 層「血宴」，上限 100 層。
> - 層數達到門檻時獲得增益（累加）：
>   - 15 層　硬血術：護甲 +30%
>   - 35 層　飽腹感：最大生命 +15%，移速 +5%，所有攻擊傷害 +2
>   - 60 層　優雅的晚宴：近戰攻擊範圍增加，生命自動恢復加快，攻擊速度 +25%
> - 超過 7 秒沒造成傷害就獲得減益，之後每 7 秒再多一項（累加）：
>   - 7 秒　血渴：移速 −10%，最大生命 −10
>   - 14 秒　迫切的飢餓：每秒 −2 生命，移除護甲
>   - 21 秒　劇烈的渴望：最大生命 −30，移速 −20%，每秒 −5 生命
> - 進入減益後，血宴每秒流失 2 層。再次造成傷害時清除所有減益。
> - 死亡後血宴歸零。
> - 每種增益和減益都要有各自的角色特效，HUD 顯示血宴層數和目前狀態。
>
> 主動「永恆血夜」（V 鍵）
> - 需要 80 層血宴，施放時消耗 80 層。冷卻 20 秒。
> - 持續 5 秒，以自己為中心呈輻射狀不斷向四周散出血河，半徑約 90 px，牆擋得住。
> - 敵人碰到血河每秒失去 40 生命，失去的生命直接轉換成血宴層數（每 10 點 1 層）。
> - 施放期間可以移動，但不能攻擊。
> - 特效要華麗，血紅色為主。
>
> 以上數值放進設定檔方便調整。完成後更新 README 和 CHANGELOG。

## V0.3 需求（使用者原話）

> 規則
> - 技能跟著武器走，手上拿哪把武器就能用哪把的技能，按 Q／F／C 施放。撿來的武器也帶著自己的技能。
> - 武器有幾個技能不固定。這輪只有拳頭、匕首、狙擊步槍有技能，其他武器先不加。
> - 拿掉碎顱猛擊。Loadout 原本的自由技能欄改成「為拳頭選技能」，舊配置自動轉換。
> - 冷卻跟著玩家走，換武器不會重置。
>
> 拳頭
> - 普通攻擊調弱，主要靠技能輸出。
> - 共 5 個技能，在配置裡選 3 個放到 Q／F／C：
>   - 拳環暴揍、痛扁在地、超速：沿用 V0.2
>   - 全員——處刑！：蓄力 5 秒。蓄力期間視野擴大，準心出現一個圓圈標示落點。放開後超級跳躍，落在圓圈處造成大範圍傷害。打擊感要重，特效要大。
>   - 炎龍貫拳：蓄力直拳，帶大量火焰特效。
>
> 匕首
> - 抽筋剝皮：靠近目標蓄力 2 秒，抓住對手做處刑動作，造成 80 傷害。
>
> 狙擊步槍
> - 瞄準眉心：視野擴大，出現瞄準雷射，對手也看得到。開技能時射中必定暴擊。

## V0.3 數值（製作端暫定，使用者還沒確認，都可以改）

- 拳頭普攻：20 → 10。
- 全員——處刑！：要蓄滿 5 秒；最遠 210 px；半徑 64 px；中心傷害 90、邊緣 40；冷卻 20 秒。
- 炎龍貫拳：蓄力 0.3–1.2 秒；傷害 40–80；貫穿；冷卻 9 秒。
- 抽筋剝皮：三刀 15、15、50；冷卻 14 秒。
- 瞄準眉心：最長 5 秒；冷卻 12 秒；暴擊 1.5 倍。
- 冷卻要到新的一局才歸零。
- 其餘見 `CHANGELOG.md`。

## V0.4 數值（製作端暫定，使用者還沒確認）

- 使用者實際玩過 V0.3 後說的原話：「處刑的蓄力可以不改，但要能不蓄力完就放，能取消」。
- 所以蓄滿仍是 5 秒、蓄滿的數值不變。提早放開的打折方式是製作端定的：最短蓄 0.5 秒；0.5 秒 → 蓄滿，最遠 84 → 210 px、半徑 33 → 64 px、圓心 33 → 90、邊緣 15 → 40、冷卻 9.2 → 20 秒；取消冷卻 2 秒；只有蓄滿才破防。都在 `shared/weapons.js` 的 `SKILLS.execute` 和 `execAt()`。
- 改鍵（E ↔ F）是為了照使用者要的 Q／E／C 讓出 E，使用者沒有指定互動要搬到哪個鍵。

## 還沒驗證

- V0.30（打擊感與特效殘留第一批）：製作端用無視窗的 Edge 看過：展示頁的三個角色每一招和其他六個角色大多數招式、三種殘留長短、關掉震動和停頓；單機的自由混戰、喪屍、Boss、偷禮物、《長冬》開頭、手機橫向尺寸的觸控；連線兩個分頁互打（沒有延遲、來回約 170 毫秒），位置跳動的幅度新舊一樣。**沒試過的**：沒有人實際玩過，停頓的手感要使用者試；新的聲音沒有人聽過；真手機；兩個真人；兩部劇本後面的場次。看的時候抓到一個 V0.9.5 就有的小問題（還沒修）：`gilded.js` 的 `update` 在地裂剛出現的那一幀偶爾算出負的影格，那一幀的更新會跳過、主控台印一次錯誤。
- V0.27.1（魔彈射手的滾輪）：自動測試新的 16 項都過。製作端在瀏覽器（單機，凍結時鐘一格一格推進，合併巫女之前的程式）用程式送出的真滾輪事件試過按下前轉、按住轉、混用拖曳、飛到一半時轉、前搖中轉、等下一發時轉、離開後換武器，觸控用手機橫向尺寸試過，沒有錯誤；接到 V0.27 之後又看過一次魔彈射手滾輪轉向射出，和巫女放結界時滾輪照舊換武器。**沒試過的**：沒有人用真的滑鼠或觸控板滾過，一格 5°／15° 順不順手不知道；有延遲的網路。
- V0.27（巫女）：自動測試新的 29 項、前端煙霧測試新的 20 項都過。製作端用無視窗的 Edge 看過，沒有錯誤：單機（大廳的卡片與說明、兩組外觀、切換、六招、神明回應、看穿陷阱與偽裝、被絲線束縛、倒下）、觸控（電腦上用手機橫向尺寸：拖曳結界、取消詠唱）、連線（兩個瀏覽器：對手出不了結界、被絲線束縛的畫面）。**沒試過的**：沒有人實際玩過、平衡沒驗證；二十幾種音效沒有人聽過；真手機（只模擬過處理器慢 6 倍）；有延遲的網路——被結界擋住的位置是伺服器算的，延遲高時自己的畫面可能先走出去一點再被拉回來；在瀏覽器裡用喪屍、Boss、偷禮物模式玩（只有自動測試）。
- V0.22（偷禮物第一批）：自動測試新的 32 項、前端煙霧測試新的 23 項都過。製作端用無視窗的 Edge 開單機模式，電腦尺寸和手機橫向尺寸各用程式打完一整場（加速），沒有錯誤；看過十四個角色 × 八個方向的頭飾和背 1／2／3 個的袋子、撿、送、敵人倒下掉禮物、延長、結算。連線版用兩個瀏覽器（一個電腦尺寸、一個手機尺寸）進同一間房，看過分隊和比分同步。**沒試過的**：沒有人實際玩過；多個真人連線一起玩；真手機和低階手機；四種新音效沒有人聽過。
- V0.21（聖誕魔人）：自動測試新的 21 項、前端煙霧測試新的 17 項都過。製作端在瀏覽器開單機模式看過，沒有錯誤：大廳的卡片與說明、八個方向、樺樹枝、每一招、八種禮物、陷阱的吞咬吐、煙囪選單、自己放的和被別人放的驚魂夜、倒下與化成煤灰、手機橫向尺寸的觸控（拆禮物、放禮物、三個技能、點小地圖鑽煙囪）。**沒試過的**：沒有人實際玩過、平衡沒驗證；二十幾種音效沒有人聽過（鈴鐺和笑聲的方向也沒有）；真手機和低階手機（只模擬過處理器慢 6 倍）；連線多人的畫面；在瀏覽器裡用喪屍、Boss 模式玩（只有自動測試）。
- V0.19（環繞世界之蛇）：自動測試新的 15 項、前端煙霧測試新的 14 項都過。製作端在瀏覽器看過，沒有錯誤：單機（大廳的角色卡與說明、八個方向與走路、盤蛇影子、踹與撞牆、範圍圈、巨尾四個方向的整套動畫（加長重畫之後只重看了從右邊和從下面破土的兩個方向；觸控和連線沒有重看）、打到人、裂痕、鱗片條剝落與補上、倒下）、觸控（電腦上用手機橫向尺寸：拖曳、取消、點一下）、連線（另一位是程式操作的真連線玩家：對手的巨尾砸在自己身上）。**沒試過的**：沒有人實際玩過；真手機和低階手機、兩個真人、有延遲的網路；7 種音效沒有人聽過；在瀏覽器裡用喪屍、Boss 模式玩；連線時自己揮尾打別人只有自動測試。
- V0.17（皮行者、所有人的腳步聲）：自動測試新的 13 項、前端煙霧測試新的 19 項都過。製作端在瀏覽器看過，沒有錯誤：單機（八個方向、骨爪三段、剝皮、穿上、學舌、露餡、四足奔行、撕皮、恐懼、倒下）、觸控（電腦上用手機橫向尺寸：X、拖曳學舌、四足奔行、撕皮）、連線（另外兩位是程式操作的真連線玩家；從對手的畫面看是兩個一樣的人，一出手就現形）。**沒試過的**：沒有人實際玩過、平衡沒驗證；**聲音沒有人用耳朵聽過**（腳步聲只離線量過大小，會不會太吵要使用者聽）；真手機、兩個真人、有延遲的網路；在瀏覽器裡用喪屍、Boss 模式玩（只有自動測試）；從隊友的畫面看偽裝。
- V0.16（魔彈射手）：自動測試新的 35 項、前端煙霧測試新的 15 項都過。製作端在瀏覽器看過，沒有錯誤：
  - 單機：大廳的角色卡、瞄準飛過地圖、畫法陣、打中、鎖著時的提示、三個技能、契約的每一種結果（解鎖、第七發反噬、愛人離開）、HUD 的子彈和鎖鏈、愛人的畫面邊緣 0 ~ 6 級、倒下的動畫、屍體燒成灰、電腦操作的魔彈射手實戰約一分鐘；觸控（電腦上用手機橫向尺寸）。狀態多半用測試指令 `pact`、`hexload` 設。
  - 連線：另一位是程式操作的真連線玩家——我當愛人時火焰跟著他的發數變旺、法陣和前搖看得到、第七發射死他自己；我用滑鼠飛過整張地圖打中他。連線時親手殺死愛人那一刻只有自動測試。
  - **沒試過的**：沒有人實際玩過、平衡沒驗證；真手機和低階手機（只模擬過慢 10 倍）；兩個以上的真人；有延遲的網路；15 種音效沒有人聽過。
- V0.14、V0.15（《長冬》五天版）：製作端在瀏覽器一場一場看過；一個人時每一種收尾組合都走到最後，兩個人時兩邊各看過（另一位是程式操作的真連線玩家），手機橫向尺寸看過幾場，沒有錯誤。收尾重畫之後，單機版的四種組合又各走過一遍（用假的時鐘加快跑，看的是抽出來的畫面；兩個人和手機尺寸沒有重看）。聲音沒有人聽過；真手機、兩個真人、有延遲的網路沒試過；**使用者還沒回報玩過五天版**。
- V0.13（劇本《長冬》，整部）：自動測試新的 35 ＋ 21 ＋ 19 項、前端煙霧測試新的 33 項都過。製作端在瀏覽器分段從第一天看到最後，console 沒有遊戲的錯誤：一個人、兩個人（兩邊各看過一遍，另一位是程式操作的真連線玩家；兩個人的「結尾過場」設成不一樣的也看過）、觸控（電腦上用手機橫向尺寸，一個人），斷線、等人、改成一個人先開始也看過；另外用程式自動按鍵，一個人從第一天早晨一口氣走到最後一遍（9 分鐘，中間沒有卡住）。選「溫和」多的那一句在電腦和手機尺寸（667×375、568×320、375×812、320×568）都看過。部署之後在線上只看過大廳和第一天早晨的開頭。**沒試過的**：真手機（包括 iPhone 的 Safari）、用觸控當後進去的那一位、兩個真人一起玩、有延遲的網路、聲音（31 個新音效和環境音都沒有人聽過，只離線算過新的不比原本最大聲的大）、沒有標楷體的裝置上紙條的樣子。**沒有人實際玩過**，節奏等使用者試玩。
- V0.12（魅魔）：自動測試新的 30 項、前端煙霧測試新的 12 項都過。角色圖、特效、介面是三個 subagent 平行做的，各自在瀏覽器開單機模式看過自己那一塊（電腦對手停住、狀態用測試指令 `lure` 設），console 沒有錯誤；合起來之後製作端再開單機模式（`/?solo`，即時跑、沒有一格一格推）看過一輪：
  - 合起來之後看過的：魅魔和電腦的巫妖、杜拉罕、另外兩隻魅魔並排（第一型態的角色圖、尾巴尖的愛心）；HUD 的階段面板、鎖著的 X 格和第 2 格武器；誘惑打中巫妖（25、頭上的「魅惑」）；魅惑的深淵把三個人拉在一起；用測試指令升到第二階段——上方的大提示（「無止境的渴望・第二階段」「獲得『高貴的品格』」）、光柱、變成第二型態、面板的標籤；按 X 換到第二套（技能列、提示）；傲慢的指引（15、「俯首」的王冠）、暴怒的粉碎（砸向俯首的人、地面龜裂、52 和 44）、嫉妒的奪取（20、墨綠）。
  - 各塊自己看過的（細節在 `CHANGELOG.md` 的 V0.12）：大廳的角色卡、說明、圖鑑（註解在名稱正下方、比說明大、粗體、有底色，量過字級）；手機橫向尺寸的 HUD 和觸控（拖 E 放深淵、點 C 蓄力再取消、點 X、拖 E 放粉碎）；粉紅慾望的香霧和慾望層數；巨口；卑賤之物；自己被另一隻魅魔魅惑時的畫面邊緣；第三階段的提示。
  - **沒看的**：合起來之後的粉紅慾望、巨口、第三階段、被魅惑的人眼睛上的愛心（真的角色圖上的位置）、兩個型態並排的大廳預覽、新的圖示在 HUD 上的樣子（技能列看得到圖示，沒有放大檢查）；真手機、連線多人、聲音（沒聽）；Boss 模式和喪屍模式裡用魅魔。
  - 看的時候發現的小問題（沒修）：升階的大提示還沒消失時按 X，換技能組的那一行提示會疊在它下緣；斜的四個方向角色圖比正的四個方向雜。
  - **沒有人實際玩過**，數值沒有平衡（魅惑是 1.2 ~ 2 秒的硬控、三招都會魅惑；前期要靠技能拿 2 個擊殺才升得到第二階段，可能偏難）。使用者看過角色圖的預覽圖（靜態的放大圖）後確認了細節，還沒在遊戲裡看過。
- V0.11（杜拉罕）：自動測試新的 26 項、前端煙霧測試新的 7 項都過。製作端在瀏覽器開單機模式（`/?solo`，電腦對手停住、位置和狀態用測試指令設、一格一格推進，把遊戲畫布放大存成圖來看），console 沒有錯誤：
  - 大廳：配置頁的角色卡（X：奔馳吧、Q／E、兩個被動）、說明（三個技能的數字、撞不動的目標、兩個被動）、外觀預覽。
  - 遊戲裡：站姿（和溫迪戈、吸血鬼比大小）、頸部的藍火；普攻三段（預備的姿勢、幽藍的刀光、第三下重劈的那一道光）；斬首（左右交替的刀光、每一刀對方閃白、最後一刀前舉劍、劈下去的光和荊棘形的斬痕——第一版斬痕太暗被血蓋住，改亮改大過一次）；上馬（藍火、圓環）、騎著跑（鬃毛尾巴的火、馬蹄印）、撞到人；狂野狩獵（速度線、殘影、三個人被撞開、舉盾的溫迪戈頭上裂開的盾——殘影第一版太密、連成一條黑帶，減少過）；HUD 的 Q／E／X 三格。
  - 觸控（電腦上把操作方式切成觸控）：X 鈕在開火鈕正上方、圖示是馬頭、用程式送一次 pointer 事件會上馬、騎著的時候寫還剩幾秒。
  - 角色圖另外用 Node 把圖集寫成放大的 PNG 看過（`docs/screenshot-v11-dullahan-sheet.png`）：第一版劍像一條鍊子、披風太藍、馬身被騎士蓋住，改過三輪。
  - **沒看的**：下馬時散掉的馬影、撞上第 2 級溫迪戈被擋下的畫面、被撞飛的人彈起來的高度（只有自動測試驗過規則）；自己被破防、自己被撞飛時的提示；連線多人；真手機；Boss 模式和喪屍模式裡用杜拉罕；**八個新音效都沒有聽**（預覽的瀏覽器沒有開聲音）。
  - **沒有人實際玩過**，平衡沒驗證（算出來的觀察在 `CHANGELOG.md` 的 V0.11 最後）。繪圖量是在假瀏覽器裡數的、每幀毫秒數是在製作端的電腦量的，**沒有在會卡的裝置上試過**。量的時候站著不動那一段兩次都各有一幀特別久（68、93 毫秒），原因沒查到。
- V0.10.1（品牌經理追加的被動與第二套技能）：自動測試新的 21 項、前端煙霧測試新的 6 項都過。製作端在瀏覽器開單機模式（`/?solo&test`，電腦對手停住，層數和位置用測試指令設，一格一格推進截圖）看過，console 沒有錯誤：
  - 錘頭的四個樣子（0 ~ 3 階）在三個方向的站姿；第一版第 2、3 階太亮、糊成一團金色，重畫過兩次（金邊移到錘面外面、發光只留在裂縫上）。升階的變形、第 3 階的揮擊（大錘頭、多道弧光、電弧）。
  - HUD：「保存 30「神錘」已滿」、「宣告：需 3 層」、被動觸發後的「生命鎖住 6.8 秒」、第二套的技能列和 X 格。看的時候修掉：誓約那一格一直寫「-10」（HUD 把它的 `cost` 當成吸血鬼的血宴層數在算）。
  - 啟示：預警、敲下去的閃光和震波、放射狀的地裂、三個人頭上的標記和腳邊的鎖鏈。誓約：開始的法陣和光柱、繞著身體的鎖鏈（第一版圈太小、被角色圖蓋住，放大過）。
  - 保存神域的宣告：展開（巨錘砸下、震波）、開著的時候（法陣、金釘的小預警、落下和插在地上的金釘、正中央的巨錘）、快結束的閃爍、引爆。被動觸發：收攏的光、鎖血、HUD。
  - **沒看的**：觸控（三招都是按一下就放、X 鈕是現成的，沒有另外試）、連線多人、被標記／被緩速時「自己」那一邊的提示文字、Boss 模式裡用品牌經理打 Boss。Boss 版加了之後另外在瀏覽器開單機的 Boss 模式（品牌經理）看過：Boss 自己展開神域（預警、神域、金釘、引爆前整片的預警）、第三階段被打到沒血剩 1 點並展開神域、神域結束後補一下才倒下，console 沒有錯誤；Boss 的啟示、誓約、升階後的錘頭只有自動測試驗過，沒有在畫面上看。**沒有人實際玩過**，數值沒有平衡（第 3 階每一下揮擊都帶一道 48 傷害的衝擊波；被動加神域等於多 8 秒打不死）。
  - 繪圖量是在假瀏覽器裡數的、每幀毫秒數是在製作端的電腦量的；**沒有在會卡的裝置上試過**，使用者也還沒回報 V0.9.6 之後還會不會卡。
- V0.10（Boss 模式）：製作端在瀏覽器看過，console 沒有錯誤：大廳選 Boss（電腦和手機橫向尺寸）、倒數、降臨、血條、換階段、兩隻 Boss 的招式（夜翼君臨只看到落地之後）、血繭和救人、復活次數用完改成看隊友、打贏和打輸的結算、不墜王座的大環；連線版一個人進房打（電腦上切成觸控介面）。畫面是用程式一格一格推進截圖看的，狀態多半用測試指令設的。**沒看的**：多人連線的畫面（只有自動測試開過 5 條連線）、真手機。**沒有人實際玩過**；難度只有電腦對電腦的勝率；品牌經理的特效在會卡的裝置上沒試過（製作端的電腦一場打下來最慢一幀約 17 毫秒，加快推進時量到過一次 53 毫秒）。
- V0.9.6（品牌經理的畫面卡住）：**沒有在會卡的裝置上試過，也沒有重現使用者說的卡死**——修掉的是「畫得太多」，製作端的電腦改之前就不卡（激戰時一幀 9.0 毫秒，改完 7.5）。使用者還沒說是哪一種裝置、單機還是連線、卡住之後會不會自己恢復。如果之後還是整個畫面不動，是程式出錯（原因沒找到），要看瀏覽器主控台。改完的畫面製作端在瀏覽器看過（1／3 層的神域光圈、砸地的地裂、審判！的預警和法陣與釘雨、強化 C 的扇形和長條預警、落地的震波和大法陣、揮錘的弧光、背後的釘子、被釘住），console 沒有錯誤；「看起來的差別」6 條（`CHANGELOG.md` 的 V0.9.6）還沒跟使用者確認。
- V0.9.5 合併後（2026-12-22）：製作端在瀏覽器開單機模式（`/?solo&test`，電腦對手停住或用程式操作、一格一格推進截圖）看過，console 沒有錯誤：
  - 大廳：四個新角色（狼之時刻、血宴君王、品牌經理、食腐者之王）的角色卡、說明和外觀預覽。沒開測試開關的 `/?solo` 和主頁只看得到三個正式角色。
  - 遊戲裡四個新角色並排；各自當玩家操作一輪——狼之時刻（拳腳、超速、恐嚇、暗黑強襲、HUD 的熱身完畢）、血宴君王（君主之刃、凝血矛、御膳吸血和溢血護盾、夜翼君臨、HUD）、食腐者之王（法術、枯朽腐敗、即死年的鐘盤和骷髏、莊嚴儀式的祭壇和食腐者）、品牌經理（審判！、HUD）。
  - 兩邊碰在一起的：凋零疊在品牌經理和血宴君王身上（褪色的圖）；升空中的血宴君王——品牌經理的 E 不發動、不進冷卻，釘雨照打（傷害減半）但釘不住；被金釘釘住的人再被血之冊封釘住，金釘就碎了；品牌經理被處決 → 復活成吸血鬼眷屬（HUD 換成吸血鬼的）→ 再死一次變回品牌經理（1 層神域、25 層加護、生命 360）；被血之冊封釘住的狼之時刻，E 指定不到（之後照樣被熱身完畢擋下處決）。
  - **沒看的**：在血繭裡的人（操作血宴君王放繭中謁見那一次沒纏到人）、觸控、連線多人；食腐者之王重做的喪鐘聲音沒聽。**沒有人實際玩過。**
- V0.9.5 的食腐者之王重做（在 `claude/carrion-redraw` 分支上、合併前）：`test/v091-carrion.js` 23 項都過；畫面由那個對話的製作端在單機模式看過（角色圖、普攻、凋零、三個技能、死亡），總指揮看過角色圖、風暴和即死年的截圖。沒有人實際玩過；手機、連線多人、喪鐘的聲音沒試過。
- V0.9.5（品牌經理）：自動測試新的 35 項都過。製作端在瀏覽器開單機模式（`/?solo&test`，電腦對手停住，位置和層數用測試指令設，一格一格推進截圖）看過，console 沒有錯誤：
  - 大廳的角色卡（巨錘、三個技能加強化版、兩個被動）和說明、外觀預覽（一大三小）。
  - 遊戲裡 8 個方向的站姿（俯視的半人馬：四條腿、馬衣的金線、頭冠、巨錘、金色輪廓）、1／2／3 層的神域光圈、背後的釘子（2／5／10 根）、HUD 的兩個被動和強化後的 C 格。
  - 普攻（舉錘、砸下、金色拖尾、打中後的釘子追擊）、沒打中的砸地與地裂（打到遠處的人）。
  - 審判！（落點的預警與法陣、手到落點的電光、釘雨）、釘啊，伸長吧（跟著目標的預警、金釘、躍起、落點的預警）、C（路徑的預警、衝鋒連錘、把人往前推）、強化 C（扇形預警、一排金釘、路徑的預警、衝鋒連錘、躍起、落地的大特效）、技能橫幅。
  - 被釘住（用測試指令釘自己和電腦對手）：身上的金釘、走不動、技能格變灰、提示文字。
  - 看的時候修過：金光太強把人蓋住（調弱兩次）；落地那一下命中停頓時人被畫回半空中。
  - **沒有人實際玩過**：連線多人、手機觸控（只有前端煙霧測試）、平衡都沒驗證。
- V0.9.4：自動測試新的 34 項都過。製作端在瀏覽器開單機模式看過（電腦對手停住、一格一格推進截圖），console 沒有錯誤：
  - 大廳的角色卡和說明（稱號、兩把武器、兩套六個技能的數字、五個被動加飛行的卡片、48 px 的預覽）。
  - 外觀：第一版頭上金色太多、臉看不出來，改過兩次（王冠的晶刺改成全血晶、金圈變細、眼睛縮小、領子改暗）；腳下的紋章原本半透明的金色疊在地上變成土黃，改成只用紅的。
  - 君主之刃（寬弧、金邊、連段、脈搏疊到 5 層）、凝血矛（貫穿兩人）、夜翼君臨（大紅翼原本只有 31 px，放大到 62 px；落地血爆打到三個人）。
  - 御膳（撲、咬、回血）、繭中謁見（血絲、血繭、法陣、最後炸開、目標死亡）、傾杯成河（路徑預警、血河、轉向、眷屬站在裡面不受傷）、苛政（升空、長鞭；鞭子原本只有 1 px，加粗）、環列儀仗（一圈 12 支）、暴政（金色大法陣、4 條鞭）。
  - 不墜王座（金冠、抽血的大環、「重鑄」、999 傷害打不死、HUD 的秒數和冷卻）、溢血護盾（HUD 的數字和條）、血稅（地上的血珠、繞著腳下的點、HUD）、血之冊封（釘住的演出、處決、復活成吸血鬼的眷屬、腳下的鎖鏈；頭上的小冠原本被血條蓋住，往下移）。
  - 觸控（電腦上把操作方式切成觸控、用程式送 pointer 事件）：X 鈕換技能組、飛行鈕、C 鈕開始蓄力、多出來的「取消」鈕取消蓄力；手機尺寸的 HUD（護盾那一行原本會換行，標籤改短）。
  - 看的時候發現並修掉：撲出去的途中血稅疊滿會把正要咬的人釘住、御膳落空（改成撲擊途中不冊封，補了一項測試）；沒有盾的角色在觸控上沒辦法取消蓄力（加了「取消」鈕）。
  - 接在狼之時刻後面之後（2026-12-22）：整套 `npm test` 除了 Windows 上已知的 3 項都過（那一次 `run-tests.js` 另外有 2 項不過——「第 17 人進新房間」「16 人同時移動開火」——是別的對話同時在跑測試、搶到同一個連接埠 3977；用 `TEST_PORT=3987 node test/run-tests.js` 單獨重跑是 54／55）。在瀏覽器開單機模式再看過一次，console 沒有錯誤：大廳同時有狼之時刻和血宴君王的角色卡與說明、遊戲裡兩個 48×48 的角色並排、狼之時刻的恐嚇讓君王的技能格變灰（X 照亮）、血之冊封釘住狼之時刻（「被釘住」改走角色狀態那一欄）後被「熱身完畢」擋下、御膳（動作代號 20）、換技能組、暴政（升空 23）。其餘沒有重看。
  - **沒有人實際玩過**，真手機、連線多人都沒試過；數值完全沒有平衡（暴政一輪每秒約 18 鞭）。
- V0.9.3（狼之時刻的俯視角色圖）：`test/v092-wolf.js` 27 項都過（最後兩項改成檢查俯視）。製作端在瀏覽器開單機模式（`/?solo&test`，電腦對手停住）看過：和吸血鬼、溫迪戈、巫妖並排比大小和畫法；遊戲裡 8 個方向的站姿、血條的位置、菸冒煙；三段連擊（出拳、踢腿露出褲管、把人踢退）；超速的黑影和紫圈；恐嚇（吼的姿勢、聲波、5 個人頭上的標記）；暗黑強襲（電光、黑影連打）；大廳的角色卡和說明裡的四張預覽；熱身完畢的金色法陣和火星（直接送一個 `ry` 事件給前端看特效的位置，不是真的被打到快死）。console 裡唯一的錯誤是製作端自己下的檢查指令打錯，不是遊戲的。**沒看的**：自己被打中時的閃白、被壓制和倒地時的樣子（那兩張小圖沒改）、觸控。使用者看過預覽圖（`docs/screenshot-v092-wolf.png`）和製作端定的 6 條細節（`CHANGELOG.md` 的 V0.9.3 最後）後回「可以」，已確認；2026-12-22 已部署（線上 0.9.3）。**使用者還沒回報在遊戲裡看過這一版**，也沒有人實際玩過。
- V0.9.2（狼之時刻）：自動測試新的 27 項都過。製作端在瀏覽器開單機模式（`/?solo&test`，電腦對手停住，位置和狀態用測試指令設）看過，console 沒有錯誤：
  - 大廳的角色卡（拳腳、三個技能、兩個被動）和說明（踢擊的數字、連衝、恐嚇、暗黑強襲、兩個被動），外觀預覽（一大三小）。
  - 遊戲裡 8 個方向的站姿（狼頭、鬃毛、金鍊、紫背心、棕褲、黑鞋、菸和菸頭的火光）、菸冒煙、血條和名字的位置（第一次看時血條壓在耳朵上，抬高過一次）。
  - 三段連擊（架式、左右拳、踢、紫色的弧、把吸血鬼踢退）、超速（黑影、殘影、撞人、連衝第二次）、恐嚇（法陣、聲波、4 個人頭上的標記、提示文字）、暗黑強襲（紫色電光、閃到身後、黑影連打、最後一腳踢飛、打完變回來）、熱身完畢（金色法陣、HUD 變成「這條命用掉了」）。
  - 倒地／屍體的小圖、頭像、武器圖示、技能和被動的圖示（技能圖示重畫過一次）。
  - **沒有人實際玩過**：連線多人、手機觸控（只有前端煙霧測試）、平衡都沒驗證。48×48 斜上方看的全身圖，使用者看過預覽圖和清單後回「照定」，部署後看了遊戲裡的樣子要求改成俯視（V0.9.3 重畫，見上一條）；這張圖原本沒在遊戲裡和其他正上方看的角色擺在一起看過。

- V0.9.1：自動測試新的 21 項都過。製作端在瀏覽器開單機模式看過（電腦對手停住、一格一格推進截圖），console 沒有錯誤：
  - 大廳的角色卡（稱號、測試用、法術、三個技能、兩個被動）和說明（移動、群攻、三個技能的數字、兩個被動）。
  - 外觀：又高又瘦、層層的黑袍、長髮蓋臉、黑杖和杖頂的青光、紅青雷絲（第一版是一團黑，改窄改長過一次）。在暗的地面上還是很暗。
  - 雷球打中後跳到另外兩人、三人都疊上凋零；侵蝕風暴疊到 3 層；自己被凋零時 HUD 的凋零那一行（第一次看時沒顯示，修了 `game.js` 沒把 `me.wt` 交給 HUD）。
  - 莊嚴儀式：蓄力的法陣、祭壇立起來、召喚食腐者（食腐者原本太暗，調亮、腳下的圈加大後再看過）。
  - 即死年：倒數數字、被打中縮短、結算的黑洞和雷、帶走殘血的人。血肉回收：紅光從屍體流進身體、生命 +60。
  - **沒有人實際玩過**，觸控只有前端煙霧測試，連線多人、手機都沒試過。

- V0.9：製作端在瀏覽器開單機模式看過：大廳的喪屍模式和說明、HUD 的波次（第 N 波、剩幾隻、撐了多久、第一波倒數）、喪屍的外觀（放大看過普通喪屍和特殊感染者的四個方向，修了眼睛畫不出來、手太短）、電腦隊友打喪屍、被咬、全員倒下的結算畫面、15 秒後下一回合重新倒數，console 沒有錯誤；看的時候發現喪屍會播連殺，已改掉。**沒有人實際玩過**，連線多人一起打、手機、難度曲線都沒驗證。
- V0.8.1：整套 `npm test` 除了 Windows 上已知的 3 項都過。製作端在瀏覽器開單機模式看過以下這些（電腦對手停住、一格一格推進截圖），console 沒有錯誤：
  - 大廳的吸血鬼角色卡和說明。
  - 血液擴散：血團、炸開、血霧、扣血、流血、減速。
  - 杯中滿溢：爆開特效、金色杯緣、硬血甲冑的血晶；HUD 的血甲條、增益格、R 格、技能列。
  - 開幕：布幕、閃過去、壓制、三刀、最後一擊、擊飛。硬血長矛：圖、刺、打中回血。
  - 死掉之後歸零、3 號格上鎖和提示；溫迪戈舉盾的半圈。
  - 觸控的 R 鈕只有前端煙霧測試驗過（預覽分頁中途被關掉，沒在瀏覽器裡看）。**沒有人實際玩過**，平衡沒驗證。
- V0.8：製作端在瀏覽器開單機模式看過以下這些，console 沒有錯誤：
  - 大廳：配置的角色卡（兩套技能、V 空間巫術、被動）、角色說明、範例配置「亡者之書」。
  - 外觀：骷髏頭與王冠、長袍、漂浮、身邊的卷軸、腳下的小法陣、陰影分身；屍體和倒地的圖、六個技能和被動的圖示、巨手的圖。
  - 卷軸的咒言（本體青綠、陰影深紫）、目標身上的咒印（1／2／3 層）、被窸窣罩住和混亂的人頭上的標記。
  - 第一套：燎原烈火（蔓延的前緣、燃燒的地面、陰影的那一份、燒完熄掉）、古老的窸窣（黑影擴散）、安息之臂（大法陣、小法陣、巨手捶下來、陰影的紫色巨手）。
  - 第二套：扭曲之火（旋臂、把人吸到中心、溫迪戈吸不動）、響徹雲霄的恐懼（整個範圍的大法陣）、融合之線（三個人之間的靈線）。
  - 空間巫術：兩個法陣、陰影半秒後跟上、V 格的冷卻。
  - 自己被窸窣罩住：畫面只剩身邊一圈。自己混亂：技能格變灰。
  - HUD：Q／E／C、V、X 五格和陰影面板。觸控（電腦上把操作方式切成觸控、用程式送手指事件）：V 鈕拖曳瞬移、X 鈕換技能組、C 鈕按住不放、放開才施放。
  - 看的時候電腦對手是停住的，位置、咒印、變暗、混亂有些是用對戰程式直接設的；瀏覽器的分頁在背景會被降速，所以畫面是用程式一格一格推進、截圖下來看的，不是即時玩。**沒有人實際玩過**，真手機和兩台裝置對打沒試過，平衡沒驗證。
  - 在瀏覽器看的方法：預覽分頁在背景會被降速（1 FPS），所以把 `requestAnimationFrame` 換成空的、`performance.now` 換成假的時鐘，用 `PA.SOLO.tick(16.7)` 加 `PA.Game.test.frame(時間)` 一格一格推（中間要 `await` 幾次讓單機伺服器的訊息送到），再把遊戲畫布複製出來看。
- V0.7.2：製作端在瀏覽器開單機模式看過以下這些，console 沒有錯誤：
  - 大廳：配置的角色卡（E、C、舉盾 220°、無止境的飢餓四級和五個外觀預覽）、圖鑑。
  - 第 0／2／4 級的外觀和光圈並排；升到第 2／3／4 級的升級特效和兩行提示。
  - 超速進擊：盾面發光、氣流、C 格剩下的秒數；盾擊打中、撞開、往前衝。
  - 第 4 級的食人巫術：抓住、三口（26、26、28）、每口回 20、冷卻 15 秒；HUD 寫「已滿級」。
  - 手機尺寸（橫向、用滑鼠點）：飢餓面板、E 鈕的「-5」、點 C 鈕、第 4 級升級提示換行。
  - 看的時候順手修了：升級提示被同時到的擊殺訊息蓋掉、太長超出畫面（`HUD.toastNext`、提示的 `tier` 樣式兩行）；超速進擊作用中 C 格顯示「持續 + 冷卻」的 20（HUD 和觸控鈕改成剩下的秒數）；大廳第 4 級預覽的鹿角尖被切（框 60 → 64）。
  - 電腦對手是停住的，等級、位置、擊殺都是用測試指令直接設的，不是打出來的。
  - 沒有人實際玩過，真手機和兩台裝置對打沒試過，平衡沒驗證（220° 的盾加上放不下來的超速進擊，正面幾乎打不到；一條命吃滿 14 人很難）。
- V0.7.1：製作端在瀏覽器開單機模式看過以下這些，console 沒有錯誤：
  - 大廳：摘要、配置的角色卡、圖鑑（每把武器下面列出跟著它的技能，C 另外列）。
  - HUD：按 1／2 換技能列和武器欄；夜宴顯示 ∞，這時順手修了多出來的「/」。
  - 血流和高腳杯。
  - 飢餓狂暴：射速、血宴加倍、結束後強制血渴。
  - 體液循環：消耗與回復、清除血渴、層數不夠時的提示。
  - 猩紅之爪：猩紅的爪、流血。
  - 拿夜宴放 C 永恆血夜。
  - 觸控的換武器鈕和技能鈕（假手機尺寸、用滑鼠點）。
  - 看的時候電腦對手是停住的，狀態都是直接改對戰程式裡的數字，不是打出來的。
  - 沒有人實際玩過，真手機和兩台裝置對打沒試過，平衡沒驗證。吸血鬼多了一把不耗彈藥的槍，對只有近戰的溫迪戈會不會太強，要使用者玩過再說。

- V0.7：製作端在瀏覽器開單機模式看過大廳（四種模式、配置只有角色／投擲物／裝備、角色卡）、圖鑑（角色卡改寬、武器資料標出誰在用、武器技能 7）、吸血鬼和溫迪戈的 HUD（Q 永恆血夜還差 80 層、Q 毀滅之戟蓄力提示、E／C 空格、武器欄只有一把）、地上只有彈藥／急救包／投擲物、電腦對手吸血鬼和溫迪戈輪流，console 沒有錯誤。沒有人實際玩過，觸控和兩台裝置對打沒試過。只剩兩個近戰角色，對戰會不會太單調要使用者玩過再說。
- 平衡觀察（V0.7；V0.8.1 處理了）：利爪每秒約 110 傷害（22 × 5），長戟約 51；單機時站著不動的溫迪戈被電腦吸血鬼 1～2 秒打倒。V0.8.1 使用者要求削弱，改成每下 15（每秒約 75），使用者確認。
- 溫迪戈：製作端在瀏覽器開單機模式看過選單與說明、外觀、戟盾動作、舉盾的弧、蓄力提示、長戟飛行／落地寒氣／飛回、進食、上限加成、HUD（電腦對手固定在原地；進食和加成是直接叫對戰程式結算的）；沒有人實際對戰過，觸控和兩台裝置對打沒試過，平衡沒驗證。前端煙霧測試只涵蓋大廳的圖鑑說明。
- 在瀏覽器看單機模式時，這個資料夾可能有別的對話的預覽伺服器佔著 3000：`.claude/launch.json` 另外有一組 `pixel-arena-3100`（連接埠 3100、不開資料庫檔）。
- 吸血鬼：製作端在瀏覽器開單機模式看過選單、外觀、血宴 HUD、六種增益減益特效、永恆血夜（層數是直接改對戰程式裡的數字，不是打出來的）；沒有人實際對戰過，觸控和兩台裝置對打沒試過，平衡沒驗證。前端煙霧測試沒有涵蓋吸血鬼。
- 單機模式要在瀏覽器看特定狀態：開打之後在頁面的 console 用 `PA.SOLO.server.room` 拿到房間，設 `room.testHooks = true` 就能用 `room.debug(玩家, { cmd: … })` 的測試指令（`tp`、`hunger`、`cd0`…）；把 `PA.SOLO.server.brains` 每個的 `tick` 換成只送 0 就能讓電腦對手停住（V0.7.2 這樣看過）。舊的做法是用 `PA_SOLO_SIM.LocalServer`（包一層 `step` 拿到房間）直接改。伺服器程式改了要重啟預覽伺服器，單機的對戰程式才會更新（啟動時打包一次）。
- 利刃：製作端在瀏覽器開單機模式看過選單、瞄準圈、坍縮、黑霧的畫面；使用者還沒玩過。`PA_TEST_CHARS` 三種設定用 Node 真連線手動驗過一次（沒寫進 `npm test`），沒有開兩個瀏覽器對打過。
- V0.3 使用者玩過（至少試了處刑）。V0.4 還沒人實際玩過：角色選擇畫面、HUD 新格子、觸控新按鈕。真手機觸控、兩台裝置對打一直沒驗過。
- 特效、打擊感、平衡都等使用者玩過再調。

## 還沒決定

- 技能模組庫：以 V0.2.1 為基礎的獨立模組，共 8 個技能（影步、鎖鏈鉤、絆索陷阱、沙漏結界、石膚護盾、裂地震、迴旋刃、急救包紮）。在 Downloads 的 `pixel-arena-skills-v1.zip`，沒有併進遊戲，也不在 repo。使用者沒說要不要併，先別動。
- 其他武器的技能：使用者說這輪先不加。

## 跟使用者合作的習慣

- 用繁體中文。
- 使用者把工作階段叫「對話」。
- 美術：使用者說過「美術風格你自由發揮」。
- 不要用文檔（Docs）交付，內容直接寫在對話裡。
