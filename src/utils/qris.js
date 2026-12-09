// ==========================================
// EMVCo DYNAMIC QRIS UTILITY (NotaQ-QRIS-Lite Compatible)
// ==========================================

/**
 * Default static QRIS decoded directly from the attached merchant QRIS:
 * Merchant : ARUNIKA CREATIVE
 * City     : LAMONGAN
 * NMID     : ID1024345947369
 */
export const DEFAULT_STATIC_QRIS =
  "00020101021126650013ID.CO.BCA.WWW011893600014000253924702150008850025392470303UMI51440014ID.CO.QRIS.WWW0215ID10243459473690303UMI5204511153033605802ID5916ARUNIKA CREATIVE6008LAMONGAN61056221762070703A016304CE34";

export const QRIS_STORAGE_KEY = "blok9_static_qris_v1";
export const QRIS_HISTORY_KEY = "blok9_qris_history_v1";

/**
 * CRC16-CCITT (polynomial 0x1021, initial value 0xFFFF) per EMVCo QRIS spec.
 */
export function calculateCRC16(data) {
  let crc = 0xffff;
  const polynomial = 0x1021;
  for (let i = 0; i < data.length; i++) {
    crc ^= data.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ polynomial;
      } else {
        crc = crc << 1;
      }
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Normalizes a raw QRIS string by stripping control characters, trimming,
 * uppercasing, and slicing from payload indicator "000201" through CRC tag "6304XXXX".
 */
export function normalizeQRISString(raw) {
  let s = Array.from(String(raw || ""))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .trim()
    .toUpperCase();
  if (!s) return "";
  const start = s.indexOf("000201");
  if (start > 0) s = s.substring(start);
  const idx63 = s.lastIndexOf("6304");
  if (idx63 !== -1 && s.length >= idx63 + 8) {
    s = s.substring(0, idx63 + 8);
  }
  return s;
}

/**
 * Parses an EMVCo TLV payload into an array of { tag, value } entries.
 */
export function parseTLV(payload) {
  const items = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 4 > payload.length) return null;
    const tag = payload.substring(i, i + 2);
    const lenRaw = payload.substring(i + 2, i + 4);
    const len = parseInt(lenRaw, 10);
    if (Number.isNaN(len) || len < 0) return null;
    const valueStart = i + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > payload.length) return null;
    items.push({
      tag,
      value: payload.substring(valueStart, valueEnd),
    });
    i = valueEnd;
  }
  return items;
}

/**
 * Serializes TLV entries back into an EMVCo QRIS payload string.
 */
export function buildTLV(items) {
  return items
    .map((item) => {
      const value = String(item.value ?? "");
      return item.tag + value.length.toString().padStart(2, "0") + value;
    })
    .join("");
}

/**
 * Converts a static (or existing dynamic) EMVCo IDR QRIS string into a dynamic QRIS
 * embedding Tag 54 (Transaction Amount) and Point of Initiation Method 01=12,
 * with a freshly calculated CRC16-CCITT (Tag 63).
 */
export function modifyQRIS(baseString, nominal) {
  const n = Math.round(Number(nominal));
  if (!Number.isFinite(n) || n <= 0) return null;

  const nominalStr = String(n);
  const cleaned = normalizeQRISString(baseString);
  if (!cleaned) return null;

  let tlv = parseTLV(cleaned);
  if (!tlv || tlv.length === 0) return null;

  let hasCurrencyIDR = tlv.some(
    (item) => item.tag === "53" && item.value === "360"
  );
  if (!hasCurrencyIDR && cleaned.includes("5303360")) {
    hasCurrencyIDR = true;
  }
  if (!hasCurrencyIDR) return null;

  // Remove any previous amount (Tag 54) and CRC (Tag 63)
  tlv = tlv.filter((item) => item.tag !== "54" && item.tag !== "63");

  // Force Point of Initiation Method to Dynamic (01 = 12)
  const poi = tlv.find((item) => item.tag === "01");
  if (poi) {
    poi.value = "12";
  } else {
    const idx00 = tlv.findIndex((item) => item.tag === "00");
    const poiItem = { tag: "01", value: "12" };
    if (idx00 >= 0) tlv.splice(idx00 + 1, 0, poiItem);
    else tlv.unshift(poiItem);
  }

  // Insert Tag 54 right after Tag 53 (Currency IDR = 360)
  const tag54Item = { tag: "54", value: nominalStr };
  const idx53 = tlv.findIndex((item) => item.tag === "53");
  if (idx53 >= 0) tlv.splice(idx53 + 1, 0, tag54Item);
  else tlv.push(tag54Item);

  const withoutCRC = buildTLV(tlv) + "6304";
  const crc = calculateCRC16(withoutCRC);
  return withoutCRC + crc;
}

/**
 * Extracts merchant details, NMID, dynamic status, amount, and CRC validity
 * from an EMVCo QRIS string.
 */
export function parseQRISInfo(rawString) {
  const cleaned = normalizeQRISString(rawString);
  if (!cleaned) {
    return {
      isValid: false,
      isValidCRC: false,
      isDynamic: false,
      merchantName: "",
      merchantCity: "",
      nmid: "",
      amount: null,
      raw: "",
    };
  }

  const tlv = parseTLV(cleaned);
  if (!tlv || tlv.length === 0) {
    return {
      isValid: false,
      isValidCRC: false,
      isDynamic: false,
      merchantName: "",
      merchantCity: "",
      nmid: "",
      amount: null,
      raw: cleaned,
    };
  }

  const getTag = (tag) => tlv.find((item) => item.tag === tag)?.value || "";
  const hasIDR = getTag("53") === "360";
  const merchantName = getTag("59");
  const merchantCity = getTag("60");
  const poi = getTag("01");
  const amountRaw = getTag("54");
  const crcTag = getTag("63");

  // Extract NMID from Tag 51 sub-TLV (Tag 02)
  let nmid = "";
  const tag51 = getTag("51");
  if (tag51) {
    const sub51 = parseTLV(tag51);
    if (sub51) {
      nmid = sub51.find((item) => item.tag === "02")?.value || "";
    }
  }

  const idx63 = cleaned.lastIndexOf("6304");
  let isValidCRC = false;
  if (idx63 !== -1 && crcTag.length === 4) {
    const expected = calculateCRC16(cleaned.substring(0, idx63 + 4));
    isValidCRC = expected === crcTag;
  }

  return {
    isValid: hasIDR && Boolean(merchantName) && isValidCRC,
    isValidCRC,
    isDynamic: poi === "12",
    merchantName: merchantName || "QRIS Merchant",
    merchantCity: merchantCity || "",
    nmid,
    amount: amountRaw ? Number(amountRaw) : null,
    raw: cleaned,
  };
}

/**
 * Computes a resident's remaining unpaid billable months and exact Rupiah nominal.
 * Months already marked "Lunas" or "Menunggu Verifikasi" are excluded from unpaid arrears.
 */
export function computeRemainingBill(
  wajibMonths,
  pembayaranList,
  wargaUid,
  iuranPerBulan = 25000
) {
  const myTrx = (pembayaranList || []).filter((p) => p.warga_uid === wargaUid);
  const lunasSet = new Set();
  const prosesSet = new Set();

  for (const trx of myTrx) {
    const months = trx.bulan_dibayar || [];
    if (trx.status === "Lunas") {
      for (const m of months) lunasSet.add(m);
    } else if (trx.status === "Menunggu Verifikasi") {
      for (const m of months) prosesSet.add(m);
    }
  }

  const bulanTunggakan = (wajibMonths || []).filter(
    (ym) => !lunasSet.has(ym) && !prosesSet.has(ym)
  );
  const bulanMenunggu = (wajibMonths || []).filter(
    (ym) => !lunasSet.has(ym) && prosesSet.has(ym)
  );
  const totalBelumLunas = (wajibMonths || []).filter((ym) => !lunasSet.has(ym));

  return {
    bulanTunggakan,
    bulanMenunggu,
    totalBelumLunas,
    jumlahBulan: bulanTunggakan.length,
    nominalSisaTagihan: bulanTunggakan.length * iuranPerBulan,
  };
}
