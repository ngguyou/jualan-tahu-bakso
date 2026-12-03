# Jualan Tahu Bakso Paang — Aplikasi Jualan Gaya Lek Supi (Tanpa Login)

Aplikasi jualan **Tahu Bakso Paang** (merek Campur Sari) untuk pelanggan, meniru
pola UI/UX aplikasi **Lek Supi**: hijau Gojek `#00AA13`, kartu saldo + Top Up,
carousel promo, beli cepat, order sheet, layar sukses, tab Riwayat, tab Akun,
bottom nav, PWA. **Tanpa halaman login** — aplikasi langsung terbuka ke Beranda.

## Data

- Firebase proyek **gudang-obat1** — SAMA dengan aplikasi toko Tahu Bakso Paang
  yang sudah live. Koleksi yang dipakai SAMA: `menu`, `pesanan`, `pengaturan`.
  Order dari aplikasi ini masuk ke koleksi `pesanan` yang sama dan terlihat di
  dashboard admin yang sama. Jangan buat proyek Firebase baru.
- Menu: Taso Keju / Jamur / Mercon / Sosis @ **Rp2.000/pcs** (satuan pcs),
  Tahu Bakso Frozen (Kemasan Vakum, isi 10 pcs) @ **Rp20.000/pack**.
  Harga frozen masih ASUMSI (10 × Rp2.000) — perlu konfirmasi pemilik.
- WA penjual: **6282220753165** (Paang). Alamat warung masih placeholder:
  "Purworejo, Jawa Tengah (alamat lengkap menyusul)".
- Yang tetap di localStorage perangkat: saldo (`tb-jualan_saldo`) dan daftar
  nomor order (`tb-jualan_order`).

## Fitur

- Beranda: header hijau + logo Campur Sari, kartu saldo + Top Up, cari menu,
  carousel promo, banner poster, menu cepat (beli per varian), grid menu 2 kolom
  dengan foto asli + harga + stok + tombol Beli.
- Order sheet: pilihan kemasan Satuan / Kemasan Vakum (Frozen), stepper jumlah
  (maks 100), field Nama / No HP / Alamat, bayar Saldo / Tunai / QRIS, total.
  Konfirmasi membuat order `TB-YYYYMMDD-xxx` status langsung **Diproses** dan
  stok berkurang dalam satu writeBatch (pola sama seperti aplikasi toko).
  Saldo tidak cukup → ditolak dengan toast. Setelah konfirmasi, rincian order
  dibuka ke WhatsApp penjual.
- Layar sukses: kode order, rincian, tombol "Lihat Riwayat" dan
  "Kirim via WhatsApp".
- Riwayat: order-order perangkat ini saja (nomor order di localStorage, dibaca
  dari Firestore) lengkap dengan status.
- Akun: Saldo Saya + Top Up, nomor WA penjual (tampil + tombol Chat), lokasi
  warung (tampil + Buka Maps), Tentang Aplikasi, Reset Data Perangkat.
- PWA: manifest "Tahu Bakso Paang", theme `#00AA13`, ikon dari logo Campur Sari,
  service worker network-first untuk halaman (`tahu-bakso-jualan-v1`).

## Catatan penting

- Tanpa login berarti siapa pun yang memegang link bisa memesan atas nama siapa
  pun — itu keputusan pemilik.
- Nama PWA sama dengan aplikasi toko Tahu Bakso ("Tahu Bakso Paang") — kalau
  dua-duanya di-install di satu HP akan terlihat sama.

## Build & deploy

```bash
npm install
npm run build   # output: 'export' ke out/
```

Deploy: repo GitHub baru + proyek Vercel baru (langkah terpisah). File biner
(5 foto menu, poster, logo, icon-192/512) diunggah via GitHub web UI dulu,
baru push file teks (lihat `/tmp/jualan-tahu-bakso-push-paths.txt`).
