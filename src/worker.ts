import "dotenv/config";
import { createHash } from "node:crypto";
import { and, eq, gt, lt, inArray, desc, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  events,
  lots,
  snapshots,
  telegram,
  wallets,
  watches,
} from "@/db/schema";
import { observe } from "./observe";
import { check } from "./signals";
import { D, plan } from "./core";
import type { Address } from "viem";
const token = process.env.TELEGRAM_BOT_TOKEN;
async function bot(method: string, body: object) {
  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    },
  );
  const result = await response.json();
  if (!result.ok) throw new Error(String(result.parameters?.retry_after || 0));
  return result.result;
}
async function link() {
  const updates = await bot("getUpdates", {
    timeout: 2,
    allowed_updates: ["message"],
  });
  for (const { message: m } of updates) {
    const match = m?.text?.match(/^\/start ([a-zA-Z0-9_-]{32})$/);
    if (!match || m.chat.type !== "private") continue;
    const hash = createHash("sha256").update(match[1]).digest("hex");
    const chat = String(m.chat.id);
    if (
      (await db.select().from(telegram).where(eq(telegram.chat, chat))).length
    )
      continue;
    await db
      .update(telegram)
      .set({ chat, hash: null, expires: null })
      .where(and(eq(telegram.hash, hash), gt(telegram.expires, new Date())));
  }
  if (updates.length)
    await bot("getUpdates", {
      offset: updates.at(-1).update_id + 1,
      timeout: 0,
    });
}
async function scan() {
  const r = await fetch(
    "https://coins.llama.fi/prices/current/coingecko:bitcoin",
    { signal: AbortSignal.timeout(9000) },
  );
  const q = (await r.json()).coins?.["coingecko:bitcoin"];
  if (!(q?.confidence >= 0.95 && q.price > 0 && q.symbol === "BTC"))
    throw Error();
  const asOf = new Date(q.timestamp * 1000);
  if (Math.abs(Date.now() - asOf.getTime()) > 180000) throw Error();
  for (const l of await db.select().from(lots)) {
    if (new D(l.left).isZero()) continue;
    await db.transaction(async (tx) => {
      const [lot] = await tx
        .select()
        .from(lots)
        .where(and(eq(lots.id, l.id), eq(lots.userId, l.userId)))
        .for("update");
      if (!lot || new D(lot.left).isZero()) return;
      const [prev] = await tx
        .select()
        .from(watches)
        .where(eq(watches.lot, l.id))
        .for("update");
      const res = check(
        l.entry,
        lot.actions.map((x) => x.level),
        prev,
        String(q.price),
        asOf,
      );
      if (!res) return;
      await tx
        .insert(watches)
        .values({ userId: l.userId, lot: l.id, ...res.watch })
        .onConflictDoUpdate({ target: watches.lot, set: res.watch });
      const [dest] = await tx
        .select()
        .from(telegram)
        .where(eq(telegram.userId, l.userId));
      for (const level of res.fired)
        await tx
          .insert(events)
          .values({
            userId: l.userId,
            lot: l.id,
            level,
            price: String(q.price),
            at: asOf,
            state: dest?.chat && dest.enabled && token ? "pending" : "disabled",
          })
          .onConflictDoNothing();
    });
  }
}
async function deliver() {
  const due = await db
    .select()
    .from(events)
    .where(and(eq(events.state, "pending"), lt(events.next, new Date())));
  for (const id of new Set(due.map((x) => x.lot))) {
    const batch = due.filter((x) => x.lot === id);
    const { userId, at, price } = batch[0];
    const [dest] = await db
      .select()
      .from(telegram)
      .where(eq(telegram.userId, userId));
    const [l] = await db
      .select()
      .from(lots)
      .where(and(eq(lots.id, id), eq(lots.userId, userId)));
    const active = batch.filter(
      (e) =>
        l &&
        !l.actions.some((a) => a.level === e.level) &&
        !new D(l.left).isZero() &&
        Date.now() - e.at.getTime() < 900000 &&
        dest?.chat &&
        dest.enabled,
    );
    const where = and(
      eq(events.userId, userId),
      inArray(
        events.id,
        batch.map((x) => x.id),
      ),
    );
    if (!active.length) {
      await db.update(events).set({ state: "cancelled" }).where(where);
      continue;
    }
    const lines = plan(l.entry, l.left)
      .filter((p) => active.some((e) => e.level === p.change))
      .map(
        (p) =>
          `${p.change > 0 ? "+" : ""}${p.change}% ($${p.price}) · ${p.pct}% остатка GM · ${p.change > 0 ? "Закрыть лот, затем ждать ATH" : "BTC only (проверить GMX), вручную внести в залог и проверить HF"}`,
      );
    try {
      await bot("sendMessage", {
        chat_id: dest.chat,
        text: `🔔 DeFiHelper · GM BTC/USDC · ${l.date}\nEntry BTC $${l.entry}\nBTC $${price} · DefiLlama / CoinGecko · ${at.toISOString()}\n${lines.join("\n")}\n⚠ Сигнал — не исполненная транзакция`,
      });
    } catch (err) {
      const attempt = batch[0].attempt + 1;
      const backoff = Math.max(
        60 * 2 ** (attempt - 1),
        Number((err as Error).message) || 0,
      );
      await db
        .update(events)
        .set({
          attempt,
          state: attempt >= 5 ? "failed" : "pending",
          next: new Date(Date.now() + backoff * 1000),
        })
        .where(where);
      continue;
    }
    await db
      .update(events)
      .set({ state: "sent" })
      .where(
        and(
          eq(events.userId, userId),
          inArray(
            events.id,
            active.map((x) => x.id),
          ),
        ),
      );
  }
}
async function sync() {
  for (const w of await db.select().from(wallets)) {
    const [last] = await db
      .select({ at: snapshots.at })
      .from(snapshots)
      .where(and(eq(snapshots.wallet, w.id), eq(snapshots.userId, w.userId)))
      .orderBy(desc(snapshots.at))
      .limit(1);
    if (last && Date.now() - last.at.getTime() < 3600000) continue;
    const res = await observe(w.address as Address, w.networks);
    if (res.data.length)
      await db
        .insert(snapshots)
        .values({
          userId: w.userId,
          wallet: w.id,
          data: res.data,
          errors: res.errors,
        });
    if (res.errors.length) console.warn("Partial coverage", res.errors);
  }
}
async function run() {
  await db.transaction(async (tx) => {
    const lock = await tx.execute(
      sql`select pg_try_advisory_xact_lock(8274831) as acquired`,
    );
    if (!lock.rows[0].acquired) return;
    for (const task of [
      token && link,
      process.env.BTC_FEED === "llama-coingecko-btc" && scan,
      token && deliver,
      process.env.SNAPSHOTS_ENABLED === "1" && sync,
    ])
      if (task)
        try {
          await task();
        } catch {
          console.error(task.name, "unavailable");
          process.exitCode = 1;
        }
  });
}
run()
  .catch(() => {
    console.error("Worker unavailable");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
