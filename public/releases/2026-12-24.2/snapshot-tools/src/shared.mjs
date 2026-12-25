// Pure data helpers shared by the app (ai-skill-atlas-explorer.jsx) and the
// smoke tests (scripts/smoke.mjs). No React, no DOM.

export const isPoolableEstimate = (e) =>
  e.effect_unit !== "school_mean_sd" &&
  Number.isFinite(e.effect_size_sd) && Number.isFinite(e.se) && e.se > 0;

export const isPlottableEstimate = (e) =>
  Number.isFinite(e.effect_size_sd) && (isPoolableEstimate(e) ||
    (Number.isFinite(e.ci_lower) && Number.isFinite(e.ci_upper) && e.ci_lower <= e.ci_upper));

// Preregistration is coded once for each study, in papers.json. A paper can
// report a preregistered experiment next to a study that was not registered,
// so the study record lists the estimates that its registration leaves out.
export const isPreregisteredEstimate = (estimate, paper) =>
  paper?.preregistered === true &&
  !(paper.preregistration_not_covered || []).includes(estimate.estimate_id);

export function preregisteredEstimateIds(papers, estimates) {
  const paperByKey = new Map(papers.map(paper => [paper.paper_key, paper]));
  return new Set(estimates
    .filter(estimate => isPreregisteredEstimate(estimate, paperByKey.get(estimate.paper_key)))
    .map(estimate => estimate.estimate_id));
}

// The browse view contains full-sample effects. Subgroup effects remain in
// study records and the full export, where they cannot enter the pooled mean.
// registrationMode needs preregisteredIds (see preregisteredEstimateIds).
export function filterEstimates(estimates, {
  paperKeys, designMode = "rct", comparisonType = "ai_vs_bau",
  outcomeMode = "without_ai", activeDomains = new Set(), timingMode = "all",
  registrationMode = "all", preregisteredIds = null,
}) {
  const designClasses = { lab: "lab_rct", field: "field_rct", online: "online_rct", obs: "observational" };
  if (registrationMode !== "all" && !(preregisteredIds instanceof Set)) {
    throw new Error("filterEstimates: the registration filter needs preregisteredIds.");
  }
  return estimates.filter(e => {
    const design = e.design_class || "field_rct";
    return paperKeys.has(e.paper_key) && e.is_subgroup !== true &&
      (designMode === "rct" ? design !== "observational" : design === designClasses[designMode]) &&
      (e.comparison_type || "ai_vs_bau") === comparisonType &&
      (outcomeMode !== "without_ai" || e.outcome_with_ai !== true) &&
      (timingMode === "all" || e.outcome_timing === timingMode) &&
      (registrationMode === "all" || preregisteredIds.has(e.estimate_id) === (registrationMode === "preregistered")) &&
      (activeDomains.size === 0 || activeDomains.has(e.learning_domain));
  });
}

// One effect per study: the inverse-variance weighted mean of the study's
// poolable estimates, with SE = sqrt(1 / sum of weights). This is the
// within-study step of the paper's 4-figures.do. It treats a study's estimates
// as independent. The paper makes one exception, the measured covariance
// between Bastani's two arms, which the site does not store.
// A row without a paper_key counts as its own study.
export function aggregateByStudy(estimates) {
  const studies = new Map();
  estimates.filter(isPoolableEstimate).forEach((e, i) => {
    const key = e.paper_key ?? `__row_${i}`;
    const s = studies.get(key) || { paper_key: e.paper_key ?? null, sumW: 0, sumWE: 0, n: 0 };
    const w = 1 / (e.se ** 2);
    s.sumW += w;
    s.sumWE += w * e.effect_size_sd;
    s.n += 1;
    studies.set(key, s);
  });
  return [...studies.values()].map(s => ({
    paper_key: s.paper_key, effect: s.sumWE / s.sumW, se: Math.sqrt(1 / s.sumW), n: s.n,
  }));
}

// DerSimonian–Laird random-effects mean across studies. Each study enters
// once (see aggregateByStudy), as in the paper's 4-figures.do.
// k counts studies; nEstimates counts the estimates behind them.
export function randomEffectsMean(estimates) {
  const studies = aggregateByStudy(estimates);
  if (studies.length === 0) return null;
  const nEstimates = studies.reduce((a, s) => a + s.n, 0);
  if (studies.length === 1) {
    const s = studies[0];
    return { mean: s.effect, se: s.se, lo: s.effect - 1.96 * s.se, hi: s.effect + 1.96 * s.se, k: 1, nEstimates, tau2: 0, Q: 0 };
  }

  const w = studies.map(s => 1 / (s.se ** 2));
  const sumW = w.reduce((a, b) => a + b, 0);
  const muFE = studies.reduce((acc, s, i) => acc + w[i] * s.effect, 0) / sumW;
  const Q = studies.reduce((acc, s, i) => acc + w[i] * (s.effect - muFE) ** 2, 0);
  const k = studies.length;
  const sumW2 = w.reduce((a, b) => a + b * b, 0);
  const tau2 = Math.max(0, (Q - (k - 1)) / (sumW - sumW2 / sumW));

  const wRE = studies.map(s => 1 / (s.se ** 2 + tau2));
  const sumWRE = wRE.reduce((a, b) => a + b, 0);
  const grandMean = studies.reduce((acc, s, i) => acc + wRE[i] * s.effect, 0) / sumWRE;
  const grandSE = 1 / Math.sqrt(sumWRE);

  return { mean: grandMean, se: grandSE, lo: grandMean - 1.96 * grandSE, hi: grandMean + 1.96 * grandSE, k, nEstimates, tau2, Q };
}

// One CI definition for the whole site: the stored interval when present,
// otherwise effect ± 1.96·SE, otherwise nulls.
export function ciOf(e) {
  const lo = e.ci_lower != null ? e.ci_lower
    : (e.effect_size_sd != null && e.se != null ? e.effect_size_sd - 1.96 * e.se : null);
  const hi = e.ci_upper != null ? e.ci_upper
    : (e.effect_size_sd != null && e.se != null ? e.effect_size_sd + 1.96 * e.se : null);
  return { lo, hi };
}

// ─── Row labels of the forest plot ───

// The data builder makes some labels from the first 40 characters of the outcome
// text. Put the rest of the outcome back, so that the display chooses where to
// cut a label and marks the cut.
export function fullStudyLabel(e) {
  const label = e.study_label || e.paper_key || "";
  const outcome = e.outcome || "";
  const stem = outcome.slice(0, 40).trimEnd();
  return outcome.length > 40 && label.endsWith(stem) ? label + outcome.slice(stem.length) : label;
}

// Cut a text to at most max characters, at the end of a word where that keeps
// most of the text, and mark the cut.
export function cutAtWord(text, max) {
  if (text.length <= max) return text;
  let head = text.slice(0, max - 1);
  if (!/\s/.test(text[max - 1])) {
    const space = head.lastIndexOf(" ");
    if (space >= max * 0.6) head = head.slice(0, space);
  }
  return head.replace(/[\s,;:·([–—-]+$/, "") + "…";
}

const commonPrefixLength = (texts) => {
  let n = 0;
  while (n < texts[0].length && texts.every(text => text[n] === texts[0][n])) n += 1;
  return n;
};
// The start of the word that holds position n.
const wordStart = (text, n) => text.lastIndexOf(" ", Math.max(0, n - 1)) + 1;
const groupsOf = (texts) => {
  const groups = new Map();
  texts.forEach((text, i) => groups.set(text, [...(groups.get(text) || []), i]));
  return [...groups.values()].filter(members => members.length > 1);
};
const beforeParenthesis = (text) => (text.indexOf(" (") >= 4 ? text.slice(0, text.indexOf(" (")) : text);
// A closing parenthesis with no opening one is the end of a cut-off pair.
const closeOnly = (text) => (text.endsWith(")") && !text.includes("(") ? text.slice(0, -1) : text);

// For records with the same label: the first field whose values all differ,
// shortened to the part that tells the records apart.
const LABEL_TIE_FIELDS = ["treatment", "outcome", "control", "subgroup", "outcome_timing"];
function tieBreakers(records, max) {
  for (const field of LABEL_TIE_FIELDS) {
    const values = records.map(record => String(record[field] ?? "").trim());
    if (values.some(value => !value) || new Set(values).size < values.length) continue;
    const start = wordStart(values[0], commonPrefixLength(values));
    for (const candidate of [values.map(beforeParenthesis), values.map(value => value.slice(start))]) {
      const short = candidate.map(value => cutAtWord(closeOnly(value), max));
      if (short.every(Boolean) && new Set(short).size === short.length) return short;
    }
  }
  const counts = records.map(record => record.n_total);
  if (counts.every(Number.isFinite) && new Set(counts).size === counts.length) {
    return counts.map(n => `n = ${n.toLocaleString("en-US")}`);
  }
  return records.map((_, k) => `row ${k + 1}`);
}

// One label for each row of the forest plot, at most maxChars long. No two rows
// of one view get the same label: records with one label get the text that
// tells them apart, and labels that differ only after the cut keep their end.
export function chartRowLabels(rows, maxChars = 64) {
  const full = rows.map(fullStudyLabel);
  const extra = new Array(rows.length).fill("");
  const tieMax = Math.max(10, Math.min(22, Math.floor(maxChars * 0.38)));
  for (const members of groupsOf(full)) {
    const breakers = tieBreakers(members.map(i => rows[i]), tieMax);
    members.forEach((i, k) => { extra[i] = breakers[k]; });
  }
  const labels = full.map((text, i) => (extra[i]
    ? `${cutAtWord(text, Math.max(10, maxChars - extra[i].length - 3))} · ${extra[i]}`
    : cutAtWord(text, maxChars)));

  const tailMax = Math.max(10, Math.min(30, Math.floor(maxChars / 2)));
  for (const members of groupsOf(labels)) {
    const texts = members.map(i => full[i]);
    if (new Set(texts).size < texts.length) continue;
    const start = wordStart(texts[0], commonPrefixLength(texts));
    for (const i of members) {
      const tail = cutAtWord(closeOnly(full[i].slice(start)), tailMax);
      const head = cutAtWord(full[i].slice(0, start).trimEnd(), Math.max(8, maxChars - tail.length - 3)).replace(/…$/, "");
      labels[i] = `${head.replace(/[\s,;:·([–—-]+$/, "")} … ${tail}`;
    }
  }
  // Last resort: number the rows that still read the same.
  for (const members of groupsOf(labels)) {
    members.forEach((i, k) => { labels[i] = `${cutAtWord(labels[i], maxChars - 4)} (${k + 1})`; });
  }
  return labels;
}

// Turn a human author list ("A, B, & C" or "Xu, X., Qiao, L.") into a valid
// BibTeX author field ("A and B and C" / "Xu, X. and Qiao, L.").
export function bibtexAuthors(s) {
  if (!s) return "";
  const normalized = s.replace(/\s*&\s*/g, ", ").replace(/,?\s+and\s+/gi, ", ");
  const parts = normalized.split(/,\s*/).map(x => x.trim()).filter(Boolean);
  const isInitials = (x) => /^[A-Z]\.?(\s*-?\s*[A-Z]\.?)*$/.test(x) && x.length <= 8;
  const names = [];
  for (let i = 0; i < parts.length; i++) {
    if (i + 1 < parts.length && isInitials(parts[i + 1]) && !isInitials(parts[i])) {
      names.push(parts[i] + ", " + parts[i + 1]);
      i++;
    } else {
      names.push(parts[i]);
    }
  }
  return names.join(" and ");
}
