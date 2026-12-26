export const CATALOG_IMPORT_HEADERS = ['Slug', 'name', 'description', 'brand', 'category', 'price', 'stock', 'weight_grams', 'badge', 'featured', 'image_url', 'image_alt']

function normalizeHeader(header) {
  return String(header ?? '').trim()
}

function catalogRow(cells, rowNumber) {
  const [slug, name, description, brand, category, price, stock, weightGrams, badge, featured, imageUrl, imageAlt] = cells
  return { rowNumber, slug, name, description, brand, category, price, stock, weightGrams, badge, featured, imageUrl, imageAlt }
}

function validateHeaders(headers, format) {
  const normalized = headers.map(normalizeHeader)
  if (!(CATALOG_IMPORT_HEADERS.every((header, index) => normalized[index] === header) && normalized.length === CATALOG_IMPORT_HEADERS.length)) {
    throw new Error(`${format} headers must be exactly: ${CATALOG_IMPORT_HEADERS.join(', ')}`)
  }
}

export function parseCatalogCsv(source) {
  const text = source.replace(/^\uFEFF/, '')
  const records = []
  let row = [], value = '', quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i += 1 }
      else if (char === '"') quoted = false
      else value += char
    } else if (char === '"' && value.length === 0) quoted = true
    else if (char === ',') { row.push(value); value = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      row.push(value); records.push(row); row = []; value = ''
    } else value += char
  }
  if (quoted) throw new Error('CSV has an unclosed quoted field.')
  if (value.length || row.length) { row.push(value); records.push(row) }
  while (records.length && records[records.length - 1].every((cell) => !cell.trim())) records.pop()
  if (!records.length) throw new Error('CSV is empty.')
  const headers = records[0]
  validateHeaders(headers, 'CSV')
  if (records.length - 1 > 500) throw new Error('CSV can contain at most 500 product rows.')
  return records.slice(1).map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${cells.length} columns; expected ${headers.length}.`)
    return catalogRow(cells, index + 2)
  }).filter((item) => [item.slug, item.name, item.description, item.brand, item.category, item.price, item.stock, item.weightGrams, item.badge, item.featured, item.imageUrl, item.imageAlt].some((cell) => cell.trim()))
}

export async function readUtf8Csv(file) {
  return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
}

function decodeXml(text) {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

function xmlTextNodes(xml) {
  return [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((match) => decodeXml(match[1]))
}

function zipEntries(buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let end = -1
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { end = offset; break }
  }
  if (end < 0) throw new Error('Excel workbook is not a valid .xlsx file.')
  const count = view.getUint16(end + 10, true)
  let cursor = view.getUint32(end + 16, true)
  const entries = new Map()
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('Excel workbook contains an invalid ZIP directory.')
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const contentOffset = localOffset + 30 + localNameLength + localExtraLength
    entries.set(name, { method, data: bytes.slice(contentOffset, contentOffset + compressedSize) })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

async function readZipEntry(entries, name) {
  const entry = entries.get(name)
  if (!entry) return null
  if (entry.method === 0) return new TextDecoder().decode(entry.data)
  if (entry.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed Excel workbooks. Save the file as CSV and upload that instead.')
  try {
    const stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return await new Response(stream).text()
  } catch {
    throw new Error('Could not decompress the Excel workbook. Try saving it again as .xlsx or upload a CSV copy.')
  }
}

export function parseCatalogWorksheetXml(xml, sharedStrings = []) {
  const cellMap = new Map()
  const rowMatches = [...xml.matchAll(/<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)]
  if (!rowMatches.length) throw new Error('Excel worksheet is empty or invalid.')
  for (const match of xml.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
    const address = match[1].match(/\br="([^"]+)"/)?.[1]
    if (!address) continue
    const type = match[1].match(/\bt="([^"]+)"/)?.[1]
    const content = match[2] ?? ''
    let value = decodeXml(content.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ?? '')
    if (type === 's') value = sharedStrings[Number(value)] ?? ''
    else if (type === 'inlineStr') value = xmlTextNodes(content).join('')
    cellMap.set(address, value)
  }
  const columnIndex = (address) => {
    const letters = address.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? ''
    return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1
  }
  const headerRow = rowMatches[0]
  const headerRowNumber = Number(headerRow[1].match(/\br="?(\d+)"?/)?.[1] ?? 1)
  const headerCells = [...headerRow[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>)/g)]
  const maxColumn = Math.max(...headerCells.map((cell) => columnIndex(cell[1].match(/\br="([^"]+)"/)?.[1] ?? 'A1')))
  const headers = Array.from({ length: maxColumn + 1 }, (_, index) => {
    const address = `${String.fromCharCode(65 + index)}${headerRowNumber}`
    return cellMap.get(address) ?? ''
  })
  validateHeaders(headers, 'Excel')
  const output = []
  for (const row of rowMatches.slice(1)) {
    const rowNumber = Number(row[1].match(/\br="?(\d+)"?/)?.[1] ?? output.length + 2)
    const cells = headers.map((_, index) => cellMap.get(`${String.fromCharCode(65 + index)}${rowNumber}`) ?? '')
    if (cells.some((cell) => cell.trim())) output.push(catalogRow(cells, rowNumber))
  }
  if (output.length > 500) throw new Error('Excel workbook can contain at most 500 product rows.')
  return output
}

export async function readCatalogFile(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'csv') return parseCatalogCsv(await readUtf8Csv(file))
  if (extension !== 'xlsx') throw new Error('Choose a CSV or Excel workbook (.xlsx) file.')
  const entries = zipEntries(await file.arrayBuffer())
  const sharedXml = await readZipEntry(entries, 'xl/sharedStrings.xml')
  const sharedStrings = sharedXml ? [...sharedXml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((item) => xmlTextNodes(item[1]).join('')) : []
  const sheetPath = [...entries.keys()].find((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
  if (!sheetPath) throw new Error('Excel workbook has no worksheets.')
  const worksheetXml = await readZipEntry(entries, sheetPath)
  return parseCatalogWorksheetXml(worksheetXml, sharedStrings)
}

export function mergeCatalogImportResults(previousResults, nextResults, replacedRowNumbers = []) {
  const replaced = new Set(replacedRowNumbers)
  return [...previousResults.filter((result) => !replaced.has(result.rowNumber)), ...nextResults]
    .sort((a, b) => a.rowNumber - b.rowNumber)
}

export function sendCatalogImport(api, rows) {
  return api.importAdminProducts(rows)
}
