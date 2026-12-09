import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countExposed, renderSummary } from '../scripts/summary.mjs'

const exposed = [
  {
    repo: '/home/runner/work/repo/repo',
    authors: [
      { email: 'you@gmail.com', commits: 12, status: 'exposed', lastSeen: '2026-12-08T10:00:00+05:30' },
      { email: '123+you@users.noreply.github.com', commits: 3, status: 'noreply', lastSeen: '2026-12-09T10:00:00+05:30' },
    ],
  },
]

const clean = [
  {
    repo: '/home/runner/work/repo/repo',
    authors: [
      { email: '123+you@users.noreply.github.com', commits: 40, status: 'noreply', lastSeen: '2026-12-09T10:00:00+05:30' },
    ],
  },
]

test('counts only exposed addresses', () => {
  assert.equal(countExposed(exposed), 1)
  assert.equal(countExposed(clean), 0)
  assert.equal(countExposed([]), 0)
})

test('renders a table with the repository basename and commit count', () => {
  const md = renderSummary(exposed)
  assert.match(md, /^## Email exposure audit/)
  assert.match(md, /\| `repo` \| `you@gmail\.com` \| 12 \| 2026-12-08 \|/)
  assert.match(md, /Keep my email addresses private/)
})

test('never lists a noreply address as a finding', () => {
  const md = renderSummary(exposed)
  assert.doesNotMatch(md, /123\+you@users\.noreply\.github\.com/)
})

test('reports a clean result without a table', () => {
  const md = renderSummary(clean)
  assert.match(md, /No exposed author emails found/)
  assert.doesNotMatch(md, /\| Repository \|/)
})

test('handles an empty report', () => {
  assert.match(renderSummary([]), /No exposed author emails found/)
})
