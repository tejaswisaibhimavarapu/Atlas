import { describe, expect, it } from 'vitest'
import { sanitizeContext } from './pii-guard.mjs'

describe('PII context guard', () => {
  it('removes sensitive column values and masks matching residual strings', () => {
    const context = {
      columnNames: ['Email', 'Sales'],
      groupedInsights: [{ dimension: 'Email', measure: 'Sales', groups: [{ label: 'person@example.com', total: 10, average: 10, count: 1 }] }],
      notes: ['Review person@example.com'],
    }

    const sanitized = sanitizeContext(context, [{ Email: 'person@example.com', Sales: 10 }])
    const serialized = JSON.stringify(sanitized)
    expect(serialized).not.toContain('person@example.com')
    expect(serialized).toContain('p***@example.com')
  })

  it('does not alter ordinary business values', () => {
    const context = { columnNames: ['Region'], notes: ['West region'] }
    expect(sanitizeContext(context, [{ Region: 'West' }])).toEqual(context)
  })
})
