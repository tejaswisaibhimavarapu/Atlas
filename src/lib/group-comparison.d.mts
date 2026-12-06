type GroupCounts = { a: number; b: number }
type GroupComparison = {
  ok: true
  dimension: string
  measure: string
  groupA: string
  groupB: string
  samples: number
  excluded: number
  otherGroups: number
  smallSample: boolean
  counts: GroupCounts
  summary: {
    meanA: number
    meanB: number
    medianA: number
    medianB: number
    difference: number
    relativeDifference: number | null
    welchT: number | null
    welchDegreesFreedom: number | null
    cohensD: number | null
    bootstrapCI: [number, number] | null
    sdA: number
    sdB: number
  }
}
export function compareGroups(
  rows: Record<string, unknown>[], dimension: string, measure: string,
  groupA: string, groupB: string, options?: { samples?: number; seed?: number },
): GroupComparison | { ok: false; error: string; counts?: GroupCounts & { excluded: number } }
