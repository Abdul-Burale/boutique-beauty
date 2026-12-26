export type CatalogImportRow = {
  rowNumber: number; slug: string; name: string; description: string; brand: string; category: string
  price: string; stock: string; weightGrams: string; badge: string; featured: string; imageUrl: string; imageAlt: string
}
export const CATALOG_IMPORT_HEADERS: readonly string[]
export function parseCatalogCsv(source: string): CatalogImportRow[]
export function parseCatalogWorksheetXml(xml: string, sharedStrings?: string[]): CatalogImportRow[]
export function readUtf8Csv(file: File): Promise<string>
export function readCatalogFile(file: File): Promise<CatalogImportRow[]>
export function sendCatalogImport<T>(api: { importAdminProducts: (rows: CatalogImportRow[]) => Promise<T> }, rows: CatalogImportRow[]): Promise<T>
export type CatalogImportResult = {
  rowNumber: number; status: 'success' | 'failure'; sku: string | null; productId: number | null
  imageUrl: string | null; errors: { field: string; code: string; message: string }[]
}
export function mergeCatalogImportResults(previousResults: CatalogImportResult[], nextResults: CatalogImportResult[], replacedRowNumbers?: number[]): CatalogImportResult[]
