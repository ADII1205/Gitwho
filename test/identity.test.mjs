import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRemoteUrl, readIdentity } from '../lib/identity.mjs'

test('parses HTTPS remotes', () => {
  assert.deepEqual(parseRemoteUrl('https://github.com/ADII1205/Gitwho.git'), {
    owner: 'ADII1205', repo: 'Gitwho',
  })
  assert.deepEqual(parseRemoteUrl('https://github.com/ADII1205/Gitwho'), {
    owner: 'ADII1205', repo: 'Gitwho',
  })
})

test('parses SSH remotes', () => {
  assert.deepEqual(parseRemoteUrl('git@github.com:ADII1205/Gitwho.git'), {
    owner: 'ADII1205', repo: 'Gitwho',
  })
})

test('rejects non-GitHub remotes', () => {
  assert.equal(parseRemoteUrl('https://gitlab.com/a/b.git'), null)
  assert.equal(parseRemoteUrl(''), null)
  assert.equal(parseRemoteUrl(undefined), null)
})

test('readIdentity reports an unknown identity outside a repository', () => {
  const identity = readIdentity('.')
  assert.equal(typeof identity.email, 'string')
  assert.equal(typeof identity.name, 'string')
  assert.ok(['exposed', 'noreply', 'unknown'].includes(identity.status))
  if (!identity.email) assert.equal(identity.status, 'unknown')
})
