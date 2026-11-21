<?php
// Tự động kiểm tra và khởi chạy máy chủ Node.js (server.js) khi mở qua Apache (XAMPP)
$port = 3000;
$envFile = __DIR__ . '/.env';
if (is_file($envFile)) {
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        if (preg_match('/^\s*PORT\s*=\s*(\d+)/', $line, $m)) {
            $port = (int) $m[1];
            break;
        }
    }
}

$fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.3);
if (!$fp) {
    $projectDir = __DIR__;
    $cmd = 'cd /d ' . escapeshellarg($projectDir) . ' && start "" /B node server.js > NUL 2>&1';
    @pclose(@popen($cmd, 'r'));

    for ($i = 0; $i < 25; $i++) {
        usleep(200000);
        $fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.2);
        if ($fp) {
            break;
        }
    }
}

if ($fp) {
    fclose($fp);
}

header('Location: http://localhost:' . $port . '/', true, 302);
exit;
