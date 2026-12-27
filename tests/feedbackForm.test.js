import test from 'node:test'
import assert from 'node:assert/strict'
import { feedbackFormsHtml, FORM_GROUPS } from '../src/lib/feedbackForm.js'

const pages = html => html.split('<section class="card">').length - 1

test('feedback form: one page per student, a blank one when there are none, names escaped', () => {
  const two = feedbackFormsHtml([{ name: 'Asha <b>', gcc: '1', batch: 'A' }, { name: 'Bina' }])
  assert.equal(pages(two), 2)
  assert.ok(two.includes('Asha &lt;b&gt;'))
  const blank = feedbackFormsHtml([])
  assert.equal(pages(blank), 1)
  for (const [, items] of FORM_GROUPS) for (const i of items) assert.ok(blank.includes(i))
  assert.ok(blank.includes('Signature of Parent / Guardian'))
})
