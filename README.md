# Code Design Review

Review the active file in VS Code with Codex or Claude Code. The extension checks 14 areas of software design, including SOLID, duplication, error handling, resource lifecycle and testability. With LCOV coverage, it also estimates each function’s CRAP change-risk score.

## Quick start

1. Install VS Code 1.85+ and sign in to Codex CLI or Claude Code on the machine hosting your workspace.
2. Clone this repository and run `npm run package` from its root (Python 3 required). In VS Code, run **Extensions: Install from VSIX…** and select the generated file.
3. Open a source file in a trusted workspace. In the **Code Design Review** view, choose **Select review provider**, then **Review active file**. The selected CLI receives the file contents, including unsaved edits.

Expand a finding to jump to the code, ask a follow-up question or apply a suggested fix. If a fix needs changes in other files, you can review the file list before approving it. For Flutter, **Run tests with coverage and review again** updates the risk scores. Reports stay in memory until you quit VS Code.

## Token usage

Across three 100-line Python classes, an initial Codex review averaged **16,092 tokens**. That included 15,222 input tokens (12,544 cached) and 870 output tokens. Chats and fixes use additional requests. Usage varies by file and model.

## Development

Press **F5** to launch the extension in a development window. Run `npm test` with Node.js 18+ to run its tests.
