import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getCase, listCases, logout } from "../api";
import { EvidenceImage } from "../components/EvidenceImage";
import type { Case, CaseDetail, EvidenceItem } from "../types";
import { StatusBadge } from "../components/StatusBadge";
import { LanguageSwitcher, useI18n } from "../i18n";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Dialog } from "../components/Dialog";
import { StitchSelect } from "../components/StitchSelect";
import { CaseAuditLog } from "../components/CaseAuditLog";
import { ChannelBindingPanel } from "../components/ChannelBindingPanel";
import { SortableTh } from "../components/SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type PortalSortKey = "case_no" | "description" | "status" | "reported_at";

const EXTERNAL_STATUS_LABEL: Record<string, string> = {
  pending_dispatch: "待派工",
  in_progress: "處理中",
  closed: "已結案",
  voided: "已作廢",
};

function mapExternalStatus(status: string): string {
  if (status === "externally_closed") return "closed";
  if (status === "merged") return "voided";
  if (status === "new") return "pending_dispatch";
  return "in_progress";
}

export default function ThirdPartyPortal() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedCase, setSelectedCase] = useState<CaseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ id: string; caption?: string } | null>(null);
  const [bindingOpen, setBindingOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const { sortKey, sortDir, toggleSort } = useTableSort<PortalSortKey>();


  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const detail = await getCase(id);
      setSelectedCase(detail);
    } catch {
      /* noop */
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    listCases({ visibility: "shared" })
      .then((res) => setCases(res.data ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleLogout = async () => {
    await logout();
    localStorage.removeItem("eng_role");
    navigate("/login", { replace: true });
  };

  const openCount = cases.filter(
    (c) => c.status !== "externally_closed" && c.status !== "merged"
  ).length;
  const closedCount = cases.filter((c) => c.status === "externally_closed").length;

  const filteredCases = cases.filter((c) => {
    const extStatus = mapExternalStatus(c.status);
    if (statusFilter !== "all" && extStatus !== statusFilter) return false;
    if (keyword.trim()) {
      const q = keyword.trim().toLowerCase();
      return (
        c.case_no?.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const sortedCases = sortRows(filteredCases, sortKey, sortDir, (c, key) => {
    switch (key) {
      case "case_no": return c.case_no ?? "";
      case "description": return c.description ?? "";
      case "status": {
        const ext = mapExternalStatus(c.status);
        return EXTERNAL_STATUS_LABEL[ext] ?? ext;
      }
      case "reported_at": return c.reported_at ? String(c.reported_at).slice(0, 10) : "";
    }
  });

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      {/* 頂部身分與受限提示 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink">{t("portal.title")}</h1>
            <span className="px-2.5 py-0.5 rounded-xl text-xs font-bold bg-warning-bg text-warning border border-warning-border">
              {t("portal.roleBadge")}
            </span>
          </div>
          <p className="text-sm text-ink-muted mt-1">
            {t("portal.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <LanguageSwitcher compact />
          <button
            type="button"
            onClick={() => setBindingOpen(true)}
            className="h-8 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-medium inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            {t("bot.bindingTitle")}
          </button>
          <Link
            to="/report"
            className="h-8 px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold inline-flex items-center justify-center transition-[background-color,transform] active:scale-[0.98] apple-ease"
          >
            {t("portal.newReport")}
          </Link>
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="h-8 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-ink text-xs font-medium inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            {t("auth.logout")}
          </button>
        </div>
      </div>

      {/* 統計摘要 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4">
          <div className="text-xs font-semibold text-ink-muted">授權範圍總案件</div>
          <div className="text-2xl font-bold font-mono-num text-ink mt-1">
            {cases.length}
          </div>
        </div>
        <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4">
          <div className="text-xs font-semibold text-ink-muted">處理中</div>
          <div className="text-2xl font-bold font-mono-num text-primary mt-1">
            {openCount}
          </div>
        </div>
        <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4">
          <div className="text-xs font-semibold text-ink-muted">已點交結案</div>
          <div className="text-2xl font-bold font-mono-num text-success mt-1">
            {closedCount}
          </div>
        </div>
      </div>

      {/* 授權案件清單（唯讀，無簽核/退回/結案按鈕） */}
      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border/60 bg-canvas rounded-t-3xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-[-0.015em] text-ink">授權進度清單（對外狀態）</h2>
            <span className="text-xs font-mono-num text-ink-muted">
              共 {filteredCases.length} 筆
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜尋案號或缺失描述..."
              className="h-9 px-3 rounded-xl border border-border bg-surface text-base md:text-xs text-ink w-48 focus:outline-none focus:border-primary"
            />
            <StitchSelect
              ariaLabel="狀態篩選"
              value={statusFilter}
              onChange={setStatusFilter}
              className="w-36"
              buttonClassName="h-9 px-2.5 text-xs"
              options={[
                { value: "all", label: "狀態：全部" },
                { value: "pending_dispatch", label: "待派工" },
                { value: "in_progress", label: "改善處理中" },
                { value: "closed", label: "已結案" },
              ]}
            />
            {(keyword || statusFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setKeyword("");
                  setStatusFilter("all");
                }}
                className="h-9 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs text-ink-muted"
              >
                清除
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-ink-muted">載入中...</div>
        ) : filteredCases.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            沒有符合篩選條件的案件
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-muted/60 border-b border-border text-xs text-ink-muted">
                <tr>
                  <SortableTh sortKey="case_no" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="案號" className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh sortKey="description" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="缺失描述" className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh sortKey="status" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="對外進度狀態" className="px-4 py-3 whitespace-nowrap" />
                  <SortableTh sortKey="reported_at" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="通報時間" className="px-4 py-3 whitespace-nowrap" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {sortedCases.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => openDetail(c.id)}
                    className="hover:bg-surface-muted/60 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-mono-num font-bold text-primary hover:underline">
                      {c.case_no}
                    </td>
                    <td className="px-4 py-3 text-ink">{c.description}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={mapExternalStatus(c.status)} />
                    </td>
                    <td className="px-4 py-3 font-mono-num text-xs text-ink-muted">
                      {c.reported_at ? String(c.reported_at).slice(0, 10) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 載入中提示 */}
      <Dialog
        open={detailLoading}
        ariaLabel="載入案件詳情中"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        closeOnBackdropClick={false}
        closeOnEscape={false}
        panelClassName="bg-surface border border-border/80 rounded-3xl px-5 py-3 text-sm text-ink apple-shadow-float"
      >
        載入案件詳情中...
      </Dialog>

      {/* 第三方唯讀案件詳情彈窗（僅顯示對外資訊與改善前後照片） */}
      <Dialog
        open={Boolean(selectedCase)}
        onClose={() => setSelectedCase(null)}
        closeOnEscape={!previewPhoto}
        ariaLabel="案件詳情"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-full max-w-2xl max-h-[85dvh] bg-surface border border-border/80 rounded-3xl apple-shadow-float flex flex-col overflow-hidden"
      >
        {selectedCase && (
          <>
            <div className="px-5 py-4 border-b border-border bg-canvas flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono-num text-lg font-bold text-primary">
                  {selectedCase.case_no}
                </span>
                <StatusBadge status={mapExternalStatus(selectedCase.status)} />
              </div>
              <button
                type="button"
                onClick={() => setSelectedCase(null)}
                className="px-3 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink whitespace-nowrap shrink-0 cursor-pointer"
              >
                關閉
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-canvas rounded-2xl border border-border/70 p-3.5 text-xs">
                <div>
                  <span className="text-ink-muted block">主要區域</span>
                  <span className="font-semibold text-ink">
                    {selectedCase.primary_location_name ?? selectedCase.location_detail ?? "—"}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">通報日期 / 預計改善日</span>
                  <span className="font-mono-num font-semibold text-ink">
                    {selectedCase.reported_at ? String(selectedCase.reported_at).slice(0, 10) : "—"} /{" "}
                    {selectedCase.due_date ? String(selectedCase.due_date).slice(0, 10) : "—"}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-ink-muted">缺失內容描述</div>
                <div className="text-ink leading-relaxed font-medium">
                  {selectedCase.description}
                </div>
                {selectedCase.improvement_method && (
                  <div className="pt-2 border-t border-border/50">
                    <span className="text-xs font-semibold text-ink-muted block mb-0.5">改善方式</span>
                    <div className="text-ink">{selectedCase.improvement_method}</div>
                  </div>
                )}
              </div>

              {/* 僅顯示改善前／施作中／改善後有效照片（不含內部「其他」照片） */}
              {(() => {
                const publicPhotos = (selectedCase.evidences ?? []).filter(
                  (e: EvidenceItem) => !e.voided && e.phase !== "other"
                );
                const beforePhotos = publicPhotos.filter((e: EvidenceItem) => e.phase === "before");
                const afterPhotos = publicPhotos.filter((e: EvidenceItem) => e.phase === "after");
                return (
                  <div className="space-y-3 pt-2 border-t border-border/60">
                    <div className="text-xs font-semibold text-ink-muted">
                      現場照片（共 {publicPhotos.length} 張）
                    </div>
                    {publicPhotos.length === 0 ? (
                      <div className="text-xs text-ink-muted py-4 text-center bg-canvas rounded-2xl">
                        目前尚無公開照片
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-ink">
                            改善前（{beforePhotos.length} 張）
                          </div>
                          {beforePhotos.map((ev: EvidenceItem) => (
                            <EvidenceImage
                              key={ev.id}
                              evidenceId={ev.id}
                              alt={ev.caption ?? "改善前"}
                              onClick={() =>
                                setPreviewPhoto({
                                  id: ev.id,
                                  caption: ev.caption ?? "改善前",
                                })
                              }
                              className="w-full h-40 object-cover rounded-xl border border-border cursor-pointer hover:opacity-90 transition-opacity"
                            />
                          ))}
                          {beforePhotos.length === 0 && (
                            <div className="text-xs text-ink-muted">尚無照片</div>
                          )}
                        </div>
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-ink">
                            改善後（{afterPhotos.length} 張）
                          </div>
                          {afterPhotos.map((ev: EvidenceItem) => (
                            <EvidenceImage
                              key={ev.id}
                              evidenceId={ev.id}
                              alt={ev.caption ?? "改善後"}
                              onClick={() =>
                                setPreviewPhoto({
                                  id: ev.id,
                                  caption: ev.caption ?? "改善後",
                                })
                              }
                              className="w-full h-40 object-cover rounded-xl border border-border cursor-pointer hover:opacity-90 transition-opacity"
                            />
                          ))}
                          {afterPhotos.length === 0 && (
                            <div className="text-xs text-ink-muted">尚無照片</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <CaseAuditLog
                logs={selectedCase.audit_logs ?? []}
                title="關鍵事件與卡關"
                keyEventsOnly
              />

              {/* 進度紀錄 */}
              <div className="space-y-2.5 pt-3 border-t border-border/60">
                <div className="text-xs font-semibold text-ink-muted">
                  進度紀錄（{(selectedCase.updates ?? []).length}）
                </div>
                {(selectedCase.updates ?? []).length === 0 ? (
                  <div className="text-xs text-ink-muted py-3 text-center bg-canvas rounded-2xl">
                    尚無進度紀錄
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(selectedCase.updates ?? []).map((u) => (
                      <div
                        key={u.id}
                        className="px-3 py-2 rounded-2xl border border-border/60 bg-canvas text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                          <span className="font-semibold text-ink">
                            {u.entered_by_name || u.actor_name || u.entered_by || "系統"}
                          </span>
                          <span className="font-mono-num whitespace-nowrap">
                            {u.created_at ? String(u.created_at).slice(0, 16).replace("T", " ") : "—"}
                          </span>
                        </div>
                        <div className="text-ink leading-relaxed whitespace-pre-wrap">
                          {u.body ?? u.note ?? ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </Dialog>

      {/* 圖片點擊放大預覽 */}
      <Dialog
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        zIndexClass="z-[60]"
        backdropClassName="bg-black/80"
        panelClassName="relative max-w-4xl w-full max-h-[88dvh] flex flex-col items-center gap-3"
        ariaLabel="現場照片預覽"
      >
        {previewPhoto && (
          <>
            <EvidenceImage
              evidenceId={previewPhoto.id}
              alt={previewPhoto.caption ?? "現場照片預覽"}
              className="max-h-[80vh] w-auto max-w-full rounded-xl apple-shadow-float object-contain bg-black"
            />
            <div className="flex items-center justify-between w-full max-w-md px-2 text-white text-xs">
              <span className="truncate">{previewPhoto.caption ?? "現場照片"}</span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                關閉預覽
              </button>
            </div>
          </>
        )}
      </Dialog>

      <Dialog
        open={bindingOpen}
        onClose={() => setBindingOpen(false)}
        ariaLabel={t("bot.bindingTitle")}
        panelClassName="bg-surface border border-border/80 rounded-3xl max-w-md w-full p-5 apple-shadow-float space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">{t("bot.bindingTitle")}</h2>
          <button
            type="button"
            onClick={() => setBindingOpen(false)}
            aria-label="關閉"
            className="text-ink-muted hover:text-ink cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <ChannelBindingPanel />
      </Dialog>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="確認登出系統？"
        description="登出後需重新選擇或登入帳號才能繼續操作。"
        confirmLabel="確認登出"
        danger
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void handleLogout();
        }}
      />
    </div>
  );
}
