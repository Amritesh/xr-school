import type { Metadata } from 'next';
import CombustionLabViewer from '@/components/simulations/CombustionLabViewer';

export const metadata: Metadata = {
  title: 'Combustion and Flame — The Mystery of the Dancing Flame',
  description:
    'Grades 6–7 combustion lab: find fuel, oxygen and heat, take apart the fire triangle, explore the zones of a candle flame, compare complete and incomplete combustion, and practise fire safety.',
};

export default function CombustionLabPage() {
  return <CombustionLabViewer />;
}
