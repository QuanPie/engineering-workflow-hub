# 安裝（2 分鐘）

1. 複製 `docs/acceptance/` 到專案的 `docs/` 底下。
2. 複製 `scripts/accept-static.mjs` 到專案的 `scripts/`，並在 `package.json` 的 `scripts` 加：
   `"accept:static": "node scripts/accept-static.mjs"`
3. 把 `AGENTS-patch.md` 貼到 `AGENTS.md` 最後。
4. 打開 `docs/acceptance/decisions.md` 回覆待決事項（可回「全部照建議」）。
5. 之後照 `ACCEPTANCE.md` 第 6 節做第一輪。

`accept:static` 是正規表示式掃描，會有誤報漏報，輸出是「請 AI 解釋」的清單，不是判決。
