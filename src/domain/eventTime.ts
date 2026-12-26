/** Length of one round from the event's time, rounded up to five minutes. The server rule is `round_minutes`. */
export function roundMinutes(minutes: number, perChild: boolean, children: number): number {
  const raw = perChild ? minutes * Math.max(1, children) : minutes;
  return Math.min(1440, Math.max(5, Math.ceil(raw / 5) * 5));
}
