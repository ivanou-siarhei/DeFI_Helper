"use client";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { calculate } from "@/core";
import { useT } from "./shell";
import { Chart, Heading, Stat, fmt } from "./components";
import s from "./ui.module.scss";
const initial = (eth = false) => ({
  asset: eth ? "WETH" : "WBTC",
  price: eth ? "3000" : "100000",
  low: eth ? "2400" : "80000",
  high: eth ? "3600" : "120000",
  base: "0",
  cash: "10000",
  fee: eth ? "0.05" : "0.3",
  slip: "0.5",
  gas: "0",
  fees: "0",
  scenarios: "-50, -30, -20, -10, 0, 10, 20, 30, 50",
});
export default function LP({ il = false }: { il?: boolean }) {
  const t = useT();
  const { register, reset, setValue, control } = useForm({
    defaultValues: initial(),
  });
  const data = { ...initial(), ...useWatch({ control }) };
  const [source, S] = useState(""),
    [busy, B] = useState(false);
  const token = data.asset;
  let r: ReturnType<typeof calculate> | undefined;
  try {
    r = calculate(data, il);
  } catch {}
  async function load() {
    B(true);
    try {
      const res = await fetch(`/api/v1/pools/${token}/state`);
      if (!res.ok) throw Error();
      const q = await res.json();
      if (!q.stale) setValue("price", q.price);
      S(`${q.source} · ${q.as_of}${q.stale ? " · stale · manual" : ""}`);
    } catch {
      S(
        t(
          "Цена пула недоступна · ручной ввод",
          "Pool unavailable · manual input",
        ),
      );
    } finally {
      B(false);
    }
  }
  const field = (k: keyof typeof data, name: string) => (
    <label>
      {name}
      <input
        {...register(k, {
          onChange: () => {
            if (k === "price") S("");
          },
        })}
        disabled={busy && k === "price"}
        inputMode={k === "scenarios" ? "text" : "decimal"}
      />
    </label>
  );
  return (
    <>
      <Heading
        title={
          il
            ? t("Симулятор IL", "IL Simulator")
            : t("Калькулятор LP", "LP Entry Calculator")
        }
        sub={
          il
            ? t(
                "Сравните позицию с хранением тех же токенов при разных будущих ценах.",
                "Compare LP with holding the same tokens at hypothetical prices.",
              )
            : t(
                "Рассчитайте обмен для входа в диапазон концентрированной ликвидности.",
                "Calculate a swap for a concentrated liquidity range.",
              )
        }
      />
      <div className={s.split}>
        <section className={s.box}>
          <div className={s.row}>
            <h2>{t("Параметры", "Parameters")}</h2>
            <button
              className={s.text}
              onClick={() => {
                reset(initial());
                S("");
              }}
            >
              {t("Сбросить", "Reset")}
            </button>
          </div>
          <label>
            {t("Пул · Ethereum / Uniswap v3", "Pool · Ethereum / Uniswap v3")}
            <select
              disabled={busy}
              value={token}
              onChange={(e) => {
                reset(initial(e.target.value === "WETH"));
                S("");
              }}
            >
              <option value="WBTC">WBTC / USDC · 0.30%</option>
              <option value="WETH">WETH / USDC · 0.05%</option>
            </select>
          </label>
          {field("price", t("Цена на входе, USDC", "Entry price, USDC"))}
          <button className={s.text} disabled={busy} onClick={load}>
            <RefreshCw size={15} />
            {busy ? "…" : t("Загрузить цену пула", "Fetch pool price")}
          </button>
          <small>
            {source ||
              t(
                "Ручной сценарий · не рыночная котировка",
                "Manual scenario · not a market quote",
              )}
          </small>
          <div className={s.fields}>
            {field("low", t("Мин. цена", "Min price"))}
            {field("high", t("Макс. цена", "Max price"))}
            {field("cash", "USDC")}
            {field("base", token)}
            {il ? (
              field("fees", t("Доход от комиссий, $", "Fees earned, $"))
            ) : (
              <>
                {field("fee", t("Комиссия обмена, %", "Swap fee, %"))}
                {field("slip", t("Проскальзывание, %", "Slippage, %"))}
              </>
            )}
            {field("gas", t("Газ, $", "Gas, $"))}
          </div>
          {il &&
            field(
              "scenarios",
              t(
                "Изменения цены, % (через запятую)",
                "Price changes, % (comma separated)",
              ),
            )}
          <small>
            {t(
              "1 USDC = $1 в модели. Используйте точку для дробей.",
              "Model assumes 1 USDC = $1. Use a decimal point.",
            )}
          </small>
        </section>
        <section className={s.box}>
          <h2>{t("Результат", "Result")}</h2>
          {!r ? (
            <p role="alert">
              {t(
                "Проверьте цены, границы, баланс и комиссии. Сумма и цены должны быть больше нуля.",
                "Check prices, bounds, balances and fees. Prices and total must be positive.",
              )}
            </p>
          ) : (
            <>
              <div className={s.highlight}>
                <small>
                  {il
                    ? t("Стоимость на входе", "Entry value")
                    : t("Обменять", "Swap")}
                </small>
                <h2>
                  {il
                    ? "$" + fmt(r.total)
                    : `${r.spend.toFixed()} ${r.buy ? "USDC" : token}`}
                </h2>
                {!il && (
                  <p>
                    ≈ {r.receive.toFixed()} {r.buy ? token : "USDC"} · min{" "}
                    {r.minimum.toFixed()}
                  </p>
                )}
              </div>
              <div>
                <Stat name={t("Диапазон", "Range")}>
                  {r.status === 0
                    ? t("В диапазоне", "In range")
                    : r.status < 0
                      ? t("Ниже", "Below")
                      : t("Выше", "Above")}
                </Stat>
                <Stat name="USDC">
                  {fmt(r.lo)} – {fmt(r.hi)}
                </Stat>
                <Stat name="Ticks">
                  {r.a} / {r.b}
                </Stat>
                <Stat name={token + " · " + fmt(r.share) + "%"}>
                  {r.base.toFixed()}
                </Stat>
                <Stat name="USDC">{r.cash.toFixed()}</Stat>
                {!il && (
                  <>
                    <Stat name={t("Позиция LP", "LP value")}>
                      ${fmt(r.total)}
                    </Stat>
                    <Stat name={t("Остаток", "Unused")}>
                      {r.restBase?.toFixed()} {token} · {r.restCash?.toFixed()}{" "}
                      USDC
                    </Stat>
                    <Stat name={t("Комиссия обмена", "Swap fee")}>
                      ${fmt(r.cost)}
                    </Stat>
                  </>
                )}
                <Stat name={t("Газ отдельно", "Gas separately")}>
                  ${fmt(r.gas)}
                </Stat>
              </div>
              {il ? (
                <>
                  <small>
                    {t(
                      "Весь стартовый баланс распределяется по диапазону без затрат на обмен. HODL использует полученный состав.",
                      "Full value allocated by range without swap costs. HODL uses resulting amounts.",
                    )}
                  </small>
                  <Chart
                    labels={r.rows.map((x) => x.change + "%")}
                    series={["lp", "hold"].map((k) => ({
                      name: k === "lp" ? "LP, $" : "HODL, $",
                      data: r!.rows.map(
                        (x) => +x[k as "lp" | "hold"].toFixed(2),
                      ),
                    }))}
                  />
                </>
              ) : (
                <Link className={s.text} href="/il">
                  {t("Симулятор IL", "IL Simulator")} →
                </Link>
              )}
              <small>
                {t(
                  "Ticks округлены наружу, токены вниз до decimals. Денежные оценки округлены до цента.",
                  "Ticks rounded outwards, tokens down to decimals. USD rounded to cents.",
                )}
              </small>
            </>
          )}
        </section>
      </div>
      {il && r && (
        <section className={s.box}>
          <h2>{t("Сценарии", "Scenarios")}</h2>
          <div className={s.scroll}>
            <table>
              <thead>
                <tr>
                  {[
                    "Δ %",
                    token + " $",
                    token,
                    "USDC",
                    "LP $",
                    "HODL $",
                    "IL $",
                    "IL %",
                    "IL + fees − gas $",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.rows.map((x, i) => (
                  <tr key={i}>
                    {Object.values(x).map((v, j) => (
                      <td key={j}>{fmt(v, j === 2 ? 8 : 2)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
