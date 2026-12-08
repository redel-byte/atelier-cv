# Conversational CV editing

Open **Assistant**, paste the target job description, and use **Analyze job description** or send a specific request in chat. Configure an Ollama model or a supported API provider in AI settings first. With a GitHub username or profile URL, the assistant can discover public projects. The profile is filled from a GitHub contact link already present in the CV when available.

The assistant can rewrite the profile, skills, experience and project text. It reads GitHub repository metadata and supporting evidence, selects relevant projects, and explains how they match the job. Follow-up messages include the previous draft so you can ask for revisions before applying. Explicit personal facts supplied in chat can support new wording.

Read each suggestion in the Assistant pane or expand the proposal beside the affected section on the canvas. Choose **Accept** or **Refuse** in place. Accepting an analysis suggestion creates or updates a tailored variant. A project suggestion adds that project or updates its matching entry. Chat wording is editable and each accepted chat suggestion is an undoable editor change. Accepting suggestions activates visual output for PDF export.

## Local GitHub MCP

1. Download the native `github-mcp-server` executable from the [official GitHub releases](https://github.com/github/github-mcp-server/releases). On Windows, place it in `%LOCALAPPDATA%\Programs\GitHub MCP Server\`. You can also put it on `PATH` or set `GITHUB_MCP_SERVER_PATH` to its full path.
2. Run `gh auth login` if you have not already signed in to GitHub CLI. Alternatively, set `GITHUB_PERSONAL_ACCESS_TOKEN` in the app server's environment. For a fine-grained token, select the repositories you want to match and grant read access to **Contents** and **Metadata**.
3. In the desktop app, select **Local model** and set the Ollama URL to `http://127.0.0.1:11434/v1`. For a local web run, set `AI_PROVIDER=ollama`, `AI_BASE_URL=http://127.0.0.1:11434/v1`, `AI_MODEL` to an installed model, and `GITHUB_MCP_ENABLED=1` in `.env.local`. Restart the app after changing environment settings.
4. In **Assistant**, confirm **Use my GitHub repositories via local MCP** is checked and click **Analyze job description**. The Windows app selects it by default for Ollama.

The app starts GitHub MCP in read-only mode and searches repositories owned by the authenticated account, including private repositories the credential can access. It checks up to 300 repositories, inspects up to 12 candidates, and uses metadata, root-level READMEs and common dependency files to rank matches. The final project selection uses Ollama on this PC. GitHub receives repository lookup requests. The app compares the job description against the results locally.

The analysis shows **GitHub projects** alongside profile suggestions, even if Ollama cannot generate a draft. Expand **Repository evidence** for the matched technologies and source excerpts. Applied private projects omit the GitHub link. Evidence is cached in server memory for five minutes. Repository limits and partial evidence appear in the Assistant.

CV contact values are redacted before provider requests. Public repository evidence, the job description, professional CV content and conversation are sent to the selected provider. Exact evidence quotations, editable target fields, duplicate targets, unknown repositories, unsupported numbers and certain qualification claims are checked on the server. Semantic factual accuracy still requires review: these checks do not prove every generated statement. Missing details should be resolved through chat.

Chat history stays in the open assistant session and is cleared by **New chat**, switching CVs, or reloading. Up to 23 recent conversation messages and the pending draft are supplied for each request. The existing quick evidence analysis remains available below chat.

Validation: `npm run typecheck`, `npm test`, and `npx playwright test tests/e2e/cv-chat.pw.ts` with the dev server running. Provider and GitHub fixtures cover deterministic API/evidence behavior; browser tests cover follow-up context, review, apply, undo and retry. Live AI quality depends on the configured model.
