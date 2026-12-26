# Serves the game folder to this computer only. PowerShell comes with Windows,
# so there is nothing to install.
$port = 8777
$url = "http://localhost:$port/"
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\') + '\'
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript'; '.mjs'='text/javascript'; '.css'='text/css'
  '.json'='application/json'; '.wasm'='application/wasm'; '.svg'='image/svg+xml'; '.png'='image/png'; '.woff2'='font/woff2' }
function Open-Game { try { Start-Process chrome $url } catch { Start-Process $url } }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() } catch {
  $page = try { (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3).Content } catch { '' }
  if ($page -match '<title>Squat Duel</title>') { Write-Host 'Squat Duel is already running. Opening it.'; Open-Game; exit 0 }
  Write-Host "Could not start. Another program may be using port $port. Restart the computer and try again."
  exit 1
}
Open-Game
Write-Host "`n  SQUAT DUEL is running in Chrome.`n  Keep this window open while you play. Close it to stop.`n"
while ($listener.IsListening) {
  $ctx = $listener.GetContext(); $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
    if ($path.EndsWith('/')) { $path += 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/')))
    $inside = $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)
    if ($inside -and $path -notmatch '/\.' -and (Test-Path -LiteralPath $file -PathType Leaf)) {
      $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      $res.ContentType = if ($type) { $type } else { 'application/octet-stream' }
      $res.Headers.Add('Cache-Control', 'no-cache')
      # The first two let the speech model use several processor cores. The third makes
      # the browser refuse every connection to another computer, in background workers too.
      $res.Headers.Add('Cross-Origin-Opener-Policy', 'same-origin')
      $res.Headers.Add('Cross-Origin-Embedder-Policy', 'require-corp')
      $res.Headers.Add('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' data: blob:; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'")
      $bytes = [IO.File]::ReadAllBytes($file)
      $res.ContentLength64 = $bytes.Length
      if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
    } else { $res.StatusCode = 404 }
  } catch { } finally { try { $res.Close() } catch { } }
}
