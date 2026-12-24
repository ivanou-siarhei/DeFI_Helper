import { auth, configured } from "@/auth";
import { db } from "@/db";
import {
  wallets,
  lots,
  snapshots,
  cycles,
  watches,
  telegram,
  events,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import Cabinet from "../cabinet";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ tab?: string[] }>;
}) {
  const tab = (await params).tab?.join("/") || "";
  if (
    ![
      "",
      "lending",
      "liquidity",
      "gm-strategy",
      "wallets",
      "settings",
    ].includes(tab)
  )
    notFound();
  const user = configured ? (await auth())?.user : null;
  if (!user?.id) redirect("/auth/signin");
  const [ws, ls, history, cycle, monitors, contact, log] = await Promise.all([
    db.select().from(wallets).where(eq(wallets.userId, user.id)),
    db
      .select()
      .from(lots)
      .where(eq(lots.userId, user.id))
      .orderBy(desc(lots.date)),
    ["", "lending", "liquidity"].includes(tab)
      ? db
          .selectDistinctOn([snapshots.wallet])
          .from(snapshots)
          .where(eq(snapshots.userId, user.id))
          .orderBy(snapshots.wallet, desc(snapshots.at))
      : [],
    db.select().from(cycles).where(eq(cycles.userId, user.id)),
    db.select().from(watches).where(eq(watches.userId, user.id)),
    db.select().from(telegram).where(eq(telegram.userId, user.id)),
    db
      .select()
      .from(events)
      .where(eq(events.userId, user.id))
      .orderBy(desc(events.at))
      .limit(40),
  ]);
  const previous =
    tab === ""
      ? await db
          .select({
            wallet: snapshots.wallet,
            at: snapshots.at,
            id: snapshots.id,
            errors: snapshots.errors,
          })
          .from(snapshots)
          .where(eq(snapshots.userId, user.id))
          .orderBy(desc(snapshots.at))
          .limit(100)
      : [];
  return (
    <Cabinet
      previous={previous}
      log={log}
      monitors={monitors}
      bot={!!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_NAME)}
      linked={!!contact[0]?.chat}
      enabled={!!contact[0]?.enabled}
      tab={tab}
      email={user.email || ""}
      ws={ws}
      ls={ls}
      history={history}
      waiting={cycle[0]?.mode === "waiting_for_ath"}
    />
  );
}
