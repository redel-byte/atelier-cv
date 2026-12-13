# Conversational CV editing

Open **AI assistant > Chat** to discuss the active resume. Use **AI settings** to configure an Ollama model or a supported API provider. For a target role, paste the description in **Job Tailoring** and run **Analyze job description**. An evidence-only assessment is available without a provider.

Use **Settings > Integrations** to save a public GitHub username or a local MCP preference. **Evidence & Context** offers a task-specific profile override and independent GitHub opt-ins for Chat and Job Tailoring. If no saved profile is set, it can use a public GitHub link already on the resume. A user who opts into GitHub lookup can include it in a subsequent request.

Open **Suggestion Review** to see current and proposed wording, reasons and supporting evidence. Chat wording is editable and accepted changes are undoable on the active resume. Job tailoring creates or updates a tailored variant on acceptance. Choose **Edit on resume** to revise supported job wording directly on the paper or preview its compiled PDF before accepting. An approved project adds or updates its matching entry. Accepted content suggestions activate structured output for PDF export.

## Local GitHub MCP

1. Download the native `github-mcp-server` executable from the [official GitHub releases](https://github.com/github/github-mcp-server/releases). On Windows, place it in `%LOCALAPPDATA%\Programs\GitHub MCP Server\`. You can also put it on `PATH` or set `GITHUB_MCP_SERVER_PATH` to its full path.
2. Run `gh auth login` if you have not already signed in to GitHub CLI. Alternatively, set `GITHUB_PERSONAL_ACCESS_TOKEN` in the app server's environment. For a fine-grained token, select the repositories you want to match and grant read access to **Contents** and **Metadata**.
3. In the desktop app, select **Local model** and set the Ollama URL to `http://127.0.0.1:11434/v1`. For a local web run, set `AI_PROVIDER=ollama`, `AI_BASE_URL=http://127.0.0.1:11434/v1`, `AI_MODEL` to an installed model, and `GITHUB_MCP_ENABLED=1` in `.env.local`. Restart the app after changing environment settings.
4. Open **Evidence & Context**, choose **Use my GitHub repositories via local MCP**, and opt into the relevant workflow. Run **Analyze job description** or send a message in **Chat** to use GitHub evidence.

The app starts GitHub MCP in read-only mode and searches repositories owned by the authenticated account, including private repositories the credential can access. It checks up to 300 repositories, inspects up to 12 candidates, and uses metadata, root-level READMEs and common dependency files to rank matches. The final project selection uses Ollama on this PC. GitHub receives repository lookup requests. The app compares the job description against the results locally.

The analysis shows **GitHub projects** alongside profile suggestions, even if Ollama cannot generate a draft. Expand **Repository evidence** for the matched technologies and source excerpts. Applied private projects omit the GitHub link. Evidence is cached in server memory for five minutes. Repository limits and partial evidence appear in **Evidence & Context**.

CV contact values are redacted before provider requests. Public repository evidence, the job description, professional CV content and conversation are sent to the selected provider. Exact evidence quotations, editable target fields, duplicate targets, unknown repositories, unsupported numbers and certain qualification claims are checked on the server. Semantic factual accuracy still requires review: these checks do not prove every generated statement. Missing details should be resolved through chat.

The pending conversation, job description and review state survive workspace switches during the session. Up to 23 recent messages and the pending chat draft are supplied with follow-ups. **New chat**, switching resumes or reloading clears chat history. Changing the provider endpoint or removing or replacing an active GitHub scope starts a fresh chat and keeps the unsent prompt.

Validation: `npm run typecheck`, `npm test`, and `npx playwright test tests/e2e/cv-chat.pw.ts` with the dev server running. Provider and GitHub fixtures cover deterministic API/evidence behavior; browser tests cover follow-up context, review, apply, undo and retry. Live AI quality depends on the configured model.
