import type { OverviewResponse } from '../../../contract/api'
import { MoneyText } from '../../components/MoneyText'
import { RAIL_LABEL } from '../../components/ledgerLabels'
import { Box } from '../../components/primitives/Box'
import { Strong, Text } from '../../components/primitives/Text'
import styles from './SuspenseBalanceCard.module.css'

/** The suspense balance of one rail. */
export function SuspenseBalanceCard({ entry }: { entry: OverviewResponse['suspense'][number] }) {
  return (
    <Box className={styles.card}>
      <Text inline className={styles.label}>
        {RAIL_LABEL[entry.rail]} suspense ({entry.currency})
      </Text>
      <Strong className={styles.balance}>
        <MoneyText money={{ amount: entry.balance, currency: entry.currency }} />
      </Strong>
    </Box>
  )
}
