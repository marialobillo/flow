import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { DEFAULT_LIMITS, verify, type Limits } from '../src/verify.ts';

let dir: string;
let repo: string;
let base: string;

// The user's own git settings must not change how the test repository is built.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

function git(...args: string[]): string {
  const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
  return execFileSync('git', [...identity, ...args], { cwd: repo, env, encoding: 'utf8' }).trim();
}

async function write(file: string, content = `content of ${file}\n`): Promise<void> {
  const full = path.join(repo, file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, content);
}

async function commitFiles(...files: string[]): Promise<void> {
  for (const file of files) await write(file);
  git('add', '--all');
  git('commit', '--quiet', '--message', 'change');
}

/** The ticket is kept outside the repository, so it is not an uncommitted change. */
async function ticket(...commands: string[]): Promise<string> {
  const file = path.join(dir, 'ticket.md');
  const fields = { title: 'x', allowed_paths: ['src/'], verify_commands: commands };
  await writeFile(file, `---\n${JSON.stringify(fields)}\n---\n`);
  return file;
}

async function run(commands: string[], limits: Partial<Limits> = {}) {
  return verify(await ticket(...commands), base, repo, { ...DEFAULT_LIMITS, ...limits });
}

beforeEach(async () => {
  dir = await realpath(await mkdtemp(path.join(tmpdir(), 'flow-verify-')));
  repo = path.join(dir, 'repo');
  await mkdir(repo);
  git('init', '--quiet');
  await write('.gitignore', 'ignored/\n');
  await commitFiles('README.md');
  base = git('rev-parse', 'HEAD');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('verify commands', () => {
  test('run in ticket order, with exit code and both outputs', async () => {
    const verdict = await run(['echo one; echo two >&2', 'echo three']);
    assert.deepEqual(
      verdict.checks.commands.map(({ status, exitCode, output }) => [status, exitCode, output]),
      [
        ['pass', 0, 'one\ntwo\n'],
        ['pass', 0, 'three\n'],
      ],
    );
  });

  test('run in the root folder when started in a subfolder', async () => {
    await commitFiles('src/a.ts');
    const verdict = await verify(await ticket('pwd'), base, path.join(repo, 'src'));
    assert.equal(verdict.checks.commands[0]?.output, `${repo}\n`);
  });

  test('get end of input', async () => {
    const verdict = await run(['cat'], { timeoutMs: 5000 });
    assert.equal(verdict.result, 'pass');
  });

  test('stop at the first failure', async () => {
    const marker = path.join(dir, 'third-ran');
    const verdict = await run(['true', 'exit 1', `touch "${marker}"`]);
    assert.equal(verdict.result, 'fail');
    assert.deepEqual(
      verdict.checks.commands.map(({ status, exitCode }) => [status, exitCode]),
      [
        ['pass', 0],
        ['fail', 1],
        ['not_run', null],
      ],
    );
    assert.equal(existsSync(marker), false);
  });

  test('unknown command fails with the exit code of the shell', async () => {
    const verdict = await run(['flow-no-such-command']);
    assert.equal(verdict.checks.commands[0]?.status, 'fail');
    assert.equal(verdict.checks.commands[0]?.exitCode, 127);
  });
});

describe('time limit', () => {
  test('stops the command and its child processes', async () => {
    const marker = path.join(dir, 'child-survived');
    const command = `(sleep 1; touch "${marker}") & echo started; sleep 30`;
    const verdict = await run([command, 'true'], { timeoutMs: 300 });
    assert.equal(verdict.result, 'fail');
    const [first, second] = verdict.checks.commands;
    assert.equal(first?.status, 'fail');
    assert.equal(first?.timedOut, true);
    assert.equal(first?.output, 'started\n');
    assert.equal(second?.status, 'not_run');
    await sleep(1200);
    assert.equal(existsSync(marker), false);
  });

  test('a process left in the background is stopped and the run goes on', async () => {
    const marker = path.join(dir, 'child-survived');
    const verdict = await run([`(sleep 1; touch "${marker}") & true`, 'true']);
    assert.equal(verdict.result, 'pass');
    await sleep(1200);
    assert.equal(existsSync(marker), false);
  });
});

describe('long output', () => {
  test('keeps the end and is marked as cut', async () => {
    const verdict = await run(["printf 'first\\n'; seq 1 1000; echo last"], { outputBytes: 14 });
    assert.equal(verdict.checks.commands[0]?.output, '999\n1000\nlast\n');
    assert.equal(verdict.checks.commands[0]?.truncated, true);
  });

  test('does not start in the middle of a letter', async () => {
    const verdict = await run(["printf 'ññ'"], { outputBytes: 3 });
    assert.equal(verdict.checks.commands[0]?.output, 'ñ');
  });

  test('short output is not cut', async () => {
    const verdict = await run(['echo short']);
    assert.equal(verdict.checks.commands[0]?.output, 'short\n');
    assert.equal(verdict.checks.commands[0]?.truncated, false);
  });
});

describe('verdict', () => {
  test('passes with the SHAs of the checked commit and the base', async () => {
    await commitFiles('src/a.ts');
    git('branch', 'start', base);
    base = 'start';
    const verdict = await run(['true']);
    assert.equal(verdict.result, 'pass');
    assert.equal(verdict.commit, git('rev-parse', 'HEAD'));
    assert.equal(verdict.base, git('rev-parse', 'start'));
    assert.deepEqual(verdict.checks.allowedPaths, { status: 'pass' });
  });

  test('fails for a file outside allowed_paths, and still runs the commands', async () => {
    await commitFiles('docs/a.md');
    const verdict = await run(['true']);
    assert.equal(verdict.result, 'fail');
    assert.deepEqual(verdict.checks.allowedPaths, { status: 'fail', outside: ['docs/a.md'] });
    assert.equal(verdict.checks.commands[0]?.status, 'pass');
  });
});

describe('uncommitted changes', () => {
  const changes: [name: string, change: () => Promise<unknown>][] = [
    ['changed file', () => write('README.md', 'new\n')],
    ['staged file', async () => (await write('new.txt'), git('add', 'new.txt'))],
    ['untracked file', () => write('new.txt')],
    [
      'untracked file that a setting hides',
      async () => (git('config', 'status.showUntrackedFiles', 'no'), write('new.txt')),
    ],
  ];
  for (const [name, change] of changes) {
    test(`${name} is an error and nothing runs`, async () => {
      await change();
      const marker = path.join(dir, 'ran');
      const verdict = await run([`touch "${marker}"`]);
      assert.equal(verdict.result, 'error');
      assert.match(verdict.error ?? '', /uncommitted changes/);
      assert.equal(verdict.commit, null);
      assert.equal(verdict.checks.allowedPaths.status, 'not_run');
      assert.equal(verdict.checks.commands[0]?.status, 'not_run');
      assert.equal(existsSync(marker), false);
    });
  }

  test('ignored file is accepted', async () => {
    await write('ignored/a.txt');
    assert.equal((await run(['true'])).result, 'pass');
  });
});

describe('checks that cannot be done', () => {
  test('bad ticket', async () => {
    const verdict = await verify(path.join(dir, 'no-such-ticket.md'), base, repo);
    assert.equal(verdict.result, 'error');
    assert.match(verdict.error ?? '', /Cannot read ticket file/);
    assert.deepEqual(verdict.checks.commands, []);
  });

  test('unknown base commit', async () => {
    base = 'no-such-commit';
    const verdict = await run(['true']);
    assert.equal(verdict.result, 'error');
    assert.equal(verdict.error, 'Base commit not found: no-such-commit');
    assert.equal(verdict.checks.commands[0]?.status, 'not_run');
  });
});
