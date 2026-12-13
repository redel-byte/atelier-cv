# Configure and test AI assistance

Open **AI provider settings** from Assistant or the Help menu in the Windows application. There are two choices: **Local model** (Ollama) and **API model** (OpenAI or a compatible service). Switching modes retains unsaved endpoint/model choices in the dialog. No provider request is made until you choose an action such as Load models, Test connection or Analyze job description.

1. Choose **API model**, then select OpenAI or a compatible API in the provider list.
2. Enter the provider's base URL. OpenAI uses `https://api.openai.com/v1`. A compatible service must provide `/models` and/or `/chat/completions` beneath the base; do not put an API key in the URL.
3. Paste the API key into the application's password field. Do not send it in chat or include it in a resume.
4. Click **Load models**, then choose a text/chat model available to your account. Model discovery is optional; you can enter the exact model name manually if the provider does not expose a model list.
5. Click **Test connection** to send a short neutral prompt to the chosen model. A successful result shows the actual model reply and request duration. Provider charges may apply. Click **Save settings** to activate the model after testing.
6. In Assistant, choose API model and analyze a pasted job description. Read the overall compatibility assessment and the Profile, Technical skills and Transversal skills recommendations. Choose a suggestion to edit and accept it in the same resume editor. The connection test checks model transport; resume analysis additionally requires compatible structured JSON output and factual proposals.

**Save settings** appears only when data has changed. Saving or restoring the saved values hides it. Model discovery and connection tests use the values in the dialog without changing the active provider. The key is encrypted by Electron safeStorage using Windows DPAPI and is not returned to the editor when settings are read. A blank key keeps the existing protected credential for the same provider and base URL. Use **Remove saved API key when saving** to delete it. DPAPI protects data for the Windows account; it does not protect against other applications with the same user's privileges.

For Ollama, the default base is `http://127.0.0.1:11434/v1`; entering just `http://127.0.0.1:11434` is normalized to that endpoint. Open Ollama first, choose **Local model**, then **Load installed models**. Click the exact installed model name below the input and use **Test connection**. API keys are unnecessary for an ordinary local Ollama server; optional protected-server credentials remain in an expandable section. No model is downloaded automatically. The test waits up to 90 seconds for cold model loading, shows elapsed time and disables Qwen-style thinking for its tiny neutral probe. If Ollama is stopped, the dialog explains how to open it. These calls use the documented [Ollama OpenAI-compatible endpoints](https://docs.ollama.com/api/openai-compatibility).

Analyze always contacts the selected, configured model. If the selected mode is not configured, the application opens its settings. Keyword coverage accompanies the proposed changes; it does not replace model analysis.

Settings live in `ai-settings.json` under the application's Windows user-data folder, separately from resume/project files. Saved changes are delivered privately to the running editor service, so restarting the application is unnecessary. Provider keys are never included in JSON resume backups, source ZIPs or PDF exports.

Verification uses a real local OpenAI-compatible HTTP fixture in automated tests to check model discovery, authenticated requests, response handling and redaction. This fixture is test-only code. A hosted account's key and model access must be tested by the user in the application; no paid-provider success is implied without that test.

Encryption behavior follows the [Electron safeStorage documentation](https://www.electronjs.org/docs/latest/api/safe-storage).

Official OpenAI requests use max_completion_tokens and leave sampling temperature unset, so the request does not depend on older model sampling options. Other compatible endpoints retain the common max_tokens dialect. These parameters follow the current [OpenAI Chat Completions API reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create). A model must support text/chat completions and JSON output to run the resume adapter.

Local verification on November 20, 2026 found Ollama 0.40.16 and an installed `qwen3:8b` (8.2B, Q4_K_M). The service was initially stopped and was started from its installed Windows executable. A real neutral `/v1/chat/completions` request returned `OK` in 12,909 ms with no resume/job data. No model was previously loaded; the tested model was unloaded afterward using `keep_alive: 0` to free build memory, and the Ollama service was left available. This verifies local model transport, separately from schema-constrained resume analysis. Model names in the application come from the connected service, rather than a hardcoded assumption about the user’s installation.


For **Ollama resume analysis**, the application uses a bounded editorial selection suited to a local 8B model. Evidence analysis builds candidate edits across the profile, technical and transversal axes, and each candidate passes factual validation. Ollama receives contact-redacted candidate excerpts and a bounded job-description excerpt, then returns only the IDs of useful edits in its preferred order. When a relevant project/experience sentence is available, it can choose a concise profile or a profile with that supporting sentence. Full-text proposals come from the validated candidates and are checked again against the complete resume and job description. The local model does not freely generate new resume wording; users can edit proposed text explicitly on the resume before accepting it.

This keeps local output short instead of asking the model to duplicate long before/after/evidence fields. The model is contacted even when there are no eligible edits; this case reports which documented evidence is missing. Supported drafts for the three axes remain reviewable if the model ranks fewer changes. Unknown or duplicate selection IDs and invalid JSON fail visibly without applying suggestions. OpenAI and other compatible API providers retain their schema-constrained proposal workflow, with the same supported axis drafts. The earlier full-text request had exceeded its 120-second timeout; see [live verification](OLLAMA_LIVE_CHECK.md) for the measured fix and historical evidence.

## Version 1.5: three axes in the same editor

The assessment uses the complete structured CV: matching skills, relevant work/project context, related experience that still needs confirmation, missing technical/interpersonal requirements, and recognized seniority/experience requirements. It provides a general documented-fit verdict and practical next steps. This is an evidence comparison, not an unrestricted model judgment or an ATS/hiring prediction. The dictionary cannot understand every responsibility or profession; requirements outside its coverage need manual review.

The model can prioritize documented strengths and gaps by returning IDs from a verified evidence catalog. Valid selections reorder the emphasized evidence; the fit verdict remains deterministic guidance and no new fact is created by that ranking. Providers that omit these optional selections keep the evidence order from the local comparison.

The packaged 1.5.0 local-model check passed with `qwen3:8b` on November 22, 2026: a 14.3-second neutral probe and 62.1-second full fictional-CV analysis. It returned all three requested section suggestions and model-prioritized strengths/gaps, visible in the main editor and compiled PDF. Two earlier attempts failed during model loading because Windows had insufficient memory; freeing memory resolved that environmental failure. See [the complete release verification](TAILORING_1_5.md).

Each requested axis has an explicit status: **Updates available**, **Already aligned**, **Add supporting details**, or **Section missing**. Suggestions are only offered when supported by existing facts. A missing transversal section or absent interpersonal evidence is identified rather than filled with invented qualities.

Profile drafts retain an existing professional introduction and integrate relevant documented skills, optionally followed by an existing supporting project/experience sentence. Legacy generated keyword prefixes are removed before composition, preventing repeated “Compétences clés” chains. Technical and transversal suggestions prioritize or focus unchanged source-list items. They cannot introduce a qualification solely because it appears in the offer.

Choose **Edit on resume** to focus a suggestion in the main editor. Revise **Proposed text** or the highlighted field, then use the adjacent **Accept suggestion**, **Accept edited text** or **Reject suggestion** controls. Other resume fields remain editable. **Preview suggested PDF** shows the real proposed LaTeX output; **Resume editing** returns to the paper. The first accepted suggestion creates a separate tailored variant. Unaccepted wording is session-only, so accept desired drafts before closing. See [the version 1.5 report](TAILORING_1_5.md) for current verification and limits.

If custom LaTeX is active, its source and active exports stay unchanged while suggestions are pending, including during **Preview suggested PDF**. Accepting a suggestion switches only the tailored variant to structured output. The original custom-source resume remains available.

## Historical version 1.4 verification

Choose **Local model** (Ollama) or **API model** (OpenAI or a compatible endpoint). No evidence-only mode is offered in Assistant. Analyze always uses the configured model; if it is not configured, the application opens its settings instead of silently returning statistics.

Save settings is shown only for changed data. Blank saved password fields mean keep the protected key; changing or removing a key counts as a change. Restoring the saved model/endpoint hides Save. Model discovery and testing skip writes when settings are already unchanged. Changed settings are saved before those actions.

Job-focused profile drafts now use a structured evidence plan: each skill must be present in a skills field and relevant to the pasted offer, and any profile/project excerpt must match its source exactly. The profile text must equal the deterministic rendering of that plan. This permits safe cross-field composition without enabling arbitrary unsupported rewrites. The model is contacted even when the previous shortening/reordering heuristics produce no candidates. A supported profile draft remains available for review if the model selects no extra edits.

On November 22, 2026, the packaged 1.4.0 application passed a real `qwen3:8b` analysis of an isolated fictional one-sentence profile with already-ordered Python/scikit-learn skills. Analysis returned one supported profile update in 17,840 ms. The editable review and compiled PDF showed it, and the original remained unchanged. Unrecorded technologies in the offer were not added. See [the regression report](TAILORING_FIX.md).
