import { Box } from './primitives/Box'
import { Button } from './primitives/Button'
import { Text } from './primitives/Text'
import styles from './StateMessage.module.css'

/** Shown when a section failed to load. Announced to assistive technology. `onRetry` adds a retry button. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Box role="alert" className={styles.error}>
      <Text>{message}</Text>
      {onRetry ? (
        <Button type="button" variant="primary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </Box>
  )
}
