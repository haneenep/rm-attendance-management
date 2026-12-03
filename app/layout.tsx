import './globals.css';
export const metadata = {
  title: 'Attendance Management',
  icons: {
    icon: '/logo/NISM%20%26%20RM%20NEW%20ICON.png',
    apple: '/logo/NISM%20%26%20RM%20NEW%20ICON.png',
  },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
