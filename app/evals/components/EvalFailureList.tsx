import { Disclosure } from '../../components/primitives/Disclosure'
import { List, ListItem } from '../../components/primitives/List'
import { Code, Text } from '../../components/primitives/Text'
import { EVAL_CATEGORY_LABEL, EVAL_GATEWAY_LABEL } from '../evalResultLabels'
import styles from './EvalFailureList.module.css'

import type { EvalFailure } from '../evalFailures'

/** Props of `EvalFailureList`. */
interface EvalFailureListProps {
  readonly title: string
  readonly failures: readonly EvalFailure[]
}

/** The fixtures a configuration did not resolve, each with the fixture id and the grader's reason. */
export function EvalFailureList({ title, failures }: EvalFailureListProps) {
  return (
    <Disclosure
      className={styles.details}
      open={failures.length > 0 && failures.length <= OPEN_LIMIT}
      summary={
        <>
          {title} ({failures.length})
        </>
      }
    >
      {failures.length === 0 ? (
        <Text className={styles.none}>Every fixture was resolved correctly.</Text>
      ) : (
        <List className={styles.list}>
          {failures.map((failure) => (
            <ListItem key={failure.fixture}>
              <Code>{failure.fixture}</Code>{' '}
              <Text inline className={styles.meta}>
                {EVAL_CATEGORY_LABEL[failure.category]}
              </Text>
              <Text inline className={styles.reason}>
                {failure.detail} ({EVAL_GATEWAY_LABEL[failure.gateway]})
              </Text>
            </ListItem>
          ))}
        </List>
      )}
    </Disclosure>
  )
}

/** A long list stays closed so the page stays short. */
const OPEN_LIMIT = 10
