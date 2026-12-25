import type {
  BotCardPayload,
  ChannelAdapter,
  DownloadedMedia,
  NormalizedIncomingEvent,
  SendCardOptions,
  SendCardResult,
} from "./channelAdapter.js";

export interface TelegramAdapterConfig {
  botToken?: string;
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
}

interface TelegramPhotoSize {
  file_id: string;
  width?: number;
  height?: number;
  file_size?: number;
}

interface TelegramMessage {
  message_id?: number;
  chat?: { id?: number | string; type?: string };
  from?: { id?: number | string };
  text?: string;
  caption?: string;
  photo?: TelegramPhotoSize[];
  reply_to_message?: { message_id?: number };
}

interface TelegramCallbackQuery {
  id?: string;
  data?: string;
  from?: { id?: number | string };
  message?: TelegramMessage;
}

interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export function formatTelegramCardText(card: BotCardPayload): string {
  const lines: string[] = [card.title];
  if (card.caseNo) lines.push(`案號：${card.caseNo}`);
  if (card.body) lines.push(card.body);
  if (card.fields?.length) {
    for (const f of card.fields) {
      lines.push(`${f.label}：${f.value}`);
    }
  }
  return lines.join("\n");
}

export function createTelegramAdapter(config: TelegramAdapterConfig = {}): ChannelAdapter {
  const getToken = () => (config.botToken ?? process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const baseUrl = (config.apiBaseUrl ?? "https://api.telegram.org").replace(/\/+$/, "");
  const doFetch = config.fetchFn ?? fetch;

  async function callApi<T>(method: string, body: Record<string, unknown>): Promise<{ ok: boolean; result?: T; description?: string }> {
    const token = getToken();
    if (!token) return { ok: false, description: "telegram_not_configured" };
    const res = await doFetch(`${baseUrl}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    return { ok: Boolean(res.ok && data.ok), result: data.result, description: data.description };
  }

  return {
    platform: "telegram",
    isConfigured: () => getToken().length > 0,

    async sendCard(targetChatId: string, card: BotCardPayload, opts?: SendCardOptions): Promise<SendCardResult> {
      if (!getToken()) return { ok: false, error: "telegram_not_configured" };
      try {
        const replyMarkup = card.actions?.length
          ? {
              inline_keyboard: [
                card.actions.map((a) => ({ text: a.label, callback_data: a.data })),
              ],
            }
          : undefined;
        const payload: Record<string, unknown> = {
          chat_id: targetChatId,
          text: formatTelegramCardText(card),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
          ...(opts?.replyToMessageId && /^\d+$/.test(opts.replyToMessageId)
            ? { reply_to_message_id: Number(opts.replyToMessageId) }
            : {}),
        };
        const resp = await callApi<{ message_id?: number }>("sendMessage", payload);
        if (!resp.ok) return { ok: false, error: resp.description ?? "telegram_send_failed" };
        return {
          ok: true,
          externalMessageId: resp.result?.message_id !== undefined ? String(resp.result.message_id) : undefined,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "telegram_send_error" };
      }
    },

    async sendText(targetChatId: string, text: string, opts?: SendCardOptions): Promise<SendCardResult> {
      if (!getToken()) return { ok: false, error: "telegram_not_configured" };
      try {
        const payload: Record<string, unknown> = {
          chat_id: targetChatId,
          text,
          ...(opts?.replyToMessageId && /^\d+$/.test(opts.replyToMessageId)
            ? { reply_to_message_id: Number(opts.replyToMessageId) }
            : {}),
        };
        const resp = await callApi<{ message_id?: number }>("sendMessage", payload);
        if (!resp.ok) return { ok: false, error: resp.description ?? "telegram_send_failed" };
        return {
          ok: true,
          externalMessageId: resp.result?.message_id !== undefined ? String(resp.result.message_id) : undefined,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "telegram_send_error" };
      }
    },

    parseIncoming(payload: unknown): NormalizedIncomingEvent[] {
      const updates: TelegramUpdate[] = Array.isArray(payload)
        ? (payload as TelegramUpdate[])
        : payload && typeof payload === "object" && "result" in payload && Array.isArray((payload as { result: unknown }).result)
          ? ((payload as { result: TelegramUpdate[] }).result)
          : [payload as TelegramUpdate];

      const events: NormalizedIncomingEvent[] = [];
      for (const upd of updates) {
        if (!upd || typeof upd !== "object") continue;
        if (upd.callback_query?.message?.chat?.id !== undefined) {
          const cb = upd.callback_query;
          const chatType = cb.message?.chat?.type ?? "private";
          events.push({
            platform: "telegram",
            eventKind: "action",
            chatId: String(cb.message?.chat?.id),
            isGroup: chatType === "group" || chatType === "supergroup",
            senderExternalId: String(cb.from?.id ?? cb.message?.chat?.id),
            messageId: String(cb.id ?? cb.message?.message_id ?? Date.now()),
            replyToExternalMessageId:
              cb.message?.message_id !== undefined ? String(cb.message.message_id) : undefined,
            actionData: cb.data ?? "",
          });
          continue;
        }
        const msg = upd.message;
        if (!msg || msg.chat?.id === undefined) continue;
        const chatType = msg.chat.type ?? "private";
        const text = (msg.text ?? msg.caption ?? "").trim();
        const largestPhoto = Array.isArray(msg.photo) && msg.photo.length > 0
          ? msg.photo[msg.photo.length - 1]
          : undefined;
        events.push({
          platform: "telegram",
          eventKind: "message",
          chatId: String(msg.chat.id),
          isGroup: chatType === "group" || chatType === "supergroup",
          senderExternalId: String(msg.from?.id ?? msg.chat.id),
          messageId: String(msg.message_id ?? upd.update_id ?? Date.now()),
          replyToExternalMessageId:
            msg.reply_to_message?.message_id !== undefined
              ? String(msg.reply_to_message.message_id)
              : undefined,
          text: text || undefined,
          mediaId: largestPhoto?.file_id,
          mediaType: largestPhoto ? "image" : undefined,
          isBotMention: /(^|\s)@\w+/i.test(text) || /\/報修/.test(text),
        });
      }
      return events;
    },

    async downloadMedia(mediaId: string): Promise<DownloadedMedia> {
      const token = getToken();
      if (!token) throw new Error("telegram_not_configured");
      const metaResp = await callApi<{ file_path?: string }>("getFile", { file_id: mediaId });
      if (!metaResp.ok || !metaResp.result?.file_path) {
        throw new Error(metaResp.description ?? "telegram_get_file_failed");
      }
      const filePath = metaResp.result.file_path;
      const res = await doFetch(`${baseUrl}/file/bot${token}/${filePath}`);
      if (!res.ok) throw new Error(`telegram_download_failed_${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") ?? "image/jpeg";
      const ext = filePath.split(".").pop() || "jpg";
      return { buffer, mimeType: contentType, filename: `tg_${Date.now()}.${ext}` };
    },
  };
}

let pollingTimer: NodeJS.Timeout | null = null;
let pollingOffset = 0;

export async function pollTelegramOnce(
  adapter: ChannelAdapter,
  onEvents: (events: NormalizedIncomingEvent[]) => Promise<void>,
): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  if (!token || !adapter.isConfigured()) return;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getUpdates?offset=${pollingOffset}&timeout=1`,
    );
    if (!res.ok) return;
    const data = (await res.json()) as { ok?: boolean; result?: Array<{ update_id?: number }> };
    if (!data.ok || !Array.isArray(data.result) || data.result.length === 0) return;
    for (const upd of data.result) {
      if (typeof upd.update_id === "number" && upd.update_id >= pollingOffset) {
        pollingOffset = upd.update_id + 1;
      }
    }
    const events = adapter.parseIncoming(data.result);
    if (events.length > 0) await onEvents(events);
  } catch (err) {
    console.error("[telegram] polling error:", err instanceof Error ? err.message : String(err));
  }
}

export function startTelegramPolling(
  adapter: ChannelAdapter,
  onEvents: (events: NormalizedIncomingEvent[]) => Promise<void>,
  intervalMs = 5000,
): void {
  if (pollingTimer || !adapter.isConfigured() || process.env.NODE_ENV === "test") return;
  console.log("[telegram] long polling started");
  void pollTelegramOnce(adapter, onEvents);
  pollingTimer = setInterval(() => {
    void pollTelegramOnce(adapter, onEvents);
  }, intervalMs);
  pollingTimer.unref?.();
}

export function stopTelegramPolling(): void {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
  }
}
