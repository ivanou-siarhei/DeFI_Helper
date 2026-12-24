import { isolated } from "./isolated";
import { type Address, parseAbi, formatUnits, erc20Abi } from "viem";
import { chains, rpc, pools, state, usdc } from "./rpc";
import type { Observation } from "./db/schema";
import { D } from "./core";
const aave = {
  Ethereum: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2",
  Base: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5",
  Arbitrum: "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
} as const;
const gm = "0x47c031236e19d024b42f8AE6780E44A573170703";
const manager = "0xC36442b4a4522E871399CD717aBDD847Ab11FE88";
const ids: Record<string, string> = {
  ETH: "ethereum",
  WBTC: "wrapped-bitcoin",
  USDC: "usd-coin",
};
async function prices(): Promise<
  Record<string, { price: number; timestamp: number; confidence: number }>
> {
  const res = await fetch(
    "https://coins.llama.fi/prices/current/coingecko:ethereum,coingecko:wrapped-bitcoin,coingecko:usd-coin",
    { cache: "no-store", signal: AbortSignal.timeout(6000) },
  );
  return (await res.json()).coins || {};
}
export async function observe(owner: Address, networks: string[]) {
  const data: Observation[] = [],
    errors: string[] = [];
  const quotes = await prices().catch(() => null);
  await Promise.all(
    networks.map(async (key) => {
      const network = key as keyof typeof chains;
      const c = rpc(network);
      try {
        if ((await c.getChainId()) !== chains[network].id) throw Error();
        const block = await c.getBlock(),
          blockNumber = block.number,
          asOf = new Date(Number(block.timestamp) * 1000).toISOString();
        const common = { network, asOf, source: `RPC #${blockNumber}` };
        const jobs: Promise<void>[] = [];
        function run(label: string, task: () => Promise<void>) {
          jobs.push(
            task().catch(() => {
              errors.push(network + " · " + label);
            }),
          );
        }
        for (const fluid of [true, false])
          run(fluid ? "Fluid" : "Morpho", async () => {
            data.push(
              ...(await isolated(owner, network, chains[network].id, fluid)),
            );
          });
        function token(symbol: string, address?: Address) {
          run(symbol, async () => {
            const raw = address
              ? await c.readContract({
                  address,
                  abi: erc20Abi,
                  functionName: "balanceOf",
                  args: [owner],
                  blockNumber,
                })
              : await c.getBalance({ address: owner, blockNumber });
            const decimals = address
              ? await c.readContract({
                  address,
                  abi: erc20Abi,
                  functionName: "decimals",
                  blockNumber,
                })
              : 18;
            const amount = formatUnits(raw, decimals),
              q = quotes?.["coingecko:" + ids[symbol]];
            const valid =
              q &&
              q.price > 0 &&
              q.confidence >= 0.9 &&
              Math.abs(Date.now() - q.timestamp * 1000) < 900000;
            data.push({
              ...common,
              protocol: address === gm ? "GMX v2" : "Wallet",
              symbol,
              raw: raw.toString(),
              amount,
              usd: valid ? new D(amount).mul(q.price).toString() : null,
              ...(valid
                ? {
                    priceTime: new Date(q.timestamp * 1000).toISOString(),
                    source: common.source + " · DefiLlama",
                  }
                : {}),
            });
          });
        }
        token("ETH");
        if (network === "Arbitrum") token("GM BTC/USD [WBTC.b-USDC]", gm);
        if (network === "Ethereum") {
          token("WBTC", pools[0].address);
          token("USDC", usdc);
        }
        run("Aave v3", async () => {
          const [coll, debt, available, lt, , hf] = await c.readContract({
            address: aave[network],
            abi: parseAbi([
              "function getUserAccountData(address) view returns(uint256,uint256,uint256,uint256,uint256,uint256)",
            ]),
            functionName: "getUserAccountData",
            args: [owner],
            blockNumber,
          });
          const detail = `HF ${debt ? new D(formatUnits(hf, 18)).toFixed(3) : "—"} · LT ${formatUnits(lt, 2)}% · LTV ${coll ? new D(debt.toString()).div(coll.toString()).mul(100).toFixed(2) + "%" : "—"} · Available $${formatUnits(available, 8)}`;
          for (const [symbol, value] of [
            ["Collateral", coll],
            ["Debt", debt],
          ] as const) {
            const amount = formatUnits(value, 8);
            data.push({
              ...common,
              protocol: "Aave v3",
              symbol,
              raw: value.toString(),
              amount,
              usd: amount,
              detail: symbol === "Collateral" ? detail : "",
            });
          }
        });
        if (network === "Ethereum")
          run("Uniswap v3", async () => {
            const n = await c.readContract({
              address: manager,
              abi: erc20Abi,
              functionName: "balanceOf",
              args: [owner],
              blockNumber,
            });
            const abi = parseAbi([
              "function tokenOfOwnerByIndex(address,uint256) view returns (uint256)",
              "function positions(uint256) view returns (uint96,address,address,address,uint24,int24,int24,uint128,uint256,uint256,uint128,uint128)",
            ]);
            await Promise.all(
              Array.from({ length: Math.min(10, Number(n)) }, async (_, i) => {
                const id = await c.readContract({
                  address: manager,
                  abi,
                  functionName: "tokenOfOwnerByIndex",
                  args: [owner, BigInt(i)],
                  blockNumber,
                });
                const [, , t0, t1, fee, lo, hi, L] = await c.readContract({
                  address: manager,
                  abi,
                  functionName: "positions",
                  args: [id],
                  blockNumber,
                });
                if (!L) return;
                const pool = pools.find(
                  (p) =>
                    p.fee === fee &&
                    [t0.toLowerCase(), t1.toLowerCase()].sort().join() ===
                      [p.address.toLowerCase(), usdc.toLowerCase()]
                        .sort()
                        .join(),
                );
                if (!pool) return;
                const q = await state(pool.id);
                if (q.stale) throw Error();
                const eth = pool.id === "WETH",
                  scale = new D(eth ? 1e12 : 100),
                  a = new D(1.0001).pow(lo).sqrt(),
                  b = new D(1.0001).pow(hi).sqrt(),
                  p = new D(q.price),
                  x = D.clamp((eth ? scale.div(p) : p.div(scale)).sqrt(), a, b),
                  liquidity = new D(L.toString());
                const v0 = liquidity
                    .mul(b.minus(x))
                    .div(x.mul(b))
                    .floor()
                    .div(new D(10).pow(eth ? 6 : 8)),
                  v1 = liquidity
                    .mul(x.minus(a))
                    .floor()
                    .div(new D(10).pow(eth ? 18 : 6));
                const base = eth ? v1 : v0,
                  cash = eth ? v0 : v1;
                const range = [a, b]
                  .map((k) => scale.mul(k.pow(eth ? -2 : 2)))
                  .sort((x, y) => x.cmp(y));
                const quote = quotes?.["coingecko:usd-coin"];
                const valid =
                  quote &&
                  quote.price > 0 &&
                  quote.confidence >= 0.9 &&
                  Math.abs(Date.now() - quote.timestamp * 1000) < 900000;
                data.push({
                  ...common,
                  protocol: "Uniswap v3",
                  raw: L.toString(),
                  symbol: `${pool.id}/USDC #${id}`,
                  amount: `${base} ${pool.id} + ${cash} USDC`,
                  usd: valid
                    ? base.mul(p).plus(cash).mul(quote.price).toString()
                    : null,
                  priceTime: q.as_of,
                  detail: `${range[0].toFixed(2)} – ${range[1].toFixed(2)} · ${q.price} USDC · ${lo <= q.tick && q.tick < hi ? "in_range" : "out_of_range"} · fees unavailable`,
                  source: common.source + " · Uniswap v3 / DefiLlama",
                });
              }),
            );
          });
        await Promise.all(jobs);
      } catch {
        errors.push(network);
      }
    }),
  );
  return { data, errors };
}
