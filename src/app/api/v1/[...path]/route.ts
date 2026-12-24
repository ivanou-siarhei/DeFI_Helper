import { pairs } from "@/markets";
import { calculate, risk } from "@/core";
import { chains, pools, state } from "@/rpc";
const limits = new Map<string, number>();
let period = 0;
function error(status: number, code: string) {
  return Response.json(
    { error: { code, message: code, details: {} } },
    { status },
  );
}
function limited(r: Request) {
  const now = Math.floor(Date.now() / 60000);
  if (period !== now) {
    limits.clear();
    period = now;
  }
  const key = r.headers.get("x-real-ip") || "shared";
  const count = 1 + (limits.get(key) || 0);
  limits.set(key, count);
  return count > 90;
}
type Pool = {
  pool: string;
  project: string;
  chain: string;
  symbol: string;
  apyBase: number | null;
  poolMeta: string | null;
};
type Borrow = {
  pool: string;
  apyBaseBorrow: number | null;
  borrowable: boolean;
};
async function markets() {
  const get = async (path: string) => {
    const r = await fetch(`https://yields.llama.fi/${path}`, {
      signal: AbortSignal.timeout(14000),
      next: { revalidate: 300 },
    });
    if (!r.ok) throw Error();
    return { data: await r.json(), date: r.headers.get("date") };
  };
  const [s, b] = await Promise.all([
    get("pools"),
    get("lendBorrow").catch(() => null),
  ]);
  const borrow = new Map(((b?.data as Borrow[]) || []).map((x) => [x.pool, x]));
  const rows = (s.data.data as Pool[])
    .filter(
      (x) =>
        Object.hasOwn(chains, x.chain) &&
        ["aave-v3", "morpho-blue", "fluid-lending"].includes(x.project),
    )
    .map((x) => {
      const y = borrow.get(x.pool);
      return {
        id: x.pool,
        protocol: x.project,
        network: x.chain,
        symbol: x.symbol,
        market: x.poolMeta,
        supply: x.apyBase?.toString() ?? null,
        borrow: y?.borrowable ? (y.apyBaseBorrow?.toString() ?? null) : null,
      };
    });
  if (!rows.length) throw Error();
  return {
    rows,
    source: "DefiLlama Yields",
    coverage: "partial",
    as_of: s.date,
    stale: !s.date || Date.now() - Date.parse(s.date) > 900000,
  };
}
export async function GET(req: Request) {
  if (limited(req)) return error(429, "rate_limit");
  const path = new URL(req.url).pathname.slice(8);
  try {
    if (path === "lending/pairs") return Response.json(await pairs());
    if (path === "networks")
      return Response.json(
        Object.entries(chains).map(([name, c]) => ({ name, id: c.id })),
      );
    if (path === "pools") return Response.json(pools);
    if (/^pools\/(WBTC|WETH)\/state$/.test(path))
      return Response.json(await state(path.split("/")[1]));
    if (["lending/compare", "lending/markets"].includes(path))
      return Response.json(await markets());
    return error(404, "not_found");
  } catch {
    return error(503, "unavailable");
  }
}
export async function POST(req: Request) {
  if (limited(req)) return error(429, "rate_limit");
  try {
    const text = await req.text();
    if (text.length > 12000) return error(413, "too_large");
    const input = JSON.parse(text),
      path = new URL(req.url).pathname.slice(8);
    if (path === "lending/simulate") return Response.json(risk(input));
    if (["calculator/entry", "calculator/il"].includes(path))
      return Response.json(calculate(input, path.endsWith("il")));
    return error(404, "not_found");
  } catch {
    return error(400, "invalid_input");
  }
}
