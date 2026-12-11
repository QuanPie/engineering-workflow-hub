# TODO：圖檔匯入（`.dwg` / `.dxf` / `.pdf`）全自動熱力圖與區域編號名稱對應管線

> 建立日期：2026-12-10  
> 狀態：規劃中（PoC 已驗證 PDF 自動文字座標抽取 + SlimSAM AI 邊界辨識）

## 目標願景
未來管理員在後台**直接上傳工程圖檔（`.dwg`、`.dxf` 或 `.pdf`）**後，系統自動完成以下三件事：
1. **自動產生樓層底圖與 CAD 邊界熱力圖切片**（免人工描邊或手動切圖）。
2. **自動抽取圖面上的區域編號與名稱**（如 `P018 道班庫房`、`C104 1號樓梯`）。
3. **自動對應／寫入系統 `locations` 主檔**（包含 `drawing_code`、`name` 與模糊搜尋用 `aliases` 別稱）。

---

## 一、分格式技術路線與開源庫

### 1. `.dwg` / `.dxf`（原始 CAD 檔案 — 方案 C）
- **瀏覽器／Node 解析**：
  - [`@mlightcad/libredwg-web`](https://www.npmjs.com/package/@mlightcad/libredwg-web)（WASM 版 LibreDWG，免後端即可解析二進位 `.dwg`）。
  - [`dxf-parser`](https://www.npmjs.com/package/dxf-parser)（純 JSON 解析 `.dxf`）。
- **後端批次解析（Python）**：
  - [`ezdxf`](https://ezdxf.readthedocs.io/)：讀取圖層、`LWPOLYLINE` / `HATCH` 封閉邊界與 `TEXT` / `MTEXT` 房間文字，並透過 `point-in-polygon` 自動將文字配對至所屬封閉房間。
  - `ODA File Converter` / `LibreDWG` CLI：將 `.dwg` 轉為 `.dxf` 與高解析 SVG/PNG 底圖。

### 2. `.pdf`（向量工程圖 — 已於 PoC 驗證）
- **底圖與旋轉裁切**：使用 `pdftoppm` / `sharp` 轉為高解析底圖（或瓦片圖層），支援依樓層帶自動裁切與 90° 旋轉校正。
- **文字與座標抽取**：使用 `pdftotext -bbox` 或 `pdfjs-dist` 自動抽出房間編號及鄰近中文名稱與座標。
- **AI 邊界自動辨識**：使用 `@huggingface/transformers`（`Xenova/slimsam-77-uniform` 或完整版 `SAM 2`）以抽取到的座標作為 Point Prompt，批次產生貼合 CAD 牆線的多邊形切片。

---

## 二、未來實作檢核清單
- [ ] **後端圖檔匯入 API（`POST /api/floorplans/import`）**：接受 `.dwg` / `.dxf` / `.pdf` 上傳，執行背景轉檔、樓層辨識與邊界抽取。
- [ ] **圖層盤點（DWG/DXF）**：過濾 `is_closed === true` 的空間邊界圖層（`A-AREA`、`ROOM_BOUNDARY`、`SPACE`、`HATCH`）。
- [ ] **房間代碼與名稱自動對應（`locations` 同步預覽）**：
  - 比對現有 `locations.drawing_code`，自動帶入圖面抽取出的鄰近中文名稱。
  - 若為新區域，於預覽清單勾選後批次寫入 `locations`（含 `drawing_code`、`name`、`aliases`）。
- [ ] **熱力圖切片寫入資料庫**：將產出的 `PolygonSlice` 儲存至資料庫資料表（取代目前的 `localStorage` + 靜態 JSON），支援多專案、多樓層管理。
- [ ] **取得真實 `.dwg`/`.dxf` 後實測**：驗證中文 SHX 字型編碼轉換（Big5/UTF-8）與實測圖層抽取準確率。
