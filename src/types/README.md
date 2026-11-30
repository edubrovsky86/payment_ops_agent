# types
The injected `Clock` (`createSystemClock()` for production, a fixed clock in tests). No single module owns time, and nearly every module takes it from here. Everything else lives with the module that owns the concept, or in `contract/` when the UI shares it. Depends on: zod.
