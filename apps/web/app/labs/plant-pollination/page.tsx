import type { Metadata } from 'next';
import PlantPollinationViewer from '@/components/simulations/PlantPollinationViewer';

/** Preview for the owner's review, reached only by its address: not yet in the catalogue, search or curriculum. */
export const metadata: Metadata = {
  title: 'Plant Pollination & Growth Cycle: preview',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PlantPollinationViewer />;
}
