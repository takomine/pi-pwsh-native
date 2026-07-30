import {
	createBashToolDefinition,
	getAgentDir,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { loadConfig, type PwshNativeConfig } from "./config.ts";
import { createPowerShellOperations } from "./operations.ts";
import { resolvePowerShellRuntime, type PowerShellRuntime } from "./runtime.ts";

const DISCOVERY_TOOLS = ["ls", "find", "grep"] as const;

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function selectActiveTools(
	activeTools: readonly string[],
	preserveDiscoveryTools: boolean,
	pwshAvailable: boolean,
): string[] {
	const disabled = new Set<string>(["bash", "pwsh"]);
	if (!preserveDiscoveryTools) {
		for (const name of DISCOVERY_TOOLS) disabled.add(name);
	}
	const selected = activeTools.filter((name) => !disabled.has(name));
	if (pwshAvailable) selected.push("pwsh");
	return [...new Set(selected)];
}

function toolDescription(runtime: PowerShellRuntime, config: PwshNativeConfig): string {
	const elevation = config.elevationGuidance
		? " Elevation guidance is enabled, but elevate only after an explicit user request."
		: " Do not elevate unless the user explicitly requests it.";
	return `Execute a native PowerShell 7 command on Windows with PowerShell ${runtime.version} (${runtime.executable}). Returns stdout and stderr. Output is truncated to the last 2000 lines or 50KB, whichever is reached first; full truncated output is saved to a temporary file. Commands have no default timeout; set timeout in seconds when needed.${elevation}`;
}

function unavailableUserCommand(reason: string) {
	return {
		result: {
			output: `pi-pwsh-native is unavailable: ${reason}`,
			exitCode: 1,
			cancelled: false,
			truncated: false,
		},
	};
}

export default function piPwshNative(pi: ExtensionAPI): void {
	if (process.platform !== "win32") {
		pi.on("session_start", (_event, ctx) => {
			ctx.ui.notify("pi-pwsh-native is Windows-only; no tools were changed.", "warning");
		});
		return;
	}

	let config: PwshNativeConfig | undefined;
	let runtime: PowerShellRuntime | undefined;
	let setupError: string | undefined;
	try {
		config = loadConfig({ agentDir: getAgentDir() }).config;
		runtime = resolvePowerShellRuntime(config);
	} catch (error) {
		setupError = errorMessage(error);
	}

	if (setupError || !config || !runtime) {
		const reason = setupError ?? "unknown setup failure";
		pi.on("session_start", (_event, ctx) => {
			pi.setActiveTools(selectActiveTools(pi.getActiveTools(), true, false));
			ctx.ui.notify(`pi-pwsh-native: ${reason} Bash was disabled; no shell fallback was activated.`, "error");
		});
		pi.on("user_bash", () => unavailableUserCommand(reason));
		return;
	}

	const resolvedConfig = config;
	const resolvedRuntime = runtime;
	const operations = createPowerShellOperations(resolvedRuntime, resolvedConfig);

	pi.on("session_start", (_event, ctx) => {
		const definition = createBashToolDefinition(ctx.cwd, { operations });
		pi.registerTool({
			...definition,
			name: "pwsh",
			label: "pwsh",
			description: toolDescription(resolvedRuntime, resolvedConfig),
			promptSnippet: "Execute native PowerShell 7 commands on Windows",
			promptGuidelines: [
				"Use pwsh only when a shell is needed; write native PowerShell syntax and avoid Bash-only syntax or implicit Bash translation.",
				"Prefer read, write, edit, ls, find, and grep over pwsh when a dedicated tool can complete the task more directly.",
				"In pwsh, use $env:NAME for environment variables; single quotes are literal, double quotes interpolate, and the backtick is the escape character.",
				"Prefer bounded rg or fd commands for repository search; tightly bound recursive Get-ChildItem and Select-String operations.",
				"Do not elevate pwsh commands unless the user explicitly requests elevation.",
				"Inspect PI_* environment variables in pwsh when current Pi model or session metadata is needed.",
			],
		});
		pi.setActiveTools(
			selectActiveTools(pi.getActiveTools(), resolvedConfig.preserveDiscoveryTools, true),
		);
	});

	if (resolvedConfig.replaceUserBash) {
		pi.on("user_bash", () => ({ operations }));
	}
}
