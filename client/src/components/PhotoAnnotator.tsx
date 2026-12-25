import { useEffect, useRef, useState } from "react";
import { Canvas, Ellipse, FabricImage, FabricObject, IText, Line, Point, Rect, type TMat2D } from "fabric";
import { applyStyleToObject, createArrowGroup, type PhotoAnnotationData, type ToolMode } from "../utils/photoAnnotatorFabric";
import { PhotoAnnotatorToolbar } from "./PhotoAnnotatorToolbar";
import { Dialog } from "./Dialog";

export type { PhotoAnnotationData };

interface PhotoAnnotatorProps {
  open: boolean;
  imageUrl: string;
  initialData?: PhotoAnnotationData;
  defaultLocationCode?: string;
  onSave: (data: PhotoAnnotationData) => void;
  onCancel: () => void;
}

export function PhotoAnnotator({ open, imageUrl, initialData, defaultLocationCode, onSave, onCancel }: PhotoAnnotatorProps) {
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
  const [includeMeta, setIncludeMeta] = useState<boolean>(initialData?.includeMetaOverlay ?? true);
  const [boardLocation, setBoardLocation] = useState<string>(initialData?.boardLocation ?? defaultLocationCode ?? "");
  const [boardSummary, setBoardSummary] = useState<string>(initialData?.boardSummary ?? "");

  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const strokeRef = useRef(strokeWidth);
  const textRef = useRef(textInput);
  toolRef.current = tool;
  colorRef.current = color;
  strokeRef.current = strokeWidth;
  textRef.current = textInput;

  useEffect(() => {
    if (!open || !canvasElRef.current || !containerRef.current) return;
    let disposed = false;
    const container = containerRef.current;
    const maxW = Math.min(container.clientWidth - 16, 920);
    const maxH = Math.min(container.clientHeight - 16, 560);

    const canvas = new Canvas(canvasElRef.current, { width: Math.max(300, maxW), height: Math.max(240, maxH), selection: true, preserveObjectStacking: true });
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

    FabricImage.fromURL(imageUrl, { crossOrigin: "anonymous" })
      .then((img) => {
        if (disposed) return;
        const imgW = img.width || 800;
        const imgH = img.height || 600;
        const scale = Math.min(maxW / imgW, maxH / imgH, 1);
        canvas.setDimensions({ width: Math.round(imgW * scale), height: Math.round(imgH * scale) });
        img.set({ scaleX: scale, scaleY: scale, originX: "left", originY: "top", selectable: false, evented: false });
        canvas.backgroundImage = img;

        if (initialData?.fabricJson) {
          canvas.loadFromJSON(initialData.fabricJson).then(() => {
            if (disposed) return;
            canvas.backgroundImage = img;
            canvas.renderAll();
            syncCounts();
          }).catch(() => canvas.renderAll());
        } else {
          canvas.renderAll();
        }
      })
      .catch(() => {});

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
        if (!opt.target) {
          isPanning = true;
          const clientX = "touches" in evt ? evt.touches[0].clientX : evt.clientX;
          const clientY = "touches" in evt ? evt.touches[0].clientY : evt.clientY;
          lastPanClient = { x: clientX, y: clientY };
          canvas.selection = false;
        }
        return;
      }
      if (opt.target) { setTool("select"); return; }
      if (mode === "text") {
        const content = textRef.current.trim() || "注意";
        const sw = strokeRef.current;
        const textObj = new IText(content, {
          left: scenePt.x, top: scenePt.y, fill: colorRef.current,
          fontSize: sw <= 2 ? 18 : sw >= 7 ? 32 : 24, fontWeight: "bold", fontFamily: "Noto Sans TC, sans-serif",
          stroke: colorRef.current === "#111827" ? "#FFFFFF" : "#111827", strokeWidth: 0.8, paintFirst: "stroke",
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
        activeShape = new Rect({ left: startPt.x, top: startPt.y, width: 1, height: 1, fill: "transparent", stroke: colorRef.current, strokeWidth: strokeRef.current, strokeUniform: true });
        canvas.add(activeShape);
      } else if (mode === "circle") {
        activeShape = new Ellipse({ left: startPt.x, top: startPt.y, rx: 1, ry: 1, fill: "transparent", stroke: colorRef.current, strokeWidth: strokeRef.current, strokeUniform: true });
        canvas.add(activeShape);
      } else if (mode === "arrow") {
        activeShape = new Line([startPt.x, startPt.y, startPt.x + 1, startPt.y + 1], { stroke: colorRef.current, strokeWidth: strokeRef.current, strokeLineCap: "round", selectable: false, evented: false });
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
        activeShape.set({ left: Math.min(startPt.x, scenePt.x), top: Math.min(startPt.y, scenePt.y), width: Math.max(2, Math.abs(scenePt.x - startPt.x)), height: Math.max(2, Math.abs(scenePt.y - startPt.y)) });
      } else if (mode === "circle" && activeShape instanceof Ellipse) {
        activeShape.set({ left: Math.min(startPt.x, scenePt.x), top: Math.min(startPt.y, scenePt.y), rx: Math.max(2, Math.abs(scenePt.x - startPt.x) / 2), ry: Math.max(2, Math.abs(scenePt.y - startPt.y) / 2) });
      } else if (mode === "arrow" && activeShape instanceof Line) {
        activeShape.set({ x2: scenePt.x, y2: scenePt.y });
      }
      canvas.requestRenderAll();
    });

    canvas.on("mouse:up", (opt) => {
      if (isPanning) { isPanning = false; canvas.selection = true; return; }
      if (!isDrawing) return;
      isDrawing = false;
      canvas.selection = true;
      const mode = toolRef.current;
      if (mode === "arrow" && activeShape instanceof Line) {
        const endPt = canvas.getScenePoint(opt.e as MouseEvent | TouchEvent);
        canvas.remove(activeShape);
        if (Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y) > 8) {
          const arrow = createArrowGroup(startPt.x, startPt.y, endPt.x, endPt.y, colorRef.current, strokeRef.current);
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

    canvas.on("mouse:wheel", (opt) => {
      const evt = opt.e;
      evt.preventDefault();
      evt.stopPropagation();
      const nextZoom = Math.min(3, Math.max(0.5, canvas.getZoom() * 0.999 ** evt.deltaY));
      canvas.zoomToPoint(new Point(evt.offsetX, evt.offsetY), nextZoom);
      setZoom(nextZoom);
    });

    return () => { disposed = true; canvas.dispose(); fabricRef.current = null; };
  }, [open, imageUrl]);

  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const selectable = tool === "select";
    canvas.selection = selectable;
    for (const obj of canvas.getObjects()) { obj.selectable = selectable; obj.evented = selectable; }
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
    for (const obj of canvas.getActiveObjects()) canvas.remove(obj);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
  };

  const handleUndo = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const objs = canvas.getObjects();
    if (objs.length > 0) { canvas.remove(objs[objs.length - 1]); canvas.requestRenderAll(); }
  };

  const nowStr = initialData?.capturedAt ?? new Date().toLocaleString("zh-TW", { hour12: false });

  const handleSave = () => {
    const canvas = fabricRef.current;
    let annotatedDataUrl: string | undefined;
    if (canvas) {
      const prevVpt: TMat2D = canvas.viewportTransform ? ([...canvas.viewportTransform] as TMat2D) : [1, 0, 0, 1, 0, 0];
      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.renderAll();
      try { annotatedDataUrl = canvas.toDataURL({ format: "jpeg", quality: 0.92, multiplier: 1 }); } catch { /* ignore */ }
      canvas.setViewportTransform(prevVpt);
      canvas.renderAll();
    }
    const json = canvas ? (canvas.toJSON() as Record<string, unknown>) : undefined;
    const objs = canvas ? canvas.getObjects() : [];
    onSave({
      annotations: objs.map((o) => o.toObject() as Record<string, unknown>),
      fabricJson: json,
      annotatedDataUrl,
      includeMetaOverlay: includeMeta,
      capturedAt: includeMeta ? nowStr : undefined,
      locationCode: includeMeta ? (boardLocation || defaultLocationCode) : undefined,
      boardLocation: includeMeta ? boardLocation : undefined,
      boardSummary: includeMeta ? boardSummary : undefined,
    });
  };

  return (
    <Dialog
      open={open}
      zIndexClass="z-[70]"
      backdropClassName="bg-[#121C2A]"
      containerClassName="p-0"
      panelClassName="w-full max-w-none h-dvh max-h-dvh rounded-none bg-[#121C2A] text-white flex flex-col overflow-hidden"
      ariaLabel="標註照片"
      closeOnBackdropClick={false}
      closeOnEscape={false}
    >
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-700 gap-2">
        <button type="button" onClick={onCancel} className="h-10 px-3 text-sm text-slate-300 hover:text-white">取消</button>
        <div className="text-center min-w-0">
          <div className="text-sm font-bold truncate">標註照片（Fabric.js 獨立圖層）</div>
          <div className="text-[11px] text-slate-400">支援物件縮放／旋轉／拖曳、圖片縮放平移、箭頭、粗細與配色</div>
        </div>
        <button type="button" onClick={handleSave} className="h-10 px-4 rounded-lg bg-[#1E4F8A] text-white text-sm font-semibold hover:bg-[#163C6B]">完成</button>
      </div>

      <div className="flex items-center justify-center gap-2 px-4 py-1.5 bg-slate-900/70 border-b border-slate-800 text-xs">
        <button type="button" onClick={() => handleZoomStep(-0.25)} className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600">－</button>
        <span className="font-mono-num w-12 text-center">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => handleZoomStep(0.25)} className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600">＋</button>
        <button type="button" onClick={handleResetView} className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300">重設視角</button>
      </div>

      <div ref={containerRef} className="relative flex-1 flex flex-col items-center justify-center overflow-hidden p-2 bg-[#0B121D]">
        <div className="relative rounded-t-lg overflow-hidden shadow-lg border border-slate-700">
          <canvas ref={canvasElRef} />
        </div>
        {includeMeta && (
          <div className="w-full max-w-[920px] bg-white text-slate-900 border border-t-0 border-slate-400 rounded-b-lg px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">位置：{boardLocation || defaultLocationCode || "—"}</span>
            <span className="truncate max-w-[50%]">摘要：{boardSummary || "—"}</span>
            <span className="font-mono-num text-slate-600">{nowStr}</span>
          </div>
        )}
      </div>

      <PhotoAnnotatorToolbar
        tool={tool} setTool={setTool}
        textInput={textInput} setTextInput={setTextInput}
        color={color} strokeWidth={strokeWidth}
        hasSelection={hasSelection} objectCount={objectCount}
        includeMeta={includeMeta} setIncludeMeta={setIncludeMeta}
        boardLocation={boardLocation} setBoardLocation={setBoardLocation}
        boardSummary={boardSummary} setBoardSummary={setBoardSummary}
        onStyleChange={handleStyleChange}
        onDeleteSelected={handleDeleteSelected}
        onUndo={handleUndo}
      />
    </Dialog>
  );
}
