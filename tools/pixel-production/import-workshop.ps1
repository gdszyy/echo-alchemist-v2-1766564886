# Run in Windows PowerShell to rebuild the runtime texture from the original.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$source = [System.Drawing.Bitmap]::new((Join-Path $root 'docs/design/pixel-production/source/workshop.png'))
$result = [System.Drawing.Bitmap]::new(256,384)
$palette = @('080d18','0a1725','0e2434','113243','154557','205767','326b75','517f82',
    '272530','37363d','4a4950','626168','898285','bdb2a1','2d211f','4b3027','714731',
    '98603d','bd8553','e0aa6c','f3d69a','fff0c7','043e50','05576b','067387','128e9e',
    '27b2b5','58d6ca','9debcf','d8f7dc','464656','706480') | ForEach-Object {
    [System.Drawing.ColorTranslator]::FromHtml('#' + $_)
}
try {
    for ($y = 0; $y -lt $result.Height; $y++) {
        for ($x = 0; $x -lt $result.Width; $x++) {
            $sx = [int][Math]::Floor(($x + 0.5) * $source.Width / $result.Width)
            $sy = [int][Math]::Floor(($y + 0.5) * $source.Height / $result.Height)
            $pixel = $source.GetPixel($sx, $sy)
            $best = [double]::PositiveInfinity
            foreach ($candidate in $palette) {
                $r = $pixel.R - $candidate.R
                $g = $pixel.G - $candidate.G
                $b = $pixel.B - $candidate.B
                $distance = 2*$r*$r + 4*$g*$g + 3*$b*$b
                if ($distance -lt $best) {
                    $colour = $candidate
                    $best = $distance
                }
            }
            $result.SetPixel($x, $y, $colour)
        }
    }
    $result.Save((Join-Path $root 'assets/pixel-production/workshop.png'), [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
    $source.Dispose()
    $result.Dispose()
}
