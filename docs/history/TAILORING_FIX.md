# Version 1.4: job-focused profile suggestions

The previous Ollama path skipped inference when its shortening/reordering heuristics returned no candidates. A short existing profile and already-ordered skills could therefore show only keyword statistics, despite a model being selected.

The fix builds a profile draft from job-relevant skills already documented in the resume and an exact existing excerpt. Its structured evidence plan is validated against the full resume and job description; unsupported skills, claims, source substitutions and stale citations are rejected. The selected model is actually contacted, and a supported profile draft is available in the editable resume review.

Assistant and settings expose only Local model and API model. Save is absent while settings are unchanged, appears for changed values, and disappears after saving or reverting. Clean model discovery does not update the settings timestamp. Existing key-scoping/encryption behavior is retained.

## Observed checks

- TypeScript and production build passed.
- 97 JavaScript unit/integration checks passed.
- All 7 packaged Windows workflows passed, including exact-source export, native PDF, state recovery, authenticated compatible API, editable profile review, accepted variants, two provider choices and dirty/save/revert visibility.
- Live packaged `qwen3:8b` verification passed on November 22, 2026. A fictional one-sentence profile and already-ordered Python/scikit-learn skills produced one supported profile update in 17,840 ms. The neutral connection probe took 15,605 ms. The proposal appeared in the editable resume and real compiled PDF; the original remained unchanged and unsupported job technologies were excluded. The test unloaded its model afterward.

Machine-readable live evidence is in `output/qa/ollama-tailoring-live-result.json`; screenshots are `output/qa/ollama-tailoring-live-review.png` and `output/qa/ollama-tailoring-live-compiled.png`. To repeat this optional real-model check, run `scripts/ollama-native-smoke.cjs` with `ATELIER_RUN_OLLAMA_SMOKE=1` and `ATELIER_OLLAMA_CASE=sparse-ml` against an installed Ollama model. It uses an isolated desktop profile.

The regression uses only fictional data. User resume files are not sent to a hosted model or replaced by this verification.

## Windows release

The installer and portable executables were generated from the tested unpacked 1.4.0 application:

- `release/Atelier-CV-Setup-1.4.0.exe`: 173,867,437 bytes.
- `release/Atelier-CV-Portable-1.4.0.exe`: 156,152,416 bytes.

Checksums are in `release/SHA256SUMS.txt`. The final portable executable was launched into the normal Windows profile and left open. Its native window reports 1.4.0; its health response confirms the compiler, PDF parser and configured provider are available. The extracted `app.asar` SHA-256 matches the tested unpacked application (`75090e99334855262a16018633db9620f60574a76fbc410fe3c86dbe9bd87a9f`). Installer generation was verified; an installation into a new destination was not performed.
