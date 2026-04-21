import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { findBoard, loadConfig } from "../../config.js";
import { readJsonBody, sendJson } from "../http.js";
import { resolveLocTarget } from "../source-target.js";
import { patchInlineStyle } from "../style-patch.js";
import {
  insertElement,
  removeElement,
  replaceElementText,
} from "../source-ops.js";

interface RouteMount {
  use(
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ): unknown;
}

interface CurrentSelection {
  ts: number;
  board: string | null;
  items: Array<{
    loc?: string | null;
    text?: string | null;
    tag?: string | null;
    rect?: { x: number; y: number; w: number; h: number } | null;
    styles?: Record<string, string> | null;
  }>;
  pickId?: string;
}

interface Proposal {
  id: string;
  createdAt: number;
  resolvedAt?: number;
  status: "pending" | "applied" | "discarded";
  rationale?: string;
  target:
    | { kind: "selection" }
    | { kind: "loc"; board: string; loc: string }
    | { kind: "text"; board: string; text: string };
  change:
    | { kind: "patch-style"; styles: Record<string, string> }
    | { kind: "replace-text"; newText: string }
    | {
        kind: "insert";
        position: "before" | "after" | "child-start" | "child-end";
        snippet: string;
      }
    | { kind: "remove" };
  applyError?: string;
}

export function installSelectionProposalRoutes(app: RouteMount, cwd: string): void {
  let currentSelection: CurrentSelection = {
    ts: 0,
    board: null,
    items: [],
  };
  const proposals: Proposal[] = [];
  let proposalSeq = 0;

  const mkProposalId = (): string => {
    proposalSeq += 1;
    return `p${Date.now().toString(36)}${proposalSeq}`;
  };

  app.use("/__boardwright/selection", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "GET") {
      sendJson(res, 200, currentSelection);
      return;
    }
    if (req.method === "POST") {
      try {
        const payload = await readJsonBody<Partial<CurrentSelection>>(req);
        currentSelection = {
          ts: Date.now(),
          board: typeof payload.board === "string" ? payload.board : null,
          items: Array.isArray(payload.items) ? payload.items : [],
          pickId: typeof payload.pickId === "string" ? payload.pickId : undefined,
        };
        sendJson(res, 200, { ok: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        sendJson(res, 400, { ok: false, reason: msg });
      }
      return;
    }
    sendJson(res, 405, { ok: false, reason: "method not allowed" });
  });

  app.use("/__boardwright/proposals", async (req, res) => {
    await handleProposals(req, res, cwd, currentSelection, proposals, mkProposalId);
  });
}

async function handleProposals(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
  currentSelection: CurrentSelection,
  proposals: Proposal[],
  mkProposalId: () => string,
): Promise<void> {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const urlPath = (req.url || "").split("?")[0];
  const parts = urlPath.split("/").filter(Boolean);
  const maybeId = parts[0];
  const maybeAction = parts[1];

  if (!maybeId) {
    if (req.method === "GET") {
      sendJson(res, 200, { proposals: proposals.filter((p) => p.status === "pending") });
      return;
    }
    if (req.method === "POST") {
      await createProposal(req, res, proposals, mkProposalId);
      return;
    }
    sendJson(res, 405, { ok: false, reason: "method not allowed" });
    return;
  }

  const proposal = proposals.find((x) => x.id === maybeId);
  if (!proposal) {
    sendJson(res, 404, { ok: false, reason: "proposal not found" });
    return;
  }
  if (!maybeAction && req.method === "GET") {
    sendJson(res, 200, { proposal });
    return;
  }
  if (req.method === "POST" && (maybeAction === "apply" || maybeAction === "discard")) {
    await resolveProposal(res, cwd, currentSelection, proposal, maybeAction);
    return;
  }
  sendJson(res, 405, { ok: false, reason: "method not allowed" });
}

async function createProposal(
  req: IncomingMessage,
  res: ServerResponse,
  proposals: Proposal[],
  mkProposalId: () => string,
): Promise<void> {
  try {
    const payload = await readJsonBody<Partial<Proposal>>(req);
    if (!payload.target || typeof payload.target !== "object") {
      sendJson(res, 400, { ok: false, reason: "missing target" });
      return;
    }
    if (!payload.change || typeof payload.change !== "object") {
      sendJson(res, 400, { ok: false, reason: "missing change" });
      return;
    }
    const proposal: Proposal = {
      id: mkProposalId(),
      createdAt: Date.now(),
      status: "pending",
      rationale: typeof payload.rationale === "string" ? payload.rationale : undefined,
      target: payload.target as Proposal["target"],
      change: payload.change as Proposal["change"],
    };
    proposals.push(proposal);
    pruneResolvedProposals(proposals);
    sendJson(res, 200, { ok: true, proposal });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 400, { ok: false, reason: msg });
  }
}

async function resolveProposal(
  res: ServerResponse,
  cwd: string,
  currentSelection: CurrentSelection,
  proposal: Proposal,
  action: "apply" | "discard",
): Promise<void> {
  if (proposal.status !== "pending") {
    sendJson(res, 409, {
      ok: false,
      reason: `already ${proposal.status}`,
      proposal,
    });
    return;
  }
  if (action === "discard") {
    proposal.status = "discarded";
    proposal.resolvedAt = Date.now();
    sendJson(res, 200, { ok: true, proposal });
    return;
  }
  try {
    const { board, hint } = resolveProposalTarget(currentSelection, proposal);
    const cfg = await loadConfig(cwd);
    const boardCfg = findBoard(cfg, board);
    if (!boardCfg) throw new Error(`board "${board}" not found`);
    const target = resolveLocTarget(cwd, boardCfg.entry, hint);
    const src = await readFile(target.abs, "utf-8");
    const result = applyProposalChange(src, hint, proposal);

    if (result.changed) {
      await writeFile(target.abs, result.patched, "utf-8");
    }
    if (!result.changed && result.reason) throw new Error(result.reason);
    proposal.status = "applied";
    proposal.resolvedAt = Date.now();
    sendJson(res, 200, { ok: true, proposal, changed: result.changed });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    proposal.applyError = msg;
    sendJson(res, 400, { ok: false, reason: msg, proposal });
  }
}

function resolveProposalTarget(
  currentSelection: CurrentSelection,
  proposal: Proposal,
): { board: string; hint: { loc?: string; text?: string } } {
  const hint: { loc?: string; text?: string } = {};
  if (proposal.target.kind === "selection") {
    if (!currentSelection.board || currentSelection.items.length === 0) {
      throw new Error("selection target has no live selection in the overview");
    }
    const first = currentSelection.items[0];
    if (first.loc) hint.loc = first.loc;
    else if (first.text) hint.text = first.text;
    return { board: currentSelection.board, hint };
  }
  if (proposal.target.kind === "loc") {
    hint.loc = proposal.target.loc;
    return { board: proposal.target.board, hint };
  }
  hint.text = proposal.target.text;
  return { board: proposal.target.board, hint };
}

function applyProposalChange(
  src: string,
  hint: { loc?: string; text?: string },
  proposal: Proposal,
): { patched: string; changed: boolean; reason?: string } {
  if (proposal.change.kind === "patch-style") {
    return patchInlineStyle(src, hint, proposal.change.styles);
  }
  if (proposal.change.kind === "replace-text") {
    return replaceElementText(src, hint, proposal.change.newText);
  }
  if (proposal.change.kind === "insert") {
    return insertElement(src, hint, proposal.change.position, proposal.change.snippet);
  }
  return removeElement(src, hint);
}

function pruneResolvedProposals(proposals: Proposal[]): void {
  const cutoff = Date.now() - 10 * 60_000;
  for (let i = proposals.length - 1; i >= 0; i--) {
    const p = proposals[i];
    if (p.status !== "pending" && (p.resolvedAt ?? 0) < cutoff) {
      proposals.splice(i, 1);
    }
  }
}
