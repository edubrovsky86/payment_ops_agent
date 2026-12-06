/** Id of the notice's title, which names the notice for assistive technology. */
const TITLE_ID = 'mock-login-title'

const TITLE = 'This login is a MOCK.'
const EXPLANATION =
  'Anyone can pick any role and any name. The name is only recorded as the reviewer on approvals. There are no passwords and no real accounts, and all payment data is simulated.'

/** Says plainly that this login is a demo mock, not real authentication. */
export function MockLoginNotice() {
  return (
    <aside
      aria-labelledby={TITLE_ID}
      className="rounded-md border-2 border-warning-fg bg-warning-subtle p-4 text-warning-fg"
    >
      <strong id={TITLE_ID}>{TITLE}</strong>
      <p className="mt-1">{EXPLANATION}</p>
    </aside>
  )
}
