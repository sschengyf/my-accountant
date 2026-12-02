import { merchantKey, Transaction } from 'js-bank-statement-core';
import type { Classifier, ClassifierPrediction } from '../classifier';
import { chat } from './chat';
import type { OllamaConfig } from './config';
import { parseReply } from './parse-reply';
import { chatMessages } from './prompt';

export type OllamaDeps = { fetch: typeof fetch; now: () => number };

type Skipped = 'unavailable' | 'deadline' | 'timeout' | 'unreadable';

const WARNINGS: Record<Skipped, (account: string, n: number) => string> = {
  unavailable: (account, n) =>
    `Ollama unavailable: ${n} merchant(s) of ${account} not classified by Ollama.`,
  deadline: (account, n) =>
    `Ollama deadline reached: ${n} merchant(s) of ${account} not classified by Ollama.`,
  timeout: (account, n) => `Ollama timed out on ${n} merchant(s) of ${account}.`,
  unreadable: (account, n) => `Ollama gave ${n} unreadable replies for ${account}.`,
};

// The Ollama classifier for one upload (design decision 8): one request per account and merchant
// key (rows without a merchant key per payee and memo), one at a time, each within the request
// timeout and all within the upload's deadline, counted from the first request. After Ollama
// turns out to be unreachable it is not asked again in this upload. Merchants without an answer
// are left undefined.
export function ollamaClassifier(
  config: OllamaConfig,
  deps: OllamaDeps = { fetch, now: Date.now },
): Classifier {
  let started: number | undefined;
  let unavailable = false;
  const answered = new Map<string, ClassifierPrediction>(); // by account and merchant key

  async function ask(
    transaction: Transaction,
    messages: ReturnType<typeof chatMessages>,
  ): Promise<ClassifierPrediction | Skipped> {
    if (unavailable) return 'unavailable';
    started ??= deps.now();
    const remaining = config.deadlineMs - (deps.now() - started);
    if (remaining <= 0) return 'deadline';
    const timeoutMs = Math.min(config.timeoutMs, remaining);
    const result = await chat(config, messages, timeoutMs, deps.fetch);
    if (!result.ok) {
      if (result.failure === 'unavailable') unavailable = true;
      // A request cut short by the deadline, not by its own timeout.
      if (result.failure === 'timeout' && timeoutMs < config.timeoutMs) return 'deadline';
      return result.failure;
    }
    const reply = parseReply(result.content);
    return reply.ok
      ? { source: 'llm', category: reply.category, confident: reply.confident }
      : 'unreadable';
  }

  return {
    name: 'Ollama',
    classify: async (transactions, context) => {
      // A row without a merchant key (no letters in the payee) is keyed by its own payee and memo.
      const keys = transactions.map((t) => {
        const merchant = merchantKey(t);
        return merchant === ''
          ? `${context.account}\u0000text\u0000${t.Payee}\u0000${t.Memo ?? ''}`
          : `${context.account}\u0000key\u0000${merchant}`;
      });
      const firstRow = new Map<string, number>();
      keys.forEach((key, i) => !firstRow.has(key) && firstRow.set(key, i));
      const skipped = new Map<Skipped, number>();
      for (const [key, row] of firstRow) {
        if (answered.has(key)) continue;
        const transaction = transactions[row];
        const answer = await ask(transaction, chatMessages(context, transaction));
        if (typeof answer === 'string') skipped.set(answer, (skipped.get(answer) ?? 0) + 1);
        else answered.set(key, answer);
      }
      return {
        ok: true,
        predictions: keys.map((key) => answered.get(key)),
        warnings: [...skipped].map(([reason, n]) => WARNINGS[reason](context.account, n)),
      };
    },
  };
}
