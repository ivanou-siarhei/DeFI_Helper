"use client";
import {
  ArrowRight,
  Calculator,
  ChartSpline,
  Gauge,
  ChartNoAxesColumn,
  LockKeyhole,
  ArrowUpRight,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { routes, useT } from "./shell";
import s from "./ui.module.scss";
export default function Home() {
  const t = useT();
  const status = useQuery({
    queryKey: ["health"],
    queryFn: async () => (await fetch("/api/health")).ok,
    refetchInterval: 60000,
    retry: false,
  });
  const names = [
    t("Калькулятор LP", "LP Entry Calculator"),
    t("Симулятор IL", "IL Simulator"),
    t("Симулятор лендинга", "Lending Simulate"),
    t("Сравнение ставок", "Lending Compare"),
  ];
  const desc = [
    t(
      "Рассчитайте пропорции токенов для входа в пул ликвидности.",
      "Calculate token amounts for a concentrated liquidity position.",
    ),
    t(
      "Оцените непостоянные потери и сравните LP с HODL.",
      "Estimate impermanent loss and compare LP with HODL.",
    ),
    t(
      "Проверьте Health Factor и риски ликвидации при изменении цен.",
      "Stress-test your Health Factor and liquidation risk as prices change.",
    ),
    t(
      "Сравните ставки по депозитам и займам в разных протоколах.",
      "Compare supply and borrow rates across lending protocols.",
    ),
  ];
  return (
    <>
      <div className={s.heading}>
        <div>
          <h1>{t("Инструменты DeFi", "DeFi Tools")}</h1>
          <p>
            {t(
              "Планируйте ликвидность и оценивайте риски без подключения кошелька.",
              "Plan liquidity and assess risk without connecting a wallet.",
            )}
          </p>
        </div>
        <span
          className={s.status}
          data-ok={!!status.data}
          title="/api/health · PostgreSQL"
        >
          {status.data
            ? t("Сервис доступен", "Service online")
            : status.isPending
              ? t("Проверка…", "Checking…")
              : t("Сервис недоступен", "Service offline")}
        </span>
      </div>
      <div className={s.cards}>
        {[Calculator, ChartSpline, Gauge, ChartNoAxesColumn].map((Icon, i) => (
          <Link key={i} className={s.card} href={routes[i]}>
            <div
              className={s.art}
              style={{ backgroundImage: `url(/tool${i}.webp)` }}
            />
            <span className={s.icon}>
              <Icon size={23} strokeWidth={2.1} />
            </span>
            <h2>{names[i]}</h2>
            <p>{desc[i]}</p>
            <b>
              {t("Открыть", "Open")}
              <ArrowRight size={17} />
            </b>
          </Link>
        ))}
      </div>
      <Link className={s.banner} href="/app">
        <svg
          viewBox="0 0 900 180"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="line">
              <stop stopColor="#4875fe" stopOpacity="0" />
              <stop offset=".38" stopColor="#548cff" />
              <stop offset=".74" stopColor="#7968ff" />
              <stop offset="1" stopColor="#ac9bff" />
            </linearGradient>
          </defs>
          {Array.from({ length: 44 }, (_, i) => (
            <path
              key={i}
              fill="none"
              stroke="url(#line)"
              strokeOpacity=".7"
              strokeWidth=".85"
              d={`M0 ${160 + i * 3} C210 ${160 - i * 4}, 215 ${-30 + i * 6}, 415 ${114 + i * 2} S675 ${-120 + i * 5} 920 ${34 + i * 4}`}
            />
          ))}
        </svg>
        <div>
          <h2>
            {t("Личный портфель", "Personal portfolio")}{" "}
            <LockKeyhole size={18} />
          </h2>
          <p>
            {t(
              "Отслеживайте активы, позиции и стратегию GMX в одном месте.",
              "Track assets, positions and your GMX strategy in one place.",
            )}
          </p>
        </div>
        <strong>
          {t("Перейти в портфель", "View portfolio")}
          <ArrowUpRight size={18} />
        </strong>
      </Link>
    </>
  );
}
