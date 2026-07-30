// Windows integration smoke tests for foreground exit-code fidelity.
import { spawnSync } from "node:child_process";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { buildPowerShellArguments, buildPowerShellSource } from "../src/powershell-source.ts";
import { resolvePowerShellRuntime } from "../src/runtime.ts";

if (process.platform !== "win32") {
	console.log("SKIP [exit-code] Windows-only");
	process.exit(0);
}

const runtime = resolvePowerShellRuntime(DEFAULT_CONFIG);
const cases = [
	["cmd /c exit 3", 3],
	["exit 7", 7],
	["Get-Date | Out-Null", 0],
	["Write-Output 'x'", 0],
	["Get-Item C:\\definitely-missing-pi-pwsh-native", 1],
	["cmd /c exit 0", 0],
	["Get-ChildItem `", 0],
	["Write-Output 'before-comment' # trailing comment", 0],
];

let pass = 0;
let fail = 0;
for (const [command, expected] of cases) {
	const result = spawnSync(runtime.executable, buildPowerShellArguments(DEFAULT_CONFIG), {
		stdio: ["pipe", "ignore", "ignore"],
		input: Buffer.from(buildPowerShellSource(command, DEFAULT_CONFIG), "utf8").toString("base64"),
	});
	const ok = result.status === expected;
	if (ok) pass++;
	else fail++;
	console.log(`${ok ? "PASS" : "FAIL"} [${command}] -> ${result.status} (expected ${expected})`);
}
console.log(`\n=== ${pass} passed, ${fail} failed ===`);
process.exit(fail > 0 ? 1 : 0);
