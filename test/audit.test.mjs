import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeEmails } from '../lib/audit.mjs'

const records = [
  { sha: 'a', email: 'priya@realmail.com', name: 'Priya', date: '2026-12-01T10:00:00+05:30', subject: 'first' },
  { sha: 'b', email: 'priya@realmail.com', name: 'Priya', date: '2026-12-03T10:00:00+05:30', subject: 'second' },
  { sha: 'c', email: '123+priya@users.noreply.github.com', name: 'Priya', date: '2026-12-04T10:00:00+05:30', subject: 'third' },
  { sha: 'd', email: '', name: 'Bot', date: '2026-12-05T10:00:00+05:30', subject: 'empty' },
]

test('groups commits by email and counts them', () => {
  const rows = summarizeEmails(records)
  assert.equal(rows.length, 3)

  const real = rows.find((r) => r.email === 'priya@realmail.com')
  assert.equal(real.commits, 2)
  assert.equal(real.status, 'exposed')
  assert.equal(real.firstSeen, '2026-12-01T10:00:00+05:30')
  assert.equal(real.lastSeen, '2026-12-03T10:00:00+05:30')
})

test('flags noreply addresses as safe and missing ones as unknown', () => {
  const rows = summarizeEmails(records)
  assert.equal(rows.find((r) => r.email.endsWith('noreply.github.com')).status, 'noreply')
  assert.equal(rows.find((r) => r.email === '(missing)').status, 'unknown')
})

test('sorts by commit count, then email', () => {
  const rows = summarizeEmails(records)
  assert.deepEqual(rows.map((r) => r.email), [
    'priya@realmail.com',
    '(missing)',
    '123+priya@users.noreply.github.com',
  ])
})

test('handles an empty log', () => {
  assert.deepEqual(summarizeEmails([]), [])
})
