import './style.css';
import type { ReactNode } from 'react';
export const metadata = {
  title: 'Twiggy Genie · Food assistant',
  description: 'Find a meal that fits your tastes and budget.',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
