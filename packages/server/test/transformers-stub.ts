// @xenova/transformers is an ES module that jest cannot load. The server's tests never embed
// text (classification is faked), so importing the categorizer only needs these names to exist.
export const env: Record<string, unknown> = {};
export const pipeline = () => Promise.reject(new Error('not available in tests'));
