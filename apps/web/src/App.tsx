import { LineBrowserBanner } from './components/LineBrowserBanner';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Suspense, lazy, useEffect, useRef, type ComponentType } from 'react';
import { api } from './lib/api';
import { buyerStepNotices, chatNotices, finishedNotice, notificationNotices, sellerNewNotices, sellerSlipNotices } from './lib/liveNotices';
import { markNotificationRead, reloadNotifications, setNotifications, type NotificationRow } from './lib/inbox';
import { BottomNav, ConfirmHost, Loading, NoticeToaster, Toaster } from './components/ui';
import { PhoneVerifySheet } from './components/PhoneVerify';
import { loudest, type OrderDto, type Paged, type UnreadChatsDto } from '@sunnymart/shared';
import { announceOrdersChanged, notice, useApi, type Notice } from './lib/hooks';
import { onWorkerMessage, syncPush } from './lib/push';
import { playLevel, soundEnabled, speak } from './lib/sound';
import { useAuth } from './lib/auth';
import { CartProvider } from './lib/cart';
import { HomePage } from './ix/Home';
import { LoginPage } from './pages/Login';
import { takeAfterLogin } from './lib/login-gate';

/**
 * Every page except home and login loads on first visit, so opening the app only parses
 * the code it shows. Each source file becomes its own chunk (all precached by the service worker).
 */
function page<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(async () => ({ default: (await load())[name] as M[K] & ComponentType<any> }));
}
const admin = () => import('./pages/Admin');
const cart = () => import('./pages/Cart');
const browse = () => import('./pages/Browse');
const board = () => import('./ix/Board');
const sections = () => import('./ix/Sections');
const market = () => import('./ix/Market');
const services = () => import('./ix/Services');
const me = () => import('./ix/Me');
const orders = () => import('./ix/Orders');
const listings = () => import('./pages/Listings');
const menu = () => import('./pages/seller/Menu');
const rounds = () => import('./pages/seller/Rounds');

const AdminPage = page(admin, 'AdminPage');
const CartPage = page(cart, 'CartPage');
const CartsPage = page(cart, 'CartsPage');
const BrowsePage = page(browse, 'BrowsePage');
const SearchPage = page(browse, 'SearchPage');
const ChatPage = page(() => import('./pages/Chat'), 'ChatPage');
const FoodHomePage = page(() => import('./pages/FoodHome'), 'FoodHomePage');
const FoodChatPage = page(() => import('./pages/FoodChat'), 'FoodChatPage');
const Board = page(board, 'Board');
const EditPost = page(board, 'EditPost');
const NewPost = page(board, 'NewPost');
const Topic = page(board, 'Topic');
const Inbox = page(sections, 'Inbox');
const Conversation = page(sections, 'Conversation');
const Market = page(market, 'Market');
const MarketItem = page(market, 'MarketItem');
const MarketCart = page(market, 'MarketCart');
const Services = page(services, 'Services');
const Provider = page(services, 'Provider');
const ServiceCart = page(services, 'ServiceCart');
const BookingDetail = page(services, 'BookingDetail');
const MyService = page(services, 'MyService');
const AccountSettingsPage = page(me, 'AccountSettingsPage');
const MePage = page(me, 'MePage');
const PaymentSettingsPage = page(me, 'PaymentSettingsPage');
const NotificationsPage = page(() => import('./ix/Notifications'), 'NotificationsPage');
const MainOrdersPage = page(orders, 'MainOrdersPage');
const MarketOrdersPage = page(orders, 'MarketOrdersPage');
const ListingPage = page(listings, 'ListingPage');
const SellEditPage = page(listings, 'SellEditPage');
const SellNewPage = page(listings, 'SellNewPage');
const OrderPage = page(() => import('./pages/Order'), 'OrderPage');
const OrdersPage = page(() => import('./pages/Orders'), 'OrdersPage');
const ShopPage = page(() => import('./pages/Shop'), 'ShopPage');
const ShortLinkPage = page(() => import('./pages/ShortLink'), 'ShortLinkPage');
const CustomerShopReviewsPage = page(() => import('./pages/ShopReviews'), 'ShopReviewsPage');
const MenuEditPage = page(menu, 'MenuEditPage');
const MenuManagePage = page(menu, 'MenuManagePage');
const MyShopPage = page(() => import('./pages/seller/MyShop'), 'MyShopPage');
const RoundNewPage = page(rounds, 'RoundNewPage');
const RoundPage = page(rounds, 'RoundPage');
const SalesPage = page(() => import('./pages/seller/Sales'), 'SalesPage');
const ShopReviewsPage = page(() => import('./pages/seller/Reviews'), 'ShopReviewsPage');
const ShopSettingsPage = page(() => import('./pages/seller/Settings'), 'ShopSettingsPage');

/** Food section pages that show the food footer (prototype food.html `nav()`). */
const FOOD_TABS = ['/food', '/cart', '/food/orders', '/food/chat', '/seller'];
/** Main screens (home, รายการ, ฉัน, ซื้อขาย, บริการ, กระทู้) are styled by main.css; the rest is the Grab-style food section. */
const IX = /^\/($|login$|orders$|me(?:\/.*)?$|notifications$|market|svc|board)/;

/** Shows heads-ups and rings once, as loud as the most urgent of them. */
function announce(notices: Notice[]) {
  notices.forEach(notice);
  playLevel(loudest(notices.map((n) => n.level)));
}

/**
 * Live heads-ups while the app is open, built from data the app already polls: order steps,
 * a slip arriving for a seller, and new unread notifications. A push arriving while the app is
 * on screen only makes these polls run at once, so nothing is announced twice.
 */
function useLiveNotices(signedIn: boolean) {
  // Buyer: every in-progress order, all kinds.
  const buyer = useApi<Paged<OrderDto>>(signedIn ? '/orders?scope=buyer&tab=active&pageSize=50' : null, { pollMs: 30_000, quiet: true });
  const buyerOrders = buyer.data?.items ?? null;
  const prevBuyer = useRef<OrderDto[] | null>(null);
  useEffect(() => {
    if (!buyerOrders) return;
    const { notices, gone } = buyerStepNotices(prevBuyer.current, buyerOrders);
    prevBuyer.current = buyerOrders;
    announce(notices);
    if (notices.length || gone.length) announceOrdersChanged();
    for (const id of gone) {
      void api<OrderDto>(`/orders/${id}`).then((o) => {
        const n = finishedNotice(o);
        if (n) announce([n]);
      }).catch(() => undefined);
    }
  }, [buyerOrders]);

  // Sellers must notice a new order quickly: check every 10 seconds (the request is a cheap count).
  const sellerCounts = useApi<{ new: number; cooking: number; awaiting_pay: number }>(signedIn ? '/orders/seller-counts' : null, { pollMs: 10_000, quiet: true });
  const counts = sellerCounts.data;
  // Seller: when the waiting count changes, look at the waiting orders and announce the new ones.
  const knownNew = useRef<Set<string> | null>(null);
  useEffect(() => {
    const n = counts?.new;
    if (n == null) return;
    if (n === 0) {
      knownNew.current = new Set();
      return;
    }
    void api<Paged<OrderDto>>('/orders?scope=seller&tab=new&pageSize=50').then(({ items }) => {
      const notices = sellerNewNotices(knownNew.current, items);
      knownNew.current = new Set(items.map((o) => o.id));
      // Several orders at once become one heads-up, so none hides behind another.
      if (notices.length > 1) announce([{ title: `ออเดอร์ใหม่ ${notices.length} รายการ`, body: notices.map((n) => n.body).join(' · '), href: '/seller', level: 'urgent' }]);
      else announce(notices);
      if (notices.length) {
        announceOrdersChanged();
        // Sellers also hear it said: their phone is often face down next to the stove. Buyers only hear the bell.
        if (soundEnabled()) speak(notices.length > 1 ? `ออเดอร์ใหม่ ${notices.length} รายการ` : 'ออเดอร์มาแล้ว');
      }
    }).catch(() => undefined);
  }, [counts?.new]);

  // Seller orders waiting for money: only polled while there are some.
  const sellerPay = useApi<Paged<OrderDto>>(counts?.awaiting_pay ? '/orders?scope=seller&tab=awaiting_pay&pageSize=50' : null, { pollMs: 30_000, quiet: true });
  const prevSeller = useRef<OrderDto[] | null>(null);
  useEffect(() => {
    if (!counts?.awaiting_pay) prevSeller.current = null;
  }, [counts?.awaiting_pay]);
  useEffect(() => {
    if (!sellerPay.data || !counts?.awaiting_pay) return;
    announce(sellerSlipNotices(prevSeller.current, sellerPay.data.items));
    prevSeller.current = sellerPay.data.items;
  }, [sellerPay.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // New chat messages, unless that section's chats are already on screen.
  const chats = useApi<UnreadChatsDto>(signedIn ? '/chats/unread' : null, { pollMs: 15_000, quiet: true });
  const unreadChats = chats.data;
  const prevChats = useRef<UnreadChatsDto | null>(null);
  useEffect(() => {
    if (!unreadChats) return;
    announce(chatNotices(prevChats.current, unreadChats, window.location.hash.slice(1)));
    prevChats.current = unreadChats;
  }, [unreadChats]);

  const notifications = useApi<NotificationRow[]>(signedIn ? '/notifications' : null, { pollMs: 30_000, quiet: true });
  const seenNotifications = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!notifications.data) return;
    // Bells and the notifications page read the same rows, so their counts move with the toast.
    setNotifications(notifications.data);
    const fresh = notificationNotices(seenNotifications.current, notifications.data);
    announce(fresh.map(({ id, ...n }) => ({ ...n, onOpen: () => markNotificationRead(id) })));
    // A new booking request is the provider's "new order": say it too.
    if (soundEnabled() && notifications.data.some((n) => n.kind === 'booking_new' && fresh.some((f) => f.id === n.id))) speak('มีคำขอจองบริการใหม่');
    seenNotifications.current = new Set(notifications.data.map((n) => n.id));
  }, [notifications.data]);

  // Push: on this device, keep the subscription current; while open, react at once.
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    if (signedIn) void syncPush().catch(() => undefined);
  }, [signedIn]);
  const reloads = useRef({ buyer: buyer.reload, sellerCounts: sellerCounts.reload, sellerPay: sellerPay.reload, chats: chats.reload, notifications: notifications.reload });
  reloads.current = { buyer: buyer.reload, sellerCounts: sellerCounts.reload, sellerPay: sellerPay.reload, chats: chats.reload, notifications: notifications.reload };
  useEffect(() => {
    if (!signedIn) return;
    return onWorkerMessage((m) => {
      if (m.type === 'open') {
        if (m.id) markNotificationRead(m.id);
        nav(m.href);
        return;
      }
      // Fetch now instead of at the next poll; the polls above then announce and ring.
      const r = reloads.current;
      void Promise.all([r.buyer(), r.sellerCounts(), r.sellerPay(), r.chats(), r.notifications()]).catch(() => undefined);
    });
  }, [signedIn, nav]);
  // Opened by tapping a notification while the app was closed: ?pushRead=<id> marks it read.
  useEffect(() => {
    const id = new URLSearchParams(loc.search).get('pushRead');
    if (!signedIn || !id) return;
    void api('/notifications/read', { body: { id } }).then(() => reloadNotifications()).catch(() => undefined);
    const rest = new URLSearchParams(loc.search);
    rest.delete('pushRead');
    nav({ pathname: loc.pathname, search: rest.size ? `?${rest}` : '' }, { replace: true });
  }, [signedIn, loc.pathname, loc.search, nav]);
}

function Shell() {
  const loc = useLocation();
  const { me } = useAuth();
  const ix = IX.test(loc.pathname);
  const showNav = FOOD_TABS.includes(loc.pathname);
  useLiveNotices(!!me);
  const isAdminRoute = loc.pathname === '/admin';
  const publicPage = isAdminRoute || /^(\/|\/login|\/food|\/shop\/[^/]+(?:\/reviews)?|\/cart(?:\/[^/]+)?|\/market|\/market\/cart|\/market\/item\/[^/]+|\/board|\/board\/[^/]+|\/search|\/browse\/[^/]+|\/s\/[^/]+(?:\/[^/]+)?|\/m\/[^/]+)$/.test(loc.pathname)
    && loc.pathname !== '/board/new';
  if (!me && !publicPage) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (me && loc.pathname === '/login') {
    // Back to the page that asked for login (cart, item, chat), not always the home page.
    return <Navigate to={takeAfterLogin((loc.state as { from?: unknown } | null)?.from)} replace />;
  }
  return (
    <div id="app" style={{ paddingBottom: 0 }}>
      <div className={ix ? undefined : 'fx'}>
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/orders" element={<MainOrdersPage />} />
          <Route path="/me" element={<MePage />} />
          <Route path="/me/account-settings" element={<AccountSettingsPage />} />
          {/* Notification settings now live on the Me page. */}
          <Route path="/me/notification-settings" element={<Navigate to="/me" replace />} />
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
          <Route path="/s/:code/:item?" element={<ShortLinkPage kind="shop" />} />
          <Route path="/m/:code" element={<ShortLinkPage kind="listing" />} />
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
        </Suspense>
        {(loc.pathname === '/login' || loc.pathname === '/me') && (
          <footer className={`site-credit${showNav || ix ? ' site-credit-with-nav' : ''}`}>
            <span>© {new Date().getFullYear()} IN ZENITHS</span>
            <span>Talat Lokbaan · Built by <a href="https://inzeniths.com" target="_blank" rel="noopener noreferrer">IN ZENITHS</a></span>
          </footer>
        )}
        {showNav && <BottomNav />}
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
      <ConfirmHost />
      <LineBrowserBanner />
      <HashRouter>
        {/* Inside the router so a tapped heads-up navigates like any in-app link (back works). */}
        <NoticeToaster />
        <CartProvider>
          <Shell />
          <PhoneVerifySheet />
        </CartProvider>
      </HashRouter>
    </>
  );
}
