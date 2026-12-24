"use client";
import { Pairs } from "../pairs";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { useT } from "../../shell";
import { Heading, fmt } from "../../components";
import s from "../../ui.module.scss";
type Market = {
  id: string;
  network: string;
  protocol: string;
  symbol: string;
  market: string | null;
  supply: string | null;
  borrow: string | null;
};
export default function Compare() {
  const t = useT();
  const [asset, A] = useState(""),
    [net, N] = useState(""),
    [protocol, P] = useState(""),
    [borrow, B] = useState(false);
  const { data, isFetching, refetch, isError } = useQuery({
    queryKey: ["markets"],
    retry: false,
    queryFn: async () => {
      const r = await fetch("/api/v1/lending/compare");
      if (!r.ok) throw Error();
      return (await r.json()) as {
        rows: Market[];
        as_of: string;
        stale: boolean;
      };
    },
  });
  const k = borrow ? "borrow" : "supply";
  const rows = data?.rows
    .filter(
      (x) =>
        (!net || x.network === net) &&
        (!protocol || x.protocol === protocol) &&
        x.symbol.toUpperCase().includes(asset.trim().toUpperCase()) &&
        x[k] !== null,
    )
    .sort((a, b) => (Number(a[k]) - Number(b[k])) * (borrow ? 1 : -1));
  return (
    <>
      <Heading
        title={t("Сравнение ставок", "Lending Compare")}
        sub={t(
          "Сравните условия займа под конкретный залог или ставки отдельных активов.",
          "Compare collateralized borrowing terms or individual asset rates.",
        )}
      />
      <div className={s.tabs}>
        <Link href="/lending/simulate">
          {t("Симулятор лендинга", "Lending Simulate")}
        </Link>
        <Link href="/app/lending">My Position</Link>
      </div>
      <Pairs />
      <div className={s.box}>
        <h2>{t("Ставки по активам", "Asset rates")}</h2>
        <div className={s.row}>
          <label>
            {t("Актив", "Asset")}
            <input
              value={asset}
              placeholder="USDC"
              onChange={(e) => A(e.target.value)}
            />
          </label>
          <label>
            {t("Сеть", "Network")}
            <select value={net} onChange={(e) => N(e.target.value)}>
              <option value="">{t("Все сети", "All networks")}</option>
              {["Ethereum", "Arbitrum", "Base"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Протокол", "Protocol")}
            <select value={protocol} onChange={(e) => P(e.target.value)}>
              <option value="">{t("Все протоколы", "All protocols")}</option>
              <option value="aave-v3">Aave v3</option>
              <option value="morpho-blue">Morpho Blue</option>
              <option value="fluid-lending">Fluid</option>
            </select>
          </label>
          <label>
            {t("Сортировка", "Sort")}
            <select value={k} onChange={(e) => B(e.target.value === "borrow")}>
              <option value="supply">Supply ↓</option>
              <option value="borrow">Borrow ↑</option>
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
        {isError && (
          <p>
            {t(
              "Источник недоступен. Повторите запрос позже.",
              "Source unavailable. Please retry later.",
            )}
          </p>
        )}
        {data && (
          <>
            <small>
              DefiLlama · {data.as_of || "—"}{" "}
              {(isError || data.stale) && "· stale"} ·{" "}
              {t(
                "Время ответа API, не время измерения ставки",
                "API response time, not measurement time",
              )}
            </small>
            <div className={s.scroll}>
              <table>
                <thead>
                  <tr>
                    {[
                      "Market",
                      "Protocol",
                      "Network",
                      "Supply APY",
                      "Borrow APY",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows?.map((x) => (
                    <tr key={x.id}>
                      <td title={x.id}>
                        {x.symbol} {x.market}
                      </td>
                      <td>{x.protocol}</td>
                      <td>{x.network}</td>
                      <td>{x.supply === null ? "—" : fmt(x.supply) + "%"}</td>
                      <td>{x.borrow === null ? "—" : fmt(x.borrow) + "%"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows?.length && (
              <p>
                {t(
                  "Нет доступных ставок для выбранных условий.",
                  "No rates available for this selection.",
                )}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}
