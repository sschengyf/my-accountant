import type { NextFunction, Request, Response } from 'express';
import { localHost, localOnly } from './local-only';

const check = (headers: Record<string, string>) => {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const req = {
    headers: lower,
    get: (name: string) => lower[name.toLowerCase()],
  } as unknown as Request;
  let status = 0;
  const res = {
    status: (code: number) => ((status = code), res),
    json: () => res,
  } as unknown as Response;
  let passed = false;
  localOnly(req, res, (() => (passed = true)) as NextFunction);
  return passed ? 'next' : status;
};

const CLIENT = { 'X-Accountant-Client': '1' };

describe('localOnly', () => {
  it.each([
    [{ ...CLIENT, Host: 'localhost:8080' }],
    [{ ...CLIENT, Host: '127.0.0.1:3001', Origin: 'http://localhost:8080' }],
    [{ ...CLIENT, Host: '[::1]:3001' }],
  ])('lets a local request through: %j', (headers) => {
    expect(check(headers)).toBe('next');
  });

  it.each([
    [{ Host: 'localhost:8080' }],
    [{ 'X-Accountant-Client': 'yes', Host: 'localhost:8080' }],
    [{ ...CLIENT, Host: 'attacker.example' }],
    [{ ...CLIENT, Host: 'localhost.attacker.example:8080' }],
    [{ ...CLIENT, Host: 'localhost:8080', Origin: 'https://example.com' }],
    [{ ...CLIENT, Host: 'localhost:8080', Origin: 'null' }],
    [{ ...CLIENT }],
  ])('refuses %j with 403', (headers) => {
    expect(check(headers)).toBe(403);
  });
});

describe('localHost', () => {
  const run = (host: string) => {
    const req = { headers: { host } } as unknown as Request;
    let status = 0;
    const res = {
      status: (code: number) => ((status = code), res),
      json: () => res,
    } as unknown as Response;
    let passed = false;
    localHost(req, res, (() => (passed = true)) as NextFunction);
    return passed ? 'next' : status;
  };

  it('needs a local Host, without the client header', () => {
    expect(run('localhost:3001')).toBe('next');
    expect(run('evil.example:3001')).toBe(403);
  });
});
