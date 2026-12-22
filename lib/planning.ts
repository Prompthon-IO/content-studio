import type { Profile } from "./channels";
import type { Destination, Entry, Plan, Release } from "./model";

export function completed(plan: Plan, history: Release[]) {
  return history.find(
    (r) => r.channel === plan.channel && r.planId === plan.id,
  );
}

export function pending(entry: Entry) {
  return entry.plans.filter((plan) => !completed(plan, entry.releases));
}

export function arrange(
  plans: Plan[],
  channel: Destination,
  active: boolean,
  defaults?: Profile["data"],
  now = new Date(),
) {
  if (active && defaults && !defaults.enabled) return plans;
  const rest = plans.filter((p) => p.channel !== channel);
  if (!active) return rest;
  let at: string | null = null;
  if (defaults?.time) {
    const [hour, minute] = defaults.time.split(":").map(Number);
    const next = new Date(now);
    next.setHours(hour, minute, 0, 0);
    if (next <= now) {
      next.setDate(next.getDate() + 1);
      next.setHours(hour, minute, 0, 0);
    }
    // A skipped clock time during the spring transition needs manual selection.
    if (next.getHours() === hour && next.getMinutes() === minute)
      at = next.toISOString();
  }
  return [
    ...rest,
    { id: crypto.randomUUID(), channel, at, note: defaults?.note ?? "" },
  ];
}

export function localInput(at: string | null) {
  if (!at) return "";
  const d = new Date(at);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

export function utcInput(value: string) {
  if (!value) return null;
  const d = new Date(value);
  if (!Number.isFinite(d.getTime()) || localInput(d.toISOString()) !== value)
    throw Error("请选择有效的本地时间");
  return d.toISOString();
}

export function when(at: string | null) {
  return at
    ? new Intl.DateTimeFormat("zh-CN", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        year: "numeric",
      }).format(new Date(at))
    : "时间待定";
}
