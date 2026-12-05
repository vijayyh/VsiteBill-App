# Task NN: <short name>

## Goal (one sentence)
<What must exist or be true when you are finished.>

## Why (one or two lines)
<What the user wants this for, so you can make sensible small decisions.>

## Context: read these first
- <files, with the functions/components that matter>
- Rules from CLAUDE.md that apply: <e.g. timestamps via iso_utc(); supervisors only see assigned
  projects (can_use_project); colours are theme tokens; Inter type scale; web screen needs its native twin>

## Design (Claude's decisions; follow them, don't redesign)
- <data shape, endpoint name and response, where the code goes, which existing helper to reuse,
  exact UI wording, what must NOT change>

## Exact steps
1. ...
2. ...

## Allowed
- Edit/create only: <files or folders>, and worker/reports/NN_name_summary.md.

## Definition of done (check each one yourself before reporting)
- <behaviour 1, and the test that proves it>
- <checks: e.g. backend full pytest passes; frontend lint + build pass; native tsc + expo lint pass>
- `git diff` touches only the files allowed above; no debugging leftovers.

## Report
Write worker/reports/NN_name_summary.md as AGENTS.md "Report" says.
