import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { validateCouponAPI } from '../../services/userAuthService';
import { useCurrency } from '../../context/CurrencyContext';
import { useProducts } from '../../hooks/useProducts';

const isVideo = (url: string | undefined) => url && !!url.match(/\.(mp4|webm|ogg|mov)(\?.*)?$/i);

export function CartDrawer() {
  const { currencySymbol } = useCurrency();
  const { 
    isCartOpen, 
    setIsCartOpen, 
    activeCartTab,
    setActiveCartTab,
    cart, 
    removeFromCart,
    wishlistItems,
    removeFromWishlist,
    addToCart,
    updateCartItemSize,
    updateCartItemQty,
    appliedCoupon,
    applyCoupon,
    removeCoupon
  } = useCart();
  const { isAuthenticated, openLoginModal, logout, token } = useAuth();
  const navigate = useNavigate();
  
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const crossSellScrollRef = useRef<HTMLDivElement>(null);

  // Fetch real products from the API for cross-sell
  const { products: crossSellProducts } = useProducts({ limit: 20, status: 'published' });

  const handleCheckout = () => {
    setIsCartOpen(false);
    if (!isAuthenticated) {
      openLoginModal(() => navigate('/checkout'));
    } else {
      navigate('/checkout');
    }
  };

  const scrollCrossSell = (dir: 'left' | 'right') => {
    if (crossSellScrollRef.current) {
      crossSellScrollRef.current.scrollBy({ left: dir === 'left' ? -280 : 280, behavior: 'smooth' });
    }
  };

  const cartTotal = cart.reduce((total, item) => {
    const priceStr = item.price.replace(/[^0-9.-]+/g, "");
    const price = parseFloat(priceStr) || 0;
    return total + (price * item.quantity);
  }, 0);

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setIsApplyingCoupon(true);
    setCouponError('');
    try {
      const coupon = await validateCouponAPI(couponInput, cartTotal, token);
      applyCoupon({
        code: coupon.code,
        discountValue: coupon.discountValue,
        type: coupon.type,
        maxDiscountAmount: coupon.maxDiscountAmount ?? null,
        freeShipping: coupon.freeShipping
      });
      setCouponInput('');
    } catch (err: any) {
      const msg = err?.message || 'Invalid coupon';
      setCouponError(msg);
      if (
        err?.status === 401 ||
        msg.toLowerCase().includes('log in') ||
        msg.toLowerCase().includes('expired') ||
        msg.toLowerCase().includes('not authorized')
      ) {
        if (token) logout();
        openLoginModal();
      }
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  let finalTotal = cartTotal;
  let discountAmount = 0;
  if (appliedCoupon) {
    if (appliedCoupon.type === 'percentage') {
      discountAmount = (cartTotal * parseFloat(appliedCoupon.discountValue as any)) / 100;
      if (appliedCoupon.maxDiscountAmount !== null && appliedCoupon.maxDiscountAmount !== undefined) {
        const cap = Number(appliedCoupon.maxDiscountAmount);
        if (Number.isFinite(cap) && discountAmount > cap) discountAmount = cap;
      }
    } else {
      discountAmount = parseFloat(appliedCoupon.discountValue as any);
    }
    if (discountAmount > cartTotal) discountAmount = cartTotal;
    finalTotal = cartTotal - discountAmount;
  }

  return (
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 bg-black/40 backdrop-blur-sm z-[105] transition-opacity duration-300 ${isCartOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setIsCartOpen(false)}
      />

      {/* Drawer */}
      <div className={`fixed inset-y-0 right-0 w-full sm:w-[450px] bg-surface shadow-2xl z-[110] flex flex-col transform transition-transform duration-300 ${isCartOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        {/* Header */}
        <div className="flex justify-between items-center p-6 pb-4">
          <h2 className="font-headline-md text-2xl tracking-widest">YOUR CART</h2>
          <button onClick={() => setIsCartOpen(false)} className="w-8 h-8 flex items-center justify-center border border-outline-variant border-dashed text-primary hover:border-primary transition-colors">
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Tabs */}
        <div className="flex font-label-caps text-xs tracking-widest font-bold">
          <button
            onClick={() => setActiveCartTab('cart')}
            className={`flex-1 py-4 bg-surface text-primary ${activeCartTab === 'cart' ? 'border-b-2 border-primary' : 'border-b border-outline-variant text-secondary'}`}
          >
            YOUR CART
          </button>
          <button
            onClick={() => setActiveCartTab('wishlist')}
            className={`flex-1 py-4 transition-colors ${activeCartTab === 'wishlist' ? 'bg-surface border-b-2 border-primary text-primary' : 'bg-surface-container/30 text-secondary border-b border-outline-variant hover:text-primary'}`}
          >
            WISHLIST
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {activeCartTab === 'cart' ? (
            <>
              {cart.length === 0 ? (
                <div className="text-center text-secondary py-12">Your cart is empty.</div>
              ) : (
                cart.map(item => (
                  <div key={item.cartId} className="p-6 flex gap-4 border-b border-outline-variant/30 relative group">
                    <button onClick={() => removeFromCart(item.cartId)} className="absolute top-6 right-6 text-secondary hover:text-primary transition-opacity">
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                    {isVideo(item.imageSrc) ? (
                      <video
                        ref={(el) => {
                          if (el) {
                            el.defaultMuted = true;
                            el.muted = true;
                          }
                        }}
                        src={item.imageSrc}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-24 h-32 object-cover bg-surface-container"
                      />
                    ) : (
                      <img src={item.imageSrc} alt={item.name} className="w-24 h-32 object-cover bg-surface-container" />
                    )}
                    <div className="flex-1 flex flex-col justify-between pr-4">
                      <div>
                        <h3 className="font-body-md text-[13px] font-bold text-primary leading-tight uppercase">{item.name}</h3>
                        <p className="font-price-lg text-lg mt-1 font-semibold">{item.price}</p>
                        <div className="mt-2 bg-surface-container/30 py-2 px-3 text-[11px] font-label-caps text-secondary flex items-center border border-outline-variant/20">
                          COLOR <br /> {item.selectedColor || 'Default'}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 mt-3 pt-1">
                        {/* Interactive Size Selector */}
                        <div className="flex-1 flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] font-label-caps text-secondary uppercase font-bold tracking-wider shrink-0">
                            Size:
                          </span>
                          <div className="relative flex-1 min-w-0">
                            <select
                              value={item.selectedSize || 'S'}
                              onChange={(e) => updateCartItemSize(item.cartId, e.target.value)}
                              className="w-full bg-white border border-outline-variant text-[11px] font-label-caps font-bold tracking-wider py-1 pl-2.5 pr-6 rounded-none appearance-none focus:outline-none focus:border-primary cursor-pointer text-primary h-8"
                            >
                              {['XS', 'S', 'M', 'L', 'XL'].map(size => (
                                <option key={size} value={size}>{size}</option>
                              ))}
                            </select>
                            <span className="material-symbols-outlined text-[14px] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none text-secondary">expand_more</span>
                          </div>
                        </div>

                        {/* Interactive Professional Quantity Stepper */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-label-caps text-secondary uppercase font-bold tracking-wider shrink-0">
                            Qty:
                          </span>
                          <div className="flex items-center border border-outline-variant h-8 bg-white shrink-0">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() => updateCartItemQty(item.cartId, Math.max(1, item.quantity - 1))}
                              className="w-7 h-full flex items-center justify-center text-secondary hover:text-primary hover:bg-neutral-100 transition-colors cursor-pointer select-none border-r border-outline-variant/40"
                            >
                              <span style={{ fontSize: '12px', lineHeight: 1 }}>&#8722;</span>
                            </button>
                            <span className="w-7 text-center text-primary text-[11px] font-bold select-none">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() => updateCartItemQty(item.cartId, item.quantity + 1)}
                              className="w-7 h-full flex items-center justify-center text-secondary hover:text-primary hover:bg-neutral-100 transition-colors cursor-pointer select-none border-l border-outline-variant/40"
                            >
                              <span style={{ fontSize: '12px', lineHeight: 1 }}>&#43;</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {/* Shipping Banner */}
              <div className="mx-6 py-4 flex flex-col gap-3 border-b border-outline-variant/30">
                <div className="flex justify-between items-center font-body-md text-sm text-primary">
                  Want free shipping ? You are almost there.
                  <span className="material-symbols-outlined text-[18px]">expand_more</span>
                </div>
                <div className="w-full bg-outline-variant/30 h-1">
                  <div className="bg-primary h-full w-[75%]"></div>
                </div>
              </div>

              {/* Cross Sell — live from API */}
              {crossSellProducts.length > 0 && (
                <div className="px-6 pb-2 relative">
                  <h3 className="font-label-caps text-[10px] tracking-widest text-secondary mb-4 uppercase">You might also like</h3>
                  <div className="relative">
                    {/* Scroll left */}
                    <button
                      onClick={() => scrollCrossSell('left')}
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center z-10 text-primary hover:scale-110 transition-transform"
                    >
                      <span className="material-symbols-outlined text-[14px]">chevron_left</span>
                    </button>
                    {/* Scroll right */}
                    <button
                      onClick={() => scrollCrossSell('right')}
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center z-10 text-primary hover:scale-110 transition-transform"
                    >
                      <span className="material-symbols-outlined text-[14px]">chevron_right</span>
                    </button>

                    {/* Scrollable product strip */}
                    <div
                      ref={crossSellScrollRef}
                      className="flex gap-4 overflow-x-auto no-scrollbar px-1"
                    >
                      {crossSellProducts.map((p) => (
                        <div key={p.id} className="w-[110px] shrink-0 flex flex-col gap-1.5 group">
                          <Link
                            to={`/product-category/${p.categorySlug || 'all'}/${p.slug || p.id}`}
                            onClick={() => setIsCartOpen(false)}
                            className="block w-[110px] h-[140px] bg-surface-container overflow-hidden"
                          >
                            <img
                              src={p.imageSrc}
                              alt={p.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </Link>
                          <h4 className="font-label-caps text-[9px] uppercase truncate tracking-widest text-primary font-bold">{p.name}</h4>
                          <p className="font-body-md text-[11px] text-secondary">{p.price}</p>
                          <button
                            onClick={() => {
                              addToCart({ ...p, quantity: 1, selectedSize: 'S', selectedColor: 'Default', taxRate: p.taxRate || 0 });
                            }}
                            className="font-label-caps text-[9px] font-bold border-b border-primary w-max pb-0.5 hover:text-secondary hover:border-secondary transition-colors cursor-pointer"
                          >
                            ADD TO BAG
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Promo Code Section (Moved to scrollable area) */}
              {cart.length > 0 && (
                <div className="p-6 border-t border-outline-variant/30 flex flex-col gap-2">
                  {!appliedCoupon ? (
                    <>
                      <div className="flex gap-2">
                        <input 
                          type="text" 
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value)}
                          placeholder="Enter Promo Code" 
                          className="flex-1 border border-outline-variant px-3 py-2 text-xs font-body-md focus:outline-none focus:border-primary"
                        />
                        <button 
                          onClick={handleApplyCoupon}
                          disabled={isApplyingCoupon || !couponInput.trim()}
                          className="bg-primary text-on-primary px-4 py-2 text-[10px] font-label-caps tracking-widest font-bold disabled:opacity-50"
                        >
                          {isApplyingCoupon ? '...' : 'APPLY'}
                        </button>
                      </div>
                      {couponError && <p className="text-red-500 text-[10px]">{couponError}</p>}
                    </>
                  ) : (
                    <div className="flex justify-between items-center bg-green-50 px-3 py-2 border border-green-200">
                      <div className="flex items-center gap-2 text-green-700">
                        <span className="material-symbols-outlined text-[16px]">check_circle</span>
                        <span className="text-[11px] font-bold tracking-wide">{appliedCoupon.code} APPLIED</span>
                      </div>
                      <button onClick={removeCoupon} className="text-secondary hover:text-red-500">
                        <span className="material-symbols-outlined text-[16px]">close</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="p-6">
              <div className="mb-5 p-3 bg-surface-container/60 border border-outline-variant/40 flex items-center justify-between text-xs font-body-md text-secondary">
                <span className="text-[11px] font-medium">Looking for all saved items?</span>
                <button
                  onClick={() => {
                    setIsCartOpen(false);
                    if (isAuthenticated) {
                      navigate('/profile', { state: { activeTab: 'wishlist' } });
                    } else {
                      openLoginModal();
                    }
                  }}
                  className="font-label-caps text-[10px] font-bold text-primary hover:text-secondary uppercase tracking-wider flex items-center gap-1 cursor-pointer underline"
                >
                  View Profile Wishlist
                  <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                </button>
              </div>
              {wishlistItems.length === 0 ? (
                <div className="text-center text-secondary py-12">Your wishlist is empty.</div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {wishlistItems.map((p, idx) => (
                    <div key={idx} className="flex flex-col gap-2">
                      <div className="aspect-[2/3] relative bg-surface-container">
                        {isVideo(p.imageSrc) ? (
                          <video
                            ref={(el) => {
                              if (el) {
                                el.defaultMuted = true;
                                el.muted = true;
                              }
                            }}
                            src={p.imageSrc}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img src={p.imageSrc} alt={p.name} className="w-full h-full object-cover" />
                        )}
                        <button
                          onClick={() => removeFromWishlist(p.name)}
                          className="absolute top-2 right-2 w-6 h-6 bg-surface/90 rounded-full flex items-center justify-center text-primary"
                        >
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      </div>
                      <h4 className="font-label-caps text-[9px] uppercase truncate tracking-widest text-primary">{p.name}</h4>
                      <p className="font-body-md text-[11px]">{p.price}</p>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart({ ...p, quantity: 1, selectedSize: 'S', selectedColor: 'Default' });
                          removeFromWishlist(p.name);
                        }}
                        className="font-label-caps text-[10px] font-bold border-b border-primary w-max pb-0.5 mt-1 hover:text-secondary hover:border-secondary transition-colors"
                      >
                        ADD TO BAG
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {activeCartTab === 'cart' && (
          <div className="p-6 bg-surface mt-auto border-t-2 border-surface-container flex flex-col gap-4">
            
            <div className="flex flex-col gap-2 mb-2">
              <div className="flex justify-between items-center">
                <span className="font-label-caps tracking-widest text-secondary text-[11px]">SUBTOTAL:</span>
                <span className="font-price-lg text-lg font-medium">{currencySymbol}{cartTotal.toFixed(2)}</span>
              </div>
              {appliedCoupon && (
                <div className="flex justify-between items-center text-green-600">
                  <span className="font-label-caps tracking-widest text-[11px]">DISCOUNT:</span>
                  <span className="font-price-lg text-lg font-medium">-{currencySymbol}{discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-2 border-t border-outline-variant/30">
                <span className="font-label-caps tracking-widest text-primary text-xs font-bold">TOTAL DUE:</span>
                <span className="font-price-lg text-2xl font-bold">{currencySymbol}{finalTotal.toFixed(2)}</span>
              </div>
            </div>
            <div className="flex gap-4">
              <button 
                onClick={() => { setIsCartOpen(false); navigate('/cart'); }}
                className="flex-1 py-4 border border-primary text-primary font-label-caps tracking-widest text-xs hover:bg-surface-container transition-colors font-bold cursor-pointer"
              >
                VIEW BAG
              </button>
              <button 
                onClick={handleCheckout}
                className="flex-1 py-4 bg-primary text-on-primary font-label-caps tracking-widest text-xs hover:bg-on-primary hover:text-primary border border-primary transition-colors font-bold cursor-pointer"
              >
                CHECKOUT
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
