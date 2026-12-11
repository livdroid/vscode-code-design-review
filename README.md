<p align="center">
  <img src="icon.png" alt="" width="80" height="80">
</p>

# Code Design Review

Review the active file in VS Code with Codex, Claude Code or GitHub Copilot. The extension checks 14 areas of software design, including SOLID, duplication, error handling, resource lifecycle and testability. With LCOV coverage, it also estimates each function’s CRAP change-risk score.

**[Download the latest VSIX](https://github.com/livdroid/vscode-code-design-review/releases/latest/download/solid-codex.vsix)**

## Quick start

1. For GitHub Copilot, use VS Code 1.90+ with Copilot enabled and sign in to GitHub. For Codex or Claude Code, use VS Code 1.85+ and sign in to the corresponding CLI on the machine hosting the workspace.
2. Download the VSIX above. In VS Code, run **Extensions: Install from VSIX…** and select the downloaded file.
3. Open a source file in a trusted workspace. In the **Code Design Review** view, choose **Select review provider**, then **Review active file**. The selected provider receives the file contents, including unsaved edits.

Expand a finding to jump to the code, ask a follow-up question or apply a suggested fix. If a fix needs changes in other files, you can review the file list before approving it. For Flutter, **Run tests with coverage and review again** updates the risk scores. A successful edit marks its card **✓ Fix applied** and keeps the review open. Run a fresh review to reassess the code. Reports stay in memory until you quit VS Code.

Use **Select review model** in the review view toolbar to choose a model for the current provider. Codex and Claude also accept an exact model ID. Copilot lists models available to your VS Code account. Each provider remembers its selection for reviews, fixes and chat. Choose **Provider default** to reset a CLI or Copilot selection.

For local inference, start Ollama with a model installed and choose **Select review provider → Local LLM (Ollama)**. Use **Select review model** to pick an installed model. Requests go to Ollama on the extension host at `127.0.0.1:11434`. Use a local VS Code window to run inference on your Mac. The report displays the model used when the provider reports it.

Choose **Switch provider** inside an open chat or **Select review provider** in the review view. The next request uses the new provider. In a chat, it receives the finding and conversation so far. A reply already in progress finishes with its original provider unless you choose **Cancel reply**.

## Model benchmark

**Recommended for Codex single-file reviews: `gpt-6.1-terra` with `medium` reasoning effort.** It found all nine known defects in all six runs across two benchmark rounds. In the latest round, Terra and Astra both found every defect and earned full marks for their suggested fixes. Terra returned a report in a median of 48 seconds, compared with 97 seconds for Astra.

The benchmark used one 76-line JavaScript checkout controller with nine reproducible defects, including stale customer data after overlapping requests and an order confirmed before stock was reserved. The table shows the latest three runs per model on December 11, 2026.

| Provider and model | Effort | Reports accepted | Defects found per run (out of 9) | Median response time |
|---|---|---:|---|---:|
| Codex · GPT-6.1 Terra | medium | 3/3 | 9, 9, 9 | 47.8 s |
| Codex · GPT-6 Astra | high | 3/3 | 9, 9, 9 | 97.1 s |
| Codex · GPT-6 Luna | low | 3/3 | 8, 6, 7 | 34.7 s |
| GitHub Copilot · GPT-4o mini | No effort setting exposed | 3/3 | 3, 3, 2 | 12.0 s |
| Ollama · Qwen2.5-Coder 7B | Model default | 3/3 | 0, 0, 0 | 95.7 s |

An accepted report passes the extension’s format checks. Qwen returned three valid reports with every review area marked unknown. Each detection counts a distinct known defect once per run. Suggested fixes were graded by inspection, and timing covers the full request. These results describe repeated reviews of the same JavaScript file. Performance on other files and languages remains unmeasured.

## Example review

Open [preferences.mjs](examples/preferences.mjs) and run **Review active file**. The example contains two deliberate bugs and a font-size rule with a single test.

**A corrupt preferences file silently loads the defaults.** The contract allows defaults when the file is missing, but the same `catch` also handles invalid JSON and permission errors. Selecting the finding highlights the handler. The suggested fix limits the fallback to `ENOENT`.

![VS Code highlighting the catch block alongside the contract finding and its suggested fix](docs/screenshots/contract-finding.png)

<details>
<summary>A read operation changes the caller’s array</summary>

`listThemes(themes)` calls `themes.sort()`. Opening a sorted list therefore changes the saved order for later callers. The review suggests sorting a copy.

![VS Code highlighting listThemes alongside a finding about in-place sorting](docs/screenshots/side-effects.png)

</details>

<details>
<summary>A font-size rule has several untested branches</summary>

The [example test](examples/preferences.test.mjs) exercises only compact mode. With 5 of 10 instrumented lines covered, the review estimates a CRAP score of **10.5 (moderate risk)** for `fontSizeFor` and offers **Add missing tests**.

![VS Code showing the highlighted font-size rule, its coverage, CRAP score and test action](docs/screenshots/change-risk.png)

To reproduce the coverage report with Node.js 25, run these commands from the repository root, then review the file again.

```sh
cd examples
mkdir -p coverage
node --experimental-test-coverage --test --test-coverage-include='**/preferences.mjs' --test-reporter=lcov preferences.test.mjs > coverage/lcov.info
```

</details>

## Token usage

Across three 100-line Python classes, an initial Codex review averaged **16,092 tokens**. That included 15,222 input tokens (12,544 cached) and 870 output tokens. Chats and fixes use additional requests. Usage varies by file and model.

## Development

To build the VSIX from source, run `npm run package` (Python 3 required). Press **F5** to launch the extension in a development window. Run `npm test` with Node.js 18+ to run its tests.

Every push to the `release` branch runs the tests and publishes the same VSIX to GitHub Releases and the VS Code Marketplace. The package uses the major and minor version from `package.json` and the workflow run number as its patch version. Marketplace Trusted Publishing authorizes `release.yml` for this repository under the `livdroid` publisher.
