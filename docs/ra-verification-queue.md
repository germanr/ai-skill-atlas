# Human verification queue

Last updated: January 1, 2027. This file lists the atlas records that no human research assistant has checked against the source documents, and what the next RA should check. It is a working list, not a public page.

## December 14, 2026

- **Campos et al.** Check [NBER 36146](https://www.nber.org/papers/w36146), Appendix Tables A.8–A.10, panels A–C, column 1, post-periods 0–2. Check the district-clustered standard errors and the school counts for each panel. These are counts over all years. Only the 2024 cohort reaches the third spring. Confirm that the three combined estimates appear in the observational chart and that the school-level scale keeps them outside the pooled results.

Codex checked the cited working paper. The record awaits human review. The list of December 14 also had Ma et al., a related study that release `2026-12-24.1` removed from the site (its record is in `src/archive/2026.12.24-related-research/`), so it needs no check.

## What has been verified so far

Three human verification rounds covered the atlas as it stood in July 2026. The commit history records each round.

| Round | Date | Who | Coverage |
| --- | --- | --- | --- |
| 1 | July 8, 2026 | Nam Nguyen | The 24 papers then in the atlas (23 literature papers plus Contractor and Reyes); 60 or more data errors fixed |
| 2 | July 15, 2026 | Nam Nguyen | The 10 papers added by the July 2026 literature sweep (Ba, Bassner, Dai, Fischer, Gan, Hou, Huang, Kavadella, LearnLM 2026, Wu); two Gan corrections applied, Wu later removed |
| 3 | July 24, 2026 | Wills Erda | Full round over the 34 papers then in the atlas; corrections to Ba, Lira, LearnLM UK and Sierra Leone, Fan, Kalam, Bassner, Lehmann, Hou, Contractor and Reyes, Chung, Kazemitabaar |

Two later passes were done by models, not people: the July 24 Codex audit and the September 23 to 24 primary-source audit by Claude. They changed numbers in rows that the RAs had already verified (see Part B).

## Part A. Papers never verified by a human RA

### Asirvatham et al. (2026), added October 24 by Codex

The learning section includes 14 estimates: two AI-access contrasts for each of seven outcomes in Tables A.9-A.11. Check the coefficients and SDs against the August 2026 PDF, including the sums of the AI and interaction coefficients for the trained-student contrasts. Table A.7 reports full-sample SDs, not control-arm SDs. The Stata calculations are in `code/audit/asirvatham_learning.do`, and the source record is `code/sources/asirvatham-2026-08.json`.

Confirm the distinction between the 1,053-student regression sample and each contrast's two arm counts. All outcomes were measured with AI available. The paper reports no subsequent unaided assessment. Its reported standard-error groups subdivide the randomized classes, so all 14 website SEs and confidence intervals remain null and no row can enter a pooled estimate. Ask the authors for class-clustered precision and the coefficient covariance before changing that treatment. The three reasoning measures score textual features using LLMs, and the three expert-alignment measures use embedding similarity. They are not separate knowledge tests.

| Paper | Added | By | Status |
| --- | --- | --- | --- |
| Li et al. (2026), Instructor-designed AI improves learning in a randomized trial across 19 universities | December 31, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Zhang et al. (2026), Teacher-regulated generative AI in structured group tasks: independent performance and metacognitive judgements in higher education | December 31, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| LearnLM Team and Eedi (2026), Measuring the impact of AI tutoring, from near transfer to standardised tests: An expanded RCT in UK mathematics classrooms | December 31, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Northcutt et al. (2026), StudentBench: AI and human tutoring yield equivalent GRE learning gains | December 31, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Asher et al. (2026), Turning Errors into Successes: Designing LLM Tutoring Around Scaffolded Error Correction | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Yan et al. (2025), The effects of generative AI agents and scaffolding on enhancing students' comprehension of visual learning analytics | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Zhao et al. (2026), Scaffolded AI-Supported Problem-Based Learning for Medical Interns: Exploratory Retrospectively Registered Randomized Controlled Evaluation With a Voluntary Feasibility Follow-Up | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Kumar et al. (2024), Supporting Self-Reflection at Scale with Large Language Models: Insights from Randomized Field Experiments in Classrooms | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Stadler et al. (2024), Cognitive ease at a cost: LLMs reduce mental effort but compromise depth in student scientific inquiry | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Akgun and Toker (2025), Short-Term Gains, Long-Term Gaps: The Impact of GenAI and Search Technologies on Retention | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Kosar et al. (2024), Computer Science Education in ChatGPT Era: Experiences from an Experiment in a Programming Course for Novice Programmers | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Yano et al. (2025), Does the Use of Generative AI Undermine Learning: A Randomized Controlled Trial | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Aptyka et al. (2025), Bugbear or surefire success? Secondary school students’ conceptual learning about evolution with ChatGPT | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Fan and Chang (2026), Telling Students to Evaluate Does Not Make It Happen: Task Stage, Offloading Tendency, and Error Detection in AI-Assisted Student Writing | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Wu et al. (2026), From product scoring to online language processing: associations of AI-supported process feedback with pausing and revision trajectories in L2 writing | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Ali et al. (2025), Impact of Generative AI on the Academic Performance and Test Anxiety of Pharmacy Students in OSCE: A Randomized Controlled Trial | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Wang, Fan et al. (2025), Feasibility study of using GPT for history-taking training in medical education: a randomized clinical trial | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Luo et al. (2025), A large language model digital patient system enhances ophthalmology history taking skills | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Gu et al. (2026), DeepSeek-assisted problem-based learning for glaucoma education in an undergraduate ophthalmology clerkship: a randomized educational pilot study | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Wang et al. (2026), Performance Without Learning? AI Assistance Modes and the Production of Educational Performance: Evidence from a Randomized Field Experiment | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Li (2026), Scaffold or Crutch? Immediate Benefits and an Unresolved Delayed Cost of LLM-Assisted Practice in Vocational Education | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Hahn et al. (2026), AI-generated support, worked examples, and script-based learning in undergraduate physics: A comparative study | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Yang et al. (2026), Application of AI-assisted PBL-CBL combined teaching in the diagnosis and treatment of post-herpetic neuralgia: a randomised controlled trial | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Yang et al. (2025), Easy Come, Easy Go? Examining the Perceptions and Learning Effects of LLM-based Chatbot in the Context of Search-as-Learning | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Veng and Rutherford (2026), Reduction in cognitive load mediates effect of help from GenAI Chatbot: evidence from a randomized trial | December 23, 2026 | Claude | Not verified; one model extraction, checked by a second model reader against the source |
| Wen, Wen, Huang, Chong, and Yang (2026), GenAI-supported VR dental skill training | November 24, 2026 | Claude | Not verified; one model extraction, with the d and Welch t recomputed from the printed statistics |
| Heldreth et al. (2026), An experimental evaluation of an AI-powered interactive learning platform | October 5, 2026 | Claude | Not verified; two independent model extractions agreed on every number |
| Rismanchian, Uzun, Matayoshi, Cosyn, and Kurd-Misto (2026), Faster Completion, Less Learning, observational | October 5, 2026 | Claude | Not verified; two independent model extractions agreed on every number |
| Barrera-Osorio and Muñoz-Morales (2026), Complementing Teachers, preliminary midline results | October 5, 2026 | Claude | Not verified; two independent model extractions agreed on every number; replace with the endline results when they appear |
| Maier, Schwabe, Schneider, and Feuerriegel (2026), Designing Against Deskilling | October 3, 2026 | Claude | Not verified |
| Ates (2026), Human-centered GenAI feedback design | October 3, 2026 | Claude | Not verified; Claude checked the journal version of record on October 3 and it matches the preprint |
| Oreopoulos, Liut, Sungu, and Low (2026), Making AI Tutoring Productive (NUMI) | October 3, 2026 | Claude | Not verified |
| Oreopoulos and Low (2026), One Click Away (Khanmigo) | October 3, 2026 | Claude | Not verified |
| Cruces, Fernández Meijide, Galiani, Gálvez, and Lombardi (2026) | October 3, 2026 | Claude | Not verified |
| Franco, Irmert, and Isaksson (2026) | August 23, 2026 | Claude | Not verified; the September 23 audit removed its SD conversion, and release `2026-12-31.1` added one with an SD from Figure 3 (Part B) |
| Stromberg, Lei, and Wu (2026), observational | July 8, 2026 | Claude | Added after round 1; not named in the round 2 or round 3 commit messages, so verification is undocumented |

### What to check for each new paper

Every record for the October 2026 papers carries this sentence in its provenance notes, with its own extraction date (2026-10-03 or 2026-10-05): "Extracted and checked by Claude (model) against the linked PDF on 2026-10-03; not yet verified by a human research assistant." The checks below are the ones a person should do before that sentence is removed. The Wen et al. (2026) records carry the same sentence with the date 2026-11-24. The records of the 21 studies added on December 23, 2026 carry it with the date 2026-12-23 (17 studies with release `2026-12-23.3` and four with release `2026-12-23.5`). The records of the four studies and ten rows added on December 31, 2026 carry it with the date 2026-12-31. For the studies with no hosted copy, the sentence names "the source PDF" in place of "the linked PDF". For Veng and Rutherford (2026), it names "the publisher's HTML full text": the two readers worked from that page, and release `2026-12-23.4` added the PDF.

The four studies below entered with release `2026-12-31.1`. One Claude agent extracted each study, and a second Claude agent checked every value against the source. The source record is `code/sources/additions-2026-12-31.json`. Each list gives the checks that the two readers left for a person. Page numbers are PDF pages unless the item says otherwise.

**Li et al. (2026).** Estimates `li_etal_2026__est214` to `li_etal_2026__est215` (2 rows). Local PDF `Li et al (2026) - Instructor-Designed AI Improves Learning Across 19 Universities.pdf`. Source: arXiv preprint arXiv:2611.19099v1 [cs.AI], 14 Nov 2026 (stamp on p. 1).

1. On p. 4 and in Figure 3a (p. 25), check the student-level effect on learning: 0.32, SE 0.13, P = 0.019, 95 percent CI 0.06 to 0.59, N 9,202.
2. On p. 4 and in Figure 3b (p. 25), check the class-level effect on learning: 0.26, SE 0.12, P = 0.038, 95 percent CI 0.02 to 0.51, N 101.
3. On pp. 15 and 16, check the counts of the learning analysis: 44 experimental class-terms with 4,768 students, and 101 class-terms with 9,202 students (student level) or 10,471 students (class level) with historical terms.
4. In Figure ED1 (p. 32), check the 23 class-terms and 2,432 enrollments left out of the learning analysis, with their five reasons: 6 (972), 10 (869), 4 (383), 2 (186) and 1 (22).
5. On p. 15, check that all exams in the analysis were proctored and in person, and that the authors did not preregister the filter on AI-proof assessments.
6. On p. 16, check the definition of the AI indicator: a control class counts as an AI class in the next term in which it is taught.
7. Compare the 67 historical class-terms on p. 3 with the counts on pp. 15 and 16, which imply 57 for learning.
8. On p. 12, the paper names the Open Science Framework without a link, so find the public record and compare its dates and its amendments with pp. 12, 30 and 31.

**Zhang et al. (2026).** Estimate `zhang_etal_2026__est216`. Local PDF `Zhang, Yang et al (2026) - Teacher-Regulated GenAI in Structured Group Tasks.pdf`. Source: Frontiers in Psychology, volume 17, article 2007654, Original Research. Received 23 September 2026, revised 25 October 2026, accepted 27 October 2026, published 13 November 2026. DOI 10.3389/fpsyg.2026.2007654 (p. 1).

1. Table 1, p. 7 (rotated on the page): row Test total shows 8.84 (1.119) for AI (n = 62) and 8.64 (0.915) for Non-AI (n = 64).
2. Table 2, p. 8: row Test total shows B = 0.506, SE = 0.188, df = 22.786, t = 2.693, p = 0.013, 95% CI [0.117, 0.894] and descriptive d = 0.196.
3. The standardized effect: 0.506 / 1.0205 = 0.496 and SE 0.188 / 1.0205 = 0.184, while the paper prints only the descriptive d of 0.196 from the raw means (Table 2 and its note, p. 8).
4. Figure 1, p. 4 (read from the figure image): 153 enrolled, 139 consented, 13 excluded (3 withdrawals, 7 without the judgement form, 3 without the test), 126 analyzed, with 29 and 33 AI students and 49 and 15 comparison students in Classes 1 and 2.
5. The assignment on p. 4: 28 pre-existing groups, 14 per arm, 1:1 restricted randomization in SPSS, class not used as a stratum, and 27 groups (13 and 14) in the analysis.
6. The test conditions on pp. 5 and 6: students took the test alone on Rain Classroom and were instructed not to use AI support, and AI access was restricted to the discussion phase.
7. The supplementary material (link on p. 13): Appendix K for exclusions by arm, Appendix I for the intraclass correlation of the test, Appendix F for the share of maximum scores by arm, Appendices D and E for the items and points, Appendices G and H for the robustness models, and Appendices A and B for any instruction on how to use the AI tool.
8. Registration: the only mention is the sentence "No single outcome was formally preregistered or designated as the sole primary outcome" on pp. 6 and 7.

**LearnLM Team and Eedi (2026).** Estimates `learnlm_team_and_eedi_2026__est217` to `learnlm_team_and_eedi_2026__est235` (19 rows). No hosted copy. The atlas links to https://services.google.com/fh/files/misc/learnlm_oct26.pdf. Source: Technical report by the LearnLM Team, Google and Eedi, dated 2026-10-29 on the first page (p. 21 calls it "This tech report").

1. Check the three Star Maths effects against standard remediation in Section 3.3, pp. 8 and 9: -0.01 SD (-0.15 to 0.14) with question context, 0.02 SD (-0.12 to 0.16) with personalised context and -0.09 SD (-0.25 to 0.07) with expert tutoring.
2. Check the shares in Section 3.2, p. 7, in the order standard, question, personalised, expert: 43.4, 56.9, 56.5 and 57.7 percent on mistake correction, and 50.5, 58.4, 58.3 and 59.1 percent on near transfer.
3. Check the shares in Section 3.2, p. 8, in the same order: 59.6, 62.1, 63.5 and 61.8 percent on the quiz, and 47.6, 59.9, 59.0 and 58.9 percent on the returning question.
4. Check the assigned counts of 220, 368, 371 and 220 students in Methods, p. 16, against Figure 1, p. 3, and the total of 1,179.
5. Look for the released appendix (announced on p. 22) and add the number of students analyzed on each outcome, the intervals of the differences between arms and the number of help requests.
6. Read p. 4 (tests without help from a tutor or AI) with p. 16 (help button at any point except the second question of a unit), and decide if the near-transfer rows can keep the reading stated absent.
7. Decide if standard remediation is business as usual, because p. 14 calls it an active, evidence-based control condition and p. 16 says that its students could request a chat with a tutor.
8. Open the registry entry AEARCTR-0018079 (cited on pp. 5, 16 and 19) and record the registration date and the primary outcomes, because the report prints only April 2026 and names no primary outcome.

**Northcutt et al. (2026).** Estimates `northcutt_etal_2026__est236` to `northcutt_etal_2026__est241` (6 rows). No hosted copy. The atlas links to https://arxiv.org/abs/2609.28470. Source: arXiv preprint arXiv:2609.28470v2 [cs.AI], 30 Sep 2026 (stamp in the left margin of p. 1).

1. Table B.2, p. 28: AI minus control is 6.86 [4.02, 9.69] in Quantitative, 5.47 [2.46, 8.47] in Verbal and 6.15 [4.08, 8.21] in both sections, with 95 percent intervals and p < .001 for each.
2. Appendix B.2, p. 28: AI minus human is 0.88 [-1.80, 3.56] in Quantitative, -2.19 [-4.31, -0.07] in Verbal and -0.58 [-2.18, 1.03] in both sections. The text prints the 90 percent level next to the Quantitative and the combined interval. The Verbal interval has no level of its own.
3. Table A.1, p. 17: the sessions and the pre-test SDs by arm (21.16, 18.23, 21.22, 19.47, 15.43, 19.08) are the inputs of the four standardized effects.
4. Pages 4, 10 and 16: decide if the category University (mixed) is right for paid adults aged 18 to 67 whom the paper calls students without a statement on enrollment.
5. Pages 17 and 20: confirm that the notice on the test page prohibits other tools, chats and LLMs, and that the caption of Figure A.2 says that pre-tests and post-tests use the same page.
6. Table A.2, p. 18: the counts sum to 1,441 excluded records (981 Quantitative and 460 Verbal), and the table gives no split by arm.
7. Page 3 links to public data and code: look there for the post-test SD by arm, the number assigned to each arm, the exclusions by arm, the background of the students, and the dates of the human and control sessions.
8. Look for a registration outside the paper, because its 47 pages name no registry, no registration number and no analysis plan.
9. Table A.1, p. 17: the human arm starts about 5 points lower on the pre-test than the AI arm in both sections, and 57 of its 79 Verbal students took form P first. Look in the public data for the assignment rule and for session dates by arm.

The four studies below entered with release `2026-12-23.5`: Asher et al. (2026), Yan et al. (2025), Zhao et al. (2026) and Kumar et al. (2024). The process and the source record are the same as for the 17 studies that follow them. Three of the four have no standardized effect, because their papers do not print the SDs that a standardized effect needs. Each list gives the checks that the two readers left for a person. Page numbers are PDF pages unless the item says otherwise.

**Asher et al. (2026).** Estimates `asher_etal_2026__est199` to `asher_etal_2026__est207` (9 rows). Local PDF `Asher et al (2026) - LLM Tutoring Around Scaffolded Error Correction.pdf`. Source: arXiv preprint 2611.20061, version 1 (15 November 2026), with the Supplementary Material in the same file (PDF pp. 41-52). The PDF prints the date and no journal, preprint server, arXiv identifier or DOI. The identifier and the version come from the arXiv record, and the file has the same SHA-256 as the PDF of version 1 that arXiv served on 2026-12-23. Page rule for this file: printed page = PDF page minus 2 for PDF pp. 3-40. PDF pp. 1-2 and 41-52 carry no printed page number.

1. Table S2, PDF p. 43, row 4: correct-answer 0.41 (SD 0.37, n = 101), personalized 0.42 (SD 0.39, n = 100), Socratic 0.54 (SD 0.36, n = 99). Row 5 (pretest-aligned): 0.66 (0.45), 0.60 (0.48), 0.66 (0.45). Row 6 (challenge): 0.46 (0.41), 0.36 (0.41), 0.42 (0.40).
2. Table S3, PDF p. 44, and the contrast weights on PDF p. 18: confirm that the paper prints no test for any of the three pairs entered here.
3. Participants, PDF pp. 9-10: 470 screened out for a correct answer, 10 excluded for the keystroke check, 5 excluded for finishing in under 6 minutes, 400 in the final sample.
4. Data repository named on PDF p. 1 (https://github.com/the-oak-lab/scaffolded-error-correction): compute the arm means and SDs with more decimals, because rounding moves d by up to about 0.04.
5. Preregistration named on PDF p. 1 (https://osf.io/vfa6w): confirm that it names no primary posttest score (it says that near and far transfer are examined separately), and compare its exclusion rules with the two rules of PDF p. 10 (the keystroke-based check and the 6-minute limit). Claude read the registration on the OSF site on 2026-12-23 and found no primary score and no 6-minute rule in it.
6. Data repository: check whether the 15 excluded participants and those who left early are recorded by arm, because the paper gives only the final arm sizes (PDF p. 10).
7. Posttest conditions, PDF p. 16: confirm that the paper says nothing about supervision, calculators, AI or other help during the test.
8. Source of the PDF: arXiv 2611.20061, version 1 of 15 November 2026, with the license CC BY 4.0 on the arXiv record. The PDF prints none of these, so confirm them on the arXiv page.
9. Data repository named on PDF p. 1: check which responses the keystroke-based check for AI-assisted cheating covered (practice, chat or posttest), because PDF p. 10 does not say.

**Yan et al. (2025).** Estimates `yan_etal_2025__est208` to `yan_etal_2025__est210` (3 rows). Local PDF `Yan et al (2025) - GenAI Agents and Scaffolding for Visual Learning Analytics.pdf`. Source: Published journal article (Elsevier typeset version): Computers & Education 234 (2025) 105322. DOI https://doi.org/10.1016/j.compedu.2025.105322. Received 16 November 2024; received in revised form 8 April 2025; accepted 10 April 2025; available online 26 April 2025 (p. 1). No issue number is printed. PDF page numbers equal the printed page numbers.

1. Check the omnibus test on p. 16: H(2) = 10.62, n = 117, p = .005, eta squared = 0.08.
2. Check the two pairwise tests on p. 16: proactive vs storytelling U = 967.5, p = .007, r = 0.30, and proactive vs passive U = 1119.0, p = .003, r = 0.31.
3. Check the post-intervention medians and IQRs on p. 16: proactive 6.0 (1.0), passive 5.0 (2.0), storytelling 5.0 (2.0).
4. Confirm on pp. 15-17 that the paper prints no mean or SD for the post-intervention score and no pairwise test for passive agents against storytelling.
5. Check the sample on pp. 12-13: 141 responses, 24 excluded for incomplete writing tasks, 117 analyzed, with 36, 41 and 40 by arm and no exclusions by arm.
6. Check the test conditions on p. 11: the support was removed in the post-intervention phase, and the questions were answered in Qualtrics without any form of support.
7. Check the regression on p. 16 (β = 0.55, SE = 0.25, t = 2.52, p = 0.013, F(5, 93) = 7.11) and the outlier removal on p. 14.
8. Decide the learning domain: the test measures reading of data charts about a nursing simulation (Table 2, p. 21), and this record uses Mixed.
9. Check the participants on p. 13: 77 undergraduate, 21 graduate, 13 vocational and 6 doctoral students, and the regions 51, 28, 25, 5, 4 and 4.
10. Confirm on p. 11 and in Fig. 6 (p. 10) that random assignment came after the pre-intervention task and its questions.

**Zhao et al. (2026).** Estimate `zhao_etal_2026__est211`. Local PDF `Zhao, Wu et al (2026) - Scaffolded AI-Supported PBL for Medical Interns.pdf`. Source: JMIR Medical Education 2026, vol. 12, article e95039. Submitted 10.Mar.2026; final revised version received 03.Aug.2026; accepted 11.Aug.2026; published 03.Sep.2026 (p. 15). DOI 10.2196/95039 (pp. 2, 15). URL https://mededu.jmir.org/2026/1/e95039. No issue number is printed in the citation. PDF page numbers and printed page numbers are the same (1 to 15).

1. Results, p. 7, and abstract, p. 1: posttest median difference 8.25 (95% CI 6.60 to 11.60), P = .001, Cliff's delta 0.506 (95% CI 0.21 to 0.76).
2. Results, p. 7: gain difference 6.60 (95% CI 1.60 to 14.95), P = .01, pretest P = .56, and control median gain 6.70 (95% CI 0.10 to 10.05), P = .006.
3. All pages and Figure 4, p. 7: confirm that no mean, SD or posttest median of the test scores is printed by arm.
4. Arm sizes: 26 and 26 randomized, all 52 analyzed as assigned (p. 6 and Figure 3, p. 7).
5. Study Design, p. 5: the 40-minute orientation went only to the MAPLE-CR group, and the self-study session lasted 2 hours.
6. AI during the test: open Checklist 1 and Multimedia Appendix 3, which are linked on p. 13 and are not in the PDF, and look for the room, the supervision and the access to MAPLE-CR or other AI during the posttest.
7. Registration: ChiCTR2500115799 was registered on December 31, 2025 (p. 6), and the experiment took place on December 19, 2025 (p. 5).
8. Estimator: ask the authors for arm means and SDs and for the estimator behind 8.25, because the abstract names Hodges-Lehmann (p. 1) and the Results say only "between-group median difference" (p. 7).
9. Multimedia Appendix 4 ("Additional experimental and follow-up results", linked on p. 13) is not in the PDF: open it and look for means, SDs or medians of the test scores by arm.
10. Data Availability, p. 12: the authors offer the deidentified data on reasonable request, so ask the corresponding author for the pretest and posttest scores by arm.

**Kumar et al. (2024).** Estimates `kumar_etal_2024__est212` to `kumar_etal_2024__est213` (2 rows). Local PDF `Kumar et al (2024) - Self-Reflection at Scale with Large Language Models - arXiv Preprint.pdf`. Source: arXiv preprint, stamp on PDF p. 1: "arXiv:2406.07571v1 [cs.CY] 1 Jun 2024" (version 1). The running header on pp. 2-13 reads "Preprint, February 2024, Toronto". No journal, conference or DOI of the paper itself is printed. The PDF pages carry no printed page numbers, so every page reference in this record is a PDF page. The paper was later published in the Proceedings of the Eleventh ACM Conference on Learning @ Scale (DOI 10.1145/3657604.3662042, pp. 86-97, named in the arXiv record and in Crossref). That version was not read, and its numbers can differ.

1. Section 4.2.1, p. 9: check the means 68.30 (questionnaire), 66.91 (chatbot) and 62.25 (slides), and the test F(2, 105) = 0.94, p = 0.394, Eta2 = 0.02.
2. Section 4.2.1 and Figure 5, p. 9: confirm that the paper prints no standard deviations, no arm sizes and no pairwise tests, and that the caption does not define the error bars.
3. Section 4.1.2, p. 9: check 1068 enrolled students and 112 students who clicked the link.
4. Pages 2, 8 and 9: compare the two versions of when the random assignment happened.
5. Section 4.1, p. 8: confirm the words "offline proctored exam" and that the paper says nothing about AI access at the exam.
6. Appendix A.2, p. 13, and Section 4.1.1, p. 9: compare the date of use (April 2023) with the semester of the study (Fall 2023).
7. Ask the authors for the SD and the number of exam scores of each arm in Study 2, because the paper does not print them (p. 9).
8. Page 1: confirm the arXiv identifier and version. The PDF prints no license, and the arXiv record gives CC BY 4.0 (read by Claude on 2026-12-23), so confirm the license on the arXiv page.
9. Section 4, p. 8: confirm the sentence "Unlike the first study, no LLM tutor support was available to complete the tasks" and that the paper does not mention public AI tools during the assignment.

The 17 studies below entered with release `2026-12-23.3`. One Claude agent extracted each study, and a second Claude agent checked every value against the source. The source record is `code/sources/additions-2026-12.json`. Each list gives the checks that the two readers left for a person. Page numbers are PDF pages unless the item says otherwise.

**Stadler et al. (2024).** Estimate `stadler_etal_2024__est130`. Local PDF `Stadler et al (2024) - Cognitive Ease at a Cost.pdf`. Source: Computers in Human Behavior 160 (2024) 108386. Received 6 June 2024; Received in revised form 10 July 2024; Accepted 25 July 2024; Available online 30 July 2024. DOI https://doi.org/10.1016/j.chb.2024.108386 (PDF p. 1). No issue number is printed.

1. Table 2, row H2, p. 3: web search 1.87 (1.10), LLM 1.20 (0.77), F = 11.18, p = 0.001, eta squared = 0.11, and confirm that the web search column comes first.
2. Section 5.1.1, p. 3: web search n = 47 and LLM n = 44, and confirm the same totals in Table 3, p. 4.
3. Section 5.1, p. 3: 92 students participated and one was excluded because this person used both tools.
4. Section 5.2, p. 4: students wrote the recommendation without notes from webpages or ChatGPT conversations, and check that the paper does not say how this was enforced.
5. Section 5.3.2, p. 4: two raters coded independently with k = 0.92, and confirm that the paper does not say whether they knew the group.
6. Section 5.2, p. 4, and Section 7.1, p. 6: the knowledge test used as the covariate was given after the search task.
7. Table 1 and its note, p. 2: the quality score has an observed range of 0-4 and a maximum value of 7.
8. Table 2, p. 3, and Section 6.1.1, p. 5: decide whether the printed means are raw or covariate-adjusted. The text says that the differences are adjusted for prior knowledge and does not say whether the means are.
9. Open the OSF repository (https://osf.io/jpxyt, p. 4; the paper says on p. 6 that the data are on OSF) and use the data to check the raw group means, the knowledge-test means by group and the group of the excluded participant.

**Akgun and Toker (2025).** Estimates `akgun_and_toker_2025__est131` to `akgun_and_toker_2025__est148` (18 rows). No hosted copy. The atlas links to https://arxiv.org/abs/2507.07357. Source: arXiv preprint, arXiv:2507.07357v1 [cs.CY], 10 Jul 2025 (stamp on p. 1). The document names no journal or conference and prints no DOI.

1. Check the 12 quiz means and SDs in Table 4 (p. 8), which prints decimal commas.
2. Check the group sizes on p. 5: control 31, e-textbook 25, Google 29, ChatGPT 38.
3. Check the printed mean differences on p. 6: 22.39 and 16.60 for Task 1, 20.15 for Task 2.
4. Check the ANOVA results: Task 1 and Task 2 on p. 6, Task 3 on p. 7.
5. Check that pp. 5-6 say that students took the quizzes without external tools.
6. Check that p. 6, Figure 1 (p. 7) and p. 11 do not say whether tools were allowed at the retention test. The nine rows of this test have the code `not_stated` and stay out of the default view.
7. Check the 12 retention means and SDs in Table 5 (p. 10).
8. Confirm the country, the level of the students and the learning domain code, because the paper does not state the first two.
9. Compute the nine retention effects again from Table 5 (p. 10) and the group sizes on p. 5.

**Kosar et al. (2024).** Estimates `kosar_etal_2024__est149` to `kosar_etal_2024__est151` (3 rows). Local PDF `Kosar et al (2024) - Computer Science Education in ChatGPT Era.pdf`. Source: Journal article, Mathematics 2024, 12, 629 (MDPI). Received 19 January 2024, revised 16 February 2024, accepted 18 February 2024, published 21 February 2024. DOI https://doi.org/10.3390/math12050629 (p. 1).

1. Table 5, row First, p. 11: Group I mean 68.98, SD 24.94, n = 93; Group II mean 67.89, SD 23.66, n = 89; Z = −0.421, p = 0.674.
2. Table 5, row Second, p. 11: Group I mean 55.72, SD 21.45, n = 81; Group II mean 58.12, SD 21.17, n = 73; Z = −0.666, p = 0.505.
3. Table 5, row Overall, p. 11: Group I mean 65.96, SD 18.29, n = 81; Group II mean 66.58, SD 17.70, n = 73; Z = −0.181, p = 0.856, and the same p-value in the abstract, p. 1.
4. Random assignment, p. 5: 198 students, "99 participants each", and "The division was random and performed by technical staff".
5. Exclusions: 182 students remain (p. 5), 8 control students were removed because of ChatGPT use (pp. 10, 13, 17), and the control group therefore lost 2 students for other reasons, against 6 in the ChatGPT group.
6. AI at the test, p. 9: the midterm exams were on paper and "Neither group was using computers or IDEs"; p. 17 gives the wish to avoid "Copilot or similar AI tools" as one reason.
7. Exam timing in Table 1, p. 6: Midterm exam I in week 6 and Midterm exam II in week 15.
8. Figure 6, p. 14: confirm that the bar for code optimization shows 73, which is more than the 69 respondents of Group I.
9. Data repository, pp. 10 and 20: the paper says that the data are at https://github.com/tomazkosar/DifferentialStudyChatGPT. Check Table 5, the losses by arm and the correlation between the two midterms against the files.

**Yano et al. (2025).** Estimates `yano_etal_2025__est152` to `yano_etal_2025__est153` (2 rows). No hosted copy. The atlas links to https://doi.org/10.31219/osf.io/w3fr9_v1. Source: OSF preprint, DOI 10.31219/osf.io/w3fr9_v1, posted on 1 April 2025 (Crossref record, same title and eight authors). The file read prints no server, version, date or DOI. Its first page says "This manuscript awaits English editing." The PDF file was created on 2025-03-28 (file property). The identity of the file read with the file on OSF was not confirmed. PDF page numbers equal the printed page numbers on pp. 1-30; p. 15 (Table 3) prints no page number, and pp. 31-32 are the CONSORT checklist.

1. Table 1, p. 11 (image): Session 2 score is 6.50 (2.23), n = 24, in the Treatment column and 6.23 (2.44), n = 26, in the Control column, with difference -0.27, 95% CI -1.6, 1.1, p = 0.7.
2. Table 2, p. 12 (image): Session 2 score is 5.89 (1.34), n = 35, in the Treatment column and 7.45 (1.02), n = 30, in the Control column, with difference 1.6, 95% CI 0.98, 2.1, p < 0.001.
3. Figure 1, p. 10 (image): randomized 26 and 29 in Experiment 1 and 35 and 33 in Experiment 2, with withdrawals of 2, 3, 0 and 3.
4. Table 3, p. 15, against Table 1, p. 11: find out from the project data (https://osf.io/jsa5n/, cited on p. 2) which score has a comparison mean of 3.846 and which has 6.23, and decide which one the Experiment 1 row should use.
5. Table 4, p. 18: confirm that the intercept is 7.447 and the coefficient is -1.561, which supports the means in Table 2 over those in the abstract (p. 2).
6. Page 13 against Table 1 (p. 11) and Figure 2 (p. 14): confirm that the text switches the arms for the Session 1 means 5.8 and 7.7.
7. Pages 5 and 7: look for any statement on whether students of Experiment 1 could join Experiment 2; the extraction found none.
8. Pages 5 and 7: confirm the 14-day interval and the statements that no participant had LLM access in Session 2.
9. Before the other checks: download the PDF from the OSF page (https://doi.org/10.31219/osf.io/w3fr9_v1) and confirm that it is the file that was read (32 pages, 1,361,645 bytes, SHA-256 96c398be5ad0ac494984717b37d90b3162c37e1a7ad21147f82bb75c3cd40f02). If the OSF file differs, check every number against the OSF file.

**Aptyka et al. (2025).** Estimates `aptyka_etal_2025__est154` to `aptyka_etal_2025__est155` (2 rows). Local PDF `Aptyka et al (2025) - Conceptual Learning About Evolution with ChatGPT.pdf`. Source: International Journal of Science Education, 2026, Vol. 48, No. 15, 2376-2395; received 19 November 2024, accepted 19 June 2025, published online 27 Jul 2025; DOI 10.1080/09500693.2025.2524083 (PDF pp. 1-2). PDF p. 1 is a cover page, so PDF p. 2 is printed p. 2376.

1. Figure 2, PDF p. 10 (printed p. 2384): confirm key concepts t(239) = 0.12, p = .448, and that no Cohen's d is printed for key concepts.
2. Figure 3, PDF p. 11 (printed p. 2385): confirm key concepts t(160.61) = -1.84, p = .034, Cohen's d = -0.28.
3. Sign convention: confirm on PDF p. 10 that the text says the experimental group used more key concepts at the follow-up, so the printed negative values are control minus ChatGPT.
4. Sample, PDF pp. 8-9 (printed pp. 2382-2383): confirm 122 students in the control group and 119 in the experimental group.
5. Search the paper, PDF pp. 6-11, for a follow-up sample size by arm; the extraction found none and inferred 168 students from the 166 degrees of freedom in Figure 3.
6. Procedures, PDF pp. 6-7: confirm that the paper does not state the device or whether ChatGPT and the internet were unavailable during the post-test and the follow-up.
7. Supplemental material D (cited on PDF p. 9) holds the baseline tests and was not in the file; check whether the supplement prints group means, SDs or follow-up group sizes.

**Fan and Chang (2026).** Estimates `fan_and_chang_2026__est156` to `fan_and_chang_2026__est164` (9 rows). Local PDF `Fan and Chang (2026) - Task Stage Offloading and Error Detection in AI-Assisted Writing.pdf`. Source: Behavioral Sciences (MDPI) 2026, 16, 1671. Received 19 August 2026, revised 15 September 2026, accepted 16 September 2026, published 17 September 2026. DOI https://doi.org/10.3390/bs16091671. PDF page numbers equal printed page numbers.

1. Section 3.2, p. 11: check the transfer means and SDs at Site A: A 16.01 (4.18), B 14.59 (3.89), C 15.92 (3.56), D 14.60 (3.86).
2. Table 3, p. 12: check d, CI, t, Holm p and the planned or added status of A vs D, B vs D, C vs D and any AI vs D.
3. Table 1, p. 7, and Figure 2, p. 6: check the students randomized and analyzed by arm at Site A (186 per arm; 158, 162, 160, 159).
4. Figure 2, p. 6: read the Site B group sizes from the text inside the figure (36, 39 and 34 analyzed of 42 each), because no table prints them.
5. Section 3.6, p. 17: check the Site B means and SDs (A 16.60 (3.96), B 14.67 (3.13), D 14.59 (4.27)) and confirm that the paper prints no d for B vs D.
6. Procedure, p. 7, and Ethics, p. 10: confirm that all arms took the Week 6 post-test without AI and that the paper does not describe supervision.
7. Analysis, p. 9: confirm that the plan was fixed before data collection, has no third-party timestamp and is described as pre-specified rather than preregistered.
8. Supplementary Materials (p. 23): if the analysis plan is available, check the planned contrasts and whether Site B was in the plan.
9. Table 6, p. 16: check the catch rates (A 0.612, B 0.525, C 0.508, D 0.511) and d with its interval for A vs D, B vs D and C vs D.

**Wu et al. (2026).** Estimates `wu_etal_2026__est165` to `wu_etal_2026__est167` (3 rows). Local PDF `Wu, Kasim et al (2026) - AI-Supported Process Feedback in L2 Writing.pdf`. Source: Frontiers in Psychology 17:1951427, Original Research. Received 28 July 2026, revised 18 September 2026, accepted 30 September 2026, published 21 October 2026. DOI 10.3389/fpsyg.2026.1951427 (all p. 1).

1. Table 5, p. 15: check the adjusted means (67.88, 69.22, 71.17) with their CIs and the three differences (1.340, 3.291, 1.951) with their CIs and p-values.
2. Section 4.3, p. 14: check that d = 0.634 and 0.376 use the ANCOVA residual SD, and that d = 0.399 and 0.239 use the pooled raw SD.
3. Table 1, p. 5, and Figure 1, p. 6: check 99 students randomized per arm and 93, 92 and 94 students with a transfer essay.
4. Supplementary material (link on p. 18): look for raw transfer means and SDs by arm, which would allow a direct d for the product-versus-control row.
5. Supplementary material, section "Writing Task and Standardized Instructions" (cited on p. 6): look for the room, supervision and any control of outside AI use during the transfer essay.
6. Section 3.1, p. 5, and Section 3.2, p. 6: check the 14-day delay and the two sentences that say the transfer task had no AI.
7. Section 3.1, p. 5, and Section 3.2, p. 6: compare the 180-token output limit with the mean product message of 233.77 words.
8. Section 3.6, p. 10: decide which SE the database should use, the one from the adjusted CI or the large-sample formula, since both are in the calc field.
9. Table 1, p. 5: check baseline writing quality (63.46, 64.63, 64.35) and English proficiency (66.56, 68.60, 67.69) for control, product and process feedback.
10. Ethics statement, p. 18: confirm the sentence that says that ethical approval was not required.

**Ali et al. (2025).** Estimate `ali_etal_2025__est168`. Local PDF `Ali et al (2025) - AI and Pharmacy Students OSCE Performance - Research Square Preprint.pdf`. Source: Research Square preprint, version 1, posted October 30th, 2024, DOI https://doi.org/10.21203/rs.3.rs-5283600/v1. Only this preprint was read. Its first page says: "A version of this preprint was published at International Journal of Clinical Pharmacy on February 4th, 2025. See the published version at https://doi.org/10.1007/s11096-025-01876-5." The journal version was not read, and its numbers can differ.

1. Table 2, p. 13, and the abstract, p. 2: intervention 12.98 (SD 5.15), control 13.54 (SD 5.00), p = 0.550.
2. Results, p. 7: 88 of 92 students attended the OSCE, 44 in each group.
3. Open the journal version (DOI 10.1007/s11096-025-01876-5, named on p. 1) and compare the means, SDs, group sizes and p-value with the preprint.
4. Look in the journal version for the number randomized by arm and the group of the 4 absent students, which the preprint does not report (pp. 4 and 7).
5. Look in the journal version for who marked the stations, whether they were blinded, and the scores by station, which the preprint does not report (pp. 6 and 13).
6. Confirm on p. 6 that the preprint says nothing about AI tools or phones during the OSCE.
7. Confirm on pp. 5-6 that the AI group received training and follow-up on the AI tools in addition to the usual preparation, which supports the code ai_bundled.

**Wang, Fan et al. (2025).** Estimates `wang_fan_etal_2025__est169` to `wang_fan_etal_2025__est170` (2 rows). Local PDF `Wang, Fan et al (2025) - GPT for History-Taking Training in Medical Education.pdf`. Source: BMC Medical Education (2025) 25:1030, version of record. Received 26 January 2025, accepted 30 June 2025, published online 10 July 2025 (p. 11). DOI https://doi.org/10.1186/s12909-025-07614-9 (p. 1).

1. Table 2, p. 6, and the abstract, p. 1: post-training OSCE 86.79 ± 5.46 (GPT) and 73.64 ± 4.76 (control), t = 9.599, p < 0.001.
2. Results text, p. 6: the paper prints Cohen's d = 2.57 for the post-training difference.
3. Fig. 1, p. 3 (an image): 62 assessed, 6 excluded (4 refused, 2 time conflict), 56 randomized, 28 analyzed per arm.
4. Study procedure, p. 5: the OSCE took place one week after the training period, and the two raters were blinded to group.
5. Study procedure, p. 4: control students had instructors as patients, the same session schedule and structured feedback, which supports the active-control code.
6. Look up NCT06766383 (number on p. 1) in the registry and compare the registration date, the study dates and the primary outcome with the paper.
7. Compare the medians in Table 2, p. 6, with the box plots in Fig. 3, p. 8, and Fig. 4, p. 9.
8. Open Supplements 1 and 2 (cited on pp. 4 and 5) and check whether they print OSCE sub-scores or say who played the patient in the examination.
9. Table 2, p. 6: score improvement 29.39 ± 13.14 (GPT) and 18.96 ± 12.00 (control), t = 3.100, p = 0.003, and pre-test SDs 11.14 and 10.33, which are the inputs of the secondary row osce_gain.

**Luo et al. (2025).** Estimates `luo_etal_2025__est171` to `luo_etal_2025__est172` (2 rows). Local PDF `Luo et al (2025) - LLM Digital Patient System for Ophthalmology History Taking.pdf`. Source: npj Digital Medicine (2025) 8:502, journal version. Received 9 December 2024, accepted 24 June 2025, published online 04 August 2025 (p. 10). DOI https://doi.org/10.1038/s41746-025-01841-6.

1. Figure 4 caption, p. 5, and Results, p. 2: LLMDP 78.13 ± 8.35, control 67.08 ± 7.21, difference 11.05, 95% CI 6.61 to 15.48, p < 0.001.
2. Figure 4a, p. 5 (image): the line "Stratified randomization based on baseline ophthalmic exam scores" and the arm sizes, 25 and 25.
3. Methods, Validation experiment 1, p. 9: the text says "divided" and does not say randomized.
4. Methods, p. 9, and Randomization and blinding, p. 10: confirm that no sentence says whether the attending doctors of validation experiment 1 knew the group.
5. Outcome measures, p. 10, and Figure 6a, p. 6: the LLMDP system gave the examination and computed the score in the trial with 84 students, which is the reason why that row is secondary.
6. Methods, p. 9: both arms had three cases in one hour, the control group in groups of five with a physician instructor and the LLMDP group alone.
7. Supplementary information (link on p. 12): look for a baseline table, dates, or examiner blinding for validation experiment 1.
8. License, p. 12: CC BY-NC-ND 4.0, which does not permit sharing adapted material.
9. Results, p. 4, and Figure 6, p. 6: LLMDP 64.62 ± 9.52, control 54.12 ± 8.80, 42 per arm, difference 10.50, 95% CI 4.66 to 16.33, p < 0.001.

**Gu et al. (2026).** Estimates `gu_etal_2026__est173` to `gu_etal_2026__est174` (2 rows). Local PDF `Gu et al (2026) - DeepSeek-Assisted PBL for Glaucoma Education.pdf`. Source: Scientific Reports (2026) 16:24184; https://doi.org/10.1038/s41598-026-58447-5; received 27 March 2026, accepted 15 June 2026, published online 16 June 2026 (p. 7). PDF page numbers equal the printed page numbers (1 to 8).

1. Table 2, p. 5: check the overall clinical competence row: 5.22 ± 1.55 versus 4.38 ± 1.66, N = 37 and 37, p = 0.028, d = 0.52.
2. Results, p. 5: check the theory examination: 81.71 ± 4.41 versus 76.91 ± 8.31, p = 0.003, d = 0.72, and confirm that no table prints these scores.
3. Study participants and sampling, p. 2: check that 74 students were recruited and assigned by computer, 37 per group, and that the paper reports no exclusions after assignment.
4. Study participants and sampling, p. 2: check the blinding statement for the theory assessors, the Mini-CEX assessors, and the data analysts.
5. Theoretical examinations, p. 4: confirm that the paper does not mention supervision, duration, place, or AI access for the theory examination.
6. DeepSeek-assistant group, pp. 3-4, and Traditional group, p. 4: confirm that small groups, the problem-based format, and AI training were only in the AI arm, which supports the bundled code.
7. Additional information, p. 8: open the online supplement and look for the examination conditions and the Mini-CEX form, because the supplement was not among the files read.
8. Study participants and sampling, p. 2, and Questionnaire for the PBL-DeepSeek group, p. 5: confirm that completing the questionnaire was an eligibility criterion and that only the DeepSeek group received it.

**Wang et al. (2026).** Estimates `wang_etal_2026__est175` to `wang_etal_2026__est180` (6 rows). No hosted copy. The atlas links to https://www.aeaweb.org/conference/2027/program/paper/Ed7A77Qz. Source: Unpublished manuscript linked from the ASSA 2027 program page. The document prints no date, version number, journal or DOI. The PDF file was created on 2026-11-17 (file property). PDF page = printed page + 2.

1. Table 5, column 2, PDF p. 30: quiz coefficients −0.032 (0.112), 0.108 (0.115), −0.056 (0.115), with 1,817 observations and 411 students.
2. Table 6, column 1, PDF p. 30: exam coefficients +0.7, +0.6 and −1.1, each with SE 1.1, with 1,737 observations and 405 students.
3. Table 3, Panel A, PDF p. 29: raw quiz means 6.44, 6.39, 6.54 and 6.37, and confirm that the table prints no SD.
4. Figure 2, PDF p. 35: check the bar counts for scores 0 to 10. No AI: 0, 3, 11, 21, 50, 63, 84, 77, 69, 41, 37. AI solves: 3, 5, 13, 25, 51, 57, 80, 66, 71, 49, 38. AI clarifies: 1, 7, 13, 18, 38, 65, 74, 73, 69, 57, 38. Tutor: 0, 3, 17, 34, 41, 65, 67, 79, 52, 54, 38.
5. Ask the authors for the SD of the quiz score and of the topic exam score by condition, because no table prints them (Tables 3, 5 and 6, PDF pp. 29-31).
6. Sections 2.4 and 4.3, PDF pp. 7-8 and 12: confirm the statements that the quiz and the exams were taken without AI.
7. Section 3.1, PDF p. 9: confirm that the study was not preregistered and that the exam analysis was added afterward.
8. Find where the manuscript is posted and its posting date, because the document prints neither (PDF pp. 1-2).
9. Appendix Table B6, Panel A, PDF p. 39: joint p = 0.98 for earlier AI assignments in the quiz column.
10. Section 4.3, PDF p. 12: a later exam tested the topic again in 780 of the 1,737 cases, and the authors tagged the exam questions and scored the students on them.

**Li (2026).** Estimates `li_2026__est181` to `li_2026__est183` (3 rows). Local PDF `Li (2026) - Scaffold or Crutch LLM-Assisted Practice in Vocational Education.pdf`. Source: Computers 2026, 15, 827 (MDPI), https://doi.org/10.3390/computers15110827. Received: 15 October 2026. Revised: 6 November 2026. Accepted: 8 November 2026. Published: 13 November 2026 (p. 1). The printed page number equals the PDF page number.

1. Table 3, p. 16: marginal training effect -4.12 [-7.04, -1.20], d = -0.31 [-0.53, -0.09], p = 0.006, cluster-robust SE 1.52 and p = 0.030, wild bootstrap p = 0.114, randomization p = 0.208 and 0.333, multilevel -4.03 (SE 2.39, p = 0.136).
2. Table 2, p. 15: training effect with test = none is 6.79 [2.82, 10.76], d = 0.49 [0.20, 0.78], p = 0.001, and the multilevel coefficient at no test access is 6.86 (SE 3.58, p = 0.095).
3. Table 2, p. 15: confirm that the cluster-robust, wild bootstrap and randomization panels cover only the marginal effects and the interaction, and give no result for the test = none contrast.
4. Figure 1C, p. 8: cell sizes at the retest (63, 59, 60, 54) and the class labels in each cell (A2 and B3, A1 and B4, A4 and B1, A3 and B2), which were read from the image.
5. Section 4.6, p. 21: the pooled raw SDs are 13.87 (immediate) and 13.34 (delayed), and the delayed arm sizes are 122 and 114.
6. Supplementary Data S1, listed on p. 26 and not in the project file: use the anonymized dataset to obtain the raw mean and SD of each cell at each test, and class-level inference for the test = none contrast.
7. Sections 3.1 and 5.4, pp. 8-9 and 24: confirm the school level of the institution and choose the population category and the learning domain.
8. Table 4, p. 18: far transfer is -3.99 points, d = -0.27 [-0.49, -0.05], p = 0.016, Holm p = 0.049, cluster-robust p = 0.040, randomization p = 0.104, n = 236, with no multilevel result.
9. Section 4.6, p. 21: the tipping point is +5.0 points, the extreme bounds are -12.67 and +6.19 points, and the class-level minimum detectable effect of the delayed training contrast is 4.95 points.

**Hahn et al. (2026).** Estimates `hahn_etal_2026__est184` to `hahn_etal_2026__est187` (4 rows). Local PDF `Hahn et al (2026) - AI Support Worked Examples and Scripts in Physics.pdf`. Source: arXiv preprint, arXiv:2611.28951v1 [physics.ed-ph], 21 Nov 2026 (stamp on p. 1). No journal, DOI, or received/accepted date is printed.

1. Sect. 4.1.1, p. 16: posttest means and SDs are 0.74 ± 0.19 (chatbot, IG1), 0.72 ± 0.19 (static, IG2) and 0.67 ± 0.18 (script, CG), and the posttest ANOVA gives p = .34.
2. Sect. 4.1.1, p. 17: follow-up means and SDs are 0.72 ± 0.16 (IG1), 0.81 ± 0.13 (IG2) and 0.65 ± 0.13 (CG), with F(2, 54) = 5.76 and p = .005.
3. Sect. 3.2, p. 13, and Table 1 with note a, p. 14: group sizes are 29, 28 and 29 at pretest and posttest, and 21, 20 and 16 at follow-up.
4. Confirm that the values after the ± sign are standard deviations, because the paper does not define the sign (the figure captions on pp. 16 and 18 say that the error bars are 1 SEM).
5. Sect. 3.1.1, pp. 6-7, and Limitations, p. 27: nine self-selected recitation groups were randomized, three per condition, and the analyses do not account for the groups.
6. Sect. 3.1.1, p. 7, and p. 8: the paper gives no statement about AI or devices during the posttest or the follow-up test.
7. Sect. 3.1.2, p. 8, and Appendix A.2, pp. 34-35: the model is Qwen3-30B-A3B-Instruct-2507 on ChatAI, and the prompt forbids the solution of the target problem.
8. Check on arXiv whether a later version or a journal version of 2611.28951 changes the numbers, and confirm the license there.
9. The data are not public, and deidentified data may be available from the corresponding author on request (p. 29): ask for the recitation group of each student, to compute SEs that account for the groups.

**Yang et al. (2026).** Estimates `yang_etal_2026__est188` to `yang_etal_2026__est190` (3 rows). Local PDF `Yang, Wang et al (2026) - AI-Assisted PBL-CBL for Post-Herpetic Neuralgia.pdf`. Source: BMC Medical Education (2026) 26:1149, https://doi.org/10.1186/s12909-026-09489-w. Received 22 January 2026, accepted 18 May 2026, published online 22 May 2026 (p. 7). Journal article, open access.

1. Table 2, p. 4: theory test 87.35 ± 5.66 (AI group) and 84.67 ± 4.05 (control), n = 60 each, t = 2.98, P < 0.01.
2. Table 2, p. 4: clinical skills examination 90.12 ± 3.47 (AI group) and 88.23 ± 3.94 (control), n = 60 each, t = 2.79, P < 0.01.
3. Results text, p. 4: 95% CI 0.87-4.49 and d = 0.54 for the theory test, and 95% CI 0.55-3.23 and d = 0.51 for the clinical skills examination.
4. Table 3, p. 5, row Total Score: 32.16 ± 1.87 (AI group) and 30.87 ± 1.15 (control), t = 4.55, P < 0.0001, and the control domain means add up to 30.78.
5. Page 4: the paper names the Mini-CEX as the primary outcome and the theory test, clinical skills examination and satisfaction as secondary outcomes.
6. Page 2: the only statement about blinding is "allocation concealment and assessor blinding implemented to control bias"; confirm that pages 3-4 do not say which scorers were blinded.
7. Pages 3-4: the theory test is "a closed book test", the Mini-CEX took place "under supervised clinical conditions", and no sentence mentions AI during any test.
8. Page 2: the paper describes the participants as interns and does not state their degree level; confirm the coding as Undergraduate.
9. Table 1, p. 4: average grade in basic medical courses 88.24 ± 3.82 (AI group) and 89.10 ± 3.34 (control), t = 1.31, P > 0.05.
10. Satisfaction analysis, p. 5: 120 questionnaires distributed and 120 valid responses collected.

**Yang et al. (2025).** Estimates `yang_etal_2025__est191` to `yang_etal_2025__est194` (4 rows). Local PDF `Yang et al (2025) - Easy Come Easy Go LLM Chatbot in Search-as-Learning.pdf`. Source: arXiv preprint, arXiv:2410.01396v2 [cs.HC], 18 Dec 2025 (stamp on p. 1). No journal, conference or DOI is printed.

1. Table 5, last row, p. 14, and the text on p. 15: Book 4.83 (SD 1.67), Search Engine 5.55 (SD 1.27), Chatbot 5.80 (SD 1.55), F(2,272)=9.59, p < .001, with post-hoc pairs Chatbot > Book *** and Search Engine > Book **.
2. Table 6, p. 15, retention columns: Book 1.62(0.88), 1.57(0.98), 1.67(0.74); Search engine 1.89(0.85), 1.66(0.93), 1.69(0.76); Chatbot 1.85(0.78), 1.66(0.89), 1.76(0.78).
3. Section 5.4, p. 16: adjusted two-week means Book 5.16, Search Engine 5.15, Chatbot 5.05, and covariate F(1, 272) = 96.78, p < .001.
4. Confirm that no page prints an unadjusted two-week total, an SD of that total, or the number of participants at the two-week test (pp. 9-11, 15-16).
5. Confirm that the paper does not say where the tests were taken, whether they were supervised, or whether ChatGPT was unavailable (pp. 8-11), and decide whether the Lab code is right for a study run through a browser extension.
6. Figure 1, p. 4: read the color of each cell in the sequence table and confirm that the six groups use three tool orders (book-search-chatbot, search-chatbot-book, chatbot-book-search).
7. Ask the authors for the two-week total means and SDs by condition and the correlations between conditions, because the delayed effects and all SEs are approximate without them (pp. 14-16).
8. Section 3.2.3, p. 8: the mean screening score is 0.55 (SD 0.68), with Kruskal-Wallis H = 0.675 and p = 0.70 across the condition orders.

**Veng and Rutherford (2026).** Estimates `veng_and_rutherford_2026__est195` to `veng_and_rutherford_2026__est198` (4 rows). Local PDF `Veng and Rutherford (2026) - Cognitive Load and Help from a GenAI Chatbot.pdf`. The two readers worked from the publisher's HTML page, and the PDF was added afterwards. Source: Journal of Computers in Education, volume 14, article number 1 (2027). Received 24 July 2026, revised 15 October 2026, accepted 04 November 2026, published 12 December 2026, version of record 12 December 2026. DOI https://doi.org/10.1007/s40692-026-00415-z (section 'About this article').

1. Table 7: final comprehension is 95.43 (SD 51.23, n = 31) for Treatment, 69.50 (SD 13.84, n = 33) for AC and 72.03 (SD 13.80, n = 28) for BAU. Confirm that the Treatment SD of 51.23 is what the page prints.
2. Tables 8 and 10: Treatment vs. BAU is b = 26.73, SE 9.24, p = 0.004, with CI [9.63, 46.06] in Table 8 and [4.61, 48.86] in Table 10. Treatment vs. AC is b = 28.10, SE 8.97, p = 0.002, CI [6.60, 49.59].
3. Results, 'RQ1a', text after Table 10: g = 0.688 (Treatment vs. BAU), g = 0.750 (Treatment vs. AC) and g = -0.098 (AC vs. BAU).
4. Arm sizes 31, 33 and 28 in Table 2, Table 7 and Figure 3, and the count of 93 enrolled, 1 dropped, 92 analyzed in Methods, 'Participants'.
5. AI during the test: confirm that no sentence in Methods or in the limitations says whether phones, computers or AI tools were allowed or banned in the in-person sessions.
6. Online Supplement (DOCX, not opened): read Tables S5 to S8 and Figure S1 for the estimates without the outlier and with English proficiency as a covariate.
7. Workshop: confirm in Methods, 'Procedure and data collection', and in the third limitation that only the chatbot group attended the 60-minute workshop.
8. Registration: search the published PDF and the supplement for a registration or pre-registration number.
9. Tables 7 and 13: the vocabulary means are 71.69 (SD 35.68, n = 31), 93.15 (SD 36.29, n = 33) and 93.09 (SD 31.85, n = 28), and the adjusted coefficients are -9.77 (SE 5.92, p = 0.102) for Treatment and 5.05 (SE 5.76, p = 0.383) for Active control.
10. Tables 7 and 13: recompute the SE of the adjusted vocabulary difference between the chatbot group and the questionnaire group (5.63 points, 0.1544 in SD units), which the atlas calculated from printed summary statistics, or ask the authors for the covariance of the two coefficients.

**Wen et al. (2026).** Source: journal version of record, Journal of Medical Internet Research 28:e90938 (DOI 10.2196/90938), PubMed Central copy PMC13673176 version 1, local PDF `Wen et al (2026) - GenAI VR Dental Skill Training.pdf`. Estimate `wen_etal_2026__est129`.

1. Results, p. 7, and the abstract, p. 1: control mean 67.39 (SD 16, n = 61), GenAI-assisted mean 77.25 (SD 11.86, n = 62), difference 9.86 (95% CI 4.81 to 14.91), Welch t(110.56) = 3.88, d = 0.70, P < .001.
2. The derivations: pooled SD 14.066, d = 0.701, SE 0.186 from the large-sample formula, CI 0.337 to 1.065.
3. The sample: 129 recruited (p. 3), 6 excluded at eye-tracking calibration, 123 randomized within three pretest strata and analyzed (p. 6). The CONSORT diagram (Figure 3, p. 7) is an image and was not transcribed; check it, and Table S1 of Multimedia Appendix 3, against these counts.
4. The comparison type. The atlas codes the row as AI versus active control, so it stays out of the default pool: the control group received answers from on-site professional instructors and the GenAI group received ChatGPT-4.0 feedback instead (p. 3). Huang et al. (2025), from the same group, is AI versus business-as-usual because there ChatGPT was added to the same videos. Confirm or change this.
5. AI during the test. The paper says "No AI usage was permitted outside the designated learning tasks" (p. 3) but does not say that ChatGPT was unavailable during the operation test. The atlas codes the outcome as taken without AI, a design inference.
6. Human involvement in the AI arm. Research assistants audited the ChatGPT outputs during training for safety and errors (abstract and p. 4), and ChatGPT usage was not recorded (Limitations, p. 16). Decide whether the coding notes say enough about this.
7. Whether the operation test was taken on the VR simulator or on a physical model. The paper describes a 30-minute practical operation test scored by two blinded experts (p. 3) but does not name the medium.

**Maier et al. (2026).** Source: arXiv 2609.20143 v1, local PDF `Maier et al (2026) - Designing Against Deskilling.pdf`.

1. Table 2 (p. 14): arm N, mean, and SD of unaided performance for all five arms. The atlas uses 146/0.65/0.32, 137/0.62/0.34, 144/0.67/0.30, 138/0.58/0.32, 139/0.64/0.34.
2. Appendix H, Table 8 (p. 39): the H1 difference of -2.57 percentage points with CI [-10.28, 5.14], the H2b difference +5.28 [-0.14, 10.70], and the H3b difference -3.53 [-8.95, 1.89].
3. The derivations: pooled SD of the AI-only and control arms (0.330), pooled SD of the four AI arms (0.325), Cohen's d for the three design arms versus control from the rounded Table 2 statistics.
4. Whether the anonymized repository (footnote 4) now gives exact per-arm statistics or a public dataset. If so, replace the rounded-input d values with exact ones.
5. Whether a later arXiv version or a published version exists.

**Ates (2026).** Source: journal version of record, local PDF `Ates (2026) - IJETHE - Human-Centered GenAI Feedback Design.pdf` (DOI 10.1186/s41239-026-00614-9). The Research Square v1 preprint stays in `public/pdfs` because release 2026-10-03.1 cites it; the journal renumbered its tables (preprint Tables 3, 4, 5 are journal Tables 2, 3, 4).

1. Done on October 3, 2026 (Claude, from the journal HTML and PDF): journal Tables 2 to 4 match the preprint values used here for every contrast (b, SE, Cohen's d, CI). The supplementary DOCX (Tables S1 to S7, robustness models) has not been opened; check it if the ICC or the baseline-adjusted sensitivity model matters.
2. Confirm the arm sizes in Table 2 (293, 295, 294, 294) and the 1,248 enrolled / 1,176 analyzed counts.
3. Check the conversion rule: the atlas uses the paper's d as the effect and multiplies the raw SE and CI by d/b. Confirm this matches the standardizer the paper used.
4. Confirm the Week 10 transfer task was AI-free and supervised (Section 4.7.3) and that the Week 9 conceptual post-test was taken without AI.
5. Record the country of the four universities if the journal version states it.
6. Confirm the classification of the hybrid arm versus peer feedback as an AI-versus-active-control contrast, given that the hybrid arm also adds self-evaluation and a revision memo.

**Oreopoulos, Liut, Sungu, and Low (2026), NUMI.** Source: EdWorkingPaper 26-1552 (August 2026), DOI 10.26300/01qv-6c22, local PDF `Oreopoulos et al (2026) - Making AI Tutoring Productive.pdf`.

1. Table 9 (p. 40): CAL-only mean 0.370 and AI mean 0.402 on the practiced Exercise 1 item, difference 0.032 (SE 0.017), p = 0.065; practiced Exercise 2 difference 0.013 (0.017); unpracticed Exercise 1 difference 0.002 (0.017), CAL-only mean 0.339; N = 3,209.
2. Table 5 (p. 37): AI coefficient -0.041 (0.028) and Mastery x AI interaction 0.085 (0.039) on the practiced two-item total; N = 6,327.
3. The standardization of binary items by the CAL-only Bernoulli SD, sqrt(p(1-p)). Decide whether this convention is acceptable or whether the authors should be asked for the SD of the two-item totals so the non-mastery row can be standardized too.
4. Whether the AI tutor was disabled during the week-2 delayed assessment. The paper says students used paper and pencil and teachers gave no content help; it does not state that the platform's tutor was off.
5. Arm counts within the mastery delayed-test sample (not reported; Table A5 gives shares only). Ask the authors if needed.
6. Whether an NBER working paper number exists for this paper and should be cited.

**Oreopoulos and Low (2026), Khanmigo.** Source: EdWorkingPaper 26-1551 (August 2026), DOI 10.26300/kner-hv33, local PDF `Oreopoulos and Low (2026) - One Click Away Khanmigo.pdf`.

1. Table 5 (p. 24), Panel C, Baseline column: 0.050 (SE 0.023), N 6,902, 53 clusters; Panel D 0.040 (0.019).
2. Table 7 (p. 27), Panel A: 0.016 (0.043), 0.116 (0.053), 0.066 (0.043), with N 1,214, 1,545, 2,759.
3. Table 2 (p. 15), pooled column, last row: 3,389 control and 3,513 treated student-terms.
4. The derived student count: 2,708 ever scheduled minus 236 never observed, from the Figure 1 note. Decide whether 2,472 should stay as the study-level count or be replaced.
5. The bundled classification: the paper itself says the contrast does not isolate the AI tutor. Confirm that "AI came with other changes" (`ai_bundled`) is the right category and that no row of this paper enters the default pool.
6. Whether AI was restricted during MAP testing (the paper does not say) and whether the TCAP outcome has been released in a later version.

**Cruces et al. (2026).** Source: arXiv 2608.04198 (May 2026 version), NBER Working Paper 34851, local PDF `Cruces et al (2026) - Does Generative AI Narrow Education-Based Productivity Gaps.pdf`.

1. Table 1 (p. 44), Follow-up column: 0.171 (0.087) for lower-education and 0.071 (0.080) for higher-education adults; control means 0.000 and 0.300.
2. Table A.3: arm counts 276/244 (lower education) and 336/318 (higher education); Table A.1: 1,795 randomized (922/873) and 1,174 completers (612/562).
3. The decision to enter the two education strata as separate full-sample rows rather than deriving a pooled effect. Check whether the NBER version reports a pooled follow-up effect; if it does, consider replacing the two rows with one.
4. Whether the follow-up module counts as learning under the atlas rule. The authors call it carry-over and the module was taken immediately after the task.
5. Whether a newer NBER or journal version changes the follow-up estimates.

**Heldreth et al. (2026).** Source: journal version of record, Frontiers in Artificial Intelligence 9:1783117 (DOI 10.3389/frai.2026.1783117), local PDF `Heldreth et al (2026) - AI-Powered Interactive Learning Platform.pdf`.

1. Section 5.2 and Tables 3 and 4 (p. 9). Immediate test: Learn Your Way mean 9.2 (SD 2.2, n = 30), Textbook mean 8.2 (SD 2, n = 30), Z = 1.89, p = 0.029. Follow-up test: 4.7 (SD 1.2, n = 29) and 4 (SD 1.4, n = 29), Z = 1.89, p = 0.03.
2. The derivations: pooled SDs of 2.10 and 1.30, Cohen's d of 0.476 and 0.537, and SEs of 0.262 and 0.267 from the large-sample formula. The means and SDs are rounded to one decimal, so d could lie between about 0.42 and 0.54 (immediate) and between 0.44 and 0.64 (follow-up). Check whether the supplementary material or the authors can give exact values.
3. The comparison type. The atlas codes both rows as AI versus business-as-usual, so both enter the default pool. The textbook arm had no quizzes or feedback, and the authors say the gains may come from the content transformations together with those features (Section 7.1). The AI platform itself generates the quizzes, which is why the rows are not coded as bundled. Both model extractions chose the bundled code, and one of them called AI versus business-as-usual a defensible alternative. Confirm or change this.
4. Whether the platform was closed during the immediate test, and whether students could use outside help on the remote follow-up. The paper states neither.
5. The effect size r in Table 4 is labeled a rank-biserial correlation, but the printed values equal Z divided by the square root of N. The atlas does not use r.
6. Time on task differed by arm (30:49 versus 22:05 minutes on average, Table 1). The paper reports no time-adjusted treatment effect.
7. Google LLC built the platform, funded the study, and took part in its design, analysis, and writing. Decide whether the atlas should show company involvement in a visible field.

**Rismanchian et al. (2026).** Source: arXiv 2605.21629 v3 (July 13, 2026), local PDF `Rismanchian et al (2026) - Faster Completion Less Learning.pdf`.

1. Section 2.4 (p. 7) and SI Tables 4, 8, 9, and 11 (pp. 18 to 23): ramp coefficient -0.0260 (SE 0.0125, p = 0.037; two-way SE 0.0121), cumulative odds ratio 0.75 over eleven quarters (bootstrap CI 0.56 to 0.98), randomization inference p = 0.056 unstratified and 0.027 stratified, N = 6,698 responses on 66 items.
2. Section 2.5 (p. 8) and Section 3.1.1 (p. 9): non-proctored coefficient +0.0561 (p = 0.021), an 85 percent increase in the odds, N = 3,223. The paper prints no SE or CI for it.
3. The decision to keep the odds ratios raw. The paper prints no baseline proportions (Figure 4 shows them only as a chart), so the atlas makes no SD conversion. Ask the authors for the proportions by item type and period if a standardized effect is wanted.
4. The design. No student's AI use is observed, and AI access is not assigned: the contrast is item type by time, as in Hausman et al. (2026). Confirm that this meets the atlas rule for quasi-experiments with an outcome assessed without AI.
5. The count of people. The paper reports item-level responses only. Each 30-question session carries one randomly assigned extra item, which suggests about one response per session, but the paper does not say so.
6. Three details in the paper do not match the retention sample as described. SI Table 10 applies a floor of 100 attempts per item-quarter cell to a sample that averages about 4.6 responses per cell. SI Table 6 lists placebo breaks in 2018 and 2019 for data that start in 2020 Q3. The text reports 2.61 percent per quarter and 25.0 percent, which correspond to a coefficient of -0.0261. Ask the authors or check a later version.
7. The timing code. The rows are coded as delayed because the outcome comes from a retake of the placement test after a preparation period. The paper does not report the interval.
8. Four of the five authors work for McGraw Hill, which owns ALEKS. Check for a published version.

**Barrera-Osorio and Muñoz-Morales (2026).** Source: working paper marked "Preliminary Results", June 19, 2026 (from the author's site), local PDF `Barrera-Osorio and Munoz-Morales (2026) - Complementing Teachers.pdf`; pre-analysis plan AEARCTR-0017147. PDF page numbers are one higher than the printed ones.

1. Table 5 (PDF p. 26), Panel B: column (2) 0.207 (SE 0.098), 2,264 observations, wild cluster bootstrap p = 0.056; column (5) 0.133 (SE 0.119), 1,604 observations, p = 0.311; columns (1) and (4) 0.198 (0.115) and 0.063 (0.142). Table 3 (PDF p. 25): 29, 28, and 20 schools.
2. The choice of main row. The authors prefer the comparison across blocks in the sample that drops blocks with a reassigned control school, and they do not choose between the columns with and without controls. The atlas uses column (2) because Table 6 repeats that specification. The pre-analysis plan names the within-block comparison in the sample with intact randomization as the main specification, and it plans tests at baseline and endline only.
3. Whether a preliminary midline estimate from a non-random subsample of 29 of the 158 schools should be in the atlas before the endline. The rows are coded as bundled, so they stay out of the default pool. With the option "No AI (AI came with other changes)" of the filter "AI compared with", the main row enters the average. Replace the rows when the endline paper appears (expected after November 2026).
4. The bundled classification. Teachers received the platform together with a bootcamp, three workshops, four school visits, and three webinars. Teachers use the tool; students do not. Confirm that "AI came with other changes" (`ai_bundled`) is the right category.
5. How schools that declined the treatment enter the midline sample. The paper does not say, and the balance tables count them with the control schools (55 versus 103 schools in Appendix Table A.2).
6. Counts that disagree inside the paper. The text and Table 2 give different numbers of declining and reassigned schools. The regression samples (2,264 and 1,604) are smaller than the numbers of students tested in the same schools (2,324 and 1,644).
7. The standardization of the test score. Only the pre-analysis plan defines it: the share of correct answers on 18 multiple-choice questions, standardized by the mean and SD of the test-takers in each round.
8. Prior achievement. In the 28 schools, treated schools had higher 2019 exit-exam averages than control schools (0.082 versus -0.073, p = 0.072; Appendix Table A.4). Student baseline test scores were balanced.

### Suggested paper checked and not added

Cheng, Yin, Lin, Shi, Zheng, Zhu, Liu, Chen, and Dong (2024), "Chatbot dialogic reading boosts comprehension for Chinese kindergarteners with higher language skills", Journal of Experimental Child Psychology 240, 105842 (DOI 10.1016/j.jecp.2023.105842). The study randomly assigned 148 kindergarteners in Beijing in a 2 x 2 design (dialogic or non-dialogic reading, with a chatbot or a human partner). Claude read the full text on October 5, 2026. The chatbot is scripted, so the study does not meet the first criterion (generative AI). The chatbot follows a fixed 14-prompt dialogue script, and the human and chatbot narrators "used identical dialogic or non-dialogic scripts" (p. 4). It was "programmed based on speech synthesis, speech recognition, and semantic similarity measurement algorithms" (p. 4). It transcribes the child's answer, classifies it into one of four intent categories (correct, incorrect, unable to answer, irrelevant), and plays the prepared response for that category (p. 5). No language model writes the responses.

## Part B. RA-verified papers whose numbers changed after the RA rounds

The September 23 to 24, 2026 audit (Claude) changed the stored values of these rows after the human rounds. The archived release `2026-09-23-baseline` holds the pre-audit values; `2026-09-24.4` holds the post-audit values. An RA should confirm each change against the source.

| Paper | Rows changed | What changed |
| --- | --- | --- |
| Bassner et al. (2026) | est59, est60; Ns on est61, est62, est63, est84 | Gain effects and SEs recomputed in Stata from the public arm statistics (`code/audit/bassner_gain_precision.do`); contrast Ns now exclude the other AI arm |
| Contractor and Reyes (2026) | all nine rows | Re-pinned to the September 2026 PDF and the matching regression output; own paper. Release `2027-01-01.1` moved the rows to the October 2026 version (see the changes of January 1) |
| Franco et al. (2026) | est85, est86 | SD-unit effect, SE, and CI removed because the SD = 1.9 standardizer was not verified; raw coefficients kept in notes. Release `2026-12-31.1` stores SD-unit values again (see the changes of December 31) |
| Henkel et al. (2024) | est15 | Individual-level SE removed for a school-randomized trial |
| Lehmann et al. (2024) | sg2, sg4 | SE and CI removed because the required coefficient covariance is not reported |
| Lira et al. (2025) | est38 | SE corrected to 0.049 (Table S20); three-arm N removed |
| Liu et al. (2026) | sg1, sg4, sg5 | Sign orientation and CI endpoints corrected |
| Kalam et al. (2025) | both rows removed | Excluded under the 50-participant minimum (33 randomized) |

### Changes of November 11, 2026 (Claude)

Release `2026-11-11.1` changed these rows after the human rounds. Release `2026-10-24.1` holds the earlier values. An RA should confirm each change against the source.

| Paper | Rows changed | What changed |
| --- | --- | --- |
| Barcaui (2025) | est0 | SE 0.224 added, back-calculated from the reported 95% CI; the row now enters the pooled mean |
| Vanzo et al. (2025) | est43 | SE 0.247 added, back-calculated from d and the one-sided P; the row now enters the pooled mean |
| Fischer et al. (2025) | est69 | Reclassified as a secondary row (it pools the two arm rows); numbers unchanged |
| LearnLM Team (2026) | est77 | Reclassified as a secondary row (treatment-on-the-treated version of the ITT row); numbers unchanged |
| De Simone et al. (2025) | est5 | Reclassified as a secondary row (the total score contains the English score); numbers unchanged |

**Barcaui (2025).** Source: local PDF `Barcaui (2025) - ChatGPT as Cognitive Crutch.pdf` (DOI 10.1016/j.ssaho.2025.102287).

1. Table 2 (p. 6): N 42 (traditional) and 43 (AI-assisted), means 6.85 and 5.75, SDs 1.7 and 1.5, t = -3.19, df = 83, p = 0.002, Cohen's d = 0.68, 95% CI [0.24, 1.12].
2. The derivation: SE = (1.12 - 0.24) / (2 x 1.96) = 0.224. The large-sample formula gives 0.223. The atlas keeps the paper's CI and reverses the sign of d.

**Vanzo et al. (2025).** Source: ACL 2025 version, local PDF `Vanzo et al (2025) - ACL - GPT-4 as Homework Tutor.pdf`.

1. Section 4.4 (pp. 31125-31126): pooled d = 0.251 with a one-sided P = 0.156; third year d = 0.603, P = 0.044; fifth year d = -0.004, P = 0.505. Section 3.1 (p. 31122): 37 treatment and 39 control students assigned.
2. The derivation: SE = d / t = 0.251 / 1.018 = 0.247, with t the statistic that gives a one-sided P of 0.156 at 74 degrees of freedom.
3. The number of analyzed students. The paper drops students who did not complete the surveys and does not report the count. The reported P implies about 66. Ask the authors for the analyzed counts and the SD of the learning gains; replace the derived SE if they answer.

**Rows that repeat a main row's data.** Confirm the three reclassifications: Fischer Table 1, column (1) pools the arms of column (2); LearnLM Table C.7 instruments the same assignment as the ITT estimate of Table C.4; De Simone's total score covers the English, AI knowledge, and digital skills sections (Section 2.3).

**Titles and author lists.** The same release replaced 17 working labels with the titles printed on the linked PDFs (Ba, Barcaui, Bassner, Bastani, Dai, De Simone, Fischer, Gan, Henkel, Hou, Huang, Kavadella, Kazemitabaar, Kestin, LearnLM 2025, LearnLM 2026, Wang) and completed five author lists (Fischer, Kim, Kumar, Liu, Shen and Tamkin). The list is `PRINTED_TITLES` in `code/build_website_data.py`. Check each against the first page of its PDF. Henkel's PDF prints "AI- Math Tutor" with a stray space; the atlas uses the title of the published version, "AI-Math Tutor".

### Changes of December 31, 2026 (Claude)

Release `2026-12-31.1` changed these rows. Release `2026-12-30.1` holds the earlier values. `scripts/audit-smoke.mjs` recomputes the new values from the printed numbers. An RA should confirm each printed number against the source.

| Paper | Rows changed | What changed |
| --- | --- | --- |
| Franco et al. (2026) | est85, est86 | SD-unit effects +0.0415 (SE 0.1022) and -0.1237 (SE 0.0999), with an SD computed from the confidence bars of Figure 3; both rows enter the average |
| Kumar et al. (2025) | est27, est28; new est242, est243 | Effects and SEs from the shares of right answers in Figure 3; the country is now "Not stated" |
| LearnLM Team (2025) | est29, est30, est31 | Percentage points converted to SD units; est29 and est30 are now `ai_vs_bau`; est30 is a secondary row and is marked as measured with AI |
| Kestin et al. (2025) | est21, est22 | SE 0.0973 and an interval added to est21; est22 is a secondary row |
| Nie et al. (2025) | est42; new est244 | est244, the effect of access on all students, is the main row; est42, the effect on the students who used GPT-4, is a secondary row |
| Ba et al. (2024) | new est245 to est251 | The seven clinical ratings of Table 1: est245 (overall competence) is a main row, and the other six are secondary rows |
| Hausman et al. (2026) | est10 to est13, sg1 to sg6 | Marked as measured with AI in use, because home assignments and projects count in these grades; numbers unchanged |
| Kim et al. (2025), Lehmann et al. (2024), Nie et al. (2025) | est23, est24; est32, est35; sg2 | Marked as measured with AI in use; numbers unchanged |
| Lira et al. (2026), Shen and Tamkin (2026) | study records | The country is now "Not stated" |

**Franco et al. (2026).** Local PDF `Franco et al (2026) - Does AI Help or Hurt Learning.pdf`.

1. Table 2, column 1, p. 28: +0.078 points (SE 0.192) for the AI-assisted group and -0.234 points (SE 0.189) for the AI-guided group. Table A1, p. 41: 201, 181 and 190 analyzed students.
2. Figure 3, p. 33: the confidence bars of the three means. The coordinates in the PDF give SDs of 1.88 and 1.89 points for the two pairs. Ask the authors for the SD of the exam score, and replace the computed SD when they answer.

**Kumar et al. (2025).** Local PDF `Kumar et al (2025) - AIED - Math Education with Large Language Models.pdf`.

1. Figure 3, p. 4: shares of right answers in the test phase and their SEs. For the arms that tried the problem first: 52.8 percent (SE 2.9) with no explanation, 69.0 (2.7) with the customized explanation and 65.8 (2.6) with the stock explanation.
2. Section 4.1, p. 5: the contrasts z = -4.20 and z = -3.46, and z = -1.67 with a one-sided p of 0.05 for est242.
3. Confirm that the error bars show one SE and that each participant answered two test questions. The SEs of the figure treat the answers as independent.

**LearnLM Team (2025).** Local PDF `AI Team (2025) - AI Tutoring UK Classrooms.pdf`.

1. Table F.6, p. 27: +10.1 percentage points [+4.6, +15.4] against static hints and +5.5 [-1.4, +12.4] against human tutors. Table F.5, p. 26: 56.2 percent with static hints and 60.7 with human tutors.
2. Pages 24 and 25: +27.7 percentage points for the second attempt. The text prints the interval [+24.6, +30.4], and Table F.3 prints [+24.7, +30.5]. The atlas uses the interval in the text.
3. Page 15: decide if static hints are business as usual. The platform showed them before the trial, so the atlas codes `ai_vs_bau`.

**Kestin et al. (2025).** Local PDF `Kestin et al (2025) - AI Tutoring Outperforms Active Learning.pdf`.

1. Page 3: the effect size of 0.63 from the linear regression and the range of 0.73 to 1.3 from the quantile regression. Page 2: 142 and 174 test scores.
2. Supplementary information of the article (the atlas hosts no copy), Table S1: coefficient 0.63 and RMSE 0.86.
3. The SE is 0.86 x sqrt(1/142 + 1/174) = 0.097. It does not account for the two scores of the same student or for the groups in class. Ask the authors for the SE of the regression.

**Nie et al. (2025).** Local PDF `Nie et al (2025) - ACM LaS - GPT Surprise Coding Class.pdf`, which is the preprint of the article.

1. Table 2, p. 9: +0.67 points, 90 percent interval [-0.37, 1.72], for access with imputed scores, and +6.86 points [0.30, 14.13] for the students who used GPT-4.
2. Page 9: the SD of 20.0 points among the control students who took the exam, and the counts of 1,579 and 1,089 exam takers. The paper prints an effect size of 0.09 for the first estimate, which implies an SD of about 7 points. Decide which SD the atlas uses.
3. Page 31: the paper calls the use of GPT-4 on the exam cheating. This sentence is the reason for the code `stated`.

**Ba et al. (2024).** Local PDF `Ba et al (2024) - ChatGPT-Assisted vs Traditional Pediatric Teaching.pdf`.

1. Table 1, p. 5: the counts of interns in each rating category, for each of the seven ratings and both groups. For overall competence, 28 of 39 interns in the ChatGPT group and 15 of 38 in the traditional group exceeded expectations (p = 0.006).
2. Page 2: the authors assigned groups of three to four students. The SEs treat the interns as independent.
3. Page 4: one assessor rated all interns and did not know their group.

### Changes of January 1, 2027 (Claude)

Release `2027-01-01.1` moved two studies to the newest version of their paper. Release `2026-12-31.2` holds the earlier values. Release `2027-01-01.2` changed the coding of one estimate of Lehmann et al. (2024). `scripts/audit-smoke.mjs` recomputes the new values from the printed numbers. An RA should confirm each printed number against the source.

| Paper | Rows changed | What changed |
| --- | --- | --- |
| Contractor and Reyes (2026) | all nine rows; study record | Numbers of the October 2026 version (`code/sources/contractor-reyes-2026-10.json`). Tests: +0.285 (SE 0.123) and +0.213 (SE 0.116). Essays: +0.335 (SE 0.148) and +0.243 (SE 0.139) |
| Wang et al. (2025) | est47; study record | Numbers of arXiv version 3: effect 0.0823 (was 0.08), SE 0.0309 (was 0.021), and group sizes in sessions. The study record has 1,013 students in grades 3 to 6 and 783 tutors (was 1,787 students in grades 3 to 8 and 874 tutors) |
| Lehmann et al. (2024) | est34; coding notes of the study | Coded as not randomized (`observational`, was `lab_rct`). The effect of -0.306 SD and its SE of 0.114 are unchanged |

**Contractor and Reyes (2026).** Local PDF `Contractor & Reyes (2026-10) - AI Learning RCT.pdf`.

1. Table 4, p. 39, columns (2) and (5), test score in SD: +0.285 (SE 0.123) for 210 students and +0.213 (SE 0.116) for 205 students.
2. Table 5, Panel C, p. 40, columns (2) and (5), overall quality in points: +0.453 (SE 0.200) for 207 students and +0.327 (SE 0.188) for 198 students. The atlas divides by the SD of the control group in the regression output, 1.352 and 1.350 points. Pages 18 and 19 print the same effects as 0.34 and 0.24 SD.
3. Appendix Table A5, p. 58, column (5): the five essay dimensions, each with 198 students.

**Wang et al. (2025).** Local PDF `Wang et al (2025) - Tutor CoPilot - arXiv v3.pdf`.

1. Table 1, Panel A, last column, p. 10: +0.040 (SE 0.015), control mean 0.617, 4,136 sessions. Version 2 printed the SE as 0.01. The SD is sqrt(0.617 x 0.383) = 0.486.
2. Page 5: 1,013 students in grades 3 to 6, and 783 tutors (388 treatment, 395 control). Page 6: 2,014 and 2,122 sessions.
3. Page 7: the SE is clustered by student-tutor pair, and the study randomized tutors. Decide if the atlas needs a note for readers about the smaller cluster.
4. Page 6: the first preregistered outcome was the end-of-year math score. The registration (osf.io/8d6ha) names exit tickets under additional data. The atlas codes the study as preregistered, because its rule uses the date of the registration. Decide if est46 and est47 count as preregistered.
5. Page 10 and Figure 2a, p. 11: 56 to 65 percent for the low-rated tutors, p = 0.002. est46 keeps its effect of 0.18 and has no SE.

**Lehmann et al. (2024).** Local PDF `Lehmann et al (2024) - When Does ChatGPT Harm Learning.pdf`.

1. Page 16: in Study 2, the laboratory's software blocked copy and paste. Page 17: Study 3 allowed it and took place three weeks after Study 2. Confirm that no student was assigned at random to copy and paste.
2. Table 10, column 2, p. 21: -1.407 (SE 0.525), 94 students with ChatGPT in the two studies. The atlas divides by 4.60, the pooled post-test SD of the four groups (Table 4, p. 15, and Table 6, p. 18).

### Published versions (release `2026-12-23.1`, Claude)

Three venue lines now name the published version. Crossref confirmed each one on November 11, 2026. No estimate changed, and the linked PDFs are the same files as before.

| Paper | New venue line | Linked PDF |
| --- | --- | --- |
| Henkel et al. (2024) | AIED 2024 (Springer CCIS 2150, pp. 373-381) | Authors' manuscript in the Springer format |
| Hausman et al. (2026), shown as 2025 until this release | The Review of Corporate Finance Studies (2026), 15(4), 1014-1056 | CESifo WP 11843 (April 2025) |
| Wiles et al. (2026) | Nature Human Behaviour (2026), DOI 10.1038/s41562-026-02566-6 | 2024 working paper, "GenAI as an Exoskeleton" |

**Hausman, Rigbi, and Weisburd.** DOI 10.1093/rcfs/cfag009, published online July 28, 2026. The 11 rows and the table numbers in their notes come from the working paper. Claude compared them with the article's web page through an automated page reader, so a person should repeat the check on the article PDF.

1. Ten rows match the article. Working-paper Table 2 is article Table 3 (est11, est12). Table 3 is Table 5 (sg1 to sg4). Table 4 is Table 7 (est13, sg6). Table 5 is Table 8 (est10, sg7).
2. The large-course row (sg5: +1.671, SE 0.453, N 435,675) is in working-paper Table 3. The reader did not find it in article Table 5, which lists gender, age, course level, STEM, business, senior professor, and standardized grading. The article mentions large courses under Appendix Table A4. Check that table, then keep or drop sg5.
3. Decide whether to replace the linked PDF with the article and renumber the tables in the notes.

**Wiles et al.** Published online October 26, 2026, with no volume or pages yet. The article is paywalled. Claude read only its abstract, which reports the same analytic sample as the working paper (487 consultants).

1. Compare the four rows (working-paper Tables B3 and B7) with the article.
2. Add the volume and pages to the venue line when the journal assigns them.

**Henkel et al.** DOI 10.1007/978-3-031-64315-6_34. The chapter is paywalled. Compare Section 4.1 (d = 0.36) with the published chapter.

**Other working-paper entries.** A Crossref title search on November 11, 2026 found no journal or proceedings version for the other 21 entries whose venue line names a working paper, preprint, or report. A search by title misses a paper that changed its title on publication, as Wiles did. The search did find three more working-paper series: NBER Working Paper 35621 for Oreopoulos, Liut, Sungu, and Low; NBER Working Paper 35620 for Oreopoulos and Low; and an Inter-American Development Bank version of Cruces et al. (DOI 10.18235/0014578, October 30, 2026). De Simone et al. is World Bank Policy Research Working Paper 11125 (DOI 10.1596/1813-9450-11125); its venue line says only "Working paper".

## Part C. Preregistration coding (release `2026-12-23.6`, Claude)

`code/sources/preregistration.json` codes whether each study was preregistered. Two Claude agents read each paper independently, and we read the registry records by script on December 23, 2026. No human research assistant has verified the coding. The README section on the preregistration filter gives the rules.

For each of the 29 studies with a registry record, open the record and compare its date with the study dates in the entry. These cases need a person:

1. **Oreopoulos et al. (2026).** Confirm that AEARCTR-0018315 is the record of this experiment and that AEARCTR-0018678, the number in the paper, is the record of a later trial. The pre-analysis plan of April 9, 2026 does not say whether the authors had seen the outcome data by then.
2. **Barrera-Osorio and Muñoz-Morales.** The record is dated January 26, 2026, after the midline tests that the paper reports and before the endline. Code the study again when a version with endline results replaces the hosted paper.
3. **Chung et al.** The record is dated February 15, 2025. The paper says that the government launched the program in January 2025, and its schedule (page 67) begins on February 17. Confirm that the students of the analysis sample produced no data before February 15. The paper says that the launch for the senior students moved earlier than planned, and it leaves these students out of its sample.
4. **Barcaui, and Ates.** Each paper reports a preregistration and names no record. Ask the authors for the record.
5. **Wen et al.** The paper gives no study dates, so the status rests on the registry, which marks the registration as prospective. The same registry marks two late registrations as prospective (Gan, Zhao).
6. **Fischer et al., and Maier et al.** Each paper gives the month of the experiment and no days. The record's statement that no data had been collected decides the status.
7. **Preprints.** Several source files are preprints or working papers. A published version can carry a registration statement that the source file lacks. Start with Ali et al., Fan et al. (2024), Hausman et al. and Nie et al.: each source file is the preprint or the working paper of a published article.
8. **Oreopoulos and Low; Franco et al.; LearnLM Team (2026).** The registry shows an analysis plan document that is newer than the registration. Oreopoulos and Low added theirs on May 14, 2026, after the last testing period in the paper. Franco et al. added theirs on December 4, 2024, one day after the start date in the record: ask the authors for the date of the first session. The record of the LearnLM Team had a plan on September 18, 2025, and a new document replaced it on January 27, 2026, after data collection. For each study, open the plan and check which of the paper's analyses a plan from before the data names. The plans of Wiles et al. and Asirvatham et al. are not public, and the record of Cruces et al. has no plan document.
9. **Yano et al.** The OSF record describes one experiment with 40 participants and does not mention the reference lists of Experiment 2 (July 2024). The paper says that both experiments followed the registered protocol. Decide whether the row of Experiment 2 counts as preregistered.
10. **Search coverage.** The search for the 28 experiments that report no registration did not include the Chinese Clinical Trial Registry, which refused the script. Search it for the six experiments that ran in China: Fan et al. (2024), Ba et al., Dai et al., Wu et al., Gu et al., and Yang et al. (2026).

11. **Li et al. (2026).** The paper gives the dates of its registration and its amendments, and no number. We found the records q6d2w (February 28, 2025) and 2jrbm (August 15, 2025) at OSF by the names of the authors. Confirm that they are the records of this experiment, and look for the amendments of March 6, 2025 and August 24, 2026.
12. **LearnLM Team and Eedi (2026).** AEARCTR-0018079 is dated April 9, 2026. The baseline test and a classroom test of the procedures came before it, and the trial began on April 13. Compare the primary outcome of the record (the Star Maths score) with the report, which names no single primary outcome.
13. **Northcutt et al. (2026).** The paper names no registration, and one web search found none. Search the registries by the names of the authors.

## Part D. Units of the sample counts (release `2026-12-24.2`, Claude)

On December 24, 2026, Claude read in the linked PDFs what each of 127 counts refers to (31 studies and 96 estimates). Two other Claude readers checked the notes against the cited pages. The sample notes on the study pages give the PDF page of each count. No human research assistant has checked them. These cases need a person:

1. **Lira et al., counts of the tests.** The atlas shows the participants who were assigned, and the test texts of some of them are missing. The tables of the supplement give the counts of the texts: 2,164 for `est40` and `sg1` (the atlas has 2,238), 1,890 for `est39` (2,003) and 2,575 for `sg2` (2,997). The counts one day later differ inside the paper. For Study 2 (`est37`), the caption of Fig. 6 prints 1,294. Tables S4 and S5 give 1,937, with 1,283 in the two groups of the comparison. For Study 4 (`sg4` and `sg5`), the paper prints 608 and 633, and Table S26 gives 560. The printed standard errors match 1,937 and 560. Decide whether the atlas shows the counts of the tests. `est38` has no count for this reason.
2. **Lira et al., study count.** It now leaves out Study 1, a Gallup survey. The paper prints 2,637 respondents for it, and the supplement prints 2,472.
3. **Chung et al.** `sg3` and `sg4` show 716 students, the count of both school tiers together. Each effect comes from a regression with one tier, and the paper prints no count for it. Decide whether the atlas shows "Not reported".
4. **Fan et al.** For the knowledge gain, Table 2 prints 25, 33, 23 and 24 students, which add up to 105, and a total of 97. Only 32 and 21 students of the ChatGPT group and the human expert group have a pretest score, so 33 and 23 are not possible. The printed means, medians and total agree only with 25 students in the control group, 30 with ChatGPT, 20 with a human expert and 22 with a checklist. The atlas computes the standard errors of `est9`, `sg3` and `sg4` from the printed counts. Ask the authors for the counts.
5. **Vanzo et al.** The counts are assigned students, and the paper does not say how many of them entered the learning-gain test. The printed effect sizes and P values match about 66 of the 76 students and about 34 of the 39 third-year students. Table 3 prints 36 students for the treatment group, and its two parts add up to 37.
6. **Kumar et al. (2025).** The paper prints no count per condition. Each estimate uses 200 participants per condition, a sixth of 1,202. Ask the authors for the counts.
7. **Kestin et al.** The paper reports 142 test scores after the AI lesson, 174 after the class lesson and 316 before the lessons. The 194 students had two lessons each, so complete data would have 388 scores. Ask the authors which scores are missing.
8. **Barcaui.** Fig. 6 prints 26 recent users and 53 frequent users of AI. The confidence intervals on PDF p. 9 are as narrow as intervals from about 38 and 65 students. The paper prints no count per topic, and the atlas uses all 85 students for each topic.
9. **Wiles et al.** The study count is the 573 workers who began the survey. The paper's analysis sample is the 487 who completed two tasks. Decide which count the atlas shows.
10. **Dai et al.** The study count adds the 121 and 266 students of two experiments in the same grade of one school. Ask the authors how many students are in both.
11. **Kim et al.** The abstract prints 19,709 students, and the data section prints 18,904. Ask the authors which count is right.
12. **Hausman et al. and Wiles et al.** The linked PDFs are the working papers of 2025 and 2024, and the records name the journal articles of 2026. The counts and page numbers come from the linked PDFs. Compare them with the articles.

## Part E. AI in the test and use of the AI (release `2026-12-31.1`, Claude)

`code/sources/ai-use.json` holds two codes for each estimate, with a reason and pages. Claude agents read each paper and coded it, and the lead agent read all the reasons. No human research assistant has verified the codes. The README section on the two codes gives the definitions. The code for the test decides if a row enters the default view and the average, so check that code first.

1. **Tests with no word on AI (36 rows, 15 studies).** Read the pages of each reason and confirm that the paper says nothing about AI or other help: De Simone et al. (est7), Fan et al. (est9, sg3 to sg5), Henkel et al., Kestin et al., LearnLM Team 2025 (est29, est31), Vanzo et al., Xu et al., Gan et al., Hou et al., Ates (est98 to est100), Heldreth et al. (est111), Akgun and Toker (the test three weeks later), Gu et al. (est174), Yang et al. 2026 (est189), and LearnLM Team and Eedi (est225, est226). Then ask the authors if students could use AI. Start with the five studies that would enter the average of the home page if students had no AI: Fan et al., Gan et al., Hou et al., LearnLM Team (2025) and Vanzo et al.
2. **Tests that count because of their setting (80 rows, 22 studies).** Confirm for each study that the setting makes the use of AI unlikely. Four cases are less clear than the others: Huang et al. (a skill test on a simulator), Hahn et al. (a paper test during a lecture, est186 and est187), Kumar et al. 2024 (a proctored exam with no word on AI), and Heldreth et al. (a computer test in a laboratory, est110).
3. **Near transfer in LearnLM Team and Eedi (est221, est222, est231, est232).** Page 4 says that students answered without help from a tutor or AI. Page 16 says that a button for a chat with a tutor was open at this question. The atlas uses the code `stated`. These rows have no SE, so the average does not change with the code.
4. **Nie et al. (2025).** The code `stated` rests on one sentence of the appendix (p. 31).
5. **Guided and unguided use.** Check the studies that have rows of both kinds: Bastani et al., Xu et al., Bassner et al., Hou et al., Franco et al., Maier et al., Wang et al. (2026), and Yan et al. Then check the studies in which the instructions held only tips or a short training, which the atlas codes as unguided.
6. **Kim et al. (est23, est24).** Students could open the AI only after they had submitted an answer (p. 30), and they could then revise and submit again (p. 16). The paper does not say if the correctness rate counts first answers only. Decide if the mark "measured with AI in use" is right. The rows are observational and compare AI with other help, so they are outside the default view in both cases.

## How to record a verification

When an RA has checked a paper, edit `src/evidence_metadata.json`: remove the "not yet verified by a human research assistant" sentence from each of the paper's provenance notes, add "Verified by [name] on [date]" with any corrections applied, and move the paper out of Part A above. Metadata edits do not need an editorial receipt; changes to effect sizes, SEs, Ns, or classifications do go through the normal release process described in the README.
