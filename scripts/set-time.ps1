# Adjusts the Windows system clock by an offset in milliseconds (true time - local time).
# The offset is applied relative to the moment this script actually runs, so waiting for
# the UAC prompt does not make the final system clock stale.
# OffsetMs encoding: P<number> for positive/zero, N<number> for negative (no leading '-').
# Intended to be launched elevated (UAC) by the app.
param(
  [Parameter(Mandatory = $true)][string]$OffsetMs
)

try {
  $text = $OffsetMs.Trim()
  $sign = 1
  if ($text.StartsWith('N')) {
    $sign = -1
    $text = $text.Substring(1)
  } elseif ($text.StartsWith('P')) {
    $text = $text.Substring(1)
  }
  $offset = $sign * [double]$text
  if ([double]::IsNaN($offset) -or [double]::IsInfinity($offset)) {
    throw "Invalid offset: $OffsetMs"
  }
  # Apply the offset to the current time at the moment this script runs,
  # compensating for the delay while waiting for UAC approval.
  $target = (Get-Date).AddMilliseconds($offset)
  Set-Date -Date $target -ErrorAction Stop | Out-Null
  exit 0
} catch {
  try { [Console]::Error.WriteLine($_.Exception.Message) } catch { }
  exit 1
}
