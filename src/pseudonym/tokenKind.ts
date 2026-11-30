/** What a token stands for. Stored in no database: tokens only exist in prompts and proposals. */
export const TokenKind = {
  Iban: 'IBAN',
  Name: 'NAME',
  Email: 'EMAIL',
  Wallet: 'WALLET',
  Card: 'CARD',
  Account: 'ACCOUNT',
  Identifier: 'ID',
} as const
export type TokenKind = (typeof TokenKind)[keyof typeof TokenKind]
