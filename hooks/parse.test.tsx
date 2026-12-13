import { expect, test } from 'claude-code/testing'

import { parseOutline, setHeader, stripMarkers } from './parse'

// The example of §7.1, as the AI writes it, with the header that the mod adds.
const RAW = [
  '<!--dd:outline folder=2026-11-29-kanei-syggrafea-34 v=2-->',
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '1. Διαβάζει τις οδηγίες (~1′) <!--dd:odigies-->',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται κάθε στοιχείο στην οθόνη <!--dd:pou-vrisketai-->',
  '   - μέτρηση θολώματος <!--dd:tholoma new-->',
  '',
  'Χρόνος από άλλη ματιά: 8′ εργαλεία, 26′ μοντέλο <!--dd:xronos-->',
  '',
  '**Ανοιχτά ερωτήματα**',
  '- Αξίζει να μετριέται η θέση μία φορά ανά σκηνή; <!--dd:thesi-ana-skini-->',
].join('\n')

test('the example of §7.1 gives points with name, number and depth', () => {
  const outline = parseOutline(RAW)

  expect(outline?.points.map(p => [p.id, p.path, p.depth])).toEqual([
    ['odigies', '1', 0],
    ['metra', '3', 0],
    ['pou-vrisketai', '3.1', 1],
    ['tholoma', '3.2', 1],
    ['xronos', '', 0],
    ['thesi-ana-skini', '', 0],
  ])
  expect(outline?.points[3]?.change).toBe('new')
  expect(outline?.title).toBe('Τι κάνει ο συγγραφέας (~34′)')
})

test('text without <!--dd:outline--> is not an outline', () => {
  expect(parseOutline('Δεν υπάρχει ακόμα εικόνα.')).toBeNull()
})

test('the header gives folder and version', () => {
  const outline = parseOutline(RAW)

  expect(outline?.folder).toBe('2026-11-29-kanei-syggrafea-34')
  expect(outline?.version).toBe(2)
})

test('the body has no hidden comments', () => {
  const outline = parseOutline(RAW)

  expect(outline?.body).not.toContain('<!--')
  expect(stripMarkers(RAW)).not.toContain('<!--')
  expect(outline?.body).toContain('μέτρηση θολώματος')
})

test('an item without a name does not become a point', () => {
  const outline = parseOutline(`${RAW}\n- σημείο χωρίς όνομα`)

  expect(outline?.points.map(p => p.text)).not.toContain('σημείο χωρίς όνομα')
  expect(outline?.body).toContain('σημείο χωρίς όνομα')
})

test('a second identical name gets -2', () => {
  const outline = parseOutline(['<!--dd:outline-->', '**Τίτλος**', '- πρώτο <!--dd:a-->', '- δεύτερο <!--dd:a-->'].join('\n'))

  expect(outline?.points.map(p => p.id)).toEqual(['a', 'a-2'])
})

test('setHeader changes only the header', () => {
  const before = parseOutline(RAW)
  const after = parseOutline(setHeader(RAW, 'f', 3))

  expect(after?.folder).toBe('f')
  expect(after?.version).toBe(3)
  expect(after?.points).toEqual(before?.points)
})

test('a paragraph under a point, a third level, and a summary line', () => {
  const outline = parseOutline(
    [
      '<!--dd:outline-->',
      '**Τίτλος**',
      '',
      '2. Τι κρατήθηκε: <!--dd:kept-->',
      '   - ο έλεγχος με γράφο <!--dd:graph-->',
      '',
      '   Όλα αυτά έγιναν merge. <!--dd:merged-->',
      '4. Πού πάει ο χρόνος <!--dd:time-->',
      '   - Ο συγγραφέας <!--dd:writer-->',
      '      - Μετρά κάθε στοιχείο <!--dd:measure changed-->',
      '',
      'Παλιά: χρώματα, γραμματοσειρές <!--dd:summary-->',
    ].join('\n'),
  )

  expect(outline?.points.map(p => [p.id, p.path, p.depth, p.parentId ?? '-', p.kind])).toEqual([
    ['kept', '2', 0, '-', 'item'],
    ['graph', '2.1', 1, 'kept', 'item'],
    ['merged', '', 1, 'kept', 'para'],
    ['time', '4', 0, '-', 'item'],
    ['writer', '4.1', 1, 'time', 'item'],
    ['measure', '4.1.1', 2, 'writer', 'item'],
    ['summary', '', 0, '-', 'summary'],
  ])
  expect(outline?.points[5]?.change).toBe('changed')
})

test('a header in the middle of the text is not an outline', () => {
  const head = RAW.split('\n')[0] ?? ''

  expect(parseOutline(`Το mod ψάχνει την κεφαλή \`${head}\` στο κείμενο.`)).toBeNull()
  expect(parseOutline(`Ορίστε:\n\n${RAW}`)).toBeNull()
  expect(parseOutline(`\n\n${RAW}`)?.points.length).toBe(6)
})

test('a point with fixed is read as fixed', () => {
  const o = parseOutline('<!--dd:outline-->\n**Τ**\n\n1. Α <!--dd:a fixed-->\n2. Β <!--dd:b-->')

  expect(o?.points[0]?.change).toBe('fixed')
  expect(o?.points[1]?.change).toBeUndefined()
})
