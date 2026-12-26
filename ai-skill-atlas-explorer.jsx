import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useId } from "react";
import PAPERS_RAW from "./src/papers.json";
import ESTIMATES_RAW from "./src/estimates.json";
import CREATIVITY_DATA from "./src/creativity_papers.json";
import { randomEffectsMean, ciOf, bibtexAuthors, filterEstimates, isPlottableEstimate, isPoolableEstimate, preregisteredEstimateIds, chartRowLabels, fullStudyLabel, cutAtWord } from "./src/shared.mjs";
import RELEASE from "./src/release.json";
import RELEASE_INDEX from "./public/releases/index.json";
import EVIDENCE_METADATA from "./src/evidence_metadata.json";
import { resolveStudyMetadata, resolveEstimateMetadata, formatSample, UNIT_MEANINGS } from "./src/evidence-metadata.mjs";
import { parseViewState, serializeViewState } from "./src/view-state.mjs";
import { buildEstimatesCSV } from "./src/export.mjs";

// ─── Formatters ───
const fmt = (n) => (n == null ? "—" : n.toLocaleString());
const fmtSD = (n) => (n == null ? "—" : (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(2));
const fmtSE = (n) => (n == null ? "—" : n.toFixed(3));
const fmtCI = (lo, hi) => (lo == null || hi == null ? "—" : `[${fmtSD(lo)}, ${fmtSD(hi)}]`);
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
  accent: "#1D4E89",       // scholarly blue — pooled estimate, links, active
  accentSoft: "rgba(29,78,137,0.08)",
  pos: "#1A5632",
  neg: "#8C1D18",
};

// ─── Domain palette (continuous with paper Figure 5) ───
const DOMAIN = {
  "Math":              { color: "#7B1F1F", symbol: "circle"   },
  "Coding":            { color: "#9A5410", symbol: "square"   },
  "Writing":           { color: "#1F5A2F", symbol: "triangle" },
  "Language":          { color: "#24509E", symbol: "cross"    },
  "Science":           { color: "#50555E", symbol: "diamond"  },
  "Engineering":       { color: "#155E75", symbol: "square"   },
  "Economics":         { color: "#5B2E83", symbol: "triangle" },
  "Medicine":          { color: "#0E7C5B", symbol: "circle"   },
  "General knowledge": { color: "#3D3A35", symbol: "diamond"  },
  "Mixed":             { color: "#6E6759", symbol: "circle"   },
};
const DOMAIN_ORDER = ["Math", "Coding", "Writing", "Language", "Economics", "Medicine", "Science", "Engineering", "General knowledge", "Mixed"];

const POPULATION_ORDER = [
  "Elementary", "Middle school", "High school",
  "Undergraduate", "Graduate", "University (mixed)",
  "Adults general", "Professional",
];

// Sample scope: the default view shows student samples (matching the paper's
// curated meta-analysis). Adult online-panel and professional samples sit
// behind the Sample filter. Any population category not listed here counts
// as a student sample.
const NON_STUDENT_POPULATIONS = new Set(["Adults general", "Professional"]);
const isStudentPaper = (p) => !NON_STUDENT_POPULATIONS.has(p.population_category);
// Estimates of studies registered before their outcome data (see src/shared.mjs).
const PREREGISTERED_IDS = preregisteredEstimateIds(PAPERS_RAW, ESTIMATES_RAW);
const VIEW_OPTIONS = {
  domains: [...new Set(ESTIMATES_RAW.map(e => e.learning_domain).filter(Boolean))],
  populations: [...new Set(PAPERS_RAW.map(p => p.population_category).filter(Boolean))],
  paperKeys: PAPERS_RAW.map(p => p.paper_key),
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
html { scroll-behavior: smooth; }
body { background: ${C.paper}; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; font-family: ${F.sans}; color: ${C.ink}; }
::selection { background: ${C.ink}; color: ${C.paper}; }
a { color: inherit; text-decoration: none; }
button { font: inherit; }
:focus-visible { outline: 2px solid ${C.accent}; outline-offset: 2px; }
#evidence, #studies { scroll-margin-top: 120px; }
::-webkit-scrollbar { width: 5px; height: 5px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: ${C.rule}; border-radius: 3px; }
@keyframes fadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes drawIn { from { opacity: 0; transform: scaleX(0.96); } to { opacity: 1; transform: scaleX(1); } }
.hover-row:hover { background: ${C.paperDeep} !important; }
.est-table th:first-child, .est-table td:first-child { position: sticky; left: 0; box-shadow: 1px 0 0 ${C.ruleSoft}; }
.est-table th:first-child { z-index: 3 !important; }
.est-table td:first-child { z-index: 1; background: ${C.paperHi}; }
.est-table tr.hover-row:hover td:first-child { background: ${C.paperDeep}; }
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
@media (max-width: 620px) {
  .wrap { padding-left: 18px !important; padding-right: 18px !important; }
  .grid-cards { grid-template-columns: 1fr 1fr !important; gap: 10px !important; }
  .nav-links { gap: 12px !important; }
  .toolbar { flex-direction: column; align-items: stretch !important; }
  .est-table th:first-child, .est-table td:first-child { min-width: 150px !important; width: 150px; max-width: 150px; }
}
@media (max-width: 460px) {
  .grid-cards { grid-template-columns: 1fr !important; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;

// DerSimonian–Laird pooling, shared CI, and BibTeX helpers live in
// src/shared.mjs so the smoke tests exercise the exact production logic.

// ────────────────────────────────────────────────────────────────────────────
// Atoms
// ────────────────────────────────────────────────────────────────────────────

// Wordmark glyph: a miniature forest plot
function Glyph({ size = 26, color = C.ink }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" style={{ display: "block" }}>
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
    <div style={{ marginBottom: 22 }}>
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

// ────────────────────────────────────────────────────────────────────────────
// Site header — shared masthead
// active: "learning" | "creativity" | "about"
// onSection: optional in-app section switcher; falls back to hrefs
// ────────────────────────────────────────────────────────────────────────────
function SiteHeader({ active, onSection, onHome }) {
  const base = import.meta.env.BASE_URL;
  const NavItem = ({ id, label, badge, href }) => {
    const [h, setH] = useState(false);
    const isActive = active === id;
    const style = {
      fontFamily: F.mono, fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase",
      color: isActive ? C.ink : (h ? C.ink : C.ink2),
      background: "none", border: "none", cursor: "pointer", padding: "4px 0",
      borderBottom: isActive ? `2px solid ${C.ink}` : "2px solid transparent",
      transition: "color 0.15s", display: "inline-flex", alignItems: "baseline", gap: 5,
    };
    const inner = (
      <>
        {label}
        {badge && <span style={{ fontSize: 8.5, color: C.accent, letterSpacing: "0.1em", fontWeight: 600 }}>{badge}</span>}
      </>
    );
    const handlers = { onMouseEnter: () => setH(true), onMouseLeave: () => setH(false) };
    if (onSection && (id === "learning" || id === "creativity")) {
      return <button style={style} onClick={() => onSection(id)} {...handlers}>{inner}</button>;
    }
    return <a style={style} href={href} {...handlers}>{inner}</a>;
  };

  return (
    <header style={{ position: "sticky", top: 0, zIndex: 100, background: C.paper }}>
      <div className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "0 28px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, padding: "15px 0 13px", flexWrap: "wrap" }}>
          <a
            href={base}
            onClick={onHome ? (e) => { e.preventDefault(); onHome(); } : undefined}
            style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer" }}
          >
            <Glyph size={25} />
            <div style={{ fontFamily: F.serif, fontSize: 19.5, fontWeight: 650, letterSpacing: "-0.012em", lineHeight: 1.05, color: C.ink }}>
              The AI <span style={{ fontStyle: "italic", fontWeight: 500 }}>&amp;</span> Human Skill Atlas
            </div>
          </a>
          <nav className="nav-links" style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <NavItem id="learning" label="Learning" href={base} />
            {SHOW_CREATIVITY && <NavItem id="creativity" label="Creativity" badge="β" href={`${base}?section=creativity`} />}
            <NavItem id="about" label="About" href={`${base}about/`} />
          </nav>
        </div>
        <DoubleRule />
      </div>
    </header>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Hero strip plot — every estimate as one dot on the effect-size axis
// ────────────────────────────────────────────────────────────────────────────
function StripPlot({ estimates, pooled, height = 92 }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(1084);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const xMin = -1.0, xMax = 1.0;
  const axisY = height - 26;
  const xScale = (x) => ((Math.max(xMin, Math.min(xMax, x)) - xMin) / (xMax - xMin)) * width;
  const ticks = [-1, -0.5, 0, 0.5, 1];

  // Deterministic vertical jitter (golden-ratio sequence) so dots don't pile up
  const dots = estimates
    .filter(e => e.effect_size_sd != null)
    .map((e, i) => ({
      x: xScale(e.effect_size_sd),
      y: axisY - 14 - ((i * 0.618034) % 1) * (axisY - 34),
      color: (DOMAIN[e.learning_domain] || DOMAIN.Mixed).color,
      key: e.estimate_id,
    }));

  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={width} height={height} style={{ display: "block", overflow: "visible" }} aria-hidden="true">
        {/* zero line */}
        <line x1={xScale(0)} y1={6} x2={xScale(0)} y2={axisY} stroke={C.ink3} strokeWidth={1} strokeDasharray="2 3" />
        {/* dots */}
        {dots.map((d, i) => (
          <circle key={d.key} cx={d.x} cy={d.y} r={3.4} fill={d.color} opacity={0.82}
            style={{ animation: `fadeIn 0.5s ease ${Math.min(i * 0.012, 0.7)}s both` }} />
        ))}
        {/* pooled diamond marker on the axis */}
        {pooled && (
          <polygon
            points={`${xScale(pooled.mean)},${axisY - 7} ${xScale(pooled.hi)},${axisY} ${xScale(pooled.mean)},${axisY + 7} ${xScale(pooled.lo)},${axisY}`}
            fill={C.accent}
          />
        )}
        {/* axis */}
        <line x1={0} y1={axisY} x2={width} y2={axisY} stroke={C.ink} strokeWidth={1} />
        {ticks.map(t => (
          <g key={t}>
            <line x1={xScale(t)} y1={axisY} x2={xScale(t)} y2={axisY + 5} stroke={C.ink} strokeWidth={1} />
            <text x={xScale(t)} y={axisY + 18} textAnchor="middle" fontFamily={F.mono} fontSize={10} fill={C.ink2}>
              {t > 0 ? `+${t.toFixed(1)}` : t === 0 ? "0" : `−${Math.abs(t).toFixed(1)}`}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Hero
// ────────────────────────────────────────────────────────────────────────────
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
        {/* Left: headline */}
        <div>
          <h1 style={{
            fontFamily: F.serif, fontWeight: 650, color: C.ink,
            fontSize: "clamp(34px, 4.6vw, 52px)", lineHeight: 1.08, letterSpacing: "-0.02em",
            animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.05s both",
          }}>
            Does AI hurt or help learning?
          </h1>
          <p style={{
            fontFamily: F.sans, fontSize: 16, lineHeight: 1.62, color: C.ink2,
            maxWidth: 560, marginTop: 22,
            animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.12s both",
          }}>
            Explore evidence on how generative AI affects learning. The default pooled view
            covers randomized experiments with student samples. We report standardized effects
            when the source provides enough information. Other records remain available in
            study reports and downloads.
          </p>
        </div>

        {/* Right: pooled estimate panel */}
        <div className="hero-pooled" style={{
          borderLeft: `1px solid ${C.rule}`, paddingLeft: 32,
          animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.18s both",
        }}>
          <div style={SC({ fontSize: 10, color: C.ink3 })}>Pooled learning effect</div>
          {pooled ? (
            <>
              <div style={{
                fontFamily: F.serif, fontSize: 64, fontWeight: 650, lineHeight: 1,
                color: pooled.mean >= 0 ? C.pos : C.neg, marginTop: 10, letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
              }}>
                {fmtSD(pooled.mean)}
                <span style={{ fontSize: 19, color: C.ink3, fontWeight: 500, marginLeft: 8, letterSpacing: 0 }}>SD</span>
              </div>
              <div style={{ fontFamily: F.mono, fontSize: 12.5, color: C.ink2, marginTop: 10 }}>
                95% CI {fmtCI(pooled.lo, pooled.hi)}
              </div>
              <p style={{ fontFamily: F.sans, fontSize: 12, lineHeight: 1.6, color: C.ink3, marginTop: 12 }}>
                Random-effects pooled estimate from {pooled.k} studies with student
                samples, comparing AI with business-as-usual. A study with several estimates
                counts once. Learning is assessed without AI. Use the Sample filter below to
                view adult and professional samples.
              </p>
            </>
          ) : (
            <div style={{ fontFamily: F.mono, fontSize: 13, color: C.ink3, marginTop: 12 }}>—</div>
          )}
        </div>
      </div>

      {/* Strip plot */}
      <div style={{ marginTop: 40, animation: "fadeUp 0.55s cubic-bezier(.22,1,.36,1) 0.24s both" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <span style={SC({ fontSize: 9.5, color: C.ink3 })}>Each dot is one estimate from a student sample · effect on learning, in standard deviations</span>
          <span style={{ display: "inline-flex", gap: 14, flexWrap: "wrap" }}>
            {DOMAIN_ORDER.filter(d => defaultEstimates.some(e => e.learning_domain === d)).map(d => (
              <span key={d} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: F.sans, fontSize: 11, color: C.ink2 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: DOMAIN[d].color, display: "inline-block" }} />
                {d}
              </span>
            ))}
          </span>
        </div>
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
        Counts cover the full learning dataset, including secondary records. Only {fmt(nStandardized)} of {fmt(estimates.length)} records have a standardized effect; fewer have an uncertainty interval. Study locations count distinct country and multi-country entries. A study that names no country adds none. Sample counts may refer to people, sessions, or other observations, so they are not added together.
      </p>
    </section>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Filter chips
// ────────────────────────────────────────────────────────────────────────────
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

function FilterRow({ label, options, active, onToggle, colorMap, isRadio, last }) {
  if (!options || options.length === 0) return null;
  return (
    <div role="group" aria-label={`${label} filter`} style={{
      display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap",
      padding: "11px 0", borderBottom: last ? "none" : `1px solid ${C.ruleSoft}`,
    }}>
      <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), minWidth: 96, paddingTop: 4 }}>{label}</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flex: 1, alignItems: "center" }}>
        {options.map((opt) => {
          const value = typeof opt === "string" ? opt : opt.value;
          const optLabel = typeof opt === "string" ? opt : opt.label;
          const color = colorMap ? colorMap[value] : null;
          return (
            <Chip key={value} label={optLabel} active={active.has(value)} onClick={() => onToggle(value)} color={color} />
          );
        })}
        {!isRadio && [...active].some(v => v !== "__all") && (
          <button
            onClick={() => onToggle("__all")}
            style={{
              background: "none", border: "none", color: C.ink3, fontSize: 10.5,
              cursor: "pointer", fontFamily: F.mono, textDecoration: "underline",
              letterSpacing: "0.06em", padding: "6px", lineHeight: "14px", textTransform: "uppercase",
            }}>clear</button>
        )}
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Marker shapes (SVG)
// ────────────────────────────────────────────────────────────────────────────
function Marker({ shape, color, size = 7, cx, cy, opacity = 1 }) {
  const baseProps = { fill: color, stroke: C.paperHi, strokeWidth: 1, opacity };
  switch (shape) {
    case "circle":
      return <circle cx={cx} cy={cy} r={size} {...baseProps} />;
    case "square":
      return <rect x={cx - size * 0.9} y={cy - size * 0.9} width={size * 1.8} height={size * 1.8} {...baseProps} />;
    case "triangle":
      return <polygon points={`${cx},${cy - size * 1.1} ${cx - size},${cy + size * 0.8} ${cx + size},${cy + size * 0.8}`} {...baseProps} />;
    case "diamond":
      return <polygon points={`${cx},${cy - size * 1.15} ${cx + size * 1.15},${cy} ${cx},${cy + size * 1.15} ${cx - size * 1.15},${cy}`} {...baseProps} />;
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

// ────────────────────────────────────────────────────────────────────────────
// Forest plot — the centerpiece
// ────────────────────────────────────────────────────────────────────────────
function OverflowArrow({ x, y, direction, color, size = 6, opacity = 1, stroke }) {
  const baseX = x + (direction === "left" ? size : -size);
  return <polygon points={`${x},${y} ${baseX},${y - size * 0.65} ${baseX},${y + size * 0.65}`} fill={color} opacity={opacity} stroke={stroke} strokeWidth={stroke ? 1.5 : 0} />;
}

const MIN_PLOT_W = 280;      // the narrowest plot; a narrower box scrolls sideways
const ZEBRA = "#F7F6F3";     // every second row
const ROW_HOVER = "#EDEBE6"; // the row under the pointer

// A row label on at most two lines of at most lineChars characters.
const twoLines = (label, lineChars) => {
  if (label.length <= lineChars) return [label];
  let at = label.lastIndexOf(" ", lineChars);
  if (at < lineChars * 0.5) at = lineChars;
  return [label.slice(0, at).trimEnd(), cutAtWord(label.slice(at).trimStart(), lineChars)];
};

// Width in px of a row label in the site's font, at the weight of the row under the
// pointer, which is the widest. Measured on a canvas.
let labelRuler = null;
const labelWidth = (text) => {
  if (labelRuler === null) labelRuler = document.createElement("canvas").getContext("2d") || false;
  if (!labelRuler) return text.length * 5.9;
  labelRuler.font = `600 11px ${F.sans}`;
  return labelRuler.measureText(text).width;
};

// The row labels of a plot, cut so that none is wider than `space` px in the real font. The
// limit starts from the average letter width and goes down until no label is too wide and
// no two rows read the same. Stacked rows may use two lines.
function fitRowLabels(rows, stacked, space) {
  let chars = Math.min(70, Math.floor(space / 5.2));
  for (;;) {
    const labels = chartRowLabels(rows, stacked ? 2 * chars - 20 : chars);
    const lines = labels.map(label => (stacked ? twoLines(label, chars) : [label]));
    const fits = lines.every(pair => pair.every(line => labelWidth(line) <= space));
    const distinct = new Set(lines.map(pair => pair.join(" "))).size === lines.length;
    if (chars <= 16 || (fits && distinct)) return { labels, lines };
    chars -= 1;
  }
}

function ForestPlot({ estimates, papers, onSelectPaper, sortMode = "effect" }) {
  const [hovered, setHovered] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const clipId = `forest-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // The plot is as wide as its box, so that it needs no sideways scrolling on a
  // tablet or a phone. Measure the box before the browser paints.
  const [box, setBox] = useState(null);
  const [boxW, setBoxW] = useState(() => Math.min(1082, Math.max(MIN_PLOT_W, window.innerWidth - 58)));
  useLayoutEffect(() => {
    if (!box) return undefined;
    const read = () => setBoxW(Math.floor(box.clientWidth));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  const width = Math.max(MIN_PLOT_W, boxW);
  // A web font that arrives after the first render changes the width of the labels.
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    if (!document.fonts?.addEventListener) return undefined;
    const bump = () => setFontEpoch(n => n + 1);
    document.fonts.addEventListener("loadingdone", bump);
    return () => document.fonts.removeEventListener("loadingdone", bump);
  }, []);
  // The hover card's height depends on its text. Measure it before the browser
  // paints, so that the card can go above a row when the space below the row is too small.
  const tooltipRef = useRef(null);
  const [tooltipH, setTooltipH] = useState(215);
  useLayoutEffect(() => {
    if (tooltipRef.current) setTooltipH(tooltipRef.current.offsetHeight);
  }, [hovered]);

  // Effects on a different scale and CI-only rows use fixed-size markers.
  const plotable = estimates
    .filter(isPlottableEstimate)
    .map(e => {
      const { lo, hi } = ciOf(e);
      return { ...e, ci_lo: lo, ci_hi: hi, poolable: isPoolableEstimate(e) };
    });

  const yearOf = (e) => (papers.find(p => p.paper_key === e.paper_key)?.year) || 0;
  const sorted = [...plotable].sort((a, b) => {
    if (sortMode === "precision") return (a.se ?? Infinity) - (b.se ?? Infinity);
    if (sortMode === "year") return yearOf(b) - yearOf(a) || b.effect_size_sd - a.effect_size_sd;
    return b.effect_size_sd - a.effect_size_sd;
  });

  const re = randomEffectsMean(plotable);

  // Precision-weighted marker sizes (nonpooled rows get a fixed neutral size)
  const sqrtW = plotable.filter(e => e.poolable).map(e => Math.sqrt(1 / (e.se ** 2)));
  const wLo = Math.min(...sqrtW), wHi = Math.max(...sqrtW);
  const sizeOf = (e) => {
    if (!e.poolable) return 4.2;
    if (wHi === wLo) return 5;
    return 3.4 + 3.6 * ((Math.sqrt(1 / (e.se ** 2)) - wLo) / (wHi - wLo));
  };

  // Layout. A wide plot has three columns: label, interval, value. Below 900 px a
  // row has no room for a readable label next to its interval, so the label goes
  // on its own line above the interval and may take two lines.
  const stacked = width < 900;
  const labelW = stacked ? 0 : 380;
  const valueW = stacked ? 0 : 64;
  const padL = stacked ? 22 : 6, padR = stacked ? 22 : 8;
  const textL = 12, textR = stacked ? 12 : padR;
  const padTop = 14;
  // A stacked label shares its first line with the value at the right end of the row.
  const labelSpace = stacked ? width - textL - textR - 48 : labelW - 6 - 8;
  // Measure and cut the labels again only when the rows, the space or the loaded fonts change.
  const rowKey = sorted.map(e => e.estimate_id).join("|");
  const { labels, lines: labelLines } = useMemo(() => fitRowLabels(sorted, stacked, labelSpace), [rowKey, stacked, labelSpace, fontEpoch]);
  const rowHeights = labelLines.map(lines => (stacked ? (lines.length > 1 ? 56 : 42) : 26));
  const pooledH = re ? (stacked ? 64 : 52) : 0;
  // The pooled summary row sits at the TOP of the plot; study rows follow.
  const rowTops = [];
  rowHeights.reduce((top, height) => { rowTops.push(top); return top + height; }, padTop + pooledH);
  const plotH = rowHeights.reduce((sum, height) => sum + height, 0);
  const axisH = 52;
  const totalH = padTop + plotH + pooledH + axisH;
  const xMin = -1.0, xMax = 1.0;
  const plotW = width - labelW - valueW - padL - padR;
  const xScale = (x) => labelW + padL + ((x - xMin) / (xMax - xMin)) * plotW;
  // The line of a row's interval and marker.
  const yScale = (i) => (stacked ? rowTops[i] + rowHeights[i] - 12 : rowTops[i] + rowHeights[i] / 2);
  const xTicks = [-1.0, -0.5, 0, 0.5, 1.0];
  const axisTop = padTop + plotH + pooledH;

  if (plotable.length === 0) {
    return (
      <div style={{
        padding: "64px 20px", textAlign: "center", color: C.ink2, fontFamily: F.sans, fontSize: 14,
        background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2,
      }}>
        {estimates.length === 0
          ? "No estimates match the current filters."
          : "Matching records lack a standardized effect or uncertainty interval. Open Table to inspect them."}
      </div>
    );
  }

  return (
    <div style={{ position: "relative", background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
      {/* The box scrolls sideways only on a screen narrower than the smallest plot. */}
      <div ref={setBox} className="plot-scroll" style={{ overflowX: boxW < MIN_PLOT_W ? "auto" : "visible" }}>
        <div style={{ position: "relative", width, margin: "0 auto" }}>
          <svg width={width} height={totalH} style={{ display: "block" }} aria-label="Forest plot of learning effects" data-layout={stacked ? "stacked" : "columns"}>
            <defs>
              <clipPath id={clipId}>
                <rect x={xScale(xMin)} y={padTop} width={plotW} height={axisTop - padTop} />
              </clipPath>
            </defs>

            {/* Zebra striping across the full row (label, plot, value) */}
            {sorted.map((_e, i) => i % 2 === 1 && (
              <rect key={`zebra-${i}`} x={0} y={rowTops[i]} width={width} height={rowHeights[i]} fill={ZEBRA} />
            ))}

            {/* Pooled-estimate band across study rows */}
            {re && (
              <rect
                x={xScale(re.lo)} y={padTop + pooledH}
                width={Math.max(0, xScale(re.hi) - xScale(re.lo))} height={plotH}
                fill={C.accent} opacity={0.07}
                clipPath={`url(#${clipId})`}
              />
            )}

            {/* Gridlines */}
            {xTicks.filter(t => t !== 0).map(t => (
              <line key={`g-${t}`} x1={xScale(t)} y1={padTop} x2={xScale(t)} y2={axisTop} stroke={C.ruleSoft} strokeWidth={1} />
            ))}
            {/* Zero line */}
            <line x1={xScale(0)} y1={padTop} x2={xScale(0)} y2={axisTop} stroke={C.ink3} strokeWidth={1} strokeDasharray="3 3" />
            {/* Pooled mean vertical */}
            {re && (
              <line x1={xScale(re.mean)} y1={padTop} x2={xScale(re.mean)} y2={axisTop} stroke={C.accent} strokeWidth={1} opacity={0.5} clipPath={`url(#${clipId})`} />
            )}

            {/* Rows */}
            {sorted.map((e, i) => {
              const dom = DOMAIN[e.learning_domain] || DOMAIN.Mixed;
              const cx = xScale(Math.max(xMin, Math.min(xMax, e.effect_size_sd)));
              const cy = yScale(i);
              const loClamped = e.ci_lo < xMin, hiClamped = e.ci_hi > xMax;
              const intervalVisible = e.ci_hi >= xMin && e.ci_lo <= xMax;
              const pointOutside = e.effect_size_sd < xMin || e.effect_size_sd > xMax;
              const ciLoX = xScale(Math.min(xMax, Math.max(xMin, e.ci_lo)));
              const ciHiX = xScale(Math.max(xMin, Math.min(xMax, e.ci_hi)));
              const isHl = hovered === e.estimate_id;
              const top = rowTops[i], rowH = rowHeights[i];
              const textY = stacked ? top + 15.5 : cy + 3.5;
              const labelStyle = { fontSize: 11, fontFamily: F.sans, fill: isHl ? C.ink : C.ink2, fontWeight: isHl ? 600 : 400 };

              return (
                <g key={e.estimate_id}
                  onMouseEnter={() => { setHovered(e.estimate_id); setTooltipPos({ x: cx, y: cy }); }}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => { const p = papers.find(p => p.paper_key === e.paper_key); if (p) onSelectPaper(p); }}
                  onFocus={() => { setHovered(e.estimate_id); setTooltipPos({ x: cx, y: cy }); }}
                  onBlur={() => setHovered(null)}
                  onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); const p = papers.find(p => p.paper_key === e.paper_key); if (p) onSelectPaper(p); } }}
                  tabIndex={0} role="button"
                  aria-label={`${fullStudyLabel(e)}: ${fmtSD(e.effect_size_sd)} SD. Open study record.`}
                  data-estimate-id={e.estimate_id}
                  style={{ cursor: "pointer" }}
                >
                  <rect x={0} y={top} width={width} height={rowH} fill={isHl ? ROW_HOVER : "transparent"} />
                  {/* Stacked rows: a strip under the label hides the gridlines there. */}
                  {stacked && <rect x={0} y={top} width={width} height={rowH - 24} fill={isHl ? ROW_HOVER : (i % 2 === 1 ? ZEBRA : C.paperHi)} />}
                  {stacked
                    ? labelLines[i].map((line, k) => (
                      <text key={k} data-row-label={k} x={textL} y={textY + 14 * k} textAnchor="start" {...labelStyle}>{line}</text>
                    ))
                    : <text data-row-label={0} x={labelW - 6} y={textY} textAnchor="end" {...labelStyle}>{labels[i]}</text>}
                  <g clipPath={`url(#${clipId})`}>
                    {/* Intervals outside the axis have no visible endpoint cap. */}
                    {intervalVisible && <line x1={ciLoX} y1={cy} x2={ciHiX} y2={cy} stroke={dom.color} strokeWidth={1.4} opacity={0.55} />}
                    {intervalVisible && !loClamped && <line x1={ciLoX} y1={cy - 3.5} x2={ciLoX} y2={cy + 3.5} stroke={dom.color} strokeWidth={1.4} opacity={0.55} />}
                    {intervalVisible && !hiClamped && <line x1={ciHiX} y1={cy - 3.5} x2={ciHiX} y2={cy + 3.5} stroke={dom.color} strokeWidth={1.4} opacity={0.55} />}
                    {loClamped && <OverflowArrow x={xScale(xMin)} y={cy} direction="left" color={dom.color} opacity={0.55} />}
                    {hiClamped && <OverflowArrow x={xScale(xMax)} y={cy} direction="right" color={dom.color} opacity={0.55} />}
                    {pointOutside
                      ? <OverflowArrow x={cx} y={cy} direction={e.effect_size_sd < xMin ? "left" : "right"} color={dom.color} size={isHl ? 10 : 8} />
                      : <Marker shape={dom.symbol} color={dom.color} size={isHl ? sizeOf(e) + 1.2 : sizeOf(e)} cx={cx} cy={cy} opacity={e.poolable ? 1 : 0.65} />}
                  </g>
                  {/* Value column */}
                  <text x={width - textR} y={textY} fontSize={11} fontFamily={F.mono}
                    fill={e.effect_size_sd >= 0 ? C.pos : C.neg} fontWeight={isHl ? 600 : 500} textAnchor="end">
                    {fmtSD(e.effect_size_sd)}
                  </text>
                </g>
              );
            })}

            {/* Pooled diamond row (top of the plot, above the study rows) */}
            {re && (() => {
              const cy = stacked ? padTop + 38 : padTop + 24;
              const textY = stacked ? padTop + 15.5 : cy + 3.5;
              return (
                <g aria-label={`Pooled estimate: ${fmtSD(re.mean)} SD, 95% CI ${fmtCI(re.lo, re.hi)}`}>
                  <title>{`Pooled estimate: ${fmtSD(re.mean)} SD, 95% CI ${fmtCI(re.lo, re.hi)}`}</title>
                  {stacked && <rect x={0} y={0} width={width} height={padTop + 24} fill={C.paperHi} />}
                  <text x={stacked ? textL : labelW - 6} y={textY} fontSize={11.5} fontFamily={F.sans} fontWeight={600} fill={C.ink} textAnchor={stacked ? "start" : "end"}>
                    Pooled estimate (random effects)
                  </text>
                  <g clipPath={`url(#${clipId})`}>
                    <polygon
                      points={`${xScale(re.lo)},${cy} ${xScale(re.mean)},${cy - 9} ${xScale(re.hi)},${cy} ${xScale(re.mean)},${cy + 9}`}
                      fill={C.accent}
                    />
                    {re.lo < xMin && <OverflowArrow x={xScale(xMin)} y={cy} direction="left" color={C.accent} size={9} stroke={C.paper} />}
                    {re.hi > xMax && <OverflowArrow x={xScale(xMax)} y={cy} direction="right" color={C.accent} size={9} stroke={C.paper} />}
                  </g>
                  <text x={width - textR} y={textY} fontSize={11.5} fontFamily={F.mono} fill={C.accent} fontWeight={600} textAnchor="end">
                    {fmtSD(re.mean)}
                  </text>
                  <line x1={0} y1={padTop + pooledH - 8} x2={width} y2={padTop + pooledH - 8} stroke={C.rule} strokeWidth={1} />
                </g>
              );
            })()}

            {/* X axis */}
            <line x1={labelW + padL} y1={axisTop + 8} x2={labelW + padL + plotW} y2={axisTop + 8} stroke={C.ink} strokeWidth={1} />
            {xTicks.map(t => (
              <g key={`t-${t}`}>
                <line x1={xScale(t)} y1={axisTop + 8} x2={xScale(t)} y2={axisTop + 13} stroke={C.ink} strokeWidth={1} />
                <text x={xScale(t)} y={axisTop + 26} fontSize={10.5} fontFamily={F.mono} fill={C.ink2} textAnchor="middle">
                  {t > 0 ? `+${t.toFixed(1)}` : t === 0 ? "0" : `−${Math.abs(t).toFixed(1)}`}
                </text>
              </g>
            ))}
            <text x={labelW + padL + plotW / 2} y={axisTop + 44} fontSize={11.5} fontFamily={F.sans} fill={C.ink2} textAnchor="middle">
              {width < 460 ? "Effect on learning, in standard deviations" : "Effect on learning (standard deviations) — negative ← · → positive"}
            </text>
          </svg>

          {/* Tooltip. Not on a touch screen: a tap opens the study, and the card would cover the rows below. */}
          {CAN_HOVER && hovered && (() => {
            const e = plotable.find(x => x.estimate_id === hovered);
            if (!e) return null;
            const p = papers.find(p => p.paper_key === e.paper_key);
            const dom = DOMAIN[e.learning_domain] || DOMAIN.Mixed;
            const tooltipW = 264;
            const left = Math.max(8, Math.min(tooltipPos.x + 16, width - tooltipW - 12));
            // Below the row when the space there is tall enough. Above the row when only the space above is.
            // On a plot shorter than the card, below: the card then runs past the plot.
            const fitsBelow = tooltipPos.y + 14 + tooltipH + 10 <= totalH;
            const fitsAbove = tooltipPos.y - tooltipH - 6 >= 0;
            const top = fitsBelow || !fitsAbove ? tooltipPos.y + 14 : tooltipPos.y - tooltipH - 6;
            const row = { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, padding: "7px 14px", borderTop: `1px solid ${C.ruleSoft}` };
            const rl = { fontFamily: F.sans, fontSize: 11, color: C.ink3, flexShrink: 0 };
            const rv = { fontFamily: F.mono, fontSize: 12, color: C.ink, fontWeight: 500, textAlign: "right", minWidth: 0, overflowWrap: "anywhere" };
            return (
              <div ref={tooltipRef} data-testid="estimate-hover-card" style={{
                position: "absolute", left, top, width: tooltipW, zIndex: 50,
                background: C.paperHi, border: `1px solid ${C.ink}`, borderRadius: 2,
                boxShadow: "4px 4px 0 rgba(26,23,19,0.12)", pointerEvents: "none",
                animation: "fadeIn 0.12s ease both",
              }}>
                <div style={{ padding: "10px 14px 9px" }}>
                  <div style={{ fontFamily: F.serif, fontSize: 14.5, fontWeight: 650, color: C.ink, lineHeight: 1.2 }}>
                    {p?.authors_short} ({p?.year})
                  </div>
                  {/* The card is a preview: it shows at most three lines of the outcome text.
                      The study page has the full text and the estimation method. */}
                  <div style={{
                    fontFamily: F.sans, fontSize: 11, color: C.ink2, marginTop: 3, lineHeight: 1.4,
                    display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: "3", overflow: "hidden",
                  }}>
                    {e.outcome}
                  </div>
                </div>
                <div style={row}>
                  <span style={rl}>Effect size</span>
                  <span style={{ ...rv, color: e.effect_size_sd >= 0 ? C.pos : C.neg, fontWeight: 600 }}>{fmtSD(e.effect_size_sd)} SD</span>
                </div>
                <div style={row}>
                  <span style={rl}>95% CI</span>
                  <span style={rv}>{fmtCI(e.ci_lo, e.ci_hi)}</span>
                </div>
                <div style={row}>
                  <span style={rl}>Sample</span>
                  <span style={{ ...rv, fontSize: 11, textAlign: "right", maxWidth: "70%" }}>{estimateSample(e, p)}</span>
                </div>
                {e.estimand && (
                  <div style={row}>
                    <span style={rl}>Estimand</span>
                    <span style={{ ...rv, fontSize: 11 }}>{e.estimand}</span>
                  </div>
                )}
                <div style={{ ...row, borderTop: `1px solid ${C.ruleSoft}` }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, ...rl, flexShrink: 1, minWidth: 0 }}>
                    <span style={{ width: 7, height: 7, borderRadius: "50%", background: dom.color, display: "inline-block", flexShrink: 0 }} />
                    {e.learning_domain} · {e.outcome_timing}
                  </span>
                  <span style={{ ...rl, fontStyle: "italic", whiteSpace: "nowrap" }}>click to open</span>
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
function EstimatesTable({ estimates, papers, onSelectPaper }) {
  const paperByKey = useMemo(() => {
    const m = {};
    papers.forEach(p => { m[p.paper_key] = p; });
    return m;
  }, [papers]);

  const sorted = [...estimates].sort((a, b) => (b.effect_size_sd ?? -999) - (a.effect_size_sd ?? -999));

  if (sorted.length === 0) {
    return (
      <div style={{
        padding: "64px 20px", textAlign: "center", color: C.ink2, fontFamily: F.sans, fontSize: 14,
        background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2,
      }}>
        No estimates match the current filters.
      </div>
    );
  }

  const th = {
    ...SC({ fontSize: 9.5, color: C.ink2 }),
    textAlign: "left", padding: "11px 12px",
    background: C.paperDeep, borderBottom: `1px solid ${C.rule}`,
    position: "sticky", top: 0, zIndex: 2, whiteSpace: "nowrap",
  };
  const td = {
    fontSize: 12.5, padding: "10px 12px", borderBottom: `1px solid ${C.ruleSoft}`,
    fontFamily: F.sans, color: C.ink, verticalAlign: "top",
  };
  const num = { fontFamily: F.mono, textAlign: "right", fontVariantNumeric: "tabular-nums" };

  return (
    <div role="region" aria-label="Estimates table; scroll horizontally for all columns" tabIndex={0} style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2, overflow: "auto", maxHeight: 720 }}>
      {/* The Study column stays in view while the table scrolls sideways (see GCSS). */}
      <table className="est-table" style={{ width: "100%", minWidth: 960, borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr>
            <th style={th}>Study</th>
            <th style={{ ...th, textAlign: "right" }}>Effect (SD)</th>
            <th style={{ ...th, textAlign: "right" }}>SE</th>
            <th style={{ ...th, textAlign: "right" }}>95% CI</th>
            <th style={{ ...th, textAlign: "right" }}>Estimate sample</th>
            <th style={th}>Domain</th>
            <th style={th}>Outcome</th>
            <th style={th}>Timing</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((e) => {
            const p = paperByKey[e.paper_key];
            const dom = DOMAIN[e.learning_domain] || DOMAIN.Mixed;
            const { lo, hi } = ciOf(e);
            return (
              <tr key={e.estimate_id} className="hover-row"
                data-estimate-id={e.estimate_id}
                onClick={() => p && onSelectPaper(p)}
                tabIndex={p ? 0 : -1}
                onKeyDown={(ev) => { if (p && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); onSelectPaper(p); } }}
                style={{ cursor: p ? "pointer" : "default", background: "transparent", transition: "background 0.1s" }}
              >
                <td style={{ ...td, minWidth: 200 }}>
                  {/* A label that the data builder cut gets its mark. The Outcome column has the text. */}
                  <div style={{ fontWeight: 500 }}>{e.study_label}{fullStudyLabel(e) !== e.study_label ? "…" : ""}</div>
                  {e.is_subgroup && e.subgroup && (
                    <div style={{ fontSize: 10.5, color: C.ink3, fontFamily: F.mono, marginTop: 2 }}>subgroup · {e.subgroup}</div>
                  )}
                </td>
                <td style={{ ...td, ...num, fontWeight: 600, color: e.effect_size_sd >= 0 ? C.pos : C.neg }}>{fmtSD(e.effect_size_sd)}</td>
                <td style={{ ...td, ...num, color: C.ink2 }}>{fmtSE(e.se)}</td>
                <td style={{ ...td, ...num, color: C.ink2, whiteSpace: "nowrap" }}>{fmtCI(lo, hi)}</td>
                <td style={{ ...td, ...num, color: C.ink2, minWidth: 145, fontSize: 11 }}><SampleText>{estimateSample(e, p)}</SampleText></td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>
                  <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: dom.color, marginRight: 7, verticalAlign: "middle" }} />
                  <span style={{ fontSize: 12 }}>{e.learning_domain}</span>
                </td>
                {/* Three lines at most, or one long outcome text makes its row several times taller
                    than the others. The study page has the full text. */}
                <td style={{ ...td, color: C.ink2, maxWidth: 300, minWidth: 220, fontSize: 12 }}>
                  <div title={e.outcome} style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: "3", overflow: "hidden" }}>{e.outcome}</div>
                </td>
                <td style={{ ...td, color: C.ink2, fontSize: 12, whiteSpace: "nowrap" }}>{e.outcome_timing}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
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

function StudyCard({ paper, onClick, idx, viewEffect, viewDomains }) {
  const [h, setH] = useState(false);
  const eff = viewEffect !== undefined ? viewEffect : paper.avg_effect;
  const domain = viewDomains?.length ? viewDomains.join(" / ") : paper.learning_domain_primary || "Mixed";
  const dom = DOMAIN[domain] || DOMAIN.Mixed;

  return (
    <div
      data-paper-key={paper.paper_key}
      onClick={() => onClick(paper)}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(paper); } }}
      style={{
        background: C.paperHi,
        borderLeft: `1px solid ${h ? C.ink : C.rule}`,
        borderRight: `1px solid ${h ? C.ink : C.rule}`,
        borderBottom: `1px solid ${h ? C.ink : C.rule}`,
        borderTop: `3px solid ${dom.color}`,
        borderRadius: 2,
        cursor: "pointer",
        transition: "all 0.15s ease",
        transform: h ? "translateY(-3px)" : "none",
        boxShadow: h ? "5px 5px 0 rgba(26,23,19,0.1)" : "none",
        animation: `fadeUp 0.4s cubic-bezier(.22,1,.36,1) ${Math.min(idx * 0.025, 0.4)}s both`,
        display: "flex", flexDirection: "column",
        padding: "15px 16px 14px",
        minHeight: 188,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 9 }}>
        <span style={SC({ fontSize: 9, color: dom.color, fontWeight: 600 })}>{domain}</span>
        {knownCountry(paper) && <span style={SC({ fontSize: 9, color: C.ink3 })}>{knownCountry(paper)}</span>}
      </div>
      <div style={{
        fontFamily: F.serif, fontSize: 16, fontWeight: 600, lineHeight: 1.28, color: C.ink,
        display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden",
        marginBottom: 8, letterSpacing: "-0.005em",
      }}>
        {paper.title}
      </div>
      <div style={{ fontFamily: F.sans, fontSize: 11.5, color: C.ink2, marginBottom: 12 }}>
        {paper.authors_short} ({paper.year})
      </div>
      <div style={{ marginTop: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 5 }}>
          {/* The count has its own line, or a narrow card breaks between the number and its unit. */}
          <span style={{ ...SC({ fontSize: 9, color: C.ink3 }), minWidth: 0, lineHeight: 1.5 }}>
            <span style={{ display: "block" }}>{paper.population_category}</span>
            <span data-study-sample style={{ display: "block" }}>{studySample(paper)}</span>
          </span>
          <span style={{
            fontSize: 12.5, fontFamily: F.mono, fontWeight: 600, flexShrink: 0, whiteSpace: "nowrap",
            color: eff == null ? C.ink3 : (eff >= 0 ? C.pos : C.neg),
          }}>
            {/* A study with no standardized effect in this view shows a dash and no unit. */}
            {eff == null
              ? <span role="img" aria-label="Standardized effect unavailable" title="Standardized effect unavailable">—</span>
              : <>{fmtSD(eff)} <span style={{ fontSize: 9, color: C.ink3, fontWeight: 400 }}>SD</span></>}
          </span>
        </div>
        <EffectBar value={eff} color={dom.color} />
      </div>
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
    <div className="notes-band" style={{
      display: "grid", gridTemplateColumns: "1fr 1fr",
      border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi,
      marginTop: 28, overflow: "hidden",
    }}>
      <div style={{ ...cell, borderRight: `1px solid ${C.ruleSoft}` }}>
        <div style={{ ...SC({ fontSize: 9.5, color: C.accent }), marginBottom: 9 }}>Inclusion criteria</div>
        <p style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 1.62, color: C.ink2 }}>
          Studies enter the atlas if they <strong style={{ color: C.ink }}>randomly assign</strong> access
          to AI against a no-AI control (or rely on plausibly exogenous variation in access to AI)
          and report at least <strong style={{ color: C.ink }}>50 participants</strong>.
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
  title  = {The AI and Human Skill Atlas},
  author = {Reyes, Germán},
  year   = {2026},
  url    = {https://aiskillatlas.org/},
  note   = {Data release ${RELEASE.id}, ${RELEASE.date}}
}`;

function Footer() {
  const base = import.meta.env.BASE_URL;
  return (
    <footer style={{ marginTop: 72 }}>
      <div className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "0 28px 56px" }}>
        <DoubleRule style={{ marginBottom: 28 }} />
        <div className="footer-grid" style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: 44 }}>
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
                ["The evidence", `${base}#evidence`],
                ["The studies", `${base}#studies`],
                ...(SHOW_CREATIVITY ? [["Creativity (beta)", `${base}?section=creativity`]] : []),
                ["About & methodology", `${base}about/`],
                ["Data releases", `${base}about/#data-releases`],
                ["Suggest a paper", SUGGEST_MAILTO],
              ].map(([label, href]) => (
                <a key={label} href={href} style={{
                  fontFamily: F.sans, fontSize: 12.5, color: C.ink2, lineHeight: "17px",
                  padding: "4px 0", width: "fit-content", textUnderlineOffset: 3,
                }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = C.ink; e.currentTarget.style.textDecorationLine = "underline"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = C.ink2; e.currentTarget.style.textDecorationLine = "none"; }}
                >{label}</a>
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
// Report card (study detail)
// ────────────────────────────────────────────────────────────────────────────
function EstimateRow({ est, paper, domain, last }) {
  const range = 2.0; // [-1, +1]
  const hasEffect = Number.isFinite(est.effect_size_sd);
  const pct = ((Math.max(-1, Math.min(1, est.effect_size_sd)) + 1) / range) * 100;
  const { lo: ciLo, hi: ciHi } = ciOf(est);
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  return (
    <div data-estimate-id={est.estimate_id} data-has-standardized-effect={hasEffect} style={{ padding: "16px 22px", borderBottom: last ? "none" : `1px solid ${C.ruleSoft}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 18, alignItems: "baseline", marginBottom: 4 }}>
        <div style={{ fontFamily: F.sans, fontWeight: 600, fontSize: 13.5, color: C.ink, lineHeight: 1.4 }}>{est.outcome}</div>
        <div style={{
          fontSize: 17, fontWeight: 600, fontFamily: F.mono, whiteSpace: "nowrap",
          color: !hasEffect ? C.ink3 : est.effect_size_sd >= 0 ? C.pos : C.neg,
        }}>
          {est.effect_unit === "school_mean_sd"
            ? (est.effect_size_sd < 0 ? "−" : "+") + Math.abs(est.effect_size_sd).toFixed(3)
            : fmtSD(est.effect_size_sd)} {hasEffect && <span style={{ fontSize: 10, color: C.ink3, fontWeight: 400 }}>SD</span>}
        </div>
      </div>
      <div style={{ fontFamily: F.mono, fontSize: 10.5, color: C.ink3, marginBottom: 12 }}>
        {est.outcome_timing} · <SampleText>{estimateSample(est, paper, FLAG_UNCHECKED)}</SampleText>
        {est.se != null && <span data-statistic="se"> · SE {fmtSE(est.se)}</span>}
        {ciLo != null && ciHi != null && <span data-statistic="ci"> · 95% CI {fmtCI(ciLo, ciHi)}</span>}
      </div>
      {!hasEffect && <p style={{ fontSize: 11.5, color: C.ink3, marginBottom: 10, lineHeight: 1.5 }}>Standardized effect unavailable. This does not mean the effect is zero.</p>}
      {hasEffect && (ciLo == null || ciHi == null) && <p style={{ fontSize: 11.5, color: C.ink3, marginBottom: 10, lineHeight: 1.5 }}>Uncertainty interval unavailable.</p>}
      {/* Number line (only when an SD-unit effect exists) */}
      {hasEffect && (
        <>
          <div style={{ position: "relative", height: 16 }}>
            <div style={{ position: "absolute", left: 0, right: 0, top: 7, height: 1, background: C.rule }} />
            <div style={{ position: "absolute", left: "50%", top: 2, width: 1, height: 11, background: C.ink3 }} />
            {ciLo != null && ciHi != null && (
              <div style={{
                position: "absolute",
                left: `${((clamp(ciLo) + 1) / range) * 100}%`,
                width: `${Math.max(0, ((clamp(ciHi) - clamp(ciLo)) / range) * 100)}%`,
                top: 5.5, height: 4, background: domain.color, opacity: 0.3, borderRadius: 2,
              }} />
            )}
            <div style={{
              position: "absolute", left: `${pct}%`, top: 2.5, width: 10, height: 10,
              background: domain.color, borderRadius: domain.symbol === "square" ? 0 : "50%",
              transform: "translateX(-50%)", border: `1.5px solid ${C.paperHi}`,
              boxShadow: `0 0 0 1px ${domain.color}`,
            }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, fontFamily: F.mono, color: C.ink3, marginTop: 2 }}>
            <span>−1.0</span><span>0</span><span>+1.0</span>
          </div>
        </>
      )}
      {est.treatment && (
        <div style={{ fontSize: 12, color: C.ink2, marginTop: 10, lineHeight: 1.55, fontFamily: F.sans }}>
          <span style={{ fontWeight: 600, color: C.ink }}>{est.treatment}</span>
          <span style={{ color: C.ink3 }}> vs. </span>
          <span>{est.control}</span>
        </div>
      )}
      {est.notes && (
        <div style={{ fontSize: 11.5, color: C.ink3, marginTop: 8, lineHeight: 1.55, fontFamily: F.sans, fontStyle: "italic" }}>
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
    <div style={{ marginBottom: 34 }}>
      <div style={{ ...SC({ fontSize: 10, color: C.ink2 }), marginBottom: 10, display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ whiteSpace: "nowrap" }}>{title}</span>
        <span style={{ flex: 1, height: 1, background: C.rule }} />
      </div>
      {children}
    </div>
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

function ReportCard({ paper, estimates, onBack }) {
  const headingRef = useRef(null);
  const myEstsAll = estimates.filter(e => e.paper_key === paper.paper_key);
  const myEsts = myEstsAll.filter(e => e.is_subgroup !== true);
  const mySubgroups = myEstsAll.filter(e => e.is_subgroup === true);
  const subgroupsByCategory = mySubgroups.reduce((acc, e) => {
    const k = e.subgroup || "Other";
    (acc[k] = acc[k] || []).push(e);
    return acc;
  }, {});
  // The sentences that define units such as "student-courses", for the units that this study uses.
  const unitMeanings = [...new Set(myEstsAll.map(e => estimateMetadata(e, paper).sample)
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

  const bibtex = `@article{${paper.paper_key},
  title   = {${paper.title}},
  author  = {${bibtexAuthors(paper.authors_full || paper.authors_short)}},
  year    = {${paper.year || ""}},
  journal = {${paper.venue || "Working paper"}}${paper.doi ? `,\n  doi     = {${paper.doi}}` : ""}
}`;

  const copyBib = () => {
    navigator.clipboard.writeText(bibtex).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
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
    ["Learning domain", paper.learning_domain_primary],
    ["Coding notes", paper.coding_notes || null],
  ].filter(([, v]) => v != null && v !== "");

  const summaryBlocks = [
    { label: "Setup", text: paper.summary_setup },
    { label: "Empirical strategy", text: paper.summary_strategy },
    { label: "Key results", text: paper.summary_results },
  ].filter(b => b.text);

  return (
    <div style={{ animation: "fadeIn 0.25s" }}>
      <div className="wrap" style={{ maxWidth: 880, margin: "0 auto", padding: "30px 28px 40px" }}>
        {/* Breadcrumb */}
        <button onClick={onBack} style={{
          ...SC({ fontSize: 10.5, color: C.ink2 }),
          background: "none", border: "none", cursor: "pointer", padding: "8px 0", margin: "-8px 0",
          display: "inline-flex", alignItems: "center", gap: 7,
        }}
          onMouseEnter={(e) => e.currentTarget.style.color = C.ink}
          onMouseLeave={(e) => e.currentTarget.style.color = C.ink2}
        >
          <span aria-hidden="true">←</span> All studies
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
          <div style={{ display: "flex", gap: 10, marginTop: 22, flexWrap: "wrap", alignItems: "center" }}>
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

        <div style={{ height: 1, background: C.rule, margin: "30px 0 32px" }} />

        {/* Structured summary */}
        {summaryBlocks.length > 0 ? (
          <Section title="Study summary">
            <div style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
              {summaryBlocks.map((b, i) => (
                <div key={b.label} style={{
                  padding: "18px 22px",
                  borderBottom: i === summaryBlocks.length - 1 ? "none" : `1px solid ${C.ruleSoft}`,
                  display: "grid", gridTemplateColumns: "150px 1fr", gap: 18,
                }} className="facts-grid">
                  <div style={SC({ fontSize: 9.5, color: C.accent })}>{b.label}</div>
                  <div style={{ fontFamily: F.serif, fontSize: 15.5, lineHeight: 1.62, color: C.ink }}>{b.text}</div>
                </div>
              ))}
            </div>
          </Section>
        ) : paper.summary && (
          <Section title="Study summary">
            <p style={{
              fontFamily: F.serif, fontSize: 16.5, lineHeight: 1.65, color: C.ink,
              background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2, padding: "20px 24px",
            }}>{paper.summary}</p>
          </Section>
        )}

        {/* Study facts */}
        <Section title="Study record">
          <div style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
            {facts.map(([label, value], i) => (
              <div key={label} style={{
                display: "grid", gridTemplateColumns: "190px 1fr", gap: 18,
                padding: "11px 22px",
                borderBottom: i === facts.length - 1 ? "none" : `1px solid ${C.ruleSoft}`,
                fontSize: 13.5,
              }} className="facts-grid">
                <span style={SC({ fontSize: 9.5, color: C.ink3 })}>{label}</span>
                <span style={{ color: C.ink, lineHeight: 1.5, fontFamily: F.sans }}>{value}</span>
              </div>
            ))}
          </div>
          <SourceDetails metadata={studyMetadata(paper)} />
          <p style={{ fontSize: 11.5, color: C.ink3, marginTop: 10, lineHeight: 1.6 }}>
            {["Study participants and analyzed observations can differ. Each estimate below has its own sample count and unit.", ...unitMeanings].join(" ")}
          </p>
        </Section>

        {/* Full-sample records may lack a standardized effect or interval. */}
        <Section title={`Estimate records (${myEsts.length})`}>
          <div style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
            {myEsts.map((e, idx) => (
              <EstimateRow key={e.estimate_id} est={e} paper={paper} domain={dom} last={idx === myEsts.length - 1} />
            ))}
          </div>
        </Section>

        {/* Subgroups */}
        {mySubgroups.length > 0 && (
          <Section title={`Subgroup & heterogeneity estimates (${mySubgroups.length})`}>
            <div style={{ background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2 }}>
              {Object.entries(subgroupsByCategory).map(([category, rows], gIdx) => (
                <div key={category} style={{
                  borderBottom: gIdx === Object.keys(subgroupsByCategory).length - 1 ? "none" : `1px solid ${C.rule}`,
                }}>
                  <div style={{ ...SC({ fontSize: 9.5, color: C.ink2 }), padding: "10px 22px 8px", background: C.paperDeep }}>
                    {category}
                  </div>
                  {rows.map((e, idx) => (
                    <EstimateRow key={e.estimate_id} est={e} paper={paper} domain={dom} last={idx === rows.length - 1} />
                  ))}
                </div>
              ))}
            </div>
            <p style={{ fontSize: 11.5, color: C.ink3, marginTop: 9, fontStyle: "italic", fontFamily: F.sans, lineHeight: 1.5 }}>
              Subgroup rows are excluded from the main forest plot and the pooled estimates.
            </p>
          </Section>
        )}

        {/* Citation */}
        <Section title="How to cite">
          <pre style={{
            background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2,
            padding: "14px 18px", fontSize: 11.5, fontFamily: F.mono, color: C.ink,
            overflowX: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.6,
          }}>{bibtex}</pre>
        </Section>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// About page
// ────────────────────────────────────────────────────────────────────────────
export function AboutPage({ onBack, nPapers, nEstimates, papers, onSelectPaper, estimates = ESTIMATES_RAW }) {
  useEffect(() => {
    let cancelled = false;
    // Parent styles and web fonts can change the target's position after mount.
    // Measure only after those layout changes, including on direct anchor links.
    let frame = requestAnimationFrame(() => {
      document.fonts.ready.then(() => {
        if (cancelled) return;
        frame = requestAnimationFrame(() => {
          if (cancelled) return;
          const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
          if (target) target.scrollIntoView({ block: "start", behavior: "instant" });
          else window.scrollTo({ top: 0, behavior: "instant" });
        });
      });
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, []);

  const sortedPapers = [...papers].sort((a, b) =>
    (b.year || 0) - (a.year || 0) || (a.authors_short || "").localeCompare(b.authors_short || "")
  );
  const nStandardized = estimates.filter(e => Number.isFinite(e.effect_size_sd)).length;
  const nPreregistered = papers.filter(p => p.preregistered === true).length;

  const h2 = {
    fontFamily: F.serif, fontSize: 23, fontWeight: 650, color: C.ink,
    letterSpacing: "-0.01em", margin: "44px 0 6px",
  };
  const body = { fontFamily: F.sans, fontSize: 14, lineHeight: 1.72, color: C.ink2, margin: "12px 0 0" };
  const rule = <div style={{ height: 1, background: C.rule, marginTop: 10 }} />;
  const asset = path => `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;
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
      <SiteHeader active="about" />
      <div className="wrap" style={{ maxWidth: 780, margin: "0 auto", padding: "44px 28px 90px" }}>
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
          psychology, and they report results in different units. The atlas currently covers {nPapers} studies
          and {nEstimates} estimate records, including {nStandardized} standardized effects.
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
          whose tools they evaluate, and the study record says so where it applies. The forest plot shows each
          estimate with its confidence interval. It does not test whether effects differ across studies.
        </p>

        <h2 style={h2}>Methods</h2>
        {rule}
        <div style={{ marginTop: 4 }}>
          {[
            ["Standardization.", "Effects are in standard deviations where the source permits. When a paper reports its effect in raw units, we divide by the standard deviation the paper reports or by one we can compute from it, usually the control group's or the pooled standard deviation across arms. The notes say which."],
            ["School averages.", "Campos et al. standardize school means across schools. These estimates appear in the observational view and stay outside the pooled mean because the denominator differs from the variation across individual students."],
            ["Pooling.", "Each study enters the pooled mean once. Only studies with eligible estimates contribute. When a study has several estimates in the current view, we first combine them into one by inverse-variance weighting, which treats them as independent. The pooled mean is the DerSimonian and Laird (1986) random-effects estimate across studies. The shaded band in the forest plot is its 95 percent confidence interval, which accounts for between-study heterogeneity."],
            ["Default view.", "The default forest plot and pooled estimate include randomized experiments with student samples, outcomes measured without AI access, and the AI vs business-as-usual comparison. The Design, Sample, Outcome, and Comparison filters add the rest."],
            ["Design.", "Each study is a lab, field, or online randomized experiment, or an observational study that relies on plausibly exogenous variation in access to AI."],
            ["Preregistration.", `A study counts as preregistered when a public registration record of the study predates the collection of its data. A record made during data collection counts when it says that the authors had not yet examined the data. A study does not count when the dates in the paper or in the record show that data collection began before the registration, or when the paper reports a preregistration and we could not find the record. In a paper with several studies, the estimates from a study that the paper calls not preregistered do not count. By this rule, ${nPreregistered} of the ${papers.length} studies are preregistered. Each study record names the registry and the record with its date, and explains the cases that needed a judgment. We did not compare the registered outcomes and analyses with those in the paper. An analysis plan can be newer than the registration, and the study record gives the dates where the registry shows this. Claude (model) coded the registrations from the papers and the registry records on December 23, 2026. A human research assistant has not yet verified the coding.`],
            ["Samples.", "The samples include students from elementary school through university, adults from online panels, and professionals."],
            ["Outcomes measured with AI.", "Some studies measure the outcome while participants still have AI access, for example the score on the practice exercise itself. These outcomes measure performance with AI rather than learning."],
            ["Outcome timing.", "Immediate and Delayed follow each study's own timing. The two categories are broad and do not correspond to a common follow-up interval. Comparing the immediate and delayed subsets does not measure how much learning fades, because the two subsets contain different studies."],
            ["Sample counts.", "A study's sample count and an estimate's analyzed count are stored separately, and either can count people, sessions, or other units. We do not sum counts across outcomes or studies, because the units differ and the samples overlap."],
            ["Comparisons.", "AI vs business-as-usual is never pooled with the other three comparisons: AI vs active control, off-the-shelf vs scaffolded AI, and AI bundled with other changes, where a platform or program is introduced together with its AI tutor, so the contrast does not isolate the AI. Each can be viewed on its own."],
            ["Subgroups and secondary rows.", "Heterogeneity estimates, by gender, prior achievement, or topic, are left out of the forest plot and the pooled estimates. So are rows that repeat data from a study's main rows: an estimate that pools two arms already listed, a treatment-on-the-treated version of an intent-to-treat estimate, or a total score that contains a listed subscore. All of them appear on each study's record."],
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
        <div style={{ marginTop: 4 }}>
          {sortedPapers.map(p => {
            const pdfHref = p.pdf_filename ? `${import.meta.env.BASE_URL}pdfs/${encodeURI(p.pdf_filename)}` : p.pdf_url || null;
            return (
              <div key={p.paper_key}
                onClick={() => onSelectPaper(p)}
                className="hover-row"
                role="button" tabIndex={0}
                onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onSelectPaper(p); } }}
                style={{ padding: "13px 10px 13px 0", borderBottom: `1px solid ${C.ruleSoft}`, cursor: "pointer", transition: "background 0.1s" }}
              >
                <div style={{ fontFamily: F.sans, fontSize: 13.5, fontWeight: 600, color: C.ink, lineHeight: 1.45 }}>
                  {/* The space keeps the title and the venue apart in copied text and for a screen reader. */}
                  {p.authors_short} ({p.year}) — "{p.title}"{p.venue && " "}
                  {p.venue && <span style={{ fontWeight: 400, color: C.ink3, fontSize: 11.5, marginLeft: 4, fontStyle: "italic", fontFamily: F.serif }}>{p.venue}</span>}
                </div>
                <div style={{ fontFamily: F.mono, fontSize: 10.5, color: C.ink3, marginTop: 4, letterSpacing: "0.02em" }}>
                  {/* Short labels. The study page has the full design text. */}
                  {[knownCountry(p), p.population_category, designLabel(p), studySample(p)].filter(Boolean).join(" · ")}
                  {pdfHref && (
                    <>
                      {" · "}
                      <a href={pdfHref} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
                        style={{ color: C.ink2, textDecoration: "underline dotted", textDecorationColor: C.ink3, textUnderlineOffset: 3, display: "inline-block", padding: "6px 5px", margin: "-6px -5px" }}>PDF</a>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <h2 style={h2}>Data</h2>
        {rule}
        <p style={body}>
          The browse page offers two CSV exports: the estimates that match the current filters, and the complete
          dataset, with every estimate (including subgroup rows) and every field. The main columns:
        </p>
        <div style={{ marginTop: 16, border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi, padding: "16px 20px" }}>
          <div style={{ ...SC({ fontSize: 9.5, color: C.ink3 }), marginBottom: 12 }}>Data dictionary</div>
          <div style={{ display: "grid", gap: 9 }}>
            {[
              ["paper_key", "Short identifier for the study."],
              ["effect_unit", "school_mean_sd identifies estimates standardized across school means. For other rows, see the study notes for the denominator."],
              ["effect_size_sd", "Effect in standard deviations, where available. The notes say which standard deviation is the denominator. Positive values favor the treatment condition. When an outcome's direction was reversed so that a positive value still favors the treatment, the notes say so."],
              ["se", "Standard error of the effect, in standard deviations."],
              ["ci_lower / ci_upper", "95 percent confidence limits of the standardized effect, where available. Some notes describe raw-unit intervals or Bayesian credible intervals instead."],
              ["n_total", "The sample count as the paper reports it, unchanged. It does not always count people. The unit and review fields say what it counts."],
              ["learning_domain", "Subject area: math, coding, writing, language, science, and so on."],
              ["outcome / outcome_timing", "What was measured, and whether the assessment was immediate or delayed."],
              ["comparison_type", "AI vs business-as-usual, AI vs active control, off-the-shelf vs scaffolded AI, or AI bundled with other changes."],
              ["estimand / estimation_method", "The parameter (ITT, LATE, and so on) and how it was estimated."],
              ["outcome_with_ai", "Whether participants had AI access during the assessment."],
              ["is_subgroup / subgroup", "Whether the row is a secondary row, left out of the forest plot and the pooled estimates, and its label: a subgroup, or a row that repeats data from a main row."],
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
                ["release_id / selection", "The atlas release and the filter choices behind an export. A full export says that it covers the full dataset."],
              ].map(dictRow)}
            </div>
          </details>
        </div>

        <h2 id="data-releases" style={{ ...h2, scrollMarginTop: 125 }}>Data releases</h2>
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
      </div>
      <Footer />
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
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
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

function AppInner() {
  const [initialView] = useState(parseCurrentView);
  const [section, setSection] = useState(initialView.state.section);
  const [selectedPaper, setSelectedPaper] = useState(() => PAPERS_RAW.find(p => p.paper_key === initialView.state.paperKey) || null);
  const [search, setSearch] = useState(initialView.state.search);
  const [designMode, setDesignMode] = useState(initialView.state.designMode);
  const [sampleMode, setSampleMode] = useState(initialView.state.sampleMode);
  const [activeDomains, setActiveDomains] = useState(() => new Set(initialView.state.activeDomains));
  const [activePopulations, setActivePopulations] = useState(() => new Set(initialView.state.activePopulations));
  const [comparisonType, setComparisonType] = useState(initialView.state.comparisonType);
  const [outcomeMode, setOutcomeMode] = useState(initialView.state.outcomeMode);
  const [timingMode, setTimingMode] = useState(initialView.state.timingMode);
  const [registrationMode, setRegistrationMode] = useState(initialView.state.registrationMode);
  const [sortBy, setSortBy] = useState(initialView.state.sortBy);
  const [view, setView] = useState(initialView.state.view);
  const [plotSort, setPlotSort] = useState(initialView.state.plotSort);
  const [invalidParams, setInvalidParams] = useState(initialView.invalidParams);
  const [shareStatus, setShareStatus] = useState("");
  const [manualLink, setManualLink] = useState("");
  const viewState = useMemo(() => ({
    section, paperKey: selectedPaper?.paper_key || null, search, designMode, sampleMode,
    activeDomains, activePopulations, comparisonType, outcomeMode, timingMode, registrationMode, sortBy, view, plotSort,
  }), [section, selectedPaper, search, designMode, sampleMode, activeDomains, activePopulations, comparisonType, outcomeMode, timingMode, registrationMode, sortBy, view, plotSort]);

  // Replacing the current browse entry avoids one Back step per keystroke.
  // A study opens a separate history entry containing the same selection.
  useEffect(() => {
    const next = serializeViewState(viewState, window.location.href, VIEW_OPTIONS);
    if (next !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, "", next);
    }
    setShareStatus("");
    setManualLink("");
  }, [viewState]);

  // Inject global CSS once
  useEffect(() => {
    const styleEl = document.createElement("style");
    styleEl.innerHTML = GCSS;
    document.head.appendChild(styleEl);
    return () => { document.head.removeChild(styleEl); };
  }, []);

  // The browser tab names the open study, so that a reader with several study tabs
  // can tell them apart. The About page has its own title in about/index.html.
  useEffect(() => {
    document.title = selectedPaper && section !== "creativity"
      ? `${selectedPaper.authors_short} (${selectedPaper.year}) · ${SITE_TITLE}`
      : SITE_TITLE;
  }, [selectedPaper, section]);

  // Browser Back and Forward restore the complete selection, not only a paper.
  useEffect(() => {
    const onPop = () => {
      const { state, invalidParams: invalid } = parseCurrentView();
      setSelectedPaper(PAPERS_RAW.find(p => p.paper_key === state.paperKey) || null);
      setSection(state.section);
      setSearch(state.search);
      setDesignMode(state.designMode);
      setSampleMode(state.sampleMode);
      setActiveDomains(new Set(state.activeDomains));
      setActivePopulations(new Set(state.activePopulations));
      setComparisonType(state.comparisonType);
      setOutcomeMode(state.outcomeMode);
      setTimingMode(state.timingMode);
      setRegistrationMode(state.registrationMode);
      setSortBy(state.sortBy);
      setView(state.view);
      setPlotSort(state.plotSort);
      setInvalidParams(invalid);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Scroll to #evidence / #studies anchors: the browser's native anchor pass
  // runs before React renders the sections, so handle it after mount.
  useEffect(() => {
    const scrollToHash = () => {
      if (lastFocusRef.current) return;
      const id = window.location.hash.slice(1);
      if (!id) return;
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth" });
    };
    const t = setTimeout(scrollToHash, 80);
    window.addEventListener("hashchange", scrollToHash);
    return () => { clearTimeout(t); window.removeEventListener("hashchange", scrollToHash); };
  }, []);

  const lastFocusRef = useRef(null);
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useEffect(() => {
    if (selectedPaper || !lastFocusRef.current) return;
    // Wait until history traversal finishes. Native fragment processing can
    // otherwise move focus back to the page after React restores the row.
    const timer = setTimeout(() => {
      const { attribute, value, left, top, boxLeft, boxTop } = lastFocusRef.current;
      const tableBox = document.querySelector(".est-table")?.parentElement;
      if (tableBox) { tableBox.scrollLeft = boxLeft; tableBox.scrollTop = boxTop; }
      document.querySelector(`[${attribute}="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
      window.scrollTo({ left, top, behavior: "instant" });
      lastFocusRef.current = null;
    }, 0);
    return () => clearTimeout(timer);
  }, [selectedPaper]);

  const openPaper = (p) => {
    const source = document.activeElement?.closest("[data-estimate-id], [data-paper-key]");
    const attribute = source?.hasAttribute("data-estimate-id") ? "data-estimate-id" : "data-paper-key";
    // The table scrolls inside its own box, so the box has a position of its own.
    const tableBox = document.querySelector(".est-table")?.parentElement;
    lastFocusRef.current = {
      attribute, value: source?.getAttribute(attribute) || p.paper_key,
      left: window.scrollX, top: window.scrollY,
      boxLeft: tableBox?.scrollLeft || 0, boxTop: tableBox?.scrollTop || 0,
    };
    setSelectedPaper(p);
    // Preserve the browse fragment so Back does not trigger a second anchor
    // navigation that would override the restored focus and scroll position.
    window.history.pushState({ inApp: true }, "", serializeViewState({ ...viewState, paperKey: p.paper_key }, window.location.href, VIEW_OPTIONS));
  };
  const closePaper = () => {
    // If this record was opened in-app, closing = going back, so the Back
    // button afterwards does not reopen it. Deep links get a clean replace.
    if (selectedPaper && window.history.state?.inApp) {
      window.history.back();
    } else {
      setSelectedPaper(null);
      window.history.replaceState({}, "", serializeViewState({ ...viewState, paperKey: null }, window.location.href, VIEW_OPTIONS));
    }
  };
  const goSection = (s) => {
    setSection(s);
    setSelectedPaper(null);
    window.history.pushState({}, "", serializeViewState({ ...viewState, section: s, paperKey: null }, window.location.href, VIEW_OPTIONS));
  };

  const currentViewURL = () => {
    const url = new URL(serializeViewState({ ...viewState, paperKey: null }, window.location.href, VIEW_OPTIONS), window.location.origin);
    url.hash = "evidence";
    return url.href;
  };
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

  const papers = PAPERS_RAW;
  const estimates = ESTIMATES_RAW;

  // Papers in the current sample scope (Students by default)
  const sampledPapers = useMemo(() => papers.filter(p =>
    sampleMode === "all" ? true :
    sampleMode === "students" ? isStudentPaper(p) : !isStudentPaper(p)
  ), [papers, sampleMode]);

  // Default-view estimates (hero strip + pooled headline): student samples,
  // full-sample, no-AI outcomes, vs. BAU.
  const defaultEstimates = useMemo(() => {
    const studentKeys = new Set(papers.filter(isStudentPaper).map(p => p.paper_key));
    return filterEstimates(estimates, { paperKeys: studentKeys });
  }, [papers, estimates]);
  const pooledDefault = useMemo(() => randomEffectsMean(defaultEstimates), [defaultEstimates]);

  const allDomains = useMemo(() => {
    const s = new Set();
    estimates.forEach(e => e.learning_domain && s.add(e.learning_domain));
    return DOMAIN_ORDER.filter(d => s.has(d));
  }, [estimates]);

  const allPopulations = useMemo(() => {
    const s = new Set();
    sampledPapers.forEach(p => p.population_category && s.add(p.population_category));
    return POPULATION_ORDER.filter(x => s.has(x)).concat(
      Array.from(s).filter(x => !POPULATION_ORDER.includes(x))
    );
  }, [sampledPapers]);


  const filteredPapers = useMemo(() => {
    return sampledPapers.filter(p => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!(p.title?.toLowerCase().includes(q) ||
              p.authors_full?.toLowerCase().includes(q) ||
              p.authors_short?.toLowerCase().includes(q) ||
              p.country?.toLowerCase().includes(q) ||
              p.summary?.toLowerCase().includes(q))) return false;
      }
      if (activePopulations.size > 0 && !activePopulations.has(p.population_category)) return false;
      return true;
    });
  }, [sampledPapers, search, activePopulations]);

  const filteredEstimates = useMemo(() => {
    const paperKeys = new Set(filteredPapers.map(p => p.paper_key));
    return filterEstimates(estimates, {
      paperKeys, designMode, comparisonType, outcomeMode, activeDomains, timingMode,
      registrationMode, preregisteredIds: PREREGISTERED_IDS,
    });
  }, [filteredPapers, estimates, designMode, comparisonType, outcomeMode, activeDomains, timingMode, registrationMode]);

  const papersWithEstimates = useMemo(() => {
    const keysInView = new Set(filteredEstimates.map(e => e.paper_key));
    return filteredPapers.filter(p => keysInView.has(p.paper_key));
  }, [filteredPapers, filteredEstimates]);

  // Per-paper average effect over the estimates in the CURRENT view, so
  // cards and Effect sorting match what the plot shows (not the all-outcome
  // static average).
  const viewStats = useMemo(() => {
    const acc = new Map();
    filteredEstimates.forEach(e => {
      const s = acc.get(e.paper_key) || { sum: 0, n: 0, domains: new Set() };
      if (e.learning_domain) s.domains.add(e.learning_domain);
      if (e.effect_size_sd != null) { s.sum += e.effect_size_sd; s.n += 1; }
      acc.set(e.paper_key, s);
    });
    const out = {};
    acc.forEach((s, k) => { out[k] = { mean: s.n ? s.sum / s.n : null, n: s.n, domains: DOMAIN_ORDER.filter(d => s.domains.has(d)) }; });
    return out;
  }, [filteredEstimates]);

  const sortedPapers = useMemo(() => {
    const arr = [...papersWithEstimates];
    arr.sort((a, b) => {
      if (sortBy === "effect") return (viewStats[b.paper_key]?.mean ?? -999) - (viewStats[a.paper_key]?.mean ?? -999);
      if (sortBy === "year") return (b.year || 0) - (a.year || 0);
      return a.authors_short?.localeCompare(b.authors_short);
    });
    return arr;
  }, [papersWithEstimates, sortBy, viewStats]);

  const toggleSet = (set, val, setter) => {
    const next = new Set(set);
    if (next.has(val)) next.delete(val); else next.add(val);
    setter(next);
  };

  const setSample = (mode) => {
    setSampleMode(mode);
    // population chips depend on the sample scope; clear to avoid impossible combos
    setActivePopulations(new Set());
  };

  const nActiveFilters = activeDomains.size + activePopulations.size + (search.trim() ? 1 : 0)
    + (designMode !== "rct" ? 1 : 0) + (sampleMode !== "students" ? 1 : 0)
    + (comparisonType !== "ai_vs_bau" ? 1 : 0) + (outcomeMode !== "without_ai" ? 1 : 0) + (timingMode !== "all" ? 1 : 0)
    + (registrationMode !== "all" ? 1 : 0);
  const resetFilters = () => {
    setDesignMode("rct");
    setSampleMode("students");
    setActiveDomains(new Set());
    setActivePopulations(new Set());
    setComparisonType("ai_vs_bau");
    setOutcomeMode("without_ai");
    setTimingMode("all");
    setRegistrationMode("all");
    setSearch("");
    setInvalidParams([]);
  };

  if (section === "creativity") {
    return <CreativityPage onSection={goSection} />;
  }

  if (selectedPaper) {
    return (
      <div style={{ background: C.paper, minHeight: "100vh" }}>
        <SiteHeader active="learning" onSection={goSection} onHome={closePaper} />
        <ReportCard paper={selectedPaper} estimates={estimates} onBack={closePaper} />
        <Footer />
      </div>
    );
  }

  // A link to a study that is not in the atlas gets its own notice at the top of the page.
  const missingStudy = invalidParams.includes("paper");
  const otherInvalid = invalidParams.filter(name => name !== "paper");
  const fePlot = randomEffectsMean(filteredEstimates);
  const plottedEstimates = filteredEstimates.filter(isPlottableEstimate);
  const plottedStudyCount = new Set(plottedEstimates.map(e => e.paper_key)).size;
  const omittedPlotCount = filteredEstimates.length - plottedEstimates.length;
  const selection = {
    designMode, sampleMode, activeDomains: [...activeDomains], activePopulations: [...activePopulations],
    comparisonType, outcomeMode, timingMode, registrationMode, search, view, plotSort, sortBy,
  };
  const scopeDescription = [
    { rct: "All randomized experiments", lab: "Lab experiments", field: "Field experiments", online: "Online experiments", obs: "Observational studies" }[designMode],
    { all: null, preregistered: "preregistered studies", not_preregistered: "studies not preregistered" }[registrationMode],
    { students: "student samples", nonstudents: "non-student samples", all: "all samples" }[sampleMode],
    activeDomains.size ? [...activeDomains].join(" / ") : "all learning domains",
    activePopulations.size ? [...activePopulations].join(" / ") : null,
    { ai_vs_bau: "AI vs business-as-usual", ai_vs_active: "AI vs active control", ai_design: "off-the-shelf vs scaffolded AI", ai_bundled: "AI bundled with other changes" }[comparisonType],
    outcomeMode === "without_ai" ? "assessed without AI" : "including AI-assisted assessments",
    { all: "all timings", immediate: "immediate outcomes", delayed: "delayed outcomes" }[timingMode],
    search.trim() ? `search: “${search.trim()}”` : null,
  ].filter(Boolean).join(" · ");

  // ── Browse view ───────────────────────────────────────────────────────────
  return (
    <div style={{ background: C.paper, minHeight: "100vh", color: C.ink }}>
      <SiteHeader active="learning" onSection={goSection} onHome={closePaper} />

      <main className="wrap" style={{ maxWidth: 1140, margin: "0 auto", padding: "0 28px" }}>
        {/* A link to a study that the atlas does not hold, for example one that a release removed. */}
        {missingStudy && (
          <div role="status" data-testid="missing-study" style={{
            marginTop: 22, padding: "12px 16px", background: C.paperDeep, borderLeft: `3px solid ${C.accent}`,
            display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, flexWrap: "wrap",
            fontSize: 13.5, lineHeight: 1.55, color: C.ink,
          }}>
            <span>
              This link points to a study that is not in the atlas. The study may have been removed.{" "}
              <a href="#studies" style={{ color: C.accent, textDecoration: "underline" }}>See the studies in the atlas</a>.
            </span>
            <button onClick={() => setInvalidParams(otherInvalid)} style={{
              ...SC({ fontSize: 9.5, color: C.ink2 }),
              background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: "7px 0", margin: "-7px 0",
            }}>Dismiss</button>
          </div>
        )}
        <Hero papers={papers} estimates={estimates} defaultEstimates={defaultEstimates} pooled={pooledDefault} />

        {/* ── Section 01 · The evidence ── */}
        <section id="evidence" style={{ marginTop: 64 }}>
          <SectionHead
            index="01"
            title="The evidence"
            sub={`Available standardized effects with uncertainty intervals. Markers are sized by precision (inverse variance); the blue band is the random-effects pooled estimate. ${CAN_HOVER ? "Hover for details; click any row to open the study." : "Tap any row to open the study."}`}
          />

          {otherInvalid.length > 0 && (
            <p role="status" style={{ fontSize: 13, color: C.neg, lineHeight: 1.6, marginBottom: 14 }}>
              Link options reset: {otherInvalid.join(", ")}. Unrecognized choices use their defaults or were removed. Check the selection below.
            </p>
          )}
          {/* Filters */}
          <div style={{
            border: `1px solid ${C.rule}`, borderRadius: 2, background: C.paperHi,
            padding: "4px 20px", marginBottom: 18,
          }}>
            <div style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "10px 0 8px", borderBottom: `1px solid ${C.ruleSoft}`,
            }}>
              <span style={SC({ fontSize: 10, color: C.ink })}>Filter the evidence</span>
              {nActiveFilters > 0 && (
                <button onClick={resetFilters} style={{
                  ...SC({ fontSize: 9.5, color: C.neg }),
                  background: "none", border: "none", cursor: "pointer", textDecoration: "underline",
                  padding: "7px 0", margin: "-7px 0",
                }}>Reset all ({nActiveFilters})</button>
              )}
            </div>
            <FilterRow
              label="Design"
              options={[
                { value: "rct",    label: "RCTs (all experiments)" },
                { value: "lab",    label: "Lab experiments" },
                { value: "field",  label: "Field experiments" },
                { value: "online", label: "Online experiments" },
                { value: "obs",    label: "Observational data" },
              ]}
              active={new Set([designMode])}
              onToggle={(v) => setDesignMode(v)}
              isRadio
            />
            <FilterRow
              label="Registration"
              options={[
                { value: "all",               label: "All studies" },
                { value: "preregistered",     label: "Preregistered" },
                { value: "not_preregistered", label: "Not preregistered" },
              ]}
              active={new Set([registrationMode])}
              onToggle={setRegistrationMode}
              isRadio
            />
            <FilterRow
              label="Sample"
              options={[
                { value: "students",    label: "Students" },
                { value: "nonstudents", label: "Non-students" },
                { value: "all",         label: "All samples" },
              ]}
              active={new Set([sampleMode])}
              onToggle={(v) => setSample(v)}
              isRadio
            />
            <FilterRow
              label="Domain"
              options={[{ value: "__all", label: "All" }, ...allDomains]}
              active={activeDomains.size === 0 ? new Set(["__all"]) : activeDomains}
              onToggle={(v) => v === "__all" ? setActiveDomains(new Set()) : toggleSet(activeDomains, v, setActiveDomains)}
              colorMap={Object.fromEntries(Object.entries(DOMAIN).map(([k, v]) => [k, v.color]))}
            />
            <FilterRow
              label="Population"
              options={[{ value: "__all", label: "All" }, ...allPopulations]}
              active={activePopulations.size === 0 ? new Set(["__all"]) : activePopulations}
              onToggle={(v) => v === "__all" ? setActivePopulations(new Set()) : toggleSet(activePopulations, v, setActivePopulations)}
            />
            <FilterRow
              label="Comparison"
              options={[
                { value: "ai_vs_bau",    label: "AI vs business-as-usual" },
                { value: "ai_vs_active", label: "AI vs active control" },
                { value: "ai_design",    label: "Off-the-shelf vs scaffolded AI" },
                { value: "ai_bundled",   label: "AI bundled with other changes" },
              ]}
              active={new Set([comparisonType])}
              onToggle={(v) => setComparisonType(v)}
              isRadio
            />
            <FilterRow
              label="Outcome"
              options={[
                { value: "without_ai", label: "Measured without AI (learning)" },
                { value: "all",        label: "Include AI-assisted performance" },
              ]}
              active={new Set([outcomeMode])}
              onToggle={(v) => setOutcomeMode(v)}
              isRadio
            />
            <FilterRow
              label="Timing"
              options={[
                { value: "all", label: "All timings" },
                { value: "immediate", label: "Immediate" },
                { value: "delayed", label: "Delayed" },
              ]}
              active={new Set([timingMode])}
              onToggle={setTimingMode}
              isRadio
              last
            />
          </div>

          <p data-testid="view-scope" style={{ fontSize: 12, lineHeight: 1.65, color: C.ink2, marginBottom: 9 }}>
            <strong>Current view:</strong> {scopeDescription}.
          </p>
          <p style={{ fontSize: 11.5, lineHeight: 1.6, color: C.ink3, marginBottom: 15 }}>
            Timing follows each paper's coding, not a common follow-up interval. Immediate and delayed views can contain different studies, so their difference does not measure learning decay.
          </p>

          {/* Toolbar */}
          <div className="toolbar" style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            marginBottom: 12, gap: 12, flexWrap: "wrap",
          }}>
            <div style={{ display: "flex", gap: 0, border: `1px solid ${C.ink}`, borderRadius: 2, overflow: "hidden" }}>
              {[{ key: "chart", label: "Chart" }, { key: "table", label: "Table" }].map(opt => (
                <button
                  key={opt.key}
                  onClick={() => setView(opt.key)}
                  aria-pressed={view === opt.key}
                  style={{
                    padding: "7px 18px", fontSize: 10.5, fontFamily: F.mono,
                    letterSpacing: "0.1em", textTransform: "uppercase",
                    background: view === opt.key ? C.ink : "transparent",
                    color: view === opt.key ? C.paper : C.ink,
                    border: "none", cursor: "pointer", fontWeight: view === opt.key ? 600 : 400,
                    transition: "all 0.13s",
                  }}>{opt.label}</button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              {view === "chart" && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={SC({ fontSize: 9, color: C.ink3 })}>Sort</span>
                  {[["effect", "Effect"], ["precision", "Precision"], ["year", "Year"]].map(([key, label]) => (
                    <button key={key} onClick={() => setPlotSort(key)} aria-pressed={plotSort === key} style={{
                      background: "none", border: "none", cursor: "pointer", padding: "5px 0 4px",
                      fontFamily: F.mono, fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase",
                      color: plotSort === key ? C.ink : C.ink3,
                      fontWeight: plotSort === key ? 600 : 400,
                      borderBottom: plotSort === key ? `2px solid ${C.ink}` : "2px solid transparent",
                    }}>{label}</button>
                  ))}
                </div>
              )}
              <span style={SC({ fontSize: 9.5, color: C.ink3 })} aria-live="polite">
                {view === "chart"
                  ? `${plottedEstimates.length} plotted estimates · ${plottedStudyCount} ${plottedStudyCount === 1 ? "study" : "studies"}`
                  : `${filteredEstimates.length} records · ${papersWithEstimates.length} ${papersWithEstimates.length === 1 ? "study" : "studies"}`}
              </span>
              <GhostBtn small onClick={copyViewLink}>Copy view link</GhostBtn>
              <GhostBtn small onClick={() => downloadCSV(filteredEstimates, papers, { viewUrl: currentViewURL(), selection })}>↓ CSV (filtered)</GhostBtn>
              <GhostBtn small onClick={() => downloadCSV(estimates, papers, { full: true })}>↓ CSV (full dataset)</GhostBtn>
            </div>
          </div>

          <div style={{ marginBottom: 15, fontSize: 11.5, color: C.ink3, lineHeight: 1.6 }}>
            Shared links use the current data, not a frozen result. <a href={`${import.meta.env.BASE_URL}about/#data-releases`} style={{ color: C.accent, textDecoration: "underline" }}>Archived releases</a> preserve the data and calculation code.
            <p role="status">{shareStatus}</p>
            {manualLink && <input aria-label="View link" value={manualLink} readOnly onFocus={event => event.target.select()} style={{ display: "block", width: "100%", marginTop: 7, padding: 9, fontFamily: F.mono, fontSize: 11, border: `1px solid ${C.rule}` }} />}
          </div>

          {filteredEstimates.some(e => e.effect_unit === "school_mean_sd") && (
            <p style={{ fontSize: 12.5, lineHeight: 1.5, color: C.ink2, marginBottom: 12 }}>
              Campos et al. report effects in standard deviations of school means. These estimates are shown separately and excluded from pooling.
            </p>
          )}
          {view === "chart" ? (
            <>
              {omittedPlotCount > 0 && (
                <p style={{ fontFamily: F.sans, fontSize: 12, color: C.ink2, lineHeight: 1.6, marginBottom: 10 }}>
                  {filteredEstimates.length} matching records from {papersWithEstimates.length} {papersWithEstimates.length === 1 ? "study" : "studies"}.
                  {" "}{omittedPlotCount} {omittedPlotCount === 1 ? "record lacks" : "records lack"} a standardized effect or uncertainty interval and {omittedPlotCount === 1 ? "is" : "are"} available in Table and CSV.
                </p>
              )}
              <ForestPlot estimates={filteredEstimates} papers={papers} onSelectPaper={openPaper} sortMode={plotSort} />
              <p style={{ fontFamily: F.sans, fontSize: 11.5, color: C.ink3, lineHeight: 1.6, marginTop: 10, fontStyle: "italic" }}>
                {fePlot
                  ? `Random-effects mean: ${fmtSD(fePlot.mean)} SD (95% CI ${fmtCI(fePlot.lo, fePlot.hi)}) across ${fePlot.k} ${fePlot.k === 1 ? "study" : "studies"}, from ${fePlot.nEstimates} ${fePlot.nEstimates === 1 ? "estimate" : "estimates"} (DerSimonian–Laird, τ̂² = ${fePlot.tau2.toFixed(3)}). A study with several estimates counts once.`
                  : "No matching estimate qualifies for pooling."}
                {" "}Horizontal lines are 95% confidence intervals. Arrows mark intervals or effects beyond ±1 SD; numeric values retain the full estimate.
                Fixed-size points show estimates excluded from pooling because they use school-level units or lack a standard error.
                Positive values favor the AI condition.
              </p>
            </>
          ) : (
            <>
              <p style={{ fontSize: 11.5, color: C.ink3, marginBottom: 8 }}>On narrow screens, scroll the table horizontally to see the sample, outcome, and timing columns.</p>
              <EstimatesTable estimates={filteredEstimates} papers={papers} onSelectPaper={openPaper} />
            </>
          )}
        </section>

        {/* ── Section 02 · The studies ── */}
        <section id="studies" style={{ marginTop: 72 }}>
          <SectionHead
            index="02"
            title="The studies"
            sub="Each card shows one study and its average standardized effect across primary estimates that match the filters. Open a card for the study design, incentives, recorded estimates, and PDF."
            right={(
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <input
                  type="text"
                  placeholder="Search title, author, country…"
                  aria-label="Search studies by title, author, or country"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{
                    background: C.paperHi, border: `1px solid ${C.rule}`,
                    padding: "7px 12px", fontSize: 12, borderRadius: 2,
                    width: 230, fontFamily: F.sans, color: C.ink, outline: "none",
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = C.ink}
                  onBlur={(e) => e.currentTarget.style.borderColor = C.rule}
                />
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={SC({ fontSize: 9, color: C.ink3 })}>Sort</span>
                  {[["effect", "Effect"], ["year", "Year"], ["author", "Author"]].map(([key, label]) => (
                    <button key={key} onClick={() => setSortBy(key)} aria-pressed={sortBy === key} style={{
                      background: "none", border: "none", cursor: "pointer", padding: "5px 0 4px",
                      fontFamily: F.mono, fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase",
                      color: sortBy === key ? C.ink : C.ink3,
                      fontWeight: sortBy === key ? 600 : 400,
                      borderBottom: sortBy === key ? `2px solid ${C.ink}` : "2px solid transparent",
                    }}>{label}</button>
                  ))}
                </div>
              </div>
            )}
          />

          {sortedPapers.length === 0 ? (
            <div style={{
              padding: "64px 20px", textAlign: "center", color: C.ink2, fontFamily: F.sans, fontSize: 14,
              background: C.paperHi, border: `1px solid ${C.rule}`, borderRadius: 2,
            }}>
              No generative AI studies match the current filters. Try clearing some filters.
            </div>
          ) : (
            <div className="grid-cards" style={{
              display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 14,
            }}>
              {sortedPapers.map((p, idx) => (
                <StudyCard key={p.paper_key} paper={p} onClick={openPaper} idx={idx}
                  viewEffect={viewStats[p.paper_key] ? viewStats[p.paper_key].mean : null}
                  viewDomains={viewStats[p.paper_key]?.domains} />
              ))}
            </div>
          )}

          <NotesBand />
        </section>
      </main>

      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
