// «γράφει», «Ψάχνω στα δεδομένα» με τελείες που κινούνται. Το ρολόι τρέχει στο ίδιο το στοιχείο,
// οπότε το πάνελ δεν ξαναζωγραφίζεται σε κάθε βήμα.
import type { ClientSurface, RenderElement } from 'claude-code'

export type DotsProps = { text: string }
type Local = { n: number }

export default function Dots(props: DotsProps, surface: ClientSurface<Local>): RenderElement {
  const { Text } = surface.elements
  if (surface.state === undefined) {
    surface.every(400, () => surface.setState({ n: ((surface.state?.n ?? 0) + 1) % 4 }))
    surface.setState({ n: 0 })
  }
  if (surface.isMotionReduced) {
    return <Text dimColor>{`${props.text}…`}</Text>
  }
  const n = surface.state?.n ?? 0

  // σταθερό πλάτος: οι τελείες δεν σπρώχνουν ό,τι ακολουθεί
  return <Text dimColor>{`${props.text}${'.'.repeat(n)}${' '.repeat(3 - n)}`}</Text>
}
