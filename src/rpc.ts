import { createPublicClient, http, parseAbi, zeroAddress } from "viem";
import { mainnet, base, arbitrum } from "viem/chains";
import { D } from "./core";
export const chains = { Ethereum: mainnet, Base: base, Arbitrum: arbitrum };
export function rpc(key: keyof typeof chains) {
  return createPublicClient({
    chain: chains[key],
    transport: http(process.env[`${key.toUpperCase()}_RPC_URL`], {
      timeout: 6000,
      retryCount: 0,
    }),
  });
}
export const pools = [
  {
    id: "WBTC",
    address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    spacing: 60,
    fee: 3000,
  },
  {
    id: "WETH",
    address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    spacing: 10,
    fee: 500,
  },
] as const;
export const usdc = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
export async function state(id: string) {
  const p = pools.find((x) => x.id === id);
  if (!p) throw Error();
  const client = rpc("Ethereum");
  const block = await client.getBlock();
  const address = await client.readContract({
    address: "0x1F98431c8aD98523631AE4a59f267346ea31F984",
    abi: parseAbi([
      "function getPool(address,address,uint24) view returns(address)",
    ]),
    functionName: "getPool",
    args: [p.address, usdc, p.fee],
    blockNumber: block.number,
  });
  if (address === zeroAddress) throw Error();
  const [sqrt, tick] = await client.readContract({
    address,
    abi: parseAbi([
      "function slot0() view returns (uint160,int24,uint16,uint16,uint16,uint8,bool)",
    ]),
    functionName: "slot0",
    blockNumber: block.number,
  });
  const ratio = new D(sqrt.toString()).div(new D(2).pow(96)).pow(2);
  const time = Number(block.timestamp) * 1000;
  if (!ratio.gt(0)) throw Error();
  return {
    source: "Uniswap v3 · Ethereum",
    address,
    tick,
    spacing: p.spacing,
    fee: p.fee,
    as_of: new Date(time).toISOString(),
    stale: Math.abs(Date.now() - time) > 300000,
    coverage: id,
    price: (id === "WBTC" ? ratio.mul(100) : new D(1e12).div(ratio)).toFixed(8),
  };
}
