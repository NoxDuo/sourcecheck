# Security policy

## Supported versions

Only the latest release of sourcecheck receives fixes.

## Reporting a vulnerability

Please report security issues privately through GitHub's "Report a vulnerability" button on the Security tab of this repository (private vulnerability reporting), not in a public issue.

What helps: the affected version, steps to reproduce, and what an attacker could do. We aim to acknowledge reports within 7 days.

## Scope

sourcecheck has no runtime dependencies and makes no network requests of its own. Relevant reports include anything that lets the plugin's scripts read or write files outside the current project, execute unexpected commands, or leak data.
