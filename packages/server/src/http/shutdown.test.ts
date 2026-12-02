import { createServer, Server } from 'http';
import type { AddressInfo } from 'net';
import { shutDown } from './shutdown';

const listening = (server: Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );

describe('shutDown', () => {
  it('lets a request in progress finish, then exits 0', async () => {
    let finish = () => {};
    const server = createServer((req, res) => {
      finish = () => res.end('done');
    });
    const port = await listening(server);
    const response = fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    await new Promise((resolve) => setTimeout(resolve, 50));

    const exits: number[] = [];
    shutDown(server, { log: () => {}, exit: (code) => exits.push(code), timeoutMs: 5000 });
    expect(exits).toEqual([]);
    finish();
    expect(await response).toBe('done');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(exits).toEqual([0]);
  });

  it('exits 1 when requests outlast the timeout', async () => {
    const server = createServer(() => {}); // never answers
    const port = await listening(server);
    fetch(`http://127.0.0.1:${port}/`).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 50));

    const exits: number[] = [];
    shutDown(server, { log: () => {}, exit: (code) => exits.push(code), timeoutMs: 50 });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(exits).toEqual([1]);
    server.closeAllConnections();
  });
});
