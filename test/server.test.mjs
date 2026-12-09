import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderPage } from '../lib/server.mjs'

const commit = {
  sha: '4c1f2a9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39',
  date: '2026-12-08T22:40:34+05:30',
  subject: 'chore: add community health files',
  url: 'https://github.com/ADII1205/repo/commit/4c1f2a9',
  patch: 'https://github.com/ADII1205/repo/commit/4c1f2a9.patch',
}

const exposedReport = {
  root: '/home/you/code',
  repos: [],
  exposed: [
    {
      path: '/home/you/code/repo',
      label: 'ADII1205/repo',
      identity: { name: 'You', email: 'you@gmail.com', status: 'exposed' },
      commits: [commit],
      total: 9,
    },
  ],
  clean: [
    {
      path: '/home/you/code/other',
      label: 'ADII1205/other',
      identity: { name: 'You', email: '123+you@users.noreply.github.com', status: 'noreply' },
      commits: [],
      total: 4,
    },
  ],
  unknown: [
    { path: '/home/you/code/fresh', label: 'fresh', identity: { name: '', email: '', status: 'unknown' }, commits: [], total: 0 },
  ],
  exposedCommits: 1,
  identities: ['you@gmail.com', '123+you@users.noreply.github.com'],
}

test('renders the exposed commit with a link to its raw patch', () => {
  const html = renderPage(exposedReport)
  assert.match(html, /<h2>ADII1205\/repo<\/h2>/)
  assert.match(html, /you@gmail\.com/)
  assert.match(html, /href="https:\/\/github\.com\/ADII1205\/repo\/commit\/4c1f2a9\.patch"/)
  assert.match(html, /2026-12-08/)
  assert.match(html, /exposed — 1 commit readable by anyone/)
})

test('never prints the noreply address as a finding inside a repo block', () => {
  const html = renderPage(exposedReport)
  const repoBlock = html.split('<section class="repo">')[1].split('</section>')[0]
  assert.doesNotMatch(repoBlock, /123\+you@users\.noreply\.github\.com/)
  assert.match(repoBlock, /you@gmail\.com/)
})

test('lists clean and unconfigured repositories separately', () => {
  const html = renderPage(exposedReport)
  assert.match(html, /<h2 class="block-title">Clean<\/h2>/)
  assert.match(html, /<h2 class="block-title">Not configured<\/h2>/)
  assert.match(html, /no identity in git config/)
})

test('escapes commit subjects so a patch cannot inject markup', () => {
  const html = renderPage({
    ...exposedReport,
    exposed: [{ ...exposedReport.exposed[0], commits: [{ ...commit, subject: '<img src=x onerror=alert(1)>' }] }],
  })
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /&lt;img src=x/)
})

test('shows an empty state when there is nothing to audit', () => {
  const html = renderPage({
    root: '/tmp/empty',
    repos: [],
    exposed: [],
    clean: [],
    unknown: [],
    exposedCommits: 0,
    identities: [],
  })
  assert.match(html, /No git repository here/)
  assert.match(html, /no committer identity configured/)
  assert.doesNotMatch(html, /class="fix"/)
})
