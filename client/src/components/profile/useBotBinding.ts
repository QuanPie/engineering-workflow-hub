import { useCallback, useEffect, useRef, useState } from "react";
import {
  createChannelBindCode,
  listMyUserChannels,
  listUserChannelsWithStatus,
  unbindMyUserChannel,
  type BotChannelsStatus,
  type BotPlatform,
  type UserChannelItem,
} from "../../api";

const COOLDOWN_STORAGE_KEY = "eng_bot_bind_cooldown_until";
const DEFAULT_COOLDOWN_SEC = 30;
const BIND_POLL_INTERVAL_MS = 3000;

function readRemainingCooldownSec(): number {
  const raw = sessionStorage.getItem(COOLDOWN_STORAGE_KEY);
  const until = raw ? Number(raw) : 0;
  if (!Number.isFinite(until) || until <= Date.now()) return 0;
  return Math.ceil((until - Date.now()) / 1000);
}

function getChannelUpdatedAt(list: UserChannelItem[], platform: BotPlatform): string | null {
  const row = list.find(
    (c) =>
      c.channel === platform &&
      Boolean(platform === "line" ? c.line_identity_id || c.address : c.address),
  );
  return row ? row.updated_at || "bound" : null;
}

export function isChannelBound(channels: UserChannelItem[], platform: BotPlatform): boolean {
  return Boolean(getChannelUpdatedAt(channels, platform));
}

export function useBotBinding(onBound?: (platform: BotPlatform) => void) {
  const [channels, setChannels] = useState<UserChannelItem[]>([]);
  const [status, setStatus] = useState<BotChannelsStatus | undefined>(undefined);
  const [bindCode, setBindCode] = useState<{ code: string; platform: BotPlatform } | null>(null);
  const [loadingPlatform, setLoadingPlatform] = useState<BotPlatform | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(() => readRemainingCooldownSec());
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unbindTarget, setUnbindTarget] = useState<BotPlatform | null>(null);
  const [unbinding, setUnbinding] = useState(false);

  const snapshotRef = useRef<{ telegram: string | null; line: string | null } | null>(null);
  const onBoundRef = useRef(onBound);
  onBoundRef.current = onBound;

  const loadChannels = useCallback(async () => {
    try {
      const res = await listUserChannelsWithStatus();
      setChannels(res.data ?? []);
      if (res.channels_status) setStatus(res.channels_status);
    } catch {
      /* ignore transient fetch failures */
    }
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => setCooldownSec(readRemainingCooldownSec()), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec > 0]);

  useEffect(() => {
    if (!bindCode) return;
    let active = true;
    const poll = async () => {
      try {
        const latest = await listMyUserChannels();
        if (!active) return;
        const snap = snapshotRef.current;
        const tgNow = getChannelUpdatedAt(latest, "telegram");
        const lineNow = getChannelUpdatedAt(latest, "line");
        setChannels(latest);
        const bound = snap && tgNow && tgNow !== snap.telegram ? "telegram"
          : snap && lineNow && lineNow !== snap.line ? "line"
          : null;
        if (!bound) return;
        snapshotRef.current = null;
        sessionStorage.removeItem(COOLDOWN_STORAGE_KEY);
        setCooldownSec(0);
        setBindCode(null);
        setCopied(false);
        onBoundRef.current?.(bound);
      } catch {
        /* ignore transient polling failures */
      }
    };
    const timer = window.setInterval(() => void poll(), BIND_POLL_INTERVAL_MS);
    window.addEventListener("focus", poll);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
    };
  }, [bindCode]);

  const startCooldown = (sec: number) => {
    const safe = Math.max(1, Math.ceil(sec));
    sessionStorage.setItem(COOLDOWN_STORAGE_KEY, String(Date.now() + safe * 1000));
    setCooldownSec(safe);
  };

  const generateCode = async (platform: BotPlatform, fallbackErr: string) => {
    if (loadingPlatform || cooldownSec > 0) return;
    setLoadingPlatform(platform);
    setError(null);
    setCopied(false);
    try {
      snapshotRef.current = {
        telegram: getChannelUpdatedAt(channels, "telegram"),
        line: getChannelUpdatedAt(channels, "line"),
      };
      const data = await createChannelBindCode();
      setBindCode({ code: data.code, platform });
      startCooldown(data.cooldown_sec ?? DEFAULT_COOLDOWN_SEC);
    } catch (err) {
      const msg = err instanceof Error ? err.message : fallbackErr;
      setError(msg);
      const match = msg.match(/(\d+)\s*秒/);
      if (match) startCooldown(Number(match[1]));
    } finally {
      setLoadingPlatform(null);
    }
  };

  const copyCode = async () => {
    if (!bindCode) return;
    try {
      await navigator.clipboard.writeText(bindCode.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const confirmUnbind = async () => {
    if (!unbindTarget || unbinding) return;
    setUnbinding(true);
    setError(null);
    try {
      await unbindMyUserChannel(unbindTarget);
      await loadChannels();
      setUnbindTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "解除綁定失敗");
      setUnbindTarget(null);
    } finally {
      setUnbinding(false);
    }
  };

  return {
    channels,
    status,
    bindCode,
    loadingPlatform,
    cooldownSec,
    copied,
    error,
    unbindTarget,
    unbinding,
    setUnbindTarget,
    generateCode,
    copyCode,
    confirmUnbind,
  };
}
