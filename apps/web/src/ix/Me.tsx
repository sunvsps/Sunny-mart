import type { Me, OtpRequestResponse } from '@sunnymart/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, upload } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast, useAction, useApi } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { Ic } from './icons';
import { Avatar, Footer, Ix, MAIN_NAV, PhotoCrop, Sheet } from './kit';

type Otp = { k: 'phone' | 'email'; step: 1 | 2; v: string; dev?: string };
type NotificationRow = { id: string; title: string; body: string; href: string | null; readAt: string | null; createdAt: string };
type ReportRow = { id: string; reason: string; detail: string | null; status: string; result: string | null; createdAt: string };
type Trust = { phoneVerified: boolean; completedOrders: number; completedBookings: number; reviews: number; openReports: number };

/** หน้า "ฉัน": name, photo (cropped), phone with SMS OTP, email with email OTP, language, delete profile. */
export function MePage() {
  const { me, setMe, signOut } = useAuth();
  const { L, lang, setLang } = useLang();
  const { busy, run } = useAction();
  const [crop, setCrop] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const [name, setName] = useState('');
  const [otp, setOtp] = useState<Otp | null>(null);
  const [code, setCode] = useState('');
  const [del, setDel] = useState(false);
  const [confirm, setConfirm] = useState('');
  const notifications = useApi<NotificationRow[]>('/notifications', { pollMs: 30_000 });
  const reports = useApi<ReportRow[]>('/my/reports', { pollMs: 30_000 });
  const trust = useApi<Trust>('/me/trust', { pollMs: 60_000 });
  if (!me) return null;

  const sendOtp = () =>
    run(async () => {
      const o = otp!;
      const r = await api<OtpRequestResponse>(`/me/${o.k}/request`, { body: o.k === 'email' ? { email: o.v } : { phone: o.v } });
      setCode('');
      setOtp({ ...o, step: 2, dev: r.devCode });
    }).catch(() => undefined);
  const verifyOtp = () =>
    run(async () => {
      const o = otp!;
      setMe(await api<Me>(`/me/${o.k}/verify`, { body: o.k === 'email' ? { email: o.v, code } : { phone: o.v, code } }));
      setOtp(null);
    }, L('ยืนยันแล้ว', 'Verified')).catch(() => undefined);

  return (
    <Ix>
      <div className="bar">
        <h2 style={{ paddingLeft: 8 }}>{L('ฉัน', 'Me')}</h2>
      </div>
      <div className="pad" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <button style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', position: 'relative' }} aria-label={L('เปลี่ยนรูปโปรไฟล์', 'Change photo')} onClick={() => setCrop(true)}>
          <Avatar size={76} />
          <span className="add" style={{ position: 'absolute', right: -4, bottom: -4, width: 30, height: 30 }}>
            <Ic n="camera" />
          </span>
        </button>
        <div style={{ flex: 1 }}>
          <h2 style={{ fontSize: 22 }}>{me.nickname}</h2>
          <div className="meta">
            {L('ห้อง', 'Room')} {me.room} · Life Sathorn Sierra
          </div>
        </div>
      </div>
      <div className="lst">
        <div className="li" style={{ display: 'block' }}>
          <b>{L('ความน่าเชื่อถือของฉัน', 'My trust')}</b>
          <small>{trust.data?.phoneVerified ? L('เบอร์โทรยืนยันแล้ว ✓', 'Phone verified ✓') : ''} · {L('ทำรายการสำเร็จ', 'Completed')} {(trust.data?.completedOrders ?? 0) + (trust.data?.completedBookings ?? 0)} · {L('รีวิว', 'Reviews')} {trust.data?.reviews ?? 0}</small>
        </div>
        <div className="li" style={{ display: 'block' }}>
          <b>{L('การแจ้งเตือน', 'Notifications')} {notifications.data?.some(n => !n.readAt) && <span className="pill ok">{notifications.data.filter(n => !n.readAt).length}</span>}</b>
          {notifications.data?.slice(0, 5).map(n => <Link key={n.id} to={n.href ?? '/me'} onClick={() => void api('/notifications/read', { body: { id: n.id } })} style={{ display: 'block', padding: '8px 0', borderBottom: '1px solid var(--line)', opacity: n.readAt ? .65 : 1 }}><b>{n.title}</b><small>{n.body}</small></Link>)}
          {notifications.data?.length === 0 && <small>{L('ยังไม่มีการแจ้งเตือน', 'No notifications')}</small>}
        </div>
        <div className="li" style={{ display: 'block' }}>
          <b>{L('เรื่องร้องเรียนของฉัน', 'My reports')}</b>
          {reports.data?.slice(0, 3).map(r => <small key={r.id} style={{ display: 'block', padding: '5px 0' }}>{r.reason} · {r.status === 'open' ? L('รับเรื่องแล้ว', 'Open') : r.status === 'reviewing' ? L('กำลังตรวจสอบ', 'Reviewing') : r.status === 'resolved' ? L('จัดการแล้ว', 'Resolved') : L('ปิดเรื่อง', 'Dismissed')}</small>)}
          {reports.data?.length === 0 && <small>{L('ยังไม่มีเรื่องร้องเรียน', 'No reports')}</small>}
        </div>
        <button
          className="li"
          onClick={() => {
            setName(me.nickname);
            setNameOpen(true);
          }}
        >
          <Ic n="user" />
          <div className="b">
            {L('ชื่อที่แสดง', 'Display name')}
            <small>{me.nickname}</small>
          </div>
          <Ic n="chev" />
        </button>
        <button className="li" onClick={() => setOtp({ k: 'phone', step: 1, v: '' })}>
          <Ic n="phone" />
          <div className="b">
            {L('เบอร์โทร', 'Phone')} <span className="pill ok">{L('ยืนยันแล้ว', 'Verified')}</span>
            <small>
              {me.phoneMasked} · {L('แก้แล้วส่ง OTP ทาง SMS', 'Changes need an SMS OTP')}
            </small>
          </div>
          <Ic n="chev" />
        </button>
        <button className="li" onClick={() => setOtp({ k: 'email', step: 1, v: '' })}>
          <Ic n="mail" />
          <div className="b">
            {L('อีเมล', 'Email')} {me.email ? <span className="pill ok">{L('ยืนยันแล้ว', 'Verified')}</span> : <span className="pill">{L('ยังไม่ได้ใส่', 'Not added')}</span>}
            <small>
              {me.email ?? L('เพิ่มอีเมล', 'Add an email')} · {L('แก้แล้วส่ง OTP ทางอีเมล', 'Changes need an email OTP')}
            </small>
          </div>
          <Ic n="chev" />
        </button>
        <div className="li" style={{ cursor: 'default' }}>
          <Ic n="globe" />
          <div className="b">
            {L('ภาษา', 'Language')}
            <small>{L('ใช้กับทุกหน้าในแอป', 'Applies to the whole app')}</small>
          </div>
          <div className="seg" style={{ width: 150 }}>
            <button className={lang === 'th' ? 'on' : ''} onClick={() => setLang('th')}>
              ไทย
            </button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
              EN
            </button>
          </div>
        </div>
        {me.role === 'admin' && (
          <Link className="li" to="/admin">
            <Ic n="lock" />
            <div className="b">{L('แอดมินคอนโด', 'Condo admin')}</div>
            <Ic n="chev" />
          </Link>
        )}
        <button className="li" onClick={() => void signOut()}>
          <Ic n="back" />
          <div className="b">{L('ออกจากระบบ', 'Sign out')}</div>
        </button>
        <button
          className="li red"
          onClick={() => {
            setConfirm('');
            setDel(true);
          }}
        >
          <Ic n="trash" />
          <div className="b">
            {L('ลบโปรไฟล์', 'Delete profile')}
            <small style={{ color: 'var(--mut)' }}>{L('ลบบัญชีและข้อมูลส่วนตัวถาวร', 'Permanently remove your account')}</small>
          </div>
        </button>
      </div>
      <Footer items={MAIN_NAV} />

      <PhotoCrop
        open={crop}
        onClose={() => setCrop(false)}
        kind="round"
        onDone={(blob) =>
          void run(async () => {
            const { url } = await upload<{ url: string }>('/uploads', blob);
            setMe(await api<Me>('/me', { method: 'PATCH', body: { avatarUrl: url } }));
          }, L('เปลี่ยนรูปโปรไฟล์แล้ว', 'Profile photo updated')).catch(() => undefined)
        }
      />

      <Sheet open={nameOpen} onClose={() => setNameOpen(false)}>
        <h2>{L('แก้ชื่อที่แสดง', 'Edit display name')}</h2>
        <input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} aria-label={L('ชื่อที่แสดง', 'Display name')} />
        <br />
        <br />
        <button
          className="btn y"
          disabled={busy || !name.trim()}
          onClick={() =>
            void run(async () => {
              setMe(await api<Me>('/me', { method: 'PATCH', body: { nickname: name.trim() } }));
              setNameOpen(false);
            }, L('บันทึกแล้ว', 'Saved')).catch(() => undefined)
          }
        >
          {L('บันทึก', 'Save')}
        </button>
      </Sheet>

      <Sheet open={!!otp} onClose={() => setOtp(null)}>
        {otp?.step === 1 ? (
          <>
            <h2>{otp.k === 'email' ? L('เปลี่ยนอีเมล', 'Change email') : L('เปลี่ยนเบอร์โทร', 'Change phone')}</h2>
            <p className="hint">{otp.k === 'email' ? L('เราจะส่งรหัส 6 หลักไปที่อีเมลใหม่', "We'll email a 6-digit code") : L('เราจะส่งรหัส 6 หลักทาง SMS ไปที่เบอร์ใหม่', "We'll text a 6-digit code")}</p>
            <label className="l" htmlFor="ov1">
              {otp.k === 'email' ? L('อีเมลใหม่', 'New email') : L('เบอร์ใหม่', 'New number')}
            </label>
            <input
              id="ov1"
              autoFocus
              {...(otp.k === 'email' ? { type: 'email' } : { inputMode: 'tel' as const })}
              placeholder={otp.k === 'email' ? 'name@email.com' : '08x-xxx-xxxx'}
              value={otp.v}
              onChange={(e) => setOtp({ ...otp, v: e.target.value })}
            />
            <br />
            <br />
            <button
              className="btn y"
              disabled={busy}
              onClick={() => {
                const ok = otp.k === 'email' ? /^\S+@\S+\.\S+$/.test(otp.v.trim()) : otp.v.replace(/\D/g, '').length >= 9;
                if (!ok) toast(L('รูปแบบไม่ถูกต้อง', 'Invalid format'), 'error');
                else void sendOtp();
              }}
            >
              {L('ส่งรหัส OTP', 'Send OTP')}
            </button>
          </>
        ) : otp ? (
          <>
            <h2>{L('ใส่รหัส OTP', 'Enter the code')}</h2>
            <p className="hint">
              {L('ส่งรหัสไปที่', 'Code sent to')} <b>{otp.v}</b> {otp.k === 'email' ? L('(เช็กกล่องอีเมล)', '(check your inbox)') : '(SMS)'}
            </p>
            <input className="otp" autoFocus inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="OTP" />
            <p className="hint">{L('ส่งใหม่ได้ใน 60 วินาที', 'Resend in 60s')}</p>
            {otp.dev && (
              <button className="btn demo" onClick={() => setCode(otp.dev!)}>
                {L('โหมดทดสอบ: ใส่รหัส', 'Test mode: fill code')} {otp.dev}
              </button>
            )}
            <br />
            <button className="btn y" disabled={busy || code.length !== 6} onClick={() => void verifyOtp()}>
              {L('ยืนยัน', 'Verify')}
            </button>
          </>
        ) : null}
      </Sheet>

      <Sheet open={del} onClose={() => setDel(false)}>
        <h2 style={{ color: 'var(--acc)' }}>{L('ลบโปรไฟล์ถาวร?', 'Delete profile permanently?')}</h2>
        <ul style={{ paddingLeft: 20, margin: '8px 0' }}>
          <li>{L('ลบชื่อ รูป เบอร์ อีเมล และห้อง', 'Removes name, photo, phone, email, room')}</li>
          <li>{L('ปิดร้านทุกหมวดของคุณ', 'Closes all your shops')}</li>
          <li>{L('ออเดอร์ที่ค้างต้องจบก่อนถึงลบได้', 'Open orders must finish first')}</li>
        </ul>
        <label className="l" htmlFor="dc">
          {L('พิมพ์คำว่า ลบ เพื่อยืนยัน', 'Type DELETE to confirm')}
        </label>
        <input id="dc" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <br />
        <br />
        <div className="btns">
          <button className="btn g" onClick={() => setDel(false)}>
            {L('ไม่ลบ', 'Keep')}
          </button>
          <button
            className="btn r"
            disabled={busy}
            onClick={() => {
              const v = confirm.trim();
              if (v !== 'ลบ' && v.toUpperCase() !== 'DELETE') {
                toast(L('พิมพ์คำว่า ลบ ก่อน', 'Type DELETE first'), 'error');
                return;
              }
              void run(async () => {
                await api('/me/delete', { body: { confirm: v } });
                setDel(false);
                await signOut();
              }, L('ลบโปรไฟล์แล้ว', 'Profile deleted')).catch(() => undefined);
            }}
          >
            {L('ลบโปรไฟล์', 'Delete')}
          </button>
        </div>
      </Sheet>
    </Ix>
  );
}
