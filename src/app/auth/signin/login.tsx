"use client";
import { ShieldCheck, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useT } from "../../shell";
import s from "../../ui.module.scss";
export default function Login({
  enabled,
  login,
}: {
  enabled: boolean;
  login: () => Promise<void>;
}) {
  const t = useT();
  return (
    <form action={login} className={`${s.box} ${s.auth}`}>
      <span className={s.highlight}>
        <ShieldCheck size={38} color="var(--blue)" />
      </span>
      <h1>{t("Личный портфель", "Personal portfolio")}</h1>
      <p>
        {t(
          "Войдите через Google, чтобы сохранять публичные адреса и вести журнал лотов GM. Подключение кошелька не требуется.",
          "Sign in with Google to save public addresses and track GM lots. No wallet connection required.",
        )}
      </p>
      {enabled ? (
        <button className={s.primary}>
          {t("Войти через Google", "Sign in with Google")}
        </button>
      ) : (
        <div className={s.highlight}>
          {t(
            "Вход через Google недоступен: OAuth не настроен на сервере. Публичные инструменты работают без входа.",
            "Google OAuth is not configured on this server. Public tools do not require sign-in.",
          )}
        </div>
      )}
      <Link className={s.text} href="/">
        <ArrowLeft size={16} />
        {t("К инструментам", "Back to tools")}
      </Link>
    </form>
  );
}
