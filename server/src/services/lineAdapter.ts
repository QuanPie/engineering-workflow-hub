import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  BotCardPayload,
  ChannelAdapter,
  DownloadedMedia,
  NormalizedIncomingEvent,
  SendCardOptions,
  SendCardResult,
} from "./channelAdapter.js";

export interface LineAdapterConfig {
  channelSecret?: string;
  channelAccessToken?: string;
  apiBaseUrl?: string;
  dataApiBaseUrl?: string;
  fetchFn?: typeof fetch;
}

interface LineWebhookEvent {
  type?: string;
  replyToken?: string;
  source?: {
    type?: "user" | "group" | "room";
    userId?: string;
    groupId?: string;
    roomId?: string;
  };
  message?: {
    id?: string;
    type?: string;
    text?: string;
    quotedMessageId?: string;
  };
  postback?: {
    data?: string;
  };
}

export function verifyLineSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret = process.env.LINE_CHANNEL_SECRET ?? "",
): boolean {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret || !signatureHeader) return false;
  const expected = createHmac("sha256", trimmedSecret)
    .update(rawBody)
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(signatureHeader.trim(), "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export function buildLineFlexMessage(card: BotCardPayload): Record<string, unknown> {
  const contents: Array<Record<string, unknown>> = [];
  if (card.caseNo) {
    contents.push({
      type: "text",
      text: `案號：${card.caseNo}`,
      size: "xs",
      color: "#424750",
    });
  }
  if (card.body) {
    contents.push({
      type: "text",
      text: card.body,
      size: "sm",
      wrap: true,
      color: "#121C2A",
    });
  }
  for (const field of card.fields ?? []) {
    contents.push({
      type: "box",
      layout: "baseline",
      spacing: "sm",
      contents: [
        { type: "text", text: field.label, size: "xs", color: "#424750", flex: 2 },
        { type: "text", text: field.value, size: "xs", color: "#121C2A", wrap: true, flex: 5 },
      ],
    });
  }

  const bubble: Record<string, unknown> = {
    type: "bubble",
    header: {
      type: "box",
      layout: "vertical",
      backgroundColor: "#1E4F8A",
      contents: [
        { type: "text", text: card.title, weight: "bold", color: "#FFFFFF", size: "sm", wrap: true },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: contents.length > 0 ? contents : [{ type: "text", text: card.title, size: "sm" }],
    },
  };

  if (card.actions?.length) {
    bubble.footer = {
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: card.actions.map((a) => ({
        type: "button",
        style: "secondary",
        height: "sm",
        action: { type: "postback", label: a.label.slice(0, 20), data: a.data },
      })),
    };
  }

  return {
    type: "flex",
    altText: `${card.title}${card.caseNo ? ` (${card.caseNo})` : ""}`.slice(0, 400),
    contents: bubble,
  };
}

export function createLineAdapter(config: LineAdapterConfig = {}): ChannelAdapter {
  const getToken = () => (config.channelAccessToken ?? process.env.LINE_CHANNEL_ACCESS_TOKEN ?? "").trim();
  const getSecret = () => (config.channelSecret ?? process.env.LINE_CHANNEL_SECRET ?? "").trim();
  const apiBase = (config.apiBaseUrl ?? "https://api.line.me").replace(/\/+$/, "");
  const dataApiBase = (config.dataApiBaseUrl ?? "https://api-data.line.me").replace(/\/+$/, "");
  const doFetch = config.fetchFn ?? fetch;

  async function sendMessages(
    targetChatId: string,
    messages: Array<Record<string, unknown>>,
    opts?: SendCardOptions,
  ): Promise<SendCardResult> {
    const token = getToken();
    if (!token) return { ok: false, error: "line_not_configured" };
    const useReply = Boolean(opts?.replyToken);
    const endpoint = useReply ? `${apiBase}/v2/bot/message/reply` : `${apiBase}/v2/bot/message/push`;
    const body = useReply
      ? { replyToken: opts?.replyToken, messages }
      : { to: targetChatId, messages };
    try {
      const res = await doFetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        return { ok: false, error: `line_send_failed_${res.status}` };
      }
      const data = (await res.json().catch(() => ({}))) as { sentMessages?: Array<{ id?: string }> };
      return {
        ok: true,
        externalMessageId: data.sentMessages?.[0]?.id,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "line_send_error" };
    }
  }

  return {
    platform: "line",
    isConfigured: () => getToken().length > 0 && getSecret().length > 0,

    sendCard(targetChatId: string, card: BotCardPayload, opts?: SendCardOptions): Promise<SendCardResult> {
      return sendMessages(targetChatId, [buildLineFlexMessage(card)], opts);
    },

    sendText(targetChatId: string, text: string, opts?: SendCardOptions): Promise<SendCardResult> {
      return sendMessages(targetChatId, [{ type: "text", text }], opts);
    },

    parseIncoming(payload: unknown): NormalizedIncomingEvent[] {
      const rawEvents =
        payload && typeof payload === "object" && "events" in payload && Array.isArray((payload as { events: unknown }).events)
          ? ((payload as { events: LineWebhookEvent[] }).events)
          : [];
      const events: NormalizedIncomingEvent[] = [];
      for (const ev of rawEvents) {
        if (!ev || typeof ev !== "object" || !ev.source) continue;
        const isGroup = ev.source.type === "group" || ev.source.type === "room";
        const chatId = ev.source.groupId ?? ev.source.roomId ?? ev.source.userId ?? "";
        const senderId = ev.source.userId ?? chatId;
        if (!chatId) continue;

        if (ev.type === "postback" && ev.postback?.data) {
          events.push({
            platform: "line",
            eventKind: "action",
            chatId,
            isGroup,
            senderExternalId: senderId,
            messageId: ev.replyToken ?? `pb_${Date.now()}`,
            replyToken: ev.replyToken,
            actionData: ev.postback.data,
          });
          continue;
        }

        if (ev.type === "message" && ev.message) {
          const text = ev.message.type === "text" ? (ev.message.text ?? "").trim() : "";
          const isImage = ev.message.type === "image";
          events.push({
            platform: "line",
            eventKind: "message",
            chatId,
            isGroup,
            senderExternalId: senderId,
            messageId: ev.message.id ?? `msg_${Date.now()}`,
            replyToExternalMessageId: ev.message.quotedMessageId,
            replyToken: ev.replyToken,
            text: text || undefined,
            mediaId: isImage ? ev.message.id : undefined,
            mediaType: isImage ? "image" : undefined,
            isBotMention: /(^|\s)@\w+/i.test(text) || /\/報修/.test(text),
          });
        }
      }
      return events;
    },

    async downloadMedia(mediaId: string): Promise<DownloadedMedia> {
      const token = getToken();
      if (!token) throw new Error("line_not_configured");
      const res = await doFetch(`${dataApiBase}/v2/bot/message/${encodeURIComponent(mediaId)}/content`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`line_download_failed_${res.status}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get("content-type") ?? "image/jpeg";
      const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
      return { buffer, mimeType: contentType, filename: `line_${Date.now()}.${ext}` };
    },
  };
}
