import { Platform } from "obsidian";

/** Minimal structural types for the Node APIs we touch, so the bundle stays free of node typings at runtime. */
interface NodeChildProcess {
	stdout: { on(event: "data", cb: (chunk: { toString(): string }) => void): void } | null;
	stderr: { on(event: "data", cb: (chunk: { toString(): string }) => void): void } | null;
	on(event: string, cb: (...args: never[]) => void): void;
	kill(signal?: string): void;
	pid?: number;
}

interface NodeProcessModule {
	env: Record<string, string | undefined>;
	kill(pid: number, signal?: string): void;
}

export interface RunOutcome {
	/** null when the process could not be started at all. */
	code: number | null;
	signal: string | null;
	durationMs: number;
	timedOut: boolean;
	started: boolean;
	error?: string;
}

export interface RunHandle {
	stop(): void;
	done: Promise<RunOutcome>;
}

export type ChunkHandler = (stream: "out" | "err", text: string) => void;

function nodeRequire(id: string): unknown {
	const globals = globalThis as unknown as { require?: (name: string) => unknown };
	const fromWindow = (window as unknown as { require?: (name: string) => unknown }).require;
	const req = fromWindow ?? globals.require;
	if (typeof req !== "function") {
		throw new Error("Node runtime is unavailable");
	}
	return req(id);
}

export function canExecute(): boolean {
	if (!Platform.isDesktopApp) return false;
	try {
		nodeRequire("child_process");
		return true;
	} catch {
		return false;
	}
}

/**
 * Split a command template into argv, honouring single and double quotes, then
 * substitute `{file}`, `{name}` and `{dir}` inside each token. No shell is
 * involved, so a path with spaces or `$` needs no escaping.
 */
export function buildArgv(template: string, file: string, name: string, dir: string): string[] {
	const tokens: string[] = [];
	let current = "";
	let quote: string | null = null;
	let started = false;

	for (const char of template) {
		if (quote) {
			if (char === quote) quote = null;
			else current += char;
			continue;
		}
		if (char === '"' || char === "'") {
			quote = char;
			started = true;
			continue;
		}
		if (/\s/.test(char)) {
			if (current.length > 0 || started) {
				tokens.push(current);
				current = "";
				started = false;
			}
			continue;
		}
		current += char;
	}
	if (current.length > 0 || started) tokens.push(current);

	return tokens.map((token) =>
		token
			.split("{file}").join(file)
			.split("{name}").join(name)
			.split("{dir}").join(dir),
	);
}

export function runScript(options: {
	template: string;
	filePath: string;
	fileName: string;
	cwd: string;
	timeoutSeconds: number;
	onChunk: ChunkHandler;
}): RunHandle {
	const { template, filePath, fileName, cwd, timeoutSeconds, onChunk } = options;
	const startedAt = Date.now();

	let child: NodeChildProcess | null = null;
	let timer: number | null = null;
	let timedOut = false;
	let finished = false;
	let resolveDone: (outcome: RunOutcome) => void = () => undefined;

	const done = new Promise<RunOutcome>((resolve) => {
		resolveDone = resolve;
	});

	const finish = (outcome: RunOutcome): void => {
		if (finished) return;
		finished = true;
		if (timer !== null) window.clearTimeout(timer);
		resolveDone(outcome);
	};

	const killTree = (): void => {
		if (!child) return;
		try {
			const proc = nodeRequire("process") as NodeProcessModule;
			const cp = nodeRequire("child_process") as { exec(command: string): void };
			if (Platform.isWin) {
				if (child.pid) cp.exec(`taskkill /pid ${child.pid} /T /F`);
				return;
			}
			if (child.pid) {
				try {
					proc.kill(-child.pid, "SIGKILL");
					return;
				} catch {
					/* fall through to a plain kill */
				}
			}
			child.kill("SIGKILL");
		} catch {
			try {
				child.kill("SIGKILL");
			} catch {
				/* already gone */
			}
		}
	};

	const argv = buildArgv(template, filePath, fileName, cwd);
	if (argv.length === 0) {
		finish({
			code: null,
			signal: null,
			durationMs: 0,
			timedOut: false,
			started: false,
			error: "Empty command template",
		});
		return { stop: () => undefined, done };
	}

	try {
		const cp = nodeRequire("child_process") as {
			spawn(command: string, args: string[], options: Record<string, unknown>): NodeChildProcess;
		};
		const proc = nodeRequire("process") as NodeProcessModule;
		const command = argv[0];
		const args = argv.slice(1);

		child = cp.spawn(command, args, {
			cwd,
			env: {
				...proc.env,
				PYTHONUNBUFFERED: "1",
				PYTHONIOENCODING: "utf-8",
				FORCE_COLOR: "0",
				NO_COLOR: "1",
			},
			// A process group lets us kill `go run` and friends together with their children.
			detached: !Platform.isWin,
			windowsHide: true,
		});

		child.stdout?.on("data", (chunk) => onChunk("out", chunk.toString()));
		child.stderr?.on("data", (chunk) => onChunk("err", chunk.toString()));

		child.on("error", ((error: Error) => {
			onChunk("err", `${error.message}\n`);
			finish({
				code: null,
				signal: null,
				durationMs: Date.now() - startedAt,
				timedOut: false,
				started: false,
				error: error.message,
			});
		}) as never);

		child.on("close", ((code: number | null, signal: string | null) => {
			finish({
				code,
				signal,
				durationMs: Date.now() - startedAt,
				timedOut,
				started: true,
			});
		}) as never);

		if (timeoutSeconds > 0) {
			timer = window.setTimeout(() => {
				timedOut = true;
				onChunk("err", `\n[timeout] killed after ${timeoutSeconds}s\n`);
				killTree();
			}, timeoutSeconds * 1000);
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		onChunk("err", `${message}\n`);
		finish({
			code: null,
			signal: null,
			durationMs: Date.now() - startedAt,
			timedOut: false,
			started: false,
			error: message,
		});
	}

	return {
		stop: () => {
			if (finished) return;
			onChunk("err", "\n[stopped]\n");
			killTree();
		},
		done,
	};
}