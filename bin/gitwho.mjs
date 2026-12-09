#!/usr/bin/env node
import process from 'node:process'
import path from 'node:path'
import { patchUrl, parsePatch, parseTarget } from '../lib/patch.mjs'
import { findRepos, readLog, summarizeEmails } from '../lib/audit.mjs'
import { startServer } from '../lib/server.mjs'

const HELP = `
gitwho — see the identity a commit actually carries, and audit your own repos.

Usage
  gitwho commit <url|owner/repo@sha>   Show the raw From header of one commit
  gitwho audit [path] [--all]          List author emails in your local repos
  gitwho serve [path] [--port=4190]    Local page for YOUR commits only
  gitwho --help

Options
  --json     Machine-readable output
  --all      With audit, also scan direct subdirectories that are git repos

What this deliberately does NOT do
  There is no username → email lookup, no repo->all-authors dump, and no
  pagination over somebody else's history. One commit at a time, or your own
  repositories. Anything else is a harvesting tool, not a privacy tool.
`

const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith('--')))
const plain = args.filter((a) => !a.startsWith('--'))
const json = flags.has('--json')

function paint(code, text) {
  if (json || !process.stdout.isTTY) return text
  return `\u001b[${code}m${text}\u001b[0m`
}
const bold = (t) => paint('1', t)
const dim = (t) => paint('2', t)
const red = (t) => paint('31', t)
const green = (t) => paint('32', t)

function remediation() {
  const lines = [
    '',
    bold('Stop future leaks'),
    '  1. GitHub → Settings → Emails → tick "Keep my email addresses private".',
    '  2. git config --global user.email "<id>+<username>@users.noreply.github.com"',
    '  3. git config --global user.useConfigOnly true',
    '',
    bold('Already-pushed commits'),
    '  History rewriting is the only fix for commits that are already public:',
    '    git filter-repo --email-callback \'return email.replace(b"you@real.com", b"<id>+<user>@users.noreply.github.com")\'',
    '  Force-push afterwards, and expect forks to keep the old objects.',
  ]
  return lines.join('\n')
}

async function commitCommand(target) {
  const parsed = parseTarget(target)
  if (!parsed) {
    console.error(`Could not read a commit from: ${target}`)
    console.error('Expected https://github.com/owner/repo/commit/<sha> or owner/repo@<sha>')
    return 1
  }

  const url = patchUrl(parsed)
  const response = await fetch(url, { headers: { 'User-Agent': 'gitwho' } })

  if (!response.ok) {
    console.error(`${response.status} ${response.statusText} for ${url}`)
    if (response.status === 404) console.error('Commit not found, or the repository is private.')
    return 1
  }

  const info = { ...parsePatch(await response.text()), repo: `${parsed.owner}/${parsed.repo}`, url }

  if (json) {
    console.log(JSON.stringify(info, null, 2))
    return info.status === 'exposed' ? 0 : 0
  }

  console.log('')
  console.log(`${bold('repo')}    ${info.repo}`)
  console.log(`${bold('commit')}  ${info.commit || parsed.sha}`)
  console.log(`${bold('date')}    ${info.date || 'unknown'}`)
  console.log(`${bold('subject')} ${info.subject || '(none)'}`)
  console.log('')
  console.log(`${bold('author')}  ${info.author.name || '(unknown)'}`)
  console.log(`${bold('email')}   ${info.email || '(none found)'}`)

  if (info.status === 'exposed') {
    console.log(`${bold('status')}  ${red('EXPOSED')} — a real mailbox, readable by anyone`)
    console.log(dim(`        https://github.com/${info.repo}/commit/${info.commit || parsed.sha}.patch`))
    console.log(remediation())
  } else if (info.status === 'noreply') {
    console.log(`${bold('status')}  ${green('noreply')} — GitHub relay address, nothing personal leaked`)
  } else {
    console.log(`${bold('status')}  ${dim('unknown')} — no parsable author email in this patch`)
  }
  console.log('')
  return 0
}

function auditCommand(target, all) {
  const root = path.resolve(target || '.')
  const repos = all ? findRepos(root) : [root]

  if (!repos.length) {
    console.error(`No git repository found at ${root}`)
    return 1
  }

  const report = []
  for (const repo of repos) {
    let records = []
    try {
      records = readLog(repo)
    } catch {
      continue
    }
    report.push({ repo, authors: summarizeEmails(records) })
  }

  if (json) {
    console.log(JSON.stringify(report, null, 2))
    return 0
  }

  let exposed = 0
  for (const { repo, authors } of report) {
    if (!authors.length) continue
    console.log('')
    console.log(bold(repo))
    for (const row of authors) {
      if (row.status === 'exposed') exposed += 1
      const tag =
        row.status === 'exposed' ? red('exposed') :
        row.status === 'noreply' ? green('noreply') :
        dim('unknown')
      const commits = `${row.commits} commit${row.commits === 1 ? '' : 's'}`
      console.log(`  ${tag.padEnd(18)} ${row.email}  ${dim(`(${commits}, last ${row.lastSeen.slice(0, 10) || 'n/a'})`)}`)
    }
  }

  console.log('')
  if (exposed) {
    console.log(red(`${exposed} author email${exposed === 1 ? '' : 's'} exposed across ${report.length} repo${report.length === 1 ? '' : 's'}.`))
    console.log(remediation())
  } else {
    console.log(green('No exposed author emails found.'))
  }
  console.log('')
  return 0
}

async function serveCommand(target) {
  const root = path.resolve(target || '.')
  const portFlag = args.find((a) => a.startsWith('--port'))
  const port = portFlag && portFlag.includes('=') ? Number(portFlag.split('=')[1]) : 4190

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`Invalid port: ${port}`)
    return 1
  }

  const { url, report } = await startServer({ root, port })

  console.log('')
  console.log(`${bold('gitwho')}  ${dim(root)}`)
  console.log(`  ${bold(url)}`)
  console.log(dim('  Bound to 127.0.0.1. No username field: the target comes from git config.'))
  console.log('')
  console.log(dim('  Auditing local history (this can take a few seconds)…'))

  const audit = report()

  console.log('')
  console.log(`${bold('repos')}   ${audit.repos.length}`)
  for (const email of audit.identities) {
    console.log(`${bold('email')}   ${email}`)
  }

  if (audit.exposedCommits) {
    console.log(`${bold('status')}  ${red('EXPOSED')} — ${audit.exposedCommits} commit${audit.exposedCommits === 1 ? '' : 's'} in ${audit.exposed.length} repo${audit.exposed.length === 1 ? '' : 's'}`)
  } else if (audit.identities.length) {
    console.log(`${bold('status')}  ${green('noreply')} — nothing personal leaks`)
  } else {
    console.log(`${bold('status')}  no committer identity configured in git config`)
  }

  console.log(dim('  Ctrl+C to stop.'))
  console.log('')

  // Keep the process alive until the user interrupts it.
  await new Promise(() => {})
  return 0
}

async function main() {
  if (!args.length || flags.has('--help') || args.includes('-h')) {
    console.log(HELP.trim())
    return 0
  }

  const [command, ...rest] = plain
  if (command === 'commit') {
    if (!rest[0]) {
      console.error('Usage: gitwho commit <url|owner/repo@sha>')
      return 1
    }
    return commitCommand(rest[0])
  }
  if (command === 'audit') {
    return auditCommand(rest[0], flags.has('--all'))
  }
  if (command === 'serve') {
    return serveCommand(rest[0])
  }

  console.error(`Unknown command: ${command}`)
  console.log(HELP.trim())
  return 1
}

main().then((code) => process.exit(code)).catch((error) => {
  console.error(error?.message || error)
  process.exit(1)
})
