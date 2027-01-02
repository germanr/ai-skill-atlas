// Regression checks for the September 2026 primary-source numerical audit.
// Expected values below come from source tables or the documented Stata checks,
// not from the generated website JSON. Run with node scripts/audit-smoke.mjs.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  aiCodes, ciOf, countStudies, filterEstimates, isPlottableEstimate, isPoolableEstimate, pooledAverage, selectEstimates,
} from "../src/shared.mjs";
import { resolveEstimateMetadata, resolveStudyMetadata } from "../src/evidence-metadata.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const json = name => JSON.parse(readFileSync(join(root, name), "utf8"));
const papers = json("src/papers.json");
const estimates = json("src/estimates.json");
const metadata = json("src/evidence_metadata.json");
const pin = json("code/sources/contractor-reyes-2026-10.json");
const additions = json("code/sources/additions-2026-12.json");
const additions31 = json("code/sources/additions-2026-12-31.json");
const byId = new Map(estimates.map(row => [row.estimate_id, row]));
const byPaper = new Map(papers.map(row => [row.paper_key, row]));
// The filters on the test and on the use of the AI need the codes of the papers.
const codes = aiCodes(papers);
const allKeys = new Set(papers.map(item => item.paper_key));
const view = (choices = {}) => filterEstimates(estimates, { paperKeys: allKeys, codes, ...choices });
let checks = 0;
const failures = [];
function check(value, message) { checks++; if (!value) failures.push(message); }
function near(actual, expected, label, tolerance = 1e-9) {
  check(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} differs from ${expected}`);
}
function row(id) {
  const found = byId.get(id);
  assert.ok(found, `Missing audited row ${id}`);
  return found;
}
function hash(path) {
  return createHash("sha256").update(readFileSync(join(root, path))).digest("hex");
}

// Contractor-Reyes: October PDF Tables 4/5/A5 and the matching OLS output.
// Test rows use the control-standardized score. Essay rows divide raw beta and
// robust SE by the recorded control SD, held fixed in this conversion.
const prefix = "contractor_reyes_2026__";
const contractorExpected = [
  ["contractor_and_reyes_2026_session_one_test", .2848525010265543, .1228727654527462, 210, 106, 104, .285, .123],
  ["contractor_and_reyes_2026_session_two_test", .2125202808282085, .1158064412165593, 205, 103, 102, .213, .116],
  ["contractor_and_reyes_2026_session_one_essay", .3350685269130261, .1475347545431152, 207, 104, 103, .453, .200],
  ["contractor_and_reyes_2026_session_two_essay", .2425348547318323, .1392981776310031, 198, 101, 97, .327, .188],
  ["sg1", .2692004073222863, .1221142770203419, 198, 101, 97, .378, .171],
  ["sg2", .3515433326006298, .1468545441708091, 198, 101, 97, .431, .180],
  ["sg3", .1512931907131738, .1341129562879397, 198, 101, 97, .236, .210],
  ["sg4", .1971113864384641, .1306758746114182, 198, 101, 97, .291, .193],
  ["sg5", .2159919112160318, .1396096725160751, 198, 101, 97, .261, .169],
];
check(pin.estimates.length === 9, "Contractor source pin must contain all nine rows");
check(pin.source_version === "October 2026", "Contractor source version must be explicit");
check(pin.source_pdf_sha256 === "a8a5ba3d967405f968ebef8c83353b06bbc8f1f0e32403e54d86ef2d8416a122",
  "Contractor source pin changed its verified PDF hash");
check(pin.source_data_sha256 === "1848c494741eb079417be5a5465e93a939751d142dafe7c83ae15d4a7ca59554",
  "Contractor source pin changed its verified regression-output hash");
check(hash(join("public/pdfs", pin.source_document)) === pin.source_pdf_sha256,
  "Contractor October PDF differs from the verified source");
check(hash("public/pdfs/Contractor & Reyes (2026) - AI Learning RCT.pdf") ===
  "7cde768e9afd5cc3312a17d627dcda2b062e3395aaaeba0f525d68da32d18ce1",
  "The original July Contractor PDF must remain unchanged");
check(hash("public/pdfs/Contractor & Reyes (2026-09) - AI Learning RCT.pdf") ===
  "51470a61115adc438decacf062d340ca1302190e73341c9e7b78a70e99d6908a",
  "The September Contractor PDF must remain unchanged");
const contractorPaper = byPaper.get("contractor_reyes_2026");
check(contractorPaper?.pdf_filename === pin.source_document, "Contractor paper must link the October PDF");
const contractorStudy = resolveStudyMetadata(contractorPaper, metadata);
check(contractorStudy.sample.n === 211 && contractorStudy.sample.randomized_n === 256,
  "Contractor must distinguish 211 Session One attendees from 256 assigned students");
for (const [suffix, effect, se, n, nt, nc, pdfBeta, pdfSE] of contractorExpected) {
  const id = prefix + suffix;
  const actual = row(id);
  const source = pin.estimates.find(item => item.estimate_id === id);
  check(Boolean(source), `${id}: absent from source pin`);
  near(source.raw_effect, pdfBeta, `${id} PDF coefficient`, .0005);
  near(source.raw_se, pdfSE, `${id} PDF SE`, .0005);
  check(source.sd_control > 0, `${id}: missing control SD`);
  near(source.raw_effect / source.sd_control, effect, `${id} source standardization`);
  near(source.raw_se / source.sd_control, se, `${id} source SE standardization`);
  near(actual.effect_size_sd, effect, `${id} website effect`);
  near(actual.se, se, `${id} website SE`);
  near(actual.ci_lower, effect - 1.96 * se, `${id} CI lower`);
  near(actual.ci_upper, effect + 1.96 * se, `${id} CI upper`);
  check(actual.n_total === n && actual.n_treatment === nt && actual.n_control === nc,
    `${id}: outcome-specific sample or arm counts changed`);
  const resolved = resolveEstimateMetadata(actual, contractorPaper, metadata);
  check(resolved.sample.n === n, `${id}: sample annotation overrides the verified count`);
  const annotatedVersion = String(resolved.provenance.source_version || "");
  check(resolved.provenance.source_document === pin.source_document &&
    annotatedVersion.startsWith("October 2026") &&
    annotatedVersion.toLowerCase().includes(pin.source_pdf_sha256) &&
    annotatedVersion.toLowerCase().includes(pin.source_data_sha256) &&
    resolved.provenance.review_status === "reviewed", `${id}: source/version review missing`);
  check(source.source_locator.includes("Table") && source.derivation_notes.includes("Stata"),
    `${id}: source or derivation locator missing`);
}
check(!JSON.stringify([pin.paper_overrides, pin.estimates, contractorPaper, metadata.studies[pin.paper_key]]).includes("September 2026"),
  "The Contractor record still names the September version");
check(row(prefix + "contractor_and_reyes_2026_session_one_essay").outcome_with_ai === true,
  "Session One essay is AI-assisted performance, not an unaided assessment");

// Bassner: observed within-person gain variance from the verified public data.
// These are AI-versus-control contrasts, not the separate Iris-versus-ChatGPT result.
const control = { n: 96, gain: .8541666666666666, gainSD: 1.56258333111123, preSD: 1.861898672502525 };
const normal975 = 1.959963984540054;
for (const [id, n, gain, gainSD, preSD] of [
  ["bassner_etal_2026__est59", 91, .7142857142857143, 1.249761882081847, 1.947039956180816],
  ["bassner_etal_2026__est60", 88, .8295454545454546, 1.391448355723549, 1.817675608737652],
]) {
  const actual = row(id);
  const denominator = Math.sqrt(((n - 1) * preSD ** 2 + (control.n - 1) * control.preSD ** 2) / (n + control.n - 2));
  const expectedEffect = (gain - control.gain) / denominator;
  const expectedSE = Math.sqrt(gainSD ** 2 / n + control.gainSD ** 2 / control.n) / denominator;
  near(actual.effect_size_sd, expectedEffect, `${id} observed-gain effect`);
  near(actual.se, expectedSE, `${id} observed-gain SE`);
  near(actual.ci_lower, expectedEffect - normal975 * expectedSE, `${id} lower CI`);
  near(actual.ci_upper, expectedEffect + normal975 * expectedSE, `${id} upper CI`);
  check(actual.n_total === n + control.n, `${id}: contrast N must exclude the other AI arm`);
}
for (const [suffix, n] of [["est61", 187], ["est62", 184], ["est63", 184], ["est84", 187]]) {
  check(row(`bassner_etal_2026__${suffix}`).n_total === n, `Bassner ${suffix}: wrong contrast N`);
}

// December 31, 2026: rows of older studies that got a standardized effect or an SE. The
// expected values are recomputed here from the numbers that the papers print.
const binarySd = share => Math.sqrt(share * (1 - share));
// Franco Table 2 prints adjusted effects in exam points and no SD. The SD is the pooled SD of
// the two arms, from the confidence bars of the arm means in Figure 3.
for (const [suffix, effect, se, sd] of [["est85", .078, .192, 1.879], ["est86", -.234, .189, 1.892]]) {
  const actual = row(`franco_etal_2026__${suffix}`);
  near(actual.effect_size_sd, effect / sd, `${actual.estimate_id} effect over the pooled SD`, 1e-4);
  near(actual.se, se / sd, `${actual.estimate_id} SE over the pooled SD`, 1e-4);
  const recorded = JSON.stringify(actual);
  check(recorded.includes(String(effect)) && recorded.includes(String(se)),
    `${actual.estimate_id}: verified raw effect/SE must remain accessible`);
}
// Kumar et al. (2025), Figure 3: the shares of right answers and their SEs, in percent, to one decimal.
for (const [suffix, treated, treatedSe, control, controlSe] of [
  ["est27", 69.0, 2.7, 52.8, 2.9], ["est28", 65.8, 2.6, 52.8, 2.9], ["est242", 57.4, 2.9, 51.0, 2.8], ["est243", 53.7, 3.0, 51.0, 2.8],
]) {
  const actual = row(`kumar_etal_2023__${suffix}`);
  const sd = 100 * binarySd(control / 100);
  near(actual.effect_size_sd, (treated - control) / sd, `${actual.estimate_id} difference of the shares`, 2.5e-3);
  near(actual.se, Math.sqrt(treatedSe ** 2 + controlSe ** 2) / sd, `${actual.estimate_id} SE of the difference`, 2.5e-3);
  check(actual.comparison_type === "ai_vs_active" && actual.is_subgroup !== true && actual.n_total === 400,
    `${actual.estimate_id}: main row against practice without AI, with 400 participants`);
}
// LearnLM and Eedi (2025): effects and 95 percent intervals in percentage points, and the share
// of right answers in the comparison group. The second attempt at the same question is secondary.
for (const [suffix, effect, low, high, share, comparison, secondary] of [
  ["est29", 10.1, 4.6, 15.4, .562, "ai_vs_bau", false], ["est30", 27.7, 24.6, 30.4, .654, "ai_vs_bau", true],
  ["est31", 5.5, -1.4, 12.4, .607, "ai_vs_active", false],
]) {
  const actual = row(`learnlm_team_2025__${suffix}`);
  const sd = 100 * binarySd(share);
  near(actual.effect_size_sd, effect / sd, `${actual.estimate_id} effect`, 1e-4);
  near(actual.se, (high - low) / 3.92 / sd, `${actual.estimate_id} SE from the printed interval`, 1e-4);
  near(actual.ci_lower, low / sd, `${actual.estimate_id} lower limit`, 1e-4);
  near(actual.ci_upper, high / sd, `${actual.estimate_id} upper limit`, 1e-4);
  check(actual.comparison_type === comparison && (actual.is_subgroup === true) === secondary,
    `${actual.estimate_id}: comparison or secondary status changed`);
}
// Kestin: the SE comes from the RMSE of the standardized regression (0.86, supplement, Table S1).
const kestin = row("kestin_etal_2025__est21");
near(kestin.effect_size_sd, .63, "Kestin effect of the linear regression");
near(kestin.se, .86 * Math.sqrt(1 / 142 + 1 / 174), "Kestin SE from the RMSE and the two numbers of test scores", 1e-4);
check(row("kestin_etal_2025__est22").is_subgroup === true && row("kestin_etal_2025__est22").se === null,
  "Kestin: the midpoint of the quantile regressions repeats the comparison, so it is a secondary row without an SE");
// Wang et al. (2025), arXiv v3, Table 1, p. 10: the share of sessions with a passed exit ticket.
// The 4,136 sessions and the two groups come from page 6, and the students from page 5.
const wang = row("wang_etal_2025__est47");
const wangStudy = byPaper.get("wang_etal_2025");
for (const [field, value] of [["effect_size_sd", .040], ["se", .015], ["ci_lower", .040 - 1.96 * .015], ["ci_upper", .040 + 1.96 * .015]])
  near(wang[field], value / binarySd(.617), `Wang ${field} from Table 1`, 1e-4);
check(wang.n_total === 4136 && wang.n_treatment === 2014 && wang.n_control === 2122, "Wang: the numbers of sessions changed");
check(wangStudy.n_total === 1013 && /grades 3-6/.test(wangStudy.setting_detail) && wangStudy.pdf_filename.endsWith("arXiv v3.pdf") &&
  /783 of them/.test(wangStudy.summary_setup) && !/1,787|550,000|grades 3-8/.test(JSON.stringify(wangStudy)),
  "Wang: the study record must use version 3 of the paper");
// Nie, Table 2: the effect of access on all students, with a 90 percent interval, over the SD of
// the control students who took the exam. The effect on the adopters is secondary.
const nieAccess = row("nie_etal_2025__est244");
near(nieAccess.effect_size_sd, .67 / 20, "Nie effect of access on the exam score", 1e-4);
near(nieAccess.se, (1.72 + .37) / 3.29 / 20, "Nie SE from the printed 90 percent interval", 1e-4);
check(nieAccess.is_subgroup !== true && row("nie_etal_2025__est42").is_subgroup === true,
  "Nie: the effect of access is the main row, and the effect on adopters is secondary");
// Ba, Table 1: interns who exceeded expectations, 39 with ChatGPT and 38 without it.
for (const [suffix, treated, control, secondary] of [
  ["est245", 28, 15, false], ["est246", 26, 14, true], ["est247", 29, 18, true], ["est248", 27, 16, true],
  ["est249", 23, 16, true], ["est250", 13, 14, true], ["est251", 13, 14, true],
]) {
  const actual = row(`ba_etal_2024__${suffix}`);
  const sd = binarySd(control / 38);
  near(actual.effect_size_sd, (treated / 39 - control / 38) / sd, `${actual.estimate_id} difference of the shares`, 1e-4);
  near(actual.se, Math.sqrt(binarySd(treated / 39) ** 2 / 39 + sd ** 2 / 38) / sd, `${actual.estimate_id} SE of the difference`, 1e-4);
  check(actual.n_treatment === 39 && actual.n_control === 38 && (actual.is_subgroup === true) === secondary,
    `${actual.estimate_id}: group sizes or secondary status changed`);
}
// These papers name no country for their participants.
check(["kumar_etal_2023", "lira_etal_2025", "shen_and_tamkin_2026", "northcutt_etal_2026"].every(key => byPaper.get(key).country === "Not stated"),
  "Kumar et al. (2025), Lira, Shen and Tamkin, and Northcutt: the papers name no country");
check(/604/.test(byPaper.get("franco_etal_2026").summary), "Franco summary must report 604 randomized, not 572");
check(!/entirely through/i.test(byPaper.get("hou_etal_2026").summary), "Hou gain was not entirely on reasoning items");

// Corrections to outcome labels, uncertainty, sign orientation and eligibility.
const chung = estimates.filter(item => item.paper_key === "chung_etal_2025");
check(chung.length > 0 && chung.every(item => item.learning_domain === "Coding"), "Chung outcomes must be Coding, not Math");
const math = view({ comparisonType: "ai_design", activeDomains: new Set(["Math"]) });
check(!math.some(item => item.paper_key === "chung_etal_2025"), "Chung coding outcomes leaked into Math");
check(estimates.filter(item => item.paper_key === "learnlm_team_2025").every(item => item.learning_domain === "Math"),
  "LearnLM UK math outcomes must not be classified as Science");
const henkel = row("henkel_etal_2024__est15");
near(henkel.effect_size_sd, .36, "Henkel reported effect");
check(henkel.se === null && henkel.ci_lower === null && henkel.ci_upper === null && !isPoolableEstimate(henkel),
  "Henkel's school-randomized effect must not use individual-level precision for pooling");
near(row("lira_etal_2025__est38").se, .049, "Lira Table S20 SE");
check(row("lira_etal_2025__est38").n_total === null, "Lira full three-arm allocation is not a verified analyzed contrast N");
for (const suffix of ["est33", "est36"]) {
  const method = row(`lehmann_etal_2024__${suffix}`).estimation_method || "";
  check(!/ANCOVA/i.test(method) && /unadjusted|mean|Cohen/i.test(method), `Lehmann ${suffix}: post-test mean effect mislabeled as ANCOVA`);
}
for (const suffix of ["sg2", "sg4"]) {
  const actual = row(`lehmann_etal_2024__${suffix}`);
  check(actual.se === null && actual.ci_lower === null && actual.ci_upper === null,
    `${actual.estimate_id}: missing coefficient covariance cannot be replaced by interaction SE`);
}
for (const [suffix, effect, low, high] of [["sg4", -.25, -.48, -.02], ["sg5", -.42, -.72, -.11]]) {
  const actual = row(`liu_etal_2026__${suffix}`);
  near(actual.effect_size_sd, effect, `${actual.estimate_id} harm-oriented sign`);
  near(actual.ci_lower, low, `${actual.estimate_id} reversed lower CI`);
  near(actual.ci_upper, high, `${actual.estimate_id} reversed upper CI`);
}
near(row("liu_etal_2026__sg1").ci_lower, -.54, "Liu reported direct-user lower CI");
near(row("liu_etal_2026__sg1").ci_upper, -.17, "Liu reported direct-user upper CI");
check(!byPaper.has("kalam_etal_2025") && !estimates.some(item => item.paper_key === "kalam_etal_2025"),
  "Kalam study N=33 falls below the stated study-level minimum of 50");
// Dataset counts: 34 papers / 137 rows / 110 standardized after the September 23
// audit, plus five papers (27 rows, 26 standardized) added on October 3, 2026,
// plus three papers (6 rows, 4 standardized) added on October 5, 2026,
// plus Asirvatham (14 standardized point estimates) added on October 24, 2026.
// Campos adds 27 school-level estimates.
// Wen et al. adds 1 standardized row (extracted on November 24, 2026).
// The December 23, 2026 additions add 21 papers (84 rows, 75 standardized):
// 17 papers with release 2026-12-23.3 and four with release 2026-12-23.5.
// The December 31, 2026 additions add 4 papers with 28 rows and 10 rows of three older
// papers (32 of the 38 standardized). Seven older rows got a standardized effect that day.
check(papers.length === 70 && estimates.length === 334, "Dataset counts changed: expected 70 papers and 334 estimate rows");
check(estimates.filter(item => Number.isFinite(item.effect_size_sd)).length === 296,
  "Available standardized effects must be counted separately from estimate records");
// Five December 2026 studies have no hosted copy. Their records name the source
// that was read, and the checks below pin its link and its reviewed bytes.
const externalSources = new Map([...additions.papers, ...additions31.papers].filter(item => !item.source.hosted)
  .map(item => [item.paper_key, item.source]));
check(externalSources.size === 5, "Five December 2026 studies are linked and not hosted");
// Veng and Rutherford: the two readers worked from the publisher's HTML page, and
// release 2026-12-23.4 added the PDF. The records must keep both facts.
const vengSource = additions.papers.find(item => item.paper_key === "veng_and_rutherford_2026").source;
check(vengSource.hosted && vengSource.pdf_sha256 === "5139098505fadd19918639dce2595ef9d6f4c4217ad29f4d37a8157b7fbce30e" &&
  Object.entries(metadata.estimates).filter(([id]) => id.startsWith("veng_and_rutherford_2026__"))
    .every(([, annotation]) => /read as HTML on 2026-12-23/.test(annotation.provenance.source_version) &&
      /the publisher's HTML full text/.test(annotation.provenance.derivation_notes)),
  "Veng and Rutherford: the hosted PDF or the note on the HTML reading changed");
for (const [id, annotation] of Object.entries(metadata.estimates)) {
  if (annotation.provenance?.review_status !== "reviewed") continue;
  const document = annotation.provenance.source_document;
  const external = externalSources.get(id.split("__")[0]);
  if (external) {
    check(document === external.document && annotation.provenance.source_url === external.url &&
      typeof external.pdf_sha256 === "string" && annotation.provenance.source_version.includes(external.pdf_sha256),
      `${id}: source without a hosted copy changed`);
    continue;
  }
  // The NBER PDF stays on the publisher's site. Pin its reviewed bytes and URL.
  if (id.startsWith("campos_etal_2026__")) {
    check(document === "NBER Working Paper 36146" &&
      annotation.provenance.source_url === "https://www.nber.org/papers/w36146" &&
      annotation.provenance.source_version.includes("19e903ffb04aa5090f5dc9525bd2206eac3fe425fffe1ac9c08af62bae6b0f59"),
      `${id}: NBER source changed`);
    continue;
  }
  check(annotation.provenance.source_version.includes(hash(join("public/pdfs", document))),
    `${id}: reviewed source version no longer identifies its linked PDF`);
}

const campos = byPaper.get("campos_etal_2026");
const schoolRows = estimates.filter(e => e.paper_key === campos.paper_key);
check(campos.pdf_url === "https://www.nber.org/system/files/working_papers/w36146/w36146.pdf" &&
  campos.n_total === 28313 && schoolRows.length === 27, "Campos source or coverage changed");
check(schoolRows.every(e => e.design_class === "observational" && isPlottableEstimate(e) &&
  !isPoolableEstimate(e) && e.effect_unit === "school_mean_sd" &&
  resolveEstimateMetadata(e, campos, metadata).sample.unit === "schools" &&
  e.n_total === e.n_treatment + e.n_control), "Check school units and observational isolation");
const primarySchools = schoolRows.filter(e => !e.is_subgroup);
assert.deepEqual(primarySchools.map(e => [e.effect_size_sd, e.se]), [[.013, .006], [.013, .013], [.066, .020]]);
near(row("campos_etal_2026__combined_c_k2").effect_size_sd, .136, "Middle grades, A.8");
near(row("campos_etal_2026__math_a_k2").effect_size_sd, .082, "All grades, A.9");
near(row("campos_etal_2026__ela_a_k2").effect_size_sd, .052, "All grades, A.10");
// Ma et al. (2026) tested adaptive practice software without generative AI. The site showed
// it as related research from release 2026-12-14.1 to 2026-12-23.7. Release 2026-12-24.1
// removed it, and its record is in src/archive/2026.12.24-related-research.
check(!byPaper.has("ma_etal_2026") && !estimates.some(e => e.paper_key === "ma_etal_2026") &&
  !existsSync(join(root, "src/related-studies.json")) &&
  !readFileSync(join(root, "ai-skill-atlas-explorer.jsx"), "utf8").includes("related-studies"),
  "Ma et al. (adaptive practice without generative AI) must stay outside the atlas");
// The source link of Contractor and Reyes (2026) answered 404 up to release 2026-12-23.7. The link
// is now the paper's file on the author's site, which the About page and the footer also link.
const ownSourceUrl = "https://germanr.com/papers/cr_ai_learning.pdf";
const ownAnnotations = [metadata.studies[pin.paper_key], ...Object.entries(metadata.estimates).filter(([id]) => id.startsWith(prefix)).map(([, annotation]) => annotation)];
check(byPaper.get(pin.paper_key).pdf_url === ownSourceUrl && pin.source_url === ownSourceUrl &&
  ownAnnotations.length === 10 && ownAnnotations.every(annotation => annotation?.provenance?.source_url === ownSourceUrl) &&
  !JSON.stringify([papers, metadata]).includes("germanr.com/ai-learning"),
  "Contractor and Reyes: the source link must be the paper's file on germanr.com");

// Known source distinctions must survive the rebuild unchanged.
near(row("gan_etal_2024__est70").effect_size_sd, .398, "Gan internally consistent abstract effect");
near(row("gan_etal_2024__est71").effect_size_sd, .446, "Gan surgery effect");
for (const [suffix, effect, se, low, high] of [["est76", .258, .115, .027, .488], ["est77", .380, .169, .040, .719]]) {
  const actual = row(`learnlm_team_2026__${suffix}`);
  near(actual.effect_size_sd, effect, `Sierra Leone ${suffix} effect`);
  near(actual.se, se, `Sierra Leone ${suffix} SE`);
  check(actual.n_total === 1423, `Sierra Leone ${suffix} must retain the balanced panel`);
  const ci = ciOf(actual);
  near(ci.lo, low, `Sierra Leone ${suffix} source CI lower`);
  near(ci.hi, high, `Sierra Leone ${suffix} source CI upper`);
}
for (const [suffix, effect, se, n] of [["est80", -1.366, .0279, 26811], ["est81", -.324, .0236, 4034], ["est82", -.360, .0422, 4260], ["est83", 1.9, .0199, 18345]]) {
  const actual = row(`stromberg_etal_2026__${suffix}`);
  near(actual.effect_size_sd, effect, `Stromberg ${suffix} effect`);
  near(actual.se, se, `Stromberg ${suffix} SE`);
  check(actual.n_total === n, `Stromberg ${suffix} outcome-specific N changed`);
}

// October 2026 additions: values recomputed from the cited tables (see
// docs/ra-verification-queue.md for the derivations awaiting human review).
near(row("maier_etal_2026__est87").effect_size_sd, -.0257 / Math.sqrt((136 * .34 ** 2 + 145 * .32 ** 2) / 281), "Maier AI-only vs control (Table 8 difference / Table 2 pooled SD)", 1e-4);
near(row("maier_etal_2026__est87").se, (.0514 + .1028) / (2 * 1.96) / Math.sqrt((136 * .34 ** 2 + 145 * .32 ** 2) / 281), "Maier AI-only SE from the Table 8 CI", 1e-4);
near(row("maier_etal_2026__est91").effect_size_sd, .1624, "Maier metacognitive-feedback main effect", 1e-4);
near(row("maier_etal_2026__est92").effect_size_sd, -.1086, "Maier reward main effect", 1e-4);
check(["est91", "est92"].every(suffix => row(`maier_etal_2026__${suffix}`).comparison_type === "ai_design"), "Maier factorial main effects are design contrasts, not AI-versus-no-AI");
near(row("ates_2026__est93").effect_size_sd, -.12, "Ates direct AI vs peer, delayed transfer (paper's d)", 1e-9);
near(row("ates_2026__est93").se, .25 * (.12 / .36), "Ates direct AI vs peer SE scaled by d/b", 1e-4);
near(row("ates_2026__est97").effect_size_sd, .48, "Ates hybrid vs direct AI, delayed transfer", 1e-9);
check(["est96", "est97"].every(suffix => row(`ates_2026__${suffix}`).comparison_type === "ai_design"), "Ates reflective/hybrid vs direct AI are design contrasts");
check(["est101", "est102", "est103"].every(suffix => row(`ates_2026__${suffix}`).outcome_with_ai === true), "Ates draft-to-revision gains were produced with the feedback in hand");
near(row("oreopoulos_etal_2026__est104").effect_size_sd, .032 / Math.sqrt(.37 * .63), "NUMI practiced Exercise 1 item standardized by the CAL-only Bernoulli SD", 1e-4);
near(row("oreopoulos_etal_2026__est104").se, .017 / Math.sqrt(.37 * .63), "NUMI practiced Exercise 1 SE", 1e-4);
check(row("oreopoulos_etal_2026__est106").effect_size_sd === null && /-0\.041/.test(row("oreopoulos_etal_2026__est106").notes || ""),
  "NUMI non-mastery two-item total stays raw (-0.041) with no SD conversion");
check(row("oreopoulos_and_low_2026__est107").comparison_type === "ai_bundled" && row("oreopoulos_and_low_2026__est107").n_total === 6902,
  "Khanmigo bundled program row must be ai_bundled with 6,902 student-terms");
near(row("oreopoulos_and_low_2026__est107").effect_size_sd, .05, "Khanmigo pooled ITT in control SD", 1e-9);
check(!view().some(item => item.paper_key === "oreopoulos_and_low_2026"),
  "Bundled Khanmigo rows must not enter the AI-versus-business-as-usual pool");
check(view({ comparisonType: "ai_bundled", outcomeMode: "all" }).map(item => item.estimate_id).join() ===
  ["oreopoulos_and_low_2026__est107", "barrera_osorio_and_munoz_morales_2026__est114", "ali_etal_2025__est168",
    "gu_etal_2026__est173", "gu_etal_2026__est174", "yang_etal_2026__est188", "yang_etal_2026__est189",
    "yang_etal_2026__est190", "veng_and_rutherford_2026__est195", "veng_and_rutherford_2026__est196",
    "veng_and_rutherford_2026__est197", "veng_and_rutherford_2026__est198", "zhao_etal_2026__est211"].join(),
  "The bundled view holds exactly the Khanmigo and Bogota main rows and the eleven December 2026 rows");
check(view({ comparisonType: "ai_bundled", outcomeMode: "not_stated" }).map(item => item.paper_key).join() === "gu_etal_2026,yang_etal_2026",
  "Gu's theory exam and Yang's skills exam are the bundled rows whose papers do not say if students could use AI");
for (const [suffix, effect, se, n] of [["est108", .171, .087, 520], ["est109", .071, .080, 654]]) {
  const actual = row(`cruces_etal_2026__${suffix}`);
  near(actual.effect_size_sd, effect, `Cruces ${suffix} follow-up effect`, 1e-9);
  near(actual.se, se, `Cruces ${suffix} SE`, 1e-9);
  check(actual.n_total === n && actual.is_subgroup !== true, `Cruces ${suffix}: stratum row count or main-row status changed`);
}

// October 5, 2026 additions: values recomputed from the printed statistics
// (see docs/ra-verification-queue.md for the checks awaiting human review).
const pooledSd = (n1, s1, n2, s2) => Math.sqrt(((n1 - 1) * s1 ** 2 + (n2 - 1) * s2 ** 2) / (n1 + n2 - 2));
const dSe = (d, n1, n2) => Math.sqrt((n1 + n2) / (n1 * n2) + d ** 2 / (2 * (n1 + n2)));
const heldrethNow = (9.2 - 8.2) / pooledSd(30, 2.2, 30, 2.0);
const heldrethLater = (4.7 - 4.0) / pooledSd(29, 1.2, 29, 1.4);
near(row("heldreth_etal_2026__est110").effect_size_sd, heldrethNow, "Heldreth immediate recall d from the printed means and SDs", 1e-4);
near(row("heldreth_etal_2026__est110").se, dSe(heldrethNow, 30, 30), "Heldreth immediate recall SE", 1e-4);
near(row("heldreth_etal_2026__est111").effect_size_sd, heldrethLater, "Heldreth follow-up recall d from the printed means and SDs", 1e-4);
near(row("heldreth_etal_2026__est111").se, dSe(heldrethLater, 29, 29), "Heldreth follow-up recall SE", 1e-4);
check(row("heldreth_etal_2026__est110").n_total === 60 && row("heldreth_etal_2026__est111").n_total === 58 &&
  row("heldreth_etal_2026__est111").outcome_timing === "delayed", "Heldreth analyzed counts or follow-up timing changed");
check(view({ outcomeMode: "all" }).filter(item => item.paper_key === "heldreth_etal_2026").length === 2 &&
  view().filter(item => item.paper_key === "heldreth_etal_2026").map(item => item.estimate_id).join() === "heldreth_etal_2026__est110",
  "Both Heldreth rows compare AI with business as usual, and only the test in the lab counts as taken without AI");
for (const [suffix, n, withAi, oddsRatio] of [["est112", 6698, false, /0\.75/], ["est113", 3223, true, /85 percent/]]) {
  const actual = row(`rismanchian_etal_2026__${suffix}`);
  check(actual.effect_size_sd === null && actual.se === null && actual.ci_lower === null && actual.ci_upper === null,
    `Rismanchian ${suffix}: odds ratios stay raw with no SD conversion`);
  check(actual.n_total === n && actual.outcome_with_ai === withAi && actual.design_class === "observational" && oddsRatio.test(actual.notes || ""),
    `Rismanchian ${suffix}: response count, AI-at-test flag, design class, or reported odds changed`);
}
const bogota = row("barrera_osorio_and_munoz_morales_2026__est114");
near(bogota.effect_size_sd, .207, "Bogota midline ITT (Table 5, Panel B, column 2)", 1e-9);
near(bogota.se, .098, "Bogota midline SE", 1e-9);
check(bogota.comparison_type === "ai_bundled" && bogota.n_total === 2264 && bogota.is_subgroup !== true,
  "Bogota main row must be ai_bundled with 2,264 students");
const bogotaIntact = row("barrera_osorio_and_munoz_morales_2026__sg1");
near(bogotaIntact.effect_size_sd, .133, "Bogota intact-randomization sample (Table 5, Panel B, column 5)", 1e-9);
near(bogotaIntact.se, .119, "Bogota intact-randomization SE", 1e-9);
check(bogotaIntact.is_subgroup === true && bogotaIntact.comparison_type === "ai_bundled" && bogotaIntact.n_total === 1604,
  "Bogota intact-randomization row stays secondary and bundled");
check(!view().some(item => ["barrera_osorio_and_munoz_morales_2026", "rismanchian_etal_2026"].includes(item.paper_key)),
  "Bundled Bogota rows and observational Rismanchian rows must not enter the default pool");

// November 24, 2026 addition: Wen et al., JMIR 28:e90938, Results p. 7.
const wen = row("wen_etal_2026__est129");
const wenD = (77.25 - 67.39) / pooledSd(62, 11.86, 61, 16);
near(wen.effect_size_sd, wenD, "Wen operation test d from the printed means and SDs", 1e-4);
near(wen.se, dSe(wenD, 62, 61), "Wen operation test SE", 1e-4);
check(wen.n_total === 123 && wen.n_treatment === 62 && wen.n_control === 61 && wen.outcome_with_ai === false &&
  wen.outcome_timing === "immediate", "Wen analyzed counts, AI-at-test flag, or timing changed");
check(wen.comparison_type === "ai_vs_active" && !view().some(item => item.paper_key === "wen_etal_2026") &&
  view({ comparisonType: "ai_vs_active" }).some(item => item.estimate_id === wen.estimate_id),
  "Wen compares ChatGPT with on-site instructors: AI vs active control, outside the default pool");

// December 23, 2026 additions: 21 studies registered from
// code/sources/additions-2026-12.json (17 with release 2026-12-23.3 and four
// with release 2026-12-23.5). A row marked "means" is recomputed here
// from the printed arm means, SDs and group sizes. A row marked "pinned" holds
// an adjusted, model-based or printed effect and is held to the reviewed source
// record. See docs/ra-verification-queue.md for the checks awaiting human review.
const decemberKeys = new Set(additions.papers.map(item => item.paper_key));
const decemberRows = estimates.filter(item => decemberKeys.has(item.paper_key));
check(additions.papers.length === 21 && decemberRows.length === 84 &&
  decemberRows.filter(item => Number.isFinite(item.effect_size_sd)).length === 75 &&
  decemberRows.filter(item => item.is_subgroup === true).length === 8,
  "December 2026 additions: study, row, standardized-effect or secondary-row counts changed");
let recomputed = 0;
for (const source of additions.papers) {
  const paper = byPaper.get(source.paper_key);
  check(paper && paper.design_class === source.design_class && paper.pdf_url === source.source.url &&
    paper.pdf_filename === source.paper_metadata.pdf_filename && paper.n_total === source.corrections.n_total &&
    paper.n_estimates === source.estimates.length, `${source.paper_key}: study record differs from the reviewed source`);
  for (const expected of source.estimates) {
    const actual = row(expected.estimate_id);
    for (const field of ["effect_size_sd", "se", "ci_lower", "ci_upper", "n_total", "n_treatment", "n_control"]) {
      check(actual[field] === expected[field], `${expected.estimate_id}: ${field} differs from the reviewed source`);
    }
    check(actual.paper_key === source.paper_key && actual.comparison_type === expected.comparison_type &&
      actual.outcome_timing === expected.outcome_timing && actual.outcome_with_ai === false &&
      (actual.is_subgroup === true) === expected.is_subgroup &&
      (!expected.is_subgroup || actual.subgroup === expected.subgroup),
      `${expected.estimate_id}: comparison, timing, AI-at-test flag or secondary-row status changed`);
    if (expected.derivation === "means") {
      const p = expected.printed;
      const d = (p.mean_t - p.mean_c) / pooledSd(p.n_t, p.sd_t, p.n_c, p.sd_c);
      near(actual.effect_size_sd, d, `${expected.estimate_id} d from the printed means and SDs`, 1e-4);
      if (expected.se_from_printed) {
        const se = dSe(d, p.n_t, p.n_c);
        near(actual.se, se, `${expected.estimate_id} SE from the printed group sizes`, 1e-4);
        near(actual.ci_lower, d - 1.96 * se, `${expected.estimate_id} lower CI`, 2e-4);
        near(actual.ci_upper, d + 1.96 * se, `${expected.estimate_id} upper CI`, 2e-4);
      } else {
        check(actual.se === null && actual.ci_lower === null && actual.ci_upper === null,
          `${expected.estimate_id}: groups were assigned and the paper prints no group-level SE, so the row has none`);
      }
      recomputed++;
    } else if (expected.derivation === "raw_only") {
      check(actual.effect_size_sd === null && actual.se === null && actual.ci_lower === null && actual.ci_upper === null,
        `${expected.estimate_id}: the paper prints no SD, so the row stays raw`);
    } else {
      check(expected.derivation === "pinned" && Number.isFinite(actual.effect_size_sd),
        `${expected.estimate_id}: unknown derivation`);
    }
  }
}
check(recomputed === 53, "December 2026 additions: 53 rows are recomputed from printed means and SDs");
const decemberDefault = view().filter(item => decemberKeys.has(item.paper_key));
check(decemberDefault.every(item => item.comparison_type === "ai_vs_bau" && item.is_subgroup !== true),
  "December 2026 additions: only main AI-versus-business-as-usual rows enter the default view");
check(decemberRows.filter(item => item.comparison_type === "ai_bundled").length === 11 &&
  ["ali_etal_2025", "gu_etal_2026", "yang_etal_2026", "veng_and_rutherford_2026", "zhao_etal_2026"].every(key =>
    decemberRows.filter(item => item.paper_key === key).every(item => item.comparison_type === "ai_bundled")),
  "Ali, Gu, Yang (2026), Veng and Zhao test AI together with another change: all their rows are ai_bundled");
check(decemberRows.filter(item => item.paper_key === "hahn_etal_2026").every(item => !isPoolableEstimate(item)) &&
  decemberRows.filter(item => item.paper_key === "wang_etal_2026" && item.outcome_timing === "delayed")
    .every(item => item.effect_size_sd === null),
  "Hahn rows have no SE, and the Wang (2026) exam rows have no standardized effect");
// The four studies of release 2026-12-23.5. Asher: neither the paper nor its
// preregistration names a primary score, so the three posttest scores are main
// rows for each of three pairs of arms. Yan, Zhao and Kumar (2024) print no SD
// of the test score, so their rows carry a raw difference only.
const asherRows = decemberRows.filter(item => item.paper_key === "asher_etal_2026");
check(asherRows.length === 9 && asherRows.filter(item => item.comparison_type === "ai_vs_bau").length === 6 &&
  asherRows.filter(item => item.comparison_type === "ai_design").length === 3 &&
  asherRows.every(item => item.is_subgroup !== true && isPoolableEstimate(item)),
  "Asher: three posttest scores for three pairs of arms, all main rows with a standardized effect");
const rawOnlyKeys = ["yan_etal_2025", "zhao_etal_2026", "kumar_etal_2024"];
check(rawOnlyKeys.map(key => decemberRows.filter(item => item.paper_key === key).length).join() === "3,1,2" &&
  decemberRows.filter(item => rawOnlyKeys.includes(item.paper_key))
    .every(item => item.effect_size_sd === null && item.se === null && item.is_subgroup !== true),
  "Yan, Zhao and Kumar (2024): six main rows without a standardized effect");

// December 31, 2026 additions: four studies and ten rows of three older studies, registered from
// code/sources/additions-2026-12-31.json. Each row is held to the reviewed source record, and the
// conversions are recomputed here from the printed numbers. No human has verified them yet (see
// docs/ra-verification-queue.md).
check(additions31.papers.map(item => `${item.paper_key} ${item.estimates.length}`).join() ===
  "li_etal_2026 2,zhang_etal_2026 1,learnlm_team_and_eedi_2026 19,northcutt_etal_2026 6" &&
  additions31.added_rows.map(item => `${item.paper_key} ${item.estimates.length}`).join() === "kumar_etal_2023 2,nie_etal_2025 1,ba_etal_2024 7",
  "December 31 additions: study or row counts changed");
for (const source of additions31.papers) {
  const paper = byPaper.get(source.paper_key);
  check(paper && paper.design_class === source.design_class && paper.pdf_url === source.source.url &&
    paper.pdf_filename === source.paper_metadata.pdf_filename && paper.n_total === source.corrections.n_total &&
    paper.n_estimates === source.estimates.length, `${source.paper_key}: study record differs from the reviewed source`);
}
const rows31 = [...additions31.papers, ...additions31.added_rows].flatMap(source => source.estimates.map(expected => [source.paper_key, expected]));
for (const [paperKey, expected] of rows31) {
  const actual = row(expected.estimate_id);
  for (const field of ["effect_size_sd", "se", "ci_lower", "ci_upper", "n_total", "n_treatment", "n_control"]) {
    check(actual[field] === expected[field], `${expected.estimate_id}: ${field} differs from the reviewed source`);
  }
  check(actual.paper_key === paperKey && actual.comparison_type === expected.comparison_type &&
    actual.outcome_timing === expected.outcome_timing && actual.outcome_with_ai === false &&
    (actual.is_subgroup === true) === expected.is_subgroup && (!expected.is_subgroup || actual.subgroup === expected.subgroup),
    `${expected.estimate_id}: comparison, timing, AI-at-test flag or secondary-row status changed`);
  check(expected.derivation === "raw_only" ? actual.effect_size_sd === null && actual.se === null
    : expected.derivation === "pinned" && Number.isFinite(actual.effect_size_sd), `${expected.estimate_id}: unknown derivation`);
}
const reported = (id, effect, se) => {
  near(row(id).effect_size_sd, effect, `${id} effect`, 1e-4);
  if (se === null) check(row(id).se === null && row(id).ci_lower === null, `${id}: the source prints no interval, so the row has none`);
  else near(row(id).se, se, `${id} SE`, 1e-4);
};
// Li (19 universities), p. 4: effects in SDs within a class. The class-level version is secondary.
reported("li_etal_2026__est214", .32, .13);
reported("li_etal_2026__est215", .26, .12);
check(row("li_etal_2026__est215").is_subgroup === true, "Li: the class-level version repeats the main row");
// Zhang, Tables 1 and 2: the difference adjusted for class over the pooled SD of the two groups.
const zhangSd = pooledSd(62, 1.119, 64, .915);
reported("zhang_etal_2026__est216", .506 / zhangSd, .188 / zhangSd);
// Northcutt, Table A.1 (pre-test SDs), Table B.2 (95 percent intervals) and Appendix B.2 (90 percent intervals).
for (const [suffix, effect, low, high, width, n1, s1, n2, s2] of [
  ["est236", 6.86, 4.02, 9.69, 3.92, 1139, 21.16, 91, 21.22], ["est237", 5.47, 2.46, 8.47, 3.92, 1000, 19.47, 99, 19.08],
  ["est238", .88, -1.80, 3.56, 3.29, 1139, 21.16, 61, 18.23], ["est239", -2.19, -4.31, -.07, 3.29, 1000, 19.47, 79, 15.43],
]) {
  const sd = pooledSd(n1, s1, n2, s2);
  reported(`northcutt_etal_2026__${suffix}`, effect / sd, (high - low) / width / sd);
}
// LearnLM and Eedi (2026): the Star test in SDs with 95 percent credible intervals (pp. 8 and 9), and
// shares of right answers without an interval of their difference (p. 7).
reported("learnlm_team_and_eedi_2026__est217", -.01, (.14 + .15) / 3.92);
reported("learnlm_team_and_eedi_2026__est218", .02, (.16 + .12) / 3.92);
for (const [suffix, treated, compared] of [
  ["est221", .584, .505], ["est222", .583, .505], ["est223", .569, .434], ["est224", .565, .434], ["est225", .599, .476],
  ["est226", .590, .476], ["est231", .584, .591], ["est232", .583, .591], ["est233", .569, .577], ["est234", .565, .577],
]) reported(`learnlm_team_and_eedi_2026__${suffix}`, (treated - compared) / binarySd(compared), null);
const ids31 = new Set(rows31.map(([, expected]) => expected.estimate_id));
check(view().filter(item => ids31.has(item.estimate_id)).map(item => item.estimate_id.replace(/^.*__est/, "")).sort().join() ===
  "214,216,217,218,219,220,221,222,236,237,244,245",
  "December 31 additions: the default view holds the main rows that compare AI with no AI");

// Asirvatham: Appendix Tables A.7, A.9-A.11, August 2026 PDF.
const asirvatham = estimates.filter(e => e.paper_key === "asirvatham_etal_2026");
check(asirvatham.length === 14, "Asirvatham must retain both AI contrasts for seven outcomes");
const sourceCoefficients = [
  [.862, .082, .843], [-.008, .129, .437], [.029, .203, 1.027],
  [.214, .228, .478], [.026, .003, .041], [.028, -.007, .045], [.044, -.002, .050],
];
for (const [i, [gpt, interaction, sd]] of sourceCoefficients.entries()) {
  for (const trained of [0, 1]) {
    const estimate = row(`asirvatham_etal_2026__est${115 + i * 2 + trained}`);
    near(estimate.effect_size_sd, (gpt + trained * interaction) / sd,
      `Asirvatham outcome ${i}, trained ${trained}: use the AI contrast, not the interaction alone`, 1e-9);
    check(estimate.n_total === 1053 && estimate.n_treatment === (trained ? 351 : 197) &&
      estimate.n_control === (trained ? 256 : 249), "Asirvatham: separate regression N from contrast counts");
    check(estimate.outcome_with_ai === true && estimate.outcome_timing === "immediate" &&
      estimate.comparison_type === "ai_vs_bau", "Asirvatham: AI access during assessment and fixed training condition");
    check(estimate.se === null && estimate.ci_lower === null && estimate.ci_upper === null &&
      !isPoolableEstimate(estimate) && !isPlottableEstimate(estimate),
      "Asirvatham: no class-level precision, no interval or pooled weight");
  }
}
const asirvathamKeys = new Set(["asirvatham_etal_2026"]);
check(view({ paperKeys: asirvathamKeys }).length === 0,
  "Asirvatham must be excluded from the default unaided-outcome view");
check(filterEstimates(estimates, { paperKeys: asirvathamKeys, outcomeMode: "all" }).length === 14,
  "Asirvatham must be available when AI-assisted outcomes are included");
const asirvathamPdf = readFileSync(join(root, "public/pdfs/Asirvatham et al (2026) - Training Novices to Think or Giving Them LLMs.pdf"));
check(createHash("sha256").update(asirvathamPdf).digest("hex") ===
  "5f4873c28ac6b184c6675c603832a9b0da7f90872abfce40e7c37dad995cd721",
  "Asirvatham PDF must match the primary-source review");

// November 2026: two SEs back-calculated from reported statistics, three rows
// that repeat a main row's data, and titles and author lists as printed.
const barcaui = row("barcaui_2025__est0");
near(barcaui.effect_size_sd, -.68, "Barcaui retention effect (Table 2, sign reversed)");
near(barcaui.se, (1.12 - .24) / (2 * 1.96), "Barcaui SE from the Table 2 CI", 1e-3);
check(barcaui.ci_lower === -1.12 && barcaui.ci_upper === -.24 && barcaui.n_total === 85 &&
  barcaui.n_treatment === 43 && barcaui.n_control === 42, "Barcaui must keep the paper's CI and the 85 completers");
check(isPoolableEstimate(barcaui), "Barcaui enters pooling with its back-calculated SE");
const vanzo = row("vanzo_etal_2024__est43");
near(vanzo.effect_size_sd, .251, "Vanzo pooled learning-gain d (Section 4.4)");
near(vanzo.se, .251 / 1.018, "Vanzo SE from d and the one-sided P = 0.156 (t = 1.018 at 74 df)", 1e-3);
check(vanzo.ci_lower === null && vanzo.ci_upper === null && isPoolableEstimate(vanzo),
  "Vanzo reports no CI; the site derives the interval from the SE");
for (const [id, effect, se, label] of [
  ["fischer_etal_2025__est69", .227, .106, "Spec: Both AI arms pooled"],
  ["learnlm_team_2026__est77", .380, .169, "Spec: Treatment on the treated"],
  ["de_simone_etal_2025__est5", .31, .068, "Composite: Total score"],
]) {
  const actual = row(id);
  near(actual.effect_size_sd, effect, `${id} effect`);
  near(actual.se, se, `${id} SE`);
  check(actual.is_subgroup === true && actual.subgroup === label, `${id}: must be the secondary row "${label}"`);
}
for (const id of ["fischer_etal_2025__est67", "fischer_etal_2025__est68", "learnlm_team_2026__est76",
  "de_simone_etal_2025__est6", "de_simone_etal_2025__est7"]) {
  check(row(id).is_subgroup !== true, `${id}: main row must stay in the default view`);
}
const workingLabels = new Set([
  "ChatGPT-assisted vs. traditional pediatric clinical training", "ChatGPT as Cognitive Crutch",
  "Iris tutor vs no-AI — knowledge gain", "Generative AI Without Guardrails Can Harm Learning",
  "How Students Use AI Feedback Matters", "From Chalkboards to Chatbots", "AI Tutoring Enhances Student Learning",
  "ChatGPT-4 orthopedics review — post-test", "AI Math Tutor Ghana", "Instructional Guidance in GenAI-Assisted Learning",
  "ChatGPT-3.5 as instructor for dental operative skills", "ChatGPT in Undergraduate Dental Education",
  "AI Code Generators Novice Learners", "AI Tutoring Outperforms Active Learning", "AI Tutoring UK Classrooms",
  "Guided Learning (Gemini) in Sierra Leone junior-secondary math", "Tutor CoPilot",
]);
check(papers.every(paper => !workingLabels.has(paper.title)), "A workbook working label is shown as a paper title");
check(byPaper.get("henkel_etal_2024").title === "Effective and Scalable Math Support: Experimental Evidence on the Impact of an AI-Math Tutor in Ghana" &&
  byPaper.get("gan_etal_2024").title === "Integrating ChatGPT in Orthopedic Education for Medical Undergraduates: Randomized Controlled Trial",
  "Titles must be the ones printed on the linked PDFs");
check(papers.every(paper => !/\bet al\b/i.test(paper.authors_full || "")), "authors_full must list the authors, not 'et al.'");
check(byPaper.get("liu_etal_2026").authors_full === "Grace Liu, Brian Christian, Tsvetomira Dumbalska, Michiel A. Bakker, Rachit Dubey" &&
  byPaper.get("shen_and_tamkin_2026").authors_full === "Judy Hanwen Shen, Alex Tamkin" &&
  byPaper.get("kim_etal_2025").authors_full === "Donggwan Kim, Dmitry Mitrofanov, Qingsong Wen, Tianlong Xu" &&
  byPaper.get("kumar_etal_2023").authors_full === "Harsh Kumar, David M. Rothschild, Daniel G. Goldstein, Jake M. Hofman" &&
  byPaper.get("fischer_etal_2025").authors_full === "Mira Fischer, Holger A. Rau, Rainer Michael Rilke", "Author lists must match the linked PDFs");
// Venue lines name the published version (Crossref, November 11, 2026). The
// Hausman and Wiles numbers still come from the linked working papers.
check(byPaper.get("henkel_etal_2024").venue === "AIED 2024 (Springer CCIS 2150, pp. 373-381)" && byPaper.get("henkel_etal_2024").year === 2024,
  "Henkel is published in the AIED 2024 proceedings");
check(byPaper.get("hausman_etal_2025").venue === "The Review of Corporate Finance Studies (2026), 15(4), 1014-1056" &&
  byPaper.get("hausman_etal_2025").year === 2026 && /CESifo WP 11843/.test(byPaper.get("hausman_etal_2025").coding_notes),
  "Hausman is published in RCFS (2026), and its notes must name the working paper behind the numbers");
check(byPaper.get("wiles_etal_2024").venue === "Nature Human Behaviour (2026), DOI 10.1038/s41562-026-02566-6" &&
  byPaper.get("wiles_etal_2024").year === 2026 && /2024 working paper/.test(byPaper.get("wiles_etal_2024").coding_notes),
  "Wiles is published in Nature Human Behaviour (2026), and its notes must name the working paper behind the numbers");
check(papers.every(paper => !/forthcoming/i.test(paper.venue || "")), "A venue line still says forthcoming");

// ── Preregistration coding (code/sources/preregistration.json) ─────────────
// One entry for each study. The study records must repeat the source exactly,
// and the facts below were read in the papers and in the registry records on
// December 23 and 31, 2026.
const registrationSource = json("code/sources/preregistration.json");
const registrationEntries = new Map(registrationSource.studies.map(entry => [entry.paper_key, entry]));
check(registrationSource.studies.length === papers.length && registrationEntries.size === papers.length &&
  papers.every(paper => registrationEntries.has(paper.paper_key)), "preregistration.json needs exactly one entry for each study");
check(JSON.stringify(Object.keys(registrationSource.statuses)) ===
  JSON.stringify(["preregistered", "registered_late", "reported_unverified", "none_stated", "not_reported"]),
  "preregistration.json must define the five statuses");
for (const paper of papers) {
  const entry = registrationEntries.get(paper.paper_key);
  if (!entry) continue;
  check(paper.preregistration_status === entry.status && paper.preregistered === (entry.status === "preregistered") &&
    JSON.stringify(paper.preregistration_records) === JSON.stringify(entry.records) &&
    paper.preregistration_note === (entry.note || null) &&
    JSON.stringify(paper.preregistration_not_covered) === JSON.stringify(entry.estimates_not_covered),
    `${paper.paper_key}: the study record differs from preregistration.json`);
  check(typeof entry.evidence?.paper === "string" && entry.evidence.paper.length > 20 &&
    (entry.records.length === 0 || typeof entry.evidence.record === "string"),
    `${paper.paper_key}: the preregistration entry must say what the paper and the record show`);
}
const registrationCounts = {};
for (const paper of papers) registrationCounts[paper.preregistration_status] = (registrationCounts[paper.preregistration_status] || 0) + 1;
assert.deepEqual(registrationCounts, { preregistered: 22, registered_late: 7, reported_unverified: 2, none_stated: 4, not_reported: 35 });
const registration = key => byPaper.get(key).preregistration_records;
const registeredOn = key => registration(key).map(record => record.registered_on);
// A registry record that predates the intervention.
check(byPaper.get("contractor_reyes_2026").preregistered === true && registration("contractor_reyes_2026")[0].identifier === "AEARCTR-0015806" &&
  registeredOn("contractor_reyes_2026")[0] === "2025-04-14", "Contractor and Reyes: registered on April 14, 2025, before the intervention of April 21");
// Registered during data collection, and the record says that the data were unexamined.
check(byPaper.get("kreijkes_etal_2026").preregistered === true && registeredOn("kreijkes_etal_2026")[0] === "2024-04-18" &&
  byPaper.get("wang_etal_2025").preregistered === true && registeredOn("wang_etal_2025")[0] === "2024-04-15" &&
  /not examined|had not examined/.test(byPaper.get("kreijkes_etal_2026").preregistration_note) &&
  /had not accessed/.test(byPaper.get("wang_etal_2025").preregistration_note),
  "Kreijkes and Wang (2025) registered during data collection and count because their records say the data were unexamined");
// Trial registrations submitted after the study, whatever the paper calls them.
for (const [key, date] of [["luo_etal_2025", "2024-01-03"], ["wang_fan_etal_2025", "2024-12-27"], ["huang_etal_2025", "2025-04-14"],
  ["gan_etal_2024", "2023-05-24"], ["zhao_etal_2026", "2025-12-31"]]) {
  check(byPaper.get(key).preregistration_status === "registered_late" && registeredOn(key)[0] === date,
    `${key}: a trial registration dated ${date}, after data collection began`);
}
// The paper prints the number of a later trial. The matching record is dated after the experiment.
check(byPaper.get("oreopoulos_etal_2026").preregistration_status === "registered_late" &&
  registration("oreopoulos_etal_2026")[0].identifier === "AEARCTR-0018315" && registeredOn("oreopoulos_etal_2026")[0] === "2026-04-09" &&
  /AEARCTR-0018678/.test(byPaper.get("oreopoulos_etal_2026").preregistration_note),
  "Oreopoulos et al. (2026): the matching record is AEARCTR-0018315, registered on April 9, 2026");
check(byPaper.get("barrera_osorio_and_munoz_morales_2026").preregistration_status === "registered_late" &&
  registeredOn("barrera_osorio_and_munoz_morales_2026")[0] === "2026-01-26",
  "Barrera-Osorio and Muñoz-Morales: registered on January 26, 2026, after the midline tests that the paper reports");
// AsPredicted records read on December 23, 2026. Each says that no data had been collected.
// Chung's record is dated two days before the first module week of the program schedule.
for (const [key, date] of [["chung_etal_2025", "2025-02-15"], ["fischer_etal_2025", "2025-02-02"], ["maier_etal_2026", "2026-08-03"]]) {
  check(byPaper.get(key).preregistered === true && registeredOn(key)[0] === date, `${key}: AsPredicted record dated ${date}`);
}
check(/February 17, 2025/.test(byPaper.get("chung_etal_2025").preregistration_note), "Chung et al.: the note gives the first module week");
// Three records at the AEA RCT Registry have an analysis plan document that is newer than the registration
// (read in the registry's version pages on December 23, 2026). The studies count, and their notes give the dates.
check(["oreopoulos_and_low_2026", "franco_etal_2026", "learnlm_team_2026"].every(key => byPaper.get(key).preregistered === true) &&
  /May 14, 2026/.test(byPaper.get("oreopoulos_and_low_2026").preregistration_note) &&
  /December 4, 2024/.test(byPaper.get("franco_etal_2026").preregistration_note) &&
  /September 18, 2025/.test(byPaper.get("learnlm_team_2026").preregistration_note) &&
  /January 27, 2026/.test(byPaper.get("learnlm_team_2026").preregistration_note),
  "Oreopoulos and Low, Franco et al. and the LearnLM Team (2026): the note gives the date of the analysis plan document");
// The OSF record of Yano et al. describes one experiment, and the paper applies it to both.
check(byPaper.get("yano_etal_2025").preregistered === true && /one experiment/.test(byPaper.get("yano_etal_2025").preregistration_note) &&
  byPaper.get("yano_etal_2025").preregistration_not_covered.length === 0,
  "Yano et al.: both rows count, and the note says that the record describes one experiment");
// Li et al. (2026) print the dates and no number. The two OSF records carry the authors' names and the same dates.
check(byPaper.get("li_etal_2026").preregistered === true && registeredOn("li_etal_2026").join() === "2025-02-28,2025-08-15" &&
  registration("li_etal_2026").map(record => record.identifier).join() === "q6d2w,2jrbm" &&
  byPaper.get("li_etal_2026").preregistration_not_covered.join() === "li_etal_2026__est215",
  "Li et al. (2026): two OSF records, and the class-level version is not covered");
// The trial of the LearnLM Team and Eedi (2026) began on April 13, 2026. The report calls the returning question exploratory.
check(byPaper.get("learnlm_team_and_eedi_2026").preregistered === true && registeredOn("learnlm_team_and_eedi_2026").join() === "2026-04-09" &&
  registration("learnlm_team_and_eedi_2026")[0].identifier === "AEARCTR-0018079" &&
  byPaper.get("learnlm_team_and_eedi_2026").preregistration_not_covered.join() ===
    "learnlm_team_and_eedi_2026__est225,learnlm_team_and_eedi_2026__est226",
  "LearnLM Team and Eedi (2026): registered on April 9, 2026, without the returning question");
check(byPaper.get("zhang_etal_2026").preregistration_status === "none_stated" && byPaper.get("northcutt_etal_2026").preregistration_status === "not_reported",
  "Zhang et al. say that no single outcome was preregistered, and Northcutt et al. report no registration");
const notedStudies = papers.filter(paper => paper.preregistration_note);
check(notedStudies.length === 22, `Expected 22 studies with a preregistration note, found ${notedStudies.length}`);
// The paper withholds its registration number, and the atlas does not print it.
check(byPaper.get("asirvatham_etal_2026").preregistered === true && registration("asirvatham_etal_2026").length === 1 &&
  registration("asirvatham_etal_2026")[0].identifier === null && registration("asirvatham_etal_2026")[0].url === null &&
  registration("asirvatham_etal_2026")[0].registered_on === null &&
  !/AEARCTR-\d/.test(JSON.stringify(registrationEntries.get("asirvatham_etal_2026"))),
  "Asirvatham et al.: preregistered, and the withheld registration number stays out of the atlas");
const allRegistrations = papers.flatMap(paper => paper.preregistration_records.map(record => [paper.paper_key, record]));
check(allRegistrations.length === 33 && allRegistrations.every(([key, record]) =>
  key === "asirvatham_etal_2026" || (record.identifier && record.url && record.registered_on)),
  "Each of the 33 registration records has an identifier, a link and a date, except the withheld record of Asirvatham et al.");
// A reported preregistration without a record does not count.
check(["barcaui_2025", "ates_2026"].every(key => byPaper.get(key).preregistration_status === "reported_unverified" &&
  registration(key).length === 0 && byPaper.get(key).preregistered === false),
  "Barcaui and Ates report a preregistration that we could not find");
// One registration for each of Lehmann's two experiments. The field study is not covered.
check(registration("lehmann_etal_2024").map(record => record.part).join("|") === "Study 2|Study 3" &&
  JSON.stringify(byPaper.get("lehmann_etal_2024").preregistration_not_covered) ===
    JSON.stringify(["lehmann_etal_2024__est32", "lehmann_etal_2024__est35"]) &&
  registration("lira_etal_2025").map(record => record.part).join("|") === "Study 2|Study 3|Study 4",
  "Lehmann and Lira: one registration for each preregistered study");
const preregisteredRows = estimates.filter(e => byPaper.get(e.paper_key).preregistered === true &&
  !byPaper.get(e.paper_key).preregistration_not_covered.includes(e.estimate_id));
check(preregisteredRows.length === 116 && new Set(preregisteredRows.map(e => e.paper_key)).size === 22,
  `Expected 116 estimates from 22 preregistered studies, found ${preregisteredRows.length}`);

// ── AI in the test and use of the AI (code/sources/ai-use.json) ────────────
// One entry for each study. The study records must repeat the source exactly, and the
// facts below were read in the papers on December 31, 2026.
const useSource = json("code/sources/ai-use.json");
const useEntries = new Map(useSource.studies.map(entry => [entry.paper_key, entry]));
check(useSource.studies.length === papers.length && useEntries.size === papers.length && papers.every(paper => useEntries.has(paper.paper_key)),
  "ai-use.json needs exactly one entry for each study");
check(papers.every(paper => ["ai_at_test", "ai_use"].every(field =>
  isDeepStrictEqual(paper[field], useEntries.get(paper.paper_key)?.[field]))), "a study record differs from ai-use.json");
const codeCounts = field => estimates.reduce((counts, e) => {
  const value = codes.get(e.estimate_id)[field];
  return { ...counts, [value]: (counts[value] || 0) + 1 };
}, {});
assert.deepEqual(codeCounts("test"), { stated: 171, setting: 80, not_stated: 36, available: 47 });
assert.deepEqual(codeCounts("use"), { guided: 125, unguided: 143, neither: 66 });
// The codes of a study's main results, without the results measured with AI in use.
const testCodes = key => [...new Set(estimates.filter(e => e.paper_key === key && !e.is_subgroup && !e.outcome_with_ai)
  .map(e => codes.get(e.estimate_id).test))].join();
// These papers describe the test and do not say if students could use AI.
check(["fan_etal_2025", "gan_etal_2024", "henkel_etal_2024", "hou_etal_2026", "kestin_etal_2025", "learnlm_team_2025", "vanzo_etal_2024"]
  .every(key => testCodes(key) === "not_stated"), "a paper that does not say if students could use AI in the test got another code");
// Nie, p. 31: the use of GPT-4 on the exam is cheating. Ba: a closed-book exam, and ratings of work with patients in front of an instructor.
check(testCodes("nie_etal_2025") === "stated" && testCodes("ba_etal_2024") === "stated,setting", "Nie or Ba: the code on AI in the test changed");
const silentRows = estimates.filter(e => codes.get(e.estimate_id).test === "not_stated");
check(silentRows.length === 36 && countStudies(silentRows) === 15 && silentRows.every(e => e.outcome_with_ai === false) &&
  !selectEstimates(papers, estimates).some(e => silentRows.includes(e)),
  "36 rows of 15 studies come from tests for which the paper does not say if students could use AI, and none is in the default view");
// Course grades and work done with the AI at hand.
check([...["est10", "est11", "est12", "est13"].map(suffix => `hausman_etal_2025__${suffix}`), "kim_etal_2025__est23", "kim_etal_2025__est24",
  "lehmann_etal_2024__est32", "lehmann_etal_2024__est35", "learnlm_team_2025__est30"].every(id => row(id).outcome_with_ai === true),
  "Hausman, Kim, Lehmann's field study and the second attempt in LearnLM (2025) are measured with AI in use");
// A tutor that gives hints is guided, and a standard chatbot is unguided. Bastani tests both.
const useOf = id => codes.get(id).use;
check(new Set(estimates.filter(e => e.paper_key === "bastani_etal_2025").map(e => useOf(e.estimate_id))).size === 2 &&
  useOf("franco_etal_2026__est85") === "unguided" && useOf("franco_etal_2026__est86") === "guided" &&
  useOf("li_etal_2026__est214") === "guided" && useOf("zhang_etal_2026__est216") === "unguided" &&
  useOf("northcutt_etal_2026__est236") === "guided" && useOf("learnlm_team_and_eedi_2026__est217") === "neither",
  "Bastani, Franco or one of the four studies of December 31: the code on the use of the AI changed");
// The average at the top of the home page. A change of the data that moves it needs a new value here.
const homeAverage = pooledAverage(selectEstimates(papers, estimates));
check(homeAverage.k === 27 && homeAverage.nEstimates === 54, `The home page average uses ${homeAverage.nEstimates} estimates from ${homeAverage.k} studies`);
near(homeAverage.mean, .154, "Average at the top of the home page", 5e-4);
near(homeAverage.lo, .090, "Lower limit of the average", 5e-4);
near(homeAverage.hi, .219, "Upper limit of the average", 5e-4);
// Lehmann et al. (2024), Table 10, column 2, p. 21. The comparison with and without copy and paste
// is between two experiments that took place three weeks apart (pp. 16 and 17), so it is not randomized.
const copyPaste = row("lehmann_etal_2024__est34");
near(copyPaste.effect_size_sd, -1.407 / 4.6, "Lehmann, copy and paste: effect", 5e-4);
near(copyPaste.se, .525 / 4.6, "Lehmann, copy and paste: SE", 5e-4);
check(copyPaste.design_class === "observational" && copyPaste.comparison_type === "ai_design" &&
  /not randomized/.test(copyPaste.notes) && /^not RCT/.test(copyPaste.coding_notes),
  "Lehmann: the comparison with and without copy and paste is not randomized");
check(["est33", "est36", "sg1", "sg2", "sg3", "sg4"].every(suffix => row(`lehmann_etal_2024__${suffix}`).design_class === "lab_rct"),
  "Lehmann: the comparisons of ChatGPT with no AI inside each experiment are randomized");
const designAverage = pooledAverage(selectEstimates(papers, estimates, { comparisonType: "ai_design" }));
check(designAverage.k === 3 && designAverage.nEstimates === 5, `The average of AI designs uses ${designAverage.nEstimates} estimates from ${designAverage.k} studies`);
near(designAverage.mean, .274, "Average of the comparisons of two AI designs", 5e-4);

assert.equal(failures.length, 0, failures.join("\n"));
console.log(`All ${checks} numerical audit checks passed (${papers.length} papers, ${estimates.length} estimates).`);
