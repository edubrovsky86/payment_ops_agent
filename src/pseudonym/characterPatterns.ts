/** One digit. */
export const DIGIT = /\d/

/** One lowercase ASCII letter. */
export const LOWERCASE_LETTER = /[a-z]/

/** One lowercase ASCII letter or digit: a character of folded identifier text. */
export const ALPHANUMERIC = /[a-z0-9]/

/** One character that is not a lowercase ASCII letter or digit. */
export const NON_ALPHANUMERIC = /[^a-z0-9]/

/** Every character that is not a lowercase ASCII letter or digit, for `replace`. */
export const NON_ALPHANUMERIC_ALL = /[^a-z0-9]/g
