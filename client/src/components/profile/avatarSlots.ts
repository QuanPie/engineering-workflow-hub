export type AvatarCategory = "character" | "accessory" | "handheld" | "expression" | "color";

export interface AvatarSlot {
  id: string;
  code: string;
  label: string;
  imageSrc?: string;
  /** Swatch fill for color slots (data, not a theme surface color). */
  color?: string;
  /** Readable foreground on top of `color` (picker chip / tile placeholder). */
  onColor?: string;
}

export interface AvatarSelection {
  character: string;
  accessory: string | null;
  handheld: string | null;
  expression: string | null;
  color: string | null;
}

const SLOT_COUNT = 10;
const STORAGE_PREFIX = "eng_profile_avatar:";

function makeSlots(prefix: string, codePrefix: string, labelPrefix: string): AvatarSlot[] {
  return Array.from({ length: SLOT_COUNT }, (_, idx) => {
    const num = String(idx + 1).padStart(2, "0");
    return {
      id: `${prefix}-${num}`,
      code: `${codePrefix}${idx + 1}`,
      label: `${labelPrefix} ${idx + 1}`,
    };
  });
}

export const CHARACTER_SLOTS: readonly AvatarSlot[] = makeSlots("char", "C", "角色");
export const ACCESSORY_SLOTS: readonly AvatarSlot[] = makeSlots("acc", "A", "配飾");
export const HANDHELD_SLOTS: readonly AvatarSlot[] = makeSlots("held", "H", "手持");
export const EXPRESSION_SLOTS: readonly AvatarSlot[] = makeSlots("expr", "E", "表情");

/** 10 swatches sized for >=4.5:1 code text (700-level shades, dark text on yellow). */
const COLOR_PALETTE: readonly { name: string; color: string; onColor: string }[] = [
  { name: "紅", color: "#DC2626", onColor: "#FFFFFF" },
  { name: "橙", color: "#C2410C", onColor: "#FFFFFF" },
  { name: "黃", color: "#EAB308", onColor: "#422006" },
  { name: "綠", color: "#15803D", onColor: "#FFFFFF" },
  { name: "青", color: "#0E7490", onColor: "#FFFFFF" },
  { name: "藍", color: "#2563EB", onColor: "#FFFFFF" },
  { name: "紫", color: "#7C3AED", onColor: "#FFFFFF" },
  { name: "粉", color: "#DB2777", onColor: "#FFFFFF" },
  { name: "棕", color: "#92400E", onColor: "#FFFFFF" },
  { name: "灰", color: "#475569", onColor: "#FFFFFF" },
];

export const COLOR_SLOTS: readonly AvatarSlot[] = COLOR_PALETTE.map((entry, idx) => {
  const num = String(idx + 1).padStart(2, "0");
  return {
    id: `color-${num}`,
    code: `K${idx + 1}`,
    label: `背景色 ${idx + 1} ${entry.name}`,
    color: entry.color,
    onColor: entry.onColor,
  };
});

export const AVATAR_SLOTS_BY_CATEGORY: Record<AvatarCategory, readonly AvatarSlot[]> = {
  character: CHARACTER_SLOTS,
  accessory: ACCESSORY_SLOTS,
  handheld: HANDHELD_SLOTS,
  expression: EXPRESSION_SLOTS,
  color: COLOR_SLOTS,
};

export const DEFAULT_AVATAR: AvatarSelection = {
  character: CHARACTER_SLOTS[0].id,
  accessory: null,
  handheld: null,
  expression: null,
  color: null,
};

export function findSlot(category: AvatarCategory, id: string | null): AvatarSlot | undefined {
  if (!id) return undefined;
  return AVATAR_SLOTS_BY_CATEGORY[category].find((s) => s.id === id);
}

export function getSavedAvatar(actor: string): AvatarSelection {
  if (!actor || typeof localStorage === "undefined") return DEFAULT_AVATAR;
  const raw = localStorage.getItem(`${STORAGE_PREFIX}${actor}`);
  if (!raw) return DEFAULT_AVATAR;
  try {
    const parsed = JSON.parse(raw) as Partial<AvatarSelection>;
    return {
      character: findSlot("character", parsed.character ?? null)?.id ?? DEFAULT_AVATAR.character,
      accessory: findSlot("accessory", parsed.accessory ?? null)?.id ?? null,
      handheld: findSlot("handheld", parsed.handheld ?? null)?.id ?? null,
      expression: findSlot("expression", parsed.expression ?? null)?.id ?? null,
      color: findSlot("color", parsed.color ?? null)?.id ?? null,
    };
  } catch {
    return DEFAULT_AVATAR;
  }
}

/** One random pick per category; optional layers may roll "none". */
export function randomAvatarSelection(): AvatarSelection {
  const pickSlot = (category: AvatarCategory): string => {
    const slots = AVATAR_SLOTS_BY_CATEGORY[category];
    return slots[Math.floor(Math.random() * slots.length)].id;
  };
  const pickOptional = (category: AvatarCategory, noneChance: number): string | null =>
    Math.random() < noneChance ? null : pickSlot(category);

  return {
    character: pickSlot("character"),
    accessory: pickOptional("accessory", 0.5),
    handheld: pickOptional("handheld", 0.5),
    expression: pickOptional("expression", 0.5),
    color: pickOptional("color", 0.25),
  };
}

export function saveAvatar(actor: string, selection: AvatarSelection): void {
  if (!actor || typeof localStorage === "undefined") return;
  localStorage.setItem(`${STORAGE_PREFIX}${actor}`, JSON.stringify(selection));
}
