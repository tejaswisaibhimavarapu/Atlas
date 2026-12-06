import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeSegments, exportSegmentAnalysisCsv } from '../src/lib/segment-analysis.mjs'

test('groups rows, totals, averages and contribution share in descending order', () => {
 const result = analyzeSegments([{region:'North',sales:20},{region:'South',sales:10},{region:'North',sales:30}], 'region','sales')
 assert.equal(result.validRows,3); assert.equal(result.total,60); assert.equal(result.groups[0].label,'North'); assert.equal(result.groups[0].average,25); assert.equal(result.groups[0].share,83.33); assert.equal(result.groups[0].cumulativeShare,83.33); assert.equal(result.groups[1].cumulativeShare,100)
})
test('missing and invalid measure values are excluded and counted', () => {
 const result = analyzeSegments([{x:'a',m:4},{x:'b',m:''},{x:'c',m:'bad'},{x:null,m:2}], 'x','m')
 assert.equal(result.validRows,2); assert.equal(result.excludedRows,2); assert.equal(result.groups.find(g=>g.label==='(Missing)').count,1)
})
test('negative segment totals disable Pareto share calculations', () => {
 const result = analyzeSegments([{x:'A',m:10},{x:'B',m:-5}], 'x','m')
 assert.equal(result.paretoEligible,false); assert.equal(result.groups[0].share,null); assert.match(result.message,/Pareto/)
})
test('top limit is enforced and ties are deterministic', () => {
 const result = analyzeSegments([{x:'z',m:2},{x:'b',m:2},{x:'a',m:2}], 'x','m',{limit:2})
 assert.deepEqual(result.groups.map(g=>g.label),['a','b'])
})
test('CSV export quotes cells and neutralizes formula-like labels', () => {
 const result = analyzeSegments([{x:'=SUM(1,2)',m:5}], 'x','m')
 const csv = exportSegmentAnalysisCsv(result)
 assert.match(csv, /'=SUM\(1,2\)/); assert.match(csv,/"Segment"/); assert.match(csv,/\r\n/)
})
test('invalid selections return empty analysis', () => {
 assert.equal(analyzeSegments([], '', 'm').groups.length,0)
 assert.equal(analyzeSegments([{x:1,m:1}], 'x','x').validRows,0)
})
test('ranking supports average and record-count modes', () => {
 const rows = [{x:'A',m:100},{x:'A',m:1},{x:'B',m:60},{x:'B',m:60},{x:'C',m:5}]
 const average = analyzeSegments(rows,'x','m',{sortBy:'average'})
 assert.equal(average.groups[0].label,'B')
 const count = analyzeSegments(rows,'x','m',{sortBy:'count'})
 assert.equal(count.groups[0].label,'B')
})
test('CSV export preserves negative numeric values as numbers while protecting risky text', () => {
 const result = analyzeSegments([{x:'-malicious-label',m:-3}], 'x','m')
 const csv = exportSegmentAnalysisCsv(result)
 assert.match(csv, /'-malicious-label/)
 assert.match(csv, /,-3,1,-3,-3,-3,,/)
})
