export const AVATAR_ASSET_MODE: "placeholder" | "image" = "placeholder";

export const AVATAR_CHARACTERS = [
  { id: "turtle", label: "烏龜" },
  { id: "seal", label: "海豹" },
  { id: "crab", label: "螃蟹" },
  { id: "blob", label: "圓球精靈" },
  { id: "cat", label: "小貓" },
  { id: "duck", label: "小鴨" },
] as const;

export const AVATAR_ACCESSORIES = [
  { id: "none", label: "無配件" },
  { id: "hardhat", label: "黃色安全帽" },
  { id: "tie", label: "紅色領帶" },
  { id: "detective", label: "偵探帽" },
  { id: "glasses_pad", label: "眼鏡與藍圖" },
  { id: "coffee", label: "咖啡杯" },
  { id: "beret", label: "畫家帽" },
  { id: "goggles", label: "護目鏡" },
  { id: "party_hat", label: "派對帽" },
  { id: "sunglasses", label: "墨鏡" },
] as const;

export const AVATAR_BG_TOKENS = [
  { id: "sky", label: "晴空藍", cssVar: "var(--avatar-bg-sky)", darkText: true },
  { id: "cloud", label: "霧白", cssVar: "var(--avatar-bg-cloud)", darkText: true },
  { id: "lavender", label: "薰衣草紫", cssVar: "var(--avatar-bg-lavender)", darkText: true },
  { id: "blush", label: "櫻花粉", cssVar: "var(--avatar-bg-blush)", darkText: true },
  { id: "peach", label: "杏桃橘", cssVar: "var(--avatar-bg-peach)", darkText: true },
  { id: "butter", label: "奶油黃", cssVar: "var(--avatar-bg-butter)", darkText: true },
  { id: "sage", label: "鼠尾草綠", cssVar: "var(--avatar-bg-sage)", darkText: true },
  { id: "mint", label: "薄荷青", cssVar: "var(--avatar-bg-mint)", darkText: true },
  { id: "slate", label: "灰藍", cssVar: "var(--avatar-bg-slate)", darkText: true },
  { id: "charcoal", label: "石墨深灰", cssVar: "var(--avatar-bg-charcoal)", darkText: false },
] as const;

export type AvatarCharacterId = (typeof AVATAR_CHARACTERS)[number]["id"];
export type AvatarAccessoryId = (typeof AVATAR_ACCESSORIES)[number]["id"];
export type AvatarBgToken = (typeof AVATAR_BG_TOKENS)[number]["id"];

export interface AvatarConfig {
  mode: "preset";
  characterId: AvatarCharacterId;
  accessoryId: AvatarAccessoryId;
  bgToken: AvatarBgToken;
}

const CHARACTER_SET = new Set<string>(AVATAR_CHARACTERS.map((c) => c.id));
const ACCESSORY_SET = new Set<string>(AVATAR_ACCESSORIES.map((a) => a.id));
const BG_MAP = new Map<string, (typeof AVATAR_BG_TOKENS)[number]>(
  AVATAR_BG_TOKENS.map((b) => [b.id, b]),
);

export const DEFAULT_PICKER_AVATAR: AvatarConfig = {
  mode: "preset",
  characterId: "turtle",
  accessoryId: "none",
  bgToken: "sky",
};

export function isValidAvatarConfig(value: unknown): value is AvatarConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.mode === "preset" &&
    typeof obj.characterId === "string" &&
    CHARACTER_SET.has(obj.characterId) &&
    typeof obj.accessoryId === "string" &&
    ACCESSORY_SET.has(obj.accessoryId) &&
    typeof obj.bgToken === "string" &&
    BG_MAP.has(obj.bgToken)
  );
}

export function getAvatarBgVar(bgToken: AvatarBgToken): string {
  return BG_MAP.get(bgToken)?.cssVar ?? "var(--avatar-bg-sky)";
}

export function getAvatarImageUrl(
  characterId: AvatarCharacterId,
  accessoryId: AvatarAccessoryId,
): string {
  return `/avatars/${characterId}/${accessoryId}.webp`;
}

export function avatarConfigsEqual(a: AvatarConfig | null, b: AvatarConfig | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.mode === b.mode &&
    a.characterId === b.characterId &&
    a.accessoryId === b.accessoryId &&
    a.bgToken === b.bgToken
  );
}

export function randomAvatarConfig(): AvatarConfig {
  const char = AVATAR_CHARACTERS[Math.floor(Math.random() * AVATAR_CHARACTERS.length)].id;
  const acc = AVATAR_ACCESSORIES[Math.floor(Math.random() * AVATAR_ACCESSORIES.length)].id;
  const bg = AVATAR_BG_TOKENS[Math.floor(Math.random() * AVATAR_BG_TOKENS.length)].id;
  return { mode: "preset", characterId: char, accessoryId: acc, bgToken: bg };
}

export function getFallbackBgToken(seed: string | null | undefined): AvatarBgToken {
  const text = (seed ?? "").trim();
  if (!text) return "slate";
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  const pool = AVATAR_BG_TOKENS.filter((b) => b.id !== "cloud" && b.id !== "charcoal");
  return pool[hash % pool.length].id;
}

export function getInitials(name?: string | null, actorId?: string | null): string {
  const raw = (name || actorId || "?").trim();
  if (!raw) return "?";
  // CJK names: show up to 2 characters; Latin/login ids: up to 2 uppercase letters.
  if (/[\u4e00-\u9fff]/.test(raw)) {
    const clean = raw.replace(/\s+/g, "");
    return clean.length <= 2 ? clean : clean.slice(-2);
  }
  const base = raw.split("@")[0].replace(/[^a-zA-Z0-9\s._-]/g, "");
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return base.slice(0, 2).toUpperCase() || "?";
}
