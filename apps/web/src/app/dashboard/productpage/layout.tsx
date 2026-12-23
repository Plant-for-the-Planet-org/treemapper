import { Suspense } from 'react';
import ProductPageGate from './ProductPageGate';

// Internal preview of the TreeMapper product page and its feature pages. They
// are still a POC, so they live here behind a Plant-for-the-Planet sign-in
// instead of at /login, which keeps serving the real login screen.
export default function ProductPageLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <ProductPageGate>{children}</ProductPageGate>
    </Suspense>
  );
}
