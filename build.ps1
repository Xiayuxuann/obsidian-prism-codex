# Codex build modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
param([switch]$RuntimeOnly, [string]$WindowsIcon='assets/logo.ico')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
$sdk = '1.0.4402.50'
$hash = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$build = Join-Path $PSScriptRoot 'build'
$out = Join-Path $build 'Prism.Windows'
$package = Join-Path $build 'webview2.nupkg'
$lib = Join-Path $build $sdk
foreach ($path in $build, $out, 'dist') { [void](New-Item -ItemType Directory -Force -Path $path) }
if (!(Test-Path -LiteralPath $package)) {
    $uri = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdk/microsoft.web.webview2.$sdk.nupkg"
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile "$package.partial"
    Move-Item -LiteralPath "$package.partial" -Destination $package
}
function Get-PrismDigest([string]$FileName) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $inputStream = [IO.File]::OpenRead($FileName)
    try { [BitConverter]::ToString($sha.ComputeHash($inputStream)).Replace('-','') }
    finally { $inputStream.Dispose(); $sha.Dispose() }
}
if ((Get-PrismDigest $package) -ne $hash) { throw 'WebView2 SDK digest mismatch.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (!(Test-Path -LiteralPath $lib)) { [IO.Compression.ZipFile]::ExtractToDirectory($package, $lib) }
Copy-Item -LiteralPath "$lib\lib\net462\Microsoft.Web.WebView2.Core.dll", "$lib\lib\net462\Microsoft.Web.WebView2.Wpf.dll", "$lib\build\native\x64\WebView2Loader.dll" -Destination $out
Copy-Item -LiteralPath "$lib\LICENSE.txt" -Destination "$out\WebView2-LICENSE.txt"
# Package only runtime files. The build tree may contain screenshots or other local artifacts.
$files = @('LICENSE','NOTICE','THIRD_PARTY_NOTICES.md','PORT.md','assets/logo.svg',
    'ui/index.html','ui/embedded.js','ui/surface.js','ui/surface.css','ui/codex.js','ui/modules.js','ui/dock.js','ui/dock.css','ui/studio.js','ui/studio.css',
    'upstream/dual-mascot-rig.js','upstream/ripple-core.js','upstream/conv-aura.js','upstream/vial-core.js','upstream/vendor/effort-slider/upstream-client.js')
$files += 'holiday-snow-enhancer','mascot-bond-core','mascot-bond-i18n','mascot-codex-ui','mascot-hop-transition','mascot-winter-decor' | ForEach-Object { "upstream/src/runtime/$_.js" }
$files += 'components.css','host-trigger.js','layout.css','swiss.css','tokens.css','ui-kit.js' | ForEach-Object { "upstream/vendor/prism-dock/dock-$_" }
foreach ($name in $files) {
    $target = Join-Path $out $name
    [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target))
    Copy-Item -LiteralPath $name -Destination $target -Force
}
$flags = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/win32manifest:windows/prism.manifest', "/win32icon:$WindowsIcon")
$refs = 'WindowsBase','PresentationCore','PresentationFramework','UIAutomationClient','UIAutomationTypes' | ForEach-Object { "/r:$framework\WPF\$_.dll" }
& $compiler @flags @refs /r:System.Xaml.dll /r:System.Web.Extensions.dll /r:System.Management.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$out\Microsoft.Web.WebView2.Core.dll" "/r:$out\Microsoft.Web.WebView2.Wpf.dll" "/out:$out\Prism.Windows.exe" windows\CodexWindow.cs windows\Prism.cs windows\RenderRecovery.cs windows\Surface.cs windows\Settings.cs windows\Account.cs windows\Usage.cs windows\Updates.cs windows\Embedded.cs windows\LaunchPolicy.cs
if ($LASTEXITCODE) { throw 'Prism build failed.' }
if ($RuntimeOnly) { return }
$payload = Join-Path $build 'payload.zip'
if (Test-Path -LiteralPath $payload) { Remove-Item -LiteralPath $payload }
$files += @('Prism.Windows.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','WebView2-LICENSE.txt')
$zip = [IO.Compression.ZipFile]::Open($payload, 'Create')
try {
    foreach ($name in $files) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $out $name),$name)
    }
} finally { $zip.Dispose() }
& $compiler @flags /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/resource:$payload,prism.zip" /out:dist\obsidian-prism-codex-installer.exe windows\Setup.cs windows\LaunchPolicy.cs
if ($LASTEXITCODE) { throw 'Installer build failed.' }
$installerName = 'obsidian-prism-codex-installer.exe'
$digest = Get-PrismDigest (Join-Path $PSScriptRoot "dist\$installerName")
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'dist\SHA256SUMS.txt'),"$digest  $installerName`n",[Text.Encoding]::ASCII)
$digest
