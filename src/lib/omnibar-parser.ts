import type { OmnibarToken } from "@/types/omnibar";
import { findParamByKey, paramToToken } from "./omnibar-parameters";
import { naturalTokens } from "./omnibar-natural";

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

  return { tokens: [...existingTokens, ...naturalTokens(trimmed)], remainingText: "" };
}
