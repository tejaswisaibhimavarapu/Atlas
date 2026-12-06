import test from 'node:test'
import assert from 'node:assert/strict'
import { createAnalystBrief } from '../src/lib/analyst-brief.mjs'
const context = { rows: 3, columns: 2, qualityScore: 75, missingCells: 2, duplicateRows: 1, columnNames: ['Region','Sales'], numericStats: [{ column:'Sales', count:3, sum:30, average:10, median:10, minimum:5, maximum:15 }], fieldProfiles:[{column:'Sales',confidence:'high'}], outlierSummary:[{column:'Sales',count:1}], correlations:[], groupedInsights:[{measure:'Sales',dimension:'Region',groups:[{label:'West',total:20}]}], monthlyTrends:[] }
test('brief contains computed metrics and cautious follow-up', () => { const report = createAnalystBrief({ fileName:'sales.csv', context }); assert.match(report,/sales\.csv/); assert.match(report,/Missing cells: 2/); assert.match(report,/Review 1 exact duplicate rows/); assert.match(report,/West \(20\)/); assert.match(report,/outliers are review flags/i) })
test('brief refuses missing analysis context', () => assert.throws(() => createAnalystBrief({context:null}), /valid computed analysis context/))
