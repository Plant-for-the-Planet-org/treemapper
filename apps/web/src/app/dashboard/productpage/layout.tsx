import { Suspense } from 'react';
import ProductPageGate from './ProductPageGate';

/**
 * On the dev app and locally anyone can open the product page, signed in or
 * not. The live site still asks for a Plant-for-the-Planet account, because the
 * page is a POC and holds stories that are not approved yet. To publish it
 * there too, delete this check and the gate.
 *
 * Both parts are needed. The dev app is a production build with the mode set to
 * `development`, and a local `.env` may set the mode to `production` to see the
 * live photos.
 */
const OPEN_TO_EVERYONE =
  process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_MODE !== 'production';

export default function ProductPageLayout({ children }: { children: React.ReactNode }) {
  // The pages read the URL with `useSearchParams`, and a build fails without
  // this Suspense, also when the gate is off.
  return (
    <Suspense fallback={null}>
      {OPEN_TO_EVERYONE ? children : <ProductPageGate>{children}</ProductPageGate>}
    </Suspense>
  );
}
