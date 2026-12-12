import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { BottomNav, Toaster } from './components/ui';
import { useAuth } from './lib/auth';
import { CartProvider } from './lib/cart';
import { AdminPage } from './pages/Admin';
import { CartPage } from './pages/Cart';
import { HomePage } from './pages/Home';
import { ListingPage, SellNewPage } from './pages/Listings';
import { LoginPage } from './pages/Login';
import { MePage } from './pages/Me';
import { OrderPage } from './pages/Order';
import { OrdersPage } from './pages/Orders';
import { ShopPage } from './pages/Shop';
import { MenuEditPage, MenuManagePage } from './pages/seller/Menu';
import { MyShopPage } from './pages/seller/MyShop';
import { RoundNewPage, RoundPage } from './pages/seller/Rounds';
import { SalesPage } from './pages/seller/Sales';
import { ShopSettingsPage } from './pages/seller/Settings';

const TAB_ROOTS = ['/', '/cart', '/orders', '/seller', '/me'];

function Shell() {
  const loc = useLocation();
  const showNav = TAB_ROOTS.includes(loc.pathname);
  return (
    <div className={showNav ? 'with-nav' : ''}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/shop/:id" element={<ShopPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/order/:id" element={<OrderPage />} />
        <Route path="/listing/:id" element={<ListingPage />} />
        <Route path="/sell/new" element={<SellNewPage />} />
        <Route path="/me" element={<MePage />} />
        <Route path="/seller" element={<MyShopPage />} />
        <Route path="/seller/settings" element={<ShopSettingsPage />} />
        <Route path="/seller/menu" element={<MenuManagePage />} />
        <Route path="/seller/menu/new" element={<MenuEditPage />} />
        <Route path="/seller/menu/:id" element={<MenuEditPage />} />
        <Route path="/seller/rounds/new" element={<RoundNewPage />} />
        <Route path="/seller/rounds/:id" element={<RoundPage />} />
        <Route path="/seller/sales" element={<SalesPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {showNav && <BottomNav />}
    </div>
  );
}

export function App() {
  const { me, loading } = useAuth();
  if (loading) return <div className="splash">กำลังโหลด…</div>;
  return (
    <>
      <Toaster />
      {me ? (
        <HashRouter>
          <CartProvider>
            <Shell />
          </CartProvider>
        </HashRouter>
      ) : (
        <LoginPage />
      )}
    </>
  );
}
