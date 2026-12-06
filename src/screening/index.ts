/** Public API of `src/screening`: what other modules may import. Everything else in the module is internal. */

export { ScreeningResultType } from './screen-payment/screeningResult.types'
export { nameSimilarity } from './screen-payment/matchName'
export { screenPayment } from './screen-payment/screenPayment'
export type { ScreeningMatch } from './screen-payment/screeningResult.types'
