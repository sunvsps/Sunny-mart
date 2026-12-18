import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { type ProviderCardDto, type BookingDto, type ServicePackageDto, formatBaht } from '@sunnymart/shared';
import { api, apiUrl, upload } from '../lib/api';
import { useAction, useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/lang';
import { Bar, Ix, PhotoCrop } from './kit';
import { BOOKING_ST } from './Orders';
import { ProviderRow, SVC_CATS } from './cards';
import { ChatButton, SectionPage, useBasket } from './Sections';

type Line = ServicePackageDto & { provider: string; providerId: string };
export function Services() {
  const { L } = useLang();
  const [cat, choose] = useState(''),
    [q, set] = useState('');
  const { data, error } = useApi<ProviderCardDto[]>('/services', { quiet: true });
  const rows = data?.filter(
    (p) => (!cat || p.category === cat) && [p.name, p.description, ...p.packages.map((x) => x.name)].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <SectionPage section="svc" title={L('บริการ', 'Services')}>
      <input type="search" placeholder={L('ค้นหาร้านหรือแพ็กเกจ', 'Search providers or packages')} value={q} onChange={(e) => set(e.target.value)} />
      <div className="chips">
        {([['', 'ทั้งหมด', 'All'], ...SVC_CATS] as const).map(([k, t, en]) => (
          <button key={k} className={'chip ' + (cat === k ? 'on' : '')} onClick={() => choose(k)}>
            {L(t, en)}
          </button>
        ))}
      </div>
      {error || rows?.map((p) => <ProviderRow p={p} key={p.id} />)}
      {rows?.length === 0 && <p className="empty">{L('ยังไม่มีร้านในหมวดนี้', 'No providers found')}</p>}
    </SectionPage>
  );
}
export function Provider() {
  const { id } = useParams(),
    { L } = useLang(),
    { me } = useAuth(),
    nav = useNavigate();
  const { add } = useBasket<Line>('svc');
  const { data, error } = useApi<ProviderCardDto[]>('/services', { quiet: true });
  const p = data?.find((v) => v.id === id);
  return (
    <Ix>
      <Bar back="/svc" title={L('ร้านบริการ', 'Provider')} />
      {error ||
        (p && (
          <div className="section-body">
            <img style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 18 }} src={apiUrl(p.photoUrl!)} alt="" />
            <h2>{p.name}</h2>
            {p.description}
            {p.owner.id !== me?.id && <ChatButton section="svc" id={p.id} />}
            {p.packages.map((x) => (
              <div className="box stack" key={x.id}>
                <h3>{x.name}</h3>
                <b>
                  {x.minutes} {L('นาที', 'min')} · {formatBaht(x.priceSatang)}
                </b>
                {p.owner.id !== me?.id && (
                  <button
                    className="btn y"
                    onClick={() => {
                      add({ ...x, provider: p.name, providerId: p.id });
                      nav('/svc/cart');
                    }}
                  >
                    {L('ใส่รถเข็นและเลือกเวลา', 'Add to cart & choose time')}
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}
      {data && !p && <p className="empty">{L('ไม่พบร้าน', 'Provider unavailable')}</p>}
    </Ix>
  );
}
export function ServiceCart() {
  const { items, remove } = useBasket<Line>('svc'),
    { L } = useLang(),
    { busy, run } = useAction(),
    nav = useNavigate();
  const providers = useApi<ProviderCardDto[]>('/services', { quiet: true });
  return (
    <SectionPage section="svc" title={L('รถเข็นบริการ', 'Service cart')} back="/svc">
      {providers.error}
      {items.map((i) => (
        <form
          className="stack box"
          key={i.id}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              const booking = await api<BookingDto>('/bookings', {
                body: { packageId: i.id, startAt: new Date(String(f.get('start')) + '+07:00').toISOString(), note: f.get('note') },
              });
              remove(i.id);
              nav('/svc/booking/' + booking.id);
            }).catch(() => {});
          }}
        >
          <Link to={'/svc/p/' + i.providerId}>
            <h3>
              {i.provider} · {i.name}
            </h3>
          </Link>
          <b>
            {i.minutes} {L('นาที', 'min')} · {formatBaht(i.priceSatang)}
          </b>
          {providers.data?.some((p) => p.packages.some((x) => x.id === i.id)) ? (
            <>
              <label>
                {L('วันและเวลา (ไทย)', 'Date & time (Bangkok)')}
                <input name="start" required type="datetime-local" />
              </label>
              <input name="note" maxLength={200} placeholder={L('หมายเหตุ', 'Note')} />
              <button className="btn y" disabled={busy}>
                {L('ส่งคำขอจอง', 'Request booking')}
              </button>
            </>
          ) : (
            providers.data && L('แพ็กเกจเปลี่ยนแล้ว กรุณาเลือกใหม่', 'Package changed. Please reselect.')
          )}
          <button disabled={busy} type="button" className="btn g" onClick={() => remove(i.id)}>
            {L('เอาออก', 'Remove')}
          </button>
        </form>
      ))}
      {!items.length && <p className="empty">{L('รถเข็นว่าง', 'Your cart is empty')}</p>}
    </SectionPage>
  );
}
function Booking({ b, seller = false, reload }: { b: BookingDto; seller?: boolean; reload: () => Promise<void> }) {
  const { L, lang } = useLang(),
    { run, busy } = useAction();
  const action = (status: string, label: string) => (
    <button
      disabled={busy}
      className={'btn ' + (status === 'declined' || status === 'cancelled' ? 'g' : 'y')}
      onClick={() =>
        run(async () => {
          await api('/bookings/' + b.id, { body: { status } });
          await reload();
        }).catch(() => {})
      }
    >
      {label}
    </button>
  );
  return (
    <div className="box stack">
      <small>
        #{b.number} · {L(...BOOKING_ST[b.status])}
      </small>
      <h3>{b.packageName}</h3>
      {seller ? b.buyer.nickname : b.provider.name}
      <b>
        {new Date(b.startAt).toLocaleString(lang, { timeZone: 'Asia/Bangkok' })} · {b.minutes} {L('นาที', 'min')} · {formatBaht(b.priceSatang)}
      </b>
      {b.note}
      {seller && b.status === 'pending' && (
        <>
          {action('confirmed', L('รับจอง', 'Confirm'))}
          {action('declined', L('ปฏิเสธ', 'Decline'))}
        </>
      )}
      {seller && b.status === 'confirmed' && action('done', L('ให้บริการเสร็จแล้ว', 'Complete'))}
      {!seller && ['pending', 'confirmed'].includes(b.status) && (
        <>
          <ChatButton section="svc" id={b.provider.id} />
          {action('cancelled', L('ยกเลิกการจอง', 'Cancel booking'))}
        </>
      )}
    </div>
  );
}
export function BookingDetail() {
  const { id } = useParams(),
    { L } = useLang();
  const { data, error, reload } = useApi<BookingDto[]>('/my/bookings?scope=buyer', { pollMs: 10000, quiet: true });
  const b = data?.find((x) => x.id === id);
  return (
    <Ix>
      <Bar back="/orders" title={L('การจอง', 'Booking')} />
      <div className="pad">
        {error || (b && <Booking b={b} reload={reload} />)}
        {data && !b && L('ไม่พบรายการ', 'Booking unavailable')}
      </div>
    </Ix>
  );
}

export function MyService() {
  const { me } = useAuth(),
    { L } = useLang();
  const providers = useApi<ProviderCardDto[]>('/services', { quiet: true });
  const { data, error, reload } = useApi<BookingDto[]>('/my/bookings?scope=seller', { pollMs: 15000, quiet: true });
  const mine = providers.data?.find((p) => p.owner.id === me?.id);
  const [edit, set] = useState(false);
  return (
    <SectionPage section="svc" title={L('ร้านบริการของฉัน', 'My services')} back="/svc">
      {providers.error ||
        (providers.data &&
          (edit || !mine ? (
            <ServiceForm
              initial={mine}
              saved={async () => {
                await providers.reload();
                set(false);
              }}
            />
          ) : (
            <>
              <ProviderRow p={mine} />
              <button className="btn g" onClick={() => set(true)}>
                {L('แก้ไขร้านและแพ็กเกจ', 'Edit shop & packages')}
              </button>
            </>
          )))}
      <h3>{L('รายการจอง', 'Bookings')}</h3>
      {error || data?.map((b) => <Booking key={b.id} b={b} seller reload={reload} />)}
      {data?.length === 0 && L('ยังไม่มีรายการจอง', 'No bookings yet')}
    </SectionPage>
  );
}
function ServiceForm({ initial, saved }: { initial?: ProviderCardDto; saved: () => Promise<void> }) {
  const { L } = useLang(),
    { busy, run } = useAction();
  const [crop, setCrop] = useState(false),
    [photo, setPhoto] = useState<{ blob: Blob; url: string }>();
  const [keys, setKeys] = useState(initial?.packages.map((p) => p.id) ?? ['first']);
  const src = photo?.url ?? (initial?.photoUrl ? apiUrl(initial.photoUrl) : null);
  return (
    <>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run(
            async () => {
              const photoUrl = photo ? (await upload<{ url: string }>('/uploads', photo.blob)).url : initial?.photoUrl;
              const packages = keys.map((k) => ({
                name: f.get('name' + k),
                minutes: Number(f.get('minutes' + k)),
                priceSatang: Math.round(Number(f.get('price' + k)) * 100),
              }));
              await api('/my/service', {
                method: 'PUT',
                body: { photoUrl, packages, name: f.get('shop'), description: f.get('description'), category: f.get('category') },
              });
              await saved();
            },
            L('บันทึกร้านแล้ว', 'Shop saved'),
          ).catch(() => {});
        }}
      >
        <button type="button" className="btn g" onClick={() => setCrop(true)}>
          {src && <img width={60} height={60} src={src} alt="" />}
          {L('เลือกรูปร้าน', 'Shop photo')}
        </button>
        <input name="shop" required maxLength={40} placeholder={L('ชื่อร้าน', 'Shop name')} defaultValue={initial?.name} />
        <select name="category" defaultValue={initial?.category}>
          {SVC_CATS.map(([k, t, en]) => (
            <option key={k} value={k}>
              {L(t, en)}
            </option>
          ))}
        </select>
        <textarea name="description" placeholder={L('แนะนำบริการ', 'About your services')} maxLength={300} defaultValue={initial?.description ?? ''} />
        {keys.map((k) => {
          const p = initial?.packages.find((x) => x.id === k);
          return (
            <div className="box stack" key={k}>
              <input required name={'name' + k} maxLength={60} placeholder={L('ชื่อแพ็กเกจ', 'Package name')} defaultValue={p?.name} />
              <label>
                {L('เวลา (นาที)', 'Minutes')}
                <input required type="number" min={15} max={600} name={'minutes' + k} defaultValue={p?.minutes ?? 60} />
              </label>
              <label>
                {L('ราคา (บาท)', 'Price (THB)')}
                <input required type="number" min={0} max={100000} step="0.01" name={'price' + k} defaultValue={p ? p.priceSatang / 100 : ''} />
              </label>
              {keys.length > 1 && (
                <button type="button" className="btn g" onClick={() => setKeys(keys.filter((x) => x !== k))}>
                  {L('ลบแพ็กเกจ', 'Remove package')}
                </button>
              )}
            </div>
          );
        })}
        {keys.length < 12 && (
          <button type="button" className="btn g" onClick={() => setKeys([...keys, crypto.randomUUID()])}>
            {L('+ เพิ่มแพ็กเกจ', '+ Add package')}
          </button>
        )}
        <button disabled={busy || !src} className="btn y">
          {L('บันทึกร้าน', 'Save shop')}
        </button>
      </form>
      <PhotoCrop open={crop} kind="square" onClose={() => setCrop(false)} onDone={(blob, url) => setPhoto({ blob, url })} />
    </>
  );
}
