<#
  Renders the Termilly app icon (the "t:" glyph on a soft dark square, termilly-icon.svg) at every size the
  app ships, and packs the Windows sizes into an .ico.

  Each size is drawn on its own: the square's edges and every horizontal edge of the glyph land on whole
  pixels, so small sizes stay sharp instead of being smeared across two pixels. Slanted edges keep their
  angle. Large sizes come out the same as the vector.

  Usage: powershell -File branding/make-icon.ps1
  Writes into the repo: the Windows .ico, the start-up and closing marks, the title bar and About marks, the Linux hicolor
  icons and the macOS icon sources.
#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Repo = Split-Path $PSScriptRoot
$Source = Join-Path $PSScriptRoot 'termilly-icon.svg'

# Layout of the 128 px master: square 2 px in, corner radius 26 on its 124 px; glyph box 88 px, 20 px in.
$Master = 128.0
$SquareInset = 2 / $Master
$Corner = 26 / 124.0
$GlyphInset = 20 / $Master
$SquareColor = [System.Drawing.Color]::FromArgb(255, 0x11, 0x11, 0x11)
$GlyphColor = [System.Drawing.Color]::White
# The phone app: a full black square (the Home Screen rounds it itself); the maskable one keeps the glyph in the safe circle.
$PhoneColor = [System.Drawing.Color]::Black
$PhoneGlyphInset = 0.2
$MaskableGlyphInset = 0.25
# The glyph's square box in its path coordinates (glyph spans 40.5..549.5 by 27..540).
$Box = @{ X = 38.5; Y = 27.0; Size = 513.0 }

$IcoSizes = 16, 20, 24, 30, 32, 36, 40, 48, 64, 72, 96, 128, 256
$LoaderSizes = 20, 24, 30, 32, 36, 40, 48, 56, 60, 64, 72, 80, 84, 96, 112, 128
$HicolorSizes = 16, 24, 32, 48, 64, 96, 128, 256
# The title bar (1x, 1.5x, 2x) and Settings, About (40).
$WebSizes = 20, 30, 40
$MacSizes = 512, 1024
$DocsSize = 128
$PhoneIcons = @{ 'apple-touch-icon.png' = 180; 'icon-192.png' = 192; 'icon-512.png' = 512 }
$MaskableIcon = 'icon-maskable-512.png'
$MaskableSize = 512

function Get-Commands([string]$svg) {
    $paths = [regex]::Matches($svg, ' d="([^"]+)"') | ForEach-Object { $_.Groups[1].Value }
    foreach ($d in $paths) {
        $commands = @()
        foreach ($m in [regex]::Matches($d, '([A-Za-z])([^A-Za-z]*)')) {
            $nums = [regex]::Matches($m.Groups[2].Value, '-?\d*\.?\d+') | ForEach-Object { [double]$_.Value }
            $commands += , @{ Op = $m.Groups[1].Value; Args = @($nums) }
        }
        , $commands
    }
}

# Maps a source point into the glyph box; heights of points the outline passes through snap to whole pixels.
function Convert-Point([double]$x, [double]$y, [double]$scale, [double]$offset, [bool]$snap) {
    $py = ($y - $Box.Y) * $scale
    if ($snap) { $py = [Math]::Round($py) }
    return New-Object System.Drawing.PointF ([single](($x - $Box.X) * $scale + $offset)), ([single]($py + $offset))
}

function New-GlyphPath($commands, [double]$scale, [double]$offset) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.FillMode = 'Winding'
    $current = $null
    foreach ($c in $commands) {
        $a = $c.Args
        switch -CaseSensitive ($c.Op) {
            'M' { $path.StartFigure(); $current = Convert-Point $a[0] $a[1] $scale $offset $true; $last = @($a[0], $a[1]) }
            'L' { $next = Convert-Point $a[0] $a[1] $scale $offset $true; $path.AddLine($current, $next); $current = $next; $last = @($a[0], $a[1]) }
            'H' { $next = Convert-Point $a[0] $last[1] $scale $offset $true; $path.AddLine($current, $next); $current = $next; $last = @($a[0], $last[1]) }
            'C' {
                $p1 = Convert-Point $a[0] $a[1] $scale $offset $false
                $p2 = Convert-Point $a[2] $a[3] $scale $offset $false
                $next = Convert-Point $a[4] $a[5] $scale $offset $true
                $path.AddBezier($current, $p1, $p2, $next); $current = $next; $last = @($a[4], $a[5])
            }
            'Z' { $path.CloseFigure() }
            default { throw "Unsupported path command '$($c.Op)' in $Source" }
        }
    }
    return $path
}

function New-RoundRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = [Math]::Min($r * 2, [Math]::Min($w, $h))
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function Render-Icon([int]$size, $glyphs, [bool]$fullBleed = $false, $squareColor = $SquareColor, [double]$glyphInset = $GlyphInset) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.Clear([System.Drawing.Color]::Transparent)
    # Half: pixel (0,0) covers [0,1]x[0,1], so whole-number edges fill whole pixels exactly.
    $g.PixelOffsetMode = 'Half'
    $g.SmoothingMode = 'AntiAlias'

    $squareBrush = New-Object System.Drawing.SolidBrush $squareColor
    if ($fullBleed) { $g.FillRectangle($squareBrush, 0, 0, $size, $size) }
    else {
        $inset = [Math]::Round($size * $SquareInset)
        $side = $size - 2 * $inset
        $g.FillPath($squareBrush, (New-RoundRect $inset $inset $side $side ($side * $Corner)))
    }

    $margin = [Math]::Round($size * $glyphInset)
    $scale = ($size - 2 * $margin) / $Box.Size
    $brush = New-Object System.Drawing.SolidBrush $GlyphColor
    foreach ($commands in $glyphs) { $g.FillPath($brush, (New-GlyphPath $commands $scale $margin)) }

    $g.Dispose()
    return $bmp
}

function Save-Png([int]$size, [string]$file, [bool]$fullBleed = $false, $squareColor = $SquareColor, [double]$glyphInset = $GlyphInset) {
    New-Item -ItemType Directory -Force (Split-Path $file) | Out-Null
    $bmp = Render-Icon $size $Glyphs $fullBleed $squareColor $glyphInset
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

# ICO container: header, one directory entry per size, then the PNG images.
function Save-Ico([int[]]$sizes, [string[]]$files) {
    $entries = foreach ($size in $sizes) {
        $bmp = Render-Icon $size $Glyphs
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
        [pscustomobject]@{ Size = $size; Data = $ms.ToArray() }
    }
    $out = New-Object System.IO.MemoryStream
    $w = New-Object System.IO.BinaryWriter $out
    $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$entries.Count)
    $offset = 6 + 16 * $entries.Count
    foreach ($e in $entries) {
        $dim = if ($e.Size -ge 256) { 0 } else { $e.Size }
        $w.Write([byte]$dim); $w.Write([byte]$dim); $w.Write([byte]0); $w.Write([byte]0)
        $w.Write([uint16]1); $w.Write([uint16]32)
        $w.Write([uint32]$e.Data.Length); $w.Write([uint32]$offset)
        $offset += $e.Data.Length
    }
    foreach ($e in $entries) { $w.Write($e.Data) }
    $w.Flush()
    foreach ($file in $files) { [System.IO.File]::WriteAllBytes($file, $out.ToArray()) }
}

$Glyphs = @(Get-Commands ([System.IO.File]::ReadAllText($Source)))

Save-Ico $IcoSizes @((Join-Path $PSScriptRoot 'termilly.ico'), (Join-Path $Repo 'src/Termilly.Desktop/Assets/termilly.ico'))
foreach ($size in $LoaderSizes) { Save-Png $size (Join-Path $Repo "src/Termilly.Desktop/Assets/loader/mark-$size.png") }
foreach ($size in $WebSizes) { Save-Png $size (Join-Path $Repo "src/Termilly.Desktop/wwwroot/assets/mark-$size.png") }
foreach ($size in $HicolorSizes) { Save-Png $size (Join-Path $Repo "src/Termilly.Linux/icons/hicolor/${size}x$size/apps/termilly.png") }
Copy-Item $Source (Join-Path $Repo 'src/Termilly.Linux/icons/hicolor/scalable/apps/termilly.svg')
foreach ($size in $MacSizes) { Save-Png $size (Join-Path $Repo "installer/mac/icons/termilly-$size.png") }
Save-Png $DocsSize (Join-Path $Repo "docs/images/mark-$DocsSize.png")
$PhoneDir = Join-Path $Repo 'src/Termilly.Desktop/wwwroot/phone'
foreach ($name in $PhoneIcons.Keys) { Save-Png $PhoneIcons[$name] (Join-Path $PhoneDir $name) $true $PhoneColor $PhoneGlyphInset }
Save-Png $MaskableSize (Join-Path $PhoneDir $MaskableIcon) $true $PhoneColor $MaskableGlyphInset
Write-Output 'Wrote the app icon at every size.'
