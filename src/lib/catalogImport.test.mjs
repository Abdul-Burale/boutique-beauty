import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeCatalogImportResults, parseCatalogCsv, sendCatalogImport } from './catalogImport.js'

const header = 'Slug,name,description,pet,category,price,stock,weight_grams,badge,featured,image_url,image_alt'

test('parses the confirmed UTF-8 template, quoted commas and image fields', () => {
  const [row] = parseCatalogCsv(`${header}\r\nrose-serum,Rose Serum,"Hydrating, gentle",Muse,serums,19.95,12,50,New,true,https://images.example/rose.png,"Bottle, front"\r\n`)
  assert.equal(row.rowNumber, 2)
  assert.equal(row.description, 'Hydrating, gentle')
  assert.equal(row.imageUrl, 'https://images.example/rose.png')
  assert.equal(row.imageAlt, 'Bottle, front')
  assert.equal(row.weightGrams, '50')
})

test('rejects changed or reordered headers and malformed row widths', () => {
  assert.throws(() => parseCatalogCsv(`${header.replace('pet', 'brand')}\n`), /headers must be exactly/)
  assert.throws(() => parseCatalogCsv(`${header.replace('Slug,', ' Slug,')}\n`), /headers must be exactly/)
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
