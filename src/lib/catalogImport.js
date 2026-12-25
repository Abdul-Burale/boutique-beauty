export const CATALOG_IMPORT_HEADERS = ['Slug', 'name', 'description', 'pet', 'category', 'price', 'stock', 'weight_grams', 'badge', 'featured', 'image_url', 'image_alt']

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
  if (headers.length !== CATALOG_IMPORT_HEADERS.length || headers.some((header, index) => header !== CATALOG_IMPORT_HEADERS[index])) {
    throw new Error(`CSV headers must be exactly: ${CATALOG_IMPORT_HEADERS.join(', ')}`)
  }
  if (records.length - 1 > 500) throw new Error('CSV can contain at most 500 product rows.')
  return records.slice(1).map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${cells.length} columns; expected ${headers.length}.`)
    const [slug, name, description, pet, category, price, stock, weightGrams, badge, featured, imageUrl, imageAlt] = cells
    return { rowNumber: index + 2, slug, name, description, pet, category, price, stock, weightGrams, badge, featured, imageUrl, imageAlt }
  }).filter((item) => [item.slug, item.name, item.description, item.pet, item.category, item.price, item.stock, item.weightGrams, item.badge, item.featured, item.imageUrl, item.imageAlt].some((cell) => cell.trim()))
}

export async function readUtf8Csv(file) {
  return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
}

export function mergeCatalogImportResults(previousResults, nextResults, replacedRowNumbers = []) {
  const replaced = new Set(replacedRowNumbers)
  return [...previousResults.filter((result) => !replaced.has(result.rowNumber)), ...nextResults]
    .sort((a, b) => a.rowNumber - b.rowNumber)
}

export function sendCatalogImport(api, rows) {
  return api.importAdminProducts(rows)
}
