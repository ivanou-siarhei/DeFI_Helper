import test from "node:test";
import assert from "node:assert/strict";
import { calculate, risk, plan, remaining, D } from "../src/core";
import { TickMath, SqrtPriceMath } from "@uniswap/v3-sdk";
const data = {
  asset: "WBTC",
  price: "100000",
  low: "80000",
  high: "120000",
  base: "0",
  cash: "10000",
  fee: "0",
  slip: "0",
  gas: "0",
  fees: "0",
  scenarios: "-30 0 40",
};
test("CL vs SDK ratios in native order", () => {
  for (const eth of [true, false]) {
    const r = calculate(
      eth
        ? { ...data, asset: "WETH", price: "3000", low: "2000", high: "4000" }
        : data,
    );
    const low = TickMath.getSqrtRatioAtTick(r.a),
      high = TickMath.getSqrtRatioAtTick(r.b);
    const mid = new D(eth ? new D(1e12).div(3000) : 1000)
      .sqrt()
      .mul(new D(2).pow(96))
      .floor();
    const m = low.constructor as unknown as {
      BigInt: (x: string) => typeof low;
    };
    const x = SqrtPriceMath.getAmount0Delta(
        m.BigInt(mid.toFixed()),
        high,
        low,
        false,
      ),
      y = SqrtPriceMath.getAmount1Delta(
        low,
        m.BigInt(mid.toFixed()),
        low,
        false,
      );
    const ratio = new D(x.toString()).div(y.toString());
    assert.ok(
      (eth ? ratio.times(1e12) : new D(100).div(ratio))
        .minus(r.cash.div(r.base))
        .abs()
        .div(r.cash.div(r.base))
        .lt("0.000001"),
    );
  }
});
test("bounds and IL", () => {
  assert.equal(calculate({ ...data, price: "50000" }).cash.toNumber(), 0);
  assert.equal(calculate({ ...data, price: "150000" }).base.toNumber(), 0);
  assert.deepEqual(
    calculate(data, true).rows.map((r) => r.loss.toDP(6).cmp(0)),
    [-1, 0, -1],
  );
  for (const price of ["0", "-1", "NaN", ""])
    assert.throws(() => calculate({ ...data, price }));
});
test("lending reference", () => {
  const a = {
      symbol: "WETH",
      amount: "1",
      price: "2000",
      lt: "80",
      ltv: "75",
      stable: false,
      apy: "0",
    },
    d = { assets: [a], target: "2", debt: "1000", apr: "0", stress: "0" },
    r = risk(d);
  assert.deepEqual(
    [r.hf, r.limit, r.liq].map((x) => x?.toNumber()),
    [1.6, 1500, 1250],
  );
  assert.equal(
    risk({
      ...d,
      stress: "-50",
      assets: [a, { ...a, stable: true, price: "1000" }],
    }).total.toNumber(),
    2000,
  );
});
test("GM remaining only after actual sale", () => {
  let left = "100";
  assert.equal(plan("100000", left)[1].amount.toString(), "50");
  for (let i = 0; i < 5; i++)
    left = remaining(left, plan("100000", left)[i].amount.toString());
  assert.equal(left, "5.3125");
  assert.equal(remaining(left, plan("100000", left)[5].amount.toString()), "0");
  assert.throws(() => remaining(left, "6"));
});
import { check } from "../src/signals";
test("fresh distinct samples, jumps, persisted idempotency and stale protection", () => {
  const sample = (v: string, i: number, prev?: Parameters<typeof check>[2]) =>
    check("100000", [], prev, v, new Date(i * 90000), i * 90000)!;
  const a = sample("100000", 1);
  const b = sample("69000", 2, a.watch);
  assert.equal(b.fired.length, 0);
  assert.equal(sample("69000", 2, b.watch), null);
  assert.equal(
    check("100000", [], b.watch, "60000", new Date(200000), 500000),
    null,
  );
  const c = sample("69000", 3, b.watch);
  assert.deepEqual(c.fired, [-7, -15, -30]);
  assert.deepEqual(sample("69000", 4, c.watch).fired, []);
  const d = sample("160000", 5, c.watch);
  assert.deepEqual(sample("160000", 6, d.watch).fired, [60]);
});
test("new lot below threshold waits for recross", () => {
  const a = check("100", [], undefined, "80", new Date())!;
  assert.equal(a.watch.states[-15], "already_crossed");
  assert.deepEqual(a.fired, []);
});
test("raw swap floors respect both available balances", () => {
  for (const base of ["0", "0.5"]) {
    const r = calculate({ ...data, base, fee: "0.3" });
    assert.ok(r.restCash?.gte(0) && r.restBase?.gte(0));
    assert.ok(
      r.base
        .plus(r.restBase!)
        .eq(new D(base).plus(r.buy ? r.receive : r.spend.negated())),
    );
    assert.ok(
      r.cash
        .plus(r.restCash!)
        .eq(new D(data.cash).plus(r.buy ? r.spend.negated() : r.receive)),
    );
  }
});
