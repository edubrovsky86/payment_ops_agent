import { type PostingLine } from '../decision-summary/postingLines'
import { PostingRow } from './PostingRow'

const LABEL = 'What the fix posts'

/** What leaves which account and what enters which. */
export function Postings({ postings }: { postings: readonly PostingLine[] }) {
  return (
    <dl aria-label={LABEL} className="grid grid-cols-postings gap-x-3 gap-y-1 border-y border-border py-3">
      {postings.map((line) => (
        <PostingRow key={`${line.direction}-${line.account}`} line={line} />
      ))}
    </dl>
  )
}
