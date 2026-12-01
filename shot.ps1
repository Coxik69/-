param(
  [string]$Url = "https://soundcloud.com/cardinparis/ne-obshhayus",
  [string]$Out = "$PSScriptRoot\.auto\window2.png",
  [int]$WaitSeconds = 12,
  [switch]$KeepOpen
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32 {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
}
"@

$exe = Join-Path $PSScriptRoot "bin\SoundCloudNeon.exe"
$p = Start-Process -FilePath $exe -ArgumentList "--url=$Url" -PassThru
Start-Sleep -Seconds $WaitSeconds

$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 40 -and $hwnd -eq [IntPtr]::Zero; $i++) {
  $hwnd = [W32]::FindWindow($null, "SoundCloud Neon")
  if ($hwnd -eq [IntPtr]::Zero) { $p.Refresh(); if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle }; Start-Sleep -Milliseconds 250 }
}
if ($hwnd -eq [IntPtr]::Zero) { "window not found"; exit 1 }

[W32]::ShowWindow($hwnd, 9) | Out-Null
[W32]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Seconds 2

$r = New-Object W32+RECT
[W32]::GetWindowRect($hwnd, [ref]$r) | Out-Null
$w = $r.Right - $r.Left; $h = $r.Bottom - $r.Top
"rect: $($r.Left),$($r.Top) ${w}x${h}"
if ($w -le 0 -or $h -le 0) { "bad rect"; exit 1 }

$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Out) | Out-Null
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved: $Out"

if (-not $KeepOpen) { $p.CloseMainWindow() | Out-Null; Start-Sleep -Milliseconds 400; if (-not $p.HasExited) { $p.Kill() } }
