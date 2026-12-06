import { performance } from 'node:perf_hooks'
import Papa from 'papaparse'
import { buildDeterministicContext } from '../src/lib/ai-analysis.mjs'

const sizes = (process.env.ATLAS_BENCH_SIZES ?? '1000,10000,50000,100000').split(',').map(Number)
const iterations = Number(process.env.ATLAS_BENCH_ITERATIONS ?? 7)
const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(q * values.length) - 1]
const summary = (values) => ({ median: percentile(values, 0.5), p95: percentile(values, 0.95) })
const workloads = []
for (const size of sizes) {
  for (const width of ['narrow', 'wide']) {
    const numericColumns = width === 'wide' ? 10 : 2
    const csv = Papa.unparse(Array.from({ length: size }, (_, i) => ({
      Region: ['East', 'West', 'North', 'South'][i % 4],
      Date: `2024-${String(i % 12 + 1).padStart(2, '0')}-15`,
      ...(width === 'wide' && { OrderId: `ORDER-${i}`, Channel: ['Online', 'Retail'][i % 2] }),
      ...Object.fromEntries(Array.from({ length: numericColumns }, (_, j) => [
        `Measure ${j + 1}`, (i + j) % 17 ? (i * (j + 3) % 997) / 7 : '',
      ])),
    })))
    const measurements = []
    for (let i = -2; i < iterations; i += 1) {
      global.gc?.()
      const before = process.memoryUsage().heapUsed
      const start = performance.now()
      const { data, errors } = Papa.parse(csv, { header: true })
      if (errors.length) throw new Error('Benchmark fixture could not be parsed')
      const parsed = performance.now()
      const context = buildDeterministicContext(data)
      const end = performance.now()
      if (context.rows !== size || context.numericStats.length !== numericColumns) throw new Error('Benchmark workload did not match fixture')
      if (i >= 0) measurements.push({ parseMs: parsed - start, analyticsMs: end - parsed, totalMs: end - start, heapDeltaMiB: (process.memoryUsage().heapUsed - before) / 2 ** 20 })
    }
    workloads.push({ size, width, numericColumns, iterations, ...Object.fromEntries(Object.keys(measurements[0]).map((key) => [key, summary(measurements.map((m) => m[key]))])) })
  }
}
console.log(JSON.stringify({ node: process.version, platform: process.platform, explicitGc: Boolean(global.gc), workloads }, null, 2))
