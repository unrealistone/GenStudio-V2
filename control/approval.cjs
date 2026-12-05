const { spawnSync } = require("node:child_process");
const path = require("node:path");

// Local fallback when a platform cannot turn a hook decision into a native
// approval prompt. No network, model calls, stored approvals or shell eval.
const windowsDialog = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$details = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$form = New-Object System.Windows.Forms.Form
$form.Text = 'GenStudio - Islem onayi'
$form.StartPosition = 'CenterScreen'
$form.TopMost = $true
$form.Size = New-Object System.Drawing.Size(760,520)
$form.MinimumSize = New-Object System.Drawing.Size(560,360)
$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true
$box.ReadOnly = $true
$box.ScrollBars = 'Both'
$box.WordWrap = $false
$box.Dock = 'Fill'
$box.Text = $details
$panel = New-Object System.Windows.Forms.FlowLayoutPanel
$panel.Dock = 'Bottom'
$panel.Height = 48
$panel.FlowDirection = 'RightToLeft'
$no = New-Object System.Windows.Forms.Button
$no.Text = 'Reddet'
$no.Width = 120
$no.DialogResult = 'No'
$yes = New-Object System.Windows.Forms.Button
$yes.Text = 'Bir kez onayla'
$yes.Width = 140
$yes.DialogResult = 'Yes'
$panel.Controls.Add($no)
$panel.Controls.Add($yes)
$form.Controls.Add($box)
$form.Controls.Add($panel)
$form.CancelButton = $no
$form.Add_Shown({ $no.Focus() })
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 90000
$timer.Add_Tick({ $form.DialogResult = 'No'; $form.Close() })
$timer.Start()
try {
  if ($form.ShowDialog() -eq [System.Windows.Forms.DialogResult]::Yes) { [Console]::Write('APPROVED') }
} finally {
  $timer.Stop()
  $timer.Dispose()
  $form.Dispose()
}
`;

function requestLocalApproval(event, reason, platform) {
  if (process.platform !== "win32") return false;
  const details = [
    "Yalnizca bu islem icin onay isteniyor. Onay verilmezse islem calismaz.",
    "Platform: " + platform,
    "Neden: " + reason,
    "Olay: " + event.hook_event_name,
    "Arac: " + (event.tool_name ?? "(yapilandirma / skill komutu)"),
    "Calisma dizini: " + (event.cwd ?? ""),
    "Islem ayrintilari:",
    JSON.stringify(event.tool_input ?? (event.hook_event_name === "ConfigChange" ? {source:event.source,file_path:event.file_path} : {command:event.command}), null, 2)
  ].join("\r\n");
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const result = spawnSync(exe, ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(windowsDialog, "utf16le").toString("base64")], {
    input: Buffer.from(details, "utf8").toString("base64"),
    encoding: "utf8", timeout: 100000, windowsHide: true
  });
  return !result.error && result.status === 0 && result.stdout.trim() === "APPROVED";
}

module.exports = { requestLocalApproval };
