<?php

declare(strict_types=1);

require_once __DIR__ . '/../vendor/autoload.php';

use Dompdf\Dompdf;
use Dompdf\Options;

function s(string $key, string $fallback = ''): string {
  return isset($_GET[$key]) ? trim((string) $_GET[$key]) : $fallback;
}

function f(string $key, float $fallback = 0): float {
  return isset($_GET[$key]) ? (float) $_GET[$key] : $fallback;
}

function normalizeStatusLabel(string $status): string {
  $v = strtolower(trim($status));
  if ($v === 'open' || $v === 'issued' || $v === 'abierta') return 'Abierta';
  if ($v === 'partial' || $v === 'parcial') return 'Parcial';
  if ($v === 'paid' || $v === 'pagada') return 'Pagada';
  if ($v === 'overdue' || $v === 'vencida') return 'Vencida';
  return $status !== '' ? $status : 'Abierta';
}

$account = s('account', 'CXC-0001');
$client = s('client', 'Cliente');
$invoice = s('invoice', 'FA-0000');
$statusLabel = normalizeStatusLabel(s('status', 'Abierta'));
$total = f('total', 0);
$paid = f('paid', 0);
$pending = f('pending', max(0, $total - $paid));
$dueDate = s('due', date('d/m/Y'));
$paymentsRaw = s('payments', '[]');

$payments = json_decode($paymentsRaw, true);
if (!is_array($payments)) $payments = [];

$badgeBg = $statusLabel === 'Pagada' ? '#E7F8EE' : ($statusLabel === 'Vencida' ? '#FDEAEA' : '#FFE8A3');
$badgeColor = $statusLabel === 'Pagada' ? '#027A48' : ($statusLabel === 'Vencida' ? '#B42318' : '#664D00');

$rows = '';
if (count($payments) === 0) {
  $rows .= '<tr><td colspan="5" style="text-align:center;color:#64748B">Sin pagos registrados</td></tr>';
} else {
  foreach ($payments as $i => $p) {
    $date = htmlspecialchars((string) ($p['date'] ?? '—'));
    $ref = htmlspecialchars((string) ($p['ref'] ?? '—'));
    $method = htmlspecialchars((string) ($p['method'] ?? '—'));
    $amount = number_format((float) ($p['amount'] ?? 0), 2);
    $rows .= '<tr>'
      . '<td class="center">' . ($i + 1) . '</td>'
      . '<td>' . $date . '</td>'
      . '<td>' . $ref . '</td>'
      . '<td>' . $method . '</td>'
      . '<td class="right">RD$ ' . $amount . '</td>'
      . '</tr>';
  }
}

$html = '
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<style>
body{font-family:DejaVu Sans,sans-serif;color:#101828;margin:0;padding:28px;background:#fff}
.header{display:table;width:100%;border-bottom:3px solid #005DAC;padding-bottom:18px;margin-bottom:24px}
.left,.right{display:table-cell;vertical-align:top}
.left{width:58%}.right{width:42%;font-size:12px;line-height:1.6}
.brand{font-size:38px;font-weight:900;color:#005DAC;margin:0}
.sub{margin:0;color:#475467;letter-spacing:1.8px;font-size:12px}
.kpis{display:table;width:100%;margin:16px 0 18px}
.kpi{display:table-cell;width:33%;border:1px solid #D0D5DD;border-radius:10px;padding:12px 14px}
.kpi h4{margin:0;color:#64748B;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
.kpi p{margin:8px 0 0;font-size:30px;font-weight:800}
.badge{background:' . $badgeBg . ';color:' . $badgeColor . ';padding:4px 10px;border-radius:6px;font-weight:700;font-size:11px}
.box{border:1px solid #D0D5DD;border-radius:10px;padding:12px;background:#F8FAFF}
.box h3{margin:0 0 10px;color:#005DAC}
table{width:100%;border-collapse:collapse;font-size:12px;margin-top:14px}
th,td{border:1px solid #D0D5DD;padding:9px}
thead{background:#005DAC;color:#fff}
.center{text-align:center}.right{text-align:right}
.meta{display:table;width:100%;margin-bottom:12px}
.mcol{display:table-cell;width:50%}
.line{margin:6px 0;font-size:13px}
.label{display:inline-block;width:108px;font-weight:700}
.footer{border-top:2px solid #005DAC;margin-top:22px;padding-top:10px;font-size:11px;color:#64748B}
</style>
</head>
<body>
<div class="header">
  <div class="left">
    <h1 class="brand">Ventas Pro</h1>
    <p class="sub">ESTADO DE CUENTA POR COBRAR</p>
  </div>
  <div class="right">
    Fecha emisión: ' . date('d/m/Y H:i') . '<br>
    Documento: ' . htmlspecialchars($account) . '<br>
    Factura: ' . htmlspecialchars($invoice) . '<br>
    Estado: <span class="badge">' . htmlspecialchars($statusLabel) . '</span>
  </div>
</div>

<div class="meta">
  <div class="mcol">
    <div class="line"><span class="label">Cliente:</span> ' . htmlspecialchars($client) . '</div>
    <div class="line"><span class="label">Vencimiento:</span> ' . htmlspecialchars($dueDate) . '</div>
  </div>
  <div class="mcol">
    <div class="line"><span class="label">Cuenta:</span> ' . htmlspecialchars($account) . '</div>
    <div class="line"><span class="label">Factura ref:</span> ' . htmlspecialchars($invoice) . '</div>
  </div>
</div>

<div class="kpis">
  <div class="kpi"><h4>Monto Total</h4><p>RD$ ' . number_format($total, 2) . '</p></div>
  <div class="kpi"><h4>Total Pagado</h4><p style="color:#027A48">RD$ ' . number_format($paid, 2) . '</p></div>
  <div class="kpi"><h4>Saldo Pendiente</h4><p style="color:#B42318">RD$ ' . number_format($pending, 2) . '</p></div>
</div>

<div class="box"><h3>Historial de pagos</h3></div>
<table>
  <thead><tr><th class="center">#</th><th>Fecha</th><th>Referencia</th><th>Método</th><th class="right">Monto</th></tr></thead>
  <tbody>' . $rows . '</tbody>
</table>

<div class="footer">Documento generado electrónicamente. Este estado de cuenta resume pagos aplicados a la factura indicada.</div>
</body>
</html>
';

$options = new Options();
$options->set('isRemoteEnabled', true);
$dompdf = new Dompdf($options);
$dompdf->loadHtml($html);
$dompdf->setPaper('A4', 'portrait');
$dompdf->render();
$dompdf->stream('estado_cuenta_cxc.pdf', ['Attachment' => false]);
