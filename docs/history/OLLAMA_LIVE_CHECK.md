# Live local-model workflow check

This check is separate from the ordinary automated suite because it loads an installed 8B model and can consume several gigabytes of memory. Run it after application builds and other desktop tests finish. It never downloads a model or contacts a hosted provider.

`scripts/ollama-native-smoke.cjs` launches the packaged Windows application in a fresh temporary profile containing only the fictional Alex Morgan starter. It configures the actual native settings bridge for Ollama, tests a neutral model connection, explicitly enables the provider in Assistant, and analyzes a sample job description with that fictional resume. The local model receives bounded, contact-redacted candidate excerpts and the job description; it prioritizes existing source-backed changes rather than writing new resume claims. Its selections must pass the normal schema and evidence checks; those checks are not relaxed for this test. No suggestion is accepted and the original must remain unchanged.

When the model produces validated proposals, the script checks that its first proposal appears in the editable resume review with the left accept control, and that its compiled PDF preview renders. If the model produces no validated proposals, the report states that the model transport and analysis completed without demonstrating a suggested preview. The script records HTTP status, provider, timings, proposal count, warnings and screenshots rather than claiming success from a mock response.

The script is opt-in:

```powershell
$env:ATELIER_RUN_OLLAMA_SMOKE = '1'
node scripts/ollama-native-smoke.cjs
```

The defaults are `release/win-unpacked/Atelier CV.exe`, `http://127.0.0.1:11434` and `qwen3:8b`. `ATELIER_DESKTOP_EXE` and `ATELIER_OLLAMA_MODEL` can select another prepared executable or already-installed model. The script refuses to evict a different loaded model. If its target was unloaded initially, it unloads only that test model afterward through Ollama's `keep_alive: 0` API; it leaves an initially loaded target model alone. The Ollama service remains available.

Sanitized results are written to `output/qa/ollama-live-result.json`. Screenshots use `ollama-live-review.png` and `ollama-live-compiled.png`, or `ollama-live-analysis.png` when no proposal passes validation. They contain only fictional fixture data.

## Observed result

The optimized packaged **1.3.0** application passed the complete live local-model workflow on **November 21, 2026**:

| Check                             | Observed result                                                 |
| --------------------------------- | --------------------------------------------------------------- |
| Packaged application and fixture  | Version 1.3.0; isolated fictional Alex Morgan profile           |
| Native provider settings          | Ollama `qwen3:8b`, no API key                                   |
| Actual native neutral probe       | Returned `OK` in **11,797 ms**                                  |
| Actual provider-assisted analysis | HTTP **200** in **20,591 ms**, provider `qwen3:8b`              |
| Validated model selections        | **1** source-backed suggestion                                  |
| Editable resume review            | Exact proposed wording and left Accept control visible          |
| Authoritative preview             | Proposed text visible in the real compiled PDF                  |
| Original resume                   | Stored canonical document remained exactly unchanged            |
| Cleanup                           | Test application closed; initially unloaded test model unloaded |

The model selected a skill-list reordering that prioritizes existing SQL evidence. It did not generate or introduce new resume facts. Screenshots are `output/qa/ollama-live-review.png` and `output/qa/ollama-live-compiled.png`; sanitized timings and outcomes are in `output/qa/ollama-live-result.json`. No unrelated model, normal user profile or hosted provider was used.

An earlier full-output implementation passed its neutral probe in 16,619 ms but timed out during resume analysis after **120,181 ms**, returning HTTP 502. That real failure prompted the bounded Ollama candidate-selection path. The optimized run above verifies the final behavior; the factual validators were preserved. The earlier neutral transport check is documented separately in [AI setup](../AI_SETUP.md).
