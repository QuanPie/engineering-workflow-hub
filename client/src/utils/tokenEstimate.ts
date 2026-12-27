const CJK_OR_FULLWIDTH_RE = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  let weight = 0;
  for (const ch of text) {
    weight += CJK_OR_FULLWIDTH_RE.test(ch) ? 1.5 : 0.25;
  }
  return Math.ceil(weight);
}
