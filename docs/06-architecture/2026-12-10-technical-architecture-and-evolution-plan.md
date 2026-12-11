# 技術架構現況與演進規劃

- **版本**：v0.1
- **狀態**：草案（依據 2026-12-10 現有程式碼盤點與商業路徑圖擬定）
- **最後更新日期**：2026-12-10

---

## 一、目前技術架構總覽（MVP）

目前系統為前後端分離的 **TypeScript Monorepo**，根目錄透過 `concurrently` 同時啟動前端與後端開發伺服器，採低依賴、單機即可運作的 MVP 設計。

### 1. 前端（`client/`）
- **核心技術**：React 18 + TypeScript 5.6 + Vite 5（ESM）
- **樣式與圖示**：Tailwind CSS v4（`@tailwindcss/vite`）+ Material Symbols
- **路由與權限**：React Router v6（`client/src/App.tsx`），支援 4 種角色（`admin`、`pm`、`engineer`、`third_party`）的路由守衛與 RWD 版面（桌機側邊欄 / 手機底部導覽列）
- **狀態與 API 層**：原生 React State + `localStorage`，所有 HTTP 請求集中封裝於 `client/src/api.ts`
- **多語系**：自建 i18n Context（`client/src/i18n.tsx`）
- **開發代理**：Vite Dev Server 將 `/api` 與 `/uploads` 代理至後端 `http://localhost:3001`
- **主要功能模組**：
  - 儀表板與空間：`Dashboard`、`EngineerDashboard`、`FloorplanOverview`
  - 案件與工作流：`CaseList`、`CaseDetail`、`PMCaseDetail`、`MyTasks`、`QuickReport`、`SubmitVerification`、`PhotoAnnotator`
  - 外部與管理：`ThirdPartyPortal`、`AdminSettings`、`LocationSync`、`Feedback`

### 2. 後端（`server/`）
- **執行環境與框架**：Node.js 22+（ESM）+ Express 4 + TypeScript（開發使用 `tsx watch`，正式建置為 `dist/`）
- **API 路由模組**：
  - `/api/auth`：登入、登出與身分驗證（`server/src/routes/auth.ts`）
  - `/api/cases`：案件建立、分派、進度、審核與狀態機（`server/src/routes/cases.ts`）
  - `/api/dashboard`：統計與看板資料（`server/src/routes/dashboard.ts`）
  - `/api/evidence`：佐證照片上傳與關聯（`server/src/routes/evidence.ts`）
  - `/api/notifications`：站內與 Email 通知（`server/src/routes/notifications.ts`）
  - `/api`（locations）：空間與樓層位置管理（`server/src/routes/locations.ts`）
- **驗證與授權（RBAC）**：記憶體內 `Map` 存放 Token（Bearer / `x-token`），透過 `requireActor` 與 `requireRoles` 中介軟體控制權限（`server/src/auth.ts`）
- **檔案與照片儲存**：本機磁碟儲存（`multer` 與 Base64 轉存 + SHA-256 雜湊），透過 `/uploads` 靜態路徑存取（`server/src/storage.ts`）
- **通知與匯入**：
  - Email 透過 `nodemailer` 串接標準 SMTP（`server/src/services/notifier.ts`）
  - 提供外部表單匯入腳本（`server/src/scripts/import-gsheet.ts`）

### 3. 資料庫（SQLite）
- **引擎**：Node.js 內建 `node:sqlite`（`DatabaseSync`），預設寫入 `server/data/app.db`，啟動時執行 `server/src/schema.sql`（`server/src/db.ts`）
- **資料模型（共 30 張表）**：
  - 組織與權限：`tenants`、`organizations`、`persons`、`users`、`projects`、`project_parties`、`project_members`、`project_contacts`
  - 空間與分類：`locations`、`classifications`
  - 案件生命週期：`cases`、`case_locations`、`case_relations`、`source_batches`、`case_reports`、`case_updates`、`case_blockers`、`case_reviews`、`case_decisions`、`case_status_history`
  - 工單與點交：`work_orders`、`work_order_cases`、`handovers`、`handover_locations`、`handover_cases`
  - 佐證、稽核與通知：`evidences`、`evidence_links`、`audit_logs`、`notifications`、`user_channels`、`notification_rules`、`export_templates`

### 4. 現階段 MVP 限制
- Token 存放於記憶體，後端重啟即全體登出；尚未實作密碼驗證與資料表角色查詢。
- 資料庫（SQLite）與上傳照片皆存於本機磁碟，無法直接水平擴展或部署於無狀態雲端容器。
- `server/src/index.ts`（預設 `data/uploads`）與 `server/src/storage.ts`（預設 `uploads`）的預設上傳目錄不一致，需統一透過 `UPLOAD_DIR` 管理。

---

## 二、架構演進可行性與挑戰分析

整體程式碼規模精簡且資料模型已具備多租戶與完整工作流設計，未來演進**可行性高**，但各層面改造成本如下：

| 層面 | 可行性 | 改造成本 | 現況與主要挑戰 |
| :--- | :---: | :---: | :--- |
| **認證與授權** | 高 | 低 | 集中於 `server/src/auth.ts`，易替換為 JWT / DB Session；需改由 `users` / `project_members` 讀取角色並補上密碼雜湊。 |
| **檔案儲存** | 高 | 低～中 | 集中於 `storage.ts` 與 `evidence.ts`；抽離 `StorageAdapter` 即可切換本機或 S3，正式環境另需評估 Presigned URL 保護隱私照片。 |
| **前端架構** | 中高 | 中 | 全專案僅 `client/src/api.ts` 呼叫 `fetch`，API 邊界乾淨；可平滑導入 TanStack Query 或 PWA 離線支援。 |
| **資料庫遷移（SQLite → PostgreSQL）** | 中 | **高（主要瓶頸）** | 後端共有 **90 處 `db.prepare`** 散落於路由層（`routes/cases.ts` 佔 55 處），且為同步呼叫（`DatabaseSync`），遷移時需全面改為 `async/await`、抽離資料存取層並轉換 SQLite 語法（如 `schema.sql` 中 57 處 `datetime('now')`、`INTEGER` 布林值、`?` 佔位符）。 |
| **後端框架 / 語言更換** | 中 | 中～高 | 前端僅依賴 REST API，契約不變即可替換；但狀態機與業務規則目前耦合於 Express 路由，跨語言重寫成本較高。 |

### 跨層面結構性挑戰
1. **缺乏自動化測試**：尚無 API 整合測試與單元測試，大型重構或遷移資料庫時缺乏迴歸保護網。
2. **前後端未共用型別與契約**：`client/src/types.ts` 與後端回傳結構各自維護，建議後續導入 Zod / OpenAPI 或共用型別套件。
3. **多租戶資料隔離**：雖已有 `tenant_id` 欄位，但尚未在查詢層全面強制過濾。

---

## 三、產品路徑圖與分階段架構建議

依據產品商業路徑圖：
1. **階段一**：先架站試跑，提供給第零位使用者實際操作測試並收集回饋。
2. **階段二**：迭代定型後，整包販售原始碼，由買家自行架設（支援**雲端託管**或**地端機房自架**，資料庫由買家自備）。

### 階段一：快速架站試跑（現況 → 驗證期）

**目標**：以最低工程成本快速上線，避免在需求定型前過度重構資料庫。

1. **部署策略**：
   - 維持現有 **React + Express + SQLite**，由 Express 直接託管建置後的 `client/dist`（單一 Node.js 服務）。
   - 可部署於單機 VPS（配 Caddy / Nginx 自動 HTTPS）或支援 Persistent Volume 的雲端 PaaS（如 Zeabur、Railway、Render、Fly.io），將 `server/data` 掛載至持久化磁碟。
   - 建立每日自動備份排程（SQLite 資料庫檔 + 上傳照片目錄）。
2. **上線前必補項目（最低限度安全與穩定）**：
   - **持久化登入**：將記憶體 `Map` Token 改為 **JWT** 或寫入 SQLite `sessions` 表，避免更新重啟就登出。
   - **補齊密碼驗證**：新增帳密登入驗證（`crypto.scrypt` 或 `bcryptjs`），並改由資料表判定角色。
   - **統一 `UPLOAD_DIR`**：修正 `index.ts` 與 `storage.ts` 預設路徑不一致的問題，強制由環境變數控制。
   - **暫緩遷移 PostgreSQL**：待第零位使用者驗證核心流程、表結構趨於穩定後再一次遷移，減少重工。

---

### 階段二：商品化交付（整包販售原始碼，雲地通用）

**目標**：讓同一包原始碼能無痛部署到買家任選的**主流雲端（AWS / GCP / Azure / Zeabur / Railway）**或**公司地端機房**，做到零特定雲端綁定（Cloud-Agnostic）且 10 分鐘內可啟動。

#### 1. 核心架構原則：無狀態容器（Stateless）+ 標準介面注入
```text
[買家任選雲端或地端容器]
  └── 單一 Docker Image（Express API + React 靜態前端，完全無狀態）
        ├── DATABASE_URL  → 買家的雲端託管 PostgreSQL（RDS / Cloud SQL / Neon）或自架 PG
        ├── STORAGE_*     → 買家的 S3 相容物件儲存（AWS S3 / R2 / GCS / MinIO）或地端硬碟
        └── SMTP_*        → 買家的企業郵件伺服器或雲端寄信服務（SES / SendGrid / Resend）
```

#### 2. 具體技術改造項目
1. **資料庫轉移至 PostgreSQL + ORM（Prisma 或 Drizzle）**：
   - 支援標準 `DATABASE_URL`（含雲端託管 DB 所需的 SSL 與連線池參數）。
   - 提供標準化 **Migration（版本遷移）** 與 **Seed（初始資料）** 指令，方便買家建表與後續版本升級。
   - 選型參考：若預期買家有跨資料庫需求（PostgreSQL / MySQL / SQL Server）優先選 **Prisma**；若鎖定 PostgreSQL 並重視輕量與 SQL 控制力則選 **Drizzle**。
2. **後端分層重構**：
   - 將散落於 `routes/*.ts` 的 SQL 查詢抽離為 `routes → services → repositories`，讓業務邏輯（狀態機、權限、稽核）與 HTTP/DB 解耦，提升原始碼可讀性與交付價值。
3. **檔案儲存雙模式抽象（`StorageAdapter`）**：
   - 透過環境變數 `STORAGE_DRIVER` 切換 `local`（地端磁碟/NAS）與 `s3`（相容 AWS S3 / Cloudflare R2 / GCS / MinIO）。
4. **無狀態驗證**：
   - 維持標準帳密（Argon2 / bcrypt）+ JWT / DB Session，零外部 SaaS 驗證服務依賴，支援雲端多實例水平擴展。
5. **標準交付套件（Deliverables）**：
   - `Dockerfile`（單一映像檔，監聽 `PORT` 環境變數）。
   - `docker-compose.yml`（內建 App + PostgreSQL，供買家快速試跑）。
   - `docker-compose.external-db.yml`（僅跑 App，連接買家既有雲端或地端資料庫）。
   - `.env.example`（完整列出所有環境變數與說明）。
   - 核心流程 API 整合測試（`npm test`）與《部署與維運手冊》。

---

## 四、販售原始碼模式的設計準則

| 建議遵循 | 務必避免 |
| :--- | :--- |
| 維持 **React + TypeScript + Express + PostgreSQL**（業界最普及、買方接手成本最低） | 避免過度微服務化、混用多種後端語言或導入冷門框架 |
| 所有外部資源（DB、物件儲存、SMTP）皆採**業界標準協定 + 環境變數注入** | 避免綁定單一雲端專有服務（如 Firebase Auth、Supabase 專有 SDK、Cloudflare D1、AWS Lambda 專屬寫法） |
| 階段一快速驗證需求，階段二再一次完成 ORM / PostgreSQL / Docker 商品化 | 避免在尚未有第零位使用者回饋前，提前投入數週重寫資料庫層 |

---

## 五、階段性技術檢核清單

### 階段一（試跑上線前）
- [ ] Token 改為 JWT 或持久化儲存，重啟不掉登入狀態
- [ ] 補上密碼雜湊驗證與資料表角色對應
- [ ] 統一 `UPLOAD_DIR` 路徑設定
- [ ] Express 支援託管 `client/dist` 靜態檔
- [ ] 完成雲端 PaaS / VPS 部署與每日自動備份

### 階段二（整包交付前）
- [ ] 補齊核心案件流程、權限與上傳之 API 整合測試
- [ ] 抽離 Service / Repository 層，移除路由中的直接 SQL 呼叫
- [ ] 導入 Prisma / Drizzle ORM 與 PostgreSQL Migration / Seed
- [ ] 實作 `StorageAdapter`（支援 `local` 與 `s3` 相容協定）
- [ ] 完成 `Dockerfile`、`docker-compose*.yml`、`.env.example` 與部署維運文件
