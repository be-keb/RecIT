const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { domainToASCII } = require('node:url')
const { isIP } = require('node:net')

const root = path.join(__dirname, 'public')
const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA']
const MAX_RESPONSE_BYTES = 1500000
const MAX_CERTIFICATES = 500
const RDAP_BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json'

function validateDomain(input) {
  if (typeof input !== 'string') throw new Error('Enter a hostname only, such as example.org. Do not include a scheme, path, port, or credentials.')
  const raw = input.trim().replace(/\.$/, '')
  if (!raw || raw.length > 253 || /[\s:/@?#\\]/.test(raw)) throw new Error('Enter a valid public hostname only, without a URL scheme, path, port, or credentials.')
  const host = domainToASCII(raw).toLowerCase()
  if (!host || host.length > 253 || isIP(host)) throw new Error('IP addresses are not accepted. Enter a public domain hostname.')
  const labels = host.split('.')
  if (labels.length < 2 || labels.some(label => label.length < 1 || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) throw new Error('Enter a valid fully qualified public domain name.')
  if (['localhost', 'local', 'internal', 'test', 'invalid', 'example'].includes(labels.at(-1))) throw new Error('Local and reserved-use domain suffixes are not accepted.')
  return host
}

async function getJson(url, fetchImpl) {
  const response = await fetchImpl(url, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`)
  const declaredSize = Number(response.headers.get('content-length') || 0)
  if (declaredSize > MAX_RESPONSE_BYTES) throw new Error('Source response exceeded the size limit')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Source returned an empty response')
  const chunks = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel()
      throw new Error('Source response exceeded the size limit')
    }
    chunks.push(Buffer.from(value))
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return JSON.parse(text)
}

function observation(recordType, value, evidence, collectedAt, confidence = 'High') {
  return { recordType, value: String(value), evidence, collectedAt, confidence, verificationStatus: 'Public record; association is not ownership-verified' }
}

function deduplicate(records) {
  const grouped = new Map()
  for (const record of records) {
    const key = `${record.recordType}\u0000${record.value.trim().toLowerCase()}`
    const current = grouped.get(key)
    if (current) {
      if (!current.evidence.includes(record.evidence)) current.evidence.push(record.evidence)
      if (!current.collectedAt.includes(record.collectedAt)) current.collectedAt.push(record.collectedAt)
      if (current.sources) current.sources.push(record.source)
    } else {
      grouped.set(key, { ...record, evidence: [record.evidence], collectedAt: [record.collectedAt], sources: [record.source] })
    }
  }
  return [...grouped.values()].map((item, index) => ({ id: `OBS-${String(index + 1).padStart(4, '0')}`, ...item }))
}

async function collectDns(domain, fetchImpl) {
  const collectedAt = new Date().toISOString()
  const source = 'Google Public DNS-over-HTTPS'
  const results = await Promise.all(DNS_TYPES.map(async type => {
    const url = `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`
    try {
      const data = await getJson(url, fetchImpl)
      if (data.Status !== 0) return { type, answers: [], error: data.Status === 3 ? 'No record returned (NXDOMAIN)' : `DNS response status ${data.Status}` }
      return { type, answers: Array.isArray(data.Answer) ? data.Answer.slice(0, 100) : [], error: null }
    } catch (error) {
      return { type, answers: [], error: error.message }
    }
  }))
  const records = results.flatMap(result => result.answers.map(answer => ({
    ...observation(`DNS ${result.type}`, answer.data, `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${result.type}`, collectedAt),
    source
  })))
  const errors = results.filter(result => result.error && !result.error.startsWith('No record returned')).map(result => `${result.type}: ${result.error}`)
  const status = errors.length === results.length ? 'failed' : errors.length ? 'partial' : 'completed'
  return { name: 'Public DNS', status, records, source, collectedAt, errors }
}

async function collectRdap(domain, fetchImpl) {
  const collectedAt = new Date().toISOString()
  const evidence = `https://rdap.org/domain/${encodeURIComponent(domain)}`
  const source = 'IANA RDAP bootstrap and public registry RDAP'
  try {
    const bootstrap = await getJson(RDAP_BOOTSTRAP_URL, fetchImpl)
    const tld = domain.split('.').at(-1)
    const service = (bootstrap.services || []).find(entry => Array.isArray(entry[0]) && entry[0].includes(tld))
    const baseValue = service?.[1]?.find(value => typeof value === 'string' && value.startsWith('https://'))
    if (!baseValue) throw new Error(`No RDAP service is listed for .${tld} in the IANA bootstrap data`)
    const base = new URL(baseValue)
    if (base.username || base.password || isIP(base.hostname) || ['localhost', 'local', 'internal'].some(suffix => base.hostname === suffix || base.hostname.endsWith(`.${suffix}`))) throw new Error('IANA listed an invalid RDAP endpoint')
    const url = new URL(`domain/${encodeURIComponent(domain)}`, base.href.endsWith('/') ? base.href : `${base.href}/`).href
    const data = await getJson(url, fetchImpl)
    const records = []
    if (data.ldhName) records.push({ ...observation('RDAP domain', data.ldhName, evidence, collectedAt), source })
    if (data.handle) records.push({ ...observation('RDAP handle', data.handle, evidence, collectedAt), source })
    for (const event of (data.events || []).slice(0, 20)) {
      if (event.eventAction && event.eventDate) records.push({ ...observation(`RDAP ${event.eventAction}`, event.eventDate, evidence, collectedAt), source })
    }
    for (const status of (data.status || []).slice(0, 30)) records.push({ ...observation('RDAP status', status, evidence, collectedAt), source })
    for (const server of (data.nameservers || []).slice(0, 100)) {
      const name = server.ldhName || server.unicodeName
      if (name) records.push({ ...observation('RDAP nameserver', name, evidence, collectedAt), source })
    }
    return { name: 'Domain registration (RDAP)', status: 'completed', records, source, collectedAt, errors: [] }
  } catch (error) {
    return { name: 'Domain registration (RDAP)', status: 'failed', records: [], source, collectedAt, errors: [error.message] }
  }
}

async function collectCertificates(domain, fetchImpl) {
  const collectedAt = new Date().toISOString()
  const url = `https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`
  const source = 'crt.sh public certificate-transparency index'
  try {
    const data = await getJson(url, fetchImpl)
    const seen = new Set()
    const records = []
    for (const cert of (Array.isArray(data) ? data : []).slice(0, MAX_CERTIFICATES)) {
      const names = String(cert.name_value || '').split(/\r?\n/).map(value => value.trim().toLowerCase()).filter(Boolean)
      for (const name of names) {
        if (name !== domain && !name.endsWith(`.${domain}`)) continue
        if (seen.has(name)) continue
        seen.add(name)
        records.push({ ...observation('Certificate name', name, `https://crt.sh/?q=${encodeURIComponent(name)}`, collectedAt, 'Medium'), source })
      }
      if (cert.id) records.push({ ...observation('Certificate entry', `ID ${cert.id}${cert.not_before ? ` · issued ${cert.not_before}` : ''}${cert.not_after ? ` · expires ${cert.not_after}` : ''}`, `https://crt.sh/?id=${encodeURIComponent(cert.id)}`, collectedAt), source })
    }
    return { name: 'Certificate transparency', status: 'completed', records, source, collectedAt, errors: [] }
  } catch (error) {
    return { name: 'Certificate transparency', status: 'failed', records: [], source, collectedAt, errors: [error.message] }
  }
}

async function collectDomain(input, fetchImpl = fetch) {
  const domain = validateDomain(input)
  const collectors = await Promise.all([
    collectDns(domain, fetchImpl),
    collectRdap(domain, fetchImpl),
    collectCertificates(domain, fetchImpl)
  ])
  const records = deduplicate(collectors.flatMap(collector => collector.records))
  return {
    schemaVersion: '1.0',
    target: domain,
    generatedAt: new Date().toISOString(),
    collectionMode: 'Passive public-record lookup',
    scope: { authorizedByUser: true, confirmedHostname: domain },
    methodology: 'Fixed-source lookups of public DNS-over-HTTPS, RDAP, and certificate-transparency data. No requests are made to the target website or its addresses.',
    limitations: ['This is not a penetration test, vulnerability scan, or proof of ownership.', 'Third-party records can be stale, incomplete, or misattributed.', 'No active service probing, port scanning, exploitation, brute force, account access, or arbitrary URL fetching is performed.', 'Only the hostname supplied by the user is queried; discovered names are not recursively scanned.'],
    collectors,
    records
  }
}

function createServer(options = {}) {
  const fetchImpl = options.fetchImpl || fetch
  return http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'")
    if (request.method === 'POST' && request.url === '/api/collect') {
      let body = ''
      try {
        for await (const chunk of request) {
          body += chunk
          if (Buffer.byteLength(body) > 4096) throw new Error('Request body is too large.')
        }
        const input = JSON.parse(body)
        if (input.authorized !== true) throw new Error('Confirm that you are authorized to review this domain before collecting public records.')
        const report = await collectDomain(input.domain, fetchImpl)
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        response.end(JSON.stringify(report))
      } catch (error) {
        response.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        response.end(JSON.stringify({ error: error.message || 'Unable to process this request.' }))
      }
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD, POST' })
      response.end()
      return
    }
    const files = { '/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'], '/styles.css': ['styles.css', 'text/css; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/manus-routes.json': ['manus-routes.json', 'application/json; charset=utf-8'], '/domain-intel-mark.svg': ['domain-intel-mark.svg', 'image/svg+xml'] }
    const pathname = new URL(request.url, 'http://localhost').pathname
    const file = files[pathname]
    if (!file) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Not found')
      return
    }
    try {
      const content = fs.readFileSync(path.join(root, file[0]))
      response.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' })
      response.end(request.method === 'HEAD' ? undefined : content)
    } catch {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Application files are not ready.')
    }
  })
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000)
  createServer().listen(port, '0.0.0.0', () => process.stdout.write(`Domain Intel listening on ${port}\n`))
}

module.exports = { validateDomain, deduplicate, collectDomain, createServer }
