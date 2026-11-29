/**
 * Minimum Jaro-Winkler similarity of two normalized names that counts as a sanctions match.
 * Prefer false positives: a missed match is the expensive mistake, a false alarm only costs a compliance review.
 * 0.85 is meant to catch one or two character typos and common transliteration variants of a name while
 * leaving unrelated names clear; to be verified against the T1.6 eval fixtures.
 *
 * Known limit: only Latin letters are matched. Non-Latin scripts (Cyrillic, CJK, Arabic) are not
 * transliterated, so a name in its original script never matches a Latin-script list entry (false negative).
 */
export const SANCTIONS_MATCH_THRESHOLD = 0.85
