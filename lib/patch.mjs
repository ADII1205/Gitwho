const NOREPLY = /@users\.noreply\.github\.com$/i

/**
 * GitHub hands out two noreply shapes:
 *   12345678+username@users.noreply.github.com
 *   username@users.noreply.github.com   (older accounts)
 * Anything else is a real mailbox that is readable from the public .patch URL.
 */
export function classifyEmail(email = '') {
  const value = String(email).trim()
  if (!value) return 'unknown'
  if (!value.includes('@')) return 'unknown'
  return NOREPLY.test(value) ? 'noreply' : 'exposed'
}

export function parseIdentity(value = '') {
  const text = String(value).trim()
  const match = /^(.*?)\s*<([^>]+)>\s*$/.exec(text)
  if (match) {
    return { name: unquote(match[1].trim()), email: match[2].trim() }
  }
  return { name: unquote(text), email: '' }
}

function unquote(text) {
  return text.replace(/^"(.*)"$/, '$1')
}

/**
 * The first line of a .patch is:
 *   From 4c1f2a9... Mon Sep 17 00:00:00 2001
 * followed by standard mail headers, then the diff.
 */
export function parsePatch(text) {
  const source = String(text ?? '')
  const lines = source.split(/\r?\n/)
  const headers = {}
  let commit = ''

  for (const line of lines.slice(0, 60)) {
    if (line.startsWith('diff --git ')) break
    if (!commit) {
      const first = /^From ([0-9a-f]{7,40}) /.exec(line)
      if (first) {
        commit = first[1]
        continue
      }
    }
    const header = /^(From|Date|Subject):\s?(.*)$/.exec(line)
    if (header) {
      const key = header[1].toLowerCase()
      if (!(key in headers)) headers[key] = header[2]
    }
  }

  const author = parseIdentity(headers.from)
  const body = source.split(/\r?\n\r?\n/)[1] ?? ''

  return {
    commit,
    author,
    email: author.email,
    status: classifyEmail(author.email),
    date: headers.date ?? '',
    subject: (headers.subject ?? '').replace(/^\[PATCH(?: \d+\/\d+)?\]\s*/i, ''),
    hasDiff: source.includes('diff --git '),
    body: body.slice(0, 400),
  }
}

/**
 * Accepts a commit URL in the shapes people actually copy:
 *   https://github.com/owner/repo/commit/<sha>
 *   https://github.com/owner/repo/commit/<sha>.patch
 *   owner/repo@<sha>
 */
export function parseTarget(input = '') {
  const raw = String(input).trim()

  const url = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/commit\/([0-9a-f]{7,40})/i.exec(raw)
  if (url) return { owner: url[1], repo: url[2].replace(/\.git$/, ''), sha: url[3].toLowerCase() }

  const short = /^([\w.-]+)\/([\w.-]+)@([0-9a-f]{7,40})$/i.exec(raw)
  if (short) return { owner: short[1], repo: short[2], sha: short[3].toLowerCase() }

  return null
}

export function patchUrl({ owner, repo, sha }) {
  return `https://github.com/${owner}/${repo}/commit/${sha}.patch`
}
