# Draws ShopScout's app icons (orange square, white magnifying glass) as PNGs into public\.
# powershell -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\public'
foreach ($size in 180, 192, 512) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 194, 65, 12))
  $s = $size / 32.0
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (3.2 * $s)
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  $g.DrawEllipse($pen, [float](7.5 * $s), [float](7.5 * $s), [float](12 * $s), [float](12 * $s))
  $g.DrawLine($pen, [float](18.2 * $s), [float](18.2 * $s), [float](24.5 * $s), [float](24.5 * $s))
  $name = if ($size -eq 180) { 'apple-touch-icon.png' } else { "icon-$size.png" }
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
'icons written'
