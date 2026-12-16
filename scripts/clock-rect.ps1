# Locates the Windows 11 taskbar clock button via UI Automation and prints its
# rectangle (physical pixels) plus a sampled taskbar background color as JSON
# lines on stdout. Runs until killed. ASCII-only for PowerShell 5.1 safety.
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing

$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]
$walker = [System.Windows.Automation.TreeWalker]::RawViewWalker

function Find-Tray {
  try {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, 'Shell_TrayWnd')
    return $AE::RootElement.FindFirst($TS::Children, $cond)
  } catch {
    return $null
  }
}

function Search-Clock($root) {
  # Reverse DFS: visit right-most nodes first because the clock sits near the
  # right end of the taskbar, and skip the (slow) app button list on the left.
  $stack = New-Object System.Collections.Stack
  try {
    $child = $walker.GetFirstChild($root)
    while ($null -ne $child) {
      $stack.Push($child)
      $child = $walker.GetNextSibling($child)
    }
  } catch { return $null }
  $visited = 0
  while ($stack.Count -gt 0 -and $visited -lt 160) {
    $el = $stack.Pop()
    $visited++
    try {
      $cur = $el.Current
      $cls = $cur.ClassName
      if ($cls -eq 'SystemTray.OmniButtonLeft' -or $cls -eq 'TrayClockWClass' -or $cur.AutomationId -eq 'ClockButton') {
        return $el
      }
      if ($cls -eq 'Taskbar.TaskbarFrameAutomationPeer') { continue }
      $child = $walker.GetFirstChild($el)
      while ($null -ne $child) {
        $stack.Push($child)
        $child = $walker.GetNextSibling($child)
      }
    } catch { }
  }
  return $null
}

function Find-Bridge($tray) {
  if ($null -eq $tray) { return $null }
  try {
    $child = $walker.GetLastChild($tray)
    while ($null -ne $child) {
      try {
        if ($child.Current.ClassName -eq 'Windows.UI.Composition.DesktopWindowContentBridge') { return $child }
      } catch { }
      $child = $walker.GetPreviousSibling($child)
    }
  } catch { }
  return $null
}

function Find-Clock($tray, $bridge) {
  if ($null -eq $tray) { return $null }
  if ($null -ne $bridge) {
    $found = Search-Clock $bridge
    if ($null -ne $found) { return $found }
  }
  return (Search-Clock $tray)
}

function Sample-Bg($c) {
  # Sample small strips just outside the overlay rectangle so the overlay itself
  # never pollutes the measured taskbar color.
  try {
    $points = @(
      @{ x = ([int]$c.x - 4); y = ([int]$c.y + 6) },
      @{ x = ([int]$c.x + [int]$c.w + 1); y = ([int]$c.y + 6) },
      @{ x = ([int]$c.x - 4); y = ([int]$c.y + [int]$c.h - 12) },
      @{ x = ([int]$c.x + [int]$c.w + 1); y = ([int]$c.y + [int]$c.h - 12) }
    )
    $rs = 0; $gs = 0; $bs = 0; $n = 0
    foreach ($p in $points) {
      $px = [int]$p.x; $py = [int]$p.y
      if ($px -lt 0 -or $py -lt 0) { continue }
      $bmp = New-Object System.Drawing.Bitmap 2, 4
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      try {
        $g.CopyFromScreen($px, $py, 0, 0, $bmp.Size)
        for ($i = 0; $i -lt 2; $i++) {
          for ($j = 0; $j -lt 4; $j++) {
            $col = $bmp.GetPixel($i, $j)
            $rs += $col.R; $gs += $col.G; $bs += $col.B; $n++
          }
        }
      } catch { } finally {
        $g.Dispose(); $bmp.Dispose()
      }
    }
    if ($n -gt 0) { return @([int]($rs / $n), [int]($gs / $n), [int]($bs / $n)) }
  } catch { }
  return $null
}

$tray = $null
$bridge = $null
$clock = $null
$lastJson = ''
$lastSample = [DateTime]::MinValue
$lastBg = $null
$lastGoodClock = $null
$lastGoodAt = [DateTime]::MinValue

while ($true) {
  try {
    if ($null -eq $tray) { $tray = Find-Tray }
    if ($null -eq $bridge -and $null -ne $tray) { $bridge = Find-Bridge $tray }
    if ($null -eq $clock -and $null -ne $tray) { $clock = Find-Clock $tray $bridge }

    $msg = @{
      t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      clock = $null
      offscreen = $true
      bg = $null
    }

    if ($null -ne $clock) {
      $r = $clock.Current.BoundingRectangle
      $off = $clock.Current.IsOffscreen
      if ((-not $off) -and $r.Width -gt 4 -and $r.Height -gt 4) {
        $clockRect = @{ x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height }
        $lastGoodClock = $clockRect
        $lastGoodAt = [DateTime]::Now
        $msg.clock = $clockRect
        $msg.offscreen = $false
        if (([DateTime]::Now - $lastSample).TotalMilliseconds -gt 2000) {
          $lastSample = [DateTime]::Now
          $lastBg = Sample-Bg $clockRect
        }
        $msg.bg = $lastBg
      }
    }

    # 重新定位时钟或瞬时异常期间沿用上一次有效矩形，避免覆盖层短暂消失导致闪烁
    if ($null -eq $clock -and $null -ne $lastGoodClock -and ([DateTime]::Now - $lastGoodAt).TotalMilliseconds -lt 8000) {
      $msg.clock = $lastGoodClock
      $msg.offscreen = $false
      $msg.bg = $lastBg
    }

    $json = $msg | ConvertTo-Json -Compress -Depth 4
    if ($json -ne $lastJson) {
      [Console]::Out.WriteLine($json)
      [Console]::Out.Flush()
      $lastJson = $json
    }
  } catch {
    $tray = $null
    $bridge = $null
    $clock = $null
    try {
      $fb = @{
        t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        clock = $null
        offscreen = $true
        bg = $null
      }
      if ($null -ne $lastGoodClock -and ([DateTime]::Now - $lastGoodAt).TotalMilliseconds -lt 8000) {
        $fb.clock = $lastGoodClock
        $fb.offscreen = $false
        $fb.bg = $lastBg
      }
      [Console]::Out.WriteLine(($fb | ConvertTo-Json -Compress -Depth 4))
      [Console]::Out.Flush()
    } catch { }
  }
  Start-Sleep -Milliseconds 350
}
