import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { checkAllowedPaths, type AllowedPathsResult } from './allowed-paths.ts';
import { readTicket } from './ticket.ts';

export type Limits = { timeoutMs: number; outputBytes: number };

// Chosen starting values, not measured ones.
export const DEFAULT_LIMITS: Limits = { timeoutMs: 10 * 60 * 1000, outputBytes: 64 * 1024 };

export type CommandCheck = {
  command: string;
  status: 'pass' | 'fail' | 'not_run';
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  output: string;
  truncated: boolean;
};

export type Verdict = {
  result: 'pass' | 'fail' | 'error';
  /** Only when result is "error". */
  error?: string;
  commit: string | null;
  base: string | null;
  checks: {
    allowedPaths: AllowedPathsResult | { status: 'not_run' };
    commands: CommandCheck[];
  };
};

type CommandRun = Omit<CommandCheck, 'command' | 'status'>;

// How long to wait for the output of a process that left the group of the command.
const OUTPUT_WAIT_MS = 1000;

const execute = promisify(execFile);

async function git(folder: string, args: string[]): Promise<string> {
  const { stdout } = await execute('git', args, { cwd: folder, maxBuffer: 64 * 1024 * 1024 });
  return stdout.replace(/\n$/, '');
}

/** Keeps the last `limit` bytes of what is added. */
function tail(limit: number) {
  let chunks: Buffer[] = [];
  let kept = 0;
  let total = 0;
  return {
    add(chunk: Buffer): void {
      chunks.push(chunk);
      kept += chunk.length;
      total += chunk.length;
      while (chunks.length > 0 && kept - chunks[0]!.length >= limit) {
        kept -= chunks.shift()!.length;
      }
    },
    read(): { output: string; truncated: boolean } {
      const all = Buffer.concat(chunks);
      let start = Math.max(0, all.length - limit);
      const truncated = total > limit;
      // Do not start in the middle of a UTF-8 letter.
      while (truncated && start < all.length && (all[start]! & 0xc0) === 0x80) start += 1;
      return { output: all.subarray(start).toString('utf8'), truncated };
    },
  };
}

function runCommand(command: string, folder: string, limits: Limits): Promise<CommandRun> {
  return new Promise((resolve, reject) => {
    // detached puts the command in its own process group, so all of it can be killed.
    const child = spawn(command, {
      cwd: folder,
      shell: true,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const output = tail(limits.outputBytes);
    child.stdout.on('data', output.add);
    child.stderr.on('data', output.add);

    const killGroup = (): void => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Every process of the group has already ended.
      }
    };

    // The group does not get the signals of flow, so pass an interrupt on.
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
    const interrupt = (signal: NodeJS.Signals): void => {
      killGroup();
      stopListening();
      process.kill(process.pid, signal);
    };
    const stopListening = (): void => {
      for (const signal of signals) process.removeListener(signal, interrupt);
    };
    for (const signal of signals) process.on(signal, interrupt);

    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, limits.timeoutMs);
    let wait: NodeJS.Timeout | undefined;

    child.on('error', (error) => {
      clearTimeout(limit);
      stopListening();
      reject(error);
    });
    child.on('exit', () => {
      clearTimeout(limit);
      killGroup();
      wait = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, OUTPUT_WAIT_MS);
    });
    child.on('close', (exitCode, signal) => {
      clearTimeout(wait);
      stopListening();
      resolve({ exitCode, signal, timedOut, ...output.read() });
    });
  });
}

function notRun(command: string): CommandCheck {
  return {
    command,
    status: 'not_run',
    exitCode: null,
    signal: null,
    timedOut: false,
    output: '',
    truncated: false,
  };
}

/** Runs the checks of a ticket on the last commit of the repository that holds `folder`. */
export async function verify(
  ticketFile: string,
  base: string,
  folder: string,
  limits: Limits = DEFAULT_LIMITS,
): Promise<Verdict> {
  const verdict: Verdict = {
    result: 'error',
    commit: null,
    base: null,
    checks: { allowedPaths: { status: 'not_run' }, commands: [] },
  };
  const errorVerdict = (message: string): Verdict => ({ ...verdict, result: 'error', error: message });

  const read = await readTicket(ticketFile);
  if (!read.ok) return errorVerdict(read.error.message);
  const { ticket } = read;
  const { checks } = verdict;
  checks.commands = ticket.verify_commands.map(notRun);

  let root: string;
  try {
    root = await git(folder, ['rev-parse', '--show-toplevel']);
    // The option stops a user setting from hiding untracked files.
    if ((await git(root, ['status', '--porcelain', '--untracked-files=normal'])) !== '') {
      return errorVerdict('There are uncommitted changes');
    }
    verdict.commit = await git(root, ['rev-parse', '--verify', 'HEAD']);
  } catch (error) {
    return errorVerdict(`Cannot check the repository: ${(error as Error).message.trim()}`);
  }

  try {
    const args = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`];
    verdict.base = await git(root, args);
  } catch {
    return errorVerdict(`Base commit not found: ${base}`);
  }

  checks.allowedPaths = await checkAllowedPaths(ticket, verdict.base, root);
  if (checks.allowedPaths.status === 'error') return errorVerdict(checks.allowedPaths.message);

  let failed = checks.allowedPaths.status === 'fail';
  for (const [index, command] of ticket.verify_commands.entries()) {
    let run: CommandRun;
    try {
      run = await runCommand(command, root, limits);
    } catch (error) {
      return errorVerdict(`Cannot run a verify command: ${(error as Error).message}`);
    }
    const passed = run.exitCode === 0 && !run.timedOut;
    checks.commands[index] = { command, status: passed ? 'pass' : 'fail', ...run };
    if (!passed) {
      failed = true;
      break;
    }
  }

  return { ...verdict, result: failed ? 'fail' : 'pass' };
}
