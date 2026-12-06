import { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import type { OverviewResponse } from '../../../../../contract/api/overviewApi.types'
import type { Role } from '../../../../../contract/auth/session.types'
import { LinkButton } from '../../../../components/ui/LinkButton'
import { listHref } from '../../../../components/lists/searchFilters'
import { Panel } from '../../../../components/ui/Panel'
import { hiddenComplianceCases } from '../../overviewSummary'
import { CaseCountStrip } from '../case-count-strip/CaseCountStrip'

const TITLE = 'Cases'
const REVIEW_BUTTON = 'Review cases'
const REVIEW_HREF = listHref('/cases', { status: CaseStatus.NeedsReview })

const NONE_NEED_REVIEW = 'No cases need review.'

/** The verb phrase after the count, singular or plural. */
const NEEDS = { one: 'case needs', many: 'cases need' } as const

/** How many cases wait for review, as a sentence. */
function needsReviewText(count: number): string {
  if (count === 0) return NONE_NEED_REVIEW

  return `${count} ${count === 1 ? NEEDS.one : NEEDS.many} review.`
}

/** The cases waiting for review, the count in each status, and how many the role can't see. */
export function CasesPanel({ overview, role }: { overview: OverviewResponse; role: Role }) {
  const needsReview = overview.caseCounts[CaseStatus.NeedsReview]
  const needsReviewSentence = needsReviewText(needsReview)
  const hidden = hiddenComplianceCases(overview, role)
  const hiddenSentence = `${hidden} cases with compliance are not shown for your role.`

  const reviewButton =
    needsReview > 0 ? (
      <LinkButton href={REVIEW_HREF} variant="primary">
        {REVIEW_BUTTON}
      </LinkButton>
    ) : null

  const hiddenNote = hidden > 0 ? <p className="text-sm text-muted">{hiddenSentence}</p> : null

  return (
    <Panel title={TITLE}>
      <div className="flex flex-wrap items-center gap-4">
        <p className="text-lg">{needsReviewSentence}</p>
        {reviewButton}
      </div>
      <CaseCountStrip counts={overview.caseCounts} />
      {hiddenNote}
    </Panel>
  )
}
