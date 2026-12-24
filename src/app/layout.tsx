import { auth, configured } from "@/auth";
import "@fontsource-variable/manrope";
import "./globals.css";
import Shell from "./shell";
export const metadata = {
  title: "DeFiHelper — DeFi-инструменты",
  description: "Аналитика ликвидности и рисков DeFi",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru">
      <body>
        <Shell logged={configured && !!(await auth())?.user}>{children}</Shell>
      </body>
    </html>
  );
}
