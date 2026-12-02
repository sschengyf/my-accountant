import type { CategorySuggestion, Classification } from '../pipeline';

type Review = Extract<Classification, { kind: 'review' }>;

// MoneyWiz shows Description as written; keep it plain ASCII.
const ascii = (text: string) => text.replace(/[^\x20-\x7e]/g, '?');

const percent = (share: number) => `${Math.round(share * 100)}%`;

// Where a suggestion comes from: its source with the share, or, for the LLM, whether it is unsure.
const basis = ({ from, share, unsure }: CategorySuggestion) =>
  `${from}${share !== undefined ? ` ${percent(share)}` : unsure ? ', unsure' : ''}`;

// One or two suggested categories; two naming the same category are written as one.
function suggestedText(first: CategorySuggestion, second: CategorySuggestion | undefined): string {
  if (!second) return `Suggested: ${first.category} (${basis(first)})`;
  if (second.category === first.category) {
    return `Suggested: ${first.category} (${basis(first)}; ${basis(second)})`;
  }
  return `Suggested: ${first.category} (${basis(first)}) / ${second.category} (${basis(second)})`;
}

// The Description of a review row (design decision 11): what to look at, starting with
// `[Review]` so it can be searched for in MoneyWiz. `incoming` is a positive amount.
export function reviewDescription(review: Review, incoming: boolean): string {
  const { suggestion, alternative } = review;
  const suggested =
    suggestion?.kind === 'category' ? suggestedText(suggestion, alternative) : undefined;
  if (suggestion?.kind === 'transfer') {
    const accounts = suggestion.accounts.join(' / ');
    return ascii(
      incoming
        ? `[Review] Possible transfer from ${accounts} (delete if imported from ${accounts})`
        : `[Review] Possible transfer -> ${accounts} (change to transfer)`,
    );
  }
  // A Tran Type only transfers use: the transfer comes first, a past category only as a hint.
  if (review.reason === 'possible-transfer') {
    const transfer = incoming
      ? 'Possible transfer from another account (delete if imported from it)'
      : 'Possible transfer (change to transfer)';
    return ascii(`[Review] ${transfer}${suggested ? `; ${suggested}` : ''}`);
  }
  return ascii(suggested ? `[Review] ${suggested}` : '[Review] No suggestion');
}
