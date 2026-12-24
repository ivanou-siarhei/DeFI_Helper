import { D } from "./core";
import { z } from "zod";
export type Pair = {
  network: string;
  protocol: string;
  id: string;
  collateral: string;
  loan: string;
  ltv: string;
  lt: string;
  rate: string;
  unit: "APR" | "APY";
  supply: string | null;
};
const networks = { Ethereum: 1, Arbitrum: 42161, Base: 8453 };
const base = ["WBTC", "cbBTC", "WETH", "ETH", "wstETH", "weETH"];
const stable = ["USDC", "USDT", "USDT0", "DAI", "USDC.e"];
const decimal = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform((v) => new D(v));
const val = z.object({ value: decimal });
const pct = (x: InstanceType<typeof D>) => x.mul(100).toFixed();
async function get(url: string, query?: string) {
  const r = await fetch(url, {
    ...(query
      ? {
          method: "POST",
          body: JSON.stringify({ query }),
          headers: { "Content-Type": "application/json" },
        }
      : {}),
    signal: AbortSignal.timeout(10000),
    next: { revalidate: 300 },
  });
  if (!r.ok) throw Error();
  return r.json();
}
async function aave(): Promise<Pair[]> {
  const res = await get(
    "https://api.v3.aave.com/graphql",
    "{markets(request:{chainIds:[1,8453,42161]}) {address chain {chainId} reserves { underlyingToken {symbol} supplyInfo { maxLTV {value} liquidationThreshold {value} apy {value} } borrowInfo {apy {value}} } }}",
  );
  const rows: Pair[] = [];
  const reserve = z.object({
    underlyingToken: z.object({ symbol: z.string() }),
    supplyInfo: z.object({ maxLTV: val, liquidationThreshold: val, apy: val }),
    borrowInfo: z.object({ apy: val }).nullable(),
  });
  for (const m of res.data.markets) {
    const network = Object.keys(networks).find(
      (k) => networks[k as keyof typeof networks] === m.chain.chainId,
    );
    if (!network) continue;
    const rs = reserve.array().parse(m.reserves);
    for (const a of rs) {
      const collateral = a.underlyingToken.symbol;
      if (!base.includes(collateral) || !a.supplyInfo.maxLTV.value.gt(0))
        continue;
      for (const b of rs) {
        const loan = b.underlyingToken.symbol;
        if (!b.borrowInfo || !stable.includes(loan)) continue;
        rows.push({
          protocol: "Aave v3",
          network,
          id: m.address,
          collateral,
          loan,
          ltv: pct(a.supplyInfo.maxLTV.value),
          lt: pct(a.supplyInfo.liquidationThreshold.value),
          supply: pct(a.supplyInfo.apy.value),
          rate: pct(b.borrowInfo.apy.value),
          unit: "APY",
        });
      }
    }
  }
  return rows;
}
async function isolated(
  network: string,
  id: number,
  fluid: boolean,
): Promise<Pair[]> {
  const rows: Pair[] = [];
  if (fluid) {
    const result = await get(`https://api.fluid.instadapp.io/v2/${id}/vaults`);
    for (const item of result) {
      if (item.type !== "1") continue;
      const collateral = item.supplyToken?.token0?.symbol,
        loan = item.borrowToken?.token0?.symbol;
      if (!base.includes(collateral) || !stable.includes(loan)) continue;
      const convert = (v: unknown) => decimal.parse(v).div(100).toFixed();
      rows.push({
        protocol: "Fluid",
        network,
        id: item.address,
        collateral,
        loan,
        rate: convert(item.borrowRate.vault.rate),
        supply: convert(item.supplyRate.vault.rate),
        ltv: convert(item.collateralFactor),
        lt: convert(item.liquidationThreshold),
        unit: "APR",
      });
    }
  } else {
    const result = await get(
      "https://api.morpho.org/graphql",
      `{ markets(first: 100,where:{chainId_in:[${id}]},orderBy:SupplyAssetsUsd,orderDirection:Desc) { items { marketId lltv collateralAsset { symbol } loanAsset { symbol } state { borrowApy } } } }`,
    );
    for (const item of result.data.markets.items) {
      const collateral = item.collateralAsset?.symbol,
        loan = item.loanAsset?.symbol;
      if (
        !base.includes(collateral) ||
        !stable.includes(loan) ||
        item.state?.borrowApy == null
      )
        continue;
      const lt = decimal.parse(item.lltv).div("1e16").toFixed();
      rows.push({
        protocol: "Morpho",
        network,
        id: item.marketId,
        collateral,
        loan,
        rate: pct(decimal.parse(item.state.borrowApy)),
        ltv: lt,
        lt,
        supply: null,
        unit: "APY",
      });
    }
  }
  return rows;
}
let cached:
  | {
      source: string;
      as_of: string;
      coverage: string;
      stale: boolean;
      rows: Pair[];
      errors: string[];
    }
  | undefined;
export async function pairs() {
  if (cached && Date.now() - Date.parse(cached.as_of) < 300000) return cached;
  const requests = [
    { source: "Aave v3", data: aave() },
    ...Object.entries(networks).flatMap(([n, id]) =>
      [true, false].map((f) => ({
        source: (f ? "Fluid" : "Morpho") + " · " + n,
        data: isolated(n, id, f),
      })),
    ),
  ];
  const all = await Promise.allSettled(requests.map((x) => x.data));
  const rows = all
    .flatMap((x) => (x.status === "fulfilled" ? x.value : []))
    .filter(
      (x) => new D(x.lt).gt(0) && new D(x.lt).lt(100) && new D(x.rate).gte(0),
    );
  if (!rows.length) throw Error();
  cached = {
    source: "Aave GraphQL · Fluid REST · Morpho GraphQL",
    coverage: "partial",
    as_of: new Date().toISOString(),
    stale: false,
    rows,
    errors: requests
      .filter((_, i) => all[i].status === "rejected")
      .map((x) => x.source),
  };
  return cached;
}
