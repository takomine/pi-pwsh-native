# pi-pwsh-native — Implementation Plan and New-Chat Handoff

> **Status:** Approved direction; implementation has not started.
> **Workspace:** `D:\pi\pi-pwsh-native`
> **Plan created:** 2026-07-30
> **Primary upstream:** [`@4fu/pi-pwsh`](https://github.com/4fuu/pi-pwsh), MIT licensed
> **Upstream baseline:** npm `@4fu/pi-pwsh@0.6.2`, git commit `305b1c6cb07810562c7fccf543430cb5bf331074`
> **Target Pi version for initial development:** `@earendil-works/pi-coding-agent@0.83.0`

## Progress

- **Milestone 0 — Baseline and legal provenance:** completed 2026-07-30.
  - Initialized the repository from upstream commit `305b1c6cb07810562c7fccf543430cb5bf331074` on local branch `main`.
  - Configured `upstream` to fetch from `https://github.com/4fuu/pi-pwsh.git`; upstream pushes are disabled.
  - Verified the published npm tarball's SHA-512 integrity.
  - Verified every published tarball file against the corresponding upstream Git blob.
  - Retained the upstream MIT `LICENSE` and added `THIRD_PARTY_NOTICES.md`.
  - Established the package identity `pi-pwsh-native@0.1.0` with `private: true` to prevent accidental publication.
  - Configured project-owned `origin` as `https://github.com/takomine/pi-pwsh-native.git`.
- **Milestone 1 — Lean runtime:** completed 2026-07-30.
  - Removed PTY, RPC, background-job, native dependency, and runtime dependency surfaces.
  - Added strict configuration, verified PowerShell 7 resolution, absolute executable use, UTF-8/base64 stdin transport, exit-code fidelity, timeout handling, and process-tree cancellation.
- **Milestone 2 — Pi integration:** completed 2026-07-30.
  - Added the native `pwsh` tool through Pi's built-in shell definition.
  - Disabled `bash`, preserved dedicated tools by default, and routed `!`/`!!` through PowerShell.
- **Milestone 3 — Tests and hardening:** completed 2026-07-30.
  - Typecheck, 20 unit tests, 10 Windows integration tests, 21 smoke assertions, package audit, and source/package load checks pass.
- **Milestone 4 — Package trial:** completed 2026-07-30.
  - Verified package contents with `npm pack --dry-run` and installed/loaded the local package in an isolated Pi configuration directory.
- **Milestone 5 — First release:** completed 2026-07-30.
  - Published `pi-pwsh-native@0.1.0` publicly on npm.
  - Configured GitHub Actions as the npm trusted publisher for `publish.yml`.
  - Created and validated tag `v0.1.0`; its release workflow passed and correctly skipped duplicate publication.
  - Created the GitHub release and verified a pinned npm install in an isolated Pi configuration.
  - Future version tags publish through tokenless GitHub OIDC with provenance.

## Instructions for the Next Chat

Start with:

> Read `D:\pi\pi-pwsh-native\IMPLEMENTATION_PLAN.md` completely. Verify the workspace and upstream baseline, inspect the current Pi extension documentation, then implement the plan incrementally. Do not install or combine the other PowerShell packages. Preserve upstream MIT attribution and keep the first release focused on the lean core.

Before editing:

1. Inspect `PI_*` environment variables.
2. Check whether the directory is still empty or has work from a previous session.
3. Check `git status --short` once a repository exists; never overwrite unrelated work.
4. Read the installed Pi documentation completely where relevant:
   - `C:\Users\OJT Wendell\AppData\Roaming\npm\node_modules\@earendil-works\pi-coding-agent\README.md`
   - `...\docs\extensions.md`
   - `...\docs\windows.md`
   - `...\docs\environment-variables.md`
   - Follow documentation links needed for extension tools and packages.
5. Verify current Pi and PowerShell versions rather than assuming this plan is current.
6. Work in small phases and run focused tests after each phase.

---

## 1. Objective

Build a production-quality Pi extension/package that makes PowerShell 7 the native shell interface on Windows without pretending it is Bash and without translating Bash syntax.

The package must:

- Expose a model-callable tool named `pwsh`.
- Remove the built-in `bash` tool from the active tool set.
- Route user-entered `!` and `!!` commands through the same PowerShell runtime.
- Preserve Pi's dedicated `read`, `write`, `edit`, `ls`, `find`, and `grep` tools by default.
- Reuse Pi's built-in shell tool implementation for streaming, rendering, truncation, temporary full-output files, session environment injection, and standard error behavior.
- Require PowerShell 7+ and fail clearly rather than silently using Bash or Windows PowerShell 5.1.
- Use safe, explicit, configurable defaults.
- Keep the core package lightweight and free of native runtime dependencies.

The product is a native PowerShell adapter, not a Bash compatibility layer.

---

## 2. Current Environment Snapshot

These values were verified when this plan was written:

- Workspace: `D:\pi\pi-pwsh-native`
- Pi: `0.83.0`
- PowerShell: `7.6.4`
- PowerShell installation: `C:\Program Files\PowerShell\7\pwsh.exe`
- `rg`: available
- `fd`: available

Recheck all values before implementation.

---

## 3. Upstream Research Summary

### 3.1 `@4fu/pi-pwsh@0.6.2` — selected foundation

Package page:

- <https://pi.dev/packages/@4fu/pi-pwsh?name=powershell>

Published source:

- Repository: <https://github.com/4fuu/pi-pwsh>
- npm tarball: <https://registry.npmjs.org/@4fu/pi-pwsh/-/pi-pwsh-0.6.2.tgz>
- npm integrity: `sha512-GmCAJK3Vci0UaaP+MoB4F3oVlsMuIptFzx7xvBS+GTJYRZFgkW7PQs7nClV5mMPjWlN0Vs13CqwvUoZHmtxb9A==`
- Published git head: `305b1c6cb07810562c7fccf543430cb5bf331074`

Strengths:

- Registers a genuine `pwsh` tool rather than retaining the misleading `bash` name.
- Uses `createBashToolDefinition()` with custom `BashOperations`, preserving Pi's mature streaming/truncation/rendering behavior.
- Handles UTF-8, native exit codes, cancellation, process-tree termination, background jobs, PTYs, and user requests.
- Uses lazy PowerShell helper loading.
- No outbound HTTP calls were found in the inspected published source.

Gaps to address:

- Does not intercept Pi's `user_bash` event, so `!` and `!!` remain on Pi's Bash backend.
- Disables `ls`, `find`, and `grep`; the new package should preserve these efficient dedicated tools by default.
- Foreground detection obtains an absolute executable path, but foreground execution still invokes `"pwsh"` through `PATH`; use the resolved absolute path consistently.
- Uses `-ExecutionPolicy Bypass` unconditionally.
- Probes and advertises elevation automatically.
- PTY support introduces `node-pty`, native install scripts, named-pipe RPC, and substantial complexity even for users who only need shell execution.
- Advanced job and PTY behavior makes the initial package larger than necessary.

### 3.2 `pi-powershell@3.1.0` — do not use as the base

Package page:

- <https://pi.dev/packages/pi-powershell?name=powershell>

The inspected source intercepts `user_bash` and adds `/ps` utilities, translation, jobs, and terminal-window commands, but it does not register or replace the model-callable shell tool. Its Bash-to-PowerShell translation is contrary to the native-only design.

Do not install it alongside this package.

### 3.3 `@99percentpeople/pi-pwsh-adapter@1.0.2` — useful reference only

Package page:

- <https://pi.dev/packages/@99percentpeople/pi-pwsh-adapter?name=powershell>

It overrides the tool named `bash` and intercepts `user_bash`, but its custom execution tool accumulates complete output without Pi's required truncation behavior and keeps the misleading `bash` name. It is useful as a reference for `user_bash` interception, not as the implementation base.

Do not install it alongside this package.

---

## 4. Product Decisions

These decisions should be treated as defaults unless implementation evidence requires revision.

### 4.1 Naming

Working repository/package name:

- Repository: `pi-pwsh-native`
- Final npm name: `pi-pwsh-native`
- Model tool name: `pwsh`
- Tool label: `pwsh`

Do not expose PowerShell through a tool named `bash`.

### 4.2 Platform and runtime

- Windows-only for the initial release.
- Require PowerShell 7 or newer.
- Do not fall back to Windows PowerShell 5.1.
- Do not fall back to Bash.
- On non-Windows systems, remain inactive and show an actionable message where UI is available.

### 4.3 Dedicated Pi tools

Default active tools should retain:

- `read`
- `write`
- `edit`
- `ls`
- `find`
- `grep`
- extension and custom tools owned by other packages

Remove only `bash`, then add `pwsh`.

The prompt should tell the model to prefer dedicated tools over shell equivalents when they can complete the task.

### 4.4 Translation

- No Bash-to-PowerShell translation.
- No regex translator.
- No token translator.
- Invalid Bash syntax should fail visibly so the model corrects itself.

### 4.5 Profiles and policy

Defaults:

- `-NoLogo`
- `-NoProfile`
- `-NonInteractive`
- Do not pass `-ExecutionPolicy Bypass` by default.
- If an execution policy override is supported, require explicit configuration.

### 4.6 Elevation

- Do not probe Windows Sudo during normal startup.
- Do not advertise elevation to the model by default.
- Do not auto-elevate.
- Elevation guidance may be added later as an explicit opt-in.

### 4.7 Advanced features

Initial core release excludes:

- `node-pty`
- ConPTY sessions
- named-pipe RPC
- TUI user-request functions invoked from PowerShell
- detached job emulation
- Bash translation
- telemetry
- terminal-window/tab launchers

Background jobs can be added in a later core version after the foreground runtime is stable. PTY support should preferably become a separate companion package.

---

## 5. First-Release Scope

### In scope

1. Strict configuration loading and validation.
2. PowerShell 7 discovery.
3. Absolute executable selection.
4. Native `pwsh` tool registration.
5. Built-in Bash tool deactivation.
6. Preservation of dedicated discovery tools.
7. `user_bash` interception for `!` and `!!`.
8. UTF-8 handling.
9. Plain output handling.
10. Native and cmdlet exit-code preservation.
11. Streaming output through Pi's built-in tool definition.
12. Standard Pi truncation and full-output files.
13. Timeout handling.
14. Abort handling and full process-tree termination.
15. Session `PI_*` environment propagation for model tool calls.
16. Python UTF-8/unbuffered defaults without overwriting user-provided values.
17. Unit and Windows integration tests.
18. Documentation, attribution, and package metadata.

### Out of scope

1. Background jobs.
2. Interactive PTYs.
3. Secret entry.
4. Remote execution.
5. PowerShell 5.1.
6. Linux/macOS PowerShell support.
7. Bash translation.
8. Automatic package publishing before local validation.

---

## 6. Proposed Repository Structure

```text
pi-pwsh-native/
├── src/
│   ├── index.ts                 # Extension entry point and lifecycle
│   ├── config.ts                # Defaults, loading, strict validation
│   ├── runtime.ts               # PowerShell discovery and version checks
│   ├── operations.ts            # BashOperations-compatible PowerShell executor
│   ├── powershell-source.ts     # UTF-8 prelude and exit-code epilogue
│   ├── process.ts               # Spawn waiting, timeout, abort, tree kill
│   └── types.ts                 # Internal interfaces where helpful
├── test/
│   ├── config.test.ts
│   ├── runtime.test.ts
│   ├── source.test.ts
│   ├── operations.test.ts
│   ├── activation.test.ts
│   └── integration.windows.test.ts
├── scripts/
│   └── smoke.ps1
├── README.md
├── LICENSE
├── THIRD_PARTY_NOTICES.md
├── CHANGELOG.md
├── package.json
├── package-lock.json
├── tsconfig.json
└── vitest.config.ts             # only if needed
```

Keep files cohesive and avoid speculative abstractions.

---

## 7. Bootstrap Strategy

The workspace was empty when this plan was created. Preserve upstream history if practical.

Recommended bootstrap:

```powershell
Set-Location D:\pi\pi-pwsh-native
git clone https://github.com/4fuu/pi-pwsh.git .
git checkout 305b1c6cb07810562c7fccf543430cb5bf331074
git switch -c main
git remote rename origin upstream
```

Before trusting that baseline:

1. Confirm the checked-out commit matches the published npm `gitHead`.
2. Compare the checked-out file list and important source files with the npm tarball.
3. Verify the npm tarball integrity shown above.
4. Preserve the upstream `LICENSE`.
5. Add `THIRD_PARTY_NOTICES.md` describing the derivation.
6. Add a new origin only after the destination repository is known.

If preserving upstream history creates unnecessary complications, import the audited `0.6.2` source with clear attribution in the initial commit. Do not obscure the origin.

---

## 8. Configuration Design

Use a global configuration file:

```text
~/.pi/agent/pwsh-native.json
```

Resolve the Pi agent directory through Pi's exported configuration helpers rather than hardcoding the home path.

Proposed initial schema:

```json
{
  "executable": "auto",
  "loadProfile": false,
  "executionPolicy": null,
  "replaceUserBash": true,
  "preserveDiscoveryTools": true,
  "strictMode": false,
  "pythonUtf8": true,
  "pythonUnbuffered": true,
  "elevationGuidance": false
}
```

### Semantics

- `executable`: `"auto"` or an absolute path to `pwsh.exe`.
- `loadProfile`: omit `-NoProfile` only when explicitly true.
- `executionPolicy`: `null` by default; if non-null, pass the configured process-level policy explicitly.
- `replaceUserBash`: intercept `!` and `!!` when true.
- `preserveDiscoveryTools`: preserve `ls`, `find`, and `grep` when true; default true.
- `strictMode`: set `$ErrorActionPreference = 'Stop'` only when true.
- `pythonUtf8`: supply Python UTF-8 defaults only when not already set.
- `pythonUnbuffered`: supply `PYTHONUNBUFFERED=1` only when not already set.
- `elevationGuidance`: initially false; if implemented, affects guidance only and must not auto-elevate.

### Environment overrides

Optional overrides:

- `PI_PWSH_NATIVE_EXECUTABLE`
- `PI_PWSH_NATIVE_LOAD_PROFILE`
- `PI_PWSH_NATIVE_EXECUTION_POLICY`
- `PI_PWSH_NATIVE_REPLACE_USER_BASH`
- `PI_PWSH_NATIVE_PRESERVE_DISCOVERY_TOOLS`
- `PI_PWSH_NATIVE_STRICT`

Rules:

1. Environment overrides file values.
2. Reject malformed booleans instead of guessing.
3. Reject unknown JSON keys to catch typos.
4. Report the exact config path and invalid field.
5. Never silently replace an invalid configured runtime with another shell.
6. Re-read configuration when Pi reloads the extension.

Avoid adding settings for unimplemented features.

---

## 9. Runtime Resolution

Resolution order:

1. Explicit configured absolute path.
2. `pwsh.exe` found through a direct executable lookup.
3. `C:\Program Files\PowerShell\7\pwsh.exe`.

Validation:

- File exists.
- Process starts with `-NoLogo -NoProfile -NonInteractive`.
- `$PSVersionTable.PSVersion` parses successfully.
- Major version is at least 7.
- Resolve and store the absolute executable path.
- Use that exact path for every foreground and manual command.

Do not infer PowerShell 7 merely from the executable name.

A runtime failure must produce an actionable message and leave Bash inactive. The extension must not claim success while routing elsewhere.

---

## 10. Extension Lifecycle and Tool Activation

Use Pi's documented extension lifecycle.

Recommended shape:

1. Load and validate configuration.
2. Resolve the PowerShell runtime.
3. Create a reusable `BashOperations` implementation backed by the resolved executable.
4. On `session_start`:
   - create a new `createBashToolDefinition(ctx.cwd, { operations })` definition so cwd is correct for the session;
   - register it as `pwsh` with PowerShell-specific metadata;
   - preserve all currently active tools except the selected disabled set;
   - remove `bash`;
   - remove `ls`, `find`, and `grep` only if explicitly configured;
   - add `pwsh` exactly once;
   - notify only when useful; avoid noisy startup messages after the package is stable.
5. On `user_bash`, return the PowerShell operations when enabled.
6. Do not start timers, sockets, PTYs, or background processes from the extension factory.

Tool registration should use:

```ts
const definition = createBashToolDefinition(ctx.cwd, {
  operations: pwshOperations,
});

pi.registerTool({
  ...definition,
  name: "pwsh",
  label: "pwsh",
  description: POWERSHELL_DESCRIPTION,
  promptSnippet: "Execute PowerShell 7 commands on Windows",
  promptGuidelines: [/* explicit pwsh guidance */],
});
```

Reusing `createBashToolDefinition()` is essential because it provides Pi's standard output accumulator, truncation, renderer, temporary full-output files, timeout parameter schema, and session environment behavior.

Do not implement an unbounded custom output accumulator.

---

## 11. Prompt and Tool Guidance

The tool description must be concise enough not to waste tokens but explicit enough to prevent Bash syntax.

Required guidance:

- The tool executes PowerShell 7 on Windows.
- Write native PowerShell syntax.
- Use `$env:NAME`, not Bash environment assignment syntax.
- PowerShell single quotes are literal; double quotes interpolate.
- Backtick is PowerShell's escape character.
- Prefer Pi's `read`, `edit`, `write`, `find`, `grep`, and `ls` tools when they are sufficient.
- Prefer `rg`, `fd`, `git`, and other available native CLIs where efficient.
- Bound recursive `Get-ChildItem` and `Select-String` operations because they do not inherently honor `.gitignore` in the same way as `rg`/`fd`.
- Do not use Unix-only commands unless intentionally invoking a separate installed program.
- Do not elevate without an explicit user request.

Avoid documenting unavailable jobs or PTY helper functions in the initial tool description.

---

## 12. PowerShell Command Construction

### UTF-8 prelude

Set plain UTF-8 without BOM:

```powershell
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = $utf8NoBom
[Console]::OutputEncoding = $utf8NoBom
$OutputEncoding = $utf8NoBom
if ($null -ne $PSStyle) { $PSStyle.OutputRendering = 'PlainText' }
```

Only set strict behavior when configured:

```powershell
$ErrorActionPreference = 'Stop'
```

### Exit-code epilogue

Preserve native executable exit codes while mapping cmdlet success/failure to `0`/`1`. Start the epilogue on a new line and neutralize trailing comments or continuation characters. Base this carefully on the audited upstream implementation and add regression tests.

The expected behavior is:

- Native command executed: return `$LASTEXITCODE`.
- No native command: return `0` when `$?` is true, otherwise `1`.
- Never flatten all non-zero native codes to `1`.

### Command transport

Start with upstream's direct `-Command` transport only after adding command-length tests. Windows command-line limits can reject large generated scripts.

Evaluate, in order:

1. Direct `-Command` for normal-sized commands.
2. A tested stdin transport for long commands, if PowerShell semantics and cancellation remain correct.
3. A temporary UTF-8-no-BOM `.ps1` file with guaranteed cleanup if stdin is unreliable.

Do not switch transport without integration tests for quoting, comments, newlines, exit codes, and cancellation.

### `.cmd` executables

PowerShell 7 should normally resolve `npm.cmd`, `pnpm.cmd`, and similar commands. Test this directly.

Do not automatically retry arbitrary PowerShell source through `cmd /c`; doing so changes command syntax and can execute a different meaning. If a targeted `.cmd` compatibility fix is needed, make it narrow and covered by tests.

---

## 13. Process Execution Requirements

The `BashOperations.exec()` implementation must:

- Accept command, cwd, `onData`, signal, timeout, and environment.
- Validate timeout as finite and positive when supplied.
- Validate that cwd exists.
- Spawn the absolute PowerShell executable.
- Set `windowsHide: true`.
- Stream stdout and stderr to `onData`.
- Respect the environment supplied by Pi rather than replacing it.
- Add defaults without overwriting existing environment values.
- Terminate the entire process tree on timeout or abort using argument-based `taskkill`, not command-string interpolation.
- Distinguish abort, timeout, spawn failure, and ordinary non-zero exit.
- Avoid waiting forever when descendants inherit stdout/stderr handles.
- Remove listeners and timers in `finally`/cleanup paths.
- Avoid orphan processes.

Environment defaults, only when unset:

```text
PYTHONIOENCODING=utf-8
PYTHONUTF8=1
PYTHONUNBUFFERED=1
```

Model tool calls should retain Pi-provided:

- `PI_SESSION_ID`
- `PI_SESSION_FILE`
- `PI_PROVIDER`
- `PI_MODEL`
- `PI_REASONING_LEVEL`

Manual `!`/`!!` commands should follow Pi's documented user-command environment semantics and should not invent session variables that Pi intentionally omits.

---

## 14. Error Behavior

Follow fail-fast rules:

- Invalid configuration: visible actionable error.
- Missing PowerShell: visible actionable error.
- Unsupported version: report detected version and required version.
- Invalid cwd: explicit error.
- Spawn failure: preserve the underlying error details.
- Timeout: identify the timeout duration.
- Abort: report cancellation through Pi's expected convention.
- Non-zero exit: let Pi's reused tool definition surface it consistently.

Do not:

- silently run Bash;
- silently run PowerShell 5.1;
- silently retry with `cmd.exe`;
- hide malformed configuration;
- return mock success;
- catch broad errors and continue as if execution worked.

---

## 15. Test Plan

Use unit tests for deterministic logic and Windows-only integration tests for real process behavior.

### 15.1 Configuration tests

- Missing file uses defaults.
- Valid file loads.
- Environment overrides file.
- Unknown keys fail.
- Invalid booleans fail.
- Relative explicit executable paths fail if absolute paths are required.
- Invalid execution-policy values fail.
- Error messages include field and source path.

### 15.2 Runtime tests

- Explicit executable wins.
- PATH discovery works.
- Known installation fallback works.
- PowerShell 7 is accepted.
- PowerShell 5.1 is rejected.
- Invalid version output is rejected.
- Resolved executable is absolute.
- Failed configured executable does not fall back silently.

### 15.3 PowerShell source tests

- UTF-8 prelude is present.
- Strict mode is conditional.
- Execution policy argument is absent by default.
- Exit epilogue is detached from a trailing comment.
- Exit epilogue handles a trailing backtick.
- Native exit code `7` remains `7`.
- Cmdlet success returns `0`.
- Cmdlet failure returns `1`.

### 15.4 Tool activation tests

With a mocked `ExtensionAPI`:

- `bash` is removed.
- `pwsh` is added once.
- Existing third-party tools are preserved.
- `ls`, `find`, and `grep` are preserved by default.
- They are removed only when explicitly configured.
- Session reload does not duplicate tools.
- Tool name and prompt metadata say PowerShell, not Bash.

### 15.5 Execution integration tests

Run on Windows with real PowerShell 7:

1. `$PSVersionTable.PSVersion.ToString()`.
2. `Get-Location` in a path containing spaces.
3. Unicode round-trip, including non-ASCII and emoji.
4. Environment variables with mixed casing.
5. `$env:PI_MODEL` visibility in model tool execution.
6. `git --version`.
7. `npm --version` and a `.cmd` executable.
8. `rg` successful match.
9. `rg` no-match exit code `1`.
10. `node -e "process.exit(7)"` returns `7`.
11. A failed cmdlet returns non-zero.
12. Empty output behaves correctly.
13. Stdout and stderr both stream.
14. Large output is truncated by Pi and receives a full-output path.
15. Timeout kills parent and child processes.
16. Abort kills parent and child processes.
17. A descendant inheriting stdio does not hang tool completion.
18. Multiline commands.
19. Quotes and paths containing apostrophes.
20. Trailing line comments.
21. Trailing backticks.
22. Commands close to the Windows command-line length limit.

### 15.6 Manual command smoke tests

Inside interactive Pi:

```text
!$PSVersionTable.PSVersion.ToString()
!Get-ChildItem Env: | Select-Object -First 3
!!git status --short
```

Confirm that the commands execute through PowerShell and `!!` remains excluded from LLM context according to Pi semantics.

### 15.7 Package smoke tests

- Load from source with `pi -e`.
- Install from a local package tarball.
- Start a fresh session.
- `/reload` the extension.
- Switch/new/fork sessions and verify cwd/tool recreation.
- Uninstall cleanly.

---

## 16. Validation Commands

Exact scripts may change after repository bootstrap, but target package scripts should be:

```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:windows": "vitest run test/integration.windows.test.ts",
    "check": "npm run typecheck && npm test",
    "smoke": "pwsh -NoProfile -File scripts/smoke.ps1"
  }
}
```

Preferred workflow:

1. Focused unit test for touched module.
2. `npm run typecheck`.
3. Full unit suite.
4. Windows integration suite when execution code changes.
5. Pi source-load smoke test.
6. Local package-install smoke test before publishing.

Do not use a successful typecheck as a substitute for process tests.

---

## 17. Package Metadata

Initial `package.json` direction:

```json
{
  "name": "pi-pwsh-native",
  "version": "0.1.0",
  "type": "module",
  "license": "MIT",
  "keywords": [
    "pi-package",
    "pi-extension",
    "powershell",
    "pwsh",
    "windows"
  ],
  "os": ["win32"],
  "pi": {
    "extensions": ["./src/index.ts"]
  },
  "peerDependencies": {
    "@earendil-works/pi-coding-agent": "*"
  },
  "devDependencies": {
    "@earendil-works/pi-coding-agent": "^0.83.0",
    "@types/node": "<select compatible current version>",
    "typescript": "<select current stable version>",
    "vitest": "<select current stable version>"
  },
  "files": [
    "src",
    "README.md",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
    "CHANGELOG.md"
  ]
}
```

Keep production dependencies at zero for the lean core if possible. Use Pi's exported APIs and Node built-ins.

Do not add lifecycle install scripts.

---

## 18. Documentation Requirements

### README

Document:

- Why the package exists.
- Native PowerShell design.
- Requirements.
- Installation from npm/git/source.
- What happens to `bash`, `ls`, `find`, and `grep`.
- `!` and `!!` behavior.
- Configuration schema and precedence.
- No silent fallback.
- UTF-8 and exit-code behavior.
- Security model.
- Troubleshooting.
- How to verify which runtime is active.
- Known limitations, including fresh PowerShell process per tool call.

### THIRD_PARTY_NOTICES

State clearly that portions/designs derive from:

- `@4fu/pi-pwsh`
- Repository URL
- Baseline version and commit
- MIT license

Retain all legally required copyright notices.

### CHANGELOG

Start with `0.1.0` and list actual implemented behavior only.

---

## 19. Security Review Checklist

Before release:

- No outbound network requests.
- No telemetry.
- No secrets written to logs.
- No execution policy bypass by default.
- No automatic elevation.
- No command interpolation into `taskkill`; pass arguments separately.
- No unbounded command output accumulation.
- No native dependency in core.
- No install/postinstall scripts.
- Config errors fail visibly.
- Explicit executable path is used after resolution.
- User environment values are preserved.
- Temporary files, if introduced, have unpredictable names and guaranteed cleanup.
- Package tarball contains only intended files (`npm pack --dry-run`).
- npm provenance should be enabled when publishing.

Remember that every Pi extension runs with the user's full permissions. Keep the package auditable.

---

## 20. Performance Goals

- Avoid startup subprocesses beyond one PowerShell version probe per extension load/session context as necessary.
- Cache immutable runtime detection within an extension instance.
- Avoid parsing or loading job/PTY helpers in the core.
- Do not start a named-pipe server for ordinary commands.
- Preserve dedicated Pi tools to avoid unnecessary PowerShell process startup.
- Stream output incrementally rather than buffering complete output.
- Avoid repeatedly sending the entire accumulated output in updates.
- Keep tool descriptions compact and stable for provider prompt caching.

Each normal shell call still starts a fresh PowerShell process. This is intentional for isolation and predictable cwd/environment. Persistent shells belong in an optional PTY package, not the core.

---

## 21. Milestones

### Milestone 0 — Baseline and legal provenance

- Clone/import audited upstream baseline.
- Verify commit and npm tarball.
- Preserve license.
- Add third-party notice.
- Establish own package identity.

### Milestone 1 — Lean runtime

- Strip PTY/RPC/user-request dependencies from core.
- Strip background jobs from first release.
- Implement strict config.
- Implement PowerShell 7 resolution.
- Implement reusable operations with absolute executable path.
- Preserve UTF-8, exits, streaming, timeout, and cancellation.

### Milestone 2 — Pi integration

- Register `pwsh` via `createBashToolDefinition()`.
- Remove only `bash` by default.
- Preserve dedicated tools.
- Intercept `user_bash`.
- Add concise PowerShell prompt guidance.
- Handle session reload/switch cwd correctly.

### Milestone 3 — Tests and hardening

- Complete unit tests.
- Complete Windows integration tests.
- Validate long commands and `.cmd` behavior.
- Validate truncation and process cleanup.
- Review all error paths.

### Milestone 4 — Package trial

- `npm pack --dry-run`.
- Build local tarball.
- Install into Pi locally.
- Run interactive smoke suite.
- Use it on a real but non-critical repository.
- Fix observed model-prompt issues.

### Milestone 5 — First release

- Final security review.
- Final attribution review.
- Tag `v0.1.0`.
- Publish with provenance only after explicit approval.
- Pin the package during initial adoption.

### Later milestones

- Detached background jobs after a separate design review.
- Optional `pi-pwsh-pty` companion package.
- Optional settings UI only if Pi offers a suitable documented mechanism.

---

## 22. Definition of Done for `0.1.0`

The implementation is release-candidate complete when all are true:

- [x] The model sees `pwsh`, not `bash`.
- [x] The active `bash` tool is removed.
- [x] Manual `!` and `!!` use PowerShell when configured.
- [x] `read`, `write`, `edit`, `ls`, `find`, and `grep` remain active by default.
- [x] PowerShell 7 is selected by verified absolute path.
- [x] PowerShell 5.1 and Bash are never silent fallbacks.
- [x] UTF-8 and paths with spaces work.
- [x] `git`, `npm`, `rg`, and `fd` work.
- [x] Native exit codes are preserved.
- [x] Cmdlet failure is reported as failure.
- [x] Timeout and abort kill the complete process tree.
- [x] Output uses Pi's bounded truncation behavior.
- [x] Truncated output receives a full-output file path.
- [x] `PI_*` values are available to model shell calls.
- [x] No execution-policy bypass occurs by default.
- [x] No automatic elevation occurs.
- [x] Core has no native dependency or install script.
- [x] No telemetry or network call exists.
- [x] Configuration is strict and documented.
- [x] Unit, Windows integration, source-load, and local-install tests pass.
- [x] MIT attribution is complete.
- [x] `npm pack --dry-run` contains only intended files.

Release publication remains gated on Milestone 5 decisions and explicit approval.

---

## 23. Risks and Mitigations

### Pi internal API drift

Risk: `createBashToolDefinition()` or result details may change.

Mitigation:

- Pin a tested development version.
- Keep Pi as a peer dependency for host resolution.
- Test against current Pi before release.
- Reuse exported public APIs only.

### Windows command-line length

Risk: large multiline commands fail through direct `-Command`.

Mitigation:

- Add boundary tests.
- Implement tested stdin or temporary-file transport if required.
- Do not use `-EncodedCommand` blindly because it increases command length.

### Process-tree cleanup races

Risk: timeout resolves before descendants are killed.

Mitigation:

- Test parent/child processes explicitly.
- Use `taskkill /T /F` with argument arrays.
- Wait for process settlement and clean listeners.

### Exit-code ambiguity

Risk: PowerShell flattens or retains stale `$LASTEXITCODE`.

Mitigation:

- Use a fresh process per call.
- Keep a tested exit epilogue.
- Test native, cmdlet, and mixed command cases.

### Extension ordering

Risk: another extension re-enables or overrides `bash`.

Mitigation:

- Preserve unrelated tools.
- Document incompatibility with other shell adapters.
- Detect/report obvious competing `pwsh` or Bash overrides where possible without breaking valid extensions.
- Do not install the three researched adapters together.

### Scope creep

Risk: jobs, PTY, UI, and translation delay the reliable core.

Mitigation:

- Enforce the first-release out-of-scope list.
- Add advanced capabilities only after the definition of done is satisfied.

---

## 24. Recommended First Implementation Sequence

For the next chat, execute in this order:

1. Verify workspace and current versions.
2. Read current Pi docs completely.
3. Clone and verify upstream commit `305b1c6...`.
4. Create a working branch.
5. Preserve/add license and attribution before deleting upstream modules.
6. Remove advanced PTY/RPC dependencies from the core package.
7. Add tests around existing UTF-8, exit-code, and process handling before refactoring.
8. Extract configuration and runtime resolution modules.
9. Make foreground execution use the resolved absolute executable.
10. Remove unconditional execution-policy bypass and elevation probing.
11. Register `pwsh` while preserving dedicated tools.
12. Add `user_bash` interception.
13. Add focused unit tests after each module.
14. Run Windows integration tests.
15. Load from source in Pi.
16. Build and install a local tarball.
17. Update README/CHANGELOG to match actual behavior.
18. Stop before publishing and request explicit approval.

Do not attempt all later features in the first implementation turn.

---

## 25. Final Direction

Use `@4fu/pi-pwsh@0.6.2` as an audited architectural and code foundation, but produce a leaner native PowerShell core with these key improvements:

1. Route both model and manual shell commands through PowerShell.
2. Preserve Pi's efficient dedicated tools.
3. Use the verified absolute PowerShell executable.
4. Respect execution policy by default.
5. Remove automatic elevation behavior.
6. Exclude PTY/native dependencies from core.
7. Keep output bounded through Pi's built-in implementation.
8. Fail visibly and never silently fall back.

That is the approved implementation target.
