param(
    [string]$OutputPath
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $csc)) { throw "Could not find the .NET Framework C# compiler." }

if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $OutputPath = Join-Path $root "FH6-Car-Collection-Single.exe"
}
$OutputPath = [IO.Path]::GetFullPath($OutputPath)

$buildId = "{0}-{1}" -f (Get-Date -Format "yyyyMMddHHmmss"), $PID
$buildRoot = Join-Path $env:TEMP ("FH6SingleFileBuild\" + $buildId)
$siteRoot = Join-Path $buildRoot "site"
$payloadPath = Join-Path $buildRoot "FH6-site-payload.zip"
$generatedSource = Join-Path $buildRoot "FH6SingleFileBootstrap.generated.cs"
New-Item -ItemType Directory -Force -Path $siteRoot | Out-Null

$siteFiles = @(
    "index.html", "stats.html", "games.html", "guess.html", "make-game.html", "car-detail.html",
    "styles.css", "app.js", "stats.js", "guess.js", "make-game.js", "car-detail.js",
    "collection-sync.js", "site.js", "speech.js", "collection.json"
)
foreach ($file in $siteFiles) {
    Copy-Item (Join-Path $root $file) (Join-Path $siteRoot $file)
}

$dataRoot = Join-Path $siteRoot "data"
New-Item -ItemType Directory -Force -Path $dataRoot | Out-Null
foreach ($file in @("cars.json", "image-sources.json", "wiki-source-audit.json")) {
    $source = Join-Path (Join-Path $root "data") $file
    if ($file -eq "cars.json" -and -not (Test-Path $source)) {
        $source = Join-Path $root "dist\client\data\cars.json"
    }
    if (-not (Test-Path $source)) { throw "Missing data file: $file" }
    Copy-Item $source (Join-Path $dataRoot $file)
}
Copy-Item (Join-Path $root "images") (Join-Path $siteRoot "images") -Recurse
Copy-Item (Join-Path $root "audio") (Join-Path $siteRoot "audio") -Recurse

$innerLauncher = Join-Path $siteRoot "FH6CollectionLauncher.exe"
$innerArguments = @(
    "/nologo", "/target:winexe", "/optimize+",
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll",
    "/r:System.Windows.Forms.dll", "/r:System.Web.Extensions.dll",
    ('/out:"{0}"' -f $innerLauncher),
    ('"{0}"' -f (Join-Path $root "launcher\FH6CollectionLauncher.cs"))
)
$innerBuild = Start-Process -FilePath $csc -ArgumentList $innerArguments -Wait -PassThru -NoNewWindow
if ($innerBuild.ExitCode -ne 0 -or -not (Test-Path $innerLauncher)) { throw "Building the inner launcher failed." }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory(
    $siteRoot,
    $payloadPath,
    [IO.Compression.CompressionLevel]::Optimal,
    $false)

$payloadHash = (Get-FileHash -Algorithm SHA256 $payloadPath).Hash.ToLowerInvariant()
$template = [IO.File]::ReadAllText((Join-Path $root "launcher\FH6SingleFileBootstrap.cs"), [Text.Encoding]::UTF8)
$generated = $template.Replace("__PAYLOAD_HASH__", $payloadHash)
[IO.File]::WriteAllText($generatedSource, $generated, (New-Object Text.UTF8Encoding($false)))

$singleArguments = @(
    "/nologo", "/target:winexe", "/optimize+",
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Windows.Forms.dll",
    "/r:System.IO.Compression.dll", "/r:System.IO.Compression.FileSystem.dll",
    ('/resource:"{0}",FH6.SingleFilePayload.zip' -f $payloadPath),
    ('/out:"{0}"' -f $OutputPath),
    ('"{0}"' -f $generatedSource)
)
$singleBuild = Start-Process -FilePath $csc -ArgumentList $singleArguments -Wait -PassThru -NoNewWindow
if ($singleBuild.ExitCode -ne 0 -or -not (Test-Path $OutputPath)) { throw "Building the single-file launcher failed." }

$result = Get-Item $OutputPath
Write-Host ("Built: {0}" -f $result.FullName)
Write-Host ("Size: {0:N0} bytes" -f $result.Length)
Write-Host ("Payload SHA256: {0}" -f $payloadHash)
Write-Host ("Build cache retained at: {0}" -f $buildRoot)
