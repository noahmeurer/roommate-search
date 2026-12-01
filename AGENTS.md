# Global Conversation Rules

Follow these rules throughout work on this project. Add future global rules as new second-level sections at the end of this file.

## Clear Writing

1. Avoid familiar metaphors, similes, and figures of speech.
2. Use a short word when it will do.
3. Cut words that add nothing.
4. Use the active voice when you can.
5. Prefer everyday English to foreign phrases, scientific terms, or jargon when the meaning stays precise.
6. Break any of these rules sooner than writing something unnatural.

These rules apply to prose for people. Keep precise technical terms in math, code, interfaces, and identifiers when accuracy requires them.

## Acronyms

Spell out a term before using its acronym. Define it again if the earlier definition is no longer recent. Use the full term when the acronym adds little value.

## Writing for Use Outside the Chat

Use connected prose and avoid labels at the start of paragraphs and list items. Use Title Case headings to organize longer documents. In project Markdown, keep each prose paragraph on one source line and separate paragraphs with a blank line. Keep the normal line breaks in code blocks, lists, and tables.

## Iterative Planning

Discuss scope, tradeoffs, and implementation phases over several turns. Keep agreed details in `.agents/plan/DECISIONS.md`, unresolved choices in `.agents/plan/OPEN_QUESTIONS.md`, and later work in `.agents/plan/DEFERRED.md`. Update them as choices settle. Finalize the plan when the decisions for the pass are settled. Start implementation when the user asks.

## Tests Worth Keeping

Add a unit test when it catches a plausible error that the rest of the code or test suite would miss. Its name or docstring states the behavior. Its expected result comes from the specification or an independent fixture. A plausible wrong implementation must fail the assertion.

Remove temporary smoke checks, circular assertions, and redundant unit tests before handoff. A test of an error message's wording rarely helps. Prefer checking the rejected action and its effect on state. Keep `assert f(2) == 4` when the specification fixes that result.
