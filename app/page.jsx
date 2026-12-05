'use client';

import { useEffect, useRef, useState } from 'react';
import { getDb } from '../lib/firebase';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  where,
  serverTimestamp,
  increment,
  writeBatch,
} from 'firebase/firestore';

/* ================= Tahu Bakso Paang — Jualan gaya Lek Supi (tanpa login) =================
   Aplikasi jualan Tahu Bakso Paang (merek Campur Sari) untuk pelanggan.
   Pola UI/UX meniru aplikasi Lek Supi: merah #EE2737,
   carousel promo, beli cepat, order sheet, layar sukses, tab
   Riwayat, tab Akun, bottom nav, PWA.
   Data menu/pesanan/pengaturan di Firestore proyek gudang-obat1 — SAMA
   dengan aplikasi toko Tahu Bakso yang sudah live, supaya order dari
   aplikasi ini masuk ke tempat yang sama dan terlihat di dashboard admin.
   Yang tetap di localStorage perangkat: daftar nomor order.
   Harga frozen pack Rp30.000 (isi 10 pcs) — ditetapkan user 2026-12-04. */

const LS_ORDER = 'tb-jualan_order';
const LS_STEMPEL = 'tb-jualan_stempel';
const LS_VOUCHER = 'tb-jualan_voucher';
const LS_VOUCHER10 = 'tb-jualan_voucher10';
const WA_DEFAULT = '6282220753165';
const ALAMAT_DEFAULT = 'Purworejo, Jawa Tengah (alamat lengkap menyusul)';
const MAKS_QTY = 100;

/* Pilihan kemasan: harga per pcs TETAP, hanya beda kemasan.
   Taso: Satuan / Kemasan Vakum (Frozen). Frozen: hanya Kemasan Vakum. */
function kemasanOptions(m) {
  if (!m) return [];
  if (m.kategori === 'Taso') return [{ label: 'Satuan' }, { label: 'Kemasan Vakum (Frozen)' }];
  return [{ label: 'Kemasan Vakum' }];
}

const PROMO = [
  {
    tag: 'Harga Sama',
    judul: 'Semua Taso Rp3.000/pcs',
    desc: 'Taso Keju, Jamur, Mercon, Sosis — isi 4 per pcs, lengkap dengan saus.',
  },
  {
    tag: 'Frozen Food',
    judul: 'Frozen Isi 10 — Tinggal Kukus atau Goreng',
    desc: 'Tahu Bakso Frozen kemasan vakum isi 10 pcs, Rp30.000/pack.',
  },
  {
    tag: 'Kemasan Vakum',
    judul: 'Kemasan Vakum — Awet & Praktis',
    desc: 'Pesan satuan atau kemasan vakum (frozen), harga per pcs tetap sama.',
  },
];

const FAQ = [
  {
    q: 'Bagaimana cara memesan tahu bakso?',
    a: 'Pilih menu di Beranda, tekan Beli, pilih kemasan, atur jumlah, isi nama, nomor HP dan alamat, pilih pembayaran, lalu Konfirmasi.',
  },
  {
    q: 'Apa bedanya Satuan dan Kemasan Vakum?',
    a: 'Satuan untuk dimakan langsung, Kemasan Vakum (Frozen) lebih awet dan praktis — tinggal kukus atau goreng di rumah. Harga per pcs tetap sama.',
  },
  {
    q: 'Bagaimana cara bayar pakai QRIS?',
    a: 'Pilih pembayaran QRIS saat konfirmasi. Setelah pesanan dibuat, kode QRIS tampil di layar — scan dan bayar sesuai total pesanan.',
  },
  {
    q: 'Bagaimana cara dapat voucher gratis?',
    a: 'Setiap pesanan yang berhasil = 1 stempel di Kartu Stempel. Setelah 10 stempel, ketuk badge 10/10 di kartu Voucher Anda untuk klaim 1 Voucher Paket Taso isi 4. Pakai voucher di checkout — 4 pcs taso gratis (boleh campur varian). Kelebihan pcs bayar Rp3.000/pcs; frozen tidak ditanggung voucher.',
  },
  {
    q: 'Bagaimana cara dapat voucher diskon 10%?',
    a: 'Beli 5 pcs taso dalam satu pesanan (boleh campur varian Keju, Jamur, Mercon, Sosis) dan kamu dapat 1 Voucher Diskon 10%. Voucher hanya berlaku untuk pembelian 5 pcs selanjutnya, dapat ditukarkan kapan saja, dan bisa ditumpuk — kumpulkan 10 voucher untuk diskon 100%. Pesanan yang dibayar pakai voucher tidak dapat voucher baru. Tahu Bakso Frozen tidak dihitung pcs.',
  },
  {
    q: 'Di mana lokasi warungnya?',
    a: 'Alamat warung tertera di tab Akun. Tekan "Buka Maps" untuk petunjuk arah.',
  },
];

function formatIDR(n) {
  return 'Rp' + Number(n || 0).toLocaleString('id-ID');
}

function formatTanggal(iso) {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function hariIni() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function jamSekarang() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Nama hari/bulan Indonesia untuk jam digital live di Beranda.
const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function sapaan() {
  const jam = new Date().getHours();
  if (jam < 11) return 'Selamat pagi';
  if (jam < 15) return 'Selamat siang';
  if (jam < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function labelBayar(bayar, voucherDipakai) {
  if (bayar === 'qris') return 'QRIS';
  if (bayar === 'voucher') return 'Voucher (Gratis)';
  if (bayar === 'voucher10')
    return Number(voucherDipakai) > 1 ? `Voucher 10% × ${voucherDipakai}` : 'Voucher 10%';
  return 'QRIS';
}

/* ================= Ikon SVG inline (sama seperti Lek Supi) ================= */

function Svg({ children, size = 22, color = 'currentColor' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const IconBowl = (p) => (
  <Svg {...p}>
    <path d="M4 12h16a8 8 0 0 1-16 0Z" />
    <path d="M8 12c0 2 1.5 3 4 3s4-1 4-3" />
    <path d="M9 8c.8-.8 1.2-1.6 1-2.5" />
    <path d="M13 8c.8-.8 1.2-1.6 1-2.5" />
  </Svg>
);

const IconWallet = (p) => (
  <Svg {...p}>
    <path d="M20 7H4a2 2 0 0 1 0-4h14v4" />
    <path d="M4 7v13a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H6" />
    <circle cx="17" cy="17" r="1" fill="currentColor" />
  </Svg>
);

const IconSearch = (p) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
);

const IconBack = (p) => (
  <Svg {...p}>
    <path d="M19 12H5" />
    <path d="m12 19-7-7 7-7" />
  </Svg>
);

const IconPin = (p) => (
  <Svg {...p}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </Svg>
);

const IconHome = (p) => (
  <Svg {...p}>
    <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    <path d="M9 22V12h6v10" />
  </Svg>
);

const IconHistory = (p) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 3" />
  </Svg>
);

const IconUser = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
  </Svg>
);

const IconGift = (p) => (
  <Svg {...p}>
    <rect x="3" y="8" width="18" height="4" />
    <path d="M12 8v13" />
    <path d="M5 12v9h14v-9" />
    <path d="M12 8s-1.5-5-4.5-5C5 3 5 8 12 8Z" />
    <path d="M12 8s1.5-5 4.5-5C19 3 19 8 12 8Z" />
  </Svg>
);

const IconTicket = (p) => (
  <Svg {...p}>
    <path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2.5 2.5 0 0 0 0-5Z" />
    <path d="M14.5 5v2" />
    <path d="M14.5 17v2" />
    <path d="M9.6 9.7l.7 1.4 1.5.2-1.1 1 .3 1.5-1.4-.7-1.4.7.3-1.5-1.1-1 1.5-.2Z" fill="currentColor" stroke="none" />
  </Svg>
);

const IconSparkle = (p) => (
  <svg
    width={p.size || 16}
    height={p.size || 16}
    viewBox="0 0 24 24"
    fill={p.color || 'currentColor'}
    aria-hidden="true"
  >
    <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2Z" />
  </svg>
);

const IconHelp = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4" />
    <circle cx="12" cy="17" r="0.5" fill="currentColor" />
  </Svg>
);

const IconClose = (p) => (
  <Svg {...p}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </Svg>
);

const IconMinus = (p) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
);

const IconPlus = (p) => (
  <Svg {...p}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);

const IconCash = (p) => (
  <Svg {...p}>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01" />
    <path d="M18 12h.01" />
  </Svg>
);

const IconQr = (p) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="5.5" y="5.5" width="2" height="2" fill="currentColor" stroke="none" />
    <rect x="16.5" y="5.5" width="2" height="2" fill="currentColor" stroke="none" />
    <rect x="5.5" y="16.5" width="2" height="2" fill="currentColor" stroke="none" />
    <path d="M14 14h3v3h-3z" />
    <path d="M21 14v.01" />
    <path d="M14 21h.01" />
    <path d="M18 18h3v3h-3z" />
  </Svg>
);

const IconReceipt = (p) => (
  <Svg {...p}>
    <path d="M5 3h14v18l-2.3-1.5L14.5 21l-2.5-1.5L9.5 21l-2.2-1.5L5 21Z" />
    <path d="M9 8h6" />
    <path d="M9 12h6" />
  </Svg>
);

const IconChat = (p) => (
  <Svg {...p}>
    <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z" />
  </Svg>
);

const IconClock = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

/* ================= Komponen utama ================= */

export default function Home() {
  const [tab, setTab] = useState('beranda');
  // Riwayat navigasi dalam aplikasi (stack tampilan): setiap pindah halaman
  // (ganti tab / masuk layar sukses) mendorong tampilan saat ini ke stack;
  // tombol back mengeluarkan satu tampilan dan kembali ke sana.
  const [navStack, setNavStack] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [errFb, setErrFb] = useState('');
  const [nomorOrderSaya, setNomorOrderSaya] = useState([]);
  // Loyalitas: 1 pesanan berbayar = 1 stempel; 10 stempel = 1 voucher gratis.
  // Beli 5 pcs taso dalam satu pesanan = 1 Voucher Diskon 10%.
  const [stempel, setStempel] = useState(0);
  const [voucher, setVoucher] = useState(0);
  const [voucher10, setVoucher10] = useState(0);
  // Klaim stempel manual: di 10/10 badge jadi peti emas mini — ditekan,
  // peti pecah (animasi) lalu voucher gratis Paket Taso isi 4 diberikan.
  const [klaimPecah, setKlaimPecah] = useState(false);
  const [klaimHadiah, setKlaimHadiah] = useState(false);
  const klaimTimer = useRef(null);
  const [menu, setMenu] = useState([]);
  const [riwayat, setRiwayat] = useState([]);
  const [riwayatDimuat, setRiwayatDimuat] = useState(false);
  const [namaToko, setNamaToko] = useState('Tahu Bakso Paang');
  const [waPenjual, setWaPenjual] = useState(WA_DEFAULT);
  const [alamatToko, setAlamatToko] = useState(ALAMAT_DEFAULT);
  const [search, setSearch] = useState('');
  const sedangCari = search.trim() !== '';
  const [slide, setSlide] = useState(0);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const cariPushRef = useRef(false); // entri riwayat pencarian sedang aktif
  const abaikanPopRef = useRef(false); // popstate dari history.back() kita sendiri
  const sedangCariRef = useRef(false);

  // Bottom sheet pemesanan
  const [sheetMenu, setSheetMenu] = useState(null);
  const [qty, setQty] = useState(1);
  const [kemasanIdx, setKemasanIdx] = useState(0);
  const [bayar, setBayar] = useState('qris');
  const [jmlVoucher, setJmlVoucher] = useState(1); // jumlah Voucher 10% yang dipakai di pesanan ini (1-10)
  const [coNama, setCoNama] = useState('');
  const [coHp, setCoHp] = useState('');
  const [coAlamat, setCoAlamat] = useState('');
  const [errCo, setErrCo] = useState('');
  const [memproses, setMemproses] = useState(false);
  const [sukses, setSukses] = useState(null);

  // Jam buka toko + pre-order
  const [jamBuka, setJamBuka] = useState('08:00');
  const [jamTutup, setJamTutup] = useState('21:00');
  // Jam digital live di Beranda (waktu device pembeli, diperbarui tiap detik).
  const [waktuSekarang, setWaktuSekarang] = useState(null);
  const [modeWaktu, setModeWaktu] = useState('sekarang'); // 'sekarang' | 'preorder'
  const [poHari, setPoHari] = useState('hari-ini'); // 'hari-ini' | 'besok'
  const [poJam, setPoJam] = useState('');

  // Lembar saran/request menu baru (item Segera)
  const [saranBuka, setSaranBuka] = useState(false);
  const [saranNama, setSaranNama] = useState('');
  const [saranTeks, setSaranTeks] = useState('');
  const [saranErr, setSaranErr] = useState('');
  const [saranTerkirim, setSaranTerkirim] = useState(false);
  const [saranProses, setSaranProses] = useState(false);

  // Menu hamburger (garis 3) di header
  const [menuBuka, setMenuBuka] = useState(false);

  // Modal lain
  const [modal, setModal] = useState(null); // promo | bantuan | voucher

  const [promoAktif, setPromoAktif] = useState(0);

  // Install PWA
  const [installEvt, setInstallEvt] = useState(null);
  const [installTutup, setInstallTutup] = useState(false);

  /* ----- Muat daftar order & loyalitas perangkat dari localStorage ----- */
  useEffect(() => {
    try {
      const o = window.localStorage.getItem(LS_ORDER);
      if (o) setNomorOrderSaya(JSON.parse(o));
      const s = Number(window.localStorage.getItem(LS_STEMPEL) || 0);
      if (Number.isFinite(s)) setStempel(Math.min(10, Math.max(0, s)));
      const v = Number(window.localStorage.getItem(LS_VOUCHER) || 0);
      if (Number.isFinite(v)) setVoucher(Math.max(0, v));
      const v10 = Number(window.localStorage.getItem(LS_VOUCHER10) || 0);
      if (Number.isFinite(v10)) setVoucher10(Math.max(0, v10));
    } catch (e) {
      console.log('Gagal memuat data perangkat:', e);
    }
    setLoaded(true);
  }, []);

  /* ----- Simpan daftar order ke localStorage ----- */
  useEffect(() => {
    if (loaded) window.localStorage.setItem(LS_ORDER, JSON.stringify(nomorOrderSaya));
  }, [nomorOrderSaya, loaded]);

  /* ----- Simpan stempel & voucher ke localStorage ----- */
  useEffect(() => {
    if (loaded) window.localStorage.setItem(LS_STEMPEL, String(stempel));
  }, [stempel, loaded]);

  useEffect(() => {
    if (loaded) window.localStorage.setItem(LS_VOUCHER, String(voucher));
  }, [voucher, loaded]);

  useEffect(() => {
    if (loaded) window.localStorage.setItem(LS_VOUCHER10, String(voucher10));
  }, [voucher10, loaded]);

  /* ----- Muat menu & pengaturan dari Firestore (real-time) ----- */
  useEffect(() => {
    const db = getDb();
    if (!db) {
      setErrFb('Firebase belum tersambung. Periksa koneksi internet lalu buka ulang aplikasi.');
      setReady(true);
      return;
    }
    const unsubMenu = onSnapshot(
      query(collection(db, 'menu'), orderBy('urutan')),
      (snap) => {
        setMenu(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setReady(true);
      },
      () => {
        setErrFb('Tidak bisa memuat menu dari server. Periksa koneksi internet lalu buka ulang aplikasi.');
        setReady(true);
      }
    );
    const unsubPengaturan = onSnapshot(
      doc(db, 'pengaturan', 'utama'),
      (snap) => {
        if (snap.exists()) {
          const p = snap.data();
          if (p.namaToko) setNamaToko(p.namaToko);
          if (p.waAdmin) setWaPenjual(p.waAdmin);
          if (p.alamatToko) setAlamatToko(p.alamatToko);
          if (p.jamBuka) setJamBuka(p.jamBuka);
          if (p.jamTutup) setJamTutup(p.jamTutup);
        }
      },
      () => {}
    );
    return () => {
      unsubMenu();
      unsubPengaturan();
    };
  }, []);

  /* ----- Carousel otomatis ----- */
  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % PROMO.length), 4000);
    return () => clearInterval(t);
  }, []);

  /* ----- Jam digital live di Beranda (diperbarui tiap detik) ----- */
  useEffect(() => {
    const tick = () => setWaktuSekarang(new Date());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  /* ----- Tangkap event install PWA ----- */
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  /* ----- Back saat mencari: batalkan pencarian dulu, jangan langsung keluar ----- */
  useEffect(() => {
    sedangCariRef.current = sedangCari;
  }, [sedangCari]);

  useEffect(() => {
    const onPop = () => {
      if (abaikanPopRef.current) {
        abaikanPopRef.current = false;
        return;
      }
      if (sedangCariRef.current) {
        cariPushRef.current = false;
        setSearch('');
      }
      // Kalau tidak sedang mencari: biarkan perilaku back normal.
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (sedangCari) {
      if (!cariPushRef.current) {
        try {
          window.history.pushState({ cari: true }, '');
        } catch (e) {}
        cariPushRef.current = true;
      }
    } else if (cariPushRef.current) {
      // Pencarian dikosongkan manual: tarik kembali entri riwayat yang tadi
      // didorong supaya tidak tersisa (user tidak perlu back dua kali).
      cariPushRef.current = false;
      abaikanPopRef.current = true;
      try {
        // Hanya mundur kalau entri teratas memang entri pencarian kita.
        if (window.history.state && window.history.state.cari) {
          window.history.back();
        }
      } catch (e) {}
    }
  }, [sedangCari]);

  /* ----- Muat riwayat saat tab Riwayat dibuka ----- */
  useEffect(() => {
    if (tab === 'riwayat') muatRiwayat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function muatRiwayat() {
    const db = getDb();
    if (!db || nomorOrderSaya.length === 0) {
      setRiwayat([]);
      setRiwayatDimuat(true);
      return;
    }
    setRiwayatDimuat(false);
    try {
      const hasil = [];
      for (const nomor of nomorOrderSaya) {
        const snap = await getDoc(doc(db, 'pesanan', nomor));
        if (snap.exists()) hasil.push({ id: snap.id, ...snap.data() });
      }
      hasil.sort((a, b) => (b.nomor || '').localeCompare(a.nomor || ''));
      setRiwayat(hasil);
    } catch {
      showToast('Gagal memuat riwayat. Periksa koneksi lalu coba lagi.');
    }
    setRiwayatDimuat(true);
  }

  function showToast(pesan) {
    setToast({ id: Date.now(), pesan });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }

  /* ----- Alur pesan ----- */
  const menuAktif = sheetMenu ? menu.find((m) => m.id === sheetMenu) || null : null;
  const hargaAktif = menuAktif ? Number(menuAktif.harga || 0) : 0;
  const stokAktif = menuAktif ? Number(menuAktif.stok || 0) : 0;
  const qtyMaks = Math.max(1, Math.min(MAKS_QTY, stokAktif));
  const kemasanAktif = menuAktif ? kemasanOptions(menuAktif)[kemasanIdx] || kemasanOptions(menuAktif)[0] : null;
  const totalHarga = Math.round(qty * hargaAktif);
  // Jumlah pcs taso di pesanan ini (hanya varian Taso; Frozen tidak dihitung).
  const pcsTaso = menuAktif && menuAktif.kategori === 'Taso' ? qty : 0;
  // Voucher 10% hanya berlaku untuk pembelian minimal 5 pcs taso.
  const voucher10BisaDipakai = voucher10 > 0 && pcsTaso >= 5;
  // Jumlah voucher yang dipakai: 1-10, tiap voucher = diskon 10%
  // (10 voucher = diskon 100% = gratis).
  const maksVoucher = Math.min(voucher10, 10);
  const jmlPakai =
    bayar === 'voucher10' ? Math.min(Math.max(1, jmlVoucher || 1), Math.max(1, maksVoucher)) : 0;
  // Voucher Gratis "Paket Taso isi 4": hanya 4 pcs taso yang gratis
  // (boleh campur varian); kelebihan taso + frozen tetap bayar normal.
  // Tanpa batas ini, 1 voucher menggratiskan sepuasnya (s.d. 25 pcs).
  const isTasoAktif = menuAktif && menuAktif.kategori === 'Taso';
  const gratisPcs = bayar === 'voucher' && isTasoAktif ? Math.min(qty, 4) : 0;
  const bayarPcs = bayar === 'voucher' && isTasoAktif ? Math.max(0, qty - 4) : 0;
  // Bayar pakai Voucher 10%: total didiskon 10% per voucher yang dipakai.
  const totalBayar =
    bayar === 'voucher'
      ? isTasoAktif
        ? Math.round(bayarPcs * hargaAktif)
        : totalHarga
      : bayar === 'voucher10'
        ? Math.round(totalHarga * (1 - jmlPakai * 0.1))
        : totalHarga;
  const diskonBayar = bayar === 'voucher10' ? totalHarga - totalBayar : 0;

  /* ----- Jam buka & pre-order ----- */
  function menitDariJam(s) {
    const p = String(s || '0:00').split(':');
    return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0);
  }

  function formatJamTitik(s) {
    return String(s || '').replace(':', '.');
  }

  function tanggalBesok() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }

  // Label jadwal pre-order: "Hari ini, 10.00" / "Besok, 10.00"
  function labelJadwal(tanggal, jam) {
    if (!tanggal) return jam ? formatJamTitik(jam) : '-';
    const hari =
      tanggal === hariIni() ? 'Hari ini' : tanggal === tanggalBesok() ? 'Besok' : tanggal;
    return `${hari}, ${formatJamTitik(jam)}`;
  }

  // Apakah toko sedang buka (jam device pembeli)?
  const tokoBuka = (() => {
    const now = new Date();
    const menit = now.getHours() * 60 + now.getMinutes();
    return menit >= menitDariJam(jamBuka) && menit < menitDariJam(jamTutup);
  })();

  // Jam digital live: HH:MM:SS + tanggal Indonesia (waktu device pembeli).
  const jamDigital = waktuSekarang
    ? {
        jam: String(waktuSekarang.getHours()).padStart(2, '0'),
        menit: String(waktuSekarang.getMinutes()).padStart(2, '0'),
        detik: String(waktuSekarang.getSeconds()).padStart(2, '0'),
        tanggal: `${NAMA_HARI[waktuSekarang.getDay()]}, ${waktuSekarang.getDate()} ${NAMA_BULAN[waktuSekarang.getMonth()]} ${waktuSekarang.getFullYear()}`,
      }
    : null;

  // Slot jam pre-order (per jam, sampai 1 jam sebelum tutup); hari ini hanya slot yang masih di depan.
  function slotJam(hari) {
    const out = [];
    const buka = menitDariJam(jamBuka);
    const tutup = menitDariJam(jamTutup);
    const now = new Date();
    const menitNow = now.getHours() * 60 + now.getMinutes();
    for (let m = buka; m <= tutup - 60; m += 60) {
      if (hari === 'hari-ini' && m <= menitNow) continue;
      out.push(
        `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
      );
    }
    return out;
  }

  // Pilihan pre-order default: hari ini jam buka (bila belum buka / masih ada slot),
  // besok jam buka (bila sudah tutup / slot hari ini habis).
  function defaultPreorder() {
    const now = new Date();
    const menitNow = now.getHours() * 60 + now.getMinutes();
    const buka = menitDariJam(jamBuka);
    const tutup = menitDariJam(jamTutup);
    if (menitNow < buka) return { hari: 'hari-ini', jam: jamBuka };
    if (menitNow < tutup) {
      const s = slotJam('hari-ini');
      if (s.length) return { hari: 'hari-ini', jam: s[0] };
    }
    return { hari: 'besok', jam: jamBuka };
  }

  const slotPreorder = modeWaktu === 'preorder' ? slotJam(poHari) : [];

  function pilihModeWaktu(m) {
    setModeWaktu(m);
    if (m === 'preorder') {
      const d = defaultPreorder();
      setPoHari(d.hari);
      setPoJam(d.jam);
    }
  }

  function pilihPoHari(h) {
    setPoHari(h);
    const s = slotJam(h);
    setPoJam(s.length ? s[0] : '');
  }

  function bukaSheet(id) {
    setSheetMenu(id);
    setQty(1);
    setKemasanIdx(0);
    setBayar('qris');
    setJmlVoucher(1);
    setErrCo('');
    setSukses(null);
    // Waktu pesan: sekarang bila toko buka, pre-order bila tutup.
    const d = defaultPreorder();
    setModeWaktu(tokoBuka ? 'sekarang' : 'preorder');
    setPoHari(d.hari);
    setPoJam(d.jam);
  }

  function tutupSheet() {
    setSheetMenu(null);
    setSukses(null);
    setErrCo('');
  }

  /* ----- Navigasi antar halaman (stack tampilan) + tombol back ----- */
  // Semua pindah tab lewat fungsi ini supaya masuk stack. TIDAK memakai
  // pushState/popstate — hanya state dalam aplikasi, supaya tidak bentrok
  // dengan back-button pencarian yang sudah ada.
  function pindahKe(halaman) {
    const kini = sukses ? 'sukses' : tab;
    if (halaman === kini) return;
    setNavStack((s) => [...s.slice(-9), kini]);
    setTab(halaman);
  }

  function navKembali() {
    if (sukses) {
      // Dari layar sukses: tutup sheet, kembali ke tampilan sebelum pesan.
      const kembali = navStack.length ? navStack[navStack.length - 1] : 'beranda';
      setNavStack((s) => s.slice(0, -1));
      tutupSheet();
      if (kembali !== 'sukses') setTab(kembali);
      return;
    }
    if (navStack.length === 0) {
      setTab('beranda');
      return;
    }
    const kembali = navStack[navStack.length - 1];
    setNavStack((s) => s.slice(0, -1));
    setTab(kembali === 'sukses' ? 'beranda' : kembali);
  }

  function bukaSaran() {
    setSaranNama('');
    setSaranTeks('');
    setSaranErr('');
    setSaranTerkirim(false);
    setSaranBuka(true);
  }

  function tutupSaran() {
    setSaranBuka(false);
  }

  async function kirimSaran() {
    if (!saranNama.trim()) {
      setSaranErr('Isi Nama kamu.');
      return;
    }
    if (!saranTeks.trim()) {
      setSaranErr('Tulis saran menu yang kamu mau.');
      return;
    }
    const db = getDb();
    if (!db) {
      setSaranErr('Tidak tersambung ke server. Periksa koneksi lalu coba lagi.');
      return;
    }
    setSaranProses(true);
    setSaranErr('');
    try {
      await addDoc(collection(db, 'saran'), {
        nama: saranNama.trim(),
        saran: saranTeks.trim(),
        tanggal: hariIni(),
        jam: jamSekarang(),
        dibuatPada: serverTimestamp(),
      });
      setSaranTerkirim(true);
    } catch (e) {
      setSaranErr('Gagal mengirim saran. Periksa koneksi lalu coba lagi.');
    }
    setSaranProses(false);
  }

  function aturQty(nilai) {
    const v = Math.round(Number(nilai));
    const qtyBaru = Math.min(qtyMaks, Math.max(1, v || 1));
    setQty(qtyBaru);
    // Voucher 10% hanya berlaku untuk pembelian minimal 5 pcs taso:
    // bila jumlah turun di bawah 5, kembali ke QRIS.
    if (bayar === 'voucher10' && menuAktif && menuAktif.kategori === 'Taso' && qtyBaru < 5) {
      setBayar('qris');
    }
  }

  async function konfirmasiPesanan() {
    if (!menuAktif || memproses) return;
    const nama = coNama.trim();
    const hp = coHp.replace(/[^0-9]/g, '');
    const alamat = coAlamat.trim();
    if (!nama) {
      setErrCo('Isi Nama kamu.');
      return;
    }
    if (hp.length < 9) {
      setErrCo('Isi Nomor HP yang benar (minimal 9 digit).');
      return;
    }
    if (!alamat) {
      setErrCo('Isi Alamat pengiriman.');
      return;
    }
    if (stokAktif < qty) {
      setErrCo('Stok ' + menuAktif.nama + ' tidak mencukupi.');
      return;
    }
    if (bayar === 'voucher' && voucher < 1) {
      setErrCo('Kamu belum punya voucher. Beli 10x untuk mendapatkan Voucher Paket Taso isi 4.');
      return;
    }
    if (bayar === 'voucher' && menuAktif && menuAktif.kategori !== 'Taso') {
      setErrCo('Voucher Gratis hanya berlaku untuk taso.');
      return;
    }
    if (bayar === 'voucher10' && voucher10 < 1) {
      setErrCo('Kamu belum punya Voucher Diskon 10%. Beli 5 pcs taso untuk mendapatkannya.');
      return;
    }
    if (bayar === 'voucher10' && pcsTaso < 5) {
      setErrCo('Voucher hanya berlaku untuk pembelian 5 pcs.');
      return;
    }
    // Waktu pesan: Pesan Sekarang hanya bila toko buka; pre-order wajib pilih jam.
    const isPreorder = modeWaktu === 'preorder';
    if (!isPreorder && !tokoBuka) {
      setErrCo('Toko sedang tutup. Silakan pilih Pre-order.');
      return;
    }
    if (isPreorder && !poJam) {
      setErrCo('Pilih jam pre-order dulu.');
      return;
    }
    const db = getDb();
    if (!db) {
      setErrCo('Tidak tersambung ke server. Periksa koneksi lalu coba lagi.');
      return;
    }
    setMemproses(true);
    setErrCo('');
    try {
      // Nomor order: lanjut dari urutan terakhir hari ini (gabung dengan
      // aplikasi toko, karena memakai koleksi pesanan yang sama).
      const tgl = hariIni();
      const snapHariIni = await getDocs(
        query(collection(db, 'pesanan'), where('tanggal', '==', tgl))
      );
      const urutan = snapHariIni.size + 1;
      const nomor = `TB-${tgl.replace(/-/g, '')}-${String(urutan).padStart(3, '0')}`;
      const item = {
        id: menuAktif.id,
        nama: menuAktif.nama,
        qty,
        satuan: menuAktif.satuan || 'pcs',
        kemasan: kemasanAktif ? kemasanAktif.label : 'Satuan',
        harga: hargaAktif,
        subtotal: totalBayar,
      };
      const order = {
        id: nomor,
        nomor,
        tanggal: tgl,
        jam: jamSekarang(),
        username: 'tamu',
        pelanggan: nama,
        hp,
        alamat,
        pembayaran: bayar,
        diskon: bayar === 'voucher10' ? jmlPakai * 10 : 0,
        voucherDipakai: bayar === 'voucher10' ? jmlPakai : 0,
        voucherGratisPcs: bayar === 'voucher' ? gratisPcs : 0,
        subtotal: totalHarga,
        items: [item],
        total: totalBayar,
        status: 'Diproses',
        dibuatPada: serverTimestamp(),
        preOrder: isPreorder,
        ...(isPreorder
          ? {
              jadwalTanggal: poHari === 'besok' ? tanggalBesok() : tgl,
              jadwalJam: poJam,
            }
          : {}),
      };
      // Pesanan langsung terkonfirmasi: order + kurangi stok dalam satu batch.
      const batch = writeBatch(db);
      batch.set(doc(db, 'pesanan', nomor), order);
      batch.update(doc(db, 'menu', menuAktif.id), { stok: increment(-qty) });
      await batch.commit();
      setNomorOrderSaya((prev) => [nomor, ...prev.filter((n) => n !== nomor)]);
      // Masuk layar sukses: dorong tab saat ini ke stack navigasi supaya
      // tombol back di layar sukses kembali ke tampilan sebelum pesan.
      setNavStack((s) => [...s.slice(-9), tab]);
      setSukses({ ...order, tanggalISO: new Date().toISOString() });
      // Loyalitas: 1 pesanan berbayar = 1 stempel; 10 stempel = 1 voucher gratis.
      // Pesanan QRIS berisi 5 pcs taso atau lebih (boleh campur varian)
      // dapat 1 Voucher Diskon 10% (tepat 1 per pesanan, bukan per kelipatan).
      // Pesanan yang dibayar pakai voucher apa pun tidak menambah stempel
      // dan tidak dapat voucher 10% baru.
      if (bayar === 'voucher') {
        setVoucher((v) => Math.max(0, v - 1));
        showToast('Pesanan berhasil dibuat! Cek statusnya di tab Riwayat.');
      } else if (bayar === 'voucher10') {
        setVoucher10((v) => Math.max(0, v - jmlPakai));
        showToast('Pesanan berhasil dibuat! Cek statusnya di tab Riwayat.');
      } else {
        const dapatVoucher10 = pcsTaso >= 5;
        const stempelBaru = stempel + 1;
        if (stempelBaru >= 10) {
          // Tahan di 10/10 — voucher gratis TIDAK langsung diberikan.
          // Pembeli klaim manual dengan menekan badge 10/10 (peti mini).
          // Pesanan berbayar berikutnya tidak menambah stempel selama
          // klaim masih tertunda.
          setStempel(10);
          if (dapatVoucher10) {
            setVoucher10((v) => v + 1);
            showToast(stempel >= 10
              ? 'Voucher Diskon 10% didapat! Voucher gratis masih menunggu — ketuk badge 10/10.'
              : 'Selamat! 10 stempel terkumpul — ketuk badge 10/10 untuk klaim voucher gratis! + Voucher Diskon 10%.');
          } else if (stempel >= 10) {
            showToast('Voucher gratis kamu sudah siap — ketuk badge 10/10 untuk klaim!');
          } else {
            showToast('Selamat! 10 stempel terkumpul — ketuk badge 10/10 untuk klaim voucher gratis!');
          }
        } else {
          setStempel(stempelBaru);
          if (dapatVoucher10) {
            setVoucher10((v) => v + 1);
            showToast('Pesanan berhasil dibuat! Kamu dapat Voucher Diskon 10%!');
          } else {
            showToast('Pesanan berhasil dibuat! Cek statusnya di tab Riwayat.');
          }
        }
      }
    } catch (e) {
      console.log('Gagal membuat pesanan:', e);
      setErrCo('Gagal membuat pesanan. Periksa koneksi lalu coba lagi.');
    }
    setMemproses(false);
  }

  /* ----- Akun: reset data perangkat ----- */
  function resetData() {
    if (!window.confirm('Reset data perangkat? Riwayat pesanan, stempel, dan voucher di HP ini akan kembali ke awal. Menu dan pesanan di server tidak ikut terhapus.')) {
      return;
    }
    window.localStorage.removeItem(LS_ORDER);
    window.localStorage.removeItem(LS_STEMPEL);
    window.localStorage.removeItem(LS_VOUCHER);
    window.localStorage.removeItem(LS_VOUCHER10);
    if (klaimTimer.current) clearTimeout(klaimTimer.current);
    setNomorOrderSaya([]);
    setStempel(0);
    setVoucher(0);
    setVoucher10(0);
    setKlaimPecah(false);
    setKlaimHadiah(false);
    setRiwayat([]);
    showToast('Data perangkat berhasil direset.');
  }

  /* ----- Klaim stempel: pecahkan peti mini di badge 10/10 ----- */
  function klaimVoucherGratis() {
    if (stempel < 10 || klaimPecah || klaimHadiah) return;
    setKlaimPecah(true);
    klaimTimer.current = setTimeout(() => {
      setVoucher((v) => v + 1);
      setStempel(0);
      setKlaimPecah(false);
      setKlaimHadiah(true);
    }, 1050);
  }

  function pasangAplikasi() {
    if (!installEvt) return;
    installEvt.prompt();
    installEvt.userChoice.then(() => setInstallEvt(null));
  }

  function linkMaps() {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(alamatToko);
  }

  const menuTampil = menu.filter((m) =>
    m.nama.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="app">
      {tab === 'beranda' && (
        <div className="tab-fade">
          {/* ===== Header merah ===== */}
          <header className="header header--bar">
            <div className="header-blobs" aria-hidden="true">
              <span className="blob blob-1" />
              <span className="blob blob-2" />
            </div>
            <div className="header-top">
              <img src="/logo-campur-sari.png" alt="Logo Campur Sari" className="header-logo" />
              <div className="header-brand">
                {namaToko}
                <small>Campur Sari · Rp3.000/pcs</small>
              </div>
              <div className="header-actions">
                <button
                  className={`hamburger${menuBuka ? ' open' : ''}`}
                  aria-label="Menu"
                  aria-expanded={menuBuka}
                  onClick={() => setMenuBuka((v) => !v)}
                >
                  <span />
                  <span />
                  <span />
                </button>
              </div>
            </div>
          </header>

          {/* ===== Sapaan ===== */}
          <div className="header-greet-block">
            <p className="header-greet">{sapaan()}, Bos!</p>
            <h1 className="header-name">Mau pesan tahu bakso apa hari ini?</h1>
            <div className="header-loc">
              <IconPin size={15} color="#fff" />
              {alamatToko}
            </div>
            <div className={`jam-buka-pill${tokoBuka ? ' buka' : ' tutup'}`}>
              <span className="jam-dot" />
              {tokoBuka
                ? `Buka · ${formatJamTitik(jamBuka)}–${formatJamTitik(jamTutup)}`
                : `Tutup · buka lagi ${formatJamTitik(jamBuka)}`}
            </div>
            <div className="jam-digital" role="timer" aria-label="Jam sekarang">
              <span className="jam-digital-angka">
                <span>{jamDigital ? jamDigital.jam : '--'}</span>
                <span className="jam-digital-titik">:</span>
                <span>{jamDigital ? jamDigital.menit : '--'}</span>
                <span className="jam-digital-titik">:</span>
                <span className="jam-digital-detik">{jamDigital ? jamDigital.detik : '--'}</span>
              </span>
              <span className="jam-digital-tanggal">
                {jamDigital ? jamDigital.tanggal : 'Memuat jam…'}
              </span>
            </div>
          </div>

          {/* ===== Search ===== */}
          <div className="search-wrap">
            {sedangCari && (
              <button
                className="search-back"
                aria-label="Kembali"
                onClick={() => setSearch('')}
              >
                <IconBack size={19} color="#EE2737" />
              </button>
            )}
            <IconSearch size={19} color="#757575" />
            <input
              type="text"
              placeholder="Cari menu, misal Taso Mercon..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* ===== Poster promo ===== */}
          {!sedangCari && (
            <div className="poster-banner">
              <img src="/poster-tahu-bakso-paang.jpg" alt="Promo Tahu Bakso Paang — Kemasan Vakum" />
            </div>
          )}

          {/* ===== Panel Voucher loyalitas ===== */}
          {!sedangCari && (
            <div className="voucher-panel">
            <div className="voucher-hero">
              <span className="voucher-hero-eyebrow">Kartu Stempel</span>
              <h2 className="voucher-hero-title">
                Kumpulkan 10 Stempel
                <span className="voucher-hero-free">Gratis!</span>
              </h2>
              <p className="voucher-hero-sub">
                Belanja tahu bakso makin hemat dengan voucher spesial dari Campur Sari
              </p>
              <span className="voucher-hero-gift" aria-hidden="true">
                <IconGift size={72} color="#ffffff" />
              </span>
              <span className="voucher-hero-badge">
                10x
                <small>Kumpul</small>
              </span>
              <span className="voucher-hero-spark s1" aria-hidden="true">
                <IconSparkle size={16} color="#ffe45c" />
              </span>
              <span className="voucher-hero-spark s2" aria-hidden="true">
                <IconSparkle size={12} color="#ffffff" />
              </span>
              <span className="voucher-hero-spark s3" aria-hidden="true">
                <IconSparkle size={14} color="#ffe45c" />
              </span>
            </div>

            <div className="voucher-body">
              <p className="voucher10-title">Voucher Diskon 10%</p>
              <div className="voucher10-grid">
                {Array.from({ length: 10 }).map((_, i) =>
                  i < Math.min(voucher10, 10) ? (
                    <span key={i} className="voucher10-box isi">
                      <span className="v10-ticket">
                        <IconTicket size={20} color="#fff" />
                      </span>
                      <span className="v10-claim">Claim 10%</span>
                    </span>
                  ) : (
                    <span key={i} className="voucher10-box">
                      <span className="v10-empty">10%</span>
                    </span>
                  ),
                )}
              </div>

              {voucher10 > 0 ? (
                <p className="voucher10-total">
                  Total diskon voucher: {Math.min(voucher10, 10) * 10}%
                </p>
              ) : (
                <p className="stempel-note">
                  Beli 5 pcs taso (boleh campur varian) = 1 Voucher Diskon 10%!
                </p>
              )}
              <div className="voucher-anda">
                <span className="voucher-anda-icon">
                  <IconTicket size={24} color="#f0a500" />
                </span>
                <div>
                  <b>Voucher Anda</b>
                  <small>Kumpulkan 10 stempel untuk mendapatkan voucher gratis!</small>
                </div>
                <button
                  type="button"
                  className={`voucher-pill${stempel >= 10 ? ' siap-klaim' : ''}${klaimPecah ? ' pecah' : ''}`}
                  aria-label={stempel >= 10 ? 'Klaim voucher gratis' : `Stempel ${stempel} dari 10`}
                  onClick={
                    klaimPecah || klaimHadiah
                      ? undefined
                      : stempel >= 10
                        ? klaimVoucherGratis
                        : () => showToast(`Kumpulkan ${10 - stempel} stempel lagi!`)
                  }
                >
                  {stempel >= 10 ? (
                    <span className="peti-mini" aria-hidden="true">
                      <span className="peti-mini-tutup" />
                      <span className="peti-mini-badan" />
                      <span className="peti-mini-gembok" />
                    </span>
                  ) : null}
                  {stempel >= 10 ? 'Klaim!' : `${stempel}/10`}
                  {Array.from({ length: 10 }).map((_, i) => (
                    <span key={i} className={`peti-partikel p${i + 1}`} aria-hidden="true" />
                  ))}
                  <span className="peti-kilau" aria-hidden="true" />
                </button>
              </div>
              <div className="voucher-progress">
                <div className="voucher-progress-fill" style={{ width: `${stempel * 10}%` }} />
              </div>
              <p className="stempel-total">
                Total klaim: {Math.round((stempel / 10) * 100)}%
              </p>

              {klaimHadiah ? (
                <div className="klaim-hadiah" role="status">
                  <span className="klaim-hadiah-ikon" aria-hidden="true">
                    <IconGift size={26} color="#b45309" />
                  </span>
                  <b>Voucher Gratis Paket Taso isi 4 didapat!</b>
                  <small>Voucher sudah masuk ke saldo Voucher Anda — pilih pembayaran Voucher Gratis di checkout: 4 pcs taso gratis, kelebihan bayar normal.</small>
                  <button type="button" className="klaim-hadiah-tutup" onClick={() => setKlaimHadiah(false)}>
                    Tutup
                  </button>
                </div>
              ) : null}

              {voucher > 0 ? (
                <div className="voucher-banner">
                  <IconGift size={20} />
                  <div>
                    <b>Kamu punya {voucher} Voucher Paket Taso isi 4 — Gratis!</b>
                    <small>Pilih pembayaran Voucher Gratis di checkout — 4 pcs taso gratis, total Rp0 bila ≤4 pcs.</small>
                  </div>
                </div>
              ) : (
                <p className="stempel-note">
                  {stempel === 0
                    ? 'Pesan 10x untuk dapat voucher gratis!'
                    : stempel >= 10
                      ? '10 stempel terkumpul! Ketuk badge 10/10 untuk klaim voucher gratis!'
                      : `Beli ${10 - stempel}x lagi untuk dapat voucher gratis!`}
                </p>
              )}

              <div className="voucher-cara">
                <span className="voucher-cara-icon">
                  <IconGift size={24} color="#FF7A00" />
                </span>
                <div>
                  <b>Cara Mendapatkan Voucher</b>
                  <ul className="voucher-cara-list">
                    <li>Pembelian minimal 5 pcs</li>
                    <li>Dapat ditukarkan kapan saja</li>
                    <li>Kumpulkan 10 voucher untuk mendapatkan diskon hingga 100%</li>
                    <li>Voucher berlaku hanya untuk pembelian 5 pcs selanjutnya</li>
                  </ul>
                </div>
                <button className="voucher-cara-btn" onClick={() => setModal('voucher')}>
                  Lihat Detail →
                </button>
              </div>
            </div>
          </div>
          )}

          {/* ===== Banner install PWA ===== */}
          {installEvt && !installTutup && !sedangCari && (
            <div className="install-banner">
              <img src="/icon-192.png" alt="Tahu Bakso Paang" />
              <p>
                <b>Pasang Aplikasi Tahu Bakso Paang</b>
                <br />
                Pesan tahu bakso lebih cepat dari layar utama.
              </p>
              <button className="btn-install" onClick={pasangAplikasi}>
                Pasang
              </button>
              <button
                className="install-close"
                aria-label="Tutup banner"
                onClick={() => setInstallTutup(true)}
              >
                ✕
              </button>
            </div>
          )}

          {/* ===== Carousel promo ===== */}
          {!sedangCari && (
            <div className="carousel">
            <div
              className="carousel-track"
              style={{ transform: `translateX(-${slide * 100}%)` }}
            >
              {PROMO.map((p, i) => (
                <div
                  key={i}
                  className={`carousel-slide slide-${i}`}
                  onClick={() => {
                    setPromoAktif(i);
                    setModal('promo');
                  }}
                >
                  <span className="carousel-tag">{p.tag}</span>
                  <h2 className="carousel-title">{p.judul}</h2>
                  <p className="carousel-desc">{p.desc}</p>
                </div>
              ))}
            </div>
            <div className="carousel-dots">
              {PROMO.map((_, i) => (
                <button
                  key={i}
                  className={`carousel-dot${slide === i ? ' active' : ''}`}
                  aria-label={'Promo ' + (i + 1)}
                  onClick={() => setSlide(i)}
                />
              ))}
            </div>
          </div>
          )}

          {/* ===== Menu ===== */}
          <h2 id="daftar-menu" className="section-title" style={{ animationDelay: '0.42s' }}>Beli Tahu Bakso</h2>
          {errFb ? (
            <div className="empty-search">{errFb}</div>
          ) : !ready ? (
            <div className="empty-search">Memuat menu...</div>
          ) : menuTampil.length === 0 ? (
            <div className="empty-search" key={'kosong-' + search.trim().toLowerCase()}>
              Menu &quot;{search}&quot; tidak ditemukan.
              <br />
              Coba kata kunci lain, misal Taso Mercon.
            </div>
          ) : (
            <div className="menu-grid" key={'menu-' + search.trim().toLowerCase()}>
              {menuTampil.map((m, i) => {
                const stok = Number(m.stok || 0);
                const habis = stok < 1;
                const tipis = !habis && stok <= 10;
                return (
                  <div
                    key={m.id}
                    className="menu-card"
                    style={{ animationDelay: `${0.3 + i * 0.08}s` }}
                    onClick={m.segera ? () => bukaSaran() : undefined}
                  >
                    <div className="menu-photo">
                      <img src={m.foto || '/menu/taso-keju.jpg'} alt={m.nama} loading="lazy" className={m.segera ? 'menu-photo-blur' : undefined} />
                      {m.segera && <span className="menu-badge segera">SEGERA</span>}
                      {m.segera && <span className="menu-coming-soon">COMING SOON</span>}
                      {m.baru && <span className="menu-badge baru">Baru</span>}
                      {!m.baru && m.populer && <span className="menu-badge">Populer</span>}
                    </div>
                    <div className="menu-body">
                      <div className="menu-name">{m.nama}</div>
                      <div className="menu-desc">{m.deskripsi || ''}</div>
                      <div className="menu-price-row">
                        <b className={m.segera ? 'harga-coret' : ''}>{formatIDR(m.harga)}</b>
                        <span>/{m.satuan || 'pcs'}</span>
                      </div>
                      <div className={`menu-stock${tipis ? ' low' : ''}`}>
                        Stok: {stok} {m.satuan || 'pcs'}
                        {tipis ? ' · Segera habis' : ''}
                      </div>
                      <button
                        className="menu-buy"
                        disabled={habis && !m.segera}
                        onClick={() => (m.segera ? bukaSaran() : bukaSheet(m.id))}
                      >
                        {m.segera ? 'Request Menu' : habis ? 'Stok Habis' : 'Beli'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'riwayat' && (
        <div className="tab-fade">
          <div className="page-nav">
            <button type="button" className="nav-back-btn" aria-label="Kembali" onClick={navKembali}>
              <IconBack size={20} color="#fff" />
              <span>Kembali</span>
            </button>
          </div>
          <div className="page-head">
            <h1>Riwayat Pesanan</h1>
            <p>Semua pesanan tahu bakso kamu tersimpan di sini.</p>
          </div>
          {!riwayatDimuat ? (
            <div className="empty-state">
              <b>Memuat riwayat...</b>
            </div>
          ) : riwayat.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <IconReceipt size={38} />
              </div>
              <b>Belum ada pesanan</b>
              <p>
                Kamu belum pernah memesan tahu bakso.
                <br />
                Yuk, pesan pertama kamu di Beranda.
              </p>
            </div>
          ) : (
            <div className="history-list">
              {riwayat.map((o, i) => {
                const it = (o.items && o.items[0]) || {};
                const stCls =
                  o.status === 'Selesai' ? 'selesai' : o.status === 'Dibatalkan' ? 'dibatalkan' : 'diproses';
                return (
                  <div
                    key={o.nomor}
                    className="history-card"
                    style={{ animationDelay: `${i * 60}ms` }}
                  >
                    <div className="history-top">
                      <span className="history-code">{o.nomor}</span>
                      <span className={`status-chip ${stCls}`}>{o.status}</span>
                    </div>
                    <div className="history-mid">
                      <div className="history-pump red">
                        <IconBowl size={20} />
                      </div>
                      <div>
                        <b>{it.nama || '-'}</b>
                        <small>
                          {it.qty || 0} {it.satuan || 'pcs'}
                          {it.kemasan ? ' · ' + it.kemasan : ''} · {labelBayar(o.pembayaran, o.voucherDipakai)}
                        </small>
                      </div>
                      <div className="history-total">{formatIDR(o.total)}</div>
                    </div>
                    <div className="history-date">
                      {o.tanggalISO ? formatTanggal(o.tanggalISO) : o.tanggal + (o.jam ? ' ' + o.jam : '')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'akun' && (
        <div className="tab-fade">
          <div className="page-nav">
            <button type="button" className="nav-back-btn" aria-label="Kembali" onClick={navKembali}>
              <IconBack size={20} color="#fff" />
              <span>Kembali</span>
            </button>
          </div>
          <div className="page-head">
            <h1>Akun Saya</h1>
            <p>Kelola info warung Tahu Bakso Paang.</p>
          </div>

          <div className="profile-card">
            <img src="/logo-campur-sari.png" alt="Logo Campur Sari" />
            <div>
              <b>{namaToko}</b>
              <small>Campur Sari · Purworejo</small>
            </div>
          </div>

          <div className="account-card">
            <h3>WhatsApp Penjual</h3>
            <p className="hint">Hubungi penjual lewat WhatsApp bila ada pertanyaan tentang pesananmu.</p>
            <div className="info-row">
              <span className="info-row-icon">
                <IconChat size={20} />
              </span>
              <div>
                <b>{namaToko}</b>
                <small>+{waPenjual}</small>
              </div>
              <button
                className="btn-mini"
                onClick={() =>
                  window.open(
                    'https://wa.me/' + waPenjual + '?text=' + encodeURIComponent('Halo Tahu Bakso Paang!'),
                    '_blank'
                  )
                }
              >
                Chat
              </button>
            </div>
          </div>

          <div className="account-card">
            <h3>Lokasi Warung</h3>
            <p className="hint">Tekan Buka Maps untuk petunjuk arah ke warung.</p>
            <div className="info-row">
              <span className="info-row-icon">
                <IconPin size={20} />
              </span>
              <div>
                <b>Warung {namaToko}</b>
                <small>{alamatToko}</small>
              </div>
              <button className="btn-mini" onClick={() => window.open(linkMaps(), '_blank')}>
                Buka Maps
              </button>
            </div>
          </div>

          <div className="account-card">
            <h3>Tentang Aplikasi</h3>
            <p className="hint">
              Aplikasi jualan tahu bakso (Campur Sari) — pesan tahu bakso
              dan lacak riwayat pesanan. Tanpa login. Kumpulkan stempel,
              dapat voucher gratis. Beli 5 pcs taso, dapat Voucher Diskon 10%.
            </p>
            <div className="info-list">
              <div>
                <span>Nama aplikasi: </span>
                {namaToko}
              </div>
              <div>
                <span>Versi: </span>1.0.0
              </div>
              <div>
                <span>Produk: </span>Tahu bakso isi 4, Rp3.000/pcs
              </div>
              <div>
                <span>Harga: </span>dapat berubah sewaktu-waktu
              </div>
              <div>
                <span>Dibuat oleh: </span>Nggu You (Bagus Alfiansyah)
              </div>
            </div>
            <button className="btn-danger" onClick={resetData}>
              Reset Data Perangkat
            </button>
          </div>
        </div>
      )}

      {/* ===== Bottom navigation ===== */}
      <nav className="bottom-nav">
        <button
          className={`nav-item${tab === 'beranda' ? ' active' : ''}`}
          onClick={() => pindahKe('beranda')}
        >
          <IconHome size={22} />
          Beranda
        </button>
        <button
          className={`nav-item${tab === 'riwayat' ? ' active' : ''}`}
          onClick={() => pindahKe('riwayat')}
        >
          <IconHistory size={22} />
          Riwayat
        </button>
        <button
          className={`nav-item${tab === 'akun' ? ' active' : ''}`}
          onClick={() => pindahKe('akun')}
        >
          <IconUser size={22} />
          Akun
        </button>
      </nav>

      {/* ===== Menu hamburger (garis 3) ===== */}
      <div
        className={`menu-backdrop${menuBuka ? ' open' : ''}`}
        onClick={() => setMenuBuka(false)}
        aria-hidden="true"
      />
      <aside className={`menu-panel${menuBuka ? ' open' : ''}`} aria-hidden={!menuBuka}>
        <div className="menu-panel-head">
          <img src="/logo-campur-sari.png" alt="Logo Campur Sari" />
          <div>
            <b>Tahu Bakso Paang</b>
            <small>Campur Sari · Rp3.000/pcs</small>
          </div>
          <button className="menu-panel-close" aria-label="Tutup menu" onClick={() => setMenuBuka(false)}>
            ✕
          </button>
        </div>
        <nav className="menu-list">
          <button
            className="menu-item"
            onClick={() => {
              setMenuBuka(false);
              pindahKe('akun');
            }}
          >
            Tentang Kami
          </button>
          <button
            className="menu-item"
            onClick={() => {
              setMenuBuka(false);
              pindahKe('beranda');
              setTimeout(() => {
                document.getElementById('daftar-menu')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 150);
            }}
          >
            Produk
          </button>
          <button
            className="menu-item"
            onClick={() => {
              setMenuBuka(false);
              setModal('bantuan');
            }}
          >
            FAQ
          </button>
          <button
            className="menu-item"
            onClick={() => {
              setMenuBuka(false);
              window.open(
                'https://wa.me/' + waPenjual + '?text=' + encodeURIComponent('Halo Tahu Bakso Paang!'),
                '_blank'
              );
            }}
          >
            Kontak
          </button>
        </nav>
        <button
          className="menu-cta"
          onClick={() => {
            setMenuBuka(false);
            pindahKe('beranda');
            setTimeout(() => {
              document.getElementById('daftar-menu')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 150);
          }}
        >
          Pesan Sekarang
        </button>
      </aside>

      {/* ===== Bottom sheet pemesanan ===== */}
      {sheetMenu && menuAktif && (
        <div className="sheet-overlay" onClick={tutupSheet}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            {sukses ? (
              <div className="success-wrap">
                <div className="success-nav">
                  <button type="button" className="nav-back-btn nav-back-btn--sheet" aria-label="Kembali" onClick={navKembali}>
                    <IconBack size={20} color="#EE2737" />
                    <span>Kembali</span>
                  </button>
                </div>
                <svg className="check-circle" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="46" />
                  <path d="M31 51l13 13 25-28" />
                </svg>
                <h3 className="success-title">Pesanan Berhasil!</h3>
                <p className="success-sub">
                  Terima kasih, pesanan kamu sudah kami terima.
                </p>
                {sukses.preOrder && (
                  <p className="preorder-banner">
                    Pre-order untuk {labelJadwal(sukses.jadwalTanggal, sukses.jadwalJam)} —
                    pesananmu dijadwalkan, kami proses sesuai jadwal.
                  </p>
                )}
                <span className="order-code">{sukses.nomor}</span>
                <div className="receipt">
                  <div className="receipt-row">
                    <span>Menu</span>
                    <b>{(sukses.items[0] || {}).nama || '-'}</b>
                  </div>
                  <div className="receipt-row">
                    <span>Jumlah</span>
                    <b>
                      {(sukses.items[0] || {}).qty || 0} {(sukses.items[0] || {}).satuan || 'pcs'}
                    </b>
                  </div>
                  <div className="receipt-row">
                    <span>Kemasan</span>
                    <b>{(sukses.items[0] || {}).kemasan || '-'}</b>
                  </div>
                  <div className="receipt-row">
                    <span>Harga</span>
                    <b>{formatIDR((sukses.items[0] || {}).harga || 0)}</b>
                  </div>
                  <div className="receipt-row">
                    <span>Pembayaran</span>
                    <b>{labelBayar(sukses.pembayaran, sukses.voucherDipakai)}</b>
                  </div>
                  {sukses.pembayaran === 'voucher' && (sukses.voucherGratisPcs || 0) > 0 && (
                    <div className="receipt-row">
                      <span>Gratis (voucher)</span>
                      <b>{sukses.voucherGratisPcs} pcs taso</b>
                    </div>
                  )}
                  {sukses.diskon > 0 && (
                    <div className="receipt-row">
                      <span>Diskon {sukses.diskon}%</span>
                      <b>−{formatIDR((sukses.subtotal || 0) - (sukses.total || 0))}</b>
                    </div>
                  )}
                  <div className="receipt-row">
                    <span>Nama</span>
                    <b>{sukses.pelanggan}</b>
                  </div>
                  <div className="receipt-row">
                    <span>Waktu</span>
                    <b>{formatTanggal(sukses.tanggalISO)}</b>
                  </div>
                  {sukses.preOrder && (
                    <div className="receipt-row">
                      <span>Jadwal</span>
                      <b>Pre-order · {labelJadwal(sukses.jadwalTanggal, sukses.jadwalJam)}</b>
                    </div>
                  )}
                  <div className="receipt-row total">
                    <span>Total bayar</span>
                    <b>{formatIDR(sukses.total)}</b>
                  </div>
                </div>
                {(sukses.pembayaran === 'qris' ||
                  (sukses.pembayaran === 'voucher' && (sukses.total || 0) > 0)) && (
                  <div className="qris-box">
                    <img src="/qris-tahu-bakso-cs.jpg" alt="Kode QRIS Tahu Bakso CS" />
                    <b>Scan untuk bayar {formatIDR(sukses.total)}</b>
                    <small>Pastikan nama merchant TAHU BAKSO CS</small>
                  </div>
                )}
                <button
                  className="btn-confirm"
                  onClick={() => {
                    tutupSheet();
                    pindahKe('riwayat');
                  }}
                >
                  Lihat Riwayat
                </button>
              </div>
            ) : (
              <>
                <div className="sheet-title">
                  Beli {menuAktif.nama}
                  <button className="sheet-close" aria-label="Tutup" onClick={tutupSheet}>
                    <IconClose size={17} color="#555" />
                  </button>
                </div>
                <div className="sheet-product">
                  <img
                    src={menuAktif.foto || '/menu/taso-keju.jpg'}
                    alt={menuAktif.nama}
                    className="sheet-thumb"
                  />
                  <b>{menuAktif.nama}</b>
                  <span>
                    {formatIDR(hargaAktif)}/{menuAktif.satuan || 'pcs'} · Stok {stokAktif}{' '}
                    {menuAktif.satuan || 'pcs'}
                  </span>
                </div>

                <p className="pay-title">Pilih Kemasan</p>
                {kemasanOptions(menuAktif).map((k, i) => (
                  <div
                    key={k.label}
                    className={`kemasan-option${kemasanIdx === i ? ' active' : ''}`}
                    onClick={() => setKemasanIdx(i)}
                  >
                    <div>
                      <b>{k.label}</b>
                      <small>
                        {k.label === 'Satuan'
                          ? 'Untuk dimakan langsung'
                          : 'Lebih awet, tinggal kukus atau goreng'}
                      </small>
                    </div>
                    <span className="kemasan-harga">
                      {formatIDR(hargaAktif)}/{menuAktif.satuan || 'pcs'}
                    </span>
                    <span className="pay-radio" />
                  </div>
                ))}

                <div className="stepper">
                  <button
                    className="stepper-btn"
                    aria-label="Kurangi jumlah"
                    disabled={qty <= 1}
                    onClick={() => aturQty(qty - 1)}
                  >
                    <IconMinus size={20} />
                  </button>
                  <div className="stepper-value">
                    <b>{qty}</b>
                    <span>{menuAktif.satuan || 'pcs'}</span>
                  </div>
                  <button
                    className="stepper-btn"
                    aria-label="Tambah jumlah"
                    disabled={qty >= qtyMaks}
                    onClick={() => aturQty(qty + 1)}
                  >
                    <IconPlus size={20} />
                  </button>
                </div>

                <div className="chip-row">
                  {[1, 5, 10, 25].map((n) => (
                    <button
                      key={n}
                      className={`chip${qty === n ? ' active' : ''}`}
                      onClick={() => aturQty(n)}
                    >
                      {n} {menuAktif.satuan || 'pcs'}
                    </button>
                  ))}
                </div>
                <div className="slider-labels">
                  <span>Minimal 1 {menuAktif.satuan || 'pcs'}</span>
                  <span>Maks {qtyMaks} {menuAktif.satuan || 'pcs'}</span>
                </div>

                <div className="field" style={{ marginTop: 12, marginBottom: 10 }}>
                  <label>Nama kamu</label>
                  <input
                    type="text"
                    placeholder="Contoh: Budi"
                    value={coNama}
                    onChange={(e) => setCoNama(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 10 }}>
                  <label>Nomor HP</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="Contoh: 0812xxxxxxx"
                    value={coHp}
                    onChange={(e) => setCoHp(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 4 }}>
                  <label>Alamat pengiriman</label>
                  <textarea
                    placeholder="Contoh: Jl. Merdeka No. 12, Purworejo"
                    value={coAlamat}
                    onChange={(e) => setCoAlamat(e.target.value)}
                  />
                </div>

                <p className="pay-title">Waktu Pesan</p>
                <div
                  className={`pay-option${modeWaktu === 'sekarang' ? ' active' : ''}${
                    !tokoBuka ? ' disabled' : ''
                  }`}
                  onClick={() => tokoBuka && pilihModeWaktu('sekarang')}
                >
                  <div className="pay-icon">
                    <IconClock size={20} />
                  </div>
                  <div>
                    <b>Pesan Sekarang</b>
                    <small>
                      {tokoBuka
                        ? 'Dibuat & diproses sekarang'
                        : 'Toko sedang tutup — silakan pre-order'}
                    </small>
                  </div>
                  <span className="pay-radio" />
                </div>
                <div
                  className={`pay-option${modeWaktu === 'preorder' ? ' active' : ''}`}
                  onClick={() => pilihModeWaktu('preorder')}
                >
                  <div className="pay-icon">
                    <IconClock size={20} />
                  </div>
                  <div>
                    <b>Pre-order</b>
                    <small>Pilih hari & jam, pesanan dijadwalkan</small>
                  </div>
                  <span className="pay-radio" />
                </div>
                {modeWaktu === 'preorder' && (
                  <>
                    <div className="chip-row">
                      <button
                        type="button"
                        className={`chip${poHari === 'hari-ini' ? ' active' : ''}`}
                        onClick={() => pilihPoHari('hari-ini')}
                      >
                        Hari ini
                      </button>
                      <button
                        type="button"
                        className={`chip${poHari === 'besok' ? ' active' : ''}`}
                        onClick={() => pilihPoHari('besok')}
                      >
                        Besok
                      </button>
                    </div>
                    {slotPreorder.length ? (
                      <div className="chip-row">
                        {slotPreorder.map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`chip${poJam === s ? ' active' : ''}`}
                            onClick={() => setPoJam(s)}
                          >
                            {formatJamTitik(s)}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="voucher-count-note">
                        Slot hari ini sudah habis — pilih Besok.
                      </p>
                    )}
                  </>
                )}

                {bayar === 'voucher' ? (
                  <>
                    <div className="total-box">
                      <span>Subtotal</span>
                      <b>{formatIDR(totalHarga)}</b>
                    </div>
                    {isTasoAktif ? (
                      <div className="total-box total-diskon">
                        <span>Gratis (voucher): {gratisPcs} pcs taso</span>
                        <b>−{formatIDR(gratisPcs * hargaAktif)}</b>
                      </div>
                    ) : (
                      <p className="voucher-count-note">
                        Voucher gratis hanya menanggung taso — frozen tetap bayar normal.
                      </p>
                    )}
                    {bayarPcs > 0 && (
                      <div className="total-box">
                        <span>Dibayar: {bayarPcs} pcs × {formatIDR(hargaAktif)}</span>
                        <b>{formatIDR(bayarPcs * hargaAktif)}</b>
                      </div>
                    )}
                    <div className="total-box">
                      <span>Total bayar</span>
                      <b>{formatIDR(totalBayar)}</b>
                    </div>
                  </>
                ) : bayar === 'voucher10' ? (
                  <>
                    <div className="total-box">
                      <span>Subtotal</span>
                      <b>{formatIDR(totalHarga)}</b>
                    </div>
                    <div className="voucher-count">
                      <span>Jumlah voucher dipakai</span>
                      <div className="stepper">
                        <button
                          className="stepper-btn"
                          aria-label="Kurangi voucher"
                          disabled={jmlPakai <= 1}
                          onClick={() => setJmlVoucher(jmlPakai - 1)}
                        >
                          <IconMinus size={18} />
                        </button>
                        <div className="stepper-value">
                          <b>{jmlPakai}</b>
                          <span>voucher</span>
                        </div>
                        <button
                          className="stepper-btn"
                          aria-label="Tambah voucher"
                          disabled={jmlPakai >= maksVoucher}
                          onClick={() => setJmlVoucher(jmlPakai + 1)}
                        >
                          <IconPlus size={18} />
                        </button>
                      </div>
                    </div>
                    <p className="voucher-count-note">
                      1 voucher = diskon 10% · 10 voucher = diskon 100% (gratis). Kamu punya{' '}
                      {voucher10} voucher.
                    </p>
                    <div className="total-box total-diskon">
                      <span>Diskon {jmlPakai * 10}%</span>
                      <b>−{formatIDR(diskonBayar)}</b>
                    </div>
                    <div className="total-box">
                      <span>Total bayar</span>
                      <b>{formatIDR(totalBayar)}</b>
                    </div>
                  </>
                ) : (
                  <div className="total-box">
                    <span>Total harga</span>
                    <b>{formatIDR(totalBayar)}</b>
                  </div>
                )}

                <p className="pay-title">Pilih Pembayaran</p>
                <div
                  className={`pay-option${bayar === 'qris' ? ' active' : ''}`}
                  onClick={() => setBayar('qris')}
                >
                  <div className="pay-icon">
                    <IconQr size={20} />
                  </div>
                  <div>
                    <b>QRIS</b>
                    <small>Kode QRIS tampil setelah pesanan dibuat</small>
                  </div>
                  <span className="pay-radio" />
                </div>
                <div
                  className={`pay-option${bayar === 'voucher10' ? ' active' : ''}${!voucher10BisaDipakai ? ' disabled' : ''}`}
                  onClick={() => voucher10BisaDipakai && setBayar('voucher10')}
                >
                  <div className="pay-icon">
                    <IconTicket size={20} />
                  </div>
                  <div>
                    <b>Voucher 10%</b>
                    <small>
                      {voucher10 < 1
                        ? 'Kamu belum punya — beli 5 pcs taso untuk mendapatkannya'
                        : pcsTaso < 5
                          ? 'Voucher hanya berlaku untuk pembelian 5 pcs'
                          : `Diskon 10% per voucher (kamu punya ${voucher10})`}
                    </small>
                  </div>
                  <span className="pay-radio" />
                </div>
                <div
                  className={`pay-option${bayar === 'voucher' ? ' active' : ''}${voucher < 1 || !isTasoAktif ? ' disabled' : ''}`}
                  onClick={() => voucher > 0 && isTasoAktif && setBayar('voucher')}
                >
                  <div className="pay-icon">
                    <IconGift size={20} />
                  </div>
                  <div>
                    <b>Voucher Gratis</b>
                    <small>
                      {voucher < 1
                        ? 'Kamu belum punya voucher — beli 10x untuk mendapatkannya'
                        : !isTasoAktif
                          ? 'Voucher hanya untuk taso — frozen tidak ditanggung'
                          : `Paket Taso isi 4 gratis — kelebihan pcs bayar normal (kamu punya ${voucher})`}
                    </small>
                  </div>
                  <span className="pay-radio" />
                </div>

                {errCo && (
                  <p style={{ color: '#7a0e16', fontSize: 13, margin: '10px 2px 0' }}>{errCo}</p>
                )}

                <button
                  className="btn-confirm"
                  disabled={stokAktif < 1 || memproses}
                  onClick={konfirmasiPesanan}
                >
                  {memproses ? 'Memproses...' : 'Konfirmasi · ' + formatIDR(totalBayar)}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== Lembar Saran / Request Menu Baru ===== */}
      {saranBuka && (
        <div className="sheet-overlay" onClick={tutupSaran}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            {saranTerkirim ? (
              <div className="success-wrap">
                <svg className="check-circle" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="46" />
                  <path d="M31 51l13 13 25-28" />
                </svg>
                <h3 className="success-title">Saran Terkirim!</h3>
                <p className="success-sub">
                  Terima kasih, sarannya akan dibaca penjual.
                </p>
                <button className="btn-confirm" onClick={tutupSaran}>
                  Tutup
                </button>
              </div>
            ) : (
              <>
                <div className="sheet-title">
                  Request Menu Baru
                  <button className="sheet-close" aria-label="Tutup" onClick={tutupSaran}>
                    <IconClose size={17} color="#555" />
                  </button>
                </div>
                <div className="field" style={{ marginTop: 12, marginBottom: 10 }}>
                  <label>Nama kamu</label>
                  <input
                    type="text"
                    placeholder="Nama kamu"
                    value={saranNama}
                    onChange={(e) => setSaranNama(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 4 }}>
                  <label>Menu apa yang mau dibuatkan?</label>
                  <textarea
                    placeholder="Contoh: Tahu Bakso isi keju..."
                    value={saranTeks}
                    onChange={(e) => setSaranTeks(e.target.value)}
                  />
                </div>
                {saranErr && (
                  <p style={{ color: '#7a0e16', fontSize: 13, margin: '10px 2px 0' }}>{saranErr}</p>
                )}
                <button
                  className="btn-confirm"
                  disabled={saranProses}
                  onClick={kirimSaran}
                >
                  {saranProses ? 'Mengirim...' : 'Kirim Saran'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== Modal Promo ===== */}
      {modal === 'promo' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              Promo
              <button className="sheet-close" aria-label="Tutup" onClick={() => setModal(null)}>
                <IconClose size={17} color="#555" />
              </button>
            </div>
            {PROMO.map((p, i) => (
              <div
                key={i}
                className={`carousel-slide slide-${i}`}
                style={{
                  borderRadius: 14,
                  marginBottom: 10,
                  cursor: 'default',
                  border: promoAktif === i ? '2px solid #fff' : 'none',
                  boxShadow: '0 0 0 2px rgba(0,0,0,0.06)',
                }}
              >
                <span className="carousel-tag">{p.tag}</span>
                <h2 className="carousel-title">{p.judul}</h2>
                <p className="carousel-desc">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===== Modal Bantuan ===== */}
      {modal === 'bantuan' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              Bantuan
              <button className="sheet-close" aria-label="Tutup" onClick={() => setModal(null)}>
                <IconClose size={17} color="#555" />
              </button>
            </div>
            {FAQ.map((f) => (
              <div key={f.q} className="faq-item">
                <b>{f.q}</b>
                <p>{f.a}</p>
              </div>
            ))}
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 14 }}>
              Butuh bantuan lain? Hubungi {namaToko} lewat WhatsApp di tab Akun.
            </p>
          </div>
        </div>
      )}

      {/* ===== Modal Detail Voucher ===== */}
      {modal === 'voucher' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              Cara Mendapatkan Voucher
              <button className="sheet-close" aria-label="Tutup" onClick={() => setModal(null)}>
                <IconClose size={17} color="#555" />
              </button>
            </div>
            <ul className="voucher-rules">
              <li>Pembelian minimal 5 pcs.</li>
              <li>Dapat ditukarkan kapan saja.</li>
              <li>Kumpulkan 10 voucher untuk mendapatkan diskon hingga 100%.</li>
            </ul>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 14 }}>
              Stempel dan voucher tersimpan di HP ini dan berlaku di warung Tahu Bakso Paang (Campur
              Sari).
            </p>
          </div>
        </div>
      )}

      {/* ===== Toast ===== */}
      {toast && <div key={toast.id} className="toast">{toast.pesan}</div>}
    </div>
  );
}
