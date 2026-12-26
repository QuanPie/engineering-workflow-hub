import { db } from "../db.js";

export type TaxonomyDimension = "trade" | "symptom" | "cause";

export const DEFAULT_TRADES = [
  "水",
  "配電",
  "電通訊",
  "空調",
  "消防",
  "土水",
  "裝修",
  "清潔",
  "設備",
  "其他",
] as const;

export const DEFAULT_SYMPTOMS = [
  "漏水",
  "功能異常",
  "破損",
  "收尾整理不良",
  "未施作／遺漏",
  "其他",
] as const;

export const DEFAULT_CAUSES = [
  "施工不良",
  "工序配合",
  "二次破壞",
  "變更",
  "材料或設備問題",
  "其他",
] as const;

export interface ActiveTaxonomy {
  trades: string[];
  symptoms: string[];
  causes: string[];
  lookup: Record<TaxonomyDimension, Map<string, string>>;
}

function buildDimension(
  rows: Array<{ id: string; name: string }>,
  defaults: readonly string[],
): { labels: string[]; map: Map<string, string> } {
  const map = new Map<string, string>();
  if (rows.length > 0) {
    const labels: string[] = [];
    for (const r of rows) {
      const name = r.name.trim();
      if (!name) continue;
      if (!labels.includes(name)) labels.push(name);
      map.set(name, name);
      if (r.id.trim()) map.set(r.id.trim(), name);
    }
    if (labels.length > 0) return { labels, map };
  }
  const labels = [...defaults];
  for (const name of labels) map.set(name, name);
  return { labels, map };
}

export function getActiveTaxonomy(): ActiveTaxonomy {
  const rows = db
    .prepare("SELECT id, dimension, name FROM classifications WHERE active = 1 ORDER BY name")
    .all() as Array<{ id: string; dimension: string; name: string }>;

  const byDim: Record<TaxonomyDimension, Array<{ id: string; name: string }>> = {
    trade: [],
    symptom: [],
    cause: [],
  };
  for (const r of rows) {
    if (r.dimension === "trade" || r.dimension === "symptom" || r.dimension === "cause") {
      byDim[r.dimension].push({ id: r.id, name: r.name });
    }
  }

  const trades = buildDimension(byDim.trade, DEFAULT_TRADES);
  const symptoms = buildDimension(byDim.symptom, DEFAULT_SYMPTOMS);
  const causes = buildDimension(byDim.cause, DEFAULT_CAUSES);

  return {
    trades: trades.labels,
    symptoms: symptoms.labels,
    causes: causes.labels,
    lookup: {
      trade: trades.map,
      symptom: symptoms.map,
      cause: causes.map,
    },
  };
}

export function validateTaxonomyValue(
  dimension: TaxonomyDimension,
  candidate: unknown,
  taxonomy?: ActiveTaxonomy,
): string | null {
  if (typeof candidate !== "string") return null;
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  const tax = taxonomy ?? getActiveTaxonomy();
  return tax.lookup[dimension].get(trimmed) ?? null;
}

export function validatePriorityValue(candidate: unknown): "urgent" | "general" | "low" | null {
  if (typeof candidate !== "string") return null;
  const norm = candidate.trim().toLowerCase();
  if (norm === "urgent" || norm === "general" || norm === "low") return norm;
  return null;
}
