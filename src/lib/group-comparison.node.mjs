import test from 'node:test';import assert from 'node:assert/strict';import { compareGroups } from './group-comparison.mjs'
const rows=[...Array(8)].map((_,i)=>({G:'A',V:i+2})).concat([...Array(8)].map((_,i)=>({G:'B',V:i+1})))
test('calculates group means, mean difference and bootstrap CI reproducibly',()=>{const x=compareGroups(rows,'G','V','A','B',{samples:1000,seed:4}),y=compareGroups(rows,'G','V','A','B',{samples:1000,seed:4});assert.equal(x.ok,true);assert.equal(x.summary.meanA,5.5);assert.equal(x.summary.meanB,4.5);assert.equal(x.summary.difference,1);assert.deepEqual(x.summary.bootstrapCI,y.summary.bootstrapCI);assert.ok(x.summary.bootstrapCI[0]<=x.summary.difference&&x.summary.bootstrapCI[1]>=x.summary.difference)})
test('rejects insufficient samples and same groups',()=>{assert.equal(compareGroups([{G:'A',V:2}], 'G','V','A','B').ok,false);assert.equal(compareGroups(rows,'G','V','A','A').ok,false)})
test('excludes invalid values and reports sample counts',()=>{const x=compareGroups(rows.concat([{G:'A',V:'bad'},{G:'B',V:null}]),'G','V','A','B');assert.equal(x.excluded,2);assert.deepEqual(x.counts,{a:8,b:8})})
test('accepts missing group labels and clamps bootstrap sample count',()=>{const data=[{G:'',V:1},{G:'(Missing)',V:2},{G:'(Missing)',V:3},{G:'(Missing)',V:4},{G:'X',V:5},{G:'X',V:6},{G:'X',V:7}];const x=compareGroups(data,'G','V','(Missing)','X',{samples:20});assert.equal(x.samples,500);assert.equal(x.ok,true)})

test('matches the unequal-variance Welch reference and descriptive pooled effect size', () => {
  const fixture = [1, 2, 3].map(V => ({ G: 'A', V })).concat([1, 3, 5].map(V => ({ G: 'B', V })))
  const result = compareGroups(fixture, 'G', 'V', 'A', 'B', { seed: 42, samples: 500 })
  assert.equal(result.ok, true)
  assert.equal(result.smallSample, true)
  assert.equal(result.summary.difference, -1)
  assert.ok(Math.abs(result.summary.welchT + Math.sqrt(3 / 5)) < 1e-12)
  assert.ok(Math.abs(result.summary.welchDegreesFreedom - 50 / 17) < 1e-12)
  assert.ok(Math.abs(result.summary.cohensD + 1 / Math.sqrt(2.5)) < 1e-12)
})

test('handles constant groups and avoids resampling beyond the draw budget', () => {
  const constant = [{ G: 'A', V: 3 }, { G: 'B', V: 2 }]
  const fixture = Array.from({ length: 5001 }, () => constant).flat()
  const result = compareGroups(fixture, 'G', 'V', 'A', 'B')
  assert.equal(result.ok, true)
  assert.equal(result.summary.difference, 1)
  assert.equal(result.summary.welchT, null)
  assert.equal(result.summary.cohensD, null)
  assert.equal(result.samples, 0)
  assert.equal(result.summary.bootstrapCI, null)
})
