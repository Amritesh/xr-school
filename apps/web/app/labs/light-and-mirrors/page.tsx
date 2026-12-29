import type { Metadata } from 'next';
import LightAndMirrorsViewer from '@/components/simulations/LightAndMirrorsViewer';

/** Preview for the owner's review, reached only by its address: not yet in the catalogue, search or curriculum. */
export const metadata: Metadata = {
  title: 'Light and Mirrors: preview',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <LightAndMirrorsViewer />;
}
