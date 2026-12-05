Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class Win {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
  public struct RECT { public int Left, Top, Right, Bottom; }
  public static List<IntPtr> ByPid(uint pid) {
    var list = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static string Title(IntPtr h) {
    int n = GetWindowTextLength(h);
    var sb = new System.Text.StringBuilder(n + 2);
    GetWindowText(h, sb, sb.Capacity);
    return sb.ToString();
  }
}
"@

$exe = Join-Path $PSScriptRoot "bin\SoundCloudNeon.exe"
Remove-Item (Join-Path $PSScriptRoot "bin\.auto\*") -Force -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $exe -ArgumentList '--authprobe','--profile=probe','--url=https://soundcloud.com/signin' -PassThru

Start-Sleep -Seconds 16
$i = 0
foreach ($h in [Win]::ByPid([uint32]$p.Id)) {
  $r = New-Object Win+RECT
  [void][Win]::GetWindowRect($h, [ref]$r)
  $w = $r.Right - $r.Left; $hh = $r.Bottom - $r.Top
  if ($w -lt 200 -or $hh -lt 200) { continue }
  [void][Win]::SetForegroundWindow($h)
  Start-Sleep -Milliseconds 600
  $bmp = New-Object System.Drawing.Bitmap($w, $hh)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $hh)))
  $g.Dispose()
  $out = Join-Path $env:TEMP ("scn-probe-" + $i + ".png")
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  "window $i [$([Win]::Title($h))] ${w}x${hh} -> $out"
  $i++
}
if ($i -eq 0) { "no visible windows for pid $($p.Id)" }
$p.WaitForExit(60000) | Out-Null
"exit=" + $p.HasExited
