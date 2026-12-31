// Smoke tests for the atlas data and shared logic. Run with `npm test`.
// Guards the exact failure modes found in the July 2026 stress test.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  MIN_POOLED_STUDIES, aggregateByStudy, aiCodes, averageSentence, bibtexAuthors, bibtexEntry, bibtexText, chartRowLabels, ciOf, countStudies, cutAtWord,
  filterEstimates, fullStudyLabel, isPlottableEstimate, isPoolableEstimate, isPreregisteredEstimate, isStudentPaper, isWithoutAI, matchesSearch,
  pooledAverage, preregisteredEstimateIds, randomEffectsMean, resultLabels, searchWords, selectEstimates, studySearchText,
} from "../src/shared.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const papers = JSON.parse(readFileSync(join(root, "src", "papers.json"), "utf-8"));
const estimates = JSON.parse(readFileSync(join(root, "src", "estimates.json"), "utf-8"));

let failures = 0;
const check = (ok, msg) => {
  if (!ok) { failures += 1; console.error("FAIL:", msg); }
};

// ── data invariants ─────────────────────────────────────────────────────────
const ids = estimates.map(e => e.estimate_id);
check(new Set(ids).size === ids.length, "duplicate estimate_ids");

const paperKeys = new Set(papers.map(p => p.paper_key));
check(estimates.every(e => paperKeys.has(e.paper_key)), "estimate with unknown paper_key");

const DESIGNS = new Set(["lab_rct", "field_rct", "online_rct", "observational"]);
const TIMINGS = new Set(["immediate", "delayed"]);
const COMPARISONS = new Set(["ai_vs_bau", "ai_vs_active", "ai_design", "ai_bundled"]);
check(estimates.every(e => DESIGNS.has(e.design_class)), "invalid design_class");
check(estimates.every(e => TIMINGS.has(e.outcome_timing)), "invalid outcome_timing");
check(estimates.every(e => COMPARISONS.has(e.comparison_type || "ai_vs_bau")), "invalid comparison_type");

for (const p of papers) {
  const n = estimates.filter(e => e.paper_key === p.paper_key).length;
  check(p.n_estimates === n, `${p.paper_key}: n_estimates ${p.n_estimates} != actual ${n}`);
}

// ── preregistration: one coded record for each study ───────────────────────
const REGISTRATION_STATUSES = new Set(["preregistered", "registered_late", "reported_unverified", "none_stated", "not_reported"]);
const REGISTRATION_RECORD_KEYS = ["registry", "identifier", "url", "registered_on", "part"];
const idsOfPaper = key => estimates.filter(e => e.paper_key === key).map(e => e.estimate_id);
for (const p of papers) {
  const key = p.paper_key;
  const status = p.preregistration_status;
  check(REGISTRATION_STATUSES.has(status), `${key}: missing or invalid preregistration_status`);
  check(p.preregistered === (status === "preregistered"), `${key}: preregistered flag disagrees with its status`);
  const records = p.preregistration_records;
  check(Array.isArray(records), `${key}: preregistration_records must be a list`);
  check((records.length > 0) === ["preregistered", "registered_late"].includes(status),
    `${key}: registration records go with the statuses preregistered and registered_late only`);
  for (const record of records) {
    check(JSON.stringify(Object.keys(record)) === JSON.stringify(REGISTRATION_RECORD_KEYS), `${key}: unexpected fields in a registration record`);
    check(typeof record.registry === "string" && record.registry.length > 0, `${key}: a registration record names its registry`);
    check(record.url === null || /^https:\/\/\S+$/.test(record.url), `${key}: a registration link is not an https link`);
    check(record.registered_on === null || (/^\d{4}-\d{2}-\d{2}$/.test(record.registered_on) &&
      !Number.isNaN(Date.parse(`${record.registered_on}T00:00:00Z`))), `${key}: registered_on is not a date`);
  }
  const note = p.preregistration_note;
  check(note === null || (typeof note === "string" && note.trim().length > 0), `${key}: preregistration_note must be text or null`);
  check(!["registered_late", "reported_unverified"].includes(status) || note !== null, `${key}: the status ${status} needs a note`);
  const leftOut = p.preregistration_not_covered;
  check(Array.isArray(leftOut) && leftOut.every(id => idsOfPaper(key).includes(id)) && (leftOut.length === 0 ||
    (p.preregistered === true && leftOut.length < idsOfPaper(key).length)),
    `${key}: preregistration_not_covered must list some, not all, estimates of a preregistered study`);
  check(leftOut.length === 0 || note !== null, `${key}: a partly registered study needs a note`);
}
const preregisteredIds = preregisteredEstimateIds(papers, estimates);
const paperOf = new Map(papers.map(p => [p.paper_key, p]));
check(estimates.every(e => preregisteredIds.has(e.estimate_id) === isPreregisteredEstimate(e, paperOf.get(e.paper_key))),
  "preregisteredEstimateIds disagrees with isPreregisteredEstimate");
check(estimates.every(e => !("preregistered" in e)), "preregistration is stored on study records, never on estimate rows");
check(preregisteredIds.size > 0 && preregisteredIds.size < estimates.length, "the registration filter needs both groups in the data");

// ── AI in the test and use of the AI: two codes for each estimate ───────────
const TEST_CODES = new Set(["stated", "setting", "not_stated", "available"]);
const USE_CODES = new Set(["guided", "unguided", "neither"]);
for (const p of papers) {
  for (const [field, values] of [["ai_at_test", TEST_CODES], ["ai_use", USE_CODES]]) {
    const groups = p[field] || [];
    const listed = groups.flatMap(group => group.estimates);
    check(listed.length === idsOfPaper(p.paper_key).length && new Set(listed).size === listed.length && idsOfPaper(p.paper_key).every(id => listed.includes(id)),
      `${p.paper_key}: ${field} must hold each estimate of the study once`);
    for (const group of groups) {
      check(values.has(group.value), `${p.paper_key}: invalid value in ${field}: ${group.value}`);
      check(group.control_value == null || (values.has(group.control_value) &&
        group.estimates.every(id => estimates.find(e => e.estimate_id === id).comparison_type === "ai_design")),
        `${p.paper_key}: a value for the second arm belongs to a comparison of two AI designs`);
      check(typeof group.reason === "string" && /[.)]$/.test(group.reason) && group.pages.length > 0, `${p.paper_key}: each group in ${field} needs a reason and its pages`);
    }
  }
}
const codes = aiCodes(papers);
check(codes.size === estimates.length && estimates.every(e => codes.get(e.estimate_id)?.test && codes.get(e.estimate_id)?.use), "aiCodes must give both codes of every estimate");
check(estimates.every(e => (codes.get(e.estimate_id).test === "available") === (e.outcome_with_ai === true)), "the code on AI in the test disagrees with outcome_with_ai");
check(["stated", "setting"].every(isWithoutAI) && !["not_stated", "available", undefined].some(isWithoutAI), "only stated and setting count as a test without AI");
check(estimates.every(e => !("ai_at_test" in e) && !("ai_use" in e)), "the two codes are stored on study records, never on estimate rows");

// CI consistency where fully populated (0.02 tolerance for rounded inputs)
for (const e of estimates) {
  if (e.effect_size_sd != null && e.se != null && e.ci_lower != null && e.ci_upper != null) {
    const wide = Math.abs(e.ci_upper - e.ci_lower - 2 * 1.96 * e.se) > 0.05 + 0.02 * Math.abs(e.se);
    if (wide && !(e.notes || "").match(/CI|interval|paper's exact/i)) {
      check(false, `${e.estimate_id}: CI width inconsistent with SE and no note explains it`);
    }
  }
}

// ── assets used by the site must exist ─────────────────────────────────────
// Historical image_filename values are not rendered by the typographic cards.
for (const p of papers) {
  if (p.pdf_filename) check(existsSync(join(root, "public", "pdfs", p.pdf_filename)), `missing PDF: ${p.pdf_filename}`);
}
check(existsSync(join(root, "public", "images", "og-card.png")), "missing og-card.png");

// ── domain palette must cover every domain in the data ──────────────────────
const jsx = readFileSync(join(root, "ai-skill-atlas-explorer.jsx"), "utf-8");
const paletteBlock = jsx.slice(jsx.indexOf("const DOMAIN = {"), jsx.indexOf("const DOMAIN_ORDER"));
const domains = new Set([
  ...estimates.map(e => e.learning_domain),
  ...papers.map(p => p.learning_domain_primary),
].filter(Boolean));
for (const d of domains) check(paletteBlock.includes(`"${d}"`), `DOMAIN palette missing "${d}"`);

// ── pooling: k=0 / k=1 / k=2 behaviors ──────────────────────────────────────
check(randomEffectsMean([]) === null, "RE mean of empty set should be null");
const one = randomEffectsMean([{ effect_size_sd: -0.067, se: 0.228 }]);
check(one && one.k === 1 && one.tau2 === 0 && Number.isFinite(one.mean) && Number.isFinite(one.se), "RE k=1 must be finite with tau2=0");
const two = randomEffectsMean([{ effect_size_sd: 0.2, se: 0.1 }, { effect_size_sd: 0.4, se: 0.1 }]);
check(two && Number.isFinite(two.mean) && Number.isFinite(two.tau2), "RE k=2 must be finite");
const mixed = randomEffectsMean([{ effect_size_sd: 0.3, se: null }, { effect_size_sd: 0.2, se: 0.1 }]);
check(mixed && mixed.k === 1, "RE must ignore SE-less rows");

// ── pooling: each study enters once (November 2026) ─────────────────────────
// Two estimates of one study combine by inverse-variance weighting before the
// DerSimonian–Laird step, so a study's weight does not grow with its row count.
const close = (a, b) => Math.abs(a - b) < 1e-12;
const sameStudy = randomEffectsMean([
  { paper_key: "a", effect_size_sd: 0.2, se: 0.1 }, { paper_key: "a", effect_size_sd: 0.4, se: 0.2 },
]);
check(sameStudy && sameStudy.k === 1 && sameStudy.nEstimates === 2 && sameStudy.tau2 === 0, "two rows of one study are one pooled unit");
check(sameStudy && close(sameStudy.mean, (0.2 / 0.01 + 0.4 / 0.04) / (1 / 0.01 + 1 / 0.04)) && close(sameStudy.se, Math.sqrt(1 / (1 / 0.01 + 1 / 0.04))),
  "within-study step must be the inverse-variance mean with SE sqrt(1 / sum of weights)");
const threeRows = [
  { paper_key: "a", effect_size_sd: 0.2, se: 0.1 }, { paper_key: "a", effect_size_sd: 0.4, se: 0.2 },
  { paper_key: "b", effect_size_sd: -0.1, se: 0.15 }, { paper_key: "c", effect_size_sd: 0.6, se: 0.25 },
];
const byStudy = aggregateByStudy(threeRows);
check(byStudy.length === 3 && byStudy.find(s => s.paper_key === "a").n === 2, "aggregateByStudy returns one record per study");
const pooledRows = randomEffectsMean(threeRows);
const pooledStudies = randomEffectsMean(byStudy.map(s => ({ paper_key: s.paper_key, effect_size_sd: s.effect, se: s.se })));
check(pooledRows.k === 3 && pooledRows.nEstimates === 4 && close(pooledRows.mean, pooledStudies.mean) && close(pooledRows.se, pooledStudies.se) && close(pooledRows.tau2, pooledStudies.tau2),
  "pooling rows must equal pooling their study-level effects");
const noKeys = randomEffectsMean([{ effect_size_sd: 0.2, se: 0.1 }, { effect_size_sd: 0.4, se: 0.1 }]);
check(noKeys.k === 2, "rows without a paper_key count as separate studies");

const studentPaperKeys = new Set(papers.filter(p => !["Adults general", "Professional"].includes(p.population_category)).map(p => p.paper_key));
const defaultView = filterEstimates(estimates, { paperKeys: studentPaperKeys, codes });
const defaultPool = randomEffectsMean(defaultView);
const defaultPoolable = defaultView.filter(isPoolableEstimate);
check(papers.every(p => isStudentPaper(p) === studentPaperKeys.has(p.paper_key)), "isStudentPaper disagrees with the two non-student populations");
check(JSON.stringify(selectEstimates(papers, estimates).map(e => e.estimate_id)) === JSON.stringify(defaultView.map(e => e.estimate_id)),
  "selectEstimates without choices must return the default view");
check(countStudies(selectEstimates(papers, estimates, { search: "Hausman", designMode: "obs", outcomeMode: "all" })) === 1, "selectEstimates must apply the search with the other choices");
check(defaultView.every(e => ["stated", "setting"].includes(codes.get(e.estimate_id).test)), "the default view must hold only tests taken without AI");

// ── an average needs three studies ──────────────────────────────────────────
check(MIN_POOLED_STUDIES === 3, "the smallest number of studies for an average changed");
check(pooledAverage([]) === null && pooledAverage(threeRows.slice(0, 3)) === null, "fewer than three studies must give no average");
check(pooledAverage(threeRows)?.mean === pooledRows.mean, "three studies must give the random-effects mean");
check(pooledAverage(defaultView)?.mean === defaultPool.mean, "the default average changed");
check(defaultPool.k === new Set(defaultPoolable.map(e => e.paper_key)).size && defaultPool.nEstimates === defaultPoolable.length,
  "default pooled estimate must count each study once");
// Rows that repeat a main row's data are secondary rows, outside the default view.
for (const id of ["fischer_etal_2025__est69", "learnlm_team_2026__est77", "de_simone_etal_2025__est5"]) {
  const repeated = estimates.find(e => e.estimate_id === id);
  check(repeated?.is_subgroup === true && Boolean(repeated.subgroup) && !defaultView.some(e => e.estimate_id === id),
    `${id}: a row that repeats another main row must be a labeled secondary row`);
}
// Barcaui and Vanzo carry back-calculated SEs, so an average can use them. Vanzo's paper does not
// say if students could use AI in the test, so its row is outside the default view.
const notStatedView = selectEstimates(papers, estimates, { outcomeMode: "not_stated" });
check(defaultPoolable.some(e => e.estimate_id === "barcaui_2025__est0"), "Barcaui must be pooled in the default view");
check(!defaultView.some(e => e.paper_key === "vanzo_etal_2024") && notStatedView.filter(isPoolableEstimate).some(e => e.estimate_id === "vanzo_etal_2024__est43"),
  "Vanzo must be pooled only among the tests for which the paper does not say if students could use AI");

// ── regression cases from the September 2026 chart/filter audit ─────────────
const screenshotKeys = new Set(["hausman_etal_2025", "lehmann_etal_2024", "stromberg_etal_2026"]);
// The rows of Hausman and of Lehmann's field study are course grades, for which students could use AI.
const observational = filterEstimates(estimates, { paperKeys: screenshotKeys, designMode: "obs", outcomeMode: "all", codes });
check(observational.length === 10 && observational.filter(isPlottableEstimate).length === 4, "observational slice must distinguish matching and plotted records");
const observationalPlot = filterEstimates(estimates, { paperKeys: screenshotKeys, designMode: "obs", codes }).filter(isPlottableEstimate);
check(observationalPlot.length === 3, "the observational slice of tests without AI has three plotted rows");
check(new Set(observationalPlot.map(e => e.paper_key)).size === 1, "observational plot has one study, not three");
const observationalMean = randomEffectsMean(observationalPlot);
check(observationalMean?.k === 1 && observationalMean?.nEstimates === 3, "three plotted rows of one observational study are one pooled unit");
check(observationalPlot.some(e => e.effect_size_sd < -1), "screenshot regression must exercise an off-axis point");
// The pooled interval can still extend below the axis: one study, one imprecise estimate.
const offAxisPool = randomEffectsMean(filterEstimates(estimates, { paperKeys: new Set(["shen_and_tamkin_2026"]), codes }));
check(offAxisPool?.k === 1 && offAxisPool.lo < -1 && offAxisPool.hi > -1 && offAxisPool.hi < 0, "pooled-interval regression must exercise an interval below the axis");

const math = filterEstimates(estimates, { paperKeys, comparisonType: "ai_design", activeDomains: new Set(["Math"]), codes });
check(!math.some(e => e.paper_key === "chung_etal_2025"), "Math must not include Chung's coding-exam outcomes");
check(math.every(e => e.learning_domain === "Math" && e.is_subgroup !== true), "domain filter must select estimate subjects and exclude subgroups");
const coding = filterEstimates(estimates, { paperKeys, comparisonType: "ai_design", activeDomains: new Set(["Coding"]), codes });
check(coding.some(e => e.paper_key === "chung_etal_2025"), "Coding must include Chung's coding-exam outcomes");
check(!coding.some(e => e.learning_domain === "Math"), "Coding must not include Math outcomes from Coding papers");
// No checked-in record is CI-only since Barcaui's SE was back-calculated
// (November 2026), so the rule is also exercised with a synthetic record.
const ciOnly = [
  { effect_size_sd: -0.68, se: null, ci_lower: -1.12, ci_upper: -0.24 },
  ...estimates.filter(e => Number.isFinite(e.effect_size_sd) && e.se == null && Number.isFinite(e.ci_lower) && Number.isFinite(e.ci_upper)),
];
check(ciOnly.every(e => isPlottableEstimate(e) && !isPoolableEstimate(e)), "CI-only records must be plotted but not pooled");
for (const designMode of ["rct", "lab", "field", "online", "obs"]) {
  for (const comparisonType of COMPARISONS) {
    const slice = filterEstimates(estimates, { paperKeys, designMode, comparisonType, outcomeMode: "all" });
    check(slice.every(e => e.is_subgroup !== true), `${designMode}/${comparisonType}: subgroup leaked into primary plot`);
    const immediate = filterEstimates(estimates, { paperKeys, designMode, comparisonType, outcomeMode: "all", timingMode: "immediate" });
    const delayed = filterEstimates(estimates, { paperKeys, designMode, comparisonType, outcomeMode: "all", timingMode: "delayed" });
    check(immediate.every(e => e.outcome_timing === "immediate"), `${designMode}/${comparisonType}: immediate filter includes a delayed outcome`);
    check(delayed.every(e => e.outcome_timing === "delayed"), `${designMode}/${comparisonType}: delayed filter includes an immediate outcome`);
    check(immediate.length + delayed.length === slice.length, `${designMode}/${comparisonType}: timing partitions do not recover all records`);
    const partitionIds = new Set([...immediate, ...delayed].map(e => e.estimate_id));
    check(partitionIds.size === slice.length && slice.every(e => partitionIds.has(e.estimate_id)), `${designMode}/${comparisonType}: timing partitions changed membership`);
    // The registration filter splits the same records into two groups.
    const withPlan = filterEstimates(estimates, { paperKeys, designMode, comparisonType, outcomeMode: "all", registrationMode: "preregistered", preregisteredIds });
    const withoutPlan = filterEstimates(estimates, { paperKeys, designMode, comparisonType, outcomeMode: "all", registrationMode: "not_preregistered", preregisteredIds });
    check(withPlan.every(e => preregisteredIds.has(e.estimate_id)), `${designMode}/${comparisonType}: preregistered filter includes an unregistered estimate`);
    check(withoutPlan.every(e => !preregisteredIds.has(e.estimate_id)), `${designMode}/${comparisonType}: not-preregistered filter includes a registered estimate`);
    const registrationIds = new Set([...withPlan, ...withoutPlan].map(e => e.estimate_id));
    check(registrationIds.size === slice.length && slice.every(e => registrationIds.has(e.estimate_id)), `${designMode}/${comparisonType}: registration groups do not recover all records`);
    // The filters on the test and on the use of the AI also split the same records.
    const idsOf = choices => filterEstimates(estimates, { paperKeys, designMode, comparisonType, codes, ...choices }).map(e => e.estimate_id);
    const rest = (field, values) => slice.filter(e => values.includes(codes.get(e.estimate_id)[field])).map(e => e.estimate_id);
    check(JSON.stringify(idsOf({ outcomeMode: "without_ai" })) === JSON.stringify(rest("test", ["stated", "setting"])) &&
      JSON.stringify(idsOf({ outcomeMode: "not_stated" })) === JSON.stringify(rest("test", ["not_stated"])),
      `${designMode}/${comparisonType}: the filter on the test disagrees with the codes`);
    check(["guided", "unguided"].every(value => JSON.stringify(idsOf({ outcomeMode: "all", useMode: value })) === JSON.stringify(rest("use", [value]))),
      `${designMode}/${comparisonType}: the filter on the use of the AI disagrees with the codes`);
  }
}
// With "all" the filter needs no id set and changes nothing. Any other choice needs the set.
check(filterEstimates(estimates, { paperKeys, registrationMode: "all", codes }).length === filterEstimates(estimates, { paperKeys, codes }).length,
  "registration 'all' must not change the default view");
const refuses = (choices, reason) => {
  try { filterEstimates(estimates, { paperKeys, ...choices }); } catch (error) { return reason.test(error.message); }
  return false;
};
check(refuses({ registrationMode: "preregistered", codes }, /preregisteredIds/), "the registration filter must refuse to run without the preregistered ids");
// The filters on the test and on the use of the AI need the codes of the estimates.
check(refuses({}, /codes/) && refuses({ outcomeMode: "not_stated" }, /codes/) && refuses({ outcomeMode: "all", useMode: "guided" }, /codes/),
  "the filters on the test and on the use of the AI must refuse to run without the codes");
// A registration can leave out part of a paper: Lehmann's field study (Study 1)
// was not registered, and its two preregistered experiments were.
const lehmann = paperOf.get("lehmann_etal_2024");
check(lehmann.preregistered === true && lehmann.preregistration_not_covered.length === 2 &&
  lehmann.preregistration_not_covered.every(id => estimates.find(e => e.estimate_id === id).design_class === "observational") &&
  estimates.filter(e => e.paper_key === "lehmann_etal_2024" && e.design_class !== "observational").every(e => preregisteredIds.has(e.estimate_id)),
  "Lehmann: the registration covers the two experiments and leaves out the field study");

// ── ciOf fallbacks ──────────────────────────────────────────────────────────
const c1 = ciOf({ effect_size_sd: 0.5, se: 0.1, ci_lower: null, ci_upper: null });
check(Math.abs(c1.lo - 0.304) < 1e-9 && Math.abs(c1.hi - 0.696) < 1e-9, "ciOf derived CI wrong");
const c2 = ciOf({ effect_size_sd: 0.5, se: null, ci_lower: 0.1, ci_upper: 0.9 });
check(c2.lo === 0.1 && c2.hi === 0.9, "ciOf must prefer stored CI");
const c3 = ciOf({ effect_size_sd: 0.5, se: null, ci_lower: null, ci_upper: null });
check(c3.lo === null && c3.hi === null, "ciOf with nothing must be null");

// ── BibTeX authors: valid for every paper ───────────────────────────────────
for (const p of papers) {
  const out = bibtexAuthors(p.authors_full || p.authors_short);
  check(out.length > 0, `${p.paper_key}: empty BibTeX authors`);
  check(!/(^|[^\\])[&%$#_]/.test(out), `${p.paper_key}: a special character without its escape in BibTeX authors: ${out}`);
  // A team is one name in braces, which BibTeX does not split.
  if (/\bTeam\b/.test(p.authors_short)) {
    check(/^\{[^{}]*\}$/.test(out), `${p.paper_key}: a team must be one BibTeX name: ${out}`);
    continue;
  }
  // any comma must belong to a "Surname, F." token, i.e. be followed by initials
  const tokens = out.split(" and ");
  for (const t of tokens) {
    if (t.includes(",")) {
      const after = t.split(",")[1].trim();
      check(/^[A-Z]\.?(\s*-?\s*[A-Z]\.?)*$/.test(after), `${p.paper_key}: suspicious BibTeX token "${t}"`);
    }
  }
}
check(bibtexAuthors("Zara Contractor and Germán Reyes") === "Zara Contractor and Germán Reyes", "and-form roundtrip");
check(bibtexAuthors("Xu, X., Qiao, L., & Zhao, W.") === "Xu, X. and Qiao, L. and Zhao, W.", "surname-initial pairing");
check(bibtexText("R&D #1: 50% of $x_1$") === String.raw`R\&D \#1: 50\% of \$x\_1\$`, "bibtexText must escape the characters that LaTeX reads as commands");
for (const p of papers) {
  const entry = bibtexEntry(p);
  const body = entry.slice(entry.indexOf("\n"));
  check(entry.startsWith(`@article{${p.paper_key},\n`), `${p.paper_key}: the BibTeX entry lacks its key`);
  check(!/(^|[^\\])[&%$#_]/.test(body), `${p.paper_key}: the BibTeX entry has a special character without its escape`);
  check(entry.replace(/\\[{}]/g, "").split("{").length === entry.replace(/\\[{}]/g, "").split("}").length, `${p.paper_key}: the braces of the BibTeX entry do not close`);
  check(body.includes(`title   = {{${bibtexText(p.title)}}}`), `${p.paper_key}: the BibTeX title needs double braces`);
}

// ── search: every study, by the names and citations that the site prints ────
const searchTexts = new Map(papers.map(p => [p.paper_key, studySearchText(p)]));
const found = query => papers.filter(p => matchesSearch(searchTexts.get(p.paper_key), searchWords(query))).map(p => p.paper_key);
for (const p of papers) {
  for (const query of [p.authors_short, `${p.authors_short} ${p.year}`, `${p.authors_short} (${p.year})`, p.title, p.title.toUpperCase(),
    (p.authors_full || p.authors_short).split(/,|&| and /)[0].trim(), p.country].filter(Boolean)) {
    check(found(query).includes(p.paper_key), `${p.paper_key}: the search "${query}" does not find the study`);
  }
}
check(found("Munoz-Morales").includes("barrera_osorio_and_munoz_morales_2026") && found("muñoz morales").includes("barrera_osorio_and_munoz_morales_2026"),
  "the search must read names with and without accents");
check(["", "  ,  ", "b"].every(query => found(query).length === papers.length), "a search must start with its second character");
check(["zzzz", "Bastani zzzz", "???", "学习"].every(query => found(query).length === 0), "every word of a search must match, also a word with signs or with other letters");
// A longer word can stand inside a word of the record. A short word, or a number, must start one.
const records = pattern => papers.filter(p => pattern.test([p.title, p.authors_short, p.authors_full, p.venue, p.ai_tool, p.summary].join(" "))).map(p => p.paper_key);
const from = (...countries) => papers.filter(p => countries.includes(p.country)).map(p => p.paper_key);
const same = (a, b) => a.length > 0 && a.length === b.length && a.every(key => b.includes(key));
check(records(/[a-z]gpt/i).length > 0 && same(found("GPT"), records(/gpt/i)), "GPT must find ChatGPT");
check(same(found("GPT4"), found("GPT-4")), "GPT4 and GPT-4 must find the same studies");
check(same(found("K-12"), records(/\bk-?12/i)), "the parts of K-12 must stay together");
check(found("UK").every(key => [...records(/\buk/i), ...from("UK", "England")].includes(key)), "a word of two letters must start a word of the record");
for (const [query, keys] of [["U.S.", from("USA")], ["United States", from("USA")], ["United Kingdom", from("UK", "England")], ["Türkiye", from("Turkey")]]) {
  check(keys.length > 0 && keys.every(key => found(query).includes(key)), `the search "${query}" misses a study from this country`);
}

// ── names of the results on a study page ────────────────────────────────────
for (const p of papers) {
  const rows = estimates.filter(e => e.paper_key === p.paper_key && !e.is_subgroup);
  const names = resultLabels(rows);
  check(names.length === rows.length && names.every(n => n.name.length > 0 && n.name.length <= 96 && n.detail.length <= 130), `${p.paper_key}: a result name is empty or too long`);
  check(new Set(names.map(n => `${n.name}|${n.detail}`)).size === rows.length, `${p.paper_key}: two results on the study page have the same name`);
}

// ── the sentence on the study page about the average at the top of the home page ───────
const toTwo = n => n.toFixed(2);
for (const p of papers) {
  const rows = estimates.filter(e => e.paper_key === p.paper_key && !e.is_subgroup);
  const inside = defaultPoolable.filter(e => e.paper_key === p.paper_key).length;
  const start = rows.length === 1 ? (inside ? "This estimate enters" : "This estimate does not enter")
    : inside === 0 ? `${rows.length === 2 ? "Neither estimate" : `None of these ${rows.length} estimates`} enters`
      : inside === rows.length ? `${inside === 2 ? "Both" : `All ${inside}`} estimates enter`
        : `${inside} of these ${rows.length} estimates ${inside === 1 ? "enters" : "enter"}`;
  const sentence = averageSentence(p, rows, toTwo);
  check(sentence.startsWith(`${start} the average at the top of the home page`), `${p.paper_key}: wrong sentence about the average: ${sentence}`);
  check(!/undefined|NaN|\.\./.test(sentence) && sentence.endsWith("."), `${p.paper_key}: a broken sentence about the average: ${sentence}`);
}
const student = { paper_key: "a", population_category: "Undergraduate", ai_at_test: [
  { value: "stated", estimates: ["a1"] }, { value: "not_stated", estimates: ["a2"] }, { value: "setting", estimates: ["a3"] }, { value: "available", estimates: ["a4"] },
] };
const plain = { estimate_id: "a1", paper_key: "a", effect_size_sd: 0.2, se: 0.1, comparison_type: "ai_vs_bau", design_class: "field_rct" };
const withAI = { ...plain, estimate_id: "a4", outcome_with_ai: true };
check(averageSentence(student, [plain, withAI, { ...plain, comparison_type: "ai_vs_active" }], toTwo) ===
  "1 of these 3 estimates enters the average at the top of the home page. Of the others, 1 was measured with AI in use and 1 compares AI with other help.",
  "averageSentence must count each reason");
check(averageSentence(student, [plain, { ...plain, effect_size_sd: 0.4 }], toTwo) ===
  "Both estimates enter the average at the top of the home page. The study counts once. With the default filters, the card of the study shows the simple average of both estimates, 0.30 SD.",
  "averageSentence must give the simple average of the card");
check(averageSentence(student, [plain, { ...plain, effect_size_sd: 0.4 }, withAI], toTwo) ===
  "2 of these 3 estimates enter the average at the top of the home page. The other one was measured with AI in use. With the default filters, the card of the study shows the simple average of the 2 estimates that enter, 0.30 SD.",
  "averageSentence must name the estimates in the average of the card");
check(averageSentence(student, [plain, { ...plain, estimate_id: "a2", effect_size_sd: 0.4 }], toTwo) ===
  "1 of these 2 estimates enters the average at the top of the home page. The other one comes from a test for which the paper does not say if students could use AI." &&
  averageSentence(student, [{ ...plain, estimate_id: "a3" }], toTwo) === "This estimate enters the average at the top of the home page.",
  "averageSentence must name a test for which the paper does not say if students could use AI");

// ── chart row labels: within the limit, and no two rows of a view alike ─────
check(cutAtWord("one two three four", 30) === "one two three four", "cutAtWord changed a text that is shorter than the limit");
check(cutAtWord("one two three four", 15) === "one two three…", "cutAtWord must cut at the end of a word and mark the cut");
check(cutAtWord("abcdefghijklmnop", 8) === "abcdefg…", "cutAtWord must cut a long word at the limit");
const longOutcome = "Knowledge retention test (20-item multiple choice, 45 days later)";
check(fullStudyLabel({ study_label: `Smith, ${longOutcome.slice(0, 40).trimEnd()}`, outcome: longOutcome }) === `Smith, ${longOutcome}`,
  "fullStudyLabel must restore the outcome text that the data builder cut");
check(fullStudyLabel({ study_label: "Smith, retention", outcome: longOutcome }) === "Smith, retention", "fullStudyLabel changed a curated label");
const twins = chartRowLabels([
  { study_label: "Smith et al., final exam", treatment: "Tutor (guided)", outcome: "Final exam", n_total: 10 },
  { study_label: "Smith et al., final exam", treatment: "Chat (open)", outcome: "Final exam", n_total: 10 },
], 60);
check(twins[0] === "Smith et al., final exam · Tutor" && twins[1] === "Smith et al., final exam · Chat", `rows with one label must get the text that tells them apart: ${twins.join(" | ")}`);
const nonStudentPopulations = new Set(["Adults general", "Professional"]);
const labelDomains = [null, ...new Set(estimates.map(e => e.learning_domain).filter(Boolean))];
let labelViews = 0;
for (const designMode of ["rct", "lab", "field", "online", "obs"])
  for (const registrationMode of ["all", "preregistered", "not_preregistered"])
    for (const sampleMode of ["students", "nonstudents", "all"])
      for (const comparisonType of COMPARISONS)
        for (const [outcomeMode, useMode] of [["without_ai", "all"], ["all", "all"], ["not_stated", "all"], ["without_ai", "guided"], ["without_ai", "unguided"], ["all", "guided"], ["all", "unguided"]])
          for (const timingMode of ["all", "immediate", "delayed"])
            for (const domain of labelDomains) {
              const keys = new Set(papers.filter(p => sampleMode === "all" || (sampleMode === "students") !== nonStudentPopulations.has(p.population_category)).map(p => p.paper_key));
              const rows = filterEstimates(estimates, { paperKeys: keys, designMode, registrationMode, comparisonType, useMode, outcomeMode, timingMode, activeDomains: new Set(domain ? [domain] : []), preregisteredIds, codes }).filter(isPlottableEstimate);
              if (!rows.length) continue;
              labelViews += 1;
              const tags = rows.map(row => ({ available: " · with AI", not_stated: " · AI not stated" })[codes.get(row.estimate_id).test] || "");
              for (const limit of [30, 46, 64, 100]) {
                const labels = chartRowLabels(rows, limit);
                const where = `chart labels (${designMode}, ${registrationMode}, ${sampleMode}, ${comparisonType}, ${useMode}, ${outcomeMode}, ${timingMode}, ${domain || "all domains"}, limit ${limit})`;
                check(labels.length === rows.length && labels.every(label => label.length > 0 && label.length <= limit), `${where}: a label is empty or longer than the limit`);
                check(new Set(labels).size === labels.length, `${where}: two rows have the same label`);
                // In the chart, a row with a tag has less space for its label, and the other rows keep the full limit.
                if (limit < 46 || !tags.some(Boolean)) continue;
                const tagged = chartRowLabels(rows, tags.map(tag => limit - tag.length)).map((label, i) => label + tags[i]);
                check(tagged.every(label => label.length <= limit), `${where}: a label with its tag is longer than the limit`);
                check(new Set(tagged).size === tagged.length, `${where}: two rows with their tags have the same label`);
              }
            }
check(labelViews > 1000, `chart labels: only ${labelViews} filter views had rows`);

if (failures > 0) {
  console.error(`\n${failures} smoke check(s) FAILED`);
  process.exit(1);
}
console.log(`All smoke checks passed (${papers.length} papers, ${estimates.length} estimates).`);
