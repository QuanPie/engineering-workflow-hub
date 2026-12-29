import { useEffect, useRef, useState } from "react";

export interface StitchSelectOption {
  value: string;
  label: string;
}

interface StitchSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: StitchSelectOption[];
  placeholder?: string;
  prefix?: string;
  ariaLabel?: string;
  className?: string;
  buttonClassName?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export function StitchSelect({
  value,
  onChange,
  options,
  placeholder = "請選擇",
  prefix,
  ariaLabel,
  className = "w-full",
  buttonClassName = "h-10 px-3 text-sm",
  disabled = false,
  searchable = false,
  searchPlaceholder = "搜尋選項...",
}: StitchSelectProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((v) => {
      if (!v) {
        setQuery("");
        const rect = rootRef.current?.getBoundingClientRect();
        if (rect) {
          const estimatedHeight = Math.min(options.length * 40 + (searchable ? 48 : 16), 270);
          const safeBottomInset = window.innerWidth < 768 ? 84 : 16;
          const spaceBelow = window.innerHeight - rect.bottom - safeBottomInset;
          setOpenUpward(spaceBelow < estimatedHeight && rect.top > spaceBelow);
        } else {
          setOpenUpward(false);
        }
      }
      return !v;
    });
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);
  const filteredOptions =
    searchable && query.trim()
      ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
      : options;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
        className={`w-full rounded-xl border bg-surface text-ink flex items-center justify-between gap-2 transition-colors text-left disabled:opacity-50 ${
          open
            ? "border-primary ring-2 ring-primary/15"
            : "border-border hover:border-primary/50"
        } ${buttonClassName}`}
      >
        <span className={`truncate ${current ? "text-ink" : "text-ink-muted"}`}>
          {current ? (prefix ? `${prefix}：${current.label}` : current.label) : placeholder}
        </span>
        <span
          className={`material-symbols-outlined text-[18px] text-ink-muted shrink-0 transition-transform ${
            open ? "rotate-180 text-primary" : ""
          }`}
        >
          expand_more
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute left-0 right-0 z-[60] max-h-64 overflow-y-auto rounded-2xl bg-surface/95 border border-border backdrop-blur-md shadow-lg py-1.5 ${
            openUpward ? "bottom-full mb-1.5" : "mt-1.5"
          }`}
        >
          {searchable && (
            <div className="px-2 pb-1.5 pt-0.5 sticky top-0 bg-surface/95 backdrop-blur-md">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-8 px-2.5 rounded-xl border border-border bg-surface text-base md:text-xs text-ink focus:outline-none focus:border-primary"
              />
            </div>
          )}
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-2 text-xs text-ink-muted text-center">找不到符合的項目</div>
          ) : (
            filteredOptions.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? "bg-primary-light/70 text-primary font-semibold"
                      : "text-ink hover:bg-surface-muted/70"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && (
                    <span className="material-symbols-outlined text-[16px] text-primary shrink-0">
                      check
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
