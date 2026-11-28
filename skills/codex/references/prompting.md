# Shaping a Codex Prompt

Codex (GPT-5/6 coding models) performs best with a **specific, bounded, verifiable** request. Tighten the forwarded prompt without solving the problem yourself.

## Good Task Prompts

- **State the goal, not micro-steps**: Describe the desired outcome and verification command (`pytest`, `npm test`, API behavior) and let Codex plan.
- **Name exact targets**: Include file paths, symbols, git refs, or failing commands mentioned by the user.
- **Preserve constraints**: Carry through "do not touch X", "keep public API", "no new deps", or compatibility requirements.
- **Include verbatim errors**: Forward exact stack traces or failing test outputs rather than paraphrasing them.
- **Be explicit about edit mode**: Say "read-only diagnosis, do not edit files" when omitting `--write`; pass `--write` only when edits are intended.

## What to Keep Out

- Do not invent unrequested scope ("also refactor...").
- Do not inline your own half-baked solution when asking for an independent second opinion or blind review.
- Do not strip domain specifics just to shorten the prompt.

## Review Framing

- Plain `review` needs no extra prompt (`codex exec review` inspects the git diff directly).
- For `adversarial-review` or focused `review`, name the concrete risk area (e.g., "concurrency around lock acquisition", "migration rollback safety", "auth token expiry boundary") rather than a vague "find any issues".
