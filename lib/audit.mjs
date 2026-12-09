import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { classifyEmail } from './patch.mjs'

const SEP = '\u001f'

/** Runs `git log` for a repository and returns one record per commit. */
export function readLog(repoPath) {
  const format = ['%H', '%ae', '%an', '%aI', '%s'].join(SEP)
  const out = execFileSync(
    'git',
    ['-C', repoPath, 'log', '--all', '--date=iso-strict', `--format=${format}`],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )

  return out
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [sha, email, name, date, subject] = line.split(SEP)
      return { sha, email, name, date, subject }
    })
}

/** Collapses commit records into one row per distinct author email. */
export function summarizeEmails(records = []) {
  const byEmail = new Map()

  for (const record of records) {
    const email = (record.email || '').trim()
    const key = email || '(missing)'
    const current = byEmail.get(key) ?? {
      email: key,
      name: record.name || '',
      commits: 0,
      firstSeen: record.date || '',
      lastSeen: record.date || '',
      status: classifyEmail(email),
      sample: record.subject || '',
    }
    current.commits += 1
    if (record.date && (!current.firstSeen || record.date < current.firstSeen)) current.firstSeen = record.date
    if (record.date && (!current.lastSeen || record.date > current.lastSeen)) current.lastSeen = record.date
    byEmail.set(key, current)
  }

  return [...byEmail.values()].sort((a, b) => b.commits - a.commits || a.email.localeCompare(b.email))
}

export function findRepos(root) {
  const found = []
  if (existsSync(path.join(root, '.git'))) found.push(root)

  let entries = []
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return found
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const candidate = path.join(root, entry.name)
    if (existsSync(path.join(candidate, '.git'))) found.push(candidate)
  }

  return found
}

/**
 * Commit count without reading every commit message. `rev-list --count` is much
 * cheaper than parsing a full `git log` when the page only needs the denominator.
 */
export function countCommits(repoPath) {
  try {
    const out = execFileSync('git', ['-C', repoPath, 'rev-list', '--count', '--all'], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
    return Number(out) || 0
  } catch {
    return 0
  }
}
