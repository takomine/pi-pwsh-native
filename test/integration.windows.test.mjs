import assert from "node:assert/strict";
import { existsSync, mkdtempSync, realpathSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import piPwshNative from "../src/index.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { createPowerShellOperations } from "../src/operations.ts";
import { resolvePowerShellRuntime } from "../src/runtime.ts";

const windowsTest = process.platform === "win32" ? test : test.skip;

async function execute(command, { cwd = process.cwd(), timeout, env = process.env, signal } = {}) {
	const runtime = resolvePowerShellRuntime(DEFAULT_CONFIG);
	const operations = createPowerShellOperations(runtime, DEFAULT_CONFIG);
	let output = "";
	const result = await operations.exec(command, cwd, {
		onData: (data) => {
			output += data.toString("utf8");
		},
		timeout,
		env,
		signal,
	});
	return { ...result, output };
}

windowsTest("extension lifecycle replaces bash, preserves dedicated tools, and intercepts user commands", async () => {
	const handlers = new Map();
	const registered = new Map();
	let active = ["read", "write", "edit", "bash", "ls", "find", "grep", "other"];
	const notifications = [];
	const pi = {
		on(name, handler) {
			handlers.set(name, handler);
		},
		registerTool(tool) {
			registered.set(tool.name, tool);
			if (!active.includes(tool.name)) active.push(tool.name);
		},
		getActiveTools() {
			return [...active];
		},
		setActiveTools(names) {
			active = [...names];
		},
	};
	piPwshNative(pi);
	await handlers.get("session_start")({}, {
		cwd: process.cwd(),
		ui: { notify: (...args) => notifications.push(args) },
	});
	assert.ok(registered.has("pwsh"));
	assert.equal(registered.get("pwsh").label, "pwsh");
	assert.doesNotMatch(registered.get("pwsh").description, /Execute a bash command/);
	assert.equal(active.includes("bash"), false);
	for (const name of ["pwsh", "read", "write", "edit", "ls", "find", "grep", "other"]) {
		assert.equal(active.includes(name), true, `${name} should remain active`);
	}
	assert.equal(notifications.length, 0);
	const interception = handlers.get("user_bash")({ command: "Get-Date" }, { cwd: process.cwd() });
	assert.equal(typeof interception.operations.exec, "function");

	const tool = registered.get("pwsh");
	const context = {
		sessionManager: {
			getSessionId: () => "integration-session",
			getSessionFile: () => undefined,
		},
		model: { provider: "integration-provider", id: "integration-model" },
		thinkingLevel: "medium",
	};
	const metadataResult = await tool.execute(
		"metadata",
		{ command: "[Console]::Write($env:PI_MODEL)" },
		undefined,
		undefined,
		context,
	);
	assert.equal(metadataResult.content[0].text, "integration-model");

	const largeResult = await tool.execute(
		"truncation",
		{ command: "[Console]::Write('x' * 60000)" },
		undefined,
		undefined,
		context,
	);
	assert.equal(largeResult.details.truncation.truncated, true);
	assert.ok(largeResult.details.fullOutputPath);
	assert.equal(existsSync(largeResult.details.fullOutputPath), true);
	unlinkSync(largeResult.details.fullOutputPath);
});

windowsTest("executes Unicode and multiline PowerShell through stdin", async () => {
	const result = await execute("$value = '中文 ✓ 🚀'\nWrite-Output $value");
	assert.equal(result.exitCode, 0);
	assert.equal(result.output.trim(), "中文 ✓ 🚀");
});

windowsTest("preserves a final native command's exit code", async () => {
	const result = await execute("cmd /c exit 7");
	assert.equal(result.exitCode, 7);
});

windowsTest("a successful final command overrides a stale native failure", async () => {
	const result = await execute("cmd /c exit 7; Write-Output recovered");
	assert.equal(result.exitCode, 0);
	assert.equal(result.output.trim(), "recovered");
});

windowsTest("a final cmdlet failure overrides a stale native success", async () => {
	const result = await execute("cmd /c exit 0; Get-Item C:\\definitely-missing-pi-pwsh-native");
	assert.equal(result.exitCode, 1);
	assert.match(result.output, /definitely-missing-pi-pwsh-native/);
});

windowsTest("maps a cmdlet failure to exit code 1", async () => {
	const result = await execute("Get-Item C:\\definitely-missing-pi-pwsh-native");
	assert.equal(result.exitCode, 1);
	assert.match(result.output, /definitely-missing-pi-pwsh-native/);
});

windowsTest("uses the requested working directory even when it contains spaces", async () => {
	const cwd = mkdtempSync(join(tmpdir(), "pi pwsh native "));
	try {
		const result = await execute("[Console]::Write((Get-Location).Path)", { cwd });
		assert.equal(result.exitCode, 0);
		assert.equal(result.output, realpathSync.native(cwd));
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

windowsTest("passes supplied Pi session environment to commands", async () => {
	const result = await execute("[Console]::Write($env:PI_MODEL)", {
		env: { ...process.env, PI_MODEL: "integration-model" },
	});
	assert.equal(result.exitCode, 0);
	assert.equal(result.output, "integration-model");
});

windowsTest("runs Windows command shims such as npm.cmd without cmd fallback", async () => {
	const result = await execute("npm --version");
	assert.equal(result.exitCode, 0);
	assert.match(result.output.trim(), /^\d+\.\d+\.\d+/);
});

windowsTest("runs installed native tools without shell fallback", async (t) => {
	for (const [name, pattern, required] of [
		["git", /^git version /, true],
		["rg", /^ripgrep /, false],
		["fd", /^fd /, false],
	]) {
		const probe = await execute(`if (Get-Command '${name}' -ErrorAction SilentlyContinue) { exit 0 } else { exit 127 }`);
		if (probe.exitCode === 127 && !required) {
			t.diagnostic(`${name} is not installed on this runner; optional native-tool check skipped`);
			continue;
		}
		assert.equal(probe.exitCode, 0, `${name} should be installed`);
		const result = await execute(`${name} --version`);
		assert.equal(result.exitCode, 0, `${name} --version: ${result.output}`);
		assert.match(result.output.trim(), pattern);
	}
});

windowsTest("stdin transport supports commands beyond the Windows command-line limit", async () => {
	const payload = "x".repeat(40_000);
	const result = await execute(`[Console]::Write(('${payload}').Length)`);
	assert.equal(result.exitCode, 0);
	assert.equal(result.output, "40000");
});

windowsTest("timeout terminates a running PowerShell command", async () => {
	await assert.rejects(() => execute("Start-Sleep -Seconds 30", { timeout: 0.2 }), /timeout:0\.2/);
});
