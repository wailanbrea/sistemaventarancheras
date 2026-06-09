<?php

declare(strict_types=1);

require_once __DIR__ . '/../vendor/autoload.php';

use Dompdf\Dompdf;
use Dompdf\Options;

$invoiceNumber = $_GET['invoice'] ?? 'FAC-000123';
$clientName = $_GET['client'] ?? 'Corporación Tecnológica S.A.';
$status = trim((string) ($_GET['status'] ?? 'Pendiente'));
$total = (float) ($_GET['total'] ?? 7316.00);
$subtotal = (float) ($_GET['subtotal'] ?? 6200.00);
$tax = (float) ($_GET['tax'] ?? 1116.00);

$options = new Options();
$options->set('isRemoteEnabled', true);
$dompdf = new Dompdf($options);

$statusNorm = strtolower($status);
$isPaid = $statusNorm === 'paid' || $statusNorm === 'pagada';
$isPartial = $statusNorm === 'partial' || $statusNorm === 'parcial';
$isOverdue = $statusNorm === 'overdue' || $statusNorm === 'vencida';
$stateColor = $isPaid ? '#027A48' : ($isOverdue ? '#B42318' : ($isPartial ? '#1D4ED8' : '#664D00'));
$stateBg = $isPaid ? '#E7F8EE' : ($isOverdue ? '#FDEAEA' : ($isPartial ? '#E5EDFF' : '#FFE8A3'));

$html = '
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<style>
body{font-family:DejaVu Sans,sans-serif;color:#101828;margin:0;padding:30px;background:#fff}
.header{display:table;width:100%;border-bottom:3px solid #005DAC;padding-bottom:25px;margin-bottom:30px}
.logo-box{display:table-cell;width:55%;vertical-align:top}
.logo-icon{display:inline-block;width:60px;height:60px;background:#005DAC;border-radius:12px;color:#fff;text-align:center;line-height:60px;font-size:32px;margin-right:15px}
.brand{display:inline-block;vertical-align:top}
.brand h1{color:#005DAC;font-size:42px;margin:0;font-weight:800}.brand p{margin:0;color:#475467;letter-spacing:2px;font-size:13px}
.company-info{display:table-cell;width:45%;font-size:12px;line-height:1.5}
.section-row{display:table;width:100%;margin-bottom:30px}
.invoice-info{display:table-cell;width:48%;vertical-align:top}
.client-box{display:table-cell;width:48%;background:#F4F8FF;border:1px solid #C8D8F0;border-radius:8px;padding:15px;vertical-align:top}
h2{color:#005DAC;font-size:28px;margin:0 0 18px 0}
.info-line{margin-bottom:10px;font-size:13px}.info-label{display:inline-block;width:95px;font-weight:bold}
.badge{background:' . $stateBg . ';color:' . $stateColor . ';padding:4px 10px;border-radius:5px;font-weight:bold;font-size:11px}
.client-box h3{color:#005DAC;margin:0 0 12px 0;font-size:15px}.client-box p{margin:5px 0;font-size:13px}
table{width:100%;border-collapse:collapse;margin-bottom:25px;font-size:13px}thead{background:#005DAC;color:#fff}
th,td{border:1px solid #D0D5DD;padding:12px}th{text-align:left}.center{text-align:center}.right{text-align:right}
.bottom-row{display:table;width:100%;margin-top:25px}.observaciones{display:table-cell;width:45%;background:#F4F8FF;border:1px solid #C8D8F0;border-radius:8px;padding:15px;font-size:12px;vertical-align:top}
.totals{display:table-cell;width:40%;float:right;border:1px solid #C8D8F0;border-radius:8px;overflow:hidden;font-size:14px}
.total-line{padding:12px 18px;display:table;width:100%}.total-line span{display:table-cell}.total-line strong{display:table-cell;text-align:right}
.grand-total{background:#005DAC;color:#fff;font-size:18px;font-weight:bold}
.footer{border-top:2px solid #005DAC;margin-top:35px;padding-top:25px;display:table;width:100%;font-size:11px}
.footer-left{display:table-cell;width:50%}.firma{display:table-cell;width:50%;text-align:center;vertical-align:bottom}.firma-line{border-top:1px solid #777;width:220px;margin-left:auto;padding-top:8px}
</style>
</head>
<body>
<div class="header">
  <div class="logo-box">
    <span class="logo-icon">🛒</span>
    <div class="brand"><h1>Ventas Pro</h1><p>SOLUCIONES POS DE CONFIANZA</p></div>
  </div>
  <div class="company-info">📍 Av. Independencia 1234, Suite 401<br>Santo Domingo, República Dominicana<br>☎ 809-123-4567<br>✉ info@ventaspro.com<br><strong>RNC: 1-30-12345-6</strong></div>
</div>
<div class="section-row">
  <div class="invoice-info">
    <h2>FACTURA</h2>
    <div class="info-line"><span class="info-label">Factura #:</span> ' . htmlspecialchars($invoiceNumber) . '</div>
    <div class="info-line"><span class="info-label">Fecha:</span> ' . date('d/m/Y H:i') . '</div>
    <div class="info-line"><span class="info-label">Vendedor:</span> Web Admin</div>
    <div class="info-line"><span class="info-label">Estado:</span> <span class="badge">' . htmlspecialchars($status) . '</span></div>
  </div>
  <div class="client-box">
    <h3>CLIENTE</h3>
    <p><strong>' . htmlspecialchars($clientName) . '</strong></p>
    <p><strong>RNC:</strong> 123456789</p>
    <p><strong>Dirección:</strong> Santo Domingo</p>
  </div>
</div>
<table>
  <thead><tr><th class="center">#</th><th>DESCRIPCIÓN</th><th class="center">CANTIDAD</th><th class="right">PRECIO UNIT.</th><th class="right">SUBTOTAL</th></tr></thead>
  <tbody>
    <tr><td class="center">1</td><td>Detalle de producto</td><td class="center">1</td><td class="right">' . number_format($subtotal, 2) . '</td><td class="right">' . number_format($subtotal, 2) . '</td></tr>
  </tbody>
</table>
<div class="bottom-row">
  <div class="observaciones"><strong>OBSERVACIONES</strong><br><br>Gracias por su preferencia.</div>
  <div class="totals">
    <div class="total-line"><span>Subtotal:</span><strong>RD$ ' . number_format($subtotal, 2) . '</strong></div>
    <div class="total-line"><span>ITBIS (18%):</span><strong>RD$ ' . number_format($tax, 2) . '</strong></div>
    <div class="total-line grand-total"><span>TOTAL:</span><strong>RD$ ' . number_format($total, 2) . '</strong></div>
  </div>
</div>
<div class="footer"><div class="footer-left">Documento generado electrónicamente</div><div class="firma"><div class="firma-line">Firma Autorizada</div></div></div>
</body>
</html>
';

$dompdf->loadHtml($html);
$dompdf->setPaper('A4', 'landscape');
$dompdf->render();
$dompdf->stream('factura_ventas_pro.pdf', ['Attachment' => false]);
