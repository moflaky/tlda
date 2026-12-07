// The only module allowed to read the real time. Everything else calls now().
type Clock = () => Date;

const realClock: Clock = () => new Date();
let current: Clock = realClock;

export function now(): Date {
  return current();
}

export function nowIso(): string {
  return now().toISOString();
}

/** Tests and e2e: freeze or script time. Pass nothing to restore the real clock. */
export function setClock(fn?: Clock | Date | string): void {
  if (fn === undefined) current = realClock;
  else if (typeof fn === "function") current = fn;
  else {
    const fixed = new Date(fn);
    current = () => new Date(fixed);
  }
}

/** Dev only (see devClock.ts): shift the real clock by a fixed number of milliseconds. */
export function setClockOffset(ms: number): void {
  current = () => new Date(realClock().getTime() + ms);
}
