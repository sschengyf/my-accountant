// ONNX returns one flat array of numTransactions × numCategories probabilities.
// Returns the highest probability for each transaction.
export function maxProbabilityPerRow(
  probabilities: ArrayLike<number>,
  numCategories: number,
): number[] {
  const numRows = Math.floor(probabilities.length / numCategories);
  return Array.from({ length: numRows }, (_, row) =>
    Math.max(
      ...Array.prototype.slice.call(probabilities, row * numCategories, (row + 1) * numCategories),
    ),
  );
}
