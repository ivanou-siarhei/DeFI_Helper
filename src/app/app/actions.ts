"use server";
import { auth, configured, signOut } from "@/auth";
import { db } from "@/db";
import { wallets, lots, cycles, snapshots } from "@/db/schema";
import { observe } from "@/observe";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { D, remaining, levels } from "@/core";
import { isAddress, type Address } from "viem";
export async function logout() {
  await signOut({ redirectTo: "/" });
}
export async function change(form: FormData) {
  const userId = configured ? (await auth())?.user?.id : null;
  if (!userId) throw Error("Unauthorized");
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const id = get("id"),
    action = get("action");
  const amount = z.string().regex(/^\d{1,16}(\.\d{1,18})?$/);
  const positive = amount.refine((v) => new D(v).gt(0));
  const date = z.iso
    .date()
    .refine((x) => x <= new Date().toISOString().slice(0, 10));
  let message = "OK";
  try {
    if (action === "wallet") {
      const address = get("address");
      if (!isAddress(address)) return "address";
      const networks = [
        ...new Set(
          z
            .array(z.enum(["Ethereum", "Arbitrum", "Base"]))
            .min(1)
            .parse(form.getAll("network")),
        ),
      ];
      const row = {
        label: z.string().max(40).parse(get("label")),
        address: address.toLowerCase(),
        networks,
        userId,
      };
      const saved = await db
        .insert(wallets)
        .values(row)
        .onConflictDoUpdate({
          target: [wallets.userId, wallets.address],
          set: { label: row.label, networks },
        })
        .returning();
      if (!saved.length) throw Error();
    } else if (action === "delete" || action === "sync") {
      const where = and(
        eq(wallets.userId, userId),
        eq(wallets.id, z.uuid().parse(id)),
      );
      if (action === "delete") {
        await db.delete(wallets).where(where);
      } else {
        const [w] = await db.select().from(wallets).where(where);
        if (!w) throw Error();
        const { data, errors } = await observe(
          w.address as Address,
          w.networks,
        );
        if (data.length)
          await db
            .insert(snapshots)
            .values({ userId, wallet: id, data, errors });
        if (errors.length) message = "unavailable: " + errors.join(", ");
      }
    } else
      await db.transaction(async (tx) => {
        await tx
          .insert(cycles)
          .values({ userId, mode: "active" })
          .onConflictDoNothing();
        await tx
          .select()
          .from(cycles)
          .where(eq(cycles.userId, userId))
          .for("update");
        if (action === "lot") {
          const initial = positive.parse(get("initial"));
          await tx
            .insert(lots)
            .values({
              userId,
              entry: positive.parse(get("entry")),
              initial,
              left: initial,
              date: date.parse(get("date")),
            });
          await tx
            .update(cycles)
            .set({ mode: "active" })
            .where(eq(cycles.userId, userId));
        } else if (action === "wait") {
          const all = await tx
            .select()
            .from(lots)
            .where(eq(lots.userId, userId));
          if (!all.length || all.some((x) => new D(x.left).gt(0)))
            throw Error();
          await tx
            .update(cycles)
            .set({ mode: "waiting_for_ath" })
            .where(eq(cycles.userId, userId));
        } else if (action === "completed" || action === "skipped") {
          const where = and(
            eq(lots.userId, userId),
            eq(lots.id, z.uuid().parse(id)),
            eq(lots.version, Number(get("version"))),
          );
          const [lot] = await tx.select().from(lots).where(where).for("update");
          const level = Number(get("level"));
          if (
            !lot ||
            !levels.includes(level) ||
            lot.actions.some((a) => a.level === level) ||
            !new D(lot.left).gt(0)
          )
            throw Error();
          const sold =
            action === "completed" ? positive.parse(get("sold")) : "0";
          const left =
            action === "completed" ? remaining(lot.left, sold) : lot.left;
          if (action === "completed" && level === 60 && left !== "0")
            return Promise.reject(Error());
          const day = date.parse(get("date"));
          if (day < lot.date) throw Error();
          const info = {
            received: amount.or(z.literal("")).parse(get("received")),
            deposited: amount.or(z.literal("")).parse(get("deposited")),
            network: z.string().max(50).parse(get("network")),
            protocol: z.string().max(50).parse(get("protocol")),
            tx: z
              .string()
              .regex(/^(0x[a-fA-F0-9]{64})?$/)
              .parse(get("tx")),
          };
          await tx
            .update(lots)
            .set({
              left,
              version: lot.version + 1,
              actions: [
                ...lot.actions,
                { level, sold, date: day, status: action, ...info },
              ],
            })
            .where(where);
        } else throw Error();
      });
    revalidatePath("/app", "layout");
    return message;
  } catch {
    return "invalid";
  }
}
import { createHash, randomBytes } from "node:crypto";
import { telegram, watches, events } from "@/db/schema";
export async function linkBot() {
  const userId = configured ? (await auth())?.user?.id : null;
  if (
    !userId ||
    !process.env.TELEGRAM_BOT_TOKEN ||
    !process.env.TELEGRAM_BOT_NAME
  )
    return null;
  const code = randomBytes(24).toString("base64url");
  const item = {
    hash: createHash("sha256").update(code).digest("hex"),
    expires: new Date(Date.now() + 600000),
  };
  await db
    .insert(telegram)
    .values({ userId, ...item })
    .onConflictDoUpdate({ target: telegram.userId, set: item });
  return `https://t.me/${encodeURIComponent(process.env.TELEGRAM_BOT_NAME)}?start=${code}`;
}
export async function notification(action: string) {
  const userId = configured ? (await auth())?.user?.id : null;
  if (!userId) throw Error("Unauthorized");
  if (action === "unlink") {
    await db.delete(telegram).where(eq(telegram.userId, userId));
    await db
      .update(events)
      .set({ state: "cancelled" })
      .where(and(eq(events.userId, userId), eq(events.state, "pending")));
  } else
    await db
      .update(telegram)
      .set({ enabled: action === "on" ? 1 : 0 })
      .where(eq(telegram.userId, userId));
  revalidatePath("/app/settings");
}
export async function activate(id: string, level: number) {
  const userId = configured ? (await auth())?.user?.id : null;
  if (!userId || !levels.includes(level)) throw Error();
  await db.transaction(async (tx) => {
    const where = and(eq(watches.userId, userId), eq(watches.lot, id));
    const [w] = await tx.select().from(watches).where(where).for("update");
    if (w?.states[level] === "already_crossed")
      await tx
        .update(watches)
        .set({ states: { ...w.states, [level]: "armed" } })
        .where(where);
  });
  revalidatePath("/app/gm-strategy");
}
export async function snapshot(id: string) {
  const userId = configured ? (await auth())?.user?.id : null;
  if (!userId) throw Error("Unauthorized");
  const [row] = await db
    .select({ data: snapshots.data })
    .from(snapshots)
    .where(
      and(eq(snapshots.userId, userId), eq(snapshots.id, z.uuid().parse(id))),
    );
  return row?.data ?? null;
}
