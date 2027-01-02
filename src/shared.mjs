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

// Two codes for groups of a study's estimates, in papers.json (code/sources/ai-use.json):
// what the paper shows about AI in the test, and whether the use of the AI was guided.
const groupOf = (groups, estimate) => (groups || []).find(group => group.estimates.includes(estimate.estimate_id)) || null;
export const testGroup = (estimate, paper) => groupOf(paper?.ai_at_test, estimate);
export const useGroup = (estimate, paper) => groupOf(paper?.ai_use, estimate);
// Both codes of every estimate, by estimate id.
export function aiCodes(papers) {
  const codes = new Map();
  for (const paper of papers) {
    for (const [field, name] of [["ai_at_test", "test"], ["ai_use", "use"]]) {
      for (const group of paper[field] || []) {
        for (const id of group.estimates) codes.set(id, { ...codes.get(id), [name]: group.value });
      }
    }
  }
  return codes;
}
// A test counts as taken without AI when the paper says so ("stated"), or when the paper gives
// no rule on AI and the setting makes the use of AI unlikely ("setting").
export const isWithoutAI = (testCode) => testCode === "stated" || testCode === "setting";

// The browse view contains full-sample effects. Subgroup effects remain in
// study records and the full export, where they cannot enter the pooled mean.
// registrationMode needs preregisteredIds (see preregisteredEstimateIds). outcomeMode and
// useMode need codes (see aiCodes).
export function filterEstimates(estimates, {
  paperKeys, designMode = "rct", comparisonType = "ai_vs_bau",
  outcomeMode = "without_ai", activeDomains = new Set(), timingMode = "all",
  registrationMode = "all", preregisteredIds = null, useMode = "all", codes = null,
}) {
  const designClasses = { lab: "lab_rct", field: "field_rct", online: "online_rct", obs: "observational" };
  if (registrationMode !== "all" && !(preregisteredIds instanceof Set)) {
    throw new Error("filterEstimates: the registration filter needs preregisteredIds.");
  }
  if ((outcomeMode !== "all" || useMode !== "all") && !(codes instanceof Map)) {
    throw new Error("filterEstimates: the filters on the test and on the use of the AI need codes.");
  }
  return estimates.filter(e => {
    const design = e.design_class || "field_rct";
    return paperKeys.has(e.paper_key) && e.is_subgroup !== true &&
      (designMode === "rct" ? design !== "observational" : design === designClasses[designMode]) &&
      (e.comparison_type || "ai_vs_bau") === comparisonType &&
      (outcomeMode === "all" || (outcomeMode === "without_ai" ? isWithoutAI(codes.get(e.estimate_id)?.test) : codes.get(e.estimate_id)?.test === outcomeMode)) &&
      (useMode === "all" || codes.get(e.estimate_id)?.use === useMode) &&
      (timingMode === "all" || e.outcome_timing === timingMode) &&
      (registrationMode === "all" || preregisteredIds.has(e.estimate_id) === (registrationMode === "preregistered")) &&
      (activeDomains.size === 0 || activeDomains.has(e.learning_domain));
  });
}

// Sample scope: the default view shows student samples (matching the paper's
// curated meta-analysis). Adult online-panel and professional samples sit
// behind the Sample filter. Any population category not listed here counts
// as a student sample.
export const NON_STUDENT_POPULATIONS = new Set(["Adults general", "Professional"]);
export const isStudentPopulation = (population) => !NON_STUDENT_POPULATIONS.has(population);
export const isStudentPaper = (paper) => isStudentPopulation(paper.population_category);
const inSample = (paper, sampleMode) =>
  sampleMode === "all" || (sampleMode === "students") === isStudentPaper(paper);

// The estimates of one complete set of filter choices. The page uses it for the
// view, and for the number of studies that it prints next to each option.
export function selectEstimates(papers, estimates, {
  sampleMode = "students", activePopulations = new Set(), search = "", ...choices
} = {}, { preregisteredIds = null, searchTexts = null, codes = aiCodes(papers) } = {}) {
  const words = searchWords(search);
  const paperKeys = new Set(papers.filter(paper =>
    inSample(paper, sampleMode) &&
    (activePopulations.size === 0 || activePopulations.has(paper.population_category)) &&
    (words.length === 0 || matchesSearch(searchTexts?.get(paper.paper_key) ?? studySearchText(paper), words)),
  ).map(paper => paper.paper_key));
  return filterEstimates(estimates, { ...choices, paperKeys, preregisteredIds, codes });
}
export const countStudies = (estimates) => new Set(estimates.map(e => e.paper_key)).size;

// ─── Search ───

// Other names of a country that a reader can type.
const COUNTRY_NAMES = {
  USA: "United States of America", UK: "United Kingdom, Great Britain", England: "UK, United Kingdom, Great Britain", Turkey: "Türkiye",
};
// Lower case, without accents and signs, so that "Munoz" finds "Muñoz". "U.S." becomes "us",
// and "GPT-4" and "GPT4" become "gpt 4".
const searchForm = (text) => String(text ?? "").toLowerCase().replace(/\u0131/g, "i")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/(^|[^a-z\d])([a-z](?:\.[a-z])+)(?![a-z\d])/g, (_, before, letters) => before + letters.replace(/\./g, ""))
  .replace(/[a-z](?=\d)|\d(?=[a-z])/g, "$& ")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// The words of a search. A search starts with its second character, because one letter
// matches almost every study. A number, or a word of one or two letters, gets a space before
// it, so it must start a word of the record. A longer word can stand inside one, so that "GPT"
// finds "ChatGPT". A search with signs only, such as "???", finds nothing.
export const searchWords = (query) => {
  const typed = String(query ?? "").trim();
  if (typed.length < 2) return [];
  const words = typed.split(/\s+/).map(searchForm).filter(Boolean);
  return words.length ? words.map(word => (/^(\d+|.{1,2})( |$)/.test(word) ? ` ${word}` : word)) : [typed];
};
export const studySearchText = (paper) => ` ${searchForm([
  paper.title, paper.authors_short, paper.authors_full, paper.year, paper.venue, paper.country, COUNTRY_NAMES[paper.country],
  paper.population_category, paper.learning_domain_primary, paper.ai_tool, paper.summary,
].join(" "))}`;
// A study matches when its record has each word of the search.
export const matchesSearch = (searchText, words) => words.every(word => searchText.includes(word));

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

// The site shows an average only when at least this many studies enter it.
// One or two studies cannot say how much effects differ between studies.
export const MIN_POOLED_STUDIES = 3;
export function pooledAverage(estimates) {
  const result = randomEffectsMean(estimates);
  return result && result.k >= MIN_POOLED_STUDIES ? result : null;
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

// One label for each row of the forest plot, at most maxChars long. maxChars is one limit
// for all rows, or a list with the limit of each row. No two rows of one view get the same
// label: records with one label get the text that tells them apart, and labels that differ
// only after the cut keep their end.
export function chartRowLabels(rows, maxChars = 64) {
  const limits = rows.map((_, i) => (Array.isArray(maxChars) ? maxChars[i] : maxChars));
  const lowest = (members) => Math.min(...members.map(i => limits[i]));
  const full = rows.map(fullStudyLabel);
  const extra = new Array(rows.length).fill("");
  for (const members of groupsOf(full)) {
    const tieMax = Math.max(10, Math.min(22, Math.floor(lowest(members) * 0.38)));
    const breakers = tieBreakers(members.map(i => rows[i]), tieMax);
    members.forEach((i, k) => { extra[i] = breakers[k]; });
  }
  const labels = full.map((text, i) => (extra[i]
    ? `${cutAtWord(text, Math.max(10, limits[i] - extra[i].length - 3))} · ${extra[i]}`
    : cutAtWord(text, limits[i])));

  for (const members of groupsOf(labels)) {
    const tailMax = Math.max(10, Math.min(30, Math.floor(lowest(members) / 2)));
    const texts = members.map(i => full[i]);
    if (new Set(texts).size < texts.length) continue;
    const start = wordStart(texts[0], commonPrefixLength(texts));
    for (const i of members) {
      const tail = cutAtWord(closeOnly(full[i].slice(start)), tailMax);
      const head = cutAtWord(full[i].slice(0, start).trimEnd(), Math.max(8, limits[i] - tail.length - 3)).replace(/…$/, "");
      labels[i] = `${head.replace(/[\s,;:·([–—-]+$/, "")} … ${tail}`;
    }
  }
  // Last resort: number the rows that still read the same.
  for (const members of groupsOf(labels)) {
    members.forEach((i, k) => { labels[i] = `${cutAtWord(labels[i], limits[i] - 4)} (${k + 1})`; });
  }
  return labels;
}

// The names of a study's main estimates on its own page: the label of the chart
// without the authors, and a second line with the fact that the label leaves out.
// That is the outcome when the label names the arms, and the arms when the label
// is the outcome and the study compares more than one pair of arms. When a study
// has labels of both kinds, the outcome comes first in every row.
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const AUTHORS_IN_LABEL = /^(?:.*? et al\.(?: \(\d{4}\))?|[^,]*),\s+/;
export function resultLabels(rows, max = 96) {
  const several = (field) => new Set(rows.map(row => row[field] || "")).size > 1;
  const treatments = several("treatment"), controls = several("control");
  const armsOf = (row) => [
    treatments && row.treatment ? beforeParenthesis(row.treatment) : "",
    controls && row.control ? `${treatments ? "vs" : "Compared with"} ${beforeParenthesis(row.control)}` : "",
  ].filter(Boolean).join(" ");
  const labels = rows.map(row => fullStudyLabel(row).replace(AUTHORS_IN_LABEL, ""));
  const isOutcome = rows.map((row, i) => !labels[i] || !fullStudyLabel(row).includes(",") || labels[i] === row.outcome);
  const outcomeFirst = isOutcome.some(Boolean);
  const names = rows.map((row, i) => {
    const label = labels[i], outcome = row.outcome || "";
    // A label that already starts with the outcome needs no second line.
    const [name, detail] = isOutcome[i] ? [outcome || label, armsOf(row)]
      : label.startsWith(outcome) ? [label, ""]
        : outcomeFirst ? [outcome, label] : [label, outcome];
    return { name: cutAtWord(capital(name), max), detail: cutAtWord(capital(detail), max) };
  });
  // Rows that still read the same differ in their sample.
  for (const members of groupsOf(names.map(({ name, detail }) => `${name}|${detail}`))) {
    const breakers = tieBreakers(members.map(i => rows[i]), 30);
    members.forEach((i, k) => { names[i].detail = [names[i].detail, breakers[k]].filter(Boolean).join(" · "); });
  }
  return names;
}

// ─── Which estimates of a study enter the average at the top of the home page ───

// The first reason that keeps an estimate out of it, for one estimate and for several.
const LEFT_OUT = [
  // A paper that also has experiments, such as Lehmann et al. (2024).
  [(e, paper) => e.design_class === "observational" && paper.design_class !== "observational",
    "does not come from a randomized comparison", "do not come from a randomized comparison"],
  [(e) => e.design_class === "observational", "comes from an observational study", "come from an observational study"],
  [(e, paper) => !isStudentPaper(paper), "has a sample of people who are not students", "have samples of people who are not students"],
  [(e) => e.outcome_with_ai === true, "was measured with AI in use", "were measured with AI in use"],
  [(e, paper) => !isWithoutAI(testGroup(e, paper)?.value), "comes from a test for which the paper does not say if students could use AI",
    "come from tests for which the paper does not say if students could use AI"],
  [(e) => e.comparison_type === "ai_vs_active", "compares AI with other help", "compare AI with other help"],
  [(e) => e.comparison_type === "ai_design", "compares two AI designs", "compare two AI designs"],
  [(e) => e.comparison_type === "ai_bundled", "compares a program of AI and other changes with no AI", "compare a program of AI and other changes with no AI"],
  [(e) => !Number.isFinite(e.effect_size_sd), "has no standardized effect", "have no standardized effect"],
  [(e) => e.effect_unit === "school_mean_sd", "uses standard deviations of school means", "use standard deviations of school means"],
  [(e) => !isPoolableEstimate(e), "has no standard error", "have no standard error"],
];
const listOf = (parts) => (parts.length < 3 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}`);

// One or two sentences for the study page. `rows` are the study's main estimates, and
// formatSD writes an effect.
export function averageSentence(paper, rows, formatSD) {
  const reasons = rows.map(e => LEFT_OUT.find(([applies]) => applies(e, paper)) || null);
  const inside = rows.filter((_, i) => !reasons[i]);
  const outside = LEFT_OUT.map(reason => ({ n: reasons.filter(r => r === reason).length, one: reason[1], many: reason[2] })).filter(({ n }) => n > 0);
  const says = ({ n, one, many }) => (n === 1 ? one : many);
  const counted = listOf(outside.map(group => `${group.n} ${says(group)}`));
  if (rows.length === 1) {
    return outside.length === 0
      ? "This estimate enters the average at the top of the home page."
      : `This estimate does not enter the average at the top of the home page, because it ${outside[0].one}.`;
  }
  if (inside.length === 0) {
    const pair = rows.length === 2;
    return `${pair ? "Neither estimate" : `None of these ${rows.length} estimates`} enters the average at the top of the home page${
      outside.length === 1 ? `, because ${pair ? "both" : "they"} ${outside[0].many}` : `: ${counted}`}.`;
  }
  const parts = [];
  if (inside.length === rows.length) {
    parts.push(`${rows.length === 2 ? "Both" : `All ${rows.length}`} estimates enter the average at the top of the home page. The study counts once.`);
  } else {
    parts.push(`${inside.length} of these ${rows.length} estimates ${inside.length === 1 ? "enters" : "enter"} the average at the top of the home page.`);
    if (outside.length > 1) parts.push(`Of the others, ${counted}.`);
    else parts.push(outside[0].n === 1 ? `The other one ${outside[0].one}.` : `The other ${outside[0].n} ${outside[0].many}.`);
  }
  // The card of the study shows the simple average of the effects in the view. The
  // average on the home page weights them by their precision.
  if (inside.length > 1) {
    const inView = selectEstimates([paper], rows).filter(e => Number.isFinite(e.effect_size_sd));
    const mean = inView.reduce((sum, e) => sum + e.effect_size_sd, 0) / inView.length;
    const averaged = inView.length !== inside.length ? `${inView.length} estimates`
      : inside.length < rows.length ? `the ${inside.length} estimates that enter`
        : rows.length === 2 ? "both estimates" : `these ${rows.length} estimates`;
    parts.push(`With the default filters, the card of the study shows the simple average of ${averaged}, ${formatSD(mean)} SD.`);
  }
  return parts.join(" ");
}

// ─── BibTeX ───

// Characters with a meaning in LaTeX get their escape, so that an entry compiles.
const LATEX_ESCAPES = {
  "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "&": "\\&", "%": "\\%", "$": "\\$",
  "#": "\\#", "_": "\\_", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
};
export const bibtexText = (text) => String(text ?? "").replace(/[\\{}&%$#_~^]/g, char => LATEX_ESCAPES[char]);

// Turn a human author list ("A, B, & C" or "Xu, X., Qiao, L.") into a valid
// BibTeX author field ("A and B and C" / "Xu, X. and Qiao, L.").
export function bibtexAuthors(s) {
  if (!s) return "";
  // A team is one name. Its braces keep BibTeX from splitting it at "and" or a comma.
  if (/\bTeam\b/.test(s)) return `{${bibtexText(s.replace(/\s*\(report prepared by [^)]*\)$/, ""))}}`;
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

// The double braces keep the capitals of the title.
export const bibtexEntry = (paper) => `@article{${paper.paper_key},
  title   = {{${bibtexText(paper.title)}}},
  author  = {${bibtexAuthors(paper.authors_full || paper.authors_short)}},
  year    = {${paper.year || ""}},
  journal = {${bibtexText(paper.venue || "Working paper")}}${paper.doi ? `,\n  doi     = {${paper.doi}}` : ""}
}`;
