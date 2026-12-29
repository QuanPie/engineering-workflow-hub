export const AVATAR_CHARACTER_IDS = [
  "turtle",
  "seal",
  "crab",
  "blob",
  "cat",
  "duck",
] as const;

export const AVATAR_ACCESSORY_IDS = [
  "none",
  "hardhat",
  "tie",
  "detective",
  "glasses_pad",
  "coffee",
  "beret",
  "goggles",
  "party_hat",
  "sunglasses",
] as const;

export const AVATAR_BG_TOKENS = [
  "sky",
  "cloud",
  "lavender",
  "blush",
  "peach",
  "butter",
  "sage",
  "mint",
  "slate",
  "charcoal",
] as const;

export type AvatarCharacterId = (typeof AVATAR_CHARACTER_IDS)[number];
export type AvatarAccessoryId = (typeof AVATAR_ACCESSORY_IDS)[number];
export type AvatarBgToken = (typeof AVATAR_BG_TOKENS)[number];

export interface AvatarConfig {
  mode: "preset";
  characterId: AvatarCharacterId;
  accessoryId: AvatarAccessoryId;
  bgToken: AvatarBgToken;
}

const CHARACTER_SET = new Set<string>(AVATAR_CHARACTER_IDS);
const ACCESSORY_SET = new Set<string>(AVATAR_ACCESSORY_IDS);
const BG_TOKEN_SET = new Set<string>(AVATAR_BG_TOKENS);

export function validateAvatarConfigInput(
  input: unknown,
): { ok: true; value: AvatarConfig | null } | { ok: false; message: string } {
  if (input === null) return { ok: true, value: null };
  if (typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, message: "頭像設定格式不正確" };
  }
  const obj = input as Record<string, unknown>;
  if (obj.mode !== "preset") {
    return { ok: false, message: "不支援的頭像模式" };
  }
  if (typeof obj.characterId !== "string" || !CHARACTER_SET.has(obj.characterId)) {
    return { ok: false, message: "不合法的角色代碼" };
  }
  if (typeof obj.accessoryId !== "string" || !ACCESSORY_SET.has(obj.accessoryId)) {
    return { ok: false, message: "不合法的配件代碼" };
  }
  if (typeof obj.bgToken !== "string" || !BG_TOKEN_SET.has(obj.bgToken)) {
    return { ok: false, message: "不合法的背景色票" };
  }
  return {
    ok: true,
    value: {
      mode: "preset",
      characterId: obj.characterId as AvatarCharacterId,
      accessoryId: obj.accessoryId as AvatarAccessoryId,
      bgToken: obj.bgToken as AvatarBgToken,
    },
  };
}

export function parseAvatarConfigJson(raw: string | null | undefined): AvatarConfig | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    const res = validateAvatarConfigInput(parsed);
    return res.ok ? res.value : null;
  } catch {
    return null;
  }
}
