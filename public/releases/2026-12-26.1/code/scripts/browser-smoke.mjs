// Browser regressions against the checked-in atlas data. Run with npm run test:browser.
// ATLAS_TEST_URL can target an existing server. ATLAS_CHROMIUM_PATH overrides browser discovery.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { CSV_METADATA_COLUMNS, flattenEstimateMetadata } from "../src/evidence-metadata.mjs";
import { preregisteredEstimateIds, randomEffectsMean } from "../src/shared.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const papers = JSON.parse(readFileSync(join(root, "src/papers.json"), "utf8"));
const estimates = JSON.parse(readFileSync(join(root, "src/estimates.json"), "utf8"));
const metadata = JSON.parse(readFileSync(join(root, "src/evidence_metadata.json"), "utf8"));
const release = JSON.parse(readFileSync(join(root, "src/release.json"), "utf8"));
const paperByKey = new Map(papers.map(p => [p.paper_key, p]));
const estimateById = new Map(estimates.map(e => [e.estimate_id, e]));
const studentKeys = new Set(papers.filter(p => !["Adults general", "Professional"].includes(p.population_category)).map(p => p.paper_key));
const primary = estimates.filter(e => studentKeys.has(e.paper_key) && !e.is_subgroup && !e.outcome_with_ai && (e.comparison_type || "ai_vs_bau") === "ai_vs_bau");
const defaultRows = primary.filter(e => e.design_class !== "observational");
const observationalRows = primary.filter(e => e.design_class === "observational");
const preregisteredIds = preregisteredEstimateIds(papers, estimates);
const hasInterval = e => e.effect_size_sd != null && (e.se > 0 || (e.ci_lower != null && e.ci_upper != null));
const idsOf = rows => rows.map(e => e.estimate_id);
const sameMembers = (actual, expected, message) => assert.deepEqual([...actual].sort(), [...expected].sort(), message);
const forestSelector = 'svg[aria-label="Forest plot of learning effects"]';
const runtimeErrors = [];
let server;
let browser;
let passed = 0;

async function eventually(check, message) {
  const deadline = Date.now() + 6000;
  let lastError;
  do {
    try { await check(); return; } catch (error) { lastError = error; }
    await delay(50);
  } while (Date.now() < deadline);
  throw new Error(message, { cause: lastError });
}

async function test(name, run) {
  await run();
  passed += 1;
  console.log(`PASS ${name}`);
}

function browserExecutable() {
  if (process.env.ATLAS_CHROMIUM_PATH) {
    assert.ok(existsSync(process.env.ATLAS_CHROMIUM_PATH), "ATLAS_CHROMIUM_PATH does not exist");
    return process.env.ATLAS_CHROMIUM_PATH;
  }
  const candidates = [
    chromium.executablePath(),
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome",
  ];
  const executable = candidates.find(candidate => existsSync(candidate));
  assert.ok(executable, "No Chromium browser found. Set ATLAS_CHROMIUM_PATH or run npx playwright-core install chromium.");
  return executable;
}

// Parse actual browser downloads, including quoted commas, quotes, and line breaks.
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(field); field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  assert.equal(quoted, false, "CSV has an unterminated quoted field");
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  assert.ok(header?.includes("estimate_id"), "CSV lacks its header");
  assert.equal(new Set(header).size, header.length, "CSV repeats a column");
  return data.map((values, index) => {
    assert.equal(values.length, header.length, `CSV row ${index + 2} has the wrong field count`);
    return Object.fromEntries(header.map((name, col) => [name, values[col]]));
  });
}

async function readDownload(page, buttonName) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: buttonName, exact: true }).click(),
  ]);
  assert.equal(await download.failure(), null, "CSV download failed");
  const stream = await download.createReadStream();
  assert.ok(stream, "CSV download has no content stream");
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const rows = parseCSV(Buffer.concat(chunks).toString("utf8"));
  await download.delete();
  return rows;
}

function checkCSV(rows, expected, expectedPapers = papers) {
  const sourceById = new Map(expected.map(row => [row.estimate_id, row]));
  const sourcePapers = new Map(expectedPapers.map(paper => [paper.paper_key, paper]));
  sameMembers(idsOf(rows), idsOf(expected), "Exported IDs differ from the requested data");
  assert.equal(rows.length, expected.length, "Exported record count is wrong");
  for (const row of rows) {
    const source = sourceById.get(row.estimate_id);
    for (const field of ["paper_key", "study_label", "effect_size_sd", "se", "n_total", "outcome", "notes", "is_subgroup"]) {
      assert.equal(row[field], String(source[field] ?? ""), `${row.estimate_id}: CSV ${field} changed`);
    }
    const paper = sourcePapers.get(source.paper_key);
    assert.equal(row.authors, paper.authors_full || paper.authors_short || "", "CSV author quoting changed");
  }
}

async function main() {
  let baseURL = process.env.ATLAS_TEST_URL;
  if (!baseURL) {
    server = await createServer({
      configFile: join(root, "vite.config.js"),
      logLevel: "error", clearScreen: false,
      server: { host: "127.0.0.1", port: 0, strictPort: true, open: false, hmr: false },
    });
    await server.listen();
    const address = server.httpServer.address();
    assert.ok(address && typeof address === "object", "Vite did not open a TCP port");
    baseURL = `http://127.0.0.1:${address.port}/`;
  }
  const homeURL = new URL(baseURL);
  homeURL.search = "";
  homeURL.hash = "";
  if (!homeURL.pathname.endsWith("/")) homeURL.pathname += "/";
  browser = await chromium.launch({ executablePath: browserExecutable(), headless: true });

  async function newPage(viewport, options = {}) {
    const context = await browser.newContext({ viewport, acceptDownloads: true, reducedMotion: "reduce", serviceWorkers: "block", ...options });
    // Never send test traffic to analytics, fonts, or other external services.
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === homeURL.origin || ["data:", "blob:"].includes(url.protocol)
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => runtimeErrors.push(`${page.url()}: ${error.message}`));
    return page;
  }

  const page = await newPage({ width: 1440, height: 1000 });
  const forest = () => page.locator(forestSelector);
  const plottedIDs = () => forest().locator("[data-estimate-id]").evaluateAll(nodes => nodes.map(node => node.dataset.estimateId));
  const tableIDs = () => page.locator("#evidence table [data-estimate-id]").evaluateAll(nodes => nodes.map(node => node.dataset.estimateId));
  const search = () => page.getByRole("textbox", { name: "Search studies by title, author, or country" });
  const filter = (name, value) => page.locator(`[aria-label="${name} filter"]`).getByRole("button", { name: value, exact: true }).click();
  async function home(hash = "") {
    await page.goto(`${homeURL.href}${hash}`, { waitUntil: "domcontentloaded" });
    await page.locator("#evidence").waitFor();
  }
  // Geometry of the pooled row and its clip region in the current forest plot.
  // The probe point lies in the label column, 10 px left of the plot, on the
  // pooled row's center line.
  async function pooledGeometry() {
    await forest().evaluate(svg => svg.scrollIntoView({ block: "center", behavior: "instant" }));
    return forest().evaluate(svg => {
      const clip = svg.querySelector("clipPath");
      const clipRect = clip.querySelector("rect");
      const bounds = { x: clipRect.x.baseVal.value, width: clipRect.width.baseVal.value };
      const pooled = svg.querySelector('g[aria-label^="Pooled estimate:"]');
      const diamond = pooled.querySelector("polygon");
      const band = [...svg.children].find(node => node.localName === "rect" && node.hasAttribute("clip-path"));
      const meanLine = [...svg.children].find(node => node.localName === "line" && node.hasAttribute("clip-path"));
      const axis = [...svg.children].find(node => node.localName === "line" &&
        Number(node.getAttribute("x1")) === bounds.x && Number(node.getAttribute("x2")) === bounds.x + bounds.width &&
        node.getAttribute("y1") === node.getAttribute("y2"));
      const probe = new DOMPoint(bounds.x - 10, diamond.points.getItem(0).y);
      const screen = probe.matrixTransform(svg.getScreenCTM());
      const hit = document.elementFromPoint(screen.x, screen.y);
      return {
        bounds, hasMatchingAxis: Boolean(axis),
        labelX: Number(pooled.querySelector("text").getAttribute("x")),
        clipReference: `url(#${clip.id})`,
        diamondClip: diamond.parentElement.getAttribute("clip-path"),
        bandClip: band?.getAttribute("clip-path"), meanClip: meanLine?.getAttribute("clip-path"),
        rawDiamondCoversLabelPoint: diamond.isPointInFill(probe),
        hitInsideSvg: Boolean(hit && svg.contains(hit)), hitDiamond: hit === diamond,
        pooledText: pooled.getAttribute("aria-label"),
      };
    });
  }

  await test("last-updated month matches the active release", async () => {
    await home();
    const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${release.date}T00:00:00Z`));
    await page.getByText(`Last updated · ${month}`, { exact: true }).waitFor();
  });

  await test("observational plot counts, clipped statistics, and overflow arrows", async () => {
    await home();
    await filter("Design", "Observational data");
    const plotted = observationalRows.filter(hasInterval);
    const studyCount = new Set(plotted.map(e => e.paper_key)).size;
    const allStudyCount = new Set(observationalRows.map(e => e.paper_key)).size;
    await page.getByText(`${plotted.length} plotted estimates · ${studyCount} ${studyCount === 1 ? "study" : "studies"}`, { exact: true }).waitFor();
    if (observationalRows.length > plotted.length) {
      await page.getByText(new RegExp(`${observationalRows.length} matching records from ${allStudyCount} stud`)).waitFor();
    }
    sameMembers(await plottedIDs(), idsOf(observationalRows.filter(hasInterval)), "Observational plot membership changed");
    // Isolate the original overflow case so new studies cannot remove it.
    await search().fill("Stromberg");
    const overflowRows = observationalRows.filter(e => e.paper_key === "stromberg_etal_2026");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(overflowRows.filter(hasInterval)), "Overflow fixture is not isolated"), "Stromberg filter did not update");
    const geometry = await pooledGeometry();
    assert.ok(geometry.hasMatchingAxis && geometry.bounds.x > geometry.labelX, "Clip must match the plot axis and exclude labels");
    for (const field of ["diamondClip", "bandClip", "meanClip"]) assert.equal(geometry[field], geometry.clipReference, `${field} is not clipped to the plot`);
    // The three plotted rows belong to one study, so they enter the pooled row once.
    const strombergPool = randomEffectsMean(overflowRows.filter(hasInterval));
    assert.equal(strombergPool.k, 1, "Stromberg rows must pool as one study");
    assert.ok(geometry.pooledText.includes(`${Math.abs(strombergPool.mean).toFixed(2)} SD`), "Pooled row does not show the study-level mean");

    const outside = overflowRows.find(e => e.effect_size_sd < -1);
    const inside = overflowRows.find(e => e.effect_size_sd > -1 && e.effect_size_sd < 1 && hasInterval(e));
    assert.ok(outside && inside, "Observational fixture needs both an off-axis point and an ordinary point");
    const markers = await forest().evaluate((svg, { outsideId, insideId }) => {
      const marker = id => svg.querySelector(`[data-estimate-id="${id}"] > g[clip-path]`).lastElementChild;
      const arrow = marker(outsideId);
      const normal = marker(insideId);
      return {
        arrowTag: arrow.localName,
        arrowPoints: [...arrow.points].map(point => ({ x: point.x, y: point.y })),
        normalCenter: normal.getBBox().x + normal.getBBox().width / 2,
      };
    }, { outsideId: outside.estimate_id, insideId: inside.estimate_id });
    assert.equal(markers.arrowTag, "polygon");
    assert.equal(markers.arrowPoints.length, 3, "Off-axis point must use an arrow rather than its normal marker");
    assert.equal(markers.arrowPoints[0].x, geometry.bounds.x);
    assert.ok(markers.arrowPoints.slice(1).every(point => point.x > geometry.bounds.x), "Lower-bound arrow must point left");
    const expectedCenter = geometry.bounds.x + (inside.effect_size_sd + 1) * geometry.bounds.width / 2;
    assert.ok(Math.abs(markers.normalCenter - expectedCenter) < 0.1, "In-range point moved from its true effect");
    await search().fill("");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(plotted), "Clearing search did not restore the observational slice"), "Observational filter did not update");
  });

  // Uses the observational view left open by the test above.
  await test("filtered and full CSV downloads preserve source IDs, values, and quoting", async () => {
    checkCSV(await readDownload(page, "↓ CSV (filtered)"), observationalRows);
    checkCSV(await readDownload(page, "↓ CSV (full dataset)"), estimates);
    console.log(`  Full CSV: ${estimates.length} source records`);
  });

  await test("a pooled interval beyond the axis is clipped to the plot", async () => {
    // One study with one imprecise estimate: its interval, and so the pooled
    // diamond, extends below −1. Isolated so new studies cannot remove it.
    await home();
    await filter("Sample", "Non-students");
    await search().fill("Tamkin");
    const fixture = estimates.filter(e => e.paper_key === "shen_and_tamkin_2026" && !e.is_subgroup && !e.outcome_with_ai &&
      (e.comparison_type || "ai_vs_bau") === "ai_vs_bau" && e.design_class !== "observational");
    const expectedPool = randomEffectsMean(fixture);
    assert.ok(expectedPool && expectedPool.lo < -1, "Pooled-overflow fixture no longer extends below the axis");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(fixture.filter(hasInterval)), "Pooled-overflow fixture is not isolated"), "Tamkin filter did not update");
    const geometry = await pooledGeometry();
    assert.ok(geometry.hasMatchingAxis && geometry.bounds.x > geometry.labelX, "Clip must match the plot axis and exclude labels");
    for (const field of ["diamondClip", "bandClip", "meanClip"]) assert.equal(geometry[field], geometry.clipReference, `${field} is not clipped to the plot`);
    assert.ok(geometry.rawDiamondCoversLabelPoint, "Regression no longer exercises a raw diamond extending into labels");
    assert.ok(geometry.hitInsideSvg && !geometry.hitDiamond, "Pooled diamond is visible over the label area");
    assert.ok(geometry.pooledText.includes(Math.abs(expectedPool.lo).toFixed(2)), "Full pooled confidence interval must remain available");
  });

  await test("default pooled estimate counts each study once", async () => {
    await home();
    const pool = randomEffectsMean(defaultRows);
    const pooledRows = defaultRows.filter(e => e.effect_size_sd != null && e.se > 0);
    assert.equal(pool.k, new Set(pooledRows.map(e => e.paper_key)).size, "Pooled units differ from the number of studies");
    assert.ok(pool.nEstimates > pool.k, "Default pool no longer exercises a study with several estimates");
    await page.locator(forestSelector).waitFor();
    const homeText = await page.locator("body").innerText();
    const mean = `${pool.mean >= 0 ? "+" : "−"}${Math.abs(pool.mean).toFixed(2)}`;
    assert.ok(homeText.includes(`Random-effects pooled estimate from ${pool.k} studies with student samples`), "Hero does not state the number of pooled studies");
    assert.ok(homeText.includes(`Random-effects mean: ${mean} SD`), "Plot note shows another pooled mean");
    assert.ok(homeText.includes(`across ${pool.k} studies, from ${pool.nEstimates} estimates`), "Plot note does not state studies and estimates");
    assert.ok(homeText.includes("A study with several estimates counts once."), "Pooling rule is missing from the home page");
    for (const id of ["fischer_etal_2025__est69", "learnlm_team_2026__est77", "de_simone_etal_2025__est5"]) {
      assert.ok(!(await plottedIDs()).includes(id), `${id}: a row that repeats another main row is plotted`);
    }
    await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    await page.getByText(/Each study enters the pooled mean once\./).waitFor();
  });

  await test("domain filters select estimate subjects within mixed-subject papers", async () => {
    await home();
    await filter("Sample", "Non-students");
    await filter("Domain", "Math");
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const liuMath = estimates.filter(e => e.paper_key === "liu_etal_2026" && e.learning_domain === "Math" && !e.is_subgroup && e.comparison_type === "ai_vs_bau" && !e.outcome_with_ai);
    assert.ok(liuMath.length > 0, "Liu math fixture is missing");
    await eventually(async () => {
      const ids = await tableIDs();
      assert.ok(liuMath.every(e => ids.includes(e.estimate_id)), "Math omitted Liu because its paper category is Mixed");
      assert.ok(ids.every(id => estimateById.get(id).learning_domain === "Math"), "Math includes another subject");
    }, "Math table did not update");
    await filter("Domain", "All");
    await filter("Domain", "Language");
    await filter("Comparison", "AI vs active control");
    const liuReading = estimates.filter(e => e.paper_key === "liu_etal_2026" && e.learning_domain === "Language" && !e.is_subgroup && e.comparison_type === "ai_vs_active" && !e.outcome_with_ai);
    assert.ok(liuReading.length > 0, "Liu reading fixture is missing");
    await eventually(async () => {
      const ids = await tableIDs();
      assert.ok(liuReading.every(e => ids.includes(e.estimate_id)), "Language omitted Liu's reading result");
      assert.ok(ids.every(id => estimateById.get(id).learning_domain === "Language"), "Language includes another subject");
      assert.ok(liuMath.every(e => !ids.includes(e.estimate_id)), "Language retained Liu's math results");
    }, "Language table did not update");
  });

  await test("search-only reset and records without a plotted effect", async () => {
    await home();
    await search().fill("Hausman");
    const reset = page.getByRole("button", { name: "Reset all (1)", exact: true });
    await reset.waitFor();
    await reset.click();
    assert.equal(await search().inputValue(), "", "Reset did not clear search");
    await eventually(async () => assert.equal(await page.getByRole("button", { name: /Reset all/ }).count(), 0), "Reset stayed visible after clearing search");
    await filter("Design", "Observational data");
    await search().fill("Hausman");
    await page.getByText("Matching records lack a standardized effect or uncertainty interval. Open Table to inspect them.", { exact: true }).waitFor();
    assert.equal(await page.getByText("No estimates match the current filters.", { exact: true }).count(), 0, "Missing effects are mislabeled as no matching records");
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const hausmanRows = observationalRows.filter(e => e.paper_key === "hausman_etal_2025");
    assert.equal(hausmanRows.length, 4, "Hausman regression fixture changed");
    await eventually(async () => sameMembers(await tableIDs(), idsOf(hausmanRows), "Hausman records disappeared from Table"), "Hausman table did not update");
  });

  await test("chart sort orders preserve membership and follow effect, precision, and year", async () => {
    await home();
    const expected = defaultRows.filter(hasInterval);
    for (const mode of ["Effect", "Precision", "Year"]) {
      await page.locator("#evidence .toolbar").getByRole("button", { name: mode, exact: true }).click();
      await eventually(async () => {
        const ids = await plottedIDs();
        sameMembers(ids, idsOf(expected), `${mode} sort changed the plot membership`);
        const rows = ids.map(id => estimateById.get(id));
        for (let i = 1; i < rows.length; i += 1) {
          const [before, after] = [rows[i - 1], rows[i]];
          if (mode === "Effect") assert.ok(before.effect_size_sd >= after.effect_size_sd, "Effect order is not descending");
          if (mode === "Precision") assert.ok((before.se ?? Infinity) <= (after.se ?? Infinity), "Precision order is not ascending SE");
          if (mode === "Year") {
            const [a, b] = [paperByKey.get(before.paper_key).year, paperByKey.get(after.paper_key).year];
            assert.ok(a > b || (a === b && before.effect_size_sd >= after.effect_size_sd), "Year order or its effect tie-break is wrong");
          }
        }
      }, `${mode} sort did not update`);
    }
  });

  await test("timing filters partition default records and apply only to the filtered CSV", async () => {
    await home();
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const byTiming = new Map();
    for (const [label, value] of [["Immediate", "immediate"], ["Delayed", "delayed"]]) {
      await filter("Timing", label);
      const expected = defaultRows.filter(row => row.outcome_timing === value);
      assert.ok(expected.length > 0, `The checked-in data lack ${value} records`);
      await eventually(async () => sameMembers(await tableIDs(), idsOf(expected), `${label} selected the wrong records`), `${label} timing did not update`);
      byTiming.set(value, await tableIDs());
      const exported = await readDownload(page, "↓ CSV (filtered)");
      checkCSV(exported, expected);
      assert.ok(exported.every(row => row.outcome_timing === value), "Timing-filtered CSV contains another follow-up category");
      for (const row of exported) {
        assert.equal(row.release_id, release.id);
        assert.equal(row.release_date, release.date);
        assert.equal(new URL(row.view_url).searchParams.get("timing"), value, "CSV view URL dropped outcome timing");
        const selection = JSON.parse(row.selection);
        assert.equal(selection.timingMode, value);
        assert.equal(selection.scope, "filtered");
        assert.equal(selection.dataset, "learning");
        const source = estimateById.get(row.estimate_id);
        const expectedMetadata = flattenEstimateMetadata(source, paperByKey.get(source.paper_key), metadata);
        for (const column of CSV_METADATA_COLUMNS) assert.equal(row[column], String(expectedMetadata[column] ?? ""), `${row.estimate_id}: CSV changed ${column}`);
      }
    }
    assert.ok(byTiming.get("immediate").every(id => !byTiming.get("delayed").includes(id)), "Timing categories overlap");
    sameMembers([...byTiming.get("immediate"), ...byTiming.get("delayed")], idsOf(defaultRows), "Timing categories do not partition default records");
    const full = await readDownload(page, "↓ CSV (full dataset)");
    checkCSV(full, estimates);
    for (const row of full) {
      assert.equal(row.release_id, release.id);
      assert.equal(row.release_date, release.date);
      assert.equal(row.view_url, "", "Full export incorrectly inherits an active filtered view");
      assert.deepEqual(JSON.parse(row.selection), { scope: "full", dataset: "learning" });
      const sample = metadata.estimates?.[row.estimate_id]?.sample;
      const reviewedN = sample?.review_status === "reviewed" ? sample.n : null;
      assert.equal(row.estimate_analyzed_n, String(reviewedN ?? ""), "Unreviewed raw N was promoted to a verified analyzed count");
    }
    await filter("Timing", "All timings");
    await eventually(async () => sameMembers(await tableIDs(), idsOf(defaultRows), "All timings did not restore the default sample"), "All timings did not update");
  });

  await test("registration filter splits the default records, reaches the link and the CSV, and resets", async () => {
    await home();
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const byRegistration = new Map();
    for (const [label, value, phrase] of [["Preregistered", "preregistered", "· preregistered studies ·"], ["Not preregistered", "not_preregistered", "· studies not preregistered ·"]]) {
      await filter("Registration", label);
      const expected = defaultRows.filter(row => preregisteredIds.has(row.estimate_id) === (value === "preregistered"));
      assert.ok(expected.length > 0, `The checked-in data lack ${value} records`);
      await eventually(async () => sameMembers(await tableIDs(), idsOf(expected), `${label} selected the wrong records`), `${label} did not update`);
      byRegistration.set(value, await tableIDs());
      assert.equal(new URL(page.url()).searchParams.get("registration"), value, "The address lacks the registration choice");
      assert.ok((await page.getByTestId("view-scope").innerText()).includes(phrase), "Current view does not name the registration choice");
      await page.getByRole("button", { name: "Reset all (1)", exact: true }).waitFor();
      const exported = await readDownload(page, "↓ CSV (filtered)");
      checkCSV(exported, expected);
      for (const row of exported) {
        assert.equal(row.preregistered, String(value === "preregistered"), `${row.estimate_id}: CSV preregistered flag is wrong`);
        assert.equal(row.preregistration_status, paperByKey.get(row.paper_key).preregistration_status, "CSV registration status changed");
        assert.equal(new URL(row.view_url).searchParams.get("registration"), value, "CSV view URL dropped the registration choice");
        assert.equal(JSON.parse(row.selection).registrationMode, value);
      }
    }
    assert.ok(byRegistration.get("preregistered").every(id => !byRegistration.get("not_preregistered").includes(id)), "Registration groups overlap");
    sameMembers([...byRegistration.get("preregistered"), ...byRegistration.get("not_preregistered")], idsOf(defaultRows), "Registration groups do not recover the default records");
    // The full export keeps every record and carries the flag for each one.
    const full = await readDownload(page, "↓ CSV (full dataset)");
    checkCSV(full, estimates);
    for (const row of full) assert.equal(row.preregistered, String(preregisteredIds.has(row.estimate_id)), `${row.estimate_id}: full CSV preregistered flag is wrong`);
    // A shared link opens the same choice, and Reset returns to all studies.
    const shared = page.url();
    await home();
    await page.goto(shared, { waitUntil: "domcontentloaded" });
    await page.locator("#evidence").waitFor();
    assert.equal(await page.locator('[aria-label="Registration filter"]').getByRole("button", { name: "Not preregistered", exact: true }).getAttribute("aria-pressed"), "true", "The link did not restore the registration choice");
    await page.getByRole("button", { name: /Reset all/ }).click();
    await eventually(async () => {
      assert.equal(new URL(page.url()).searchParams.get("registration"), null, "Reset left the registration choice in the address");
      assert.equal(await page.locator('[aria-label="Registration filter"]').getByRole("button", { name: "All studies", exact: true }).getAttribute("aria-pressed"), "true", "Reset did not return to all studies");
    }, "Reset did not clear the registration filter");
    // The study record names the registry record of a preregistered study, with its link and date.
    const fact = page.getByTestId("preregistration");
    const openRecord = async paper => {
      await page.goto(`${homeURL.href}?paper=${paper.paper_key}`, { waitUntil: "domcontentloaded" });
      await fact.waitFor();
      return (await fact.innerText()).replace(/\s+/g, " ").trim();
    };
    const oneRecord = paper => paper.preregistration_records.length === 1 && paper.preregistration_records[0].url &&
      paper.preregistration_records[0].registered_on;
    const sample = papers.find(paper => paper.preregistered && oneRecord(paper));
    assert.ok(sample, "The data lack a preregistered study with one dated registry record");
    const sampleRecord = sample.preregistration_records[0];
    const sampleText = await openRecord(sample);
    assert.ok(sampleText.startsWith(`Yes: ${sampleRecord.registry} ${sampleRecord.identifier} (registered `), `The study record does not name the registration: ${sampleText}`);
    assert.ok(sampleText.includes(String(Number(sampleRecord.registered_on.slice(0, 4)))), "The study record lacks the registration year");
    assert.equal(await fact.getByRole("link").getAttribute("href"), sampleRecord.url, "The study record links to another registration");
    // A registration made after data collection began reads as a No, with the record and the reason.
    const late = papers.find(paper => paper.preregistration_status === "registered_late" && oneRecord(paper));
    assert.ok(late, "The data lack a late registration");
    const lateText = await openRecord(late);
    assert.ok(lateText.startsWith(`No. Registered after data collection began: ${late.preregistration_records[0].registry} ${late.preregistration_records[0].identifier}`), `The study record does not flag the late registration: ${lateText}`);
    assert.ok(lateText.endsWith(late.preregistration_note), "The study record lacks the note on the late registration");
    assert.equal(await fact.getByRole("link").getAttribute("href"), late.preregistration_records[0].url);
    // A paper that reports a preregistration without a findable record is not confirmed, and it has no link.
    const unverified = papers.find(paper => paper.preregistration_status === "reported_unverified");
    assert.ok(unverified, "The data lack an unverified report");
    assert.equal(await openRecord(unverified), `Not confirmed. ${unverified.preregistration_note}`);
    assert.equal(await fact.getByRole("link").count(), 0, "An unverified report must not link to a record");
    const silent = papers.find(paper => paper.preregistration_status === "not_reported");
    assert.equal(await openRecord(silent), "The paper reports none.");
  });

  const sharedExpected = defaultRows.filter(row => row.learning_domain === "General knowledge" &&
    row.outcome_timing === "delayed" && paperByKey.get(row.paper_key).authors_short.includes("Contractor"));
  assert.ok(sharedExpected.length > 0, "The checked-in Contractor delayed-learning fixture is missing");
  async function checkSharedView(target) {
    await target.locator("#evidence").waitFor();
    await eventually(async () => {
      const actual = await target.locator(forestSelector).locator("[data-estimate-id]").evaluateAll(nodes => nodes.map(node => node.dataset.estimateId));
      sameMembers(actual, idsOf(sharedExpected.filter(hasInterval)), "Shared chart membership changed");
      assert.equal(await target.locator("#evidence table").count(), 0, "Shared chart selection changed to Table");
      assert.equal(await target.getByRole("textbox", { name: "Search studies by title, author, or country" }).inputValue(), "Contractor");
      for (const [name, value] of [["Timing", "Delayed"], ["Domain", "General knowledge"]]) {
        assert.equal(await target.locator(`[aria-label="${name} filter"]`).getByRole("button", { name: value, exact: true }).getAttribute("aria-pressed"), "true", `${name} control does not show the shared choice`);
      }
      const params = new URL(target.url()).searchParams;
      assert.equal(params.get("timing"), "delayed");
      assert.equal(params.get("q"), "Contractor");
      assert.ok(params.getAll("domain").flatMap(value => value.split(",")).includes("General knowledge"));
      assert.equal(params.get("view"), "chart");
      assert.equal(params.get("plotSort"), "precision");
      assert.equal(params.get("sort"), "author");
      for (let i = 1; i < actual.length; i += 1) {
        assert.ok((estimateById.get(actual[i - 1]).se ?? Infinity) <= (estimateById.get(actual[i]).se ?? Infinity), "Shared precision ordering changed");
      }
    }, "Shared filters, display, or sorting did not restore");
  }

  await test("copy view link, fresh browser, reload, and manual clipboard fallback", async () => {
    await home("#evidence");
    await filter("Timing", "Delayed");
    await filter("Domain", "General knowledge");
    await search().fill("Contractor");
    await page.locator("#evidence .toolbar").getByRole("button", { name: "Precision", exact: true }).click();
    await page.locator("#studies").getByRole("button", { name: "Author", exact: true }).click();
    await checkSharedView(page);
    await page.evaluate(() => {
      window.__atlasCopiedLink = null;
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async value => { window.__atlasCopiedLink = value; },
      } });
    });
    await page.getByRole("button", { name: "Copy view link", exact: true }).click();
    await eventually(async () => assert.equal(typeof await page.evaluate(() => window.__atlasCopiedLink), "string"), "Copy did not write a view URL");
    const copied = await page.evaluate(() => window.__atlasCopiedLink);
    const copiedURL = new URL(copied);
    assert.equal(copiedURL.origin, homeURL.origin, "Copied link lost its origin");
    assert.equal(copiedURL.pathname, homeURL.pathname, "Copied link lost the site base path");
    assert.equal(copiedURL.hash, "#evidence", "Copied link lost its anchor");
    const fresh = await newPage({ width: 1310, height: 900 });
    await fresh.goto(copied, { waitUntil: "domcontentloaded" });
    await checkSharedView(fresh);
    await fresh.reload({ waitUntil: "domcontentloaded" });
    await checkSharedView(fresh);
    await fresh.context().close();

    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async () => { throw new Error("Clipboard unavailable in smoke test"); },
      } });
    });
    await page.getByRole("button", { name: "Copy view link", exact: true }).click();
    const fallback = page.getByRole("textbox", { name: "View link", exact: true });
    await fallback.waitFor();
    assert.equal(await fallback.inputValue(), copied, "Manual copy fallback changed the shared view");
  });

  await test("filter keystrokes replace history and study Back/Forward preserve shared filters", async () => {
    await home("#evidence");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(defaultRows.filter(hasInterval)), "Initial chart did not settle"), "Default records did not render");
    const initialHistoryLength = await page.evaluate(() => history.length);
    await filter("Timing", "Delayed");
    await filter("Domain", "General knowledge");
    await search().pressSequentially("Contractor", { delay: 10 });
    await page.locator("#evidence .toolbar").getByRole("button", { name: "Precision", exact: true }).click();
    await page.locator("#studies").getByRole("button", { name: "Author", exact: true }).click();
    await checkSharedView(page);
    assert.equal(await page.evaluate(() => history.length), initialHistoryLength, "Filter changes or search keystrokes added browser history entries");
    const row = forest().locator("[data-estimate-id]").first();
    await row.focus();
    const key = estimateById.get(await row.getAttribute("data-estimate-id")).paper_key;
    await row.press("Enter");
    await page.getByRole("heading", { name: paperByKey.get(key).title, exact: true }).waitFor();
    const reportParams = new URL(page.url()).searchParams;
    assert.equal(reportParams.get("paper"), key);
    assert.equal(reportParams.get("q"), "Contractor", "Opening a report dropped search");
    assert.equal(reportParams.get("timing"), "delayed", "Opening a report dropped timing");
    assert.ok(reportParams.getAll("domain").flatMap(value => value.split(",")).includes("General knowledge"), "Opening a report dropped subject selection");
    await page.goBack();
    await checkSharedView(page);
    await page.goForward();
    await page.getByRole("heading", { name: paperByKey.get(key).title, exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("timing"), "delayed");
    await page.getByRole("button", { name: "All studies", exact: true }).click();
    await checkSharedView(page);
  });

  await test("invalid URL choices show a notice and recover to valid default filters", async () => {
    const malformed = new URL(homeURL);
    malformed.search = "?design=unknown&timing=later&view=grid&domain=Unknown";
    await page.goto(malformed.href, { waitUntil: "domcontentloaded" });
    await page.getByText(/Link options reset/).waitFor();
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(defaultRows.filter(hasInterval)), "Malformed URL did not recover default chart membership"), "Invalid URL recovery did not render");
    assert.equal(await page.locator('[aria-label="Timing filter"]').getByRole("button", { name: "All timings", exact: true }).getAttribute("aria-pressed"), "true");
  });

  await test("keyboard study navigation preserves focus, history, and anchor scroll", async () => {
    await home("#evidence");
    await page.waitForFunction(() => {
      const top = document.getElementById("evidence").getBoundingClientRect().top;
      return top >= 0 && top < 250;
    });
    const row = forest().locator("[data-estimate-id]").first();
    await row.scrollIntoViewIfNeeded();
    await row.focus();
    const rowId = await row.getAttribute("data-estimate-id");
    const key = estimateById.get(rowId).paper_key;
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await row.press("Enter");
    await page.getByRole("heading", { name: paperByKey.get(key).title, exact: true }).waitFor();
    await eventually(async () => assert.equal(await page.locator("h1").evaluate(node => node === document.activeElement), true), "Report heading did not receive focus");
    assert.equal(new URL(page.url()).searchParams.get("paper"), key);
    assert.equal(new URL(page.url()).hash, "#evidence", "Opening a report dropped the anchor");
    await page.getByRole("button", { name: "All studies", exact: true }).click();
    await row.waitFor();
    await eventually(async () => {
      assert.equal(await row.evaluate(node => node === document.activeElement), true, "Closing report did not restore row focus");
      assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - scrollBefore) < 2, "Anchor navigation overrode the restored scroll position");
    }, "Return from report did not restore the originating row");
    assert.equal(new URL(page.url()).searchParams.has("paper"), false);
    assert.equal(new URL(page.url()).hash, "#evidence");

    const card = page.locator("#studies [data-paper-key]").first();
    await card.scrollIntoViewIfNeeded();
    await card.focus();
    const cardKey = await card.getAttribute("data-paper-key");
    await card.press("Space");
    await page.getByRole("heading", { name: paperByKey.get(cardKey).title, exact: true }).waitFor();
    await page.goBack();
    await card.waitFor();
    await eventually(async () => assert.equal(await card.evaluate(node => node === document.activeElement), true), "Browser Back did not restore card focus");
  });

  await test("school-level effects have a study page, and the removed related study has none", async () => {
    await page.goto(new URL("?design=obs&q=Campos", homeURL).href, { waitUntil: "domcontentloaded" });
    await page.locator('[data-paper-key="campos_etal_2026"]').click();
    await page.getByRole("heading", { name: /Effects of Teacher-Facing/ }).waitFor();
    assert.equal(await page.locator('[data-estimate-id^="campos_etal_2026__"]').count(), 27);
    assert.match(await page.getByRole("link", { name: "Download PDF" }).getAttribute("href"), /w36146.pdf$/);
    // Ma et al. tested adaptive practice without generative AI. Release 2026-12-24.1 removed its block and its page.
    await home();
    await search().fill("Putting AI to the test");
    await page.getByText(/No generative AI studies match the current filters/).waitFor();
    assert.equal(await page.locator('[data-paper-key="ma_etal_2026"]').count(), 0);
    assert.equal(await page.getByText(/Related research/).count(), 0);
    // A link to a study that the atlas does not hold gets its own notice at the top of the page.
    await page.goto(new URL("?paper=ma_etal_2026", homeURL).href, { waitUntil: "domcontentloaded" });
    const notice = page.getByTestId("missing-study");
    await notice.waitFor();
    assert.match(await notice.innerText(), /This link points to a study that is not in the atlas/);
    assert.equal(await page.getByText(/Link options reset/).count(), 0, "A link to a removed study showed the notice for filter options");
    assert.equal(new URL(page.url()).searchParams.has("paper"), false, "A link to a removed study kept its paper key");
    assert.equal(await page.title(), "The AI and Human Skill Atlas");
    await notice.getByRole("button", { name: "Dismiss", exact: true }).click();
    assert.equal(await notice.count(), 0, "The notice for a missing study did not close");
  });

  await test("chart labels are distinct and the chart is as wide as its box on desktop, tablet, and phone", async () => {
    const queries = ["?view=chart", "?view=chart&sample=all&outcome=all", "?view=chart&comparison=ai_vs_active&sample=all&outcome=all", "?view=chart&comparison=ai_bundled&sample=all&outcome=all"];
    // A phone set to larger text is 320 px wide.
    for (const [width, height, layout] of [[1440, 1000, "columns"], [820, 1180, "stacked"], [390, 844, "stacked"], [320, 693, "stacked"]]) {
      const view = await newPage({ width, height });
      try {
        for (const query of queries) {
          await view.goto(new URL(query, homeURL).href, { waitUntil: "domcontentloaded" });
          await view.locator(forestSelector).waitFor();
          const chart = await view.locator(forestSelector).evaluate(svg => {
            const box = svg.closest(".plot-scroll");
            const plot = svg.getBoundingClientRect();
            const hit = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
            const rows = [...svg.querySelectorAll("[data-estimate-id]")].map(row => {
              const lines = [...row.querySelectorAll(":scope > text[data-row-label]")];
              const value = [...row.querySelectorAll(":scope > text")].at(-1).getBoundingClientRect();
              const marks = row.querySelector(":scope > g[clip-path]").getBoundingClientRect();
              const boxes = lines.map(line => line.getBoundingClientRect());
              return {
                id: row.dataset.estimateId, label: lines.map(line => line.textContent).join(" "),
                inside: boxes.every(rect => rect.left >= plot.left && rect.right <= plot.right) && value.right <= plot.right,
                clear: boxes.every(rect => !hit(rect, value) && !(marks.width > 0 && hit(rect, marks))),
              };
            });
            return { layout: svg.dataset.layout, hidden: box.scrollWidth - box.clientWidth, page: document.documentElement.scrollWidth - innerWidth, rows };
          });
          const where = `${width} px, ${query}`;
          assert.equal(chart.layout, layout, `${where}: wrong chart layout`);
          assert.ok(chart.hidden <= 0 && chart.page <= 1, `${where}: the chart needs sideways scrolling (${chart.hidden} px in its box, ${chart.page} px on the page)`);
          assert.ok(chart.rows.length > 0, `${where}: the chart has no rows`);
          assert.equal(new Set(chart.rows.map(row => row.label)).size, chart.rows.length, `${where}: two rows have the same label`);
          for (const row of chart.rows) {
            assert.ok(row.label.length > 0, `${where}: ${row.id} has no label`);
            assert.ok(row.inside, `${where}: the label of ${row.id} leaves the plot: ${row.label}`);
            assert.ok(row.clear, `${where}: the label of ${row.id} runs into its value or its interval: ${row.label}`);
          }
        }
      } finally { await view.context().close(); }
    }
  });

  await test("phone pages keep table rows short, card numbers apart, and controls large enough to tap", async () => {
    const mobile = await newPage({ width: 390, height: 844 });
    try {
      await mobile.goto(new URL("?view=table", homeURL).href, { waitUntil: "domcontentloaded" });
      await mobile.locator("#evidence table").waitFor();
      const table = await mobile.locator("#evidence table").evaluate(node => {
        const scroller = node.parentElement;
        const tallest = Math.max(...[...node.querySelectorAll("tbody tr")].map(row => row.getBoundingClientRect().height));
        scroller.scrollLeft = 300;
        const first = node.querySelector("tbody tr td").getBoundingClientRect();
        return { tallest, studyLeft: first.left - scroller.getBoundingClientRect().left };
      });
      assert.ok(table.tallest <= 150, `A table row is ${table.tallest} px tall on a phone`);
      assert.ok(Math.abs(table.studyLeft) <= 2, "The Study column left the screen when the table scrolled sideways");
      const cards = await mobile.locator("#studies [data-paper-key]").evaluateAll(nodes => nodes.map(node => {
        // The effect ends with its unit, or is a dash when the study has no standardized effect.
        const line = [...node.querySelectorAll("div")].find(div => div.children.length === 2 && /(SD|—)$/.test(div.lastElementChild.textContent.trim()));
        const [sample, effect] = [...line.children].map(child => child.getBoundingClientRect());
        return { key: node.dataset.paperKey, gap: effect.left - sample.right, corner: node.firstElementChild.textContent };
      }));
      assert.ok(cards.length > 0, "The phone page shows no study cards");
      for (const card of cards) {
        assert.ok(card.gap >= 8, `${card.key}: the sample text touches the effect (${card.gap} px)`);
        assert.doesNotMatch(card.corner, /not (stated|reported)/i, `${card.key}: the card prints a missing country`);
      }
      const tall = async (target, name) => {
        const box = await target.first().boundingBox();
        assert.ok(box && box.height >= 24, `${name} is ${box?.height} px tall`);
      };
      await tall(mobile.locator("footer").getByRole("link", { name: "The evidence", exact: true }), "A footer link");
      await mobile.goto(new URL("?paper=akgun_and_toker_2025", homeURL).href, { waitUntil: "domcontentloaded" });
      await mobile.getByRole("heading", { name: paperByKey.get("akgun_and_toker_2025").title, exact: true }).waitFor();
      await tall(mobile.getByRole("button", { name: "All studies", exact: true }), "The All studies button");
      await tall(mobile.getByRole("link", { name: "Suggest a correction", exact: true }), "The correction link");
      await tall(mobile.locator("summary", { hasText: "Source, sample, and version details" }), "The source details summary");
      const width = await mobile.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
      assert.ok(width.document <= width.viewport + 1, `The study page scrolls sideways on a phone: ${JSON.stringify(width)}`);
    } finally { await mobile.context().close(); }
  });

  await test("hover cards on the chart stay short and inside the plot", async () => {
    await home();
    const ids = await plottedIDs();
    const longMethod = ids.filter(id => (estimateById.get(id).estimation_method || "").length > 200);
    assert.ok(longMethod.length > 0, "The default chart has no row with a long method text to test");
    // The first and last rows test the placement. The others have the longest method texts.
    for (const id of [...new Set([ids[0], ids[ids.length - 1], ...longMethod.slice(0, 6)])]) {
      const row = forest().locator(`[data-estimate-id="${id}"]`);
      await row.scrollIntoViewIfNeeded();
      await row.hover();
      const card = page.getByTestId("estimate-hover-card");
      await card.waitFor();
      const source = estimateById.get(id);
      const box = await card.evaluate(node => {
        const label = [...node.querySelectorAll("span")].find(span => span.textContent === "Estimand");
        const value = label.nextElementSibling;
        const plot = node.closest(".plot-scroll").getBoundingClientRect();
        const rect = node.getBoundingClientRect();
        return {
          text: node.innerText, value: value.textContent, height: rect.height,
          gap: value.getBoundingClientRect().left - label.getBoundingClientRect().right,
          inside: rect.top >= plot.top - 1 && rect.bottom <= plot.bottom + 1,
        };
      });
      assert.equal(box.value, source.estimand, `${id}: the hover card must show the estimand alone`);
      assert.ok(!box.text.includes(source.estimation_method), `${id}: the hover card repeats the method text`);
      assert.ok(box.gap >= 8, `${id}: the Estimand label touches its value (${box.gap} px)`);
      assert.ok(box.height <= 300, `${id}: the hover card is ${box.height} px tall`);
      assert.ok(box.inside, `${id}: the hover card leaves the plot box`);
      await page.mouse.move(0, 0);
    }
  });

  await test("direct study links and standalone About page load", async () => {
    const paper = paperByKey.get("contractor_reyes_2026");
    const deepLink = new URL(homeURL);
    deepLink.searchParams.set("paper", paper.paper_key);
    await page.goto(deepLink.href, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: paper.title, exact: true }).waitFor();
    assert.equal(await page.title(), `${paper.authors_short} (${paper.year}) · The AI and Human Skill Atlas`, "A study page must name its study in the tab title");
    // The title takes the focus for screen readers. It is not a control, so it shows no focus ring.
    await eventually(async () => assert.deepEqual(
      await page.locator("h1").evaluate(node => ({ focused: node === document.activeElement, outline: getComputedStyle(node).outlineStyle })),
      { focused: true, outline: "none" }), "A study page opened by a direct link must focus its title without a focus ring");
    await page.getByRole("button", { name: "All studies", exact: true }).click();
    await page.locator("#evidence").waitFor();
    assert.equal(new URL(page.url()).searchParams.has("paper"), false, "Closing a direct link left the report query");
    assert.equal(await page.title(), "The AI and Human Skill Atlas", "Closing a study must restore the site title");
    const response = await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    assert.ok(response?.ok(), "Standalone About page did not return success");
    await page.getByRole("heading", { name: "About the Atlas", exact: true }).waitFor();
    assert.match(await page.title(), /^About/);
  });

  await test("the page for a mistyped address links back to the atlas and does not scroll sideways on a phone", async () => {
    // GitHub Pages serves public/404.html for every address that the site does not have.
    const mobile = await newPage({ width: 390, height: 844 });
    const response = await mobile.goto(new URL("404.html", homeURL).href, { waitUntil: "domcontentloaded" });
    assert.ok(response?.ok(), "The site has no page for a mistyped address");
    await mobile.getByRole("heading", { name: "Page not found", exact: true }).waitFor();
    assert.equal(await mobile.title(), "Page not found · The AI and Human Skill Atlas");
    // The missing address can be at any depth, so each link must start at the site root.
    const hrefs = await mobile.locator("a[href]").evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
    assert.deepEqual([...new Set(hrefs)].sort(), ["/", "/about/"], "The page for a mistyped address must link to the two pages of the site, from the root");
    assert.equal(await mobile.locator("script").count(), 0, "The page for a mistyped address must run no script");
    const width = await mobile.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    assert.ok(width.document <= width.viewport + 1, "The page for a mistyped address scrolls sideways on a phone");
    const heights = await mobile.locator("a[href]").evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)));
    assert.ok(heights.every(height => height >= 24), `A link on the page for a mistyped address is under 24 px tall: ${heights}`);
    await mobile.getByRole("link", { name: "Read about the atlas", exact: true }).click();
    await mobile.getByRole("heading", { name: "About the Atlas", exact: true }).waitFor();
    await mobile.context().close();
  });

  await test("a phone opens with the chart, a row opens its study, and Table shows every matching record", async () => {
    const mobile = await newPage({ width: 390, height: 844 });
    const chart = mobile.locator(forestSelector);
    const recordIDs = target => target.locator("[data-estimate-id]").evaluateAll(nodes => nodes.map(node => node.dataset.estimateId));
    const checkWidth = async where => {
      const width = await mobile.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
      assert.ok(width.document <= width.viewport + 1 && width.body <= width.viewport + 1, `The page with the ${where} scrolls sideways on a phone: ${JSON.stringify(width)}`);
    };
    await mobile.goto(homeURL.href, { waitUntil: "domcontentloaded" });
    await chart.waitFor();
    assert.equal(await mobile.locator("#evidence table").count(), 0, "A phone opened with the table");
    sameMembers(await recordIDs(chart), idsOf(defaultRows.filter(hasInterval)), "The phone chart lost estimates");
    // The chart leaves out the records without an interval, so the page must say how many there are and where to find them.
    const omitted = defaultRows.filter(e => !hasInterval(e)).length;
    assert.ok(omitted > 1, "The default view has no records without an interval to test");
    await mobile.getByText(new RegExp(`${omitted} records lack a standardized effect or uncertainty interval and are available in Table and CSV`)).waitFor();
    await checkWidth("chart");

    const row = chart.locator("[data-estimate-id]").first();
    const { paper_key: key } = estimateById.get(await row.getAttribute("data-estimate-id"));
    const height = await row.evaluate(node => node.getBoundingClientRect().height);
    assert.ok(height >= 40, `A chart row is ${height} px tall on a phone`);
    await row.click();
    await mobile.getByRole("heading", { name: paperByKey.get(key).title, exact: true }).waitFor();
    await mobile.goBack();
    await chart.waitFor();

    await mobile.getByRole("button", { name: "Table", exact: true }).click();
    const table = mobile.locator("#evidence table");
    await table.waitFor();
    assert.equal(await chart.count(), 0, "The chart stayed on the page with the table");
    sameMembers(await recordIDs(table), idsOf(defaultRows), "The phone table lost matching records");
    await eventually(async () => assert.equal(new URL(mobile.url()).searchParams.get("view"), "table"), "The address does not name the table");
    await checkWidth("table");
    await mobile.context().close();
  });

  await test("a link that names the table or the chart opens that view on a phone, also after a reload", async () => {
    for (const [view, wanted, other] of [["table", "#evidence table", forestSelector], ["chart", forestSelector, "#evidence table"]]) {
      const mobile = await newPage({ width: 390, height: 844 });
      const link = new URL(homeURL);
      link.searchParams.set("view", view);
      await mobile.goto(link.href, { waitUntil: "domcontentloaded" });
      await mobile.locator(wanted).waitFor();
      await mobile.reload({ waitUntil: "domcontentloaded" });
      await mobile.locator(wanted).waitFor();
      assert.equal(await mobile.locator(other).count(), 0, `A ${view} link opened the other view`);
      assert.equal(new URL(mobile.url()).searchParams.get("view"), view);
      await mobile.context().close();
    }
  });

  await test("going back from a study returns to the same place in the chart, the table, and the cards", async () => {
    for (const [device, viewport, touch] of [["phone", { width: 390, height: 844 }, true], ["computer", { width: 1440, height: 900 }, false]]) {
      // Motion stays on, as most readers have it. The reader goes back as soon as the study opens.
      const view = await newPage(viewport, { reducedMotion: "no-preference", hasTouch: touch, isMobile: touch });
      for (const [place, query, selector, index] of [
        ["chart", "?view=chart", `${forestSelector} [data-estimate-id]`, 12],
        ["table", "?view=table", "#evidence table [data-estimate-id]", 30],
        ["cards", "?view=chart", "#studies [data-paper-key]", 12],
      ]) {
        const where = `${place} on a ${device}`;
        await view.goto(new URL(query, homeURL).href, { waitUntil: "domcontentloaded" });
        const row = view.locator(selector).nth(index);
        await row.waitFor();
        await row.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
        // The table scrolls inside its own box. The entry animation of the cards does not change these positions.
        const position = () => row.evaluate(node => ({ page: window.scrollY, box: node.closest('[role="region"]')?.scrollTop || 0 }));
        const before = await position();
        assert.ok(before.page > 0 && (place !== "table" || before.box > 0), `The test did not scroll to a row of the ${where}`);
        if (touch) await row.tap(); else await row.click();
        await view.getByRole("button", { name: "All studies", exact: true }).waitFor();
        assert.equal(await view.evaluate(() => window.scrollY), 0, `A study opened from the ${where} does not start at its top`);
        await view.goBack();
        await row.waitFor();
        await delay(400);
        const after = await position();
        assert.ok(Math.abs(after.page - before.page) < 3 && Math.abs(after.box - before.box) < 3, `Going back to the ${where} moved the reader from ${JSON.stringify(before)} to ${JSON.stringify(after)}`);
        if (touch) assert.equal(await view.getByTestId("estimate-hover-card").count(), 0, `A hover card covers the ${where} after going back`);
      }
      await view.context().close();
    }
  });

  await test("verified participant and observation counts use separate labels", async () => {
    const recordURL = new URL(homeURL);
    recordURL.searchParams.set("paper", "learnlm_team_2025");
    await page.goto(recordURL.href, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: paperByKey.get("learnlm_team_2025").title, exact: true }).waitFor();
    await page.getByText(/165 students/).first().waitFor();
    await page.getByText(/2,713 sessions/).first().waitFor();
    const details = page.locator("details").filter({ has: page.locator("summary", { hasText: "Source, sample, and version details" }) }).first();
    await details.locator("summary").click();
    assert.equal(await details.getAttribute("open"), "", "Source details did not expand");
    await details.getByText("Source review", { exact: true }).waitFor();
  });

  await test("sample counts keep their unit unbroken on cards and in the table", async () => {
    // The text of each element and its number of text lines.
    const measure = nodes => nodes.map(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const tops = [];
      for (const box of range.getClientRects()) if (box.width > 0 && !tops.some(top => Math.abs(top - box.top) < 4)) tops.push(box.top);
      return { text: node.textContent.trim(), lines: tops.length };
    });
    await home();
    const cards = await page.locator("#studies [data-study-sample]").evaluateAll(measure);
    assert.ok(cards.length > 0, "Study cards show no sample count");
    for (const { text, lines } of cards) {
      assert.match(text, /^[\d,]+(?: [a-z-]+)?$/, `A study card has an unexpected sample text: ${text}`);
      assert.equal(lines, 1, `A study card breaks its sample count over ${lines} lines: ${text}`);
    }
    // Hausman et al. count grades: one student in one course in one semester.
    const tableURL = new URL(homeURL);
    tableURL.search = "?view=table&design=obs&sample=all&outcome=all&q=Hausman";
    await page.goto(tableURL.href, { waitUntil: "domcontentloaded" });
    const units = page.locator("#evidence table tbody span").filter({ hasText: /^(?:student-courses|course-semesters)$/ });
    await units.first().waitFor();
    for (const { text, lines } of await units.evaluateAll(measure)) assert.equal(lines, 1, `The table breaks the unit ${text}`);
    // The study page explains a count of observations, and gives no group counts in another unit.
    const studyURL = new URL(homeURL);
    studyURL.searchParams.set("paper", "bastani_etal_2025");
    await page.goto(studyURL.href, { waitUntil: "domcontentloaded" });
    await page.getByText("839 students", { exact: true }).first().waitFor();
    await page.locator("details").evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
    const text = await page.locator("body").innerText();
    assert.match(text, /2,848\s+student-sessions/);
    assert.match(text, /One observation is one student in one of four class sessions/);
    assert.doesNotMatch(text, /(?:242|277|320) student-sessions/);
    // The page defines a compound unit, and only the units that its estimates use.
    assert.match(text, /A student-session is one student in one session\./);
    assert.doesNotMatch(text, /A student-course is/);
  });

  await test("dataset counts distinguish records from available standardized effects", async () => {
    await home();
    const standardizedCount = estimates.filter(row => Number.isFinite(row.effect_size_sd)).length;
    assert.ok(standardizedCount < estimates.length, "The missing-effect regression fixture changed");
    for (const [label, value] of [["Studies", papers.length], ["Estimate records", estimates.length], ["Standardized effects", standardizedCount]]) {
      const cell = page.locator(`[data-stat="${label}"]`);
      await cell.waitFor();
      assert.equal(await cell.locator("div").first().innerText(), value.toLocaleString("en-US"), `${label} uses the wrong denominator`);
    }
    assert.doesNotMatch(await page.locator('meta[property="og:description"]').getAttribute("content"), /Every effect size, standardized/i);
    await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    await page.getByText(/^Studies of how generative AI affects learning/)
      .filter({ hasText: `covers ${papers.length} studies and ${estimates.length} estimate records, including ${standardizedCount} standardized effects` })
      .waitFor();
    await page.getByText("At least 50 participants across all arms, counting people rather than sessions or outcome observations.", { exact: true }).waitFor();
  });

  await test("study reports distinguish missing standardized effects and missing intervals", async () => {
    const missingEffect = estimates.find(row => !Number.isFinite(row.effect_size_sd));
    const missingInterval = estimates.find(row => Number.isFinite(row.effect_size_sd) && !hasInterval(row));
    assert.ok(missingEffect && missingInterval, "Checked-in unavailable-result fixtures are missing");
    const auditCases = ["franco_etal_2026__est85", "franco_etal_2026__est86", "lehmann_etal_2024__sg2", "lehmann_etal_2024__sg4"]
      .map(id => estimateById.get(id)).filter(Boolean);
    for (const source of [missingEffect, missingInterval, ...auditCases]) {
      const recordURL = new URL(homeURL);
      recordURL.searchParams.set("paper", source.paper_key);
      await page.goto(recordURL.href, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: paperByKey.get(source.paper_key).title, exact: true }).waitFor();
      const row = page.locator(`[data-estimate-id="${source.estimate_id}"]`);
      await row.waitFor();
      const hasEffect = Number.isFinite(source.effect_size_sd);
      assert.equal(await row.getAttribute("data-has-standardized-effect"), String(hasEffect));
      await row.getByText(hasEffect ? "Uncertainty interval unavailable." : "Standardized effect unavailable. This does not mean the effect is zero.", { exact: true }).waitFor();
      assert.equal(await row.locator('[data-statistic="se"]').count(), 0, "Missing SE became a reported number");
      assert.equal(await row.locator('[data-statistic="ci"]').count(), 0, "Missing CI became a reported interval");
      if (!source.is_subgroup) await page.getByText(`Estimate records (${estimates.filter(e => e.paper_key === source.paper_key && !e.is_subgroup).length})`, { exact: true }).waitFor();
    }
    // A study card with no standardized effect in the view shows a dash and no unit.
    await home();
    const card = page.locator('#studies [role="button"][data-paper-key="franco_etal_2026"]');
    await card.waitFor();
    const cardText = (await card.innerText()).replace(/\s+/g, " ").trim();
    assert.ok(cardText.endsWith("—") && !/—\s*SD/i.test(cardText), `A card with no standardized effect shows a unit: ${cardText.slice(-40)}`);
    assert.equal(await card.getByRole("img", { name: "Standardized effect unavailable" }).count(), 1, "The dash on a card has no text for a screen reader");
    // In the About list, a space separates a title from its venue.
    await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    const aboutRow = page.locator(".hover-row").filter({ hasText: paperByKey.get("franco_etal_2026").title }).first();
    await aboutRow.waitFor();
    assert.ok((await aboutRow.innerText()).includes(`"${paperByKey.get("franco_etal_2026").title}" ${paperByKey.get("franco_etal_2026").venue}`), "A title and its venue run together in the About list");
  });

  await test("Asirvatham study serves its PDF and shows all AI-assisted estimates without intervals", async () => {
    const studyURL = new URL(homeURL);
    studyURL.searchParams.set("paper", "asirvatham_etal_2026");
    await page.goto(studyURL.href, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: paperByKey.get("asirvatham_etal_2026").title, exact: true }).waitFor();
    await page.getByText("Estimate records (14)", { exact: true }).waitFor();
    const rows = page.locator('[data-estimate-id^="asirvatham_etal_2026__"]');
    assert.equal(await rows.count(), 14);
    assert.equal(await rows.getByText("Uncertainty interval unavailable.", { exact: true }).count(), 14);
    assert.equal(await rows.locator('[data-statistic="se"], [data-statistic="ci"]').count(), 0);
    assert.match(await page.locator("body").innerText(), /No subsequent unaided test was administered/);
    const pdf = page.locator('a[href*="Asirvatham"][href$=".pdf"]').first();
    const pdfResponse = await page.request.get(new URL(await pdf.getAttribute("href"), homeURL).href);
    assert.equal(pdfResponse.status(), 200);
    assert.equal((await pdfResponse.body()).subarray(0, 5).toString(), "%PDF-");
  });

  await test("About identifies the current release and serves archived data and its manifest", async () => {
    const aboutURL = new URL("about/#data-releases", homeURL);
    async function checkReleaseAnchor(target) {
      await target.goto(aboutURL.href, { waitUntil: "domcontentloaded" });
      const heading = target.getByRole("heading", { name: "Data releases", exact: true });
      await heading.waitFor();
      // Check the final styled layout, not a transient pre-style anchor position.
      await target.waitForFunction(() => getComputedStyle(document.body).boxSizing === "border-box");
      await target.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await eventually(async () => {
        const geometry = await heading.evaluate(node => {
          const rect = node.getBoundingClientRect();
          const header = document.querySelector("header").getBoundingClientRect();
          return {
            top: rect.top, bottom: rect.bottom, headerBottom: header.bottom,
            margin: parseFloat(getComputedStyle(node).scrollMarginTop),
            viewportHeight: innerHeight, viewportWidth: innerWidth,
            scrollY, maxScroll: document.documentElement.scrollHeight - innerHeight,
          };
        });
        const detail = JSON.stringify(geometry);
        assert.ok(geometry.top >= geometry.headerBottom && geometry.bottom <= geometry.viewportHeight,
          `Release anchor is obscured or outside the viewport: ${detail}`);
        assert.ok(Math.abs(geometry.top - geometry.margin) <= 2,
          `Release anchor missed its styled scroll margin: ${detail}`);
      }, "Data-release anchor did not settle");
    }
    await checkReleaseAnchor(page);
    const mobileAbout = await newPage({ width: 390, height: 844 });
    try { await checkReleaseAnchor(mobileAbout); }
    finally { await mobileAbout.context().close(); }
    await page.getByText(release.id, { exact: true }).first().waitFor();
    const csvLink = page.getByRole("link", { name: "Learning estimates CSV ↓", exact: true }).first();
    const archivedCSV = await page.request.get(new URL(await csvLink.getAttribute("href"), page.url()).href);
    assert.ok(archivedCSV.ok(), "Archived learning CSV failed to load");
    const archivedRows = parseCSV(await archivedCSV.text());
    const jsonLink = page.getByRole("link", { name: "Learning estimates JSON ↓", exact: true }).first();
    const archivedJSON = await page.request.get(new URL(await jsonLink.getAttribute("href"), page.url()).href);
    assert.ok(archivedJSON.ok(), "Archived learning JSON failed to load");
    const archivedEstimates = await archivedJSON.json();
    const papersLink = page.getByRole("link", { name: "Study records JSON ↓", exact: true }).first();
    const archivedPapersResponse = await page.request.get(new URL(await papersLink.getAttribute("href"), page.url()).href);
    assert.ok(archivedPapersResponse.ok(), "Archived study records failed to load");
    checkCSV(archivedRows, archivedEstimates, await archivedPapersResponse.json());
    assert.equal(archivedEstimates.length, release.counts.learning_estimates, "Archive disagrees with the release's own estimate count");
    const manifestLink = page.getByRole("link", { name: "Manifest, code, and other files ↗", exact: true }).first();
    const manifestResponse = await page.request.get(new URL(await manifestLink.getAttribute("href"), page.url()).href);
    assert.ok(manifestResponse.ok(), "Release manifest failed to load");
    assert.equal((await manifestResponse.json()).id, release.id, "Manifest identifies a different release");
  });

  await test("reader-facing prose omits editing instructions and preserves review caveats", async () => {
    await home();
    await page.locator('[data-stat="Study locations"]').waitFor();
    // A study without a stated country adds no location, and England counts under the UK.
    const locations = new Set(papers.map(paper => paper.country)
      .filter(country => country && !/^not (stated|reported)$/i.test(country))
      .map(country => (country === "England" ? "UK" : country)));
    assert.equal(await page.locator('[data-stat="Study locations"] div').first().innerText(), String(locations.size), "Study locations count a missing country or count the UK twice");
    const homeText = await page.locator("body").innerText();
    assert.match(homeText, /Study locations count distinct country and multi-country entries/);
    assert.match(homeText, /randomized and observational studies/);
    assert.match(homeText, /Each card shows one study/);

    await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "About the Atlas", exact: true }).waitFor();
    const aboutText = await page.locator("body").innerText();
    for (const phrase of ["descriptive by design", "not a leaderboard", "Read the spread", "closer to the skills education targets", "Unchanged legacy estimates", "Snapshot taken before this implementation", "Wording-only corrections", "first went online in July 2026"]) {
      assert.ok(!aboutText.includes(phrase), `About copy restored: ${phrase}`);
    }
    await page.getByText("Snapshot captured on September 23, 2026. It does not reconstruct the July 2026 release.", { exact: true }).waitFor();
    assert.match(aboutText, /It does not test whether effects differ across studies/);
    assert.match(aboutText, /We do not release a new estimate, or a change to an existing number, until we have reviewed/);

    for (const paper of papers) {
      const url = new URL(homeURL);
      url.searchParams.set("paper", paper.paper_key);
      await page.goto(url.href, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: paper.title, exact: true }).waitFor();
      assert.ok((await page.title()).startsWith(`${paper.authors_short} (${paper.year}) · `), `${paper.paper_key}: the tab title does not name the study`);
      // The line above the title holds short labels. The study record holds the full design text.
      const labels = (await page.getByTestId("study-labels").innerText()).replace(/\s+/g, " ").trim();
      assert.doesNotMatch(labels, /not (stated|reported)/i, `${paper.paper_key}: the line above the title prints a missing country`);
      assert.ok(labels.length <= 90, `${paper.paper_key}: the line above the title is ${labels.length} characters long: ${labels}`);
      await page.locator("details").evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
      const text = await page.locator("body").innerText();
      for (const phrase of [
        "Stata 18 read the nine OLS rows", "Describe the gain", "Retain the outcome-specific",
        "Remove the unverified", "the title warns of", "Mechanism: AI teaches by example",
        "Homework productivity jumps", "No learning retained.", "Free AI use was no better than slide-only review.",
        "Codex audit", "KEY: Unrestricted GPT-4", "Low-rated tutors + CoPilot =",
        "Gains driven by participants adopting LLM-shown strategies",
        "LLMs widen gap between low- and high-prior-knowledge students", "no MCQ effect",
        "absent among high-spatial-ability students", "Yet this performance gain did not carry over to learning",
        "top-tier Chinese university", "Reviewed (primary_source)", "Reviewed (analysis_output)",
      ]) {
        assert.ok(!text.includes(phrase), `${paper.paper_key}: reader copy restored: ${phrase}`);
      }
      if (paper.paper_key === "learnlm_team_2025") {
        assert.equal(metadata.studies[paper.paper_key].provenance.review_basis, "primary_source", "Stored review enum changed.");
        assert.match(text, /Reviewed \(primary source\)/);
      }
      if (paper.paper_key === "contractor_reyes_2026") {
        const source = metadata.estimates["contractor_reyes_2026__contractor_and_reyes_2026_session_one_test"];
        assert.equal(source.provenance.review_basis, "analysis_output", "Stored review enum changed.");
        assert.match(text, /Reviewed \(analysis output\)/);
      }
      assert.match(text, /Study participants and analyzed observations can differ/);
    }
  });

  assert.deepEqual(runtimeErrors, [], "Browser reported uncaught application errors");
  console.log(`All ${passed} browser smoke checks passed.`);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server?.close();
}
