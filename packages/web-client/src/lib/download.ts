// Hands the CSV to the browser as a file download. Nothing leaves the machine. The link is in
// the document while clicked and the URL is kept for a while: Safari can drop a download whose
// URL is revoked straight away.
const REVOKE_AFTER_MS = 10_000;

export function downloadCsv(csv: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
