const dateKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Zurich" });
const shortDate = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "Europe/Zurich" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Zurich" });

export function formatApplicationTime(receivedAt: string, now = new Date()): string {
  const received = new Date(receivedAt);
  const clock = time.format(received);
  return dateKey.format(received) === dateKey.format(now) ? clock : `${shortDate.format(received)}, ${clock}`;
}
