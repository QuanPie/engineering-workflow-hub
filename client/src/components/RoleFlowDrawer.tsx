import { Dialog } from "./Dialog";

interface RoleFlowDrawerProps {
  open: boolean;
  onClose: () => void;
}

const FLOW_STEPS = [
  {
    step: "0. 通報建案",
    roles: "第三方 / 現場工程師 / 工程主管",
    desc: "現場拍照（支援非破壞性紅框/紅圈/箭頭/文字標註）並選取區域編號送出建案。",
  },
  {
    step: "1. 審核進入",
    roles: "工程主管",
    desc: "確認簽核派工（設定工程師、承攬商、預計改善日），或退回補件、作廢、判定重複。",
  },
  {
    step: "2. 處理中",
    roles: "現場工程師（對接承攬商）",
    desc: "現場追蹤改善並上傳改善前後照片；若遇阻礙可登記卡關，通知工程主管協助排除。",
  },
  {
    step: "3. 待驗證",
    roles: "現場工程師 → 工程主管",
    desc: "工程師備齊改善前後照片並提交後鎖定佐證，送交工程主管進行內部驗證。",
  },
  {
    step: "4. 內部結案",
    roles: "工程主管（專屬權限）",
    desc: "驗證通過並填寫原因分類後內部結案；若不合格則退回重工（Rework）並記錄責任歸屬。",
  },
  {
    step: "5. 外部點交",
    roles: "工程主管 ＋ 甲方確認",
    desc: "登記甲方簽署人完成外部點交，通過即鎖定為唯讀終態；未過則退回處理中。",
  },
];

const ROLE_MATRIX = [
  {
    role: "管理員",
    badge: "bg-ink text-surface",
    scope: "帳號啟用/停用、角色指派、PDF/CAD 區域主檔、字典與稽核紀錄。",
  },
  {
    role: "工程主管",
    badge: "bg-primary text-white",
    scope: "全案 Pipeline、平面圖進度、派工、退回/作廢/內部結案（高風險二次確認）。",
  },
  {
    role: "現場工程師",
    badge: "bg-primary-light text-primary border border-primary/30",
    scope: "個人待辦、快速回報與照片標註、提交驗證、登記卡關（無退回/作廢/結案權限）。",
  },
  {
    role: "第三方",
    badge: "bg-warning-bg text-warning border border-warning-border",
    scope: "受限入口：僅限缺失通報與查看授權範圍進度，不可簽核或結案。",
  },
];

export function RoleFlowDrawer({ open, onClose }: RoleFlowDrawerProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer-right"
      ariaLabelledBy="role-flow-drawer-title"
      backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
      panelClassName="w-full max-w-md bg-surface border-l border-border/80 h-full apple-shadow-float flex flex-col overflow-hidden"
    >
        <div className="px-5 py-4 border-b border-border/60 flex items-start justify-between gap-3">
          <div>
            <h2 id="role-flow-drawer-title" className="text-lg font-bold tracking-tight text-ink">流程與角色權限說明</h2>
            <p className="text-xs text-ink-muted">對齊工程進度與工作流管理規範</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="min-w-9 min-h-9 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-primary">角色對應工作流程（Flowchart）</h3>
            <ol className="relative border-l-2 border-primary/30 ml-2 space-y-4">
              {FLOW_STEPS.map((item) => (
                <li key={item.step} className="pl-4 relative">
                  <span className="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-primary" />
                  <div className="text-sm font-bold text-ink">{item.step}</div>
                  <div className="text-xs font-semibold text-primary mt-0.5">
                    負責：{item.roles}
                  </div>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">{item.desc}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-primary">4 種角色權限邊界</h3>
            <div className="space-y-2.5">
              {ROLE_MATRIX.map((r) => (
                <div
                  key={r.role}
                  className="rounded-2xl border border-border/80 bg-canvas p-3 space-y-1"
                >
                  <span className={`inline-block px-2 py-0.5 rounded-xl text-xs font-bold ${r.badge}`}>
                    {r.role}
                  </span>
                  <p className="text-xs text-ink-muted leading-relaxed">{r.scope}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="px-5 py-3 border-t border-border/60 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-2xl border border-border bg-surface-muted hover:bg-surface text-sm font-semibold text-ink transition-colors"
          >
            關閉
          </button>
        </div>
    </Dialog>
  );
}
