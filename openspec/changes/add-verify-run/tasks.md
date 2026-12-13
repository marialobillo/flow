# Tasks

## 1. Verify run

- [ ] 1.1 Run each verify command in order in the repository root and record exit code and output. Verify a test with a temporary git repo gets both, in ticket order.
- [ ] 1.2 Stop at the first failed command and mark the rest `not_run`. Verify a test where the second of three fails shows the third did not run.
- [ ] 1.3 Stop a command at the time limit, with its child processes, and count it as failed. Verify a test with a short limit gets `fail` and timed out.
- [ ] 1.4 Cut long output to the size limit, keeping the end. Verify a test with a small limit gets the last lines, marked as cut.
- [ ] 1.5 Build the verdict from the allowed paths check and the commands, with the checked SHA and the base SHA. Verify tests for `pass`, a failed command and a file outside `allowed_paths`.
- [ ] 1.6 Give `error` for uncommitted changes and run nothing. Verify tests for a changed, a staged and an untracked file, and that an ignored file is accepted.
- [ ] 1.7 Give `error` when the checks cannot be done. Verify tests for a bad ticket and an unknown base commit.

## 2. flow verify command

- [ ] 2.1 Add `flow verify TICKET_FILE --base COMMIT`, which writes the verdict to the git folder, also when a check fails. Verify a test reads the file after a failed run.
- [ ] 2.2 Exit with 0, 1 or 2 for `pass`, `fail` and `error`. Verify a test for each code, and `npm test` passes.
- [ ] 2.3 Check docu-api issue 5 by hand, with a ticket file kept outside that repository. Verify `flow verify` passes on `bake/sandcastle-t1`, and fails on a throwaway local branch that also changes a file outside `allowed_paths`.
