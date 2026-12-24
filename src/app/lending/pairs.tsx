"use client";
import type { Pair, pairs } from "@/markets";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../shell";
import { fmt } from "../components";
import s from "../ui.module.scss";
export function Pairs({ apply }: { apply?: (p: Pair) => void }) {
  const t = useT();
  const [base, A] = useState("WBTC"),
    [loan, B] = useState("USDC"),
    [net, N] = useState("");
  const { data, isFetching, refetch, isError } = useQuery({
    queryKey: ["pairs"],
    staleTime: 300000,
    retry: false,
    queryFn: async () => {
      const r = await fetch("/api/v1/lending/pairs");
      if (!r.ok) throw Error();
      return (await r.json()) as Awaited<ReturnType<typeof pairs>>;
    },
  });
  const rows = data?.rows
    .filter(
      (x) =>
        x.collateral === base && x.loan === loan && (!net || net === x.network),
    )
    .sort((a, b) => +a.rate - +b.rate);
  return (
    <section className={s.box}>
      <h2>{t("Залог и заём", "Collateral and loan")}</h2>
      <div className={s.row}>
        <label>
          {t("Залог", "Collateral")}
          <select value={base} onChange={(e) => A(e.target.value)}>
            {["WBTC", "cbBTC", "ETH", "WETH", "wstETH", "weETH"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Заём", "Loan")}
          <select value={loan} onChange={(e) => B(e.target.value)}>
            {["USDC", "USDT", "USDT0", "DAI", "USDC.e"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Сеть", "Network")}
          <select value={net} onChange={(e) => N(e.target.value)}>
            <option value="">{t("Все", "All")}</option>
            {["Ethereum", "Base", "Arbitrum"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button
          className={s.primary}
          disabled={isFetching}
          onClick={() => refetch()}
        >
          {isFetching ? t("Загрузка…", "Loading…") : t("Обновить", "Refresh")}
        </button>
      </div>
      {isError && <p>unavailable</p>}
      {data && (
        <>
          <small>
            {data.source} · {data.as_of} {isError && "stale"} ·{" "}
            {t(
              "Время запроса. Частичное покрытие, без проверки доступного лимита. APR и APY не эквивалентны.",
              "Query time. Partial coverage, limits not checked. APR and APY differ.",
            )}
            {data.errors.length > 0
              ? " · unavailable: " + data.errors.join(", ")
              : ""}
          </small>
          {!rows?.length ? (
            <p>
              {t(
                "Для этой пары нет подтверждённых данных.",
                "No verified data for this pair.",
              )}
            </p>
          ) : (
            <div className={s.scroll}>
              <table>
                <thead>
                  <tr>
                    {[
                      "Protocol",
                      "Network",
                      "Borrow",
                      "LTV / LLTV",
                      "LT",
                      "ID",
                      "",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p, i) => (
                    <tr key={i}>
                      <td>{p.protocol}</td>
                      <td>{p.network}</td>
                      <td>
                        {fmt(p.rate)}% {p.unit}
                      </td>
                      <td>{fmt(p.ltv)}%</td>
                      <td>{fmt(p.lt)}%</td>
                      <td title={p.id}>{p.id.slice(0, 10)}…</td>
                      <td>
                        {apply && (
                          <button className={s.text} onClick={() => apply(p)}>
                            {t("Применить", "Apply")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
