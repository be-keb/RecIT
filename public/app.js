const form = document.querySelector('#lookup-form')
const domainInput = document.querySelector('#domain-input')
const authorization = document.querySelector('#authorization')
const runButton = document.querySelector('#run-button')
const formError = document.querySelector('#form-error')
const reportElement = document.querySelector('#report')
const welcomeState = document.querySelector('#welcome-state')
const recordBody = document.querySelector('#record-body')
const emptyRecords = document.querySelector('#empty-records')
const searchInput = document.querySelector('#search-input')
const typeFilter = document.querySelector('#type-filter')
const exportJsonButton = document.querySelector('#export-json')
const exportHtmlButton = document.querySelector('#export-html')
let currentReport = null

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

function setBusy(busy) {
  runButton.disabled = busy
  runButton.querySelector('span:first-child').textContent = busy ? 'Querying public sources…' : 'Run public lookup'
  formError.hidden = true
}

function sourceLinks(record) {
  const links = Array.isArray(record.evidence) ? record.evidence : [record.evidence]
  if (!links.length) return '<span>Illustrative sample only</span>'
  return links.map((url, index) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(record.sources?.[index] || 'source')}</a>`).join('')
}

function renderCollectors(collectors) {
  document.querySelector('#collector-list').innerHTML = collectors.map(collector => {
    const records = collector.records?.length || 0
    const errors = (collector.errors || []).map(error => `<p class="collector-error">${escapeHtml(error)}</p>`).join('')
    const empty = collector.status !== 'failed' && !records ? '<p class="collector-empty">No data found in this source response.</p>' : ''
    return `<article class="collector"><div class="collector-top"><span class="collector-name">${escapeHtml(collector.name)}</span><span class="collector-state ${escapeHtml(collector.status)}">${escapeHtml(collector.status.toUpperCase())}</span></div><p class="collector-source">${escapeHtml(collector.source)}</p><span class="collector-time">${records} OBSERVATION${records === 1 ? '' : 'S'} · ${escapeHtml(formatDate(collector.collectedAt))}</span>${empty}${errors}</article>`
  }).join('')
}

function populateTypes(records) {
  const types = [...new Set(records.map(record => record.recordType))].sort()
  typeFilter.replaceChildren(new Option('All record types', ''))
  types.forEach(type => typeFilter.add(new Option(type, type)))
}

function renderRecords() {
  if (!currentReport) return
  const query = searchInput.value.trim().toLowerCase()
  const type = typeFilter.value
  const records = currentReport.records.filter(record => {
    const text = `${record.value} ${record.recordType} ${record.sources.join(' ')} ${record.id}`.toLowerCase()
    return (!query || text.includes(query)) && (!type || record.recordType === type)
  })
  document.querySelector('#evidence-count').textContent = `${records.length} / ${currentReport.records.length} RECORDS`
  recordBody.innerHTML = records.map(record => `<tr><td><span class="record-id">${escapeHtml(record.id)}</span><span class="record-value">${escapeHtml(record.value)}</span><br><span class="record-id">OBSERVED ${escapeHtml(record.collectedAt.map(formatDate).join(' · '))}</span></td><td>${escapeHtml(record.recordType)}</td><td><span class="confidence ${record.confidence === 'Medium' ? 'medium' : ''}">${escapeHtml(record.confidence)}</span></td><td><span class="verification">${escapeHtml(record.verificationStatus)}</span></td><td><span class="source-links">${sourceLinks(record)}</span></td></tr>`).join('')
  emptyRecords.hidden = records.length > 0
}

function renderReportSections(report) {
  const select = predicate => report.records.filter(predicate)
  const rawCount = report.collectors.reduce((sum, collector) => sum + collector.records.length, 0)
  const dns = select(record => record.recordType.startsWith('DNS '))
  const certificates = select(record => record.recordType.startsWith('Certificate'))
  const registration = select(record => record.recordType.startsWith('RDAP '))
  const listedNames = [...new Set(certificates.filter(record => record.recordType === 'Certificate name').map(record => record.value))]
  const evidenceList = records => records.length ? `<ul>${records.slice(0, 20).map(record => `<li><code>${escapeHtml(record.value)}</code> <small>${escapeHtml(record.recordType)}</small></li>`).join('')}</ul>` : '<p class="module-empty">No data found.</p>'
  const modules = [
    ['01', 'Executive summary', `<p>${report.records.length} normalized observations from ${report.collectors.length} independent public-source collectors. ${report.collectors.filter(item => item.status === 'completed' || item.status === 'partial').length} collectors returned successfully or partially. All associations remain unverified.</p>`],
    ['02', 'Scope & methodology', `<p>${escapeHtml(report.methodology)}</p><p>Authorized scope: <code>${escapeHtml(report.scope.confirmedHostname)}</code>. Collection was limited to the submitted hostname and fixed public metadata services.</p>`],
    ['03', 'Domain & DNS overview', evidenceList(dns)],
    ['04', 'Asset inventory', listedNames.length ? `<p>Names present in public certificate records; these are associated records, not verified owned assets.</p>${evidenceList(certificates.filter(record => record.recordType === 'Certificate name'))}` : '<p class="module-empty">No data found. No in-scope assets were independently verified by this passive lookup.</p>'],
    ['05', 'Web presence', '<p class="module-empty">No data found. Website pages were not fetched or crawled in this passive-only MVP.</p>'],
    ['06', 'Technology information', '<p class="module-empty">No data found. No technology fingerprinting or page inspection was performed.</p>'],
    ['07', 'Certificate & domain metadata', evidenceList([...certificates, ...registration])],
    ['08', 'Organization information', '<p class="module-empty">No data found. RDAP contact and entity details are intentionally not collected.</p>'],
    ['09', 'Public exposure review', '<p>Not assessed. No active service probing, vulnerability checks, path discovery, or access attempts were made.</p>'],
    ['10', 'Security observations', '<p>Public records may be stale, incomplete, or misattributed. A record does not prove domain ownership or indicate a vulnerability. Human review of each evidence source is required.</p>'],
    ['11', 'Data correlation', `<p>${rawCount} source records were normalized into ${report.records.length} unique type-and-value observations. ${Math.max(0, rawCount - report.records.length)} duplicate observations were grouped with source provenance preserved.</p>`],
    ['12', 'Appendix', `<ul>${report.collectors.map(item => `<li><strong>${escapeHtml(item.name)} — ${escapeHtml(item.status)}</strong><br><small>${escapeHtml(item.source)} · ${escapeHtml(formatDate(item.collectedAt))}</small></li>`).join('')}</ul>`]
  ]
  document.querySelector('#report-sections').innerHTML = modules.map(([number, title, content]) => `<article class="report-module"><div class="module-heading"><span>${number}</span><h4>${title}</h4></div>${content}</article>`).join('')
}

function renderReport(report) {
  currentReport = report
  welcomeState.hidden = true
  reportElement.hidden = false
  const modeBadge = document.querySelector('#report-mode')
  modeBadge.textContent = report.demo ? 'ILLUSTRATIVE SAMPLE · NO LOOKUPS SENT' : 'PASSIVE COLLECTION'
  modeBadge.parentElement.classList.toggle('demo', Boolean(report.demo))
  document.querySelector('#report-title').textContent = report.target
  document.querySelector('#report-subtitle').textContent = `Generated ${formatDate(report.generatedAt)} · ${report.collectionMode}`
  document.querySelector('#metric-records').textContent = report.records.length
  const successful = report.collectors.filter(item => item.status === 'completed').length
  const partial = report.collectors.filter(item => item.status === 'partial').length
  document.querySelector('#metric-sources').textContent = `${successful + partial}/${report.collectors.length}`
  document.querySelector('#metric-review').textContent = report.records.filter(record => record.confidence === 'Medium').length
  const quality = successful === report.collectors.length ? 'COMPLETE' : successful + partial ? 'PARTIAL' : 'LIMITED'
  document.querySelector('#metric-quality').textContent = quality
  renderCollectors(report.collectors)
  populateTypes(report.records)
  renderRecords()
  document.querySelector('#observations').innerHTML = [
    ['Interpretation', 'A returned public record confirms only that the source reported the value; it does not establish that the target is owned or controlled by the user.'],
    ['Coverage', 'This MVP queried public DNS, RDAP, and certificate-transparency sources. It does not enumerate all public information or crawl the website.'],
    ['Human review', 'Check source evidence and freshness before using any result in a security decision. No vulnerability verdicts are inferred from metadata alone.']
  ].map(([title, body]) => `<div class="observation-item"><span class="mark">!</span><div><strong>${escapeHtml(title)}</strong>${escapeHtml(body)}</div></div>`).join('')
  document.querySelector('#method-text').textContent = report.methodology
  document.querySelector('#limitations').innerHTML = report.limitations.map(item => `<li>${escapeHtml(item)}</li>`).join('')
  renderReportSections(report)
  document.querySelector('#footer-stamp').textContent = `COLLECTED ${formatDate(report.generatedAt)} · ${report.collectors.length} MODULES`
  exportJsonButton.disabled = false
  exportHtmlButton.disabled = false
}

document.querySelector('#load-demo').addEventListener('click', () => {
  const collectedAt = '2026-01-15T10:30:00.000Z'
  const source = 'Illustrative sample data'
  const makeRecord = (id, recordType, value, confidence = 'High') => ({ id, recordType, value, source, sources: [], evidence: [], collectedAt: [collectedAt], confidence, verificationStatus: 'Illustrative only; no lookup performed' })
  const records = [
    makeRecord('DEMO-0001', 'DNS A', '192.0.2.14'),
    makeRecord('DEMO-0002', 'DNS MX', '10 mail.example.org.'),
    makeRecord('DEMO-0003', 'RDAP status', 'active'),
    makeRecord('DEMO-0004', 'Certificate name', 'www.example.org', 'Medium')
  ]
  const collectors = [
    { name: 'Public DNS', status: 'completed', source, collectedAt, records: [records[0], records[1]], errors: [] },
    { name: 'Domain registration (RDAP)', status: 'completed', source, collectedAt, records: [records[2]], errors: [] },
    { name: 'Certificate transparency', status: 'completed', source, collectedAt, records: [records[3]], errors: [] }
  ]
  renderReport({ schemaVersion: '1.0', target: 'example.org', generatedAt: collectedAt, collectionMode: 'Illustrative sample — not a live collection', demo: true, scope: { authorizedByUser: false, confirmedHostname: 'example.org' }, methodology: 'This is a static demonstration report. All displayed values are invented examples; no network requests were sent and no public source was consulted.', limitations: ['Illustrative sample values are not real observations and have no evidence source.', 'Use the local Node server for actual fixed-source public metadata lookups.', 'This demo is not a penetration test or vulnerability assessment.'], collectors, records })
})

form.addEventListener('submit', async event => {
  event.preventDefault()
  if (!authorization.checked) {
    formError.textContent = 'Confirm authorization and the passive-only limits before continuing.'
    formError.hidden = false
    return
  }
  setBusy(true)
  try {
    const response = await fetch(new URL('api/collect', document.baseURI), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: domainInput.value, authorized: authorization.checked })
    })
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('The live lookup API is not available here. GitHub Pages shows sample data only; run the Node server for live collection.')
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'The lookup could not be completed.')
    renderReport(result)
  } catch (error) {
    formError.textContent = error.message === 'Failed to fetch' ? 'The service could not be reached. Run the Node server locally or connect this interface to its API.' : error.message
    formError.hidden = false
  } finally {
    setBusy(false)
  }
})

searchInput.addEventListener('input', renderRecords)
typeFilter.addEventListener('change', renderRecords)

function download(name, content, mime) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

exportJsonButton.addEventListener('click', () => {
  if (currentReport) download(`${currentReport.target}-domain-intel.json`, JSON.stringify(currentReport, null, 2), 'application/json')
})

exportHtmlButton.addEventListener('click', () => {
  if (!currentReport) return
  const rows = currentReport.records.map(record => `<tr><td>${escapeHtml(record.id)}<br>${escapeHtml(record.value)}</td><td>${escapeHtml(record.recordType)}</td><td>${escapeHtml(record.confidence)}</td><td>${escapeHtml(record.verificationStatus)}</td><td>${record.evidence.map(url => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`).join('<br>')}</td></tr>`).join('')
  const warnings = currentReport.limitations.map(item => `<li>${escapeHtml(item)}</li>`).join('')
  const collectors = currentReport.collectors.map(item => `<li><strong>${escapeHtml(item.name)}: ${escapeHtml(item.status)}</strong> — ${escapeHtml(item.source)} — ${escapeHtml(formatDate(item.collectedAt))}${item.errors.map(error => `; ${escapeHtml(error)}`).join('')}</li>`).join('')
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Domain Intel ${escapeHtml(currentReport.target)}</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:1100px;margin:40px auto;padding:0 20px;color:#172324}h1{font-size:2rem}small{color:#536566}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccd6d5;padding:10px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font-size:.75rem;color:#465656}a{color:#086c6a}li{margin:.5em 0}.notice{background:#f2f5f3;padding:14px}</style><h1>Domain Intelligence Report: ${escapeHtml(currentReport.target)}</h1><p><small>Generated ${escapeHtml(formatDate(currentReport.generatedAt))} · ${escapeHtml(currentReport.collectionMode)}</small></p><p>${escapeHtml(currentReport.methodology)}</p><h2>Collection status</h2><ul>${collectors}</ul><h2>Evidence inventory (${currentReport.records.length})</h2>${rows ? `<table><thead><tr><th>Record</th><th>Type</th><th>Confidence</th><th>Verification</th><th>Evidence</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No data found.</p>'}<h2>Limitations</h2><div class="notice"><ul>${warnings}</ul></div><p><small>Public records are not ownership proof. Human review required.</small></p></html>`
  download(`${currentReport.target}-domain-intel.html`, html, 'text/html')
})
