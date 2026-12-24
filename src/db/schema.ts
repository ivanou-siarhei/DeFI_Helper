import {
  pgTable,
  text,
  timestamp,
  integer,
  primaryKey,
  unique,
  jsonb,
  uuid,
} from "drizzle-orm/pg-core";
export const users = pgTable("user", {
  id: text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text(),
  email: text().unique(),
  emailVerified: timestamp(),
  image: text(),
});
const owner = () =>
  text()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
export const accounts = pgTable(
  "account",
  {
    userId: owner(),
    type: text().notNull(),
    provider: text().notNull(),
    providerAccountId: text().notNull(),
    refresh_token: text(),
    access_token: text(),
    expires_at: integer(),
    token_type: text(),
    scope: text(),
    id_token: text(),
    session_state: text(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);
export const sessions = pgTable("session", {
  sessionToken: text().primaryKey(),
  userId: owner(),
  expires: timestamp().notNull(),
});
export const verification = pgTable(
  "verificationToken",
  {
    identifier: text().notNull(),
    token: text().notNull(),
    expires: timestamp().notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);
export const wallets = pgTable(
  "wallets",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: owner(),
    address: text().notNull(),
    label: text().notNull(),
    networks: text().array().notNull(),
  },
  (t) => [unique().on(t.userId, t.address)],
);
export type Observation = {
  protocol: string;
  detail?: string;
  priceTime?: string;
  network: string;
  symbol: string;
  raw: string;
  amount: string;
  usd: string | null;
  source: string;
  asOf: string;
};
export const snapshots = pgTable("wallet_snapshots", {
  id: uuid().defaultRandom().primaryKey(),
  userId: owner(),
  wallet: uuid()
    .notNull()
    .references(() => wallets.id, { onDelete: "cascade" }),
  at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  errors: text().array().notNull().default([]),
  data: jsonb().$type<Observation[]>().notNull(),
});
export type Sale = {
  level: number;
  sold: string;
  received: string;
  deposited: string;
  date: string;
  network: string;
  protocol: string;
  tx: string;
  status: "completed" | "skipped";
};
export const lots = pgTable("gm_lots", {
  id: uuid().defaultRandom().primaryKey(),
  userId: owner(),
  date: text().notNull(),
  entry: text().notNull(),
  initial: text().notNull(),
  left: text().notNull(),
  version: integer().notNull().default(0),
  actions: jsonb().$type<Sale[]>().notNull().default([]),
});
export const cycles = pgTable("gm_cycles", {
  userId: owner().primaryKey(),
  mode: text().notNull(),
});
export type Trigger = "armed" | "confirming" | "already_crossed" | "triggered";
export const watches = pgTable("gm_watches", {
  lot: uuid()
    .primaryKey()
    .references(() => lots.id, { onDelete: "cascade" }),
  userId: owner(),
  price: text().notNull(),
  asOf: timestamp({ withTimezone: true }).notNull(),
  states: jsonb().$type<Record<string, Trigger>>().notNull(),
});
export const telegram = pgTable("telegram_links", {
  userId: owner().primaryKey(),
  hash: text().unique(),
  expires: timestamp({ withTimezone: true }),
  chat: text().unique(),
  enabled: integer().default(1).notNull(),
});
export const events = pgTable(
  "alert_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    lot: uuid()
      .notNull()
      .references(() => lots.id, { onDelete: "cascade" }),
    userId: owner(),
    level: integer().notNull(),
    activation: integer().default(1).notNull(),
    price: text().notNull(),
    at: timestamp({ withTimezone: true }).notNull(),
    state: text().notNull(),
    attempt: integer().default(0).notNull(),
    next: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique().on(t.lot, t.level, t.activation)],
);
