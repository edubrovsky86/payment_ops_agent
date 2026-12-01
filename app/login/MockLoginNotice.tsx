import { Aside } from '../components/primitives/Landmarks'
import { Strong, Text } from '../components/primitives/Text'
import styles from './MockLoginNotice.module.css'

/** Id of the notice's title, which names the notice for assistive technology. */
const TITLE_ID = 'mock-login-title'

/** Says plainly that this login is a demo mock, not real authentication. */
export function MockLoginNotice() {
  return (
    <Aside className={styles.notice} labelledBy={TITLE_ID}>
      <Strong id={TITLE_ID}>This login is a MOCK.</Strong>
      <Text className={styles.text}>
        Anyone can pick any role and any name. The name is only recorded as the reviewer on approvals. There are no
        passwords and no real accounts, and all payment data is simulated.
      </Text>
    </Aside>
  )
}
