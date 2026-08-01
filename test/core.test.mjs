import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CONFIG } from "../src/config.ts";
import {
	createPromptGuidelines,
	PWSH_TOOL_DESCRIPTION,
	selectActiveTools,
} from "../src/index.ts";
import { createRuntimeEnvironment } from "../src/operations.ts";
import { buildPowerShellArguments, buildPowerShellSource, EXIT_EPILOGUE, SOURCE_BOOTSTRAP } from "../src/powershell-source.ts";

function config(overrides = {}) {
	return { ...DEFAULT_CONFIG, ...overrides };
}

test("tool selection removes bash, adds pwsh once, and preserves dedicated tools", () => {
	const result = selectActiveTools(["read", "bash", "ls", "find", "grep", "other", "pwsh", "pwsh"], true, true);
	assert.deepEqual(result, ["read", "ls", "find", "grep", "other", "pwsh"]);
});

test("tool selection can explicitly disable discovery tools", () => {
	const result = selectActiveTools(["read", "bash", "ls", "find", "grep", "other"], false, true);
	assert.deepEqual(result, ["read", "other", "pwsh"]);
});

test("unavailable runtime leaves no shell tool", () => {
	const result = selectActiveTools(["read", "bash", "pwsh", "grep"], true, false);
	assert.deepEqual(result, ["read", "grep"]);
});

test("model-facing shell metadata stays within its prompt budget", () => {
	const guidelines = createPromptGuidelines(config());
	assert.ok(PWSH_TOOL_DESCRIPTION.length <= 180);
	assert.ok(guidelines.join("\n").length <= 400);
	assert.doesNotMatch(PWSH_TOOL_DESCRIPTION, /pwsh\.exe|Program Files|WindowsApps/i);
	for (const guideline of guidelines) assert.match(guideline, /pwsh/i);
});

test("PowerShell arguments omit profile and execution-policy override by default", () => {
	assert.deepEqual(buildPowerShellArguments(config()), ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", SOURCE_BOOTSTRAP]);
});

test("PowerShell arguments include only explicitly configured profile and policy behavior", () => {
	assert.deepEqual(
		buildPowerShellArguments(config({ loadProfile: true, executionPolicy: "RemoteSigned" })),
		["-NoLogo", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned", "-Command", SOURCE_BOOTSTRAP],
	);
});

test("source enables strict behavior only when configured", () => {
	assert.doesNotMatch(buildPowerShellSource("Get-Date", config()), /ErrorActionPreference/);
	assert.match(buildPowerShellSource("Get-Date", config({ strictMode: true })), /ErrorActionPreference = 'Stop'/);
});

test("exit epilogue begins on a new line with a command separator", () => {
	assert.ok(EXIT_EPILOGUE.startsWith("\n; "));
	assert.match(buildPowerShellSource("Write-Output ok # trailing", config()), /# trailing\n; /);
});

test("runtime environment adds defaults without replacing existing values", () => {
	const env = createRuntimeEnvironment(config(), {
		Path: "example",
		pythonutf8: "0",
		PYTHONUNBUFFERED: "0",
	});
	assert.equal(env.pythonutf8, "0");
	assert.equal(env.PYTHONUNBUFFERED, "0");
	assert.equal(env.PYTHONIOENCODING, "utf-8");
	assert.equal(env.Path, "example");
});

test("runtime environment defaults can be disabled", () => {
	const env = createRuntimeEnvironment(config({ pythonUtf8: false, pythonUnbuffered: false }), {});
	assert.equal(env.PYTHONUTF8, undefined);
	assert.equal(env.PYTHONIOENCODING, undefined);
	assert.equal(env.PYTHONUNBUFFERED, undefined);
});
