export type AiSkillScope = "all" | "photo_prefill" | "case_field_assist" | "mcp";

export interface BuiltinAiSkillDef {
  builtin_key: string;
  id: string;
  name: string;
  description: string;
  scope: AiSkillScope;
  trade_id: string | null;
  content: string;
  priority: number;
}

export const BUILTIN_AI_SKILLS: readonly BuiltinAiSkillDef[] = [
  {
    builtin_key: "builtin_site_common_terminology",
    id: "aisk_builtin_common",
    name: "共通工地缺失描述與專業術語規範",
    description: "所有 AI 辨識、PM 建議與 MCP 分析皆適用的台灣營建用語與缺失描述基準。",
    scope: "all",
    trade_id: null,
    priority: 200,
    content: [
      "- 描述缺失時優先交代「位置特徵 → 現象 → 影響範圍」，避免空泛形容詞（如「看起來怪怪的」、「需要處理」）。",
      "- 一律使用台灣繁體中文與營建現場慣用語：磁磚、空心、批土、油漆、矽利康、管線／配管、配電盤、天花板、樓板、水泥粉光、品質、承攬商、檢查／確認。",
      "- 避免使用簡體字或非台灣慣用語（如：空鼓、膩子、玻璃膠、管道、配電箱、吊頂、抹灰、質量、施工方、排查）。",
      "- 若涉及安全或影響後續工序（如漏水、裸露電線、結構裂縫），明確標註風險重點。",
    ].join("\n"),
  },
  {
    builtin_key: "builtin_photo_prefill_core",
    id: "aisk_builtin_photo",
    name: "拍照瑕疵判讀與工種建議原則",
    description: "上傳現場照片進行 AI 預填時套用，避免憑空捏造不可見項目並區分表面污染與滲水／剝落。",
    scope: "photo_prefill",
    trade_id: null,
    priority: 150,
    content: [
      "- 僅根據照片中清楚可見的事實描述，切勿推測照片外或被遮擋的管線、尺寸與隱蔽結構。",
      "- 區分「表面污染／灰塵」與「滲水／水痕／壁癌／油漆剝落」：無明顯變色膨拱或水珠時，勿直接判定為漏水。",
      "- 磁磚接縫溢膠、殘膠或收邊毛邊偏向「收尾整理不良」；缺角、裂紋、空心脫落偏向「破損」。",
      "- 若光線不足、失焦或無法辨識工種與現象，對應欄位請回傳 null，不要硬猜。",
    ].join("\n"),
  },
  {
    builtin_key: "builtin_case_field_assist_core",
    id: "aisk_builtin_assist",
    name: "PM 缺失欄位整理與派工優先序原則",
    description: "PM 審查單一案件與產生改善方法草稿時套用，協助判斷優先級與責任工種。",
    scope: "case_field_assist",
    trade_id: null,
    priority: 150,
    content: [
      "- 優先級建議：影響安全、持續漏水／跳電、或阻斷即將進行之點交與關鍵工序者建議 urgent；一般收尾與外觀缺失建議 general；純清潔或非急迫微調建議 low。",
      "- 改善方法草稿請列出 1–2 項可執行的現場工序步驟（例如：先確認水源並止漏 → 乾燥後重新批土打磨補漆），便於直接派給承攬商。",
      "- 若疑似重複案件數大於 0，於 rationale 提醒 PM 先核對是否同區域／同設備之重複報修，再決定是否合併。",
      "- 所有分類欄位必須嚴格對齊允許工種與現象清單，不確定時填 null。",
    ].join("\n"),
  },
  {
    builtin_key: "builtin_mcp_site_review_core",
    id: "aisk_builtin_mcp",
    name: "外部 AI 跨案盤點、查重與派工分群原則",
    description: "透過 MCP 進行多案件彙整、進場派工規劃與重複風險盤點時套用。",
    scope: "mcp",
    trade_id: null,
    priority: 150,
    content: [
      "- 規劃派工或進場順序時，優先結合樓層／區域動線與同承攬商／同工種案件，避免重複叫工與跨層折返。",
      "- 盤點風險時，優先標示：高信心疑似重複（score >= 85）、逾期未結案、卡關中與點交前急迫項目。",
      "- 回答結論時請保留實際案號（case_no）與狀態依據，不可虛構未出現在工具結果中的案件或日期。",
      "- 如需進一步判斷特定工種之實務條件，先查閱對應技能目錄（index），再按 skill_ids 載入內容。",
    ].join("\n"),
  },
];

export const BUILTIN_AI_SKILLS_BY_KEY = new Map<string, BuiltinAiSkillDef>(
  BUILTIN_AI_SKILLS.map((s) => [s.builtin_key, s]),
);
