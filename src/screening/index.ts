/** Public API of `src/screening`: what other modules may import. Everything else in the module is internal. */

export { ScreeningResultType } from './screen-payment/screening-result.types'
export { nameSimilarity } from './screen-payment/match-name'
export { screenPayment } from './screen-payment/screen-payment'
export type { ScreeningMatch } from './screen-payment/screening-result.types'
