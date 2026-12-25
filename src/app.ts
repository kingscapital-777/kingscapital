import { calc, type CalcResult, type Inputs, type Scenario, YEARS } from "./model.js";

/* ---------- Chart.js (loaded as a global from the CDN script in index.html) ---------- */

interface Bar {
  x: number;
  y: number;
  base: number;
}

interface DatasetMeta {
  data: Bar[];
}

interface ChartDataset {
  label?: string;
  data: (number | null)[];
  [key: string]: unknown;
}

interface ChartData {
  labels: string[];
  datasets: ChartDataset[];
}

interface ChartInstance {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  data: ChartData;
  options: { scales: Record<string, any> };
  getDatasetMeta(index: number): DatasetMeta;
  update(): void;
}

interface ChartStatic {
  new (canvas: HTMLCanvasElement, config: unknown): ChartInstance;
  register(...plugins: unknown[]): void;
  defaults: { font: { family: string } };
}

interface TooltipContext {
  dataset: { label?: string };
  raw: number;
}

declare const Chart: ChartStatic;

declare global {
  interface Window {
    toggleComp: (id: string) => void;
    setAllComp: (open: boolean) => void;
    toggleAllComp: () => void;
  }
}

/* ---------- Field definitions ---------- */

type FieldType = "usd" | "pct" | "mil";

interface FieldDef {
  k: string;
  t: FieldType;
  l: string;
  h?: string;
  tip?: string;
  match?: boolean;
}

interface Section {
  title: string;
  fields: FieldDef[];
}

const DETAIL: Section[] = [
  { title: "Sale & personal", fields: [
    { k: "preLNW", t: "usd", l: "Pre-sale liquid net worth", h: "Includes existing taxable portfolio", tip: "Total investable assets before the sale" },
    { k: "feePct", t: "pct", l: "Transaction fees", tip: "Lehman for &lt;$5M, Double Lehman for &gt;$5M" },
    { k: "feeUsd", t: "usd", l: "Transaction fees ($)" },
    { k: "spend", t: "usd", l: "Spending money after sale", tip: "Amount intended to be spent shortly after sale" },
  ]},
  { title: "Tax rates", fields: [
    { k: "fed", t: "pct", l: "Federal capital gains rate" },
    { k: "state", t: "pct", l: "State tax rate" },
    { k: "niit", t: "pct", l: "NIIT rate", tip: 'Net Investment Income Tax. <a href="https://www.irs.gov/individuals/net-investment-income-tax" target="_blank" rel="noopener">IRS guidance</a>' },
  ]},
  { title: "Deferral Strategy", fields: [
    { k: "ozCons", t: "pct", l: "Conservative: % of net proceeds to be invested" },
    { k: "ozAgg", t: "pct", l: "Aggressive: % of net proceeds to be invested" },
    { k: "stepUp", t: "pct", l: "5-year basis step-up" },
    { k: "ozGrowth", t: "pct", l: "Projected annual investment growth rate (net of fees)" },
    { k: "dist2027", t: "pct", l: "Tax-sheltered income rate, year 1" },
    { k: "dist2028", t: "pct", l: "Tax-sheltered income rate, year 2" },
    { k: "dist2029", t: "pct", l: "Tax-sheltered income rate, year 3 on" },
  ]},
  { title: "Tax-Loss Harvesting Strategy", fields: [
    { k: "tlhCons", t: "pct", l: "Conservative: % of net proceeds to be invested", match: true },
    { k: "tlhAgg", t: "pct", l: "Aggressive: % of net proceeds to be invested", match: true },
    { k: "tlhGrowth", t: "pct", l: "Projected annual investment growth rate (net of fees)" },
    { k: "lossRate", t: "pct", l: "Losses harvested per year (first 4 years)" },
  ]},
  { title: "General Public/Private Investment Strategy", fields: [
    { k: "privGrowth", t: "pct", l: "Projected annual investment growth rate (net of fees)", h: "Also used for the no-strategy path" },
  ]},
];

const DEFAULTS: Record<string, number> = {
  saleYear: 2027,
  proceeds: 12000000,
  proceedsLow: 12000000,
  proceedsHigh: 15000000,
  basis: 125000,
  preLNW: 2000000,
  feePct: 4,
  spend: 250000,
  fed: 20,
  state: 4.4,
  niit: 3.8,
  ozCons: 30,
  ozAgg: 43,
  stepUp: 10,
  ozGrowth: 6.5,
  dist2027: 1.5,
  dist2028: 2,
  dist2029: 3.5,
  tlhGrowth: 8,
  lossRate: 25,
  privGrowth: 8,
};

const PROCEEDS_MIN = 1_000_000;
const PROCEEDS_MAX = 999_999_999;
const COMP_IDS = ["sale", "costs", "net", "oz", "tlh", "pp", "ben", "near", "five", "ten"];

let aggSelected = false;
let feeByUsd = false;
let compOpen: Record<string, boolean> = { costs: true };
let proceedsPos = 0.5; // slider position between Low and High

/* ---------- Formatting ---------- */

const usd = (n: number): string => (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const usdShort = (v: number): string => {
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e6) return sign + "$" + (a / 1e6).toFixed(1) + "M";
  if (a >= 1e3) return sign + "$" + Math.round(a / 1e3) + "K";
  return usd(v);
};
const pct = (n: number): string => (n * 100).toFixed(1) + "%";
const pctTxt = (n: number): string => n.toFixed(1) + "%";
const mil = (n: number): string => (n < 0 ? "-" : "") + "$" + (Math.abs(n) / 1e6).toFixed(1) + "M";
const cellM = (n: number, cls = ""): string => `<td class="${cls} ${n < 0 ? "neg" : ""}">${mil(n)}</td>`;
const parseNum = (s: string): number => parseFloat(String(s).replace(/[^0-9.\-]/g, "")) || 0;

/* ---------- DOM helpers ---------- */

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function setText(id: string, html: string): void {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

const fitCtx = document.createElement("canvas").getContext("2d");

/** Shrinks an assumption field's text until its value fits inside the box (never below 9px). */
function fitInput(el: HTMLInputElement): void {
  if (!fitCtx || !el.clientWidth) return; // skip hidden fields
  el.style.removeProperty("font-size");
  const cs = getComputedStyle(el);
  const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const base = parseFloat(cs.fontSize);
  const measure = (px: number): number => {
    fitCtx.font = `${cs.fontWeight} ${px}px ${cs.fontFamily}`;
    return fitCtx.measureText(el.value).width;
  };
  let fs = base;
  while (fs > 9 && measure(fs) > avail) fs -= 0.5;
  if (fs < base) el.style.setProperty("font-size", `${fs}px`, "important");
}

function fmtInput(el: HTMLInputElement, n?: number): void {
  const value = n ?? parseNum(el.value);
  const t = el.dataset.t;
  el.value = t === "usd" ? usd(value) : t === "mil" ? mil(value) : pctTxt(value);
  if (t === "mil") el.dataset.raw = String(value);
}

function basisRaw(): number {
  const el = byId<HTMLInputElement>("basis");
  const raw = el.dataset.raw;
  return raw !== undefined && el.value === mil(+raw) ? +raw : parseNum(el.value);
}

/* ---------- Inputs ---------- */

/** Sends a custom event to Vercel Web Analytics. Does nothing if the analytics script is not loaded. */
function track(name: string, data: Record<string, string | number> = {}): void {
  const w = window as unknown as { va?: (...args: unknown[]) => void };
  if (typeof w.va === "function") w.va("event", { name, data });
}

/** Lehman schedule (Double Lehman at $5M and above), applied in $1M tiers. */
function lehmanFee(proceeds: number): number {
  const rates = proceeds >= 5_000_000
    ? [0.10, 0.08, 0.06, 0.04, 0.02]
    : [0.05, 0.04, 0.03, 0.02, 0.01];
  let fee = 0;
  let left = Math.max(proceeds, 0);
  for (let k = 0; k < 4; k++) {
    const amt = Math.min(left, 1_000_000);
    fee += amt * rates[k];
    left -= amt;
  }
  return fee + left * rates[4];
}

/** True once both Low and High have been typed in. Until then the results stay hidden. */
function rangeReady(): boolean {
  return byId<HTMLInputElement>("proceedsLow").value.trim() !== "" && byId<HTMLInputElement>("proceedsHigh").value.trim() !== "";
}

/** Sale proceeds sit between Low and High at the slider's position. Writes the hidden proceeds value. */
function syncProceeds(): void {
  if (!rangeReady()) return;
  const lowEl = byId<HTMLInputElement>("proceedsLow");
  const highEl = byId<HTMLInputElement>("proceedsHigh");
  const clamp = (n: number): number => Math.min(PROCEEDS_MAX, Math.max(PROCEEDS_MIN, Math.round(n)));
  let lo = clamp(parseNum(lowEl.value));
  let hi = clamp(parseNum(highEl.value));
  const warn = byId("proceedsWarn");
  const messages: string[] = [];
  if (hi <= lo) {
    messages.push(`High must be greater than Low, so High has been set to ${usd(lo + 1_000_000)}.`);
    hi = Math.min(PROCEEDS_MAX, lo + 1_000_000);
  }
  warn.textContent = messages.join(" ");
  warn.style.display = messages.length ? "block" : "none";
  if (document.activeElement !== lowEl) fmtInput(lowEl, lo);
  if (document.activeElement !== highEl) fmtInput(highEl, hi);
  byId<HTMLInputElement>("proceeds").value = String(Math.round(lo + proceedsPos * (hi - lo)));
}


const feeAutoHTML = '<label class="chk" style="margin:0 0 6px;padding:0;gap:4px;align-items:flex-start;font-size:11px;line-height:1.2"><input type="checkbox" id="feeAuto" checked style="margin:2px 0 0;flex:none"> Calculate from Lehman schedule (Double Lehman at $5M and above)</label>';

/** Transaction fees: one field, entered either in dollars or as a percentage of proceeds. */
function feeHTML(f: FieldDef): string {
  return `<div class="field">
    <label id="lbl-${f.k}" for="${f.k}" style="grid-column:1;grid-row:1" title="${f.h ?? ""}">${f.l}${f.tip ? `<span class="tip" tabindex="0">i<span class="tip-body"><span class="tip-box">${f.tip}</span></span></span>` : ""}</label>
    <div class="unit" style="grid-column:2;grid-row:1">
      <input id="feePct" type="text" inputmode="decimal" autocomplete="off" data-t="pct">
      <input id="feeUsd" type="text" inputmode="decimal" autocomplete="off" data-t="usd" style="display:none">
    </div>
    <div role="radiogroup" aria-label="Transaction fees entered as" style="grid-column:1 / -1;grid-row:2;display:flex;flex-wrap:nowrap;align-items:center;gap:12px;margin-top:-2px;padding-left:12px;font-size:11.5px;color:var(--ink-2)">
      <label style="display:flex;align-items:center;gap:4px;white-space:nowrap"><input type="radio" name="feeMode" value="usd"> In $</label>
      <label style="display:flex;align-items:center;gap:4px;white-space:nowrap"><input type="radio" name="feeMode" value="pct" checked> As a % of sale proceeds</label>
    </div>

  </div>${feeAutoHTML}`;
}

function fieldHTML(f: FieldDef): string {
  if (f.k === "feeUsd") return ""; // shown as the dollar option of the Transaction fees field
  if (f.k === "feePct") return feeHTML(f);
  const checkbox = f.match
    ? `<label class="chk"><input type="checkbox" id="${f.k}Match" checked> Set to deferred gains target including the basis step-up</label>`
    : "";
  return `<div class="field">
    <label id="lbl-${f.k}" for="${f.k}" title="${f.h ?? ""}">${f.l}${f.tip ? `<span class="tip" tabindex="0">i<span class="tip-body"><span class="tip-box">${f.tip}</span></span></span>` : ""}</label>
    <div class="unit"><input id="${f.k}" type="text" inputmode="decimal" autocomplete="off" data-t="${f.t}"></div>
  </div>${checkbox}`;
}

function buildInputs(): void {
  byId("core").innerHTML = `
    <h2>Core Assumptions</h2>
    <div class="field">
      <label for="proceedsLow" style="grid-column:1 / -1">Sale proceed range</label>
      <div class="range-row" style="grid-column:1 / -1">
        <div class="range-end"><span class="rng-lbl">Low</span><div class="unit"><input id="proceedsLow" placeholder="e.g. 12,000,000" type="text" inputmode="numeric" autocomplete="off" data-t="usd"></div></div>
        <div class="range-end"><span class="rng-lbl">High</span><div class="unit"><input id="proceedsHigh" placeholder="e.g. 15,000,000" type="text" inputmode="numeric" autocomplete="off" data-t="usd"></div></div>
      </div>
      <input type="range" class="gated" id="proceedsSlider" min="0" max="1000" step="1" value="500" aria-label="Sale proceeds between Low and High" style="grid-column:1 / -1">
      <div class="range-caption gated" style="grid-column:1 / -1">Sale proceeds: <strong id="proceedsDisplay"></strong></div>
      <input type="hidden" id="proceeds">
      <div id="proceedsWarn" style="display:none;grid-column:1 / -1;color:#b42318;font-size:12.5px;margin-top:4px"></div>
    </div>
    <div class="field gated">
      <label for="saleYear">Year of sale</label>
      <div class="unit"><input id="saleYear" type="number" step="1" min="2000" max="2100"></div>
    </div>
    ${fieldHTML({ k: "basis", t: "usd", l: "Cost basis", tip: "Find in tax return or confirm with CPA" }).replace('class="field"', 'class="field gated"')}
    <div class="stack gated">
      <label>Select an allocation strategy:</label>
      <div class="seg" role="group" aria-label="Allocation strategy">
        <button type="button" class="seg-btn cons on" id="btnCons" aria-pressed="true">Conservative</button>
        <button type="button" class="seg-btn agg" id="btnAgg" aria-pressed="false">Aggressive</button>
      </div>
    </div>`;

  byId("detailFields").innerHTML = DETAIL.map(
    (s) => `
    <h2>${s.title}</h2>
    ${s.fields.map(fieldHTML).join("")}`,
  ).join("");

  // Fields keep what is typed. The model updates only when a value is committed,
  // either with Enter or when focus leaves the field.
  document.querySelectorAll<HTMLInputElement>("#inputs input[data-t]").forEach((el) => {
    commitOnEnter(el);
    el.addEventListener("focus", () => el.select());
    el.addEventListener("blur", () => {
      if ((el.id === "proceedsLow" || el.id === "proceedsHigh") && el.value.trim() === "") { render(); return; }
      fmtInput(el);
      render();
    });
  });

  const saleYear = byId<HTMLInputElement>("saleYear");
  commitOnEnter(saleYear);
  saleYear.addEventListener("focus", () => saleYear.select());
  saleYear.addEventListener("blur", render);

  const slider = byId<HTMLInputElement>("proceedsSlider");
  slider.addEventListener("input", () => { proceedsPos = +slider.value / 1000; render(); });
  slider.addEventListener("change", () => track("proceeds_slider", { proceeds: Number(byId<HTMLInputElement>("proceeds").value) }));
  for (const id of ["proceedsLow", "proceedsHigh"]) {
    byId(id).addEventListener("change", () => track("proceeds_range", { field: id }));
  }

  byId("btnCons").addEventListener("click", () => setScenario(false));
  byId("btnAgg").addEventListener("click", () => setScenario(true));
  byId("tlhConsMatch").addEventListener("change", render);
  document.querySelectorAll<HTMLInputElement>('input[name="feeMode"]').forEach((r) =>
    r.addEventListener("change", () => { feeByUsd = r.value === "usd"; render(); }));
  byId("tlhAggMatch").addEventListener("change", render);
  byId("feeAuto").addEventListener("change", render);
}

/** Pressing Enter in a field moves focus out of it, which commits the value. */
function commitOnEnter(el: HTMLInputElement): void {
  el.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter") el.blur();
  });
}

function readInputs(): Inputs {
  const v = (k: string): number => parseNum(byId<HTMLInputElement>(k).value);
  const p = (k: string): number => v(k) / 100;
  const matched = (k: string): boolean => byId<HTMLInputElement>(k + "Match").checked;
  const proceedsAmt = v("proceeds");
  const feeAmt = byId<HTMLInputElement>("feeAuto").checked ? lehmanFee(proceedsAmt) : feeByUsd ? v("feeUsd") : p("feePct") * proceedsAmt;

  return {
    saleYear: parseInt(byId<HTMLInputElement>("saleYear").value, 10) || 2027,
    preLNW: v("preLNW"),
    proceeds: v("proceeds"),
    basis: basisRaw(),
    feeUsd: feeAmt,
    feePct: proceedsAmt ? feeAmt / proceedsAmt : 0,
    spend: v("spend"),
    fed: p("fed"),
    state: p("state"),
    niit: p("niit"),
    ozCons: p("ozCons"),
    ozAgg: p("ozAgg"),
    stepUp: p("stepUp"),
    ozGrowth: p("ozGrowth"),
    dist2027: p("dist2027"),
    dist2028: p("dist2028"),
    dist2029: p("dist2029"),
    tlhCons: matched("tlhCons") ? null : p("tlhCons") * (proceedsAmt - feeAmt - v("spend")),
    tlhAgg: matched("tlhAgg") ? null : p("tlhAgg") * (proceedsAmt - feeAmt - v("spend")),
    tlhGrowth: p("tlhGrowth"),
    lossRate: p("lossRate"),
    planRate: 0.15,
    privGrowth: p("privGrowth"),
  };
}

function setDefaults(): void {
  for (const k of Object.keys(DEFAULTS)) {
    const el = byId<HTMLInputElement>(k);
    if (k === "proceedsLow" || k === "proceedsHigh") el.value = "";
    else if (k === "proceeds" || k === "saleYear") el.value = String(DEFAULTS[k]);
    else fmtInput(el, DEFAULTS[k]);
  }
  byId<HTMLInputElement>("tlhConsMatch").checked = true;
  feeByUsd = false;
  byId<HTMLInputElement>("tlhAggMatch").checked = true;
  byId<HTMLInputElement>("feeAuto").checked = true;
  proceedsPos = 0.5;
  compOpen = { costs: true };
  setScenario(false);
}

function setScenario(agg: boolean): void {
  track("scenario", { scenario: agg ? "aggressive" : "conservative" });
  aggSelected = agg;
  const bc = byId("btnCons");
  const ba = byId("btnAgg");
  bc.classList.toggle("on", !agg);
  bc.setAttribute("aria-pressed", String(!agg));
  ba.classList.toggle("on", agg);
  ba.setAttribute("aria-pressed", String(agg));
  render();
}

/* ---------- Comparison table ---------- */

function toggleComp(id: string): void {
  compOpen[id] = !compOpen[id];
  track("comparison_row", { row: id, open: compOpen[id] ? "yes" : "no" });
  render();
}

function setAllComp(open: boolean): void {
  track("comparison_expand_all", { open: open ? "yes" : "no" });
  compOpen = {};
  COMP_IDS.forEach((id) => (compOpen[id] = open));
  render();
}

/** One button: expands everything if anything is collapsed, otherwise collapses everything. */
function toggleAllComp(): void {
  setAllComp(!COMP_IDS.every((id) => compOpen[id]));
}

function renderComp(r: CalcResult, c: Scenario, a: Scenario, i: Inputs): void {
  const isOpen = (id: string): boolean => !!compOpen[id];
  const out: string[] = [];
  const hideIf = (ids: string[]): string => (ids.some((p) => !isOpen(p)) ? ' style="display:none"' : "");

  const line = (
    label: string,
    id: string | null,
    parents: string[],
    vals: number[] | null,
    lvl: number,
    sub = false,
    rule = false,
    cls = "",
  ): void => {
    const cells = vals
      ? vals.map((v, k) => (k === 0 && v === 0 ? "<td></td>" : cellM(v, k === 0 ? "dim" : ""))).join("")
      : "<td></td><td></td><td></td>";
    const car = id ? (isOpen(id) ? "&#9652;" : "&#9656;") : "";
    const grp = id ? " grp" : "";
    const click = id ? ` onclick="toggleComp('${id}')"` : "";
    out.push(
      `<tr class="ln l${lvl}${grp}${sub ? " sub" : ""}${rule ? " rule" : ""}${cls ? ` ${cls}` : ""}"${hideIf(parents)}${click}><td><span class="car">${car}</span>${label}</td>${cells}</tr>`,
    );
  };

  const same = (v: number): number[] => [v, v, v];
  // Figures are rounded to $0.1M, the displayed precision, so each subtotal foots at face value.
  const R = (n: number): number => Math.round(n / 1e5) * 1e5;
  const feeR = R(r.fees);
  const spendR = R(i.spend);
  const taxR = [R(r.preTax), R(c.taxInit), R(a.taxInit)];
  const costsR = taxR.map((t) => feeR + spendR + t);
  const netR = costsR.map((k0) => R(i.proceeds) - k0);
  const ozR = [0, R(c.oz0), R(a.oz0)];
  const tlhR = [0, R(c.tlh0), R(a.tlh0)];
  const ppR = netR.map((n, k) => n - ozR[k] - tlhR[k]);
  const nearR = [0, R(c.deferred), R(a.deferred)];
  const incR = [0, R(c.incomeTotal), R(a.incomeTotal)];
  const excR = [0, R(c.exclusion), R(a.exclusion)];
  const liftR = [0, R(c.lift), R(a.lift)];
  const tenR = [0, incR[1] + excR[1] + liftR[1], incR[2] + excR[2] + liftR[2]];

  line("Sale proceeds", null, [], same(R(i.proceeds)), 0, false, true, "bold");
  // Parent rows that are sums of their children sit at the bottom of their group as subtotals.
  line("Transaction fee", null, ["costs"], same(feeR), 1);
  line("Spending money", null, ["costs"], same(spendR), 1);
  line('Tax liability "set-aside"', null, ["costs"], taxR, 1);
  line('Costs & Tax "set-aside"', "costs", [], costsR, 0, true, true);
  line("New investment into deferral strategy", null, ["net"], ozR, 1);
  line("New investment into tax-loss harvesting strategy", null, ["net"], tlhR, 1);
  line("New investments into public and private markets", null, ["net"], ppR, 1);
  line("Net proceeds to be invested", "net", [], netR, 0, true, true);
  line("Near-term tax savings", null, ["ben"], nearR, 1, false, false, "near");
  line("Tax-sheltered income", null, ["ben", "ten"], incR, 2);
  line("Deferral strategy tax-sheltered growth", null, ["ben", "ten"], excR, 2);
  line("Performance lift driven by near-term tax savings", null, ["ben", "ten"], liftR, 2);
  line("10-year", "ten", ["ben"], tenR, 1, true);
  line("Projected 10-year benefit", "ben", [], tenR, 0, true);

  out.push(
    `<tr style="font-style:italic;font-size:12.5px"${hideIf(["ben"])}><td>Projected benefit as % of sale proceeds</td><td></td><td>${pct(c.benefit / i.proceeds)}</td><td>${pct(a.benefit / i.proceeds)}</td></tr>`,
  );

  setText(
    "compTable",
    `<thead><tr><th>Line item</th><th class="n"><span>No strategy</span></th><th class="t"><span>Conservative</span></th><th class="a"><span>Aggressive</span></th></tr></thead><tbody>${out.join("")}</tbody>`,
  );
}

/* ---------- Planning table ---------- */

function renderPlan(r: CalcResult, c: Scenario, a: Scenario, i: Inputs): void {
  const S = aggSelected ? a : c;
  const taxable = Math.max(i.proceeds - i.basis - r.fees - S.oz0, 0);
  const pool = i.preLNW;
  const yrs = [3, 5, 10];
  const acc = yrs.map((n) => pool * i.planRate * n);
  const saved = acc.map((x) => Math.min(x, taxable) * r.sum);

  const cells = (vals: number[], fmt: (n: number) => string): string =>
    vals.map((v, k) => `<td class="${k === 0 ? "dim" : ""}">${fmt(v)}</td>`).join("");
  const heads = yrs.map((n) => `<th>${n} years</th>`).join("");

  setText(
    "planTable",
    `<thead><tr><th>Years harvested before sale</th>${heads}</tr></thead><tbody>` +
      `<tr><td>Losses harvested before sale</td>${cells(acc, mil)}</tr>` +
      `<tr><td>Tax saved by planning ahead</td>${cells(saved, mil)}</tr>` +
      `<tr><td>Core strategy 10-year benefit</td>${cells(yrs.map(() => S.benefit), mil)}</tr>` +
      `<tr class="hl"><td>Combined 10-year benefit</td>${cells(saved.map((s) => S.benefit + s), mil)}</tr>` +
      `</tbody>`,
  );
}

/* ---------- Charts ---------- */

let chartBenefit: ChartInstance | undefined;
let chartGrowth: ChartInstance | undefined;

Chart.register({
  id: "segVals",
  afterDatasetsDraw(chart: ChartInstance): void {
    if (chart.canvas.id !== "chartBenefit") return;
    const ctx = chart.ctx;

    chart.data.labels.forEach((_, idx) => {
      const top = chart.getDatasetMeta(chart.data.datasets.length - 1).data[idx];
      if (!top) return;
      const total = chart.data.datasets.reduce((s, ds) => s + (ds.data[idx] ?? 0), 0);
      ctx.save();
      ctx.fillStyle = "#1c364f";
      ctx.font = "700 14px Archivo, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("Total " + mil(total), top.x, top.y - 6);
      ctx.restore();
    });

    chart.data.datasets.forEach((ds, di) => {
      chart.getDatasetMeta(di).data.forEach((bar, idx) => {
        const v = ds.data[idx];
        const h = Math.abs(bar.base - bar.y);
        if (!v || h < 16) return;
        ctx.save();
        ctx.fillStyle = "#fff";
        ctx.font = "600 13px Archivo, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(mil(v), bar.x, Math.min(bar.y, bar.base) + h / 2);
        ctx.restore();
      });
    });
  },
});

function makeCharts(): void {
  Chart.defaults.font.family = "Archivo, system-ui, sans-serif";
  const gridColor = "#e9eef4";

  chartBenefit = new Chart(byId<HTMLCanvasElement>("chartBenefit"), {
    type: "bar",
    data: {
      labels: ["Conservative", "Aggressive"],
      datasets: [
        { label: "Tax-sheltered income", backgroundColor: "#8fb0cc", data: [] },
        { label: "Performance lift", backgroundColor: "#b89355", data: [] },
        { label: "Capital gain exclusion", backgroundColor: "#3f6f96", data: [] },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, grid: { color: gridColor }, ticks: { callback: (v: number) => mil(v) } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c: TooltipContext) => `${c.dataset.label}: ${mil(c.raw)}` } },
      },
    },
  });

  chartGrowth = new Chart(byId<HTMLCanvasElement>("chartGrowth"), {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "Conservative", borderColor: "#2b7a78", backgroundColor: "#2b7a78", data: [], tension: 0.25, pointRadius: 2 },
        { label: "Aggressive", borderColor: "#c27c3a", backgroundColor: "#c27c3a", data: [], tension: 0.25, pointRadius: 2 },
        { label: "No strategy", borderColor: "#64748b", backgroundColor: "#64748b", borderDash: [6, 4], data: [], tension: 0.25, pointRadius: 2 },
        { type: "bar", label: "Deferred capital gain", backgroundColor: "#b89355", data: [], yAxisID: "yBars" },
        { type: "bar", label: "Prior years' cumulative losses", backgroundColor: "#2d6a53", data: [], yAxisID: "yBars", stack: "losses" },
        { type: "bar", label: "New harvested losses", backgroundColor: "#8dc0a6", data: [], yAxisID: "yBars", stack: "losses" },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      scales: {
        y: {
          ticks: { callback: (v: number) => usdShort(v) },
          grid: { color: gridColor },
          beginAtZero: true,
          title: { display: true, text: "Portfolio value" },
        },
        yBars: {
          type: "linear",
          position: "right",
          stacked: true,
          beginAtZero: true,
          grid: { drawOnChartArea: false },
          ticks: { callback: (v: number) => usdShort(v) },
          title: { display: true, text: "Deferred gain & harvested losses" },
        },
        x: { grid: { display: false } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c: TooltipContext) => `${c.dataset.label}: ${usd(c.raw)}` } },
      },
    },
  });
}

/* ---------- Render ---------- */

function render(): void {
  const cb = chartBenefit;
  const cg = chartGrowth;
  if (!cb || !cg) return;

  const main = byId("main");
  const ready = rangeReady();
  main.classList.toggle("needs-range", !ready);
  byId("inputs").classList.toggle("needs-range", !ready);
  if (!ready) return;

  syncProceeds();
  const i = readInputs();
  const r = calc(i);
  const c = r.cons;
  const a = r.agg;
  const sy = i.saleYear;
  const years = Array.from({ length: YEARS }, (_, k) => String(sy + k));

  // Keep the proceeds box formatted unless the user is typing in it
  byId("proceedsDisplay").textContent = usd(i.proceeds);
  byId<HTMLInputElement>("proceedsSlider").value = String(Math.round(proceedsPos * 1000));
  const fu = byId<HTMLInputElement>("feeUsd");
  const fp = byId<HTMLInputElement>("feePct");
  if (document.activeElement !== fu) fu.value = usd(i.feeUsd);
  if (document.activeElement !== fp) fmtInput(fp, i.proceeds ? (i.feeUsd / i.proceeds) * 100 : 0);
  fp.style.display = feeByUsd ? "none" : "";
  fu.style.display = feeByUsd ? "" : "none";
  const autoFee = byId<HTMLInputElement>("feeAuto").checked;
  fp.disabled = autoFee;
  fu.disabled = autoFee;
  document.querySelectorAll<HTMLInputElement>('input[name="feeMode"]').forEach((r) => (r.disabled = autoFee));
  const modeUsd = document.querySelector<HTMLInputElement>('input[name="feeMode"][value="usd"]');
  const modePct = document.querySelector<HTMLInputElement>('input[name="feeMode"][value="pct"]');
  if (modeUsd) modeUsd.checked = feeByUsd;
  if (modePct) modePct.checked = !feeByUsd;

  setText("growthTitle", "Projected Growth & Offset Gains");
  setText("lbl-dist2027", `Tax-sheltered income rate, year 1 (${sy})`);
  setText("lbl-dist2028", `Tax-sheltered income rate, year 2 (${sy + 1})`);
  setText("lbl-dist2029", `Tax-sheltered income rate, year 3 on (${sy + 2}+)`);
  setText("lbl-lossRate", `Losses harvested per year (${sy} to ${sy + 3})`);

  // Matched TLH fields follow the deferred gains target
  const pairs: [string, Scenario][] = [
    ["tlhCons", c],
    ["tlhAgg", a],
  ];
  for (const [k, sc] of pairs) {
    const el = byId<HTMLInputElement>(k);
    const matched = byId<HTMLInputElement>(k + "Match").checked;
    el.disabled = matched;
    if (matched) fmtInput(el, (sc.tlh0 / (i.proceeds - r.fees - i.spend)) * 100);
  }

  const S = aggSelected ? a : c;

  // KPIs
  setText("kTaxStrat", usd(S.taxInit));
  setText("kTaxStratLabel", "Projected tax bill <u><strong>with</strong></u> strategy");
  setText("kTaxStratS", "");
  setText("kTax", usd(r.preTax));
  setText("kDefLabel", "Projected near-term tax savings");
  setText("kDef", usd(S.deferred));
  setText("kDefs", "");
  setText("kBenLabel", "Projected Total 10-year benefit");
  setText("kBen", usd(S.benefit));
  setText("kBens", "");

  // Warnings
  const w: string[] = [];
  if (a.priv0 < 0) {
    w.push(
      `<strong>Aggressive allocation exceeds available capital.</strong>The Aggressive deferral strategy and loss-harvesting sleeves plus existing portfolio total ${usd(a.oz0 + a.tlh0 + i.preLNW)}, against post-sale liquid net worth of ${usd(r.postLNW)}. The private capital sleeve therefore starts at ${usd(a.priv0)}. Reduce the Aggressive percentage to keep it positive.`,
    );
  }
  if (c.priv0 < 0) {
    w.push(
      `<strong>Conservative allocation exceeds available capital.</strong>The private capital sleeve starts at ${usd(c.priv0)}.`,
    );
  }
  byId("warnings").innerHTML = w.join("");

  // Comparison table
  byId("compTable").className = aggSelected ? "sel-a" : "sel-c";
  byId("compToggle").textContent = COMP_IDS.every((id) => compOpen[id]) ? "Collapse" : "Expand";
  document.querySelectorAll<HTMLInputElement>("#inputs input[data-t]").forEach((el) => fitInput(el));
  renderComp(r, c, a, i);
  renderPlan(r, c, a, i);

  // Assumption footers under the charts and tables
  const pc = (x: number): string => String(+(x * 100).toFixed(2)) + "%";
  const foot = `Tax rate ${pc(i.fed + i.state + i.niit)} (federal ${pc(i.fed)}, state ${pc(i.state)}, NIIT ${pc(i.niit)}). Annual growth, net of fees: deferral strategy ${pc(i.ozGrowth)}, tax-loss harvesting strategy ${pc(i.tlhGrowth)}, other taxable investments ${pc(i.privGrowth)}.<br>Adjust in Detailed Assumptions.`;
  for (const id of ["assumpBen", "assumpGrowthChart", "assumpComp", "assumpPlan"]) setText(id, foot);

  // Benefit chart
  cb.data.datasets[0].data = [c.incomeTotal, a.incomeTotal];
  cb.data.datasets[1].data = [c.lift, a.lift];
  cb.data.datasets[2].data = [c.exclusion, a.exclusion];
  cb.options.scales.y.min = 0;
  cb.options.scales.y.max = Math.max(c.benefit, a.benefit, 1) * 1.15;
  cb.update();

  // Growth chart: lines, deferred gain bar (year 5), stacked harvested losses (years 1-4)
  const deferYearIdx = 4;
  const cumBefore = (k: number): number => S.harvest.slice(0, k).reduce((x, y) => x + y, 0);
  const deferredGain = S.oz0 * (1 - i.stepUp);

  cg.data.labels = years;
  cg.data.datasets[0].data = c.total;
  cg.data.datasets[1].data = a.total;
  cg.data.datasets[2].data = r.std;
  cg.data.datasets[3].data = years.map((_, k) => (k === deferYearIdx ? deferredGain : null));
  cg.data.datasets[4].data = years.map((_, k) => (k < 4 ? cumBefore(k) : null));
  cg.data.datasets[5].data = years.map((_, k) => (k < 4 ? S.harvest[k] : null));

  // Left axis fixed at $6M minimum; right axis fixed at $0–$8M for bars
  const lineMax = Math.max(...c.total, ...a.total, ...r.std);
  const lineMin = Math.min(...c.total, ...a.total, ...r.std);
  const pad = (lineMax - lineMin) * 0.05;
  cg.options.scales.y.max = lineMax + pad;
  cg.options.scales.y.min = 6_000_000;
  cg.options.scales.yBars.min = 0;
  cg.options.scales.yBars.max = Math.max(deferredGain, cumBefore(4), 1) * 1.1;
  cg.update();

}

/* ---------- Startup ---------- */

// Inline onclick handlers in the markup need these on window (module scope is private).
window.toggleComp = toggleComp;
window.setAllComp = setAllComp;
window.toggleAllComp = toggleAllComp;

byId("resetBtn").addEventListener("click", setDefaults);
byId<HTMLDetailsElement>("detailBox").addEventListener("toggle", () =>
  track("detailed_assumptions", { open: byId<HTMLDetailsElement>("detailBox").open ? "yes" : "no" }));
buildInputs();
makeCharts();
setDefaults();
