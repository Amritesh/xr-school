import type { Metadata } from 'next';
import TransparencyLabViewer from '@/components/simulations/TransparencyLabViewer';

export const metadata: Metadata = {
  title: 'Light Through Materials — Transparency, Translucency and Opacity',
  description:
    'Grade 6 light lab: look through clear, frosted and opaque sheets, shine a torch through each, and sort everyday things.',
};

export default function TransparencyLabPage() {
  return <TransparencyLabViewer />;
}
