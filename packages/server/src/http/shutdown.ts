import type { Server } from 'http';

// An upload with Ollama takes up to about 180 s; Docker's stop_grace_period is 200 s.
export const SHUTDOWN_TIMEOUT_MS = 190_000;

type ShutdownDeps = {
  log: (line: string) => void;
  exit: (code: number) => void;
  timeoutMs: number;
};

const IDLE_CHECK_MS = 200;

// On SIGTERM: stop accepting connections, let requests in progress finish, then exit. Keep-alive
// connections would hold the server open once their request is done, so idle ones are closed
// until the server has closed; anything still running after the timeout is cut off.
export function shutDown(server: Server, deps: ShutdownDeps): void {
  deps.log('Shutting down: finishing requests in progress.');
  setTimeout(() => {
    deps.log('Shutdown timed out: exiting with requests still running.');
    deps.exit(1);
  }, deps.timeoutMs).unref();
  const idle = setInterval(() => server.closeIdleConnections(), IDLE_CHECK_MS);
  idle.unref();
  server.close(() => {
    clearInterval(idle);
    deps.log('Shut down.');
    deps.exit(0);
  });
  server.closeIdleConnections();
}
