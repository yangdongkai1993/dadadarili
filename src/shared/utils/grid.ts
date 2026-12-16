import type { GridSettings } from '../types'

/** 把网格设置换算成 CSS rgba 颜色；关闭网格时返回 transparent */
export function gridLineColor(grid: GridSettings): string {
  if (!grid.visible || grid.opacity <= 0) return 'transparent'
  const match = /^#?([0-9a-fA-F]{6})$/.exec(grid.color.trim())
  if (!match) return `rgba(139, 148, 166, ${grid.opacity})`
  const value = parseInt(match[1], 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  const alpha = Math.max(0, Math.min(1, grid.opacity))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
