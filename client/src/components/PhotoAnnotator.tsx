import React, { useEffect, useRef, useState } from "react";
import {
  Canvas,
  Ellipse,
  FabricImage,
  FabricObject,
  Group,
  IText,
  Line,
  Point,
  Rect,
  Triangle,
} from "fabric";

export interface PhotoAnnotationData {
  annotations: any[];
  fabricJson?: Record<string, any>;
  annotatedDataUrl?: string;
  includeMetaOverlay: boolean;
  capturedAt?: string;
  locationCode?: string;
}

interface PhotoAnnotatorProps {
  open: boolean;
  imageUrl: string;
  initialData?: PhotoAnnotationData;
  defaultLocationCode?: string;
  onSave: (data: PhotoAnnotationData) => void;
  onCancel: () => void;
}

type ToolMode = "select" | "rect" | "circle" | "arrow" | "text";

const COLOR_OPTIONS = [
  { hex: "#EF4444", label: "紅" },
  { hex: "#FACC15", label: "黃" },
  { hex: "#3B82F6", label: "藍" },
  { hex: "#22C55E", label: "綠" },
  { hex: "#FFFFFF", label: "白" },
  { hex: "#111827", label: "黑" },
];

const STROKE_OPTIONS = [
  { value: 2, label: "細" },
  { value: 4, label: "中" },
  { value: 7, label: "粗" },
];

function createArrowGroup(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  strokeWidth: number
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
  return new Group([line, head], {
    selectable: true,
    hasControls: true,
  });
}

function applyStyleToObject(obj: FabricObject, patch: { color?: string; strokeWidth?: number }) {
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

export function PhotoAnnotator({
  open,
  imageUrl,
  initialData,
  defaultLocationCode,
  onSave,
  onCancel,
}: PhotoAnnotatorProps) {
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);

  const [tool, setTool] = useState<ToolMode>("rect");
  const [color, setColor] = useState<string>("#EF4444");
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [textInput, setTextInput] = useState("");
  const [zoom, setZoom] = useState(1);
  const [hasSelection, setHasSelection] = useState(false);
  const [objectCount, setObjectCount] = useState(0);
  const [includeMeta, setIncludeMeta] = useState<boolean>(
    initialData?.includeMetaOverlay ?? false
  );

  // Refs for latest tool/color/strokeWidth inside Fabric event handlers
  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const strokeRef = useRef(strokeWidth);
  const textRef = useRef(textInput);
  toolRef.current = tool;
  colorRef.current = color;
  strokeRef.current = strokeWidth;
  textRef.current = textInput;

  // Initialize Fabric.js Canvas
  useEffect(() => {
    if (!open || !canvasElRef.current || !containerRef.current) return;

    let disposed = false;
    const container = containerRef.current;
    const maxW = Math.min(container.clientWidth - 16, 920);
    const maxH = Math.min(container.clientHeight - 16, 560);

    const canvas = new Canvas(canvasElRef.current, {
      width: Math.max(300, maxW),
      height: Math.max(240, maxH),
      selection: true,
      preserveObjectStacking: true,
    });
    fabricRef.current = canvas;

    const syncCounts = () => {
      setObjectCount(canvas.getObjects().length);
      setHasSelection(canvas.getActiveObjects().length > 0);
    };

    canvas.on("selection:created", syncCounts);
    canvas.on("selection:updated", syncCounts);
    canvas.on("selection:cleared", syncCounts);
    canvas.on("object:added", syncCounts);
    canvas.on("object:removed", syncCounts);

    // Load background photo
    FabricImage.fromURL(imageUrl, { crossOrigin: "anonymous" })
      .then((img) => {
        if (disposed) return;
        const imgW = img.width || 800;
        const imgH = img.height || 600;
        const scale = Math.min(maxW / imgW, maxH / imgH, 1);
        const canvasW = Math.round(imgW * scale);
        const canvasH = Math.round(imgH * scale);

        canvas.setDimensions({ width: canvasW, height: canvasH });
        img.set({
          scaleX: scale,
          scaleY: scale,
          originX: "left",
          originY: "top",
          selectable: false,
          evented: false,
        });
        canvas.backgroundImage = img;

        if (initialData?.fabricJson) {
          canvas
            .loadFromJSON(initialData.fabricJson)
            .then(() => {
              if (disposed) return;
              canvas.backgroundImage = img;
              canvas.renderAll();
              syncCounts();
            })
            .catch(() => canvas.renderAll());
        } else {
          canvas.renderAll();
        }
      })
      .catch(() => {});

    // Drawing & panning state
    let isDrawing = false;
    let isPanning = false;
    let startPt = { x: 0, y: 0 };
    let lastPanClient = { x: 0, y: 0 };
    let activeShape: FabricObject | null = null;

    canvas.on("mouse:down", (opt) => {
      const mode = toolRef.current;
      const evt = opt.e as MouseEvent | TouchEvent;
      const scenePt = canvas.getScenePoint(evt);

      if (mode === "select") {
        // Pan when dragging empty canvas background
        if (!opt.target) {
          isPanning = true;
          const clientX = "touches" in evt ? evt.touches[0].clientX : evt.clientX;
          const clientY = "touches" in evt ? evt.touches[0].clientY : evt.clientY;
          lastPanClient = { x: clientX, y: clientY };
          canvas.selection = false;
        }
        return;
      }

      // If user clicked/dragged an existing shape or its control handle, let Fabric move/resize it instead of drawing a new one
      if (opt.target) {
        setTool("select");
        return;
      }

      if (mode === "text") {
        const content = textRef.current.trim() || "注意";
        const sw = strokeRef.current;
        const textObj = new IText(content, {
          left: scenePt.x,
          top: scenePt.y,
          fill: colorRef.current,
          fontSize: sw <= 2 ? 18 : sw >= 7 ? 32 : 24,
          fontWeight: "bold",
          fontFamily: "Noto Sans TC, sans-serif",
          stroke: colorRef.current === "#111827" ? "#FFFFFF" : "#111827",
          strokeWidth: 0.8,
          paintFirst: "stroke",
        });
        canvas.add(textObj);
        canvas.setActiveObject(textObj);
        setTextInput("");
        setTool("select");
        canvas.renderAll();
        return;
      }

      isDrawing = true;
      startPt = { x: scenePt.x, y: scenePt.y };
      canvas.selection = false;

      if (mode === "rect") {
        activeShape = new Rect({
          left: startPt.x,
          top: startPt.y,
          width: 1,
          height: 1,
          fill: "transparent",
          stroke: colorRef.current,
          strokeWidth: strokeRef.current,
          strokeUniform: true,
        });
        canvas.add(activeShape);
      } else if (mode === "circle") {
        activeShape = new Ellipse({
          left: startPt.x,
          top: startPt.y,
          rx: 1,
          ry: 1,
          fill: "transparent",
          stroke: colorRef.current,
          strokeWidth: strokeRef.current,
          strokeUniform: true,
        });
        canvas.add(activeShape);
      } else if (mode === "arrow") {
        activeShape = new Line([startPt.x, startPt.y, startPt.x + 1, startPt.y + 1], {
          stroke: colorRef.current,
          strokeWidth: strokeRef.current,
          strokeLineCap: "round",
          selectable: false,
          evented: false,
        });
        canvas.add(activeShape);
      }
    });

    canvas.on("mouse:move", (opt) => {
      const evt = opt.e as MouseEvent | TouchEvent;
      if (isPanning) {
        const clientX = "touches" in evt ? evt.touches[0].clientX : evt.clientX;
        const clientY = "touches" in evt ? evt.touches[0].clientY : evt.clientY;
        const vpt = canvas.viewportTransform;
        if (vpt) {
          vpt[4] += clientX - lastPanClient.x;
          vpt[5] += clientY - lastPanClient.y;
          canvas.requestRenderAll();
        }
        lastPanClient = { x: clientX, y: clientY };
        return;
      }

      if (!isDrawing || !activeShape) return;
      const scenePt = canvas.getScenePoint(evt);
      const mode = toolRef.current;

      if (mode === "rect" && activeShape instanceof Rect) {
        activeShape.set({
          left: Math.min(startPt.x, scenePt.x),
          top: Math.min(startPt.y, scenePt.y),
          width: Math.max(2, Math.abs(scenePt.x - startPt.x)),
          height: Math.max(2, Math.abs(scenePt.y - startPt.y)),
        });
      } else if (mode === "circle" && activeShape instanceof Ellipse) {
        activeShape.set({
          left: Math.min(startPt.x, scenePt.x),
          top: Math.min(startPt.y, scenePt.y),
          rx: Math.max(2, Math.abs(scenePt.x - startPt.x) / 2),
          ry: Math.max(2, Math.abs(scenePt.y - startPt.y) / 2),
        });
      } else if (mode === "arrow" && activeShape instanceof Line) {
        activeShape.set({ x2: scenePt.x, y2: scenePt.y });
      }
      canvas.requestRenderAll();
    });

    canvas.on("mouse:up", (opt) => {
      if (isPanning) {
        isPanning = false;
        canvas.selection = true;
        return;
      }
      if (!isDrawing) return;
      isDrawing = false;
      canvas.selection = true;

      const mode = toolRef.current;
      if (mode === "arrow" && activeShape instanceof Line) {
        const evt = opt.e as MouseEvent | TouchEvent;
        const endPt = canvas.getScenePoint(evt);
        canvas.remove(activeShape);
        if (Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y) > 8) {
          const arrow = createArrowGroup(
            startPt.x,
            startPt.y,
            endPt.x,
            endPt.y,
            colorRef.current,
            strokeRef.current
          );
          canvas.add(arrow);
          canvas.setActiveObject(arrow);
        }
      } else if (activeShape) {
        activeShape.setCoords();
        canvas.setActiveObject(activeShape);
      }
      activeShape = null;
      setTool("select");
      canvas.requestRenderAll();
    });

    // Mouse wheel zoom
    canvas.on("mouse:wheel", (opt) => {
      const evt = opt.e;
      evt.preventDefault();
      evt.stopPropagation();
      let nextZoom = canvas.getZoom() * 0.999 ** evt.deltaY;
      nextZoom = Math.min(3, Math.max(0.5, nextZoom));
      canvas.zoomToPoint(new Point(evt.offsetX, evt.offsetY), nextZoom);
      setZoom(nextZoom);
    });

    return () => {
      disposed = true;
      canvas.dispose();
      fabricRef.current = null;
    };
  }, [open, imageUrl]);

  // Toggle object selectability when switching between select and draw tools
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const selectable = tool === "select";
    canvas.selection = selectable;
    for (const obj of canvas.getObjects()) {
      obj.selectable = selectable;
      obj.evented = selectable;
    }
    if (!selectable) canvas.discardActiveObject();
    canvas.requestRenderAll();
  }, [tool]);

  if (!open) return null;

  const handleZoomStep = (delta: number) => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const next = Math.min(3, Math.max(0.5, +(canvas.getZoom() + delta).toFixed(2)));
    canvas.zoomToPoint(new Point(canvas.getWidth() / 2, canvas.getHeight() / 2), next);
    setZoom(next);
  };

  const handleResetView = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    setZoom(1);
  };

  const handleStyleChange = (patch: { color?: string; strokeWidth?: number }) => {
    if (patch.color) setColor(patch.color);
    if (patch.strokeWidth !== undefined) setStrokeWidth(patch.strokeWidth);
    const canvas = fabricRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObjects();
    if (active.length > 0) {
      for (const obj of active) applyStyleToObject(obj, patch);
      canvas.requestRenderAll();
    }
  };

  const handleDeleteSelected = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObjects();
    for (const obj of active) canvas.remove(obj);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
  };

  const handleUndo = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const objs = canvas.getObjects();
    if (objs.length > 0) {
      canvas.remove(objs[objs.length - 1]);
      canvas.requestRenderAll();
    }
  };

  const nowStr =
    initialData?.capturedAt ??
    new Date().toLocaleString("zh-TW", { hour12: false });

  const handleSave = () => {
    const canvas = fabricRef.current;
    let annotatedDataUrl: string | undefined;
    if (canvas) {
      const prevVpt = canvas.viewportTransform ? [...canvas.viewportTransform] : [1, 0, 0, 1, 0, 0];
      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.renderAll();
      try {
        annotatedDataUrl = canvas.toDataURL({ format: "jpeg", quality: 0.92, multiplier: 1 });
      } catch {
        /* ignore tainted canvas */
      }
      canvas.setViewportTransform(prevVpt as any);
      canvas.renderAll();
    }
    const json = canvas ? canvas.toJSON() : undefined;
    const objs = canvas ? canvas.getObjects() : [];
    onSave({
      annotations: objs.map((o) => o.toObject()),
      fabricJson: json,
      annotatedDataUrl,
      includeMetaOverlay: includeMeta,
      capturedAt: includeMeta ? nowStr : undefined,
      locationCode: includeMeta ? defaultLocationCode : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#121C2A] text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-700 gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="h-10 px-3 text-sm text-slate-300 hover:text-white"
        >
          取消
        </button>
        <div className="text-center min-w-0">
          <div className="text-sm font-bold truncate">標註照片（Fabric.js 獨立圖層）</div>
          <div className="text-[11px] text-slate-400">
            支援物件縮放／旋轉／拖曳、圖片縮放平移、箭頭、粗細與配色
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="h-10 px-4 rounded-lg bg-[#1E4F8A] text-white text-sm font-semibold hover:bg-[#163C6B]"
        >
          完成
        </button>
      </div>

      {/* Zoom Controls */}
      <div className="flex items-center justify-center gap-2 px-4 py-1.5 bg-slate-900/70 border-b border-slate-800 text-xs">
        <button
          type="button"
          onClick={() => handleZoomStep(-0.25)}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600"
        >
          －
        </button>
        <span className="font-mono-num w-12 text-center">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => handleZoomStep(0.25)}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600"
        >
          ＋
        </button>
        <button
          type="button"
          onClick={handleResetView}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300"
        >
          重設視角
        </button>
      </div>

      {/* Fabric.js Canvas Area */}
      <div
        ref={containerRef}
        className="relative flex-1 flex items-center justify-center overflow-hidden p-2 bg-[#0B121D]"
      >
        <div className="relative rounded-lg overflow-hidden shadow-2xl border border-slate-700">
          <canvas ref={canvasElRef} />
          {includeMeta && (
            <div className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-1 text-xs text-white font-mono-num pointer-events-none">
              {nowStr}
              {defaultLocationCode ? ` | ${defaultLocationCode}` : ""}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Toolbar */}
      <div className="bg-slate-900 border-t border-slate-700 p-3 space-y-2.5">
        {tool === "text" && (
          <input
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="輸入標註文字後點擊照片放置（放置後可雙擊文字修改）"
            className="w-full h-10 rounded-lg bg-slate-800 border border-slate-600 px-3 text-sm text-white placeholder-slate-400"
          />
        )}

        {/* Row 1: Color & Stroke Width */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400 mr-1">顏色</span>
            {COLOR_OPTIONS.map((opt) => (
              <button
                key={opt.hex}
                type="button"
                title={opt.label}
                onClick={() => handleStyleChange({ color: opt.hex })}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  color === opt.hex ? "border-sky-400 scale-110" : "border-slate-500"
                }`}
                style={{ backgroundColor: opt.hex }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-xs text-slate-400 mr-1">粗細</span>
            {STROKE_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => handleStyleChange({ strokeWidth: opt.value })}
                className={`h-7 px-2.5 rounded text-xs font-medium border ${
                  strokeWidth === opt.value
                    ? "bg-[#1E4F8A] border-sky-400 text-white"
                    : "bg-slate-800 border-slate-600 text-slate-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Tools + Undo/Delete */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "select", label: "✋ 移動／縮放" },
                { id: "rect", label: "□ 框線" },
                { id: "circle", label: "○ 圓圈" },
                { id: "arrow", label: "↗ 箭頭" },
                { id: "text", label: "T 文字" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setTool(btn.id)}
                className={`h-10 px-2.5 rounded-lg text-xs font-semibold border ${
                  tool === btn.id
                    ? "bg-[#1E4F8A] border-sky-400 text-white"
                    : "bg-slate-800 border-slate-600 text-slate-200"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {hasSelection && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="h-10 px-2.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-xs font-semibold text-white"
              >
                刪除選取
              </button>
            )}
            <button
              type="button"
              disabled={objectCount === 0}
              onClick={handleUndo}
              className="h-10 px-3 rounded-lg bg-slate-800 border border-slate-600 text-xs text-slate-200 disabled:opacity-40"
            >
              復原
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between h-10 px-3 rounded-lg bg-slate-800/80 border border-slate-700 cursor-pointer">
          <span className="text-xs text-slate-200">
            記錄當前時間與位置（可選，非破壞性）
          </span>
          <input
            type="checkbox"
            checked={includeMeta}
            onChange={(e) => setIncludeMeta(e.target.checked)}
            className="h-4 w-4 accent-[#1E4F8A]"
          />
        </label>
      </div>
    </div>
  );
}
