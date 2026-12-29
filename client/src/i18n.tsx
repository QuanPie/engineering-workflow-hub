import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { translateUiString } from "./uiPhrases";

export type Locale = "zh-TW" | "en" | "vi";

export const LOCALE_OPTIONS: { code: Locale; label: string; short: string }[] = [
  { code: "zh-TW", label: "繁體中文", short: "繁" },
  { code: "en", label: "English", short: "EN" },
  { code: "vi", label: "Tiếng Việt", short: "VI" },
];

const STORAGE_KEY = "eng_lang";

type Dict = Record<string, string>;

const MESSAGES: Record<Locale, Dict> = {
  "zh-TW": {
    "app.title": "工程進度與工作流管理平台",
    "app.shortTitle": "工程進度管理平台",
    "app.subtitle": "營建工程管理系統",
    "app.tagline": "案件追蹤・責任歸屬・驗收點交",
    "nav.home": "首頁",
    "nav.cases": "Case 清單",
    "nav.handovers": "點交批次",
    "nav.tasks": "我的任務",
    "nav.engineer": "工程師首頁",
    "nav.map": "平面圖",
    "nav.report": "快速回報",
    "nav.thirdParty": "第三方入口",
    "nav.admin": "設定",
    "nav.flowHelp": "流程與權限說明",
    "nav.feedback": "意見回饋 / 問題回報",
    "nav.more": "其他",
    "nav.sectionMenu": "功能選單",
    "nav.sectionAdmin": "系統管理",
    "nav.sectionOther": "其他",
    "nav.mainNavAria": "主導覽列",
    "nav.moreAria": "其他功能",
    "nav.sidebarExpand": "展開側邊欄",
    "nav.sidebarCollapse": "收合側邊欄",
    "nav.sidebarResizeAria": "調整側邊欄寬度",
    "nav.sidebarResizeTitle": "拖曳調整寬度，雙擊還原預設",
    "nav.adminUsers": "使用者與帳號管理",
    "nav.adminPermissions": "頁面與操作權限",
    "nav.adminLocations": "區域主檔與位置管理",
    "nav.adminContractors": "承包商管理與維護",
    "nav.adminFeedback": "意見回報紀錄",
    "nav.adminKeys": "金鑰設定",
    "nav.thirdPartyWorkbench": "點交工作台",
    "theme.switchToLight": "切換為淺色模式",
    "theme.switchToDark": "切換為深色模式",
    "caseDetail.backToList": "返回清單",
    "caseDetail.moreActions": "更多操作",
    "caseDetail.stageExceptionTitle": "關卡例外操作",
    "caseDetail.missingAfterPhotoCta": "待補改善後照片",
    "caseDetail.actionDoneReturn": "已完成，返回清單",
    "caseDetail.missingAfterPhotoToast": "請先上傳改善後照片",
    "avatar.editTitle": "設定頭像",
    "avatar.editTriggerAria": "編輯個人頭像",
    "avatar.applyOverlay": "使用",
    "avatar.tapToApplyHint": "點擊頭像以套用",
    "avatar.toggleAccessories": "選擇配件",
    "avatar.randomize": "隨機搭配",
    "avatar.resetDefault": "回復預設",
    "avatar.prevCharacter": "上一個角色",
    "avatar.nextCharacter": "下一個角色",
    "avatar.toastUpdated": "頭像已更新",
    "avatar.toastReset": "已回復預設頭像",
    "avatar.toastError": "頭像更新失敗，請稍後再試",
    "nav.adminAutomation": "自動化與 Bot",
    "automation.title": "自動化與 Bot",
    "automation.desc": "管理 Bot 推播排程、防疲勞規則、預設 Micro-AI 供應商與工地規則。",
    "automation.tabBot": "通訊 Bot",
    "automation.tabAi": "AI 模型與路由",
    "automation.tabSkills": "AI 技能庫",
    "nav.experimentalMcpLlm": "MCP / LLM 串接",
    "nav.experimentalGroup": "實驗室",
    "nav.adminAreas": "區域編號與 PDF/CAD",
    "nav.floorplanOverview": "平面圖總覽",
    "experimental.badge": "實驗室",
    "experimental.mcpLlm.title": "MCP / LLM 串接",
    "experimental.mcpLlm.desc": "實驗性頁面，預留給 MCP / LLM 串接相關功能，功能開發中。",
    "experimental.emptyTitle": "尚未有內容",
    "experimental.emptyDesc": "之後新增的 MCP / LLM 功能將放置於此頁面。",
    "auth.login": "登入系統",
    "auth.logout": "登出",
    "auth.signIn": "登入",
    "auth.signingIn": "登入中...",
    "auth.prompt": "請輸入您的帳號與密碼",
    "auth.role.pm": "工程主管",
    "auth.role.engineer": "工程師",
    "auth.role.admin": "系統管理員",
    "auth.role.third_party": "第三方角色",
    "auth.role.third_party_restricted": "第三方（受限）",
    "auth.role.third_party_engineer": "第三方（工程師）",
    "auth.role.contractor": "乙方承攬商",
    "case.contractorAccount": "承攬商帳號（選填）",
    "case.contractorAccountNone": "不綁定登入帳號",
    "auth.account": "帳號",
    "auth.accountPlaceholder": "請輸入帳號、手機號碼或 Email",
    "auth.password": "密碼",
    "auth.passwordPlaceholder": "請輸入登入密碼",
    "auth.rememberMe": "記住我",
    "auth.forgotPassword": "忘記密碼？",
    "auth.forgotPasswordTitle": "忘記密碼",
    "auth.forgotPasswordDesc": "請聯繫管理員設定新密碼。",
    "auth.noAccount": "還沒有帳號？",
    "auth.register": "註冊",
    "auth.registerTitle": "註冊帳號",
    "auth.registerDesc": "註冊請洽主管或系統管理員新增用戶。",
    "auth.dialogConfirm": "我知道了",
    "login.feat1.title": "現場回報 1 分鐘，拍照上傳即時同步",
    "login.feat1.desc": "前線人員可透過行動裝置快速紀錄工地現況，第一時間上傳雲端資料庫。",
    "login.feat2.title": "狀態與稽核可追溯，責任歸屬明確",
    "login.feat2.desc": "每一筆工項異動皆記錄完整歷程，杜絕模糊地帶，確保工程品質與合約規範。",
    "login.feat3.title": "智慧通知與卡關預警，減少訊息漏接",
    "login.feat3.desc": "系統自動偵測延宕風險並推播警示，主動提醒相關負責人及時處理。",
    "login.externalDivider": "外部單位 / 第三方入口",
    "login.thirdPartyBtn": "第三方角色登入入口",
    "login.thirdPartyHint": "第三方角色登入入口需由專案邀請連結或存取碼進入（開發測試可由下方快速登入進入）",
    "login.lineBtn": "使用 LINE 帳號登入（即將推出）",
    "login.quickLogin": "開發測試快速登入：",
    "login.footer": "v0.1 MVP ・ 操作留存稽核紀錄",
    "status.pending_triage": "待確認",
    "status.new": "新建立",
    "status.processing": "處理中",
    "status.submitted": "待內部驗證",
    "status.internally_closed": "內部結案",
    "status.externally_closed": "外部結案",
    "status.merged": "已合併",
    "status.pending_dispatch": "待派工",
    "status.in_progress": "處理中",
    "status.blocked": "卡關中",
    "status.pending_verification": "待驗證",
    "status.returned": "被退回",
    "status.closed": "已結案",
    "status.voided": "已作廢",
    "dash.title": "工程主管首頁",
    "dash.today": "今日",
    "dash.pending": "待處理",
    "dash.emergency": "緊急與急件",
    "dash.overdue": "逾期",
    "dash.open": "未結案",
    "dash.unit": "件",
    "dash.listView": "列表檢視",
    "dash.mapView": "平面圖檢視",
    "dash.refresh": "重新整理",
    "dash.refreshing": "更新中...",
    "dash.pipe.report": "通報建案",
    "dash.pipe.dispatch": "審核進入",
    "dash.pipe.fix": "處理中",
    "dash.pipe.verify": "待驗證",
    "dash.pipe.internalClose": "內部結案",
    "dash.pipe.handover": "外部點交",
    "dash.owner.reporter": "第三方/工程師",
    "dash.owner.pm": "工程主管",
    "dash.owner.field": "工程師/承攬商",
    "dash.owner.pmReview": "工程主管審核",
    "dash.owner.client": "甲方確認",
    "dash.filterResult": "流程篩選結果",
    "dash.viewAllCases": "前往 Case 清單檢視全部 →",
    "dash.noCasesInStage": "此階段目前無停留案件。",
    "cases.title": "Case 清單",
    "cases.clearFilters": "清除篩選",
    "cases.createNew": "＋ 建立缺失",
    "cases.col.caseNo": "案號",
    "cases.col.location": "主要區域",
    "cases.col.desc": "描述",
    "cases.col.status": "狀態",
    "cases.col.trade": "工種",
    "cases.col.priority": "優先級",
    "cases.col.engineer": "負責工程師",
    "cases.col.dueDate": "預計改善日",
    "cases.col.visibility": "可見範圍",
    "cases.all": "全部",
    "map.title": "平面圖進度總覽",
    "map.subtitle": "依區域編號與樓層圖面檢視各機房／區間缺失分布與點交進度",
    "map.manageLocations": "管理區域編號",
    "map.selectedZone": "選定區域",
    "map.filterInList": "前往清單篩選 →",
    "map.noOpen": "目前無未結案項目",
    "tasks.title": "我的任務",
    "tasks.tab.overdue": "逾期",
    "tasks.tab.today": "今天",
    "tasks.tab.returned": "被退回",
    "tasks.tab.stale": "卡關需檢視",
    "tasks.tab.open": "全部",
    "tasks.allEngineers": "全部工程師",
    "tasks.location": "位置",
    "tasks.searchPlaceholder": "搜尋案號、位置、缺失描述或承攬商...",
    "tasks.empty": "目前沒有待辦任務",
    "tasks.loading": "載入任務清單中...",
    "tasks.reportFab": "回報",
    "tasks.reportDefect": "回報缺失",
    "tasks.emergency": "緊急",
    "tasks.blocked": "卡關中",
    "tasks.missingAfterPhoto": "缺改善後照片",
    "tasks.action.blocker": "登記卡關",
    "tasks.action.upload": "上傳照片",
    "tasks.action.submit": "提交驗證",
    "tasks.noDueDate": "未排日期",
    "tasks.today": "今天",
    "tasks.overduePrefix": "逾期",
    "tasks.remainPrefix": "剩",
    "tasks.daysUnit": "天",
    "tasks.totalPrefix": "共",
    "tasks.totalUnit": "筆任務",
    "tasks.sort.location": "依照位置",
    "tasks.sort.time": "依照時間",
    "tasks.sort.priority": "依照優先",
    "report.title": "回報缺失",
    "report.back": "返回",
    "report.pickPhoto": "拍照或從相簿選擇照片",
    "report.location": "位置",
    "report.mode.select": "搜尋區域",
    "report.mode.unknown": "不知道編號",
    "report.searchPlaceholder": "點此選擇，或輸入名稱／編號搜尋（例：發電機房、泵浦、P018）",
    "report.recent": "最近使用",
    "report.change": "更換",
    "report.detailNote": "細部位置補充（選填）",
    "report.unknownBanner":
      "若圖面上有此區域但系統尚未建檔，或現場不確定編號，請直接輸入位置描述（可附上圖面編號）。案件將標記「位置待確認」，由工程主管於後台補建正式區域並綁定。",
    "report.description": "缺失描述",
    "report.descriptionPlaceholder": "一句話說明問題",
    "report.reporter": "提出方",
    "report.moreFields": "事後再補（緊急程度、工種、現象）",
    "report.submit": "送出",
    "report.submitting": "送出中...",
    "photo.takeCamera": "拍照",
    "photo.pickGallery": "從相簿選取",
    "whiteboard.title": "電子小白板資訊",
    "whiteboard.editBtn": "小白板",
    "whiteboard.lockedHint": "專案、記錄人與時間由系統鎖定，僅可修改位置與摘要。",
    "whiteboard.project": "專案名稱",
    "whiteboard.reporter": "記錄人",
    "whiteboard.capturedAt": "拍攝／記錄時間",
    "whiteboard.sourceExif": "EXIF",
    "whiteboard.sourceUpload": "上傳時間",
    "whiteboard.location": "施工位置",
    "whiteboard.summary": "照片摘要",
    "whiteboard.enableToggle": "合成不遮擋電子小白板（附於照片下方）",
    "whiteboard.saving": "重新合成儲存中...",
    "whiteboard.saveSuccess": "已更新電子小白板",
    "comments.title": "工作記錄與討論",
    "comments.filter.all": "全部",
    "comments.filter.updates": "工作記錄",
    "comments.filter.comments": "討論與註記",
    "comments.badge.update": "工作記錄",
    "comments.badge.public": "公開討論",
    "comments.badge.internal": "內部註記",
    "comments.mode.public": "公開討論",
    "comments.mode.internal": "內部註記",
    "comments.mode.update": "工作記錄",
    "comments.internalWarning": "僅內部團隊可見，外部業主與承攬商無法檢視",
    "comments.placeholder.public": "輸入公開討論內容，輸入 @ 可標註人員...",
    "comments.placeholder.internal": "輸入僅內部團隊可見的註記，輸入 @ 可標註內部人員...",
    "comments.placeholder.update": "輸入現場最新一句話工作進度...",
    "comments.mentionHint": "輸入 @ 搜尋並標註人員（僅通知明確標註者）",
    "comments.submit.public": "送出公開討論",
    "comments.submit.internal": "新增內部註記（僅內部可見）",
    "comments.submit.update": "送出工作記錄",
    "comments.edit": "編輯",
    "comments.delete": "刪除",
    "comments.edited": "已編輯",
    "comments.save": "儲存",
    "comments.cancel": "取消",
    "comments.empty": "尚無紀錄",
    "comments.deleteConfirmTitle": "確認刪除此留言？",
    "comments.deleteConfirmDesc": "刪除後將不會顯示於時間軸中（系統將保留稽核紀錄）。",
    "comments.toast.publicCreated": "已新增公開討論",
    "comments.toast.internalCreated": "已新增內部註記",
    "comments.toast.updateCreated": "已新增工作記錄",
    "comments.toast.edited": "已更新留言",
    "comments.toast.deleted": "已刪除留言",
    "pdf.modalTitle": "匯出 PDF 報告",
    "pdf.exportBtn": "匯出 PDF",
    "pdf.previewBtn": "預覽並下載",
    "pdf.previewing": "開啟預覽中...",
    "pdf.weeklyBtn": "匯出週報 PDF",
    "pdf.exporting": "產出 PDF 中...",
    "pdf.exportSuccess": "PDF 報告已開始下載",
    "pdf.weeklyExportSuccess": "週報 PDF 已開始下載",
    "pdf.exportFailed": "PDF 匯出失敗",
    "pdf.modeLabel": "報告類型",
    "pdf.mode.progress": "進度報告",
    "pdf.mode.closure": "結案報告",
    "pdf.closureSignOffHint": "結案報告將附加四欄實體簽核欄（提報工程師 / 乙方承攬商 / 內部主管 / 甲方業主）。",
    "pdf.sectionsLabel": "包含區段",
    "pdf.section.basicInfo": "基本資訊",
    "pdf.section.floorplanPin": "平面圖位置標記",
    "pdf.section.watermarkedPhotos": "現場照片（含電子小白板）",
    "pdf.section.publicProgress": "公開工作進度",
    "pdf.section.auditLogs": "稽核紀錄（僅內部）",
    "bot.bindingTitle": "Bot 通知綁定",
    "bot.bound": "已綁定",
    "bot.unbound": "未綁定",
    "bot.generateCode": "產生 6 位數綁定碼",
    "bot.generateCodeShort": "產生綁定碼",
    "bot.notEnabled": "系統未啟用",
    "bot.configure": "前往設定",
    "bot.unbind": "解除綁定",
    "bot.generating": "產生中...",
    "bot.codeHint": "請於 10 分鐘內私訊 Telegram / LINE Bot 輸入此 6 位數綁定碼。",
    "mcp.viewAll": "查看全部 {count} 組連線",
    "bot.bindError": "產生綁定碼失敗",
    "bot.copy": "複製",
    "bot.copied": "已複製",
    "bot.cooldownRetry": "稍候重試",
    "bot.boundSuccessTitle": "Bot 綁定完成",
    "bot.boundSuccessMsg": "已成功綁定通知機器人，即日起可接收即時通知與互動。",
    "portal.title": "第三方案件通報與進度入口",
    "portal.roleBadge": "角色：第三方（受限）",
    "portal.subtitle": "僅提供缺失通報與授權範圍進度檢視；確認簽核、派工與結案由我方工程主管統一處理。",
    "portal.newReport": "＋ 缺失通報",
    "portal.stat.total": "授權範圍總案件",
    "portal.stat.open": "處理中",
    "portal.stat.closed": "已點交結案",
    "portal.listTitle": "授權進度清單（對外狀態）",
    "portal.searchPlaceholder": "搜尋案號或缺失描述...",
    "portal.backToPortal": "返回第三方進度入口",
    "common.language": "語言",
    "common.retry": "重試",
    "common.clear": "清除",
    "common.loading": "載入中...",
  },
  en: {
    "app.title": "Engineering Workflow & Progress Platform",
    "app.shortTitle": "Engineering Platform",
    "app.subtitle": "Construction Management System",
    "app.tagline": "Issue Tracking · Accountability · Handover",
    "nav.home": "Dashboard",
    "nav.cases": "Cases",
    "nav.handovers": "Handovers",
    "nav.tasks": "My Tasks",
    "nav.engineer": "Engineer",
    "nav.map": "Floorplan",
    "nav.report": "Quick Report",
    "nav.thirdParty": "Third-Party",
    "nav.admin": "Settings",
    "nav.flowHelp": "Workflow & Roles",
    "nav.feedback": "Feedback / Report Bug",
    "nav.more": "More",
    "nav.sectionMenu": "Menu",
    "nav.sectionAdmin": "System Admin",
    "nav.sectionOther": "Other",
    "nav.mainNavAria": "Main Navigation",
    "nav.moreAria": "More Features",
    "nav.sidebarExpand": "Expand sidebar",
    "nav.sidebarCollapse": "Collapse sidebar",
    "nav.sidebarResizeAria": "Resize sidebar width",
    "nav.sidebarResizeTitle": "Drag to resize, double-click to reset",
    "nav.adminUsers": "Users & Accounts",
    "nav.adminPermissions": "Roles & Permissions",
    "nav.adminLocations": "Zones & Locations",
    "nav.adminContractors": "Contractors",
    "nav.adminFeedback": "Feedback Log",
    "nav.adminKeys": "API Keys",
    "nav.thirdPartyWorkbench": "Handover Workbench",
    "theme.switchToLight": "Switch to light mode",
    "theme.switchToDark": "Switch to dark mode",
    "caseDetail.backToList": "Back to List",
    "caseDetail.moreActions": "More Actions",
    "caseDetail.stageExceptionTitle": "Stage Actions",
    "caseDetail.missingAfterPhotoCta": "Add After Photo",
    "caseDetail.actionDoneReturn": "Done — Back to List",
    "caseDetail.missingAfterPhotoToast": "Please upload an after photo first",
    "avatar.editTitle": "Edit Avatar",
    "avatar.editTriggerAria": "Edit profile avatar",
    "avatar.applyOverlay": "Use",
    "avatar.tapToApplyHint": "Tap avatar to apply",
    "avatar.toggleAccessories": "Accessories",
    "avatar.randomize": "Randomize",
    "avatar.resetDefault": "Reset to default",
    "avatar.prevCharacter": "Previous character",
    "avatar.nextCharacter": "Next character",
    "avatar.toastUpdated": "Avatar updated",
    "avatar.toastReset": "Reset to default avatar",
    "avatar.toastError": "Failed to update avatar",
    "nav.adminAutomation": "Automation & Bot",
    "automation.title": "Automation & Bot",
    "automation.desc": "Manage Bot digest schedules, anti-fatigue rules, default Micro-AI provider, and site rules.",
    "automation.tabBot": "Messaging Bot",
    "automation.tabAi": "AI Models & Routing",
    "automation.tabSkills": "AI Skill Library",
    "nav.experimentalMcpLlm": "MCP / LLM Integration",
    "nav.experimentalGroup": "Experiment Lab",
    "nav.adminAreas": "Area Codes & PDF/CAD",
    "nav.floorplanOverview": "Floorplan Overview",
    "experimental.badge": "Experiment Lab",
    "experimental.mcpLlm.title": "MCP / LLM Integration",
    "experimental.mcpLlm.desc": "Experimental page reserved for MCP / LLM integration features. Under development.",
    "experimental.emptyTitle": "Nothing here yet",
    "experimental.emptyDesc": "Future MCP / LLM features will be added on this page.",
    "auth.login": "Sign In",
    "auth.logout": "Log Out",
    "auth.signIn": "Sign In",
    "auth.signingIn": "Signing in...",
    "auth.prompt": "Enter your account and password",
    "auth.role.pm": "Engineering Manager",
    "auth.role.engineer": "Engineer",
    "auth.role.admin": "Admin",
    "auth.role.third_party": "Third Party",
    "auth.role.third_party_restricted": "Third Party (Restricted)",
    "auth.role.third_party_engineer": "Third Party (Engineer)",
    "auth.role.contractor": "Contractor",
    "case.contractorAccount": "Contractor Account (Optional)",
    "case.contractorAccountNone": "No linked account",
    "auth.account": "Account",
    "auth.accountPlaceholder": "Enter phone number or Email",
    "auth.password": "Password",
    "auth.passwordPlaceholder": "Enter password",
    "auth.rememberMe": "Remember me",
    "auth.forgotPassword": "Forgot password?",
    "auth.forgotPasswordTitle": "Forgot Password",
    "auth.forgotPasswordDesc": "Please contact your administrator to reset your password.",
    "auth.noAccount": "Don't have an account?",
    "auth.register": "Register",
    "auth.registerTitle": "Register Account",
    "auth.registerDesc": "Please contact your manager or system administrator to create a new account.",
    "auth.dialogConfirm": "Got it",
    "login.feat1.title": "1-Minute Field Reporting with Instant Photo Sync",
    "login.feat1.desc": "Field staff can capture site issues on mobile and sync directly to the cloud.",
    "login.feat2.title": "Traceable Status & Audit Trail, Clear Accountability",
    "login.feat2.desc": "Every status change is logged to ensure construction quality and contract compliance.",
    "login.feat3.title": "Smart Alerts & Blocker Warnings",
    "login.feat3.desc": "Automatically detects delay risks and notifies responsible engineers in time.",
    "login.externalDivider": "External / Third-Party Portal",
    "login.thirdPartyBtn": "Third-Party Portal Sign In",
    "login.thirdPartyHint": "Third-party access requires a project invite link or access code (use Quick Login below for dev testing).",
    "login.lineBtn": "Sign in with LINE (Coming Soon)",
    "login.quickLogin": "Dev Quick Login:",
    "login.footer": "v0.1 MVP · All actions are audit-logged",
    "status.pending_triage": "Pending Triage",
    "status.new": "New",
    "status.processing": "In Progress",
    "status.submitted": "Pending Review",
    "status.internally_closed": "Internally Closed",
    "status.externally_closed": "Closed",
    "status.merged": "Merged",
    "status.pending_dispatch": "Pending Dispatch",
    "status.in_progress": "In Progress",
    "status.blocked": "Blocked",
    "status.pending_verification": "Pending Verification",
    "status.returned": "Returned",
    "status.closed": "Closed",
    "status.voided": "Voided",
    "dash.title": "Manager Dashboard",
    "dash.today": "Today",
    "dash.pending": "Pending",
    "dash.emergency": "Urgent",
    "dash.overdue": "Overdue",
    "dash.open": "Open",
    "dash.unit": "",
    "dash.listView": "List View",
    "dash.mapView": "Floorplan View",
    "dash.refresh": "Refresh",
    "dash.refreshing": "Refreshing...",
    "dash.pipe.report": "Reported",
    "dash.pipe.dispatch": "Dispatch",
    "dash.pipe.fix": "Field Work",
    "dash.pipe.verify": "Verification",
    "dash.pipe.internalClose": "Internal Close",
    "dash.pipe.handover": "Handover",
    "dash.owner.reporter": "3rd Party / Eng",
    "dash.owner.pm": "Eng. Manager",
    "dash.owner.field": "Eng / Contractor",
    "dash.owner.pmReview": "Manager Review",
    "dash.owner.client": "Client Sign-off",
    "dash.filterResult": "Stage Filter",
    "dash.viewAllCases": "View all in Case List →",
    "dash.noCasesInStage": "No cases in this stage.",
    "cases.title": "Case List",
    "cases.clearFilters": "Clear Filters",
    "cases.createNew": "+ New Case",
    "cases.col.caseNo": "Case #",
    "cases.col.location": "Location",
    "cases.col.desc": "Description",
    "cases.col.status": "Status",
    "cases.col.trade": "Trade",
    "cases.col.priority": "Priority",
    "cases.col.engineer": "Engineer",
    "cases.col.dueDate": "Due Date",
    "cases.col.visibility": "Visibility",
    "cases.all": "All",
    "map.title": "Floorplan Progress Overview",
    "map.subtitle": "View open issues and handover progress by zone code and floor",
    "map.manageLocations": "Manage Zones",
    "map.selectedZone": "Selected Zone",
    "map.filterInList": "Filter in Case List →",
    "map.noOpen": "No open cases",
    "tasks.title": "My Tasks",
    "tasks.tab.overdue": "Overdue",
    "tasks.tab.today": "Today",
    "tasks.tab.returned": "Returned",
    "tasks.tab.stale": "Stale / Blocked",
    "tasks.tab.open": "All",
    "tasks.allEngineers": "All Engineers",
    "tasks.location": "Location",
    "tasks.searchPlaceholder": "Search case #, location, description, contractor...",
    "tasks.empty": "No pending tasks",
    "tasks.loading": "Loading tasks...",
    "tasks.reportFab": "Report",
    "tasks.reportDefect": "Report Issue",
    "tasks.emergency": "Urgent",
    "tasks.blocked": "Blocked",
    "tasks.missingAfterPhoto": "Missing after photo",
    "tasks.action.blocker": "Log Blocker",
    "tasks.action.upload": "Upload Photo",
    "tasks.action.submit": "Submit Review",
    "tasks.noDueDate": "No due date",
    "tasks.today": "Today",
    "tasks.overduePrefix": "Overdue",
    "tasks.remainPrefix": "Due in",
    "tasks.daysUnit": "d",
    "tasks.totalPrefix": "Total",
    "tasks.totalUnit": "tasks",
    "tasks.sort.location": "By Location",
    "tasks.sort.time": "By Due Date",
    "tasks.sort.priority": "By Priority",
    "report.title": "Quick Report",
    "report.back": "Back",
    "report.pickPhoto": "Take Photo or Choose from Gallery",
    "report.location": "Location",
    "report.mode.select": "Search Zone",
    "report.mode.unknown": "Unknown Code",
    "report.searchPlaceholder": "Click or type zone name / code (e.g. P018)...",
    "report.recent": "Recent",
    "report.change": "Change",
    "report.detailNote": "Detailed location note (optional)",
    "report.unknownBanner":
      "If the zone is not yet in the system or you don't know the code, describe the location (include drawing code if known). The Engineering Manager will map it later.",
    "report.description": "Issue Description",
    "report.descriptionPlaceholder": "Describe the issue briefly",
    "report.reporter": "Reported By",
    "report.moreFields": "Optional details (Urgency, Trade, Symptom)",
    "report.submit": "Submit",
    "report.submitting": "Submitting...",
    "photo.takeCamera": "Take Photo",
    "photo.pickGallery": "Choose from Gallery",
    "whiteboard.title": "Digital Whiteboard Info",
    "whiteboard.editBtn": "Whiteboard",
    "whiteboard.lockedHint": "Project, reporter, and timestamp are locked; only location and summary are editable.",
    "whiteboard.project": "Project",
    "whiteboard.reporter": "Reporter",
    "whiteboard.capturedAt": "Captured At",
    "whiteboard.sourceExif": "EXIF",
    "whiteboard.sourceUpload": "Upload Time",
    "whiteboard.location": "Location",
    "whiteboard.summary": "Summary",
    "whiteboard.enableToggle": "Append non-occluding digital whiteboard below photo",
    "whiteboard.saving": "Re-compositing & saving...",
    "whiteboard.saveSuccess": "Digital whiteboard updated",
    "comments.title": "Work Log & Discussion",
    "comments.filter.all": "All",
    "comments.filter.updates": "Work Log",
    "comments.filter.comments": "Comments & Notes",
    "comments.badge.update": "Work Log",
    "comments.badge.public": "Public",
    "comments.badge.internal": "Internal Note",
    "comments.mode.public": "Public Comment",
    "comments.mode.internal": "Internal Note",
    "comments.mode.update": "Work Log",
    "comments.internalWarning": "Internal team only — hidden from clients and contractors",
    "comments.placeholder.public": "Write a public comment, type @ to mention...",
    "comments.placeholder.internal": "Write an internal note, type @ to mention internal staff...",
    "comments.placeholder.update": "Enter a quick field progress update...",
    "comments.mentionHint": "Type @ to mention users (only mentioned users are notified)",
    "comments.submit.public": "Post Public Comment",
    "comments.submit.internal": "Add Internal Note (Internal Only)",
    "comments.submit.update": "Add Work Log",
    "comments.edit": "Edit",
    "comments.delete": "Delete",
    "comments.edited": "edited",
    "comments.save": "Save",
    "comments.cancel": "Cancel",
    "comments.empty": "No entries yet",
    "comments.deleteConfirmTitle": "Delete this comment?",
    "comments.deleteConfirmDesc": "It will be removed from the timeline while keeping an audit record.",
    "comments.toast.publicCreated": "Public comment posted",
    "comments.toast.internalCreated": "Internal note added",
    "comments.toast.updateCreated": "Work log added",
    "comments.toast.edited": "Comment updated",
    "comments.toast.deleted": "Comment deleted",
    "pdf.modalTitle": "Export PDF Report",
    "pdf.exportBtn": "Export PDF",
    "pdf.previewBtn": "Preview & Download",
    "pdf.previewing": "Opening preview...",
    "pdf.weeklyBtn": "Export Weekly PDF",
    "pdf.exporting": "Generating PDF...",
    "pdf.exportSuccess": "PDF report download started",
    "pdf.weeklyExportSuccess": "Weekly PDF download started",
    "pdf.exportFailed": "PDF export failed",
    "pdf.modeLabel": "Report Mode",
    "pdf.mode.progress": "Progress Report",
    "pdf.mode.closure": "Closure Report",
    "pdf.closureSignOffHint": "Closure reports append a 4-column sign-off grid (Engineer / Contractor / Manager / Client).",
    "pdf.sectionsLabel": "Included Sections",
    "pdf.section.basicInfo": "Basic Info",
    "pdf.section.floorplanPin": "Floorplan Pin",
    "pdf.section.watermarkedPhotos": "Watermarked Site Photos",
    "pdf.section.publicProgress": "Public Progress Updates",
    "pdf.section.auditLogs": "Audit Logs (Internal Only)",
    "bot.bindingTitle": "Bot Notification Binding",
    "bot.bound": "Bound",
    "bot.unbound": "Not Bound",
    "bot.generateCode": "Generate 6-Digit Code",
    "bot.generateCodeShort": "Generate Code",
    "bot.notEnabled": "Not Enabled",
    "bot.configure": "Configure",
    "bot.unbind": "Unbind",
    "bot.generating": "Generating...",
    "bot.codeHint": "DM this 6-digit code to the Telegram / LINE Bot within 10 minutes.",
    "mcp.viewAll": "View all {count} connections",
    "bot.bindError": "Failed to generate bind code",
    "bot.copy": "Copy",
    "bot.copied": "Copied",
    "bot.cooldownRetry": "Retry in",
    "bot.boundSuccessTitle": "Bot Connected",
    "bot.boundSuccessMsg": "Bot notification channel connected. You will now receive real-time alerts.",
    "portal.title": "Third-Party Issue & Progress Portal",
    "portal.roleBadge": "Role: Third Party (Restricted)",
    "portal.subtitle":
      "Report issues and track authorized progress. Approval, dispatch, and closure are handled by the Engineering Manager.",
    "portal.newReport": "+ Report Issue",
    "portal.stat.total": "Authorized Cases",
    "portal.stat.open": "In Progress",
    "portal.stat.closed": "Closed",
    "portal.listTitle": "Authorized Progress List (External)",
    "portal.searchPlaceholder": "Search case # or description...",
    "portal.backToPortal": "Back to Portal",
    "common.language": "Language",
    "common.retry": "Retry",
    "common.clear": "Clear",
    "common.loading": "Loading...",
  },
  vi: {
    "app.title": "Nền tảng Quản lý Tiến độ & Quy trình Công trình",
    "app.shortTitle": "Quản lý Công trình",
    "app.subtitle": "Hệ thống Quản lý Xây dựng",
    "app.tagline": "Theo dõi sự cố · Trách nhiệm · Nghiệm thu",
    "nav.home": "Tổng quan",
    "nav.cases": "Danh sách",
    "nav.handovers": "Bàn giao",
    "nav.tasks": "Nhiệm vụ của tôi",
    "nav.engineer": "Kỹ sư",
    "nav.map": "Mặt bằng",
    "nav.report": "Báo cáo nhanh",
    "nav.thirdParty": "Cổng bên thứ 3",
    "nav.admin": "Cài đặt",
    "nav.flowHelp": "Quy trình & Phân quyền",
    "nav.feedback": "Phản hồi / Báo lỗi",
    "nav.more": "Khác",
    "nav.sectionMenu": "Menu",
    "nav.sectionAdmin": "Quản trị hệ thống",
    "nav.sectionOther": "Khác",
    "nav.mainNavAria": "Điều hướng chính",
    "nav.moreAria": "Tính năng khác",
    "nav.sidebarExpand": "Mở rộng thanh bên",
    "nav.sidebarCollapse": "Thu gọn thanh bên",
    "nav.sidebarResizeAria": "Điều chỉnh chiều rộng thanh bên",
    "nav.sidebarResizeTitle": "Kéo để điều chỉnh, nhấp đúp để đặt lại",
    "nav.adminUsers": "Người dùng & Tài khoản",
    "nav.adminPermissions": "Quyền trang & Thao tác",
    "nav.adminLocations": "Khu vực & Vị trí",
    "nav.adminContractors": "Quản lý nhà thầu",
    "nav.adminFeedback": "Lịch sử phản hồi",
    "nav.adminKeys": "Cài đặt khóa",
    "nav.thirdPartyWorkbench": "Bàn giao công việc",
    "theme.switchToLight": "Chuyển sang chế độ sáng",
    "theme.switchToDark": "Chuyển sang chế độ tối",
    "caseDetail.backToList": "Quay lại danh sách",
    "caseDetail.moreActions": "Thêm thao tác",
    "caseDetail.stageExceptionTitle": "Thao tác giai đoạn",
    "caseDetail.missingAfterPhotoCta": "Bổ sung ảnh sau sửa chữa",
    "caseDetail.actionDoneReturn": "Hoàn tất — Quay lại danh sách",
    "caseDetail.missingAfterPhotoToast": "Vui lòng tải lên ảnh sau sửa chữa trước",
    "avatar.editTitle": "Chỉnh sửa ảnh đại diện",
    "avatar.editTriggerAria": "Chỉnh sửa ảnh đại diện cá nhân",
    "avatar.applyOverlay": "Sử dụng",
    "avatar.tapToApplyHint": "Nhấn vào ảnh đại diện để áp dụng",
    "avatar.toggleAccessories": "Phụ kiện",
    "avatar.randomize": "Ngẫu nhiên",
    "avatar.resetDefault": "Khôi phục mặc định",
    "avatar.prevCharacter": "Nhân vật trước",
    "avatar.nextCharacter": "Nhân vật tiếp theo",
    "avatar.toastUpdated": "Đã cập nhật ảnh đại diện",
    "avatar.toastReset": "Đã khôi phục ảnh đại diện mặc định",
    "avatar.toastError": "Cập nhật ảnh đại diện thất bại",
    "nav.adminAutomation": "Tự động hóa & Bot",
    "automation.title": "Tự động hóa & Bot",
    "automation.desc": "Quản lý lịch gửi Bot, quy tắc chống làm phiền, nhà cung cấp Micro-AI mặc định và quy tắc công trường.",
    "automation.tabBot": "Bot nhắn tin",
    "automation.tabAi": "Mô hình & Định tuyến AI",
    "automation.tabSkills": "Thư viện kỹ năng AI",
    "nav.experimentalMcpLlm": "Kết nối MCP / LLM",
    "nav.experimentalGroup": "Phòng thí nghiệm",
    "nav.adminAreas": "Mã khu vực & PDF/CAD",
    "nav.floorplanOverview": "Tổng quan Mặt bằng",
    "experimental.badge": "Phòng thí nghiệm",
    "experimental.mcpLlm.title": "Kết nối MCP / LLM",
    "experimental.mcpLlm.desc": "Trang thử nghiệm dành cho các tính năng kết nối MCP / LLM. Đang phát triển.",
    "experimental.emptyTitle": "Chưa có nội dung",
    "experimental.emptyDesc": "Các tính năng MCP / LLM trong tương lai sẽ được thêm vào trang này.",
    "auth.login": "Đăng nhập hệ thống",
    "auth.logout": "Đăng xuất",
    "auth.signIn": "Đăng nhập",
    "auth.signingIn": "Đang đăng nhập...",
    "auth.prompt": "Vui lòng nhập tài khoản và mật khẩu",
    "auth.role.pm": "Quản lý Kỹ thuật",
    "auth.role.engineer": "Kỹ sư",
    "auth.role.admin": "Quản trị viên",
    "auth.role.third_party": "Bên thứ ba",
    "auth.role.third_party_restricted": "Bên thứ ba (Giới hạn)",
    "auth.role.third_party_engineer": "Bên thứ ba (Kỹ sư)",
    "auth.role.contractor": "Nhà thầu",
    "case.contractorAccount": "Tài khoản nhà thầu (Tùy chọn)",
    "case.contractorAccountNone": "Không gắn tài khoản",
    "auth.account": "Tài khoản",
    "auth.accountPlaceholder": "Nhập số điện thoại hoặc Email",
    "auth.password": "Mật khẩu",
    "auth.passwordPlaceholder": "Nhập mật khẩu đăng nhập",
    "auth.rememberMe": "Ghi nhớ đăng nhập",
    "auth.forgotPassword": "Quên mật khẩu?",
    "auth.forgotPasswordTitle": "Quên mật khẩu",
    "auth.forgotPasswordDesc": "Vui lòng liên hệ quản trị viên để đặt lại mật khẩu mới.",
    "auth.noAccount": "Chưa có tài khoản?",
    "auth.register": "Đăng ký",
    "auth.registerTitle": "Đăng ký tài khoản",
    "auth.registerDesc": "Vui lòng liên hệ quản lý hoặc quản trị viên hệ thống để tạo tài khoản mới.",
    "auth.dialogConfirm": "Đã hiểu",
    "login.feat1.title": "Báo cáo hiện trường 1 phút, đồng bộ ảnh tức thì",
    "login.feat1.desc": "Nhân viên hiện trường ghi nhận tình trạng công trình nhanh qua di động và đồng bộ ngay.",
    "login.feat2.title": "Theo dõi trạng thái & lịch sử rõ ràng, minh bạch trách nhiệm",
    "login.feat2.desc": "Mọi thay đổi đều được lưu lịch sử đầy đủ, đảm bảo chất lượng và tuân thủ hợp đồng.",
    "login.feat3.title": "Cảnh báo thông minh & phát hiện vướng mắc kịp thời",
    "login.feat3.desc": "Hệ thống tự động phát hiện rủi ro trễ hạn và nhắc nhở người phụ trách xử lý.",
    "login.externalDivider": "Đơn vị ngoài / Cổng bên thứ ba",
    "login.thirdPartyBtn": "Đăng nhập Cổng bên thứ ba",
    "login.thirdPartyHint": "Truy cập bên thứ ba cần liên kết mời hoặc mã truy cập (dùng Đăng nhập nhanh bên dưới để thử nghiệm).",
    "login.lineBtn": "Đăng nhập bằng LINE (Sắp ra mắt)",
    "login.quickLogin": "Đăng nhập nhanh (Thử nghiệm):",
    "login.footer": "v0.1 MVP · Mọi thao tác đều được ghi nhật ký kiểm tra",
    "status.pending_triage": "Chờ phân loại",
    "status.new": "Mới tạo",
    "status.processing": "Đang xử lý",
    "status.submitted": "Chờ duyệt nội bộ",
    "status.internally_closed": "Đóng nội bộ",
    "status.externally_closed": "Đã nghiệm thu",
    "status.merged": "Đã gộp",
    "status.pending_dispatch": "Chờ phân công",
    "status.in_progress": "Đang xử lý",
    "status.blocked": "Đang vướng",
    "status.pending_verification": "Chờ xác minh",
    "status.returned": "Bị trả lại",
    "status.closed": "Đã đóng",
    "status.voided": "Đã hủy",
    "dash.title": "Trang chủ Quản lý",
    "dash.today": "Hôm nay",
    "dash.pending": "Chờ xử lý",
    "dash.emergency": "Khẩn cấp",
    "dash.overdue": "Quá hạn",
    "dash.open": "Chưa đóng",
    "dash.unit": "vụ",
    "dash.listView": "Danh sách",
    "dash.mapView": "Sơ đồ mặt bằng",
    "dash.refresh": "Làm mới",
    "dash.refreshing": "Đang cập nhật...",
    "dash.pipe.report": "Báo cáo lỗi",
    "dash.pipe.dispatch": "Phân công",
    "dash.pipe.fix": "Sửa chữa",
    "dash.pipe.verify": "Chờ duyệt",
    "dash.pipe.internalClose": "Đóng nội bộ",
    "dash.pipe.handover": "Nghiệm thu",
    "dash.owner.reporter": "Bên thứ 3 / Kỹ sư",
    "dash.owner.pm": "Quản lý Kỹ thuật",
    "dash.owner.field": "Kỹ sư / Nhà thầu",
    "dash.owner.pmReview": "Quản lý duyệt",
    "dash.owner.client": "Chủ đầu tư xác nhận",
    "dash.filterResult": "Kết quả lọc giai đoạn",
    "dash.viewAllCases": "Xem tất cả trong Danh sách →",
    "dash.noCasesInStage": "Hiện không có vụ việc ở giai đoạn này.",
    "cases.title": "Danh sách vụ việc",
    "cases.clearFilters": "Xóa bộ lọc",
    "cases.createNew": "+ Tạo vụ việc",
    "cases.col.caseNo": "Mã vụ việc",
    "cases.col.location": "Khu vực chính",
    "cases.col.desc": "Mô tả",
    "cases.col.status": "Trạng thái",
    "cases.col.trade": "Hạng mục",
    "cases.col.priority": "Ưu tiên",
    "cases.col.engineer": "Kỹ sư phụ trách",
    "cases.col.dueDate": "Hạn hoàn thành",
    "cases.col.visibility": "Phạm vi",
    "cases.all": "Tất cả",
    "map.title": "Tổng quan tiến độ Mặt bằng",
    "map.subtitle": "Xem phân bố sự cố và tiến độ nghiệm thu theo mã khu vực",
    "map.manageLocations": "Quản lý khu vực",
    "map.selectedZone": "Khu vực đã chọn",
    "map.filterInList": "Lọc trong danh sách →",
    "map.noOpen": "Hiện không có vụ việc chưa đóng",
    "tasks.title": "Nhiệm vụ của tôi",
    "tasks.tab.overdue": "Quá hạn",
    "tasks.tab.today": "Hôm nay",
    "tasks.tab.returned": "Bị trả lại",
    "tasks.tab.stale": "Cần kiểm tra",
    "tasks.tab.open": "Tất cả",
    "tasks.allEngineers": "Tất cả kỹ sư",
    "tasks.location": "Vị trí",
    "tasks.searchPlaceholder": "Tìm mã vụ việc, vị trí, mô tả, nhà thầu...",
    "tasks.empty": "Hiện không có nhiệm vụ",
    "tasks.loading": "Đang tải danh sách nhiệm vụ...",
    "tasks.reportFab": "Báo cáo",
    "tasks.reportDefect": "Báo cáo lỗi",
    "tasks.emergency": "Khẩn cấp",
    "tasks.blocked": "Đang vướng",
    "tasks.missingAfterPhoto": "Thiếu ảnh sau sửa chữa",
    "tasks.action.blocker": "Báo vướng mắc",
    "tasks.action.upload": "Tải ảnh lên",
    "tasks.action.submit": "Gửi duyệt",
    "tasks.noDueDate": "Chưa có hạn",
    "tasks.today": "Hôm nay",
    "tasks.overduePrefix": "Quá hạn",
    "tasks.remainPrefix": "Còn",
    "tasks.daysUnit": "ngày",
    "tasks.totalPrefix": "Tổng",
    "tasks.totalUnit": "nhiệm vụ",
    "tasks.sort.location": "Theo vị trí",
    "tasks.sort.time": "Theo thời gian",
    "tasks.sort.priority": "Theo ưu tiên",
    "report.title": "Báo cáo lỗi",
    "report.back": "Quay lại",
    "report.pickPhoto": "Chụp ảnh hoặc chọn từ thư viện",
    "report.location": "Vị trí",
    "report.mode.select": "Tìm khu vực",
    "report.mode.unknown": "Không rõ mã",
    "report.searchPlaceholder": "Chọn hoặc nhập tên / mã khu vực (VD: P018)...",
    "report.recent": "Gần đây",
    "report.change": "Đổi",
    "report.detailNote": "Ghi chú vị trí chi tiết (tùy chọn)",
    "report.unknownBanner":
      "Nếu khu vực chưa có trên hệ thống hoặc không rõ mã, hãy mô tả vị trí (kèm mã bản vẽ nếu có). Quản lý Kỹ thuật sẽ cập nhật sau.",
    "report.description": "Mô tả lỗi",
    "report.descriptionPlaceholder": "Mô tả ngắn gọn vấn đề",
    "report.reporter": "Bên báo cáo",
    "report.moreFields": "Bổ sung sau (Mức độ, Hạng mục, Hiện tượng)",
    "report.submit": "Gửi báo cáo",
    "report.submitting": "Đang gửi...",
    "photo.takeCamera": "Chụp ảnh",
    "photo.pickGallery": "Chọn từ thư viện",
    "whiteboard.title": "Bảng trắng điện tử",
    "whiteboard.editBtn": "Bảng trắng",
    "whiteboard.lockedHint": "Dự án, người ghi và thời gian bị khóa; chỉ sửa được vị trí và mô tả.",
    "whiteboard.project": "Dự án",
    "whiteboard.reporter": "Người ghi",
    "whiteboard.capturedAt": "Thời gian chụp",
    "whiteboard.sourceExif": "EXIF",
    "whiteboard.sourceUpload": "Thời gian tải lên",
    "whiteboard.location": "Vị trí",
    "whiteboard.summary": "Mô tả",
    "whiteboard.enableToggle": "Gắn bảng trắng điện tử bên dưới ảnh (không che ảnh)",
    "whiteboard.saving": "Đang lưu bảng trắng...",
    "whiteboard.saveSuccess": "Đã cập nhật bảng trắng điện tử",
    "comments.title": "Nhật ký & Thảo luận",
    "comments.filter.all": "Tất cả",
    "comments.filter.updates": "Nhật ký",
    "comments.filter.comments": "Thảo luận & Ghi chú",
    "comments.badge.update": "Nhật ký",
    "comments.badge.public": "Công khai",
    "comments.badge.internal": "Ghi chú nội bộ",
    "comments.mode.public": "Thảo luận công khai",
    "comments.mode.internal": "Ghi chú nội bộ",
    "comments.mode.update": "Nhật ký",
    "comments.internalWarning": "Chỉ nội bộ xem được — ẩn với chủ đầu tư và nhà thầu",
    "comments.placeholder.public": "Nhập bình luận công khai, gõ @ để gắn thẻ...",
    "comments.placeholder.internal": "Nhập ghi chú nội bộ, gõ @ để gắn thẻ nhân sự nội bộ...",
    "comments.placeholder.update": "Nhập nhanh tiến độ công việc tại hiện trường...",
    "comments.mentionHint": "Gõ @ để gắn thẻ (chỉ thông báo người được gắn thẻ)",
    "comments.submit.public": "Gửi bình luận công khai",
    "comments.submit.internal": "Thêm ghi chú nội bộ (Chỉ nội bộ)",
    "comments.submit.update": "Thêm nhật ký",
    "comments.edit": "Sửa",
    "comments.delete": "Xóa",
    "comments.edited": "đã sửa",
    "comments.save": "Lưu",
    "comments.cancel": "Hủy",
    "comments.empty": "Chưa có dữ liệu",
    "comments.deleteConfirmTitle": "Xác nhận xóa bình luận?",
    "comments.deleteConfirmDesc": "Bình luận sẽ ẩn khỏi dòng thời gian nhưng vẫn lưu lịch sử kiểm tra.",
    "comments.toast.publicCreated": "Đã gửi bình luận công khai",
    "comments.toast.internalCreated": "Đã thêm ghi chú nội bộ",
    "comments.toast.updateCreated": "Đã thêm nhật ký",
    "comments.toast.edited": "Đã cập nhật bình luận",
    "comments.toast.deleted": "Đã xóa bình luận",
    "pdf.modalTitle": "Xuất báo cáo PDF",
    "pdf.exportBtn": "Xuất PDF",
    "pdf.previewBtn": "Xem trước & Tải xuống",
    "pdf.previewing": "Đang mở bản xem trước...",
    "pdf.weeklyBtn": "Xuất PDF tuần",
    "pdf.exporting": "Đang tạo PDF...",
    "pdf.exportSuccess": "Đã bắt đầu tải báo cáo PDF",
    "pdf.weeklyExportSuccess": "Đã bắt đầu tải PDF tuần",
    "pdf.exportFailed": "Xuất PDF thất bại",
    "pdf.modeLabel": "Loại báo cáo",
    "pdf.mode.progress": "Báo cáo tiến độ",
    "pdf.mode.closure": "Báo cáo đóng vụ việc",
    "pdf.closureSignOffHint": "Báo cáo đóng kèm bảng ký 4 cột (Kỹ sư / Nhà thầu / Quản lý / Chủ đầu tư).",
    "pdf.sectionsLabel": "Mục bao gồm",
    "pdf.section.basicInfo": "Thông tin cơ bản",
    "pdf.section.floorplanPin": "Vị trí mặt bằng",
    "pdf.section.watermarkedPhotos": "Ảnh hiện trường (có bảng trắng)",
    "pdf.section.publicProgress": "Tiến độ công khai",
    "pdf.section.auditLogs": "Nhật ký kiểm tra (Nội bộ)",
    "bot.bindingTitle": "Liên kết Bot thông báo",
    "bot.bound": "Đã liên kết",
    "bot.unbound": "Chưa liên kết",
    "bot.generateCode": "Tạo mã 6 số",
    "bot.generateCodeShort": "Tạo mã liên kết",
    "bot.notEnabled": "Chưa kích hoạt",
    "bot.configure": "Cài đặt",
    "bot.unbind": "Hủy liên kết",
    "bot.generating": "Đang tạo...",
    "bot.codeHint": "Gửi mã 6 số này cho Telegram / LINE Bot trong vòng 10 phút.",
    "mcp.viewAll": "Xem tất cả {count} kết nối",
    "bot.bindError": "Tạo mã liên kết thất bại",
    "bot.copy": "Sao chép",
    "bot.copied": "Đã sao chép",
    "bot.cooldownRetry": "Thử lại sau",
    "bot.boundSuccessTitle": "Đã liên kết Bot",
    "bot.boundSuccessMsg": "Đã liên kết kênh thông báo Bot thành công.",
    "portal.title": "Cổng Báo cáo & Theo dõi Bên thứ ba",
    "portal.roleBadge": "Vai trò: Bên thứ ba (Giới hạn)",
    "portal.subtitle":
      "Chỉ hỗ trợ báo cáo lỗi và xem tiến độ được ủy quyền; duyệt và đóng vụ việc do Quản lý Kỹ thuật xử lý.",
    "portal.newReport": "+ Báo cáo lỗi",
    "portal.stat.total": "Tổng số vụ việc",
    "portal.stat.open": "Đang xử lý",
    "portal.stat.closed": "Đã nghiệm thu",
    "portal.listTitle": "Danh sách tiến độ được ủy quyền",
    "portal.searchPlaceholder": "Tìm mã vụ việc hoặc mô tả...",
    "portal.backToPortal": "Quay lại cổng bên thứ ba",
    "common.language": "Ngôn ngữ",
    "common.retry": "Thử lại",
    "common.clear": "Xóa",
    "common.loading": "Đang tải...",
  },
};

interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "zh-TW",
  setLocale: () => {},
  t: (k) => k,
});

function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "zh-TW" || saved === "en" || saved === "vi") return saved;
  } catch {
    /* noop */
  }
  return "zh-TW";
}

const originalTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, { placeholder?: string; title?: string }>();

function shouldSkipElement(el: Element | null): boolean {
  if (!el) return true;
  const tag = el.tagName;
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || tag === "CODE" || tag === "PRE") {
    return true;
  }
  if (el.classList?.contains("material-symbols-outlined")) return true;
  if (el.hasAttribute("data-no-i18n")) return true;
  return false;
}

function applyLocaleToSubtree(root: Node, locale: Locale) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.currentNode;
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text;
      const parent = textNode.parentElement;
      if (!shouldSkipElement(parent)) {
        const cur = textNode.nodeValue ?? "";
        if (cur.trim()) {
          let orig = originalTextMap.get(textNode);
          if (orig === undefined) {
            // Only record original when it actually matches a known static UI phrase
            if (
              /[\u4e00-\u9fff]/.test(cur) &&
              (translateUiString(cur, "en") !== cur || translateUiString(cur, "vi") !== cur)
            ) {
              orig = cur;
              originalTextMap.set(textNode, orig);
            }
          }
          if (orig !== undefined) {
            const target = translateUiString(orig, locale);
            if (textNode.nodeValue !== target) {
              textNode.nodeValue = target;
            }
          }
        }
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (!shouldSkipElement(el)) {
        const ph = el.getAttribute("placeholder");
        if (ph !== null) {
          const rec = originalAttrMap.get(el) ?? {};
          if (rec.placeholder === undefined && /[\u4e00-\u9fff]/.test(ph)) {
            rec.placeholder = ph;
            originalAttrMap.set(el, rec);
          }
          if (rec.placeholder !== undefined) {
            const nextPh = translateUiString(rec.placeholder, locale);
            if (ph !== nextPh) el.setAttribute("placeholder", nextPh);
          }
        }
      }
    }
    node = walker.nextNode();
  }
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* noop */
    }
  };

  useEffect(() => {
    document.documentElement.lang = locale;
    applyLocaleToSubtree(document.body, locale);

    if (locale === "zh-TW") return;

    let rafId = 0;
    const observer = new MutationObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        applyLocaleToSubtree(document.body, locale);
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [locale]);

  const t = (key: string) => MESSAGES[locale][key] ?? MESSAGES["zh-TW"][key] ?? key;

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageSwitcher({
  compact = false,
  placement = "bottom",
}: {
  compact?: boolean;
  placement?: "top" | "bottom";
}) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const current = LOCALE_OPTIONS.find((o) => o.code === locale) ?? LOCALE_OPTIONS[0];
  const placementClass = placement === "top" ? "bottom-full mb-1.5" : "mt-1.5";

  return (
    <div ref={ref} data-no-i18n className="relative inline-block">
      <button
        type="button"
        aria-label={t("common.language")}
        aria-expanded={open}
        onClick={() => {
          if (!open && ref.current) {
            const rect = ref.current.getBoundingClientRect();
            setAlignRight(window.innerWidth - rect.left < 160);
          }
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center justify-center gap-1.5 border border-border bg-surface px-2.5 text-xs font-normal text-ink hover:border-primary/50 hover:bg-surface-muted/40 transition-colors cursor-pointer ${
          compact ? "rounded-2xl md:rounded-xl min-h-11 min-w-11 md:min-h-0 md:min-w-0 md:h-8" : "rounded-xl h-8"
        }`}
      >
        <span className="material-symbols-outlined !text-[14px] leading-none text-primary shrink-0 inline-flex items-center">
          language
        </span>
        <span className="text-xs font-normal leading-none whitespace-nowrap">
          {compact ? current.short : current.label}
        </span>
        <span className="material-symbols-outlined !text-[14px] leading-none text-ink-muted shrink-0 inline-flex items-center">
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${alignRight ? "right-0" : "left-0"} ${placementClass} w-36 rounded-2xl border border-border bg-surface shadow-lg py-1 z-50 overflow-hidden`}
        >
          {LOCALE_OPTIONS.map((opt) => {
            const active = opt.code === locale;
            return (
              <button
                key={opt.code}
                type="button"
                role="menuitem"
                onClick={() => {
                  setLocale(opt.code);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors ${
                  active
                    ? "bg-primary-light text-primary font-semibold"
                    : "text-ink hover:bg-surface-muted"
                }`}
              >
                <span>{opt.label}</span>
                {active && (
                  <span className="material-symbols-outlined text-[15px] text-primary">check</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
