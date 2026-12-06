import test from 'node:test'
import assert from 'node:assert/strict'
import { answerDeterministically, buildDeterministicContext } from '../src/lib/ai-analysis.mjs'

const rows = [
  { Region: 'West', Category: 'Office', Sales: 100, Profit: 10, Date: '2024-01-05' },
  { Region: 'East', Category: 'Tech', Sales: 300, Profit: 50, Date: '2024-01-15' },
  { Region: 'West', Category: 'Tech', Sales: 250, Profit: 40, Date: '2024-02-02' },
  { Region: 'East', Category: 'Office', Sales: 150, Profit: 20, Date: '2024-02-12' },
]
const context = buildDeterministicContext(rows)
const ask = (question) => answerDeterministically({ context, question, fileName: 'fixture.json' })

for (const question of ['What is the total Sales?', 'What is the average Sales?', 'What is the maximum Profit?', 'Which Region has the highest total Sales?', 'What are the monthly Sales totals?', 'What is the correlation between Sales and Profit?', 'Are there outliers in Sales?', 'Which fields have missing values?']) {
  test(`deterministic AI answers: ${question}`, () => {
    const result = ask(question)
    assert.equal(result.kind, 'answer')
    assert.match(result.answer, /Source:/)
    assert.ok(result.evidence.columns.length > 0)
  })
}

for (const question of ['Did discount cause higher Sales?', 'What is customer lifetime value?', 'Which customer is most profitable?', '']) {
  test(`deterministic AI abstains: ${question || 'empty question'}`, () => {
    assert.equal(ask(question).kind, 'abstain')
  })
}

test('deterministic AI delegates general unsupported business prompts to bounded Gemini context', () => {
  assert.equal(ask('Summarize the business situation').kind, 'needs-ai')
})

test('deterministic AI abstains when correlation fields are omitted', () => {
  assert.equal(ask('What is the correlation?').kind, 'abstain')
})

test('deterministic AI abstains when a trend measure is ambiguous', () => {
  assert.equal(ask('Show the monthly trend.').kind, 'abstain')
})
