import type { Viewport } from 'next';
import '@/features/marketing/marketing.css';

export const viewport: Viewport = { themeColor: '#ffffff', colorScheme: 'light' };

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return children;
}
