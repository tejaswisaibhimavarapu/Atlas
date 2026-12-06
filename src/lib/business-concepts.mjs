const normalized = (value) => value.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const concepts = [
  [/\b(?:customer satisfaction|csat|nps|net promoter score)\b/, 'customer satisfaction', /\b(?:customer satisfaction|satisfaction score|csat|nps|net promoter score)\b/, 'satisfaction scores or survey responses linked to a customer and period'],
  [/\b(?:customer retention|retention rate|retain customers)\b/, 'customer retention', /\b(?:customer retention|retention rate)\b/, 'customer IDs, activity dates and a retention window'],
  [/\b(?:churn|attrition)\b/, 'churn', /\b(?:churn|attrition) rate\b/, 'customer IDs, active or canceled status, and start and end dates'],
  [/\b(?:employee productivity|labor productivity|workforce productivity)\b/, 'employee productivity', /\b(?:productivity|output per (?:hour|employee))\b/, 'completed work and employee hours for comparable periods'],
  [/\b(?:marketing effectiveness|campaign effectiveness)\b/, 'marketing effectiveness', /\b(?:marketing effectiveness|campaign effectiveness|incremental lift)\b/, 'campaign exposure, attributable outcomes and a comparison group or baseline'],
  [/\b(?:inventory turnover|stock turnover)\b/, 'inventory turnover', /\b(?:inventory turnover|stock turnover)\b/, 'cost of goods sold and average inventory for the same period'],
  [/\b(?:delivery performance|on time delivery|delivery timeliness)\b/, 'delivery performance', /\b(?:on time delivery|delivery timeliness|delivery delay)\b/, 'promised and actual delivery dates or an on-time delivery rate'],
  [/\b(?:customer acquisition cost|cac|cost per acquisition)\b/, 'customer acquisition cost', /\b(?:customer acquisition cost|cac|cost per acquisition)\b/, 'acquisition spend and the number of new customers acquired over the same period'],
  [/\b(?:ctr|click through rate|clickthrough rate)\b/, 'CTR', /\b(?:ctr|click through rate|clickthrough rate)\b/, 'clicks and impressions or a recorded click-through rate', 'ctr'],
  [/\b(?:cvr|conversion rate)\b/, 'conversion rate', /\b(?:cvr|conversion rate)\b/, 'conversions and a defined exposure denominator or a recorded conversion rate', 'conversion rate'],
  [/\b(?:average order value|aov)\b/, 'average order value', /\b(?:average order value|aov)\b/, 'recorded order value or both additive sales and an order identifier'],
]

export function resolveBusinessConcept(query, measures) {
  const concept = concepts.find(([pattern]) => pattern.test(query))
  if (!concept) return null
  const [, label, fieldPattern, required, rate] = concept
  const fields = measures.filter(({ column }) => fieldPattern.test(normalized(column)))
  return { label, fields, required, rate }
}

const entities = {
  customers: /customer|client|subscriber|member/,
  orders: /order/,
  products: /product|sku|item/,
  campaigns: /campaign/,
  transactions: /transaction/,
  tickets: /ticket|case|incident/,
  shipments: /shipment|delivery/,
  employees: /employee|worker|staff/,
  suppliers: /supplier|vendor/,
  accounts: /account/,
}

export function countRequest(query, fields) {
  if (!/\b(?:how many|count of|number of|distinct|unique|count)\b/.test(query) || /\bby\b/.test(query)) return null
  if (/\b(?:rows?|records?|observations?|entries)\b/.test(query)) return { kind: 'records' }
  const noun = Object.keys(entities).find((name) => new RegExp('\\b' + name + '\\b').test(query))
  const named = fields.filter(({ column, role }) => ['identifier', 'entity'].includes(role) && (' ' + query + ' ').includes(' ' + normalized(column) + ' '))
  const candidates = named.length ? named : noun ? fields.filter(({ column, role }) =>
    ['identifier', 'entity'].includes(role) && entities[noun].test(normalized(column)) && !/\bname\b/.test(normalized(column))) : []
  if (candidates.length === 1) return { kind: 'metric', measure: candidates[0].column, aggregation: 'distinct' }
  if (noun || named.length || /\b(?:distinct|unique)\b/.test(query)) return { reason: candidates.length
    ? 'Specify which identifier to count: ' + candidates.map(({ column }) => column).join(', ') + '.'
    : 'A distinct count of ' + (noun || 'entities') + ' needs a recognized identifier. Specify the identifier field or ask for the record count.' }
  return null
}
