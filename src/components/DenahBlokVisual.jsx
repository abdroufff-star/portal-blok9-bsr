import { useState, useRef, useMemo, useEffect } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Download,
  Map as MapIcon,
  LayoutGrid,
  Move,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const BATAS_GANG = 34; // No. 33 & 34 ke bawah di kanan, No. 35 & 36 ke atas di kiri

// Ukuran satuan koordinat arsitektural yang besar & lega agar nama warga jelas terbaca (1 unit ≈ 1px)
const LOT_W = 128;
const LOT_H = 132;
const LOT_GAP = 10;
const MERGED_W = LOT_W * 2 + LOT_GAP; // 266
const MASJID_W = MERGED_W;

const PAD_X = 28;
const PAD_Y = 22;
const HEADER_H = 62;
const TAMAN_W = 112;
const ROAD_TOP_H = 44;
const ROAD_MID_H = 60;
const ROAD_BOT_H = 44;
const GANG_W = 62;
const ROAD_EAST_W = 54;
const ROW_PAD_Y = 14;
const WING_PAD_X = 14;
const FOOTER_H = 34;

// Pecah nama warga menjadi maks 2 baris rapi agar jelas terbaca dan tidak keluar kavling
function splitNamaDuaBaris(rawName, isMerged) {
  const name = String(rawName || "-").trim().toUpperCase();
  const maxChars = isMerged ? 26 : 13;
  if (name.length <= maxChars) return [name];

  const words = name.split(/\s+/);
  let line1 = "";
  let line2 = "";

  for (const word of words) {
    if (!line1) {
      line1 = word.slice(0, maxChars);
    } else if ((line1 + " " + word).length <= maxChars) {
      line1 += " " + word;
    } else if (!line2) {
      line2 = word;
    } else {
      line2 += " " + word;
    }
  }

  if (line2.length > maxChars) {
    line2 = line2.slice(0, maxChars - 1) + "…";
  }

  return line2 ? [line1, line2] : [line1];
}

function getHousePalette(w, isAdmin = true) {
  if (w.isTidakAktif) {
    return {
      lotFill: "#F1F5F9",
      lotStroke: "#94A3B8",
      roofFill: "#E2E8F0",
      roofStroke: "#94A3B8",
      nameBoxFill: "#FFFFFF",
      badgeFill: "#64748B",
      badgeText: "#FFFFFF",
      badgeLabel: "NONAKTIF",
      numColor: "#334155",
      nameColor: "#475569",
      subColor: "#64748B",
      yardFill: "#CBD5E1",
    };
  }
  if (!isAdmin) {
    return {
      lotFill: "#F0F9FF",
      lotStroke: "#38BDF8",
      roofFill: "#E0F2FE",
      roofStroke: "#0284C7",
      nameBoxFill: "#FFFFFF",
      badgeFill: "#0284C7",
      badgeText: "#FFFFFF",
      badgeLabel: "",
      numColor: "#0C4A6E",
      nameColor: "#0F172A",
      subColor: "#0369A1",
      yardFill: "#BAE6FD",
    };
  }
  if (w.bulanNunggak.length === 0) {
    return {
      lotFill: "#ECFDF5",
      lotStroke: "#10B981",
      roofFill: "#D1FAE5",
      roofStroke: "#059669",
      nameBoxFill: "#FFFFFF",
      badgeFill: "#059669",
      badgeText: "#FFFFFF",
      badgeLabel: "LUNAS",
      numColor: "#064E3B",
      nameColor: "#0F172A",
      subColor: "#047857",
      yardFill: "#A7F3D0",
    };
  }
  if (w.bulanNunggak.length <= 2) {
    return {
      lotFill: "#FFFBEB",
      lotStroke: "#F59E0B",
      roofFill: "#FEF3C7",
      roofStroke: "#D97706",
      nameBoxFill: "#FFFFFF",
      badgeFill: "#D97706",
      badgeText: "#FFFFFF",
      badgeLabel: `-${w.bulanNunggak.length} BLN`,
      numColor: "#78350F",
      nameColor: "#0F172A",
      subColor: "#B45309",
      yardFill: "#FDE68A",
    };
  }
  return {
    lotFill: "#FEF2F2",
    lotStroke: "#EF4444",
    roofFill: "#FEE2E2",
    roofStroke: "#DC2626",
    nameBoxFill: "#FFFFFF",
    badgeFill: "#DC2626",
    badgeText: "#FFFFFF",
    badgeLabel: `-${w.bulanNunggak.length} BLN`,
    numColor: "#7F1D1D",
    nameColor: "#0F172A",
    subColor: "#B91C1C",
    yardFill: "#FECACA",
  };
}

function getLabelNo(w) {
  const isMerged = Boolean(w.is_merged);
  if (isMerged) {
    return (w.blok || "").replace(/.*no\.?\s*/i, "").trim() || String(w.noRumah);
  }
  return w.noRumah !== 9999 ? String(w.noRumah) : "-";
}

function measureRowWidth(items, extraBlockWidth = 0) {
  let w = 0;
  items.forEach((item, idx) => {
    w += item.is_merged ? MERGED_W : LOT_W;
    if (idx < items.length - 1) w += LOT_GAP;
  });
  if (extraBlockWidth > 0) {
    if (items.length > 0) w += LOT_GAP;
    w += extraBlockWidth;
  }
  return w;
}

export default function DenahBlokVisual({
  allData = [],
  filteredData = [],
  hasActiveFilter = false,
  periodeLabel = "",
  isAdmin = true,
  isDark = false,
  fmtRp,
  onSelectWarga,
  onResetFilter,
}) {
  const [viewMode, setViewMode] = useState("denah"); // "denah" | "ringkas"
  const [areaFocus, setAreaFocus] = useState("ALL"); // "ALL" | "KIRI" | "KANAN"
  // Default skala 1.0 = ukuran baca nyata (1 SVG unit ≈ 1px) agar nama warga langsung terlihat besar & jelas
  const [scaleMode, setScaleMode] = useState("readable"); // "readable" | "fit"
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoveredWarga, setHoveredWarga] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [exporting, setExporting] = useState(false);

  const svgRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    moved: false,
  });

  // Tutup fullscreen dengan Escape
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen]);

  // Pastikan hasil pencarian/filter tidak tersembunyi di sisi gang lain
  const effectiveAreaFocus = useMemo(() => {
    if (!hasActiveFilter || filteredData.length === 0 || areaFocus === "ALL") {
      return areaFocus;
    }
    const hasMatchInKiri = filteredData.some((w) => w.noRumah > BATAS_GANG);
    const hasMatchInKanan = filteredData.some((w) => w.noRumah <= BATAS_GANG);
    if (areaFocus === "KIRI" && !hasMatchInKiri && hasMatchInKanan) return "KANAN";
    if (areaFocus === "KANAN" && !hasMatchInKanan && hasMatchInKiri) return "KIRI";
    return areaFocus;
  }, [hasActiveFilter, filteredData, areaFocus]);

  const matchedIds = useMemo(
    () => new Set(filteredData.map((w) => w.id)),
    [filteredData]
  );

  // Susun geometri site plan berdasarkan seluruh data rumah agar posisi rumah selalu konsisten
  const layout = useMemo(() => {
    const semuaRumah = [...allData].sort((a, b) => (b.noRumah || 0) - (a.noRumah || 0));

    const atasKiri = semuaRumah.filter((w) => w.noRumah > BATAS_GANG && w.noRumah % 2 !== 0);
    const bawahKiri = semuaRumah.filter((w) => w.noRumah > BATAS_GANG && w.noRumah % 2 === 0);
    const atasKanan = semuaRumah.filter((w) => w.noRumah <= BATAS_GANG && w.noRumah % 2 !== 0);
    const bawahKanan = semuaRumah.filter((w) => w.noRumah <= BATAS_GANG && w.noRumah % 2 === 0);

    const adaKiri = atasKiri.length > 0 || bawahKiri.length > 0;
    const adaKanan = atasKanan.length > 0 || bawahKanan.length > 0;

    const showMasjid = adaKiri && adaKanan;
    const atasKiriW = measureRowWidth(atasKiri);
    const bawahKiriW = measureRowWidth(bawahKiri, showMasjid ? MASJID_W : 0);
    const leftInnerW = Math.max(atasKiriW, bawahKiriW, LOT_W * 2);

    const atasKananW = measureRowWidth(atasKanan);
    const bawahKananW = measureRowWidth(bawahKanan);
    const rightInnerW = Math.max(atasKananW, bawahKananW, LOT_W * 2);

    let cursorX = PAD_X;
    const tamanX = cursorX;
    let leftZoneX = cursorX;
    let leftZoneW = 0;

    if (adaKiri) {
      cursorX += TAMAN_W + 12;
      leftZoneX = cursorX;
      leftZoneW = leftInnerW + WING_PAD_X * 2;
      cursorX += leftZoneW;
    }

    const gangX = cursorX;
    if (adaKiri && adaKanan) {
      cursorX += GANG_W;
    }

    const rightZoneX = cursorX;
    let rightZoneW = 0;
    if (adaKanan) {
      rightZoneW = rightInnerW + WING_PAD_X * 2;
      cursorX += rightZoneW;
    }

    const eastRoadX = cursorX;
    const totalWidth = eastRoadX + ROAD_EAST_W + PAD_X;

    const yRoadTop = PAD_Y + HEADER_H;
    const yRowTop = yRoadTop + ROAD_TOP_H + ROW_PAD_Y;
    const yRoadMid = yRowTop + LOT_H + ROW_PAD_Y;
    const yRowBot = yRoadMid + ROAD_MID_H + ROW_PAD_Y;
    const yRoadBot = yRowBot + LOT_H + ROW_PAD_Y;
    const totalHeight = yRoadBot + ROAD_BOT_H + FOOTER_H + PAD_Y;

    const lots = [];

    // Atas Kiri (right-aligned mendekati Gang Tengah)
    if (adaKiri) {
      let x = leftZoneX + leftZoneW - WING_PAD_X - atasKiriW;
      atasKiri.forEach((w) => {
        const width = w.is_merged ? MERGED_W : LOT_W;
        lots.push({ w, x, y: yRowTop, width, height: LOT_H, facing: "south" });
        x += width + LOT_GAP;
      });
    }

    // Bawah Kiri + Area Masjid (right-aligned mendekati Gang Tengah)
    let masjidRect = null;
    if (adaKiri) {
      let x = leftZoneX + leftZoneW - WING_PAD_X - bawahKiriW;
      bawahKiri.forEach((w) => {
        const width = w.is_merged ? MERGED_W : LOT_W;
        lots.push({ w, x, y: yRowBot, width, height: LOT_H, facing: "north" });
        x += width + LOT_GAP;
      });
      if (showMasjid) {
        masjidRect = { x, y: yRowBot, width: MASJID_W, height: LOT_H };
      }
    }

    // Atas Kanan (left-aligned mulai dari Gang Tengah)
    if (adaKanan) {
      let x = rightZoneX + WING_PAD_X;
      atasKanan.forEach((w) => {
        const width = w.is_merged ? MERGED_W : LOT_W;
        lots.push({ w, x, y: yRowTop, width, height: LOT_H, facing: "south" });
        x += width + LOT_GAP;
      });
    }

    // Bawah Kanan (left-aligned mulai dari Gang Tengah)
    if (adaKanan) {
      let x = rightZoneX + WING_PAD_X;
      bawahKanan.forEach((w) => {
        const width = w.is_merged ? MERGED_W : LOT_W;
        lots.push({ w, x, y: yRowBot, width, height: LOT_H, facing: "north" });
        x += width + LOT_GAP;
      });
    }

    return {
      adaKiri,
      adaKanan,
      atasKiri,
      bawahKiri,
      atasKanan,
      bawahKanan,
      tamanX,
      leftZoneX,
      leftZoneW,
      gangX,
      rightZoneX,
      rightZoneW,
      eastRoadX,
      yRoadTop,
      yRowTop,
      yRoadMid,
      yRowBot,
      yRoadBot,
      totalWidth,
      totalHeight,
      lots,
      masjidRect,
    };
  }, [allData]);

  // Hitung active viewBox berdasarkan fokus area (Semua / Sisi Kiri / Sisi Kanan)
  const viewBox = useMemo(() => {
    const { adaKiri, adaKanan, gangX, totalWidth, totalHeight } = layout;
    if (effectiveAreaFocus === "KIRI" && adaKiri && adaKanan) {
      const w = Math.min(totalWidth, gangX + GANG_W + 28);
      return { x: 0, y: 0, w, h: totalHeight };
    }
    if (effectiveAreaFocus === "KANAN" && adaKiri && adaKanan) {
      const startX = Math.max(0, gangX - 20);
      return { x: startX, y: 0, w: totalWidth - startX, h: totalHeight };
    }
    return { x: 0, y: 0, w: totalWidth, h: totalHeight };
  }, [layout, effectiveAreaFocus]);

  // Jika sedang mencari 1 rumah tertentu, scroll otomatis ke posisi rumah tersebut
  useEffect(() => {
    if (!hasActiveFilter || filteredData.length === 0 || scaleMode === "fit") return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const firstMatch = layout.lots.find((l) => l.w.id === filteredData[0].id);
    if (!firstMatch) return;
    const relativeX = (firstMatch.x - viewBox.x) * zoom;
    const targetLeft = Math.max(0, relativeX - el.clientWidth / 2 + (firstMatch.width * zoom) / 2);
    el.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, [hasActiveFilter, filteredData, layout.lots, viewBox.x, zoom, scaleMode]);

  const handleZoomIn = () => {
    setScaleMode("readable");
    setZoom((z) => Math.min(1.8, +(z + 0.2).toFixed(2)));
  };
  const handleZoomOut = () => {
    setScaleMode("readable");
    setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)));
  };
  const handleResetView = () => {
    setScaleMode("readable");
    setZoom(1);
    setAreaFocus("ALL");
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: 0, top: 0, behavior: "smooth" });
    }
  };

  const scrollHorizontal = (direction) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(280, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  // Drag-to-pan dengan mouse
  const handlePointerDown = (e) => {
    if (scaleMode === "fit" || e.pointerType === "touch") return;
    const el = scrollContainerRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) st.moved = true;
    el.scrollLeft = st.scrollLeft - dx;
    el.scrollTop = st.scrollTop - dy;
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  // Unduh gambar denah resolusi tinggi sebagai PNG
  const handleDownloadPNG = () => {
    const svgEl = svgRef.current;
    if (!svgEl || exporting) return;
    setExporting(true);

    try {
      const clone = svgEl.cloneNode(true);
      const exportW = Math.round(viewBox.w);
      const exportH = Math.round(viewBox.h);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(exportW));
      clone.setAttribute("height", String(exportH));
      clone.setAttribute("viewBox", `${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`);

      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(clone);
      const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        const scale = Math.min(2, 3200 / Math.max(exportW, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(exportW * scale);
        canvas.height = Math.round(exportH * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = isDark ? "#0F172A" : "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, exportW, exportH);
        URL.revokeObjectURL(url);

        const link = document.createElement("a");
        link.download = `Denah_BLOK_9_BSR_${effectiveAreaFocus.toLowerCase()}.png`;
        link.href = canvas.toDataURL("image/png");
        link.click();
        setExporting(false);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        setExporting(false);
      };
      img.src = url;
    } catch {
      setExporting(false);
    }
  };

  // Helper gambar label jalan berulang merata
  const renderRoadLabels = (xStart, width, yCenter, text, fontSize = 12, fill = "#475569") => {
    const count = Math.max(1, Math.min(4, Math.floor(width / 420)));
    const labels = [];
    for (let i = 0; i < count; i++) {
      const cx = xStart + ((i + 0.5) / count) * width;
      labels.push(
        <text
          key={`${text}-${i}`}
          x={cx}
          y={yCenter}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight="800"
          letterSpacing="3"
          fill={fill}
          style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
        >
          {text}
        </text>
      );
    }
    return labels;
  };

  // Render satu kavling rumah arsitektural di dalam SVG dengan nama warga besar & sangat jelas
  const renderHouseLot = ({ w, x, y, width, height, facing }) => {
    const pal = getHousePalette(w, isAdmin);
    const isMatched = !hasActiveFilter || matchedIds.has(w.id);
    const isHovered = hoveredWarga?.id === w.id;
    const isMerged = Boolean(w.is_merged);
    const labelNo = getLabelNo(w);
    const namaLines = splitNamaDuaBaris(w.nama, isMerged);
    const hasPending = isAdmin && (w.bulanProses || []).length > 0;
    const hpText = String(w.hp || "-").trim() || "-";

    // Halaman depan / carport menghadap Jalan Blok 9
    const yardH = 14;
    const yardY = facing === "south" ? y + height - yardH : y;
    const bodyY = facing === "south" ? y + 5 : y + yardH + 3;
    const bodyH = height - yardH - 8;

    return (
      <g
        key={w.id}
        role="button"
        tabIndex={0}
        aria-label={
          isAdmin
            ? `${w.blok || `No. ${labelNo}`}, ${w.nama || "Warga"}, status ${pal.badgeLabel}`
            : `${w.blok || `No. ${labelNo}`}, ${w.nama || "Warga"}, HP ${hpText}`
        }
        opacity={isMatched ? 1 : 0.22}
        style={{ cursor: "pointer", transition: "opacity 180ms ease" }}
        onMouseEnter={() => setHoveredWarga(w)}
        onMouseLeave={() => setHoveredWarga((prev) => (prev?.id === w.id ? null : prev))}
        onFocus={() => setHoveredWarga(w)}
        onBlur={() => setHoveredWarga((prev) => (prev?.id === w.id ? null : prev))}
        onClick={() => {
          if (dragStateRef.current.moved) return;
          onSelectWarga(w);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectWarga(w);
          }
        }}
      >
        {/* Sorotan saat hover atau cocok pencarian */}
        {(isHovered || (hasActiveFilter && isMatched)) && (
          <rect
            x={x - 3.5}
            y={y - 3.5}
            width={width + 7}
            height={height + 7}
            rx="13"
            fill="none"
            stroke={isHovered ? "#EA580C" : "#F97316"}
            strokeWidth={isHovered ? "3.2" : "2.5"}
          />
        )}

        {/* Dasar Kavling */}
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx="10"
          fill={pal.lotFill}
          stroke={isHovered ? "#EA580C" : pal.lotStroke}
          strokeWidth={isHovered ? "2.4" : "1.8"}
        />

        {/* Halaman Depan & Akses Pagar Menghadap Jalan Blok 9 */}
        <rect
          x={x + 2}
          y={facing === "south" ? yardY - 1 : yardY + 1}
          width={width - 4}
          height={yardH - 1}
          rx="5"
          fill={pal.yardFill}
          opacity="0.65"
        />
        <rect
          x={x + width * 0.28}
          y={facing === "south" ? y + height - 4.5 : y + 1}
          width={width * 0.44}
          height="3.5"
          rx="1.75"
          fill={pal.roofStroke}
          opacity="0.65"
        />

        {/* Siluet Atap Bangunan Rumah */}
        <rect
          x={x + 6}
          y={bodyY}
          width={width - 12}
          height={bodyH}
          rx="7"
          fill={pal.roofFill}
          stroke={pal.roofStroke}
          strokeWidth="1"
          opacity="0.82"
        />
        {/* Garis sudut atap halus (tidak menutupi teks) */}
        <g stroke={pal.roofStroke} strokeWidth="0.75" opacity="0.22">
          <line x1={x + 8} y1={bodyY + 2} x2={x + 20} y2={bodyY + 14} />
          <line x1={x + width - 8} y1={bodyY + 2} x2={x + width - 20} y2={bodyY + 14} />
          <line x1={x + 8} y1={bodyY + bodyH - 2} x2={x + 20} y2={bodyY + bodyH - 14} />
          <line x1={x + width - 8} y1={bodyY + bodyH - 2} x2={x + width - 20} y2={bodyY + bodyH - 14} />
        </g>

        {/* Baris Atas Kavling: Nomor Rumah Besar + Status (Admin) / Nonaktif atau 2 Kav (Warga) */}
        <text
          x={x + 12}
          y={bodyY + 21}
          fontSize={isMerged ? "16.5" : "17.5"}
          fontWeight="900"
          fill={pal.numColor}
          style={{
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontVariantNumeric: "tabular-nums",
            pointerEvents: "none",
          }}
        >
          {labelNo}
        </text>

        {pal.badgeLabel && (
          <>
            <rect
              x={x + width - (isMerged ? 74 : 62)}
              y={bodyY + 6}
              width={isMerged ? 62 : 50}
              height="20"
              rx="5"
              fill={pal.badgeFill}
            />
            <text
              x={x + width - (isMerged ? 43 : 37)}
              y={bodyY + 16.5}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="9.8"
              fontWeight="800"
              fill={pal.badgeText}
              style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
            >
              {pal.badgeLabel}
            </text>
          </>
        )}

        {!isAdmin && !w.isTidakAktif && isMerged && (
          <text
            x={x + width - 12}
            y={bodyY + 19}
            textAnchor="end"
            fontSize="9.5"
            fontWeight="700"
            fill={pal.subColor}
            style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
          >
            2 KAVLING
          </text>
        )}

        {/* Panel Nama Warga Putih Bersih agar Sangat Jelas Terbaca */}
        <rect
          x={x + 10}
          y={bodyY + 32}
          width={width - 20}
          height={bodyH - 40}
          rx="6"
          fill={pal.nameBoxFill}
          opacity="0.92"
        />

        {/* Nama Warga (Besar & Kontras Tinggi) */}
        {namaLines.map((line, i) => (
          <text
            key={i}
            x={x + width / 2}
            y={
              bodyY +
              (namaLines.length === 1
                ? 56
                : 49 + i * 16)
            }
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={isMerged ? "14" : "12.5"}
            fontWeight="800"
            fill={pal.nameColor}
            style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
          >
            {line}
          </text>
        ))}

        {/* Sub-info bawah: Admin = Nominal Tunggakan / 2 Kavling | Warga = Nomor HP saja */}
        {!isAdmin ? (
          <text
            x={x + width / 2}
            y={bodyY + bodyH - 15}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="10.2"
            fontWeight="700"
            fill={pal.subColor}
            style={{
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontVariantNumeric: "tabular-nums",
              pointerEvents: "none",
            }}
          >
            {hpText.length > (isMerged ? 24 : 15) ? hpText.slice(0, isMerged ? 23 : 14) + "…" : hpText}
          </text>
        ) : !w.isTidakAktif && w.bulanNunggak.length > 0 ? (
          <text
            x={x + width / 2}
            y={bodyY + bodyH - 14}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="10"
            fontWeight="700"
            fill={pal.subColor}
            style={{
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontVariantNumeric: "tabular-nums",
              pointerEvents: "none",
            }}
          >
            {fmtRp(w.totalNunggak)}
          </text>
        ) : isMerged ? (
          <text
            x={x + width / 2}
            y={bodyY + bodyH - 14}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="9.5"
            fontWeight="700"
            fill={pal.subColor}
            opacity="0.85"
            style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
          >
            2 KAVLING
          </text>
        ) : null}

        {/* Indikator Pembayaran Sedang Diverifikasi (khusus Admin) */}
        {hasPending && (
          <g>
            <circle cx={x + width - 13} cy={bodyY + bodyH - 13} r="7.5" fill="#2563EB" />
            <text
              x={x + width - 13}
              y={bodyY + bodyH - 12.5}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="9"
              fontWeight="800"
              fill="#FFFFFF"
              style={{ pointerEvents: "none" }}
            >
              ⏳
            </text>
          </g>
        )}
      </g>
    );
  };

  // Render SVG Site Plan lengkap dengan skala baca yang nyata
  const renderSitePlanSVG = (inFullscreen = false) => {
    const {
      adaKiri,
      adaKanan,
      tamanX,
      leftZoneX,
      leftZoneW,
      gangX,
      rightZoneX,
      rightZoneW,
      eastRoadX,
      yRoadTop,
      yRowTop,
      yRoadMid,
      yRowBot,
      yRoadBot,
      totalWidth,
      totalHeight,
      lots,
      masjidRect,
    } = layout;

    const roadStartX = adaKiri ? leftZoneX : rightZoneX;
    const roadFullEndX = eastRoadX + ROAD_EAST_W;
    const topRoadWidth = roadFullEndX - roadStartX;
    const midRoadStartX = adaKiri ? tamanX : rightZoneX;
    const midRoadWidth = roadFullEndX - midRoadStartX;

    // Lebar piksel nyata di layar: saat mode "readable", 1 unit SVG ≈ 1px * zoom (langsung besar & jelas!)
    const renderedWidthPx = Math.round(viewBox.w * zoom);
    const svgCanvasBg = isDark ? "#0F172A" : "#F8FAFC";
    const svgGridStroke = isDark ? "#1E293B" : "#E2E8F0";
    const svgFrameStroke = isDark ? "#334155" : "#CBD5E1";
    const svgRoadFill = isDark ? "#334155" : "#CBD5E1";
    const svgRoadDash = isDark ? "#94A3B8" : "#FFFFFF";
    const svgRoadText = isDark ? "#E2E8F0" : "#475569";
    const svgMainRoadText = isDark ? "#F8FAFC" : "#334155";
    const svgCurbStroke = isDark ? "#475569" : "#94A3B8";
    const svgTitleColor = isDark ? "#F8FAFC" : "#0F172A";
    const svgSubColor = isDark ? "#94A3B8" : "#64748B";

    return (
      <div className={`relative ${inFullscreen ? "flex-1 min-h-0 flex flex-col" : ""}`}>
        {/* Tombol bantu geser kiri / kanan untuk layar sempit & desktop */}
        {scaleMode === "readable" && (
          <div className="flex items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={() => scrollHorizontal(-1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Geser Kiri (Taman)</span>
            </button>
            <span className="text-[11px] text-slate-400 dark:text-slate-400 hidden sm:inline">
              Geser horizontal untuk melihat seluruh deretan rumah
            </span>
            <button
              type="button"
              onClick={() => scrollHorizontal(1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span>Geser Kanan (No. 1)</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`relative w-full overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900 select-none ${
            inFullscreen ? "flex-1 min-h-0" : "max-h-[75vh]"
          } ${scaleMode === "readable" ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          <div
            style={
              scaleMode === "fit"
                ? { width: "100%", minWidth: "100%" }
                : {
                    width: `${renderedWidthPx}px`,
                    minWidth: "100%",
                    transition: isDragging ? "none" : "width 160ms cubic-bezier(0.16, 1, 0.3, 1)",
                  }
            }
          >
            <svg
              ref={svgRef}
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
              className="block w-full h-auto"
              role="img"
              aria-label="Gambar Denah Site Plan Blok 9 BSR"
            >
              <defs>
                <pattern
                  id={inFullscreen ? "bpGridFs" : "bpGridMain"}
                  width="28"
                  height="28"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 28 0 L 0 0 0 28"
                    fill="none"
                    stroke={svgGridStroke}
                    strokeWidth="0.7"
                  />
                </pattern>
                <pattern
                  id={inFullscreen ? "masjidTileFs" : "masjidTileMain"}
                  width="14"
                  height="14"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 14 0 L 0 0 0 14"
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>

              {/* Latar Kertas Site Plan */}
              <rect x="0" y="0" width={totalWidth} height={totalHeight} fill={svgCanvasBg} />
              <rect
                x="0"
                y="0"
                width={totalWidth}
                height={totalHeight}
                fill={`url(#${inFullscreen ? "bpGridFs" : "bpGridMain"})`}
                opacity="0.75"
              />

              {/* Garis Bingkai Arsitektural */}
              <rect
                x="10"
                y="10"
                width={totalWidth - 20}
                height={totalHeight - 20}
                rx="14"
                fill="none"
                stroke={svgFrameStroke}
                strokeWidth="1.4"
              />

              {/* HEADER SITE PLAN & KOMPAS UTARA */}
              <g>
                <g transform={`translate(${PAD_X + 24}, ${PAD_Y + 30})`}>
                  <circle cx="0" cy="0" r="22" fill={isDark ? "#1E293B" : "#FFFFFF"} stroke={svgFrameStroke} strokeWidth="1.4" />
                  <polygon points="0,-16 7,6 0,1" fill="#EF4444" />
                  <polygon points="0,-16 -7,6 0,1" fill="#B91C1C" />
                  <polygon points="0,16 6,2 0,5" fill="#94A3B8" />
                  <polygon points="0,16 -6,2 0,5" fill="#CBD5E1" />
                  <text
                    x="0"
                    y="-25"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="800"
                    letterSpacing="1.4"
                    fill={svgTitleColor}
                    style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
                  >
                    UTARA
                  </text>
                </g>

                <text
                  x={PAD_X + 60}
                  y={PAD_Y + 25}
                  fontSize="18"
                  fontWeight="800"
                  fill={svgTitleColor}
                  letterSpacing="0.4"
                  style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  DENAH LINGKUNGAN BLOK 9 BSR
                </text>
                <text
                  x={PAD_X + 60}
                  y={PAD_Y + 45}
                  fontSize="12.5"
                  fontWeight="600"
                  fill={svgSubColor}
                  style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {isAdmin
                    ? `Status Iuran s/d ${periodeLabel || "Bulan Berjalan"} · Total ${allData.length} Unit Rumah`
                    : `Direktori Rumah & Kontak Warga · Total ${allData.length} Unit Rumah`}
                </text>
              </g>

              {/* ================= JARINGAN JALAN ================= */}
              <g>
                {/* JALAN BLOK 10 (Utara) */}
                <rect
                  x={roadStartX}
                  y={yRoadTop}
                  width={topRoadWidth}
                  height={ROAD_TOP_H}
                  rx="7"
                  fill={svgRoadFill}
                />
                <line
                  x1={roadStartX + 16}
                  y1={yRoadTop + ROAD_TOP_H / 2}
                  x2={roadFullEndX - ROAD_EAST_W - 12}
                  y2={yRoadTop + ROAD_TOP_H / 2}
                  stroke={svgRoadDash}
                  strokeWidth="1.6"
                  strokeDasharray="12 12"
                  opacity="0.72"
                />

                {/* JALAN BLOK 9 (Jalan Utama Tengah) */}
                <rect
                  x={midRoadStartX}
                  y={yRoadMid}
                  width={midRoadWidth}
                  height={ROAD_MID_H}
                  rx="7"
                  fill={svgRoadFill}
                />
                <line
                  x1={midRoadStartX + 18}
                  y1={yRoadMid + ROAD_MID_H / 2}
                  x2={roadFullEndX - ROAD_EAST_W - 12}
                  y2={yRoadMid + ROAD_MID_H / 2}
                  stroke={svgRoadDash}
                  strokeWidth="2"
                  strokeDasharray="16 14"
                  opacity="0.85"
                />

                {/* JALAN UJUNG KIRI BAWAH */}
                {adaKiri && (
                  <rect
                    x={tamanX}
                    y={yRoadMid + ROAD_MID_H - 7}
                    width={TAMAN_W}
                    height={ROW_PAD_Y + LOT_H + ROW_PAD_Y + 7}
                    rx="7"
                    fill={svgRoadFill}
                  />
                )}

                {/* GANG TENGAH LURUS */}
                {adaKiri && adaKanan && (
                  <g>
                    <rect
                      x={gangX}
                      y={yRoadTop}
                      width={GANG_W}
                      height={yRoadBot + ROAD_BOT_H - yRoadTop}
                      fill={svgRoadFill}
                    />
                    <line
                      x1={gangX + GANG_W / 2}
                      y1={yRoadTop + 16}
                      x2={gangX + GANG_W / 2}
                      y2={yRoadBot + ROAD_BOT_H - 16}
                      stroke={svgRoadDash}
                      strokeWidth="1.6"
                      strokeDasharray="10 10"
                      opacity="0.72"
                    />
                    {[0, 1, 2, 3].map((idx) => (
                      <rect
                        key={idx}
                        x={gangX + 10 + idx * 12}
                        y={yRoadMid - 4}
                        width="6"
                        height="10"
                        rx="1.5"
                        fill={svgRoadDash}
                        opacity="0.65"
                      />
                    ))}
                    <text
                      x={gangX + GANG_W / 2}
                      y={yRowTop + LOT_H / 2}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="11"
                      fontWeight="800"
                      letterSpacing="2.2"
                      fill={svgRoadText}
                      transform={`rotate(-90, ${gangX + GANG_W / 2}, ${yRowTop + LOT_H / 2})`}
                      style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
                    >
                      GANG TENGAH
                    </text>
                  </g>
                )}

                {/* JALAN BLOK 8 (Selatan - Sisi Kanan Gang) */}
                {adaKanan && (
                  <g>
                    <rect
                      x={adaKiri ? gangX : rightZoneX}
                      y={yRoadBot}
                      width={(adaKiri ? GANG_W : 0) + rightZoneW + ROAD_EAST_W}
                      height={ROAD_BOT_H}
                      rx="7"
                      fill={svgRoadFill}
                    />
                    <line
                      x1={rightZoneX + 16}
                      y1={yRoadBot + ROAD_BOT_H / 2}
                      x2={eastRoadX - 12}
                      y2={yRoadBot + ROAD_BOT_H / 2}
                      stroke={svgRoadDash}
                      strokeWidth="1.6"
                      strokeDasharray="12 12"
                      opacity="0.72"
                    />
                  </g>
                )}

                {/* JALAN UJUNG KANAN (Timur) */}
                <rect
                  x={eastRoadX}
                  y={yRoadTop}
                  width={ROAD_EAST_W}
                  height={(adaKanan ? yRoadBot + ROAD_BOT_H : yRowBot + LOT_H + ROW_PAD_Y) - yRoadTop}
                  rx="7"
                  fill={svgRoadFill}
                />
                <line
                  x1={eastRoadX + ROAD_EAST_W / 2}
                  y1={yRoadTop + 16}
                  x2={eastRoadX + ROAD_EAST_W / 2}
                  y2={(adaKanan ? yRoadBot + ROAD_BOT_H : yRowBot + LOT_H + ROW_PAD_Y) - 16}
                  stroke={svgRoadDash}
                  strokeWidth="1.6"
                  strokeDasharray="10 10"
                  opacity="0.72"
                />
                <text
                  x={eastRoadX + ROAD_EAST_W / 2}
                  y={yRoadMid + ROAD_MID_H / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="12"
                  fontWeight="800"
                  letterSpacing="2.8"
                  fill={svgRoadText}
                  transform={`rotate(-90, ${eastRoadX + ROAD_EAST_W / 2}, ${yRoadMid + ROAD_MID_H / 2})`}
                  style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
                >
                  JALAN
                </text>

                {/* Garis Trotoar */}
                {adaKiri && (
                  <>
                    <line x1={leftZoneX} y1={yRoadMid - 1} x2={leftZoneX + leftZoneW} y2={yRoadMid - 1} stroke={svgCurbStroke} strokeWidth="1.4" />
                    <line x1={leftZoneX} y1={yRoadMid + ROAD_MID_H + 1} x2={leftZoneX + leftZoneW} y2={yRoadMid + ROAD_MID_H + 1} stroke={svgCurbStroke} strokeWidth="1.4" />
                  </>
                )}
                {adaKanan && (
                  <>
                    <line x1={rightZoneX} y1={yRoadMid - 1} x2={rightZoneX + rightZoneW} y2={yRoadMid - 1} stroke={svgCurbStroke} strokeWidth="1.4" />
                    <line x1={rightZoneX} y1={yRoadMid + ROAD_MID_H + 1} x2={rightZoneX + rightZoneW} y2={yRoadMid + ROAD_MID_H + 1} stroke={svgCurbStroke} strokeWidth="1.4" />
                  </>
                )}

                {/* LABEL NAMA JALAN */}
                {adaKiri && renderRoadLabels(leftZoneX, leftZoneW, yRoadTop + ROAD_TOP_H / 2, "JALAN BLOK 10", 11.5, svgRoadText)}
                {adaKanan && renderRoadLabels(rightZoneX, rightZoneW, yRoadTop + ROAD_TOP_H / 2, "JALAN BLOK 10", 11.5, svgRoadText)}
                {adaKiri && renderRoadLabels(leftZoneX, leftZoneW, yRoadMid + ROAD_MID_H / 2, "JALAN BLOK 9", 13.5, svgMainRoadText)}
                {adaKanan && renderRoadLabels(rightZoneX, rightZoneW, yRoadMid + ROAD_MID_H / 2, "JALAN BLOK 9", 13.5, svgMainRoadText)}
                {adaKanan && renderRoadLabels(rightZoneX, rightZoneW, yRoadBot + ROAD_BOT_H / 2, "JALAN BLOK 8", 11.5, svgRoadText)}
              </g>

              {/* ================= AREA TAMAN (BARAT LAUT) ================= */}
              {adaKiri && (
                <g>
                  <rect
                    x={tamanX}
                    y={yRoadTop}
                    width={TAMAN_W}
                    height={yRoadMid - yRoadTop - 10}
                    rx="12"
                    fill="#DCFCE7"
                    stroke="#4ADE80"
                    strokeWidth="2"
                  />
                  <path
                    d={`M ${tamanX + 22} ${yRoadTop + 16} Q ${tamanX + TAMAN_W * 0.68} ${
                      yRoadTop + (yRoadMid - yRoadTop) * 0.45
                    } ${tamanX + TAMAN_W * 0.45} ${yRoadMid - 22}`}
                    fill="none"
                    stroke="#BBF7D0"
                    strokeWidth="14"
                    strokeLinecap="round"
                  />
                  <g opacity="0.88">
                    <circle cx={tamanX + 32} cy={yRoadTop + 40} r="18" fill="#22C55E" />
                    <circle cx={tamanX + 28} cy={yRoadTop + 36} r="11" fill="#4ADE80" />
                    <circle cx={tamanX + 80} cy={yRoadTop + 68} r="16" fill="#16A34A" />
                    <circle cx={tamanX + 76} cy={yRoadTop + 64} r="10" fill="#4ADE80" />
                    <circle cx={tamanX + 36} cy={yRoadMid - 48} r="17" fill="#16A34A" />
                    <circle cx={tamanX + 32} cy={yRoadMid - 52} r="10" fill="#4ADE80" />
                    <circle cx={tamanX + 82} cy={yRoadMid - 38} r="13" fill="#22C55E" />
                  </g>
                  <rect
                    x={tamanX + 14}
                    y={yRowTop + LOT_H / 2 - 16}
                    width={TAMAN_W - 28}
                    height="30"
                    rx="7"
                    fill="#FFFFFF"
                    opacity="0.94"
                  />
                  <text
                    x={tamanX + TAMAN_W / 2}
                    y={yRowTop + LOT_H / 2 - 1}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="13"
                    fontWeight="800"
                    letterSpacing="1.8"
                    fill="#166534"
                    style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
                  >
                    TAMAN
                  </text>
                </g>
              )}

              {/* ================= AREA MASJID (BARAT DAYA) ================= */}
              {masjidRect && (
                <g>
                  <rect
                    x={masjidRect.x}
                    y={masjidRect.y}
                    width={masjidRect.width}
                    height={masjidRect.height}
                    rx="12"
                    fill="#E0F2FE"
                    stroke="#0284C7"
                    strokeWidth="2"
                  />
                  <rect
                    x={masjidRect.x + 2}
                    y={masjidRect.y + 2}
                    width={masjidRect.width - 4}
                    height={masjidRect.height - 4}
                    rx="10"
                    fill={`url(#${inFullscreen ? "masjidTileFs" : "masjidTileMain"})`}
                    opacity="0.7"
                  />
                  <rect
                    x={masjidRect.x + masjidRect.width / 2 - 36}
                    y={masjidRect.y + 2}
                    width="72"
                    height="10"
                    rx="3"
                    fill="#7DD3FC"
                  />
                  <g transform={`translate(${masjidRect.x + masjidRect.width / 2}, ${masjidRect.y + 52})`}>
                    <rect x="-58" y="-26" width="116" height="52" rx="8" fill="#BAE6FD" stroke="#0369A1" strokeWidth="1.2" />
                    <circle cx="0" cy="0" r="21" fill="#0284C7" opacity="0.22" stroke="#0369A1" strokeWidth="1.4" />
                    <circle cx="0" cy="0" r="12" fill="#0284C7" opacity="0.35" stroke="#0369A1" strokeWidth="1.2" />
                    <circle cx="0" cy="0" r="3.5" fill="#0369A1" />
                  </g>
                  <rect
                    x={masjidRect.x + 40}
                    y={masjidRect.y + masjidRect.height - 34}
                    width={masjidRect.width - 80}
                    height="24"
                    rx="6"
                    fill="#FFFFFF"
                    opacity="0.94"
                  />
                  <text
                    x={masjidRect.x + masjidRect.width / 2}
                    y={masjidRect.y + masjidRect.height - 22}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="13"
                    fontWeight="800"
                    letterSpacing="1.4"
                    fill="#0C4A6E"
                    style={{ fontFamily: "system-ui, -apple-system, sans-serif", pointerEvents: "none" }}
                  >
                    AREA MASJID
                  </text>
                </g>
              )}

              {/* ================= KAVLING RUMAH WARGA ================= */}
              <g>{lots.map(renderHouseLot)}</g>

              {/* ================= CATATAN BAWAH SITE PLAN ================= */}
              <g>
                <text
                  x={PAD_X}
                  y={totalHeight - 20}
                  fontSize="11.5"
                  fontWeight="600"
                  fill={svgSubColor}
                  style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  {isAdmin
                    ? "Ket: Klik rumah untuk detail iuran & aksi · Baris Atas: Nomor Ganjil · Baris Bawah: Nomor Genap"
                    : "Ket: Klik rumah untuk melihat kontak & sapa warga · Baris Atas: Nomor Ganjil · Baris Bawah: Nomor Genap"}
                </text>
                <text
                  x={totalWidth - PAD_X}
                  y={totalHeight - 20}
                  textAnchor="end"
                  fontSize="11.5"
                  fontWeight="700"
                  fill={svgRoadText}
                  style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
                >
                  PORTAL BLOK 9 BSR
                </text>
              </g>
            </svg>
          </div>
        </div>
      </div>
    );
  };

  // Render daftar ringkas responsif (alternatif mobile-friendly 1 tangan)
  const renderGridRingkas = () => {
    const semua = [...filteredData].sort((a, b) => (b.noRumah || 0) - (a.noRumah || 0));
    const kiri = semua.filter((w) => w.noRumah > BATAS_GANG);
    const kanan = semua.filter((w) => w.noRumah <= BATAS_GANG);

    const renderCard = (w) => {
      const pal = getHousePalette(w, isAdmin);
      const labelNo = getLabelNo(w);
      return (
        <button
          key={w.id}
          type="button"
          onClick={() => onSelectWarga(w)}
          className="text-left p-3 rounded-xl border transition-all hover:shadow-sm active:scale-[0.98] flex flex-col justify-between gap-2"
          style={{
            backgroundColor: pal.lotFill,
            borderColor: pal.lotStroke,
          }}
        >
          <div className="flex items-center justify-between gap-1.5 w-full">
            <span className="text-sm font-black tabular-nums" style={{ color: pal.numColor }}>
              No. {labelNo}
            </span>
            {pal.badgeLabel && (
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap shrink-0"
                style={{ backgroundColor: pal.badgeFill, color: pal.badgeText }}
              >
                {pal.badgeLabel}
              </span>
            )}
          </div>
          <div>
            <div className="text-xs font-bold leading-snug uppercase line-clamp-2" style={{ color: pal.nameColor }}>
              {w.nama || "-"}
            </div>
            {!isAdmin ? (
              <div className="text-[11px] font-semibold mt-1 tabular-nums" style={{ color: pal.subColor }}>
                HP: {w.hp || "-"}
              </div>
            ) : !w.isTidakAktif && w.bulanNunggak.length > 0 ? (
              <div className="text-[11px] font-semibold mt-1 tabular-nums text-red-700">
                {fmtRp(w.totalNunggak)}
              </div>
            ) : null}
          </div>
        </button>
      );
    };

    return (
      <div className="space-y-5">
        {kiri.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2.5 pb-1.5 border-b border-slate-200 dark:border-slate-700">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Sisi Kiri Gang — Area Taman &amp; Masjid (No. &gt; 34)
              </h4>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{kiri.length} rumah</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
              {kiri.map(renderCard)}
            </div>
          </div>
        )}
        {kanan.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2.5 pb-1.5 border-b border-slate-200 dark:border-slate-700">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Sisi Kanan Gang — Jalan Blok 9 (No. 1 – 34)
              </h4>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{kanan.length} rumah</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5">
              {kanan.map(renderCard)}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Toolbar kontrol responsif
  const renderToolbar = (inFullscreen = false) => (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
      {/* Kiri: Switcher Mode & Fokus Area */}
      <div className="flex flex-wrap items-center gap-2">
        {!inFullscreen && (
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode("denah")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === "denah"
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Gambar Denah</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("ringkas")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === "ringkas"
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Daftar</span>
            </button>
          </div>
        )}

        {(viewMode === "denah" || inFullscreen) && layout.adaKiri && layout.adaKanan && (
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {[
              ["ALL", "Semua Area"],
              ["KIRI", "Sisi Kiri"],
              ["KANAN", "Sisi Kanan"],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setAreaFocus(val);
                  if (scrollContainerRef.current) {
                    scrollContainerRef.current.scrollTo({ left: 0, top: 0, behavior: "smooth" });
                  }
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  effectiveAreaFocus === val
                    ? "bg-orange-500 text-white"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Kanan: Zoom, Muat Layar, Unduh PNG, Layar Penuh */}
      {(viewMode === "denah" || inFullscreen) && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScaleMode((m) => (m === "fit" ? "readable" : "fit"))}
            className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              scaleMode === "fit"
                ? "bg-slate-900 dark:bg-orange-500 text-white border-slate-900 dark:border-orange-500"
                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
            }`}
            title="Tampilkan seluruh blok dalam satu layar atau ukuran baca besar"
          >
            {scaleMode === "fit" ? "Ukuran Baca" : "Muat Layar"}
          </button>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={scaleMode === "readable" && zoom <= 0.6}
              title="Perkecil"
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-35 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums border-x border-slate-200 dark:border-slate-700 min-w-[46px] text-center">
              {scaleMode === "fit" ? "Fit" : `${Math.round(zoom * 100)}%`}
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={scaleMode === "readable" && zoom >= 1.8}
              title="Perbesar"
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-35 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {(zoom !== 1 || areaFocus !== "ALL" || scaleMode === "fit") && (
              <button
                type="button"
                onClick={handleResetView}
                title="Reset tampilan"
                className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 border-l border-slate-200 dark:border-slate-700 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownloadPNG}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            title="Unduh gambar denah format PNG"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{exporting ? "Menyiapkan..." : "Unduh PNG"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            title={inFullscreen ? "Keluar layar penuh" : "Buka layar penuh"}
          >
            {inFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Tutup</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Layar Penuh</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );

  // Info preview rumah saat hover/fokus di peta
  const renderHoverStrip = () => (
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 min-h-[24px]">
      {hoveredWarga ? (
        <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
          <span className="font-bold text-slate-900 dark:text-white">
            {hoveredWarga.blok || `No. ${getLabelNo(hoveredWarga)}`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold uppercase">{hoveredWarga.nama || "-"}</span>
          <span aria-hidden="true">·</span>
          {!isAdmin ? (
            <span className="text-sky-700 dark:text-sky-400 font-semibold tabular-nums">
              HP: {hoveredWarga.hp || "-"}
            </span>
          ) : hoveredWarga.isTidakAktif ? (
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Tidak Aktif</span>
          ) : hoveredWarga.bulanNunggak.length === 0 ? (
            <span className="text-emerald-700 dark:text-emerald-400 font-bold">Lunas</span>
          ) : (
            <span className="text-red-700 dark:text-red-400 font-bold tabular-nums">
              Nunggak {hoveredWarga.bulanNunggak.length} bln ({fmtRp(hoveredWarga.totalNunggak)})
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
          <Move className="w-3.5 h-3.5 shrink-0 text-slate-400" />
          <span>
            {isAdmin
              ? "Geser ke kanan/kiri untuk menelusuri seluruh rumah, atau klik kavling untuk detail iuran."
              : "Geser ke kanan/kiri untuk menelusuri seluruh rumah, atau klik kavling untuk melihat kontak warga."}
          </span>
        </div>
      )}

      {hasActiveFilter && (
        <div className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 tabular-nums">
          Menampilkan {filteredData.length} dari {allData.length} rumah cocok
        </div>
      )}
    </div>
  );

  if (allData.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Belum ada data rumah di Blok 9</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Tambahkan data warga terlebih dahulu agar gambar denah blok dapat ditampilkan.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        {renderToolbar(false)}

        {filteredData.length === 0 && (
          <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>Tidak ada rumah yang cocok dengan filter atau pencarian saat ini.</span>
            {onResetFilter && (
              <button
                type="button"
                onClick={onResetFilter}
                className="font-bold text-orange-700 dark:text-orange-400 hover:underline whitespace-nowrap"
              >
                Reset Filter
              </button>
            )}
          </div>
        )}

        {viewMode === "denah" ? (
          <>
            {!isFullscreen && renderSitePlanSVG(false)}
            {renderHoverStrip()}
          </>
        ) : filteredData.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Data rumah tidak ditemukan.
          </div>
        ) : (
          renderGridRingkas()
        )}
      </div>

      {/* Mode Layar Penuh untuk Navigasi Nyaman di HP / Tablet / Desktop */}
      {isFullscreen && (
        <div className="fixed inset-0 z-40 bg-slate-900/80 backdrop-blur-[2px] p-2 sm:p-4 flex flex-col">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-3 sm:p-4 flex flex-col flex-1 min-h-0">
            {renderToolbar(true)}
            {renderSitePlanSVG(true)}
            {renderHoverStrip()}
          </div>
        </div>
      )}
    </>
  );
}
