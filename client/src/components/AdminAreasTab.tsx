import React, { useState } from "react";
import { INITIAL_AREAS, type AreaRecord } from "../constants/adminSettings";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";

export function AdminAreasTab() {
  const [areas, setAreas] = useState<AreaRecord[]>(INITIAL_AREAS);
  const [newAreaCode, setNewAreaCode] = useState("");
  const [newAreaName, setNewAreaName] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  useDirtyExitGuard(Boolean(newAreaCode.trim() || newAreaName.trim()));

  const addArea = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaCode.trim() || !newAreaName.trim()) return;
    setAreas((prev) => [...prev, { code: newAreaCode.trim(), name: newAreaName.trim(), mapped: false }]);
    setNewAreaCode("");
    setNewAreaName("");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-4">
        <h2 className="text-base font-bold tracking-[-0.015em] text-ink">區域編號與名稱主檔</h2>
        <form onSubmit={addArea} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input type="text" value={newAreaCode} onChange={(e) => setNewAreaCode(e.target.value)} placeholder="編號 (A-03)" className="min-h-[44px] rounded-xl border border-border bg-surface text-ink px-2.5 text-base md:text-sm font-mono-num" />
          <input type="text" value={newAreaName} onChange={(e) => setNewAreaName(e.target.value)} placeholder="區域名稱" className="min-h-[44px] rounded-xl border border-border bg-surface text-ink px-2.5 text-base md:text-sm" />
          <button type="submit" disabled={!newAreaCode.trim() || !newAreaName.trim()} className="inline-flex items-center justify-center gap-1 min-h-[44px] rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span>新增</span>
          </button>
        </form>

        <div className="divide-y divide-border/50 border-t border-border/50">
          {areas.map((a) => (
            <div key={a.code} className="py-2.5 flex items-center justify-between">
              <div>
                <span className="font-mono-num font-bold text-primary mr-2">{a.code}</span>
                <span className="text-sm font-medium text-ink">{a.name}</span>
              </div>
              <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-xl font-semibold ${a.mapped ? "bg-success-bg text-success" : "bg-warning-bg text-warning"}`}>
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">{a.mapped ? "check" : "radio_button_unchecked"}</span>
                {a.mapped ? "已標示圖面" : "未標示"}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-7 bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-[-0.015em] text-ink">匯入 PDF / CAD 平面圖（自動漸層切片）</h2>
            <p className="text-xs text-ink-muted">匯入後系統將建立軟邊界熱區，並支援微調中心點與範圍供工程主管總覽與工程師查找。</p>
          </div>
          <label className="min-h-[44px] px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center gap-1 cursor-pointer transition-[background-color,transform] apple-ease active:scale-[0.98]">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span>匯入 PDF / CAD</span>
            <input type="file" accept=".pdf,.dwg,.dxf,image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) setUploadedFileName(file.name); }} />
          </label>
        </div>

        <div className="h-[320px] rounded-2xl border-2 border-dashed border-border bg-canvas flex flex-col items-center justify-center p-6 text-center space-y-2">
          {uploadedFileName ? (
            <>
              <div className="text-base font-bold text-primary">已載入圖檔：{uploadedFileName}</div>
              <p className="text-xs text-ink-muted">已準備進行漸層區域切片同步，可前往「工程主管首頁 / 平面圖檢視」檢視即時熱區。</p>
            </>
          ) : (
            <>
              <div className="text-sm font-semibold text-ink">尚未匯入平面圖檔</div>
              <p className="text-xs text-ink-muted">支援 PDF、DWG、DXF 或高解析度 PNG/JPG 底圖。</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
