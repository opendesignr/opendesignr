import type {
  AskUserBatchFn,
  AskUserBatchInvocation,
  AskUserFn,
  AskUserInvocation,
  Provider,
  ProviderRun,
} from "../providers/index.js";
import type { HistoryStore } from "../history/store.js";
import type { AttachedFile, SelectedElement } from "./types.js";
import type { Job } from "./job-registry.js";
import { appendEvent, finishJob } from "./job-registry.js";
import { registerQuestion } from "./ask-registry.js";
import {
  FIX_SYSTEM_APPEND,
  MAIN_SYSTEM_APPEND,
  REVIEW_SYSTEM_APPEND,
  formatActiveDesignPrompt,
  formatAttachedPrompt,
  formatFilesPrompt,
  readActiveDesignName,
} from "./prompts.js";
import { runTurn, sumCost, sumUsage } from "./turn-runner.js";

export interface RunJobInput {
  userMessage: string;
  resumeId: string | undefined;
  attachment: SelectedElement | null;
  files: AttachedFile[];
  cwd: string;
  provider: Provider;
  serverUrl: string;
  history?: HistoryStore;
}

export async function runJob(job: Job, input: RunJobInput): Promise<void> {
  const reqId = job.id.slice(0, 6);
  const basePrompt = input.attachment
    ? formatAttachedPrompt(input.userMessage, input.attachment)
    : input.userMessage;
  const filesBlock = formatFilesPrompt(input.files);
  // Read the active DS pointer fresh on every turn — if the user switched DS
  // in the modal, resume-session context must not override them with the old
  // one. The directive is prepended to the user message so the model sees it
  // after any cached system prompt.
  const activeDs = await readActiveDesignName(input.cwd);
  const dsBlock = activeDs ? formatActiveDesignPrompt(activeDs) : "";
  const mainPrompt = dsBlock + (filesBlock ? filesBlock + "\n" + basePrompt : basePrompt);
  const startedAt = Date.now();

  const send = (event: string, data: unknown): void => {
    appendEvent(job, event, data);
  };
  const isAborted = (): boolean => job.aborted;
  const onRunStart = (r: ProviderRun): void => {
    job.currentQuery = r;
  };
  const onRunEnd = (): void => {
    job.currentQuery = null;
  };

  const askUser: AskUserFn = async (req: AskUserInvocation) => {
    const { id, promise } = registerQuestion(job.id);
    send("ask_question", {
      questionId: id,
      question: req.question,
      options: req.options,
      allowSkip: req.allowSkip ?? true,
      allowOther: req.allowOther ?? true,
    });
    const answer = await promise;
    send("ask_answer", {
      questionId: id,
      answer,
    });
    return answer;
  };

  const askUserBatch: AskUserBatchFn = async (req: AskUserBatchInvocation) => {
    const { id, promise } = registerQuestion(job.id);
    send("ask_batch", {
      questionId: id,
      questions: req.questions.map((q) => ({
        question: q.question,
        options: q.options,
        allowSkip: q.allowSkip ?? true,
        allowOther: q.allowOther ?? true,
      })),
    });
    const answer = await promise;
    // The drawer UI packs all answers into `answer.text` as JSON when a batch
    // completes; bare `{aborted: true}` comes through on cancel/TTL. Either
    // way, unmarshal back to the shape the tool handler expects.
    if (answer.aborted) {
      send("ask_answer", { questionId: id, answer: { aborted: true } });
      return { answers: [], aborted: true };
    }
    let answers: Array<{
      choiceId?: string;
      text?: string;
      skipped?: boolean;
    }> = [];
    if (answer.text) {
      try {
        const parsed = JSON.parse(answer.text);
        if (Array.isArray(parsed)) answers = parsed;
      } catch {
        /* ignore malformed payload */
      }
    }
    send("ask_answer", { questionId: id, answer: { batchAnswers: answers } });
    return { answers };
  };

  try {
    // ---------- MAIN TURN ----------
    const main = await runTurn({
      provider: input.provider,
      prompt: mainPrompt,
      resumeId: input.resumeId,
      systemAppend: MAIN_SYSTEM_APPEND,
      cwd: input.cwd,
      serverUrl: input.serverUrl,
      history: input.history,
      reqId,
      label: "main",
      files: input.files,
      events: {
        session: "session",
        text: "text",
        toolUse: "tool_use",
        toolResult: "tool_result",
      },
      send,
      isAborted,
      onRunStart,
      onRunEnd,
      askUser,
      askUserBatch,
    });

    if (main.sessionId) job.sessionId = main.sessionId;
    if (main.aborted) {
      send("aborted", {});
      return;
    }
    if (main.errored) {
      send("error", { message: main.errored });
      return;
    }

    const shouldReview = main.editedFiles.size > 0;
    if (!shouldReview) {
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd,
        duration_ms: main.durationMs,
        result: main.finalText,
        usage: main.usage,
      });
      return;
    }

    // ---------- REVIEW TURN (read-only) ----------
    const editedList = [...main.editedFiles];
    const reviewPrompt =
      `Review the main agent's work.\n\n` +
      `Original user request:\n"""${input.userMessage}"""\n\n` +
      `Files the main agent edited:\n${editedList.map((f) => `- ${f}`).join("\n")}\n\n` +
      `Now run the review workflow and output LGTM or issues per the system prompt.`;

    send("review_start", { files: editedList });

    const review = await runTurn({
      provider: input.provider,
      prompt: reviewPrompt,
      systemAppend: REVIEW_SYSTEM_APPEND,
      cwd: input.cwd,
      serverUrl: input.serverUrl,
      history: input.history,
      reqId,
      label: "review",
      events: {
        text: "review_text",
        toolUse: "review_tool_use",
      },
      send,
      isAborted,
      onRunStart,
      onRunEnd,
    });

    if (review.aborted) {
      send("aborted", {});
      return;
    }
    if (review.errored) {
      send("review_end", { lgtm: true, summary: "(review errored, skipping fix)" });
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd,
        duration_ms: main.durationMs,
        result: main.finalText,
        usage: main.usage,
      });
      return;
    }

    const verdict = (review.finalText ?? "").trim();
    const lgtm = /^\s*LGTM\s*\.?\s*$/i.test(verdict);
    send("review_end", {
      lgtm,
      summary: verdict,
      turns: review.turns,
      duration_ms: review.durationMs,
      cost_usd: review.costUsd,
    });

    if (lgtm) {
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: sumCost(main.costUsd, review.costUsd),
        duration_ms: Date.now() - startedAt,
        result: main.finalText,
        usage: sumUsage(main.usage, review.usage),
      });
      return;
    }

    // ---------- FIX TURN (capped at 1 iteration) ----------
    const fixPrompt =
      dsBlock +
      `An independent reviewer inspected your last changes and flagged these issues:\n\n` +
      `${verdict}\n\n` +
      `Fix each one now. Re-render the affected board after editing so the pixels reflect the fix. Be terse.`;

    send("fix_start", {});

    const fix = await runTurn({
      provider: input.provider,
      prompt: fixPrompt,
      resumeId: main.sessionId ?? input.resumeId,
      systemAppend: FIX_SYSTEM_APPEND,
      cwd: input.cwd,
      serverUrl: input.serverUrl,
      history: input.history,
      reqId,
      label: "fix",
      events: {
        text: "text",
        toolUse: "tool_use",
        toolResult: "tool_result",
      },
      send,
      isAborted,
      onRunStart,
      onRunEnd,
      askUser,
      askUserBatch,
    });

    if (fix.aborted) {
      send("aborted", {});
      return;
    }
    if (fix.errored) {
      send("error", { message: fix.errored });
      return;
    }

    send("end", {
      subtype: fix.subtype ?? main.subtype,
      turns: main.turns + review.turns + fix.turns,
      cost_usd: sumCost(main.costUsd, review.costUsd, fix.costUsd),
      duration_ms: Date.now() - startedAt,
      result: fix.finalText || main.finalText,
      usage: sumUsage(main.usage, review.usage, fix.usage),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[chat ${reqId}] fatal:`, message);
    appendEvent(job, "error", { message });
  } finally {
    process.stderr.write(`[chat ${reqId}] done after ${Date.now() - startedAt}ms\n`);
    finishJob(job);
  }
}
