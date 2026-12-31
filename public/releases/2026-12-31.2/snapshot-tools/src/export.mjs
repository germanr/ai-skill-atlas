// Deterministic CSV serialization shared by browser downloads and release snapshots.
import { ciOf, isPreregisteredEstimate, testGroup, useGroup } from "./shared.mjs";
import { flattenEstimateMetadata, CSV_METADATA_COLUMNS } from "./evidence-metadata.mjs";

export const ESTIMATE_CSV_COLUMNS = [
  "estimate_id", "paper_key", "authors", "year", "title", "study_label", "effect_size_sd", "se",
  "ci_lower", "ci_upper", "n_treatment", "n_control", "n_total", "learning_domain", "outcome",
  "outcome_timing", "treatment", "control", "comparison_type", "estimand", "estimation_method",
  "outcome_with_ai", "is_subgroup", "subgroup", "coding_notes", "design_class",
  "included_in_curated_subset", "notes", "country", "population_category", "lab_vs_field",
  "study_design", "ai_tool", "ai_design", "incentives", "venue", "effect_unit",
  "preregistered", "preregistration_status", "preregistration_registry", "preregistration_id",
  "preregistration_date", "preregistration_url", "preregistration_note",
  "ai_at_test", "ai_at_test_note", "ai_use", "ai_use_note",
];

// One cell for each field of a study's registration records. A study with two
// records gets both values, separated by "; ".
function registrationColumns(paper) {
  const records = paper.preregistration_records || [];
  const joined = field => [...new Set(records.map(record => record[field]).filter(Boolean))].join("; ") || null;
  return {
    preregistration_status: paper.preregistration_status ?? null,
    preregistration_registry: joined("registry"),
    preregistration_id: joined("identifier"),
    preregistration_date: joined("registered_on"),
    preregistration_url: joined("url"),
    preregistration_note: paper.preregistration_note ?? null,
  };
}

// The first character of the CSV files that the home page writes. Excel then reads
// the accents in names. The files in the archived releases do not have it.
export const CSV_BYTE_ORDER_MARK = "\uFEFF";

export const EXPORT_CONTEXT_COLUMNS = ["release_id", "release_date", "view_url", "selection"];

export function escapeCSV(value) {
  if (value == null) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function buildRecordsCSV(records, columns = [...new Set(records.flatMap(Object.keys))]) {
  return [columns.map(escapeCSV).join(","), ...records.map(record =>
    columns.map(column => escapeCSV(record[column])).join(","))].join("\n");
}

export function buildEstimatesCSV(estimates, papers, {
  releaseId = "", releaseDate = "", viewUrl = "", selection = null, metadata,
} = {}) {
  const paperByKey = new Map(papers.map(paper => [paper.paper_key, paper]));
  const paperColumns = ["country", "population_category", "lab_vs_field", "study_design",
    "ai_tool", "ai_design", "incentives", "venue"];
  const records = estimates.map(estimate => {
    const paper = paperByKey.get(estimate.paper_key) || {};
    const { lo, hi } = ciOf(estimate);
    return {
      ...estimate,
      ...Object.fromEntries(paperColumns.map(column => [column, paper[column]])),
      ...registrationColumns(paper),
      // The flag is for the estimate: false for an estimate that the study's
      // registration does not cover. A study record without the coding leaves
      // the cell empty.
      preregistered: paper.preregistration_status ? isPreregisteredEstimate(estimate, paper) : null,
      ai_at_test: testGroup(estimate, paper)?.value,
      ai_at_test_note: testGroup(estimate, paper)?.reason,
      ai_use: useGroup(estimate, paper)?.value,
      ai_use_note: useGroup(estimate, paper)?.reason,
      authors: paper.authors_full || paper.authors_short || "",
      year: paper.year,
      title: paper.title,
      ci_lower: lo,
      ci_upper: hi,
      ...(metadata ? flattenEstimateMetadata(estimate, paper, metadata) : {}),
      release_id: releaseId,
      release_date: releaseDate,
      view_url: viewUrl,
      selection,
    };
  });
  return buildRecordsCSV(records, [...ESTIMATE_CSV_COLUMNS,
    ...CSV_METADATA_COLUMNS, ...EXPORT_CONTEXT_COLUMNS]);
}
