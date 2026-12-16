$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$buildDir = Join-Path $root 'build'
$resDir = Join-Path $root 'resources'
New-Item -ItemType Directory -Force -Path $buildDir, $resDir | Out-Null

function New-RoundedRectPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = 2 * $r
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function New-IconPng([int]$size, [string]$outPath) {
  $s = [single]$size / 512.0
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  # 渐变圆角底板
  $bgPath = New-RoundedRectPath (16 * $s) (16 * $s) (480 * $s) (480 * $s) (112 * $s)
  $c1 = [System.Drawing.ColorTranslator]::FromHtml('#4F8BFF')
  $c2 = [System.Drawing.ColorTranslator]::FromHtml('#7C5CFF')
  $p1 = New-Object System.Drawing.PointF 0, 0
  $p2 = New-Object System.Drawing.PointF $size, $size
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush $p1, $p2, $c1, $c2
  $g.FillPath($grad, $bgPath)

  # 白色日历主体
  $white = [System.Drawing.Color]::FromArgb(245, 255, 255, 255)
  $body = New-RoundedRectPath (108 * $s) (146 * $s) (296 * $s) (264 * $s) (42 * $s)
  $whiteBrush = New-Object System.Drawing.SolidBrush $white
  $g.FillPath($whiteBrush, $body)

  # 装订环
  $ring1 = New-RoundedRectPath (166 * $s) (106 * $s) (34 * $s) (80 * $s) (17 * $s)
  $ring2 = New-RoundedRectPath (312 * $s) (106 * $s) (34 * $s) (80 * $s) (17 * $s)
  $g.FillPath($whiteBrush, $ring1)
  $g.FillPath($whiteBrush, $ring2)

  # 日期点阵（模拟日历格子）
  $dotColor = [System.Drawing.Color]::FromArgb(120, 79, 139, 255)
  $dotBrush = New-Object System.Drawing.SolidBrush $dotColor
  $cols = @(154, 224, 294)
  $rows = @(258, 300, 342)
  foreach ($ry in $rows) {
    foreach ($cx in $cols) {
      $dot = New-RoundedRectPath ($cx * $s) ($ry * $s) (52 * $s) (26 * $s) (10 * $s)
      $g.FillPath($dotBrush, $dot)
    }
  }

  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

foreach ($size in 16, 24, 32, 48, 64, 128, 256, 512) {
  New-IconPng $size (Join-Path $buildDir ("icon-{0}.png" -f $size))
}
New-IconPng 512 (Join-Path $buildDir 'icon.png')
New-IconPng 32 (Join-Path $resDir 'tray.png')
Copy-Item (Join-Path $buildDir 'icon-32.png') (Join-Path $resDir 'tray.png') -Force
Copy-Item (Join-Path $buildDir 'icon-64.png') (Join-Path $resDir 'tray@2x.png') -Force
Write-Output 'icons generated'
