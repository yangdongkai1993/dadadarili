/** 根据挂件背景颜色计算 rgba 及明暗色调（决定文字用浅色还是深色） */
export function widgetBackground(bgColor: string, opacity: number): { tone: 'light' | 'dark'; bg: string } {
  const match = /^#?([0-9a-fA-F]{6})$/.exec((bgColor || '').trim())
  const value = match ? parseInt(match[1], 16) : 0xeef4ff
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  const lum = 0.299 * r + 0.587 * g + 0.114 * b
  const alpha = Math.max(0.05, Math.min(1, opacity))
  return {
    tone: lum > 140 ? 'light' : 'dark',
    bg: `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
}
