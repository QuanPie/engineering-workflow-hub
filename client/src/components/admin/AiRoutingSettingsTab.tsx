import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  fetchAdminAiModels,
  updateAutomationSettings,
  type AiFeatureRoutes,
  type AiModelProvider,
  type AutomationSettingsData,
  type UserRole,
} from "../../api";
import { StitchSelect } from "../StitchSelect";
import { AiFeatureRoutingCard } from "./AiFeatureRoutingCard";

const CUSTOM_MODEL_SENTINEL = "__custom__";

const MCP_ROLE_OPTIONS: Array<{ role: UserRole; label: string; locked?: boolean }> = [
  { role: "admin", label: "系統管理員", locked: true },
  { role: "pm", label: "工程主管 (PM)" },
  { role: "engineer", label: "工程師" },
];

interface Props {
  data: AutomationSettingsData;
  onDataUpdated: (updated: AutomationSettingsData) => void;
  onError: (msg: string | null) => void;
  onToast: (t: { tone: "success" | "error"; title: string; message: string }) => void;
}

export function AiRoutingSettingsTab({ data, onDataUpdated, onError, onToast }: Props) {
  const [saving, setSaving] = useState(false);
  const [aiProvider, setAiProvider] = useState<AiModelProvider | "">(data.ai_active_provider);
  const [aiModel, setAiModel] = useState(data.ai_active_model);
  const [aiVisionEnabled, setAiVisionEnabled] = useState(data.ai_vision_enabled);
  const [aiLocalOnly, setAiLocalOnly] = useState(data.ai_local_only);
  const [aiFeatureRoutes, setAiFeatureRoutes] = useState<AiFeatureRoutes>(data.ai_feature_routes ?? {});
  const [mcpAllowedRoles, setMcpAllowedRoles] = useState<UserRole[]>(
    data.mcp_allowed_roles?.length ? data.mcp_allowed_roles : ["admin", "pm"],
  );

  const [globalModelsByProvider, setGlobalModelsByProvider] = useState<Partial<Record<AiModelProvider, string[]>>>({});
  const [loadingGlobalModels, setLoadingGlobalModels] = useState(false);
  const [globalModelError, setGlobalModelError] = useState<string | null>(null);
  const [customGlobalModel, setCustomGlobalModel] = useState(false);

  const configuredProviders = useMemo(
    () => new Set<AiModelProvider>(data.configured_ai_providers.map((p) => p.provider)),
    [data.configured_ai_providers],
  );

  const configuredProviderModels = useMemo(() => {
    const map: Partial<Record<AiModelProvider, string>> = {};
    for (const item of data.configured_ai_providers) {
      if (item.model?.trim()) map[item.provider] = item.model.trim();
    }
    return map;
  }, [data.configured_ai_providers]);

  const loadGlobalModels = useCallback(
    async (provider: AiModelProvider, force = false) => {
      if (!configuredProviders.has(provider)) return;
      if (!force && globalModelsByProvider[provider] !== undefined) return;
      setLoadingGlobalModels(true);
      setGlobalModelError(null);
      try {
        const res = await fetchAdminAiModels({ provider });
        if (res.ok) {
          const unique = [...new Set(res.models.map((m) => m.trim()).filter(Boolean))];
          setGlobalModelsByProvider((prev) => ({ ...prev, [provider]: unique }));
        } else {
          setGlobalModelsByProvider((prev) => ({ ...prev, [provider]: [] }));
          setGlobalModelError(res.error || "無法載入模型清單");
        }
      } catch (err) {
        setGlobalModelsByProvider((prev) => ({ ...prev, [provider]: [] }));
        setGlobalModelError(err instanceof Error ? err.message : "無法載入模型清單");
      } finally {
        setLoadingGlobalModels(false);
      }
    },
    [configuredProviders, globalModelsByProvider],
  );

  useEffect(() => {
    if (aiProvider && configuredProviders.has(aiProvider) && globalModelsByProvider[aiProvider] === undefined) {
      void loadGlobalModels(aiProvider);
    }
  }, [aiProvider, configuredProviders, globalModelsByProvider, loadGlobalModels]);

  const cfgModel = aiProvider ? configuredProviderModels[aiProvider] ?? "" : "";
  const liveGlobalModels = aiProvider ? globalModelsByProvider[aiProvider] ?? [] : [];
  const globalOptionsList =
    cfgModel && !liveGlobalModels.includes(cfgModel) ? [cfgModel, ...liveGlobalModels] : liveGlobalModels;
  const hasLoadedGlobalModels = Boolean(aiProvider && globalModelsByProvider[aiProvider] !== undefined);
  const globalModelMatches = globalOptionsList.includes(aiModel);
  const isCustomGlobal =
    customGlobalModel || (Boolean(aiModel) && Boolean(aiProvider) && hasLoadedGlobalModels && !globalModelMatches);

  const handleSaveAi = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    onError(null);
    try {
      const updated = await updateAutomationSettings({
        ai_active_provider: aiProvider,
        ai_active_model: aiModel,
        ai_vision_enabled: aiVisionEnabled,
        ai_local_only: aiLocalOnly,
        ai_feature_routes: aiFeatureRoutes,
        mcp_allowed_roles: mcpAllowedRoles,
      });
      onDataUpdated(updated);
      setAiFeatureRoutes(updated.ai_feature_routes ?? {});
      onToast({ tone: "success", title: "已儲存 AI 模型與路由設定", message: "全域預設與功能覆寫已更新。" });
    } catch (err) {
      onError(err instanceof Error ? err.message : "儲存 AI 與 MCP 設定失敗");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSaveAi(e)} className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold tracking-[-0.015em] text-ink">全域預設 Micro-AI 模型</h3>
            <p className="text-xs text-ink-muted">供應商與模型清單會依金鑰設定即時載入，作為各功能的預設兜底。</p>
          </div>
          <Link
            to="/admin/keys?tab=ai"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-border bg-surface-muted hover:bg-primary-light hover:text-primary hover:border-primary/40 text-xs font-semibold text-ink transition-colors shrink-0"
          >
            <span className="material-symbols-outlined !text-[15px]">key</span>
            <span>前往 AI 金鑰設定</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink">預設 Micro-AI 供應商</label>
            <StitchSelect
              ariaLabel="預設 Micro-AI 供應商"
              value={aiProvider}
              onChange={(v) => {
                const nextP = v as AiModelProvider | "";
                setAiProvider(nextP);
                setAiModel("");
                setCustomGlobalModel(false);
                if (nextP && configuredProviders.has(nextP)) {
                  void loadGlobalModels(nextP);
                }
              }}
              options={[
                { value: "", label: "自動選擇第一個已設定供應商" },
                ...data.configured_ai_providers.map((p) => ({
                  value: p.provider,
                  label: `${p.provider.toUpperCase()}${p.model ? ` (${p.model})` : ""}`,
                })),
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-ink">預設模型覆寫（選填）</label>
              {aiProvider && configuredProviders.has(aiProvider) && (
                <button
                  type="button"
                  disabled={loadingGlobalModels}
                  onClick={() => void loadGlobalModels(aiProvider, true)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary hover:opacity-80 transition-opacity disabled:opacity-50"
                >
                  <span className="material-symbols-outlined !text-[13px]">refresh</span>
                  <span>{loadingGlobalModels ? "載入中..." : "重新載入"}</span>
                </button>
              )}
            </div>

            {aiProvider ? (
              <div className="space-y-2">
                <StitchSelect
                  ariaLabel="預設模型覆寫"
                  value={isCustomGlobal ? CUSTOM_MODEL_SENTINEL : aiModel}
                  onChange={(v) => {
                    if (v === CUSTOM_MODEL_SENTINEL) {
                      setCustomGlobalModel(true);
                    } else {
                      setCustomGlobalModel(false);
                      setAiModel(v);
                    }
                  }}
                  options={[
                    {
                      value: "",
                      label: cfgModel ? `沿用金鑰設定預設（${cfgModel}）` : "沿用金鑰設定預設模型",
                    },
                    ...globalOptionsList.map((m) => ({
                      value: m,
                      label: m === cfgModel ? `${m}（已設定模型）` : m,
                    })),
                    { value: CUSTOM_MODEL_SENTINEL, label: "自訂模型..." },
                  ]}
                />
                {globalModelError && <div className="text-[11px] text-warning">{globalModelError}</div>}
                {isCustomGlobal && (
                  <input
                    type="text"
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    placeholder="輸入自訂模型名稱"
                    className="w-full h-9 rounded-xl border border-border bg-surface text-ink px-3 text-xs font-mono-num"
                  />
                )}
              </div>
            ) : (
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="請先選擇供應商（或留空使用金鑰預設）"
                className="w-full h-10 rounded-xl border border-border bg-surface text-ink px-3 text-sm font-mono-num"
              />
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input type="checkbox" checked={aiVisionEnabled} onChange={(e) => setAiVisionEnabled(e.target.checked)} className="mt-0.5 accent-primary" />
          <div>
            <div className="text-sm font-semibold text-ink">啟用按需 Vision 照片分析</div>
            <div className="text-xs text-ink-muted">允許快速回報與 PM 建議使用單張照片分析；關閉時僅保留文字輔助。</div>
          </div>
        </label>
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input type="checkbox" checked={aiLocalOnly} onChange={(e) => setAiLocalOnly(e.target.checked)} className="mt-0.5 accent-primary" />
          <div>
            <div className="text-sm font-semibold text-ink">地端隔離模式（Local-Only Guard）</div>
            <div className="text-xs text-ink-muted">啟用後僅允許呼叫 Ollama 與 Custom 地端端點，任何雲端供應商請求均回傳 403 並寫入稽核紀錄。</div>
          </div>
        </label>
      </div>

      <AiFeatureRoutingCard
        routes={aiFeatureRoutes}
        configuredProviders={configuredProviders}
        configuredProviderModels={configuredProviderModels}
        aiLocalOnly={aiLocalOnly}
        onChange={setAiFeatureRoutes}
      />

      <div className="space-y-2 border-t border-border pt-4">
        <div>
          <div className="text-xs font-semibold text-ink">允許自助建立 MCP Token 的角色</div>
          <div className="text-[11px] text-ink-muted">預設僅開放系統管理員與工程主管（PM）。停用後該角色將無法在個人資料建立 Token 或呼叫 /api/mcp。</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {MCP_ROLE_OPTIONS.map((opt) => {
            const active = opt.locked || mcpAllowedRoles.includes(opt.role);
            return (
              <button
                key={opt.role}
                type="button"
                disabled={opt.locked}
                onClick={() => {
                  if (opt.locked) return;
                  setMcpAllowedRoles((prev) =>
                    prev.includes(opt.role) ? prev.filter((r) => r !== opt.role) : [...prev, opt.role],
                  );
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  active ? "bg-primary text-white border-primary hover:bg-primary-hover" : "bg-surface text-ink-muted border-border hover:text-ink hover:bg-surface-muted"
                } ${opt.locked ? "opacity-80 cursor-not-allowed" : ""}`}
              >
                {opt.label}{opt.locked ? "（固定）" : ""}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end pt-2 border-t border-border">
        <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50">
          {saving ? "儲存中..." : "儲存 AI 模型與路由設定"}
        </button>
      </div>
    </form>
  );
}
