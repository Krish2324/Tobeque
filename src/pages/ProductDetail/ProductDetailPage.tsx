import React, { useState, useRef, useEffect } from "react";
import { useParams, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { type Product, type ProductColor } from "../../data/products";
import { useProduct, useProducts, resolveImageUrl } from "../../hooks/useProducts";
import api from "../../services/api";
import {
  trackViewContent,
  trackAddToCart,
  trackAddToWishlist,
  generateEventId,
} from "../../lib/metaPixel";

import { ProductCard } from "../../components/ProductCard";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import { QuickViewModal } from "../../components/QuickViewModal/QuickViewModal";
import { ShareModal } from '../../components/ShareModal/ShareModal';
import { Navbar } from "../../components/Navbar/Navbar";
import { Footer } from "../../components/Footer/Footer";
import { NotFoundPage } from "../NotFound/NotFoundPage";
import { useCurrency } from "../../context/CurrencyContext";
import { ImageWithSkeleton } from "../../components/ImageWithSkeleton";

const isVideo = (url: string | undefined) => {
  if (!url) return false;
  return !!url.match(/\.(mp4|webm|ogg|mov)(\?.*)?$/i) || url.includes('/video/upload/');
};

const parseHtmlInput = (html: string | undefined) => {
  if (!html) return '';
  return html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
};

const AutoPlayVideo = ({ src, className }: { src: string; className?: string }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.defaultMuted = true;
      videoRef.current.muted = true;
      videoRef.current.playsInline = true;
      // Force play to bypass mobile browser restrictions when possible
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch(err => console.log('Autoplay prevented:', err));
      }
    }
  }, [src]);

  return (
    <video
      ref={videoRef}
      className={className}
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
    >
      <source src={src} type="video/mp4" />
      Your browser does not support the video tag.
    </video>
  );
};

// Delivery estimate will be fetched from settings

function useDragScroll() {
  const ref = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    
    let isDown = false;
    let isDragging = false;
    let startX = 0;
    let scrollLeft = 0;

    const mouseDown = (e: MouseEvent) => {
      isDown = true;
      isDragging = false;
      el.classList.remove('snap-mandatory', 'snap-x', 'scroll-smooth');
      el.classList.add('select-none', '[&_*]:pointer-events-none');
      el.style.cursor = 'grabbing';
      startX = e.pageX - el.offsetLeft;
      scrollLeft = el.scrollLeft;
    };
    
    const mouseLeave = () => {
      isDown = false;
      el.style.cursor = '';
      el.classList.remove('select-none', '[&_*]:pointer-events-none');
      el.classList.add('snap-mandatory', 'snap-x', 'scroll-smooth');
    };
    
    const mouseUp = () => {
      isDown = false;
      el.style.cursor = '';
      el.classList.remove('select-none', '[&_*]:pointer-events-none');
      el.classList.add('snap-mandatory', 'snap-x', 'scroll-smooth');
    };
    
    const mouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - el.offsetLeft;
      const walk = (x - startX) * 2; 
      if (Math.abs(walk) > 5) {
        isDragging = true;
      }
      el.scrollLeft = scrollLeft - walk;
    };

    const dragStart = (e: DragEvent) => e.preventDefault();
    
    const click = (e: MouseEvent) => {
      if (isDragging) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    el.addEventListener('mousedown', mouseDown);
    el.addEventListener('mouseleave', mouseLeave);
    el.addEventListener('mouseup', mouseUp);
    el.addEventListener('mousemove', mouseMove);
    el.addEventListener('dragstart', dragStart);
    el.addEventListener('click', click, true); // Intercept during capture phase

    return () => {
      el.removeEventListener('mousedown', mouseDown);
      el.removeEventListener('mouseleave', mouseLeave);
      el.removeEventListener('mouseup', mouseUp);
      el.removeEventListener('mousemove', mouseMove);
      el.removeEventListener('dragstart', dragStart);
      el.removeEventListener('click', click, true);
    };
  }, []);

  return ref;
}

export function ProductDetailPage() {
  const { categorySlug, productSlug } = useParams<{ categorySlug?: string; productSlug: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { currencySymbol } = useCurrency();

  const [searchParams] = useSearchParams();
  const colorParam = searchParams.get('color');

  // Fetch specific product from backend
  const { product, loading, error } = useProduct(productSlug);

  // Categories tree for canonical category slug resolution fallback
  const [categoriesTree, setCategoriesTree] = useState<any[]>([]);
  useEffect(() => {
    api.get('/api/categories/public')
      .then(res => {
        if (res.data.success && Array.isArray(res.data.categories)) {
          setCategoriesTree(res.data.categories);
        }
      })
      .catch(() => {});
  }, []);

  const SPECIAL_SLUGS = React.useMemo(() => new Set(['all', 'new-in', 'summer-clothes', 'customisable', 'collaboration', 'steal-the-style']), []);

  const canonicalCategorySlug = React.useMemo(() => {
    if (!categorySlug) return null;
    const lowerSlug = categorySlug.toLowerCase().trim();
    if (SPECIAL_SLUGS.has(lowerSlug)) return null;

    if (product?.categorySlug) {
      return product.categorySlug;
    }

    if (categoriesTree.length > 0) {
      const normalize = (str: string) => str.toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
      const targetNorm = normalize(decodeURIComponent(categorySlug));

      let matchedCat: any = null;
      const dfs = (nodes: any[]) => {
        for (const n of nodes) {
          const nameNorm = normalize(n.name || '');
          const slugNorm = normalize(n.slug || '');
          if (nameNorm === targetNorm || slugNorm === targetNorm) {
            matchedCat = n;
            return;
          }
          if (n.subcategories?.length) dfs(n.subcategories);
          if (matchedCat) return;
        }
        for (const n of nodes) {
          const nameNorm = normalize(n.name || '');
          const slugNorm = normalize(n.slug || '');
          if (targetNorm.length >= 2 && (slugNorm.startsWith(targetNorm) || nameNorm.startsWith(targetNorm) || targetNorm.startsWith(slugNorm))) {
            matchedCat = n;
            return;
          }
          if (n.subcategories?.length) dfs(n.subcategories);
          if (matchedCat) return;
        }
      };
      dfs(categoriesTree);
      if (matchedCat) {
        const rawSlug = matchedCat.slug ? String(matchedCat.slug).replace(/-\d+$/, '') : matchedCat.name;
        return String(rawSlug).toLowerCase().trim().replace(/\s+/g, '-').replace(/[^\w\-]+/g, '').replace(/\-\-+/g, '-');
      }
    }

    return null;
  }, [categorySlug, product, categoriesTree, SPECIAL_SLUGS]);

  useEffect(() => {
    if (loading || !product || !categorySlug || !canonicalCategorySlug) return;
    const lowerSlug = categorySlug.toLowerCase().trim();
    if (SPECIAL_SLUGS.has(lowerSlug)) return;

    if (categorySlug !== canonicalCategorySlug) {
      navigate(`/product-category/${canonicalCategorySlug}/${productSlug}${location.search}`, { replace: true });
    }
  }, [loading, product, categorySlug, productSlug, canonicalCategorySlug, SPECIAL_SLUGS, navigate, location.search]);

  // Fetch related products catalog
  const { products: relatedProducts } = useProducts({ limit: 20, status: 'published' });
  
  // 1. Explicitly selected "Related Products" from Admin
  const explicitStyleItWith = product?.styleItWith || [];
  const explicitIds = new Set(explicitStyleItWith.map(p => p.id));
  
  // 2. Related Category products: Check Admin configured relatedCategories (or fallback to product category)
  const targetCategoryIds = new Set<string>();
  if (product?.relatedCategories && product.relatedCategories.length > 0) {
    product.relatedCategories.forEach(catId => targetCategoryIds.add(String(catId)));
  } else if (product?.category) {
    targetCategoryIds.add(String(product.category));
  }

  const categoryMatchedProducts = relatedProducts.filter(p => {
    if (p.slug === productSlug || p.id === productSlug || explicitIds.has(p.id)) return false;
    if (targetCategoryIds.size === 0) return true;
    const pCat = p.category ? String(p.category) : '';
    return targetCategoryIds.has(pCat);
  });

  const otherProducts = relatedProducts.filter(p => 
    p.slug !== productSlug && p.id !== productSlug && !explicitIds.has(p.id) && !categoryMatchedProducts.some(c => c.id === p.id)
  );

  // 3. Merge: Explicit products first, then products from related category, then general catalog
  const styleItWithProducts = [...explicitStyleItWith, ...categoryMatchedProducts, ...otherProducts].slice(0, 8);
  
  // 4. "You Might Also Like"
  const youMightAlsoLikeProducts = [...categoryMatchedProducts, ...otherProducts].filter(p => !styleItWithProducts.some(s => s.id === p.id)).slice(0, 8);

  // Interactive States
  const [selectedColor, setSelectedColor] = useState<ProductColor>({ name: "DEFAULT", class: "bg-primary" });
  const [selectedSize, setSelectedSize] = useState<string>("S");

  const { addToCart, setIsCartOpen, wishlistItems, addToWishlist, removeFromWishlist } = useCart();
  const { user, isAuthenticated, openLoginModal } = useAuth();
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [buttonText, setButtonText] = useState("ADD TO CART");
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  const isWishlisted = !!(product && wishlistItems?.some(item => (item.id && product.id && String(item.id) === String(product.id)) || item.name === product.name));

  const [isHeartPopping, setIsHeartPopping] = useState(false);

  const handleToggleWishlist = () => {
    if (!product) return;
    setIsHeartPopping(true);
    setTimeout(() => setIsHeartPopping(false), 400);

    if (isWishlisted) {
      removeFromWishlist(product.id);
    } else {
      addToWishlist(product);
      // -- Meta Pixel: AddToWishlist ------------------------------------------
      const priceNum = parseFloat(String(product.price || '0').replace(/[^0-9.-]+/g, '')) || 0;
      trackAddToWishlist({
        content_ids: [String(product.id)],
        content_name: product.name,
        content_type: 'product',
        value: priceNum,
        currency: 'INR',
        eventID: generateEventId(),
      });
    }
  };

  const currentVariant = React.useMemo(() => {
    if (!product?.rawVariants) return null;
    return product.rawVariants.find(v => {
      const vColorKey = Object.keys(v).find(k => k.toLowerCase() === 'color');
      const vSizeKey = Object.keys(v).find(k => k.toLowerCase() === 'size');
      
      const matchesColor = !vColorKey || !selectedColor || selectedColor.name === "DEFAULT" || 
        String(v[vColorKey]).trim().toLowerCase() === selectedColor.name.toLowerCase();
        
      const matchesSize = !vSizeKey || !selectedSize || 
        String(v[vSizeKey]).trim().toLowerCase() === selectedSize.toLowerCase();
        
      return matchesColor && matchesSize;
    });
  }, [product, selectedColor, selectedSize]);

  const displayPrice = currentVariant && currentVariant.price !== undefined && currentVariant.price !== null && currentVariant.price !== ''
    ? `${currencySymbol}${Number(currentVariant.price).toFixed(2)}` 
    : product?.price;

  const displaySku = React.useMemo(() => {
    if (currentVariant && currentVariant.sku && String(currentVariant.sku).trim() !== '') {
      return String(currentVariant.sku).trim();
    }
    if (product?.sku && String(product.sku).trim() !== '') {
      return String(product.sku).trim();
    }
    return '';
  }, [currentVariant, product]);

  const isOutOfStock = currentVariant && currentVariant.stock !== undefined && currentVariant.stock !== null && currentVariant.stock !== '' && Number(currentVariant.stock) <= 0;

  // Modal states
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [isAskQuestionOpen, setIsAskQuestionOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  // Unified zoom state: scale + pan offset in px (from centre of viewport)
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomPan, setZoomPan] = useState({ x: 0, y: 0 });

  // Touch refs
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const pinchMidRef = useRef<{ x: number; y: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; touchX: number; touchY: number } | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const lastTapPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastTouchTimeRef = useRef<number>(0);
  const doubleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStartX = useRef<number | null>(null);
  const wasPinchingRef = useRef<boolean>(false);

  // Mouse drag-pan state (desktop, when zoomed)
  const mouseDownRef = useRef<{ panX: number; panY: number; mouseX: number; mouseY: number } | null>(null);
  const isDraggingRef = useRef(false);

  const resetZoomState = () => {
    setZoomScale(1);
    setZoomPan({ x: 0, y: 0 });
    pinchStartDistRef.current = null;
    panStartRef.current = null;
    mouseDownRef.current = null;
    isDraggingRef.current = false;
  };

  const closeZoomModal = () => {
    setZoomedImage(null);
    resetZoomState();
  };

  const handleGalleryClick = (img: string) => {
    if (isVideo(img)) return;

    // Single click/tap opens full-screen modal focused view at normal 1x scale
    setZoomedImage(img);
    resetZoomState();
  };
  const [askName, setAskName] = useState('');
  const [askEmail, setAskEmail] = useState('');
  const [askMessage, setAskMessage] = useState('');
  const [askSubmitted, setAskSubmitted] = useState(false);
  const [isSubmittingAsk, setIsSubmittingAsk] = useState(false);
  const [askError, setAskError] = useState('');
  const [deliveryEstimate, setDeliveryEstimate] = useState<string>('');
  const [globalShippingReturns, setGlobalShippingReturns] = useState<string>('Orders are processed within 1-2 business days. Returns accepted within 14 days of delivery.');
  const [standardSizeGuideImage, setStandardSizeGuideImage] = useState<string>('');
  
  // Random Viewer Count
  const [viewers] = useState(() => Math.floor(Math.random() * 40) + 10);

  // Mobile Gallery Scroll State
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const handleGalleryScroll = () => {
    if (galleryScrollRef.current) {
      const scrollPosition = galleryScrollRef.current.scrollLeft;
      const width = galleryScrollRef.current.clientWidth;
      const currentIndex = Math.round(scrollPosition / width);
      setActiveImageIndex(currentIndex);
    }
  };

  useEffect(() => {
    api.get('/api/settings/public')
      .then(res => {
        const min = parseInt(res.data.settings?.deliveryEstimateMin || '3', 10);
        const max = parseInt(res.data.settings?.deliveryEstimateMax || '5', 10);
        const now = new Date();
        const from = new Date(now); from.setDate(now.getDate() + min);
        const to = new Date(now); to.setDate(now.getDate() + max);
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const fmt = (d: Date) => `${d.getDate()} ${months[d.getMonth()]}`;
        if (res.data.settings?.shippingReturnsText) {
          setGlobalShippingReturns(res.data.settings.shippingReturnsText);
        }
        if (res.data.settings?.standardSizeGuideImage) {
          setStandardSizeGuideImage(res.data.settings.standardSizeGuideImage);
        }
        setDeliveryEstimate(`${fmt(from)} - ${fmt(to)}, ${to.getFullYear()}`);
      })
      .catch(() => {
        const now = new Date();
        const from = new Date(now); from.setDate(now.getDate() + 3);
        const to = new Date(now); to.setDate(now.getDate() + 5);
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const fmt = (d: Date) => `${d.getDate()} ${months[d.getMonth()]}`;
        setDeliveryEstimate(`${fmt(from)} - ${fmt(to)}, ${to.getFullYear()}`);
      });
  }, []);

  // -- Meta Pixel: ViewContent -------------------------------------------------
  useEffect(() => {
    if (!product) return;
    const priceNum = parseFloat(String(product.price || '0').replace(/[^0-9.-]+/g, '')) || 0;
    trackViewContent({
      content_ids: [String(product.id)],
      content_name: product.name,
      content_type: 'product',
      value: priceNum,
      currency: 'INR',
      eventID: generateEventId(),
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  // Dynamic Head SEO Metadata Management
  useEffect(() => {
    if (!product) return;

    // Helper function for dynamic meta tag injection (Twitter & OG)
    const setMetaTag = (attrName: string, attrVal: string, content: string) => {
      const canonicalAttr = attrVal.startsWith('og:') ? 'property' : (attrVal.startsWith('twitter:') ? 'name' : attrName);
      const tags = document.querySelectorAll(`meta[name="${attrVal}"], meta[property="${attrVal}"]`);

      if (tags.length === 0) {
        const tag = document.createElement('meta');
        tag.setAttribute(canonicalAttr, attrVal);
        tag.setAttribute('content', content);
        document.head.appendChild(tag);
        return tag;
      } else {
        tags.forEach((tag, idx) => {
          if (idx === 0) {
            tag.setAttribute(canonicalAttr, attrVal);
            tag.setAttribute('content', content);
          } else {
            tag.remove();
          }
        });
        return tags[0];
      }
    };

    const injectedTagKeys = new Set<string>();
    const parsedRawMeta: Record<string, string> = {};

    const injectRawMetaSyntax = (syntaxText: string | undefined) => {
      if (!syntaxText || !syntaxText.trim()) return false;
      const metaRegex = /<meta\s+([^>]+)>/gi;
      let match;
      let count = 0;
      while ((match = metaRegex.exec(syntaxText)) !== null) {
        const attrs = match[1];
        const nameMatch = attrs.match(/(?:name|property)\s*=\s*["']?([^"'\s>]+)["']?/i);
        const contentMatch = attrs.match(/content\s*=\s*["']([^"']*)["']|content\s*=\s*([^\s>]+)/i);
        if (nameMatch && (contentMatch?.[1] !== undefined || contentMatch?.[2] !== undefined)) {
          const tagName = nameMatch[1].trim();
          const contentVal = (contentMatch[1] !== undefined ? contentMatch[1] : contentMatch[2]).trim();
          const attrName = attrs.toLowerCase().includes('property=') ? 'property' : 'name';
          setMetaTag(attrName, tagName, contentVal);
          injectedTagKeys.add(tagName.toLowerCase());
          parsedRawMeta[tagName.toLowerCase()] = contentVal;
          count++;
        }
      }
      return count > 0;
    };

    const toAbsoluteUrl = (url: string | undefined): string => {
      if (!url) return `${window.location.origin}/2bq Logo2.png`;
      if (url.startsWith('http://') || url.startsWith('https://')) return url;
      return `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;
    };

    // Inject raw custom OG & Twitter syntax if provided first
    injectRawMetaSyntax((product as any)?.ogMeta);
    injectRawMetaSyntax((product as any)?.twitterMeta);

    const titleText = parsedRawMeta['og:title'] || parsedRawMeta['twitter:title'] || parsedRawMeta['title'] || product.seoTitle || product.ogTitle || product.twitterTitle || `${product.name} | Tobeque`;
    document.title = titleText;

    const descText = parsedRawMeta['og:description'] || parsedRawMeta['twitter:description'] || parsedRawMeta['description'] || product.seoDescription || product.ogDescription || product.twitterDescription || product.description || product.name;

    setMetaTag('name', 'description', descText);

    if (product.seoKeywords) {
      setMetaTag('name', 'keywords', product.seoKeywords);
    } else if (parsedRawMeta['keywords']) {
      setMetaTag('name', 'keywords', parsedRawMeta['keywords']);
    }

    // Open Graph (OG) Meta Tags - Fallback for any un-injected tag
    if (!injectedTagKeys.has('og:title')) {
      setMetaTag('property', 'og:title', product.ogTitle || titleText);
    }
    if (!injectedTagKeys.has('og:description')) {
      setMetaTag('property', 'og:description', product.ogDescription || descText);
    }
    if (!injectedTagKeys.has('og:image')) {
      setMetaTag('property', 'og:image', toAbsoluteUrl(product.ogImage || product.imageSrc));
    }
    if (!injectedTagKeys.has('og:url')) {
      setMetaTag('property', 'og:url', window.location.href);
    }
    if (!injectedTagKeys.has('og:type')) {
      setMetaTag('property', 'og:type', product.ogType || 'product');
    }

    // Twitter Card Meta Tags - Fallback for any un-injected tag
    if (!injectedTagKeys.has('twitter:card')) {
      setMetaTag('name', 'twitter:card', product.twitterCard || 'summary_large_image');
    }
    if (!injectedTagKeys.has('twitter:title')) {
      setMetaTag('name', 'twitter:title', product.twitterTitle || titleText);
    }
    if (!injectedTagKeys.has('twitter:description')) {
      setMetaTag('name', 'twitter:description', product.twitterDescription || descText);
    }
    if (!injectedTagKeys.has('twitter:image')) {
      setMetaTag('name', 'twitter:image', toAbsoluteUrl(product.twitterImage || product.imageSrc));
    }

    // JSON-LD Structured Data Schema Injection
    let scriptTag = document.getElementById('product-schema-jsonld') as HTMLScriptElement | null;
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.id = 'product-schema-jsonld';
      scriptTag.setAttribute('type', 'application/ld+json');
      document.head.appendChild(scriptTag);
    }

    if (product.seoSchema) {
      scriptTag.textContent = product.seoSchema;
    } else {
      const defaultSchema = {
        "@context": "https://schema.org/",
        "@type": "Product",
        "name": product.name,
        "image": product.galleryImages || [product.imageSrc],
        "description": product.description || product.name,
        "sku": product.sku || product.id,
        "offers": {
          "@type": "Offer",
          "priceCurrency": "INR",
          "price": product.price ? String(product.price).replace(/[^0-9.]/g, '') : "0",
          "availability": "https://schema.org/InStock"
        }
      };
      scriptTag.textContent = JSON.stringify(defaultSchema);
    }

    return () => {
      if (scriptTag) scriptTag.remove();
    };
  }, [product]);

  // Carousel scroll refs
  const styleItCarouselRef = useDragScroll();
  const likeCarouselRef = useDragScroll();
  const galleryScrollRef = useDragScroll();

  // Sync state if product route changes
  useEffect(() => {
    if (product) {
      if (product.detailedColors && product.detailedColors.length > 0) {
        if (colorParam) {
          const matched = product.detailedColors.find(
            c => c.name.toLowerCase().trim() === colorParam.toLowerCase().trim()
          );
          setSelectedColor(matched || product.detailedColors[0]);
        } else {
          // Find color of the primary main image
          const primaryImgColor = product.galleryImageObjects?.find(img => img.color)?.color;
          let defaultColorObj = product.detailedColors[0];
          if (primaryImgColor) {
            const matchedPrimaryColor = product.detailedColors.find(
              c => c.name.toLowerCase().trim() === primaryImgColor.toLowerCase().trim()
            );
            if (matchedPrimaryColor) {
              defaultColorObj = matchedPrimaryColor;
            }
          }
          setSelectedColor(defaultColorObj);
        }
      } else {
        setSelectedColor({ name: colorParam || "DEFAULT", class: product.colors?.[0] || "bg-primary" });
      }
      if (product.sizes && product.sizes.length > 0) {
        setSelectedSize(product.sizes[0]);
      } else {
        setSelectedSize("S");
      }
    }
  }, [product, user, colorParam]);

  // Derived state for gallery images based on selected color
  const displayedImages = React.useMemo(() => {
    if (!product) return [];
    
    const primaryImg = product.imageSrc;
    const hoverImg = product.hoverImageSrc;
    
    // If no galleryImageObjects exist, fallback to general gallery images
    if (!product.galleryImageObjects || product.galleryImageObjects.length === 0) {
      if (product.galleryImages && product.galleryImages.length > 0) {
        return product.galleryImages.filter(Boolean);
      }
      return hoverImg && hoverImg !== primaryImg 
        ? [primaryImg, hoverImg].filter(Boolean) 
        : [primaryImg].filter(Boolean);
    }

    const currentSelectedColorName = selectedColor && selectedColor.name ? selectedColor.name.toLowerCase().trim() : '';

    // Filter images tagged with the selected color
    const colorMatches: string[] = [];
    
    product.galleryImageObjects.forEach((imgObj) => {
      if (!imgObj.url) return;
      const imgColor = (imgObj.color || '').toLowerCase().trim();
      
      if (imgColor && currentSelectedColorName && currentSelectedColorName !== 'default') {
        if (imgColor === currentSelectedColorName) {
          if (!colorMatches.includes(imgObj.url)) {
            colorMatches.push(imgObj.url);
          }
        }
      }
    });

    // If color-specific images exist for the selected color,
    // only prepend the admin primary thumbnail if:
    //  1. It has no color tag (belongs to all colors — always show it), OR
    //  2. Its color tag matches the currently selected color
    // This prevents e.g. the "Green" primary thumbnail from showing when "Yellow" is selected.
    if (colorMatches.length > 0) {
      const primaryColorTag = (product.galleryImageObjects[0]?.color || '').toLowerCase().trim();
      const shouldPrepend = primaryImg &&
        !colorMatches.includes(primaryImg) &&
        (!primaryColorTag || 
          primaryColorTag === currentSelectedColorName);
      return shouldPrepend ? [primaryImg, ...colorMatches] : colorMatches;
    }

    // Fallback: If no images are tagged with this color, show all gallery images
    if (product.galleryImages && product.galleryImages.length > 0) {
      return product.galleryImages.filter(Boolean);
    }
    return [primaryImg].filter(Boolean);
  }, [product, selectedColor]);

  // Reset gallery scroll index when selected color changes
  useEffect(() => {
    setActiveImageIndex(0);
    if (galleryScrollRef.current) {
      galleryScrollRef.current.scrollLeft = 0;
    }
  }, [selectedColor]);

  // Add primary product to bag
  const handleAddToBag = () => {
    if (!product) return;
    setIsAdding(true);
    setButtonText("ADDING...");

    setTimeout(() => {
      const cartImage = displayedImages.find(img => !img.match(/\.(mp4|webm|ogg)$/i)) || displayedImages[0] || product.imageSrc;
      const newItem = {
        id: product.id as string,
        sku: product.sku,
        category: product.category,
        name: product.name,
        price: displayPrice || product.price,
        imageSrc: cartImage,
        selectedSize: selectedSize,
        selectedColor: selectedColor.name,
        quantity: quantity,
        taxRate: product.taxRate || 0
      };

      addToCart(newItem);

      // -- Meta Pixel: AddToCart -----------------------------------------------
      trackAddToCart({
        content_ids: [String(product.id)],
        content_name: product.name,
        content_type: 'product',
        value: (parseFloat(String(displayPrice || product.price || '0').replace(/[^0-9.-]+/g, '')) || 0) * quantity,
        currency: 'INR',
        num_items: quantity,
        eventID: generateEventId(),
      });

      setIsAdding(false);
      setButtonText("ADDED ✓");

      // Slide open the cart drawer for premium interactive feedback
      setTimeout(() => {
        setIsCartOpen(true);
        setButtonText("ADD TO CART");
      }, 800);
    }, 600);
  };

  // Add accessory/carousel products instantly to bag
  const handleQuickAdd = (e: React.MouseEvent, item: any) => {
    e.preventDefault();
    e.stopPropagation();

    const newItem = {
      id: item.id,
      sku: item.sku,
      category: item.category,
      name: item.name,
      price: item.price,
      imageSrc: item.imageSrc,
      selectedSize: "S",
      selectedColor: "DEFAULT",
      quantity: 1
    };

    addToCart(newItem);
    setIsCartOpen(true);
  };

  // Handle Buy It Now: Add to cart immediately and open checkout
  const handleBuyItNow = () => {
    if (!product) return;
    
    const cartImage = displayedImages.find(img => !img.match(/\.(mp4|webm|ogg)$/i)) || displayedImages[0] || product.imageSrc;
    
    const newItem = {
      id: product.id as string,
      sku: product.sku,
      category: product.category,
      name: product.name,
      price: displayPrice || product.price,
      imageSrc: cartImage,
      selectedSize: selectedSize,
      selectedColor: selectedColor.name,
      quantity: quantity,
      taxRate: product.taxRate || 0
    };

    addToCart(newItem);
    
    if (!isAuthenticated) {
      openLoginModal(() => navigate('/checkout'));
    } else {
      navigate('/checkout');
    }
  };

  // Smooth Carousel scroll handlers
  const scrollCarousel = (ref: React.RefObject<HTMLDivElement | null>, direction: "left" | "right") => {
    if (ref.current) {
      const itemWidth = ref.current.firstElementChild?.clientWidth || ref.current.offsetWidth * 0.5;
      const scrollAmt = itemWidth * 2;
      ref.current.scrollBy({ left: direction === "left" ? -scrollAmt : scrollAmt, behavior: "smooth" });
    }
  };

  const handleAskQuestionSubmit = async () => {
    if (!askName || !askEmail || !askMessage) {
      setAskError('Please fill in all fields.');
      return;
    }
    setAskError('');
    setIsSubmittingAsk(true);
    try {
      const response = await api.post('/api/inquiries', {
        productId: product?.id,
        productName: product?.name,
        name: askName,
        email: askEmail,
        message: askMessage
      });
      const data = response.data;
      if (data.success) {
        setAskSubmitted(true);
        setAskName('');
        setAskEmail('');
        setAskMessage('');
      } else {
        setAskError(data.message || 'Failed to submit inquiry.');
      }
    } catch (err) {
      console.error(err);
      setAskError('An error occurred. Please try again later.');
    } finally {
      setIsSubmittingAsk(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-surface-container-lowest min-h-screen flex flex-col">
        <Navbar />
        <div className="flex-grow flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <svg className="animate-spin h-10 w-10 text-primary" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            <p className="text-label-caps font-label-caps text-secondary tracking-widest">LOADING PRODUCT...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return <NotFoundPage />;
  }

  return (
    <div className="bg-surface-container-lowest text-on-surface antialiased selection:bg-primary selection:text-on-primary font-body-md text-body-md min-h-screen flex flex-col">

      {/* TopNavBar */}
      <Navbar onSearchProductSelect={(p) => setQuickViewProduct(p)} />

      {/* Main Content Canvas */}
      <main className="flex-grow w-full">

        {/* Product Detail Section (Split Frame) */}
        <section className="flex flex-col lg:flex-row w-full mb-6 md:mb-8">

          {/* Left: Split Image Gallery */}
          <div className="w-full lg:w-[70%] relative">
            <div
              ref={galleryScrollRef}
              onScroll={handleGalleryScroll}
              className="w-full h-[calc(100svh-64px)] lg:h-auto flex lg:grid lg:grid-cols-2 gap-0 overflow-x-auto lg:overflow-x-visible snap-x snap-mandatory no-scrollbar scroll-smooth"
            >
              {displayedImages.map((img, index) => (
                <div
                  key={`${img}-${index}`}
                  onClick={() => handleGalleryClick(img)}
                  className="snap-center shrink-0 w-full h-full lg:h-auto lg:aspect-[2/3] relative overflow-hidden bg-surface-container cursor-zoom-in group"
                >
                  {isVideo(img) ? (
                    <AutoPlayVideo
                      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                      src={img}
                    />
                  ) : (
                    <ImageWithSkeleton
                      alt={`${product.imageAltTag || product.imageAlt || product.name} detail view ${index + 1}`}
                      wrapperClassName="absolute inset-0"
                      src={img}
                      // First image is always visible — load it with highest priority.
                      // Subsequent images load lazily as user swipes/scrolls.
                      priority={index === 0}
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Pagination Dots for Mobile */}
            {displayedImages.length > 1 && (
              <div className="lg:hidden absolute bottom-6 left-0 right-0 flex justify-center gap-2 z-10 pointer-events-none">
                {displayedImages.map((_, index) => (
                  <div
                    key={index}
                    className={`h-1.5 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.5)] transition-all duration-300 ${
                      activeImageIndex === index ? 'bg-white w-4' : 'bg-white/50 w-1.5'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right: Minimal editorial product info — quiet, refined, secondary to imagery */}
          <div className="w-full lg:w-[30%] flex flex-col pb-6 pt-10 lg:pt-16 px-5 lg:pl-10 lg:pr-6 lg:sticky top-0 self-start gap-0">

            {/* Brand label / category hint */}
            {product.badge && (
              <span className="text-[9px] tracking-[0.2em] uppercase text-secondary font-medium mb-2 block">
                {product.badge}
              </span>
            )}

            {/* Product Name & Wishlist Heart Button */}
            {/* Wishlist Particle Keyframes */}
            <style>{`
              @keyframes wishlistFloatUp {
                0% { opacity: 1; transform: translate(-50%, 0) scale(0.7); }
                60% { opacity: 1; transform: translate(-50%, -20px) scale(1.3); }
                100% { opacity: 0; transform: translate(-50%, -34px) scale(0.9); }
              }
              @keyframes wishlistParticle {
                0% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
                100% { opacity: 0; transform: translate(var(--tx), var(--ty)) scale(0); }
              }
            `}</style>

            {/* Product Name & Wishlist Heart Button */}
            <div className="flex items-start justify-between gap-4 mb-2">
              <h1 className="text-[17px] font-light text-primary leading-snug tracking-[0.01em]">
                {product.name}
              </h1>
              
              <button
                type="button"
                onClick={handleToggleWishlist}
                title={isWishlisted ? "Remove from Wishlist" : "Add to Wishlist"}
                aria-label={isWishlisted ? "Remove from Wishlist" : "Add to Wishlist"}
                className="relative p-1 bg-transparent cursor-pointer shrink-0 group select-none"
              >
                {/* Main Heart Icon with Elastic Spring & Rotation */}
                <span 
                  className={`material-symbols-outlined text-[19px] block transition-all duration-300 transform ${
                    isWishlisted 
                      ? 'text-red-500 drop-shadow-[0_2px_10px_rgba(239,68,68,0.5)]' 
                      : 'text-secondary/60 group-hover:text-red-500 group-hover:scale-110'
                  } ${isHeartPopping ? 'scale-[1.45] -rotate-12' : 'scale-100 rotate-0'}`}
                  style={{ fontVariationSettings: isWishlisted ? "'FILL' 1" : "'FILL' 0" }}
                >
                  favorite
                </span>

                {/* Micro Sparkle Explosion & Floating Heart Animation */}
                {isHeartPopping && (
                  <>
                    {/* Floating Mini Heart */}
                    <span 
                      className="absolute top-0 left-1/2 text-red-500 pointer-events-none z-10"
                      style={{ animation: 'wishlistFloatUp 0.65s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards' }}
                    >
                      <span className="material-symbols-outlined text-[15px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                        favorite
                      </span>
                    </span>

                    {/* Radial Particle Explosion */}
                    {[
                      { tx: '0px', ty: '-24px', color: 'bg-rose-500' },
                      { tx: '17px', ty: '-17px', color: 'bg-pink-400' },
                      { tx: '24px', ty: '0px', color: 'bg-red-500' },
                      { tx: '17px', ty: '17px', color: 'bg-rose-400' },
                      { tx: '0px', ty: '24px', color: 'bg-pink-500' },
                      { tx: '-17px', ty: '17px', color: 'bg-red-400' },
                      { tx: '-24px', ty: '0px', color: 'bg-rose-500' },
                      { tx: '-17px', ty: '-17px', color: 'bg-pink-400' },
                    ].map((p, idx) => (
                      <span
                        key={idx}
                        className={`absolute top-1/2 left-1/2 w-1.5 h-1.5 rounded-full ${p.color} pointer-events-none shadow-sm`}
                        style={{
                          animation: 'wishlistParticle 0.55s ease-out forwards',
                          '--tx': p.tx,
                          '--ty': p.ty,
                        } as React.CSSProperties}
                      />
                    ))}
                  </>
                )}
              </button>
            </div>

            {/* Price Row — compact */}
            <div className="flex items-baseline gap-2 mb-3">
              <span className="text-sm font-medium text-primary">{displayPrice}</span>
              {product.originalPrice && (
                <span className="text-xs text-secondary/60 line-through">{product.originalPrice}</span>
              )}
            </div>

            {/* Live Viewer Count */}
            <div className="flex items-center gap-1.5 mb-4 text-[10px] text-secondary/70 tracking-wide">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-primary">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
              <span>
                <span className="font-medium">{viewers}</span> people are viewing this right now
              </span>
            </div>

            {/* Thin divider */}
            <div className="w-8 h-px bg-outline-variant mb-4" />

            {/* Size Selection & Size Guide — compact, minimal */}
            {(() => {
              const hasSizes = product.sizes && product.sizes.length > 0;
              const hasSizeGuide = product.sizeChart ? product.sizeChart.disabled !== true : false;

              if (!hasSizes && !hasSizeGuide) return null;

              return (
                <div className="mb-4">
                  <div className="flex justify-between items-center mb-2.5">
                    <span className="text-[10px] tracking-[0.15em] uppercase text-secondary font-medium">
                      {hasSizes ? "Size" : "Size Guide"}
                    </span>
                    {hasSizeGuide && (
                      <button
                        className="text-[10px] text-secondary/60 hover:text-primary transition-colors underline underline-offset-2 cursor-pointer"
                        onClick={() => setIsSizeGuideOpen(true)}
                      >
                        Size Guide
                      </button>
                    )}
                  </div>
                  {hasSizes && (
                    <div className="flex flex-wrap gap-1.5">
                      {product.sizes?.map((sz) => (
                        <button
                          key={sz}
                          onClick={() => setSelectedSize(sz)}
                          className={`w-8 h-8 text-[10px] tracking-wider uppercase font-medium border transition-all duration-200 ${
                            selectedSize === sz
                              ? 'border-primary bg-primary text-on-primary'
                              : 'border-outline-variant text-secondary/70 hover:border-primary/50 hover:text-primary'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Color Selection — minimal dots */}
            {product.detailedColors && product.detailedColors.length > 0 && (
              <div className="mb-4">
                <span className="text-[10px] tracking-[0.15em] uppercase text-secondary font-medium block mb-2.5">
                  Colour — <span className="text-primary">{selectedColor.name}</span>
                </span>
                <div className="flex gap-2">
                  {product.detailedColors.map((color) => {
                    const isOutOfStock = color.inStock === false;
                    return (
                      <button
                        key={color.name}
                        disabled={isOutOfStock}
                        onClick={() => setSelectedColor(color)}
                        aria-label={`Select Color ${color.name}`}
                        className={`relative w-5 h-5 rounded-full border transition-all duration-200 overflow-hidden flex items-center justify-center ${
                          isOutOfStock ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer hover:scale-105'
                        } ${
                          selectedColor.name === color.name && !isOutOfStock
                            ? 'ring-1 ring-offset-1 ring-primary scale-110'
                            : 'border-outline-variant'
                        }`}
                        style={color.image ? undefined : color.bgStyle}
                        title={isOutOfStock ? 'Out of Stock' : color.name}
                      >
                        {color.image && (
                          <img src={color.image} alt={color.name} className="w-full h-full object-cover rounded-full" />
                        )}
                        {isOutOfStock && (
                          <div className="absolute inset-0 m-auto w-full h-[1px] bg-red-500 rotate-45 transform origin-center z-10" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity + Add to Cart */}
            <div className="flex flex-col gap-2 mb-4">
              <div className="flex gap-2 items-stretch">
                <div className="flex items-center border border-outline-variant h-10 shrink-0">
                  <button
                    id="quantity-decrease"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    className="w-8 h-full flex items-center justify-center text-secondary hover:text-primary transition-colors cursor-pointer select-none"
                  >
                    <span style={{ fontSize: '13px', lineHeight: 1 }}>&#8722;</span>
                  </button>
                  <span id="quantity-display" className="w-7 text-center text-primary text-[11px] font-medium select-none">
                    {quantity}
                  </span>
                  <button
                    id="quantity-increase"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity(q => q + 1)}
                    className="w-8 h-full flex items-center justify-center text-secondary hover:text-primary transition-colors cursor-pointer select-none"
                  >
                    <span style={{ fontSize: '13px', lineHeight: 1 }}>&#43;</span>
                  </button>
                </div>
                <button
                  id="add-to-cart-btn"
                  onClick={handleAddToBag}
                  disabled={isAdding || isOutOfStock}
                  className="flex-1 border border-primary text-primary h-10 text-[10px] font-medium tracking-[0.15em] uppercase hover:bg-neutral-50 transition-colors flex justify-center items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isAdding && (
                    <svg className="animate-spin h-3 w-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  )}
                  {isOutOfStock ? "OUT OF STOCK" : buttonText}
                </button>
              </div>
              <button
                id="buy-now-btn"
                onClick={handleBuyItNow}
                disabled={isOutOfStock}
                className="w-full bg-primary text-on-primary h-10 text-[10px] font-medium tracking-[0.15em] uppercase hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Buy Now
              </button>
            </div>

            {/* Ask a Question + Share */}
            <div className="flex items-center gap-6 mb-4">
              <button
                className="flex items-center gap-1.5 hover:text-primary transition-colors text-[10px] text-secondary/60 tracking-wide w-fit font-bold uppercase"
                onClick={() => { setAskSubmitted(false); setIsAskQuestionOpen(true); }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                Ask a Question
              </button>
              
              <button
                className="flex items-center gap-1.5 hover:text-primary transition-colors text-[10px] text-secondary/60 tracking-wide w-fit font-bold uppercase"
                onClick={() => setIsShareModalOpen(true)}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                Share
              </button>
            </div>

            {/* Estimated Delivery + SKU — ultra-light meta info */}
            <div className="border-t border-outline-variant/50 pt-3 mb-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[10px] text-secondary/70">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-secondary/50"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
                <span>Delivery:</span>
                <span className="text-primary/80">{deliveryEstimate}</span>
              </div>
              {displaySku && (
                <div className="flex items-center gap-2 text-[10px] text-secondary/70">
                  <span className="w-14 shrink-0">Sku:</span>
                  <span className="text-primary/70 tracking-wider font-light">{displaySku}</span>
                </div>
              )}
            </div>

            {/* Elegant Soft Light Guarantee & Trust Card */}
            {(() => {
              const isBadgeEnabled = (val: any) => {
                if (val === false || val === 'false' || val === 0 || val === '0') return false;
                return true;
              };
              const show7Day = isBadgeEnabled(product.show7DayReturn);
              const showFree = isBadgeEnabled(product.showFreeShipping);
              const showCod = isBadgeEnabled(product.showCodAvailable);
              const activeCount = (show7Day ? 1 : 0) + (showFree ? 1 : 0) + (showCod ? 1 : 0);

              return (
                <div className="bg-[#f7faf8] dark:bg-neutral-900/60 border border-[#dce8df] dark:border-neutral-800 rounded-xl p-3 mb-4 shadow-none">
                  {/* Top: 3 Guarantees with soft icons and high contrast crisp text */}
                  {activeCount > 0 && (
                    <div className={`grid ${activeCount === 1 ? 'grid-cols-1' : activeCount === 2 ? 'grid-cols-2' : 'grid-cols-3'} gap-1.5 text-center divide-x divide-[#cce0d2] dark:divide-neutral-800`}>
                      {show7Day && (
                        <div className="flex flex-col items-center justify-center px-1 py-0.5">
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                            <path d="M3 3v5h5"/>
                          </svg>
                          <span className="text-[10px] sm:text-[11px] font-bold text-gray-900 dark:text-gray-100 leading-tight">7 Day Return</span>
                          <span className="text-[8px] sm:text-[9px] font-medium text-gray-600 dark:text-gray-300 mt-0.5 leading-tight">No Questions Asked</span>
                        </div>
                      )}
                      {showFree && (
                        <div className="flex flex-col items-center justify-center px-1 py-0.5">
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="1" y="3" width="15" height="13"/>
                            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
                            <circle cx="5.5" cy="18.5" r="2.5"/>
                            <circle cx="18.5" cy="18.5" r="2.5"/>
                          </svg>
                          <span className="text-[10px] sm:text-[11px] font-bold text-gray-900 dark:text-gray-100 leading-tight">Free Shipping</span>
                          <span className="text-[8px] sm:text-[9px] font-medium text-gray-600 dark:text-gray-300 mt-0.5 leading-tight">on pre-paid orders</span>
                        </div>
                      )}
                      {showCod && (
                        <div className="flex flex-col items-center justify-center px-1 py-0.5">
                          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="2" y="6" width="20" height="12" rx="2"/>
                            <circle cx="12" cy="12" r="2"/>
                            <path d="M6 12h.01M18 12h.01"/>
                          </svg>
                          <span className="text-[10px] sm:text-[11px] font-bold text-gray-900 dark:text-gray-100 leading-tight">COD Available</span>
                          <span className="text-[8px] sm:text-[9px] font-medium text-gray-600 dark:text-gray-300 mt-0.5 leading-tight">On All Orders</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bottom: Subtle Payment Icons + Trust text */}
                  <div className="flex items-center justify-between border-t border-[#dce8df] dark:border-neutral-800/80 pt-2 mt-2 text-[9px] text-gray-500 dark:text-gray-400">
                    <span className="tracking-wide font-medium">Guaranteed safe checkout</span>
                    <div className="flex items-center gap-1.5">
                      {/* Visa */}
                      <svg viewBox="0 0 48 32" width="24" height="16" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="32" rx="3" fill="#1a1f71"/><path d="M20 22L22.5 10H26L23.5 22H20ZM35 10.4C34.2 10.1 33 9.8 31.5 9.8C28.5 9.8 26.4 11.3 26.4 13.4C26.4 15 27.8 15.9 28.9 16.4C30 16.9 30.4 17.3 30.4 17.8C30.4 18.6 29.3 19 28.3 19C27 19 26.3 18.8 25.2 18.4L24.8 18.2L24.3 21.1C25.3 21.5 27 21.9 28.8 21.9C32 21.9 34 20.4 34 18.1C34 16.9 33.2 16 31.6 15.2C30.6 14.7 29.9 14.4 29.9 13.8C29.9 13.3 30.5 12.7 31.8 12.7C32.9 12.7 33.7 12.9 34.3 13.2L34.6 13.3L35 10.4ZM40.5 10H38.1C37.3 10 36.7 10.2 36.4 11L32 22H35.2L35.9 20H39.7L40.1 22H43L40.5 10ZM36.8 17.5L38.2 13.6L39 17.5H36.8ZM17.5 10L14.5 18.3L14.2 16.9C13.6 15 11.8 12.9 9.8 11.8L12.5 22H15.8L21 10H17.5Z" fill="white"/><path d="M11.4 10H6L5.9 10.3C10.1 11.4 13 13.9 14.2 16.9L13 11C12.7 10.2 12.1 10 11.4 10Z" fill="#f9a51a"/></svg>
                      {/* Mastercard */}
                      <svg viewBox="0 0 48 32" width="24" height="16" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="32" rx="3" fill="#252525"/><circle cx="19" cy="16" r="9" fill="#eb001b"/><circle cx="29" cy="16" r="9" fill="#f79e1b"/><path d="M24 9.57A9 9 0 0 1 28.43 16 9 9 0 0 1 24 22.43 9 9 0 0 1 19.57 16 9 9 0 0 1 24 9.57Z" fill="#ff5f00"/></svg>
                      {/* UPI */}
                      <span className="bg-white dark:bg-neutral-800 text-[7.5px] font-bold tracking-wider text-[#097939] border border-[#cce0d2] dark:border-neutral-700 px-1 py-0.5 rounded">UPI</span>
                      {/* COD */}
                      <span className="bg-white dark:bg-neutral-800 text-[7.5px] font-bold tracking-wider text-gray-600 dark:text-gray-300 border border-[#cce0d2] dark:border-neutral-700 px-1 py-0.5 rounded">COD</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Expandable Accordions — ultra-minimal */}
            <div className="flex flex-col border-t border-outline-variant/50">
              {/* 1. Description Section (Top Accordion) */}
              {product.description && (
                <details className="group py-2.5 border-b border-outline-variant/40 cursor-pointer" open>
                  <summary className="flex justify-between items-center text-[10px] tracking-[0.1em] uppercase text-primary/70 list-none font-medium">
                    Description
                    <span className="material-symbols-outlined group-open:rotate-180 transition-transform text-secondary/50" style={{ fontSize: '14px' }}>expand_more</span>
                  </summary>
                  <div className="pt-2 pb-1 text-[11px] text-secondary/70 leading-relaxed pr-2 whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: parseHtmlInput(product.description) }} />
                </details>
              )}
              
              {/* 2. Dynamic Product Custom Sections (Middle Accordions, above Shipping & Returns) */}
              {product.customSections && Array.isArray(product.customSections) && product.customSections.map((sec, idx) => (
                <details key={idx} className="group py-2.5 border-b border-outline-variant/40 cursor-pointer">
                  <summary className="flex justify-between items-center text-[10px] tracking-[0.1em] uppercase text-primary/70 list-none font-medium">
                    {sec.title}
                    <span className="material-symbols-outlined group-open:rotate-180 transition-transform text-secondary/50" style={{ fontSize: '14px' }}>expand_more</span>
                  </summary>
                  <div 
                    className="pt-2 pb-1 text-[11px] text-secondary/70 leading-relaxed pr-2 whitespace-pre-wrap"
                    dangerouslySetInnerHTML={{ __html: parseHtmlInput(sec.content) }}
                  />
                </details>
              ))}

              {/* 3. Global Shipping & Returns Section (Bottom Accordion, maintained from Admin Settings -> General Branding) */}
              <details className="group py-2.5 border-b border-outline-variant/40 cursor-pointer">
                <summary className="flex justify-between items-center text-[10px] tracking-[0.1em] uppercase text-primary/70 list-none font-medium">
                  Shipping &amp; Returns
                  <span className="material-symbols-outlined group-open:rotate-180 transition-transform text-secondary/50" style={{ fontSize: '14px' }}>expand_more</span>
                </summary>
                <div 
                  className="pt-2 pb-1 text-[11px] text-secondary/70 leading-relaxed pr-2 whitespace-pre-wrap"
                  dangerouslySetInnerHTML={{ __html: parseHtmlInput(product.shippingReturns || globalShippingReturns) }}
                />
              </details>
            </div>

          </div>
        </section>

        {/* ─── Size Guide Modal ─── */}
        {isSizeGuideOpen && (() => {
          const chart = product?.sizeChart;
          const headers = (chart && Array.isArray(chart.headers) && chart.headers.length > 0) 
            ? chart.headers 
            : ['Size', 'Bust', 'Waist', 'Hip'];
          const rows = (chart && Array.isArray(chart.rows) && chart.rows.length > 0)
            ? chart.rows
            : [
                { Size: 'XS', Bust: '30.5', Waist: '24.5', Hip: '34' },
                { Size: 'S',  Bust: '32',   Waist: '26',   Hip: '35.5' },
                { Size: 'M',  Bust: '33.5', Waist: '27',   Hip: '37' },
                { Size: 'L',  Bust: '35',   Waist: '29',   Hip: '38' },
                { Size: 'XL', Bust: '36.5', Waist: '30.5', Hip: '40' },
              ];
          const note = chart?.note !== undefined ? chart.note : "All measurements are in inches. If you're between sizes, we recommend sizing up.";
          // Priority: product-specific image > global standard image
          let rawGuideImage = chart?.image || standardSizeGuideImage || '';
          if (rawGuideImage === 'null' || rawGuideImage === 'undefined' || rawGuideImage.includes('via.placeholder.com')) {
            rawGuideImage = '';
          }
          // Resolve the image using the same helper as product images so it handles backend API URLs correctly
          const resolvedImage = rawGuideImage ? resolveImageUrl(rawGuideImage) : '';

          return (
            <div 
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-[fadeIn_0.2s_ease]" 
              onClick={() => setIsSizeGuideOpen(false)}
              style={{ animation: 'fadeIn 0.2s ease' }}
            >
              <style>{`
                @keyframes sgFadeIn { from { opacity: 0; } to { opacity: 1; } }
                @keyframes sgSlideUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
                .sg-body { display: flex; flex-direction: row; align-items: stretch; }
                @media (max-width: 600px) { .sg-body { flex-direction: column; } .sg-img-panel { width: 100% !important; border-right: none !important; border-bottom: 1px solid #efefef; min-height: 200px !important; } }
              `}</style>
              <div 
                className="bg-white relative shadow-2xl overflow-hidden w-full"
                style={{ maxWidth: resolvedImage ? '860px' : '560px', maxHeight: '92vh', overflowY: 'auto', animation: 'sgSlideUp 0.22s ease' }}
                onClick={e => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-neutral-100">
                  <div>
                    <h2 className="text-base font-light tracking-[0.12em] uppercase text-neutral-900">Size Guide</h2>
                    <p className="text-[10px] text-neutral-400 tracking-wider mt-0.5">Find your perfect fit</p>
                  </div>
                  <button
                    className="w-8 h-8 rounded-full border border-neutral-200 flex items-center justify-center text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900 transition-all"
                    onClick={() => setIsSizeGuideOpen(false)}
                    aria-label="Close size guide"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>

                {/* Body: Image left + Table right — use inline styles for reliable cross-browser flex */}
                <div className="sg-body">
                  
                  {/* Image Panel — LEFT 42% */}
                  {resolvedImage && (
                    <div className="sg-img-panel" style={{ width: '42%', flexShrink: 0, background: '#f9f9f9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0', minHeight: '260px', borderRight: '1px solid #efefef', overflow: 'hidden' }}>
                      <img
                        src={resolvedImage}
                        alt="Size guide measurement chart"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => {
                          const panel = (e.currentTarget as HTMLImageElement).parentElement;
                          if (panel) panel.style.display = 'none';
                        }}
                      />
                    </div>
                  )}

                  {/* Table Panel — RIGHT, fills remaining space */}
                  <div style={{ flex: 1, padding: '24px', minWidth: 0 }}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-neutral-200">
                            {headers.map((h: string) => (
                              <th key={h} className="text-center py-2.5 text-[10px] font-semibold text-neutral-500 tracking-[0.15em] uppercase">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row: any, rIdx: number) => (
                            <tr key={rIdx} className={`border-b border-neutral-100 transition-colors ${rIdx % 2 === 0 ? '' : 'bg-neutral-50/60'}`}>
                              {headers.map((h: string) => (
                                <td key={h} className="text-center py-3 text-[12px] text-neutral-600 font-medium">
                                  {row[h] !== undefined ? row[h] : (row[h.toLowerCase()] !== undefined ? row[h.toLowerCase()] : '-')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Note */}
                    {note && (
                      <div className="mt-4 flex items-start gap-2.5 p-3 bg-neutral-50 border border-neutral-100 rounded-sm">
                        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-neutral-400 mt-0.5 shrink-0"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                        <p className="text-[10.5px] text-neutral-500 leading-relaxed">{note}</p>
                      </div>
                    )}

                    {/* How to Measure hint */}
                    <div className="mt-4 pt-4 border-t border-neutral-100">
                      <p className="text-[9.5px] text-neutral-400 tracking-wider uppercase font-medium mb-2">How to measure</p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: 'Bust', desc: 'Measure around the fullest part of your chest' },
                          { label: 'Waist', desc: 'Measure around the narrowest part of your waist' },
                          { label: 'Hip', desc: 'Measure around the fullest part of your hips' },
                          { label: 'Tip', desc: 'Keep the tape measure level and not too tight' },
                        ].map(item => (
                          <div key={item.label} className="flex items-start gap-1.5">
                            <span className="text-[9px] font-bold text-neutral-800 shrink-0 mt-0.5">{item.label}:</span>
                            <span className="text-[9px] text-neutral-400 leading-snug">{item.desc}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}


        {/* ─── Ask a Question Modal ─── */}
        {isAskQuestionOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setIsAskQuestionOpen(false)}>
            <div className="bg-white max-w-md w-full mx-4 p-8 relative" onClick={e => e.stopPropagation()}>
              <button
                className="absolute top-4 right-4 w-8 h-8 rounded-full border border-outline-variant flex items-center justify-center text-primary hover:bg-neutral-50 transition-colors"
                onClick={() => setIsAskQuestionOpen(false)}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
              <h2 className="text-center text-xl font-light tracking-widest mb-6">Ask a Question</h2>
              {askSubmitted ? (
                <div className="text-center py-8">
                  <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-600"><polyline points="20 6 9 17 4 12"/></svg>
                  </div>
                  <p className="text-sm text-secondary">Thank you! We'll get back to you soon.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {askError && <div className="text-red-500 text-xs text-center">{askError}</div>}
                  <input
                    type="text" placeholder="Your Name"
                    value={askName} onChange={e => setAskName(e.target.value)}
                    className="w-full border border-outline-variant px-4 py-3 text-sm focus:outline-none focus:border-primary transition-colors"
                    disabled={isSubmittingAsk}
                  />
                  <input
                    type="email" placeholder="Your Email"
                    value={askEmail} onChange={e => setAskEmail(e.target.value)}
                    className="w-full border border-outline-variant px-4 py-3 text-sm focus:outline-none focus:border-primary transition-colors"
                    disabled={isSubmittingAsk}
                  />
                  <textarea
                    placeholder="Your Message"
                    rows={5}
                    value={askMessage} onChange={e => setAskMessage(e.target.value)}
                    className="w-full border border-outline-variant px-4 py-3 text-sm focus:outline-none focus:border-primary transition-colors resize-none"
                    disabled={isSubmittingAsk}
                  />
                  <button
                    onClick={handleAskQuestionSubmit}
                    disabled={isSubmittingAsk}
                    className="w-full bg-primary text-on-primary py-3 text-[11px] font-bold tracking-widest uppercase hover:bg-neutral-800 transition-colors flex justify-center items-center gap-2"
                  >
                    {isSubmittingAsk && (
                      <svg className="animate-spin h-3.5 w-3.5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                    )}
                    {isSubmittingAsk ? 'SUBMITTING...' : 'Submit Now'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="w-full">
          {/* Divider */}
          <div className="w-full h-px bg-outline-variant my-6" />

          {/* STYLE IT WITH Carousel */}
          <section className="mb-8 md:mb-10 relative">
            <div className="flex flex-col items-center mb-6">
              <h2 className="text-headline-md font-headline-md text-primary uppercase tracking-widest text-center">RELATED PRODUCTS</h2>
            </div>

            <div className="relative group/carousel">
              {/* Carousel Container */}
              <div
                ref={styleItCarouselRef}
                className="flex overflow-x-auto snap-x snap-mandatory gap-2 no-scrollbar pb-4 scroll-smooth px-1"
              >
                {styleItWithProducts.map((item) => (
                  <div
                    key={item.id}
                    className="snap-start shrink-0 w-[calc(50%-4px)] md:w-[calc(33.333%-6px)] lg:w-[calc(25%-6px)]"
                  >
                    <ProductCard
                      product={item}
                      categorySlug={categorySlug}
                      onAddToCartClick={handleQuickAdd}
                      onQuickViewClick={setQuickViewProduct}
                    />
                  </div>
                ))}
              </div>

              {/* Carousel Controls */}
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); scrollCarousel(styleItCarouselRef, "left"); }}
                aria-label="Previous items"
                className="hidden lg:flex absolute top-1/2 left-4 -translate-y-1/2 w-10 h-10 rounded-full bg-white/70 backdrop-blur-md border border-white/40 shadow-[0_4px_12px_rgba(0,0,0,0.05)] text-primary hover:bg-white hover:scale-110 items-center justify-center transition-all z-20 cursor-pointer opacity-0 group-hover/carousel:opacity-100"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>chevron_left</span>
              </button>
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); scrollCarousel(styleItCarouselRef, "right"); }}
                aria-label="Next items"
                className="hidden lg:flex absolute top-1/2 right-4 -translate-y-1/2 w-10 h-10 rounded-full bg-white/70 backdrop-blur-md border border-white/40 shadow-[0_4px_12px_rgba(0,0,0,0.05)] text-primary hover:bg-white hover:scale-110 items-center justify-center transition-all z-20 cursor-pointer opacity-0 group-hover/carousel:opacity-100"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>chevron_right</span>
              </button>
            </div>
          </section>

          {/* YOU MIGHT ALSO LIKE Carousel */}
          <section className="mb-8 md:mb-10 relative">
            <div className="flex flex-col items-center mb-6">
              <h2 className="text-headline-md font-headline-md text-primary uppercase tracking-widest text-center">YOU MIGHT ALSO LIKE</h2>
            </div>

            <div className="relative group/carousel">
              {/* Carousel Container */}
              <div
                ref={likeCarouselRef}
                className="flex overflow-x-auto snap-x snap-mandatory gap-2 no-scrollbar pb-4 scroll-smooth px-1"
              >
                {youMightAlsoLikeProducts.map((item) => (
                  <div
                    key={item.id}
                    className="snap-start shrink-0 w-[calc(50%-4px)] md:w-[calc(33.333%-6px)] lg:w-[calc(25%-6px)]"
                  >
                    <ProductCard
                      product={item}
                      categorySlug={categorySlug}
                      onAddToCartClick={handleQuickAdd}
                      onQuickViewClick={setQuickViewProduct}
                    />
                  </div>
                ))}
              </div>

              {/* Carousel Controls */}
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); scrollCarousel(likeCarouselRef, "left"); }}
                aria-label="Previous items"
                className="hidden lg:flex absolute top-1/2 left-4 -translate-y-1/2 w-10 h-10 rounded-full bg-white/70 backdrop-blur-md border border-white/40 shadow-[0_4px_12px_rgba(0,0,0,0.05)] text-primary hover:bg-white hover:scale-110 items-center justify-center transition-all z-20 cursor-pointer opacity-0 group-hover/carousel:opacity-100"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>chevron_left</span>
              </button>
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); scrollCarousel(likeCarouselRef, "right"); }}
                aria-label="Next items"
                className="hidden lg:flex absolute top-1/2 right-4 -translate-y-1/2 w-10 h-10 rounded-full bg-white/70 backdrop-blur-md border border-white/40 shadow-[0_4px_12px_rgba(0,0,0,0.05)] text-primary hover:bg-white hover:scale-110 items-center justify-center transition-all z-20 cursor-pointer opacity-0 group-hover/carousel:opacity-100"
              >
                <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>chevron_right</span>
              </button>
            </div>
          </section>
        </div>

      </main>

      {/* Footer */}
      <Footer />

      {/* Quick View Modal */}
      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />

      {/* Premium Zoom Modal with Multi-Touch Pinch & Pan */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-0 sm:p-12 backdrop-blur-md animate-fade-in select-none touch-none"
          style={{ cursor: zoomScale > 1 ? 'zoom-out' : 'zoom-in' }}
          onClick={closeZoomModal}
        >
          {(() => {
            const currentIndex = displayedImages.indexOf(zoomedImage);
            const hasPrev = currentIndex > 0;
            const hasNext = currentIndex !== -1 && currentIndex < displayedImages.length - 1;
            
            return (
              <>
                {hasPrev && zoomScale === 1 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setZoomedImage(displayedImages[currentIndex - 1]); resetZoomState(); }}
                    className="flex absolute left-2 sm:left-8 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-12 sm:h-12 bg-black/60 hover:bg-white hover:text-black text-white rounded-full items-center justify-center transition-all duration-300 backdrop-blur-md border border-white/20 cursor-pointer hover:scale-110 z-[110]"
                    aria-label="Previous image"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6"/></svg>
                  </button>
                )}
                {hasNext && zoomScale === 1 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setZoomedImage(displayedImages[currentIndex + 1]); resetZoomState(); }}
                    className="flex absolute right-2 sm:right-8 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-12 sm:h-12 bg-black/60 hover:bg-white hover:text-black text-white rounded-full items-center justify-center transition-all duration-300 backdrop-blur-md border border-white/20 cursor-pointer hover:scale-110 z-[110]"
                    aria-label="Next image"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6"/></svg>
                  </button>
                )}
              </>
            );
          })()}
          <div 
            className="relative w-full h-full flex items-center justify-center overflow-hidden rounded-none sm:rounded-xl shadow-none sm:shadow-[0_0_50px_rgba(0,0,0,0.3)] bg-transparent sm:bg-black/20 select-none touch-none"
            onClick={(e) => { e.stopPropagation(); }}
            onDoubleClick={(e) => {
              if (isVideo(zoomedImage)) return;
              e.stopPropagation();
              // Prevent synthetic dblclick from undoing the touch double-tap zoom
              if (Date.now() - lastTouchTimeRef.current < 500) return;
              
              if (zoomScale > 1) {
                // Zoom OUT
                setZoomScale(1);
                setZoomPan({ x: 0, y: 0 });
                mouseDownRef.current = null;
                isDraggingRef.current = false;
              } else {
                // Zoom IN at exact cursor position using pure translation
                const rect = e.currentTarget.getBoundingClientRect();
                const centerX = rect.left + rect.width / 2;
                const centerY = rect.top + rect.height / 2;
                const dx = e.clientX - centerX;
                const dy = e.clientY - centerY;
                const targetScale = 2.5;
                setZoomScale(targetScale);
                setZoomPan({ x: dx * (1 - targetScale), y: dy * (1 - targetScale) });
              }
            }}
            onTouchStart={(e) => {
              if (isVideo(zoomedImage)) return;
              if (e.touches.length === 2) {
                // Pinch start
                wasPinchingRef.current = true;
                swipeStartX.current = null;
                if (doubleTapTimerRef.current) { clearTimeout(doubleTapTimerRef.current); doubleTapTimerRef.current = null; }
                const dist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY
                );
                pinchStartDistRef.current = dist;
                pinchStartScaleRef.current = zoomScale;
                const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                pinchMidRef.current = { x: midX, y: midY };
                panStartRef.current = {
                  x: zoomPan.x,
                  y: zoomPan.y,
                  touchX: midX,
                  touchY: midY
                };
              } else if (e.touches.length === 1) {
                // Single touch — set up for pan/swipe tracking
                const touch = e.touches[0];
                swipeStartX.current = touch.clientX;
                panStartRef.current = {
                  x: zoomPan.x,
                  y: zoomPan.y,
                  touchX: touch.clientX,
                  touchY: touch.clientY
                };
              }
            }}
            onTouchMove={(e) => {
              if (isVideo(zoomedImage)) return;
              if (e.touches.length === 2 && pinchStartDistRef.current !== null && panStartRef.current !== null && pinchMidRef.current !== null) {
                if (e.cancelable) e.preventDefault();
                const currentDist = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY
                );
                const ratio = currentDist / pinchStartDistRef.current;
                const newScale = Math.max(1, Math.min(5, pinchStartScaleRef.current * ratio));
                
                // Advanced pinch math to keep the visual point under the fingers exact
                const rect = e.currentTarget.getBoundingClientRect();
                const centerX = rect.left + rect.width / 2;
                const centerY = rect.top + rect.height / 2;
                const dx = pinchMidRef.current.x - centerX;
                const dy = pinchMidRef.current.y - centerY;
                const unscaledX = (dx - panStartRef.current.x) / pinchStartScaleRef.current;
                const unscaledY = (dy - panStartRef.current.y) / pinchStartScaleRef.current;
                
                const newMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const newMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                const newDx = newMidX - centerX;
                const newDy = newMidY - centerY;
                
                const newPanX = newDx - unscaledX * newScale;
                const newPanY = newDy - unscaledY * newScale;
                
                setZoomScale(newScale);
                if (newScale <= 1) { 
                  setZoomPan({ x: 0, y: 0 }); 
                } else {
                  setZoomPan({ x: newPanX, y: newPanY });
                }
              } else if (e.touches.length === 1 && zoomScale > 1 && panStartRef.current) {
                if (e.cancelable) e.preventDefault();
                const deltaX = e.touches[0].clientX - panStartRef.current.touchX;
                const deltaY = e.touches[0].clientY - panStartRef.current.touchY;
                setZoomPan({
                  x: panStartRef.current.x + deltaX,
                  y: panStartRef.current.y + deltaY
                });
              }
            }}
            onTouchEnd={(e) => {
              if (isVideo(zoomedImage)) return;
              lastTouchTimeRef.current = Date.now();
              if (e.touches.length < 2) {
                 pinchStartDistRef.current = null;
                 pinchMidRef.current = null;
              }

              if (e.touches.length === 0) {
                panStartRef.current = null;
                const didPinch = wasPinchingRef.current;
                wasPinchingRef.current = false;

                // After a pinch, ignore everything
                if (didPinch) { swipeStartX.current = null; return; }

                const touch = e.changedTouches[0];
                const now = Date.now();
                const timeSinceLast = now - lastTapTimeRef.current;

                if (timeSinceLast < 400 && lastTapTimeRef.current !== 0) {
                  const dist = Math.hypot(
                    touch.clientX - lastTapPosRef.current.x,
                    touch.clientY - lastTapPosRef.current.y
                  );
                  if (dist < 40) {
                    // Confirmed double-tap
                    lastTapTimeRef.current = 0;
                    swipeStartX.current = null;
                    if (zoomScale > 1) {
                      setZoomScale(1);
                      setZoomPan({ x: 0, y: 0 });
                      mouseDownRef.current = null;
                    } else {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const centerX = rect.left + rect.width / 2;
                      const centerY = rect.top + rect.height / 2;
                      const dx = touch.clientX - centerX;
                      const dy = touch.clientY - centerY;
                      const targetScale = 2.5;
                      setZoomScale(targetScale);
                      setZoomPan({ x: dx * (1 - targetScale), y: dy * (1 - targetScale) });
                    }
                    return;
                  }
                }

                lastTapTimeRef.current = now;
                lastTapPosRef.current = { x: touch.clientX, y: touch.clientY };

                if (zoomScale === 1 && swipeStartX.current !== null && zoomedImage) {
                  const swipeEndX = touch.clientX;
                  const diffX = swipeStartX.current - swipeEndX;
                  if (Math.abs(diffX) > 40) {
                    const currentIndex = displayedImages.indexOf(zoomedImage);
                    if (diffX > 0 && currentIndex !== -1 && currentIndex < displayedImages.length - 1) {
                      setZoomedImage(displayedImages[currentIndex + 1]);
                      resetZoomState();
                    } else if (diffX < 0 && currentIndex > 0) {
                      setZoomedImage(displayedImages[currentIndex - 1]);
                      resetZoomState();
                    }
                  }
                }
                swipeStartX.current = null;
              }
            }}
            onMouseDown={(e) => {
              if (isVideo(zoomedImage) || zoomScale <= 1) return;
              e.preventDefault();
              mouseDownRef.current = { panX: zoomPan.x, panY: zoomPan.y, mouseX: e.clientX, mouseY: e.clientY };
              isDraggingRef.current = false;
            }}
            onMouseMove={(e) => {
              if (isVideo(zoomedImage) || zoomScale <= 1) return;
              if (e.buttons !== 1 || !mouseDownRef.current) return;
              const dx = e.clientX - mouseDownRef.current.mouseX;
              const dy = e.clientY - mouseDownRef.current.mouseY;
              if (!isDraggingRef.current && Math.abs(dx) <= 4 && Math.abs(dy) <= 4) return;
              isDraggingRef.current = true;
              setZoomPan({ x: mouseDownRef.current.panX + dx, y: mouseDownRef.current.panY + dy });
            }}
            onMouseUp={(_e) => {
              mouseDownRef.current = null;
              isDraggingRef.current = false;
            }}
            onMouseLeave={() => {
              mouseDownRef.current = null;
              isDraggingRef.current = false;
            }}
            style={{ cursor: isVideo(zoomedImage) ? 'auto' : (zoomScale > 1 ? (isDraggingRef.current ? 'grabbing' : 'grab') : 'zoom-in') }}
          >
            {isVideo(zoomedImage) ? (
              <video
                className="w-full h-full object-contain"
                src={zoomedImage}
                autoPlay loop controls playsInline
              />
            ) : (
              <img
                alt="Zoomed view"
                className="w-full h-full object-contain select-none pointer-events-none"
                src={zoomedImage}
                style={{
                  transform: zoomScale === 1 ? 'matrix(1, 0, 0, 1, 0, 0)' : `matrix(${zoomScale}, 0, 0, ${zoomScale}, ${zoomPan.x}, ${zoomPan.y})`,
                  transformOrigin: 'center center',
                  transition: (mouseDownRef.current !== null || panStartRef.current !== null || pinchStartDistRef.current !== null) ? 'none' : 'transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                  touchAction: 'none',
                  willChange: 'transform'
                }}
                draggable={false}
              />
            )}
            
            {/* Close Button */}
            <button
              className="absolute top-4 right-4 sm:top-6 sm:right-6 w-12 h-12 bg-black/50 hover:bg-white hover:text-black text-white rounded-full flex items-center justify-center transition-all duration-300 backdrop-blur-md border border-white/20 cursor-pointer hover:scale-110 z-10"
              onClick={(e) => { e.stopPropagation(); closeZoomModal(); }}
              aria-label="Close zoom"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
            
            {/* Hint text */}
            {zoomScale === 1 && !isVideo(zoomedImage) && (
              <div className="absolute bottom-8 left-1/2 -translate-x-1/2 bg-black/60 text-white/90 px-6 py-2.5 rounded-full text-[10px] font-medium tracking-[0.2em] uppercase backdrop-blur-md border border-white/10 pointer-events-none transition-opacity duration-500 opacity-70">
                Double-Tap or Pinch to Zoom &amp; Pan
              </div>
            )}
          </div>
        </div>
      )}

      <ShareModal 
        isOpen={isShareModalOpen} 
        onClose={() => setIsShareModalOpen(false)} 
        productName={product.name}
        url={window.location.href}
      />

    </div>
  );
}
