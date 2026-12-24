"use client";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { wallets, lots, snapshots, watches, events } from "@/db/schema";
import { D, plan } from "@/core";
import { useT } from "../shell";
import { Chart, Stat, fmt } from "../components";
import {
  change,
  logout,
  activate,
  linkBot,
  notification,
  snapshot,
} from "./actions";
import s from "../ui.module.scss";
const nets = ["Ethereum", "Base", "Arbitrum"];
const today = () => new Date().toISOString().slice(0, 10);
function Form({
  children,
  action,
  id,
  label,
}: {
  children?: ReactNode;
  action: string;
  id?: string;
  label: string;
}) {
  const [busy, B] = useState(false),
    [msg, M] = useState("");
  const t = useT();
  return (
    <form
      className={s.box}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        data.set("action", action);
        if (id) data.set("id", id);
        if (
          ["completed", "skipped", "delete", "wait"].includes(action) &&
          !confirm(
            t(
              "Подтвердить запись? Транзакция не выполняется.",
              "Confirm change? No transaction is made.",
            ),
          )
        )
          return;
        B(true);
        try {
          const m = await change(data);
          M(
            m === "invalid"
              ? t(
                  "Проверьте данные, дату и остаток. Обновите страницу.",
                  "Check values, date and balance. Refresh the page.",
                )
              : m === "address"
                ? t("Некорректный EVM-адрес", "Invalid EVM address")
                : m,
          );
          if (m === "OK") form.reset();
        } catch {
          M("unavailable");
        } finally {
          B(false);
        }
      }}
    >
      {children}
      <button className={s.primary} disabled={busy}>
        {busy ? "…" : label}
      </button>
      {msg && <small role="status">{msg}</small>}
    </form>
  );
}
type Lot = typeof lots.$inferSelect;
type Alerts = {
  bot: boolean;
  linked: boolean;
  enabled: boolean;
  log: (typeof events.$inferSelect)[];
  monitors: (typeof watches.$inferSelect)[];
};
function Notifications({ bot, linked, enabled, log }: Alerts) {
  const t = useT();
  const [url, setUrl] = useState("");
  return (
    <section className={s.box}>
      <h2>Telegram · GM</h2>
      {linked ? (
        <div className={s.row}>
          <form action={notification.bind(null, enabled ? "off" : "on")}>
            <button className={s.primary}>
              {enabled
                ? t("Отключить уведомления", "Disable alerts")
                : t("Включить уведомления", "Enable alerts")}
            </button>
          </form>
          <form action={notification.bind(null, "unlink")}>
            <button className={s.text}>
              {t("Отвязать Telegram", "Disconnect Telegram")}
            </button>
          </form>
        </div>
      ) : bot ? (
        <>
          <button
            className={s.primary}
            onClick={async () => setUrl((await linkBot()) || "")}
          >
            {t("Создать ссылку на 10 минут", "Create 10-minute link")}
          </button>
          {url && (
            <a href={url} rel="noreferrer" target="_blank" className={s.text}>
              {t(
                "Откройте Telegram и нажмите Start, затем обновите страницу",
                "Open Telegram, press Start, then refresh this page",
              )}{" "}
              →
            </a>
          )}
        </>
      ) : (
        <p>
          {t("Бот не настроен на сервере.", "Bot not configured on server.")}
        </p>
      )}
      <small>
        {t(
          "Только уровни GM. Автоматические сигналы ATH выключены. Для доставки необходим работающий обработчик.",
          "GM levels only. ATH alerts disabled. Delivery requires an active worker.",
        )}
      </small>
      <h3>{t("Журнал доставки", "Delivery log")}</h3>
      {log.length === 0
        ? "—"
        : log.map((e) => (
            <Stat
              key={e.id}
              name={`${e.at.toISOString()} · ${e.level}% · $${e.price}`}
            >
              {e.state}
            </Stat>
          ))}
    </section>
  );
}
function Strategy({
  ls,
  waiting,
  monitors,
}: {
  ls: Lot[];
  waiting: boolean;
  monitors: Alerts["monitors"];
}) {
  const t = useT();
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => setNow(Date.now());
    queueMicrotask(update);
    const timer = setInterval(update, 15000);
    return () => clearInterval(timer);
  }, []);
  const left = ls.reduce((a, l) => a.plus(l.left), new D(0));
  return (
    <>
      <section className={s.box}>
        <h2>GMX v2 · BTC/USD [WBTC.b-USDC] · Arbitrum</h2>
        <p>
          {t(
            "Ручной журнал. На снижении — вывод в BTC и внесение в залог вручную. Проверьте доступность в GMX и риски HF. На +60% — полный выход, состав не задан. Сигнал не означает продажу.",
            "Manual ledger. On declines, check BTC-only availability in GMX and HF before manually adding collateral. At +60%, exit fully. Alerts do not execute sales.",
          )}
        </p>
        <Stat name={t("Остаток по журналу", "Ledger balance")}>
          {left.toFixed()} GM
        </Stat>
        {waiting ? (
          <strong>waiting_for_ath</strong>
        ) : (
          ls.length > 0 &&
          left.eq(0) && (
            <Form
              action="wait"
              label={t(
                "Все лоты закрыты · ждать ATH",
                "All lots closed · wait for ATH",
              )}
            />
          )
        )}
      </section>
      <Form action="lot" label={t("Записать покупку", "Record purchase")}>
        <div className={s.fields}>
          <label>
            BTC/USD
            <input name="entry" required />
          </label>
          <label>
            GM
            <input name="initial" required />
          </label>
          <label>
            {t("Дата покупки", "Purchase date")}
            <input
              type="date"
              name="date"
              required
              defaultValue={today()}
              max={today()}
            />
          </label>
        </div>
      </Form>
      {ls.map((l) => {
        const watch = monitors.find((w) => w.lot === l.id);
        return (
          <section className={s.box} key={l.id}>
            <h2>
              {l.date} · ${l.entry} · {l.left} / {l.initial} GM
            </h2>
            {watch ? (
              <small>
                BTC ${watch.price} ·{" "}
                {fmt(new D(watch.price).div(l.entry).minus(1).mul(100))}% ·
                DefiLlama / CoinGecko · {watch.asOf.toISOString()}{" "}
                {now - watch.asOf.getTime() > 180000 ? "· stale" : ""}
              </small>
            ) : (
              <small>BTC/USD · unavailable</small>
            )}
            {plan(l.entry, l.left).map((p) => {
              const a = l.actions.find((x) => x.level === p.change);
              const hidden = (
                <>
                  <input type="hidden" name="level" value={p.change} />
                  <input type="hidden" name="version" value={l.version} />
                </>
              );
              return (
                <details key={p.change}>
                  <summary>
                    {p.change > 0 ? "+" : ""}
                    {p.change}% · ${fmt(p.price)} · {p.pct}% GM ·{" "}
                    {a?.status ||
                      (l.left === "0"
                        ? "closed"
                        : watch?.states[p.change] || "manual")}
                  </summary>
                  {!a &&
                    watch?.states[p.change] === "already_crossed" &&
                    l.left !== "0" && (
                      <form action={activate.bind(null, l.id, p.change)}>
                        <p>
                          {t(
                            "По умолчанию ждём нового пересечения.",
                            "Waiting for a new crossing by default.",
                          )}
                        </p>
                        <button className={s.text}>
                          {t(
                            "Проверить при следующих двух измерениях",
                            "Enable for the next two readings",
                          )}
                        </button>
                      </form>
                    )}
                  {a ? (
                    <p>
                      {a.date} · {a.sold} GM · BTC {t("получено", "received")}:{" "}
                      {a.received || "—"} · {t("в залоге", "deposited")}:{" "}
                      {a.deposited || "—"} · {a.network} {a.protocol} {a.tx}
                    </p>
                  ) : (
                    l.left !== "0" && (
                      <>
                        <Form
                          action="completed"
                          id={l.id}
                          label={t(
                            "Подтвердить фактическую продажу",
                            "Confirm actual sale",
                          )}
                        >
                          {hidden}
                          <div className={s.fields}>
                            <label>
                              GM
                              <input
                                name="sold"
                                key={l.version}
                                defaultValue={p.amount.toFixed()}
                                required
                              />
                            </label>
                            <label>
                              {t("Дата", "Date")}
                              <input
                                name="date"
                                type="date"
                                defaultValue={today()}
                                required
                              />
                            </label>
                            {[
                              "received",
                              "deposited",
                              "network",
                              "protocol",
                              "tx",
                            ].map((k, i) => (
                              <label key={k}>
                                {
                                  [
                                    t("BTC получено", "BTC received"),
                                    t("BTC внесено", "BTC deposited"),
                                    t("Сеть залога", "Collateral network"),
                                    t("Протокол", "Protocol"),
                                    "Tx hash",
                                  ][i]
                                }
                                <input name={k} />
                              </label>
                            ))}
                          </div>
                        </Form>
                        <Form
                          action="skipped"
                          id={l.id}
                          label={t("Пропустить", "Skip")}
                        >
                          {hidden}
                          <input type="hidden" name="date" value={today()} />
                        </Form>
                      </>
                    )
                  )}
                </details>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
function Snapshot({ id, title }: { id: string; title: string }) {
  const [data, show] = useState<Awaited<ReturnType<typeof snapshot>> | null>();
  return (
    <details
      onToggle={async (e) => {
        if (e.currentTarget.open && !data)
          show(await snapshot(id).catch(() => null));
      }}
    >
      <summary>{title}</summary>
      {data === undefined
        ? "…"
        : data === null
          ? "unavailable"
          : data.map((x, i) => (
              <Stat
                key={i}
                name={x.network + " · " + x.protocol + " · " + x.symbol}
              >
                {x.amount} · {x.usd === null ? "—" : "$" + fmt(x.usd)}
              </Stat>
            ))}
    </details>
  );
}
export default function Cabinet({
  tab,
  ws,
  ls,
  email,
  history,
  previous,
  waiting,
  ...alerts
}: Alerts & {
  previous: Omit<typeof snapshots.$inferSelect, "data" | "userId">[];
  tab: string;
  ws: (typeof wallets.$inferSelect)[];
  ls: Lot[];
  email: string;
  history: (typeof snapshots.$inferSelect)[];
  waiting: boolean;
}) {
  const t = useT();
  const [wallet, W] = useState(""),
    [net, N] = useState(""),
    [group, G] = useState<"network" | "symbol" | "protocol">("network");
  const links = [
    "",
    "lending",
    "liquidity",
    "gm-strategy",
    "wallets",
    "settings",
  ];
  const titles = [
    t("Обзор", "Overview"),
    t("Лендинг", "Lending"),
    t("Ликвидность", "Liquidity"),
    t("Стратегия GM", "GM Strategy"),
    t("Кошельки", "Wallets"),
    t("Настройки", "Settings"),
  ];
  const [stamp, stampSet] = useState(0);
  useEffect(() => {
    const update = () => stampSet(Date.now());
    queueMicrotask(update);
    const timer = setInterval(update, 30000);
    return () => clearInterval(timer);
  }, []);
  const selected = ws.filter((w) => !wallet || wallet === w.id);
  const rows = selected
    .flatMap(
      (w) =>
        history
          .find((x) => x.wallet === w.id)
          ?.data.filter(
            (x) =>
              w.networks.includes(x.network) && (!net || net === x.network),
          )
          .map((x) => ({ ...x, label: w.label || w.address.slice(0, 8) })) ||
        [],
    )
    .filter((x) =>
      tab === "lending"
        ? ["Aave v3", "Morpho", "Fluid"].includes(x.protocol)
        : tab === "liquidity"
          ? ["Uniswap v3", "GMX v2"].includes(x.protocol)
          : true,
    );
  const groups = new Map<string, InstanceType<typeof D>>();
  let gross = new D(0),
    debt = new D(0);
  for (const r of rows) {
    if (r.usd === null) continue;
    if (r.symbol === "Debt") debt = debt.plus(r.usd);
    else {
      gross = gross.plus(r.usd);
      groups.set(r[group], (groups.get(r[group]) || new D(0)).plus(r.usd));
    }
  }
  return (
    <>
      <div className={s.heading}>
        <h1>{titles[links.indexOf(tab)]}</h1>
        <form action={logout}>
          <button className={s.text}>{t("Выйти", "Sign out")}</button>
        </form>
      </div>
      <div className={s.tabs}>
        {links.map((x, i) => (
          <Link
            key={x}
            href={x ? "/app/" + x : "/app"}
            aria-current={tab === x}
          >
            {titles[i]}
          </Link>
        ))}
      </div>
      {tab === "gm-strategy" ? (
        <Strategy monitors={alerts.monitors} ls={ls} waiting={waiting} />
      ) : tab === "settings" ? (
        <>
          <section className={s.box}>
            <h2>{email}</h2>
            <p>
              {t(
                "Тема и язык меняются в верхней панели и сохраняются на устройстве.",
                "Change theme and language in the header. Preferences are saved locally.",
              )}
            </p>
          </section>
          <Notifications {...alerts} />
        </>
      ) : tab === "wallets" ? (
        <>
          <Form action="wallet" label={t("Сохранить адрес", "Save address")}>
            <label>
              {t("Публичный EVM-адрес", "Public EVM address")}
              <input
                name="address"
                required
                pattern="0x[0-9a-fA-F]{40}"
                placeholder="0x…"
              />
            </label>
            <label>
              {t("Название", "Label")}
              <input name="label" maxLength={40} />
            </label>
            <div className={s.row}>
              {nets.map((n) => (
                <label key={n}>
                  <input
                    type="checkbox"
                    defaultChecked
                    name="network"
                    value={n}
                  />
                  {n}
                </label>
              ))}
            </div>
            <small>
              {t(
                "Повторное сохранение адреса обновляет название и сети.",
                "Save again to update the label and networks.",
              )}
            </small>
          </Form>
          {ws.map((w) => (
            <section key={w.id} className={s.box}>
              <h3>
                {w.label} · {w.networks.join(", ")}
              </h3>
              <p>{w.address}</p>
              <div className={s.row}>
                <Form
                  action="sync"
                  id={w.id}
                  label={t("Синхронизировать", "Sync")}
                />
                <Form
                  action="delete"
                  id={w.id}
                  label={t("Удалить", "Remove")}
                />
              </div>
            </section>
          ))}
        </>
      ) : (
        <>
          <section className={s.box}>
            <div className={s.row}>
              <label>
                {titles[4]}
                <select value={wallet} onChange={(e) => W(e.target.value)}>
                  <option value="">{t("Все", "All")}</option>
                  {ws.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label || w.address.slice(0, 10)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Сеть", "Network")}
                <select value={net} onChange={(e) => N(e.target.value)}>
                  <option value="">{t("Все", "All")}</option>
                  {nets.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <Link href="/app/wallets" className={s.text}>
                {t("Адреса и синхронизация", "Addresses and sync")} →
              </Link>
            </div>
            <small>
              {t(
                "Частичное покрытие · последний снимок. ETH, Aave v3, Morpho и Fluid T1; Ethereum: WBTC, USDC и первые 10 NFT Uniswap v3 для двух поддерживаемых пулов; Arbitrum: GM. Остальные позиции недоступны.",
                "Partial coverage · last snapshot. ETH, Aave v3, Morpho and Fluid T1; Ethereum: WBTC, USDC and first 10 Uniswap v3 NFTs for the two supported pools; Arbitrum: GM. Other positions unavailable.",
              )}
            </small>
            {selected.map((w) => {
              const h = history.find((x) => x.wallet === w.id);
              return (
                <small key={w.id}>
                  {w.label || w.address.slice(0, 10)} ·{" "}
                  {h ? h.at.toISOString() : "unavailable"}{" "}
                  {h && stamp - h.at.getTime() > 7200000 ? "stale" : ""}{" "}
                  {!!h?.errors.length &&
                    " · unavailable: " + h.errors.join(", ")}
                </small>
              );
            })}
            {!rows.length ? (
              <p>
                {t(
                  "Наблюдений нет. Проверьте адреса, сети и синхронизацию.",
                  "No observations. Check addresses, networks and sync.",
                )}
              </p>
            ) : (
              <>
                {!tab && groups.size > 0 && (
                  <>
                    <div className={s.highlight}>
                      <small>Net equity · partial</small>
                      <h2>${fmt(gross.minus(debt))}</h2>Assets ${fmt(gross)} ·
                      Debt{" "}
                      {rows.some((x) => x.symbol === "Debt")
                        ? "$" + fmt(debt)
                        : "—"}
                    </div>
                    <div className={s.tabs}>
                      {(["network", "symbol", "protocol"] as const).map(
                        (k, i) => (
                          <button
                            aria-current={group === k}
                            key={k}
                            onClick={() => G(k)}
                          >
                            {
                              [
                                t("По сетям", "Networks"),
                                t("По активам", "Assets"),
                                t("По протоколам", "Protocols"),
                              ][i]
                            }
                          </button>
                        ),
                      )}
                    </div>
                    {gross.gt(0) && (
                      <Chart
                        pie
                        labels={[...groups.keys()]}
                        series={[
                          {
                            name: "Assets",
                            data: [...groups.values()].map((x) => x.toNumber()),
                          },
                        ]}
                      />
                    )}
                  </>
                )}
                {rows.map((r, i) => (
                  <div key={i}>
                    <Stat
                      name={`${r.label} · ${r.network} · ${r.protocol} · ${r.symbol}`}
                    >
                      {r.amount} ·{" "}
                      {r.amount === "empty"
                        ? "—"
                        : r.usd === null
                          ? "unpriced"
                          : "$" + fmt(r.usd)}
                    </Stat>
                    <small>
                      {r.detail} {r.source} · {r.asOf}{" "}
                      {r.priceTime && " · USD " + r.priceTime}
                    </small>
                  </div>
                ))}
              </>
            )}
          </section>
          {!tab && (
            <section className={s.box}>
              <h2>{t("История снимков", "Snapshot history")}</h2>
              {previous
                .filter((x) => selected.some((w) => w.id === x.wallet))
                .map((x) => (
                  <Snapshot
                    key={x.id}
                    id={x.id}
                    title={`${x.at.toISOString()} · ${ws.find((w) => w.id === x.wallet)?.address.slice(0, 10)} · ${x.errors.length ? "partial" : "observed"}`}
                  />
                ))}
            </section>
          )}
        </>
      )}
    </>
  );
}
