import type { MyShopDto } from '@sunnymart/shared';
import { useNavigate } from 'react-router-dom';
import { Loading, TopBar } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { ShopForm } from './ShopForm';

export function ShopSettingsPage() {
  const shop = useApi<MyShopDto>('/my/shop');
  const nav = useNavigate();
  return (
    <main className="page">
      <TopBar title="ตั้งค่าร้าน" />
      <section className="pad">{shop.data ? <ShopForm initial={shop.data} onSaved={() => nav('/seller')} /> : <Loading />}</section>
    </main>
  );
}
