# 正式環境部署檢查清單（Production Checklist）

1. **環境變數設定**：複製根目錄 `.env.example` 為 `.env`（或於 systemd / Docker 注入）：
   - 必須設定 `NODE_ENV=production` 與強密碼 `SEED_PASSWORD`（未設定時伺服器會 fail-fast 拒絕啟動）。
   - 設定 `CORS_ORIGINS` 為實際前端網域（不可留空或使用 localhost）。
   - 確認 `DATABASE_PATH`、`UPLOAD_DIR`、`BACKUP_DIR` 位於持久化磁碟目錄。
2. **建置與靜態檢查**：
   ```bash
   npm run typecheck
   npm run build:server
   npm run build:client
   ```
3. **啟動與健康檢查**：
   - 啟動後端：`NODE_ENV=production node server/dist/index.js`
   - 確認 `GET /api/health` 回傳 `{"ok":true,"db":"ok"}`。
4. **定期備份與還原演練**：
   - 排程執行 `npm run db:backup:verify`（使用 `VACUUM INTO` 線上備份並驗證 `PRAGMA integrity_check`）。
