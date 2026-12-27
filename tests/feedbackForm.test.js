import test from 'node:test'
import assert from 'node:assert/strict'
import { fullInstitute } from '../src/lib/printHead.js'
import { feedbackFormsHtml, FORM_POINTS } from '../src/lib/feedbackForm.js'

const pages = html => html.split('<section class="card">').length - 1

test('feedback form: one page per student, a blank one when there are none, names escaped', () => {
  const two = feedbackFormsHtml([{ name: 'Asha <b>', gcc: '1', batch: 'A' }, { name: 'Bina' }])
  assert.equal(pages(two), 2)
  assert.ok(two.includes('Asha &lt;b&gt;'))
  const blank = feedbackFormsHtml([])
  assert.equal(pages(blank), 1)
  for (const i of FORM_POINTS) assert.ok(blank.includes(i))
  assert.ok(blank.includes('Signature of Parent / Guardian'))
})

test('print heading: the seal and every known detail are printed, unknown ones left out', () => {
  const institute = fullInstitute({ name: 'G', address: 'Khangabok', phone: '1', website: 'g.in', established: '2016' }, { phone: '', address: 'New <road>' })
  const html = feedbackFormsHtml([], { institute, seal: '/seal.webp' })
  for (const x of ['src="/seal.webp"', 'New &lt;road&gt;  •  Estd. 2016', 'Phone: 1', '<p>g.in</p>']) assert.ok(html.includes(x), x)
  assert.ok(!feedbackFormsHtml([]).includes('class="legacy" src') && !feedbackFormsHtml([]).includes('Phone:'))
})

test('feedback form: the student photo is printed, with an empty box when there is none', () => {
  const html = feedbackFormsHtml([{ name: 'Asha', photo: 'https://x/a.jpg' }, { name: 'Bina' }])
  assert.equal(html.split('<img src="https://x/a.jpg"').length - 1, 1)
  assert.ok(html.includes('<div class="photo"><span>Affix') && html.includes('Your suggestion'))
})
