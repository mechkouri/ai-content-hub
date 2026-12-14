/** Tells the screen when a simple request has been waiting long: the free server is probably waking up. */

export const SLOW_AFTER_MS = 4000;

type Listener = (slow: boolean) => void;
const listeners = new Set<Listener>();
let waiting = 0;

const change = (by: number) => {
  const was = waiting > 0;
  waiting += by;
  if (was !== waiting > 0) listeners.forEach((l) => l(waiting > 0));
};

export function onSlow(listener: Listener) {
  listeners.add(listener);
  if (waiting > 0) listener(true);
  return () => {
    listeners.delete(listener);
  };
}

export function watch<T>(request: Promise<T>): Promise<T> {
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    change(1);
  }, SLOW_AFTER_MS);
  return request.finally(() => {
    clearTimeout(timer);
    if (late) change(-1);
  });
}
