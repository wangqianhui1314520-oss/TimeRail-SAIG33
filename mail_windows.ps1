# 本地启动器。仅操作当前用户的 DPAPI 文件、本进程环境，不尝试连接任何 SMTP 服务器。
[CmdletBinding()]
param([switch]$Launch,[switch]$DispatchDue)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$names = @('CAPSULE_MAIL_KEY','CAPSULE_SMTP_HOST','CAPSULE_SMTP_PORT',
           'CAPSULE_SMTP_SECURITY','CAPSULE_SMTP_USER','CAPSULE_SMTP_PASSWORD','CAPSULE_SMTP_FROM')
$injected = $false
$script:hint = '未完成邮件设置，请检查本机 Python 及当前用户目录权限。'

function Fail([string]$Text) {
    $script:hint = $Text
    throw 'Configuration not changed.'
}
function Need-Crypto {
    & python.exe -B -X utf8 -c "import importlib.util,sys; sys.exit(1) if importlib.util.find_spec('cryptography') is None else None; from cryptography.fernet import Fernet"
    if ($LASTEXITCODE -ne 0) {
        Fail '缺少邮件加密依赖。请安装后重试：python -m pip install cryptography'
    }
}
function Protect-Config($Settings) {
    $plain = [Text.Encoding]::UTF8.GetBytes(($Settings | ConvertTo-Json -Compress))
    try {
        return ,([Security.Cryptography.ProtectedData]::Protect(
            $plain, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser))
    } finally { [Array]::Clear($plain,0,$plain.Length) }
}
function Read-Config([string]$Path) {
    $plain = [Security.Cryptography.ProtectedData]::Unprotect(
        [IO.File]::ReadAllBytes($Path), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    try {
        $cfg = [Text.Encoding]::UTF8.GetString($plain) | ConvertFrom-Json
        foreach ($name in $names) {
            if ([string]::IsNullOrWhiteSpace([string]$cfg.$name)) { throw 'Invalid local profile' }
        }
        if ($cfg.CAPSULE_MAIL_KEY -cnotmatch '^[a-zA-Z0-9_-]{43}=$') { throw 'Invalid local key' }
        return $cfg
    } finally { [Array]::Clear($plain,0,$plain.Length) }
}
function New-MailKey {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $raw = New-Object byte[] 32
    try {
        $rng.GetBytes($raw)
        return [Convert]::ToBase64String($raw).Replace('+','-').Replace('/','_')
    } finally {
        [Array]::Clear($raw,0,$raw.Length)
        $rng.Dispose()
    }
}
function Prompt-Value([string]$PromptText, [string]$Default) {
    $val = Read-Host $PromptText
    if ([string]::IsNullOrWhiteSpace($val)) { return $Default }
    return $val.Trim()
}
function Prompt-Secret {
    $entry = Read-Host '发件邮箱 SMTP 专用授权码（输入隐藏，每次重配请重新输入）' -AsSecureString
    if (-not $entry -or $entry.Length -eq 0) { Fail '授权码不能为空。' }
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($entry)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
        $entry.Dispose()
    }
}
function Save-Profile([string]$Path,$Config,[bool]$Replace) {
    $folder = [IO.Path]::GetDirectoryName($Path)
    [void][IO.Directory]::CreateDirectory($folder)
    $tmp = Join-Path $folder ([Guid]::NewGuid().ToString('N')+'.tmp')
    try {
        [IO.File]::WriteAllBytes($tmp,(Protect-Config $Config))
        $test = Read-Config $tmp
        foreach ($name in $names) {
            if ($test.$name -cne $Config.$name) { throw 'Profile verification failed' }
        }
        if ($Replace) {
            [IO.File]::Replace($tmp,$Path,[System.Management.Automation.Language.NullString]::Value)
        } else {
            [IO.File]::Move($tmp,$Path)
        }
    } finally {
        if ([IO.File]::Exists($tmp)) { Remove-Item -LiteralPath $tmp -Force }
    }
}
function Configure($Old,[string]$Path) {
    Write-Host '十年见 | 设置未来邮件'
    Write-Host '请准备发件邮箱的 SMTP 授权码。收件人只需验证码，不需要提供密码。'
    Write-Host '此向导只保存配置，不会发信，也不会注册系统定时任务。'
    if ($Old) { Write-Host '检测到已有配置。将保留原托管密钥并重新填写发件通道。' }
    $smtpHost = Prompt-Value 'SMTP 服务器地址，例如 smtp.example.com（按实际服务商填写）' ''
    if ($smtpHost -notmatch '^[a-zA-Z0-9][a-zA-Z0-9.-]{0,251}[a-zA-Z0-9]$') { Fail '请填写服务器主机名，不含协议与端口。' }
    $mode = Prompt-Value '连接方式 1=SSL，2=STARTTLS（回车默认 1）' '1'
    if ($mode -notin '1','2') { Fail '连接方式请选择 1 或 2。' }
    $sec = if ($mode -eq '2') { 'starttls' } else { 'ssl' }
    $port = if ($mode -eq '2') { '587' } else { '465' }
    $port = Prompt-Value "SMTP 端口（回车默认 $port）" $port
    if ($port -notmatch '^\d{1,5}$' -or [int]$port -lt 1 -or [int]$port -gt 65535) { Fail '端口必须在 1 至 65535 之间。' }
    $sender = Prompt-Value '已授权的发件邮箱地址' ''
    if ($sender -notmatch '^[a-zA-Z0-9_+%-]+(\.[a-zA-Z0-9_+%-]+)*@([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$' -or
        $sender.Length -gt 254 -or $sender.Split('@')[0].Length -gt 64) { Fail '发件邮箱地址格式不正确。' }
    $username = Prompt-Value 'SMTP 登录名（通常按回车使用发件邮箱）' $sender
    $password = Prompt-Secret
    $key = if ($Old) { $Old.CAPSULE_MAIL_KEY } else { New-MailKey }
    $cfg = @{
        CAPSULE_MAIL_KEY = $key; CAPSULE_SMTP_HOST = $smtpHost; CAPSULE_SMTP_PORT = $port
        CAPSULE_SMTP_SECURITY = $sec; CAPSULE_SMTP_FROM = $sender
        CAPSULE_SMTP_USER = $username; CAPSULE_SMTP_PASSWORD = $password
    }
    $script:hint = '配置写入或回读验证失败，请检查当前 Windows 用户及配置目录权限。'
    Save-Profile $Path $cfg ([bool]$Old)
    Write-Host '已加密保存到当前用户的 %LOCALAPPDATA%\Mark33Rail\mail.dpapi。不代表 SMTP 鉴权已通过。'
    Write-Host '请关闭旧服务，再双击 start.cmd，用本人邮箱获取验证码验收。'
    Write-Host '重要：请委托运维安全备份托管密钥和完整私有数据；仅复制 DPAPI 文件到其他账户不能恢复。'
    Write-Host '服务需长期在线，关闭程序或电脑不会按期发送；重启后才会补发。'
}

try {
    if (-not (Get-Command python.exe -ErrorAction SilentlyContinue)) {
        Fail '请先安装 Python 3.10+ 并勾选添加到 PATH。'
    }
    if (-not $env:LOCALAPPDATA -or -not [IO.Path]::IsPathRooted($env:LOCALAPPDATA)) {
        Fail '当前 Windows 用户目录不可用。'
    }
    $file = Join-Path $env:LOCALAPPDATA 'Mark33Rail\mail.dpapi'
    $external = @($names | Where-Object { [Environment]::GetEnvironmentVariable($_,'Process') }).Count -gt 0
    if (-not $Launch -and -not $DispatchDue -and $external) {
        Fail '检测到手工配置的邮件环境变量。请使用原配置，或由运维迁移密钥后再使用向导，不要混用。'
    }
    $old = $null
    if (-not $external -and (Test-Path -LiteralPath $file -PathType Leaf)) {
        Need-Crypto
        Add-Type -AssemblyName System.Security
        $script:hint = '原配置无法解密，请用原 Windows 账户恢复配置与密钥，不要覆盖原文件。'
        $old = Read-Config $file
    }
    if ($Launch -or $DispatchDue) {
        if ($old) {
            $injected = $true
            foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name,$old.$name,'Process') }
        } elseif ($external) {
            Write-Host '使用进程中的邮件环境变量，不与本机向导配置混用。'
        } elseif (Test-Path -LiteralPath 'private\delivery.sqlite3') {
            Write-Warning '检测到邮件数据库但缺少托管密钥。邮件已暂停，请先恢复原配置。'
        }
        $script:hint = '启动失败，请检查本机端口与运行环境。'
        if ($DispatchDue) {
            & python.exe -B -X utf8 dispatch_due.py --send-due
        } else {
            & python.exe -B -X utf8 server.py --open
        }
        exit $LASTEXITCODE
    }
    if (-not $old) {
        Need-Crypto
        if (Test-Path -LiteralPath 'private\delivery.sqlite3') {
            Fail '发现既有邮件数据库，却没有原托管密钥。请恢复原密钥，未生成新密钥。'
        }
        Add-Type -AssemblyName System.Security
    }
    Configure $old $file
} catch {
    Write-Host $script:hint -ForegroundColor Red
    exit 1
} finally {
    if ($injected) {
        foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name,$null,'Process') }
    }
}
