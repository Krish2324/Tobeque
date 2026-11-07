/**
 * useMetaPixelPageView – React hook
 *
 * Call once inside a component that renders inside <BrowserRouter>.
 * Fires PageView on every route change using useLocation().
 */

import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView } from '../lib/metaPixel';

export function useMetaPixelPageView(): void {
  const location = useLocation();

  useEffect(() => {
    trackPageView();
  }, [location.pathname, location.search]);
}
