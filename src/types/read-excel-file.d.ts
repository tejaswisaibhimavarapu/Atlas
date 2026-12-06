declare module 'read-excel-file/browser' {
  export type WorkbookSheet = { sheet: string; data: unknown[][] }
  export default function readXlsxFile(source: Blob | ArrayBuffer): Promise<WorkbookSheet[]>
  export function readSheet(source: Blob | ArrayBuffer, sheet?: number | string): Promise<unknown[][]>
}
