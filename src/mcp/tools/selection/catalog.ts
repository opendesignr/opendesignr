import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export interface SelectByDescArgs {
  board?: string;
  description?: string;
  limit?: number;
}

interface CatalogEntryDto {
  loc: string | null;
  tag: string;
  text: string;
  role: string | null;
  rect: { x: number; y: number; w: number; h: number };
  styles: {
    color: string;
    backgroundColor: string;
    fontSize: string;
    fontWeight: string;
  };
}

function scoreCandidate(entry: CatalogEntryDto, words: string[]): number {
  const text = entry.text.toLowerCase();
  const tag = entry.tag.toLowerCase();
  const role = (entry.role || "").toLowerCase();
  const bg = (entry.styles.backgroundColor || "").toLowerCase();
  let score = 0;
  for (const w of words) {
    if (!w) continue;
    if (text.includes(w)) score += 8;
    if (tag === w) score += 4;
    if (role === w) score += 3;
    // Simple color keyword matches.
    if (w === "red" && /rgb\((2[0-9]{2}|1[8-9][0-9]),\s*\d+,\s*\d+\)/.test(bg)) score += 2;
    if (w === "blue" && /rgb\(\d+,\s*\d+,\s*(2[0-9]{2}|1[8-9][0-9])\)/.test(bg)) score += 2;
    if (w === "green" && /rgb\(\d+,\s*(2[0-9]{2}|1[8-9][0-9]),\s*\d+\)/.test(bg)) score += 2;
    if (w === "button" && (tag === "button" || role === "button")) score += 4;
    if (w === "heading" && /^h[1-6]$/.test(tag)) score += 4;
    if (w === "link" && (tag === "a" || role === "link")) score += 3;
    if (w === "image" && tag === "img") score += 3;
    // Position/size hints.
    if (w === "large" && entry.rect.w * entry.rect.h > 120_000) score += 1;
    if (w === "small" && entry.rect.w * entry.rect.h < 10_000) score += 1;
  }
  // Prefer elements with a loc — without one, we can't do a follow-up patch.
  if (entry.loc) score += 1;
  return score;
}

export async function toolSelectByDescription(
  args: SelectByDescArgs,
  getCatalog: (board: string) => Promise<CatalogEntryDto[]>,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.description || typeof args.description !== "string") {
    throw new Error("`description` is required");
  }
  const limit = Math.max(1, Math.min(20, args.limit ?? 5));
  const entries = await getCatalog(args.board);
  const words = args.description
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  const ranked = entries
    .map((e) => ({ entry: e, score: scoreCandidate(e, words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  if (ranked.length === 0) {
    return {
      content: [
        {
          type: "text",
          text:
            "No candidates matched the description. The board has " +
            String(entries.length) +
            " visible elements. Try a more specific phrase or call get_current_selection after the user picks manually.",
        },
      ],
    };
  }

  const top = ranked[0];
  const runaway = ranked.length === 1 || top.score >= ranked[1].score * 1.8;
  const body = {
    best: runaway ? top.entry : null,
    candidates: ranked.map((r) => ({
      loc: r.entry.loc,
      tag: r.entry.tag,
      text: r.entry.text,
      role: r.entry.role,
      rect: r.entry.rect,
      score: r.score,
    })),
    totalCatalog: entries.length,
    words,
  };
  return {
    content: [{ type: "text", text: JSON.stringify(body, null, 2) }],
  };
}
