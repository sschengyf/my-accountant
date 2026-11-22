// Account numbers compared by their digits only, so `00-0000-0000000-00` and `000000000000000` match.
export const accountDigits = (accountNumber: string) => accountNumber.replace(/\D/g, '');
