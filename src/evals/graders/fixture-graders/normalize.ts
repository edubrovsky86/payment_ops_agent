const WHITESPACE = /\s+/g

export function normalize(text: string): string {
  return text.replace(WHITESPACE, '').toLowerCase()
}
