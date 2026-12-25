import { FabricObject, Group, IText, Line, Triangle } from "fabric";

export interface PhotoAnnotationData {
  annotations: Array<Record<string, unknown>>;
  fabricJson?: Record<string, unknown>;
  annotatedDataUrl?: string;
  includeMetaOverlay: boolean;
  capturedAt?: string;
  locationCode?: string;
  boardLocation?: string;
  boardSummary?: string;
}

export type ToolMode = "select" | "rect" | "circle" | "arrow" | "text";

export const COLOR_OPTIONS = [
  { hex: "#EF4444", label: "紅" },
  { hex: "#FACC15", label: "黃" },
  { hex: "#3B82F6", label: "藍" },
  { hex: "#22C55E", label: "綠" },
  { hex: "#FFFFFF", label: "白" },
  { hex: "#111827", label: "黑" },
];

export const STROKE_OPTIONS = [
  { value: 2, label: "細" },
  { value: 4, label: "中" },
  { value: 7, label: "粗" },
];

export function createArrowGroup(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  strokeWidth: number,
): Group {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = Math.max(12, strokeWidth * 3.5);
  const line = new Line([x1, y1, x2, y2], {
    stroke: color,
    strokeWidth,
    strokeLineCap: "round",
    originX: "center",
    originY: "center",
  });
  const head = new Triangle({
    left: x2,
    top: y2,
    width: headLen,
    height: headLen * 1.15,
    fill: color,
    angle: (angle * 180) / Math.PI + 90,
    originX: "center",
    originY: "center",
  });
  return new Group([line, head], { selectable: true, hasControls: true });
}

export function applyStyleToObject(obj: FabricObject, patch: { color?: string; strokeWidth?: number }) {
  if (obj instanceof Group) {
    for (const child of obj.getObjects()) {
      if (child instanceof Triangle && patch.color) {
        child.set("fill", patch.color);
      } else {
        if (patch.color) child.set("stroke", patch.color);
        if (patch.strokeWidth !== undefined) child.set("strokeWidth", patch.strokeWidth);
      }
    }
    obj.set("dirty", true);
    return;
  }
  if (obj instanceof IText) {
    if (patch.color) obj.set("fill", patch.color);
    if (patch.strokeWidth !== undefined) {
      obj.set("fontSize", patch.strokeWidth <= 2 ? 18 : patch.strokeWidth >= 7 ? 32 : 24);
    }
    return;
  }
  if (patch.color) obj.set("stroke", patch.color);
  if (patch.strokeWidth !== undefined) obj.set("strokeWidth", patch.strokeWidth);
}
