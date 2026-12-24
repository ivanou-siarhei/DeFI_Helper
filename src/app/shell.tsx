"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Moon,
  Sun,
  Globe,
  ChevronDown,
  LogIn,
  LockKeyhole,
  Menu,
  X,
  ShieldCheck,
} from "lucide-react";
import s from "./ui.module.scss";
const Lang = createContext(false);
export function useT() {
  const en = useContext(Lang);
  return (ru: string, eng: string) => (en ? eng : ru);
}
export const routes = [
  "/calculator",
  "/il",
  "/lending/simulate",
  "/lending/compare",
];
export const titles = [
  "LP Entry Calculator",
  "Impermanent Loss",
  "Lending Simulate",
  "Lending Compare",
];
function Brand() {
  return (
    <Link href="/" className={s.brand}>
      <svg width="36" height="38" viewBox="0 0 36 38" fill="none">
        <path fill="#285cf5" d="M1 10 18 1l17 9-17 9z" />
        <path
          fill="#5989ff"
          d="m1 15 17 9 17-9v6l-17 9-17-9z"
          transform="translate(0 -2)"
        />
        <path fill="#234dde" d="m1 22 17 9 17-9v6l-17 9-17-9z" />
      </svg>
      DeFiHelper
    </Link>
  );
}
export default function Shell({
  children,
  logged,
}: {
  children: React.ReactNode;
  logged: boolean;
}) {
  const [en, E] = useState(false),
    [dark, D] = useState(false),
    [mobile, M] = useState(false),
    [menu, U] = useState(-1),
    [client] = useState(() => new QueryClient());
  const path = usePathname();
  const t = (a: string, b: string) => (en ? b : a);
  useEffect(() => {
    queueMicrotask(() => {
      E(localStorage.lang === "en");
      D(localStorage.theme === "dark");
    });
    function close() {
      U(-1);
      M(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("click", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = en ? "en" : "ru";
  }, [en]);
  return (
    <QueryClientProvider client={client}>
      <Lang.Provider value={en}>
        <div className={s.site} data-dark={dark}>
          <header className={s.header}>
            <div className={s.bar}>
              <Brand />
              <nav className={mobile ? s.shown : ""}>
                <Link className={path === "/" ? s.active : ""} href="/">
                  {t("Главная", "Home")}
                </Link>
                {[t("Ликвидность", "Liquidity"), t("Лендинг", "Lending")].map(
                  (name, i) => (
                    <div
                      key={name}
                      className={
                        routes.slice(i * 2, i * 2 + 2).includes(path)
                          ? s.active
                          : ""
                      }
                    >
                      <button
                        aria-expanded={menu === i}
                        onClick={(e) => {
                          e.stopPropagation();
                          U(menu === i ? -1 : i);
                        }}
                      >
                        {name}
                        <ChevronDown size={15} />
                      </button>
                      {menu === i && (
                        <section>
                          {[i * 2, i * 2 + 1].map((k) => (
                            <Link key={k} href={routes[k]}>
                              {titles[k]}
                              {k === 1 ? " Simulator" : ""}
                            </Link>
                          ))}
                          {i === 1 && (
                            <Link href="/app/lending">
                              My Position <LockKeyhole size={14} />
                            </Link>
                          )}
                        </section>
                      )}
                    </div>
                  ),
                )}
                <Link href="/app">
                  {t("Портфель", "Portfolio")} <LockKeyhole size={14} />
                </Link>
              </nav>
              <div className={s.actions}>
                <button
                  aria-label={t("Сменить тему", "Theme")}
                  onClick={() => {
                    localStorage.theme = dark ? "light" : "dark";
                    D(!dark);
                  }}
                >
                  {dark ? <Sun size={20} /> : <Moon size={20} />}
                </button>
                <button
                  onClick={() => {
                    localStorage.lang = en ? "ru" : "en";
                    E(!en);
                  }}
                >
                  <Globe size={18} />
                  {en ? "EN" : "RU"}
                </button>
                <Link href="/app" className={s.primary}>
                  <LogIn size={17} />
                  {logged ? t("Кабинет", "Account") : t("Войти", "Sign in")}
                </Link>
                <button
                  aria-label="Menu"
                  onClick={(e) => {
                    e.stopPropagation();
                    M(!mobile);
                  }}
                >
                  {mobile ? <X /> : <Menu />}
                </button>
              </div>
            </div>
          </header>
          <main className={s.main}>{children}</main>
          <footer className={s.footer}>
            <span>© 2026 DeFiHelper</span>
            <span>
              <ShieldCheck size={16} />
              {t(
                "Без подключения кошелька и транзакций",
                "No wallet connection or transactions",
              )}
            </span>
          </footer>
        </div>
      </Lang.Provider>
    </QueryClientProvider>
  );
}
