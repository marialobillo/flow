# Proposal

## Why

Sandcastle does not enforce the list of allowed files. We saw this in the first run, so flow has to check it outside the agent (issue #2).

## What Changes

- Add the allowed paths check. It takes a ticket, already read by the ticket reader, a base commit and the repository.
- List the files changed between the base commit and the current branch. Deleted files count. Renamed files count with both the old and the new name.
- Fail and name every file that is outside `allowed_paths`. Pass when there is none.
- An entry that ends with `/` allows everything under that folder. Any other entry allows exactly that file.
- Report an error, never a pass, when the changed files cannot be listed.

Out of scope:

- Running `verify_commands`.
- The JSON verdict.
- The commit SHA.
- Patterns (such as `*` or `**`) in `allowed_paths`.
- A `flow verify` command line. This change adds the check that the command will call.
- Changes that are not committed.

## Capabilities

### New Capabilities
- `allowed-paths-check`: which changed files are checked, how they are matched against `allowed_paths`, and what the result says.

### Modified Capabilities

None. The ticket file and how it is read do not change.

## Impact

- New code in `src/` and new tests in `test/`.
- Uses the `Ticket` type from `src/ticket.ts`, which does not change.
- Needs `git` on the machine that runs the check. No new packages.
