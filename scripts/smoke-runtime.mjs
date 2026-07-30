// Windows integration smoke tests for UTF-8 and environment behavior.
import { spawnSync } from "node:child_process";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { createRuntimeEnvironment } from "../src/operations.ts";
import { buildPowerShellArguments, buildPowerShellSource } from "../src/powershell-source.ts";
import { resolvePowerShellRuntime } from "../src/runtime.ts";

if (process.platform !== "win32") {
	console.log("SKIP [runtime] Windows-only");
	process.exit(0);
}

const runtime = resolvePowerShellRuntime(DEFAULT_CONFIG);
const PYTHON_DEFAULTS = {
	PYTHONIOENCODING: "utf-8",
	PYTHONUTF8: "1",
	PYTHONUNBUFFERED: "1",
};

function withoutEnvKeys(env, names) {
	const blocked = new Set(names.map((name) => name.toUpperCase()));
	return Object.fromEntries(Object.entries(env).filter(([name]) => !blocked.has(name.toUpperCase())));
}
function getEnv(env, name) {
	const match = Object.keys(env).find((key) => key.toUpperCase() === name.toUpperCase());
	return match === undefined ? undefined : env[match];
}
function run(command, env) {
	return spawnSync(runtime.executable, buildPowerShellArguments(DEFAULT_CONFIG), {
		encoding: "utf8",
		env,
		input: Buffer.from(buildPowerShellSource(command, DEFAULT_CONFIG), "utf8").toString("base64"),
	});
}

let pass = 0;
let fail = 0;
function check(label, condition, detail = "") {
	if (condition) {
		pass++;
		console.log(`PASS [${label}]`);
	} else {
		fail++;
		console.log(`FAIL [${label}] ${detail}`);
	}
}

const cleanBase = withoutEnvKeys(process.env, Object.keys(PYTHON_DEFAULTS));
const runtimeEnv = createRuntimeEnvironment(DEFAULT_CONFIG, cleanBase);
for (const [name, expected] of Object.entries(PYTHON_DEFAULTS)) {
	check(`default-${name.toLowerCase()}`, getEnv(runtimeEnv, name) === expected, `got ${getEnv(runtimeEnv, name)}`);
}

const explicitEnv = createRuntimeEnvironment(DEFAULT_CONFIG, { ...cleanBase, PYTHONUTF8: "0" });
check("preserve-explicit-python-env", getEnv(explicitEnv, "PYTHONUTF8") === "0");

const envResult = run(
	`node -e "console.log([process.env.PYTHONIOENCODING, process.env.PYTHONUTF8, process.env.PYTHONUNBUFFERED].join('|'))"`,
	runtimeEnv,
);
check(
	"runtime-env-reaches-native-child",
	envResult.status === 0 && envResult.stdout.trim() === "utf-8|1|1",
	`${envResult.stdout}${envResult.stderr}`.trim(),
);

const stdinResult = run(
	`'中文' | node -e "const chunks=[]; process.stdin.on('data',d=>chunks.push(d)); process.stdin.on('end',()=>console.log(Buffer.concat(chunks).toString('hex')))"`,
	runtimeEnv,
);
const stdinHex = stdinResult.stdout.trim();
check(
	"native-stdin-utf8-without-bom",
	stdinResult.status === 0 && stdinHex.startsWith("e4b8ad") && !stdinHex.startsWith("efbbbf"),
	stdinHex || stdinResult.stderr.trim(),
);

const errorResult = run("Write-Error 'plain-error'", runtimeEnv);
const errorOutput = `${errorResult.stdout}${errorResult.stderr}`;
check(
	"powershell-errors-are-plain-text",
	errorResult.status === 1 && errorOutput.includes("plain-error") && !errorOutput.includes("\u001b["),
	JSON.stringify(errorOutput),
);

const unicodeResult = run("Write-Output '中文 ✓ 🚀'", runtimeEnv);
check(
	"unicode-round-trip",
	unicodeResult.status === 0 && unicodeResult.stdout.trim() === "中文 ✓ 🚀",
	`${unicodeResult.stdout}${unicodeResult.stderr}`.trim(),
);

console.log(`\nPowerShell ${runtime.version}: ${runtime.executable}`);
console.log(`=== ${pass} passed, ${fail} failed ===`);
process.exit(fail > 0 ? 1 : 0);
