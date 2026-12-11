# 工程進度與工作流管理平台｜規格草案 v0.4（精簡版）

> 基礎：文件 2《工程專案管理系統_v0.1_20260927》。原始流程與長期願景（含 AI 路線）保留於第一章與第八章；僅 Development Loop 未重列，沿用文件 2。
> 範圍：Phase 1+2，以現有 Google Sheet 欄位反推正式 Data Model。不做 AppSheet。
> 資料庫實作見 `engineering-workflow-schema-v0.3.md`（PostgreSQL，已實測；v0.3 的 DDL 有變動：新增進度紀錄、關聯表軟移除、預設匯出範本種子）。
> 標記：【修改】調整文件 2　【新增】討論新增　【假設】未經現場驗證　【v0.3】上一版變更　【v0.4】本版變更
> 術語：「我方」＝租戶在專案中的身分，買方可為乙方、甲方或夥伴乙方；本文以乙方視角撰寫，規則中的「乙方」「內部」皆指「我方」。

## v0.4 變更摘要【v0.4】

來源：規格收尾檢查（對照規格與 Schema，找矛盾與遺漏）。

| # | 變更 | 位置 |
|---|---|---|
| 1 | 新增「進度紀錄」`case_updates`（工程師一句話回報）；定義「最後動靜」＝進度紀錄、照片關聯、卡關、狀態變更四者最新時間，卡關檢視以此為準 | 第二章 |
| 2 | Triage 狀態保留、MVP 不啟用：PM 於派工時一併設定分類、責任單位、優先級；`PendingTriage` 待 LINE 模組或甲方登入啟用時使用 | 第一、三、四、七章 |
| 3 | 外部結案即責任轉移：之後的問題開新 Case，不歸責原承攬商、不計評分；求償證據鏈範圍限於內部結案之後、外部結案之前 | 第二、四、九章 |
| 4 | 區域、點交範圍、照片關聯改軟移除（保留移除紀錄並稽核），不真刪除 | 第二章 |
| 5 | 對齊 Schema：`case_reports` 欄位名、`due_date` 重複列、點交通過只記一處、角色代碼對照、專家以專案角色判定、預設匯出範本種子、LINE 來源標籤說明 | 第二、五章 |

## v0.3 變更摘要【v0.3】

| # | 變更 | 位置 |
|---|---|---|
| 1 | Quality Scorecard 整體移至第二階段；MVP 只收集原始資料。補入暫定口徑：延遲天數終點＝第一次 Submitted、卡關全扣但保留原因、重工次數雙計（事件數與涉及件數） | 第二章 |
| 2 | 三段時間檢視移至第二階段（狀態歷程照常記錄） | 第三章、第七章 |
| 3 | LINE Intake 與 LINE 通知合為獨立「LINE 模組」，MVP 不含；MVP 通知僅站內與 Email | 第二章、第六章、第七章 |
| 4 | 第九章新增待討論：退回原因「工程師誤判」、施作中拆除、中途換承攬商、卡關備註必填 | 第九章 |

---

# 一、定位與邊界

**產品**：工程進度與工作流管理平台。第一階段要解決的是「資訊斷鏈與工作無法持續追蹤」。

## 現況【保留】

```mermaid
sequenceDiagram
    autonumber
    participant O as 業主
    participant I as 監造
    participant P as 平行包
    participant PM as 公司 PM
    participant E as 公司現場工程師
    participant C as 承攬商

    O->>PM: 發現缺失<br/>LINE／公文
    I->>PM: 發現缺失<br/>LINE／公文
    P->>PM: 發現缺失<br/>LINE／公文
    E->>PM: 發現缺失<br/>LINE／公文

    PM->>E: 接收缺失並直接派工
    Note over PM,E: 現況：未進行統一登錄、<br/>優先級排序、資源統籌

    E->>C: 接洽承攬商改善
    C->>E: 現場處理缺失

    Note over E,PM: 改善完成後缺乏正式回報流程
    Note over PM,O: 缺乏統一的最終確認與結案機制
```

## 理想資訊流【修改】

結案拆為「內部結案」與「外部結案（點交）」。【v0.4】Triage（待確認）狀態保留，MVP 不啟用：PM 於派工時一併設定分類、責任單位、優先級。

```mermaid
sequenceDiagram
    autonumber
    participant O as 甲方
    participant PM as PM
    participant E as 工程師
    participant C as 承攬商

    O->>PM: 提出缺失（LINE／公文，由我方代為登錄）
    E->>PM: 內部發現（直接建立正式 Case）
    PM->>PM: 設定分類、責任單位、優先級（MVP 於派工時一併完成）
    PM->>E: 派工＋期限＋改善要求
    E->>C: 列印工項單、說明改善要求
    C->>E: 完成後口頭或書面告知
    E->>E: 現場驗收（確認改善前、後照片）
    E->>PM: Submitted
    PM->>PM: 參考專家意見，內部結案
    PM->>O: 區域點交
    O-->>PM: 點交通過（外部結案，責任轉移）
```

## 範疇延伸方向【新增】

目前經驗來自**工程末端收尾**；長期擴展到**開工 → 設備進場 → Hook-up → 試車 → 點交**。

```mermaid
flowchart LR
    S1[開工 / 施工] --> S2[設備進場] --> S3[Hook-up] --> S4[試車] --> S5[缺失改善與點交]
    S5:::now
    classDef now fill:#fde68a,stroke:#b45309,stroke-width:2px;
```

| 前段需求 | 預留設計 |
|---|---|
| 設備成為管理對象 | `assets`、點交 `scope_type = 設備` |
| 系統級驗收、測試數據 | `observations`、點交 `scope_type = 系統` |
| 工序前置關係（文件 1 門禁） | `tasks` + `predecessor_task_id` |

擴展到施工階段時 **Task 的必要性會顯著提高**；以 `cases.lifecycle_stage`（可空）預留。

## 設計約束【新增】

1. **輸入方要立刻得到好處**：每個要求現場輸入的欄位，必須回答「輸入的人得到什麼」。
2. **外部角色不登入也能運作**：由工程師或 PM 代為輸入。
3. **只提示、不阻擋**：重複偵測、照片時間異常皆為標記。
4. 【假設】建立 Case 的必填僅區域、描述、提出方（提出日預設今天），其餘事後補；各階段必填見第三章。工程師回報＝拍照、一句話（存為進度紀錄）、送出。

---

# 二、資料模型

## 核心決定

| 主題 | 決定 |
|---|---|
| Case 粒度 | 最小可獨立結案的缺失項目；空間是維度，不是容器 |
| 空間 | `locations` 階層、內部 ID + 圖面編號；Case 與 Location 多對多，標主要區域；能否各自獨立驗證決定拆或合 |
| 來源 | 三個獨立維度：管道（來源批次）、提出方（甲乙丙等，綁專案）、提出人 |
| 結案 | 兩段式：內部結案（PM 決定）、外部結案（點交通過） |
| 卡關／重工 | 事件，不是狀態 |
| 結案後問題 | 開新 Case 並關聯舊 Case，不做 Reopen。【v0.4】外部結案即責任轉移，之後的問題不歸責原承攬商、不計評分 |
| 使用者 | 承攬商不是使用者；人與帳號拆開；角色綁專案成員資格 |
| 租戶與專案 | 租戶＝買方帳號（乙方、甲方、夥伴乙方皆可）；共享資料庫、`tenant_id` 隔離（RLS）。專案＝資料邊界與授權單位，每個專案有一個「我方」身分，其餘為「對方」；分類、階層層級、狀態名稱可設定 |
| 預留 | `assets`、`observations`、`tasks`、`assignments` 第一版不啟用 |
| 模組化【v0.3】 | LINE Intake 與 LINE 通知為獨立模組，不屬 MVP；核心系統不依賴它（見第六章） |

## ER Model【修改】

```mermaid
erDiagram
    TENANT ||--o{ PROJECT : owns
    PROJECT ||--o{ CASE : contains
    PROJECT ||--o{ LOCATION : has
    PROJECT ||--o{ PROJECT_PARTY : has
    PROJECT ||--o{ PROJECT_MEMBER : has
    PROJECT ||--o{ SOURCE_BATCH : receives
    PROJECT ||--o{ HANDOVER : holds

    ORGANIZATION ||--o{ PROJECT_PARTY : plays
    ORGANIZATION ||--o{ PERSON : employs
    PERSON ||--o| USER : may_have

    CASE }o--o{ LOCATION : at
    CASE }o--|| PROJECT_PARTY : reported_by
    CASE }o--o| SOURCE_BATCH : from
    CASE }o--|| USER : responsible
    CASE }o--o| PROJECT_PARTY : contractor
    CASE ||--o{ CASE_BLOCKER : blocked
    CASE ||--o{ CASE_REVIEW : reviewed
    CASE ||--o{ CASE_DECISION : decided
    CASE }o--o{ CASE : related_to
    CASE }o--o{ EVIDENCE : proved_by
    HANDOVER }o--o{ CASE : covers
    HANDOVER }o--o{ LOCATION : covers
    WORK_ORDER }o--o{ CASE : lists
    CASE ||--o{ CASE_STATUS_HISTORY : history
    CASE ||--o{ CASE_REPORT : reported_in
    CASE ||--o{ CASE_UPDATE : progress
    CASE }o--o| CLASSIFICATION : classified_by
    PROJECT ||--o{ PROJECT_CONTACT : has
    PERSON ||--o{ PROJECT_CONTACT : acts_as
```

## 欄位草案【新增】

共通欄位：`id`、`tenant_id`、`created_at`、`updated_at`、`created_by`。

### 基礎

| 實體 | 主要欄位 |
|---|---|
| `tenants` | `name`、`owner_org_id`、`settings`（含模組開關【v0.3】） |
| `organizations` | `name`、`tax_id` |
| `persons` | `organization_id`、`name`、`title`、`phone`（不一定有帳號） |
| `users` | `person_id`（系統帳號可空）、`login_id`、`auth_subject`、`status`、`is_tenant_admin`、`is_system`（如 LINE Bot） |
| `projects` | `name`、`code`、`status`、`start_date`、`end_date`、`license_start`、`license_end`、`license_status`、`requires_external_acceptance`（是否有第二段外部確認，預設是）、`data_use_consent`（預設否） |
| `project_parties` | `project_id`、`organization_id`、`party_role`（甲／乙／丙／監造／平行包／承攬商）、`default_trade_id`（可空，建立 Case 時帶入工種）、`is_self`（是否為我方）、`hired_by_party_id`（承攬商由哪個乙方聘用；評分只算我方聘用者） |
| `project_members` | `project_id`、`user_id`、`role` |
| `project_contacts` | `project_id`、`person_id`、`party_id`、`title`、 `can_sign_handover`；放無帳號的甲方窗口、夥伴乙方與承攬負責人（`title` 區分「廠商負責人」與「現場廠商負責人」）；`project_parties` 另設 `default_engineer_id` 對應預設負責工程師 |
| `locations` | `project_id`、`parent_id`、`drawing_code`、`name`、`location_type`（空間／範圍／無編號範圍）、`nearest_location_id` |
| `location_aliases`【優先度低，可後做】 | `project_id`、`location_id`、`alias`、`from_party_id`（誰慣用，可空）；同一別稱可對應多個區域（如「二樓走廊」）。用於匯入對應、依甲方用語匯出、LINE 解析 |
| `classifications` | `dimension`（工種／現象／原因）、`name`、`system_code`（評分邏輯識別，如原因的 workmanship）、`requires_note`、`active`、`sort_order`；租戶可設定，附種子清單 |

### cases

| 欄位 | 說明 / 對應舊 Sheet |
|---|---|
| `case_no` | 專案內顯示編號（舊「ID」），預設格式 `YYYYMMDD-{drawing_code}-{3碼流水號}` |
| `case_type` | 缺失（預設）／變更／其他 |
| `trade_id`、`symptom_id`、`cause_id`、`classification_source` | 工種、現象、原因三維度，皆可空；來源標記：人工／帶入／系統建議待確認／已確認。工種由承攬商預設帶入並複製進 Case |
| `priority` | PM 設定的等級（急／一般／低）【假設】；系統另顯示關注指標，不存 |
| `initial_due_date` | 最初預計改善日，首次設定後不變，延遲指標以此為基準；`due_date` 為目前預計日（變更需留 audit） |
| `is_emergency` | 緊急事件旗標（臨時性、需立即修復，如不該漏水處漏水、停電）；被標為緊急時觸發即時通知（MVP：站內與 Email；LINE 模組啟用後加 LINE），標記權限預設僅 PM、租戶可設 |
| `emergency_suggested` | Bot 判斷疑似緊急，待 PM 確認；確認後才成為 `is_emergency`（LINE 模組使用） |
| `description`、`improvement_method`、`remark` | 舊：缺失內容描述、改善方法、備註。三者皆為自由文字，**不被分類取代**：分類是統計用的標籤，文字保留細節與原始語意 |
| `status` | 見第三章 |
| `source_batch_id` | 來源批次（舊「回報來源」的管道部分） |
| `external_ref` | 甲方或其他來源自己的項次編號，供依其格式回填對照 |
| `location_detail` | 區域內的詳細位置說明（區域劃分太大時使用），匯出時接在位置之後 |
| `no_before_photo_reason` | 無改善前照片時略過的理由（如緊急事件、當時無法拍攝），可空 |
| `reporter_party_id`、`reporter_person_id` | 提出方（內部發現也是一方，不留空）、提出人 |
| `occurred_at`、`reported_at` | 發生／發現時間；提出日期（舊「提出日期」） |
| `responsible_engineer_id`、`contractor_party_id`（指向 `project_parties`）、`contractor_contact_id` | 舊：負責工程師、承攬負責人。【假設】單一承攬商，多承攬商以拆 Case 處理；中途換承攬商的歸屬見第九章 |
| `responsible_party_id` | 該缺失由哪一方負責處理，預設我方；屬夥伴乙方範圍者為「轉知追蹤型」，由我方代為記錄對方回報，不開工項單、不列入評分 |
| `asset_tag` | 設備編號，取代寫在備註；`asset_id` 預留 |
| `contractor_reported_at` | 承攬商告知完成，選填【假設】 |
| `submitted_at` | 工程師確認完成（舊「最終改善更新日期」） |
| `internally_closed_at`、`externally_closed_at` | 內部結案、外部結案（舊「結案日期」） |
| `lifecycle_stage` | 預留 |
| `visibility`、`entered_by`、`on_behalf_of` | 內部／共享；實際操作者（user）；實際提出或回報者（person） |

「是否結案」不存，由 `status` 衍生。「空間還剩幾項」由 `case_locations` 統計。

### 關聯與流程

| 實體 | 主要欄位 |
|---|---|
| `case_locations` | `case_id`、`location_id`、`is_primary`、`removed_at`、`removed_by`（軟移除；被移除的區域不能是主要區域，可重新加入）【v0.4】 |
| `case_relations` | `case_id`、`related_case_id`、`relation_type`（`reopened_from`／`change_of`／`recurrence_of`／`duplicate_of`／`triggered_by`） |
| `source_batches` | `project_id`、`channel`（公文／LINE／巡檢／文件；LINE 只是來源標籤，PM 代為登錄 LINE 內容時照用，不依賴 LINE 模組）、`reference`、`received_at`、`from_party_id` |
| `case_reports` | `case_id`、`party_id`、`person_id`、`source_batch_id`、`external_ref`、`reported_at`（每次提出皆記錄，含第一次，供統計提出次數） |
| `case_updates`【v0.4】 | `case_id`、`body`（進度內容，不可空白）、`visibility`、`entered_by`、`on_behalf_of`；工程師「一句話」回報存這裡。「最後動靜」＝進度紀錄、照片關聯、卡關登記與結束、狀態變更四者的最新時間（`case_last_activity` 檢視）；備註與欄位修改不算 |
| `case_blockers` | `case_id`、`reason_category`（含等待前置工序）、`blocked_by_party_id`、`blocked_by_trade_id`（可空）、`started_at`、`expected_resume_date`（預計可開始日，變更留 audit）、`ended_at`、`note` |
| `case_reviews` | `case_id`、`reviewer_id`、`opinion`、`comment`、`visibility`（專家意見，預設內部） |
| `case_decisions` | `case_id`、`decision`、`source`（內部驗證／外部點交）、`rework_reason`（含二次破壞）、`attributed_party_id`、`attribution_status`（assigned／pending；本次重做的責任方，評分依此；二次破壞可先標 pending 待查，查明後補）、`handover_case_id`（外部退回時指向點交紀錄，不另行輸入；點交通過只記在 `handover_cases.result`，外部來源的決定只記退回，不重複記一筆通過）、`reason`、`decided_by`、`on_behalf_of`、`decided_at` |
| `case_status_history` | `case_id`、`from_status`、`to_status`、`changed_by`、`changed_at`；三段時間、重工次數、點交一次通過率的資料來源（MVP 只記錄，檢視為第二階段） |
| `work_orders` | `order_no`、`contractor_party_id`、`printed_by`、`printed_at`、`signed_at`、`signed_evidence_id`（簽收掛整張） |
| `work_order_cases` | `work_order_id`、`case_id`、`due_date_snapshot` |
| `handovers` | `project_id`、`name`（如「2F 第一階段」）、`scope_type`（第一版僅區域）、`status`（預定／已完成）、`planned_date`、`handover_date`、`signed_by_person_id`（預定日變更留 audit） |
| `handover_locations` | `handover_id`、`location_id`、`removed_at`、`removed_by`（軟移除：區域改排其他批次時，原批次紀錄移除）【v0.4】 |
| `handover_cases` | `handover_id`、`case_id`、`in_scope`（本次範圍，PM 可手動調整）、`result`（通過／未通過，點交後才有）、`note` |

### 證據與稽核

| 實體 | 主要欄位 |
|---|---|
| `evidences` | `project_id`、`storage_path`、`file_hash`、`taken_at`（讀 EXIF，缺則空）、`time_source`（exif／line／manual／unknown）、`uploaded_at`、`uploaded_by`、`voided`、`void_reason`（不真刪除） |
| `evidence_links` | `evidence_id`、`target_type`（Case／點交／工項單／Blocker／來源批次）、`target_id`、`phase`（改善前／施作中／改善後／其他）、`is_representative`（匯出時優先取用）、`caption`、`sort_order`、`removed_at`、`removed_by`（軟移除：取消關聯，檔案本身不動；代表照片須先取消代表才能移除）【v0.4】 |
| `audit_logs` | `actor_id`、`entity_type`、`entity_id`、`action`、`old_value`、`new_value`、`reason`、`occurred_at`（只增不改） |

**Audit 必留**：狀態變更、內外部結案決定、點交結果、負責人與承攬商變更、可見範圍變更、預計改善日變更、提出方與 `case_type` 變更、Evidence 作廢、點交範圍調整與 Case 區域變更（軟移除）、照片取消關聯。

**對外匯出的證據規則**：只取階段為改善前、施作中、改善後的照片，「其他」階段一律不輸出；匯出報表時，改善前與改善後各階段預設優先取用 `is_representative = 1` 且依 `sort_order` 排序的前 3 張照片。

---

## 分類、優先級與評分【新增】

### 分類：三個獨立維度

皆可空，原始描述永遠保留；清單由租戶設定，附種子清單【假設】。

| 維度 | 回答 | 填寫時機 | 種子清單 |
|---|---|---|---|
| 工種 `trade_id` | 誰該處理 | 建立時，由承攬商預設帶入並複製，可改 | 水、配電、電通訊、空調、消防、土水、裝修、清潔、設備、其他【待確認：需寫程式的控制類（弱電中的一部分）是否獨立成工種】 |
| 現象 `symptom_id` | 看到什麼 | 建立時一鍵選 | 漏水、功能異常（燈不亮）、破損、收尾整理不良（電線收攏、清潔）、未施作／遺漏、其他 |
| 原因 `cause_id` | 為什麼發生 | 內部結案時補；建立時已知者可預填 | 施工不良、工序配合（先裝後拆再裝）、二次破壞、變更、材料或設備問題、其他 |

- 分類帶來源標記；日後可從備註語意擷取建議，由 PM 確認。
- 系統顯示「未分類 N 件」，不強制。「其他」須附一句描述，PM 定期升級為正式選項。
- 「工序配合」：缺失被開出時本身就要重做者不另開；已改善後因其他工序而拆除者另開新 Case，以 `triggered_by` 關聯。

### 重工、延遲與責任歸屬

```mermaid
flowchart TD
    A[重做發生] --> B{原因}
    B -->|施工不良| C[歸屬：該 Case 承攬商<br/>計入評分]
    B -->|二次破壞| D[歸屬：破壞者<br/>不是缺失所屬承攬商]
    B -->|工序配合<br/>先裝後拆再裝| E[歸屬：我方（承攬商受我方指派）<br/>不計入承攬商]
    B -->|變更| F[歸屬：變更提出方<br/>不計入]
    W[等待前置工序完成] --> X[不是重工<br/>登記為 case_blockers<br/>blocked_by = 前置工種]
```

### 優先級

PM 設定單一欄位；系統只顯示**關注指標**：距預計改善日、距區域預定點交日、提出至今天數、是否卡關中、同區域同時有未結案 Case 的承攬商數（交叉施工提示）。系統建議排序與 PM 決定的差異記錄，供日後 `decision_logs` 使用。預計改善日由工地主任規劃進度而定，點交日由業主訂；設定者由 `audit_logs` 追溯，不另設欄位。

### Quality Scorecard【第二階段】【v0.3】

**口徑待現場資料驗證。MVP 只收集原始資料**（退回紀錄與原因、責任歸屬、卡關紀錄、狀態歷程、最初預計日），不做計算與畫面；原始資料完整，第二階段才補得出歷史。以下口徑為暫定，實作前依現場資料再驗證。

僅供內部發包評選參考，不跨租戶共享。是檢視而非存起來的分數，每個數字可下鑽到 Case；三個指標分開呈現，不合成總分。

| 指標 | 計算 | 公平前提 |
|---|---|---|
| 重工次數 | Rework 事件中原因＝施工不良，且責任歸屬＝該承攬商。【假設】主指標為退回事件數，同時顯示涉及件數與總件數（例：4 次退回，涉及 2 件，共 10 件）；內部退回與點交退回可分開下鑽；責任歸屬「待查」者不計入，另列件數 | 只有管理層（PM）能退回，退回必填原因 |
| 延遲天數 | 【假設】第一次 Submitted 日期 − 最初預計改善日；未完成者以今天為終點；提早完成記 0。被退回後的延誤由重工次數承擔，不重複計算。已登記的卡關一律扣除（同日重疊只扣一次，只扣最初預計日之後的天數）並完整保留原因，顯示「原始延遲、扣除卡關（附原因與備註）、淨延遲」三行 | 同時顯示卡關登記涵蓋度與預計日被延後次數，避免卡關成為萬用免責 |
| 點交一次通過率 | 只計第一次點交；依責任歸屬扣除非該承攬商者（從分母移除，不算通過）。歸屬待查者不進分母，另列件數 | 同上 |

低於最低件數門檻（預設 5 件【假設】）只顯示原始件數，門檻租戶可設；比率旁一律顯示分母；統計區間可選。【v0.4】外部結案後出現的新 Case 不歸責原承攬商，不計入其評分（外部結案即責任轉移）。

**第二階段實作前須先解決**（見第九章）：退回原因缺「工程師誤判」、施作中拆除未記錄、中途換承攬商的歸屬。

---

## 聯合承攬、買方與歸檔【新增】

### 我方視角：一套規格，三種買方

租戶是買方帳號；專案帶「我方」身分（`project_parties.is_self`）。規則一律寫「我方」，買方不同時只改專案層級的設定。

| 買方 | 我方結案 | 對方確認（`requires_external_acceptance`） | 評分對象 |
|---|---|---|---|
| 乙方（本文主視角） | 內部結案（PM 決定） | 是，點交給甲方 | 我方聘用的承攬商 |
| 聯合承攬的夥伴乙方 | 同乙方 | 是，點交給甲方 | 我方聘用的承攬商 |
| 甲方 | 驗收（最終一關） | 否 | 發包的乙方與承攬商【假設，甲方視角尚未討論】 |

### 聯合承攬

甲方發包的大案可能由兩家乙方共同承攬（例如土建與機電水，或因資格限制）。專案是共同的資料邊界，夥伴乙方是專案中的另一個參與方，v1 不登入，由我方代為記錄。缺失屬於夥伴範圍時，`responsible_party_id` 指向夥伴，採「轉知追蹤」：我方記錄與追蹤，不開工項單、不列入評分。夥伴登入與跨租戶共享專案列入後續。

### 授權與歸檔

- 專案帶授權起訖日與狀態；到期後唯讀保留、可匯出，不刪除。
- 承攬商評分跨專案累積，租戶隨時可匯出，不必等到期（評分為第二階段）。
- 歸檔封包以專案為單位，內含依點交批次分的子資料夾：

```text
專案歸檔封包/
├─ 資料（試算表）：缺失、分類、點交、工項單、卡關與延遲紀錄
├─ 報告（Word／PDF）：專案統計摘要、承攬商評分與可下鑽清單
├─ 照片：依 Case 與階段（改善前／施作中／改善後）
├─ 雜湊清單：證明照片未被改動
└─ 設定：分類清單、匯出範本、承攬商清單（可帶到下一個專案）
```

- 資料使用同意（`data_use_consent`）預設否。要用於優化或訓練，只用去識別化後的彙總衍生資料，與租戶原始資料分開保存。此項涉及法律與合約，需專業確認。

## 證據與求償【新增】

二次破壞的證據也可作為租戶求償依據，所以要保證證據鏈完整、可追溯。【v0.4】**範圍限於內部結案之後、外部結案之前**：外部結案即責任轉移，點交之後的問題一律開新 Case，不追究我方，也不納入此證據鏈。

```mermaid
flowchart LR
    A[原施作完成<br/>改善後照片、內部結案] --> B[被破壞<br/>外部結案前發現，現況照片]
    B --> C[判定責任方<br/>rework_reason = 二次破壞<br/>attributed_party_id]
    C --> D[系統列出候選<br/>該區域該期間有活動的承攬商<br/>僅提示，不自動認定]
    D --> E[求償證據包<br/>時間軸、照片、雜湊、稽核紀錄]
    E -.預留.-> F[修復成本<br/>case_costs]
```

- 二次破壞退回時必附現況照片；責任方可先填「待查」，查明後補。
- 證據不真刪除、有雜湊與時間來源、所有變更留 Audit，這些既有設計就是證據效力的基礎。
- 可針對單一 Case 或一組 Case 匯出「求償證據包」：時間軸、照片、雜湊清單、稽核紀錄。
- 求償需要金額佐證，預留 `case_costs`（`case_id`、`cost_type`、`amount`、`note`、`evidence`），不進 MVP。
- 系統提供的是可追溯性，不是法律保證，證據效力需專業人士確認。

---

## 通知與提醒【新增】

原則：即時通知只放真正重要的；其他靠主動查詢與彙整清單。

**MVP 管道【v0.3】**：站內（我的任務）與 Email（每日／每週彙整、緊急即時）。LINE 即時推播與 LINE 彙整屬「LINE 模組」（見第六章），MVP 不含；模組啟用後，下表的緊急事件與彙整可加送 LINE。

| 層 | 方式 | 對象 | 內容 |
|---|---|---|---|
| 查詢（拉） | 網頁或 App 的「我的任務」 | 工程師、PM | 手頭所有 Case，為主要入口 |
| 彙整（推） | 每日或每週清單（Email；LINE 模組啟用後可選 LINE） | 工程師、PM | 當日或當週待辦、逾期、待驗證；頻率由使用者選【假設：預設工程師每日、PM 每週】 |
| 緊急（推） | 即時，嚴格限量（MVP：站內與 Email；LINE 模組啟用後加 LINE） | 負責人、PM | 見下表 |

承攬商不登入，只拿工程師給的紙本工項單；派工時工程師收到一則通知（批次合併，不逐件發送）。

### 即時通知事件

| 事件 | 對象 |
|---|---|
| Case 被標為緊急（預設僅 PM 可標，權限租戶可設） | 負責工程師、PM |
| Bot 判斷疑似緊急（`emergency_suggested`）【LINE 模組】 | PM（待確認） |
| 預定點交日前 N 天，區域仍有未結案 Case（同區域合併一則） | PM、工程師 |
| 優先級「急」的 Case 逾期 | 負責人、PM |

每人每日設上限，超過併入彙整【假設】。LINE 群組裡的緊急訊息日後由 Bot 擷取，標為「建議緊急」，待 PM 確認（見 LINE 模組）。

### 卡關檢視

```mermaid
flowchart TD
    A[Case 處理中] --> B{無更新超過 N 天?}
    B -->|否| A
    B -->|是| C[進入負責人與 PM 的需檢視清單]
    C --> D{檢視結果}
    D -->|更新進度| A
    D -->|登記卡關| E[必填：卡在誰、原因、預計可開始日]
    E --> F{到預計日仍無變化?}
    F -->|是| C
    F -->|否| A
```

「多久沒動靜算久」預設：處理中無更新 7 天、待驗證 3 天【假設】，租戶可設。取代過去把「何時可動工」寫在備註的做法。【v0.4】「更新」指**最後動靜**：進度紀錄、照片關聯、卡關登記與結束、狀態變更四者的最新時間（`case_last_activity` 檢視）；只改備註或其他欄位不算動靜。

### 實體

| 實體 | 主要欄位 |
|---|---|
| `notification_rules` | `event_type`、`threshold_days`、`target_role`、`channel`、`daily_cap`（租戶設定） |
| `notifications` | `user_id`、`event_type`、`target_id`、`channel`、`sent_at`、`read_at`（可衡量提醒是否被忽略） |
| `user_channels` | `user_id`、`channel`（Email；LINE 屬 LINE 模組）、`address`（LINE 引用 `line_identities`）、`digest_frequency`（彙整頻率以此為準） |

---

## Dashboard 與報表【新增】

### 視角

| 視角 | 給誰 | 內容 |
|---|---|---|
| 我的任務 | 工程師 | 逾期、今天要做、被退回、卡關需檢視 |
| PM 首頁 | PM | 依下方優先順序 |
| 區域點交準備度 | PM（可共享甲方） | 以點交批次為單位：範圍內 Case 的狀態分布、距預定日天數；點交是工程案的目標里程碑 |

**PM 首頁優先順序**

| 順序 | 區塊 | 內容 |
|---|---|---|
| 1 | 待我處理 | Submitted 待內部驗證、卡關需檢視、預定點交待登記結果（LINE 模組啟用後加：Bot 建立待確認） |
| 2 | 緊急與急件 | 被標為緊急者、優先級「急」者、其中逾期者 |
| 3 | 總覽 | 工程師負荷（每人未結案件數、逾期數）、全場狀態分布、區域點交準備度 |

### 點交範圍可手動調整

```mermaid
flowchart TD
    A[建立預定點交<br/>命名、預定日、選區域] --> B[預設範圍：區域內（依主要區域）<br/>未外部結案且需點交的 Case]
    B --> C{PM 手動調整}
    C -->|排除某 Case| D[in_scope = false<br/>可改排入後續批次]
    C -->|加入其他 Case 或區域| E[in_scope = true]
    C -->|區域改排其他批次| F[移到另一個預定批次]
    D --> G[調整寫入 Audit Log]
    E --> G
    F --> G
    G --> H[點交當天填寫結果]
```

規則：一個區域同一時間只屬於一個「預定」批次；預定中的批次範圍可隨時調整，已完成的批次不可改。Case 掛多個區域時，預設依主要區域決定歸屬批次，一個 Case 只在一個批次外部結案；提出方為我方的 Case（內部終態）不納入點交範圍。【v0.4】區域或 Case 從批次移出採軟移除（保留移除時間與操作者，稽核可追溯），不真刪除。

### 依甲方格式輸出

甲方常提供自己的缺失清單，要求依其格式回覆改善後的版本。不一定例行。

```mermaid
flowchart LR
    A[甲方缺失清單<br/>Excel／公文] --> B[來源批次<br/>保存原檔，保留甲方項次]
    B --> C[建立 Case<br/>external_ref = 甲方項次]
    C --> D[處理、驗證、點交]
    D --> E[依甲方格式匯出<br/>狀態用對外名稱、附改善前後照片]
    E --> F[回覆甲方]
```

| 實體 | 主要欄位 |
|---|---|
| `export_templates` | `project_id`（可空）、`name`、`format`（Word／Excel／PDF）、`column_mapping`、`photo_layout`（橫排／直排、各階段張數）、`status_label_set`、`filter` |

【假設】第一版由人手動建立範本、一個甲方一個範本；自動匯入甲方清單日後再做。範本不綁死甲方格式，欄位與版面可自行設定與擴充；預設範本：項次、位置、缺失描述、施作前／施作中／施作後照片、狀態。甲方清單現況為 Word 表格，照片可能橫排（3 欄）或直排（3 列），施作中不一定有。各階段照片張數取決於需要多少張才能完整描述問題：預設全放，範本可設上限，超過時優先取代表照片。【v0.4】預設範本於建立租戶時以種子建立（租戶層級、每租戶一個，欄位同上，照片只含改善前／施作中／施作後，「其他」階段不輸出）。

---

# 三、狀態機【修改】

Case 狀態機取代文件 2 的 Case 狀態列表；Task 狀態機維持文件 2，預留不實作。

```mermaid
stateDiagram-v2
    [*] --> PendingTriage: Bot／甲方登入建立，等待確認（MVP 不啟用）
    [*] --> New: PM / 工程師建立
    PendingTriage --> New: PM Triage 通過
    PendingTriage --> Merged: 判定重複

    New --> Processing: 派工
    New --> Merged: 判定重複
    Processing --> Merged: 判定重複

    Processing --> Submitted: 工程師確認完成<br/>至少一張改善前與改善後照片<br/>（改善前可填理由略過）
    Submitted --> InternallyClosed: PM 內部結案
    Submitted --> Processing: Rework（內部）

    InternallyClosed --> ExternallyClosed: 點交通過
    InternallyClosed --> Processing: Rework（點交未過 / 二次破壞）
    InternallyClosed --> [*]: 內部終態<br/>（提出方為我方或專案不需外部確認）

    ExternallyClosed --> [*]
    Merged --> [*]
```

`PendingTriage`（待確認）**保留但 MVP 不啟用**【v0.4】：資料庫與狀態機都預留，供 LINE 模組的 Bot 或甲方登入建立 Case 時使用；MVP 的 Case 一律由 PM 或工程師直接建立為 `New`，不設獨立的 Triage 步驟，PM 於派工時一併設定分類、責任單位、優先級。

- 提出方為**我方**，或專案設定不需外部確認（`requires_external_acceptance = 否`，例如買方為甲方）時，`InternallyClosed` 即終態。
- `ExternallyClosed` 為鎖定終態。
- 對外顯示名稱（租戶可設定）：

| 內部狀態 | 乙方顯示 | 甲方顯示 |
|---|---|---|
| PendingTriage | 待確認 | 已提交 |
| New／Processing／Submitted | 新建立／處理中／待內部驗證 | 已受理／處理中／處理中 |
| InternallyClosed | 內部結案 | 改善完成，待點交 |
| ExternallyClosed | 外部結案 | 已點交 |

- 三段時間分開量（避免業主延遲算到承攬商）：**施工處理**（建立→Submitted）、**內部驗證等待**（Submitted→內部結案）、**外部確認等待**（內部結案→點交）。【v0.3】狀態歷程照常記錄，三段時間「檢視」為第二階段。

### 各階段必填欄位【新增】

| 階段 | 必填 |
|---|---|
| 建立 | 區域（至少一個）、缺失描述、提出方（提出日預設今天）；建議附改善前照片 |
| 派工（New → Processing） | 負責工程師、承攬商、預計改善日；PM 同時設定分類（工種、現象）、責任單位、優先級（可事後補） |
| Submitted | 至少一張改善前與改善後照片（改善前可填理由略過） |
| 內部結案 | 原因（`cause_id`）；若曾重做，責任歸屬已記於退回紀錄 |
| 點交登記 | 每個 Case 的結果、簽署人 |

---

# 四、Workflow

## 正式 Case 流程【修改】

```mermaid
sequenceDiagram
    participant S as 甲方 / 監造 / 工程師
    participant PM as PM
    participant Sys as 系統
    participant E as 工程師
    participant C as 承攬商

    S->>Sys: 提出缺失（由我方代為登錄；LINE 模組啟用後可經 LINE Bot）
    PM->>Sys: 建立或代為登錄（派工時設定分類與優先級）
    Sys-->>PM: 提示同區域相似 Case
    PM->>E: 指派
    E->>Sys: 列印工項單
    E->>C: 發單、說明
    C->>E: 完成後告知
    E->>Sys: 上傳改善前後照片、Submitted
    PM->>Sys: 參考專家意見，內部結案或退回
    alt 退回
        PM->>E: Rework（內部）
    else 內部結案
        PM->>Sys: 排入區域點交
    end
```

## 點交與結案後問題【新增】

```mermaid
flowchart TD
    A[PM 建立點交批次，選區域] --> B[列出區域內已內部結案的 Case]
    B --> C{每個 Case 結果}
    C -->|通過| D[外部結案]
    C -->|未過| E[Rework 外部，回 Processing]
    E --> F[修正、內部結案、下次點交建新批次]
    F --> C
    D --> G[之後出現問題]
    G --> H[開新 Case，關聯舊 Case<br/>reopened_from / change_of / recurrence_of]
```

- 甲方不登入時由 PM 代登記，`on_behalf_of` 記錄簽署人。
- 內部結案後逾期未點交：以提醒清單處理，**不做**「逾期視為接受」。

## 重複登錄【新增】

建立時依區域與 `asset_tag` 列出未結案與近期已結案 Case，由人判斷；是同一件則寫入 `case_reports`，不新增 Case。事後 PM 可合併（`Merged` + `duplicate_of`）。提示不阻擋。

## 代為輸入【新增】

承攬商與不登入的甲方窗口以 `persons` 存在。操作者記 `entered_by`，實際提出者記 `on_behalf_of`；LINE 模組啟用後，Bot 為 `entered_by = Bot`。

---

# 五、角色與權限

承攬商不是使用者，由工程師代操作（工項單是其唯一接觸系統的窗口）。PM＝主管。專家為專案內角色為專家者（個案層級的指定列後續）。工地主任與專案經理職稱不同，但權限視同 PM；職稱記於 `persons.title`，權限看角色。甲方單一角色（監督型）；v1 不登入，由乙方代為輸入並以匯出檔回覆，登入列入後續更新。

| 動作 | PM | 工程師 | 甲方（後續登入時） | 專家 |
|---|:-:|:-:|:-:|:-:|
| 建立缺失 | ✓ 正式 | ✓ 正式 | ✓ 進 Triage | × |
| Triage、派工、內部結案、建立點交、合併、設定可見範圍 | ✓ | × | × | × |
| 更新進度、上傳照片、登記卡關、Submitted、列印工項單（含代承攬商） | ✓ | ✓ | × | × |
| 寫專家意見 | ✓ | × | × | ✓ 專案內專家角色 |
| 點交結果確認 | 代登記 | × | ✓ 具簽署旗標 | × |
| 使用者與專案成員管理 | Admin | × | × | × |
| 設定優先級、標記緊急（預設） | ✓ | × | × | × |
| 匯出報表、歸檔封包 | ✓ | × | × | × |
| 管理分類清單、匯出範本、LINE 授權（LINE 模組） | Admin | × | × | × |

甲方僅看 `visibility = 共享` 的內容，看不到專家意見、卡關內部原因、Rework 次數。「PM」「工程師」指我方人員；夥伴乙方與其承攬商視為對方，不登入。【v0.4】資料庫角色代碼：PM＝`pm`、工程師＝`engineer`、專家＝`expert`；甲方（業主）人員＝`owner`、監造＝`supervisor`，v1 兩者不登入，窗口記在 `project_contacts`，登入功能啟用時才使用這兩個代碼。

---

# 六、LINE 模組（Intake 與通知）與 Mobile【修改】

## 模組邊界【v0.3】

LINE Intake 與 LINE 通知合稱 **LINE 模組**，是獨立、可選的模組，**不屬 MVP**；可單獨啟用、單獨定價與驗證，也降低 MVP 的技術風險（下方「待技術確認」）。

- **入口只有一個**：以正式服務建立 `pending_triage` Case（`entered_by = Bot`、`on_behalf_of = 發話者`、`source_batch_id`），不直接寫核心表。
- **模組開關**放 `tenants.settings`（或專案層級設定），不新增欄位。
- **唯一的 Schema 耦合點**為 `user_channels.line_identity_id`；未啟用時留空。LINE 相關表（`line_groups`、`line_identities`、`line_invites`、`inbound_messages`）核心功能均不依賴。
- **停用模組**後，既有 Case 與來源批次照常保留。
- **LINE 通知**（緊急即時推播、LINE 彙整）屬本模組；MVP 的緊急與彙整通知走站內與 Email。

LINE 沿用文件 2「AI 只做資訊擷取，PM 確認」的原則，並依討論調整如下。

### LINE Intake 設計【修改】

- **專用回報群組**：Bot 只加入指定群組，每個群組綁定一個專案。
- **觸發方式**：被 @ 或回覆「建案」才解析，其餘訊息不解析，需教育使用者。**只有名單內（已授權）的使用者 @ 才有效**，其他人（含群組內的甲方、承攬商）的 @ 一律不處理，由乙方轉建。
- **未觸發訊息只短期暫存**：為了讓先傳的照片能帶入，Bot 暫存近期群組訊息；語意分析只在被觸發時啟動，只保留判定相關的內容作為來源證據，其餘暫存訊息到期即刪除。
- **兩層合併**：第一層依時間序列（同一發話者、N 分鐘內連續訊息視為一群）；第二層語意分析（判斷是否同一件，一則含多件者拆成多個草稿）。
- **產出**：Pending Triage 的 Case，`entered_by = Bot`、`on_behalf_of = 發話者`；位置、現象、期限、疑似緊急皆為「系統建議待確認」；原始照片自動成為改善前照片。觸發者為工程師時，由觸發者本人確認建議欄位，僅疑似緊急才通知 PM。
- **簡短回覆**：建案後 Bot 在群組回一句「已登記 #編號（待確認）」，不再追加後續訊息。
- **身分授權**：由系統管理員授權，不採 PM 事後逐一對應。授權後該人須為專案內 PM 或工程師，@ 才有效。兩種方式：
  - 管理員在群組 @Bot 授權某位成員，並指定對應的人員。
  - 管理員產生一次性邀請碼，使用者**私訊 Bot** 輸入（不在群組輸入，避免被他人看到）。

```mermaid
flowchart TD
    A[Admin 建立人員 person<br/>並加入專案成員] --> B{授權方式}
    B -->|群組內授權| C[Admin 在群組 @Bot 授權某成員<br/>並指定對應人員]
    B -->|邀請碼| D[Admin 產生一次性邀請碼<br/>使用者私訊 Bot 輸入]
    C --> E[line_identities 建立，狀態＝有效]
    D --> E
    E --> F[該人 @Bot 建案才有效]
```

```mermaid
sequenceDiagram
    participant U as 發話者
    participant L as LINE 回報群組
    participant B as Bot
    participant P as Parser
    participant S as 系統
    participant PM as PM

    U->>L: 照片、文字描述
    B->>B: 短期暫存群組訊息（到期刪除）
    U->>L: @Bot 建案（或回覆「建案」）
    L->>B: 觸發
    B->>P: 觸發訊息＋同一人前後 N 分鐘訊息
    P-->>B: 位置、問題、期限、疑似緊急（可能多件）
    B->>S: 建立 Pending Triage Case<br/>entered_by=Bot, on_behalf_of=發話者
    B->>L: 簡短回覆：已登記 #編號
    S->>PM: 待確認清單（疑似緊急即時通知）
    PM->>S: 確認／修改／忽略／合併拆分
```

| 實體 | 主要欄位 |
|---|---|
| `line_groups` | `project_id`、`line_group_id`、`purpose`、`active`、`window_minutes`（合併時間窗） |
| `line_identities` | `line_user_id`、`display_name`、`person_id`、`method`（群組授權／邀請碼）、`authorized_by`、`authorized_at`、`status`（有效／停用）；未授權者不建立紀錄 |
| `line_invites` | `person_id`、`code_hash`（只存雜湊）、`expires_at`、`used_at`、`created_by`；一次性、限時 |
| `inbound_messages` | `line_group_id`、`line_user_id`、`message_type`、`text`、`media_evidence_id`、`received_at`、`status`（暫存／已建案／已忽略／已過期）、`expires_at`、`source_batch_id`（被使用時） |

LINE 傳來的照片通常沒有 EXIF，`evidences.time_source` 記為 `line`，以訊息接收時間當參考。

N 預設 10 分鐘，可由 `line_groups.window_minutes` 調整，現場若常拖更久則拉長。【待技術確認】能否取得被回覆訊息的內容、群組中 @ 提及對象的 LINE 身分、Bot 讀取群組訊息的範圍與費用、LINE 推播費用。

## Mobile

Mobile 沿用文件 2「最低回報成本」流程，改兩點：對象由 Task 改為 Case 或工項單；送出 Submitted 前系統檢查至少一張改善前與一張改善後照片（改善前可填理由略過）。

---

# 七、Roadmap【修改】

Phase 1 與 2 合併為本文件範圍，AppSheet 取消；Phase 3 以後沿用文件 2。

```mermaid
flowchart LR
    P0["Phase 0<br/>產品定義"]
    P12["Phase 1+2<br/>欄位與資料模型<br/>（本文件）"]
    P3["Phase 3<br/>Web MVP"]
    P4["Phase 4<br/>LINE 模組"]
    P5["Phase 5<br/>Workflow Engine"]
    P6["Phase 6<br/>Resource Management"]
    P7["Phase 7<br/>Knowledge Base"]
    P8["Phase 8<br/>Project Progress"]
    P9["Phase 9<br/>Prediction / AI"]

    P0 --> P12 --> P3 --> P4 --> P5 --> P6 --> P7 --> P8 --> P9
```

Phase 5～9 的內容見第八章。

**MVP 範疇**：Project／Organization／Person／User、Location、Case（含 Blocker、Review、Decision、Relation、進度紀錄、狀態歷程；Triage 狀態保留不啟用）、分類三維度、Work Order、Handover、Evidence、Audit Log、基本 Dashboard、通知（站內與 Email：每日彙整與緊急）、預設範本匯出。【v0.3】MVP 的原則是**把原始資料收齊**：退回原因與責任歸屬、卡關、狀態歷程、最初預計日都要記錄，供第二階段評分使用。

**MVP 之後**【v0.3】：LINE 模組（Intake 與 LINE 通知，Phase 4）、Quality Scorecard 檢視（口徑待現場資料驗證）、三段時間檢視、匯出範本自訂、區域別稱、歸檔封包、求償證據包。不含 Asset、Observation、Task、Assignment、AI、自動派工、Gantt。Schema 的每張表會標註「MVP／後續」。

**商業化**：終極目標販售，途徑先給前公司與前同事驗證；LINE 模組可作為加購模組。

```mermaid
flowchart LR
    V[前公司驗證] --> A[單一 Project] --> B[單一 Site] --> C[多 Site] --> D[Enterprise]
```

---

# 八、長期願景與 AI 路線【保留文件 2，標【新增】處為本版補充】

## 1. 能力發展順序【保留】

```text
Workflow → Progress → Responsibility → Data → Knowledge → Optimization → AI
```

不是先找可以用 AI 的地方；第一階段即使完全沒有 AI，產品仍必須成立。

## 2. 長期 Workflow【保留】

```mermaid
flowchart TD
    A[多來源資訊] --> B[資訊整理]
    B --> C[Issue Case]
    C --> D[PM / 對應窗口審核]
    D --> E[Task 拆解]
    E --> F[排序]
    F --> G[派工建議]
    G --> H[PM 最終決策]
    H --> I[工程師 / 承攬商]
    I --> J[Execution]
    J --> K[Progress]
    K --> L[Verification]
    L --> M{完成?}
    M -->|否| N[Rework]
    N --> I
    M -->|是| O[Closure]
    O --> P[Report]
    O --> Q[Dashboard]
    O --> R[Engineering Data]
    R --> S[Knowledge Base]
    S --> T[Optimization]
    T --> F
```

## 3. Task State Machine【保留・預留】

當系統從 Case-centric 進入 Task-centric（含全生命週期擴展）時啟用，第一版不實作。此圖的 `Reopened` 與 Case 層「不做 Reopen」不同，Task 啟用時再決定。

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Assigned
    Assigned --> Accepted
    Accepted --> InProgress
    InProgress --> Submitted
    Submitted --> Verified
    Verified --> Closed

    Submitted --> Rework
    Rework --> InProgress

    Closed --> Reopened
    Reopened --> InProgress
```

## 4. Phase 5～9 概要【保留，資料落點為本版補充】

| Phase | 內容 | 與本資料模型的銜接【新增】 |
|---|---|---|
| 5 Workflow Engine | 規則化：期限接近通知、逾期升級 PM、驗證失敗轉 Rework、同一 Case 多承攬商建立多 Task | 逾期未點交清單、`case_blockers` 已是規則的資料來源 |
| 6 Resource Management | 工程師技能、工作負荷、地點、期限形成 Workload Model，系統提供派工建議，PM 最終決策 | `responsible_engineer_id`、`locations`、`due_date`；需補 Skill 與 Workload |
| 7 Knowledge Base | 類似問題怎麼處理、平均工時與人力、常處理該類工作的承攬商、問題模式、延遲節點 | `classifications`、`case_decisions`、三段時間、`case_relations` |
| 8 Project Progress | Task → Case → Work Package → Project 的進度模型；WBS、Milestone、Dependency、Gantt、Critical Path | 需啟用 `tasks`；`lifecycle_stage` |
| 9 Prediction / AI | 工期預測、人力預測、派工建議；最後回答「進度風險在哪、哪些工作影響完工、人力是否足夠、哪些優先」 | 見下節 |

## 5. AI 導入路徑【新增】

原則同文件 2：**System organizes. Human decides.** AI 只做擷取與建議，人做決定，並且記錄兩者的差異以供迭代。

```mermaid
flowchart LR
    A["階段一<br/>Information Extraction<br/>LINE 訊息 → Location / Issue / Deadline"] --> B["階段二<br/>Recommendation<br/>排序、派工建議"]
    B --> C["階段三<br/>Prediction<br/>工期、人力、風險"]
    C --> D["階段四<br/>Decision Support<br/>管理問答"]

    H[PM 確認 / 決策] -.每一階段.-> A
    H -.-> B
    H -.-> C
    H -.-> D
```

**AI 迭代迴圈**（文件 2 的 Decision Log 概念）：

```mermaid
flowchart LR
    S[System Suggestion] --> D[PM Decision]
    D --> R[Actual Result]
    R --> L[Decision Log]
    L --> A[分析：系統為什麼建議 A，PM 最後選 B？]
    A --> M[修正規則 / 模型]
    M --> S
```

**本版資料模型已為 AI 預留的基礎**：

| 能力 | 現有資料基礎 |
|---|---|
| 擷取訓練與驗證 | `source_batches` 保留原始訊息；PM 修正前後的差異可記錄 |
| 工期預測 | `reported_at`、`submitted_at`、`internally_closed_at`、`externally_closed_at`、`case_blockers` |
| 品質與風險 | Rework 事件（含來源與原因）、點交歷次結果、`case_relations` |
| 責任與歸因 | `reporter_party`、`entered_by`／`on_behalf_of`、`audit_logs` |
| 證據可信度 | `evidences.file_hash`、`taken_at`、`time_source` |
| 派工建議 | `responsible_engineer_id`、`locations`、`due_date`（需補技能與負荷） |

**缺口**：文件 2 的 **Decision Log**（系統建議 → PM 決策 → 實際結果）本版只有 PM 端的 `case_decisions`，尚無「系統建議」欄位。AI 階段啟用前補 `decision_logs`（`target_type`、`target_id`、`suggestion`、`decision`、`actual_result`、`reason`），預留不實作。

## 6. 最終產品架構【保留】

```mermaid
flowchart TB
    subgraph Input["Information Layer"]
        A1[Web]
        A2[Mobile]
        A3[LINE]
        A4[Email]
        A5[Documents]
    end

    subgraph Core["Engineering Workflow Core"]
        B1[Project]
        B2[Case]
        B3[Task]
        B4[Assignment]
        B5[Execution]
        B6[Progress]
        B7[Verification]
        B8[Closure]
    end

    subgraph Management["Management Layer"]
        C1[Dashboard]
        C2[Report]
        C3[Workload]
        C4[Notification]
        C5[Audit Trail]
    end

    subgraph Knowledge["Knowledge Layer"]
        D1[Historical Data]
        D2[Knowledge Base]
        D3[Analytics]
        D4[Prediction]
    end

    subgraph AI["AI Layer"]
        E1[Information Extraction]
        E2[Recommendation]
        E3[Prediction]
        E4[Decision Support]
    end

    Input --> Core
    Core --> Management
    Core --> Knowledge
    Knowledge --> AI
    AI --> Management
```

## 7. 發展路徑與成長飛輪【保留】

```text
資訊混亂 → 工作透明 → 流程標準化 → 進度可視化 → 責任可追溯
→ 資料累積 → 知識形成 → 資源最佳化 → 進度預測 → AI 輔助決策
```

```mermaid
flowchart LR
    A[標準化 Workflow]
    B[產生工程資料]
    C[累積工程知識]
    D[分析工程模式]
    E[改善管理決策]
    F[優化 Workflow]

    A --> B --> C --> D --> E --> F --> A
```

## 8. 最終產品願景【保留】

```mermaid
flowchart LR
    A[Google Sheet]
    B[Field Workflow Prototype]
    C[Validated Data Model]
    D[Web MVP]
    E[Workflow Platform]
    F[Engineering Knowledge Base]
    G[Resource / Progress Intelligence]
    H[AI Decision Support]
    I[Engineering Digital Infrastructure]

    A --> B --> C --> D --> E --> F --> G --> H --> I
```

> **將工程現場分散的資訊轉換成可追蹤的工作流，以進度與責任管理為核心，持續累積工程資料，最終形成企業自己的工程知識與 AI 基礎設施。**

## 9. 產品原則【保留】

```text
不要先做大。先讓一個 Case 跑完整。
不要先追求 AI。先產生可靠的工程資料。
不要先建立複雜 Task Engine。先從真實 Case 找出 Task 的必要邊界。
不要先相信設計。讓現場案例修正設計。
不要讓系統取代 PM。讓系統降低 PM 的資訊成本。
```

---

# 九、待討論與未驗證假設

| 待討論 | 要決定什麼 |
|---|---|
| Category 與優先級 | 已討論，見第二章；種子清單與優先級等級待修訂 |
| 通知與提醒 | 已討論，見第二章；MVP 僅站內與 Email，緊急旗標細節待定；LINE 推播費用屬 LINE 模組 |
| Dashboard 與報表 | 已討論，見第二章；甲方格式範本待提供；甲方登入列入後續 |
| LINE 模組 | 已討論並模組化，見第六章；技術可行性與費用待確認 |
| Quality Scorecard【v0.3】 | 【第二階段】口徑暫定，實作前依現場資料再驗證（最低件數門檻預設 5 件，租戶可設） |
| 退回原因【v0.3】 | 是否新增「工程師誤判（非缺失）」代碼，目前沒有對應原因 |
| 施作中拆除【v0.3】 | Submitted 之前因工序問題拆除，是否記錄、如何記 |
| 中途換承攬商【v0.3】 | `cases.contractor_party_id` 只存一個，歷史 Case 歸屬需決定（是否改為承攬商指派歷程） |
| 卡關備註【v0.3】 | 「材料」「其他」類卡關是否必填備註（第二階段決定，MVP 不動 DDL） |
| 全生命週期擴展 | 前段需要哪些實體、Task 何時啟用 |
| 資料歸屬與授權 | 前公司資料授權；專案資料使用同意與去識別化（訓練用途）；求償證據效力。均為非技術問題，需專業確認 |
| Triage 狀態【v0.4】 | 已決定：資料庫保留 `PendingTriage`，MVP 不啟用；LINE 模組或甲方登入啟用時再開 |
| 責任轉移【v0.4】 | 已決定：外部結案即責任轉移，之後的問題開新 Case，不歸責原承攬商。待定：外部結案後是否允許新增進度紀錄（建議應用程式擋，與責任轉移一致） |

**後續可更新（暫不做）**：重點區域標記與緊急提示（機房、電氣室漏水等）；承攬商登入；甲方登入；夥伴乙方登入與跨租戶共享專案；甲方視角（跨乙方彙整進度）；匯出套用 Word 底稿（表頭、標誌、簽核欄）；修復成本 `case_costs`；Asset、Observation、Task。

**未驗證假設**：夥伴乙方不登入、由我方代為記錄可行；緊急事件現場處理完多半不補登，相關統計可能低估；工程師回報成本可接受；承攬商由工程師代操作可行；`contractor_reported_at` 有統計價值；甲方以匯出檔接收即可；Bot 暫存 10 分鐘足夠且使用者願意以 @ 觸發；單一承攬商足夠；設備型缺失占比與編號來源；點交是否依系統或設備；工項單簽收整張即可；延遲天數取第一次 Submitted 為終點、卡關全扣的口徑公平。
