import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminAiModels,
  testAiFeatureRoute,
  type AiFeatureRoutes,
  type AiModelProvider,
  type RoutableAiFeature,
} from "../../api";
import { StitchSelect } from "../StitchSelect";

const ALL_PROVIDERS: AiModelProvider[] = ["openai", "gemini", "anthropic", "openrouter", "ollama", "custom"];
const CLOUD_PROVIDERS = new Set<AiModelProvider>(["openai", "gemini", "anthropic", "openrouter"]);
const CUSTOM_MODEL_SENTINEL = "__custom__";

const FEATURE_META: Array<{ key: RoutableAiFeature; title: string; desc: string; requiresVision?: boolean }> = [
  {
    key: "photo_prefill",
    title: "照片辨識預填（photo_prefill）",
    desc: "快速回報上傳照片時使用，需選擇支援 Vision 多模態之模型。",
    requiresVision: true,
  },
  {
    key: "case_field_assist",
    title: "PM 欄位建議（case_field_assist）",
    desc: "協助整理工種／現象與改善方法草稿，可使用輕量快速或地端模型節省 Token。",
  },
];

interface Props {
  routes: AiFeatureRoutes;
  configuredProviders: Set<AiModelProvider>;
  configuredProviderModels?: Partial<Record<AiModelProvider, string>>;
  aiLocalOnly: boolean;
  onChange: (next: AiFeatureRoutes) => void;
}

export function AiFeatureRoutingCard({
  routes,
  configuredProviders,
  configuredProviderModels,
  aiLocalOnly,
  onChange,
}: Props) {
  const [testing, setTesting] = useState<Partial<Record<RoutableAiFeature, boolean>>>({});
  const [testResults, setTestResults] = useState<
    Partial<Record<RoutableAiFeature, { ok: boolean; text: string }>>
  >({});
  const [customMode, setCustomMode] = useState<Partial<Record<RoutableAiFeature, boolean>>>({});

  const [modelsByProvider, setModelsByProvider] = useState<Partial<Record<AiModelProvider, string[]>>>({});
  const [loadingProvider, setLoadingProvider] = useState<Partial<Record<AiModelProvider, boolean>>>({});
  const [modelLoadError, setModelLoadError] = useState<Partial<Record<AiModelProvider, string>>>({});

  const loadModelsForProvider = useCallback(
    async (provider: AiModelProvider, force = false) => {
      if (!configuredProviders.has(provider)) return;
      if (!force && modelsByProvider[provider] !== undefined) return;
      setLoadingProvider((p) => ({ ...p, [provider]: true }));
      setModelLoadError((p) => ({ ...p, [provider]: undefined }));
      try {
        const res = await fetchAdminAiModels({ provider });
        if (res.ok) {
          const unique = [...new Set(res.models.map((m) => m.trim()).filter(Boolean))];
          setModelsByProvider((p) => ({ ...p, [provider]: unique }));
        } else {
          setModelsByProvider((p) => ({ ...p, [provider]: [] }));
          setModelLoadError((p) => ({ ...p, [provider]: res.error || "無法載入模型清單" }));
        }
      } catch (err) {
        setModelsByProvider((p) => ({ ...p, [provider]: [] }));
        setModelLoadError((p) => ({
          ...p,
          [provider]: err instanceof Error ? err.message : "無法載入模型清單",
        }));
      } finally {
        setLoadingProvider((p) => ({ ...p, [provider]: false }));
      }
    },
    [configuredProviders, modelsByProvider],
  );

  useEffect(() => {
    const selected = [routes.photo_prefill?.provider, routes.case_field_assist?.provider];
    for (const p of selected) {
      if (p && configuredProviders.has(p) && modelsByProvider[p] === undefined && !loadingProvider[p]) {
        void loadModelsForProvider(p);
      }
    }
  }, [
    configuredProviders,
    loadModelsForProvider,
    loadingProvider,
    modelsByProvider,
    routes.case_field_assist?.provider,
    routes.photo_prefill?.provider,
  ]);

  const updateEntry = (feature: RoutableAiFeature, patch: { provider?: AiModelProvider | ""; model?: string }) => {
    const cur = routes[feature] ?? {};
    const merged = { ...cur, ...patch };
    const next: AiFeatureRoutes = { ...routes };
    if (!merged.provider && !merged.model) {
      delete next[feature];
    } else {
      next[feature] = merged;
    }
    onChange(next);
  };

  const handleTest = async (feature: RoutableAiFeature) => {
    const entry = routes[feature];
    setTesting((p) => ({ ...p, [feature]: true }));
    setTestResults((p) => ({ ...p, [feature]: undefined }));
    try {
      const res = await testAiFeatureRoute({
        feature,
        provider: entry?.provider || "",
        model: entry?.model || "",
      });
      setTestResults((p) => ({
        ...p,
        [feature]: {
          ok: true,
          text: `連線成功：${res.provider.toUpperCase()} / ${res.model}（${res.latency_ms} ms）`,
        },
      }));
    } catch (err) {
      setTestResults((p) => ({
        ...p,
        [feature]: { ok: false, text: err instanceof Error ? err.message : "測試失敗" },
      }));
    } finally {
      setTesting((p) => ({ ...p, [feature]: false }));
    }
  };

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div>
        <h3 className="text-sm font-bold tracking-[-0.015em] text-ink">按功能指定模型路由（選填）</h3>
        <p className="text-xs text-ink-muted">
          留空表示「沿用全域預設」。模型清單即時向已設定的供應商拉取，不再寫死；若指定的供應商未設定金鑰或違反地端隔離模式，將直接回報錯誤。
        </p>
      </div>

      <div className="space-y-3">
        {FEATURE_META.map((meta) => {
          const entry = routes[meta.key] ?? {};
          const selectedProvider = entry.provider ?? "";
          const cfgModel = selectedProvider ? configuredProviderModels?.[selectedProvider]?.trim() : "";
          const liveModels = selectedProvider ? modelsByProvider[selectedProvider] ?? [] : [];
          const optionsList =
            cfgModel && !liveModels.includes(cfgModel) ? [cfgModel, ...liveModels] : liveModels;
          const isLoadingModels = Boolean(selectedProvider && loadingProvider[selectedProvider]);
          const loadError = selectedProvider ? modelLoadError[selectedProvider] : undefined;
          const hasLoadedModels = Boolean(selectedProvider && modelsByProvider[selectedProvider] !== undefined);
          const modelMatches = optionsList.includes(entry.model ?? "");
          const isCustom =
            Boolean(customMode[meta.key]) ||
            (Boolean(entry.model) && selectedProvider !== "" && hasLoadedModels && !modelMatches);
          const unconfigured = selectedProvider !== "" && !configuredProviders.has(selectedProvider);
          const blockedByLocal = aiLocalOnly && selectedProvider !== "" && CLOUD_PROVIDERS.has(selectedProvider);
          const testRes = testResults[meta.key];

          return (
            <div key={meta.key} className="rounded-2xl border border-border bg-canvas p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-ink">{meta.title}</span>
                    {meta.requiresVision && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-light text-primary">
                        Vision
                      </span>
                    )}
                    {blockedByLocal && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-danger-bg text-danger">
                        與地端隔離衝突
                      </span>
                    )}
                    {unconfigured && !blockedByLocal && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-warning-bg text-warning">
                        尚未設定金鑰／端點
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">{meta.desc}</div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(testing[meta.key])}
                  onClick={() => void handleTest(meta.key)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-50 shrink-0"
                >
                  <span className="material-symbols-outlined !text-[14px]">bolt</span>
                  <span>{testing[meta.key] ? "測試中..." : "測試"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-ink-muted">供應商</label>
                  <StitchSelect
                    ariaLabel={`${meta.title} 供應商`}
                    value={selectedProvider}
                    onChange={(v) => {
                      const nextP = v as AiModelProvider | "";
                      setCustomMode((p) => ({ ...p, [meta.key]: false }));
                      updateEntry(meta.key, { provider: nextP, model: "" });
                      if (nextP && configuredProviders.has(nextP)) {
                        void loadModelsForProvider(nextP);
                      }
                    }}
                    options={[
                      { value: "", label: "沿用全域預設" },
                      ...ALL_PROVIDERS.map((p) => ({
                        value: p,
                        label: `${p.toUpperCase()}${configuredProviders.has(p) ? "" : "（未設定）"}`,
                      })),
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-semibold text-ink-muted">模型</label>
                    {selectedProvider && configuredProviders.has(selectedProvider) && (
                      <button
                        type="button"
                        disabled={isLoadingModels}
                        onClick={() => void loadModelsForProvider(selectedProvider, true)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary hover:opacity-80 transition-opacity disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined !text-[13px]">refresh</span>
                        <span>{isLoadingModels ? "載入中..." : "重新載入模型"}</span>
                      </button>
                    )}
                  </div>

                  {selectedProvider ? (
                    <div className="space-y-2">
                      <StitchSelect
                        ariaLabel={`${meta.title} 模型`}
                        value={isCustom ? CUSTOM_MODEL_SENTINEL : entry.model ?? ""}
                        onChange={(v) => {
                          if (v === CUSTOM_MODEL_SENTINEL) {
                            setCustomMode((p) => ({ ...p, [meta.key]: true }));
                          } else {
                            setCustomMode((p) => ({ ...p, [meta.key]: false }));
                            updateEntry(meta.key, { model: v });
                          }
                        }}
                        options={[
                          {
                            value: "",
                            label: cfgModel ? `使用該供應商預設（${cfgModel}）` : "使用該供應商預設模型",
                          },
                          ...optionsList.map((m) => ({
                            value: m,
                            label: m === cfgModel ? `${m}（已設定模型）` : m,
                          })),
                          { value: CUSTOM_MODEL_SENTINEL, label: "自訂模型..." },
                        ]}
                      />
                      {loadError && (
                        <div className="text-[11px] text-warning">{loadError}</div>
                      )}
                      {isCustom && (
                        <input
                          type="text"
                          value={entry.model ?? ""}
                          onChange={(e) => updateEntry(meta.key, { model: e.target.value })}
                          placeholder="輸入自訂模型名稱"
                          className="w-full h-9 rounded-xl border border-border bg-surface text-ink px-3 text-xs font-mono-num"
                        />
                      )}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={entry.model ?? ""}
                      onChange={(e) => updateEntry(meta.key, { model: e.target.value })}
                      placeholder="沿用全域預設（或填寫模型覆寫）"
                      className="w-full h-10 rounded-xl border border-border bg-surface text-ink px-3 text-xs font-mono-num"
                    />
                  )}
                </div>
              </div>

              {testRes && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-medium ${
                    testRes.ok
                      ? "bg-success-bg border border-success-border text-success"
                      : "bg-danger-bg border border-danger-border text-danger"
                  }`}
                >
                  {testRes.text}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
