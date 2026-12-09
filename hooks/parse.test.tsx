import { expect, test } from 'claude-code/testing'

import { parseOutline, setHeader, stripMarkers } from './parse'

// Το παράδειγμα του §7.1, όπως το γράφει το AI, με την κεφαλή που βάζει το mod.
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

test('το παράδειγμα του §7.1 δίνει σημεία με όνομα, αριθμό και βάθος', () => {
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

test('κείμενο χωρίς <!--dd:outline--> δεν είναι outline', () => {
  expect(parseOutline('Δεν υπάρχει ακόμα εικόνα.')).toBeNull()
})

test('η κεφαλή δίνει φάκελο και έκδοση', () => {
  const outline = parseOutline(RAW)

  expect(outline?.folder).toBe('2026-11-29-kanei-syggrafea-34')
  expect(outline?.version).toBe(2)
})

test('το body δεν έχει κρυφά σχόλια', () => {
  const outline = parseOutline(RAW)

  expect(outline?.body).not.toContain('<!--')
  expect(stripMarkers(RAW)).not.toContain('<!--')
  expect(outline?.body).toContain('μέτρηση θολώματος')
})

test('σημείο χωρίς όνομα δεν γίνεται σημείο', () => {
  const outline = parseOutline(`${RAW}\n- σημείο χωρίς όνομα`)

  expect(outline?.points.map(p => p.text)).not.toContain('σημείο χωρίς όνομα')
  expect(outline?.body).toContain('σημείο χωρίς όνομα')
})

test('δεύτερο ίδιο όνομα παίρνει -2', () => {
  const outline = parseOutline(['<!--dd:outline-->', '**Τίτλος**', '- πρώτο <!--dd:a-->', '- δεύτερο <!--dd:a-->'].join('\n'))

  expect(outline?.points.map(p => p.id)).toEqual(['a', 'a-2'])
})

test('το setHeader αλλάζει μόνο την κεφαλή', () => {
  const before = parseOutline(RAW)
  const after = parseOutline(setHeader(RAW, 'f', 3))

  expect(after?.folder).toBe('f')
  expect(after?.version).toBe(3)
  expect(after?.points).toEqual(before?.points)
})

test('παράγραφος κάτω από σημείο, τρίτο επίπεδο και γραμμή σύνοψης', () => {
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

test('κεφαλή στη μέση του κειμένου δεν είναι outline', () => {
  const head = RAW.split('\n')[0] ?? ''

  expect(parseOutline(`Το mod ψάχνει την κεφαλή \`${head}\` στο κείμενο.`)).toBeNull()
  expect(parseOutline(`Ορίστε:\n\n${RAW}`)).toBeNull()
  expect(parseOutline(`\n\n${RAW}`)?.points.length).toBe(6)
})

test('σημείο με fixed διαβάζεται διορθωμένο', () => {
  const o = parseOutline('<!--dd:outline-->\n**Τ**\n\n1. Α <!--dd:a fixed-->\n2. Β <!--dd:b-->')

  expect(o?.points[0]?.change).toBe('fixed')
  expect(o?.points[1]?.change).toBeUndefined()
})
