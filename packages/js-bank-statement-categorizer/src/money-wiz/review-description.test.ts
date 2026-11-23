import type { Classification, ReviewReason } from '../pipeline';
import { reviewDescription } from './review-description';

const review = (
  reason: ReviewReason,
  suggestion?: Extract<Classification, { kind: 'review' }>['suggestion'],
) => ({ kind: 'review' as const, source: 'review' as const, reason, suggestion });

describe('reviewDescription', () => {
  it('suggests a category with its source and share', () => {
    expect(
      reviewDescription(
        review('history-mixed', {
          kind: 'category',
          category: 'Food > Groceries',
          share: 0.724,
          from: 'history',
        }),
        false,
      ),
    ).toBe('[Review] Suggested: Food > Groceries (history 72%)');
  });

  it('asks to change a possible outgoing transfer, and to delete a possible incoming one', () => {
    const multiple = review('rule-multiple-accounts', {
      kind: 'transfer',
      accounts: ['ANZ go', 'ASB Budget'],
    });
    expect(reviewDescription(multiple, false)).toBe(
      '[Review] Possible transfer -> ANZ go / ASB Budget (change to transfer)',
    );
    expect(reviewDescription(multiple, true)).toBe(
      '[Review] Possible transfer from ANZ go / ASB Budget (delete if imported from ANZ go / ASB Budget)',
    );
  });

  it('describes a transfer-only Tran Type without candidates in both directions', () => {
    expect(reviewDescription(review('possible-transfer'), false)).toBe(
      '[Review] Possible transfer (change to transfer)',
    );
    expect(reviewDescription(review('possible-transfer'), true)).toBe(
      '[Review] Possible transfer from another account (delete if imported from it)',
    );
  });

  it('puts the transfer first for a transfer-only Tran Type with a past category', () => {
    const withCategory = review('possible-transfer', {
      kind: 'category',
      category: 'Income',
      share: 1,
      from: 'history',
    });
    expect(reviewDescription(withCategory, true)).toBe(
      '[Review] Possible transfer from another account (delete if imported from it); Suggested: Income (history 100%)',
    );
    expect(reviewDescription(withCategory, false)).toBe(
      '[Review] Possible transfer (change to transfer); Suggested: Income (history 100%)',
    );
  });

  it('replaces characters outside ASCII', () => {
    expect(
      reviewDescription(
        review('low-confidence', { kind: 'category', category: 'Café', share: 0.4, from: 'onnx' }),
        false,
      ),
    ).toBe('[Review] Suggested: Caf? (onnx 40%)');
  });

  it.each<ReviewReason>([
    'rule-multiple-accounts',
    'history-mixed',
    'history-transfer-mixed',
    'history-single-transfer',
    'history-unknown-account',
    'possible-transfer',
    'uploaded-accounts-unknown',
    'low-confidence',
    'invalid-category',
    'no-categories',
    'classifier-failed',
  ])('gives every reason a searchable text: %s', (reason) => {
    expect(reviewDescription(review(reason), false)).toMatch(/^\[Review\] [ -~]+$/);
  });
});
