import { useState } from "react";
import { login } from "../api";
import { Dialog } from "../components/Dialog";
import { LanguageSwitcher, useI18n } from "../i18n";

const QUICK_LOGIN_PASSWORD = "123456";

const QUICK_LOGIN_ROLES = [
  { id: "pm", labelKey: "auth.role.pm" },
  { id: "engineer", labelKey: "auth.role.engineer" },
  { id: "admin", labelKey: "auth.role.admin" },
  { id: "third_party", labelKey: "auth.role.third_party_restricted" },
  { id: "partner.chang@ext.local", labelKey: "auth.role.third_party_engineer" },
] as const;

type InfoDialogKind = "forgot" | "register" | null;

const FEATURES = [
  {
    icon: "photo_camera",
    titleKey: "login.feat1.title",
    descKey: "login.feat1.desc",
  },
  {
    icon: "verified_user",
    titleKey: "login.feat2.title",
    descKey: "login.feat2.desc",
  },
  {
    icon: "notifications_active",
    titleKey: "login.feat3.title",
    descKey: "login.feat3.desc",
  },
];

export default function Login() {
  const { t } = useI18n();
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [infoDialog, setInfoDialog] = useState<InfoDialogKind>(null);

  const redirectByRole = (r: string) => {
    if (r === "admin") window.location.href = "/admin";
    else if (r === "pm") window.location.href = "/";
    else if (r === "third_party") window.location.href = "/portal";
    else window.location.href = "/engineer";
  };

  const doLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const actorId = account.trim() || "pm";
      const r = await login(actorId, password);
      redirectByRole(r.role);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  const quickLogin = async (actorId: string) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await login(actorId, QUICK_LOGIN_PASSWORD);
      redirectByRole(res.role);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  return (
    <main className="flex min-h-screen w-full">
      {/* 左側（45%）品牌面板 */}
      <div className="hidden lg:flex lg:w-[45%] bg-primary dark:bg-[#141417] dark:border-r dark:border-border text-white flex-col justify-between p-12 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(#ffffff 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl mb-6 backdrop-blur-sm border border-white/10">
            <span className="material-symbols-outlined text-[20px]">domain</span>
            <span className="text-xs font-medium tracking-wider">{t("app.subtitle")}</span>
          </div>
          <h1 className="text-[28px] leading-[38px] font-bold text-white mb-3 tracking-tight">
            {t("app.title")}
          </h1>
          <p className="text-base text-white/90">{t("app.tagline")}</p>
        </div>

        <div className="relative z-10 space-y-6 my-auto">
          {FEATURES.map((f) => (
            <div key={f.icon} className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0 border border-white/10">
                <span className="material-symbols-outlined text-[20px]">{f.icon}</span>
              </div>
              <div>
                <h3 className="text-base font-semibold text-white mb-1">{t(f.titleKey)}</h3>
                <p className="text-sm text-white/80 leading-relaxed">{t(f.descKey)}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="relative z-10 text-xs text-white/60">
          © 2026 Engineering Workflow &amp; Progress Platform. All rights reserved.
        </div>
      </div>

      {/* 右側（55%）登入卡片區域 */}
      <div className="w-full lg:w-[55%] flex items-center justify-center p-6 sm:p-8 bg-canvas">
        <div className="w-full max-w-[460px] bg-surface rounded-3xl border border-border p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="lg:hidden inline-flex items-center gap-1.5 text-primary text-xs font-semibold">
                <span className="material-symbols-outlined text-[18px]">domain</span>
                <span>{t("app.shortTitle")}</span>
              </div>
              <div className="ml-auto">
                <LanguageSwitcher />
              </div>
            </div>
            <h2 className="text-[22px] leading-[30px] font-bold text-ink">{t("auth.login")}</h2>
          </div>

          {err && (
            <div className="bg-danger-bg border border-danger/30 text-danger rounded-2xl px-3.5 py-2.5 text-sm mb-4">
              {err}
            </div>
          )}

          {/* 登入表單 */}
          <form className="space-y-4" onSubmit={doLogin}>
            <div>
              <label className="block text-[13px] font-semibold text-ink mb-1.5">{t("auth.account")}</label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-ink-muted material-symbols-outlined text-[18px]">
                  person
                </span>
                <input
                  type="text"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  placeholder={t("auth.accountPlaceholder")}
                  className="w-full h-[48px] pl-11 pr-4 bg-surface border border-border rounded-xl text-base md:text-sm text-ink focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-ink mb-1.5">{t("auth.password")}</label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-ink-muted material-symbols-outlined text-[18px]">
                  lock
                </span>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("auth.passwordPlaceholder")}
                  className="w-full h-[48px] pl-11 pr-11 bg-surface border border-border rounded-xl text-base md:text-sm text-ink focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3.5 text-ink-muted hover:text-ink flex items-center"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between py-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-5 h-5 rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-sm text-ink">{t("auth.rememberMe")}</span>
              </label>
              <button
                type="button"
                onClick={() => setInfoDialog("forgot")}
                className="text-[13px] font-semibold text-primary hover:underline cursor-pointer"
              >
                {t("auth.forgotPassword")}
              </button>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full h-[48px] bg-primary hover:bg-primary-hover text-white font-semibold rounded-2xl transition-colors flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
            >
              <span>{busy ? t("auth.signingIn") : t("auth.signIn")}</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>

            <div className="pt-1 text-center text-sm text-ink-muted">
              <span>{t("auth.noAccount")}</span>{" "}
              <button
                type="button"
                onClick={() => setInfoDialog("register")}
                className="font-semibold text-primary hover:underline cursor-pointer"
              >
                {t("auth.register")}
              </button>
            </div>
          </form>

          {/* LINE 登入 */}
          <div className="mt-6 space-y-3">
            <div className="relative flex items-center justify-center mb-3">
              <div className="border-t border-border w-full" />
              <span className="bg-surface px-3 text-xs text-ink-muted whitespace-nowrap">
                {t("login.externalDivider")}
              </span>
              <div className="border-t border-border w-full" />
            </div>

            <button
              type="button"
              disabled
              className="w-full h-[48px] flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface-muted/60 text-sm font-medium text-ink-muted opacity-60 cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]">chat</span>
              <span>{t("login.lineBtn")}</span>
            </button>
          </div>

          {/* 卡片底部資訊 + 開發測試快速切換（後期可移除） */}
          <div className="mt-8 pt-4 border-t border-border space-y-2.5 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
              <span>{t("login.quickLogin")}</span>
              {QUICK_LOGIN_ROLES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  disabled={busy}
                  onClick={() => quickLogin(r.id)}
                  className="px-2 py-1 rounded-xl bg-surface-muted hover:bg-primary-light hover:text-primary font-medium transition-colors"
                >
                  {t(r.labelKey)}
                </button>
              ))}
            </div>
            <div className="text-xs text-ink-muted tracking-wide">
              {t("login.footer")}
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={infoDialog !== null}
        onClose={() => setInfoDialog(null)}
        ariaLabelledBy="login-info-dialog-title"
        panelClassName="w-full max-w-[380px] bg-surface rounded-3xl border border-border p-6 shadow-xl"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <h3 id="login-info-dialog-title" className="text-lg font-bold text-ink">
              {infoDialog === "register" ? t("auth.registerTitle") : t("auth.forgotPasswordTitle")}
            </h3>
            <button
              type="button"
              onClick={() => setInfoDialog(null)}
              aria-label={t("auth.dialogConfirm")}
              className="text-ink-muted hover:text-ink flex items-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>
          <p className="text-sm text-ink-muted leading-relaxed">
            {infoDialog === "register" ? t("auth.registerDesc") : t("auth.forgotPasswordDesc")}
          </p>
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setInfoDialog(null)}
              className="h-10 px-5 bg-primary hover:bg-primary-hover text-white text-sm font-semibold rounded-2xl transition-colors cursor-pointer"
            >
              {t("auth.dialogConfirm")}
            </button>
          </div>
        </div>
      </Dialog>
    </main>
  );
}
