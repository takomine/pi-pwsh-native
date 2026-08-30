import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { resolvePowerShellRuntime, retryTransientSpawn, RuntimeError } from "../src/runtime.ts";

function config(overrides = {}) {
	return { ...DEFAULT_CONFIG, ...overrides };
}

function dependencies({ paths = [], existing = paths, versions = {} } = {}) {
	const existingSet = new Set(existing.map((path) => path.toLowerCase()));
	return {
		exists: (path) => existingSet.has(path.toLowerCase()),
		findOnPath: () => paths,
		probe: (path) => versions[path] ?? versions[path.toLowerCase()] ?? null,
	};
}

test("explicit valid PowerShell 7 path is selected", () => {
	const path = "C:\\Tools\\PowerShell\\pwsh.exe";
	const runtime = resolvePowerShellRuntime(
		config({ executable: path }),
		dependencies({ paths: ["C:\\Other\\pwsh.exe"], existing: [path], versions: { [path]: "7.6.4" } }),
	);
	assert.deepEqual(runtime, { executable: path, version: "7.6.4" });
});

test("invalid explicit path does not fall back", () => {
	const explicit = "C:\\Missing\\pwsh.exe";
	const fallback = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
	assert.throws(
		() => resolvePowerShellRuntime(
			config({ executable: explicit }),
			dependencies({ paths: [fallback], existing: [fallback], versions: { [fallback]: "7.6.4" } }),
		),
		(error) => error instanceof RuntimeError && error.message.includes(explicit) && !error.message.includes("PowerShell 7 or newer was not found"),
	);
});

test("auto mode selects the first valid PATH candidate", () => {
	const first = "C:\\Bad\\pwsh.exe";
	const second = "C:\\Good\\pwsh.exe";
	const runtime = resolvePowerShellRuntime(
		config(),
		dependencies({ paths: [first, second], existing: [first, second], versions: { [first]: "6.2.0", [second]: "7.4.1" } }),
	);
	assert.deepEqual(runtime, { executable: second, version: "7.4.1" });
});

test("PowerShell older than 7 is rejected with a useful error", () => {
	const path = "C:\\Legacy\\powershell.exe";
	assert.throws(
		() => resolvePowerShellRuntime(
			config({ executable: path }),
			dependencies({ paths: [], existing: [path], versions: { [path]: "5.1.22621.1" } }),
		),
		/PowerShell 5\.1\.22621\.1 is unsupported/,
	);
});

test("duplicate PATH candidates are probed once case-insensitively", () => {
	const path = "C:\\Tools\\pwsh.exe";
	let probes = 0;
	const runtime = resolvePowerShellRuntime(config(), {
		exists: () => true,
		findOnPath: () => [path, "c:\\tools\\PWSH.exe"],
		probe: () => {
			probes++;
			return "7.6.4";
		},
	});
	assert.equal(runtime.version, "7.6.4");
	assert.equal(probes, 1);
});

test("retryTransientSpawn retries a failed spawn once and returns the successful result", () => {
	const results = [
		{ error: new Error("spawnSync ETIMEDOUT"), status: null },
		{ error: undefined, status: 0 },
	];
	let calls = 0;
	const failedToSpawn = (result) => Boolean(result.error) || result.status !== 0;
	const outcome = retryTransientSpawn(
		() => results[calls++],
		failedToSpawn,
	);
	assert.equal(calls, 2);
	assert.equal(outcome, results[1]);
});

test("retryTransientSpawn does not retry a successful spawn", () => {
	let calls = 0;
	const outcome = retryTransientSpawn(
		() => {
			calls++;
			return { error: undefined, status: 0 };
		},
		(result) => Boolean(result.error) || result.status !== 0,
	);
	assert.equal(calls, 1);
	assert.equal(outcome.status, 0);
});

test("retryTransientSpawn returns the last result when every attempt fails", () => {
	let calls = 0;
	const failure = { error: new Error("ENOENT"), status: null };
	const outcome = retryTransientSpawn(
		() => {
			calls++;
			return { ...failure, call: calls };
		},
		(result) => Boolean(result.error),
	);
	assert.equal(calls, 2);
	assert.equal(outcome.call, 2);
});

test("retryTransientSpawn leaves deterministic failures unretried when the predicate declines", () => {
	let calls = 0;
	const outcome = retryTransientSpawn(
		() => {
			calls++;
			return { error: undefined, status: 0, stdout: "garbage" };
		},
		() => false,
	);
	assert.equal(calls, 1);
	assert.equal(outcome.stdout, "garbage");
});
