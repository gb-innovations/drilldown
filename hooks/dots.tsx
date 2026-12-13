// "writing" with moving dots (the check's wait has numbers instead: meter.tsx). The timer runs in the element itself,
// so the panel is not redrawn at every step.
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

  // fixed width: the dots do not push what follows
  return <Text dimColor>{`${props.text}${'.'.repeat(n)}${' '.repeat(3 - n)}`}</Text>
}
