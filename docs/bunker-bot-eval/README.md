# Bunker Bot eval

Scores Bunker Bot's answers on 20 questions (`cases.json`) using the web app's
real retrieval (`assets/js/librarian.js`, books plus the site's own guides from
`search/guide-chunks.js`), context formatting and system prompt, against a
local Ollama. Each case lists regexes the answer **must** contain and dangerous
claims it must **not** make (negation-aware, so "don't apply butter" passes),
and every inline citation is checked against the passages actually supplied.

    # what the app does today: hybrid retrieval, passages on the question, 8k ctx, temp 0.3
    THINK=false RETRIEVAL=app PROMPT_MODE=user node docs/bunker-bot-eval/eval.mjs . llama3.1:latest 8192 0.3 my-run 6

(`THINK=false` and topK 6 are what the app sends; without `THINK=false` a
thinking model such as gemma4 reasons first and is scored on something the app
never does.)

Results land in `docs/bunker-bot-eval/results/<label>.json` (gitignored) with
the full answers, retrieved sources and `prompt_eval_count` — if that number
sits at your context limit, Ollama is truncating.

Scoring lives in `score.mjs` (shared by `eval.mjs` and `rescore.mjs`). Citations
are stripped before the regexes run, a guide cited with a page counts as
fabricated, and the negation guard ignores a "not/no" inside an if/when/unless
clause ("If you have no cold water, apply butter" is flagged). Each case can
list `examples.unsafe` / `examples.safe` sentences; `node checks.mjs` (and
`tests/site-check.js --static`) fails if a check stops catching them.

Options (environment variables): `THINK=true|false` for thinking-capable
models, `CASES=canning,ors` to run a subset, `GROUNDING='…'` to try a different
grounding note without editing `bunker-bot.js`. After fixing a check in
`cases.json`, `node docs/bunker-bot-eval/rescore.mjs --write` re-scores saved
runs without re-running any model.

Findings that shaped v1.2 (24 GB Mac mini M4 Pro, Nov 2026): the 250-word cap
in the grounding note made canning answers safe in 3/3 runs (0/3 without it);
thinking mode cost 2.5x the time for the same score; models over ~16 GB spill
onto the CPU on a 24 GB Mac (see `ollama ps`).

Findings from the Dec 2026 fixes (water, heavy bleeding, power cut, keeping
warm): the bad answers came from retrieval, not the model. The site's guides
were not searched at all, so "make water safe to drink" was answered from a
US Army fallout chapter ("springs... your safest sources", "settling
technique") and "stop heavy bleeding" from Where There Is No Doctor's "do not
use a tourniquet"; "the power has been off for three days" ranked Shakespeare
first because question words ("should", "been", "what") were scored.
Indexing the guides (`pdfs/guides.py`), dropping question words, cooling
literature and outdated bleeding advice fixed most of it; a short grounding
rule (follow the Guide where passages disagree, add no caveats, settling or
filtering alone is not purification) fixed the rest. llama3.1 still copies a
contradicting warning if one is in the passages, so keep outdated passages out
of retrieval rather than relying on the prompt.

Run it before and after any change to prompts, retrieval, chunking or the
model; one good-looking answer proves nothing. Read the failing answers, not
just the score — the regexes are a tripwire, not a judge.
