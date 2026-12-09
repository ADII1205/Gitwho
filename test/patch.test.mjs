import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyEmail, parseIdentity, parsePatch, parseTarget, patchUrl } from '../lib/patch.mjs'

const SAMPLE = [
  'From 4c1f2a9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39 Mon Sep 17 00:00:00 2001',
  'From: Priya Sharma <priya@realmail.com>',
  'Date: Tue, 8 Dec 2026 15:06:21 +0530',
  'Subject: [PATCH] docs: add COD reconciliation checklist',
  '',
  'Body line.',
  '---',
  ' README.md | 2 +-',
  ' 1 file changed, 1 insertion(+), 1 deletion(-)',
  '',
  'diff --git a/README.md b/README.md',
].join('\n')

test('classifies GitHub noreply addresses', () => {
  assert.equal(classifyEmail('12345678+priya@users.noreply.github.com'), 'noreply')
  assert.equal(classifyEmail('priya@users.noreply.github.com'), 'noreply')
  assert.equal(classifyEmail('priya@realmail.com'), 'exposed')
  assert.equal(classifyEmail(''), 'unknown')
  assert.equal(classifyEmail('not-an-email'), 'unknown')
})

test('parses "Name <email>" identities, with or without a name', () => {
  assert.deepEqual(parseIdentity('Priya Sharma <priya@realmail.com>'), {
    name: 'Priya Sharma', email: 'priya@realmail.com',
  })
  assert.deepEqual(parseIdentity('"Adhiraj" <a@b.com>'), { name: 'Adhiraj', email: 'a@b.com' })
  assert.deepEqual(parseIdentity('ghost'), { name: 'ghost', email: '' })
})

test('extracts commit, author, email and status from a patch', () => {
  const info = parsePatch(SAMPLE)
  assert.equal(info.commit, '4c1f2a9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39')
  assert.equal(info.author.name, 'Priya Sharma')
  assert.equal(info.email, 'priya@realmail.com')
  assert.equal(info.status, 'exposed')
  assert.equal(info.subject, 'docs: add COD reconciliation checklist')
  assert.equal(info.hasDiff, true)
})

test('marks a noreply author as safe', () => {
  const info = parsePatch(SAMPLE.replace('priya@realmail.com', '123+priya@users.noreply.github.com'))
  assert.equal(info.status, 'noreply')
})

test('survives a patch with no author header', () => {
  const info = parsePatch('not a patch at all')
  assert.equal(info.commit, '')
  assert.equal(info.email, '')
  assert.equal(info.status, 'unknown')
  assert.equal(info.hasDiff, false)
})

test('accepts the URL shapes people actually copy', () => {
  const sha = '4c1f2a9'
  assert.deepEqual(parseTarget(`https://github.com/ADII1205/skinline/commit/${sha}`), {
    owner: 'ADII1205', repo: 'skinline', sha,
  })
  assert.deepEqual(parseTarget(`https://github.com/ADII1205/skinline/commit/${sha}.patch`), {
    owner: 'ADII1205', repo: 'skinline', sha,
  })
  assert.deepEqual(parseTarget(`ADII1205/skinline@${sha}`), { owner: 'ADII1205', repo: 'skinline', sha })
  assert.equal(parseTarget('nonsense'), null)
  assert.equal(parseTarget('https://github.com/ADII1205/skinline/pull/3'), null)
})

test('builds the patch URL GitHub serves', () => {
  assert.equal(
    patchUrl({ owner: 'a', repo: 'b', sha: 'c1' }),
    'https://github.com/a/b/commit/c1.patch',
  )
})
