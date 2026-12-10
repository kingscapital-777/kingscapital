/**
 * Direct port of the workbook calculation sheet for the Post-Sale OZ +
 * tax-loss harvesting strategy. Pure functions only; no DOM access.
 */
export const YEARS = 10;
export function calc(i) {
    const sum = i.fed + i.state + i.niit;
    const fees = i.proceeds * i.feePct;
    const postLNW = i.preLNW + i.proceeds - i.spend - fees;
    const preTax = (i.proceeds - i.basis - fees) * sum;
    const existing = i.preLNW;
    const dist = [i.dist2027, i.dist2028];
    for (let y = 2; y < YEARS; y++)
        dist.push(i.dist2029);
    const std0 = i.proceeds + existing - fees - i.spend - preTax;
    const std = [];
    for (let y = 0; y < YEARS; y++)
        std[y] = std0 * Math.pow(1 + i.privGrowth, y);
    // Net proceeds to be invested: post-sale liquid net worth less existing
    // portfolio and the no-strategy tax (avoids circularity with each scenario's tax).
    const netInvest = postLNW - existing - preTax;
    const scen = (pct, tlhOverride) => {
        const oz0 = netInvest * pct;
        const tlh0 = tlhOverride == null ? oz0 * 0.9 : tlhOverride;
        const priv0 = postLNW - oz0 - tlh0 - existing;
        const taxInit = (i.proceeds - i.basis - fees - oz0) * sum;
        const deferred = preTax - taxInit;
        const privBase = existing + priv0 - taxInit;
        const tlh = [];
        const oz = [];
        const priv = [];
        const total = [];
        const income = [];
        const harvest = [];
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
