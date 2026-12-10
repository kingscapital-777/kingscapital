// Faithful port of the workbook's "Post-sale OZ + Tax-Loss Harvest" sheet.
function calc(i) {
  const YEARS = 10; // 2027..2036
  const sum = i.fed + i.state + i.niit;
  const fees = i.proceeds * i.feePct;
  const postLNW = i.preLNW + i.proceeds - i.spend - fees;
  const preTax = (i.proceeds - i.basis - fees) * sum;
  const existing = i.preLNW;
  const dist = [i.dist2027, i.dist2028, i.dist2029, i.dist2029, i.dist2029, i.dist2029, i.dist2029, i.dist2029, i.dist2029, i.dist2029];
  // Alternative scenario (no strategy): proceeds + existing - fees - spend - tax
  const std0 = i.proceeds + existing - fees - i.spend - preTax;
  const std = [];
  for (let y = 0; y < YEARS; y++) std[y] = std0 * Math.pow(1 + i.privGrowth, y);

  function scen(pct) {
    const oz0 = postLNW * pct;
    const tlh0 = oz0;                       // TLH sleeve funded equal to OZ sleeve
    const priv0 = postLNW - oz0 - tlh0 - existing;
    const taxInit = (i.proceeds - i.basis - fees - oz0) * sum;
    const deferred = preTax - taxInit;
    const privBase = existing + priv0 - taxInit;
    const tlh = [], oz = [], priv = [], total = [], income = [], harvest = [], cumHarv = [];
    let cum = 0;
    for (let y = 0; y < YEARS; y++) {
      tlh[y] = tlh0 * Math.pow(1 + i.tlhGrowth, y);
      oz[y] = oz0 * Math.pow(1 + i.ozGrowth, y);
      priv[y] = privBase * Math.pow(1 + i.privGrowth, y);
      total[y] = tlh[y] + oz[y] + priv[y];
      income[y] = oz[y] * dist[y];
      harvest[y] = y < 4 ? tlh0 * i.lossRate : 0;   // workbook harvests in 2027-2030 only
      cum += harvest[y];
      cumHarv[y] = cum;
    }
    const incomeTotal = income.reduce((a, b) => a + b, 0);
    const ozGain = oz[YEARS - 1] - oz0;
    const exclusion = ozGain * i.fed;
    const lift = total[YEARS - 1] - std[YEARS - 1];
    const benefit = deferred + exclusion + incomeTotal + lift;
    const stepTax = oz0 * (1 - i.stepUp) * sum;   // 5-yr step-up recognition (not in workbook totals)
    return { oz0, tlh0, priv0, taxInit, deferred, privBase, tlh, oz, priv, total, income, harvest, cumHarv,
             incomeTotal, ozGain, exclusion, lift, benefit, stepTax, totalEnd: total[YEARS - 1] };
  }
  const cons = scen(i.ozCons);
  const agg = scen(i.ozAgg);
  return { sum, fees, postLNW, preTax, existing, std, std0, cons, agg };
}
if (typeof module !== 'undefined') module.exports = { calc };
