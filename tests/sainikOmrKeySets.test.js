import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerKeyFromBank } from '../src/lib/omrKey.js'
import { flavourItems } from '../src/lib/missionSainikPick.js'
import { orderedSections, mergePaperConfig } from '../src/lib/missionSainikPaper.js'

const q = (id, section, by, answer) => ({ id, section, uploaded_by: by, answer, question: 'q' + id })
const bank = [q(1, 'M', 'T1', 'A'), q(2, 'M', 'T2', 'C'), q(3, 'M', 'T1', 'A'), q(4, 'M', 'T2', 'C'), q(5, 'G', 'T1', 'D')]

test('several sets on: Set A and Set B keys follow each teacher\'s own questions', () => {
  for (const [set, idx] of [['A', 0], ['B', 1]]) {
    const { key } = answerKeyFromBank([{ label: 'M', q: 2 }], bank, { set, byVersion: true })
    assert.deepEqual(key, flavourItems(bank.filter(x => x.section === 'M'), 2, idx).map(x => x.answer))
  }
})

test('the key follows the paper\'s subject order and leaves out unticked subjects', () => {
  const sections = [{ label: 'M', q: 2 }, { label: 'G', q: 1 }]
  const swapped = orderedSections(sections, mergePaperConfig(sections, { sections: [{ label: 'G' }, { label: 'M' }] }))
  assert.deepEqual(answerKeyFromBank(swapped, bank).key, ['D', 'A', 'C'])
  const onlyM = orderedSections(sections, mergePaperConfig(sections, { sections: [{ label: 'M' }, { label: 'G', include: false }] }))
  assert.deepEqual(answerKeyFromBank(onlyM, bank).key, ['A', 'C'])
})
