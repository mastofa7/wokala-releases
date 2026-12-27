# بيقرا سر الجسر من Windows Credential Manager، ولو مش موجود بيولّده ويحفظه.
param([string]$Target = 'WokalaMostafa/bridge', [switch]$Reset, [switch]$FromStdin, [switch]$ReadOnly)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Cred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public long LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CredRead(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CredWrite(ref CREDENTIAL cred, int flags);
  [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr cred);
  public static string Read(string target) {
    IntPtr p; if (!CredRead(target, 1, 0, out p)) return null;
    var c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
    var s = Marshal.PtrToStringUni(c.CredentialBlob, c.CredentialBlobSize / 2); CredFree(p); return s;
  }
  public static void Write(string target, string secret) {
    var c = new CREDENTIAL { Type = 1, TargetName = target, UserName = "wokala", Persist = 2 };
    c.CredentialBlob = Marshal.StringToCoTaskMemUni(secret); c.CredentialBlobSize = secret.Length * 2;
    if (!CredWrite(ref c, 0)) throw new Exception("CredWrite failed");
    Marshal.ZeroFreeCoTaskMemUnicode(c.CredentialBlob);
  }
}
'@
if ($FromStdin) { [Cred]::Write($Target, [Console]::In.ReadLine().Trim()); exit 0 }
$secret = [Cred]::Read($Target)
if ($ReadOnly) { [Console]::Out.Write($secret); exit 0 }
if ($Reset -or -not $secret) {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLower()
  [Cred]::Write($Target, $secret)
}
[Console]::Out.Write($secret)
