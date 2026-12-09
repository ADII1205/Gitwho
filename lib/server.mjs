import http from 'node:http'
import { countCommits, findRepos } from './audit.mjs'
import { commitsByEmail, readIdentity, readRemote } from './identity.mjs'

const DISPLAY_LIMIT = 200
const SCAN_LIMIT = 1000

const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const short = (sha = '') => sha.slice(0, 7)
const day = (iso = '') => iso.slice(0, 10)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Every repository carries its own committer identity, so the identity is
 * resolved per repository rather than once for the whole scan. A repo with a
 * local `user.email` is audited against that address; a repo that inherits the
 * global config is audited against the global one.
 */
export function buildReport(root) {
  const repos = []

  for (const repoPath of findRepos(root)) {
    const remote = readRemote(repoPath)
    const identity = readIdentity(repoPath)
    const commits = commitsByEmail(repoPath, identity.email, SCAN_LIMIT)
    // `git init` with no commits yields 0 here rather than throwing.
    const total = countCommits(repoPath)

    repos.push({
      path: repoPath,
      label: remote ? `${remote.owner}/${remote.repo}` : repoPath.split(/[\\/]/).filter(Boolean).pop() || repoPath,
      remote,
      identity,
      commits,
      total,
    })
  }

  const exposed = repos.filter((r) => r.identity.status === 'exposed' && r.commits.length)
  const clean = repos.filter((r) => r.identity.status === 'noreply')
  const unknown = repos.filter((r) => r.identity.status === 'unknown')

  return {
    root,
    repos,
    exposed,
    clean,
    unknown,
    exposedCommits: exposed.reduce((n, r) => n + r.commits.length, 0),
    // Distinct addresses this machine commits as, for the header.
    identities: [...new Set(repos.map((r) => r.identity.email).filter(Boolean))],
  }
}

function summaryBadge(report) {
  if (report.exposedCommits) {
    const n = report.exposedCommits
    return `<span class="pill bad">exposed — ${plural(n, 'commit')} readable by anyone</span>`
  }
  if (report.identities.length) {
    return '<span class="pill ok">noreply — nothing personal leaks</span>'
  }
  return '<span class="pill warn">no committer identity configured</span>'
}

function exposedSection(report) {
  if (!report.exposed.length) return ''
  return report.exposed.map((row) => {
    const shown = row.commits.slice(0, DISPLAY_LIMIT)
    const more = row.commits.length - shown.length
    return `
    <section class="repo">
      <header>
        <h2>${esc(row.label)}</h2>
        <p>${plural(row.commits.length, 'commit')} authored as <code>${esc(row.identity.email)}</code></p>
      </header>
      <table>
        <thead><tr><th>Commit</th><th>Date</th><th>Subject</th><th>Raw</th></tr></thead>
        <tbody>
          ${shown.map((c) => `
            <tr>
              <td><code>${esc(short(c.sha))}</code></td>
              <td>${esc(day(c.date))}</td>
              <td>${esc(c.subject)}</td>
              <td>${c.patch ? `<a href="${esc(c.patch)}" target="_blank" rel="noreferrer noopener">.patch ↗</a>` : '—'}</td>
            </tr>`).join('')}
        </tbody>
      </table>
      ${more > 0 ? `<p class="more">Showing the first ${DISPLAY_LIMIT} of ${row.commits.length}. Run <code>gitwho audit</code> for the full count.</p>` : ''}
    </section>`
  }).join('')
}

function compactRows(rows, render) {
  if (!rows.length) return ''
  return `<ul class="compact">${rows.map((r) => `<li><code>${esc(r.label)}</code> ${render(r)}</li>`).join('')}</ul>`
}

function cleanSection(report) {
  const body = compactRows(report.clean, (r) =>
    `<span class="ok-text">noreply</span> — ${plural(r.commits.length, 'commit')} as <code>${esc(r.identity.email)}</code>`)
  if (!body) return ''
  return `
  <section class="block">
    <h2 class="block-title">Clean</h2>
    <p class="block-lede">These repositories commit with a GitHub relay address. Nothing personal is readable.</p>
    ${body}
  </section>`
}

function unknownSection(report) {
  const body = compactRows(report.unknown, () =>
    '<span class="warn-text">no identity in git config</span> — set <code>user.email</code> and re-run')
  if (!body) return ''
  return `
  <section class="block">
    <h2 class="block-title">Not configured</h2>
    <p class="block-lede">gitwho could not resolve a committer identity for these repositories, so it has nothing to compare against.</p>
    ${body}
  </section>`
}

function emptySection(report) {
  if (report.exposed.length) return ''
  if (!report.repos.length) {
    return `<section class="empty"><h2>No git repository here</h2><p>Point <code>gitwho serve</code> at a directory that contains one.</p></section>`
  }
  return `<section class="empty">
    <h2>Nothing exposed here</h2>
    <p>Every commit in these repositories uses a <code>@users.noreply.github.com</code> address or has no resolved identity.</p>
  </section>`
}

export function renderPage(report) {
  const root = report.root
  const identityLine = report.identities.length
    ? report.identities.map((email) => `<code>${esc(email)}</code>`).join('<br />')
    : '(none configured)'

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>gitwho — local audit</title>
<meta name="robots" content="noindex, nofollow" />
<style>
  :root {
    --bg:#07131a; --panel:rgba(255,255,255,.035); --line:rgba(255,255,255,.10);
    --ink:#e8f4f2; --muted:#8ba3a5; --accent:#2dd4bf; --bad:#fb7185; --ok:#34d399; --warn:#fbbf24;
    --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  }
  *{box-sizing:border-box}
  body{margin:0;background:radial-gradient(900px 500px at 12% -10%,rgba(45,212,191,.12),transparent 60%),var(--bg);
       color:var(--ink);font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  main{max-width:1000px;margin:0 auto;padding:3rem 1.5rem 5rem}
  .brand{display:flex;align-items:center;gap:.6rem;font-weight:700;letter-spacing:-.01em;margin-bottom:2.5rem}
  .brand i{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;
           background:linear-gradient(145deg,#2dd4bf,#0f766e);color:#04201d;font-style:normal;font-family:var(--mono)}
  h1{font-size:clamp(1.7rem,4vw,2.4rem);letter-spacing:-.03em;margin:0 0 .75rem}
  .lede{color:var(--muted);margin:0 0 1.5rem;max-width:68ch}
  .card{padding:1.25rem 1.4rem;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-bottom:1.25rem}
  .card dl{display:grid;grid-template-columns:auto 1fr;gap:.3rem 1rem;margin:0;font-size:.95rem}
  .card dt{color:var(--muted);white-space:nowrap}
  .card dd{margin:0;font-family:var(--mono);font-size:.9rem;word-break:break-word}
  .pill{display:inline-block;margin-top:.9rem;padding:.3rem .75rem;border-radius:999px;font-size:.82rem;font-weight:600}
  .pill.ok{background:rgba(52,211,153,.12);color:var(--ok);border:1px solid rgba(52,211,153,.3)}
  .pill.bad{background:rgba(251,113,133,.12);color:var(--bad);border:1px solid rgba(251,113,133,.3)}
  .pill.warn{background:rgba(251,191,36,.12);color:var(--warn);border:1px solid rgba(251,191,36,.3)}
  .repo{margin-top:1.5rem;border:1px solid var(--line);border-radius:14px;background:var(--panel);overflow:hidden}
  .repo header{padding:1rem 1.4rem;border-bottom:1px solid var(--line)}
  .repo h2{margin:0;font-size:1.05rem}
  .repo header p{margin:.25rem 0 0;color:var(--muted);font-size:.88rem}
  table{width:100%;border-collapse:collapse;font-size:.9rem}
  th{text-align:left;padding:.6rem 1.4rem;color:var(--muted);font-weight:600;font-size:.78rem;
     text-transform:uppercase;letter-spacing:.08em;border-bottom:1px solid var(--line)}
  td{padding:.55rem 1.4rem;border-bottom:1px solid rgba(255,255,255,.05);vertical-align:top}
  tr:last-child td{border-bottom:0}
  .more{margin:0;padding:.75rem 1.4rem;color:var(--muted);font-size:.85rem;border-top:1px solid var(--line)}
  code{font-family:var(--mono);font-size:.88em;background:rgba(45,212,191,.10);
       border:1px solid rgba(45,212,191,.18);border-radius:5px;padding:.05em .35em}
  a{color:var(--accent);text-decoration:none}
  a:hover{text-decoration:underline}
  .block{margin-top:2.5rem}
  .block-title{margin:0 0 .35rem;font-size:1.1rem;letter-spacing:-.01em}
  .block-lede{margin:0 0 .85rem;color:var(--muted);font-size:.92rem}
  .compact{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--panel)}
  .compact li{padding:.65rem 1.1rem;border-bottom:1px solid rgba(255,255,255,.05);font-size:.9rem;color:var(--muted)}
  .compact li:last-child{border-bottom:0}
  .compact code{color:var(--ink)}
  .ok-text{color:var(--ok);font-weight:600}
  .warn-text{color:var(--warn);font-weight:600}
  .empty{padding:1.5rem;border:1px dashed var(--line);border-radius:14px;margin-top:1.5rem}
  .empty h2{margin:0 0 .4rem;font-size:1rem}
  .empty p{margin:0;color:var(--muted)}
  .fix{margin-top:2.5rem;padding:1.4rem 1.5rem;border-left:3px solid var(--warn);
       background:rgba(251,191,36,.07);border-radius:0 12px 12px 0}
  .fix h2{margin:0 0 .75rem;font-size:1rem}
  .fix ol{margin:0;padding-left:1.2rem;color:var(--ink)}
  .fix li{margin:.4rem 0;font-size:.93rem}
  .fix code{background:rgba(0,0,0,.25);border-color:var(--line)}
  footer{margin-top:2.5rem;color:var(--muted);font-size:.85rem;border-top:1px solid var(--line);padding-top:1.25rem}
</style>
</head>
<body>
<main>
  <div class="brand"><i>@</i> gitwho</div>

  <h1>Local audit</h1>
  <p class="lede">
    This page is bound to your machine. It reads the committer identity from each repository's
    git config and audits only commits authored as that identity — there is no field for
    someone else's username.
  </p>

  <div class="card">
    <dl>
      <dt>Scanned</dt><dd>${esc(root)}</dd>
      <dt>Repositories</dt><dd>${report.repos.length}</dd>
      <dt>Commit ${report.identities.length === 1 ? 'identity' : 'identities'}</dt><dd>${identityLine}</dd>
    </dl>
    ${summaryBadge(report)}
  </div>

  ${exposedSection(report)}
  ${emptySection(report)}
  ${cleanSection(report)}
  ${unknownSection(report)}

  ${report.exposedCommits ? `<div class="fix">
    <h2>Fix it</h2>
    <ol>
      <li>GitHub → Settings → Emails → tick <strong>Keep my email addresses private</strong>.</li>
      <li><code>git config --global user.email "&lt;id&gt;+&lt;username&gt;@users.noreply.github.com"</code></li>
      <li><code>git config --global user.useConfigOnly true</code></li>
      <li>Already-pushed commits need <code>git filter-repo</code> — see the README.</li>
    </ol>
  </div>` : ''}

  <footer>
    gitwho · local only · bound to 127.0.0.1 · no telemetry
  </footer>
</main>
</body>
</html>`
}

export function startServer({ root, port, host = '127.0.0.1' }) {
  // Reading history means spawning git several times per repository, which is
  // slow on Windows. The page is a point-in-time snapshot, so it is computed
  // once and served from memory; `?refresh=1` recomputes on demand.
  let cached = null

  const snapshot = (refresh) => {
    if (refresh || !cached) cached = buildReport(root)
    return cached
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || host}`)
    if (url.pathname !== '/' && url.pathname !== '/index.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('Not found')
    }

    // Deliberately no `username` / `email` parameter: the target comes from each
    // repository's git config, so this server cannot be pointed at another account.
    let html
    try {
      html = renderPage(snapshot(url.searchParams.get('refresh') === '1'))
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end(`Audit failed: ${error?.message || error}`)
    }

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    })
    res.end(html)
  })

  return new Promise((resolve) => {
    server.listen(port, host, () =>
      resolve({
        server,
        url: `http://${host}:${server.address().port}`,
        report: () => snapshot(false),
      }),
    )
  })
}
