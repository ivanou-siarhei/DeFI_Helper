import { D, plan } from "./core";
import type { Trigger } from "./db/schema";
export type Watch = {
  states: Record<string, Trigger>;
  price: string;
  asOf: Date;
};
export function check(
  entry: string,
  done: number[],
  prev: Watch | undefined,
  price: string,
  asOf: Date,
  now = Date.now(),
) {
  const time = asOf.getTime();
  if (
    !Number.isFinite(time) ||
    time > now + 5000 ||
    now - time > 180000 ||
    (prev && prev.asOf.getTime() >= time) ||
    !new D(price).isPositive() ||
    !new D(price).isFinite() ||
    new D(price).eq(0)
  )
    return null;
  const states = { ...prev?.states };
  const fired: number[] = [];
  for (const { change, price: target } of plan(entry, "1")) {
    const state = states[change];
    if (done.includes(change) || state === "triggered") continue;
    const hit = change > 0 ? target.lte(price) : target.gte(price);
    if (!hit) states[change] = "armed";
    else if (!state || state === "already_crossed")
      states[change] = "already_crossed";
    else if (
      state === "confirming" &&
      prev &&
      time - prev.asOf.getTime() <= 240000
    ) {
      states[change] = "triggered";
      fired.push(change);
    } else states[change] = "confirming";
  }
  return { watch: { states, price, asOf }, fired };
}
