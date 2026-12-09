import { expect, test } from 'claude-code/testing'

import { folderName, latin, pointFile } from './names'

test('latin', () => {
  expect(latin('Ανάλυση συγγραφέα', 3)).toBe('analysi-syggrafea')
  expect(latin('Τι κάνει ο συγγραφέας (~34′)', 3)).toBe('kanei-syggrafeas-34')
  expect(latin('φωτογραφίες ακριβό', 3)).toBe('fotografies-akrivo')
  expect(latin('7–12′', 3)).toBe('7-12')
  expect(latin('Ουρανός θάλασσα ψάρι ξύλο χώμα', 5)).toBe('ouranos-thalassa-psari-xylo-choma')
})

test('folderName', async () => {
  expect(await folderName('2026-11-29', 'Ανάλυση συγγραφέα', async () => false)).toBe('2026-11-29-analysi-syggrafea')
})

test('φάκελος που υπάρχει παίρνει -2', async () => {
  const taken = async (n: string) => n === '2026-11-29-analysi-syggrafea'

  expect(await folderName('2026-11-29', 'Ανάλυση συγγραφέα', taken)).toBe('2026-11-29-analysi-syggrafea-2')
})

test('pointFile', () => {
  expect(pointFile('3.2', 'pou-vrisketai')).toBe('3.2-pou-vrisketai.md')
  expect(pointFile('', 'xronos')).toBe('xronos.md')
})
