---
name: check
description: Fact-check a file or folder (HTML, Markdown) against the sources it links to and report confirmed, corrected and unverifiable claims in a table. Usage /sourcecheck:check <file-or-path> [--report-only].
argument-hint: "<file-or-path> [--report-only]"
disable-model-invocation: true
---

# sourcecheck: check

Target given by the user: $ARGUMENTS

1. If no target was given, ask which file or folder to check and stop. If the target is a URL rather than a local path, fetch it and check it the same way, but report only (you cannot edit it).

2. Read the method in `${CLAUDE_PLUGIN_ROOT}/skills/sourcecheck/SKILL.md` and follow it exactly: rules, steps 1 to 7, report format.

3. Start with the helper so no claim is missed:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/extract-claims.mjs" <target>
   ```

   Then read the target yourself for claims without digits (names, titles, superlatives, quotes).

4. If `--report-only` is in the arguments, do not change any files: report the proposed changes in the table instead. Otherwise apply the corrections, keep visible text and structured data consistent, and run the helper again afterwards to make sure no old value is left.

5. For pages with prices, tax rules or legal deadlines, offer (or, if you can start subagents, use) a fresh subagent for an independent second pass, as the method describes.

6. End with the report table and the one-line summary.
