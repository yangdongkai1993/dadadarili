// 把 build/icon-*.png 打包成多尺寸 Windows .ico（PNG 压缩条目）
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = sizes.map((size) => ({
  size,
  data: readFileSync(join(root, 'build', `icon-${size}.png`))
}))

const headerSize = 6 + images.length * 16
const chunks = []
let offset = headerSize
for (const image of images) {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(image.size >= 256 ? 0 : image.size, 0)
  entry.writeUInt8(image.size >= 256 ? 0 : image.size, 1)
  entry.writeUInt8(0, 2)
  entry.writeUInt8(0, 3)
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(image.data.length, 8)
  entry.writeUInt32LE(offset, 12)
  chunks.push(entry, image.data)
  offset += image.data.length
}

const header = Buffer.alloc(headerSize)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let cursor = 6
for (const chunk of chunks) {
  if (cursor < headerSize) {
    chunk.copy(header, cursor)
    cursor += chunk.length
  }
}

// 重组：header 的目录项 + 全部 PNG 数据
const directory = []
offset = headerSize
for (const image of images) {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(image.size >= 256 ? 0 : image.size, 0)
  entry.writeUInt8(image.size >= 256 ? 0 : image.size, 1)
  entry.writeUInt8(0, 2)
  entry.writeUInt8(0, 3)
  entry.writeUInt16LE(1, 4)
  entry.writeUInt16LE(32, 6)
  entry.writeUInt32LE(image.data.length, 8)
  entry.writeUInt32LE(offset, 12)
  directory.push(entry)
  offset += image.data.length
}

const out = Buffer.concat([
  header.subarray(0, 6),
  ...directory,
  ...images.map((image) => image.data)
])
writeFileSync(join(root, 'build', 'icon.ico'), out)
console.log('icon.ico generated:', out.length, 'bytes')
