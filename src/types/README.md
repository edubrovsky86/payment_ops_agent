# types
What nearly every module needs and no single module owns: the branded entity ids (with their Zod schemas), so every module uses the same brand, and the injected `Clock`, since none of the modules that take time from it owns time. Everything else lives with the module that owns the concept. Entry point: `index.ts`. Depends on: zod.
