import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeCatalogImportResults, parseCatalogCsv, parseCatalogWorksheetXml, sendCatalogImport } from './catalogImport.js'

const header = 'Slug,name,description,brand,category,price,stock,weight_grams,badge,featured,image_url,image_alt'

test('parses the Beauty Store template, quoted commas and image fields', () => {
  const [row] = parseCatalogCsv(`${header}\r\nrose-serum,Rose Serum,"Hydrating, gentle",Muse,serums,19.95,12,50,New,true,https://images.example/rose.png,"Bottle, front"\r\n`)
  assert.equal(row.rowNumber, 2)
  assert.equal(row.description, 'Hydrating, gentle')
  assert.equal(row.imageUrl, 'https://images.example/rose.png')
  assert.equal(row.imageAlt, 'Bottle, front')
  assert.equal(row.weightGrams, '50')
})

test('parses and returns the Beauty Store brand field', () => {
  const [row] = parseCatalogCsv('Slug,name,description,brand,category,price,stock,weight_grams,badge,featured,image_url,image_alt\nrose-serum,Rose Serum,Hydrating,Muse,serums,19.95,12,50,New,true,,')
  assert.equal(row.brand, 'Muse')
  assert.equal(row.category, 'serums')
})

test('parses Excel worksheet cells with shared strings and empty optional values', () => {
  const headers = ['Slug', 'name', 'description', 'brand', 'category', 'price', 'stock', 'weight_grams', 'badge', 'featured', 'image_url', 'image_alt']
  const headerCells = headers.map((_, index) => `<c r="${String.fromCharCode(65 + index)}1" t="s"><v>${index}</v></c>`).join('')
  const rowCells = '<c r="A2" t="s"><v>12</v></c><c r="B2" t="s"><v>13</v></c><c r="C2" t="inlineStr"><is><t>Hydrating &amp; gentle</t></is></c><c r="D2" t="s"><v>14</v></c><c r="E2" t="s"><v>15</v></c><c r="F2"><v>19.95</v></c><c r="G2"><v>12</v></c>'
  const strings = [...headers, 'rose-serum', 'Rose Serum', 'Muse', 'serums']
  const rows = parseCatalogWorksheetXml(`<worksheet><sheetData><row r="1">${headerCells}</row><row r="2">${rowCells}</row></sheetData></worksheet>`, strings)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].rowNumber, 2)
  assert.equal(rows[0].brand, 'Muse')
  assert.equal(rows[0].description, 'Hydrating & gentle')
  assert.equal(rows[0].price, '19.95')
})

test('rejects changed or reordered headers and malformed row widths', () => {
  assert.throws(() => parseCatalogCsv(`${header.replace('brand', 'animalType')}\n`), /headers must be exactly/)
  assert.throws(() => parseCatalogCsv(`${header.replace('Slug,name', 'name,Slug')}\n`), /headers must be exactly/)
  assert.throws(() => parseCatalogCsv(`${header}\nrose-serum,Rose Serum\n`), /expected 12/)
})

test('handles escaped quotes, BOM, empty input rows and row numbers', () => {
  const rows = parseCatalogCsv(`\uFEFF${header}\nrose-serum,Rose Serum,"For ""glow""",Muse,serums,19.95,12,,,,,\n,,,,,,,,,,,\n`)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].description, 'For "glow"')
  assert.equal(rows[0].rowNumber, 2)
})

test('keeps backend stored image URLs and row error codes when replacing retried failures', () => {
  const previous = [
    { rowNumber: 2, status: 'success', sku: 'ROSE-12345678', productId: 51, imageUrl: 'https://storage.example/rose.png', errors: [] },
    { rowNumber: 3, status: 'failure', sku: null, productId: null, imageUrl: null, errors: [{ field: 'slug', code: 'DUPLICATE_SLUG', message: 'A product with this slug already exists.' }] },
  ]
  const retried = [{ rowNumber: 3, status: 'success', sku: 'LILY-87654321', productId: 52, imageUrl: 'https://storage.example/lily.png', errors: [] }]
  const results = mergeCatalogImportResults(previous, retried, [3])

  assert.deepEqual(results.map(({ rowNumber }) => rowNumber), [2, 3])
  assert.equal(results[0].imageUrl, 'https://storage.example/rose.png')
  assert.equal(results[1].imageUrl, 'https://storage.example/lily.png')
  assert.deepEqual(previous[1].errors[0], { field: 'slug', code: 'DUPLICATE_SLUG', message: 'A product with this slug already exists.' })
})

test('submits through the import endpoint once without a follow-up product update', async () => {
  const rows = [{ rowNumber: 2, imageUrl: 'https://images.example/item.png', imageAlt: 'Item' }]
  const calls = []
  const api = {
    importAdminProducts: async (payload) => { calls.push(['import', payload]); return { results: [] } },
    updateAdminProduct: async (...args) => calls.push(['update', ...args]),
  }

  await sendCatalogImport(api, rows)

  assert.deepEqual(calls, [['import', rows]])
})
