import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CONFIG_FILE_NAME, ConfigError, DEFAULT_CONFIG, loadConfig } from "../src/config.ts";

function fixture() {
	const agentDir = mkdtempSync(join(tmpdir(), "pi-pwsh-native-config-"));
	return {
		agentDir,
		path: join(agentDir, CONFIG_FILE_NAME),
		close: () => rmSync(agentDir, { recursive: true, force: true }),
	};
}

test("missing configuration uses defaults", () => {
	const f = fixture();
	try {
		assert.deepEqual(loadConfig({ agentDir: f.agentDir, env: {} }).config, DEFAULT_CONFIG);
	} finally {
		f.close();
	}
});

test("file values load and environment values override them", () => {
	const f = fixture();
	try {
		writeFileSync(f.path, JSON.stringify({ loadProfile: true, strictMode: false, executionPolicy: "RemoteSigned" }));
		const loaded = loadConfig({
			agentDir: f.agentDir,
			env: { PI_PWSH_NATIVE_STRICT: "yes", PI_PWSH_NATIVE_LOAD_PROFILE: "0" },
		}).config;
		assert.equal(loaded.loadProfile, false);
		assert.equal(loaded.strictMode, true);
		assert.equal(loaded.executionPolicy, "RemoteSigned");
	} finally {
		f.close();
	}
});

test("configuration rejects unknown fields", () => {
	const f = fixture();
	try {
		writeFileSync(f.path, JSON.stringify({ typoSetting: true }));
		assert.throws(
			() => loadConfig({ agentDir: f.agentDir, env: {} }),
			(error) => error instanceof ConfigError && error.message.includes("typoSetting") && error.message.includes(f.path),
		);
	} finally {
		f.close();
	}
});

test("environment booleans are strict", () => {
	const f = fixture();
	try {
		assert.throws(
			() => loadConfig({ agentDir: f.agentDir, env: { PI_PWSH_NATIVE_STRICT: "sometimes" } }),
			/PI_PWSH_NATIVE_STRICT.*must be a boolean/,
		);
	} finally {
		f.close();
	}
});

test("explicit executable must be an absolute Windows path", () => {
	const f = fixture();
	try {
		writeFileSync(f.path, JSON.stringify({ executable: "pwsh.exe" }));
		assert.throws(() => loadConfig({ agentDir: f.agentDir, env: {} }), /absolute Windows path/);
		writeFileSync(f.path, JSON.stringify({ executable: "C:\\Tools\\pwsh.exe" }));
		assert.equal(loadConfig({ agentDir: f.agentDir, env: {} }).config.executable, "C:\\Tools\\pwsh.exe");
	} finally {
		f.close();
	}
});

test("execution policy is normalized and validated", () => {
	const f = fixture();
	try {
		writeFileSync(f.path, JSON.stringify({ executionPolicy: "remotesigned" }));
		assert.equal(loadConfig({ agentDir: f.agentDir, env: {} }).config.executionPolicy, "RemoteSigned");
		writeFileSync(f.path, JSON.stringify({ executionPolicy: "Anything" }));
		assert.throws(() => loadConfig({ agentDir: f.agentDir, env: {} }), /unsupported executionPolicy/);
	} finally {
		f.close();
	}
});
