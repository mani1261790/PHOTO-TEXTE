import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'パスワード再設定 | PHOTO-TEXTE',
  robots: { index: false, follow: false },
  referrer: 'no-referrer'
};

export default function ResetPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
