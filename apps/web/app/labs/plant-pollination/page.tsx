import type { Metadata } from 'next';
import PlantPollinationViewer from '@/components/simulations/PlantPollinationViewer';

/** The same chapter as /simulations/pollination, kept for the links and tests that use this address. Search engines are sent to the other one. */
export const metadata: Metadata = {
  title: 'Plant Pollination & Growth Cycle',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PlantPollinationViewer />;
}
