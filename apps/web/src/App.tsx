import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { BottomNav, Toaster } from './components/ui';
import type { OrderDto, Paged } from '@sunnymart/shared';
import { useApi } from './lib/hooks';
import { toast } from './lib/hooks';
import { useAuth } from './lib/auth';
import { CartProvider } from './lib/cart';
import { AdminPage } from './pages/Admin';
import { CartPage, CartsPage } from './pages/Cart';
import { BrowsePage, SearchPage } from './pages/Browse';
import { ChatPage } from './pages/Chat';
import { FoodHomePage } from './pages/FoodHome';
import { FoodChatPage } from './pages/FoodChat';
import { Board, EditPost, NewPost, Topic } from './ix/Board';
import { Inbox, Conversation } from './ix/Sections';
import { Market, MarketItem, MarketCart } from './ix/Market';
import { Services, Provider, ServiceCart, BookingDetail, MyService } from './ix/Services';
import { HomePage } from './ix/Home';
import { AccountSettingsPage, MePage, PaymentSettingsPage } from './ix/Me';
import { NotificationsPage } from './ix/Notifications';
import { MainOrdersPage, MarketOrdersPage } from './ix/Orders';
import { ListingPage, SellEditPage, SellNewPage } from './pages/Listings';
import { LoginPage } from './pages/Login';
import { OrderPage } from './pages/Order';
import { OrdersPage } from './pages/Orders';
import { ShopPage } from './pages/Shop';
import { ShopReviewsPage as CustomerShopReviewsPage } from './pages/ShopReviews';
import { MenuEditPage, MenuManagePage } from './pages/seller/Menu';
import { MyShopPage } from './pages/seller/MyShop';
import { RoundNewPage, RoundPage } from './pages/seller/Rounds';
import { SalesPage } from './pages/seller/Sales';
import { ShopReviewsPage } from './pages/seller/Reviews';
import { ShopSettingsPage } from './pages/seller/Settings';

/** Food section pages that show the food footer (prototype food.html `nav()`). */
const FOOD_TABS = ['/food', '/cart', '/food/orders', '/food/chat', '/seller'];
/** Main screens (home, รายการ, ฉัน, ซื้อขาย, บริการ, กระทู้) are styled by main.css; the rest is the Grab-style food section. */
const IX = /^\/($|login$|orders$|me(?:\/.*)?$|notifications$|market|svc|board)/;

function Shell() {
  const loc = useLocation();
  const { me } = useAuth();
  const ix = IX.test(loc.pathname);
  const showNav = FOOD_TABS.includes(loc.pathname);
  const toPay = useApi<Paged<OrderDto>>(me ? '/orders?scope=buyer&tab=active&kind=food&pageSize=20' : null, { pollMs: 30_000 });
  const counts = useApi<{ new: number; cooking: number; awaiting_pay: number }>(me ? '/orders/seller-counts' : null, { pollMs: 30_000 });
  const buyerBadge = toPay.data?.items.filter((o) => o.payRequestedAt && o.payment?.status !== 'confirmed' && o.payment?.status !== 'slip_uploaded').length ?? 0;
  const sellerBadge = counts.data ? counts.data.new : 0;
  const previousNew = useRef<number | null>(null);
  useEffect(() => {
    const next = counts.data?.new;
    if (next == null) return;
    if (previousNew.current !== null && next > previousNew.current) {
      toast('ออเดอร์มาแล้ว');
      if ('speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance('ออเดอร์มาแล้ว'));
    }
    previousNew.current = next;
  }, [counts.data?.new]);
  const publicPage = /^(\/|\/login|\/food|\/shop\/[^/]+(?:\/reviews)?|\/cart(?:\/[^/]+)?|\/market|\/market\/cart|\/market\/item\/[^/]+|\/board|\/board\/[^/]+|\/search|\/browse\/[^/]+)$/.test(loc.pathname)
    && loc.pathname !== '/board/new';
  if (!me && !publicPage) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (me && loc.pathname === '/login') {
    return <Navigate to="/" replace />;
  }
  return (
    <div id="app" style={{ paddingBottom: 0 }}>
      <div className={ix ? undefined : 'fx'}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/orders" element={<MainOrdersPage />} />
          <Route path="/me" element={<MePage />} />
          <Route path="/me/account-settings" element={<AccountSettingsPage />} />
          <Route path="/me/payment-settings" element={<PaymentSettingsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />

          <Route path="/market" element={<Market />} />
          <Route path="/market/mine" element={<Market mine />} />
          <Route path="/market/item/:id" element={<MarketItem />} />
          <Route path="/market/cart" element={<MarketCart />} />
          <Route path="/market/orders" element={<MarketOrdersPage />} />
          <Route path="/svc" element={<Services />} />
          <Route path="/svc/p/:id" element={<Provider />} />
          <Route path="/svc/cart" element={<ServiceCart />} />
          <Route path="/svc/mine" element={<MyService />} />
          <Route path="/svc/booking/:id" element={<BookingDetail />} />
          {(['market', 'svc'] as const).map(section => (
            <Route key={section} path={section}>
              <Route path="chat" element={<Inbox section={section} />} />
              <Route path="chat/:id" element={<Conversation section={section} />} />
            </Route>
          ))}
          <Route path="/board" element={<Board />} />
          <Route path="/board/new" element={<NewPost />} />
          <Route path="/board/:id/edit" element={<EditPost />} />
          <Route path="/board/:id" element={<Topic />} />
          <Route path="/food" element={<FoodHomePage />} />
          <Route path="/food/orders" element={<OrdersPage />} />
          <Route path="/food/chat" element={<FoodChatPage />} />
          <Route path="/shop/:id" element={<ShopPage />} />
          <Route path="/shop/:id/reviews" element={<CustomerShopReviewsPage />} />
          <Route path="/cart" element={<CartsPage />} />
          <Route path="/cart/:shopId" element={<CartPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/browse/:kind" element={<BrowsePage />} />
          <Route path="/order/:id/chat" element={<ChatPage />} />
          <Route path="/order/:id" element={<OrderPage />} />
          <Route path="/listing/:id" element={<ListingPage />} />
          <Route path="/sell/new" element={<SellNewPage />} />
          <Route path="/sell/edit/:id" element={<SellEditPage />} />
          <Route path="/seller" element={<MyShopPage />} />
          <Route path="/seller/settings" element={<ShopSettingsPage />} />
          <Route path="/seller/menu" element={<MenuManagePage />} />
          <Route path="/seller/menu/new" element={<MenuEditPage />} />
          <Route path="/seller/menu/:id" element={<MenuEditPage />} />
          <Route path="/seller/rounds/new" element={<RoundNewPage />} />
          <Route path="/seller/rounds/:id" element={<RoundPage />} />
          <Route path="/seller/sales" element={<SalesPage />} />
          <Route path="/seller/reviews" element={<ShopReviewsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {(loc.pathname === '/login' || loc.pathname === '/me') && (
          <footer className={`site-credit${showNav || ix ? ' site-credit-with-nav' : ''}`}>
            <span>© {new Date().getFullYear()} IN ZENITHS</span>
            <span>Talat Lokbaan · Built by <a href="https://inzeniths.com" target="_blank" rel="noopener noreferrer">IN ZENITHS</a></span>
          </footer>
        )}
        {showNav && <BottomNav buyerBadge={buyerBadge} sellerBadge={sellerBadge} />}
      </div>
    </div>
  );
}

export function App() {
  const { loading } = useAuth();
  if (loading)
    return (
      <div id="app">
        <div className="splash" role="status" aria-live="polite">ตลาดลูกบ้าน</div>
      </div>
    );
  return (
    <>
      <Toaster />
      <HashRouter>
        <CartProvider>
          <Shell />
        </CartProvider>
      </HashRouter>
    </>
  );
}
