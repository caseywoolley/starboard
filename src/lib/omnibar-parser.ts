import type { OmnibarToken, TextSearchToken } from "@/types/omnibar";
import { findParamByKey, paramToToken } from "./omnibar-parameters";

// key:value shorthand, e.g. tag:react, size:lg, domain:github.com
const KEY_VALUE_RE = /^(\w+):(.+)$/;

export function parseInput(
  raw: string,
  existingTokens: OmnibarToken[]
): { tokens: OmnibarToken[]; remainingText: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { tokens: existingTokens, remainingText: "" };

  const kv = trimmed.match(KEY_VALUE_RE);
  if (kv) {
    const param = findParamByKey(kv[1]);
    if (param) {
      const token = paramToToken(param, kv[2]);
      if (token) {
        return { tokens: [...existingTokens, token], remainingText: "" };
      }
    }
  }

  const token: TextSearchToken = {
    type: "text-search",
    id: crypto.randomUUID(),
    field: "global",
    value: trimmed,
    exact: false,
    negated: false,
  };
  return { tokens: [...existingTokens, token], remainingText: "" };
}
