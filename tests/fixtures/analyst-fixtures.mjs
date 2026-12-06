const cents = (value) => Math.round(value * 100) / 100

export function retailFixture(size = 9994) {
  const regions = ['Central', 'East', 'South', 'West']
  const categories = ['Technology', 'Furniture', 'Office Supplies']
  const months = Array.from({ length: 18 }, (_, i) => new Date(Date.UTC(2023, i, 1)).toISOString().slice(0, 7))
  const rows = Array.from({ length: size }, (_, i) => {
    const region = i % 4
    const category = Math.floor(i / 4) % 3
    const month = months[Math.floor(i / 12) % months.length]
    const sales = cents((30 + ((i * 17) % 227) * 3.15) * [0.85, 1.30, 0.67, 1.10][region] * [1.2, 1.55, .62][category])
    const discount = [0, .05, .1, .15, .2, .25, .35][Math.floor(i / 7) % 7]
    return {
      'Row ID': i + 1, 'Order ID': 'ORD-' + (10000 + Math.floor(i / 2)),
      'Order Date': month + '-11', 'Ship Date': month + '-14',
      'Ship Mode': ['Standard', 'Second Class', 'First Class'][Math.floor(i / 31) % 3],
      'Customer ID': 'CUST-' + (i % 781 + 1000), 'Customer Name': 'Synthetic account ' + (i % 781 + 1000),
      Segment: ['Consumer', 'Corporate', 'Home Office'][Math.floor(i / 19) % 3],
      Country: 'Example market', City: ['Lakefield', 'Riverton', 'Maple Bay', 'Brookstead', 'Cedar Vale', 'Clayton'][i % 6],
      State: ['North County', 'South County', 'West County'][i % 3], 'Postal Code': 10001 + (i % 101),
      Region: regions[region], 'Product ID': 'SKU-' + (8800 + i % 523),
      Category: categories[category], 'Sub-Category': ['Digital', 'Physical', 'Accessories'][Math.floor(i / 11) % 3] + ' ' + categories[category],
      'Product Name': 'Synthetic product ' + (8800 + i % 523), Sales: sales,
      Quantity: 1 + i % 6, Discount: discount,
      Profit: i % 157 === 0 ? '' : cents(sales * ([.31, .12, .22][category] - discount * .95)),
    }
  })
  if (size > 10) rows[rows.length - 1] = { ...rows[10] }
  return rows
}

export function campaignFixture() {
  return Array.from({ length: 96 }, (_, i) => {
    const impressions = 500 + (i * 53) % 2500
    const clicks = 10 + (i * 13) % 90
    return {
      'Campaign ID': 'CMP-X' + (i + 10), Channel: ['Search', 'Display', 'Newsletter'][i % 3], Period: '2024-' + String(1 + i % 6).padStart(2, '0') + '-01',
      Impressions: impressions, Clicks: clicks, Conversions: i % 11, Spend: 30 + i * 1.25,
      CTR: clicks / impressions, 'Cost per Click': (30 + i * 1.25) / clicks,
      Notes: i % 18 === 0 ? 'Synthetic campaign note' : '',
    }
  })
}

export function operationsFixture() {
  return Array.from({ length: 80 }, (_, i) => ({
    TicketRef: 'TKT-X' + (i + 500), Warehouse: ['Dock C', 'Dock A', 'Dock B'][i % 3],
    'Event Date': '2025-' + String(1 + i % 5).padStart(2, '0') + '-01',
    'Processing Minutes': i % 27 === 0 ? 650 : i % 17 + 5 + (i % 3) * 6,
    Units: 10 + i % 17, Defects: i % 3, 'Defect Rate': (i % 3) / (10 + i % 17), Status: i % 12 ? 'Complete' : 'Review',
  }))
}

export function csvFixture(rows) {
  const columns = Object.keys(rows[0])
  const encode = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"'
  return [columns.map(encode), ...rows.map((row) => columns.map((column) => encode(row[column])))].map((row) => row.join(',')).join('\n')
}
