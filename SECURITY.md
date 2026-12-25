# Security

## Reporting a vulnerability

Please report it privately, not in a public issue: open the repository's **Security** tab and choose **Report a vulnerability**, or go to
https://github.com/gb-innovations/drilldown/security/advisories/new.

Say which version of drilldown and of Claude Code you use, what happens, and how to repeat it. Leave out anything private from your own projects.

Fixes are made in the latest version only. To get it: `claude plugin marketplace update drilldown && claude plugin update drilldown@drilldown`, then `/reload-plugins`.

## What drilldown can do on your machine

- Its code runs inside Claude Code as a mod, with the access Claude Code gives to mods.
- The panel's agent has the permissions of your main chat. The README says what that means, under "Cost, limits and privacy".
- It saves the outlines and the discussions in `~/.claude/drilldown`.
