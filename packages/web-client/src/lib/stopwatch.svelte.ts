// How long a request has been running: start() when it begins, stop() when it ends; `ms` ticks
// every second in between. Create it while a component initialises (it uses $effect).
export function stopwatch() {
  let started = $state(0);
  let now = $state(0);
  let running = $state(false);

  $effect(() => {
    if (!running) return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  return {
    start() {
      started = now = Date.now();
      running = true;
    },
    stop() {
      running = false;
    },
    get ms() {
      return now - started;
    },
  };
}
