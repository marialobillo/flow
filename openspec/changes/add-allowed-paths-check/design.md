# Design

## Context

The only code is the ticket reader in `src/ticket.ts`. It returns a `Ticket` whose `allowed_paths` are not absolute and have no `..`. There is no command line yet. The check judges work done by an agent, so user diff settings must not change what the check sees. See proposal.md for the motivation and specs/allowed-paths-check/spec.md for the behavior.

## Goals / Non-Goals

**Goals:**
- One function that `flow verify` can call later.
- Fail closed: a problem with git is never a pass.

**Non-Goals:**
- Protecting against an agent that rewrites the git history or the base commit. The caller chooses the base commit.
- Cleaning or normalizing `allowed_paths` entries.

## Decisions

- **One new module, `src/allowed-paths.ts`.** It takes the ticket, the base commit and the repository folder.
- **The result has three states:** `pass`, `fail` with the sorted list of files outside, or `error` with a message. It does not throw, like the ticket reader. Alternative: a boolean plus a list; a git problem could then look like a pass or a fail.
- **List files with `git diff-tree -r --no-renames --name-only -z <base> HEAD`.**
  - Without rename detection, a rename is a delete plus an add, so both names are listed with no extra code. Alternative: detect renames and read both names from `--name-status`; more parsing for the same list.
  - `diff-tree` is a plumbing command, so user settings such as `diff.relative` or `diff.renames` do not change the output. Alternative: `git diff`, which reads them.
  - `-z` gives the paths as they are, with no quotes or escapes.
- **Compare the two commits directly (`<base> HEAD`), not from the merge base.** The issue asks for the changes between the base and the branch. When the base is an ancestor of the branch, both ways give the same list.
- **Resolve the base first** with `git rev-parse --verify --end-of-options <base>^{commit}`. It gives a clear error for an unknown base, and a base that starts with `-` cannot act as an option.
- **Run git with `execFile` from `node:child_process`**, with no shell, and a large output buffer. No new packages.
- **Match with plain string tests:** an entry that ends with `/` uses `startsWith`, any other entry uses `===`.
- **Tests use real temporary git repositories**, with the user name and email set for each command, so they do not depend on the machine's git settings.

## Risks / Trade-offs

- [A replace ref created in the repository can change what `diff-tree` compares and so hide a change] → Accepted, because the check does not protect against an agent that changes git internals.
- [The list is the net difference: a file changed and then put back is not listed, but stays in the history] → Accepted. The check judges the result of the branch.
- [Files that are not committed are not checked] → The check is about the branch. The caller must check only committed work.
- [If the base is not an ancestor of the branch, changes made only on the base side are listed too] → This can only add files, so the check does not pass by mistake because of it.
- [An entry written as a folder without the final `/` (for example `src`) allows only a file with that exact name] → The check fails and names the files, so the mistake is visible.
- [An entry such as `./src/` or `src\a.ts` matches nothing] → The check fails and names the files, so the mistake is visible.
