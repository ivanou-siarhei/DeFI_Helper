import { parse } from "lossless-json";
import { formatUnits, type Address } from "viem";
import { z } from "zod";
import { D } from "./core";
import type { Observation } from "./db/schema";
const token = z.object({
  symbol: z.string(),
  decimals: z.coerce.number().int().min(0).max(36),
  price: z.string().nullish(),
  updatedAt: z.string().nullish(),
});
const raw = z.string().regex(/^\d+$/);
const optional = z.string().nullish();
const schema = z.object({
  market: z.object({
    marketId: z.string(),
    lltv: raw,
    loanAsset: token,
    collateralAsset: token.nullable(),
    state: z.object({ supplyApy: optional, borrowApy: optional }).nullable(),
  }),
  state: z.object({
    collateral: raw,
    collateralUsd: optional,
    supplyAssets: raw,
    supplyAssetsUsd: optional,
    borrowAssets: raw,
    borrowAssetsUsd: optional,
  }),
});
export async function isolated(
  owner: Address,
  network: string,
  id: number,
  fluid: boolean,
): Promise<Observation[]> {
  const protocol = fluid ? "Fluid" : "Morpho";
  const source = fluid ? "Fluid REST" : "Morpho GraphQL";
  const result = await fetch(
    fluid
      ? `https://api.fluid.instadapp.io/v2/${id}/users/${owner}/nfts`
      : "https://api.morpho.org/graphql",
    {
      signal: AbortSignal.timeout(11000),
      cache: "no-store",
      ...(!fluid
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              query: `query P($address:String!,$chainId:Int!){ userByAddress(address:$address,chainId:$chainId){ marketPositions {market {marketId lltv collateralAsset {symbol decimals} loanAsset {symbol decimals} state {borrowApy supplyApy}} state {collateral collateralUsd borrowAssets borrowAssetsUsd supplyAssets supplyAssetsUsd}}}}`,
              variables: { address: owner, chainId: id },
            }),
          }
        : {}),
    },
  );
  if (!result.ok) throw Error();
  const asOf = new Date().toISOString();
  const out: Observation[] = [];
  const add = (
    kind: string,
    t: z.infer<typeof token>,
    quantity: string,
    usd: string | null | undefined,
    detail: string,
  ) => {
    if (BigInt(quantity) === BigInt(0)) return;
    const value = formatUnits(BigInt(quantity), t.decimals);
    const priced =
      t.price &&
      t.updatedAt &&
      Math.abs(Date.parse(t.updatedAt) - Date.now()) < 900000
        ? new D(value).mul(t.price).toString()
        : usd;
    out.push({
      protocol,
      network,
      asOf,
      source,
      symbol: kind === "Debt" ? kind : kind + " · " + t.symbol,
      raw: quantity,
      amount: value + " " + t.symbol,
      usd:
        priced && new D(priced).isFinite() && new D(priced).gt(0)
          ? priced
          : null,
      detail,
      priceTime: t.updatedAt || undefined,
    });
  };
  const body = parse(await result.text(), null, (n) => n);
  if (fluid) {
    const tokenPair = z.object({ token0: token });
    const nft = z.object({
      id: raw,
      ownerAddress: z.string(),
      supply: raw,
      borrow: raw,
      vault: z.object({
        liquidationThreshold: raw,
        supplyToken: tokenPair,
        borrowToken: tokenPair,
      }),
    });
    if (!Array.isArray(body)) throw Error();
    for (const row of body) {
      if (row.vault?.type !== "1") continue;
      const f = nft.parse(row);
      if (f.ownerAddress.toLowerCase() !== owner.toLowerCase()) throw Error();
      const info = `NFT #${f.id} · LT ${new D(f.vault.liquidationThreshold).div(100)}%`;
      add("Collateral", f.vault.supplyToken.token0, f.supply, null, info);
      add("Debt", f.vault.borrowToken.token0, f.borrow, null, info);
    }
  } else {
    const res = z
      .object({
        data: z.object({
          userByAddress: z.object({ marketPositions: schema.array() }),
        }),
      })
      .parse(body);
    for (const { market: m, state: q } of res.data.userByAddress
      .marketPositions) {
      const info = `${m.marketId} · LLTV ${new D(m.lltv).div("1e16")}%`;
      const rate = (x?: string | null) =>
        x ? " · APY " + new D(x).mul(100).toFixed(3) + "%" : "";
      if (m.collateralAsset)
        add(
          "Collateral",
          m.collateralAsset,
          q.collateral,
          q.collateralUsd,
          info,
        );
      add(
        "Supply",
        m.loanAsset,
        q.supplyAssets,
        q.supplyAssetsUsd,
        info + rate(m.state?.supplyApy),
      );
      add(
        "Debt",
        m.loanAsset,
        q.borrowAssets,
        q.borrowAssetsUsd,
        info + rate(m.state?.borrowApy),
      );
    }
  }
  return out.length
    ? out
    : [
        {
          network,
          protocol,
          source,
          asOf,
          symbol: fluid ? "Vault T1" : "Market",
          amount: "empty",
          raw: "",
          usd: null,
        },
      ];
}
