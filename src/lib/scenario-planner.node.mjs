import test from 'node:test';import assert from 'node:assert/strict';import {summarizeScenario,scenarioProjection,sensitivityScenarios} from './scenario-planner.mjs';
test('summary ignores blanks and invalid values',()=>assert.deepEqual(summarizeScenario([{x:'10'},{x:''},{x:'abc'},{x:20}], 'x'),{count:2,total:30,mean:15}));
test('projection calculates uplift and ROI',()=>assert.deepEqual(scenarioProjection({baseline:1000,upliftPercent:10,cost:50}),{baseline:1000,uplift:100,projected:1100,cost:50,netImpact:50,roi:100}));
test('zero cost ROI is null and sensitivity has ordered scenarios',()=>{assert.equal(scenarioProjection({baseline:100,cost:0,upliftPercent:5}).roi,null);assert.deepEqual(sensitivityScenarios(100).map(x=>x.upliftPercent),[-10,-5,0,5,10,15,20])});

test('compares strategy profit, margin and break-even from an independent fixture', async () => {
  const { compareStrategies } = await import('./scenario-planner.mjs')
  const result = compareStrategies(1000, 50, 100, [
    { name: 'A', growth: 10, growthRange: 10, costRate: 40, costRange: 10, fixedCost: 100, investment: 50 },
    { name: 'B', growth: 0, growthRange: 0, costRate: 100, costRange: 0, fixedCost: 10, investment: 0 },
  ])
  assert.equal(result.baselineProfit, 400)
  const [worst, base, best] = result.strategies[0].cases
  assert.equal(base.revenue, 1100)
  assert.equal(base.variableCost, 440)
  assert.equal(base.totalCost, 590)
  assert.equal(base.profit, 510)
  assert.ok(Math.abs(base.margin - 510 / 1100 * 100) < 1e-10)
  assert.equal(base.profitChange, 110)
  assert.equal(Math.round(base.investmentRoi), 220)
  assert.equal(base.breakEvenRevenue, 250)
  assert.equal(worst.profit, 350)
  assert.equal(best.profit, 690)
  assert.equal(result.strategies[0].sensitivity[0][2].profit, 550)
  assert.equal(result.strategies[1].cases[1].breakEvenRevenue, null)
})

test('rejects invalid baselines and assumptions and handles zero projected revenue', async () => {
  const { compareStrategies } = await import('./scenario-planner.mjs')
  const strategy = { name: 'A', growth: -100, growthRange: 10, costRate: 0, costRange: 5, fixedCost: 20, investment: 0 }
  assert.equal(compareStrategies(0, 50, 0, [strategy]), null)
  assert.equal(compareStrategies(1000, 50, 0, [{ ...strategy, costRate: 150 }]), null)
  const zero = compareStrategies(1000, 50, 0, [strategy]).strategies[0].cases[0]
  assert.equal(zero.revenue, 0)
  assert.equal(zero.profit, -20)
  assert.equal(zero.margin, null)
})
