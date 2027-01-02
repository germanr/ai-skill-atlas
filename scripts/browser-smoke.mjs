// Browser regressions against the checked-in atlas data. Run with npm run test:browser.
// ATLAS_TEST_URL can target an existing server. ATLAS_CHROMIUM_PATH overrides browser discovery.
// ATLAS_TEST_PART=2/4 runs every fourth test from the second, so that four runs at once cover all.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer as createSocket } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { CSV_METADATA_COLUMNS, flattenEstimateMetadata } from "../src/evidence-metadata.mjs";
import {
  aiCodes, bibtexEntry, ciOf, isWithoutAI, matchesSearch, pooledAverage, preregisteredEstimateIds, randomEffectsMean, searchWords,
  selectEstimates, studySearchText,
} from "../src/shared.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const papers = JSON.parse(readFileSync(join(root, "src/papers.json"), "utf8"));
const estimates = JSON.parse(readFileSync(join(root, "src/estimates.json"), "utf8"));
const metadata = JSON.parse(readFileSync(join(root, "src/evidence_metadata.json"), "utf8"));
const release = JSON.parse(readFileSync(join(root, "src/release.json"), "utf8"));
const paperByKey = new Map(papers.map(p => [p.paper_key, p]));
const estimateById = new Map(estimates.map(e => [e.estimate_id, e]));
const studentKeys = new Set(papers.filter(p => !["Adults general", "Professional"].includes(p.population_category)).map(p => p.paper_key));
// The codes of the papers: AI in the test, and the use of the AI.
const codes = aiCodes(papers);
const testOf = e => codes.get(e.estimate_id).test, useOf = e => codes.get(e.estimate_id).use;
const againstNoAI = estimates.filter(e => studentKeys.has(e.paper_key) && !e.is_subgroup && (e.comparison_type || "ai_vs_bau") === "ai_vs_bau");
const primary = againstNoAI.filter(e => isWithoutAI(testOf(e)));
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
let passed = 0, listed = 0;
const [part, parts] = (process.env.ATLAS_TEST_PART || "1/1").split("/").map(Number);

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
  listed += 1;
  if ((listed - part) % parts !== 0) return;
  const start = Date.now();
  await run();
  passed += 1;
  console.log(`PASS ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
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
  const text = Buffer.concat(chunks).toString("utf8");
  assert.ok(text.startsWith("\uFEFF"), "CSV lacks the byte-order mark that Excel needs for accents");
  const rows = parseCSV(text.slice(1));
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
    assert.equal(row.title, paper.title, "CSV title changed");
    assert.equal(row.authors, paper.authors_full || paper.authors_short || "", "CSV author quoting changed");
  }
}

// Vite reads port 0 as its usual port, and then two runs at once ask for the same one.
const freePort = () => new Promise((resolve, reject) => {
  const socket = createSocket().once("error", reject);
  socket.listen(0, "127.0.0.1", () => {
    const { port } = socket.address();
    socket.close(() => resolve(port));
  });
});

async function main() {
  let baseURL = process.env.ATLAS_TEST_URL;
  if (!baseURL) {
    server = await createServer({
      configFile: join(root, "vite.config.js"),
      logLevel: "error", clearScreen: false,
      server: { host: "127.0.0.1", port: await freePort(), strictPort: true, open: false, hmr: false },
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
  const browserArguments = (process.env.ATLAS_CHROMIUM_ARGS || "").split(" ").filter(Boolean);
  browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: browserArguments });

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

  // A new server reads all source files for its first page. That can take longer than a check waits.
  if (server) {
    const first = await newPage({ width: 1440, height: 1000 });
    await first.goto(homeURL.href, { timeout: 60000 });
    await first.context().close();
  }

  const page = await newPage({ width: 1440, height: 1000 });
  const forest = () => page.locator(forestSelector);
  const plottedIDs = () => forest().locator("[data-estimate-id]").evaluateAll(nodes => nodes.map(node => node.dataset.estimateId));
  const tableIDs = () => page.locator("#evidence table [data-estimate-id]").evaluateAll(nodes => nodes.map(node => node.dataset.estimateId));
  const search = () => page.getByRole("textbox", { name: "Search the list of studies" });
  const group = (name, target = page) => target.locator(`[data-filter="${name}"]`);
  const choice = (name, value, target = page) => group(name, target).getByRole("button", { name: value, exact: true });
  const filter = (name, value) => choice(name, value).click();
  const isChosen = async (name, value, target = page) =>
    assert.equal(await choice(name, value, target).getAttribute("aria-pressed"), "true", `The ${name} filter does not show ${value}`);
  const openPage = (query, target = page) => target.goto(new URL(query, homeURL).href, { waitUntil: "domcontentloaded" });
  const backToList = (target = page) => target.getByRole("button", { name: "Back to the list", exact: true });
  const studyTitle = (key, target = page) => target.getByRole("heading", { name: paperByKey.get(key).title, exact: true });
  const signed = value => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}`;
  const studiesOf = rows => new Set(rows.map(row => row.paper_key));
  const nStudies = n => `${n} ${n === 1 ? "study" : "studies"}`;
  // Each button, link, and field has a name for a screen reader.
  async function checkNames(where, target = page) {
    for (const role of ["button", "link", "textbox", "combobox"]) {
      const [all, named] = [await target.getByRole(role).count(), await target.getByRole(role, { name: /\S/ }).count()];
      assert.equal(named, all, `${where}: ${all - named} of ${all} elements with the role ${role} have no name`);
    }
  }
  async function home(hash = "") {
    await page.goto(`${homeURL.href}${hash}`, { waitUntil: "domcontentloaded" });
    await page.locator("#evidence").waitFor();
  }
  // Geometry of the row of the average and its clip region in the current forest plot.
  // The probe point lies 10 px right of the plot, on the center line of that row.
  async function averageGeometry() {
    await forest().evaluate(svg => svg.scrollIntoView({ block: "center", behavior: "instant" }));
    return forest().evaluate(svg => {
      const clip = svg.querySelector("clipPath");
      const clipRect = clip.querySelector("rect");
      const bounds = { x: clipRect.x.baseVal.value, width: clipRect.width.baseVal.value };
      const average = svg.querySelector("g[data-average]");
      const diamond = average.querySelector("polygon");
      const band = [...svg.children].find(node => node.localName === "rect" && node.hasAttribute("clip-path"));
      const meanLine = [...svg.children].find(node => node.localName === "line" && node.hasAttribute("clip-path"));
      const axis = [...svg.querySelectorAll(":scope > g[aria-hidden] > line")].find(node =>
        Number(node.getAttribute("x1")) === bounds.x && Number(node.getAttribute("x2")) === bounds.x + bounds.width &&
        node.getAttribute("y1") === node.getAttribute("y2"));
      const probe = new DOMPoint(bounds.x + bounds.width + 10, diamond.points.getItem(0).y);
      const screen = probe.matrixTransform(svg.getScreenCTM());
      const hit = document.elementFromPoint(screen.x, screen.y);
      return {
        bounds, hasMatchingAxis: Boolean(axis),
        labelX: Number(average.querySelector("text").getAttribute("x")),
        clipReference: `url(#${clip.id})`,
        diamondClip: diamond.parentElement.getAttribute("clip-path"),
        bandClip: band?.getAttribute("clip-path"), meanClip: meanLine?.getAttribute("clip-path"),
        rawDiamondCoversPoint: diamond.isPointInFill(probe),
        hitInsideSvg: Boolean(hit && svg.contains(hit)), hitDiamond: hit === diamond,
        arrows: diamond.parentElement.querySelectorAll("polygon").length - 1,
        text: average.getAttribute("aria-label"),
      };
    });
  }

  await test("last-updated date matches the active release", async () => {
    await home();
    const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${release.date}T00:00:00Z`));
    await page.getByText(`Last updated · ${day}`, { exact: true }).waitFor();
  });

  await test("observational plot counts, no average from one study, and overflow arrows", async () => {
    await home();
    await filter("design", "Observational studies");
    const plotted = observationalRows.filter(hasInterval);
    const studyCount = new Set(plotted.map(e => e.paper_key)).size;
    const allStudyCount = new Set(observationalRows.map(e => e.paper_key)).size;
    await page.getByText(`${plotted.length} plotted estimates · ${studyCount} ${studyCount === 1 ? "study" : "studies"}`, { exact: true }).waitFor();
    if (observationalRows.length > plotted.length) {
      await page.getByText(new RegExp(`${observationalRows.length} estimate records from ${allStudyCount} stud`)).waitFor();
    }
    sameMembers(await plottedIDs(), idsOf(observationalRows.filter(hasInterval)), "Observational plot membership changed");
    // Isolate the original overflow case so new studies cannot remove it.
    await search().fill("Stromberg");
    const overflowRows = observationalRows.filter(e => e.paper_key === "stromberg_etal_2026");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(overflowRows.filter(hasInterval)), "Overflow fixture is not isolated"), "Stromberg filter did not update");
    // The three plotted rows belong to one study, and one study cannot give an average.
    assert.equal(randomEffectsMean(overflowRows.filter(hasInterval)).k, 1, "The fixture must have one study");
    const averageRow = forest().locator("g[data-average]");
    assert.equal(await averageRow.getAttribute("data-average"), "none", "The chart averages one study");
    assert.equal(await averageRow.locator("polygon").count(), 0, "The chart draws an average of one study");
    assert.equal(await forest().locator(":scope > [clip-path]").count(), 0, "The chart draws the band or the line of an average of one study");
    await page.getByText("Too few studies for an average (1 study). The atlas shows an average only when at least three studies enter it.").waitFor();
    const bounds = await forest().evaluate(svg => {
      const rect = svg.querySelector("clipPath rect");
      return { x: rect.x.baseVal.value, width: rect.width.baseVal.value };
    });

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
    assert.equal(markers.arrowPoints[0].x, bounds.x);
    assert.ok(markers.arrowPoints.slice(1).every(point => point.x > bounds.x), "Lower-bound arrow must point left");
    const expectedCenter = bounds.x + (inside.effect_size_sd + 1) * bounds.width / 2;
    assert.ok(Math.abs(markers.normalCenter - expectedCenter) < 0.1, "In-range point moved from its true effect");
    await search().fill("");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(plotted), "Clearing search did not restore the observational slice"), "Observational filter did not update");
  });

  await test("filtered and full CSV downloads preserve source IDs, values, and quoting", async () => {
    await openPage("?design=obs");
    checkCSV(await readDownload(page, "↓ CSV (filtered)"), observationalRows);
    checkCSV(await readDownload(page, "↓ CSV (full dataset)"), estimates);
    console.log(`  Full CSV: ${estimates.length} source records`);
  });

  await test("an average interval beyond the axis is cut at the axis and gets an arrow", async () => {
    // The first view in the data with at least three studies and an interval above +1.
    const views = [...new Set(papers.map(paper => paper.population_category))].flatMap(population =>
      ["ai_vs_bau", "ai_vs_active", "ai_design"].flatMap(comparison => ["all", "immediate", "delayed"].map(timing => ({ population, comparison, timing }))));
    const rowsOf = ({ population, comparison, timing }) => selectEstimates(papers, estimates, {
      sampleMode: "all", activePopulations: new Set([population]), comparisonType: comparison, timingMode: timing,
    });
    const view = views.find(candidate => pooledAverage(rowsOf(candidate))?.hi > 1);
    assert.ok(view, "No view in the data has an average interval above the axis");
    const expected = pooledAverage(rowsOf(view));
    await openPage(`?${new URLSearchParams({ sample: "all", ...view })}`);
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(rowsOf(view).filter(hasInterval)), "The chart shows another view"), "The view did not open");
    const geometry = await averageGeometry();
    assert.ok(geometry.hasMatchingAxis && geometry.bounds.x > geometry.labelX, "Clip must match the plot axis and exclude labels");
    for (const field of ["diamondClip", "bandClip", "meanClip"]) assert.equal(geometry[field], geometry.clipReference, `${field} is not clipped to the plot`);
    assert.ok(geometry.rawDiamondCoversPoint, "Regression no longer exercises a raw diamond that leaves the plot");
    assert.ok(geometry.hitInsideSvg && !geometry.hitDiamond, "The diamond of the average is visible outside the plot");
    assert.equal(geometry.arrows, (expected.hi > 1) + (expected.lo < -1), "A cut interval of the average needs an arrow");
    assert.equal(geometry.text, `Average of ${expected.k} studies: ${signed(expected.mean)} SD, 95% CI [${signed(expected.lo)}, ${signed(expected.hi)}]`, "The row of the average must state the full interval");
  });

  await test("the default average counts each study once, and the first screen and the chart state the same average", async () => {
    await home();
    const pool = randomEffectsMean(defaultRows);
    const pooledRows = defaultRows.filter(e => e.effect_size_sd != null && e.se > 0);
    assert.equal(pool.k, new Set(pooledRows.map(e => e.paper_key)).size, "Pooled units differ from the number of studies");
    assert.ok(pool.nEstimates > pool.k, "Default pool no longer exercises a study with several estimates");
    await page.locator(forestSelector).waitFor();
    const homeText = await page.locator("body").innerText();
    const mean = signed(pool.mean);
    assert.ok(homeText.includes(`Average of ${pool.k} studies (random effects)`), "Hero does not state the number of pooled studies");
    const first = (await page.locator(".hero-pooled").innerText()).replace(/\s+/g, " ");
    assert.ok(first.includes(`${mean}SD 95% CI [${signed(pool.lo)}, ${signed(pool.hi)}]`), `The first screen shows another average: ${first}`);
    // The first screen gives the average as a number. Release 2026-12-30.1 removed the sentences under the title.
    assert.doesNotMatch(await page.locator(".hero-grid").innerText(), /On average|percentile|clear gain|clear loss/, "The sentences under the title are back");
    assert.equal(await forest().locator("g[data-average]").getAttribute("aria-label"),
      `Average of ${pool.k} studies: ${mean} SD, 95% CI [${signed(pool.lo)}, ${signed(pool.hi)}]`, "The chart shows another average");
    assert.ok(homeText.includes(`Average (random effects): ${mean} SD`), "Plot note shows another pooled mean");
    assert.ok(homeText.includes(`across ${pool.k} studies, from ${pool.nEstimates} estimates`), "Plot note does not state studies and estimates");
    assert.ok(homeText.includes("A study with several estimates counts once."), "Pooling rule is missing from the home page");
    // The word "Average" stands below its mark, and it covers no number.
    try {
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        await eventually(async () => {
          const strip = await page.locator("[data-strip-average]").evaluate(node => {
            const [name, frame] = [node, node.ownerSVGElement].map(element => element.getBoundingClientRect());
            const numbers = [...node.ownerSVGElement.querySelectorAll("text")].filter(text => /\d/.test(text.textContent)).map(text => text.getBoundingClientRect());
            return {
              gap: Math.min(...numbers.map(box => Math.max(name.left - box.right, box.left - name.right))),
              cut: Math.max(...numbers.flatMap(box => [frame.left - box.left, box.right - frame.right])),
            };
          });
          assert.ok(strip.gap >= 2 && strip.cut <= 1, `${width} px: ${JSON.stringify(strip)}`);
        }, "A number of the strip is cut, or it touches the name of the average");
      }
    } finally { await page.setViewportSize({ width: 1440, height: 1000 }); }
    for (const id of ["fischer_etal_2025__est69", "learnlm_team_2026__est77", "de_simone_etal_2025__est5"]) {
      assert.ok(!(await plottedIDs()).includes(id), `${id}: a row that repeats another main row is plotted`);
    }
    await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    await page.getByText(/Each study enters the average once\./).waitFor();
  });

  await test("domain filters select estimate subjects within mixed-subject papers", async () => {
    await home();
    await filter("sample", "Non-students");
    await filter("subject", "Math");
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const liuMath = estimates.filter(e => e.paper_key === "liu_etal_2026" && e.learning_domain === "Math" && !e.is_subgroup && e.comparison_type === "ai_vs_bau" && !e.outcome_with_ai);
    assert.ok(liuMath.length > 0, "Liu math fixture is missing");
    await eventually(async () => {
      const ids = await tableIDs();
      assert.ok(liuMath.every(e => ids.includes(e.estimate_id)), "Math omitted Liu because its paper category is Mixed");
      assert.ok(ids.every(id => estimateById.get(id).learning_domain === "Math"), "Math includes another subject");
    }, "Math table did not update");
    await filter("subject", "All");
    await filter("subject", "Language");
    await filter("comparison", "Other help, no AI (active control)");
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
    const reset = page.getByRole("button", { name: "Clear all (1)", exact: true });
    await reset.waitFor();
    await reset.click();
    assert.equal(await search().inputValue(), "", "Reset did not clear search");
    await eventually(async () => assert.equal(await page.getByRole("button", { name: /Clear all/ }).count(), 0), "Clear all stayed visible after clearing search");
    // Course grades include work done with the AI at hand, so these rows need the choice "Any test".
    await filter("design", "Observational studies");
    await filter("outcome", "Any test");
    await search().fill("Hausman");
    await page.getByText("The matching records have no standardized effect or no confidence interval, so the chart cannot show them.", { exact: true }).waitFor();
    assert.equal(await page.getByText(/No studies match/).count(), 0, "Missing effects are mislabeled as no matching records");
    await page.getByRole("button", { name: "Open the table", exact: true }).click();
    const hausmanRows = againstNoAI.filter(e => e.paper_key === "hausman_etal_2025");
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
      await filter("timing", label);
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
    await filter("timing", "Any time");
    await eventually(async () => sameMembers(await tableIDs(), idsOf(defaultRows), "Any time did not restore the default sample"), "Any time did not update");
  });

  await test("registration filter splits the default records, reaches the link and the CSV, and resets", async () => {
    await home();
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const byRegistration = new Map();
    for (const [label, value, phrase] of [["Preregistered", "preregistered", "· preregistered studies ·"], ["Not preregistered", "not_preregistered", "· studies not preregistered ·"]]) {
      await filter("registration", label);
      const expected = defaultRows.filter(row => preregisteredIds.has(row.estimate_id) === (value === "preregistered"));
      assert.ok(expected.length > 0, `The checked-in data lack ${value} records`);
      await eventually(async () => sameMembers(await tableIDs(), idsOf(expected), `${label} selected the wrong records`), `${label} did not update`);
      byRegistration.set(value, await tableIDs());
      assert.equal(new URL(page.url()).searchParams.get("registration"), value, "The address lacks the registration choice");
      assert.ok((await page.getByTestId("view-scope").innerText()).includes(phrase), "Current view does not name the registration choice");
      await page.getByRole("button", { name: "Clear all (1)", exact: true }).waitFor();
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
    // A shared link opens the same choice, and Clear all returns to all studies.
    const shared = page.url();
    await home();
    await page.goto(shared, { waitUntil: "domcontentloaded" });
    await page.locator("#evidence").waitFor();
    await isChosen("registration", "Not preregistered");
    await page.getByRole("button", { name: "Clear all (1)", exact: true }).click();
    await eventually(async () => {
      assert.equal(new URL(page.url()).searchParams.get("registration"), null, "Clear all left the registration choice in the address");
      await isChosen("registration", "Any");
    }, "Clear all did not clear the registration filter");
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

  await test("the filters on the use of the AI and on the test follow the codes, reach the link and the CSV, and reset", async () => {
    await home();
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const experiments = againstNoAI.filter(e => e.design_class !== "observational");
    const cases = [
      ["use", "Guided", "guided", "useMode", defaultRows.filter(e => useOf(e) === "guided"), "· guided use of the AI ·"],
      ["use", "Unguided", "unguided", "useMode", defaultRows.filter(e => useOf(e) === "unguided"), "· unguided use of the AI ·"],
      ["outcome", "AI not stated", "not_stated", "outcomeMode", experiments.filter(e => testOf(e) === "not_stated"), "· tests for which the paper does not say if students could use AI ·"],
      ["outcome", "Any test", "all", "outcomeMode", experiments, "· tests taken with or without AI ·"],
    ];
    const scope = page.getByTestId("view-scope");
    const clear = page.getByRole("button", { name: "Clear all (1)", exact: true });
    for (const [name, label, value, field, expected, phrase] of cases) {
      assert.ok(expected.length > 0 && expected.length !== defaultRows.length, `The checked-in data have no rows for ${label}`);
      await filter(name, label);
      await eventually(async () => sameMembers(await tableIDs(), idsOf(expected), `${label} selected the wrong records`), `${label} did not update`);
      assert.equal(new URL(page.url()).searchParams.get(name), value, `The address lacks the choice ${label}`);
      assert.ok((await scope.innerText()).includes(phrase), `Current view does not name the choice ${label}`);
      const exported = await readDownload(page, "↓ CSV (filtered)");
      checkCSV(exported, expected);
      for (const row of exported) {
        const source = estimateById.get(row.estimate_id);
        assert.deepEqual([row.ai_at_test, row.ai_use], [testOf(source), useOf(source)], `${row.estimate_id}: the CSV has other codes`);
        assert.equal(new URL(row.view_url).searchParams.get(name), value, "CSV view URL dropped the choice");
        assert.equal(JSON.parse(row.selection)[field], value);
      }
      await clear.click();
      await eventually(async () => sameMembers(await tableIDs(), idsOf(defaultRows), "Clear all did not restore the default view"), `Clear all did not end the choice ${label}`);
      assert.equal(new URL(page.url()).searchParams.get(name), null, `Clear all left ${label} in the address`);
    }
    // The note under the chart counts the results of its average that come from tests with AI, or with no word on AI.
    for (const [outcome, rows] of [["not_stated", experiments.filter(e => testOf(e) === "not_stated")], ["all", experiments]]) {
      const pooled = rows.filter(e => Number.isFinite(e.effect_size_sd) && e.se > 0);
      const [withAI, silent] = ["available", "not_stated"].map(code => pooled.filter(e => testOf(e) === code).length);
      const parts = [withAI && `${withAI} estimates measured with AI in use`, silent && `${silent} estimates from tests for which the paper does not say if students could use AI`].filter(Boolean);
      await openPage(`?outcome=${outcome}`);
      await forest().waitFor();
      const note = (await page.getByTestId("chart-notes").innerText()).replace(/\s+/g, " ");
      assert.ok(note.includes(`The average includes ${parts.join(" and ")}. The average at the top of the page covers only tests taken without AI.`), `The note under the chart miscounts: ${note.slice(0, 500)}`);
    }
    await openPage("?view=table");
    // The full export carries both codes and their reasons for each record.
    for (const row of await readDownload(page, "↓ CSV (full dataset)")) {
      const source = estimateById.get(row.estimate_id);
      assert.deepEqual([row.ai_at_test, row.ai_use], [testOf(source), useOf(source)], `${row.estimate_id}: the full CSV has other codes`);
      assert.ok(row.ai_at_test_note.length > 20 && row.ai_use_note.length > 20, `${row.estimate_id}: the full CSV lacks the reason of a code`);
    }
    // A shared link opens the same choices.
    await openPage("?use=guided&outcome=all&view=table");
    await isChosen("use", "Guided");
    await isChosen("outcome", "Any test");
    await eventually(async () => sameMembers(await tableIDs(), idsOf(experiments.filter(e => useOf(e) === "guided")), "The link opened another view"), "The link did not open its view");
    // The study record gives each code with its reason and pages.
    const words = { stated: "Without AI.", setting: "Likely without AI.", not_stated: "Not stated.", available: "With AI.", guided: "Guided.", unguided: "Unguided.", neither: "Neither guided nor unguided." };
    const kinds = [...Object.keys(words)].map(value => papers.find(paper => [...paper.ai_at_test, ...paper.ai_use].some(group => group.value === value && !group.control_value)));
    const twoDesigns = papers.find(paper => paper.ai_use.some(group => group.control_value && group.control_value !== group.value));
    for (const paper of new Set([...kinds, twoDesigns])) {
      await openPage(`?paper=${paper.paper_key}`);
      for (const [name, groups] of [["ai-at-test", paper.ai_at_test], ["ai-use", paper.ai_use]]) {
        const shown = (await page.getByTestId(name).innerText()).replace(/\s+/g, " ").trim();
        for (const group of groups) {
          const start = group.control_value && group.control_value !== group.value
            ? `${words[group.value].slice(0, -1)} (the comparison version: ${words[group.control_value].slice(0, -1).toLowerCase()}).` : words[group.value];
          assert.ok(shown.includes(`${start} ${group.reason} (${group.pages.length > 1 ? "pp." : "p."} ${group.pages.join(", ")})`), `${paper.paper_key}: the record lacks "${start}" with its reason: ${shown.slice(0, 200)}`);
        }
      }
    }
    // The About page counts the tests with no word on AI.
    const notStated = estimates.filter(e => testOf(e) === "not_stated");
    await openPage("about/");
    await page.getByText(`This is the case for ${notStated.length} estimates from ${studiesOf(notStated).size} studies.`).waitFor();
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
      assert.equal(await target.getByRole("textbox", { name: "Search the list of studies" }).inputValue(), "Contractor");
      await isChosen("timing", "Delayed", target);
      await isChosen("subject", "General knowledge", target);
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
    await filter("timing", "Delayed");
    await filter("subject", "General knowledge");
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
    assert.equal(copiedURL.hash, "#results", "A copied link must open at the results");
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
    await filter("timing", "Delayed");
    await filter("subject", "General knowledge");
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
    await backToList().click();
    await checkSharedView(page);
  });

  await test("invalid URL choices show a notice and recover to valid default filters", async () => {
    const malformed = new URL(homeURL);
    malformed.search = "?design=unknown&timing=later&view=grid&domain=Unknown";
    await page.goto(malformed.href, { waitUntil: "domcontentloaded" });
    const notice = page.getByTestId("link-selection");
    await notice.getByText(/cannot read some choices in this link \(Study type, Time of the test, Chart or table, Subject\), so it shows the defaults/).waitFor();
    assert.ok((await notice.boundingBox()).y < 250, "The notice on a wrong link is not at the top of the page");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(defaultRows.filter(hasInterval)), "Malformed URL did not recover default chart membership"), "Invalid URL recovery did not render");
    await isChosen("timing", "Any time");
    await filter("timing", "Delayed");
    await eventually(async () => assert.equal(await notice.count(), 0), "The notice stayed after a new choice");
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
    await backToList().click();
    await row.waitFor();
    await eventually(async () => {
      assert.equal(await row.evaluate(node => node === document.activeElement), true, "Closing report did not restore row focus");
      assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - scrollBefore) < 2, "Anchor navigation overrode the restored scroll position");
    }, "Return from report did not restore the originating row");
    assert.equal(new URL(page.url()).searchParams.has("paper"), false);
    assert.equal(new URL(page.url()).hash, "#evidence");

    const cardBox = page.locator("#studies [data-paper-key]").first();
    const card = cardBox.getByRole("link");
    await card.scrollIntoViewIfNeeded();
    await card.focus();
    const cardKey = await cardBox.getAttribute("data-paper-key");
    await card.press("Enter");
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
    await page.getByTestId("search-matches").getByText("No study in the atlas matches “Putting AI to the test”.", { exact: true }).waitFor();
    await page.getByText("No studies match the filters and the search.", { exact: true }).first().waitFor();
    assert.equal(await page.locator('[data-paper-key="ma_etal_2026"]').count(), 0);
    assert.equal(await page.getByText(/Related research/).count(), 0);
    // A link to a study that the atlas does not hold gets its own notice at the top of the page.
    await page.goto(new URL("?paper=ma_etal_2026", homeURL).href, { waitUntil: "domcontentloaded" });
    const notice = page.getByTestId("missing-study");
    await notice.waitFor();
    assert.match(await notice.innerText(), /This link points to a study that is not in the atlas/);
    assert.equal(await page.getByText(/cannot read/).count(), 0, "A link to a removed study showed the notice for filter options");
    assert.equal(new URL(page.url()).searchParams.has("paper"), false, "A link to a removed study kept its paper key");
    assert.equal(await page.title(), "The AI and Human Skill Atlas");
    await notice.getByRole("button", { name: "Dismiss", exact: true }).click();
    assert.equal(await notice.count(), 0, "The notice for a missing study did not close");
  });

  await test("chart labels are distinct and the chart is as wide as its box on desktop, tablet, and phone", async () => {
    const queries = ["?view=chart", "?view=chart&sample=all&outcome=all", "?view=chart&comparison=ai_vs_active&sample=all&outcome=all", "?view=chart&comparison=ai_bundled&sample=all&outcome=all",
      "?view=chart&outcome=not_stated"];
    // Some readers set wider letters, words, and lines in their browser (WCAG 1.4.12).
    const wideLetters = "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }";
    // A phone set to larger text is 320 px wide.
    for (const [width, height, layout] of [[1440, 1000, "columns"], [820, 1180, "stacked"], [390, 844, "stacked"], [320, 693, "stacked"]]) {
      const view = await newPage({ width, height });
      try {
        for (const [query, wide] of [...queries.map(query => [query, false]), [queries[1], true]]) {
          await view.goto(new URL(query, homeURL).href, { waitUntil: "domcontentloaded" });
          await view.locator(forestSelector).waitFor();
          if (wide) {
            await view.addStyleTag({ content: wideLetters });
            await delay(300);
          }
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
            // The row of the average: its label, its value, and its diamond stay apart.
            const texts = [...svg.querySelectorAll("g[data-average] > text")].map(text => text.getBoundingClientRect());
            const diamond = svg.querySelector("g[data-average] g[clip-path]")?.getBoundingClientRect();
            const boxes = diamond ? [...texts, diamond] : texts;
            const average = {
              inside: texts.every(rect => rect.left >= plot.left && rect.right <= plot.right),
              clear: boxes.every((a, i) => boxes.every((b, j) => j <= i || !hit(a, b) || (i < texts.length - 1 && j < texts.length - 1))),
            };
            return { layout: svg.dataset.layout, hidden: box.scrollWidth - box.clientWidth, page: document.documentElement.scrollWidth - innerWidth, rows, average };
          });
          const where = `${width} px, ${query}${wide ? ", wide letters" : ""}`;
          assert.equal(chart.layout, layout, `${where}: wrong chart layout`);
          assert.ok(chart.hidden <= 0 && chart.page <= 1, `${where}: the chart needs sideways scrolling (${chart.hidden} px in its box, ${chart.page} px on the page)`);
          assert.ok(chart.rows.length > 0, `${where}: the chart has no rows`);
          assert.ok(chart.average.inside && chart.average.clear, `${where}: the label of the average runs into its value or its diamond, or leaves the plot`);
          // On the narrowest phone, wide letters leave room for about 16 of them, so two labels can read the same.
          if (!wide || width > 320) assert.equal(new Set(chart.rows.map(row => row.label)).size, chart.rows.length, `${where}: two rows have the same label`);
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
        const first = node.querySelector("tbody tr th").getBoundingClientRect();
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
      await tall(backToList(mobile), "The button back to the list");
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
      await page.keyboard.press("Escape");
      assert.equal(await card.count(), 0, `${id}: the Escape key does not close the hover card`);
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
    await backToList().click();
    await page.locator("#evidence").waitFor();
    assert.equal(new URL(page.url()).searchParams.has("paper"), false, "Closing a direct link left the report query");
    await eventually(async () => {
      const top = await page.locator("#studies").evaluate(node => node.getBoundingClientRect().top);
      assert.ok(top >= 0 && top < 250, `The list of studies starts at ${top} px`);
    }, "Closing a direct link must lead to the list of studies");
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
    await mobile.getByText(new RegExp(`${omitted} of them have no standardized effect or no confidence interval, so only the table and the CSV file show them`)).waitFor();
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
        // The browser corrects the position while the entry animation moves the content.
        await view.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished)));
        await row.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
        // The table scrolls inside its own box.
        const position = () => row.evaluate(node => ({ page: window.scrollY, box: node.closest('[role="region"]')?.scrollTop || 0 }));
        const before = await position();
        assert.ok(before.page > 0 && (place !== "table" || before.box > 0), `The test did not scroll to a row of the ${where}`);
        if (touch) await row.tap(); else await row.click();
        await backToList(view).waitFor();
        assert.equal(await view.evaluate(() => window.scrollY), 0, `A study opened from the ${where} does not start at its top`);
        await view.goBack();
        await row.waitFor();
        assert.equal(await row.evaluate(node => node.getAnimations().filter(animation => animation instanceof CSSAnimation).length), 0, `The ${where} plays its entry animation again after going back`);
        await delay(400);
        const after = await position();
        assert.ok(Math.abs(after.page - before.page) < 3 && Math.abs(after.box - before.box) < 3, `Going back to the ${where} moved the reader from ${JSON.stringify(before)} to ${JSON.stringify(after)}`);
        const card = view.getByTestId("estimate-hover-card");
        if (touch) assert.equal(await card.count(), 0, `A hover card covers the ${where} after going back`);
        else if (place === "chart") {
          const [box, scale] = [await card.boundingBox(), await view.locator(".chart-scale").boundingBox()];
          assert.ok(box && box.y >= scale.y + scale.height - 1 && box.y + box.height <= viewport.height, `The card of the row is cut after going back: ${JSON.stringify(box)}`);
        }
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
    const auditCases = ["rismanchian_etal_2026__est112", "learnlm_team_and_eedi_2026__est219", "lehmann_etal_2024__sg2", "lehmann_etal_2024__sg4"]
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
      await row.getByText(hasEffect ? "Confidence interval unavailable." : "Standardized effect unavailable. This does not mean the effect is zero.", { exact: true }).waitFor();
      assert.equal(await row.locator('[data-statistic="se"]').count(), 0, "Missing SE became a reported number");
      assert.equal(await row.locator('[data-statistic="ci"]').count(), 0, "Missing CI became a reported interval");
      if (!source.is_subgroup) await page.getByText(`Estimate records (${estimates.filter(e => e.paper_key === source.paper_key && !e.is_subgroup).length})`, { exact: true }).waitFor();
    }
    // A study card with no standardized effect in the view shows a dash and no unit.
    await openPage("?design=obs&outcome=all");
    const card = page.locator('#studies [data-paper-key="hausman_etal_2025"]');
    await card.waitFor();
    const cardText = (await card.innerText()).replace(/\s+/g, " ").trim();
    assert.ok(cardText.endsWith("—") && !/—\s*SD/i.test(cardText), `A card with no standardized effect shows a unit: ${cardText.slice(-40)}`);
    assert.equal(await card.getByRole("img", { name: "Standardized effect unavailable" }).count(), 1, "The dash on a card has no text for a screen reader");
    // In the About list, a space separates a title from its venue.
    await page.goto(new URL("about/", homeURL).href, { waitUntil: "domcontentloaded" });
    const aboutRow = page.locator('[data-study="franco_etal_2026"]');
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
    assert.equal(await rows.getByText("Confidence interval unavailable.", { exact: true }).count(), 14);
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
            margin: parseFloat(getComputedStyle(node).scrollMarginTop) + parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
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

  await test("a search names the studies that the filters hide, and opens them", async () => {
    await home();
    const box = page.getByRole("textbox", { name: "Search for a study", exact: true });
    const matches = page.getByTestId("search-matches");
    const foundKeys = where => where.locator("[data-match-key]").evaluateAll(nodes => nodes.map(node => node.dataset.matchKey));
    // A search starts with the second character.
    const scope = page.getByTestId("view-scope");
    await box.fill("h");
    await eventually(async () => assert.equal(await search().inputValue(), "h"), "The two search boxes show different searches");
    assert.equal(await matches.count(), 0, "One letter starts a search");
    assert.doesNotMatch(await scope.innerText(), /search:/, "The line about the view names a search of one letter");
    // An observational study is outside the default filters.
    await box.fill("hausman");
    await matches.getByText("1 study in the atlas matches. It is outside the current filters.", { exact: true }).waitFor();
    assert.match(await scope.innerText(), /search: “hausman”/);
    assert.deepEqual(await foundKeys(matches), ["hausman_etal_2025"]);
    assert.equal(await search().inputValue(), "hausman", "The two search boxes show different searches");
    await page.getByText("Your search finds 1 study outside the current filters.").first().waitFor();
    assert.deepEqual(await page.getByTestId("outside-studies").locator("[data-paper-key]").evaluateAll(nodes => nodes.map(node => node.dataset.paperKey)), ["hausman_etal_2025"], "The list of studies lacks the study outside the filters");
    // A word with matches on both sides of the filters. The two groups stay apart.
    const inDefault = studiesOf(defaultRows);
    const found = papers.filter(paper => matchesSearch(studySearchText(paper), searchWords("tutor"))).map(paper => paper.paper_key);
    const hidden = found.filter(key => !inDefault.has(key));
    assert.ok(hidden.length > 0 && hidden.length < found.length, "The word for the test no longer has matches on both sides");
    await box.fill("tutor");
    await matches.getByText(`${found.length} studies in the atlas match, ${hidden.length} of them outside the current filters.`, { exact: true }).waitFor();
    const shown = await foundKeys(matches);
    assert.ok(shown.length > 0 && shown.every(key => found.includes(key)), "The search lists a study that does not match");
    sameMembers(await page.locator("#studies [data-paper-key]").evaluateAll(nodes => nodes.map(node => node.dataset.paperKey)), found, "The list of studies does not show every match");
    // A match opens its study, and Back returns to it.
    const match = matches.locator("[data-match-key]").last();
    const key = await match.getAttribute("data-match-key");
    await match.getByRole("link").click();
    await studyTitle(key).waitFor();
    await page.goBack();
    await eventually(async () => assert.equal(await match.getByRole("link").evaluate(node => node === document.activeElement), true), "Back did not return to the search match");
    assert.equal(await box.inputValue(), "tutor", "Back lost the search");
    // The Escape key and the button clear the search.
    await box.focus();
    await box.press("Escape");
    assert.equal(await box.inputValue(), "", "The Escape key did not clear the search");
    await eventually(async () => assert.equal(await matches.count(), 0), "An empty search still lists matches");
    // Fast typing loses no letter, in the boxes and in the address.
    await page.keyboard.type("Bastani 2025");
    assert.equal(await box.inputValue(), "Bastani 2025", "The box lost a letter");
    await eventually(async () => assert.deepEqual([await box.inputValue(), await search().inputValue(), new URL(page.url()).searchParams.get("q")], Array(3).fill("Bastani 2025")), "The results show another search than the box");
    assert.deepEqual(await foundKeys(matches), ["bastani_etal_2025"]);
  });

  await test("the list says how many studies the filters hide, and shows them on request", async () => {
    await home();
    const n = studiesOf(defaultRows).size;
    const cards = page.locator("#studies [data-paper-key]");
    const count = page.getByTestId("list-count");
    const outside = page.getByTestId("outside-studies");
    await count.getByText(`${n} of ${papers.length} studies match the filters.`, { exact: true }).waitFor();
    assert.equal(await cards.count(), n, "The list shows other studies than the filters");
    await count.getByRole("button", { name: `Show all ${papers.length} studies`, exact: true }).click();
    for (const round of ["the button", "a reload"]) {
      await eventually(async () => assert.equal(await cards.count(), papers.length), `After ${round}, the list does not show all studies`);
      assert.equal(await outside.locator("[data-paper-key]").count(), papers.length - n);
      assert.doesNotMatch(await outside.innerText(), /[+−]\d\.\d\d/, "A card outside the filters shows an effect");
      assert.equal(new URL(page.url()).searchParams.get("list"), "all");
      if (round === "the button") await page.reload({ waitUntil: "domcontentloaded" });
    }
    await count.getByRole("button", { name: `Show only the ${n} that match`, exact: true }).click();
    await eventually(async () => assert.equal(await cards.count(), n), "The list did not return to the matching studies");
    assert.equal(new URL(page.url()).searchParams.has("list"), false);

    // One study, and no study.
    const subjects = [...new Set(estimates.map(e => e.learning_domain))].map(subject => [subject, studiesOf(defaultRows.filter(row => row.learning_domain === subject)).size]);
    const [one, none] = [1, 0].map(size => subjects.find(([, found]) => found === size)?.[0]);
    assert.ok(one && none, "The data need a subject with one study and a subject with none in the default view");
    await openPage(`?domain=${one}&list=all`);
    await count.getByRole("button", { name: "Show only the study that matches", exact: true }).waitFor();
    await openPage(`?domain=${none}&list=all`);
    await count.getByText(`0 of ${papers.length} studies match the filters.`, { exact: true }).waitFor();
    assert.equal(await count.getByRole("button").count(), 0, "A button offers a list of no studies");
  });

  await test("a link with a selection says so at the top, and the bar goes away with the selection", async () => {
    const bar = page.getByTestId("link-selection");
    await home();
    assert.equal(await bar.count(), 0, "The default view has a bar for a selection");
    await openPage("?domain=Math&timing=delayed");
    await bar.waitFor();
    assert.ok((await bar.boundingBox()).y < 250, "The bar is not at the top of the page");
    const rows = defaultRows.filter(row => row.learning_domain === "Math" && row.outcome_timing === "delayed");
    const average = pooledAverage(rows);
    const text = (await bar.innerText()).replace(/\s+/g, " ");
    assert.ok(text.startsWith("The chart and the list of studies show a selection: Math, Delayed tests."), `The bar does not name the selection: ${text}`);
    const k = randomEffectsMean(rows)?.k || 0;
    assert.ok(text.includes(average ? `Average of ${average.k} studies: ${signed(average.mean)} SD` : k ? `Too few studies for an average (${nStudies(k)}).` : "No study in this view can enter an average."), `The bar states another average: ${text}`);
    assert.ok(text.includes("The average at the top of the page is for the default view."), "The bar does not say what the first screen shows");
    await bar.getByRole("link", { name: "Go to the results", exact: true }).click();
    await eventually(async () => {
      const top = await page.locator("#results").evaluate(node => node.getBoundingClientRect().top);
      assert.ok(top >= 40 && top < 200, `The results start at ${top} px`);
    }, "The link in the bar does not lead to the results");
    // A link from "Copy view link" opens here. The way out of the selection is in view.
    const leave = await page.getByTestId("view-scope").getByRole("button", { name: "Show the default view", exact: true }).boundingBox();
    assert.ok(leave.y > 60 && leave.y < 400, `The button that ends the selection stands at ${leave.y} px`);
    await page.goBack();
    await eventually(async () => assert.equal(await page.evaluate(() => window.scrollY), 0), "Back did not return to the bar");
    await bar.getByRole("button", { name: "Show the default view", exact: true }).click();
    await eventually(async () => {
      assert.equal(await bar.count(), 0, "The bar stayed in the default view");
      sameMembers(await plottedIDs(), idsOf(defaultRows.filter(hasInterval)), "The button did not restore the default view");
    }, "The default view did not return");
    // Safari does not hold the page still when the bar above the window goes away, so the page moves itself.
    const view = await newPage({ width: 1440, height: 900 });
    try {
      await view.addInitScript(() => { CSS.supports = () => false; });
      await openPage("?domain=Math", view);
      await view.getByTestId("link-selection").waitFor();
      await view.addStyleTag({ content: "* { overflow-anchor: none !important; }" });
      const button = choice("timing", "Immediate", view);
      await button.evaluate(node => window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY - 400, behavior: "instant" }));
      const before = (await button.boundingBox()).y;
      await button.click();
      await eventually(async () => assert.equal(await view.getByTestId("link-selection").count(), 0), "The bar stayed after another choice");
      const after = (await button.boundingBox()).y;
      assert.ok(Math.abs(after - before) < 2, `Without scroll anchoring, a choice moved the page from ${before} to ${after} px`);
    } finally { await view.context().close(); }
  });

  await test("after a change a screen reader hears one sentence, and the focus stays on the page", async () => {
    await home();
    const spoken = page.getByRole("status");
    // The place for the message "copied" is empty.
    const says = (text, what) => eventually(async () => assert.deepEqual((await spoken.allInnerTexts()).filter(Boolean), [text]), what);
    const count = rows => { const n = studiesOf(rows).size; return `${n} of ${papers.length} studies ${n === 1 ? "matches" : "match"} the filters.`; };
    await says(count(defaultRows), "The page does not have one sentence about the default view");
    await choice("subject", "Math").press("Enter");
    await says(count(defaultRows.filter(row => row.learning_domain === "Math")), "The sentence does not follow a filter");
    // The button goes away with the choice, and the focus must not return to the top of the page.
    const clear = page.getByRole("button", { name: "Clear all (1)", exact: true });
    await clear.press("Enter");
    await says(count(defaultRows), "The sentence does not follow the button");
    assert.equal(await clear.count(), 0, "The button stayed without a choice");
    await eventually(async () => assert.equal(await page.evaluate(() => document.activeElement !== document.body && document.querySelector("main").contains(document.activeElement)), true), "The focus went away with the button");
    await page.getByRole("textbox", { name: "Search for a study", exact: true }).fill("hausman");
    await says("1 study in the atlas matches. It is outside the current filters.", "The sentence does not follow the search");
  });

  await test("a phone that turns keeps the place on the page and the text in the search box", async () => {
    const mobile = await newPage({ width: 390, height: 844 }, { hasTouch: true, isMobile: true });
    const turn = async () => {
      const { width, height } = mobile.viewportSize();
      await mobile.setViewportSize({ width: height, height: width });
      // The page holds the place for 0.6 seconds after the last step of the new layout.
      await delay(900);
    };
    try {
      await openPage("", mobile);
      await mobile.locator(forestSelector).waitFor();
      for (const [what, selector, index] of [["row of the chart", `${forestSelector} [data-estimate-id]`, 25], ["card", "#studies [data-paper-key]", 12]]) {
        const item = mobile.locator(selector).nth(index);
        const top = () => item.evaluate(node => node.getBoundingClientRect().top);
        await item.evaluate(node => window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY - 130, behavior: "instant" }));
        await delay(100);
        const before = await mobile.evaluate(() => window.scrollY);
        await turn();
        assert.ok(await top() > 0 && await top() < 200, `On its side, the phone shows the ${what} at ${await top()} px`);
        await turn();
        const after = await mobile.evaluate(() => window.scrollY);
        assert.ok(Math.abs(after - before) < 3, `Two turns at a ${what} moved the page from ${before} to ${after} px`);
      }
      const box = mobile.getByRole("textbox", { name: "Search for a study", exact: true });
      await box.fill("tut");
      await turn();
      assert.equal(await box.evaluate(node => node === document.activeElement), true, "The search box lost the focus when the phone turned");
      await mobile.keyboard.type("or");
      assert.equal(await box.inputValue(), "tutor");
    } finally { await mobile.context().close(); }
    // A window on a computer that gets narrower and wide again.
    const view = await newPage({ width: 1440, height: 900 });
    try {
      await openPage("", view);
      const card = view.locator("#studies [data-paper-key]").nth(9);
      await card.evaluate(node => window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY - 130, behavior: "instant" }));
      await delay(100);
      for (const width of [860, 1440]) {
        await view.setViewportSize({ width, height: 900 });
        await delay(900);
        const top = await card.evaluate(node => node.getBoundingClientRect().top);
        assert.ok(Math.abs(top - 130) < 4, `At ${width} px the card stands at ${top} px`);
      }
      // A reader who scrolls during the hold is free.
      await view.setViewportSize({ width: 1200, height: 900 });
      await delay(150);
      const start = await view.evaluate(() => window.scrollY);
      await view.mouse.move(700, 500);
      await view.mouse.wheel(0, 400);
      await delay(900);
      const moved = await view.evaluate(() => window.scrollY) - start;
      assert.ok(Math.abs(moved - 400) < 4, `The page moved by ${moved} px after a scroll of 400 px`);
    } finally { await view.context().close(); }
  });

  await test("the creativity page opens, and its buttons work", async () => {
    await openPage("?section=creativity");
    await page.locator("h1").filter({ hasText: /creativity/i }).waitFor();
    const other = page.locator('button[aria-pressed="false"]').first();
    const name = (await other.innerText()).trim();
    await other.click();
    assert.equal(await page.locator('button[aria-pressed="true"]').filter({ hasText: name }).count(), 1, `The button "${name}" does not work`);
  });

  await test("results measured with AI in use have a label in the chart, the table, and the study page", async () => {
    const rows = againstNoAI.filter(e => e.design_class !== "observational");
    const withAI = rows.filter(e => e.outcome_with_ai), notStated = rows.filter(e => testOf(e) === "not_stated");
    const NOT_STATED = "The paper does not say if students could use AI in the test";
    assert.ok(withAI.length > 0 && notStated.length > 0, "The data lack results measured with AI in use, or tests with no word on AI");
    const tagged = (selector, text) => page.locator(`${selector} [data-estimate-id]`).evaluateAll((nodes, words) =>
      nodes.filter(node => node.textContent.includes(words)).map(node => node.dataset.estimateId), text);
    await openPage("?outcome=all");
    await eventually(async () => sameMembers(await plottedIDs(), idsOf(rows.filter(hasInterval)), "The chart shows another view"), "The view with both kinds of tests did not open");
    sameMembers(await tagged(forestSelector, "· with AI"), idsOf(withAI.filter(hasInterval)), "The chart labels other rows");
    sameMembers(await tagged(forestSelector, "· AI not stated"), idsOf(notStated.filter(hasInterval)), "The chart marks other rows as not stated");
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.locator("#evidence table").waitFor();
    sameMembers(await tagged("#evidence table", "Measured with AI in use"), idsOf(withAI), "The table labels other rows");
    sameMembers(await tagged("#evidence table", NOT_STATED), idsOf(notStated), "The table marks other rows as not stated");
    // On a study page these results come after the learning results, under their own title.
    const key = [...studiesOf(withAI)].find(paperKey => rows.some(e => e.paper_key === paperKey && isWithoutAI(testOf(e))));
    await openPage(`?paper=${key}`);
    const results = page.getByTestId("study-results");
    await results.getByRole("heading", { name: "Measured without AI (learning)", exact: true }).waitFor();
    await results.getByRole("heading", { name: "Measured with AI in use (performance, which is not learning)", exact: true }).waitFor();
    const order = await results.locator("[data-result-id]").evaluateAll(nodes => nodes.map(node => node.dataset.resultId));
    const flags = order.map(id => Boolean(estimateById.get(id).outcome_with_ai));
    assert.deepEqual(flags, [...flags].sort(), "A result measured with AI stands before a learning result");
    assert.match(await page.getByTestId("average-status").innerText(), /measured with AI in use/);
    // The results of a test with no word on AI have their own title, after the learning results.
    const silent = [...studiesOf(notStated)].find(paperKey => rows.some(e => e.paper_key === paperKey && isWithoutAI(testOf(e))));
    await openPage(`?paper=${silent}`);
    await results.getByRole("heading", { name: "Measured without AI (learning)", exact: true }).waitFor();
    await results.getByRole("heading", { name: NOT_STATED, exact: true }).waitFor();
    const places = (await results.locator("[data-result-id]").evaluateAll(nodes => nodes.map(node => node.dataset.resultId)))
      .map(id => ["without", "not_stated", "available"].indexOf(isWithoutAI(codes.get(id).test) ? "without" : codes.get(id).test));
    assert.deepEqual(places, [...places].sort(), "A test with no word on AI stands before a learning result");
    assert.match(await page.getByTestId("average-status").innerText(), /for which the paper does not say if students could use AI/);
  });

  await test("a study page starts with its main results, and a row leads to its full record", async () => {
    await home();
    const row = forest().locator("[data-estimate-id]").nth(3);
    const opened = estimateById.get(await row.getAttribute("data-estimate-id"));
    await row.click();
    const main = estimates.filter(e => e.paper_key === opened.paper_key && !e.is_subgroup);
    const results = page.getByTestId("study-results");
    await results.waitFor();
    await page.getByRole("heading", { name: `Results (${main.length} main ${main.length === 1 ? "estimate" : "estimates"})`, exact: true }).waitFor();
    sameMembers(await results.locator("[data-result-id]").evaluateAll(nodes => nodes.map(node => node.dataset.resultId)), idsOf(main), "The results are not the main estimates");
    assert.equal(await results.locator('[aria-current="true"]').getAttribute("data-result-id"), opened.estimate_id, "The page does not mark the result that the reader opened");
    await page.getByText(/The marked row is the result that you opened\./).waitFor();
    const headings = await page.locator("main h2").allInnerTexts();
    assert.match(headings[0], /^Results/i, "The results are not the first section");
    const last = results.locator("[data-result-id]").last();
    const id = await last.getAttribute("data-result-id");
    await last.click();
    await eventually(async () => {
      const place = await page.locator(`[id="record-${id}"]`).evaluate(node => ({ focused: node === document.activeElement, top: node.getBoundingClientRect().top, header: document.querySelector("header").getBoundingClientRect().bottom }));
      assert.ok(place.focused && place.top >= place.header - 1 && place.top < 700, JSON.stringify(place));
    }, "A row of the results does not lead to its record");
    // Back returns from the record to its row. The button leads from the record to the list.
    await page.goBack();
    await eventually(async () => assert.equal(await last.evaluate(node => node === document.activeElement), true), "Back did not return from the record to its row");
    assert.equal(await page.evaluate(() => window.scrollY), 0, "Back did not return to the results");
    await page.goForward();
    await eventually(async () => assert.ok(await page.evaluate(() => window.scrollY) > 500), "Forward did not return to the record");
    await backToList().click();
    await eventually(async () => assert.equal(await row.evaluate(node => node === document.activeElement), true), "The button did not lead from the record to the row of the chart");
  });

  await test("each row, card, and title is a link that opens in a new tab and keeps the filters", async () => {
    await openPage("?domain=Math");
    for (const [where, selector] of [["chart", `${forestSelector} a[data-estimate-id]`], ["cards", "#studies [data-paper-key] a"]]) {
      const link = page.locator(selector).first();
      const target = new URL(await link.getAttribute("href"), page.url());
      assert.ok(paperByKey.has(target.searchParams.get("paper")) && target.searchParams.get("domain") === "Math", `A link in the ${where} lacks its study or the filters: ${target.search}`);
      const [tab] = await Promise.all([page.context().waitForEvent("page"), link.click({ modifiers: ["ControlOrMeta"] })]);
      await studyTitle(target.searchParams.get("paper"), tab).waitFor();
      assert.equal(new URL(page.url()).searchParams.has("paper"), false, `A new tab from the ${where} changed the first tab`);
      await tab.close();
    }
    // Text that the reader marks in the table stays marked, and the study does not open. The mouse follows the first line
    // of the text: a drag below the text marks nothing on Linux and macOS, and the page takes it as a click on the row.
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const cell = page.locator("#evidence table tbody tr").first().locator("td").nth(2);
    const studyIsOpen = () => new URL(page.url()).searchParams.has("paper");
    await cell.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await cell.evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getClientRects()[0].toJSON();
    });
    await page.mouse.move(x + 1, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width - 1, y + height / 2, { steps: 5 });
    await page.mouse.up();
    assert.ok((await page.evaluate(() => String(getSelection()))).trim().length > 0, "The text of the table cannot be marked");
    assert.equal(studyIsOpen(), false, "Marking text in the table must not open the study");
    await page.evaluate(() => getSelection().removeAllRanges());
    await cell.click();
    assert.equal(studyIsOpen(), true, "A click on a row of the table must open its study");
  });

  await test("in high contrast the chosen filters stand out, and their numbers are readable", async () => {
    const view = await newPage({ width: 1280, height: 900 }, { forcedColors: "active" });
    try {
      await openPage("?domain=Math", view);
      const chips = view.getByTestId("filter-box").getByRole("button", { pressed: true });
      await chips.first().waitFor();
      const colors = await chips.evaluateAll(buttons => buttons.map(button => ({
        name: button.textContent, text: getComputedStyle(button).color, back: getComputedStyle(button).backgroundColor,
        count: getComputedStyle(button.querySelector("span")).color,
        other: getComputedStyle(button.parentElement.querySelector('button[aria-pressed="false"]')).backgroundColor,
      })));
      assert.ok(colors.length >= 8, "A group of the filters has no chosen button");
      for (const { name, text, back, count, other } of colors) {
        assert.ok(text !== back && count === text, `${name}: the number has another color than the name in high contrast`);
        assert.notEqual(back, other, `${name}: the chosen button looks like the others in high contrast`);
      }
    } finally { await view.context().close(); }
  });

  await test("the site name and the menu lead to the top and keep the filters, also from the other pages", async () => {
    // Back undoes the link to the results, and Forward returns to the results.
    await openPage("?timing=immediate");
    await page.getByTestId("link-selection").getByRole("link", { name: "Go to the results", exact: true }).click();
    await filter("subject", "Math");
    await page.goBack();
    await eventually(async () => assert.equal(await page.evaluate(() => window.scrollY), 0), "Back did not return to the link");
    await page.goForward();
    await eventually(async () => {
      const top = await page.locator("#results").evaluate(node => node.getBoundingClientRect().top);
      assert.ok(top > 0 && top < 160, `The results stand at ${top} px`);
    }, "Forward did not return to the results");
    await isChosen("subject", "Math");
    const atTop = async where => {
      await eventually(async () => assert.equal(await page.evaluate(() => window.scrollY), 0), `${where} does not lead to the top`);
      const now = new URL(page.url());
      assert.ok(now.searchParams.get("domain") === "Math" && !now.hash && !now.searchParams.has("paper"), `${where} changed the selection: ${now.search}${now.hash}`);
    };
    const name = page.locator("header a").first();
    await openPage("?domain=Math#studies");
    await eventually(async () => assert.ok(await page.evaluate(() => window.scrollY) > 500), "The link did not open at the list of studies");
    await name.click();
    await atTop("The site name");
    await page.locator("#studies [data-paper-key] a").first().click();
    await backToList().waitFor();
    await page.locator("header nav").getByRole("link", { name: "Learning", exact: true }).click();
    await page.locator("#evidence").waitFor();
    await atTop("The menu on a study page");
    await page.locator("header nav").getByRole("link", { name: "About", exact: true }).click();
    await page.getByRole("heading", { name: "About the Atlas", exact: true }).waitFor();
    await page.locator("header nav").getByRole("link", { name: "Learning", exact: true }).click();
    await page.locator("#evidence").waitFor();
    await atTop("The menu on the About page");
  });

  await test("a reload returns to the same place on the page and in the table", async () => {
    await openPage("?view=table");
    await page.locator("#evidence table").waitFor();
    const place = () => page.evaluate(() => ({ page: window.scrollY, box: document.querySelector("#evidence table").parentElement.scrollTop }));
    await page.evaluate(() => {
      document.querySelector("#evidence table").parentElement.scrollTop = 900;
      window.scrollTo({ top: 1200, behavior: "instant" });
    });
    const before = await place();
    assert.ok(before.page > 1000 && before.box > 700, `The test did not scroll: ${JSON.stringify(before)}`);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#evidence table").waitFor();
    await eventually(async () => {
      const after = await place();
      assert.ok(Math.abs(after.page - before.page) < 3 && Math.abs(after.box - before.box) < 3, `${JSON.stringify(before)} became ${JSON.stringify(after)}`);
    }, "A reload moved the reader");
  });

  await test("the header and the scale of the chart stay in view and do not cover a row with the focus", async () => {
    await home();
    const rows = forest().locator("[data-estimate-id]");
    await rows.nth(20).evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
    const edges = () => page.evaluate(() => {
      const header = document.querySelector("header").getBoundingClientRect(), scale = document.querySelector(".chart-scale").getBoundingClientRect();
      return { headerTop: header.top, headerBottom: header.bottom, scaleTop: scale.top, scaleBottom: scale.bottom };
    });
    const now = await edges();
    assert.ok(now.headerTop === 0 && Math.abs(now.scaleTop - now.headerBottom) <= 1, `The header and the scale do not stay together: ${JSON.stringify(now)}`);
    // The focus moves up to rows above the window.
    for (const index of [20, 6, 2]) {
      await rows.nth(index).evaluate(node => node.focus());
      const top = await rows.nth(index).evaluate(node => node.getBoundingClientRect().top);
      assert.ok(top >= (await edges()).scaleBottom - 1, `The scale covers row ${index} when it has the focus (${top} px)`);
    }
  });

  await test("the filters of a phone open in a panel, count their studies, and close with Back", async () => {
    const mobile = await newPage({ width: 390, height: 844 }, { hasTouch: true, isMobile: true });
    try {
      await openPage("", mobile);
      const button = mobile.getByRole("button", { name: /^Filters/ });
      const panel = mobile.getByTestId("filter-panel");
      assert.equal(await mobile.locator("[data-filter]").count(), 0, "The filters stand open on a phone");
      const toHeight = top => button.evaluate((node, y) => window.scrollBy({ top: node.getBoundingClientRect().top - y, behavior: "instant" }), top);
      const topOf = () => button.evaluate(node => node.getBoundingClientRect().top);
      await toHeight(600);
      await button.click();
      await panel.waitFor();
      const math = defaultRows.filter(row => row.learning_domain === "Math");
      await choice("subject", "Math", panel).click();
      await panel.getByRole("button", { name: `Show ${nStudies(studiesOf(math).size)}`, exact: true }).waitFor();
      // The other groups show their present choice on one line, and open on a tap.
      const timing = group("timing", panel).getByRole("button", { name: /^Time of the test/ });
      assert.match(await timing.innerText(), /Any time/);
      await timing.click();
      await choice("timing", "Delayed", panel).click();
      const delayed = math.filter(row => row.outcome_timing === "delayed");
      await panel.getByRole("button", { name: `Show ${nStudies(studiesOf(delayed).size)}`, exact: true }).waitFor();
      await checkNames("The filter panel", mobile);
      const short = await panel.getByRole("button").evaluateAll(nodes => nodes.map(node => [node.textContent, node.getBoundingClientRect().height]).filter(([, height]) => height < 44));
      assert.deepEqual(short, [], "A control in the panel is too short for a finger");
      await mobile.goBack();
      await eventually(async () => assert.equal(await panel.count(), 0), "Back did not close the panel");
      const params = new URL(mobile.url()).searchParams;
      assert.ok(params.get("domain") === "Math" && params.get("timing") === "delayed", "Back lost the choices made in the panel");
      assert.equal(await button.innerText(), "Filters · 2");
      await eventually(async () => assert.equal(await button.evaluate(node => node === document.activeElement), true), "The focus did not return to the button");
      assert.equal(await mobile.evaluate(() => document.documentElement.style.overflow), "", "The page does not scroll after the panel closes");
      assert.ok(Math.abs(await topOf() - 600) < 4, "Back from the panel moved the page");
      await mobile.getByRole("button", { name: "Remove Math", exact: true }).click();
      await eventually(async () => assert.equal(new URL(mobile.url()).searchParams.has("domain"), false), "The button of a choice did not remove it");
      // The button at the bottom closes the panel and brings the results to the top of the screen.
      await toHeight(700);
      await button.click();
      await panel.getByRole("button", { name: /^Show \d+ stud/ }).click();
      await eventually(async () => assert.equal(await panel.count(), 0), "The button did not close the panel");
      const below = await topOf() - await mobile.evaluate(() => document.querySelector("header").getBoundingClientRect().bottom);
      assert.ok(below >= 0 && below < 40, `The results start ${below} px below the header`);
      assert.equal(await mobile.evaluate(() => window.history.state?.filterPanel ?? null), null, "The closed panel left its history entry");
    } finally { await mobile.context().close(); }
  });

  await test("Copy BibTeX copies the entry on the page, and the About page links work with the keyboard", async () => {
    const paper = papers.find(candidate => /[&%$#_]/.test(candidate.title + (candidate.venue || "")));
    assert.ok(paper, "No study has a character that BibTeX must escape");
    await openPage(`?paper=${paper.paper_key}`);
    await studyTitle(paper.paper_key).waitFor();
    // Without the clipboard, the page marks the entry for the reader to copy.
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("refused"); } } }));
    await page.getByRole("button", { name: "Copy BibTeX", exact: true }).click();
    await eventually(async () => assert.equal((await page.evaluate(() => String(getSelection()))).trim(), bibtexEntry(paper).trim()), "The page does not mark the entry");
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async value => { window.__atlasBibtex = value; } } }));
    await page.getByRole("button", { name: "Copy BibTeX", exact: true }).click();
    await page.getByRole("button", { name: "Copied ✓", exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__atlasBibtex), bibtexEntry(paper));
    assert.equal(await page.locator("main pre").innerText(), bibtexEntry(paper), "The page shows another entry");
    await openPage("about/");
    const entry = page.locator(`[data-study="${paper.paper_key}"]`);
    const title = entry.getByRole("link").first();
    await title.focus();
    await title.press("Enter");
    await studyTitle(paper.paper_key).waitFor();
    await page.goBack();
    const names = await page.locator("[data-study] a").evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label") || node.textContent));
    assert.equal(new Set(names).size, names.length, "Two links in the list of studies have the same name");
    assert.ok(names.length > papers.length, "The list of studies lacks its PDF links");
  });

  await test("a printed page has the content without the controls, and shows the whole table", async () => {
    await openPage("?view=table&domain=Math");
    await page.locator("#evidence table").waitFor();
    await page.emulateMedia({ media: "print" });
    try {
      const print = await page.evaluate(() => {
        const box = document.querySelector("#evidence table").parentElement;
        const hidden = selector => [...document.querySelectorAll(selector)].every(node => node.getClientRects().length === 0);
        return {
          header: getComputedStyle(document.querySelector("header")).position, cut: box.scrollHeight - box.clientHeight,
          controls: hidden('[data-testid="filter-box"]') && hidden(".toolbar") && hidden("header nav") && hidden(".notes-band"),
          title: document.querySelector("h1").getClientRects().length > 0,
        };
      });
      assert.deepEqual(print, { header: "static", cut: 0, controls: true, title: true });
      // The titles of the chart columns stand above their columns on paper too.
      await openPage("?domain=Math");
      await forest().waitFor();
      const columns = await forest().evaluate(svg => {
        const row = svg.querySelector("[data-estimate-id]");
        const right = node => node.getBoundingClientRect().right;
        const [name, effect] = [...document.querySelectorAll(".chart-scale > span")];
        return { name: Math.abs(right(name) - right(row.querySelector("[data-row-label]"))), effect: Math.abs(right(effect) - right([...row.querySelectorAll(":scope > text")].at(-1))) };
      });
      assert.ok(columns.name <= 2 && columns.effect <= 2, `On paper the column titles stand beside their columns: ${JSON.stringify(columns)}`);
    } finally { await page.emulateMedia({ media: null }); }
  });

  await test("on the narrowest phone no page scrolls sideways, and each control has a name", async () => {
    const mobile = await newPage({ width: 320, height: 693 });
    try {
      for (const query of ["?paper=bastani_etal_2025", "?paper=lehmann_etal_2024", "about/", "?view=table", "?q=tutor&domain=Math"]) {
        await openPage(query, mobile);
        await mobile.locator("main h1").waitFor();
        await checkNames(query, mobile);
        const extra = await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(extra <= 0, `${query} scrolls sideways by ${extra} px at 320 px`);
      }
    } finally { await mobile.context().close(); }
  });

  await test("a limit that rounds to zero shows on which side of zero it is", async () => {
    // [-0.004, +0.57] crosses zero, and "[0.00, +0.57]" does not say so.
    const rows = defaultRows.filter(hasInterval).filter(e => { const { lo } = ciOf(e); return lo !== 0 && Math.abs(lo) < 0.005; }).slice(0, 2);
    assert.ok(rows.length > 0, "No row has a limit near zero");
    await home();
    for (const row of rows) {
      const { lo, hi } = ciOf(row);
      const limits = [lo, hi].map(n => (n < 0 ? "−" : "+") + [2, 3, 4].map(digits => Math.abs(n).toFixed(digits)).find(size => Number(size) > 0));
      const spoken = await forest().locator(`[data-estimate-id="${row.estimate_id}"]`).getAttribute("aria-label");
      assert.ok(spoken.includes(`95% confidence interval ${limits.join(" to ")}`), `${row.estimate_id}: ${spoken}`);
      await openPage(`?paper=${row.paper_key}`);
      await page.locator(`[data-result-id="${row.estimate_id}"]`).getByText(`[${limits.join(", ")}]`, { exact: false }).first().waitFor();
      await home();
    }
  });

  await test("the results of a study page share one axis at every width, also a row without an effect", async () => {
    const view = await newPage({ width: 1280, height: 900 });
    try {
      for (const width of [1280, 861, 860, 740, 620, 390, 320]) {
        await view.setViewportSize({ width, height: 900 });
        await openPage("?paper=lehmann_etal_2024", view);
        await view.getByTestId("study-results").waitFor();
        const chart = await view.getByTestId("study-results").evaluate(box => {
          const middle = rect => rect.left + rect.width / 2;
          const ticks = [...box.querySelectorAll('[data-testid="scale-words"] text')].slice(2).map(text => text.getBoundingClientRect());
          const words = [...box.querySelectorAll('[data-testid="scale-words"] text')].slice(0, 2).map(text => text.getBoundingClientRect());
          // Each row draws the five lines of the scale. The third one is zero.
          const lines = [...box.querySelectorAll("button")].map(row => [...row.children[1].children].slice(0, 5).map(line => line.getBoundingClientRect().left));
          return {
            rows: lines.length, off: Math.max(...lines.flatMap(row => row.map((x, i) => Math.abs(x - middle(ticks[i]))))),
            gap: Math.min(...ticks.slice(1).map((tick, i) => tick.left - ticks[i].right)),
            inside: words[0].left >= box.getBoundingClientRect().left && words[1].right <= box.getBoundingClientRect().right && ticks[0].left >= box.getBoundingClientRect().left,
          };
        });
        assert.equal(chart.rows, 5, `${width} px: the study has ${chart.rows} rows`);
        assert.ok(chart.off <= 1.5, `${width} px: a row stands ${chart.off} px beside the scale`);
        assert.ok(chart.gap >= 8, `${width} px: two numbers of the scale are ${chart.gap} px apart`);
        assert.ok(chart.inside, `${width} px: the words of the scale leave the box`);
      }
    } finally { await view.context().close(); }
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

    const readStudy = async (paper, tab) => {
      const url = new URL(homeURL);
      url.searchParams.set("paper", paper.paper_key);
      await tab.goto(url.href, { waitUntil: "domcontentloaded" });
      await tab.getByRole("heading", { name: paper.title, exact: true }).waitFor();
      assert.ok((await tab.title()).startsWith(`${paper.authors_short} (${paper.year}) · `), `${paper.paper_key}: the tab title does not name the study`);
      // The line above the title holds short labels. The study record holds the full design text.
      const labels = (await tab.getByTestId("study-labels").innerText()).replace(/\s+/g, " ").trim();
      assert.doesNotMatch(labels, /not (stated|reported)/i, `${paper.paper_key}: the line above the title prints a missing country`);
      assert.ok(labels.length <= 90, `${paper.paper_key}: the line above the title is ${labels.length} characters long: ${labels}`);
      await tab.locator("details").evaluateAll(nodes => nodes.forEach(node => { node.open = true; }));
      const text = await tab.locator("body").innerText();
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
    };
    // Four tabs share the study pages.
    await Promise.all([0, 1, 2, 3].map(async lane => {
      const tab = await newPage({ width: 1440, height: 1000 });
      try {
        for (const paper of papers.filter((_, i) => i % 4 === lane)) await readStudy(paper, tab);
      } finally { await tab.context().close(); }
    }));
  });

  assert.deepEqual(runtimeErrors, [], "Browser reported uncaught application errors");
  assert.ok(passed > 0, "No browser check ran");
  console.log(parts === 1 ? `All ${passed} browser smoke checks passed.` : `Part ${part} of ${parts}: ${passed} of ${listed} browser smoke checks passed.`);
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
