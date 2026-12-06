/** Public API of `src/screening`: what other modules may import. Everything else in the module is internal. */

export { ScreeningResultType } from './screenPayment/screeningResult.types'
export { nameSimilarity } from './screenPayment/matchName'
export { screenPayment } from './screenPayment/screenPayment'
export type { ScreeningMatch } from './screenPayment/screeningResult.types'
