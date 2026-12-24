"use client";
import { Pairs } from "../pairs";
import type { Pair } from "@/markets";
import { useState } from "react";
import Link from "next/link";
import { Heading, Stat, fmt, Chart } from "../../components";
import { risk } from "@/core";
import { useT } from "../../shell";
import s from "../../ui.module.scss";
const first = {
  symbol: "WBTC",
  amount: "1",
  price: "100000",
  lt: "80",
  ltv: "75",
  apy: "0",
  stable: false,
};
const initial = {
  assets: [first],
  debt: "50000",
  target: "1.5",
  stress: "0",
  apr: "0",
};
export default function Simulate() {
  const t = useT();
  const [market, M] = useState<Pair | null>(null),
    [select, S] = useState(false);
  const [input, set] = useState(initial);
  let r: ReturnType<typeof risk> | undefined;
  try {
    r = risk(input);
  } catch {}
  const drops = ["0", "-10", "-20", "-30", "-40", "-50"];
  return (
    <>
      <Heading
        title={t("Симулятор лендинга", "Lending Simulate")}
        sub={t(
          "Ручная модель: взвешенный залог и долг в стейблкоинах. Пример не отражает условия конкретного рынка или eMode.",
          "Manual weighted collateral and stablecoin debt. Example values are not live parameters or eMode.",
        )}
      />
      <div className={s.tabs}>
        <Link href="/lending/compare">
          {t("Сравнение ставок", "Compare rates")}
        </Link>
        <Link href="/app/lending">My Position</Link>
        <button onClick={() => S(!select)}>
          {t("Выбрать рынок", "Select a market")}
        </button>
      </div>
      {select && (
        <Pairs
          apply={(p) => {
            set({
              ...initial,
              assets: [
                {
                  ...first,
                  symbol: p.collateral,
                  price: p.collateral.toLowerCase().includes("btc")
                    ? "100000"
                    : "3000",
                  lt: p.lt,
                  ltv: p.ltv,
                  apy: p.supply || "0",
                },
              ],
              apr: p.rate,
            });
            M(p);
            S(false);
          }}
        />
      )}
      {market && (
        <div className={s.box}>
          <strong>
            {market.protocol} · {market.network} · {market.collateral}/
            {market.loan} · {market.id}
          </strong>
          <small>
            {t(
              "Импортированы ставка и пороги. Цена, долг и объём — пример, измените вручную. Для Morpho доход залога не учитывается.",
              "Rate and thresholds imported. Price, debt and quantity are examples. Morpho collateral yield excluded.",
            )}
          </small>
        </div>
      )}
      <div className={s.split}>
        <section className={s.box}>
          <div className={s.row}>
            <h2>{t("Залог", "Collateral")}</h2>
            <button
              className={s.text}
              onClick={() => {
                set(initial);
                M(null);
              }}
            >
              {t("Сбросить", "Reset")}
            </button>
          </div>
          {input.assets.map((a, i) => {
            function update(k: string, v: string | boolean) {
              set({
                ...input,
                assets: input.assets.map((b, j) =>
                  i === j ? { ...b, [k]: v } : b,
                ),
              });
            }
            return (
              <div className={s.fields} key={i}>
                {(
                  ["symbol", "amount", "price", "lt", "ltv", "apy"] as const
                ).map((k, j) => (
                  <label key={k}>
                    {
                      [
                        t("Актив", "Asset"),
                        t("Количество", "Amount"),
                        t("Цена, $", "Price, $"),
                        "LT, %",
                        "Max LTV, %",
                        "Supply " + (market?.unit || "APY") + ", %",
                      ][j]
                    }
                    <input
                      value={a[k]}
                      onChange={(e) => update(k, e.target.value)}
                    />
                  </label>
                ))}
                <label style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={a.stable}
                    onChange={(e) => update("stable", e.target.checked)}
                  />{" "}
                  Stablecoin
                </label>
                {input.assets.length > 1 && (
                  <button
                    className={s.text}
                    onClick={() =>
                      set({
                        ...input,
                        assets: input.assets.filter((_, j) => i !== j),
                      })
                    }
                  >
                    {t("Удалить", "Remove")}
                  </button>
                )}
              </div>
            );
          })}
          <button
            disabled={
              input.assets.length >= 15 ||
              (!!market && market.protocol !== "Aave v3")
            }
            className={s.text}
            onClick={() =>
              set({
                ...input,
                assets: [
                  ...input.assets,
                  { ...first, symbol: "WETH", price: "2000" },
                ],
              })
            }
          >
            + {t("Добавить залог", "Add collateral")}
          </button>
          <div className={s.fields}>
            {(["debt", "apr", "target", "stress"] as const).map((k, j) => (
              <label key={k}>
                {
                  [
                    t("Долг, $", "Debt, $"),
                    "Borrow " + (market?.unit || "APR") + ", %",
                    t("Целевой HF", "Target HF"),
                    t("Изменение цен, %", "Price change, %"),
                  ][j]
                }
                <input
                  value={input[k]}
                  onChange={(e) => set({ ...input, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <small>
            {t(
              "Изменение цены не применяется к стейблкоинам. Ставки задаются вручную.",
              "Price stress excludes stablecoins. Rates are manual.",
            )}
          </small>
        </section>
        <section className={s.box}>
          {r ? (
            <>
              <div className={s.highlight}>
                Health Factor
                <h2 style={{ color: r.hf?.lte(1) ? "#e55548" : undefined }}>
                  {r.hf ? fmt(r.hf) : "∞"}
                </h2>
                {r.hf?.lte(1) &&
                  t(
                    "Достигнут порог ликвидации",
                    "Liquidation threshold reached",
                  )}
              </div>
              <div>
                {[
                  t("Залог", "Collateral"),
                  t("Собственный капитал", "Net equity"),
                  t("Лимит займа", "Borrow limit"),
                  t("Доступно", "Available"),
                  t("Цена ликвидации ", "Liquidation price ") + r.symbol,
                  t(
                    "Чистый доход за год, оценка",
                    "Estimated yearly net income",
                  ),
                ].map((name, i) => (
                  <Stat name={name} key={name}>
                    $
                    {fmt(
                      [
                        r!.total,
                        r!.equity,
                        r!.limit,
                        r!.available,
                        r!.liq,
                        r!.annual,
                      ][i],
                    )}
                  </Stat>
                ))}
                <Stat name="LTV">{fmt(r.ltv)}%</Stat>
                <Stat name={t("Погасить до цели", "Repay to target")}>
                  ${fmt(r.repay)}
                </Stat>
                <Stat name={t("Или добавить", "Or add")}>
                  {fmt(r.add, 8)} {r.symbol}
                </Stat>
              </div>
              {r.hf && (
                <>
                  <h3>
                    {t(
                      "HF при падении от базовой цены",
                      "HF by drop from base price",
                    )}
                  </h3>
                  <Chart
                    labels={drops.map((x) => x + "%")}
                    series={[
                      {
                        name: "HF",
                        data: drops.map(
                          (stress) =>
                            +risk({ ...input, stress }).hf!.toFixed(3),
                        ),
                      },
                    ]}
                  />
                </>
              )}
            </>
          ) : (
            <p>
              {t(
                "Проверьте значения. 0 ≤ LTV ≤ LT < 100, цены и количества положительные.",
                "Check inputs. 0 ≤ LTV ≤ LT < 100. Prices and quantities must be positive.",
              )}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
