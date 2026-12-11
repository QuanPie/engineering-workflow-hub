# Design System: 工程進度與工作流管理平台
**Project ID:** `77478897664656699`（Stitch Project 建議名稱：`工程進度與工作流管理平台`）

> 依 Stitch `design-md` / `enhance-prompt` / `taste-design` 方法產生的語意化設計系統（source of truth）。  
> 對齊規格：`docs/03-specifications/engineering-workflow-spec-v0.4.md`、`docs/03-specifications/stitch-uiux-prompts-v0.1.md`。  
> 標記：【規格】=規格硬約束；【建議】=設計建議（需實機驗證）。

## 1. Visual Theme & Atmosphere

**氛圍（Vibe）**：務實、可靠、像「工地現場的工作儀表板」，不是消費型行銷 App。整體冷靜克制、資訊密度中高、可快速掃描；留白有目的（分組與呼吸），不做裝飾性漸層、插畫或花俏動效。

- **密度（Density 6/10，日常工具偏密）**：列表/表格優先，一屏可看見關鍵欄位（案號、區域、狀態、預計日、責任人）。卡片內資訊分層清楚，不堆砌。
- **版面氣質（Variance 4/10，偏穩健）**：以清楚的欄列/柵格為主；桌機三欄/兩欄工作台，手機單欄直向流。避免花哨不對稱，但允許「待處理/警示」區塊用視覺權重突顯。
- **動態（Motion 2/10，克制）**：僅必要回饋（按鈕按下、抽屜滑入、載入 skeleton）。不做炫技動畫；現場弱網與低階裝置優先。

**適用情境**：工程師在工地單手、強光下回報；PM 在桌機上批次處理、驗證、點交。【規格】手機 390×844、桌機 1440×900。

## 2. Color Palette & Roles

> 色彩語意優先；色碼為設計 token。所有文字/圖示對比需達 WCAG AA（正文 4.5:1）。【規格】狀態不可只靠顏色，必須「色塊＋圖示＋文字」。

### 基底（Neutrals）
- **Canvas Mist（畫布霧灰）** `#F5F7FA` — 頁面底色（桌機/手機共用），降低刺眼白。
- **Surface Pure（純淨面板）** `#FFFFFF` — 卡片/表格/抽屜表面。
- **Ink Primary（主文字墨色）** `#1F2937` — 主要文字（非純黑）。
- **Ink Secondary（次文字）** `#4B5563` — 次要說明、欄位標籤。
- **Ink Muted（輔助文字）** `#6B7280` — 時間戳、提示。
- **Line Soft（柔邊線）** `#D7DEE7` — 分隔線/邊框（低對比結構線）。
- **Line Strong（強邊線）** `#94A3B8` — 輸入框/聚焦前邊界。

### 品牌/主動作（1 個主色）
- **Field Blue（工程深藍）** `#1E4F8A` — 主按鈕、連結、選取態、導覽強調（品牌主色）。
- **Field Blue Hover** `#184270` — 主按鈕 hover/active。
- **Field Blue Tint** `#E8F1FA` — 主色淡底（選取列、info 背景）。

### 語意色（功能）
- **Danger Red（警示紅）** `#C62828` — 緊急、逾期、錯誤。【規格】
- **Danger Tint** `#FDEBEC` — 錯誤/逾期淡底。
- **Blocker Orange（卡關橘）** `#D84315` — 卡關中、風險提示。【規格】
- **Blocker Tint** `#FFF1EC` — 卡關淡底。
- **Warn Amber（提示琥珀）** `#B26A00` — 注意/待確認提示條。
- **Warn Tint** `#FFF8E6` — 提示條底色（不擋操作）。【規格】

### Case 狀態色（色塊＋圖示＋文字並用）【規格】
- **待確認 Pending Triage** `#6B5B95`（底 `#F2EFF7`）— 圖示：hourglass/待確認
- **新建立 New** `#1E6FD9`（底 `#EAF3FD`）— 圖示：circle-plus
- **處理中 Processing** `#B26A00`（底 `#FFF6E5`）— 圖示：wrench/progress
- **待內部驗證 Submitted** `#00798C`（底 `#EAF7F9`）— 圖示：clipboard-check
- **內部結案 Internally Closed** `#3A8F5C`（底 `#EDF7F1`）— 圖示：check
- **外部結案 Externally Closed** `#1B5E3A`（底 `#EAF4EE`）— 圖示：verified/lock
- **已合併 Merged** `#6B7280`（底 `#F3F4F6`）— 圖示：merge

## 3. Typography Rules

- **字體（全域）**：`"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif`。【規格】介面一律繁體中文（台灣用語）。
- **數字/案號/日期/件數**：`"JetBrains Mono", "SF Mono", ui-monospace, monospace`（等寬數字，對齊易掃描）。【規格】
- **字級（手機）**：正文 16px（基準）、最小 14px；標題 20–24px；欄位標籤 14px。【規格】
- **字級（桌機）**：正文 14px（基準）、表格 13–14px；頁面標題 20–24px；區塊標題 16px。【規格】
- **行高**：正文 1.6；標題 1.3；表格 1.45。
- **字重**：標題 600–700；正文 400；重點數字 600。避免過細字重（現場強光）。
- **文案規則**：動作用動詞（「送出」「提交驗證」「登記卡關」）；狀態用名詞片語；錯誤說明具體（「還缺：位置」）。不使用 emoji，不使用行銷語。

## 4. Component Stylings

* **Buttons（按鈕）**：
  - 主按鈕：Field Blue 填色、白字、圓角 8px、高度 48px（手機觸控 >=48px【規格】）、字重 600；hover 變深；disabled 40% 不透明但仍可見且旁邊附原因文字。
  - 次按鈕：白底 + Field Blue 邊框/文字。
  - 危險/警示操作：Danger Red 文字或外框（刪除不出現；僅「作廢/退回」等慎重動作）。【規格：不真刪除】
* **Cards/Containers（卡片/容器）**：白底、1px Line Soft 邊框、圓角 10px、陰影極輕（`0 1px 2px rgba(31,41,55,0.06)`）；區塊標題列與內容分隔清楚。
* **Inputs/Forms（表單）**：標籤在上、輸入框白底 1px Line Strong 邊框、圓角 8px、高 44–48px；focus 顯示 Field Blue 2px 外框；錯誤訊息紅字在欄位下方；必填缺漏在動作按鈕旁列出（不只灰掉按鈕）。【規格】
* **Status Chip（狀態標籤）**：圓角 pill、淡底+深色字+左側小圖示+文字；7 種狀態固定色（見上）。不可只靠顏色。【規格】
* **Alert / Inline Hint（提示條）**：Warn Tint 底、左側琥珀條、圖示+文字；用於重複偵測、照片時間異常；**不阻擋操作**（非 modal）。【規格】
* **Blocker Banner（卡關標記）**：Blocker Tint 底、橘色左側條、「卡關中」標籤，可展開原因/預計可開始日/結束卡關。【規格】
* **Badges/Flags**：緊急=紅色旗幟圖示+「緊急」文字；優先級=急/一般/低（文字+色）；可見範圍=「內部」灰鎖頭 /「共享」藍分享圖示。【規格】
* **Experimental Badge（實驗室膠囊標籤）**：頁面主標題旁的 pill 標籤，標示此頁屬實驗性質、非正式功能。樣式：`rounded-full`、`px-2.5 py-0.5`、`text-xs font-semibold`、Warn Tint 淡底（token `bg-warning-bg`）+ Warn Amber 文字（token `text-warning`），內含 `science` 圖示（14px）+「實驗室」文字（圖示＋文字，與 Status Chip 同一規則，不可只靠顏色區分）。使用位置：系統管理員「實驗室」區頁面（路由 `/admin/experimental/*`、僅 admin 可見），置於頁面主標題右側；新增實驗室頁面時沿用此標籤。【建議】
* **Photo Slots（照片格）**：依階段分組（改善前/施作中/改善後/其他）；縮圖 72–96px、可標「代表照片」星號；缺照顯示虛線框+「＋」。無 EXIF 顯示「無拍攝時間」。 【規格】
* **Timeline（時間軸）**：左側垂直線+節點，顯示時間（等寬）、事件類型、操作者；狀態變更/卡關/退回/照片上傳。
* **Drawer/Modal**：手機用底部抽屜或右側抽屜（M5 卡關已用 drawer）；桌機用 modal（退回/內部結案確認）。抽屜保留上下文，不全屏跳轉（除非流程頁）。
* **Tables（桌機）**：表頭灰底、列 hover 淡藍、凍結關鍵欄（案號/狀態）視需要；逾期日期紅字+「逾期 N 天」。

## 5. Layout Principles

- **手機（390×844，單手）**：【規格】底部固定主動作按鈕；主要操作區在下半部可達；內容單欄；列表卡片化。安全區留白。
- **桌機（1440×900）**：【規格】左側導覽 + 上方專案切換/搜尋/通知；主區塊 12 欄柵格，內容最大寬 1280–1440。
- **間距節奏**：4px 基準；區塊間 16–24px；卡片內 16px；表單欄距 12–16px。
- **層級**：一屏一個主任務；次要資訊折疊（如「事後再補」）；關鍵警示置頂（待處理/緊急/退回原因）。
- **可讀性**：同一狀態對乙方/甲方顯示不同名稱時，介面需明確標示視角（內部/共享檢視）。【規格】

## 6. Design System Notes for Stitch Generation

- 生成新畫面時，必須沿用本檔的色彩角色、狀態標籤樣式、字體（Noto Sans TC + 等寬數字）、手機底部主動作、桌機左導覽結構。
- 文案語言：繁體中文（台灣）。專有名詞：Case/案件、點交、Triage/待確認、Submitted/待內部驗證。
- 裝置框架：手機 390×844；桌機 1440×900。
- 每個畫面需包含：空狀態、錯誤/缺漏提示狀態（至少一個）、依規格的必填/權限限制。
- 不要發明規格不存在的資料欄位；不顯示 LINE/Triage 為已啟用功能（標示「後續/未啟用」）。
