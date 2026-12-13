# Spec Delta

## Purpose

Runs the checks of a ticket outside the agent, on one commit, and keeps the evidence in a verdict.

## ADDED Requirements

### Requirement: flow verify command
`flow verify TICKET_FILE --base COMMIT` SHALL read the ticket and check the repository that holds the current folder. It MUST run the allowed paths check with that ticket and base commit.

#### Scenario: Started in a subfolder
- **WHEN** the command is started in a subfolder of the repository
- **THEN** the whole repository is checked and the verify commands run in its root folder

#### Scenario: Missing argument
- **WHEN** the ticket file or `--base` is missing
- **THEN** the command shows how to use it, runs no check and exits with a code that is not 0

### Requirement: Verify commands run in order
Each command in `verify_commands` SHALL run in the shell, in the root folder of the repository, in ticket order, one at a time. For each command that runs, the verdict MUST record the command, its exit code and its output, with normal and error output together.

#### Scenario: All commands succeed
- **WHEN** every command exits with 0
- **THEN** each command is recorded as `pass`, in ticket order, with its exit code and output

#### Scenario: Command waits for input
- **WHEN** a command reads from standard input
- **THEN** it gets end of input and does not wait

#### Scenario: Allowed paths check fails
- **WHEN** a changed file is outside `allowed_paths`
- **THEN** the commands still run and the overall result is `fail`

### Requirement: The run stops at the first failed command
A command that does not exit with 0 SHALL count as failed. No later command SHALL run, and each of them MUST be recorded as `not_run`.

#### Scenario: Second of three commands fails
- **WHEN** the second command exits with 1
- **THEN** the first is `pass`, the second is `fail` with exit code 1, and the third is `not_run` and did not run

#### Scenario: Unknown command
- **WHEN** a command does not exist
- **THEN** it is recorded as `fail` with the exit code of the shell

### Requirement: Commands have a time limit
Each command SHALL have a time limit of 10 minutes. A command that goes over it MUST be stopped, with the processes it started, and recorded as `fail` and as timed out.

#### Scenario: Command over the limit
- **WHEN** a command is still running at the time limit
- **THEN** it is stopped, it is `fail` and timed out, and later commands are `not_run`

#### Scenario: Child process left running
- **WHEN** a command ends but leaves a process running in the background
- **THEN** that process is stopped and the run goes on

### Requirement: Long output keeps the end
The verdict SHALL keep at most 64 KiB of output for each command. When the output is longer, it MUST keep the last part and record that it was cut.

#### Scenario: Long output
- **WHEN** a command writes more than the limit
- **THEN** the recorded output is the last part, within the limit, and is marked as cut

#### Scenario: Short output
- **WHEN** a command writes less than the limit
- **THEN** all of it is recorded and it is not marked as cut

### Requirement: The verdict names the commits
The verdict SHALL record the full SHA of the commit that was checked and the full SHA of the base commit.

#### Scenario: Base given as a branch name
- **WHEN** `--base` is a branch name
- **THEN** the verdict records the SHA that the name points to

### Requirement: Uncommitted changes are an error
When the repository has changes that are not committed, the result SHALL be `error` and no check SHALL run. Untracked files count. Ignored files do not. The verdict MUST NOT record a checked commit.

#### Scenario: Changed, staged or untracked file
- **WHEN** a file is changed, staged or untracked and not ignored
- **THEN** the result is `error`, the message says there are uncommitted changes, and no command runs

#### Scenario: Ignored file
- **WHEN** the only extra files are ignored by git
- **THEN** the checks run

### Requirement: Overall result
The overall result SHALL be `error` when the checks could not be done, `fail` when a check failed, and `pass` only when the allowed paths check and every command passed.

#### Scenario: Everything passes
- **WHEN** all changed files are allowed and every command exits with 0
- **THEN** the result is `pass`

#### Scenario: Bad ticket
- **WHEN** the ticket cannot be read or is rejected
- **THEN** the result is `error` with the message of the ticket reader, and no command runs

#### Scenario: Unknown base commit
- **WHEN** the base commit does not exist
- **THEN** the result is `error` and no command runs

### Requirement: The verdict is written as JSON
The command SHALL write the verdict as JSON to `flow/verdict.json` inside the git folder of the repository, for `pass`, `fail` and `error`, and MUST print the result and the file path. It MUST NOT print the output of the verify commands. A verdict from an earlier run MUST NOT remain when a run starts.

#### Scenario: A check fails
- **WHEN** the allowed paths check or a command fails
- **THEN** the verdict file is written with the evidence of every check

#### Scenario: Run again
- **WHEN** the command runs a second time on a clean repository
- **THEN** the verdict file does not make the repository have uncommitted changes, and it holds the new verdict

#### Scenario: Run that is interrupted
- **WHEN** the run is stopped before it ends
- **THEN** there is no verdict file from an earlier run

#### Scenario: Not a git repository
- **WHEN** the current folder is not inside a git repository
- **THEN** no verdict file is written, an error is printed and the exit code is not 0

### Requirement: Exit code
The exit code SHALL be 0 only when the result is `pass`, 1 when it is `fail`, and 2 when it is `error` or the command was used wrongly.

#### Scenario: Result and exit code
- **WHEN** the result is `pass`, `fail` or `error`
- **THEN** the exit code is 0, 1 or 2
