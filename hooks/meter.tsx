// "Searching and checking · 1:42 · 12.3k tokens · 7 tool uses": the panel's wait. Once a second it asks the mod for the
// line (`ui.message`), which hands it back as new props: only this line is redrawn, not the panel.
import type { ClientSurface, RenderElement } from 'claude-code'

export type MeterProps = { text: string }
type Local = { isAsking: true }

export default function Meter(props: MeterProps, surface: ClientSurface<Local>): RenderElement {
  const { Text } = surface.elements
  if (surface.state === undefined) {
    surface.every(1000, () => surface.post({}))
    surface.setState({ isAsking: true })
  }

  return <Text dimColor>{props.text}</Text>
}
