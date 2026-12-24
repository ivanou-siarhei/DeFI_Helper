"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useRef, useEffect } from "react";
import s from "./ui.module.scss";
import { useT } from "./shell";
import { D } from "@/core";
import type Decimal from "decimal.js";
export function fmt(n: Decimal | string | number | null, d = 2) {
  if (n === null) return "—";
  const [a, b] = new D(n).toFixed(d).split(".");
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (b ? "." + b : "");
}
export function Heading({ title, sub }: { title: string; sub: string }) {
  const t = useT();
  return (
    <>
      <Link href="/" className={s.back}>
        <ArrowLeft size={16} />
        {t("Все инструменты", "All tools")}
      </Link>
      <div className={s.heading}>
        <div>
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
      </div>
    </>
  );
}
export function Stat({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  return (
    <div className={s.stat}>
      <span>{name}</span>
      <strong>{children}</strong>
    </div>
  );
}
export function Chart({
  labels,
  series,
  pie = false,
}: {
  labels: string[];
  series: { name: string; data: number[] }[];
  pie?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    let cleanup: () => void;
    import("echarts").then((ec) => {
      if (disposed || !ref.current) return;
      const chart = ec.init(ref.current);
      chart.setOption({
        color: ["#3265f5", "#9558ef", "#12bc94", "#ec954d"],
        tooltip: { trigger: pie ? "item" : "axis" },
        legend: { textStyle: { color: "#8291ad" } },
        grid: { left: 65, right: 24, bottom: 35, top: 55 },
        ...(pie
          ? {
              series: [
                {
                  type: "pie",
                  radius: ["42%", "68%"],
                  center: ["50%", "56%"],
                  label: { show: false },
                  data: labels.map((name, i) => ({
                    name,
                    value: series[0].data[i],
                  })),
                },
              ],
            }
          : {
              xAxis: {
                type: "category",
                data: labels,
                axisLabel: { color: "#8291ad" },
              },
              yAxis: {
                type: "value",
                scale: true,
                axisLabel: { color: "#8291ad" },
                splitLine: { lineStyle: { opacity: 0.2 } },
              },
              series: series.map((x) => ({
                ...x,
                type: "line",
                symbolSize: 7,
              })),
            }),
      });
      const obs = new ResizeObserver(() => chart.resize());
      obs.observe(ref.current);
      cleanup = () => {
        obs.disconnect();
        chart.dispose();
      };
    });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [labels, series, pie]);
  return <div ref={ref} style={{ height: 280, width: "100%" }} />;
}
