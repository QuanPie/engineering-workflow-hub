# `ux-interaction-guardrails` 架構目錄與修改導覽地圖 (Maintainer & Upgrade Map)

本文件僅供**人類維護者**或**執行技能進版（Skill Update）的 Agent** 查閱；一般執行專案 UX 掃描與重構時**不需載入本檔**（零額外 Token 消耗）。

## 1. 全域目錄樹（共 33 個檔案，所有腳本模組皆 `<= 375` 行）

```text
ux-interaction-guardrails/
├── SKILL.md                                   # [核心入口] Agent 觸發條件、R1-R6 光學對比不變量、雙重簽章收斂流程與診斷契約
├── ARCHITECTURE.md                            # [維護導覽] 本目錄樹、「想改什麼找哪檔」速查表與進版清單
├── scripts/                                   # [唯讀靜態掃描、光學對比引擎、雙鎖簽到表與瀏覽器實測 - 純 Node.js ESM，零依賴]
│   ├── package.json                           # 宣告 {"type": "module"} 啟用原生 ES Modules
│   ├── rules-catalog.json                     # [規則設定表] 版號、光學門檻、R1-R6 定義、標籤集合、豁免正則、焦點對應與 fixHint
│   ├── ux-scan.js                             # [CLI 主入口] 自動定根、唯讀 --compact、--mark-audited、--mark-judge-pass、--verify-convergence
│   ├── ux-browser-check.js                    # [瀏覽器實測入口] 視窗即時縮放、兄弟重疊、getComputedStyle 真實按鈕對比、卡頓與拼圖截圖
│   └── lib/                                   # [單一職責引擎子模組]
│       ├── catalog.js                         # 載入 rules-catalog.json 並預編譯 Set 與 RegExp
│       ├── color-contrast.js                  # [通用光學對比引擎] Tailwind/#hex/rgb/.css 變數混色、真實父層堆疊追蹤與 WCAG 相對亮度比
│       ├── audit-ledger.js                    # [雙鎖檢查簽到表] SHA-1 指紋、--allow-exception 例外簽核、>=2 檔強制 --mark-judge-pass 收斂門檻
│       ├── fs-and-baseline.js                 # findRepoRoot 向上定根（支援 monorepo 子目錄）、檔案/Git 走訪與 ux-guidelines.md 同步
│       ├── env-probe.js                       # package.json 技術棧探測、scopedIgnores、ESLint 行數上限與唯讀優先 configFingerprint
│       ├── jsx-parser.js                      # 45 行多行標籤解析、單檔優先極性推論、檔案內 const 樣式變數展開與 // ux-ignore 註解解析
│       ├── file-scanner.js                    # 標籤級靜態規則執行器（光學防偽裝、35 行雙向編輯豁免、圖片 lazy/async、微徽章降噪）
│       ├── line-and-surface-probes.js         # 行級/檔案級規則（Modal 多主按鈕、useQuery 缺錯誤處理、輪詢風暴）與語意頁面分類
│       ├── entity-cluster.js                  # 1-Hop 跨檔實體卡片/緊湊列解剖評分與跨密度叢集（same-density vs cross-density）
│       ├── shard-formatter.js                 # 全覆蓋平行分片（含零正則語意頁面）與完整行號摺疊（不截斷後段行號，穩壓 <12KB）
│       └── cdp-session.js                     # Playwright -> Puppeteer -> 零依賴原生 Chrome CDP (RFC-6455 WebSocket) 統一驅動
└── references/                                # [按需載入的 UX 領域規範模組；專案已有 docs/ux-guidelines.md 後即自動鎖定略過]
    ├── execution-and-sharding.md              # 2+1+Judge 派工、R1-R6 必查表、3 種例外放行與 >=2 檔強制獨立 Judge 收斂迴圈
    ├── project-guideline-generator.md         # 首次全局掃描生成專案專屬 docs/ux-guidelines.md 的五段式模板與雙檔記憶同步
    ├── ia-and-component-reuse.md              # R1-R3/R5：跨密度實體元件收斂、原位操作、popstate 原子還原、流體寬度與輸入框長高
    ├── visual-hierarchy-and-attention.md      # R6：通用光學混色對比（區分可點按鈕 vs 靜態標籤）、Modal 單一主按鈕、危險色與 CJK
    ├── feedback-loading-and-safety.md         # R3/R4：防閃爍載入、客戶端 ETA/退避輪詢、退出雙重防呆、三級確認與兩行資安紅線
    ├── responsive-and-accelerators.md         # 跨裝置觸控目標（>=44px）、雙層功能檢索（Scoped Filter / Cmd+K）與快捷鍵防衝突
    ├── task-flow-walkthrough.md               # 核心任務流端到端點擊步數與阻力走查表
    ├── external-benchmarks.md                 # Vercel、Refactoring UI、Laws of UX、NN/g 與 WCAG 2.2 外部標竿對照
    ├── role-fast-operator.md                  # 角色 M1：高頻快速操作工具（零多餘確認、單鍵直達）
    ├── role-admin-governance.md               # 角色 M2：後台管理與治理（批次安全護欄、稽核軌跡、RBAC 禁用提示）
    ├── role-portal-workspace.md               # 角色 M3：多模組門戶與工作區（漸進揭露、跨頁狀態保持）
    ├── mode-immersive-media.md                # 模式 M4：沉浸式媒體瀏覽與播放（浮動迷你播放器、封面比例鎖定、懸浮控制項）
    ├── mode-personal-utility.md               # 模式 M5：個人輕量工具（<=4 頁禁用側欄與麵包屑）
    ├── stack-react-tailwind-antd.md           # 技術棧適配：React 18/19 + Tailwind v3/v4 + Ant Design v5 慣用寫法
    ├── stack-vue-tailwind-antdv.md            # 技術棧適配：Vue 3 + Pinia/VueRouter + Tailwind + Ant Design Vue 慣用寫法
    └── stack-vanilla-tailwind.md              # 技術棧適配：原生 HTML/JS 或輕量框架 + Tailwind CSS 慣用寫法
```

## 2. 「想改什麼 -> 從哪裡開始改」速查路由表

| 你想修改或新增的內容 | 第一個要打開的檔案 | 補充說明（是否需要動其他檔案） |
| :--- | :--- | :--- |
| **調整「可點按鈕 vs 靜態標籤」的光學亮度對比門檻（`1.32:1` / `2.20:1`）** | `scripts/rules-catalog.json` (`opticalContrast`) | 混色與 `.css` 變數解析引擎在 `scripts/lib/color-contrast.js` |
| **微調既有規則豁免正則、強制獨立 Judge 的修改檔數門檻（預設 `2`）或 `fixHint`** | `scripts/rules-catalog.json` | **通常只需改這份 JSON**，`catalog.js` 會自動載入生效 |
| **新增一條「JSX 標籤級」靜態檢查規則（如圖片屬性、按鈕樣式）** | `scripts/rules-catalog.json` -> `scripts/lib/file-scanner.js` | 先在 JSON 登記 `ruleToFocusArea` 與 `hints`，再到 `file-scanner.js` 加判斷 |
| **新增一條「行級或整檔級」規則（如 Hook 缺錯誤處理、Modal 多主按鈕、輪詢）** | `scripts/lib/line-and-surface-probes.js` | 同時負責判定檔案是否屬於需語意審查的互動頁面 |
| **調整雙鎖簽到表、`--allow-exception` 例外放行或 `--mark-judge-pass` 收斂條件** | `scripts/lib/audit-ledger.js` | 控制 `.ux/audit-ledger.json` 讀寫與 `--verify-convergence` |
| **調整多行標籤展開、檔案內 `const` class 變數解析或 `// ux-ignore` 註解** | `scripts/lib/jsx-parser.js` | 所有 AST-lite 括號追蹤與單檔暗色極性推論都在此檔 |
| **調整 Monorepo 子目錄向上找根目錄（`findRepoRoot`）或 Git 變更解析** | `scripts/lib/fs-and-baseline.js` | 確保傳入 `apps/web/src` 也能讀到外層設定與規範 |
| **調整跨檔重複卡片／緊湊列的判定門檻或密度分級（`high` vs `medium`）** | `scripts/lib/entity-cluster.js` | 忽略屬性清單在 `rules-catalog.json` 的 `entityAnatomy` |
| **調整 `--compact` 完整行號摺疊格式或平行分片（Shard）分配規則** | `scripts/lib/shard-formatter.js` | 控制完整行號輸出、純語意分片摘要與 `< 12 KB` 體積預算 |
| **新增技術棧套件偵測、`scopedIgnores` 或唯讀／落盤設定同步邏輯** | `scripts/lib/env-probe.js` | 預設唯讀不寫檔；僅 `--probe` / `--sync-profile` 才寫入磁碟 |
| **調整瀏覽器即時縮放、真實渲染按鈕對比度、重疊／卡頓量測或拼圖截圖** | `scripts/ux-browser-check.js` | 原生 Chrome CDP WebSocket 連線在 `scripts/lib/cdp-session.js` |
| **調整 Agent 提問選項、`R1`-`R6` 派工收斂策略或「專案自適應回饋 Loop」** | `SKILL.md` + `references/execution-and-sharding.md` | 兩檔同步更新核心契約與詳細派工規範 |

## 3. 進版維護 3 步檢查清單

1. **單點版號更新**：腳本端只需更新 `scripts/rules-catalog.json` 的 `"skillVersion"`（與規則矩陣變更時的 `"rubricVersion"` / `"schemaVersion"`），所有 JS 腳本會自動讀取；文件端僅需同步 `SKILL.md` 與 `references/project-guideline-generator.md` 的版號。
2. **模組行數護欄**：每個 `scripts/lib/*.js` 模組請維持在 **`<= 395` 行**以內；若單檔超過上限，優先將常數／門檻抽回 `rules-catalog.json` 或拆出獨立職責子模組。
3. **打包前驗證**：確認唯讀掃描不髒 `git status`、90+ 檔初掃 `--compact` `< 12 KB`、Markdown 清單前皆有空行且無長破折號，並確認零特定專案業務名詞外洩。
