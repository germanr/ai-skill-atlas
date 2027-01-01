import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useId, useCallback, useSyncExternalStore, useTransition } from "react";
import PAPERS_RAW from "./src/papers.json";
import ESTIMATES_RAW from "./src/estimates.json";
import CREATIVITY_DATA from "./src/creativity_papers.json";
import {
  aggregateByStudy, aiCodes, averageSentence, bibtexEntry, chartRowLabels, ciOf, countStudies, cutAtWord, fullStudyLabel, isPlottableEstimate,
  isPoolableEstimate, isStudentPopulation, matchesSearch, pooledAverage, preregisteredEstimateIds,
  resultLabels, searchWords, selectEstimates, studySearchText,
} from "./src/shared.mjs";
import RELEASE from "./src/release.json";
import RELEASE_INDEX from "./public/releases/index.json";
import EVIDENCE_METADATA from "./src/evidence_metadata.json";
import { resolveStudyMetadata, resolveEstimateMetadata, formatSample, UNIT_MEANINGS } from "./src/evidence-metadata.mjs";
import { VIEW_DEFAULTS, parseViewState, serializeViewState } from "./src/view-state.mjs";
import { CSV_BYTE_ORDER_MARK, buildEstimatesCSV } from "./src/export.mjs";

// ─── Formatters ───
const fmt = (n) => (n == null ? "—" : n.toLocaleString());
const signed = (n, digits) => {
  const size = Math.abs(n).toFixed(digits);
  return Number(size) === 0 ? size : (n > 0 ? "+" : "−") + size;
};
const fmtSD = (n) => (n == null ? "—" : signed(n, 2));
const fmtSE = (n) => (n == null ? "—" : n.toFixed(3));
// A limit that rounds to 0.00 gets more decimals, so that the reader sees on which side of zero it is.
const fmtLimit = (n) => signed(n, n === 0 ? 2 : [2, 3, 4].find(digits => Number(Math.abs(n).toFixed(digits)) > 0) || 2);
const fmtCI = (lo, hi) => (lo == null || hi == null ? "—" : `[${fmtLimit(lo)}, ${fmtLimit(hi)}]`);
// Effects in standard deviations of school means are small, so they get a third decimal.
const fmtEffect = (e) => (e.effect_unit === "school_mean_sd" && e.effect_size_sd != null ? signed(e.effect_size_sd, 3) : fmtSD(e.effect_size_sd));
const nStudies = (n) => `${n} ${n === 1 ? "study" : "studies"}`;
const studyMetadata = (paper) => resolveStudyMetadata(paper, EVIDENCE_METADATA);
const estimateMetadata = (estimate, paper) => resolveEstimateMetadata(estimate, paper, EVIDENCE_METADATA);
const studySample = (paper, options) => formatSample(studyMetadata(paper).sample, options);
const estimateSample = (estimate, paper, options) => formatSample(estimateMetadata(estimate, paper).sample, options);
// The study page says when nobody has checked the unit of a count. Cards and tables show the number alone.
const FLAG_UNCHECKED = { flagUnchecked: true };
// Keeps a unit such as "student-courses" on one line. A narrow column breaks between the number and the unit.
const SampleText = ({ children }) => children.split(" ").map((word, i) => (
  <React.Fragment key={i}>{i > 0 && " "}<span style={{ whiteSpace: "nowrap" }}>{word}</span></React.Fragment>
));
// Short labels for the lines that summarize a study. The study record has the full design text.
const DESIGN_LABEL = { field_rct: "Field experiment", lab_rct: "Lab experiment", online_rct: "Online experiment", observational: "Observational study" };
const designLabel = (paper) => (paper.lab_vs_field === "Mixed" ? "Mixed designs" : DESIGN_LABEL[paper.design_class] || null);
// Null when the paper does not name the country.
const knownCountry = (paper) => (/^not (stated|reported)$/i.test(paper.country || "") ? null : paper.country || null);
const SITE_TITLE = "The AI and Human Skill Atlas";
// False on a phone or a tablet, where a pointer cannot rest over a chart row.
const CAN_HOVER = typeof window === "undefined" || !window.matchMedia || window.matchMedia("(hover: hover)").matches;
const releaseDate = () => new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${RELEASE.date}T00:00:00Z`));
const releaseMonth = () => new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${RELEASE.date}T00:00:00Z`));

// ─── Design tokens — "evidence journal": white, ink, hairline rules ───
const C = {
  paper: "#FFFFFF",        // page background
  paperHi: "#FFFFFF",      // raised surface (cards, plot)
  paperDeep: "#F5F4F1",    // recessed surface (hovers, table headers)
  ink: "#1B1A18",          // primary text
  ink2: "#5B5751",         // secondary text
  ink3: "#787269",         // tertiary text (AA contrast on white)
  rule: "#DDDAD3",         // hairline rules
  ruleSoft: "#ECEAE5",     // softer rules
  accent: "#1D4E89",       // scholarly blue — the average, links, active
  accentSoft: "rgba(29,78,137,0.08)",
  neg: "#8C1D18",
};

// ─── Subject palette (continuous with paper Figure 5) ───
// Colors and shapes stand for subjects only. Numbers are in ink.
const DOMAIN = {
  "Math":              { color: "#7B1F1F", symbol: "circle"   },
  "Coding":            { color: "#9A5410", symbol: "square"   },
  "Writing":           { color: "#1F5A2F", symbol: "triangle" },
  "Language":          { color: "#24509E", symbol: "cross"    },
  "Science":           { color: "#50555E", symbol: "open-diamond" },
  "Engineering":       { color: "#155E75", symbol: "square"   },
  "Economics":         { color: "#5B2E83", symbol: "triangle" },
  "Medicine":          { color: "#0E7C5B", symbol: "circle"   },
  "General knowledge": { color: "#3D3A35", symbol: "diamond"  },
  "Mixed":             { color: "#6E6759", symbol: "circle"   },
};
const DOMAIN_ORDER = ["Math", "Coding", "Writing", "Language", "Economics", "Medicine", "Science", "Engineering", "General knowledge", "Mixed"];
const domainsIn = (estimates) => DOMAIN_ORDER.filter(d => estimates.some(e => e.learning_domain === d));

const POPULATION_ORDER = [
  "Elementary", "Elementary and middle school", "Middle school", "High school",
  "Undergraduate", "Graduate", "University (mixed)",
  "Adults general", "Professional",
];

// ─── Filter choices ───
// Each choice has one name. The filters use `label`, and the line "Current view" uses
// `scope`.
const CHOICES = {
  designMode: [
    { value: "rct", label: "All experiments", scope: "All randomized experiments" },
    { value: "lab", label: "Lab experiments", scope: "Lab experiments" },
    { value: "field", label: "Field experiments", scope: "Field experiments" },
    { value: "online", label: "Online experiments", scope: "Online experiments" },
    { value: "obs", label: "Observational studies", scope: "Observational studies" },
  ],
  registrationMode: [
    { value: "all", label: "Any", scope: null },
    { value: "preregistered", label: "Preregistered", scope: "preregistered studies" },
    { value: "not_preregistered", label: "Not preregistered", scope: "studies not preregistered" },
  ],
  sampleMode: [
    { value: "students", label: "Students", scope: "student samples" },
    { value: "nonstudents", label: "Non-students", scope: "non-student samples" },
    { value: "all", label: "All samples", scope: "all samples" },
  ],
  comparisonType: [
    { value: "ai_vs_bau", label: "No AI (business as usual)", scope: "AI compared with no AI (business as usual)" },
    { value: "ai_vs_active", label: "Other help, no AI (active control)", scope: "AI compared with other help (active control)" },
    { value: "ai_design", label: "Another AI design", scope: "AI compared with another AI design" },
    { value: "ai_bundled", label: "No AI (AI came with other changes)", scope: "AI that came with other changes, compared with no AI" },
  ],
  useMode: [
    { value: "all", label: "Any", scope: null },
    { value: "guided", label: "Guided", scope: "guided use of the AI" },
    { value: "unguided", label: "Unguided", scope: "unguided use of the AI" },
  ],
  outcomeMode: [
    { value: "without_ai", label: "Without AI (learning)", scope: "tests taken without AI" },
    { value: "not_stated", label: "AI not stated", scope: "tests for which the paper does not say if students could use AI" },
    { value: "all", label: "Any test", scope: "tests taken with or without AI" },
  ],
  timingMode: [
    { value: "all", label: "Any time", scope: "immediate and delayed tests" },
    { value: "immediate", label: "Immediate", scope: "immediate tests" },
    { value: "delayed", label: "Delayed", scope: "delayed tests" },
  ],
};
const choiceOf = (field, value) => CHOICES[field].find(choice => choice.value === value);

// What an effect below zero and above zero means, for each comparison, from the longest
// words to the shortest. A chart takes the first pair that it has room for.
const DIRECTION_WORDS = {
  ai_vs_bau: [["AI hurt learning", "AI helped learning"], ["AI hurt", "AI helped"]],
  ai_vs_active: [["Other help was better", "AI was better"], ["Other help better", "AI better"], ["AI worse", "AI better"]],
  ai_design: [["Control version better", "Treatment version better"], ["Control better", "Treatment better"], ["Control", "Treatment"]],
  ai_bundled: [["Program hurt learning", "Program helped learning"], ["Program hurt", "Program helped"]],
  several: [["Comparison group did better", "Treatment group did better"], ["Comparison better", "Treatment better"], ["Comparison", "Treatment"]],
};
const directionWords = (comparisonType, withAI) => DIRECTION_WORDS[comparisonType].map(pair => pair.map(words => (
  withAI ? words.replace(/learning$/, "learning or performance") : words)));
const WITH_AI = "Measured with AI in use";
const NOT_STATED = "The paper does not say if students could use AI in the test";

// ─── Data that every page uses ───
const PAPER_BY_KEY = new Map(PAPERS_RAW.map(p => [p.paper_key, p]));
// Estimates of studies registered before their outcome data (see src/shared.mjs).
const PREREGISTERED_IDS = preregisteredEstimateIds(PAPERS_RAW, ESTIMATES_RAW);
// What the papers show about AI in the test and about the use of the AI (see src/shared.mjs).
const AI_CODES = aiCodes(PAPERS_RAW);
const testNotStated = (e) => AI_CODES.get(e.estimate_id)?.test === "not_stated";
// The mark of a result whose test was not, or not clearly, taken without AI.
const testMark = (e) => (e.outcome_with_ai ? WITH_AI : testNotStated(e) ? NOT_STATED : null);
const SELECT_OPTIONS = {
  preregisteredIds: PREREGISTERED_IDS,
  codes: AI_CODES,
  searchTexts: new Map(PAPERS_RAW.map(p => [p.paper_key, studySearchText(p)])),
};
const selectView = (filters) => selectEstimates(PAPERS_RAW, ESTIMATES_RAW, filters, SELECT_OPTIONS);
// The default view: student samples, randomized experiments, AI compared with no AI, tests
// taken without AI. The first screen reports its average.
const DEFAULT_ESTIMATES = selectView({});
const DEFAULT_AVERAGE = pooledAverage(DEFAULT_ESTIMATES);
const VIEW_OPTIONS = {
  domains: [...new Set(ESTIMATES_RAW.map(e => e.learning_domain).filter(Boolean))],
  populations: [...new Set(PAPERS_RAW.map(p => p.population_category).filter(Boolean))],
  paperKeys: PAPERS_RAW.map(p => p.paper_key),
  estimateIds: ESTIMATES_RAW.filter(e => !e.is_subgroup).map(e => e.estimate_id),
};
const parseCurrentView = () => parseViewState(window.location.href, VIEW_OPTIONS);

const F = {
  serif: "'Newsreader', Georgia, 'Times New Roman', serif",
  sans: "'IBM Plex Sans', 'Helvetica Neue', Helvetica, sans-serif",
  mono: "'IBM Plex Mono', Consolas, monospace",
};

// Creativity section: page stays reachable at ?section=creativity for previewing,
// but no links are shown until this is flipped to true.
const SHOW_CREATIVITY = false;

// Small-caps mono label — the house style for metadata
const SC = (extra = {}) => ({
  fontFamily: F.mono, fontSize: 10.5, letterSpacing: "0.14em",
  textTransform: "uppercase", color: C.ink2, fontWeight: 500, ...extra,
});

export const GCSS = `
* { box-sizing: border-box; margin: 0; }
/* The site header stays in view, and so does the scale of the chart. A row or a link that
   takes the focus must stop below both. SiteHeader measures --header-h. */
html { scroll-behavior: smooth; scroll-padding-top: calc(var(--header-h, 62px) + 60px); -webkit-text-size-adjust: 100%; }
#evidence, #studies, #results { scroll-margin-top: -40px; }
div[role=region] { scroll-padding-top: 40px; }
body { background: ${C.paper}; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; font-family: ${F.sans}; color: ${C.ink}; }
::selection { background: ${C.ink}; color: ${C.paper}; }
a { color: inherit; text-decoration: none; }
button { font: inherit; }
:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.field { font-size: 13.5px; }
.view-switch:focus-visible { position: relative; z-index: 1; }
.sort-field:has(select:focus-visible) { outline: 2px solid ${C.accent}; outline-offset: 2px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.text-link { color: ${C.accent}; text-decoration: underline; text-underline-offset: 2px; }
::-webkit-scrollbar { width: 9px; height: 9px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #8F8A81; border-radius: 5px; border: 2px solid ${C.paper}; }
@keyframes fadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.no-entry, .no-entry * { animation: none !important; }
.site-title { font-size: 19.5px; }
.chart-scale { position: sticky; top: var(--header-h, 62px); z-index: 20; background: ${C.paperHi}; }
.chart-row { cursor: pointer; }
.chart-row:focus-visible, .result-row:focus-visible { outline-offset: -2px; }
svg[data-layout] { display: block; overflow: visible; }
.result-row { display: grid; grid-template-columns: minmax(0, 330px) minmax(0, 1fr) 168px; column-gap: 18px; align-items: stretch; width: 100%; text-align: left; background: none; border: none; border-left: 3px solid transparent; padding: 0 16px 0 13px; cursor: pointer; }
.result-row:hover { background: ${C.paperDeep}; }
.result-row[aria-current] { background: ${C.accentSoft}; border-left-color: ${C.accent}; }
.card-link::after { content: ""; position: absolute; inset: 0; }
.hover-row:hover { background: ${C.paperDeep} !important; }
.est-table th:first-child { position: sticky; left: 0; box-shadow: 1px 0 0 ${C.ruleSoft}; }
.est-table thead th:first-child { z-index: 3 !important; }
.est-table tbody th { z-index: 1; background: ${C.paperHi}; }
.est-table tr.hover-row:hover th { background: ${C.paperDeep}; }
.est-table tbody th a:hover, .study-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.filter-panel { position: fixed; inset: 0; width: 100vw; max-width: none; height: 100vh; height: 100dvh; max-height: none; margin: 0; padding: 0; border: none; background: ${C.paper}; color: ${C.ink}; }
.filter-panel[open] { display: flex; flex-direction: column; }
@media (max-width: 1000px) {
  .hero-grid { grid-template-columns: 1fr !important; gap: 28px !important; }
  .hero-pooled { border-left: none !important; padding-left: 0 !important; border-top: 1px solid ${C.rule}; padding-top: 22px !important; }
  .stats-band { grid-template-columns: 1fr 1fr !important; }
  .stats-band > div { border-bottom: 1px solid ${C.ruleSoft}; }
  .grid-cards { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)) !important; }
  .footer-grid { grid-template-columns: 1fr !important; gap: 28px !important; }
  .notes-band { grid-template-columns: 1fr !important; }
  .facts-grid { grid-template-columns: 1fr !important; }
}
/* The name of a result goes above its axis. */
@media (max-width: 860px) {
  .result-row { grid-template-columns: minmax(0, 1fr) 168px; column-gap: 14px; padding: 8px 12px 6px 9px; }
  .result-row > .result-name { grid-column: 1 / -1; padding: 0 0 2px; }
}
@media (max-width: 620px) {
  .wrap { padding-left: 18px !important; padding-right: 18px !important; }
  .grid-cards { grid-template-columns: 1fr 1fr !important; gap: 10px !important; }
  /* The search box above the results stays under the header. */
  #results { scroll-margin-top: -50px; }
  /* An iPhone zooms into a field with smaller text. */
  .field { font-size: 16px; }
  /* The site name and the menu share one line. The name of the open page is not in the menu. */
  .site-title { font-size: 18px; }
  .nav-links > [aria-current] { display: none !important; }
  .est-table th:first-child { min-width: 150px !important; width: 150px; max-width: 150px; }
  .result-row { grid-template-columns: minmax(0, 1fr) 48px; }
}
@media (max-width: 460px) {
  .grid-cards { grid-template-columns: 1fr !important; }
}
/* The name and the menu stay on one line, also before the web fonts load. */
@media (max-width: 370px) {
  .site-title { font-size: 16.5px; }
}
@media (max-width: 350px) {
  .site-glyph { display: none !important; }
}
/* On a phone on its side the header would cover a sixth of the window. It stays above the
   window until a link in it takes the focus. */
@media (max-height: 480px) {
  html { --header-h: 0px !important; }
  .site-header { top: -120px !important; }
  .site-header:focus-within { top: 0 !important; }
}
/* Windows high contrast. The chart keeps its own colors, and a pressed button stays visible. */
@media (forced-colors: active) {
  .plot-scroll, .result-chart { forced-color-adjust: none; background: #fff; color: ${C.ink}; }
  button[aria-pressed="true"] { forced-color-adjust: none; background: Highlight !important; color: HighlightText !important; border-color: Highlight !important; outline-color: CanvasText !important; }
  button[aria-pressed="true"] * { color: HighlightText !important; }
  .site-glyph { forced-color-adjust: none; background: #fff; }
  .plain-tabs button[aria-pressed="false"], .nav-links > :not([aria-current]) { border-bottom-color: Canvas !important; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
@media print {
  * { print-color-adjust: exact; -webkit-print-color-adjust: exact; animation: none !important; }
  .site-header { position: static !important; }
  .chart-scale { position: relative !important; top: 0 !important; }
  .no-print, .site-header nav { display: none !important; }
  [role=region][aria-label^="Estimates table"] { max-height: none !important; overflow: visible !important; border: 0 !important; }
  .est-table { min-width: 0 !important; }
  .est-table th, .est-table td { position: static !important; white-space: normal !important; min-width: 0 !important; padding: 4px 6px !important; }
  .est-table thead { display: table-header-group; }
  .est-table tr, [data-paper-key], .result-row, .plot-scroll, .section-head { break-inside: avoid; }
  .section-head, h3 { break-after: avoid; }
  .plot-scroll { zoom: 0.82; }
}
`;

// The average, the intervals, the filters, the search, and the BibTeX entries are computed
// in src/shared.mjs, so that the smoke tests exercise the exact production logic.

// ────────────────────────────────────────────────────────────────────────────
// Atoms
// ────────────────────────────────────────────────────────────────────────────

// True while the window matches a CSS media query.
function useMediaQuery(query) {
  const list = useMemo(() => window.matchMedia(query), [query]);
  const subscribe = useCallback((notify) => {
    list.addEventListener("change", notify);
    return () => list.removeEventListener("change", notify);
  }, [list]);
  return useSyncExternalStore(subscribe, () => list.matches);
}
const PHONE = "(max-width: 620px)";

// The width of an element in px, measured before the browser paints.
function useWidth(initial) {
  const [element, setElement] = useState(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    if (!element) return undefined;
    const read = () => setWidth(Math.floor(element.clientWidth));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width];
}

// A small store for this tab: the place on the page before a reload, and the last view of
// the home page for the links on the About page. A browser can refuse it.
const session = {
  get(key) {
    try { return JSON.parse(window.sessionStorage.getItem(`atlas:${key}`)); } catch { return null; }
  },
  set(key, value) {
    try { window.sessionStorage.setItem(`atlas:${key}`, JSON.stringify(value)); } catch { /* The page works without it. */ }
  },
};

// The links of the page open in place. A click with Ctrl, Cmd, Shift, Alt or another mouse
// button keeps its normal effect, for example a new tab.
const inPlace = (open) => (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  open(event.currentTarget);
};

// Wordmark glyph: a miniature forest plot
function Glyph({ size = 26, color = C.ink }) {
  return (
    <svg className="site-glyph" width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" style={{ display: "block", flexShrink: 0 }}>
      <line x1="3" y1="6" x2="17" y2="6" stroke={color} strokeWidth="1.6" />
      <rect x="8" y="3.9" width="4.2" height="4.2" fill={color} />
      <line x1="8" y1="13" x2="24" y2="13" stroke={color} strokeWidth="1.6" />
      <rect x="14.5" y="10.9" width="4.2" height="4.2" fill={color} />
      <polygon points="13,18.5 17.5,21.5 13,24.5 8.5,21.5" fill={C.accent} />
    </svg>
  );
}

function DoubleRule({ style = {} }) {
  return (
    <div style={style} aria-hidden="true">
      <div style={{ height: 2, background: C.ink }} />
      <div style={{ height: 3 }} />
      <div style={{ height: 1, background: C.ink }} />
    </div>
  );
}

function SectionHead({ index, title, sub, right }) {
  return (
    <div className="section-head" style={{ marginBottom: 22 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
          <span style={{ fontFamily: F.mono, fontSize: 12, color: C.accent, fontWeight: 600, letterSpacing: "0.1em" }}>{index}</span>
          <h2 style={{ fontFamily: F.serif, fontSize: 30, fontWeight: 600, letterSpacing: "-0.01em", color: C.ink, lineHeight: 1.15 }}>{title}</h2>
        </div>
        {right}
      </div>
      {sub && <p style={{ fontFamily: F.sans, fontSize: 14, color: C.ink2, lineHeight: 1.6, marginTop: 8, maxWidth: 640 }}>{sub}</p>}
      <div style={{ height: 1, background: C.rule, marginTop: 14 }} />
    </div>
  );
}

function GhostBtn({ children, onClick, href, download, title, small }) {
  const [h, setH] = useState(false);
  const style = {
    display: "inline-flex", alignItems: "center", gap: 7,
    padding: small ? "6px 12px" : "9px 16px",
    fontFamily: F.mono, fontSize: small ? 10.5 : 11.5, letterSpacing: "0.08em", textTransform: "uppercase",
    color: h ? C.paper : C.ink, background: h ? C.ink : "transparent",
    border: `1px solid ${C.ink}`, borderRadius: 2, cursor: "pointer",
    transition: "all 0.15s ease", whiteSpace: "nowrap",
  };
  const handlers = { onMouseEnter: () => setH(true), onMouseLeave: () => setH(false), title };
  if (href) return <a href={href} download={download} target={download ? undefined : "_blank"} rel="noreferrer" style={style} {...handlers}>{children}</a>;
  return <button onClick={onClick} style={style} {...handlers}>{children}</button>;
}

function SolidBtn({ children, href, onClick }) {
  const [h, setH] = useState(false);
  const style = {
    display: "inline-flex", alignItems: "center", gap: 7,
    padding: "9px 16px",
    fontFamily: F.mono, fontSize: 11.5, letterSpacing: "0.08em", textTransform: "uppercase",
    color: C.paper, background: h ? C.accent : C.ink,
    border: `1px solid ${h ? C.accent : C.ink}`, borderRadius: 2, cursor: "pointer",
    transition: "all 0.15s ease", whiteSpace: "nowrap",
  };
  const handlers = { onMouseEnter: () => setH(true), onMouseLeave: () => setH(false) };
  if (href) return <a href={href} target="_blank" rel="noreferrer" style={style} {...handlers}>{children}</a>;
  return <button onClick={onClick} style={style} {...handlers}>{children}</button>;
}

// A button that reads as a link, with at least 24 px of height for a finger.
function TextBtn({ children, onClick, style, ...rest }) {
  return (
    <button type="button" className="text-link" onClick={onClick} {...rest} style={{
      background: "none", border: "none", cursor: "pointer", fontFamily: F.sans, fontSize: 13, lineHeight: "18px",
      padding: "4px 0", textAlign: "left", ...style,
    }}>{children}</button>
  );
}

// One choice from a short list, for example the order of the rows.
function PlainTabs({ label, options, value, onChange }) {
  return (
    <div className="plain-tabs" style={{ display: "flex", alignItems: "center", gap: 9 }}>
      <span style={SC({ fontSize: 9.5, color: C.ink3 })}>{label}</span>
      {options.map(([key, name]) => (
        <button key={key} type="button" onClick={() => onChange(key)} aria-pressed={value === key} style={{
          background: "none", border: "none", cursor: "pointer", padding: "5px 0 4px",
          fontFamily: F.mono, fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase",
          color: value === key ? C.ink : C.ink3,
          fontWeight: value === key ? 600 : 400,
          borderBottom: value === key ? `2px solid ${C.ink}` : "2px solid transparent",
        }}>{name}</button>
      ))}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Marker shapes (SVG): one color and shape for each subject
// ────────────────────────────────────────────────────────────────────────────
function Marker({ shape, color, size = 7, cx, cy, opacity = 1 }) {
  const baseProps = { fill: color, stroke: C.paperHi, strokeWidth: 1, opacity };
  const diamond = (reach) => `${cx},${cy - reach} ${cx + reach},${cy} ${cx},${cy + reach} ${cx - reach},${cy}`;
  switch (shape) {
    case "square":
      return <rect x={cx - size * 0.9} y={cy - size * 0.9} width={size * 1.8} height={size * 1.8} {...baseProps} />;
    case "triangle":
      return <polygon points={`${cx},${cy - size * 1.1} ${cx - size},${cy + size * 0.8} ${cx + size},${cy + size * 0.8}`} {...baseProps} />;
    case "diamond":
      return <polygon points={diamond(size * 1.15)} {...baseProps} />;
    case "open-diamond":
      return <polygon points={diamond(size * 1.1)} fill={C.paperHi} stroke={color} strokeWidth={1.7} opacity={opacity} />;
    case "cross":
      return (
        <g opacity={opacity}>
          <line x1={cx - size} y1={cy - size} x2={cx + size} y2={cy + size} stroke={color} strokeWidth={2.2} />
          <line x1={cx - size} y1={cy + size} x2={cx + size} y2={cy - size} stroke={color} strokeWidth={2.2} />
        </g>
      );
    default:
      return <circle cx={cx} cy={cy} r={size} {...baseProps} />;
  }
}

function OverflowArrow({ x, y, direction, color, size = 6, opacity = 1, stroke }) {
  const baseX = x + (direction === "left" ? size : -size);
  return <polygon points={`${x},${y} ${baseX},${y - size * 0.65} ${baseX},${y + size * 0.65}`} fill={color} opacity={opacity} stroke={stroke} strokeWidth={stroke ? 1.5 : 0} />;
}

const domainOf = (estimate) => DOMAIN[estimate.learning_domain] || DOMAIN.Mixed;

function SubjectMark({ subject, dot }) {
  const { symbol, color } = DOMAIN[subject] || DOMAIN.Mixed;
  return (
    <svg width={14} height={14} aria-hidden="true" style={{ display: "block", flexShrink: 0 }}>
      <Marker shape={dot ? "circle" : symbol} color={color} cx={7} cy={7} size={dot ? 3.7 : symbol === "cross" ? 3.8 : 4.7} />
    </svg>
  );
}

// The key of the colors and shapes, with the subjects that the chart shows. The first screen
// draws every estimate as a dot.
function SubjectKey({ subjects, title, dots }) {
  return (
    <span data-testid="subject-key" style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", gap: "4px 17px", fontFamily: F.sans, fontSize: 12.5, color: C.ink2 }}>
      {title && <strong style={{ color: C.ink, fontWeight: 600 }}>{title}</strong>}
      {subjects.map(subject => (
        <span key={subject} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <SubjectMark subject={subject} dot={dots} />{subject}
        </span>
      ))}
    </span>
  );
}

// ─── The axis from −1 to +1 SD ───
const AXIS_TICKS = [-1, -0.5, 0, 0.5, 1];
const tickLabel = (t) => (t === 0 ? "0" : signed(t, 1));
const onAxis = (x) => Math.max(-1, Math.min(1, x));
const percentOnAxis = (x) => `${(onAxis(x) + 1) * 50}%`;

// Width in px of a text, measured on a canvas with the font that the page uses.
let textRuler = null;
const textWidth = (text, font) => {
  if (textRuler === null) textRuler = document.createElement("canvas").getContext("2d") || false;
  if (!textRuler) return text.length * 6.4;
  textRuler.font = font;
  return textRuler.measureText(text).width;
};

// The words at both sides of zero, and the numbers of the axis. `words` holds the pairs from
// the longest to the shortest, and `room` is the width in px for the words on each side.
const SCALE_H = 48;
function ScaleLabels({ words, room }) {
  const hasRoom = ([less, more]) => [`← ${less}`, `${more} →`].every(text => textWidth(text, `600 12.5px ${F.sans}`) <= room);
  const [less, more] = words.find(hasRoom) || words.at(-1);
  const word = { y: 18, fontFamily: F.sans, fontSize: 12.5, fontWeight: 600, fill: C.ink };
  return (
    <svg width="100%" height={SCALE_H} aria-hidden="true" data-testid="scale-words" style={{ display: "block", overflow: "visible" }}>
      <text x="50%" dx={-11} textAnchor="end" {...word}>← {less}</text>
      <text x="50%" dx={11} {...word}>{more} →</text>
      <line x1="50%" x2="50%" y1={6} y2={24} stroke={C.ink3} strokeWidth={1} />
      {AXIS_TICKS.map(t => (
        <React.Fragment key={t}>
          <text x={percentOnAxis(t)} y={37} textAnchor="middle" fontFamily={F.mono} fontSize={11} fontWeight={t === 0 ? 600 : 400} fill={t === 0 ? C.ink : C.ink2}>{tickLabel(t)}</text>
          <line x1={percentOnAxis(t)} x2={percentOnAxis(t)} y1={42} y2={SCALE_H} stroke={C.ink} strokeWidth={1} />
        </React.Fragment>
      ))}
    </svg>
  );
}

// One estimate on the axis: the interval, and the marker. An arrow at the edge stands for
// an effect or an interval that goes beyond the axis. The parent sets the size.
function EffectLine({ estimate, size = 5 }) {
  const { lo, hi } = ciOf(estimate);
  const { color, symbol } = domainOf(estimate);
  const effect = estimate.effect_size_sd;
  const interval = lo != null && hi != null && hi >= -1 && lo <= 1;
  const end = { stroke: color, strokeWidth: 2, opacity: 0.8 };
  // A nested svg takes a position in percent, and its content has px sizes.
  const at = (x, content) => <svg x={percentOnAxis(x)} y="50%" style={{ overflow: "visible" }}>{content}</svg>;
  return (
    <svg width="100%" height="100%" aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      {interval && <line x1={percentOnAxis(lo)} x2={percentOnAxis(hi)} y1="50%" y2="50%" {...end} />}
      {interval && lo >= -1 && at(lo, <line x1={0} x2={0} y1={-4} y2={4} {...end} />)}
      {interval && hi <= 1 && at(hi, <line x1={0} x2={0} y1={-4} y2={4} {...end} />)}
      {lo != null && lo < -1 && effect >= -1 && at(-1, <OverflowArrow x={0} y={0} direction="left" color={color} />)}
      {hi != null && hi > 1 && effect <= 1 && at(1, <OverflowArrow x={0} y={0} direction="right" color={color} />)}
      {Math.abs(effect) > 1
        ? at(effect, <OverflowArrow x={0} y={0} direction={effect < 0 ? "left" : "right"} color={color} size={9} />)
        : at(effect, <Marker shape={symbol} color={color} cx={0} cy={0} size={size} />)}
    </svg>
  );
}
const beyondAxis = (estimate) => {
  const { lo, hi } = ciOf(estimate);
  return Math.abs(estimate.effect_size_sd ?? 0) > 1 || (lo ?? 0) < -1 || (hi ?? 0) > 1;
};
const ARROW_NOTE = "An arrow marks an effect or an interval beyond ±1 SD.";

// ────────────────────────────────────────────────────────────────────────────
// Site header — shared masthead
// active: "learning" | "creativity" | "about"
// onSection: optional in-app section switcher; falls back to hrefs
// homeHref: the address of the home page, which keeps the reader's filters
// ────────────────────────────────────────────────────────────────────────────
function NavItem({ label, badge, href, onClick, isActive }) {
  const [h, setH] = useState(false);
  return (
    <a href={href} onClick={onClick} aria-current={isActive ? "page" : undefined}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{
        fontFamily: F.mono, fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase",
        color: isActive || h ? C.ink : C.ink2, cursor: "pointer", padding: "4px 0",
        borderBottom: isActive ? `2px solid ${C.ink}` : "2px solid transparent",
        transition: "color 0.15s", display: "inline-flex", alignItems: "baseline", gap: 5,
      }}>
      {label}
      {badge && <span style={{ fontSize: 8.5, color: C.accent, letterSpacing: "0.1em", fontWeight: 600 }}>{badge}</span>}
    </a>
  );
}

// A phone that turns on its side, or a window of another width, gives the page a new layout.
// The part of the page that stands just below the header and the scale of the chart then
// stays at that place.
function useHeldPlace(header) {
  useEffect(() => {
    const root = document.documentElement;
    const readingLine = () => Math.max(0, header.current.getBoundingClientRect().bottom) + SCALE_H + 12;
    let width = root.clientWidth, held = [], timer = 0;
    const itemAt = (line) => {
      // The item of the last look stays while it stands at the line. In a row of cards, a
      // second turn then leads back to the same card.
      const last = held[0]?.element, box = last?.getBoundingClientRect();
      if (box && box.height < 600 && box.top < line + 70 && box.bottom > line) return last;
      // The middle of the window can fall between two cards. A card stands 60 px left of it.
      const hits = [0, 14, 28, 42, 56, 70].map(step => document.elementFromPoint(width / 2 - 60, line + step)).filter(Boolean)
        .map(hit => hit.closest("[data-estimate-id], [data-paper-key], [data-result-id]") || hit);
      return hits.find(hit => hit.getBoundingClientRect().height < 600) || hits[0];
    };
    const note = () => {
      if (timer || root.clientWidth !== width) return;
      const line = readingLine();
      const item = window.scrollY > 0 ? itemAt(line) : null;
      // The item, and the section around it for a layout without this item. `gap` is the space
      // between the line and the box, and `part` is the position of the line inside the box.
      held = [item, item?.closest("main [id]")].filter(Boolean).map(element => {
        const box = element.getBoundingClientRect();
        return { element, gap: Math.max(0, box.top - line), part: Math.max(0, line - box.top) / (box.height || 1) };
      });
    };
    const release = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = 0;
      note();
    };
    const watch = new ResizeObserver(() => {
      if (root.clientWidth === width && !timer) {
        note();
        return;
      }
      width = root.clientWidth;
      const { element, gap, part } = held.find(place => place.element.isConnected) || {};
      if (element) {
        const box = element.getBoundingClientRect();
        window.scrollBy({ top: box.top + part * box.height - gap - readingLine(), behavior: "instant" });
      }
      // The new layout comes in steps, because the chart first measures its room. The page holds
      // the place for 0.6 seconds after the last step, or until the reader touches it.
      clearTimeout(timer);
      timer = setTimeout(release, 600);
    });
    watch.observe(root);
    window.addEventListener("scroll", note, { passive: true });
    const inputs = ["pointerdown", "wheel", "keydown"];
    for (const name of inputs) window.addEventListener(name, release, { passive: true });
    return () => {
      clearTimeout(timer);
      watch.disconnect();
      window.removeEventListener("scroll", note);
      for (const name of inputs) window.removeEventListener(name, release);
    };
  }, [header]);
}

function SiteHeader({ active, onSection, homeHref }) {
  const base = import.meta.env.BASE_URL;
  const ref = useRef(null);
  useHeldPlace(ref);
  // The chart scale and the scroll positions start below the header (see GCSS). Round
  // down, so that no row shows between the header and the scale.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const read = () => root.style.setProperty("--header-h", `${Math.floor(ref.current.getBoundingClientRect().height)}px`);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const go = (id) => (onSection ? inPlace(() => onSection(id)) : undefined);

  return (
    <header ref={ref} className="site-header" style={{ position: "sticky", top: 0, zIndex: 100, background: C.paper }}>
      <div className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "0 28px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px 10px", padding: "15px 0 13px", flexWrap: "wrap" }}>
          <a
            href={homeHref || base}
            onClick={go("learning")}
            style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer" }}
          >
            <Glyph size={25} />
            <span className="site-title" style={{ fontFamily: F.serif, fontWeight: 650, letterSpacing: "-0.012em", lineHeight: "25px", color: C.ink }}>
              The AI <span style={{ fontStyle: "italic", fontWeight: 500 }}>&amp;</span> Human Skill Atlas
            </span>
          </a>
          <nav aria-label="Pages" className="nav-links" style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <NavItem label="Learning" href={homeHref || base} onClick={go("learning")} isActive={active === "learning"} />
            {SHOW_CREATIVITY && <NavItem label="Creativity" badge="β" href={`${base}?section=creativity`} onClick={go("creativity")} isActive={active === "creativity"} />}
            <NavItem label="About" href={`${base}about/`} isActive={active === "about"} />
          </nav>
        </div>
        <DoubleRule />
      </div>
    </header>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// First screen: the average, and every estimate on one axis
// ────────────────────────────────────────────────────────────────────────────
const STRIP_TOP = 24;

function StripPlot({ estimates, pooled, height = 116 }) {
  const [ref, width] = useWidth(1084);
  const axisY = height - 26;
  const xScale = (x) => (onAxis(x) + 1) / 2 * width;
  const room = axisY - STRIP_TOP - 20;
  const [less, more] = DIRECTION_WORDS.ai_vs_bau[0];
  const word = { y: 12, fontFamily: F.sans, fontSize: 12.5, fontWeight: 600, fill: C.ink };
  // The name of the average stands below its diamond, between the two nearest numbers.
  const nameX = () => {
    const before = Math.min(0.5, Math.floor(onAxis(pooled.mean) * 2) / 2);
    const room = (tick) => (textWidth(tickLabel(tick), `10.5px ${F.mono}`) + textWidth("Average", `600 11px ${F.sans}`)) / 2 + 9;
    return Math.min(xScale(before + 0.5) - room(before + 0.5), Math.max(xScale(before) + room(before), xScale(pooled.mean)));
  };

  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={width} height={height} style={{ display: "block", overflow: "visible" }} aria-hidden="true">
        <text x={xScale(0) - 11} textAnchor="end" {...word}>← {less}</text>
        <text x={xScale(0) + 11} {...word}>{more} →</text>
        <line x1={xScale(0)} y1={1} x2={xScale(0)} y2={axisY} stroke={C.ink3} strokeWidth={1} />
        {/* A fixed vertical shift (golden-ratio sequence) keeps the dots apart. */}
        {estimates.filter(e => e.effect_size_sd != null).map((e, i) => {
          const { color } = domainOf(e);
          const x = xScale(e.effect_size_sd);
          const y = axisY - 14 - ((i * 0.618034) % 1) * room;
          return (
            <g key={e.estimate_id} style={{ animation: `fadeIn 0.5s ease ${Math.min(i * 0.012, 0.7)}s both` }}>
              {Math.abs(e.effect_size_sd) > 1
                ? <OverflowArrow x={x} y={y} direction={e.effect_size_sd < 0 ? "left" : "right"} color={color} size={8} />
                : <Marker shape="circle" color={color} cx={x} cy={y} size={3.7} opacity={0.88} />}
            </g>
          );
        })}
        {/* The average, as a diamond on the axis. Its width is the 95% interval. */}
        {pooled && (
          <>
            <polygon
              points={`${xScale(pooled.mean)},${axisY - 7} ${xScale(pooled.hi)},${axisY} ${xScale(pooled.mean)},${axisY + 7} ${xScale(pooled.lo)},${axisY}`}
              fill={C.accent}
            />
            <text data-strip-average x={nameX()} y={axisY + 18} textAnchor="middle" fontFamily={F.sans} fontSize={11} fontWeight={600} fill={C.ink}>Average</text>
          </>
        )}
        <line x1={0} y1={axisY} x2={width} y2={axisY} stroke={C.ink} strokeWidth={1} />
        {AXIS_TICKS.map(t => (
          <g key={t}>
            <line x1={xScale(t)} y1={axisY} x2={xScale(t)} y2={axisY + 5} stroke={C.ink} strokeWidth={1} />
            <text x={xScale(t)} y={axisY + 18} textAnchor={{ "-1": "start", 1: "end" }[t] || "middle"} fontFamily={F.mono} fontSize={10.5} fill={C.ink2}>{tickLabel(t)}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function Hero({ papers, estimates, defaultEstimates, pooled }) {
  // A study without a stated country adds no location. England is part of the UK.
  const nCountries = new Set(papers.map(knownCountry).filter(Boolean).map(country => (country === "England" ? "UK" : country))).size;
  const nStandardized = estimates.filter(e => Number.isFinite(e.effect_size_sd)).length;

  const stat = (label, value) => (
    <div key={label} data-stat={label} style={{ padding: "16px 22px 15px", borderRight: `1px solid ${C.ruleSoft}` }}>
      <div style={{ fontFamily: F.serif, fontSize: 31, fontWeight: 650, lineHeight: 1, color: C.ink, letterSpacing: "-0.01em" }}>{value}</div>
      <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), marginTop: 6 }}>{label}</div>
    </div>
  );

  return (
    <section style={{ paddingTop: 52, paddingBottom: 8 }}>
      <div style={{ animation: "fadeUp 0.5s cubic-bezier(.22,1,.36,1) both" }}>
        <div style={SC({ fontSize: 10.5, color: C.ink3 })}>
          Last updated · {releaseMonth()}
        </div>
      </div>

      <div className="hero-grid" style={{
        display: "grid", gridTemplateColumns: "1fr 320px", gap: 56,
        alignItems: "start", marginTop: 18,
      }}>
        {/* Left: the question */}
        <h1 style={{
          fontFamily: F.serif, fontWeight: 650, color: C.ink,
          fontSize: "clamp(34px, 4.6vw, 52px)", lineHeight: 1.08, letterSpacing: "-0.02em",
          animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.05s both",
        }}>
          Does AI hurt or help learning?
        </h1>

        {/* Right: the average */}
        <div className="hero-pooled" style={{
          borderLeft: `1px solid ${C.rule}`, paddingLeft: 32,
          animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.18s both",
        }}>
          <div style={SC({ fontSize: 10, color: C.ink3 })}>Pooled learning effect</div>
          {pooled ? (
            <>
              <div style={{
                fontFamily: F.serif, fontSize: 64, fontWeight: 650, lineHeight: 1,
                color: C.accent, marginTop: 10, letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
              }}>
                {fmtSD(pooled.mean)}
                <span style={{ fontSize: 19, color: C.ink3, fontWeight: 500, marginLeft: 8, letterSpacing: 0 }}>SD</span>
              </div>
              <div style={{ fontFamily: F.mono, fontSize: 12.5, color: C.ink2, marginTop: 10 }}>
                95% CI {fmtCI(pooled.lo, pooled.hi)}
              </div>
              <p style={{ fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.6, color: C.ink3, marginTop: 12 }}>
                Average of {pooled.k} studies (random effects). Students, AI compared with no AI
                (business as usual), learning tested without AI.
              </p>
            </>
          ) : (
            <div style={{ fontFamily: F.mono, fontSize: 13, color: C.ink3, marginTop: 12 }}>—</div>
          )}
        </div>
      </div>

      {/* Strip plot */}
      <div style={{ marginTop: 36, animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.24s both" }}>
        <p style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), lineHeight: 1.6, marginBottom: 6 }}>
          Each dot is one estimate from a student sample · effect on learning, in standard deviations
          {defaultEstimates.some(e => Math.abs(e.effect_size_sd) > 1) && " · arrows are estimates beyond ±1"}
        </p>
        <div style={{ marginBottom: 18 }}><SubjectKey dots subjects={domainsIn(defaultEstimates.filter(e => e.effect_size_sd != null))} /></div>
        <StripPlot estimates={defaultEstimates} pooled={pooled} />
      </div>

      {/* Stats band */}
      <div className="stats-band" style={{
        display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
        border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi,
        marginTop: 36, overflow: "hidden",
        animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.3s both",
      }}>
        {stat("Studies", fmt(papers.length))}
        {stat("Estimate records", fmt(estimates.length))}
        {stat("Standardized effects", fmt(nStandardized))}
        {stat("Study locations", fmt(nCountries))}
      </div>
      <p style={{ fontSize: 11.5, color: C.ink3, lineHeight: 1.6, marginTop: 9 }}>
        The counts cover every record, including subgroups. Of the {fmt(estimates.length)} records, {fmt(nStandardized)} have a standardized effect, and some of these have no confidence interval. Study locations count distinct country and multi-country entries. A study that names no country adds none. The sample of a study can count people, sessions, or other observations, so the atlas does not add the samples together.
      </p>
    </section>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Search
// ────────────────────────────────────────────────────────────────────────────
// The name of a search box that had the focus when it went away.
let leftWithFocus = null;

function SearchBox({ label, placeholder, value, onChange, width = "100%" }) {
  const ref = useRef(null);
  // A phone that turns on its side can get the layout of a wide screen, where another box
  // takes the place of this one. The new box takes over the focus.
  useLayoutEffect(() => {
    const input = ref.current;
    if (leftWithFocus === label) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    }
    return () => {
      if (document.activeElement !== input) return;
      leftWithFocus = label;
      queueMicrotask(() => { leftWithFocus = null; });
    };
  }, [label]);
  // The box shows each letter at once. The results follow when the browser has the time, so a
  // slow phone does not hold back the next letter.
  const [typed, setTyped] = useState("");
  const [waiting, startTransition] = useTransition();
  const text = waiting ? typed : value;
  const type = (next) => {
    setTyped(next);
    startTransition(() => onChange(next));
  };
  return (
    <span style={{ position: "relative", display: "block", width, maxWidth: "100%" }}>
      <input
        ref={ref} className="field" type="text" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
        placeholder={placeholder} aria-label={label} value={text}
        onChange={(event) => type(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape" && text) { event.preventDefault(); type(""); } }}
        style={{
          width: "100%", background: C.paperHi, border: `1px solid ${C.ink3}`, borderRadius: 2,
          padding: "8px 34px 8px 11px", fontFamily: F.sans, color: C.ink,
        }}
      />
      {text && (
        <button type="button" aria-label="Clear the search" onClick={() => { type(""); ref.current?.focus(); }} style={{
          position: "absolute", right: 1, top: 1, bottom: 1, width: 34, background: "none", border: "none", cursor: "pointer",
          fontFamily: F.sans, fontSize: 18, lineHeight: 1, color: C.ink2,
        }}>×</button>
      )}
    </span>
  );
}

// The studies that match the search, as links. A study that the other filters hide has its
// own group, so that a search never says that the atlas lacks a study that it has.
const MATCHES_SHOWN = 6;
const searchSummary = (query, inView, outside) => {
  const total = inView.length + outside.length;
  if (total === 0) return `No study in the atlas matches “${query.trim()}”.`;
  return `${nStudies(total)} in the atlas ${total === 1 ? "matches" : "match"}${
    outside.length === 0 ? "." : inView.length ? `, ${outside.length} of them outside the current filters.`
      : total === 1 ? ". It is outside the current filters." : ". All are outside the current filters."}`;
};
function SearchMatches({ query, inView, outside, hrefOf, onOpen, onShowAll }) {
  if (searchWords(query).length === 0) return null;
  const group = (papers, title, more) => papers.length > 0 && (
    <div style={{ marginTop: 9 }}>
      {title && <p style={{ fontFamily: F.sans, fontSize: 12.5, fontWeight: 600, color: C.ink }}>{title} ({papers.length})</p>}
      <ul style={{ listStyle: "none", padding: 0 }}>
        {papers.slice(0, MATCHES_SHOWN).map(paper => (
          <li key={paper.paper_key} data-match-key={paper.paper_key}>
            <a className="study-link" href={hrefOf(paper)} onClick={inPlace(element => onOpen(paper, element))}
              style={{ display: "block", padding: "4px 0", fontFamily: F.sans, fontSize: 13, lineHeight: 1.45, color: C.ink2 }}>
              <span style={{ color: C.accent, fontWeight: 600 }}>{paper.authors_short} ({paper.year})</span> {paper.title}
            </a>
          </li>
        ))}
      </ul>
      {papers.length > MATCHES_SHOWN && more}
    </div>
  );
  return (
    <div data-testid="search-matches">
      <p style={{ fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.5, color: C.ink2, marginTop: 7 }}>{searchSummary(query, inView, outside)}</p>
      {group(inView, outside.length ? "In your selection" : null,
        <a href="#studies" className="text-link" style={{ fontSize: 13, display: "inline-block", padding: "4px 0" }}>See all {inView.length} in the list of studies</a>)}
      {group(outside, "In the atlas, outside the current filters",
        <TextBtn onClick={onShowAll}>See all {outside.length} in the list of studies</TextBtn>)}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Filters. A group is { name, title, options, pick }, and an option is
// { value, label, active, studies, color }. `studies` is the number of studies with
// this option under the other filters.
// ────────────────────────────────────────────────────────────────────────────
function OptionButton({ option, onPick, large }) {
  const [h, setH] = useState(false);
  const { label, active, color, studies } = option;
  return (
    <button
      type="button"
      onClick={() => onPick(option.value)}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      aria-pressed={active}
      title={nStudies(studies)}
      style={{
        padding: large ? "0 14px" : "5px 10px", minHeight: large ? 44 : 0,
        fontSize: large ? 14 : 12.5, lineHeight: large ? 1.25 : "17px", fontFamily: F.sans,
        fontWeight: active ? 600 : 400, textAlign: "left",
        background: active ? (color || C.ink) : (h ? C.paperDeep : "transparent"),
        color: active ? C.paper : (studies === 0 ? C.ink3 : C.ink),
        border: `1px solid ${active ? (color || C.ink) : C.rule}`,
        borderRadius: 2, cursor: "pointer", transition: "background 0.13s",
      }}
    >
      {label}
      <span aria-hidden="true" style={{ marginLeft: 6, fontSize: large ? 12.5 : 11.5, fontWeight: 400, color: active ? "rgba(255,255,255,0.8)" : C.ink3 }}>{studies}</span>
    </button>
  );
}

// The buttons of the creativity page
function Chip({ label, active, onClick, color }) {
  const [h, setH] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      aria-pressed={active}
      style={{
        padding: "5px 11px",
        fontSize: 11, fontFamily: F.mono, letterSpacing: "0.04em",
        fontWeight: active ? 600 : 400,
        background: active ? (color || C.ink) : (h ? C.paperDeep : "transparent"),
        color: active ? C.paper : (h ? C.ink : C.ink2),
        border: `1px solid ${active ? (color || C.ink) : C.rule}`,
        borderRadius: 2, cursor: "pointer",
        transition: "all 0.13s", whiteSpace: "nowrap",
      }}
    >
      {label}
    </button>
  );
}

const groupProps = (group) => ({ role: "group", "aria-label": `Filter: ${group.title}`, "data-filter": group.name });

function FilterRow({ title, children, last, ...rest }) {
  return (
    <div {...rest} style={{
      display: "grid", gridTemplateColumns: "148px minmax(0, 1fr)", gap: 14, alignItems: "baseline",
      padding: "10px 0", borderBottom: last ? "none" : `1px solid ${C.ruleSoft}`,
    }}>
      <span style={{ fontFamily: F.sans, fontSize: 12.5, fontWeight: 600, lineHeight: 1.35, color: C.ink }}>{title}</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>{children}</div>
    </div>
  );
}

// The filters on a wide screen: one box above the chart.
function FilterBox({ groups, nActive, onClear, children }) {
  return (
    <div className="no-print" data-testid="filter-box" style={{
      border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi, padding: "4px 20px", marginBottom: 20,
    }}>
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, flexWrap: "wrap",
        padding: "10px 0 8px", borderBottom: `1px solid ${C.ruleSoft}`,
      }}>
        <h3 style={SC({ fontSize: 10, color: C.ink })}>Filter the studies</h3>
        <span style={{ display: "inline-flex", alignItems: "baseline", gap: 18, flexWrap: "wrap" }}>
          <span style={{ fontFamily: F.sans, fontSize: 12, color: C.ink3 }}>The number beside a choice counts its studies.</span>
          {nActive > 0 && <TextBtn onClick={onClear} style={{ fontSize: 12.5 }}>Clear all ({nActive})</TextBtn>}
        </span>
      </div>
      <FilterRow title="Search"><div style={{ width: "100%" }}>{children}</div></FilterRow>
      {groups.map((group, i) => (
        <FilterRow key={group.name} title={group.title} last={i === groups.length - 1} {...groupProps(group)}>
          {group.options.map(option => <OptionButton key={option.value} option={option} onPick={group.pick} />)}
        </FilterRow>
      ))}
    </div>
  );
}

// The filters on a phone: a panel over the whole screen. The first two groups are open, and
// each other group is one line with its present choice.
const OPEN_GROUPS = 2;
function FilterPanel({ groups, found, nActive, onClear, onClose, onShow }) {
  const ref = useRef(null);
  const [opened, setOpened] = useState(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const root = document.documentElement;
    // A modal dialog keeps the focus and the Escape key, and gives the focus back when it
    // closes. The page behind it stays still.
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = "";
      if (dialog.close) dialog.close();
    };
  }, []);
  const chips = (group) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {group.options.map(option => <OptionButton key={option.value} option={option} onPick={group.pick} large />)}
    </div>
  );
  const title = { fontFamily: F.sans, fontSize: 14, fontWeight: 600, color: C.ink };
  return (
    <dialog ref={ref} className="filter-panel" aria-labelledby="filter-panel-title" data-testid="filter-panel"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClose={(event) => { if (!event.currentTarget.open) onClose(); }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 6px 6px 18px", borderBottom: `2px solid ${C.ink}` }}>
        <h2 id="filter-panel-title" style={{ fontFamily: F.serif, fontSize: 20, fontWeight: 650, lineHeight: 1.2 }}>Filter the studies</h2>
        <button type="button" aria-label="Close the filters" onClick={onClose} style={{
          width: 44, height: 44, background: "none", border: "none", cursor: "pointer", fontFamily: F.sans, fontSize: 24, lineHeight: 1, color: C.ink,
        }}>×</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: "0 18px 18px" }}>
        <p style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.5, color: C.ink2, padding: "12px 0 0" }}>The number beside a choice counts its studies.</p>
        {groups.slice(0, OPEN_GROUPS).map(group => (
          <div key={group.name} {...groupProps(group)} style={{ padding: "13px 0 16px", borderBottom: `1px solid ${C.rule}` }}>
            <p style={{ ...title, marginBottom: 9 }}>{group.title}</p>
            {chips(group)}
          </div>
        ))}
        {groups.slice(OPEN_GROUPS).map(group => {
          const isOpen = opened === group.name;
          return (
            <div key={group.name} {...groupProps(group)} style={{ borderBottom: `1px solid ${C.rule}` }}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpened(isOpen ? null : group.name)} style={{
                ...title, width: "100%", minHeight: 48, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16,
                background: "none", border: "none", cursor: "pointer", padding: "7px 0", textAlign: "left",
              }}>
                <span style={{ flexShrink: 0 }}>{group.title}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 400, color: C.ink2, textAlign: "right", lineHeight: 1.3 }}>
                  {group.options.filter(option => option.active).map(option => option.label).join(", ")}
                  <span aria-hidden="true" style={{ display: "inline-block", transform: isOpen ? "rotate(90deg)" : "none", fontSize: 17 }}>›</span>
                </span>
              </button>
              {isOpen && <div style={{ padding: "2px 0 16px" }}>{chips(group)}</div>}
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "10px 18px calc(10px + env(safe-area-inset-bottom))", borderTop: `1px solid ${C.rule}`, background: C.paper }}>
        <TextBtn onClick={onClear} disabled={nActive === 0} style={{ fontSize: 14, minHeight: 44, color: nActive ? C.accent : C.ink3, flexShrink: 0 }}>Clear all</TextBtn>
        <button type="button" onClick={onShow} style={{
          flex: 1, minHeight: 48, background: C.ink, color: C.paper, border: "none", borderRadius: 2, cursor: "pointer",
          fontFamily: F.sans, fontSize: 15, fontWeight: 600,
        }}>Show {nStudies(found)}</button>
        {/* A status inside the button would take the name of the button away. */}
        <span role="status" className="sr-only">{nStudies(found)}</span>
      </div>
    </dialog>
  );
}

// The chart or the table
function ViewSwitch({ view, onChange, large }) {
  return (
    <div role="group" aria-label="View" style={{ display: "flex", border: `1px solid ${C.ink}`, borderRadius: 2, flexShrink: 0 }}>
      {[["chart", "Chart"], ["table", "Table"]].map(([key, label]) => (
        <button key={key} type="button" className="view-switch" onClick={() => onChange(key)} aria-pressed={view === key} style={{
          ...(large
            ? { width: 80, minHeight: 42, fontFamily: F.sans, fontSize: 14 }
            : { padding: "7px 18px", fontFamily: F.mono, fontSize: 10.5, letterSpacing: "0.1em", textTransform: "uppercase" }),
          background: view === key ? C.ink : "transparent", color: view === key ? C.paper : C.ink,
          border: "none", cursor: "pointer", fontWeight: view === key ? 600 : 400, transition: "background 0.13s",
        }}>{label}</button>
      ))}
    </div>
  );
}

// The controls above the chart on a phone: the filters, the view, the present choices, and
// the number of studies.
function PhoneControls({ choices, found, onOpenFilters, onClear, view, onView, plotSort, onPlotSort }) {
  const button = { fontFamily: F.sans, fontSize: 14, fontWeight: 600, borderRadius: 2, cursor: "pointer" };
  return (
    <div className="no-print">
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" aria-haspopup="dialog" onClick={onOpenFilters} style={{
          ...button, flex: 1, minHeight: 44, padding: "0 14px", textAlign: "left", background: "transparent", color: C.ink, border: `1px solid ${C.ink}`,
        }}>Filters{choices.length > 0 ? ` · ${choices.length}` : ""}</button>
        <ViewSwitch view={view} onChange={onView} large />
      </div>
      {choices.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 9 }}>
          {choices.map(choice => (
            <button key={choice.key} type="button" onClick={choice.remove} aria-label={`Remove ${choice.label}`} style={{
              ...button, minHeight: 36, padding: "6px 11px", fontSize: 13, textAlign: "left", background: C.ink, color: C.paper, border: `1px solid ${C.ink}`,
            }}>{choice.label}{"\u00A0"}<span aria-hidden="true" style={{ marginLeft: 3 }}>×</span></button>
          ))}
          <TextBtn onClick={onClear} style={{ minHeight: 36, padding: "0 4px" }}>Clear all</TextBtn>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, minHeight: 40, marginTop: 6 }}>
        <p style={{ fontFamily: F.sans, fontSize: 14, fontWeight: 600 }}>{found} of {PAPERS_RAW.length} studies</p>
        {view === "chart" && (
          <label className="sort-field" style={{ position: "relative", display: "inline-flex", alignItems: "center", minHeight: 40, fontFamily: F.sans, fontSize: 13.5, color: C.ink2, textDecoration: "underline", textUnderlineOffset: 3 }}>
            Sort: {PLOT_SORTS.find(([key]) => key === plotSort)[1].toLowerCase()}
            {/* The list of the phone opens on a tap. Its own text is invisible. */}
            <select aria-label="Sort the chart" value={plotSort} onChange={(event) => onPlotSort(event.target.value)}
              style={{ position: "absolute", inset: 0, width: "100%", opacity: 0, fontSize: 16, cursor: "pointer" }}>
              {PLOT_SORTS.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
const PLOT_SORTS = [["effect", "Effect"], ["precision", "Precision"], ["year", "Year"]];
const CARD_SORTS = [["effect", "Effect"], ["year", "Year"], ["author", "Author"]];

// A view with no estimates. Each button removes one choice and says how many studies return.
function NothingMatches({ message, choices = [], onClear, children }) {
  return (
    <div style={{
      padding: "48px 20px", textAlign: "center", color: C.ink2, fontFamily: F.sans, fontSize: 14, lineHeight: 1.6,
      background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2,
    }}>
      <p>{message}</p>
      {children}
      {choices.length > 0 && (
        <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "8px 10px", marginTop: 14 }}>
          {choices.map(choice => (
            <button key={choice.key} type="button" onClick={choice.remove} style={{
              padding: "8px 13px", minHeight: 36, fontFamily: F.sans, fontSize: 13, color: C.ink, background: "transparent",
              border: `1px solid ${C.ink}`, borderRadius: 2, cursor: "pointer",
            }}>Remove {choice.label.startsWith("“") ? choice.label : `“${choice.label}”`} to see {nStudies(choice.studies)}</button>
          ))}
        </div>
      )}
      {onClear && <TextBtn onClick={onClear} style={{ marginTop: 12 }}>Show the default view</TextBtn>}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Forest plot — the centerpiece
// ────────────────────────────────────────────────────────────────────────────
const MIN_PLOT_W = 280;      // the narrowest plot; a narrower box scrolls sideways
const ZEBRA = "#F7F6F3";     // every second row
const ROW_HOVER = "#EDEBE6"; // the row under the pointer

// How to read the chart, with the key of its colors and shapes. A phone shows one line that
// opens, so that the chart starts higher.
function ReadingNote({ comparisonType, sampleMode, subjects, phone }) {
  const people = sampleMode === "students" ? "students’" : "participants’";
  const measure = {
    ai_vs_bau: `how much AI changed the ${people} scores`, ai_design: "the difference in scores between two versions of an AI tool",
  }[comparisonType] || "the difference in scores between the two groups";
  const text = `Each row is one result. The marker shows ${measure}, in standard deviations. The line is the 95% confidence interval: if it crosses 0, the effect is not clear. A larger marker means a more precise estimate.${
    comparisonType === "ai_design" ? " Each study has its own two versions, and its page describes them." : ""}`;
  const title = "How to read the chart";
  const key = <SubjectKey title="Subject" subjects={subjects} />;
  if (phone) {
    return (
      <details className="reading-note" style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.55, color: C.ink2, marginBottom: 8 }}>
        <summary style={{ cursor: "pointer", padding: "7px 0", color: C.accent }}>{title}</summary>
        <p style={{ margin: "2px 0 8px" }}>{text}</p>
        {key}
      </details>
    );
  }
  return (
    <div className="reading-note" style={{ marginBottom: 12 }}>
      <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.55, color: C.ink2, maxWidth: 800, marginBottom: 7 }}>
        <strong style={{ color: C.ink, fontWeight: 600 }}>{title}.</strong> {text}
      </p>
      {key}
    </div>
  );
}

// What the chart says in place of an average when fewer than three studies can enter it.
const noAverage = (estimates) => {
  const k = aggregateByStudy(estimates).length, inChart = countStudies(estimates.filter(isPlottableEstimate));
  return k === 0 ? "No study in this view can enter an average"
    : `Too few studies for an average (${k < inChart ? `only ${k} of ${inChart} can enter it` : nStudies(k)})`;
};

// A row label on at most two lines of at most lineChars characters. The last line leaves
// tagChars characters free for the tag of the row.
const twoLines = (label, lineChars, tagChars) => {
  if (label.length <= lineChars - tagChars) return [label];
  const oneLine = label.length <= lineChars;
  let at = label.lastIndexOf(" ", oneLine ? label.length : lineChars);
  if (oneLine ? at < 0 : at < lineChars * 0.5) at = lineChars;
  const rest = label.slice(at).trimStart();
  return rest ? [label.slice(0, at).trimEnd(), cutAtWord(rest, lineChars - tagChars)] : [label];
};

// The tag of a result measured with AI in use, and of a result whose paper does not say if
// students could use AI. The label does not repeat the first one.
const tagOf = (e) => (e.outcome_with_ai ? " · with AI" : testNotStated(e) ? " · AI not stated" : "");
const ROW_FONT = 12;
const rowWidth = (text) => textWidth(text, `600 ${ROW_FONT}px ${F.sans}`);
// The plot has this text in the font of its rows, and hides it.
const RULER_TEXT = "The quick brown fox jumps over the lazy dog";
const withoutTag = (e) => (e.outcome_with_ai ? { ...e, study_label: fullStudyLabel(e).replace(/\s*\(with AI\)$/i, "") } : e);

// The row labels of a plot, cut so that none is wider than `space` px in the real font. The
// limit starts from the average letter width and goes down until no label is too wide and
// no two rows read the same. Stacked rows may use two lines. A tag takes its space from the
// label of its own row. When no limit keeps all rows apart, the longest labels that have
// room stay.
function fitRowLabels(rows, stacked, space) {
  const labeled = rows.map(withoutTag);
  const tags = rows.map(tagOf);
  const tagWidths = tags.map(tag => (tag ? rowWidth(tag) : 0));
  let chars = Math.min(70, Math.floor(space / 5.6)), longest = null;
  for (;;) {
    const limits = tags.map(tag => Math.max(12, (stacked ? 2 * chars - 20 : chars) - tag.length));
    const labels = chartRowLabels(labeled, limits);
    const lines = labels.map((label, i) => (stacked ? twoLines(label, chars, tags[i].length) : [label]));
    // The width at the weight of the row under the pointer, which is the widest.
    const fits = lines.every((pair, i) => pair.every((line, k) =>
      rowWidth(line) + (k === pair.length - 1 ? tagWidths[i] : 0) <= space));
    const distinct = new Set(lines.map((pair, i) => pair.join(" ") + tags[i])).size === lines.length;
    if (fits && distinct) return lines;
    if (fits) longest ??= lines;
    if (chars <= 16) return longest ?? lines;
    chars -= 1;
  }
}

// What a screen reader says for a row.
const spokenRow = (e) => {
  const { lo, hi } = ciOf(e);
  return [
    fullStudyLabel(e), e.learning_domain, `${fmtEffect(e)} SD`,
    lo != null && hi != null ? `95% confidence interval ${fmtLimit(lo)} to ${fmtLimit(hi)}` : null,
    testMark(e),
  ].filter(Boolean).join(", ");
};

function ForestPlot({ estimates, onOpen, hrefOf, sortMode = "effect", comparisonType, withAI, children }) {
  // The row under the pointer or with the focus, and the space around it for its card.
  const [hovered, setHovered] = useState(null);
  const clipId = `forest-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // The plot is as wide as its box, so that it needs no sideways scrolling on a
  // tablet or a phone.
  const [setBox, boxW] = useWidth(() => Math.min(1082, Math.max(MIN_PLOT_W, window.innerWidth - 58)));
  const width = Math.max(MIN_PLOT_W, boxW);
  // The width of the hidden text changes when a web font arrives after the first render, and
  // when the reader sets wider letters in the browser. The canvas does not know these letters.
  const [setRuler, rulerW] = useWidth(() => Math.floor(rowWidth(RULER_TEXT)));
  const canvasW = rowWidth(RULER_TEXT);
  const widerLetters = rulerW > canvasW + 1 ? rulerW / canvasW : 1;
  // The hover card's height depends on its text. Measure it before the browser
  // paints, so that the card can go above a row when the space below the row is too small.
  const cardRef = useRef(null);
  const [cardH, setCardH] = useState(215);
  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  }, [hovered]);
  // The Escape key closes the card of a row that keeps the pointer or the focus.
  useEffect(() => {
    if (!hovered) return undefined;
    const close = (event) => { if (event.key === "Escape") setHovered(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [hovered]);
  const show = (id, x, y) => (event) => {
    const rowY = event.currentTarget.ownerSVGElement.getBoundingClientRect().top + y;
    const covered = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) + SCALE_H;
    setHovered({ id, x, y, below: window.innerHeight - rowY, above: rowY - (covered || 0) });
  };

  const plotted = estimates.filter(isPlottableEstimate).map(e => {
    const { lo, hi } = ciOf(e);
    return { ...e, ci_lo: lo, ci_hi: hi, poolable: isPoolableEstimate(e) };
  });
  const yearOf = (e) => PAPER_BY_KEY.get(e.paper_key)?.year || 0;
  const sorted = [...plotted].sort((a, b) => {
    if (sortMode === "precision") return (a.se ?? Infinity) - (b.se ?? Infinity);
    if (sortMode === "year") return yearOf(b) - yearOf(a) || b.effect_size_sd - a.effect_size_sd;
    return b.effect_size_sd - a.effect_size_sd;
  });

  const average = pooledAverage(plotted);

  // Precision-weighted marker sizes. Effects on a different scale and rows without a
  // standard error get one fixed size.
  const precision = plotted.filter(e => e.poolable).map(e => 1 / e.se);
  const wLo = Math.min(...precision), wHi = Math.max(...precision);
  const sizeOf = (e) => {
    if (!e.poolable) return 4.2;
    if (wHi === wLo) return 5;
    return 3.4 + 3.6 * ((1 / e.se - wLo) / (wHi - wLo));
  };

  // Layout. A wide plot has three columns: label, interval, value. Below 900 px a
  // row has no room for a readable label next to its interval, so the label goes
  // on its own line above the interval and may take two lines.
  const stacked = width < 900;
  const labelW = stacked ? 0 : 380;
  const valueW = stacked ? 0 : 64;
  const padL = stacked ? 22 : 6, padR = stacked ? 22 : 8;
  const textL = 12, textR = stacked ? 12 : padR;
  const lineH = 15;
  // A stacked label shares its first line with the value at the right end of the row.
  const labelSpace = (stacked ? width - textL - textR - 52 : labelW - 6 - 8) / widerLetters;
  // Measure and cut the labels again only when the rows, the space or the letters change.
  const rowKey = sorted.map(e => e.estimate_id).join("|");
  const labelLines = useMemo(() => fitRowLabels(sorted, stacked, labelSpace), [rowKey, stacked, labelSpace, rulerW]);
  const rowHeights = labelLines.map(lines => (stacked ? 43 + lineH * (lines.length - 1) : 26));

  // The first row is the average. Its interval moves to a second line where one line is too narrow.
  const averageText = average ? `Average of ${average.k} studies` : noAverage(plotted);
  const averageCI = average ? `95% CI ${fmtCI(average.lo, average.hi)}` : "";
  const averageLines = !average ? (rowWidth(averageText) <= labelSpace + (stacked ? 52 / widerLetters : 0) ? [averageText] : averageText.split(/ (?=\()/))
    : rowWidth(`${averageText}, ${averageCI}`) <= labelSpace ? [`${averageText}, ${averageCI}`] : [`${averageText},`, averageCI];
  const averageH = !average ? 34 + lineH * (averageLines.length - 1) : stacked ? 56 + lineH * (averageLines.length - 1) : 48;

  const rowTops = [];
  rowHeights.reduce((top, height) => { rowTops.push(top); return top + height; }, averageH);
  const rowsH = rowHeights.reduce((sum, height) => sum + height, 0);
  const axisTop = averageH + rowsH;
  const totalH = axisTop + 52;
  const plotX = labelW + padL;
  const plotW = width - labelW - valueW - padL - padR;
  const xScale = (x) => plotX + (x + 1) / 2 * plotW;
  // The line of a row's interval and marker.
  const yScale = (i) => (stacked ? rowTops[i] + rowHeights[i] - 12 : rowTops[i] + rowHeights[i] / 2);
  const clip = `url(#${clipId})`;
  const columnName = { fontFamily: F.sans, fontSize: 11.5, color: C.ink2, position: "absolute", top: 7, lineHeight: "16px" };

  if (plotted.length === 0) return children;

  return (
    <div style={{ position: "relative", background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
      {/* The box scrolls sideways only on a screen narrower than the smallest plot. */}
      <div ref={setBox} className="plot-scroll" style={{ overflowX: boxW < MIN_PLOT_W ? "auto" : "visible" }}>
        <div className="chart-scale" style={{ width, height: SCALE_H + 1, borderBottom: `1px solid ${C.ink}`, borderRadius: 2 }}>
          {!stacked && <span style={{ ...columnName, right: width - labelW + 6 }}>Study and outcome</span>}
          {!stacked && <span style={{ ...columnName, right: textR }}>Effect (SD)</span>}
          <div style={{ position: "absolute", left: plotX, width: plotW, top: 0 }}>
            <ScaleLabels words={directionWords(comparisonType, withAI)} room={(plotW / 2 - (stacked ? 1 : 17)) / widerLetters} />
          </div>
        </div>
        <div style={{ position: "relative", width }}>
          <div aria-hidden="true" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", visibility: "hidden" }}>
            <span ref={setRuler} style={{ display: "inline-block", whiteSpace: "nowrap", font: `600 ${ROW_FONT}px ${F.sans}` }}>{RULER_TEXT}</span>
          </div>
          <svg width={width} height={totalH} role="group" aria-label="Forest plot of learning effects" data-layout={stacked ? "stacked" : "columns"}>
            <defs>
              <clipPath id={clipId}>
                <rect x={xScale(-1)} y={0} width={plotW} height={axisTop} />
              </clipPath>
            </defs>

            {/* Zebra striping across the full row (label, plot, value) */}
            {sorted.map((_e, i) => i % 2 === 1 && (
              <rect key={`zebra-${i}`} x={0} y={rowTops[i]} width={width} height={rowHeights[i]} fill={ZEBRA} />
            ))}

            {/* The interval of the average, as a band across the rows */}
            {average && (
              <rect
                x={xScale(average.lo)} y={averageH}
                width={Math.max(0, xScale(average.hi) - xScale(average.lo))} height={rowsH}
                fill={C.accent} opacity={0.07} clipPath={clip}
              />
            )}

            {/* Gridlines, the zero line, and the line of the average */}
            {AXIS_TICKS.filter(t => t !== 0).map(t => (
              <line key={`g-${t}`} x1={xScale(t)} y1={0} x2={xScale(t)} y2={axisTop} stroke={C.ruleSoft} strokeWidth={1} />
            ))}
            <line x1={xScale(0)} y1={0} x2={xScale(0)} y2={axisTop} stroke={C.ink3} strokeWidth={1} />
            {average && (
              <line x1={xScale(average.mean)} y1={0} x2={xScale(average.mean)} y2={axisTop} stroke={C.accent} strokeWidth={1} opacity={0.5} clipPath={clip} />
            )}

            {/* The average: first in the drawing and first for a screen reader */}
            {(() => {
              const cy = stacked ? averageH - 20 : 20;
              const textY = stacked ? 17 : cy + 4;
              const spoken = average ? `${averageText}: ${fmtSD(average.mean)} SD, ${averageCI}` : averageText;
              return (
                <g role="img" aria-label={spoken} data-average={average ? average.k : "none"}>
                  <title>{spoken}</title>
                  {stacked && <rect x={0} y={0} width={width} height={average ? averageH - 32 : averageH - 6} fill={C.paperHi} />}
                  {averageLines.map((line, k) => (
                    <text key={k} x={stacked ? textL : labelW - 6} y={textY + lineH * k} fontSize={ROW_FONT} fontFamily={F.sans}
                      fontWeight={600} fill={average ? C.ink : C.ink2} textAnchor={stacked ? "start" : "end"}>{line}</text>
                  ))}
                  {average && (
                    <>
                      <g clipPath={clip}>
                        <polygon
                          points={`${xScale(average.lo)},${cy} ${xScale(average.mean)},${cy - 9} ${xScale(average.hi)},${cy} ${xScale(average.mean)},${cy + 9}`}
                          fill={C.accent}
                        />
                        {average.lo < -1 && <OverflowArrow x={xScale(-1)} y={cy} direction="left" color={C.accent} size={9} stroke={C.paper} />}
                        {average.hi > 1 && <OverflowArrow x={xScale(1)} y={cy} direction="right" color={C.accent} size={9} stroke={C.paper} />}
                      </g>
                      <text x={width - textR} y={textY} fontSize={ROW_FONT} fontFamily={F.mono} fill={C.ink} fontWeight={600} textAnchor="end">
                        {fmtSD(average.mean)}
                      </text>
                    </>
                  )}
                  <line x1={0} y1={averageH - 4} x2={width} y2={averageH - 4} stroke={C.rule} strokeWidth={1} />
                </g>
              );
            })()}

            {/* Rows: each one is a link to its study */}
            {sorted.map((e, i) => {
              const { color, symbol } = domainOf(e);
              const cx = xScale(onAxis(e.effect_size_sd));
              const cy = yScale(i);
              const loCut = e.ci_lo < -1, hiCut = e.ci_hi > 1;
              const intervalVisible = e.ci_hi >= -1 && e.ci_lo <= 1;
              const pointOutside = Math.abs(e.effect_size_sd) > 1;
              const loX = xScale(onAxis(e.ci_lo)), hiX = xScale(onAxis(e.ci_hi));
              const isHl = hovered?.id === e.estimate_id;
              const top = rowTops[i], rowH = rowHeights[i];
              const textY = stacked ? top + 16 : cy + 4;
              const background = isHl ? ROW_HOVER : "transparent";
              const label = { fontSize: ROW_FONT, fontFamily: F.sans, fill: isHl ? C.ink : C.ink2, fontWeight: isHl ? 600 : 400 };
              const interval = { stroke: color, strokeWidth: 2, opacity: 0.8 };
              const lines = labelLines[i];
              const paper = PAPER_BY_KEY.get(e.paper_key);
              const enter = show(e.estimate_id, cx, cy);

              return (
                <a key={e.estimate_id} className="chart-row"
                  href={hrefOf(paper, e.estimate_id)}
                  onClick={inPlace(element => onOpen(paper, element, e.estimate_id))}
                  onMouseEnter={enter} onMouseLeave={() => setHovered(null)}
                  onFocus={enter} onBlur={() => setHovered(null)}
                  aria-label={spokenRow(e)}
                  data-estimate-id={e.estimate_id}
                >
                  <rect x={0} y={top} width={width} height={rowH} fill={background} />
                  {/* Stacked rows: a strip under the label hides the gridlines there. */}
                  {stacked && <rect x={0} y={top} width={width} height={rowH - 24} fill={isHl ? ROW_HOVER : (i % 2 === 1 ? ZEBRA : C.paperHi)} />}
                  {lines.map((line, k) => (
                    <text key={k} data-row-label={k} x={stacked ? textL : labelW - 6} y={textY + lineH * k} textAnchor={stacked ? "start" : "end"} {...label}>
                      {line}
                      {tagOf(e) && k === lines.length - 1 && <tspan fill={C.accent} fontWeight={600}>{tagOf(e)}</tspan>}
                    </text>
                  ))}
                  <g clipPath={clip}>
                    {/* An interval that ends beyond the axis has an arrow in place of its end mark. */}
                    {intervalVisible && <line x1={loX} y1={cy} x2={hiX} y2={cy} {...interval} />}
                    {intervalVisible && !loCut && <line x1={loX} y1={cy - 4} x2={loX} y2={cy + 4} {...interval} />}
                    {intervalVisible && !hiCut && <line x1={hiX} y1={cy - 4} x2={hiX} y2={cy + 4} {...interval} />}
                    {loCut && <OverflowArrow x={xScale(-1)} y={cy} direction="left" color={color} opacity={0.8} />}
                    {hiCut && <OverflowArrow x={xScale(1)} y={cy} direction="right" color={color} opacity={0.8} />}
                    {pointOutside
                      ? <OverflowArrow x={cx} y={cy} direction={e.effect_size_sd < -1 ? "left" : "right"} color={color} size={isHl ? 10 : 8} />
                      : <Marker shape={symbol} color={color} size={isHl ? sizeOf(e) + 1.2 : sizeOf(e)} cx={cx} cy={cy} opacity={e.poolable ? 1 : 0.65} />}
                  </g>
                  <text x={width - textR} y={textY} fontSize={ROW_FONT} fontFamily={F.mono} fill={C.ink} fontWeight={isHl ? 600 : 500} textAnchor="end">
                    {fmtSD(e.effect_size_sd)}
                  </text>
                </a>
              );
            })}

            {/* X axis */}
            <g aria-hidden="true">
              <line x1={plotX} y1={axisTop + 8} x2={plotX + plotW} y2={axisTop + 8} stroke={C.ink} strokeWidth={1} />
              {AXIS_TICKS.map(t => (
                <g key={`t-${t}`}>
                  <line x1={xScale(t)} y1={axisTop + 8} x2={xScale(t)} y2={axisTop + 13} stroke={C.ink} strokeWidth={1} />
                  <text x={xScale(t)} y={axisTop + 26} fontSize={11} fontFamily={F.mono} fill={C.ink2} textAnchor="middle">{tickLabel(t)}</text>
                </g>
              ))}
              <text x={plotX + plotW / 2} y={axisTop + 44} fontSize={11.5} fontFamily={F.sans} fill={C.ink2} textAnchor="middle">
                {withAI ? (width < 460 ? "Effect, in standard deviations" : "Effect on learning or performance, in standard deviations") : "Effect on learning, in standard deviations"}
              </text>
            </g>
          </svg>

          {/* Hover card. Not on a touch screen: a tap opens the study, and the card would cover the rows below. */}
          {CAN_HOVER && hovered && (() => {
            const e = plotted.find(x => x.estimate_id === hovered.id);
            if (!e) return null;
            const paper = PAPER_BY_KEY.get(e.paper_key);
            const cardW = 268;
            const left = Math.max(8, Math.min(hovered.x + 16, width - cardW - 12));
            // Below the row when the card has room there, in the plot and in the window. Above
            // the row when only the space above is large enough. Below in all other cases.
            const roomBelow = hovered.y + 14 + cardH + 10 <= totalH && hovered.below >= 14 + cardH;
            const roomAbove = hovered.y - cardH - 6 >= 0 && hovered.above >= cardH + 6;
            const top = roomBelow || !roomAbove ? hovered.y + 14 : hovered.y - cardH - 6;
            const row = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, padding: "7px 14px", borderTop: `1px solid ${C.ruleSoft}` };
            const name = { fontFamily: F.sans, fontSize: 11.5, color: C.ink3, flexShrink: 0 };
            const value = { fontFamily: F.mono, fontSize: 12, color: C.ink, fontWeight: 500, textAlign: "right", minWidth: 0, overflowWrap: "anywhere" };
            return (
              <div ref={cardRef} data-testid="estimate-hover-card" style={{
                position: "absolute", left, top, width: cardW, zIndex: 50,
                background: C.paperHi, border: `1px solid ${C.ink}`, borderRadius: 2,
                boxShadow: "4px 4px 0 rgba(26,23,19,0.12)", pointerEvents: "none",
                animation: "fadeIn 0.12s ease both",
              }}>
                <div style={{ padding: "10px 14px 9px" }}>
                  <div style={{ fontFamily: F.serif, fontSize: 14.5, fontWeight: 650, color: C.ink, lineHeight: 1.2 }}>
                    {paper.authors_short} ({paper.year})
                  </div>
                  {/* The card is a preview: it shows at most three lines of the outcome text.
                      The study page has the full text and the estimation method. */}
                  <div style={{
                    fontFamily: F.sans, fontSize: 11.5, color: C.ink2, marginTop: 3, lineHeight: 1.4,
                    display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: "3", overflow: "hidden",
                  }}>
                    {e.outcome}
                  </div>
                  {testMark(e) && <div style={{ fontFamily: F.sans, fontSize: 11.5, fontWeight: 600, color: C.accent, marginTop: 4 }}>{testMark(e)}</div>}
                </div>
                <div style={row}>
                  <span style={name}>Effect size</span>
                  <span style={{ ...value, fontWeight: 600 }}>{fmtEffect(e)} SD</span>
                </div>
                <div style={row}>
                  <span style={name}>95% CI</span>
                  <span style={value}>{fmtCI(e.ci_lo, e.ci_hi)}</span>
                </div>
                <div style={row}>
                  <span style={name}>Sample</span>
                  <span style={{ ...value, fontSize: 11, maxWidth: "70%" }}>{estimateSample(e, paper)}</span>
                </div>
                {e.estimand && (
                  <div style={row}>
                    <span style={name}>Estimand</span>
                    <span style={{ ...value, fontSize: 11 }}>{e.estimand}</span>
                  </div>
                )}
                <div style={row}>
                  <span style={{ ...name, display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 1, minWidth: 0 }}>
                    <SubjectMark subject={e.learning_domain} />
                    {e.learning_domain} · {e.outcome_timing}
                  </span>
                  <span style={{ ...name, fontStyle: "italic", whiteSpace: "nowrap" }}>click to open</span>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Estimates table
// ────────────────────────────────────────────────────────────────────────────
const TABLE_W = 1040; // the narrowest table; a narrower box scrolls sideways

function EstimatesTable({ estimates, onOpen, hrefOf }) {
  const [setBox, boxW] = useWidth(TABLE_W);
  const sorted = [...estimates].sort((a, b) => (b.effect_size_sd ?? -999) - (a.effect_size_sd ?? -999));
  // No two rows read the same, also when a study has two results for one outcome.
  const labels = chartRowLabels(sorted.map(withoutTag), 76);

  const th = {
    ...SC({ fontSize: 10, color: C.ink2, letterSpacing: "0.1em" }),
    textAlign: "left", verticalAlign: "bottom", padding: "11px 12px",
    background: C.paperDeep, borderBottom: `1px solid ${C.rule}`,
    position: "sticky", top: 0, zIndex: 2, whiteSpace: "nowrap",
  };
  const td = {
    fontSize: 12.5, padding: "10px 12px", borderBottom: `1px solid ${C.ruleSoft}`,
    fontFamily: F.sans, color: C.ink, verticalAlign: "top", textAlign: "left", fontWeight: 400,
  };
  const num = { fontFamily: F.mono, textAlign: "right", fontVariantNumeric: "tabular-nums" };

  return (
    <>
      {boxW < TABLE_W && <p className="no-print" style={{ fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.6, color: C.ink2, marginBottom: 8 }}>Scroll the table sideways to see the sample, outcome, and time of the test.</p>}
      <div ref={setBox} role="region" aria-label="Estimates table" tabIndex={0} style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2, overflow: "auto", maxHeight: 720 }}>
        {/* The Study column stays in view while the table scrolls sideways (see GCSS). */}
        <table className="est-table" style={{ width: "100%", minWidth: TABLE_W, borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr>
              <th scope="col" style={th}>Study</th>
              <th scope="col" style={{ ...th, textAlign: "right" }}>Effect (SD)</th>
              <th scope="col" style={{ ...th, textAlign: "right" }}>SE</th>
              <th scope="col" style={{ ...th, textAlign: "right" }}>95% CI</th>
              <th scope="col" style={{ ...th, textAlign: "right" }}>Estimate sample</th>
              <th scope="col" style={th}>Subject</th>
              <th scope="col" style={th}>Outcome</th>
              <th scope="col" style={{ ...th, whiteSpace: "normal" }}>Time of the test</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((e, i) => {
              const paper = PAPER_BY_KEY.get(e.paper_key);
              const { lo, hi } = ciOf(e);
              const open = (element) => onOpen(paper, element, e.estimate_id);
              return (
                <tr key={e.estimate_id} className="hover-row"
                  data-estimate-id={e.estimate_id}
                  // A click anywhere on the row opens the study. Text that the reader marks to
                  // copy it stays marked.
                  onClick={(event) => {
                    if (event.defaultPrevented || event.target.closest("a") || window.getSelection()?.toString()) return;
                    open(event.currentTarget);
                  }}
                  style={{ cursor: "pointer", background: "transparent", transition: "background 0.1s" }}
                >
                  <th scope="row" style={{ ...td, minWidth: 190 }}>
                    <a href={hrefOf(paper, e.estimate_id)} onClick={inPlace(open)} style={{ fontWeight: 500 }}>{labels[i]}</a>
                    {testMark(e) && <span style={{ display: "block", fontSize: 11.5, color: C.accent, marginTop: 2 }}>{testMark(e)}</span>}
                  </th>
                  <td style={{ ...td, ...num, fontWeight: 600 }}>{fmtSD(e.effect_size_sd)}</td>
                  <td style={{ ...td, ...num, color: C.ink2 }}>{fmtSE(e.se)}</td>
                  <td style={{ ...td, ...num, color: C.ink2, whiteSpace: "nowrap" }}>{fmtCI(lo, hi)}</td>
                  <td style={{ ...td, ...num, color: C.ink2, minWidth: 145, fontSize: 11.5 }}><SampleText>{estimateSample(e, paper)}</SampleText></td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><SubjectMark subject={e.learning_domain} />{e.learning_domain}</span>
                  </td>
                  {/* Three lines at most, or one long outcome text makes its row several times taller
                      than the others. The study page has the full text. */}
                  <td style={{ ...td, color: C.ink2, maxWidth: 300, minWidth: 200, fontSize: 12 }}>
                    <div title={e.outcome} style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: "3", overflow: "hidden" }}>{e.outcome}</div>
                  </td>
                  <td style={{ ...td, color: C.ink2, fontSize: 12, whiteSpace: "nowrap" }}>{e.outcome_timing}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Study card — typographic, no photography
// ────────────────────────────────────────────────────────────────────────────
function EffectBar({ value, color }) {
  if (value == null) return <div style={{ height: 3, background: C.ruleSoft, borderRadius: 1 }} />;
  const center = 50;
  const pct = Math.min(Math.abs(value) * 50, 50);
  const left = value >= 0 ? center : center - pct;
  return (
    <div style={{ position: "relative", height: 4, background: C.ruleSoft, borderRadius: 1, overflow: "visible" }}>
      <div style={{ position: "absolute", left: "50%", top: -2, width: 1, height: 8, background: C.ink3 }} />
      <div style={{ position: "absolute", top: 0, left: `${left}%`, height: 4, width: `${pct}%`, background: color, borderRadius: 1 }} />
    </div>
  );
}

// `stats` summarizes the study's estimates in the current view. A card outside the filters
// has none, and shows no effect.
function StudyCard({ paper, href, onOpen, idx, stats }) {
  const [h, setH] = useState(false);
  const effect = stats?.mean ?? null;
  const subject = stats?.domains.length ? stats.domains.join(" / ") : paper.learning_domain_primary || "Mixed";
  const { color } = DOMAIN[subject] || DOMAIN.Mixed;
  const small = { fontFamily: F.sans, fontSize: 11.5, lineHeight: 1.45, color: C.ink2 };

  return (
    <div
      data-paper-key={paper.paper_key}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      style={{
        position: "relative",
        background: C.paperHi,
        borderLeft: `1px solid ${h ? C.ink : C.rule}`,
        borderRight: `1px solid ${h ? C.ink : C.rule}`,
        borderBottom: `1px solid ${h ? C.ink : C.rule}`,
        borderTop: `3px solid ${color}`,
        borderRadius: 2,
        transition: "all 0.15s ease",
        transform: h ? "translateY(-3px)" : "none",
        boxShadow: h ? "5px 5px 0 rgba(26,23,19,0.1)" : "none",
        animation: `fadeUp 0.4s cubic-bezier(.22,1,.36,1) ${Math.min(idx * 0.025, 0.4)}s both`,
        display: "flex", flexDirection: "column",
        padding: "14px 16px 14px",
        minHeight: stats ? 188 : 0,
      }}
    >
      <div style={{ ...small, display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
        <span style={{ color, fontWeight: 600 }}>{subject}</span>
        {knownCountry(paper) && <span style={{ textAlign: "right" }}>{knownCountry(paper)}</span>}
      </div>
      <h3 style={{
        fontFamily: F.serif, fontSize: 16, fontWeight: 600, lineHeight: 1.28, color: C.ink,
        display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden",
        marginBottom: 7, letterSpacing: "-0.005em",
      }}>
        {/* The link covers the whole card (see GCSS). */}
        <a className="card-link" href={href} onClick={inPlace(element => onOpen(paper, element))}>{paper.title}</a>
      </h3>
      <div style={{ ...small, marginBottom: stats ? 12 : 0 }}>
        {paper.authors_short} ({paper.year})
      </div>
      {stats && (
        <div style={{ marginTop: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, marginBottom: 6 }}>
            {/* The count has its own line, or a narrow card breaks between the number and its unit. */}
            <span style={{ ...small, minWidth: 0 }}>
              <span style={{ display: "block" }}>{paper.population_category}</span>
              <span data-study-sample style={{ display: "block" }}>{studySample(paper)}</span>
            </span>
            <span style={{
              fontSize: 13, fontFamily: F.mono, fontWeight: 600, flexShrink: 0, whiteSpace: "nowrap",
              color: effect == null ? C.ink3 : C.ink,
            }}>
              {/* A study with no standardized effect in this view shows a dash and no unit. */}
              {effect == null
                ? <span role="img" aria-label="Standardized effect unavailable" title="Standardized effect unavailable">—</span>
                : <>{fmtSD(effect)} <span style={{ fontSize: 11, color: C.ink3, fontWeight: 400 }}>SD</span></>}
            </span>
          </div>
          <EffectBar value={effect} color={color} />
        </div>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Inclusion criteria + paper suggestion band
// ────────────────────────────────────────────────────────────────────────────
const SUGGEST_MAILTO = "mailto:learning_study@middlebury.edu?subject=The%20AI%20and%20Human%20Skill%20Atlas%20%E2%80%94%20paper%20suggestion&body=Citation%20(or%20link%2FPDF)%3A%20%0ANotes%20(optional)%3A%20";

function NotesBand() {
  const cell = { padding: "20px 24px" };
  return (
    <div className="notes-band no-print" style={{
      display: "grid", gridTemplateColumns: "1fr 1fr",
      border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi,
      marginTop: 28, overflow: "hidden",
    }}>
      <div style={{ ...cell, borderRight: `1px solid ${C.ruleSoft}` }}>
        <div style={{ ...SC({ fontSize: 9.5, color: C.accent }), marginBottom: 9 }}>Inclusion criteria</div>
        <p style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.62, color: C.ink2 }}>
          Studies enter the atlas if they <strong style={{ color: C.ink }}>randomly assign</strong> access
          to AI, with a comparison group that works without AI or with a different AI configuration,
          and report at least <strong style={{ color: C.ink }}>50 participants</strong>. A study without
          random assignment also qualifies if it relies on plausibly exogenous variation in access to AI.
          Inclusion never depends on what a study found.
        </p>
      </div>
      <div style={cell}>
        <div style={{ ...SC({ fontSize: 9.5, color: C.accent }), marginBottom: 9 }}>Suggest a paper</div>
        <p style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.62, color: C.ink2 }}>
          Know of a study we missed? Send the paper or citation to{" "}
          <a href={SUGGEST_MAILTO} style={{ color: C.ink, fontWeight: 600, borderBottom: `1px solid ${C.ink}` }}>
            learning_study@middlebury.edu
          </a>{" "}and it will be reviewed against the criteria.
        </p>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Footer
// ────────────────────────────────────────────────────────────────────────────
const BIBTEX_SITE = `@misc{reyes_atlas_ai_human_skill,
  title  = {{The AI and Human Skill Atlas}},
  author = {Reyes, Germán},
  year   = {${RELEASE.date.slice(0, 4)}},
  url    = {https://aiskillatlas.org/},
  note   = {Data release ${RELEASE.id}, ${RELEASE.date}}
}`;

// homeHref: the address of the home page with the reader's filters.
function Footer({ homeHref }) {
  const base = import.meta.env.BASE_URL;
  const home = homeHref || base;
  return (
    <footer style={{ marginTop: 72 }}>
      <div className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "0 28px 56px" }}>
        <DoubleRule style={{ marginBottom: 28 }} />
        <div className="footer-grid no-print" style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: 44 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
              <Glyph size={20} />
              <span style={{ fontFamily: F.serif, fontSize: 15.5, fontWeight: 650 }}>The AI <span style={{ fontStyle: "italic", fontWeight: 500 }}>&</span> Human Skill Atlas</span>
            </div>
            <p style={{ fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.65, color: C.ink2, maxWidth: 330 }}>
              The atlas collects randomized and observational studies of how generative AI
              affects learning. It builds on the meta-analysis in Contractor &amp; Reyes (2026).
            </p>
            <p style={{ fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.65, color: C.ink2, marginTop: 10 }}>
              Built by{" "}
              <a href="https://www.germanr.com" target="_blank" rel="noreferrer" style={{ color: C.ink, fontWeight: 600, borderBottom: `1px solid ${C.ink}` }}>
                Germán Reyes
              </a>, Middlebury College, with research assistance from Nam Nguyen and Wills Erda.
            </p>
          </div>
          <div>
            <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), marginBottom: 12 }}>Cite this resource</div>
            <pre style={{
              fontFamily: F.mono, fontSize: 10.5, color: C.ink2, lineHeight: 1.55,
              background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2,
              padding: "12px 14px", whiteSpace: "pre-wrap", overflow: "auto",
            }}>{BIBTEX_SITE}</pre>
          </div>
          <div>
            <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), marginBottom: 12 }}>Navigate</div>
            {/* Each link is 25 px tall, so that a finger can hit it. The row spacing is unchanged. */}
            <div style={{ display: "flex", flexDirection: "column", margin: "-4px 0" }}>
              {[
                ["The evidence", `${home}#evidence`],
                ["The studies", `${home}#studies`],
                ...(SHOW_CREATIVITY ? [["Creativity (beta)", `${base}?section=creativity`]] : []),
                ["About & methodology", `${base}about/`],
                ["Data releases", `${base}about/#data-releases`],
                ["Suggest a paper", SUGGEST_MAILTO],
              ].map(([label, href]) => (
                <a key={label} href={href} className="study-link" style={{
                  fontFamily: F.sans, fontSize: 12.5, color: C.ink2, lineHeight: "17px",
                  padding: "4px 0", width: "fit-content",
                }}>{label}</a>
              ))}
            </div>
          </div>
        </div>
        <div style={{
          marginTop: 36, paddingTop: 16, borderTop: `1px solid ${C.ruleSoft}`,
          display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10,
        }}>
          <span style={{ ...SC({ fontSize: 9, color: C.ink3 }), overflowWrap: "anywhere" }}>Data release {RELEASE.id} · {releaseDate()}</span>
          <span style={SC({ fontSize: 9, color: C.ink3 })}>aiskillatlas.org</span>
        </div>
      </div>
    </footer>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Study page
// ────────────────────────────────────────────────────────────────────────────
const recordId = (estimate) => `record-${estimate.estimate_id}`;

// The full record of one estimate
function EstimateRow({ est, paper, last }) {
  const hasEffect = Number.isFinite(est.effect_size_sd);
  const { lo: ciLo, hi: ciHi } = ciOf(est);
  return (
    <div id={recordId(est)} tabIndex={-1} data-estimate-id={est.estimate_id} data-has-standardized-effect={hasEffect} style={{ padding: "16px 22px", borderBottom: last ? "none" : `1px solid ${C.ruleSoft}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 18, alignItems: "baseline", marginBottom: 4 }}>
        <h3 style={{ fontFamily: F.sans, fontWeight: 600, fontSize: 13.5, color: C.ink, lineHeight: 1.4 }}>{est.outcome}</h3>
        <div style={{ fontSize: 17, fontWeight: 600, fontFamily: F.mono, whiteSpace: "nowrap", color: hasEffect ? C.ink : C.ink3 }}>
          {fmtEffect(est)} {hasEffect && <span style={{ fontSize: 11, color: C.ink3, fontWeight: 400 }}>SD</span>}
        </div>
      </div>
      <div style={{ fontFamily: F.mono, fontSize: 11, lineHeight: 1.6, color: C.ink3, marginBottom: 12 }}>
        {testMark(est) && <span style={{ color: C.accent, fontWeight: 600 }}>{testMark(est)} · </span>}
        {est.outcome_timing} · <SampleText>{estimateSample(est, paper, FLAG_UNCHECKED)}</SampleText>
        {est.se != null && <span data-statistic="se"> · SE {fmtSE(est.se)}</span>}
        {ciLo != null && ciHi != null && <span data-statistic="ci"> · 95% CI {fmtCI(ciLo, ciHi)}</span>}
      </div>
      {!hasEffect && <p style={{ fontSize: 12, color: C.ink3, marginBottom: 10, lineHeight: 1.5 }}>Standardized effect unavailable. This does not mean the effect is zero.</p>}
      {hasEffect && (ciLo == null || ciHi == null) && <p style={{ fontSize: 12, color: C.ink3, marginBottom: 10, lineHeight: 1.5 }}>Confidence interval unavailable.</p>}
      {/* Number line (only when an SD-unit effect exists) */}
      {hasEffect && (
        <div aria-hidden="true">
          <div style={{ position: "relative", height: 18 }}>
            <div style={{ position: "absolute", left: 0, right: 0, top: 8.5, height: 1, background: C.rule }} />
            <div style={{ position: "absolute", left: "50%", top: 2, width: 1, height: 14, background: C.ink3 }} />
            <EffectLine estimate={est} size={5} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, fontFamily: F.mono, color: C.ink3, marginTop: 2 }}>
            <span>−1.0</span><span>0</span><span>+1.0</span>
          </div>
        </div>
      )}
      {est.treatment && (
        <div style={{ fontSize: 12.5, color: C.ink2, marginTop: 10, lineHeight: 1.55, fontFamily: F.sans }}>
          <span style={{ fontWeight: 600, color: C.ink }}>{est.treatment}</span>
          <span style={{ color: C.ink3 }}> vs. </span>
          <span>{est.control}</span>
        </div>
      )}
      {est.notes && (
        <div style={{ fontSize: 12, color: C.ink3, marginTop: 8, lineHeight: 1.55, fontFamily: F.sans, fontStyle: "italic" }}>
          {est.notes}
        </div>
      )}
      {(est.estimand || est.estimation_method) && (
        <div style={{ display: "flex", gap: 8, marginTop: 9, flexWrap: "wrap", alignItems: "center" }}>
          {est.estimand && (
            <span style={{
              fontSize: 9, fontFamily: F.mono, fontWeight: 600, letterSpacing: "0.1em",
              color: C.ink, border: `1px solid ${C.ink}`, padding: "2px 7px", borderRadius: 2,
              textTransform: "uppercase",
            }} title="Estimand (parameter identified)">{est.estimand}</span>
          )}
          {est.estimation_method && (
            <span style={{ fontSize: 11, fontFamily: F.mono, color: C.ink2 }} title="Estimation method">{est.estimation_method}</span>
          )}
        </div>
      )}
      <SourceDetails metadata={estimateMetadata(est, paper)} />
    </div>
  );
}

function SourceDetails({ metadata }) {
  const { sample, provenance } = metadata;
  const sourceField = (key, fallback) => provenance[key] || provenance.missing_reasons?.[key] || fallback;
  const fields = [
    ["Source document", sourceField("source_document", "Not recorded")],
    ["Document version", sourceField("source_version", "Not verified")],
    ["Source location", sourceField("source_locator", "Not yet reviewed. See the existing coding notes.")],
    ["Extraction date", sourceField("extraction_date", "Not recorded")],
    ["Source review", provenance.review_status === "reviewed" ? `Reviewed (${provenance.review_basis?.replaceAll("_", " ")})` : "Pending primary-source review"],
    ["Metadata check", provenance.review_date ? `${provenance.review_date}${provenance.review_basis === "local_coding" ? " (existing local coding only)" : ""}` : "Not recorded"],
    ["Sample definition", sample.review_status === "reviewed" ? (sample.review_basis === "local_coding" ? "Checked against existing local coding" : "Reviewed against the source") : "Unit and denominator not yet reviewed"],
    ["Treatment count", sample.treatment_n == null ? null : formatSample({ ...sample, n: sample.treatment_n }, FLAG_UNCHECKED)],
    ["Control count", sample.control_n == null ? null : formatSample({ ...sample, n: sample.control_n }, FLAG_UNCHECKED)],
    ["Sample notes", sample.notes],
    ["Derivation / coding notes", sourceField("derivation_notes", null)],
  ].filter(([, value]) => value);
  return (
    <details style={{ marginTop: 13, borderTop: `1px solid ${C.ruleSoft}`, paddingTop: 7, fontSize: 12, lineHeight: 1.6, color: C.ink2 }}>
      {/* The padding makes the summary and the link below 25 px tall, so that a finger can hit them. */}
      <summary style={{ cursor: "pointer", color: C.accent, fontFamily: F.sans, padding: "3px 0" }}>Source, sample, and version details</summary>
      <dl style={{ marginTop: 7, display: "grid", gap: 9 }}>
        {fields.map(([label, value]) => <div key={label}>
          <dt style={{ ...SC({ fontSize: 9 }), marginBottom: 2 }}>{label}</dt>
          <dd style={{ margin: 0, overflowWrap: "anywhere" }}>{value}</dd>
        </div>)}
      </dl>
      {provenance.source_url && <a href={provenance.source_url} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline", display: "inline-block", padding: "3px 0", margin: "6px 0 -3px" }}>Source page ↗</a>}
      <p style={{ marginTop: 10, fontSize: 11 }}>Atlas release {RELEASE.id}. A release date is not the date of the source paper or its extraction.</p>
    </details>
  );
}

function Section({ title, children }) {
  return (
    <section style={{ marginBottom: 34 }}>
      <div className="section-head" style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 12 }}>
        <h2 style={SC({ fontSize: 10.5, color: C.ink2 })}>{title}</h2>
        <span aria-hidden="true" style={{ flex: 1, height: 1, background: C.rule }} />
      </div>
      {children}
    </section>
  );
}

// The main estimates of a study on one axis, above everything else on its page. Each row
// leads to its full record. `marked` is the estimate that the reader opened.
function StudyResults({ paper, rows, marked }) {
  const [setBox, boxW] = useWidth(824);
  // On a narrow page the name of a result stands above its axis. On a phone the interval
  // has no numbers. The axis has the width of its column (see .result-row in GCSS).
  const stacked = useMediaQuery("(max-width: 860px)"), phone = useMediaQuery(PHONE);
  const axisW = boxW - (phone ? 98 : stacked ? 218 : 566);
  const names = useMemo(() => resultLabels(rows), [rows]);
  const status = averageSentence(paper, rows, fmtSD);
  const note = { fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.6, color: C.ink2, marginTop: 9 };
  if (rows.every(e => e.effect_size_sd == null)) {
    return (
      <p style={{ ...note, fontSize: 13.5, marginTop: 0 }}>
        The atlas has no standardized effect for {rows.length === 1 ? "this estimate" : `these ${rows.length} estimates`}. This
        does not mean that the effect is zero. {rows.length === 1
          ? "The estimate record below gives the result that the paper prints."
          : "The estimate records below give the results that the paper prints."}
      </p>
    );
  }
  const types = new Set(rows.map(e => e.comparison_type || "ai_vs_bau"));
  const withAI = rows.filter(e => e.outcome_with_ai), notStated = rows.filter(e => !e.outcome_with_ai && testNotStated(e));
  const withoutAI = rows.filter(e => !testMark(e));
  const words = directionWords(types.size === 1 ? [...types][0] : "several", withoutAI.length < rows.length);
  const groups = [
    { title: withoutAI.length < rows.length ? "Measured without AI (learning)" : null, rows: withoutAI },
    { title: NOT_STATED, rows: notStated },
    { title: `${WITH_AI} (performance, which is not learning)`, rows: withAI },
  ].filter(group => group.rows.length > 0);
  // The record stands far below the results, so it gets its own history entry: Back returns
  // to the row.
  const goTo = (estimate) => {
    const record = document.getElementById(recordId(estimate));
    if (!record) return;
    const { state } = window.history;
    if (state?.record) {
      window.history.replaceState(state, "", `#${record.id}`);
    } else {
      window.history.replaceState({ ...state, place: { ...readPlace(), focus: `[data-result-id="${CSS.escape(estimate.estimate_id)}"]` } }, "");
      window.history.pushState({ inApp: state?.inApp, record: true }, "", `#${record.id}`);
    }
    record.focus({ preventScroll: true });
    record.scrollIntoView();
  };
  // The number at each end of the axis needs a few px outside it.
  const axis = (content, extra) => (
    <span style={{ position: "relative", display: "block", minHeight: stacked ? 22 : 34, margin: stacked ? "0 6px" : 0, ...extra }}>{content}</span>
  );
  return (
    <>
      <div ref={setBox} className="result-chart" data-testid="study-results" style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
        <div className="result-row" aria-hidden="true" style={{ cursor: "default", background: "none", paddingTop: 0, paddingBottom: 0, borderBottom: `1px solid ${C.ink}` }}>
          <span className="result-name" style={{ padding: 0 }} />
          {axis(<ScaleLabels words={words} room={axisW / 2 + (stacked ? 1 : 19)} />, { minHeight: SCALE_H })}
          <span />
        </div>
        {groups.map(group => (
          <React.Fragment key={group.title || "all"}>
            {group.title && <h3 style={{ fontFamily: F.sans, fontSize: 12.5, fontWeight: 600, lineHeight: 1.4, color: C.ink, background: C.paperDeep, padding: "5px 16px" }}>{group.title}</h3>}
            {group.rows.map((e) => {
              const { name, detail } = names[rows.indexOf(e)];
              const { lo, hi } = ciOf(e);
              const current = e.estimate_id === marked;
              const hasEffect = e.effect_size_sd != null;
              return (
                <button key={e.estimate_id} type="button" className="result-row" data-result-id={e.estimate_id}
                  aria-current={current ? "true" : undefined} onClick={() => goTo(e)}>
                  <span className="result-name" style={{ alignSelf: "center", padding: stacked ? undefined : "7px 0", fontFamily: F.sans, fontSize: 13, lineHeight: 1.35, color: C.ink, fontWeight: current ? 600 : 400 }}>
                    {name}
                    {detail && <span style={{ display: "block", fontSize: 12, fontWeight: 400, color: C.ink2, marginTop: 1 }}>{detail}</span>}
                  </span>
                  {axis(
                    <>
                      {AXIS_TICKS.map(t => <span key={t} aria-hidden="true" style={{ position: "absolute", left: percentOnAxis(t), top: 0, bottom: 0, width: 1, background: t === 0 ? C.ink3 : C.ruleSoft }} />)}
                      {hasEffect && <EffectLine estimate={e} size={5} />}
                    </>,
                  )}
                  <span style={{ alignSelf: "center", fontFamily: F.mono, fontSize: 12.5, color: C.ink, textAlign: "right", whiteSpace: phone ? "normal" : "nowrap" }}>
                    <span style={{ fontWeight: 600 }}>{hasEffect ? fmtEffect(e) : <span style={{ fontFamily: F.sans, fontWeight: 400, color: C.ink3 }}>no SD effect</span>}</span>
                    {!phone && hasEffect && <span style={{ fontSize: 11.5, color: C.ink2 }}> {lo != null && hi != null ? fmtCI(lo, hi) : "no interval"}</span>}
                    {phone && hasEffect && lo != null && hi != null && <span className="sr-only"> 95% CI {fmtCI(lo, hi)}</span>}
                  </span>
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <p style={note}>
        Effects in standard deviations, with 95% confidence intervals. {rows.some(beyondAxis) ? `${ARROW_NOTE} ` : ""}
        {marked ? "The marked row is the result that you opened. " : ""}Select a row to go to its full record.
      </p>
      <p style={{ ...note, marginTop: 4 }} data-testid="average-status">{status}</p>
    </>
  );
}

// The study record's line on preregistration (code/sources/preregistration.json).
const registrationDate = iso => new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

function registrationFact(paper) {
  const status = paper.preregistration_status;
  if (!status) return null;
  const records = (paper.preregistration_records || []).map((record, i) => {
    const name = [record.registry, record.identifier].filter(Boolean).join(" ");
    const detail = [record.part, record.registered_on && `registered ${registrationDate(record.registered_on)}`].filter(Boolean).join(", ");
    return (
      <React.Fragment key={i}>
        {i > 0 ? "; " : ""}
        {record.url
          ? <a href={record.url} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline" }}>{name}</a>
          : name}
        {detail ? ` (${detail})` : ""}
      </React.Fragment>
    );
  });
  const lead = {
    preregistered: <>Yes: {records}.</>,
    registered_late: <>No. Registered after data collection began: {records}.</>,
    reported_unverified: "Not confirmed.",
    none_stated: "No. The paper says that the study was not preregistered.",
    not_reported: "The paper reports none.",
  }[status];
  return <span data-testid="preregistration">{lead}{paper.preregistration_note ? ` ${paper.preregistration_note}` : ""}</span>;
}

// The study record's lines on AI in the test and on the use of the AI (code/sources/ai-use.json).
const CODE_WORDS = {
  stated: "Without AI", setting: "Likely without AI", not_stated: "Not stated", available: "With AI",
  guided: "Guided", unguided: "Unguided", neither: "Neither guided nor unguided", not_described: "Not described",
};
function codeFact(groups, name) {
  if (!groups?.length) return null;
  return (
    <span data-testid={name}>
      {groups.map((group, i) => (
        <span key={i} style={{ display: "block", marginTop: i > 0 ? 5 : 0 }}>
          <strong style={{ fontWeight: 600 }}>{CODE_WORDS[group.value]}{group.control_value && group.control_value !== group.value
            ? ` (the comparison version: ${CODE_WORDS[group.control_value].toLowerCase()})` : ""}.</strong>{" "}
          {group.reason} ({group.pages.length > 1 ? "pp." : "p."} {group.pages.join(", ")})
        </span>
      ))}
    </span>
  );
}

function ReportCard({ paper, estimates, estimateKey, onBack }) {
  const headingRef = useRef(null);
  const { main, subgroups, categories } = useMemo(() => {
    const all = estimates.filter(e => e.paper_key === paper.paper_key);
    const secondary = all.filter(e => e.is_subgroup === true);
    const byCategory = {};
    secondary.forEach(e => { (byCategory[e.subgroup || "Other"] ??= []).push(e); });
    // The learning results stand first, and the results measured with AI in use stand last.
    const primary = all.filter(e => e.is_subgroup !== true);
    return {
      main: [null, NOT_STATED, WITH_AI].flatMap(mark => primary.filter(e => testMark(e) === mark)),
      subgroups: secondary, categories: Object.entries(byCategory),
    };
  }, [paper, estimates]);
  // The sentences that define units such as "student-courses", for the units that this study uses.
  const unitMeanings = [...new Set([...main, ...subgroups].map(e => estimateMetadata(e, paper).sample)
    .filter(sample => sample.n != null && sample.review_status === "reviewed")
    .map(sample => UNIT_MEANINGS[sample.unit]).filter(Boolean))];
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // At once: a page that still glides to the top spoils the position of a reader who goes back early.
    window.scrollTo({ top: 0, behavior: "instant" });
    headingRef.current?.focus({ preventScroll: true });
  }, [paper.paper_key]);

  const pdfHref = paper.pdf_filename
    ? `${import.meta.env.BASE_URL}pdfs/${encodeURI(paper.pdf_filename)}`
    : paper.pdf_url || null;

  const bibtex = bibtexEntry(paper);
  const bibtexRef = useRef(null);
  const copyBib = async () => {
    try {
      await navigator.clipboard.writeText(bibtex);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Without the clipboard, the page shows the entry and marks it for the reader to copy.
      bibtexRef.current.scrollIntoView({ block: "center" });
      window.getSelection().selectAllChildren(bibtexRef.current);
    }
  };

  const dom = DOMAIN[paper.learning_domain_primary] || DOMAIN.Mixed;

  const facts = [
    ["Authors", paper.authors_full || paper.authors_short],
    ["Year", paper.year],
    ["Venue", paper.venue],
    ["Country", paper.country],
    ["Population", paper.population_category],
    ["Setting", [paper.lab_vs_field, paper.setting_detail].filter(Boolean).join(" — ")],
    ["Study design", paper.study_design],
    ["Preregistration", registrationFact(paper)],
    ["Study sample", studySample(paper, FLAG_UNCHECKED)],
    ["Sample notes", studyMetadata(paper).sample.notes],
    ["Recruited participants", studyMetadata(paper).sample.recruited_n == null ? null : fmt(studyMetadata(paper).sample.recruited_n)],
    ["Randomized participants", studyMetadata(paper).sample.randomized_n == null ? null : fmt(studyMetadata(paper).sample.randomized_n)],
    ["Incentives", paper.incentives],
    ["AI tool", paper.ai_tool],
    ["AI design", paper.ai_design],
    ["Use of the AI", codeFact(paper.ai_use, "ai-use")],
    ["AI in the test", codeFact(paper.ai_at_test, "ai-at-test")],
    ["Subject", paper.learning_domain_primary],
    ["Coding notes", paper.coding_notes || null],
  ].filter(([, v]) => v != null && v !== "");

  const summaryBlocks = [
    { label: "Key results", text: paper.summary_results },
    { label: "Setup", text: paper.summary_setup },
    { label: "Empirical strategy", text: paper.summary_strategy },
  ].filter(b => b.text);
  const box = { background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 };

  return (
    <main style={{ animation: "fadeIn 0.25s" }}>
      <div className="wrap" style={{ maxWidth: 880, margin: "0 auto", padding: "30px 28px 40px" }}>
        {/* Breadcrumb */}
        <button onClick={onBack} className="no-print" style={{
          ...SC({ fontSize: 10.5, color: C.ink2 }),
          background: "none", border: "none", cursor: "pointer", padding: "8px 0", margin: "-8px 0",
          display: "inline-flex", alignItems: "center", gap: 7,
        }}
          onMouseEnter={(e) => e.currentTarget.style.color = C.ink}
          onMouseLeave={(e) => e.currentTarget.style.color = C.ink2}
        >
          <span aria-hidden="true">←</span> Back to the list
        </button>

        {/* Title block */}
        <div style={{ marginTop: 26, animation: "fadeUp 0.4s cubic-bezier(.22,1,.36,1) both" }}>
          {/* Short labels. The study record below has the full design text and says when a
              paper does not name its country. Each label carries the dot before it. The row
              is shifted left by the width of a dot and its margins, and the outer box cuts
              that part off, so a line never starts with a dot when the labels wrap. */}
          <div data-testid="study-labels" style={{ overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: 5, marginLeft: -23 }}>
              {[paper.learning_domain_primary, paper.population_category, knownCountry(paper), designLabel(paper)].filter(Boolean).map((text, i) => (
                <span key={text} style={{ display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>
                  <span aria-hidden="true" style={{ width: 3, height: 3, borderRadius: "50%", background: C.ink3, margin: "0 10px", flexShrink: 0 }} />
                  <span style={SC(i === 0 ? { fontSize: 10, color: dom.color, fontWeight: 600 } : { fontSize: 10 })}>{text}</span>
                </span>
              ))}
            </div>
          </div>
          {/* The heading takes the focus when the page opens, for screen readers. It is not
              a control, so it shows no focus ring. */}
          <h1 ref={headingRef} tabIndex={-1} style={{
            fontFamily: F.serif, fontSize: "clamp(28px, 4vw, 42px)", fontWeight: 650,
            lineHeight: 1.12, letterSpacing: "-0.018em", color: C.ink, marginTop: 14, outline: "none",
          }}>
            {paper.title}
          </h1>
          <div style={{ fontFamily: F.sans, fontSize: 14.5, color: C.ink2, marginTop: 14 }}>
            {paper.authors_full || paper.authors_short}
            {paper.venue && <span style={{ color: C.ink3 }}> · <span style={{ fontStyle: "italic", fontFamily: F.serif, fontSize: 15 }}>{paper.venue}</span></span>}
            {paper.year && <span style={{ color: C.ink3 }}> · {paper.year}</span>}
          </div>

          {/* Actions */}
          <div className="no-print" style={{ display: "flex", gap: 10, marginTop: 22, flexWrap: "wrap", alignItems: "center" }}>
            {pdfHref && <SolidBtn href={pdfHref}>Download PDF</SolidBtn>}
            <GhostBtn onClick={copyBib}>{copied ? "Copied ✓" : "Copy BibTeX"}</GhostBtn>
            <a
              href={`mailto:learning_study@middlebury.edu?subject=${encodeURIComponent("The AI and Human Skill Atlas — correction for " + paper.authors_short + " (" + paper.year + ")")}`}
              style={{ fontFamily: F.mono, fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: C.ink3, textDecoration: "underline", textDecorationColor: C.rule, textDecorationThickness: 1, textUnderlineOffset: 4, padding: "7px 0", display: "inline-block" }}
              onMouseEnter={(e) => { e.currentTarget.style.color = C.ink; e.currentTarget.style.textDecorationColor = C.ink; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = C.ink3; e.currentTarget.style.textDecorationColor = C.rule; }}
            >Suggest a correction</a>
          </div>
        </div>

        <div style={{ height: 1, background: C.rule, margin: "30px 0 28px" }} />

        <Section title={`Results (${main.length} main ${main.length === 1 ? "estimate" : "estimates"})`}>
          <StudyResults paper={paper} rows={main} marked={estimateKey} />
        </Section>

        {/* Structured summary */}
        {summaryBlocks.length > 0 ? (
          <Section title="Study summary">
            <div style={box}>
              {summaryBlocks.map((b, i) => (
                <div key={b.label} style={{
                  padding: "18px 22px",
                  borderBottom: i === summaryBlocks.length - 1 ? "none" : `1px solid ${C.ruleSoft}`,
                  display: "grid", gridTemplateColumns: "150px 1fr", gap: 18,
                }} className="facts-grid">
                  <h3 style={{ ...SC({ fontSize: 9.5, color: C.accent }), lineHeight: "25px" }}>{b.label}</h3>
                  <div style={{ fontFamily: F.serif, fontSize: 15.5, lineHeight: 1.62, color: C.ink }}>{b.text}</div>
                </div>
              ))}
            </div>
          </Section>
        ) : paper.summary && (
          <Section title="Study summary">
            <p style={{ ...box, fontFamily: F.serif, fontSize: 16.5, lineHeight: 1.65, color: C.ink, padding: "20px 24px" }}>{paper.summary}</p>
          </Section>
        )}

        {/* Study facts */}
        <Section title="Study record">
          <dl style={box}>
            {facts.map(([label, value], i) => (
              <div key={label} style={{
                display: "grid", gridTemplateColumns: "190px 1fr", gap: 18,
                padding: "11px 22px",
                borderBottom: i === facts.length - 1 ? "none" : `1px solid ${C.ruleSoft}`,
                fontSize: 13.5,
              }} className="facts-grid">
                <dt style={SC({ fontSize: 9.5, color: C.ink3 })}>{label}</dt>
                <dd style={{ margin: 0, color: C.ink, lineHeight: 1.5, fontFamily: F.sans }}>{value}</dd>
              </div>
            ))}
          </dl>
          <SourceDetails metadata={studyMetadata(paper)} />
          <p style={{ fontSize: 12, color: C.ink3, marginTop: 10, lineHeight: 1.6 }}>
            {["Study participants and analyzed observations can differ. Each estimate below has its own sample count and unit.", ...unitMeanings].join(" ")}
          </p>
        </Section>

        {/* Full-sample records may lack a standardized effect or interval. */}
        <Section title={`Estimate records (${main.length})`}>
          {[...main, ...subgroups].some(e => e.effect_size_sd != null && beyondAxis(e)) && (
            <p style={{ fontSize: 12, color: C.ink3, lineHeight: 1.6, marginBottom: 9 }}>Each line is a scale from −1 to +1 SD. It shows the effect and its 95% confidence interval. {ARROW_NOTE}</p>
          )}
          <div style={box}>
            {main.map((e, idx) => <EstimateRow key={e.estimate_id} est={e} paper={paper} last={idx === main.length - 1} />)}
          </div>
        </Section>

        {/* Subgroups */}
        {subgroups.length > 0 && (
          <Section title={`Subgroups and secondary rows (${subgroups.length})`}>
            <div style={box}>
              {categories.map(([category, rows], gIdx) => (
                <div key={category} style={{ borderBottom: gIdx === categories.length - 1 ? "none" : `1px solid ${C.rule}` }}>
                  <div style={{ ...SC({ fontSize: 9.5, color: C.ink2 }), padding: "10px 22px 8px", background: C.paperDeep }}>
                    {category}
                  </div>
                  {rows.map((e, idx) => <EstimateRow key={e.estimate_id} est={e} paper={paper} last={idx === rows.length - 1} />)}
                </div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: C.ink3, marginTop: 9, fontStyle: "italic", fontFamily: F.sans, lineHeight: 1.5 }}>
              These rows are left out of the chart on the home page and of the average.
            </p>
          </Section>
        )}

        {/* Citation */}
        <Section title="How to cite">
          <pre ref={bibtexRef} style={{
            ...box, padding: "14px 18px", fontSize: 11.5, fontFamily: F.mono, color: C.ink,
            overflowX: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6,
          }}>{bibtex}</pre>
        </Section>
      </div>
    </main>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// About page
// ────────────────────────────────────────────────────────────────────────────
export function AboutPage({ papers = PAPERS_RAW, estimates = ESTIMATES_RAW }) {
  // After a reload, the browser returns to its own position.
  useEffect(() => { if (arrivalType() === "navigate") goToAnchor(); }, []);
  const base = import.meta.env.BASE_URL;
  // The last view of the home page in this tab, with its filters.
  const [homeHref] = useState(() => session.get("home") || base);

  const sortedPapers = [...papers].sort((a, b) =>
    (b.year || 0) - (a.year || 0) || (a.authors_short || "").localeCompare(b.authors_short || "")
  );
  const nStandardized = estimates.filter(e => Number.isFinite(e.effect_size_sd)).length;
  const nPreregistered = papers.filter(p => p.preregistered === true).length;
  const codes = aiCodes(papers);
  const notStated = estimates.filter(e => codes.get(e.estimate_id)?.test === "not_stated");
  const nNotStated = notStated.length, notStatedStudies = countStudies(notStated);
  const CODED_BY = "Claude (model) coded this label from the papers on December 31, 2026. A human research assistant has not yet verified it.";

  const h2 = {
    fontFamily: F.serif, fontSize: 23, fontWeight: 650, color: C.ink,
    letterSpacing: "-0.01em", margin: "44px 0 6px",
  };
  const body = { fontFamily: F.sans, fontSize: 14, lineHeight: 1.72, color: C.ink2, margin: "12px 0 0" };
  const rule = <div style={{ height: 1, background: C.rule, marginTop: 10 }} />;
  const asset = path => `${base}${path.replace(/^\//, "")}`;
  // The padding makes each link 25 px tall, so that a finger can hit it. The margins keep the spacing.
  const tap = { padding: "5px 0" };
  const releaseLinks = release => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "5px 15px", margin: "4px 0 -5px", fontSize: 12, color: C.accent }}>
      <a href={asset(release.downloads.estimates.csv)} download style={tap}>Learning estimates CSV ↓</a>
      <a href={asset(release.downloads.estimates.json)} download style={tap}>Learning estimates JSON ↓</a>
      <a href={asset(release.downloads.papers.json)} download style={tap}>Study records JSON ↓</a>
      <a href={asset(release.manifest_path)} target="_blank" rel="noreferrer" style={tap}>Manifest, code, and other files ↗</a>
    </div>
  );
  // Only releases flagged major in public/releases/index.json are listed on the page.
  const majorReleases = RELEASE_INDEX.releases.filter(release => release.major);
  const dictRow = ([col, desc]) => (
    <div key={col} style={{ display: "grid", gridTemplateColumns: "190px 1fr", gap: 12, alignItems: "baseline" }} className="facts-grid">
      <code style={{ fontFamily: F.mono, fontSize: 11, color: C.ink, fontWeight: 500 }}>{col}</code>
      <span style={{ fontSize: 12.5, color: C.ink2, lineHeight: 1.55, fontFamily: F.sans }}>{desc}</span>
    </div>
  );

  return (
    <div style={{ background: C.paper, minHeight: "100vh", animation: "fadeIn 0.25s" }}>
      <SiteHeader active="about" homeHref={homeHref} />
      <main className="wrap" style={{ maxWidth: 780, margin: "0 auto", padding: "44px 28px 90px" }}>
        <div style={SC({ fontSize: 10.5, color: C.ink3 })}>About</div>
        <h1 style={{
          fontFamily: F.serif, fontSize: "clamp(30px, 4.4vw, 44px)", fontWeight: 650,
          lineHeight: 1.1, letterSpacing: "-0.02em", marginTop: 12,
        }}>
          About the Atlas
        </h1>
        <p style={{ ...body, marginTop: 26 }}>
          I have been reading articles on AI and learning for a while now. If you're like me, you have come across
          some of these headlines:
        </p>
        <figure style={{ margin: "22px 0 4px" }}>
          <a href={asset("/images/headlines.jpg")} target="_blank" rel="noreferrer" style={{ display: "block" }}>
            <img
              src={asset("/images/headlines.jpg")}
              width={2400} height={1350}
              alt="Collage of 21 news headlines about AI and students from 2022 to 2026, among them 'Everyone Is Cheating Their Way Through College' and 'Student Cheating Is Becoming Impossible to Detect in an A.I. Era'."
              style={{ display: "block", width: "100%", height: "auto", border: `1px solid ${C.rule}` }}
            />
          </a>
        </figure>
        <p style={body}>
          In these articles, you sometimes come across the experiences of students like Sarah, a freshman at
          Wilfrid Laurier University in Ontario. "I spend so much time on TikTok," she told{" "}
          <a href="https://nymag.com/intelligencer/article/openai-chatgpt-ai-cheating-education-college-students-school.html"
            target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline" }}>
            <em>New York</em> magazine</a>. "Hours and hours, until my eyes start hurting, which makes it hard to plan
          and do my schoolwork. With ChatGPT, I can write an essay in two hours that normally takes 12."
        </p>
        <p style={body}>
          This is, to put it mildly, concerning. But is Sarah's case a one-off, or does AI make students learn less
          in general? I value qualitative evidence and learn a lot from people's experiences, and I try to collect it
          in all of my papers. Yet anecdotes cannot tell us how common these experiences are, or what students would
          have learned without AI.
        </p>
        <p style={body}>
          My colleague Zara Contractor and I started asking this question in fall 2024. At the time, strong claims
          about AI and learning were common, but rigorous empirical evidence was scarce. We spent several months
          designing an experiment, which we ran at Middlebury College in spring 2025. A year later, as
          we wrote up the results, many new studies had come out. We compared our estimates with theirs, and the
          comparison became a short literature review in{" "}
          <a href="https://germanr.com/papers/cr_ai_learning.pdf" target="_blank" rel="noreferrer"
            style={{ color: C.accent, textDecoration: "underline" }}>our paper</a>.
        </p>
        <p style={body}>
          This atlas expands that review and keeps it up to date. It collects what I consider the best evidence on
          how generative AI affects learning across contexts, for readers who want to go beyond anecdotes. I
          maintain it with the research assistants named at the end of this page.
        </p>

        <p style={body}>
          Studies of how generative AI affects learning come from economics, education, computer science, and
          psychology, and they report results in different units. The atlas currently covers {papers.length} studies
          and {estimates.length} estimate records, including {nStandardized} standardized effects.
        </p>

        <h2 style={h2}>Inclusion criteria</h2>
        {rule}
        <p style={body}>
          A study enters the atlas if it satisfies two criteria. We apply both before reading the results, so the
          results cannot affect whether a study is included.
        </p>
        <div style={{ marginTop: 16, border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi }}>
          {[
            ["1 · Source of variation", "Random assignment of access to generative AI, with a comparison group that works without AI or with a different AI configuration. A study without random assignment also qualifies if it relies on plausibly exogenous variation in access to AI."],
            ["2 · Sample size", "At least 50 participants across all arms, counting people rather than sessions or outcome observations."],
          ].map(([t, d], i, arr) => (
            <div key={t} style={{ padding: "15px 20px", borderBottom: i === arr.length - 1 ? "none" : `1px solid ${C.ruleSoft}` }}>
              <div style={{ ...SC({ fontSize: 10, color: C.accent }), marginBottom: 5 }}>{t}</div>
              <div style={{ fontFamily: F.sans, fontSize: 13.5, color: C.ink, lineHeight: 1.6 }}>{d}</div>
            </div>
          ))}
        </div>

        <h2 style={h2}>What counts as learning</h2>
        {rule}
        <p style={body}>
          Studies measure learning in different ways, and the measure changes what an effect size means. One way
          to order the outcomes is Bloom's taxonomy, which ranks cognitive skills from lower to higher: remembering,
          understanding, applying, analyzing, evaluating, and creating.
        </p>
        <div style={{ marginTop: 16, border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi }}>
          {[
            ["Lower-order · remember, understand, apply", "Usually measured with test scores, that is, multiple-choice or short-answer items. These are easy to grade and to standardize, and most studies in the atlas use them."],
            ["Higher-order · analyze, evaluate, create", "Measured with essays, open-ended problems, or transfer tasks. These are noisier and harder to grade."],
          ].map(([t, d], i, arr) => (
            <div key={t} style={{ padding: "15px 20px", borderBottom: i === arr.length - 1 ? "none" : `1px solid ${C.ruleSoft}` }}>
              <div style={{ ...SC({ fontSize: 10, color: C.accent }), marginBottom: 5 }}>{t}</div>
              <div style={{ fontFamily: F.sans, fontSize: 13.5, color: C.ink, lineHeight: 1.6 }}>{d}</div>
            </div>
          ))}
        </div>

        <h2 style={h2}>How to read the estimates</h2>
        {rule}
        <p style={body}>
          The estimates differ in precision. Some come from large preregistered field experiments, others from
          small single-site studies with short horizons. Some studies were run by, or together with, the companies
          whose tools they evaluate. The chart on the home page is a forest plot. It shows each
          estimate with its confidence interval. It does not test whether effects differ across studies.
        </p>

        <h2 style={h2}>Methods</h2>
        {rule}
        <div style={{ marginTop: 4 }}>
          {[
            ["Standardization.", "Effects are in standard deviations where the source permits. When a paper reports its effect in raw units, we divide by the standard deviation the paper reports or by one we can compute from it, usually the control group's or the pooled standard deviation across arms. The notes say which."],
            ["School averages.", "Campos et al. standardize school means across schools. These estimates appear with the observational studies and stay out of the average because the denominator differs from the variation across individual students."],
            ["Average.", "Each study enters the average once. Only studies with eligible estimates contribute. When a study has several estimates in the current view, we first combine them into one by inverse-variance weighting, which treats them as independent. The average is the DerSimonian and Laird (1986) random-effects mean across studies. The shaded band in the chart is its 95 percent confidence interval, which accounts for between-study heterogeneity. The page shows an average only when at least three studies enter it."],
            ["Default view.", "The default chart and average include randomized experiments with student samples, tests taken without AI, and comparisons of AI with no AI (business as usual). The filters show the rest."],
            ["Study type.", "Each study is a lab, field, or online randomized experiment, or an observational study that relies on plausibly exogenous variation in access to AI. Lehmann et al. (2024) report studies of both kinds."],
            ["Preregistration.", `A study counts as preregistered when a public registration record of the study predates the collection of its data. A record made during data collection counts when it says that the authors had not yet examined the data. A study does not count when the dates in the paper or in the record show that data collection began before the registration, or when the paper reports a preregistration and we could not find the record. In a paper with several studies, the estimates from a study that the paper calls not preregistered do not count. By this rule, ${nPreregistered} of the ${papers.length} studies are preregistered. Each study record names the registry and the record with its date, and explains the cases that needed a judgment. We did not compare the registered outcomes and analyses with those in the paper. An analysis plan can be newer than the registration, and the study record gives the dates where the registry shows this. Claude (model) coded the registrations from the papers and the registry records on December 23 and 31, 2026. A human research assistant has not yet verified the coding.`],
            ["Samples.", "The samples include students from elementary school through university, adults from online panels, and professionals."],
            ["Outcomes measured with AI.", "Some studies measure the outcome while participants still have AI access, for example the score on the practice exercise itself. These outcomes measure performance with AI rather than learning. The atlas labels them \u201cMeasured with AI in use.\u201d"],
            ["Tests taken without AI.", `A test counts as taken without AI when the paper says that students did not have AI or other help, or that the test did not allow it. It also counts when the paper gives no rule on AI and the setting makes the use of AI unlikely. Examples are a supervised exam on paper, a task in front of an examiner, and a standardized test that a state or a school district gives to its students. The study record then says \u201cLikely without AI.\u201d When the paper shows neither, the record says \u201cNot stated,\u201d and the estimate stays out of the default view and its average. This is the case for ${nNotStated} estimates from ${nStudies(notStatedStudies)}. To see them, choose \u201cAI not stated\u201d in the filter \u201cTest taken.\u201d ${CODED_BY}`],
            ["Use of the AI.", `The use of the AI is guided when the tool or the assignment steered it toward learning. For example, the tool gave hints and held back the answer, it gave set feedback or prepared explanations, or students had to follow set steps. The use is unguided when students decided what to ask and how to use the answers, as with a standard chatbot. A learning goal, general tips, or a short training on prompts do not make the use guided. The label describes what the study set up, and students can have used the AI in other ways. An estimate has neither label when a teacher or tutor used the AI or checked its messages, when the AI did the student's own task by design, or when the estimate pools both kinds of use. ${CODED_BY}`],
            ["Time of the test.", "Immediate and Delayed follow each study's own timing. The two categories are broad and do not correspond to a common follow-up interval. Comparing the immediate and delayed subsets does not measure how much learning fades, because the two subsets contain different studies."],
            ["Sample counts.", "A study's sample count and an estimate's analyzed count are stored separately, and either can count people, sessions, or other units. We do not sum counts across outcomes or studies, because the units differ and the samples overlap."],
            ["Comparisons.", "Each estimate compares AI with one of four alternatives: no AI (business as usual), other help without AI (an active control), another AI design, or no AI when the AI came with other changes. In the last group, a platform or program is introduced together with its AI tutor, so the contrast does not isolate the AI. The atlas never pools the four comparisons. Each can be viewed on its own."],
            ["Subgroups and secondary rows.", "Subgroup estimates, by gender, prior achievement, or topic, are left out of the chart and the average. So are rows that repeat data from a study's main rows: an estimate that pools two arms already listed, a treatment-on-the-treated version of an intent-to-treat estimate, or a total score that contains a listed subscore. All of them appear on each study's record."],
          ].map(([t, d]) => (
            <div key={t} style={{ display: "grid", gridTemplateColumns: "10px 1fr", gap: 14, padding: "12px 0", borderBottom: `1px solid ${C.ruleSoft}` }}>
              <span style={{ color: C.accent, fontFamily: F.mono, fontSize: 13, lineHeight: 1.5 }}>—</span>
              <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.65, color: C.ink2, margin: 0 }}>
                <strong style={{ color: C.ink }}>{t}</strong> {d}
              </p>
            </div>
          ))}
        </div>

        <h2 style={h2}>Included studies · {sortedPapers.length}</h2>
        {rule}
        <ul style={{ marginTop: 4, listStyle: "none", padding: 0 }}>
          {sortedPapers.map(p => {
            const pdfHref = p.pdf_filename ? `${base}pdfs/${encodeURI(p.pdf_filename)}` : p.pdf_url || null;
            return (
              <li key={p.paper_key} data-study={p.paper_key} style={{ padding: "13px 10px 13px 0", borderBottom: `1px solid ${C.ruleSoft}` }}>
                <div style={{ fontFamily: F.sans, fontSize: 13.5, fontWeight: 600, color: C.ink, lineHeight: 1.45 }}>
                  <a className="study-link" href={`${base}?paper=${encodeURIComponent(p.paper_key)}`}>{p.authors_short} ({p.year}) — "{p.title}"</a>
                  {/* The space keeps the title and the venue apart in copied text and for a screen reader. */}
                  {p.venue && " "}
                  {p.venue && <span style={{ fontWeight: 400, color: C.ink3, fontSize: 11.5, marginLeft: 4, fontStyle: "italic", fontFamily: F.serif }}>{p.venue}</span>}
                </div>
                <div style={{ fontFamily: F.mono, fontSize: 10.5, color: C.ink3, marginTop: 4, letterSpacing: "0.02em" }}>
                  {/* Short labels. The study page has the full design text. */}
                  {[knownCountry(p), p.population_category, designLabel(p), studySample(p)].filter(Boolean).join(" · ")}
                  {pdfHref && (
                    <>
                      {" · "}
                      <a href={pdfHref} target="_blank" rel="noreferrer" aria-label={`PDF of ${p.authors_short} (${p.year})`}
                        style={{ color: C.ink2, textDecoration: "underline dotted", textDecorationColor: C.ink3, textUnderlineOffset: 3, display: "inline-block", padding: "6px 5px", margin: "-6px -5px" }}>PDF</a>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <h2 style={h2}>Data</h2>
        {rule}
        <p style={body}>
          The home page offers two CSV files: the estimates that match the current filters, and the complete
          dataset, with every estimate, including subgroup rows. Both files have the same columns and start with a
          byte-order mark, so that Excel reads the accents in names. In R, use <code style={{ fontFamily: F.mono, fontSize: 12.5 }}>readr::read_csv</code>,
          or <code style={{ fontFamily: F.mono, fontSize: 12.5 }}>read.csv</code> with <code style={{ fontFamily: F.mono, fontSize: 12.5 }}>fileEncoding = "UTF-8-BOM"</code>. The main columns:
        </p>
        <div style={{ marginTop: 16, border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi, padding: "16px 20px" }}>
          <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), marginBottom: 12 }}>Data dictionary</div>
          <div style={{ display: "grid", gap: 9 }}>
            {[
              ["paper_key / title", "Short identifier and title of the study."],
              ["effect_unit", "school_mean_sd identifies estimates standardized across school means. For other rows, see the study notes for the denominator."],
              ["effect_size_sd", "Effect in standard deviations, where available. The notes say which standard deviation is the denominator. Positive values favor the treatment condition. When an outcome's direction was reversed so that a positive value still favors the treatment, the notes say so."],
              ["se", "Standard error of the effect, in standard deviations."],
              ["ci_lower / ci_upper", "95 percent confidence limits of the standardized effect, where available. Some notes describe raw-unit intervals or Bayesian credible intervals instead."],
              ["n_total", "The sample count as the paper reports it, unchanged. It does not always count people. The unit and review fields say what it counts."],
              ["learning_domain", "Subject: math, coding, writing, language, science, and so on."],
              ["outcome / outcome_timing", "What was measured, and whether the test was immediate or delayed."],
              ["comparison_type", "What the study compares AI with: ai_vs_bau (no AI, business as usual), ai_vs_active (other help without AI), ai_design (another AI design), or ai_bundled (no AI, and the AI came with other changes)."],
              ["estimand / estimation_method", "The parameter (ITT, LATE, and so on) and how it was estimated."],
              ["outcome_with_ai", "Whether participants had AI access during the test."],
              ["ai_at_test", "What the paper shows about AI in the test: stated (the paper says that students did not have AI or other help, or that the test did not allow it), setting (the paper gives no rule on AI, and the setting makes the use of AI unlikely), not_stated (neither), or available (students had AI). The first two count as tests taken without AI."],
              ["ai_use", "Whether the study guided the use of the AI: guided, unguided, neither, or not_described, as defined under Methods. In a comparison of two AI designs, the value describes the treatment version."],
              ["is_subgroup / subgroup", "Whether the row is a secondary row, left out of the chart and the average, and its label: a subgroup, or a row that repeats data from a main row."],
              ["coding_notes", "How we computed derived quantities, such as back-calculated standard errors, and design features that matter for interpretation."],
              ["design_class", "lab_rct, field_rct, or online_rct for randomized experiments by setting, or observational for studies without random assignment."],
              ["preregistered", "Whether the estimate comes from a preregistered study, as defined under Methods. False for an estimate from a part of the paper that the registration does not cover."],
            ].map(dictRow)}
          </div>
          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: "pointer", fontFamily: F.sans, fontSize: 12.5, color: C.ink2, padding: "4px 0" }}>Other columns</summary>
            <div style={{ display: "grid", gap: 9, marginTop: 6 }}>
              {[
                ["study_sample_n / unit", "Study-level sample count and its unit. Recruited and randomized counts are kept separate when both are known."],
                ["estimate_analyzed_n / unit", "Reviewed count of the sample behind the estimate, and its unit: people, or observations such as student_sessions (one student in one session) and student_courses (one student in one course in one semester). Blank when the sample definition is unreviewed or unavailable. n_total keeps the original count."],
                ["sample_review_status", "Whether the sample definition was checked, and whether the check used local coding or the primary source."],
                ["source_document / locator", "Source document and the page, table, or analysis output that supports the estimate. Blank fields are unreviewed."],
                ["source_version / review_date", "Version of the source document and date of the metadata check. Both are separate from the release date."],
                ["preregistration_status", "preregistered, registered_late (the registration came after data collection began), reported_unverified (the paper reports a preregistration and we found no record), none_stated (the paper says that the study was not preregistered), or not_reported."],
                ["preregistration_registry / id / date / url / note", "The registry, the record's identifier, the date the authors submitted the record, its link, and our note on the case. A study with several records lists them with semicolons between them."],
                ["ai_at_test_note / ai_use_note", "The reason for the two codes, in one sentence."],
                ["release_id / selection", "The atlas release and the filter choices behind an export. A full export says that it covers the full dataset."],
              ].map(dictRow)}
            </div>
          </details>
        </div>

        <h2 id="data-releases" style={{ ...h2, scrollMarginTop: -40 }}>Data releases</h2>
        {rule}
        <p style={body}>
          Current release: <strong>{RELEASE.id}</strong> ({releaseDate()}). Each release is an archive of the data as
          of its date, together with the calculation and interface code, plus a manifest of file hashes. The site
          cannot display an older release interactively.
        </p>
        {releaseLinks(RELEASE)}
        <p style={body}>
          We do not release a new estimate, or a change to an existing number, until we have reviewed its source and
          sample information.
        </p>
        <p style={body}>
          The list below shows the releases that changed the data: studies added or removed, numbers corrected, or
          methods changed. Releases that only changed wording, links, or source details are left out, but each one is
          archived and listed in the{" "}
          <a href={asset("/releases/index.json")} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline" }}>release index</a>.
        </p>
        <div style={{ marginTop: 15 }}>
          {majorReleases.map(release => (
            <div key={release.id} style={{ padding: "15px 0", borderBottom: `1px solid ${C.ruleSoft}` }}>
              <div style={{ fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" }}>{release.id} · {release.date}</div>
              <p style={{ ...body, marginTop: 4, fontSize: 12 }}>{release.label}</p>
              {release.kind === "baseline" && <p style={{ fontSize: 12, color: C.ink3, marginTop: 4 }}>Snapshot captured on September 23, 2026. It does not reconstruct the July 2026 release.</p>}
              {releaseLinks(release)}
            </div>
          ))}
        </div>

        <h2 style={h2}>Contributing</h2>
        {rule}
        <p style={body}>
          If a study is missing or a number looks wrong, email{" "}
          <a href={SUGGEST_MAILTO} style={{ color: C.ink, fontWeight: 600, borderBottom: `1px solid ${C.ink}` }}>
            learning_study@middlebury.edu
          </a>{" "}with the paper or a citation. We check every suggestion against the inclusion criteria above.
        </p>

        <h2 style={h2}>Authorship and independence</h2>
        {rule}
        <p style={body}>
          <a href="https://www.germanr.com" target="_blank" rel="noreferrer" style={{ color: C.ink, fontWeight: 600, borderBottom: `1px solid ${C.ink}` }}>
            Germán Reyes
          </a>, an economist at Middlebury College, maintains the atlas. Research assistants Nam Nguyen and Wills
          Erda contributed to the atlas. Studies added after July 2026 have not yet been checked by a research
          assistant. One included study,{" "}
          <a href="https://germanr.com/papers/cr_ai_learning.pdf" target="_blank" rel="noreferrer" style={{ color: C.ink, fontWeight: 600, borderBottom: `1px solid ${C.ink}` }}>
            Contractor and Reyes (2026)
          </a>, is Reyes's own paper with Zara Contractor.
        </p>
      </main>
      <Footer homeHref={homeHref} />
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Creativity section (beta)
// ────────────────────────────────────────────────────────────────────────────
function CreativityCard({ paper, idx }) {
  const [h, setH] = useState(false);
  const n = paper.n_outcomes_extracted || 0;
  return (
    <a
      href={paper.doi_or_url}
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      style={{
        background: C.paperHi,
        borderLeft: `1px solid ${h ? C.ink : C.rule}`,
        borderRight: `1px solid ${h ? C.ink : C.rule}`,
        borderBottom: `1px solid ${h ? C.ink : C.rule}`,
        borderTop: `3px solid ${C.accent}`,
        borderRadius: 2,
        transition: "all 0.15s ease",
        transform: h ? "translateY(-3px)" : "none",
        boxShadow: h ? "5px 5px 0 rgba(26,23,19,0.1)" : "none",
        animation: `fadeUp 0.4s cubic-bezier(.22,1,.36,1) ${Math.min(idx * 0.025, 0.4)}s both`,
        display: "flex", flexDirection: "column",
        padding: "15px 16px 14px", minHeight: 170,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 9 }}>
        <span style={SC({ fontSize: 9, color: C.accent, fontWeight: 600 })}>{paper.design_class}</span>
        {paper.included_in_curated_subset && (
          <span style={SC({ fontSize: 8.5, color: C.ink3 })}>curated</span>
        )}
      </div>
      <div style={{
        fontFamily: F.serif, fontSize: 15.5, fontWeight: 600, lineHeight: 1.28, color: C.ink,
        display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden",
        marginBottom: 8,
      }}>
        {paper.title}
      </div>
      <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.ink2, marginBottom: 12 }}>
        {paper.authors_short} ({paper.year}){paper.n_total != null ? ` · ${studySample(paper)}` : ""}
      </div>
      <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <span style={SC({ fontSize: 8.5, color: C.ink3 })}>
          {n > 0 ? `${n} estimates` : paper.stub ? "stub" : "—"}
        </span>
        <span style={SC({ fontSize: 8.5, color: C.ink3 })}>{paper.outcome_focus}</span>
      </div>
    </a>
  );
}

function CreativityPage({ onSection }) {
  const { theme_order = [], papers = [] } = CREATIVITY_DATA || {};
  const [curatedOnly, setCuratedOnly] = useState(false);

  const visiblePapers = useMemo(
    () => curatedOnly ? papers.filter(p => p.included_in_curated_subset) : papers,
    [papers, curatedOnly]
  );

  const byTheme = useMemo(() => {
    const m = new Map();
    visiblePapers.forEach(p => {
      if (!m.has(p.theme)) m.set(p.theme, []);
      m.get(p.theme).push(p);
    });
    return m;
  }, [visiblePapers]);

  const nEstimates = visiblePapers.reduce((s, p) => s + (p.n_outcomes_extracted || 0), 0);
  const nPapersWithEstimates = visiblePapers.filter(p => (p.n_outcomes_extracted || 0) > 0).length;
  const nCurated = papers.filter(p => p.included_in_curated_subset).length;

  const stat = (label, value) => (
    <div key={label} style={{ padding: "16px 22px 15px", borderRight: `1px solid ${C.ruleSoft}` }}>
      <div style={{ fontFamily: F.serif, fontSize: 31, fontWeight: 650, lineHeight: 1, color: C.ink }}>{value}</div>
      <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), marginTop: 6 }}>{label}</div>
    </div>
  );

  return (
    <div style={{ background: C.paper, minHeight: "100vh", color: C.ink }}>
      <SiteHeader active="creativity" onSection={onSection} />
      <div className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "48px 28px 80px" }}>
        {/* Hero */}
        <div style={SC({ fontSize: 10.5, color: C.ink3 })}>Creativity · Section in development</div>
        <h1 style={{
          fontFamily: F.serif, fontWeight: 650, color: C.ink,
          fontSize: "clamp(30px, 4.2vw, 46px)", lineHeight: 1.08, letterSpacing: "-0.02em",
          marginTop: 16, maxWidth: 760,
        }}>
          Generative AI and creativity
        </h1>
        <p style={{ fontFamily: F.sans, fontSize: 15.5, lineHeight: 1.62, color: C.ink2, maxWidth: 640, marginTop: 18 }}>
          A growing body of experiments asks whether AI lifts individual creativity, whether it narrows
          the diversity of what we collectively produce, and whether the homogenization persists after
          the tool is taken away. This section catalogs that literature; effect-size extraction and the
          forest plot are in progress.
        </p>

        {/* Stats band */}
        <div className="stats-band" style={{
          display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
          border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi,
          margin: "32px 0 36px", overflow: "hidden",
        }}>
          {stat("Papers", visiblePapers.length)}
          {stat("RCT / Hybrid", visiblePapers.filter(p => p.design_class === "RCT" || p.design_class === "Hybrid").length)}
          {stat("Effect-size estimates", nEstimates)}
          {stat("Papers with estimates", nPapersWithEstimates)}
        </div>

        {/* Curated toggle */}
        <div style={{
          display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap",
          padding: "12px 0", borderTop: `1px solid ${C.rule}`, borderBottom: `1px solid ${C.rule}`,
          marginBottom: 36,
        }}>
          <div style={SC({ fontSize: 9.5, color: C.ink3 })}>Inclusion</div>
          <Chip label={`All papers (${papers.length})`} active={!curatedOnly} onClick={() => setCuratedOnly(false)} />
          <Chip label={`RCT · n ≥ 50 (${nCurated})`} active={curatedOnly} onClick={() => setCuratedOnly(true)} />
          <span style={{ fontFamily: F.sans, fontSize: 11.5, color: C.ink3, flex: 1, minWidth: 200 }}>
            Same criteria as the learning section: randomized design with AI as treatment, ≥ 50 participants.
          </span>
        </div>

        {/* Themes */}
        {theme_order.map(theme => {
          const list = byTheme.get(theme) || [];
          if (!list.length) return null;
          return (
            <div key={theme} style={{ marginBottom: 40 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 14 }}>
                <h3 style={{ fontFamily: F.serif, fontSize: 19, fontWeight: 650, color: C.ink }}>{theme}</h3>
                <span style={{ fontFamily: F.mono, fontSize: 11, color: C.ink3 }}>{list.length}</span>
                <span style={{ flex: 1, height: 1, background: C.rule }} />
              </div>
              <div className="grid-cards" style={{
                display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(235px, 1fr))", gap: 14,
              }}>
                {list.map((p, idx) => (
                  <CreativityCard key={p.paper_key} paper={p} idx={idx} />
                ))}
              </div>
            </div>
          );
        })}

        {/* What's coming */}
        <div style={{
          marginTop: 52, border: `1px solid ${C.rule}`, borderRadius: 2,
          background: C.paperHi, padding: "22px 26px",
        }}>
          <div style={{ ...SC({ fontSize: 9.5, color: C.accent }), marginBottom: 12 }}>What's coming</div>
          {[
            `Done: effect-size extraction from ${nPapersWithEstimates} papers (${nEstimates} outcomes total — Cohen's d, raw means, cosine similarities, Likert-rating betas)`,
            "Forest plot of individual-creativity effects (Cohen's d only — comparable across papers)",
            "Companion forest plot of homogenization effects (mixed metric units; needs harmonization)",
            "Filter by outcome type (individual creativity / homogenization / diversity / idea quantity)",
            "Re-extraction of the 2 remaining stubs (Hintze, Liu-Wang-Yang) once PDFs are available",
          ].map((t, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "10px 1fr", gap: 14, padding: "8px 0" }}>
              <span style={{ color: C.accent, fontFamily: F.mono, fontSize: 13 }}>—</span>
              <p style={{ fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.6, color: C.ink2, margin: 0 }}>{t}</p>
            </div>
          ))}
          <div style={{ marginTop: 12, fontSize: 13, color: C.ink2, fontFamily: F.sans }}>
            Have a paper to add?{" "}
            <a href="mailto:learning_study@middlebury.edu?subject=The%20AI%20and%20Human%20Skill%20Atlas%20%E2%80%94%20creativity%20paper%20suggestion"
              style={{ color: C.ink, fontWeight: 600, borderBottom: `1px solid ${C.ink}` }}>Email it in.</a>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// CSV download helper
// ────────────────────────────────────────────────────────────────────────────
function downloadCSV(estimates, papers, { full = false, viewUrl = "", selection = {} } = {}) {
  const csv = buildEstimatesCSV(estimates, papers, {
    releaseId: RELEASE.id, releaseDate: RELEASE.date, metadata: EVIDENCE_METADATA,
    viewUrl: full ? "" : viewUrl,
    selection: full ? { scope: "full", dataset: "learning" } : { ...selection, scope: "filtered", dataset: "learning" },
  });
  const blob = new Blob([CSV_BYTE_ORDER_MARK, csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ai-skill-atlas-estimates-${full ? "full" : "filtered"}-${RELEASE.id}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ────────────────────────────────────────────────────────────────────────────
// Main app
// ────────────────────────────────────────────────────────────────────────────
// Error boundary: a runtime failure should show a message, not a blank page.
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF", fontFamily: "Georgia, serif", color: "#1B1A18", padding: 24 }}>
          <div style={{ maxWidth: 480, textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 650, marginBottom: 10 }}>Something went wrong.</div>
            <div style={{ fontSize: 14, lineHeight: 1.6, color: "#5B5751", marginBottom: 18 }}>
              The atlas hit an unexpected error while rendering. Reloading usually fixes it; if it persists, please email learning_study@middlebury.edu.
            </div>
            <button onClick={() => window.location.reload()} style={{ font: "inherit", fontSize: 13, padding: "8px 18px", cursor: "pointer", background: "#1B1A18", color: "#FFFFFF", border: "none", borderRadius: 2 }}>
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── The filters as one value ───
const asFilters = ({ search, designMode, registrationMode, sampleMode, comparisonType, useMode, outcomeMode, timingMode, activeDomains, activePopulations }) => ({
  search, designMode, registrationMode, sampleMode, comparisonType, useMode, outcomeMode, timingMode,
  activeDomains: new Set(activeDomains), activePopulations: new Set(activePopulations),
});
const DEFAULT_FILTERS = asFilters(VIEW_DEFAULTS);
const SUBJECTS = domainsIn(ESTIMATES_RAW);
const POPULATIONS = [...new Set([...POPULATION_ORDER, ...VIEW_OPTIONS.populations])].filter(p => VIEW_OPTIONS.populations.includes(p));
const inSample = (sampleMode) => (population) => sampleMode === "all" || (sampleMode === "students") === isStudentPopulation(population);
// Another sample keeps the chosen populations that it can hold.
const samplePatch = (filters, sampleMode) => ({
  sampleMode, activePopulations: new Set([...filters.activePopulations].filter(inSample(sampleMode))),
});
const without = (set, value) => new Set([...set].filter(item => item !== value));
const EVERY = "__all";

// The names of the filters, and of the other options that a link can hold.
const OPTION_NAMES = {
  population: "Level", domain: "Subject", comparison: "AI compared with", use: "Use of the AI", design: "Study type", outcome: "Test taken",
  timing: "Time of the test", registration: "Registered in advance", sample: "Sample",
  q: "Search", sort: "Sort of the studies", list: "List of studies", view: "Chart or table", plotSort: "Sort of the chart", section: "Page",
};
const wrongLink = (names) => (names.length === 1
  ? `The atlas cannot read one choice in this link (${OPTION_NAMES[names[0]]}), so it shows the default.`
  : `The atlas cannot read some choices in this link (${names.map(name => OPTION_NAMES[name]).join(", ")}), so it shows the defaults.`);

// The groups of the filters, in the order of the page.
function filterGroups(filters, change) {
  const found = (patch) => countStudies(selectView({ ...filters, ...patch }));
  const one = (name, title, field, patchOf = (value) => ({ [field]: value })) => ({
    name, title,
    options: CHOICES[field].map(({ value, label }) => ({ value, label, active: filters[field] === value, studies: found(patchOf(value)) })),
    pick: (value) => change(patchOf(value)),
  });
  const several = (name, title, field, values, colorOf) => ({
    name, title,
    options: [
      { value: EVERY, label: "All", active: filters[field].size === 0, studies: found({ [field]: new Set() }) },
      ...values.map(value => ({ value, label: value, color: colorOf?.(value), active: filters[field].has(value), studies: found({ [field]: new Set([value]) }) })),
    ],
    pick: (value) => change({
      [field]: value === EVERY ? new Set() : filters[field].has(value) ? without(filters[field], value) : new Set([...filters[field], value]),
    }),
  });
  return [
    several("population", filters.sampleMode === "all" ? "Level or occupation" : choiceOf("sampleMode", filters.sampleMode).label,
      "activePopulations", POPULATIONS.filter(inSample(filters.sampleMode))),
    several("subject", OPTION_NAMES.domain, "activeDomains", SUBJECTS, subject => DOMAIN[subject].color),
    one("comparison", OPTION_NAMES.comparison, "comparisonType"),
    one("use", OPTION_NAMES.use, "useMode"),
    one("design", OPTION_NAMES.design, "designMode"),
    one("outcome", OPTION_NAMES.outcome, "outcomeMode"),
    one("timing", OPTION_NAMES.timing, "timingMode"),
    one("registration", OPTION_NAMES.registration, "registrationMode"),
    one("sample", OPTION_NAMES.sample, "sampleMode", value => samplePatch(filters, value)),
  ];
}

// The choices that differ from the default view. `patch` takes one of them back.
function activeChoices(filters, change) {
  const choices = [];
  const add = (key, label, patch) => choices.push({ key, label: label.charAt(0).toUpperCase() + label.slice(1), patch, remove: () => change(patch) });
  for (const value of POPULATIONS) if (filters.activePopulations.has(value)) add(value, value, { activePopulations: without(filters.activePopulations, value) });
  for (const value of SUBJECTS) if (filters.activeDomains.has(value)) add(value, value, { activeDomains: without(filters.activeDomains, value) });
  for (const field of ["comparisonType", "useMode", "designMode", "outcomeMode", "timingMode", "registrationMode", "sampleMode"]) {
    const fallback = DEFAULT_FILTERS[field];
    if (filters[field] !== fallback) add(field, choiceOf(field, filters[field]).scope, field === "sampleMode" ? samplePatch(filters, fallback) : { [field]: fallback });
  }
  if (searchWords(filters.search).length) add("search", `“${filters.search.trim()}”`, { search: "" });
  return choices;
}

// ─── The reader's place on the page ───
const tableBox = () => document.querySelector(".est-table")?.parentElement;
const readPlace = () => ({
  left: window.scrollX, top: window.scrollY, width: document.documentElement.clientWidth,
  // The table scrolls inside its own box, so the box has a position of its own.
  boxLeft: tableBox()?.scrollLeft || 0, boxTop: tableBox()?.scrollTop || 0,
});
function goToPlace({ left = 0, top = 0, width = null, boxLeft = 0, boxTop = 0, focus = null, section = null }) {
  if (section) {
    document.getElementById(section)?.scrollIntoView({ behavior: "instant" });
    return;
  }
  const box = tableBox();
  if (box) { box.scrollLeft = boxLeft; box.scrollTop = boxTop; }
  // The focus comes last, because a row of the chart opens its card where the row stands then.
  window.scrollTo({ left, top, behavior: "instant" });
  const element = focus && document.querySelector(focus);
  const control = element?.matches("a, button") ? element : element?.querySelector("a, button");
  // The page has other positions at another width, for example after a phone was turned.
  if (width && width !== document.documentElement.clientWidth) control?.scrollIntoView({ block: "center", behavior: "instant" });
  control?.focus({ preventScroll: true });
}
// A button can go away with the choice that it removes. The focus then moves to the nearest
// part of the page that stays.
function keepFocus() {
  const chain = [];
  for (let node = document.activeElement; node && node !== document.body; node = node.parentElement) chain.push(node);
  setTimeout(() => {
    const [pressed] = chain;
    if (!pressed || (pressed.isConnected && !pressed.disabled) || (document.activeElement !== document.body && document.activeElement !== pressed)) return;
    const near = chain.find(node => node.isConnected && !node.disabled);
    const target = near?.matches("main") ? near.querySelector("h1") : near;
    if (!target) return;
    if (!target.matches("a, button, input, [tabindex]")) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }, 0);
}
// Safari does not hold the page still when something above the window goes away. A box with
// this ref then moves the page by its own height.
const holdsPage = window.CSS?.supports?.("overflow-anchor", "auto");
const keepPage = (box) => () => {
  if (holdsPage || box.getBoundingClientRect().bottom > 0) return;
  window.scrollBy({ top: -box.offsetHeight - parseFloat(getComputedStyle(box).marginTop), behavior: "instant" });
};
const PLACE_ATTRIBUTES = ["data-estimate-id", "data-paper-key", "data-match-key"];
const currentAddress = () => window.location.pathname + window.location.search + window.location.hash;
const withoutHash = () => { const url = new URL(window.location.href); url.hash = ""; return url; };
// How the reader came to this page: "navigate", "reload", or "back_forward".
const arrivalType = () => performance.getEntriesByType?.("navigation")[0]?.type || "navigate";
// Goes to the anchor in the address, and once more when the web fonts have changed the
// heights above it, unless the reader has moved the page.
function goToAnchor() {
  const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
  if (!target) return;
  target.scrollIntoView({ behavior: "instant" });
  const top = window.scrollY;
  document.fonts?.ready.then(() => { if (window.scrollY === top) target.scrollIntoView({ behavior: "instant" }); });
}

function AppInner() {
  const [initialView] = useState(parseCurrentView);
  const [section, setSection] = useState(initialView.state.section);
  const [selectedPaper, setSelectedPaper] = useState(() => PAPER_BY_KEY.get(initialView.state.paperKey) || null);
  const [estimateKey, setEstimateKey] = useState(initialView.state.estimateKey);
  const [filters, setFilters] = useState(() => asFilters(initialView.state));
  const [sortBy, setSortBy] = useState(initialView.state.sortBy);
  const [listMode, setListMode] = useState(initialView.state.listMode);
  const [view, setView] = useState(initialView.state.view);
  const [plotSort, setPlotSort] = useState(initialView.state.plotSort);
  const [invalidParams, setInvalidParams] = useState(initialView.invalidParams);
  // True while the page shows the selection of the link that opened it.
  const [arrived, setArrived] = useState(() => arrivalType() === "navigate" && !window.history.state);
  const [shareStatus, setShareStatus] = useState("");
  const [manualLink, setManualLink] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  // The button "Show n studies" of the panel brings the results to the top of the screen. The
  // other ways to close the panel leave the page where it was.
  const showResults = useRef(false);
  useLayoutEffect(() => {
    if (panelOpen || !showResults.current) return;
    showResults.current = false;
    document.getElementById("results")?.scrollIntoView({ behavior: "instant" });
  }, [panelOpen]);
  const [place, setPlace] = useState(null);
  const phone = useMediaQuery(PHONE);
  // The entry animation plays only for a reader who arrives at the top of the page. In every
  // other case the page goes to a place at once, and moving content would shift that place.
  const [entry, setEntry] = useState(() => !selectedPaper && !window.location.hash && arrivalType() === "navigate");
  useEffect(() => { if (selectedPaper) setEntry(false); }, [selectedPaper]);

  const change = (patch) => {
    keepFocus();
    setFilters(current => ({ ...current, ...patch }));
    setInvalidParams([]);
    setArrived(false);
  };
  const clearFilters = () => change(DEFAULT_FILTERS);

  const viewState = useMemo(() => ({
    section, paperKey: selectedPaper?.paper_key || null, estimateKey, ...filters, sortBy, listMode, view, plotSort,
  }), [section, selectedPaper, estimateKey, filters, sortBy, listMode, view, plotSort]);
  // The address of the present selection without a study: the links to the studies start from it.
  const browseAddress = useMemo(
    () => serializeViewState({ ...viewState, paperKey: null, estimateKey: null }, withoutHash(), VIEW_OPTIONS), [viewState]);
  const hrefOf = (paper, estimateId = null) =>
    `${browseAddress}&paper=${encodeURIComponent(paper.paper_key)}${estimateId ? `&estimate=${encodeURIComponent(estimateId)}` : ""}`;

  // Replacing the current browse entry avoids one Back step per keystroke.
  // A study opens a separate history entry containing the same selection.
  useEffect(() => {
    const next = serializeViewState(viewState, window.location.href, VIEW_OPTIONS);
    if (next !== currentAddress()) window.history.replaceState(window.history.state, "", next);
    setShareStatus("");
    setManualLink("");
  }, [viewState]);
  // The menu of the About page leads back to this selection.
  useEffect(() => { session.set("home", browseAddress); }, [browseAddress]);

  // The browser tab names the open study, so that a reader with several study tabs
  // can tell them apart. The About page has its own title in about/index.html.
  useEffect(() => {
    document.title = selectedPaper && section !== "creativity"
      ? `${selectedPaper.authors_short} (${selectedPaper.year}) · ${SITE_TITLE}`
      : SITE_TITLE;
  }, [selectedPaper, section]);

  // Browser Back and Forward restore the complete selection and the place on the page.
  const latest = useRef(null);
  useLayoutEffect(() => { latest.current = { viewState, panelOpen }; });
  useEffect(() => {
    const onPop = (event) => {
      // Back closes the filter panel of a phone and keeps the choices made in it.
      if (latest.current.panelOpen) {
        setPanelOpen(false);
        window.history.replaceState(window.history.state, "", serializeViewState(latest.current.viewState, window.location.href, VIEW_OPTIONS));
        return;
      }
      // An entry without a kept place goes to the section in its address. An example is Forward
      // to the results after "Go to the results" and Back.
      const anchor = window.location.hash.slice(1);
      setPlace(event.state?.place ? { ...event.state.place } : anchor ? { section: anchor } : null);
      // A link to a section of this page changes only the anchor.
      if (serializeViewState(latest.current.viewState, window.location.href, VIEW_OPTIONS) === currentAddress()) return;
      const { state, invalidParams: invalid } = parseCurrentView();
      setSelectedPaper(PAPER_BY_KEY.get(state.paperKey) || null);
      setEstimateKey(state.estimateKey);
      setSection(state.section);
      setFilters(asFilters(state));
      setSortBy(state.sortBy);
      setListMode(state.listMode);
      setView(state.view);
      setPlotSort(state.plotSort);
      setInvalidParams(invalid);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (!place) return undefined;
    // Wait until history traversal finishes. Native fragment processing can
    // otherwise move focus back to the page after React restores the row.
    const timer = setTimeout(() => goToPlace(place), 0);
    return () => clearTimeout(timer);
  }, [place]);

  // The page restores the place itself, because its content comes from React. A reload, or
  // Back from another page, returns to the same place. Any other visit goes to the anchor in
  // the address: the browser's own anchor pass runs before React renders.
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    // A reload with an open filter panel closes the panel.
    if (window.history.state?.filterPanel) window.history.replaceState({}, "");
    const saved = arrivalType() === "navigate" ? null : session.get("place");
    const timer = setTimeout(() => (saved?.address === currentAddress() ? goToPlace(saved) : goToAnchor()), 0);
    const leave = () => session.set("place", { address: currentAddress(), ...readPlace() });
    // Back from a section of this page returns to the place of the link.
    const keepPlace = (event) => {
      const link = event.target.closest?.("a[href]");
      if (link?.hash && link.origin === window.location.origin && link.pathname === window.location.pathname && link.search === window.location.search) {
        window.history.replaceState({ ...window.history.state, place: readPlace() }, "");
      }
    };
    const onHash = () => document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    window.addEventListener("pagehide", leave);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", keepPlace, true);
    return () => {
      window.history.scrollRestoration = previous;
      clearTimeout(timer);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", keepPlace, true);
    };
  }, []);

  const openPaper = (paper, element, estimateId = null) => {
    const source = element?.closest(PLACE_ATTRIBUTES.map(name => `[${name}]`).join(", "));
    const attribute = PLACE_ATTRIBUTES.find(name => source?.hasAttribute(name));
    const focus = attribute ? `[${attribute}="${CSS.escape(source.getAttribute(attribute))}"]` : null;
    // The entry of the list keeps the place, so that Back returns to it.
    window.history.replaceState({ ...window.history.state, place: { ...readPlace(), focus } }, "");
    // Preserve the browse fragment so Back does not trigger a second anchor
    // navigation that would override the restored focus and scroll position.
    window.history.pushState({ inApp: true }, "", serializeViewState({ ...viewState, paperKey: paper.paper_key, estimateKey: estimateId }, window.location.href, VIEW_OPTIONS));
    setSelectedPaper(paper);
    setEstimateKey(estimateId);
  };
  const closePaper = () => {
    // If this record was opened in-app, closing = going back, so the Back
    // button afterwards does not reopen it. A direct link leads to the list of studies.
    if (window.history.state?.inApp) {
      // The full record of a result has its own entry (see StudyResults).
      window.history.go(window.history.state.record ? -2 : -1);
      return;
    }
    setSelectedPaper(null);
    setEstimateKey(null);
    window.history.replaceState({}, "", serializeViewState({ ...viewState, paperKey: null, estimateKey: null }, withoutHash(), VIEW_OPTIONS));
    setPlace({ section: "studies" });
  };
  // The menu and the site name lead to the top of the page and keep the filters.
  const goSection = (next) => {
    const now = withoutHash();
    const address = serializeViewState({ ...viewState, section: next, paperKey: null, estimateKey: null }, now, VIEW_OPTIONS);
    if (address === now.pathname + now.search) window.history.replaceState({}, "", address);
    else window.history.pushState({}, "", address);
    setSection(next);
    setSelectedPaper(null);
    setEstimateKey(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  // The filter panel of a phone has its own history entry, so that Back closes it.
  const openPanel = () => {
    window.history.pushState({ filterPanel: true }, "");
    setPanelOpen(true);
  };
  const closePanel = () => {
    if (window.history.state?.filterPanel) window.history.back();
    else setPanelOpen(false);
  };

  const currentViewURL = () => new URL(`${browseAddress}#results`, window.location.origin).href;
  const copyViewLink = async () => {
    const url = currentViewURL();
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      setManualLink("");
      setShareStatus("View link copied. It opens this selection using the current data.");
    } catch {
      setManualLink(url);
      setShareStatus("Clipboard unavailable. Select and copy the view link below.");
    }
  };

  const filteredEstimates = useMemo(() => selectView(filters), [filters]);
  // Per-study average over the estimates in the current view, so that the cards and their
  // order match what the chart shows.
  const viewStats = useMemo(() => {
    const byStudy = new Map();
    filteredEstimates.forEach(e => { byStudy.set(e.paper_key, [...(byStudy.get(e.paper_key) || []), e]); });
    return new Map([...byStudy].map(([key, rows]) => {
      const effects = rows.map(e => e.effect_size_sd).filter(effect => effect != null);
      return [key, { mean: effects.length ? effects.reduce((a, b) => a + b, 0) / effects.length : null, domains: domainsIn(rows) }];
    }));
  }, [filteredEstimates]);

  if (section === "creativity") {
    return <CreativityPage onSection={goSection} />;
  }

  if (selectedPaper) {
    return (
      <div style={{ background: C.paper, minHeight: "100vh" }}>
        <SiteHeader active="learning" onSection={goSection} homeHref={browseAddress} />
        <ReportCard paper={selectedPaper} estimates={ESTIMATES_RAW} estimateKey={estimateKey} onBack={closePaper} />
        <Footer homeHref={browseAddress} />
      </div>
    );
  }

  const { search, sampleMode, comparisonType, outcomeMode, timingMode } = filters;
  const words = searchWords(search);
  const groups = filterGroups(filters, change);
  const choices = activeChoices(filters, change);
  const panelChoices = choices.filter(choice => choice.key !== "search");
  const nFound = viewStats.size;
  const plotted = filteredEstimates.filter(isPlottableEstimate);
  const nPlottedStudies = countStudies(plotted);
  const nWithoutPlot = filteredEstimates.length - plotted.length;
  const average = pooledAverage(filteredEstimates);
  const withAI = outcomeMode !== "without_ai";
  const nPooledWithAI = filteredEstimates.filter(e => isPoolableEstimate(e) && e.outcome_with_ai).length;
  const nPooledNotStated = filteredEstimates.filter(e => isPoolableEstimate(e) && !e.outcome_with_ai && testNotStated(e)).length;
  const selection = {
    designMode: filters.designMode, sampleMode, activeDomains: [...filters.activeDomains], activePopulations: [...filters.activePopulations],
    comparisonType, useMode: filters.useMode, outcomeMode, timingMode, registrationMode: filters.registrationMode, search: words.length ? search : "", view, plotSort, sortBy,
  };
  const scope = (field) => choiceOf(field, filters[field]).scope;
  const scopeDescription = [
    scope("designMode"), scope("registrationMode"), scope("sampleMode"),
    filters.activeDomains.size ? SUBJECTS.filter(s => filters.activeDomains.has(s)).join(" / ") : "all subjects",
    filters.activePopulations.size ? POPULATIONS.filter(p => filters.activePopulations.has(p)).join(" / ") : null,
    scope("comparisonType"), scope("useMode"), scope("outcomeMode"), scope("timingMode"),
    words.length ? `search: “${search.trim()}”` : null,
  ].filter(Boolean).join(" · ");

  // The studies: first the ones in the view, then the ones that the filters hide.
  const matching = words.length ? PAPERS_RAW.filter(p => matchesSearch(SELECT_OPTIONS.searchTexts.get(p.paper_key), words)) : PAPERS_RAW;
  const byAuthor = (a, b) => a.authors_short.localeCompare(b.authors_short);
  const bySort = {
    effect: (a, b) => (viewStats.get(b.paper_key)?.mean ?? -999) - (viewStats.get(a.paper_key)?.mean ?? -999) || byAuthor(a, b),
    year: (a, b) => (b.year || 0) - (a.year || 0) || byAuthor(a, b),
    author: byAuthor,
  }[sortBy];
  const inView = matching.filter(p => viewStats.has(p.paper_key)).sort(bySort);
  const outside = matching.filter(p => !viewStats.has(p.paper_key)).sort(bySort);
  const showOutside = outside.length > 0 && (words.length > 0 || listMode === "all");

  // A link to a study that is not in the atlas gets its own notice at the top of the page.
  const missingStudy = invalidParams.includes("paper");
  const otherInvalid = invalidParams.filter(name => name !== "paper");
  const averageText = average
    ? `Average of ${nStudies(average.k)}: ${fmtSD(average.mean)} SD, 95% CI ${fmtCI(average.lo, average.hi)}.`
    : nFound === 0 ? "No study matches it." : `${noAverage(filteredEstimates)}.`;
  const criteria = words.length ? "the filters and the search" : "the filters";
  const countText = `${nFound} of ${PAPERS_RAW.length} studies ${nFound === 1 ? "matches" : "match"} ${criteria}.`;
  const small = { fontFamily: F.sans, fontSize: 12.5, lineHeight: 1.6, color: C.ink2 };
  const notice = {
    marginTop: 22, padding: "12px 16px", background: C.paperDeep, borderLeft: `3px solid ${C.accent}`,
    display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "6px 16px", flexWrap: "wrap",
    fontFamily: F.sans, fontSize: 13.5, lineHeight: 1.55, color: C.ink,
  };

  const searchBox = (
    <SearchBox label="Search for a study" placeholder="Author, title, country, tool…" value={search} onChange={value => change({ search: value })} width={phone ? "100%" : 380} />
  );
  const searchMatches = (
    <SearchMatches query={search} inView={inView} outside={outside} hrefOf={hrefOf} onOpen={openPaper}
      onShowAll={() => document.getElementById("studies")?.scrollIntoView()} />
  );
  const viewScope = (
    <p data-testid="view-scope" style={{ ...small, marginBottom: phone ? 12 : 11 }}>
      <strong style={{ color: C.ink }}>Current view:</strong> {scopeDescription}.
      {/* A shared link opens here, below the filters. A phone has its own button above the chart. */}
      {!phone && choices.length > 0 && <>{" "}<TextBtn className="text-link no-print" onClick={clearFilters} style={{ fontSize: 12.5, lineHeight: "inherit", padding: 0 }}>Show the default view</TextBtn></>}
    </p>
  );
  const shareButtons = (
    <>
      <GhostBtn small onClick={copyViewLink}>Copy view link</GhostBtn>
      <GhostBtn small onClick={() => downloadCSV(filteredEstimates, PAPERS_RAW, { viewUrl: currentViewURL(), selection })}>↓ CSV (filtered)</GhostBtn>
      <GhostBtn small onClick={() => downloadCSV(ESTIMATES_RAW, PAPERS_RAW, { full: true })}>↓ CSV (full dataset)</GhostBtn>
    </>
  );
  const shareMessage = (
    <div className="no-print">
      <p role="status" style={{ ...small, marginBottom: shareStatus ? 10 : 0 }}>{shareStatus}</p>
      {manualLink && <input aria-label="View link" className="field" value={manualLink} readOnly onFocus={event => event.target.select()} style={{ display: "block", width: "100%", marginBottom: 12, padding: 9, fontFamily: F.mono, border: `1px solid ${C.rule}` }} />}
    </div>
  );
  // Each button takes one choice back, and says how many studies return.
  const nothing = filteredEstimates.length === 0 && (
    <NothingMatches onClear={clearFilters}
      message={`No studies match ${criteria}.${outside.length > 0 && words.length > 0
        ? ` Your search finds ${nStudies(outside.length)} outside the current filters. The list under the search box has ${outside.length === 1 ? "a link to it" : "links to them"}.` : ""}`}
      choices={choices.map(choice => ({ ...choice, studies: countStudies(selectView({ ...filters, ...choice.patch })) })).filter(choice => choice.studies > 0)} />
  );

  // ── Browse view ───────────────────────────────────────────────────────────
  return (
    <div className={entry ? undefined : "no-entry"} style={{ background: C.paper, minHeight: "100vh", color: C.ink }}>
      <SiteHeader active="learning" onSection={goSection} homeHref={browseAddress} />

      <main className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "0 28px" }}>
        {/* A link to a study that the atlas does not hold, for example one that a release removed. */}
        {missingStudy && (
          <div ref={keepPage} role="status" data-testid="missing-study" style={notice}>
            <span>
              This link points to a study that is not in the atlas. The study may have been removed.{" "}
              <a href="#studies" className="text-link">See the studies in the atlas</a>.
            </span>
            <TextBtn onClick={() => { keepFocus(); setInvalidParams(otherInvalid); }}>Dismiss</TextBtn>
          </div>
        )}
        {/* The first screen shows the default view. A link can open another selection. */}
        {(otherInvalid.length > 0 || (arrived && choices.length > 0)) && (
          <div ref={keepPage} role="status" data-testid="link-selection" className="no-print" style={notice}>
            <span>
              {otherInvalid.length > 0 && <>{wrongLink(otherInvalid)} </>}
              {arrived && choices.length > 0 && <><strong style={{ fontWeight: 600 }}>The chart and the list of studies show a selection: {choices.map(choice => choice.label).join(", ")}.</strong> {averageText} The average at the top of the page is for the default view.</>}
            </span>
            <span style={{ display: "inline-flex", gap: "2px 18px", flexWrap: "wrap" }}>
              <a href="#results" className="text-link" style={{ fontSize: 13, lineHeight: "18px", padding: "4px 0" }}>Go to the results</a>
              {choices.length > 0 && <TextBtn onClick={clearFilters}>Show the default view</TextBtn>}
            </span>
          </div>
        )}
        <Hero papers={PAPERS_RAW} estimates={ESTIMATES_RAW} defaultEstimates={DEFAULT_ESTIMATES} pooled={DEFAULT_AVERAGE} />

        {/* ── Section 01 · The evidence ── */}
        <section id="evidence" style={{ marginTop: 64 }}>
          <SectionHead
            index="01"
            title="The evidence"
            sub={`Filter the studies below. ${CAN_HOVER ? "Click" : "Tap"} a row to open its study.`}
          />

          {phone ? (
            <div className="no-print" style={{ marginBottom: 14 }}>{searchBox}{searchMatches}</div>
          ) : (
            <FilterBox groups={groups} nActive={choices.length} onClear={clearFilters}>{searchBox}{searchMatches}</FilterBox>
          )}

          <div id="results">
            {phone ? (
              <PhoneControls choices={panelChoices} found={nFound} onOpenFilters={openPanel} onClear={() => change({ ...DEFAULT_FILTERS, search })}
                view={view} onView={setView} plotSort={plotSort} onPlotSort={setPlotSort} />
            ) : (
              <>
                {viewScope}
                <div className="toolbar no-print" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 12, flexWrap: "wrap" }}>
                  <ViewSwitch view={view} onChange={setView} />
                  <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                    {view === "chart" && <PlainTabs label="Sort" options={PLOT_SORTS} value={plotSort} onChange={setPlotSort} />}
                    <span style={SC({ fontSize: 9.5, color: C.ink3 })}>
                      {view === "chart"
                        ? `${plotted.length} plotted ${plotted.length === 1 ? "estimate" : "estimates"} · ${nStudies(nPlottedStudies)}`
                        : `${filteredEstimates.length} ${filteredEstimates.length === 1 ? "record" : "records"} · ${nStudies(nFound)}`}
                    </span>
                    {shareButtons}
                  </div>
                </div>
                {shareMessage}
              </>
            )}

            {view === "chart" ? (
              <>
                {plotted.length > 0 && <ReadingNote comparisonType={comparisonType} sampleMode={sampleMode} subjects={domainsIn(plotted)} phone={phone} />}
                <ForestPlot estimates={filteredEstimates} onOpen={openPaper} hrefOf={hrefOf} sortMode={plotSort} comparisonType={comparisonType} withAI={withAI}>
                  {nothing || (
                    <NothingMatches message="The matching records have no standardized effect or no confidence interval, so the chart cannot show them.">
                      <TextBtn onClick={() => setView("table")} style={{ marginTop: 8 }}>Open the table</TextBtn>
                    </NothingMatches>
                  )}
                </ForestPlot>
              </>
            ) : nothing || (
              <EstimatesTable estimates={filteredEstimates} onOpen={openPaper} hrefOf={hrefOf} />
            )}

            {/* Notes on the average, the rows, the links, and the files */}
            <div data-testid="chart-notes" style={{ ...small, marginTop: 12, maxWidth: 860 }}>
              {view === "chart" && plotted.length > 0 && (
                <p>
                  {average
                    ? `Average (random effects): ${fmtSD(average.mean)} SD (95% CI ${fmtCI(average.lo, average.hi)}) across ${average.k} studies, from ${average.nEstimates} estimates (DerSimonian–Laird, τ̂² = ${average.tau2.toFixed(3)}). A study with several estimates counts once.`
                    : `${noAverage(filteredEstimates)}. The atlas shows an average only when at least three studies enter it.`}
                  {average && nPooledWithAI + nPooledNotStated > 0 && ` The average includes ${[
                    nPooledWithAI > 0 && `${nPooledWithAI} ${nPooledWithAI === 1 ? "estimate" : "estimates"} measured with AI in use`,
                    nPooledNotStated > 0 && `${nPooledNotStated} ${nPooledNotStated === 1 ? "estimate" : "estimates"} from tests for which the paper does not say if students could use AI`,
                  ].filter(Boolean).join(" and ")}. The average at the top of the page covers only tests taken without AI.`}
                  {plotted.some(beyondAxis) && ` ${ARROW_NOTE} The value at the right is the full estimate.`}
                  {plotted.some(e => !isPoolableEstimate(e)) && " Pale markers of one size are estimates that stay out of the average, because they use school-level units or lack a standard error."}
                </p>
              )}
              {filteredEstimates.some(e => e.effect_unit === "school_mean_sd") && (
                <p style={{ marginTop: 7 }}>Campos et al. report effects in standard deviations of school means. The size of these effects cannot be compared with the effects of other studies, and they stay out of the average.</p>
              )}
              {view === "chart" && plotted.length > 0 && nWithoutPlot > 0 && (
                <p style={{ marginTop: 7 }}>
                  {filteredEstimates.length} estimate records from {nStudies(nFound)} match {criteria}. {nWithoutPlot} of them {nWithoutPlot === 1 ? "has" : "have"} no
                  standardized effect or no confidence interval, so only the table and the CSV file show {nWithoutPlot === 1 ? "it" : "them"}.
                </p>
              )}
              {timingMode !== "all" && (
                <p style={{ marginTop: 7 }}>
                  “Immediate” and “delayed” follow each study’s own timing, and the delays differ across studies. The two groups contain different studies, so the difference between their averages does not show how much people forget.
                </p>
              )}
              {phone && <div className="no-print" style={{ marginTop: 16 }}>{viewScope}<div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>{shareButtons}</div>{shareMessage}</div>}
              <p className="no-print" style={{ marginTop: 7 }}>
                A shared link opens this selection with the latest data. The <a href={`${import.meta.env.BASE_URL}about/#data-releases`} className="text-link">archived releases</a> keep the data and the calculation code of earlier versions.
              </p>
            </div>
          </div>
        </section>

        {/* ── Section 02 · The studies ── */}
        <section id="studies" style={{ marginTop: 72 }}>
          <SectionHead
            index="02"
            title="The studies"
            sub="Each card shows one study and its average standardized effect across the main estimates that match the filters. Open a card for the study design, incentives, recorded estimates, and PDF."
            right={(
              <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "10px 16px", flexWrap: "wrap", width: phone ? "100%" : "auto" }}>
                <SearchBox label="Search the list of studies" placeholder="Author, title, country, tool…" value={search} onChange={value => change({ search: value })} width={phone ? "100%" : 240} />
                <PlainTabs label="Sort" options={CARD_SORTS} value={sortBy} onChange={setSortBy} />
              </div>
            )}
          />

          <p data-testid="list-count" style={{ ...small, fontSize: 13.5, display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "0 14px", margin: "-8px 0 14px" }}>
            <span>{countText}</span>
            {words.length === 0 && outside.length > 0 && (nFound > 0 || listMode !== "all") && (
              <TextBtn className="text-link no-print" onClick={() => setListMode(listMode === "all" ? "matching" : "all")} style={{ fontSize: 13.5 }}>
                {listMode !== "all" ? `Show all ${PAPERS_RAW.length} studies` : nFound === 1 ? "Show only the study that matches" : `Show only the ${nFound} that match`}
              </TextBtn>
            )}
          </p>

          {inView.length === 0 ? (
            <NothingMatches message={`No studies match ${criteria}.`} />
          ) : (
            <div className="grid-cards" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 14 }}>
              {inView.map((p, idx) => (
                <StudyCard key={p.paper_key} paper={p} href={hrefOf(p)} onOpen={openPaper} idx={idx} stats={viewStats.get(p.paper_key)} />
              ))}
            </div>
          )}
          {showOutside && (
            <div data-testid="outside-studies" style={{ marginTop: 30 }}>
              <h3 style={{ fontFamily: F.serif, fontSize: 20, fontWeight: 600, lineHeight: 1.25 }}>Outside the current filters ({outside.length})</h3>
              <p style={{ ...small, margin: "4px 0 13px" }}>
                {outside.length === 1 ? "This study is" : "These studies are"} in the atlas, but {outside.length === 1 ? "it does" : "they do"} not match the filters. {outside.length === 1 ? "Its card shows" : "Their cards show"} no effect.
              </p>
              <div className="grid-cards" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 14 }}>
                {outside.map((p, idx) => <StudyCard key={p.paper_key} paper={p} href={hrefOf(p)} onOpen={openPaper} idx={idx} />)}
              </div>
            </div>
          )}

          <NotesBand />
        </section>
        {/* A screen reader says one sentence after each change of the filters or the search. */}
        <p role="status" className="sr-only" data-testid="spoken-count">{words.length ? searchSummary(search, inView, outside) : countText}</p>
      </main>

      <Footer homeHref={browseAddress} />
      {panelOpen && (
        <FilterPanel groups={groups} found={nFound} nActive={panelChoices.length} onClear={() => change({ ...DEFAULT_FILTERS, search })} onClose={closePanel}
          onShow={() => { showResults.current = true; closePanel(); }} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <>
      <style>{GCSS}</style>
      <ErrorBoundary>
        <AppInner />
      </ErrorBoundary>
    </>
  );
}
