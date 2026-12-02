import type { NextFunction, Request, Response } from 'express';

export const CLIENT_HEADER = 'X-Accountant-Client';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const hostname = (value: string) => {
  try {
    return new URL(value).hostname;
  } catch {
    return undefined;
  }
};

const isLocal = (value: string | undefined) =>
  value !== undefined && LOCAL_HOSTS.has(hostname(value) ?? '');

const forbidden = (res: Response) =>
  res.status(403).json({ error: 'Forbidden: requests must come from the local web client.' });

// Guards every /api endpoint against DNS rebinding: a page whose own domain resolves to
// 127.0.0.1 could otherwise read the answers. Host must name this machine.
export function localHost(req: Request, res: Response, next: NextFunction): void {
  if (isLocal(`http://${req.headers.host ?? ''}`)) return next();
  forbidden(res);
}

// Guards the endpoints that write data. Binding to 127.0.0.1 does not stop another web page open
// in the user's browser from posting a form to localhost: such a simple request is sent without a
// CORS preflight. A custom header forces a preflight, which this server never answers, and
// Origin, when sent, must name this machine. Host is checked as for every endpoint.
export function localOnly(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const allowed = req.get(CLIENT_HEADER) === '1' && (origin === undefined || isLocal(origin));
  if (allowed) return localHost(req, res, next);
  forbidden(res);
}
