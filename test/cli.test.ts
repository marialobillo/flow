import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

let dir: string;
let repo: string;

// The user's own git settings must not change how the test repository is built.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

function git(...args: string[]): void {
  const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
  execFileSync('git', [...identity, ...args], { cwd: repo, env });
}

async function ticket(...commands: string[]): Promise<string> {
  const file = path.join(dir, 'ticket.md');
  const fields = { title: 'x', allowed_paths: ['src/'], verify_commands: commands };
  await writeFile(file, `---\n${JSON.stringify(fields)}\n---\n`);
  return file;
}

// The file is run itself, as the "flow" command runs it.
function flow(args: string[], cwd = repo) {
  return spawnSync(CLI, args, { cwd, env, encoding: 'utf8' });
}

const verdictFile = () => path.join(repo, '.git', 'flow', 'verdict.json');
const readVerdict = async () => JSON.parse(await readFile(verdictFile(), 'utf8'));

beforeEach(async () => {
  dir = await realpath(await mkdtemp(path.join(tmpdir(), 'flow-cli-')));
  repo = path.join(dir, 'repo');
  await mkdir(repo);
  git('init', '--quiet');
  await writeFile(path.join(repo, 'README.md'), 'readme\n');
  git('add', '--all');
  git('commit', '--quiet', '--message', 'base');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('flow verify', () => {
  test('writes the verdict of a failed run and does not print command output', async () => {
    const file = await ticket('echo hunter$((1+1)); exit 3', 'true');
    const { status, stdout, stderr } = flow(['verify', file, '--base', 'HEAD']);
    assert.equal(status, 1);
    assert.equal(stdout, `fail: ${verdictFile()}\n`);
    assert.doesNotMatch(stderr, /hunter2/);

    const verdict = await readVerdict();
    assert.equal(verdict.result, 'fail');
    assert.deepEqual(verdict.checks.allowedPaths, { status: 'pass' });
    assert.equal(verdict.checks.commands[0].exitCode, 3);
    assert.equal(verdict.checks.commands[0].output, 'hunter2\n');
    assert.equal(verdict.checks.commands[1].status, 'not_run');
  });

  test('exits with 0 when everything passes, also when run again', async () => {
    const file = await ticket('true');
    for (let run = 0; run < 2; run += 1) {
      assert.equal(flow(['verify', file, '--base', 'HEAD']).status, 0);
      assert.equal((await readVerdict()).result, 'pass');
    }
  });

  test('exits with 2 for an error, and writes the verdict', async () => {
    const file = await ticket('true');
    const { status, stderr } = flow(['verify', file, '--base', 'no-such-commit']);
    assert.equal(status, 2);
    assert.match(stderr, /Base commit not found/);
    assert.equal((await readVerdict()).result, 'error');
  });

  const wrong = {
    'no arguments': [],
    'no ticket file': ['verify', '--base', 'HEAD'],
    'no base': ['verify', 'ticket.md'],
    'unknown command': ['check', 'ticket.md', '--base', 'HEAD'],
    'unknown option': ['verify', 'ticket.md', '--base', 'HEAD', '--fast'],
  };
  for (const [name, args] of Object.entries(wrong)) {
    test(`shows the usage and exits with 2: ${name}`, () => {
      const { status, stderr } = flow(args);
      assert.equal(status, 2);
      assert.match(stderr, /Usage: flow verify/);
      assert.equal(existsSync(verdictFile()), false);
    });
  }

  test('outside a git repository exits with 2', async () => {
    const { status, stderr } = flow(['verify', await ticket('true'), '--base', 'HEAD'], dir);
    assert.equal(status, 2);
    assert.match(stderr, /not a git repository/);
  });

  test('interrupted run stops the command and leaves no verdict', async () => {
    assert.equal(flow(['verify', await ticket('true'), '--base', 'HEAD']).status, 0);
    const started = path.join(dir, 'started');
    const survived = path.join(dir, 'survived');
    const file = await ticket(`touch "${started}"; sleep 1; touch "${survived}"`);

    const child = spawn(CLI, ['verify', file, '--base', 'HEAD'], { cwd: repo, env });
    const closed = once(child, 'close');
    for (let tries = 0; !existsSync(started) && tries < 500; tries += 1) await sleep(10);
    child.kill('SIGINT');
    const [code, signal] = await closed;

    assert.equal(code, null);
    assert.equal(signal, 'SIGINT');
    assert.equal(existsSync(verdictFile()), false);
    await sleep(1200);
    assert.equal(existsSync(survived), false);
  });
});
