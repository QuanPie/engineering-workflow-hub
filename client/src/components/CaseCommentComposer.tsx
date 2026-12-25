import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { listMentionCandidates } from "../api";
import { useI18n } from "../i18n";
import type { MentionCandidate } from "../types";

export type ComposerMode = "public" | "internal" | "update";

interface CaseCommentComposerProps {
  caseId: string;
  canViewInternal: boolean;
  canEditFieldWork: boolean;
  busy: boolean;
  onSubmitComment: (payload: {
    body: string;
    visibility: "public" | "internal";
    mentioned_user_ids: string[];
  }) => Promise<boolean>;
  onSubmitUpdate: (body: string) => Promise<boolean>;
}

interface MentionToken {
  id: string;
  displayName: string;
}

export function CaseCommentComposer({
  caseId,
  canViewInternal,
  canEditFieldWork,
  busy,
  onSubmitComment,
  onSubmitUpdate,
}: CaseCommentComposerProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<ComposerMode>("public");
  const [body, setBody] = useState("");
  const [candidates, setCandidates] = useState<MentionCandidate[]>([]);
  const [selectedMentions, setSelectedMentions] = useState<MentionToken[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number>(-1);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const isCommentMode = mode === "public" || mode === "internal";
  const targetVisibility: "public" | "internal" = mode === "internal" ? "internal" : "public";

  useEffect(() => {
    if (!isCommentMode) {
      setCandidates([]);
      setMentionQuery(null);
      return;
    }
    let cancelled = false;
    listMentionCandidates(caseId, targetVisibility)
      .then((list) => {
        if (cancelled) return;
        setCandidates(list);
        const validIds = new Set(list.map((c) => c.id));
        setSelectedMentions((prev) => prev.filter((m) => validIds.has(m.id)));
      })
      .catch(() => {
        if (!cancelled) setCandidates([]);
      });
    return () => {
      cancelled = true;
    };
  }, [caseId, isCommentMode, targetVisibility]);

  useEffect(() => {
    if (mode === "internal" && !canViewInternal) setMode("public");
    if (mode === "update" && !canEditFieldWork) setMode("public");
  }, [mode, canViewInternal, canEditFieldWork]);

  const filteredCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    return candidates
      .filter((c) => {
        if (!q) return true;
        return (
          c.display_name.toLowerCase().includes(q) ||
          c.login_id.toLowerCase().includes(q) ||
          (c.org ?? "").toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [candidates, mentionQuery]);

  const detectMentionTrigger = (text: string, cursorPos: number) => {
    if (!isCommentMode) {
      setMentionQuery(null);
      setMentionStartIdx(-1);
      return;
    }
    const beforeCursor = text.slice(0, cursorPos);
    const match = beforeCursor.match(/(?:^|[\s\u3000])@([^\s@]*)$/);
    if (match) {
      const token = match[1] ?? "";
      const start = cursorPos - token.length - 1;
      setMentionQuery(token);
      setMentionStartIdx(start);
      setActiveIdx(0);
    } else {
      setMentionQuery(null);
      setMentionStartIdx(-1);
    }
  };

  const handleInsertCandidate = (cand: MentionCandidate) => {
    const el = inputRef.current;
    const cursorPos = el?.selectionStart ?? body.length;
    const start = mentionStartIdx >= 0 ? mentionStartIdx : cursorPos;
    const before = body.slice(0, start);
    const after = body.slice(cursorPos);
    const label = `@${cand.display_name} `;
    const nextBody = `${before}${label}${after}`;
    setBody(nextBody);
    setSelectedMentions((prev) =>
      prev.some((m) => m.id === cand.id)
        ? prev
        : [...prev, { id: cand.id, displayName: cand.display_name }],
    );
    setMentionQuery(null);
    setMentionStartIdx(-1);
    window.requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const nextPos = before.length + label.length;
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || busy) return;
    let ok = false;
    if (mode === "update") {
      ok = await onSubmitUpdate(trimmed);
    } else {
      const activeMentionIds = selectedMentions
        .filter((m) => trimmed.includes(`@${m.displayName}`))
        .map((m) => m.id);
      ok = await onSubmitComment({
        body: trimmed,
        visibility: mode === "internal" ? "internal" : "public",
        mentioned_user_ids: activeMentionIds,
      });
    }
    if (ok) {
      setBody("");
      setSelectedMentions([]);
      setMentionQuery(null);
      setMentionStartIdx(-1);
    }
  };

  const isInternal = mode === "internal";

  return (
    <form
      onSubmit={handleSubmit}
      className={`space-y-2.5 transition-colors ${
        isInternal
          ? "bg-warning-bg/50 border-2 border-dashed border-warning rounded-xl p-3"
          : "bg-surface-muted/40 border border-border/80 rounded-xl p-3"
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMode("public")}
          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
            mode === "public"
              ? "bg-primary text-white"
              : "bg-surface border border-border text-ink-muted hover:text-ink"
          }`}
        >
          {t("comments.mode.public")}
        </button>
        {canViewInternal && (
          <button
            type="button"
            onClick={() => setMode("internal")}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
              mode === "internal"
                ? "bg-warning text-white"
                : "bg-surface border border-warning/40 text-warning hover:bg-warning-bg/60"
            }`}
          >
            <span className="material-symbols-outlined !text-[14px]">lock</span>
            <span>{t("comments.mode.internal")}</span>
          </button>
        )}
        {canEditFieldWork && (
          <button
            type="button"
            onClick={() => setMode("update")}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
              mode === "update"
                ? "bg-primary text-white"
                : "bg-surface border border-border text-ink-muted hover:text-ink"
            }`}
          >
            {t("comments.mode.update")}
          </button>
        )}
      </div>

      {isInternal && (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-warning">
          <span className="material-symbols-outlined !text-[16px]">warning</span>
          <span>{t("comments.internalWarning")}</span>
        </div>
      )}

      <div className="relative">
        <textarea
          ref={inputRef}
          rows={2}
          value={body}
          onChange={(e) => {
            const val = e.target.value;
            setBody(val);
            detectMentionTrigger(val, e.target.selectionStart ?? val.length);
          }}
          onClick={(e) => {
            const el = e.currentTarget;
            detectMentionTrigger(el.value, el.selectionStart ?? el.value.length);
          }}
          onKeyDown={(e) => {
            if (mentionQuery !== null && filteredCandidates.length > 0) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => (i + 1) % filteredCandidates.length);
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => (i - 1 + filteredCandidates.length) % filteredCandidates.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                handleInsertCandidate(filteredCandidates[activeIdx]);
                return;
              }
              if (e.key === "Escape") {
                setMentionQuery(null);
                setMentionStartIdx(-1);
                return;
              }
            }
          }}
          placeholder={
            mode === "update"
              ? t("comments.placeholder.update")
              : isInternal
                ? t("comments.placeholder.internal")
                : t("comments.placeholder.public")
          }
          className={`w-full border rounded-lg px-3 py-2 text-base md:text-sm bg-surface text-ink focus:outline-none focus:ring-2 ${
            isInternal
              ? "border-warning/70 focus:ring-warning/30"
              : "border-border focus:ring-primary/30"
          }`}
        />

        {mentionQuery !== null && filteredCandidates.length > 0 && (
          <ul
            role="listbox"
            className="absolute left-0 right-0 bottom-full mb-1 z-30 bg-surface border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto divide-y divide-border/50"
          >
            {filteredCandidates.map((cand, idx) => (
              <li key={cand.id}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleInsertCandidate(cand);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                    idx === activeIdx ? "bg-primary-light/70 text-primary" : "text-ink hover:bg-surface-muted"
                  }`}
                >
                  <span className="font-semibold">@{cand.display_name}</span>
                  <span className="text-ink-muted font-mono-num truncate">
                    {cand.role}
                    {cand.org ? ` · ${cand.org}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-ink-muted">
          {isCommentMode ? t("comments.mentionHint") : ""}
        </span>
        <button
          type="submit"
          disabled={busy || !body.trim()}
          className={`h-9 px-3.5 rounded-lg text-xs font-semibold text-white transition-colors disabled:opacity-40 ${
            isInternal
              ? "bg-warning hover:opacity-90"
              : "bg-primary hover:bg-primary-hover"
          }`}
        >
          {isInternal
            ? t("comments.submit.internal")
            : mode === "update"
              ? t("comments.submit.update")
              : t("comments.submit.public")}
        </button>
      </div>
    </form>
  );
}
