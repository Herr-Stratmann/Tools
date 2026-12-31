<?php
// Vergibt beim „Auslosen per QR-Code“ die Plätze. Kennt keine Namen: Gespeichert werden je Auslosung nur Zähler und
// Prüfsummen zufälliger Gerätekennungen. Nach 12 Stunden oder beim Beenden wird alles gelöscht. Braucht PHP ab 7.4, keine Datenbank.
declare(strict_types=1);

// Von welchen Seiten aus darf das Werkzeug zugreifen? Liegt es auf demselben Webspace, spielt die Liste keine Rolle.
const ERLAUBT = ['https://herr-stratmann.github.io'];
const DAUER = 12 * 3600, HOECHSTENS_AUSLOSUNGEN = 500, HOECHSTENS_GERAETE = 300;
$ordner = getenv('AUSLOSEN_ORDNER') ?: __DIR__ . '/daten';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Vary: Origin');
if (in_array($_SERVER['HTTP_ORIGIN'] ?? '', ERLAUBT, true)) header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);

function antwort(array $a, int $code = 200): void { http_response_code($code); echo json_encode($a); exit; }
function fehler(string $was, int $code): void { antwort(['fehler' => $was], $code); }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fehler('nur POST', 405);
$e = json_decode((string) file_get_contents('php://input', false, null, 0, 2000), true);
if (!is_array($e)) fehler('unlesbar', 400);
$text = fn(string $n): string => is_string($e[$n] ?? null) ? $e[$n] : '';

if ($text('was') === 'neu') {
    $anzahl = $e['anzahl'] ?? 0;
    if (!is_int($anzahl) || $anzahl < 1 || $anzahl > 40) fehler('anzahl', 400);
    if (!is_dir($ordner) && !@mkdir($ordner, 0700, true) && !is_dir($ordner)) fehler('ordner', 500);
    if (!is_file("$ordner/.htaccess")) @file_put_contents("$ordner/.htaccess", "Require all denied\n");
    $alle = glob("$ordner/*.json") ?: [];
    foreach ($alle as $i => $f) if ((int) @filemtime($f) < time() - DAUER) { @unlink($f); unset($alle[$i]); }
    if (count($alle) >= HOECHSTENS_AUSLOSUNGEN) fehler('voll', 503);
    $r = bin2hex(random_bytes(6)); $s = bin2hex(random_bytes(16));
    $d = ['s' => hash('sha256', $s), 'start' => time(), 'zahl' => array_fill(0, $anzahl, 0), 'geraete' => new stdClass()];
    if (@file_put_contents("$ordner/$r.json", json_encode($d), LOCK_EX) === false) fehler('ordner', 500);
    antwort(['r' => $r, 's' => $s]);
}

$r = $text('r');
if (!preg_match('/^[0-9a-f]{12}$/', $r)) fehler('kennung', 400);
$datei = @fopen("$ordner/$r.json", 'r+');
if (!$datei) fehler('beendet', 404);
flock($datei, LOCK_EX); // Alle scannen gleichzeitig, vergeben wird nacheinander.
$d = json_decode((string) stream_get_contents($datei), true);
if (!is_array($d) || $d['start'] < time() - DAUER) fehler('beendet', 404);
$lehrkraft = hash_equals($d['s'], hash('sha256', $text('s')));

switch ($text('was')) {
    case 'platz': // Dasselbe Gerät behält seine Gruppe. Sonst zufällig unter den gerade kleinsten Gruppen.
        $g = $text('g');
        if (!preg_match('/^[\w-]{16,40}$/', $g)) fehler('geraet', 400);
        $g = substr(hash('sha256', $r . $g), 0, 20);
        if (!isset($d['geraete'][$g])) {
            if (count($d['geraete']) >= HOECHSTENS_GERAETE) fehler('voll', 503);
            $kleinste = array_keys($d['zahl'], min($d['zahl']), true);
            $i = $kleinste[random_int(0, count($kleinste) - 1)];
            $d['zahl'][$i]++; $d['geraete'][$g] = $i;
            $neu = json_encode($d); rewind($datei);
            if (fwrite($datei, $neu) !== strlen($neu) || !ftruncate($datei, strlen($neu)) || !fflush($datei)) fehler('ordner', 500);
        }
        antwort(['gruppe' => $d['geraete'][$g]]);
    case 'stand':
        if (!$lehrkraft) fehler('nicht erlaubt', 403);
        antwort(['zahl' => $d['zahl']]);
    case 'ende':
        if (!$lehrkraft) fehler('nicht erlaubt', 403);
        unlink("$ordner/$r.json");
        antwort(['ok' => true]);
}
fehler('unbekannt', 400);
