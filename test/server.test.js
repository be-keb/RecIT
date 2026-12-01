
const test = require('node:test')
const assert = require('node:assert/strict')
const { validateDomain, deduplicate, collectDomain, createServer } = require('../server')

const stamp = '2026-01-01T00:00:00.000Z'

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

test('validates public hostnames and canonicalizes casing and trailing dots', () => {
  assert.equal(validateDomain('Example.ORG.'), 'example.org')
  assert.equal(validateDomain('bücher.de'), 'xn--bcher-kva.de')
})

test('rejects URLs, IP addresses, malformed labels, and local or reserved suffixes', () => {
  for (const value of ['https://example.org', '127.0.0.1', 'localhost', 'server.local', 'service.internal', 'example.test', '-bad.example.org', 'example.org/path', 'one..example.org']) {
    assert.throws(() => validateDomain(value), { name: 'Error' }, value)
  }
})

test('deduplicates by type and value while preserving source evidence', () => {
  const result = deduplicate([
    { recordType: 'DNS A', value: '192.0.2.5', evidence: 'https://a.test/1', collectedAt: stamp, source: 'first' },
    { recordType: 'DNS A', value: '192.0.2.5', evidence: 'https://a.test/2', collectedAt: stamp, source: 'second' },
    { recordType: 'DNS AAAA', value: '192.0.2.5', evidence: 'https://a.test/3', collectedAt: stamp, source: 'third' }
  ])
  assert.equal(result.length, 2)
  assert.deepEqual(result[0].evidence, ['https://a.test/1', 'https://a.test/2'])
  assert.deepEqual(result[0].sources, ['first', 'second'])
})

test('collects from fixed public providers and normalizes the report', async () => {
  const calls = []
  const fetchImpl = async (input, options) => {
    const url = new URL(input)
    calls.push({ url, options })
    if (url.hostname === 'dns.google') return response({ Status: 0, Answer: url.searchParams.get('type') === 'A' ? [{ data: '192.0.2.4' }, { data: '192.0.2.4' }] : [] })
    if (url.hostname === 'data.iana.org') return response({ services: [[['org'], ['https://rdap.publicinterestregistry.org/rdap/']]] })
    if (url.hostname === 'rdap.publicinterestregistry.org') return response({ ldhName: 'example.org', handle: 'EXAMPLE', status: ['active'], events: [{ eventAction: 'registration', eventDate: stamp }], nameservers: [{ ldhName: 'ns1.example.org' }] })
    if (url.hostname === 'crt.sh') return response([{ id: 42, name_value: 'www.example.org\nnotexample.org', not_before: stamp }])
    throw new Error(`Unexpected provider ${url.hostname}`)
  }
  const report = await collectDomain('example.org', fetchImpl)
  assert.equal(report.target, 'example.org')
  assert.equal(report.collectors.length, 3)
  assert.ok(report.collectors.every(collector => collector.status === 'completed'))
  assert.equal(report.records.filter(record => record.recordType === 'DNS A').length, 1)
  assert.ok(report.records.some(record => record.value === 'www.example.org'))
  assert.ok(!report.records.some(record => record.value === 'notexample.org'))
  assert.ok(calls.every(call => ['dns.google', 'data.iana.org', 'rdap.publicinterestregistry.org', 'crt.sh'].includes(call.url.hostname)))
  assert.ok(calls.every(call => call.options.redirect === 'error'))
})

test('isolates source failures instead of failing the complete report', async () => {
  const fetchImpl = async input => {
    const url = new URL(input)
    if (url.hostname === 'dns.google') throw new Error('DNS unavailable')
    if (url.hostname === 'data.iana.org') return response({ services: [[['org'], ['https://rdap.publicinterestregistry.org/rdap/']]] })
    if (url.hostname === 'rdap.publicinterestregistry.org') return response({}, 404)
    if (url.hostname === 'crt.sh') return response([])
    throw new Error('Unexpected provider')
  }
  const report = await collectDomain('example.org', fetchImpl)
  assert.equal(report.collectors[0].status, 'failed')
  assert.equal(report.collectors[1].status, 'failed')
  assert.equal(report.collectors[2].status, 'completed')
  assert.equal(report.collectors[2].records.length, 0)
})

test('bounds large source responses before parsing them', async () => {
  const fetchImpl = async input => {
    const url = new URL(input)
    if (url.hostname === 'dns.google' && url.searchParams.get('type') === 'A') return new Response('x'.repeat(1500001), { headers: { 'content-type': 'application/json' } })
    if (url.hostname === 'dns.google') return response({ Status: 0 })
    if (url.hostname === 'data.iana.org') return response({}, 404)
    if (url.hostname === 'crt.sh') return response([])
    throw new Error(`Unexpected provider ${url.hostname}`)
  }
  const report = await collectDomain('example.org', fetchImpl)
  assert.equal(report.collectors[0].status, 'partial')
  assert.match(report.collectors[0].errors[0], /size limit/i)
})

test('API requires authorization before any collection request', async t => {
  let calls = 0
  const server = createServer({ fetchImpl: async () => { calls += 1; return response({}) } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const address = server.address()
  const result = await fetch(`http://127.0.0.1:${address.port}/api/collect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ domain: 'example.org', authorized: false })
  })
  assert.equal(result.status, 400)
  assert.match((await result.json()).error, /authorized/i)
  assert.equal(calls, 0)
  const routes = await fetch(`http://127.0.0.1:${address.port}/manus-routes.json`)
  assert.equal(routes.status, 200)
  assert.deepEqual(await routes.json(), { routes: [{ path: '/', title: 'Domain Intel — Passive OSINT Workbench' }] })
  const icon = await fetch(`http://127.0.0.1:${address.port}/domain-intel-mark.svg`)
  assert.equal(icon.status, 200)
  assert.equal(icon.headers.get('content-type'), 'image/svg+xml')
})
