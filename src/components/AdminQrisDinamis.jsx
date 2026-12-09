import { useMemo, useState } from "react";
import jsQR from "jsqr";
import {
  QrCode,
  Upload,
  RotateCcw,
  Trash2,
  Printer,
  CheckCircle2,
  Clock,
  XCircle,
  UserCheck,
  Sparkles,
} from "lucide-react";
import DynamicQrisCard from "./DynamicQrisCard";
import {
  DEFAULT_STATIC_QRIS,
  QRIS_HISTORY_KEY,
  computeRemainingBill,
  parseQRISInfo,
} from "../utils/qris";

const formatRp = (n) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(Number(n) || 0);

const BULAN_SINGKAT = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Ags", "Sep", "Okt", "Nov", "Des",
];

const fmtYm = (ym) => {
  const [y, m] = String(ym || "").split("-");
  return `${BULAN_SINGKAT[parseInt(m, 10) - 1] || m} ${y}`;
};

function loadHistory() {
  try {
    const raw = localStorage.getItem(QRIS_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    localStorage.setItem(QRIS_HISTORY_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

async function decodeQrFromImageFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });

  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error("Gambar QRIS tidak dapat dimuat."));
    img.src = dataUrl;
  });

  // Scale down very large uploads while keeping crisp modules
  const maxSide = 1400;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (Math.max(w, h) > maxSide) {
    const scale = maxSide / Math.max(w, h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas browser tidak tersedia.");
  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const decoded = jsQR(imageData.data, w, h);
  if (!decoded?.data) {
    throw new Error("Kode QR tidak terdeteksi di gambar. Gunakan gambar QRIS yang lebih jelas.");
  }
  return decoded.data;
}

export default function AdminQrisDinamis({
  staticQris,
  onSaveStaticQris,
  onResetStaticQris,
  wargaOnly = [],
  pembayaranList = [],
  wajibMonths = [],
  iuranPerBulan = 25000,
  setPreviewImg,
  showToast,
}) {
  const [subTab, setSubTab] = useState("generator"); // "generator" | "rekap" | "pengaturan"
  const [selectedWargaId, setSelectedWargaId] = useState("");
  const [nominalInput, setNominalInput] = useState(String(iuranPerBulan));
  const [keterangan, setKeterangan] = useState("Iuran Kas BLOK 9 BSR");
  const [scanning, setScanning] = useState(false);
  const [scannedPreview, setScannedPreview] = useState("");
  const [history, setHistory] = useState(() => loadHistory());

  const activeInfo = useMemo(
    () => parseQRISInfo(staticQris || DEFAULT_STATIC_QRIS),
    [staticQris]
  );

  // Compute remaining bills for all active residents
  const wargaBills = useMemo(() => {
    return wargaOnly
      .filter((w) => w.status !== "Tidak Aktif")
      .map((w) => {
        const bill = computeRemainingBill(
          wajibMonths,
          pembayaranList,
          w.uid || w.id,
          iuranPerBulan
        );
        return {
          ...w,
          ...bill,
        };
      });
  }, [wargaOnly, pembayaranList, wajibMonths, iuranPerBulan]);

  const selectedWarga = useMemo(
    () => wargaBills.find((w) => w.id === selectedWargaId) || null,
    [wargaBills, selectedWargaId]
  );

  const handleSelectWarga = (wargaId) => {
    setSelectedWargaId(wargaId);
    const found = wargaBills.find((w) => w.id === wargaId);
    if (!found) return;
    if (found.nominalSisaTagihan > 0) {
      setNominalInput(String(found.nominalSisaTagihan));
      const blnLabel = found.bulanTunggakan.map(fmtYm).join(", ");
      setKeterangan(
        `${found.nama} (${found.blok}) · ${found.jumlahBulan} Bln (${blnLabel})`
      );
    } else {
      setNominalInput(String(iuranPerBulan));
      setKeterangan(`${found.nama} (${found.blok}) · Iuran Tambahan`);
    }
  };

  const nominalNumber = Math.max(0, parseInt(nominalInput, 10) || 0);

  const handleSaveToRekap = () => {
    if (nominalNumber <= 0) {
      showToast?.("Masukkan nominal tagihan yang valid terlebih dahulu.", "error");
      return;
    }
    const next = [
      {
        id: String(Date.now()),
        date: new Date().toISOString(),
        nominal: nominalNumber,
        deskripsi: keterangan.trim() || "Tagihan QRIS BLOK 9 BSR",
        warga: selectedWarga ? `${selectedWarga.nama} (${selectedWarga.blok})` : "-",
        status: "pending",
      },
      ...history,
    ];
    setHistory(next);
    saveHistory(next);
    showToast?.("Tagihan QRIS Dinamis dicatat ke Rekap.");
  };

  const updateHistoryStatus = (id, status) => {
    const next = history.map((item) =>
      item.id === id ? { ...item, status } : item
    );
    setHistory(next);
    saveHistory(next);
  };

  const deleteHistoryItem = (id) => {
    const next = history.filter((item) => item.id !== id);
    setHistory(next);
    saveHistory(next);
  };

  const handleUploadQrisFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanning(true);
    try {
      const raw = await decodeQrFromImageFile(file);
      const info = parseQRISInfo(raw);
      if (!info.isValid) {
        showToast?.(
          "QR terbaca tetapi bukan QRIS IDR EMVCo yang valid.",
          "error"
        );
        return;
      }
      setScannedPreview(info.raw);
      showToast?.(`QRIS berhasil dipindai: ${info.merchantName}`);
    } catch (err) {
      showToast?.(err.message || "Gagal memindai gambar QRIS.", "error");
    } finally {
      setScanning(false);
    }
  };

  const handleSaveScanned = () => {
    if (!scannedPreview) return;
    onSaveStaticQris?.(scannedPreview);
    setScannedPreview("");
    setSubTab("generator");
  };

  const handlePrintRekap = () => {
    const totalPaid = history
      .filter((h) => h.status === "paid")
      .reduce((acc, h) => acc + Number(h.nominal || 0), 0);

    const rowsHtml = history
      .map(
        (h, idx) => `
      <tr>
        <td style="text-align:center">${idx + 1}</td>
        <td>${new Date(h.date).toLocaleString("id-ID")}</td>
        <td>${h.warga || "-"}</td>
        <td>${h.deskripsi || "-"}</td>
        <td style="text-align:right;font-weight:bold">${formatRp(h.nominal)}</td>
        <td style="text-align:center;text-transform:uppercase">${h.status}</td>
      </tr>`
      )
      .join("");

    const win = window.open("", "_blank");
    if (!win) {
      showToast?.("Izinkan pop-up browser untuk mencetak Rekap QRIS.", "error");
      return;
    }
    win.document.write(`
      <html>
        <head>
          <title>Rekap QRIS Dinamis BLOK 9 BSR</title>
          <style>
            body { font-family: Arial, sans-serif; color: #0f172a; padding: 20px; font-size: 12px; }
            h2 { margin: 0 0 4px 0; }
            .meta { color: #64748b; margin-bottom: 14px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
            th { background: #fff7ed; color: #9a3412; font-size: 11px; text-transform: uppercase; }
          </style>
        </head>
        <body>
          <h2>REKAP TRANSAKSI QRIS DINAMIS — PORTAL BLOK 9 BSR</h2>
          <div class="meta">Merchant: ${activeInfo.merchantName} (${activeInfo.nmid || "-"}) • Total Lunas: <b>${formatRp(totalPaid)}</b></div>
          <table>
            <thead>
              <tr>
                <th style="text-align:center">No</th>
                <th>Waktu</th>
                <th>Warga</th>
                <th>Keterangan</th>
                <th style="text-align:right">Nominal</th>
                <th style="text-align:center">Status</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center">Belum ada transaksi.</td></tr>'}</tbody>
          </table>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const scannedInfo = useMemo(
    () => (scannedPreview ? parseQRISInfo(scannedPreview) : null),
    [scannedPreview]
  );

  const rekapSummary = useMemo(() => {
    const paid = history.filter((h) => h.status === "paid");
    const pending = history.filter((h) => h.status === "pending");
    return {
      totalCount: history.length,
      paidSum: paid.reduce((a, b) => a + Number(b.nominal || 0), 0),
      pendingSum: pending.reduce((a, b) => a + Number(b.nominal || 0), 0),
    };
  }, [history]);

  return (
    <div className="space-y-5">
      {/* Header + Sub-Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-slate-100">
            QRIS Dinamis Otomatis
          </h3>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Buat QRIS dengan nominal sisa tagihan otomatis untuk warga tanpa perlu ketik manual di m-Banking.
          </p>
        </div>

        <div className="inline-flex bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl p-1 gap-1 self-start">
          {[
            { id: "generator", label: "Buat QRIS" },
            { id: "rekap", label: `Rekap (${history.length})` },
            { id: "pengaturan", label: "Scan QRIS Statis" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                subTab === t.id
                  ? "bg-orange-500 text-white shadow-xs"
                  : "text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: GENERATOR QRIS DINAMIS */}
      {subTab === "generator" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            {/* Merchant Status Bar */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-orange-50/70 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-900/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-orange-500 text-white flex items-center justify-center shrink-0">
                  <QrCode className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-gray-900 dark:text-slate-100 truncate">
                    {activeInfo.merchantName}
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 truncate">
                    NMID: {activeInfo.nmid || "-"} · {activeInfo.merchantCity || "Indonesia"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubTab("pengaturan")}
                className="text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline shrink-0"
              >
                Ganti QRIS
              </button>
            </div>

            {/* Resident Auto-Fill Selector */}
            <div>
              <label
                htmlFor="qris-select-warga"
                className="flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-orange-500" />
                <span>Pilih Warga (Otomatis Isi Nominal Sisa Tagihan)</span>
              </label>
              <select
                id="qris-select-warga"
                value={selectedWargaId}
                onChange={(e) => handleSelectWarga(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 text-sm focus:ring-2 focus:ring-orange-500 outline-none"
              >
                <option value="">-- Input Nominal Manual / Umum --</option>
                {wargaBills.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.blok} - {w.nama}{" "}
                    {w.jumlahBulan > 0
                      ? `(Sisa ${w.jumlahBulan} Bln · ${formatRp(w.nominalSisaTagihan)})`
                      : "(Sudah Lunas)"}
                  </option>
                ))}
              </select>
            </div>

            {/* Nominal Input + Quick Multipliers */}
            <div className="space-y-2.5">
              <label
                htmlFor="qris-nominal-input"
                className="block text-xs font-bold text-gray-700 dark:text-slate-300"
              >
                Nominal Pembayaran (Rp)
              </label>
              <input
                id="qris-nominal-input"
                type="number"
                min="1"
                step="1000"
                value={nominalInput}
                onChange={(e) => setNominalInput(e.target.value)}
                placeholder="Contoh: 75000"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 text-lg font-extrabold tabular-nums focus:ring-2 focus:ring-orange-500 outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 6, 12].map((bln) => {
                  const val = bln * iuranPerBulan;
                  const active = nominalNumber === val;
                  return (
                    <button
                      key={bln}
                      type="button"
                      onClick={() => setNominalInput(String(val))}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                        active
                          ? "bg-orange-500 text-white border-orange-500"
                          : "bg-gray-50 dark:bg-slate-800 text-gray-700 dark:text-slate-300 border-gray-200 dark:border-slate-700 hover:border-orange-400"
                      }`}
                    >
                      {bln} Bln ({val / 1000}rb)
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Keterangan */}
            <div>
              <label
                htmlFor="qris-keterangan-input"
                className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5"
              >
                Keterangan Tagihan
              </label>
              <input
                id="qris-keterangan-input"
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Contoh: Iuran Blok 9 - Bpk. Ahmad (Jan-Mar)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 text-sm focus:ring-2 focus:ring-orange-500 outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleSaveToRekap}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-900 dark:bg-orange-500 hover:bg-slate-800 dark:hover:bg-orange-600 text-white text-sm font-bold transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>Catat Tagihan Ini ke Rekap QRIS</span>
            </button>
          </div>

          <div className="lg:col-span-5">
            <DynamicQrisCard
              staticQris={staticQris}
              nominal={nominalNumber}
              subtitle={
                selectedWarga
                  ? `${selectedWarga.nama} (${selectedWarga.blok})`
                  : "Tagihan Iuran BLOK 9 BSR"
              }
              detail={keterangan}
              onPreview={setPreviewImg}
            />
          </div>
        </div>
      )}

      {/* TAB 2: REKAP TRANSAKSI QRIS */}
      {subTab === "rekap" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-4">
              <p className="text-xs font-semibold text-gray-500 dark:text-slate-400">
                Total Dicatat
              </p>
              <p className="text-2xl font-extrabold text-gray-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {rekapSummary.totalCount}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-4">
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Terbayar (Lunas)
              </p>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                {formatRp(rekapSummary.paidSum)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                  Menunggu (Pending)
                </p>
                <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
                  {formatRp(rekapSummary.pendingSum)}
                </p>
              </div>
              <button
                type="button"
                onClick={handlePrintRekap}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shrink-0"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak PDF
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 dark:bg-slate-800/70 text-xs text-gray-500 dark:text-slate-400 uppercase border-b border-gray-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                {history.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-gray-400 dark:text-slate-500 text-xs"
                    >
                      Belum ada catatan QRIS Dinamis. Gunakan tombol &ldquo;Catat Tagihan Ini ke Rekap QRIS&rdquo; pada tab Buat QRIS.
                    </td>
                  </tr>
                ) : (
                  history.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-gray-50 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3 text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(item.date).toLocaleString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-gray-900 dark:text-slate-100 text-xs sm:text-sm">
                          {item.deskripsi}
                        </div>
                        {item.warga && item.warga !== "-" && (
                          <div className="text-[11px] text-gray-500 dark:text-slate-400">
                            {item.warga}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-gray-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                        {formatRp(item.nominal)}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateHistoryStatus(item.id, "paid")}
                            title="Tandai Lunas"
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition ${
                              item.status === "paid"
                                ? "bg-emerald-600 text-white"
                                : "bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400"
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" /> Lunas
                          </button>
                          <button
                            type="button"
                            onClick={() => updateHistoryStatus(item.id, "pending")}
                            title="Tandai Pending"
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition ${
                              item.status === "pending"
                                ? "bg-amber-500 text-white"
                                : "bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400"
                            }`}
                          >
                            <Clock className="w-3 h-3" /> Pending
                          </button>
                          <button
                            type="button"
                            onClick={() => updateHistoryStatus(item.id, "cancel")}
                            title="Batalkan"
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition ${
                              item.status === "cancel"
                                ? "bg-red-600 text-white"
                                : "bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-slate-400"
                            }`}
                          >
                            <XCircle className="w-3 h-3" /> Batal
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => deleteHistoryItem(item.id)}
                          className="text-red-500 hover:text-red-700 dark:text-red-400"
                          aria-label="Hapus catatan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SCAN / ATUR QRIS STATIS */}
      {subTab === "pengaturan" && (
        <div className="max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 space-y-5">
          <div>
            <h4 className="font-bold text-gray-900 dark:text-slate-100 text-base">
              QRIS Statis Aktif (Sumber Konversi Dinamis)
            </h4>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
              Semua pembayaran QRIS warga secara otomatis menggunakan QRIS statis di bawah ini dan menambahkan nominal tagihan (EMVCo Tag 54).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-gray-50 dark:bg-slate-800/70 border border-gray-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-extrabold text-gray-900 dark:text-slate-100">
                  {activeInfo.merchantName}
                </p>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  NMID: {activeInfo.nmid || "-"} · {activeInfo.merchantCity || "-"}
                </p>
              </div>
              <button
                type="button"
                onClick={onResetStaticQris}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-gray-300 dark:border-slate-700 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-orange-400"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Default
              </button>
            </div>
            <p className="font-mono text-[11px] text-gray-500 dark:text-slate-400 break-all bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-gray-200 dark:border-slate-700">
              {activeInfo.raw}
            </p>
          </div>

          {/* Upload Gambar QRIS Statis Baru */}
          <div className="space-y-3">
            <label className="block border-2 border-dashed border-orange-300 dark:border-orange-800 rounded-2xl p-6 text-center cursor-pointer hover:bg-orange-50/50 dark:hover:bg-orange-500/5 transition">
              <Upload className="w-7 h-7 mx-auto text-orange-500 mb-2" />
              <p className="text-sm font-bold text-gray-900 dark:text-slate-100">
                {scanning
                  ? "Memindai QRIS dari gambar..."
                  : "Upload Gambar QRIS Statis Baru (JPG / PNG)"}
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                Gambar diproses langsung di browser untuk mengekstrak kode EMVCo QRIS secara aman.
              </p>
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadQrisFile}
                disabled={scanning}
                className="hidden"
              />
            </label>

            {scannedInfo && scannedInfo.isValid && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
                <div>
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    QRIS Valid Terdeteksi:
                  </p>
                  <p className="text-sm font-extrabold text-gray-900 dark:text-slate-100 mt-0.5">
                    {scannedInfo.merchantName} ({scannedInfo.merchantCity || "ID"})
                  </p>
                  <p className="text-xs text-gray-600 dark:text-slate-300">
                    NMID: {scannedInfo.nmid || "-"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveScanned}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    Gunakan QRIS Ini untuk Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannedPreview("")}
                    className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 text-xs font-bold border border-gray-200 dark:border-slate-700"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
