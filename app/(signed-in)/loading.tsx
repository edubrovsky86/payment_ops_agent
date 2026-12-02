import { LoadingState } from '../components/states/LoadingState'

/** Shown inside the shell at once on navigation, until the page's first content streams in. */
export default function Loading() {
  return <LoadingState label="Loading page" />
}
