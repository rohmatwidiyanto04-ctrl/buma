import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'BUMA – Badan Usaha Milik Al I’tisham',
  description: 'Pencatatan keuangan unit usaha Al I’tisham',
  icons: { icon: '/logo.png' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0B4F1C' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
