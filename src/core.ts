import Decimal from "decimal.js";
import { z } from "zod";
export const D = Decimal.clone({ precision: 55, toExpNeg: -40, toExpPos: 60 });
const num = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,18})?$/)
  .transform((x) => new D(x));
const pos = num.refine((x) => x.gt(0));
const pct = num.refine((x) => x.lt(100));
const schema = z.object({
  asset: z.enum(["WBTC", "WETH"]),
  price: pos,
  low: pos,
  high: pos,
  base: num,
  cash: num,
  fee: pct,
  slip: pct,
  gas: num,
  fees: num,
  scenarios: z.string().max(180),
});
export function calculate(data: unknown, il = false) {
  const {
    asset,
    price: p,
    low,
    high,
    base,
    cash,
    fee,
    slip,
    gas,
    fees,
    scenarios,
  } = schema.parse(data);
  const inv = asset === "WETH",
    dec = inv ? 18 : 8,
    spacing = inv ? 10 : 60,
    unit = new D(1.0001),
    scale = new D(10).pow(dec - 6);
  const tick = (x: Decimal) =>
    (inv ? scale.div(x) : x.div(scale)).log(1.0001).div(spacing);
  const a = tick(inv ? high : low)
      .floor()
      .mul(spacing)
      .toNumber(),
    b = tick(inv ? low : high)
      .ceil()
      .mul(spacing)
      .toNumber();
  if (
    low.gte(high) ||
    a < -887272 ||
    b > 887272 ||
    base.dp() > dec ||
    cash.dp() > 6
  )
    throw Error();
  const bound = (k: number) => scale.mul(unit.pow(inv ? -k : k));
  const lo = bound(inv ? b : a),
    hi = bound(inv ? a : b),
    l = lo.sqrt(),
    h = hi.sqrt();
  const per = (x: Decimal) => {
    const r = D.clamp(x.sqrt(), l, h);
    return { x: h.minus(r).div(r.mul(h)), y: r.minus(l) };
  };
  const v = base.mul(p).plus(cash);
  if (!v.gt(0)) throw Error();
  const { x, y } = per(p),
    value = x.mul(p).plus(y),
    share = x.mul(p).div(value),
    delta = v.mul(share).minus(base.mul(p)),
    buy = delta.gte(0),
    c = il ? new D(0) : fee.div(100);
  const trade = delta
    .abs()
    .div(new D(1).minus(c.mul(buy ? new D(1).minus(share) : share)));
  const rawFloor = (q: Decimal, d: number) => {
    const units = new D(10).pow(d);
    const raw = BigInt(q.mul(units).floor().toFixed());
    return new D(raw.toString()).div(units);
  };
  const spend = rawFloor(buy ? trade : trade.div(p), buy ? 6 : dec),
    cost = (buy ? spend : spend.mul(p)).mul(c),
    receive = rawFloor(
      buy ? spend.minus(cost).div(p) : spend.mul(p).minus(cost),
      buy ? dec : 6,
    );
  const afterBase = buy ? base.plus(receive) : base.minus(spend),
    afterCash = buy ? cash.minus(spend) : cash.plus(receive);
  const liq = il
    ? v.div(value)
    : D.min(
        x.gt(0) ? afterBase.div(x) : Infinity,
        y.gt(0) ? afterCash.div(y) : Infinity,
      );
  const x0 = x.mul(liq),
    y0 = y.mul(liq),
    depositBase = rawFloor(x0, dec),
    depositCash = rawFloor(y0, 6);
  if (!liq.gt(0) || (depositBase.eq(0) && depositCash.eq(0))) throw Error();
  const changes = il
    ? scenarios
        .split(/[,;\s]+/)
        .filter(Boolean)
        .map((n) => {
          if (!/^[+-]?\d{1,5}(\.\d{1,5})?$/.test(n) || Number(n) <= -100)
            throw Error();
          return new D(n);
        })
        .sort((a, b) => a.cmp(b))
    : [];
  if (il && (!changes.length || changes.length > 30)) throw Error();
  const rows = changes.map((change) => {
    const price = p.mul(change.div(100).plus(1)),
      r = per(price),
      base = r.x.mul(liq),
      cash = r.y.mul(liq),
      lp = base.mul(price).plus(cash),
      hold = x0.mul(price).plus(y0),
      loss = lp.minus(hold);
    return {
      change,
      price,
      base,
      cash,
      lp,
      hold,
      loss,
      percent: loss.div(hold).mul(100),
      net: loss.plus(fees).minus(gas),
    };
  });
  return {
    a,
    b,
    lo,
    hi,
    spend,
    receive,
    buy,
    minimum: receive
      .mul(new D(1).minus(slip.div(100)))
      .toDP(buy ? dec : 6, D.ROUND_DOWN),
    cost,
    gas,
    share: share.mul(100),
    total: il ? v : depositBase.mul(p).plus(depositCash),
    base: depositBase,
    cash: depositCash,
    restBase: il ? null : afterBase.minus(depositBase),
    restCash: il ? null : afterCash.minus(depositCash),
    status: (inv ? p.lte(lo) : p.lt(lo))
      ? -1
      : (inv ? p.gt(hi) : p.gte(hi))
        ? 1
        : 0,
    rows,
  };
}
const collateral = z.object({
  symbol: z.string().min(1).max(15),
  amount: pos,
  price: pos,
  lt: pct,
  ltv: pct,
  apy: num,
  stable: z.boolean(),
});
export function risk(input: unknown) {
  const { assets, debt, apr, target, stress } = z
    .object({
      assets: z.array(collateral).min(1).max(15),
      debt: num,
      apr: num,
      target: pos,
      stress: z
        .string()
        .regex(/^-?\d{1,3}(\.\d+)?$/)
        .transform((x) => new D(x))
        .refine((x) => x.gt(-100)),
    })
    .parse(input);
  const positions = assets
    .map((a) => {
      if (a.lt.lt(a.ltv) || a.lt.eq(0)) throw Error();
      const value = a.price
        .mul(a.amount)
        .mul(a.stable ? 1 : stress.div(100).plus(1));
      return { ...a, value, weighted: value.mul(a.lt).div(100) };
    })
    .sort((a, b) => b.value.cmp(a.value));
  const main = positions[0],
    total = D.sum(...positions.map((x) => x.value)),
    limit = D.sum(...positions.map((x) => x.value.mul(x.ltv).div(100))),
    weighted = D.sum(...positions.map((x) => x.weighted)),
    hf = debt.isZero() ? null : weighted.div(debt),
    liq = D.max(0, debt.minus(weighted).plus(main.weighted))
      .mul(100)
      .div(main.lt)
      .div(main.amount);
  return {
    total,
    limit,
    hf,
    liq,
    symbol: main.symbol,
    available: D.max(0, limit.minus(debt)),
    ltv: debt.div(total).mul(100),
    equity: total.minus(debt),
    annual: D.sum(...positions.map((x) => x.value.mul(x.apy)))
      .minus(debt.mul(apr))
      .div(100),
    repay: D.max(0, debt.minus(weighted.div(target))),
    add: D.max(0, target.mul(debt).minus(weighted))
      .mul(100)
      .div(main.lt)
      .mul(main.amount)
      .div(main.value),
  };
}
export const levels = [-7, -15, -30, -50, -70, 60];
export function plan(entry: string, left: string) {
  return levels.map((change, i) => {
    const pct = [15, 50, 50, 50, 50, 100][i];
    return {
      change,
      pct,
      price: new D(entry).mul(100 + change).div(100),
      amount: new D(left).mul(pct).div(100).toDP(18, D.ROUND_DOWN),
    };
  });
}
export function remaining(left: string, sold: string) {
  const amount = pos.parse(sold);
  if (amount.gt(left)) throw Error();
  return new D(left).minus(amount).toFixed();
}
