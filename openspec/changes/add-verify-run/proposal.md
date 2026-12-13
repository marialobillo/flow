# Proposal

## Why

The agent says "tests pass", but nobody else checks. flow has to run the commands itself and keep the evidence (issue #3).

## What Changes

- Add the command `flow verify TICKET_FILE --base COMMIT`.
- Read the ticket with the ticket reader and check the changed files with the allowed paths check that already exists.
- Run each command in `verify_commands`, in order, in the repository folder. Record its exit code and output.
- Stop at the first command that fails and mark the rest as not run.
- Give each command a time limit. Going over it is a failure.
- Cut long output to a size limit and keep the end.
- Record the commit SHA that was checked and the base commit.
- Give an error when there are uncommitted changes.
- Write a JSON verdict with the overall result (`pass`, `fail` or `error`) and the evidence of each check, also when a check fails.
- Exit with 0 only when everything passes.

Out of scope:

- Running the agent.
- The reviewer.
- Cost logging.
- Forbidden patterns.
- Running the commands in Docker or any other sandbox.
- Command line options for the time limit, the size limit or the verdict location.
- Windows.

## Capabilities

### New Capabilities
- `verify-run`: the `flow verify` command, how verify commands are run, what the verdict holds and what the exit code means.

### Modified Capabilities

None. The ticket file and the allowed paths check do not change.

## Impact

- New code in `src/` and new tests in `test/`.
- `package.json` gets a `bin` entry for `flow`. No new packages.
- Uses `src/ticket.ts` and `src/allowed-paths.ts` as they are.
- The `add-allowed-paths-check` change is complete but not archived. Archive it first, so the main specs describe the check this change uses.
