import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const output = resolve(root, process.argv[2] ?? 'atlas-public-release.zip')
const rootFiles = new Set([
  '.dockerignore', '.env.example', '.gitignore', '.oxlintrc.json', 'README.md', 'LICENSE',
  'PROJECT_COMPLETION_REPORT.md', 'Dockerfile.api', 'Dockerfile.web', 'docker-compose.yml',
  'nginx.conf', 'index.html', 'package.json', 'package-lock.json', 'playwright.config.ts',
  'vite.config.ts', 'vitest.config.ts', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'server.mjs',
])
const codeDirectories = new Set(['src', 'scripts', 'tests', 'public', 'docs', '.github', 'examples', 'assets'])
const namedAssets = new Set([
  '.github/workflows/ci.yml', 'tests/ai-evaluation-cases.json', 'tests/fixtures/e2e-sales.csv',
  'examples/atlas-demo-business.csv', 'examples/atlas-retail-360.csv', 'examples/portfolio-demo.csv',
  'assets/screenshots/01-overview.png', 'assets/screenshots/05-scenario-planner.png', 'assets/screenshots/06-ask-atlas.png', 'assets/screenshots/07-analyst-mobile.png',
  'assets/screenshots/08-weighted-ctr.png', 'assets/screenshots/09-scoped-sales.png',
])
const codeFilePattern = /\.(?:mjs|mts|ts|tsx|css|svg)$/

function isIncluded(relativePath, entry) {
  const parts = relativePath.split('/')
  if (entry.isDirectory()) {
    return codeDirectories.has(parts[0]) && (parts.length === 1 || parts.slice(1).every((part) => /^[a-z0-9_-]+$/i.test(part)))
  }
  if (parts.length === 1) return rootFiles.has(relativePath)
  if (namedAssets.has(relativePath)) return true
  if (parts[0] === 'docs') return /\.md$/.test(relativePath)
  return ['src', 'scripts', 'tests', 'public'].includes(parts[0]) && codeFilePattern.test(relativePath)
}

function collect(directory, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const absolute = join(directory, entry.name)
    const relativePath = relative(root, absolute).replaceAll('\\', '/')
    if (!isIncluded(relativePath, entry)) continue
    if (entry.isDirectory()) collect(absolute, files)
    else if (entry.isFile()) files.push({ absolute, relativePath })
  }
  return files
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value >>> 0
})
const crc32 = (buffer) => {
  let value = 0xffffffff
  for (const byte of buffer) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}
const u16 = (value) => { const buffer = Buffer.alloc(2); buffer.writeUInt16LE(value); return buffer }
const u32 = (value) => { const buffer = Buffer.alloc(4); buffer.writeUInt32LE(value); return buffer }

const files = collect(root).filter(({ absolute }) => resolve(absolute) !== output)
const localHeaders = []
const centralHeaders = []
let offset = 0
for (const file of files) {
  const name = Buffer.from(file.relativePath)
  const data = readFileSync(file.absolute)
  const header = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc32(data)), u32(data.length), u32(data.length), u16(name.length), u16(0), name])
  localHeaders.push(header, data)
  centralHeaders.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc32(data)), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]))
  offset += header.length + data.length
}
const centralDirectory = Buffer.concat(centralHeaders)
const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(centralDirectory.length), u32(offset), u16(0)])
const archive = Buffer.concat([...localHeaders, centralDirectory, end])
writeFileSync(output, archive)

if (!existsSync(output)) throw new Error(`Failed to create ${output}`)
const packagedNames = files.map(({ relativePath }) => relativePath)
const nestedZip = packagedNames.find((name) => name.toLowerCase().endsWith('.zip'))
if (nestedZip) throw new Error(`Release archive contains a nested ZIP: ${nestedZip}`)
console.log(`Created ${basename(output)} with ${files.length} files (${archive.length} bytes).`)
console.log('Packaged files matched the source and demo allowlist.')
