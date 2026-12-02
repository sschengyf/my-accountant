export const joinNonEmpty = (...fields: string[]): string => fields.filter(Boolean).join(' ');
