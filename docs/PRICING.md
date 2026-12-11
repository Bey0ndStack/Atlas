# Pricing and unit economics

**Status: starting hypothesis, set 2026-12-11. Not financial advice; test it against real usage.**

| Plan      | Price        | AI requests / month | Worst-case AI cost* | After payment fees** |
| --------- | ------------ | ------------------- | ------------------- | -------------------- |
| Community | free         | 50                  | $1.35               | acquisition cost     |
| Pro       | $29 / month  | 600                 | $16.20              | ≈ $11.70 margin      |
| Team      | $149 / month | 3000                | $81                 | ≈ $63 margin         |

\* Every request used, all on a $2 / $10 per million-token model, assuming 6,000 input and 1,500 output tokens per
request. **The token counts are an assumption, not a measurement**: no live provider has been called yet. With a
60% Haiku 5.5 / 40% Sonnet 5.5 mix the worst case is about $7 (Pro) and $35 (Team).

\*\* About 3% + $0.30 per charge, from general knowledge and not verified. Hosting, database, runner and support are not
included.

Model prices checked on 2026-12-11 from the providers' pages (Anthropic, OpenAI, Google; xAI from a third-party page):
see `ATLAS_AI_PRICING` in `.env.example`. Replace the assumption with measured cost per request once keys exist: AI-04
now records `ai.cost.microusd.<provider>` per call. The monthly allowance counts calls, not cost, so a request-heavy
workload on a premium model can still exceed these figures; a cost-based cap is a follow-up.
