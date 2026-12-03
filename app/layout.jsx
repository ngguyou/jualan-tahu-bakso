import './globals.css';

export const metadata = {
  title: 'Tahu Bakso Paang — Jualan Tahu Bakso',
  description: 'Tahu Bakso Paang (Campur Sari) — Tahu bakso isi 4, Rp2.000/pcs. Bisa satuan, bisa kemasan vakum. Pesan cepat, bayar saldo / tunai / QRIS.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
};

export const viewport = {
  themeColor: '#00AA13',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <meta name="theme-color" content="#00AA13" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Tahu Bakso Paang" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="icon" href="/icon-192.png" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
      </head>
      <body>
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function () {
                  navigator.serviceWorker.register('/sw.js').catch(function (e) {
                    console.log('SW gagal didaftarkan:', e);
                  });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
