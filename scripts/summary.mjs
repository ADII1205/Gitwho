#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const basename = (value = '') => String(value).split(/[\\/]/).filter(Boolean).pop() || '.'

function exposedRows(report = []) {
  const rows = []
  for (const entry of report) {
    const repo = basename(entry.repo)
    for (const author of entry.authors ?? []) {
      if (author.status !== 'exposed') continue
      rows.push({ repo, ...author })
    }
  }
  return rows
}

export function countExposed(report = []) {
  return exposedRows(report).length
}

export function renderSummary(report = []) {
  const rows = exposedRows(report)
  const lines = []

  lines.push('## Email exposure audit', '')

  if (!rows.length) {
    lines.push('No exposed author emails found. Every commit uses a `@users.noreply.github.com` address.', '')
    return lines.join('\n')
  }

  const noun = rows.length === 1 ? 'address' : 'addresses'
  lines.push(`**${rows.length}** author ${noun} exposed in public git history.`, '')
  lines.push('Each of these is readable by anyone by appending `.patch` to a commit URL.', '')
  lines.push('| Repository | Email | Commits | Last seen |')
  lines.push('| --- | --- | ---: | --- |')

  for (const row of rows) {
    const last = (row.lastSeen || '').slice(0, 10) || 'n/a'
    lines.push(`| \`${row.repo}\` | \`${row.email}\` | ${row.commits} | ${last} |`)
  }

  lines.push('')
  lines.push('### Fix')
  lines.push('')
  lines.push('1. GitHub → Settings → Emails → tick **Keep my email addresses private**.')
  lines.push('2. `git config --global user.email "<id>+<username>@users.noreply.github.com"`')
  lines.push('3. `git config --global user.useConfigOnly true`')
  lines.push('')
  lines.push('Commits already pushed need a `git filter-repo` rewrite — see the README for the callback to use.')
  lines.push('')

  return lines.join('\n')
}

function main() {
  const [file, mode] = process.argv.slice(2)
  if (!file) {
    console.error('Usage: summary.mjs <audit.json> [--count]')
    return 2
  }

  const report = JSON.parse(readFileSync(file, 'utf8'))

  if (mode === '--count') {
    console.log(countExposed(report))
    return 0
  }

  console.log(renderSummary(report))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main())
}
