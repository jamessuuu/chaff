# chaff

Deterministic static analysis for agent context files — CLAUDE.md, AGENTS.md,
system prompts, tool definitions. Resident-vs-on-demand token profiling plus
findings whose enforced tier is backed by committed evidence. No LLM in the
analysis path, no network, ever.

**Pre-release.** This package is under active, milestone-by-milestone build;
the design is frozen in the repo's `docs/SPEC.md`. See the
[repository README](https://github.com/jamessuuu/chaff#readme) for what works
today and what is still landing.

```
npx chaff analyze CLAUDE.md
```

Part of the [Agent James](https://agentjames.vercel.app) portfolio.
Built by James Lorenz Santos. MIT.
