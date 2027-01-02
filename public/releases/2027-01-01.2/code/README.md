# The AI and Human Skill Atlas

A living atlas of evidence on how generative AI affects human skill formation. The default view shows randomized experiments on learning. Observational studies are available through the filter "Study type". The atlas builds on the meta-analysis in Contractor & Reyes (2026).

Live: https://aiskillatlas.org/ (previously germanr.github.io/ai-skill-atlas, which now redirects)

## Stack

- React 19 + Vite 8 single-page app
- Inline CSS-in-JS (no Tailwind, no separate CSS files)
- Design system: "evidence journal" — warm paper/ink palette, hairline rules, Newsreader (display serif) + IBM Plex Sans/Mono (UI and data), via Google Fonts
- Data pipeline: Excel, CSV, Stata results, and coded metadata → JSON via Python

## Local development

```powershell
Set-Location C:\Dropbox\Admin\website\ai-skill-atlas
npm install
npm run dev
```

Opens at `http://localhost:5175/`. Vite selects another port if 5175 is busy. Run `npm test` for data, URL-state, and metadata checks. `npm run build` first checks that the data and captured source match the active release. Development does not require creating a new release after every edit.

For browser regression checks, install Chromium once and run:

```powershell
npx playwright-core install chromium
npm run test:browser
```

The browser checks start and stop their own local server. Set `ATLAS_TEST_URL` to test an existing server, or `ATLAS_CHROMIUM_PATH` to use a specific Chromium executable. `ATLAS_CHROMIUM_ARGS` passes arguments to the browser: `--blink-settings=editingBehaviorType=2` gives it the text-marking rules of Linux, which GitHub uses. `ATLAS_TEST_PART=2/4` runs every fourth check from the second, so four runs at once cover the suite. GitHub Pages deployment runs both the data checks and the browser checks before building.

## Updating data

The learning builder reads these inputs:

- `C:\Dropbox\Research\ai-learning\support_info\meta_analysis\meta_analysis.xlsx`: source estimate rows.
- `C:\Dropbox\Research\ai-learning\support_info\meta_analysis\literature_effects.csv`: curated estimates, which override matching effect sizes and SEs.
- `code/sources/contractor-reyes-2026-10.json`: nine Contractor and Reyes estimates pinned to the October 2026 PDF and matching regression output, with source hashes and outcome-specific counts. The builder does not read the live research regression file.
- `code/audit/bassner_gain_precision.csv`: gain effects and SEs calculated in Stata from the pinned three-arm statistics in `code/audit/bassner_arm_statistics.csv`.
- `code/build_website_data.py`: paper metadata, summaries, verified corrections, exclusions, additional estimates, and classification rules.
- `code/estimand_method.json`: estimation-method and estimand labels, keyed by estimate ID.
- `code/sources/asirvatham-2026-08.json`: reviewed source coefficients, sample definitions, and 14 learning-section estimates from the August 2026 paper. `code/audit/asirvatham_learning.do` calculates the two AI contrasts for each outcome and divides them by the reported full-sample SDs. The builder checks these against the appended workbook rows and the PDF hash.
- `code/sources/preregistration.json`: the preregistration coding, one entry for each study. The builder stops when a study has no entry.
- `code/sources/ai-use.json`: two codes for each estimate, AI in the test and the use of the AI, each with its reason and pages. The builder stops when an estimate has no code.
- `code/sources/additions-2026-12.json` and `code/sources/additions-2026-12-31.json`: the studies added on December 23 and December 31, 2026.

`papers_for_website.xlsx` is an output, not an input. The builder overwrites its `papers` and `estimates` sheets, along with `src/papers.json` and `src/estimates.json`. Edits made only to that workbook or to generated JSON will not survive a rebuild.

After changing the relevant inputs, run:

```powershell
Set-Location C:\Dropbox\Admin\website\ai-skill-atlas
python code/build_website_data.py --json-only
npm run social:generate
npm test
npm run build
```

Review the generated diff and build output before publishing. `--json-only` leaves the research workbook unchanged. Use `--output-dir` with a temporary directory for a preview before replacing the website JSON. Check the builder's research-input paths before running on another machine. The Contractor and Reyes source extraction is pinned inside the website repository so a research rerun cannot silently mix new effects with old PDF versions or sample counts.

The build command above will refuse unarchived data or calculation/interface changes. Complete the metadata review and create a release as described below before the final production build. During implementation, `npx vite build` can check compilation without declaring a release. Do not use that shortcut for publication.

The creativity collection uses separate builders: `code/creativity_estimates_raw.py` writes `src/creativity_estimates.json`, and `code/build_creativity_data.py` writes `src/creativity_papers.json` from inline metadata and counts the extracted outcomes. The creativity page remains a preview at `?section=creativity`.

## December 2026 studies

The Atlas reads Campos et al. from `code/sources/campos-2026-12.json`. The three points in the observational chart track combined achievement across grades 3–8 in successive springs of district access. The record also shows 24 overlapping results by subject and grade band. The authors standardize school means across schools. The chart shows these results at fixed size and the pooling code excludes them. The first spring is coded immediate and later springs delayed. Teachers retained access throughout.

The shared research workbook can contain studies awaiting review. The builder skips unregistered workbook papers until they have an entry in `PAPER_META`. This release leaves the workbook unchanged. The Atlas links to the original NBER PDF and records its SHA-256 digest and table references in the evidence metadata.

Release `2026-12-14.1` also added a related research section with one study, Ma et al. on adaptive computer-assisted learning. The study had its own page and stayed outside the generative AI counts, exports and pooling. Release `2026-12-24.1` removed the section and the study page. The record is in `src/archive/2026.12.24-related-research/`.

## Adding a new paper

1. Append the paper's estimate rows to `meta_analysis.xlsx`. Preserve existing row order: generated estimate IDs use the source row index, and correction tables refer to those IDs.
2. Add the paper's metadata, design classification, summary, and any needed corrections to `code/build_website_data.py`. Add curated estimates to `literature_effects.csv` and the builder's matching rules when appropriate. Add estimand and method labels to `code/estimand_method.json`. Code the study's preregistration in `code/sources/preregistration.json`, by the rules in the section on the preregistration filter below. Code each estimate in `code/sources/ai-use.json`, by the definitions at the top of that file.
3. Add the PDF to `public/pdfs/`, using the filename in the paper metadata. Use a new filename for a revised document so older release records keep their original source.
4. Add source and sample annotations to `src/evidence_metadata.json`. Each count needs a unit from `SAMPLE_UNITS` in `src/evidence-metadata.mjs` and a note with the PDF page. Rebuild, run the checks above, and inspect the new paper, estimates, units, links, and counts.
5. Create a new release, verify it, and run the production build. Commit and push to `main` only when ready to publish.

A batch of papers can replace step 2 with a source file. The 21 studies of December 23, 2026 are in `code/sources/additions-2026-12.json` (17 from release `2026-12-23.3` and four from release `2026-12-23.5`), and `register_additions` in the builder reads their metadata, summaries, design classes and comparison types from it. The four studies of December 31, 2026 are in `code/sources/additions-2026-12-31.json`. The list `added_rows` of that file holds ten new rows of three studies that the atlas already had. A later batch needs its own source file, a line in `CODE_PATHS` of `scripts/release.mjs`, and a matching block in `scripts/audit-smoke.mjs`.

Paper cards do not display study images, so new papers do not need one. The historical `image_filename` field is optional legacy metadata. The PDF and site social-preview image remain required assets.

Do not use `code/patch_subgroups.py` as a routine update command. It appends rows to the current JSON without checking for duplicate IDs and can reintroduce rows excluded by the main builder.

The proposed integration of the existing heterogeneity extractions is described in [the September 2026 proposal](docs/heterogeneity-proposal-2026-09-23.md). Those files are not yet part of the application data pipeline.

## October 2026 additions and the verification queue

Five papers from the [September 2026 screening](docs/literature-screening-2026-09-23.md) entered the atlas on October 3, 2026: Maier et al. (2026), Ates (2026), Oreopoulos, Liut, Sungu, and Low (2026, NUMI), Oreopoulos and Low (2026, Khanmigo), and Cruces et al. (2026). Their numbers were extracted by Claude from the linked PDFs and have not been checked by a human research assistant. [The verification queue](docs/ra-verification-queue.md) lists every paper in that state, the rows whose values changed after the July 2026 RA rounds, and what to check for each one.

The Khanmigo trial introduced a fourth comparison type, `ai_bundled`, for programs that introduce a platform or curriculum together with its AI tutor. Those rows never enter the AI-versus-business-as-usual pool; they appear only under the option "No AI (AI came with other changes)" of the filter "AI compared with".

Three more papers entered on October 5, 2026. Heldreth et al. (2026) is a lab experiment with Google's Learn Your Way platform. Rismanchian et al. (2026) is an observational study that compares ALEKS item types before and after ChatGPT's release; its effects are odds ratios and have no SD conversion. Barrera-Osorio and Muñoz-Morales (2026) is a school-randomized trial in Bogotá of an AI lesson-planning platform for teachers. Its rows are preliminary midline results from a non-random subsample of schools, and they are coded `ai_bundled` because the platform came with a teacher training program. Claude extracted the numbers for all three, and all three are in the verification queue.

Wen et al. (2026) entered with release `2026-12-23.2`. Its numbers were extracted on November 24, 2026. It is a stratified randomized trial with 123 dental students in China, from the same group as Huang et al. (2025). Its one estimate is the operation test after a week of VR training with ChatGPT feedback or with on-site instructors: d = 0.70, computed from the printed means and SDs. The control arm had human instructors, so the row is coded `ai_vs_active` and does not enter the default pool. Claude extracted the numbers, and the paper is in the verification queue.

## Seventeen studies added on December 23, 2026

Release `2026-12-23.3` adds 17 studies and 69 estimate rows from the December 2026 literature search: Stadler et al. (2024), Kosar et al. (2024), Akgun and Toker (2025), Yano et al. (2025), Aptyka et al. (2025), Ali et al. (2025), Wang, Fan et al. (2025), Luo et al. (2025), Yang et al. (2025), Fan and Chang (2026), Wu et al. (2026), Gu et al. (2026), Wang et al. (2026), Li (2026), Hahn et al. (2026), Yang et al. (2026), and Veng and Rutherford (2026). One Claude agent extracted each study from its source. A second Claude agent then checked every value against the source. No human research assistant has verified these records, and all 17 studies are in [the verification queue](docs/ra-verification-queue.md).

The builder registers these studies from `code/sources/additions-2026-12.json`. The file holds each study's metadata, summaries, design class and reviewed estimate values. The workbook holds the estimate rows (indices 130 to 198). `register_additions` in `code/build_website_data.py` stops the build when a workbook row has moved, or when its outcome, timing, effect, SE, interval or counts differ from the file.

A study's main rows are its knowledge or skill tests taken without AI: one row for each test, time point and comparison of an AI arm with a non-AI arm. Wu et al. also has one row that compares its two AI designs. The nine retention rows of Akgun and Toker are main rows, although the paper does not say whether tools were allowed at that test. Since release `2026-12-31.1` they have the code `not_stated` and stay out of the default view. Eight rows are secondary rows and stay out of the forest plot and the pooled mean. They are the average of Kosar's two midterms, Fan and Chang's pooled "any AI" row and its three error-detection rows, Li's far-transfer task, the gain score of Wang, Fan et al., and Luo's registered trial. The Luo trial is secondary because the AI system under study ran and scored its examination.

Forty-four rows are Cohen's d from the printed arm means, SDs and group sizes, and 40 of them carry the large-sample SE. `scripts/audit-smoke.mjs` recomputes them from the printed values in the source file. The other 25 rows hold a model-based or printed effect, or no standardized effect, and `src/evidence_metadata.json` gives each derivation. The comprehension rows of Veng and Rutherford store the Hedges' g that the paper prints, and the vocabulary rows apply the same formula. The paper prints no SE for the vocabulary contrast with the questionnaire group, so the atlas calculates it from the printed group sizes, the means and SDs of the covariate, and R². The same calculation reproduces the two SEs that the paper prints. Li's two main rows use the multilevel coefficient over the paper's pooled SD. Two of Wu's rows use the effects that the paper prints on the raw-SD scale. The third divides the adjusted difference by the SD that those two effects imply. The SEs come from the printed intervals of the adjusted differences. Wang et al. (2026) print no SD, so the quiz rows use an SD rebuilt from the paper's histograms, and the three exam rows have no standardized effect. Hahn et al. assigned nine recitation groups and analyzed students. The paper prints no SE that accounts for the groups, so its four rows have an effect, no SE and no interval, and they stay out of the forest plot and the pooled mean.

Ten rows are coded `ai_bundled`, because the AI arm also received another change: Ali (training on prompts and a follow-up session), Gu and Yang et al. (2026) (AI with problem-based teaching against lectures), and Veng and Rutherford (a chatbot with a workshop). When a contrast comes from a model fitted to more groups, `n_total` is the model's sample, and `n_treatment` and `n_control` are the two groups compared.

Fourteen studies have a source PDF under a Creative Commons license, and those files are in `public/pdfs/`. Three studies are linked and have no hosted copy: Akgun and Toker (arXiv's non-exclusive license), Yano et al. (an OSF preprint, where the file that was read could not be compared with the posted file) and Wang et al. (2026) (an unpublished manuscript on the ASSA 2027 program). The audit test pins each link and the hash of the file that was read. The two readers of Veng and Rutherford worked from the publisher's HTML page. Release `2026-12-23.4` added that study's PDF, after a script found every stored quotation and every number of the copied tables in the PDF's text. No estimate changed. Ali's venue line names the journal version. Its numbers come from the Research Square preprint, which is the hosted file. "Wang, Fan et al. (2025)" carries its second author because "Wang et al. (2025)" is the Tutor CoPilot study.

## Four more studies (release `2026-12-23.5`)

Release `2026-12-23.5` adds four studies and 15 estimate rows from the same search: Asher et al. (2026), Yan et al. (2025), Zhao et al. (2026) and Kumar et al. (2024). The process is the same as for the 17 studies above: one Claude agent extracted each study, a second Claude agent checked every value against the source, and no human research assistant has verified the records. All four are in [the verification queue](docs/ra-verification-queue.md). The studies are in the same source file, and their workbook rows have the indices 199 to 213.

Asher et al. ran an online experiment with 400 adults. It compares correct-answer feedback with three kinds of feedback that use a language model. The posttest has three scores: three questions that match the practice problems, one question on the objective of the screening pretest, and one challenge question. Neither the paper nor its preregistration names a primary score, so all three scores are main rows. Each score has three rows: Socratic tutoring against correct-answer feedback, personalized explanation against correct-answer feedback (both `ai_vs_bau`), and Socratic tutoring against personalized explanation (`ai_design`). The paper tests contrasts that pool arms and prints no test for these pairs. The nine effects are Cohen's d from the printed arm means, SDs and group sizes, with the large-sample SE, and `scripts/audit-smoke.mjs` recomputes them. The fourth arm showed a fixed explanation that a language model wrote in advance. It has no row, because the atlas has not decided how to code that kind of text.

The six rows of the other three studies have no standardized effect, because the papers print no SD of the test score. Yan et al. print medians and rank tests, Zhao et al. print a median difference with its interval, and Kumar et al. print arm means without SDs or group sizes. The row notes give the printed numbers. Zhao et al. also print an approximate Cohen's d of 0.97, which they converted from Cliff's delta. The atlas does not store it as the effect. Zhao's row is coded `ai_bundled`, because only the AI arm received a 40-minute orientation. The entry of Kumar et al. covers Study 2 of the paper. Its venue line names the conference version (Learning at Scale 2024). Its numbers come from the arXiv preprint, which is the hosted file.

All four studies have a source PDF under a Creative Commons Attribution license, and the files are in `public/pdfs/`. The PDFs of Asher et al. and Kumar et al. print no license. Their license comes from the arXiv record.

## Four studies and corrected values (release `2026-12-31.1`)

Release `2026-12-31.1` adds four studies and 38 estimate rows. The studies are Li et al. (2026), Zhang et al. (2026), LearnLM Team and Eedi (2026), and Northcutt et al. (2026), with 28 rows. The other ten rows belong to three studies that the atlas already had: Kumar et al. (2025), Nie et al. (2025) and Ba et al. (2024). One Claude agent extracted each new study from its source, and a second Claude agent checked every value against the source. Claude extracted the ten rows from the linked PDFs. No human research assistant has verified these records, and all of them are in [the verification queue](docs/ra-verification-queue.md). The workbook rows have the indices 214 to 251.

**The four studies.** The main row of Li et al. is the effect on students (0.32 within-class SD). The class-level version of the same comparison is a secondary row. The effect of Zhang et al. is the difference adjusted for class, divided by the pooled SD of the two groups (0.50). The paper also prints a d of 0.20 from the raw means. LearnLM Team and Eedi have 19 rows for five outcomes. The report prints an interval for the difference only for the two comparisons of the standardized test with standard remediation. The other 17 rows have no SE and stay out of the chart and the average. Northcutt et al. print no SD of the post-test, so the atlas divides their adjusted differences by the pooled SD of the pre-test. Li et al. and Zhang et al. have a Creative Commons Attribution license, and their PDFs are in `public/pdfs/`. The atlas links to the other two and hosts no copy.

**Right and wrong answers.** When an outcome is a share of right answers or a yes-or-no rating, the effect is the difference between the two shares, divided by the square root of p(1 − p), where p is the share in the comparison group. The SE and the interval are divided by the same SD, which is treated as fixed. The atlas already used this rule for Oreopoulos et al. (2026). It now also applies to Kumar et al. (2025), LearnLM Team (2025), the clinical ratings of Ba et al., and the platform outcomes of LearnLM Team and Eedi (2026).

**Six older studies have new or corrected values.** `scripts/audit-smoke.mjs` recomputes them from the numbers printed in the papers.

- Franco et al. (2026): the paper prints no SD of the exam score. The confidence bars of the group means in Figure 3 give an SD of 1.88 points for the first comparison and 1.89 for the second. The two effects are now +0.04 and −0.12 SD, and both enter the average.
- Kumar et al. (2025): the shares of right answers and their SEs come from the coordinates of the points and bars in Figure 3. Two new rows hold the arms in which people saw the answer before they tried the problem.
- LearnLM Team (2025): the three effects were in percentage points and now have SD units. The control group got the platform's own static hints, so two rows changed from `ai_vs_active` to `ai_vs_bau`. The row for a second attempt at the same question is now secondary.
- Kestin et al. (2025): the effect of 0.63 SD has an SE, computed from the RMSE that the article's supplement prints. The row for the quantile regression is now secondary.
- Nie et al. (2025): the new main row is the effect of access to GPT-4 on the exam score of all students (+0.03 SD). The effect on the students who used GPT-4 is now secondary.
- Ba et al. (2024): the study had only the theory exam. It now also has the seven clinical ratings. The rating of overall competence is a main row, and the other six are secondary.

**Countries.** The country of Kumar et al. (2025), Lira et al. (2026), and Shen and Tamkin (2026) is now "Not stated". The three papers recruited people online and name no country for them.

## AI in the test and use of the AI (release `2026-12-31.1`)

Each estimate has two codes in `code/sources/ai-use.json`. The builder copies them to the study records in `src/papers.json`, in the fields `ai_at_test` and `ai_use`, with a reason and pages for each group of estimates. `aiCodes` in `src/shared.mjs` returns the two codes of every estimate.

| Code for the test | Meaning | Estimates |
| --- | --- | --- |
| `stated` | The paper says that students did not have AI or other help, or that the test did not allow it | 171 |
| `setting` | The paper gives no rule on AI, and the setting makes the use of AI unlikely | 80 |
| `not_stated` | The paper does not say if students could use AI, and the setting does not settle it | 36 |
| `available` | Students could use AI while they did the graded work | 47 |

The default view and the average of the home page use the rows with the codes `stated` and `setting` (`isWithoutAI`). Before this release, a row counted as measured without AI unless it was marked as measured with AI, so a paper that said nothing counted as well. The 36 rows with the code `not_stated` come from 15 studies. They stay on the study pages with the mark "The paper does not say if students could use AI in the test", and the filter "Test taken" shows them under "AI not stated".

| Code for the use | Meaning | Estimates |
| --- | --- | --- |
| `guided` | The tool or the assignment steered the use toward learning, for example with hints in place of answers | 125 |
| `unguided` | Students decided what to ask and how to use the answers | 143 |
| `neither` | A teacher or tutor used the AI or checked its messages, the AI did the task by design, or the row pools both kinds of use | 66 |

With the data of this release, the home page average is +0.152 SD [0.091, 0.213] from 54 estimates in 27 studies. It was +0.156 [0.092, 0.220] from 56 estimates in 26 studies. If the tests with no word on AI also counted, it would be +0.167 [0.109, 0.224] from 32 studies. If only the tests with a stated rule counted, it would be +0.129 [0.062, 0.197] from 20 studies.

The field `outcome_with_ai` agrees with the code `available`, and the audit test checks this. Sixteen older rows are now marked as measured with AI in use: ten course grades of Hausman et al., two rows each of Kim et al. and of the field study of Lehmann et al., one of LearnLM Team (2025), and the homework row of Nie et al. None of them was in the default view.

The URL parameter of the filter "Use of the AI" is `use`, with the values `guided` and `unguided`. The filter "Test taken" keeps the parameter `outcome`, with the values `without_ai`, `not_stated` and `all`. The joined CSV has the columns `ai_at_test`, `ai_at_test_note`, `ai_use` and `ai_use_note`.

A chart row whose test has the code `not_stated` or `available` carries a tag (" · AI not stated" or " · with AI"). The tag takes its space from the label of its own row: `chartRowLabels` accepts one limit for each row, so a long tag does not shorten the labels of the other rows. `scripts/browser-smoke.mjs` has one more check, 50 in all, for the two filters.

Claude agents read each paper in the version that the atlas uses and coded each estimate, with a reason, a quotation and its page. A script found every quotation on the page that the coder named. The lead agent then read all the reasons and changed the codes of five studies: Huang et al., Campos et al., Oreopoulos and Low, LearnLM Team (2026), and one row of Franco et al. No human research assistant has verified the codes. Part E of [the verification queue](docs/ra-verification-queue.md) lists the cases that need a person.

## Preregistration filter (release `2026-12-23.6`)

The filter "Registered in advance" splits the records by whether their study was preregistered. `code/sources/preregistration.json` holds the coding, one entry for each study. The builder copies it to the study records in `src/papers.json`, in the fields `preregistered`, `preregistration_status`, `preregistration_records`, `preregistration_note` and `preregistration_not_covered`. The estimate rows do not change. A changed estimate row counts as revised in a release, and a revised row needs reviewed sample and source metadata, which most older rows lack. `isPreregisteredEstimate` in `src/shared.mjs` therefore derives an estimate's status from its study record.

A study has one of five statuses:

- `preregistered`: a public registration record of the study predates the collection of its data. A record made during data collection counts when it says that the authors had not accessed or examined the data (Kreijkes et al., and Wang et al. 2025).
- `registered_late`: the study has a record, and the dates in the paper or in the record show that data collection began before the registration.
- `reported_unverified`: the paper says that the study was preregistered, it names no record, and our search found none (Barcaui, Ates).
- `none_stated`: the paper says that the study was not preregistered.
- `not_reported`: the paper reports no registration. For each of the 28 experiments in this group we also searched the web and found no registration. We ran no search for the six observational studies.

The filter option "Preregistered" selects the first status, and "Not preregistered" selects the other four. On December 23, 2026 the five statuses have 20, 7, 2, 3 and 34 studies. With the four studies of December 31, 2026 they have 22, 7, 2, 4 and 35.

Two Claude agents read each paper independently, in the version that the atlas hosts or links. The two readings agree on what each of the 66 papers says. We then opened the registry records and compared their dates with the study dates. When a paper gives no dates, the record's own statement about existing data decides. The 27 registered studies have 30 records, and 29 of them carry a date. Each date was read in the registry, in the World Health Organization copy of a Chinese Clinical Trial Registry record, or, for Lira et al., in the authors' compiled file of their AsPredicted records. AsPredicted prints its dates in Pacific Time. The record without a date is that of Asirvatham et al.: the paper withholds the registration number, so the atlas prints neither the number nor the date. No human research assistant has verified the coding.

Chung et al. write that the government launched the program in January 2025. Their AsPredicted record is dated February 15, 2025, two days before the first module week in the paper's schedule, and it says that no data had been collected. The study counts as preregistered, and its note on the site gives both dates.

Seven registrations are late. Five are trial registrations of medical-education studies, submitted after the study ended (Huang et al.; Wang, Fan et al.; Luo et al.; Zhao et al.) or after its first test (Gan et al.). Luo et al. call their registration prospective. The ClinicalTrials.gov record was first submitted on January 3, 2024, and the trial ran from November 14 to December 7, 2023. Oreopoulos et al. (2026) print AEARCTR-0018678, the record of a later trial. The record that describes their experiment, AEARCTR-0018315, and its pre-analysis plan are dated April 9, 2026, after the two experiment weeks. The record of Barrera-Osorio and Muñoz-Morales is dated January 26, 2026, after the midline tests of November 2025 that the paper reports.

In a paper with several studies, `estimates_not_covered` lists the estimates from a study that the paper calls not preregistered. Lehmann et al. is the one case: the two rows of the field study (Study 1) are not covered, and the rows of the two laboratory experiments are.

Two of the four studies of December 31, 2026 are preregistered. Li et al. give the dates of their registration and of its amendments, and no number. We found the two records at OSF by the names of the authors, and the dates agree with the paper. LearnLM Team and Eedi print AEARCTR-0018079, dated April 9, 2026, four days before the trial began. In both papers, `estimates_not_covered` lists the rows of an analysis that the authors call exploratory or not preregistered. Zhang et al. say that no single outcome was preregistered. Northcutt et al. name no registration, and a web search found none. Claude read these four papers once.

The coding covers the timing of the registration only. We did not compare the registered outcomes and analyses with those in each paper.

An analysis plan can be newer than the registration, and the note of the study gives the dates where the registry shows it. Oreopoulos and Low registered in April 2024 and added the analysis plan document on May 14, 2026, after the last testing period in the paper (April 13 to May 8, 2026). Franco et al. added theirs on December 4, 2024, one day after the start date in the record, and the paper gives no session dates. The record of the LearnLM Team (2026) had a plan on September 18, 2025, and the authors uploaded a new one on January 27, 2026, after data collection ended. The analysis plans of Wiles et al. and Asirvatham et al. are not public, and the record of Cruces et al. has no plan document. All six studies count as preregistered, because each registration predates the data. Release `2026-12-23.7` added the notes on the three plan documents and on Yano et al.

The OSF record of Yano et al. describes one experiment with 40 participants and does not mention the reference lists of Experiment 2. The paper says that both of its experiments followed the registered protocol, so both rows count, and the note of the study says what the record describes.

The search for the 28 experiments that report no registration was a general web search and, depending on the study, a search of the AEA RCT Registry, ClinicalTrials.gov or OSF. It did not include the Chinese Clinical Trial Registry, which refused the script. Six of the 28 experiments ran in China.

The URL parameter is `registration`, with the values `preregistered` and `not_preregistered`. The joined CSV has `preregistered` for each estimate, and the study's `preregistration_status`, `preregistration_registry`, `preregistration_id`, `preregistration_date`, `preregistration_url` and `preregistration_note`. `scripts/smoke.mjs` checks the fields of every study record, and `scripts/audit-smoke.mjs` pins the counts and the cases above.

## Chart layout, labels, and display rules (release `2026-12-24.1`)

This release changes how the site shows the records. `src/estimates.json` is unchanged, and `src/papers.json` changes in one source link (see the end of this section).

The chart takes its width from its box: `ForestPlot` measures `.plot-scroll` with a `ResizeObserver`. At 900 px or more it has three columns: a label column of 380 px, the plot, and the value. Under 900 px each row puts its label above the interval, on one or two lines, so a tablet and a phone show the whole chart with no sideways scrolling. The box scrolls sideways only when it is narrower than 280 px.

The builder cuts an uncurated chart label at 40 characters of the outcome. `fullStudyLabel` in `src/shared.mjs` puts the full outcome back. `chartRowLabels` then makes the labels of a view distinct. Rows with one label get the first field that tells them apart (treatment, outcome, control, subgroup, timing), and two labels that read the same after the cut keep the head and their distinct tails. `fitRowLabels` in the main file measures each label in the page's font and lowers the character limit until no label is wider than its space. The plot measures again when the width of a hidden text changes: a web font has arrived, or the reader has set wider letters in the browser. `scripts/smoke.mjs` checks that every filter view has distinct labels at four limits.

The hover card shows the estimand and leaves the estimation method to the study page, because a method text runs to 464 characters. The card measures its own height. It opens below the row when the space there is tall enough, and above the row when only the space above is tall enough.

Three display rules read the study records and change none of them:

- `designLabel` gives the short design label above a study title and in the About list: "Field experiment", "Lab experiment", "Online experiment", "Observational study", and "Mixed designs" for Lehmann et al., whose `lab_vs_field` is `Mixed`.
- `knownCountry` returns no country for "Not stated" and "Not reported", so the site prints nothing in that place.
- The hero's count of study locations leaves those studies out and counts "England" under "UK". The count is 23.

A link with a `paper` value that the atlas does not hold opens the browse page with a notice at the top. A study page puts the name of its study in the browser tab. A study card with no standardized effect in the current view shows a dash without the unit, as the study page does. GitHub Pages serves `public/404.html` for an address that the site does not have. The file is a static page with no script, and its two links start at the site root.

`scripts/browser-smoke.mjs` has four new checks: the chart at 1440, 820 and 390 px, the phone table rows and tap targets, the notice for a removed study, and the page for a mistyped address.

The source link of Contractor and Reyes (2026) was `https://www.germanr.com/ai-learning`, which answered 404. It is now `https://germanr.com/papers/cr_ai_learning.pdf`, in the builder, in `code/sources/contractor-reyes-2026-09.json`, in `src/papers.json` and in ten entries of `src/evidence_metadata.json`. On December 24, 2026 a script requested each of the 69 web addresses in the study records and the metadata. It found no other dead link: 49 addresses answered, the 11 DOI links that turned the script away are registered at doi.org, and 8 addresses turn automated requests away (OSF, SSRN, JMIR and one NBER file), so the script could not confirm them. `scripts/audit-smoke.mjs` pins the new link.

## Chart first on phones (release `2026-12-26.1`)

The home page opens with the chart at every screen width. Before this release, a screen narrower than 640 px opened with the table. The first row of the chart is the pooled mean, each estimate has its confidence interval, and since release `2026-12-24.1` the chart needs no sideways scrolling on a phone.

With the data of this release, the default chart shows 56 of the 65 matching estimates, because nine lack a confidence interval. A note gives their number and says that they are in the table.

A link that names its view opens that view, as before, and every link that the site writes names its view. The option `defaultView` of `parseViewState` is gone, because nothing uses it now. No study record or estimate changed.

Three changes concern a reader who opens a study and goes back:

- A study page starts at its top at once. It used to glide there, and a reader who went back during the glide landed in another place on the browse page.
- The table keeps its place. It scrolls inside its own box, and the site used to restore only the position of the page. This applies to every screen.
- A touch screen shows no hover card on the chart (`CAN_HOVER`). After going back, the card covered the next rows, and a tap on it opened the study under it.

`scripts/browser-smoke.mjs` checks the first view, the study behind a chart row and the table on a 390 px screen, and the way back from a study on a phone and on a computer. It now also measures the chart at 320 px, the width of a phone set to larger text.

## Interface revision (release `2026-12-26.2`)

This release changes how the site shows the records. No study record and no estimate changed, and the average on the first screen is the same.

**Filters.** `CHOICES` in the main file holds each filter option with its label and with its words in the line "Current view". "AI compared with" has four options: "No AI (business as usual)" (`ai_vs_bau`), "Other help, no AI (active control)" (`ai_vs_active`), "Another AI design" (`ai_design`) and "No AI (AI came with other changes)" (`ai_bundled`). The URL parameters and their values are the same as before, so older links open the same selection. The number beside an option counts the studies with that option under the other filters (`selectEstimates` and `countStudies` in `src/shared.mjs`). On a screen of 620 px or less the filters open in a panel that covers the screen. Back closes it, and the page stays where it was. The button "Show n studies" closes it and brings the results to the top of the screen.

**Average.** The site shows an average only when at least three studies enter it (`MIN_POOLED_STUDIES` and `pooledAverage` in `src/shared.mjs`). `randomEffectsMean` still gives a result for one study, and the tests use it.

**First screen.** Release `2026-12-26.2` stated the average in words under the title, with a percentile and the number of studies with a clear gain, a clear loss and no clear effect. Release `2026-12-30.1` removed these sentences and the functions behind them (`studyDirections`, `percentileAfter`, `normalCdf` and `ordinal`). The first screen gives the average as a number with its confidence interval.

**Search and the list of studies.** The search reads all studies: title, authors, year, venue, country, population, main subject, AI tool and summary, without accents (`studySearchText`). A search starts with its second character, and a study matches when its record has every word (`matchesSearch`). A word of three or more letters can stand inside a longer word, so "GPT" finds "ChatGPT". A shorter word, or a number, must start a word. Studies that match the search and not the filters appear in their own group, and their cards show no effect. A button under the title "The studies" adds the studies that the filters hide, and writes `list=all` in the URL.

**Results measured with AI in use.** Every row with `outcome_with_ai` says so in the chart, the table, the hover card and the study page. On a study page these rows come after the rows measured without AI. `averageSentence` in `src/shared.mjs` writes which estimates of a study enter the average at the top of the home page, and why the others stay out. Since release `2026-12-31.1` a row of a test for which the paper does not say if students could use AI also has its own mark, and on a study page these rows stand between the two groups.

**Links.** The rows of the chart and the table, the cards and the search matches are links, so a reader can open a study in a new tab. The parameter `estimate` names the row that the reader opened, and the study page marks it. A link with a selection shows a bar at the top of the page, with the selection and its average. "Copy view link" writes a link that ends at `#results`, and older links that end at `#evidence` still work. A reload returns to the same place on the page. A click on a result of a study page leads to its full record, and Back returns to the result. When the width of the window changes, for example when a phone turns, the page stays at the same row, card or paragraph (`useHeldPlace`).

**Files and print.** The CSV files of the two download buttons start with a byte-order mark, so that Excel reads the accents. The archived `exports/learning-estimates.csv` has no mark. All have the new column `title`. `bibtexText` escapes the characters that have a meaning in LaTeX. A printed page leaves out the filters and the buttons.

`scripts/browser-smoke.mjs` has 19 more checks, 49 in all. They cover the search, the hidden studies, the bar for links, the sentence for screen readers, a phone that turns, the labels for AI in use, the study page and its axis, links in a new tab, the menu, reloads, the header and the scale that stay in view, the filter panel, BibTeX, print, high contrast, limits near zero, a 320 px screen, and the creativity page.

## Pooling, titles, and standard errors (November 2026)

The pooled mean counts each study once. `aggregateByStudy` in `src/shared.mjs` first combines a study's poolable estimates in the current view by inverse-variance weighting, and `randomEffectsMean` then runs DerSimonian-Laird across the study-level effects. This is the method of the paper's `4-figures.do`. The within-study step treats a study's estimates as independent. The paper adds the measured covariance between Bastani's two arms; the site does not store it. `k` in the result counts studies and `nEstimates` counts the estimates behind them.

Three rows that repeat data from another main row of the same study are secondary rows (`is_subgroup` with a `subgroup` label). They stay on the study record and leave the forest plot and the pooled mean: Fischer's pooled "any AI" row (est69), LearnLM's treatment-on-the-treated row (est77), and De Simone's total score (est5).

Barcaui (est0) and Vanzo (est43) now carry standard errors, back-calculated from the paper's 95% CI and from its d and one-sided P. Both enter the pooled mean. The derivations are in `src/evidence_metadata.json` and in [the verification queue](docs/ra-verification-queue.md).

Paper titles shown on the site are the titles printed on the linked PDFs. The workbook's `title` column holds working labels for some papers, and `PRINTED_TITLES` in `code/build_website_data.py` overrides them. Add a new paper's printed title there when its workbook label differs. `authors_full` holds author names only, because the site exports it as the BibTeX author list.

A venue line names the published version when one exists. Release `2026-12-23.1` updated three: Henkel (AIED 2024 proceedings), Hausman (The Review of Corporate Finance Studies, 2026), and Wiles (Nature Human Behaviour, 2026). No estimate changed. The linked PDFs for Hausman and Wiles are still the working papers that the numbers come from, and each study's coding notes say so. [The verification queue](docs/ra-verification-queue.md) lists what to compare with the published versions.

## Shareable views and outcome timing

Asirvatham et al. (2026) was added on October 24, 2026 with 14 estimates from seven task-performance and reasoning outcomes. All were measured with AI available and are excluded from the default view of unaided outcomes. The records retain standardized point estimates and the reported raw coefficients. Standard errors and confidence intervals are unavailable in the atlas because the paper's reported error groups subdivide the randomized classes. The estimates cannot enter pooled results. Codex checked the primary source; human RA verification remains pending.

Filters, search, chart/table choice, and both sort orders are stored in the URL. “Copy view link” opens the same selection on another device, including the chosen chart/table view. If clipboard access fails, a selectable link appears. Browser Back/Forward and returning from a study preserve the selection. Invalid URL values fall back to valid choices with a notice. Filter changes replace the current history entry rather than adding one entry per keystroke.

The filter "Time of the test" (any time, immediate, delayed) uses the existing `outcome_timing` field. It changes the chart, table, study cards, counts, and filtered export. It does not change the default headline pooled estimate. Timing, AI availability during assessment, and the use of the AI are separate filters. Differences between immediate and delayed subsets do not identify learning decay. No timing classifications were changed in this implementation; unresolved source questions are in `evidence_metadata.json` under `timing_audit`.

A shared view always uses the current dataset. It is not a frozen result. Exports record the release ID, release date, and filter selection. Full exports explicitly identify their full-dataset scope.

## Sample definitions and source metadata

`src/evidence_metadata.json` is a durable annotation file, not builder output. It separates study participants from each estimate's observations, specifies units, and records source-document versions, locations, review dates, and derivations. The resolvers in `src/evidence-metadata.mjs` leave missing definitions unreviewed. They never assume that `n_total` counts people.

The annotations distinguish LearnLM's 165 students from its session-level endpoints. Contractor and Reyes has 256 assigned students, 211 Session One attendees, and outcome-specific analyzed samples. The test estimates use 210 and 205 students. Source checks and calculation details are recorded for the corrected estimates; unreviewed legacy fields remain marked as such. The aggregate participant headline and mixed-unit sample-size sort have been removed. No claim about unique participants across studies is made.

### Unit review (release `2026-12-24.2`)

Before this release, 31 study counts and 96 estimate counts had no checked unit, and the site printed "(unit unreviewed)" after the number. On December 24, 2026, Claude read each count in the linked PDF and recorded what it refers to. The `sample` part of each annotation holds the unit, and its note gives the PDF page and any calculation. Two other Claude readers then checked every note against the cited pages, and the notes include their corrections. No human research assistant has checked this review. Part D of [the verification queue](docs/ra-verification-queue.md) lists the cases that need a person. The review covered the counts only. Four annotations also have a `provenance` part, because the record of the estimate changed: `nie_etal_2025__sg1`, `hausman_etal_2025__est11`, `hausman_etal_2025__est12` and `ba_etal_2024__est58`. For the other 92 estimates the source review of the effect is still pending.

Three units are new. `student_sessions` counts one student in one session (Bastani et al., and the six estimates of Wang et al. (2026), which had the unit `sessions`). `student_courses` counts one student in one course in one semester, and `course_semesters` counts one course in one semester (Hausman et al.). `UNIT_MEANINGS` in `src/evidence-metadata.mjs` holds a one-sentence definition of each compound unit, and the study page prints the definitions that its estimates need.

An annotation can hold other group counts than the data file. When a paper gives the group sizes in another unit than the total, or for other years, `treatment_n` and `control_n` are null and the note gives the group sizes (`bastani_etal_2025__est1` to `est4`, `kestin_etal_2025__est21` and `est22`, `hausman_etal_2025__est11` and `est12`). When the paper prints the group sizes and the data file has none, the annotation holds the printed sizes (for example `liu_etal_2026__sg2`).

Three counts changed. The study count of Kumar et al. (2025) went from 400, the size of one comparison, to the 1,202 participants of the experiment. The study count of Lira et al. went from 9,875 to 7,238, because Study 1 is a survey without an experiment. The count of `nie_etal_2025__sg1` went from 5,831 to the 2,668 students who took the exam. No effect, standard error or pooled mean changed. The texts on Ba et al. now say "pediatric rotation" in place of "pediatric cardiology rotation", because the paper describes common pediatric diseases. Two notes of Hausman et al. lost a wrong sentence about the origin of the group counts.

Some papers print a count that is too high for the test, or print different counts for the same test (Lira et al., Fan et al., Chung et al., Vanzo et al.). The atlas keeps the printed count, the note gives the other numbers, and Part D asks for a decision.

A count without a checked unit appears as a number alone on study cards, hover cards, the table and the About list. The study page adds "(unit not checked)". `formatSample` in `src/evidence-metadata.mjs` holds the rule.

## September 23 numerical corrections

The corrected collection excludes Kalam under the stated minimum of 50 participants: its whole trial randomized 33. The previous release retains its records. Franco's verified raw coefficients remain available, but its unverified SD conversion is no longer displayed or pooled. (Release `2026-12-31.1` added a conversion with an SD computed from Figure 3 of the paper.) Henkel retains the reported effect without the unsupported individual-level SE for a school-randomized trial. Two Lehmann subgroup intervals remain unavailable because the required covariance is not reported.

Other corrections cover Lira's SE, Lehmann's method labels, Liu's effect direction and reported interval, domain classifications, sample counts, and study summaries. Bassner's gain estimates now use observed within-person gain variances and full-precision arm statistics. Its SE treats the pooled pretest SD as fixed, an explicit approximation. Contractor and Reyes uses the September PDF and nine matching regression rows. The accuracy endpoint uses regression N=196; its notes disclose that the PDF appendix prints a shared N=198 line. (Release `2027-01-01.1` uses the October 2026 PDF and its nine regression rows. In this version the accuracy row has N=198 in both.)

`npm test` includes source-specific regression checks. The social card is generated from `scripts/social-card.html` and current counts. `npm run social:check` rejects a stale card or changed image. Regenerate it after count or template changes with `npm run social:generate`.

New or revised estimate rows require an explicit sample definition and reviewed provenance before release creation. The validator compares rows with the previous archived data. It requires a supporting document or URL, an estimate-specific locator, review date, and derivation details. Missing facts such as an undated source version need a field-specific explanation. Local-coding checks alone do not satisfy the review gate for new/revised estimates. Unchanged legacy rows can retain their documented missing fields while the audit continues. All supplied annotations are checked for valid counts, units, IDs, and statuses.

Approved wording-only changes to an existing estimate's `notes` can use an exact receipt in `code/audit/editorial-reviews.json`. Each receipt names the previous release and estimate ID, records the exact old and new notes, and explains the edit. Every other field must remain identical. A receipt cannot exempt a new estimate, an unapproved notes edit, or changes to numbers, samples, classifications, or source fields. Editorial review does not verify a source, fill missing facts, or promote an unreviewed record. The release archives the receipt ledger and reports editorial changes separately from source reviews. Older receipts cannot approve changes against a different previous release.

## Creating and checking releases

`public/releases/2026-09-23-baseline/` preserves the data and available calculation/interface source captured before this implementation. It is not a reconstructed July release. Each subsequent release stores all four raw JSON collections, raw CSVs, the joined learning CSV, metadata, captured source, and a SHA-256 manifest. Source PDFs, research workbooks, and analysis outputs are not bundled. This preserves website calculations from their JSON inputs, not the entire research extraction workflow.

Finish and test changes before creating a release. Use a new ID every time, even for a same-day correction. Replace the example ID and date below with the release you are actually creating:

```powershell
npm test
npm run test:browser
node scripts/release.mjs create --id 2026-09-23.2 --date 2026-09-23 --label "Source-audited corrections, Kalam exclusion, and September paper update" --major true
npm run release:verify
npm run release:check
npm run build
```

Pass `--major true` when a release adds or removes studies, changes estimate values, or changes the methods. Leave it off for wording, link, and source-document changes. The About page lists only major releases; every release, major or not, stays in `public/releases/index.json` with its archive. The flag lives in the index entry and in `src/release.json`, outside the hashed manifest, so the three releases that predate it (`2026-09-23-baseline`, `2026-09-23.2`, `2026-10-03.1`) were flagged by editing the index.

Creation refuses to overwrite an existing release. Ordinary builds never change the release date. `release:verify` checks archive integrity; `release:check` also checks current data, metadata, and captured source against the active snapshot. If a checked file changes after release creation, create another release after review. Do not edit an archive to make a check pass.

`src/release.json` points to the active release. `public/releases/index.json` lists the archive. Both feed the About page, dates, citations, and downloads. Archive bytes are exempt from Git line-ending conversion through `.gitattributes`. Current-source checks accept CRLF/LF differences but reject substantive changes. The historical files and manifests remain byte-checked.

To inspect an old calculation, use its archived data and helpers in a separate directory. Historical interactive browsing is not implemented. See the manifest's reproduction notes for dependencies and limits.

## Deployment

GitHub Pages via `.github/workflows/deploy.yml`. Push to `main` triggers a build.

## Repo layout

```
ai-skill-atlas/
├── ai-skill-atlas-explorer.jsx     # main React component
├── index.html
├── package.json
├── vite.config.js
├── src/
│   ├── main.jsx
│   ├── shared.mjs              # data helpers shared with tests
│   ├── papers.json             # generated learning metadata
│   ├── estimates.json          # generated learning estimates
│   ├── creativity_papers.json
│   └── creativity_estimates.json
├── public/
│   ├── 404.html                 # page for an address that the site does not have
│   ├── images/                  # social preview and legacy study images
│   └── pdfs/                    # one .pdf per paper
├── code/
│   ├── build_website_data.py   # learning pipeline
│   ├── build_creativity_data.py
│   ├── creativity_estimates_raw.py
│   └── heterogeneity/          # extraction drafts, not yet integrated
├── scripts/
│   ├── smoke.mjs
│   └── browser-smoke.mjs
├── docs/
└── .github/workflows/deploy.yml
```
