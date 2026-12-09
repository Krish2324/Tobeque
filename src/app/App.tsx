import { useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation, Navigate } from "react-router-dom";
import "../styles/index.css";
import { CanonicalUrl } from "../components/CanonicalUrl/CanonicalUrl";
import { initMetaPixel } from "../lib/metaPixel";
import { useMetaPixelPageView } from "../hooks/useMetaPixelPageView";

import { HomePage } from "../pages/Home/HomePage";
import { CollectionPage } from "../pages/Collection/CollectionPage";
import { ProductDetailPage } from "../pages/ProductDetail/ProductDetailPage";
import { AboutPage } from "../pages/About/AboutPage";
import { ProfilePage } from "../pages/Profile/ProfilePage";
import { StyleJournalPage } from "../pages/StyleJournal/StyleJournalPage";
import { StyleJournalDetailPage } from "../pages/StyleJournalDetail/StyleJournalDetailPage";
import { TermsAndConditionsPage } from "../pages/TermsAndConditions/TermsAndConditionsPage";
import { PrivacyPolicyPage } from "../pages/PrivacyPolicy/PrivacyPolicyPage";
import { CookiePolicyPage } from "../pages/CookiePolicy/CookiePolicyPage";
import { CookieSettingsPage } from "../pages/CookieSettings/CookieSettingsPage";
import { CareerPage } from "../pages/Career/CareerPage";
import { FAQPage } from "../pages/FAQ/FAQPage";
import { ContactPage } from "../pages/Contact/ContactPage";
import { StealTheStylePage } from "../pages/StealTheStyle/StealTheStylePage";
import { RefundRequestPage } from "../pages/RefundRequest/RefundRequestPage";
import { DeleteAccountRequestPage } from "../pages/DeleteAccount/DeleteAccountRequestPage";
import { CartProvider } from "../context/CartContext";
import { AuthProvider } from "../context/AuthContext";
import { CurrencyProvider } from "../context/CurrencyContext";
import { CartDrawer } from "../components/CartDrawer/CartDrawer";
import { CheckoutPage } from "../pages/Checkout/CheckoutPage";
import { CartPage } from "../pages/Cart/CartPage";
import { OtpLoginModal } from "../components/OtpLoginModal/OtpLoginModal";
import { NotFoundPage } from "../pages/NotFound/NotFoundPage";
import { EventRegistrationPage } from "../pages/EventRegistration/EventRegistrationPage";
import { KrishAdminPage } from "../pages/KrishAdmin/KrishAdminPage";

// Initialize Meta Pixel once at module load time (before first render)
initMetaPixel();

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

/** Tracks PageView on every storefront route change via Meta Pixel */
function MetaPixelPageTracker() {
  useMetaPixelPageView();
  return null;
}

function StorefrontShellWidgets() {
  const { pathname } = useLocation();
  if (pathname === '/event-registration' || pathname === '/krish-admin') return null;
  return (
    <>
      <MetaPixelPageTracker />
      <CanonicalUrl />
      <CartDrawer />
      {/* OTP Login Modal lives at root so it can appear from any page */}
      <OtpLoginModal />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CurrencyProvider>
          <CartProvider>
            <ScrollToTop />
            <Routes>
              <Route path="/" element={<HomePage />} />

              {/* Legacy URL Redirections (Placed BEFORE dynamic routes so exact paths match first) */}
              <Route path="/fashion-for-teens-trendy-styles-every-teen-girl-should-try" element={<Navigate to="/blogs/clothing-for-teens-stylish-outfit-ideas" replace />} />
              <Route path="/fashion-for-teens-trendy-styles-every-teen-girl-should-try/" element={<Navigate to="/blogs/clothing-for-teens-stylish-outfit-ideas" replace />} />
              <Route path="/blogs/fashion-for-teens-trendy-styles-every-teen-girl-should-try" element={<Navigate to="/blogs/clothing-for-teens-stylish-outfit-ideas" replace />} />
              <Route path="/blogs/fashion-for-teens-trendy-styles-every-teen-girl-should-try/" element={<Navigate to="/blogs/clothing-for-teens-stylish-outfit-ideas" replace />} />
              <Route path="/product-category/fashion-for-teens" element={<Navigate to="/product-category/new-in" replace />} />
              <Route path="/product-category/fashion-for-teens/" element={<Navigate to="/product-category/new-in" replace />} />

              <Route path="/collection" element={<CollectionPage />} />
              <Route path="/product-category/:categorySlug" element={<CollectionPage />} />
              <Route path="/product-category/:categorySlug/:productSlug" element={<ProductDetailPage />} />
              <Route path="/about-tobeque" element={<AboutPage />} />
              <Route path="/about" element={<Navigate to="/about-tobeque" replace />} />
              <Route path="/about-us" element={<Navigate to="/about-tobeque" replace />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/blogs" element={<StyleJournalPage />} />
              <Route path="/blogs/:id" element={<StyleJournalDetailPage />} />
              <Route path="/style-journal" element={<Navigate to="/blogs" replace />} />
              <Route path="/style-journal/:id" element={<Navigate to="/blogs" replace />} />
              <Route path="/journal" element={<Navigate to="/blogs" replace />} />
              <Route path="/journal/:id" element={<Navigate to="/blogs" replace />} />
              <Route path="/terms-and-conditions" element={<TermsAndConditionsPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/cookie-policy" element={<CookiePolicyPage />} />
              <Route path="/cookie-settings" element={<CookieSettingsPage />} />
              <Route path="/career" element={<CareerPage />} />
              <Route path="/faq" element={<FAQPage />} />
              <Route path="/steal-the-style" element={<StealTheStylePage />} />
              <Route path="/refund-request" element={<RefundRequestPage />} />
              <Route path="/delete-account" element={<DeleteAccountRequestPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/event-registration" element={<EventRegistrationPage />} />
              <Route path="/krish-admin" element={<KrishAdminPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            <StorefrontShellWidgets />
          </CartProvider>
        </CurrencyProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
