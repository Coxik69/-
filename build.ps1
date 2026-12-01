$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$bin = Join-Path $root 'bin'
$lib = Join-Path $root 'lib'

New-Item -ItemType Directory -Force -Path $bin | Out-Null

$refs = @(
    (Join-Path $lib 'Microsoft.Web.WebView2.Core.dll'),
    (Join-Path $lib 'Microsoft.Web.WebView2.WinForms.dll')
) | ForEach-Object { "/reference:`"$_`"" }

$sources = Get-ChildItem (Join-Path $root 'src') -Filter *.cs | ForEach-Object { "`"$($_.FullName)`"" }

$cscArgs = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
    "/win32icon:`"$(Join-Path $root 'assets\icon.ico')`"",
    "/out:`"$(Join-Path $bin 'SoundCloudNeon.exe')`""
) + $refs + @(
    '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll'
) + $sources

& $csc $cscArgs
if ($LASTEXITCODE -ne 0) { throw "Compilation failed ($LASTEXITCODE)" }

Copy-Item (Join-Path $root 'assets') $bin -Recurse -Force
Write-Host "OK -> $bin\SoundCloudNeon.exe"
