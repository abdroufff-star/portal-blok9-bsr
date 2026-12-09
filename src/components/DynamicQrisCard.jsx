import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Download, Maximize2, Copy, Check, QrCode, ShieldCheck } from "lucide-react";
import { DEFAULT_STATIC_QRIS, modifyQRIS, parseQRISInfo } from "../utils/qris";

const formatRp = (n) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(Number(n) || 0);

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function generateBrandedQrisDataUrl({
  qrDataUrl,
  merchantName,
  merchantCity,
  nmid,
  nominal,
  subtitle,
  detail,
}) {
  const W = 720;
  const H = 1020;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return qrDataUrl;

  // Clean light background card for universal scan & print clarity
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, W, H);

  // Main white card
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, 28, 28, W - 56, H - 56, 28);
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Portal BLOK 9 BSR orange header band
  ctx.save();
  roundRect(ctx, 28, 28, W - 56, 138, 28);
  ctx.clip();
  const grad = ctx.createLinearGradient(28, 28, W - 28, 166);
  grad.addColorStop(0, "#f97316");
  grad.addColorStop(1, "#ea580c");
  ctx.fillStyle = grad;
  ctx.fillRect(28, 28, W - 56, 138);
  ctx.restore();

  // Header text
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 30px system-ui, -apple-system, sans-serif";
  ctx.fillText("PORTAL BLOK 9 BSR", W / 2, 86);
  ctx.fillStyle = "#ffedd5";
  ctx.font = "700 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("QRIS DINAMIS  •  NOMINAL TAGIHAN OTOMATIS", W / 2, 126);

  // Merchant info
  ctx.fillStyle = "#0f172a";
  ctx.font = "800 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(merchantName || "ARUNIKA CREATIVE", W / 2, 218);

  ctx.fillStyle = "#64748b";
  ctx.font = "600 18px system-ui, -apple-system, sans-serif";
  const metaLine = [
    nmid ? `NMID: ${nmid}` : "",
    merchantCity || "",
  ]
    .filter(Boolean)
    .join("  •  ");
  ctx.fillText(metaLine || "QRIS Standar Pembayaran Nasional", W / 2, 248);

  // White QR frame with subtle border
  const qrSize = 410;
  const qrX = (W - qrSize) / 2;
  const qrY = 276;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 22);
  ctx.fill();
  ctx.strokeStyle = "#fed7aa";
  ctx.lineWidth = 3;
  ctx.stroke();

  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise((resolve) => {
    img.onload = resolve;
    img.onerror = resolve;
    img.src = qrDataUrl;
  });
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  // Nominal highlight box
  const boxY = 736;
  ctx.fillStyle = "#fff7ed";
  roundRect(ctx, 64, boxY, W - 128, 136, 20);
  ctx.fill();
  ctx.strokeStyle = "#fdba74";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#c2410c";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("NOMINAL OTOMATIS SESUAI TAGIHAN", W / 2, boxY + 34);

  ctx.fillStyle = "#0f172a";
  ctx.font = "900 44px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatRp(nominal), W / 2, boxY + 86);

  if (subtitle) {
    ctx.fillStyle = "#475569";
    ctx.font = "600 17px system-ui, -apple-system, sans-serif";
    const subLines = wrapText(ctx, subtitle, W - 168).slice(0, 1);
    ctx.fillText(subLines[0] || "", W / 2, boxY + 118);
  }

  // Detail & footer instructions
  if (detail) {
    ctx.fillStyle = "#334155";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    const lines = wrapText(ctx, detail, W - 128).slice(0, 2);
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, W / 2, 906 + idx * 22);
    });
  }

  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 15px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    "Scan melalui BCA, Mandiri, BRI, GoPay, DANA, OVO, atau ShopeePay",
    W / 2,
    964
  );

  return canvas.toDataURL("image/png");
}

export default function DynamicQrisCard({
  staticQris = DEFAULT_STATIC_QRIS,
  nominal = 0,
  subtitle = "",
  detail = "",
  fallbackImageUrl = "/assets/aistudio/ID1024345947369_407465af.jpeg",
  onPreview,
  compact = false,
}) {
  const [qrResult, setQrResult] = useState({ payload: "", url: "" });
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const dynamicPayload = useMemo(() => {
    if (!nominal || Number(nominal) <= 0) return null;
    return modifyQRIS(staticQris || DEFAULT_STATIC_QRIS, nominal);
  }, [staticQris, nominal]);

  const merchantInfo = useMemo(
    () => parseQRISInfo(dynamicPayload || staticQris || DEFAULT_STATIC_QRIS),
    [dynamicPayload, staticQris]
  );

  useEffect(() => {
    let active = true;
    if (!dynamicPayload) {
      return () => {
        active = false;
      };
    }

    QRCode.toDataURL(dynamicPayload, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) setQrResult({ payload: dynamicPayload, url });
      })
      .catch(() => {
        if (active) setQrResult({ payload: dynamicPayload, url: "" });
      });

    return () => {
      active = false;
    };
  }, [dynamicPayload]);

  const qrDataUrl =
    dynamicPayload && qrResult.payload === dynamicPayload ? qrResult.url : "";

  const handleCopyPayload = () => {
    if (!dynamicPayload) return;
    navigator.clipboard?.writeText(dynamicPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadCard = async () => {
    if (!qrDataUrl) return;
    setDownloading(true);
    try {
      const cardUrl = await generateBrandedQrisDataUrl({
        qrDataUrl,
        merchantName: merchantInfo.merchantName,
        merchantCity: merchantInfo.merchantCity,
        nmid: merchantInfo.nmid,
        nominal,
        subtitle,
        detail,
      });
      const link = document.createElement("a");
      link.href = cardUrl;
      link.download = `QRIS_Blok9_BSR_${Math.round(Number(nominal) || 0)}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  const handlePreviewCard = async () => {
    if (!onPreview) return;
    if (!qrDataUrl) {
      onPreview(fallbackImageUrl);
      return;
    }
    const cardUrl = await generateBrandedQrisDataUrl({
      qrDataUrl,
      merchantName: merchantInfo.merchantName,
      merchantCity: merchantInfo.merchantCity,
      nmid: merchantInfo.nmid,
      nominal,
      subtitle,
      detail,
    });
    onPreview(cardUrl);
  };

  if (!dynamicPayload) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 p-6 text-center space-y-2">
        <div className="w-11 h-11 mx-auto rounded-xl bg-orange-100 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center">
          <QrCode className="w-5 h-5" />
        </div>
        <p className="text-sm font-bold text-gray-800 dark:text-slate-100">
          QRIS Dinamis Siap Dibuat
        </p>
        <p className="text-xs text-gray-500 dark:text-slate-400">
          Pilih bulan tagihan atau masukkan nominal agar kode QRIS otomatis terisi nominal bayar.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="dynamic-qris-card"
      className="rounded-2xl border border-orange-200 dark:border-orange-900/60 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
    >
      {/* Header strip matching Portal BLOK 9 BSR theme */}
      <div className="bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 sm:px-4 py-3 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <QrCode className="w-4 h-4 shrink-0" />
          <span className="text-[11px] sm:text-xs font-extrabold tracking-wide uppercase truncate">
            QRIS Dinamis Otomatis
          </span>
        </div>
        <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-md shrink-0">
          EMVCo IDR
        </span>
      </div>

      <div className={`${compact ? "p-4 space-y-3" : "p-5 space-y-4"} text-center`}>
        {/* Merchant Identity */}
        <div>
          <p className="text-sm font-extrabold text-gray-900 dark:text-slate-100 tracking-tight">
            {merchantInfo.merchantName}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-slate-400 font-medium">
            {merchantInfo.nmid ? `NMID: ${merchantInfo.nmid}` : "Standar Pembayaran Nasional"}
            {merchantInfo.merchantCity ? ` · ${merchantInfo.merchantCity}` : ""}
          </p>
        </div>

        {/* Pure White Quiet-Zone QR Box (Always High Contrast in Day & Night Mode) */}
        <div className="inline-flex flex-col items-center p-3 rounded-2xl bg-white border-2 border-orange-100 dark:border-slate-700 shadow-xs">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QRIS Dinamis ${formatRp(nominal)}`}
              onClick={handlePreviewCard}
              className={`${
                compact ? "w-48 h-48" : "w-56 h-56"
              } object-contain cursor-pointer select-none`}
            />
          ) : (
            <div
              className={`${
                compact ? "w-48 h-48" : "w-56 h-56"
              } flex items-center justify-center text-xs text-gray-400`}
            >
              Membuat QRIS...
            </div>
          )}
        </div>

        {/* Auto-filled Nominal Box */}
        <div className="rounded-xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-800/60 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
            Nominal Otomatis Terkunci
          </p>
          <p
            data-testid="dynamic-qris-nominal"
            className="text-2xl font-black text-gray-900 dark:text-slate-100 tabular-nums mt-0.5"
          >
            {formatRp(nominal)}
          </p>
          {subtitle && (
            <p className="text-xs font-semibold text-gray-600 dark:text-slate-300 mt-1">
              {subtitle}
            </p>
          )}
          {detail && (
            <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
              {detail}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadCard}
            disabled={!qrDataUrl || downloading}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-bold transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloading ? "Menyiapkan..." : "Simpan QRIS"}</span>
          </button>

          {onPreview ? (
            <button
              type="button"
              onClick={handlePreviewCard}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-100 text-xs font-bold transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Perbesar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCopyPayload}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-100 text-xs font-bold transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Kode</span>
                </>
              )}
            </button>
          )}
        </div>

        {onPreview && (
          <button
            type="button"
            onClick={handleCopyPayload}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold text-gray-500 dark:text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 transition"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>String QRIS Dinamis disalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin String QRIS Dinamis</span>
              </>
            )}
          </button>
        )}

        <div className="flex items-start gap-2 text-left bg-gray-50 dark:bg-slate-800/70 rounded-xl p-2.5 text-[11px] text-gray-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Scan langsung atau klik <b>Simpan QRIS</b> lalu unggah dari galeri di aplikasi m-Banking / e-Wallet. Nominal tagihan langsung terisi otomatis tanpa ketik manual.
          </span>
        </div>
      </div>
    </div>
  );
}
