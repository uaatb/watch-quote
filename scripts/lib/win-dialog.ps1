# 原生「保存/打开」对话框驱动：给 scripts/verify-package.js 用。
# 用法：-Title '导出报价 Excel' -ButtonPrefix '保存' -Path 'C:\temp\out.xlsx'
# 做法：找到标题匹配的 #32770，往最靠下的 Edit（文件名框）写路径，再点「保存/打开」。
param(
  [Parameter(Mandatory=$true)][string]$Title,
  [Parameter(Mandatory=$true)][string]$ButtonPrefix,
  [Parameter(Mandatory=$true)][string]$Path
)

# Windows PowerShell 5.1 默认按 ANSI 读脚本，中文注释必须配 BOM（本文件已带）。
# 受限环境里 %TEMP% 可能不可写，Add-Type 编译会报 Access denied，指到仓库内再编译。
try {
  $fallback = Join-Path $PSScriptRoot ("..\..\.verify-tmp\pstemp")
  New-Item -ItemType Directory -Force $fallback -ErrorAction Stop | Out-Null
  $env:TEMP = $fallback; $env:TMP = $fallback
} catch { }
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WqDialog {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string title);
  public static IntPtr LowestEdit(IntPtr parent) {
    IntPtr best = IntPtr.Zero; int bestTop = int.MinValue;
    EnumChildWindows(parent, (h, l) => {
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      if (c.ToString() != "Edit" || !IsWindowVisible(h)) return true;
      RECT r; if (!GetWindowRect(h, out r)) return true;
      if (r.Top > bestTop) { bestTop = r.Top; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static IntPtr FindButton(IntPtr parent, string prefix) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(parent, (h, l) => {
      if (found != IntPtr.Zero) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      var t = new StringBuilder(256); GetWindowText(h, t, 256);
      if (c.ToString() == "Button" && t.ToString().StartsWith(prefix)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
$dlg = [IntPtr]::Zero
for ($i = 0; $i -lt 40; $i++) {
  $dlg = [WqDialog]::FindWindow('#32770', $Title)
  if ($dlg -ne [IntPtr]::Zero) { break }
  Start-Sleep -Milliseconds 250
}
if ($dlg -eq [IntPtr]::Zero) { "DIALOG_NOT_FOUND: $Title"; exit 2 }
$edit = [WqDialog]::LowestEdit($dlg)
if ($edit -eq [IntPtr]::Zero) { "EDIT_NOT_FOUND"; exit 3 }
[void][WqDialog]::SendMessage($edit, 0x000C, [IntPtr]::Zero, $Path)   # WM_SETTEXT
Start-Sleep -Milliseconds 300
$btn = [WqDialog]::FindButton($dlg, $ButtonPrefix)
if ($btn -eq [IntPtr]::Zero) { "BUTTON_NOT_FOUND: $ButtonPrefix"; exit 4 }
[void][WqDialog]::SendMessage($btn, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)  # BM_CLICK
"DIALOG_OK"
