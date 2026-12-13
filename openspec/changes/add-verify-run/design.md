# Design

## Context

`src/ticket.ts` reads a ticket and `src/allowed-paths.ts` checks changed files. Both return a result and do not throw. There is no command line yet. See proposal.md for the motivation and specs/verify-run/spec.md for the behavior.

**Tickets are trusted text.** Their `verify_commands` run in the local shell, with the rights and the environment of the user who starts flow. Only run `flow verify` on a ticket that you would run by hand.

## Goals / Non-Goals

**Goals:**
- One function that does the run and returns the verdict, and a thin command line on top of it.
- Never report `pass` when a check was not done.

**Non-Goals:**
- Isolating the commands. They run on the host, not in Docker.
- Protecting against an agent that changes git internals.

## Decisions

- **Two new modules.** `src/verify.ts` does the run and returns the verdict. `src/cli.ts` reads the arguments (`node:util` `parseArgs`), writes the file and sets the exit code. `package.json` gets `"bin": { "flow": "./src/cli.ts" }`; `npm link` then gives the `flow` command. Node 24 runs the file as it is. No new packages.
- **The verdict is written to `<git folder>/flow/verdict.json`**, found with `git rev-parse --absolute-git-dir`. Reasons:
  - Git never tracks or lists files there, so the verdict cannot make the next run fail as "uncommitted changes", and cannot be committed or pushed by mistake. No `.gitignore` entry is needed in the checked repository.
  - The output of commands may hold a secret. A file in the git folder keeps it out of the terminal and out of logs.
  - Each worktree has its own git folder, so runs in different worktrees do not overwrite each other.
  - Alternatives: the repository folder, which dirties the tree or needs an ignore rule in every repository; standard output, which shows the command output, and `> verdict.json` inside the repository creates an untracked file before the clean check; a folder in the home directory, which needs a naming rule for each repository.
  - Only the last run is kept. The old file is removed at the start and the new one written at the end.
- **Verdict shape:**

  ```
  result:   "pass" | "fail" | "error"
  error:    message, only when result is "error"
  commit:   SHA or null
  base:     SHA or null
  checks:
    allowedPaths: { status: "pass" | "fail" | "error" | "not_run", outside?, message? }
    commands:     [{ command, status: "pass" | "fail" | "not_run",
                     exitCode, signal, timedOut, output, truncated }]
  ```

  `commands` is empty when the ticket could not be read.
- **Order of a run:** read the ticket, check for uncommitted changes, resolve `HEAD` and the base to SHAs, check allowed paths, run the commands. An error in any step before the commands stops the run.
- **The commands run also when allowed paths fails.** The verdict then holds the evidence of every check. Alternative: skip them; this is safer against changed files that the commands execute, but leaves less to read.
- **Clean check: `git status --porcelain --untracked-files=normal`.** Any line means uncommitted changes. The explicit option stops a user setting from hiding untracked files.
- **The base is resolved here to a full SHA**, and that SHA is passed to the allowed paths check. The check does not change.
- **Run each command with `spawn`, `shell: true`, standard input ignored, in its own process group.** At the time limit, and when the shell exits, flow kills the whole group. An interrupt of flow also kills it. Alternative: `exec`, which fails on long output instead of keeping the end.
- **Keep the last 64 KiB of each command** in memory while it runs, so long output does not fill memory. Both output streams go to the same buffer in the order they arrive. A letter cut in half at the start is dropped.
- **Limits: 10 minutes and 64 KiB.** These are chosen starting values, not measured ones. `src/verify.ts` takes them as parameters, so tests can use small ones.

## Risks / Trade-offs

- [The commands execute code that the agent wrote, such as tests and build scripts, on the host and not in Docker] → Not handled here. A trusted ticket does not make the code it runs trusted. Run flow only where this is acceptable.
- [A verify command changes files or makes a commit, so later commands do not run on the recorded SHA] → Not detected. Ticket writers should use commands that only check.
- [The verdict holds command output, which may hold a secret] → It stays in the git folder. Do not share it without reading it.
- [The agent can write to the git folder] → flow removes and rewrites the file on each run. Read the verdict right after the run.
- [A ticket file inside the repository that is not committed counts as an uncommitted change] → Keep the ticket outside the repository, or commit it.
- [A process that leaves its process group survives the kill] → flow stops reading its output after a short wait, so the run still ends.
- [The order of normal and error output can differ a little from a terminal] → Accepted.
