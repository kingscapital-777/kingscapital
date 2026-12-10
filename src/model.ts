/**
 * Direct port of the workbook calculation sheet for the Post-Sale OZ +
 * tax-loss harvesting strategy. Pure functions only; no DOM access.
 */

export const YEARS = 10;

/** Raw numeric inputs. Percentages are decimals (0.25 = 25%). */
export interface Inputs {
  saleYear: number;
  preLNW: number;
  proceeds: number;
  basis: number;
  feePct: number;
  spend: number;
  fed: number;
  state: number;
  niit: number;
  ozCons: number;
  ozAgg: number;
  stepUp: number;
  ozGrowth: number;
  dist2027: number;
  dist2028: number;
  dist2029: number;
  /** null means "match the deferred gains target" (90% of the OZ sleeve). */
  tlhCons: number | null;
  tlhAgg: number | null;
  tlhGrowth: number;
  lossRate: number;
  planRate: number;
  privGrowth: number;
}

export interface Scenario {
  oz0: number;
  tlh0: number;
  priv0: number;
  privBase: number;
  taxInit: number;
  deferred: number;
  tlh: number[];
  oz: number[];
  priv: number[];
  total: number[];
  income: number[];
  harvest: number[];
  incomeTotal: number;
  exclusion: number;
  lift: number;
  benefit: number;
  stepTax: number;
  end: number;
}

export interface CalcResult {
  sum: number;
  fees: number;
  postLNW: number;
  preTax: number;
  existing: number;
  std: number[];
  std0: number;
  cons: Scenario;
  agg: Scenario;
}

export function calc(i: Inputs): CalcResult {
  const sum = i.fed + i.state + i.niit;
  const fees = i.proceeds * i.feePct;
  const postLNW = i.preLNW + i.proceeds - i.spend - fees;
  const preTax = (i.proceeds - i.basis - fees) * sum;
  const existing = i.preLNW;

  const dist: number[] = [i.dist2027, i.dist2028];
  for (let y = 2; y < YEARS; y++) dist.push(i.dist2029);

  const std0 = i.proceeds + existing - fees - i.spend - preTax;
  const std: number[] = [];
  for (let y = 0; y < YEARS; y++) std[y] = std0 * Math.pow(1 + i.privGrowth, y);

  // Sale proceeds minus fees, spending money and the no-strategy tax. Each
  // scenario's own tax set-aside is itself a function of the amount invested,
  // so solve the resulting linear equation in closed form.
  const netInvest = i.proceeds - fees - i.spend - preTax;

  const scen = (pct: number, tlhOverride: number | null): Scenario => {
    const oz0 = (pct * netInvest) / (1 - pct * sum);
    const tlh0 = tlhOverride == null ? oz0 * 0.9 : tlhOverride;
    const priv0 = postLNW - oz0 - tlh0 - existing;
    const taxInit = (i.proceeds - i.basis - fees - oz0) * sum;
    const deferred = preTax - taxInit;
    const privBase = existing + priv0 - taxInit;

    const tlh: number[] = [];
    const oz: number[] = [];
    const priv: number[] = [];
    const total: number[] = [];
    const income: number[] = [];
    const harvest: number[] = [];
    for (let y = 0; y < YEARS; y++) {
      tlh[y] = tlh0 * Math.pow(1 + i.tlhGrowth, y);
      oz[y] = oz0 * Math.pow(1 + i.ozGrowth, y);
      priv[y] = privBase * Math.pow(1 + i.privGrowth, y);
      total[y] = tlh[y] + oz[y] + priv[y];
      income[y] = oz[y] * dist[y];
      harvest[y] = y < 4 ? tlh0 * i.lossRate : 0;
    }

    const incomeTotal = income.reduce((a, b) => a + b, 0);
    const exclusion = (oz[YEARS - 1] - oz0) * sum;
    const lift = total[YEARS - 1] - std[YEARS - 1];
    const benefit = exclusion + incomeTotal + lift;
    const stepTax = oz0 * (1 - i.stepUp) * sum;

    return {
      oz0, tlh0, priv0, privBase, taxInit, deferred,
      tlh, oz, priv, total, income, harvest,
      incomeTotal, exclusion, lift, benefit, stepTax,
      end: total[YEARS - 1],
    };
  };

  return {
    sum,
    fees,
    postLNW,
    preTax,
    existing,
    std,
    std0,
    cons: scen(i.ozCons, i.tlhCons),
    agg: scen(i.ozAgg, i.tlhAgg),
  };
}
