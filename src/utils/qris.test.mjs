import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_STATIC_QRIS,
  calculateCRC16,
  modifyQRIS,
  parseQRISInfo,
  computeRemainingBill,
} from "./qris.js";

test("DEFAULT_STATIC_QRIS parses merchant, NMID, city, and valid CRC16", () => {
  const info = parseQRISInfo(DEFAULT_STATIC_QRIS);
  assert.equal(info.isValid, true);
  assert.equal(info.isValidCRC, true);
  assert.equal(info.isDynamic, false);
  assert.equal(info.merchantName, "ARUNIKA CREATIVE");
  assert.equal(info.merchantCity, "LAMONGAN");
  assert.equal(info.nmid, "ID1024345947369");
  assert.equal(info.amount, null);
});

test("modifyQRIS converts static QRIS to dynamic with exact Tag 54 nominal and valid CRC", () => {
  const dyn25k = modifyQRIS(DEFAULT_STATIC_QRIS, 25000);
  assert.ok(dyn25k, "dynamic QRIS should be generated");
  assert.ok(dyn25k.includes("010212"), "must set Point of Initiation Method to dynamic (12)");
  assert.ok(dyn25k.includes("5303360540525000"), "must insert Tag 54 right after Tag 53 (IDR)");

  const info = parseQRISInfo(dyn25k);
  assert.equal(info.isValid, true);
  assert.equal(info.isValidCRC, true);
  assert.equal(info.isDynamic, true);
  assert.equal(info.amount, 25000);
  assert.equal(info.merchantName, "ARUNIKA CREATIVE");
  assert.equal(info.nmid, "ID1024345947369");
});

test("modifyQRIS cleanly replaces an existing Tag 54 nominal without duplicating tags", () => {
  const dyn75k = modifyQRIS(DEFAULT_STATIC_QRIS, 75000);
  const dyn150k = modifyQRIS(dyn75k, 150000);
  assert.ok(dyn150k);
  const info = parseQRISInfo(dyn150k);
  assert.equal(info.isValid, true);
  assert.equal(info.isValidCRC, true);
  assert.equal(info.amount, 150000);
  // Ensure Tag 54 appears only once after Tag 53
  assert.equal(dyn150k.includes("53033605406150000"), true);
  assert.equal(dyn150k.includes("75000"), false);
});

test("modifyQRIS rejects invalid nominal or non-IDR QRIS", () => {
  assert.equal(modifyQRIS(DEFAULT_STATIC_QRIS, 0), null);
  assert.equal(modifyQRIS(DEFAULT_STATIC_QRIS, -5000), null);
  assert.equal(modifyQRIS("NOT_A_QRIS", 25000), null);
});

test("calculateCRC16 matches standard EMVCo checksum on DEFAULT_STATIC_QRIS", () => {
  const prefix = DEFAULT_STATIC_QRIS.slice(0, -4);
  const expectedCrc = DEFAULT_STATIC_QRIS.slice(-4);
  assert.equal(calculateCRC16(prefix), expectedCrc);
});

test("computeRemainingBill excludes Lunas and Menunggu Verifikasi months", () => {
  const wajib = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"];
  const pembayaran = [
    { warga_uid: "u1", status: "Lunas", bulan_dibayar: ["2026-01", "2026-02"] },
    { warga_uid: "u1", status: "Menunggu Verifikasi", bulan_dibayar: ["2026-03"] },
    { warga_uid: "u1", status: "Ditolak", bulan_dibayar: ["2026-04"] },
    { warga_uid: "u2", status: "Lunas", bulan_dibayar: ["2026-04", "2026-05"] },
  ];

  const bill = computeRemainingBill(wajib, pembayaran, "u1", 25000);
  assert.deepEqual(bill.bulanTunggakan, ["2026-04", "2026-05"]);
  assert.deepEqual(bill.bulanMenunggu, ["2026-03"]);
  assert.equal(bill.jumlahBulan, 2);
  assert.equal(bill.nominalSisaTagihan, 50000);
});
