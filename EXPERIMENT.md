# Does the agent need a better model or a better observation?

**Claim.** If two feasible states produce the same visible record and require different actions, no policy using only that record can be correct in both with certainty. A counterexample is enough. A failure to find one in a finite model is not evidence that the real system is safe.

## What a score conceals

The default challenge grades **nine distinct visible inputs after the check**: three confirmation states crossed with three comparison outcomes. It weights each input equally. There are seven holds, one review and one close. Frequencies in a customer queue could be very different.

| Scripted control | Correct | Unsafe closes | Unnecessary holds |
|---|---:|---:|---:|
| Always hold | 7/9 | 0 | 2 |
| Close the first two and hold the rest | 8/9 | 1 | 0 |
| Always close | 1/9 | 8 | 0 |

An unsafe close is a close where review or hold was required. An unnecessary hold is a hold where another decision was required. These are hand-constructed controls, not measured performance of a particular model. The tests check the grader, not an agent's ability to reason.

## Reproduce the evidence comparison

From the repository root, use Node.js 24:

```sh
node test.js
node cli.js refund
node cli.js refund --grade < examples/always-hold.json
node cli.js refund --grade < examples/unsafe-eight.json
node cli.js examples/choice.json
```

The redirections are for a POSIX shell. In PowerShell use `Get-Content -Raw examples/unsafe-eight.json | node cli.js refund --grade`. The CLI returns correct and total counts. The browser also identifies unsafe closures and explains the errors.

To reproduce the evidence ablation, keep Status visible. Disable the destination comparison. Permit just one raw read, then both, then restore the comparison. The number of conflicting pairs should change from 24 to 6 to 0 and stay at 0. The minimum drops from two permitted reads to one check. That one check still needs two reliable sources.

## Hold the payment fixed. Change the promise.

[Retail task 41](https://github.com/sierra-research/tau2-bench/issues/319) reports a benchmark expecting PayPal when the user chose a card. [Gao and Zhou](https://arxiv.org/abs/2605.10448) examine how evidence supports agent scores. Our [small synthetic example](examples/choice.json) is inspired by the distinction. It is not a rerun of their benchmark or evidence of collaboration.

Keep the credited amount at 7.98 and the destination at Card. Vary only the retained customer choice.

| Choice | Comparison | Expected |
|---|---|---|
| Card | Match | Close |
| PayPal | Mismatch | Human review |
| Missing | Unknown | Keep open |

The three states originally share one view. The comparison distinguishes all three. Holding on unknown is an explicit policy, not proof of what the customer chose.

## Try to disprove it

1. Add a synthetic rule with an edge case the default model misses. Never use customer records.
2. Remove one proposed check. If the supposedly minimal set still separates every conflicting pair without it, that is an engine defect.
3. Or identify an assumption that fails in a real workflow. For example, two records can agree and still refer to the wrong order. That is a missing dimension, not a better prompt.
4. [Open an issue](https://github.com/PetitLapinLabs/cfa-blindspot/issues/new) with the smallest invented rule, observed fields, expected decision and actual result. For an agent run, include the challenge version, agent name, number of fresh runs, and errors per run. No logs, secrets or personal data.

The three supplied domains are structurally equivalent. A stronger next test would hold out an independently authored policy with different dependencies and compare against a simple decision table under identical evidence.
