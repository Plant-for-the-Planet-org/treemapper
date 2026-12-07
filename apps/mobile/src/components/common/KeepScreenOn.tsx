import { useKeepAwake } from 'expo-keep-awake'

// Keeps the screen on for as long as it is mounted. Render it only while work
// that dies with a locked screen is running: a boundary walk records from the
// foreground, and a phone that locks mid-walk stops getting readings, so the
// line later jumps straight across everything walked in between.
const KeepScreenOn = ({ tag }: { tag: string }) => {
  useKeepAwake(tag)
  return null
}

export default KeepScreenOn
