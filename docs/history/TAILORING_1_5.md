# Version 1.5: three-axis tailoring in the main editor

The previous release could prioritize a profile edit while giving little attention to technical/transversal sections. Repeated analysis could also preserve an earlier generated keyword line as the next profile's source, producing repeated “Compétences clés” prefixes. Suggestion acceptance used a separate review workspace.

## Current behavior

Analysis presents a general documented-fit assessment of the structured CV against the offer: a qualified verdict, documented strengths, transferable or related evidence, missing/unverified requirements, and improvement actions. Keyword coverage is supplementary and available under **Keyword evidence**. Neither output is an ATS ranking or a prediction of a hiring decision.

Three explicit axis summaries cover **Profile**, **Technical skills** and **Transversal skills**. Each shows supported suggestions or explains whether the section is already aligned, needs real supporting details, or is missing. Missing skills and qualities are not invented to fill an axis.

Profile composition preserves a professional source introduction, integrates relevant skills already documented in the CV, and can include an exact existing relevant project/experience sentence. Legacy generated keyword prefixes are stripped before composition. Repeating analysis does not use those prefixes as fresh career evidence or build another “Compétences clés” chain.

Technical and transversal list suggestions reorder or focus unchanged source-list items according to the offer. Typed evidence plans validate their source fields and items. This can omit less relevant items in a proposed focused list; the original remains available and the change requires acceptance. It never moves an unrelated technology or interpersonal quality from the job description into the CV as a fact.

Choose **Edit on resume** to focus a proposed field in the ordinary editor. Its temporary wording is synchronized between the paper and **Proposed text**. Accept/Reject controls remain beside that same resume. Other fields continue to support normal editing. **Preview suggested PDF** uses actual structured LaTeX compilation; **Resume editing** returns to the paper. The first acceptance creates a separate tailored variant, and later accepted changes build on that variant. Previewing or rejecting does not apply a proposal. Pending drafts remain session state and must be accepted to survive closing.

If custom LaTeX is active, the stored source and its active exports stay unchanged before acceptance. The suggested-PDF preview is a separate structured compilation and does not redirect normal exports. Accepting a suggestion switches only the tailored variant to structured output; the original custom-source resume remains available.

## Model and validation boundaries

**Local model** and **API model** remain the two provider choices. The configured model is contacted for Analyze, including when no candidates exist. Save settings is shown only for changed values.

The Ollama path gives a local 8B model bounded editorial choices among prevalidated drafts, including concise and evidence-supported profile versions when available. It returns candidate IDs rather than freely rewriting the whole CV. Supported axis drafts remain available if the model ranks fewer edits. Hosted compatible providers retain schema-constrained proposals with the same factual checks and supported axis drafts.

The general compatibility assessment is deterministic evidence guidance across the structured document, not an unverified model-written evaluation. Unsupported numbers, employers, degrees, seniority, certifications, language levels and skills remain rejected. Source text and cited plan evidence must still match at acceptance. User-revised wording is explicitly accepted as a manual edit.

The model can additionally rank strengths and gaps by selecting IDs from an actual verified evidence catalog. Valid selections change the ordering of emphasized evidence, without generating new facts or changing the deterministic fit verdict. Optional selections are not required for an otherwise valid provider result; omitted rankings retain the base evidence order. The assessment records when model-prioritized evidence was applied.

## Limitations

- The requirement dictionaries recognize selected technical and interpersonal terms; they cannot assess every profession, domain, responsibility or subtle qualification. Review the offer manually as well.
- Rewording cannot replace missing skills or experience. An already aligned field may have no useful edit, and an absent section requires genuine user content.
- Automatic changes target supported structured fields and lists. There is no unrestricted generative whole-CV rewrite or automatic rewrite of custom LaTeX.
- An explicit user edit can introduce facts that the automatic plans would reject; the user remains responsible for that wording.
- PDF preview compiles the proposal, but final overflow and readability still require visual review.
- Pending suggestion drafts are not durable project autosave data until accepted.

## Verification status

The final packaged 1.5.0 application passed all seven Windows workflows on November 22, 2026, in 132.7 seconds, with no failures, skips or flaky tests. Each launch used an isolated profile and a minimal Windows PATH. The final suite includes unchanged custom-source exports before acceptance and immediate invalidation/restoration of a suggestion when cited skills change/are undone.

| Check | Status |
| --- | --- |
| TypeScript and production build | Passed after final guard refinements |
| Unit/integration regressions, including repeated profile composition and unsupported claims | Passed: 105/105 JavaScript checks |
| Packaged Windows workflows, including same-editor suggestions and acceptance/PDF export | Passed: 7/7 |
| Three-axis recommendations and overall fit rendering | Passed with a real local HTTP fixture and native editor/PDF compilation |
| Real installed Ollama model analysis | Passed: qwen3:8b, all three axes, model-prioritized assessment, editable/compiled preview |
| Installer and portable packaging/checksums | Passed; generated from the exact tested unpacked package |
| Final portable launch and compiler/parser/provider health | Passed: native window version 1.5.0, all health flags true, payload matches tested app |

Machine-readable native results are in `test-results/desktop-results.json`. Screenshots include `output/qa/ai-inline-review.png`, `ai-editable-review.png` and `ai-configured-assistant.png`.

Two initial real-Qwen connection attempts failed before inference because Ollama could not allocate its CPU repacking/KV-cache buffers. They began with approximately 3.2 GB and 4.6 GB free physical memory; the source CV remained unchanged and no successful analysis was claimed. Evidence is retained in `output/qa/ollama-axes-memory-failure.json` and `ollama-axes-memory-failure-after-dev-stop.json`. The separate workspace development server was stopped, and the user then freed additional memory.

After packaging completed, the real check passed with approximately 6.5 GB initially free. The native neutral probe returned OK in 14,286 ms. Analysis returned HTTP 200 in 62,134 ms with three validated proposals covering profile, technical and transversal skills. `assessment.modelPrioritized` was true. The suggested wording appeared on the normal editing paper and in a genuine compiled PDF, with left-side Accept controls. The original remained unchanged. The test unloaded its model afterward and left Ollama available. Machine-readable evidence is `output/qa/ollama-axes-live-result.json`; screenshots are `ollama-axes-live-review.png` and `ollama-axes-live-compiled.png` under `output/qa`.

Historical measured results remain in [the version 1.4 report](TAILORING_FIX.md), [the earlier Ollama check](OLLAMA_LIVE_CHECK.md), and [workspace release history](WORKSPACE_RELEASE.md).

## Windows artifacts

- `release/Atelier-CV-Setup-1.5.0.exe`: 173,878,156 bytes; SHA-256 `2775a5038ad492275f7434cfa1569674ff34caf2b38e2cb82856909ddffa8ed1`.
- `release/Atelier-CV-Portable-1.5.0.exe`: 156,162,682 bytes; SHA-256 `ed4530e549bf82c19bdd97b9af64e4748791b0dad9289fb4cfb680866c5db285`.

Checksums are also recorded in `release/SHA256SUMS.txt`. Installer generation is verified; installation into a new destination was not performed. These are unsigned local builds. PDF compilation uses the installed MiKTeX/TeX Live engine.

The final portable executable was launched into the normal Windows profile and left open. The native window reports version 1.5.0. Its private health endpoint confirms the compiler, parser and configured provider are available. The extracted `app.asar` SHA-256 matches the tested unpacked package: `c7e9c540998788897049259423ce45bc924b72561ed17d0a200e74702c237db4`. No user CV was submitted during verification; real-model analysis used only the isolated fictional fixture.
