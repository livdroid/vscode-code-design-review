# SOLID file review for VS Code

Review the active file in any editor language with Codex CLI. Open **SOLID avec Codex** in the Explorer and select **Analyser le fichier actif**. The refresh button runs the review again. The review covers single responsibility, open/closed, Liskov substitution, interface segregation, dependency inversion, DRY, KISS, encapsulation, cohesion and coupling.

Expand a principle to see its findings. A check means the review found no issue. A cross opens the affected passages. A question mark explains what context is missing. Each finding includes the line number, a code excerpt, a consequence and a suggested change. Click a passage to highlight it. Duplicate business rules link to each occurrence.

**Appliquer avec Codex** proposes an undoable edit to the selected passage. If the fix also needs changes elsewhere, the extension reads relevant workspace sources and lists the files it would edit, with a reason for each. Choose **Appliquer le refactoring** to apply the complete edit or **Annuler** to dismiss it. Changed source invalidates the proposal.

## Change risk and tests

Expand **CRAP · Risque de modification** to see functions ranked by estimated change risk. Codex locates functions and their decisions. The extension estimates cyclomatic complexity as one plus the decision count and calculates `CC² × (1 − coverage)³ + CC`. Coverage is the fraction of instrumented lines executed within the function, read from a matching LCOV report. A missing or stale report leaves only the complexity estimate. Scores up to 5 are low, scores above 5 and below 30 are moderate, and scores of 30 or more are high. [Robert C. Martin’s crapper project](https://github.com/unclebob/crapper)

Moderate- and high-risk cards offer **Simplifier avec Codex** and **Ajouter les tests avec Codex**. The first targets the selected function. The second proposes assertions in an existing or new test file using evidence from coverage and current tests.

For Flutter, **Tester avec couverture et réanalyser** runs the matching test for `lib/x.dart` under `test/x_test.dart`, or runs the active test directly. If needed, choose a test in the same package. The button indicates when it will save edits. The task terminal shows the test output. After success the extension automatically reviews the original file using the targeted run’s temporary coverage report. Ordinary reviews use the nearest applicable `coverage/lcov.info`.

## Installation and development

1. Install VS Code 1.85 or newer on the desktop and use a trusted workspace. Install Codex CLI on the machine hosting the workspace, then authenticate with `codex login`.
2. From this repository, run `npm run package` (Python 3 required). In VS Code, choose **Extensions: Install from VSIX…** and select the generated `solid-codex-0.9.1.vsix`.
3. If VS Code cannot find Codex, set `solidCodex.executable` to its absolute path. On Windows, point it to `codex.exe` if your launcher is a batch file.

Press **F5** in this repository to start an Extension Development Host. Run `npm test` with Node.js 18 or newer to execute the test suite.

## Review session

The interface and review answers are in French. **Poser une question** opens a chat about the selected finding and keeps follow-up questions in context until you close the chat tab. The last report for each file stays in memory across tab closures and window reloads. Quitting VS Code clears the reports.

Codex CLI receives the source being reviewed and uses your signed-in account. The extension requests structured output in an ephemeral, read-only CLI session. It sets neither a model nor a reasoning effort and invokes the CLI with `--ignore-user-config`. The CLI version determines its defaults.
