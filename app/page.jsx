'use client';

import { useEffect, useRef, useState } from 'react';
import { getDb } from '../lib/firebase';
import {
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
   Pola UI/UX meniru aplikasi Lek Supi: hijau Gojek #00AA13, kartu saldo +
   Top Up, carousel promo, beli cepat, order sheet, layar sukses, tab
   Riwayat, tab Akun, bottom nav, PWA.
   Data menu/pesanan/pengaturan di Firestore proyek gudang-obat1 — SAMA
   dengan aplikasi toko Tahu Bakso yang sudah live, supaya order dari
   aplikasi ini masuk ke tempat yang sama dan terlihat di dashboard admin.
   Yang tetap di localStorage perangkat: saldo dan daftar nomor order.
   Harga frozen pack Rp20.000 (isi 10 pcs) adalah ASUMSI — perlu konfirmasi user. */

const LS_SALDO = 'tb-jualan_saldo';
const LS_ORDER = 'tb-jualan_order';
const DEFAULT_SALDO = 50000;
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
    judul: 'Semua Taso Rp2.000/pcs',
    desc: 'Taso Keju, Jamur, Mercon, Sosis — isi 4 per pcs, lengkap dengan saus.',
  },
  {
    tag: 'Frozen Food',
    judul: 'Frozen Isi 10 — Tinggal Kukus atau Goreng',
    desc: 'Tahu Bakso Frozen kemasan vakum isi 10 pcs, Rp20.000/pack.',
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
    q: 'Apakah bisa bayar tunai?',
    a: 'Bisa. Pilih pembayaran Tunai saat konfirmasi, bayar saat tahu bakso diterima atau diantar.',
  },
  {
    q: 'Bagaimana cara top up saldo?',
    a: 'Tekan tombol Top Up di kartu saldo, pilih nominal, lalu konfirmasi. Saldo langsung bertambah.',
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

function sapaan() {
  const jam = new Date().getHours();
  if (jam < 11) return 'Selamat pagi';
  if (jam < 15) return 'Selamat siang';
  if (jam < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function labelBayar(bayar) {
  if (bayar === 'saldo') return 'Saldo Tahu Bakso';
  if (bayar === 'tunai') return 'Tunai';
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

const IconBell = (p) => (
  <Svg {...p}>
    <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
    <path d="M13.7 20a2 2 0 0 1-3.4 0" />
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

const IconTag = (p) => (
  <Svg {...p}>
    <path d="M12 2H2v10l9.3 9.3a1 1 0 0 0 1.4 0l8.6-8.6a1 1 0 0 0 0-1.4Z" />
    <circle cx="7" cy="7" r="1.5" fill="currentColor" />
  </Svg>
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
    <path d="M14 14h3v3h-3z" />
    <path d="M21 14v.01" />
    <path d="M14 21v.01" />
    <path d="M21 21v.01" />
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

/* ================= Komponen utama ================= */

export default function Home() {
  const [tab, setTab] = useState('beranda');
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [errFb, setErrFb] = useState('');
  const [saldo, setSaldo] = useState(DEFAULT_SALDO);
  const [nomorOrderSaya, setNomorOrderSaya] = useState([]);
  const [menu, setMenu] = useState([]);
  const [riwayat, setRiwayat] = useState([]);
  const [riwayatDimuat, setRiwayatDimuat] = useState(false);
  const [namaToko, setNamaToko] = useState('Tahu Bakso Paang');
  const [waPenjual, setWaPenjual] = useState(WA_DEFAULT);
  const [alamatToko, setAlamatToko] = useState(ALAMAT_DEFAULT);
  const [search, setSearch] = useState('');
  const [slide, setSlide] = useState(0);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  // Bottom sheet pemesanan
  const [sheetMenu, setSheetMenu] = useState(null);
  const [qty, setQty] = useState(1);
  const [kemasanIdx, setKemasanIdx] = useState(0);
  const [bayar, setBayar] = useState('saldo');
  const [coNama, setCoNama] = useState('');
  const [coHp, setCoHp] = useState('');
  const [coAlamat, setCoAlamat] = useState('');
  const [errCo, setErrCo] = useState('');
  const [memproses, setMemproses] = useState(false);
  const [sukses, setSukses] = useState(null);

  // Modal lain
  const [modal, setModal] = useState(null); // promo | bantuan | topup

  // Menu Informasi (tombol titik tiga di header)
  const [infoBuka, setInfoBuka] = useState(false);
  const [promoAktif, setPromoAktif] = useState(0);
  const [topupNominal, setTopupNominal] = useState(50000);
  const [topupCustom, setTopupCustom] = useState('');

  // Install PWA
  const [installEvt, setInstallEvt] = useState(null);
  const [installTutup, setInstallTutup] = useState(false);

  /* ----- Muat saldo & daftar order perangkat dari localStorage ----- */
  useEffect(() => {
    try {
      const s = window.localStorage.getItem(LS_SALDO);
      if (s !== null) setSaldo(Number(s));
      const o = window.localStorage.getItem(LS_ORDER);
      if (o) setNomorOrderSaya(JSON.parse(o));
    } catch (e) {
      console.log('Gagal memuat data perangkat:', e);
    }
    setLoaded(true);
  }, []);

  /* ----- Simpan saldo & daftar order ke localStorage ----- */
  useEffect(() => {
    if (loaded) window.localStorage.setItem(LS_SALDO, String(saldo));
  }, [saldo, loaded]);
  useEffect(() => {
    if (loaded) window.localStorage.setItem(LS_ORDER, JSON.stringify(nomorOrderSaya));
  }, [nomorOrderSaya, loaded]);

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

  /* ----- Tangkap event install PWA ----- */
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  /* ----- Tutup menu Informasi dengan tombol Escape ----- */
  useEffect(() => {
    if (!infoBuka) return;
    const tutup = (e) => {
      if (e.key === 'Escape') setInfoBuka(false);
    };
    window.addEventListener('keydown', tutup);
    return () => window.removeEventListener('keydown', tutup);
  }, [infoBuka]);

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

  function bukaSheet(id) {
    setSheetMenu(id);
    setQty(1);
    setKemasanIdx(0);
    setBayar('saldo');
    setErrCo('');
    setSukses(null);
  }

  function tutupSheet() {
    setSheetMenu(null);
    setSukses(null);
    setErrCo('');
  }

  function aturQty(nilai) {
    const v = Math.round(Number(nilai));
    setQty(Math.min(qtyMaks, Math.max(1, v || 1)));
  }

  /* ----- Pesan via WhatsApp ----- */
  function linkWA(order) {
    const it = order.items[0] || {};
    const baris = [
      'Halo Tahu Bakso Paang! Saya mau pesan:',
      '',
      'Menu: ' + (it.nama || '-'),
      'Kemasan: ' + (it.kemasan || '-'),
      'Jumlah: ' + (it.qty || 0) + ' ' + (it.satuan || 'pcs'),
      'Harga: ' + formatIDR(it.harga || 0) + '/' + (it.satuan || 'pcs'),
      'Total: ' + formatIDR(order.total),
      'Pembayaran: ' + labelBayar(order.pembayaran),
      'Kode Pesanan: ' + order.nomor,
      'Nama: ' + order.pelanggan,
      'Alamat: ' + order.alamat,
    ];
    return 'https://wa.me/' + waPenjual + '?text=' + encodeURIComponent(baris.join('\n'));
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
    if (bayar === 'saldo' && saldo < totalHarga) {
      setErrCo('Saldo tidak cukup, silakan top up dulu.');
      return;
    }
    if (stokAktif < qty) {
      setErrCo('Stok ' + menuAktif.nama + ' tidak mencukupi.');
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
        subtotal: totalHarga,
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
        items: [item],
        total: totalHarga,
        status: 'Diproses',
        dibuatPada: serverTimestamp(),
      };
      // Pesanan langsung terkonfirmasi: order + kurangi stok dalam satu batch.
      const batch = writeBatch(db);
      batch.set(doc(db, 'pesanan', nomor), order);
      batch.update(doc(db, 'menu', menuAktif.id), { stok: increment(-qty) });
      await batch.commit();
      if (bayar === 'saldo') setSaldo((prev) => prev - totalHarga);
      setNomorOrderSaya((prev) => [nomor, ...prev.filter((n) => n !== nomor)]);
      setSukses({ ...order, tanggalISO: new Date().toISOString() });
      window.open(linkWA(order), '_blank');
      showToast('Pesanan berhasil dibuat!');
    } catch (e) {
      console.log('Gagal membuat pesanan:', e);
      setErrCo('Gagal membuat pesanan. Periksa koneksi lalu coba lagi.');
    }
    setMemproses(false);
  }

  /* ----- Top up ----- */
  function konfirmasiTopup() {
    const nominal = topupCustom ? Number(topupCustom) : topupNominal;
    if (!nominal || nominal < 10000) {
      showToast('Minimal top up Rp10.000.');
      return;
    }
    setSaldo((prev) => prev + nominal);
    setModal(null);
    setTopupCustom('');
    showToast('Top up ' + formatIDR(nominal) + ' berhasil!');
  }

  /* ----- Akun: reset data perangkat ----- */
  function resetData() {
    if (!window.confirm('Reset data perangkat? Saldo dan riwayat pesanan di HP ini akan kembali ke awal. Menu dan pesanan di server tidak ikut terhapus.')) {
      return;
    }
    window.localStorage.removeItem(LS_SALDO);
    window.localStorage.removeItem(LS_ORDER);
    setSaldo(DEFAULT_SALDO);
    setNomorOrderSaya([]);
    setRiwayat([]);
    showToast('Data perangkat berhasil direset.');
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

  const menuCepat = [
    { label: 'Beli Taso Keju', ikon: <IconBowl size={24} />, cls: 'qi-green', aksi: () => bukaSheet('menu-01') },
    { label: 'Beli Taso Jamur', ikon: <IconBowl size={24} />, cls: 'qi-green', aksi: () => bukaSheet('menu-02') },
    { label: 'Beli Taso Mercon', ikon: <IconBowl size={24} />, cls: 'qi-red', aksi: () => bukaSheet('menu-03') },
    { label: 'Beli Taso Sosis', ikon: <IconBowl size={24} />, cls: 'qi-orange', aksi: () => bukaSheet('menu-04') },
    { label: 'Promo', ikon: <IconTag size={24} />, cls: 'qi-red', aksi: () => setModal('promo') },
    { label: 'Lokasi Warung', ikon: <IconPin size={24} />, cls: 'qi-teal', aksi: () => window.open(linkMaps(), '_blank') },
  ];

  return (
    <div className="app">
      {tab === 'beranda' && (
        <div className="tab-fade">
          {/* ===== Header hijau ===== */}
          <header className="header">
            <div className="header-blobs" aria-hidden="true">
              <span className="blob blob-1" />
              <span className="blob blob-2" />
            </div>
            <div className="header-top">
              <img src="/logo-campur-sari.png" alt="Logo Campur Sari" className="header-logo" />
              <div className="header-brand">
                {namaToko}
                <small>Campur Sari · Rp2.000/pcs</small>
              </div>
              <div className="header-actions">
                <button
                  className="header-bell"
                  aria-label="Notifikasi"
                  onClick={() => showToast('Belum ada notifikasi baru.')}
                >
                  <IconBell size={20} color="#fff" />
                </button>
                <button
                  className="header-dots"
                  aria-label="Informasi"
                  aria-expanded={infoBuka}
                  onClick={() => setInfoBuka((v) => !v)}
                >
                  ⋮
                </button>
                {infoBuka && (
                  <>
                    <div className="info-overlay" onClick={() => setInfoBuka(false)} />
                    <div className="info-menu" role="dialog" aria-label="Informasi">
                      <h3>
                        Informasi
                        <button
                          className="info-close"
                          aria-label="Tutup informasi"
                          onClick={() => setInfoBuka(false)}
                        >
                          ✕
                        </button>
                      </h3>
                      <div className="info-app">{namaToko}</div>
                      <p>
                        Aplikasi jualan tahu bakso (Campur Sari) — pesan tahu bakso,
                        top up saldo, dan lacak riwayat pesanan. Tanpa login.
                      </p>
                      <div className="info-meta">
                        Versi 1.0
                        <br />
                        Dibuat oleh Nggu You (Bagus Alfiansyah)
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
            <p className="header-greet">{sapaan()}, Bos!</p>
            <h1 className="header-name">Mau pesan tahu bakso apa hari ini?</h1>
            <div className="header-loc">
              <IconPin size={15} color="#fff" />
              {alamatToko}
            </div>
          </header>

          {/* ===== Kartu saldo ===== */}
          <div className="balance-card">
            <div className="balance-icon">
              <IconWallet size={24} color="#00AA13" />
            </div>
            <div>
              <div className="balance-label">Saldo Tahu Bakso</div>
              <div className="balance-amount">{formatIDR(saldo)}</div>
            </div>
            <button className="btn-topup" onClick={() => setModal('topup')}>
              Top Up
            </button>
          </div>

          {/* ===== Search ===== */}
          <div className="search-wrap">
            <IconSearch size={19} color="#757575" />
            <input
              type="text"
              placeholder="Cari menu, misal Taso Mercon..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* ===== Banner install PWA ===== */}
          {installEvt && !installTutup && (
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

          {/* ===== Poster promo ===== */}
          <div className="poster-banner">
            <img src="/poster-tahu-bakso-paang.jpg" alt="Promo Tahu Bakso Paang — Kemasan Vakum" />
          </div>

          {/* ===== Menu cepat ===== */}
          <h2 className="section-title" style={{ animationDelay: '0.3s' }}>Menu Cepat</h2>
          <div className="quick-grid">
            {menuCepat.map((m, i) => (
              <button
                key={m.label}
                className="quick-item"
                style={{ animationDelay: `${i * 70}ms` }}
                onClick={m.aksi}
              >
                <span className={`quick-icon ${m.cls}`}>{m.ikon}</span>
                {m.label}
              </button>
            ))}
          </div>

          {/* ===== Menu ===== */}
          <h2 className="section-title" style={{ animationDelay: '0.42s' }}>Beli Tahu Bakso</h2>
          {errFb ? (
            <div className="empty-search">{errFb}</div>
          ) : !ready ? (
            <div className="empty-search">Memuat menu...</div>
          ) : menuTampil.length === 0 ? (
            <div className="empty-search">
              Menu &quot;{search}&quot; tidak ditemukan.
              <br />
              Coba kata kunci lain, misal Taso Mercon.
            </div>
          ) : (
            <div className="menu-grid">
              {menuTampil.map((m, i) => {
                const stok = Number(m.stok || 0);
                const habis = stok < 1;
                const tipis = !habis && stok <= 10;
                return (
                  <div
                    key={m.id}
                    className="menu-card"
                    style={{ animationDelay: `${0.3 + i * 0.08}s` }}
                  >
                    <div className="menu-photo">
                      <img src={m.foto || '/menu/taso-keju.jpg'} alt={m.nama} loading="lazy" />
                      {m.baru && <span className="menu-badge baru">Baru</span>}
                      {!m.baru && m.populer && <span className="menu-badge">Populer</span>}
                    </div>
                    <div className="menu-body">
                      <div className="menu-name">{m.nama}</div>
                      <div className="menu-desc">{m.deskripsi || ''}</div>
                      <div className="menu-price-row">
                        <b>{formatIDR(m.harga)}</b>
                        <span>/{m.satuan || 'pcs'}</span>
                      </div>
                      <div className={`menu-stock${tipis ? ' low' : ''}`}>
                        Stok: {stok} {m.satuan || 'pcs'}
                        {tipis ? ' · Segera habis' : ''}
                      </div>
                      <button
                        className="menu-buy"
                        disabled={habis}
                        onClick={() => bukaSheet(m.id)}
                      >
                        {habis ? 'Stok Habis' : 'Beli'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="price-note">
            Harga dapat berubah sewaktu-waktu.
          </p>
        </div>
      )}

      {tab === 'riwayat' && (
        <div className="tab-fade">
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
                      <div className="history-pump green">
                        <IconBowl size={20} />
                      </div>
                      <div>
                        <b>{it.nama || '-'}</b>
                        <small>
                          {it.qty || 0} {it.satuan || 'pcs'}
                          {it.kemasan ? ' · ' + it.kemasan : ''} · {labelBayar(o.pembayaran)}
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
          <div className="page-head">
            <h1>Akun Saya</h1>
            <p>Kelola saldo dan info warung Tahu Bakso Paang.</p>
          </div>

          <div className="profile-card">
            <img src="/logo-campur-sari.png" alt="Logo Campur Sari" />
            <div>
              <b>{namaToko}</b>
              <small>Campur Sari · Purworejo</small>
            </div>
          </div>

          <div className="account-card">
            <h3>Saldo Saya</h3>
            <p className="hint">Saldo dipakai untuk pembayaran lewat Saldo Tahu Bakso.</p>
            <div className="saldo-row">
              <b>{formatIDR(saldo)}</b>
              <button className="btn-topup" onClick={() => setModal('topup')}>
                Top Up
              </button>
            </div>
          </div>

          <div className="account-card">
            <h3>WhatsApp Penjual</h3>
            <p className="hint">Pesanan kamu akan diteruskan ke nomor ini via WhatsApp.</p>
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
            <div className="info-list">
              <div>
                <span>Nama aplikasi: </span>
                {namaToko}
              </div>
              <div>
                <span>Versi: </span>1.0.0
              </div>
              <div>
                <span>Produk: </span>Tahu bakso isi 4, Rp2.000/pcs
              </div>
              <div>
                <span>Harga: </span>dapat berubah sewaktu-waktu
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
          onClick={() => setTab('beranda')}
        >
          <IconHome size={22} />
          Beranda
        </button>
        <button
          className={`nav-item${tab === 'riwayat' ? ' active' : ''}`}
          onClick={() => setTab('riwayat')}
        >
          <IconHistory size={22} />
          Riwayat
        </button>
        <button
          className={`nav-item${tab === 'akun' ? ' active' : ''}`}
          onClick={() => setTab('akun')}
        >
          <IconUser size={22} />
          Akun
        </button>
      </nav>

      {/* ===== Bottom sheet pemesanan ===== */}
      {sheetMenu && menuAktif && (
        <div className="sheet-overlay" onClick={tutupSheet}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            {sukses ? (
              <div className="success-wrap">
                <svg className="check-circle" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="46" />
                  <path d="M31 51l13 13 25-28" />
                </svg>
                <h3 className="success-title">Pesanan Berhasil!</h3>
                <p className="success-sub">
                  Terima kasih, pesanan kamu sudah kami terima.
                </p>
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
                    <b>{labelBayar(sukses.pembayaran)}</b>
                  </div>
                  <div className="receipt-row">
                    <span>Nama</span>
                    <b>{sukses.pelanggan}</b>
                  </div>
                  <div className="receipt-row">
                    <span>Waktu</span>
                    <b>{formatTanggal(sukses.tanggalISO)}</b>
                  </div>
                  <div className="receipt-row total">
                    <span>Total bayar</span>
                    <b>{formatIDR(sukses.total)}</b>
                  </div>
                </div>
                <button
                  className="btn-confirm"
                  onClick={() => {
                    tutupSheet();
                    setTab('riwayat');
                  }}
                >
                  Lihat Riwayat
                </button>
                <button
                  className="btn-wa"
                  onClick={() => window.open(linkWA(sukses), '_blank')}
                >
                  Kirim via WhatsApp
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

                <div className="total-box">
                  <span>Total harga</span>
                  <b>{formatIDR(totalHarga)}</b>
                </div>

                <p className="pay-title">Pilih Pembayaran</p>
                <div
                  className={`pay-option${bayar === 'saldo' ? ' active' : ''}${
                    saldo < totalHarga ? ' disabled' : ''
                  }`}
                  onClick={() => saldo >= totalHarga && setBayar('saldo')}
                >
                  <div className="pay-icon">
                    <IconWallet size={20} />
                  </div>
                  <div>
                    <b>Saldo Tahu Bakso</b>
                    <small>Saldo kamu: {formatIDR(saldo)}</small>
                  </div>
                  <span className="pay-radio" />
                </div>
                <div
                  className={`pay-option${bayar === 'tunai' ? ' active' : ''}`}
                  onClick={() => setBayar('tunai')}
                >
                  <div className="pay-icon">
                    <IconCash size={20} />
                  </div>
                  <div>
                    <b>Tunai</b>
                    <small>Bayar saat tahu bakso diterima</small>
                  </div>
                  <span className="pay-radio" />
                </div>
                <div
                  className={`pay-option${bayar === 'qris' ? ' active' : ''}`}
                  onClick={() => setBayar('qris')}
                >
                  <div className="pay-icon">
                    <IconQr size={20} />
                  </div>
                  <div>
                    <b>QRIS</b>
                    <small>Scan kode QR saat konfirmasi</small>
                  </div>
                  <span className="pay-radio" />
                </div>

                {errCo && (
                  <p style={{ color: '#c62828', fontSize: 13, margin: '10px 2px 0' }}>{errCo}</p>
                )}

                <button
                  className="btn-confirm"
                  disabled={stokAktif < 1 || memproses}
                  onClick={konfirmasiPesanan}
                >
                  {memproses ? 'Memproses...' : 'Konfirmasi · ' + formatIDR(totalHarga)}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== Modal Top Up ===== */}
      {modal === 'topup' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              Top Up Saldo
              <button className="sheet-close" aria-label="Tutup" onClick={() => setModal(null)}>
                <IconClose size={17} color="#555" />
              </button>
            </div>
            <div className="chip-row">
              {[20000, 50000, 100000, 200000].map((n) => (
                <button
                  key={n}
                  className={`chip${topupNominal === n && !topupCustom ? ' active' : ''}`}
                  onClick={() => {
                    setTopupNominal(n);
                    setTopupCustom('');
                  }}
                >
                  {formatIDR(n)}
                </button>
              ))}
            </div>
            <div className="field" style={{ marginTop: 12 }}>
              <label>Atau nominal lain (Rp)</label>
              <input
                type="number"
                min="10000"
                placeholder="Contoh: 75000"
                value={topupCustom}
                onChange={(e) => setTopupCustom(e.target.value)}
              />
            </div>
            <button className="btn-primary" onClick={konfirmasiTopup}>
              Top Up{' '}
              {formatIDR(topupCustom ? Number(topupCustom) || 0 : topupNominal)}
            </button>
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

      {/* ===== Toast ===== */}
      {toast && <div key={toast.id} className="toast">{toast.pesan}</div>}
    </div>
  );
}
