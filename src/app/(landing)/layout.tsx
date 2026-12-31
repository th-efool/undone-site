import type { PropsWithChildren } from 'react';
import { MotionProvider } from '@/src/client/providers/MotionProvider';

export default function LandingLayout({ children }: Readonly<PropsWithChildren>) {
  return <MotionProvider>{children}</MotionProvider>;
}
