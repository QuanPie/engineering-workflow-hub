import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const WORK_TYPE_OPTIONS = [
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
];

function toggleSelection(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function WorkTypeMultiSelect({
  value,
  onChange,
  placeholder = "請選擇工種（可複選）",
  buttonClassName = "h-9 px-3 text-sm",
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuHeight = 240;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < menuHeight + 8 && rect.top > menuHeight + 8
        ? Math.max(8, rect.top - menuHeight - 4)
        : rect.bottom + 4;
      const left = Math.min(rect.left, Math.max(8, window.innerWidth - 232));
      setPos({ top, left });
    };
    updatePosition();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const label =
    value.length === 0
      ? placeholder
      : value.length <= 2
        ? value.join("、")
        : `已選 ${value.length} 項（${value.slice(0, 2).join("、")}…）`;

  return (
    <div ref={triggerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`w-full rounded-lg border border-[#C3C6D1] bg-white hover:border-[#1E4F8A]/60 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${buttonClassName}`}
      >
        <span className={`truncate ${value.length === 0 ? "text-[#424750]" : "text-[#121C2A] font-medium"}`}>
          {label}
        </span>
        <span className="material-symbols-outlined !text-[18px] text-[#424750] shrink-0">
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: pos.top, left: pos.left }}
            className="fixed w-56 rounded-xl border border-[#C3C6D1] bg-white shadow-lg py-1.5 z-[70] max-h-60 overflow-y-auto"
          >
            {WORK_TYPE_OPTIONS.map((wt) => {
              const checked = value.includes(wt);
              return (
                <label
                  key={wt}
                  className="flex items-center gap-2.5 px-3 py-1.5 text-xs text-[#121C2A] hover:bg-[#F8F9FF] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(toggleSelection(value, wt))}
                    className="h-4 w-4 rounded border-[#C3C6D1] accent-[#1E4F8A]"
                  />
                  <span className={checked ? "font-semibold text-[#1E4F8A]" : ""}>{wt}</span>
                </label>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
