# clock
The injected `Clock` (`createSystemClock()` for production, `MockClock` in tests). No single module owns time, and nearly every module takes it from here. Business logic never reads `Date` directly; lint allows it only in this module.
