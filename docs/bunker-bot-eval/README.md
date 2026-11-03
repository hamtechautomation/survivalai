# Bunker Bot eval

Scores Bunker Bot's answers on 15 questions (`cases.json`) using the web app's
real retrieval (`assets/js/librarian.js`) and system prompt, against a local
Ollama. Each case lists regexes the answer **must** contain and dangerous
claims it must **not** make (negation-aware, so "don't apply butter" passes),
and every inline citation is checked against the passages actually supplied.

    # what the app does today: hybrid retrieval, passages on the question, 8k ctx, temp 0.3
    RETRIEVAL=app PROMPT_MODE=user node docs/bunker-bot-eval/eval.mjs . llama3.1:latest 8192 0.3 my-run

Results land in `docs/bunker-bot-eval/results/<label>.json` (gitignored) with
the full answers, retrieved sources and `prompt_eval_count` — if that number
sits at your context limit, Ollama is truncating.

Run it before and after any change to prompts, retrieval, chunking or the
model; one good-looking answer proves nothing. Read the failing answers, not
just the score — the regexes are a tripwire, not a judge.
