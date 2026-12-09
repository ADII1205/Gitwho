import { execFileSync } from 'node:child_process'
import { classifyEmail } from './patch.mjs'

const MAX_BUFFER = 64 * 1024 * 1024

function git(repoPath, args) {
  return execFileSync('git', ['-C', repoPath, ...args], {
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    // Never let a credential prompt stall a synchronous read.
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

/** Parses the shapes a GitHub remote can take. */
export function parseRemoteUrl(url = '') {
  const value = String(url).trim()
  const match = /github\.com[:/]+([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(value)
  if (!match) return null
  return { owner: match[1], repo: match[2] }
}

/**
 * The identity this machine commits as. This is the ownership proof: the
 * audit target comes from git config, not from a text box, so the tool cannot
 * be pointed at somebody else without already knowing their address.
 */
export function readIdentity(repoPath = '.') {
  // One process instead of two: spawn overhead dominates on Windows/OneDrive.
  const listing = tryGit(repoPath, ['config', '--get-regexp', '^user\\.(name|email)$'])
  const config = {}
  for (const line of listing.split(/\r?\n/)) {
    const match = /^user\.(name|email)\s+(.*)$/.exec(line)
    if (match) config[match[1]] = match[2].trim()
  }

  const email = config.email || ''
  return {
    name: config.name || '',
    email,
    status: classifyEmail(email),
  }
}

const remoteCache = new Map()

/** `remote get-url` spawns a process, so the answer is cached per repository. */
export function readRemote(repoPath = '.') {
  if (remoteCache.has(repoPath)) return remoteCache.get(repoPath)
  const url = tryGit(repoPath, ['remote', 'get-url', 'origin'])
  const remote = url ? parseRemoteUrl(url) : null
  remoteCache.set(repoPath, remote)
  return remote
}

export function readHandle(repoPath = '.') {
  const remote = readRemote(repoPath)
  return remote ? remote.owner : ''
}

function tryGit(repoPath, args) {
  try {
    return git(repoPath, args)
  } catch {
    return ''
  }
}

export function commitUrl(repoPath, sha) {
  const remote = readRemote(repoPath)
  if (!remote) return ''
  return `https://github.com/${remote.owner}/${remote.repo}/commit/${sha}`
}

/** Commits whose author header matches this exact email. */
export function commitsByEmail(repoPath, email, limit = 200) {
  if (!email) return []

  let out = ''
  try {
    out = git(repoPath, [
      'log', '--all',
      `--author=<${email}>`,
      `--max-count=${limit}`,
      '--format=%H%x1f%aI%x1f%s',
    ])
  } catch {
    return []
  }

  // Resolve the remote once instead of spawning `git remote` per commit.
  const remote = readRemote(repoPath)
  const base = remote ? `https://github.com/${remote.owner}/${remote.repo}/commit` : ''

  return out
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [sha, date, subject] = line.split('\u001f')
      const url = base ? `${base}/${sha}` : ''
      return { sha, date, subject, url, patch: url ? `${url}.patch` : '' }
    })
}
