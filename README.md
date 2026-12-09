# Code Design Review for VS Code

Review the active file in any editor language with Codex or Claude Code. Open **Code Design Review** in the Explorer and select **Review active file**. The refresh button runs the review again. The review covers single responsibility, open/closed, Liskov substitution, interface segregation, dependency inversion, DRY, KISS, encapsulation, cohesion and coupling. Four more categories examine single-file behavior.

- **Contracts and error handling** traces promised results and failures, including broad handlers that silently return defaults.
- **State and resource lifecycle** traces valid transitions, repeated operations, subscriptions and cleanup.
- **Side effects and testability** checks for unexpected mutations and hidden dependencies that obstruct a specific test.
- **API and abstraction clarity** checks units, parameter combinations and names against visible usage.

Each finding cites a concrete consequence. When a contract or caller lives outside the file, the review can mark that principle as needing more context.

Expand a principle to see its findings. A check means the review found no issue. A cross opens the affected passages. A question mark explains what context is missing. Each finding includes the line number, a code excerpt, a consequence and a suggested change. Click a passage to highlight it. Duplicate business rules link to each occurrence.

**Apply suggested fix** proposes an undoable edit to the selected passage. If the fix also needs changes elsewhere, the extension reads relevant workspace sources and lists the files it would edit, with a reason for each. Choose **Apply refactoring** to apply the complete edit or **Cancel** to dismiss it. Changed source invalidates the proposal.

## Change risk and tests

Expand **CRAP · Change risk** to see functions ranked by estimated change risk. The selected provider locates functions and their decisions. The extension estimates cyclomatic complexity as one plus the decision count and calculates `CC² × (1 − coverage)³ + CC`. Coverage is the fraction of instrumented lines executed within the function, read from a matching LCOV report. A missing or stale report leaves only the complexity estimate. Scores up to 5 are low, scores above 5 and below 30 are moderate, and scores of 30 or more are high. [Robert C. Martin’s crapper project](https://github.com/unclebob/crapper)

Moderate- and high-risk cards offer **Simplify function** and **Add missing tests**. The first targets the selected function. The second proposes assertions in an existing or new test file using evidence from coverage and current tests.

For Flutter, **Run tests with coverage and review again** runs the matching test for `lib/x.dart` under `test/x_test.dart`, or runs the active test directly. If needed, choose a test in the same package. The button indicates when it will save edits. The task terminal shows the test output. After success the extension automatically reviews the original file using the targeted run’s temporary coverage report. Ordinary reviews use the nearest applicable `coverage/lcov.info`.

## Installation and development

1. Install VS Code 1.85 or newer on the desktop and use a trusted workspace. Install and sign in to Codex CLI or Claude Code on the machine hosting the workspace.
2. From this repository, run `npm run package` (Python 3 required). In VS Code, choose **Extensions: Install from VSIX…** and select the generated `solid-codex-0.11.0.vsix`.
3. If VS Code cannot find Codex, set `solidCodex.executable` to its absolute path. On Windows, point it to `codex.exe` if your launcher is a batch file.

Press **F5** in this repository to start an Extension Development Host. Run `npm test` with Node.js 18 or newer to execute the test suite.

## Review session

The interface and review answers are in English. **Ask a question** opens a chat with the selected provider about the selected finding and keeps follow-up questions in context until you close the chat tab. The last report for each file stays in memory across tab closures and window reloads. Quitting VS Code clears the reports.

Use **Select review provider** in the view toolbar or command palette to choose **Codex** (default) or **Claude Code** for this extension. You can also change `solidCodex.provider` in Settings. Set `solidCodex.claudeExecutable` if Claude Code is outside PATH. Start `claude` in a terminal and use `/login` if prompted.

The selected CLI receives the review source. Requests run in a temporary directory with structured output. Codex uses a read-only sandbox and Claude Code runs with built-in tools, hooks and session persistence disabled. The extension applies proposed edits through VS Code. Existing reports retain their original provider and model when the selection changes. The model line displays the identifier or identifiers reported by the CLI. If the CLI omits the model, the panel says so. Each new chat uses the selected provider throughout its conversation. [Claude Code CLI reference](https://code.claude.com/docs/en/cli-reference)

To exercise the contracts review against the signed-in CLI, set `CODEX_LIVE_TEST=1` and run `npm test`. This optional test sends a small synthetic preferences reader to Codex and checks that the review locates its overly broad fallback.

## Token usage for a 100-line file

An initial **Code Design Review** with Codex CLI averaged **16,092 total tokens** across three 100-line Python classes. The CLI reported the following usage for one review per class, with the full 14-category rubric and per-function CRAP inventory.

| Python standard-library class | Input tokens | Cached input (included in input) | Output tokens | Total |
| --- | ---: | ---: | ---: | ---: |
| `email._policybase.Compat32` | 15,300 | 12,544 | 886 | 16,186 |
| `_pyio.BufferedWriter` | 15,248 | 12,544 | 1,229 | 16,477 |
| `doctest.DebugRunner` | 15,118 | 12,544 | 494 | 15,612 |
| **Mean, rounded** | **15,222** | **12,544** | **870** | **16,092** |

The samples came from Python 3.13, with surplus blank lines removed to give each class exactly 100 lines. The source alone averaged about 803 tokens using the o200k_base tokenizer. Input also includes the numbered source, review instructions, response schema and CLI context. Total is input plus output. Cache reuse, CLI version, model, number of functions and findings can change the result. Chat, fixes, refactoring and test generation make additional requests. Claude Code usage was not measured.
