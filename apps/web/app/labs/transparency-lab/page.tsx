import { redirect } from 'next/navigation';

/** The lesson moved to its chapter route; keep old preview links working. */
export default function TransparencyLabPreviewRedirect() {
  redirect('/simulations/c6-ch11-a01-transparency-translucency-and-opacity');
}
