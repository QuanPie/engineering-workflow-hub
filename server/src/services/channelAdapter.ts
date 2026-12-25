export type BotPlatform = "telegram" | "line";

export interface BotCardAction {
  label: string;
  data: string;
}

export interface BotCardPayload {
  title: string;
  caseId?: string;
  caseNo?: string;
  body: string;
  fields?: Array<{ label: string; value: string }>;
  actions?: BotCardAction[];
}

export interface SendCardOptions {
  replyToken?: string;
  replyToMessageId?: string;
}

export interface SendCardResult {
  ok: boolean;
  externalMessageId?: string;
  error?: string;
}

export interface NormalizedIncomingEvent {
  platform: BotPlatform;
  eventKind: "message" | "action";
  chatId: string;
  isGroup: boolean;
  senderExternalId: string;
  messageId: string;
  replyToExternalMessageId?: string;
  replyToken?: string;
  text?: string;
  actionData?: string;
  mediaId?: string;
  mediaType?: "image";
  isBotMention?: boolean;
}

export interface DownloadedMedia {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

export interface ChannelAdapter {
  readonly platform: BotPlatform;
  isConfigured: () => boolean;
  sendCard: (targetChatId: string, card: BotCardPayload, opts?: SendCardOptions) => Promise<SendCardResult>;
  sendText: (targetChatId: string, text: string, opts?: SendCardOptions) => Promise<SendCardResult>;
  parseIncoming: (payload: unknown) => NormalizedIncomingEvent[];
  downloadMedia: (mediaId: string) => Promise<DownloadedMedia>;
}

const adapterRegistry = new Map<BotPlatform, ChannelAdapter>();

export function registerChannelAdapter(adapter: ChannelAdapter): void {
  adapterRegistry.set(adapter.platform, adapter);
}

export function getChannelAdapter(platform: BotPlatform): ChannelAdapter | undefined {
  return adapterRegistry.get(platform);
}

export function listChannelAdapters(): ChannelAdapter[] {
  return [...adapterRegistry.values()];
}
