import './style.css';
import type { ReactNode } from 'react';
export const metadata = {
  title: 'Twiggy Genie Â· Food assistant',
  description: 'Find a meal that fits your tastes and budget.',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `
          let theme;
          try { theme = localStorage.getItem('twiggy-theme'); } catch {}
          document.documentElement.dataset.theme = theme === 'dark' || theme === 'light'
            ? theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        ` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
