import type { Me, OtpRequestResponse } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiFailure, upload } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast, useAction, useApi, useResendTimer } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { InstallApp } from '../components/InstallApp';
import { NotificationSettings } from './NotificationSettings';
import { Ic } from './icons';
import { Avatar, Bar, Ix, MainFooter, PhotoCrop, Sheet } from './kit';

type Otp = { k: 'phone' | 'email'; step: 1 | 2; v: string; dev?: string };
type ReportRow = { id: string; reason: string; detail: string | null; status: string; result: string | null; createdAt: string };
type Trust = { phoneVerified: boolean; completedOrders: number; completedBookings: number; reviews: number; openReports: number };
type PaymentSettings = { promptpayId: string | null; bankName: string | null; bankAccountName: string | null; bankAccountNumber: string };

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
  /** The last error for the phone/email sheet, shown inside it so it never goes unseen. */
  const [otpErr, setOtpErr] = useState('');
  const resend = useResendTimer();
  const reports = useApi<ReportRow[]>('/my/reports', { pollMs: 30_000 });
  const trust = useApi<Trust>('/me/trust', { pollMs: 60_000 });
  const paymentSettings = useApi<PaymentSettings>('/me/payment-settings', { quiet: true });
  const myShop = useApi<{ name: string }>('/my/shop', { quiet: true }); // No shop yet is normal here, not an error
  if (!me) return null;
  const channelOff = Boolean(otp && me.otpChannels && !me.otpChannels[otp.k === 'email' ? 'email' : 'sms']);
  const otpTarget = (o: Otp) => `${o.k}:${o.k === 'email' ? o.v.trim().toLowerCase() : o.v.replace(/\D/g, '')}`;
  const waitFor = otp ? resend.left(otpTarget(otp)) : 0;

  const sendOtp = () =>
    run(async () => {
      const o = otp!;
      const r = await api<OtpRequestResponse>(`/me/${o.k}/request`, { body: o.k === 'email' ? { email: o.v } : { phone: o.v } });
      resend.start(otpTarget(o), r.resendInSeconds);
      setCode('');
      setOtpErr('');
      setOtp({ ...o, step: 2, dev: r.devCode });
    }).catch((e) => setOtpErr(e instanceof ApiFailure ? e.message : L('ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง', 'Something went wrong. Try again.')));
  const verifyOtp = () =>
    run(async () => {
      const o = otp!;
      setMe(await api<Me>(`/me/${o.k}/verify`, { body: o.k === 'email' ? { email: o.v, code } : { phone: o.v, code } }));
      setOtp(null);
    }, L('ยืนยันแล้ว', 'Verified')).catch((e) => setOtpErr(e instanceof ApiFailure ? e.message : L('ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง', 'Something went wrong. Try again.')));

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
      <div className="me-stats">
        <div><b>{(trust.data?.completedOrders ?? 0) + (trust.data?.completedBookings ?? 0)}</b><small>{L('ซื้อขายสำเร็จ', 'Completed')}</small></div>
        <div><b>{trust.data?.reviews ?? 0}</b><small>{L('รีวิว', 'Reviews')}</small></div>
        <div><b>{me.email || trust.data?.phoneVerified ? '✓' : '–'}</b><small>{L('ยืนยันตัวตน', 'Verified')}</small></div>
      </div>
      <div className="me-sec">{L('ร้านของฉัน', 'My shops')}</div>
      <div className="me-shops">
        <Link to="/seller">
          <span className="me-shop-ic">🍳</span>
          <b>{myShop.data?.name ?? L('เปิดร้านอาหาร', 'Open a food shop')}</b>
          <small>{myShop.data ? L('จัดการออเดอร์ เมนู ยอดขาย', 'Orders, menu, sales') : L('ขายอาหารให้เพื่อนบ้าน', 'Sell food to neighbours')}</small>
        </Link>
        <Link to="/market/mine">
          <span className="me-shop-ic">🛍️</span>
          <b>{L('ขายของมือสอง', 'Sell items')}</b>
          <small>{L('ประกาศและออเดอร์ของฉัน', 'My listings and orders')}</small>
        </Link>
      </div>
      <NotificationSettings />
      <div className="me-sec">{L('บัญชีและการตั้งค่า', 'Account and settings')}</div>
      <div className="lst">
        <div className="li" style={{ cursor: 'default' }}>
          <Ic n="globe" />
          <div className="b">
            {L('ภาษา', 'Language')}
            <small>{L('เลือกภาษาที่ใช้ในแอป', 'Choose the app language')}</small>
          </div>
          <div className="lang" role="group" aria-label={L('ภาษา', 'Language')}>
            <button className={lang === 'th' ? 'on' : ''} aria-pressed={lang === 'th'} onClick={() => setLang('th')}>TH</button>
            <button className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          </div>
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
        <button className="li" onClick={() => { setOtpErr(''); setOtp({ k: 'phone', step: 1, v: '' }); }}>
          <Ic n="phone" />
          <div className="b">
            {L('เบอร์โทร', 'Phone')} {me.phoneMasked !== '—' && <span className="pill ok">{L('ยืนยันแล้ว', 'Verified')}</span>}
            <small>
              {me.phoneMasked === '—' ? L('เพิ่มเบอร์โทร', 'Add a phone number') : me.phoneMasked} · {L('ยืนยันด้วย OTP ทาง SMS', 'Requires an SMS OTP')}
            </small>
          </div>
          <Ic n="chev" />
        </button>
        <button className="li" onClick={() => { setOtpErr(''); setOtp({ k: 'email', step: 1, v: '' }); }}>
          <Ic n="mail" />
          <div className="b">
            {L('อีเมล', 'Email')} {me.email ? <span className="pill ok">{L('ยืนยันแล้ว', 'Verified')}</span> : <span className="pill">{L('ยังไม่ได้ใส่', 'Not added')}</span>}
            <small>
              {me.email ?? L('เพิ่มอีเมล', 'Add an email')} · {L('แก้แล้วส่ง OTP ทางอีเมล', 'Changes need an email OTP')}
            </small>
          </div>
          <Ic n="chev" />
        </button>
        <Link className="li" to="/me/payment-settings">
          <Ic n="bank" />
          <div className="b">
            {L('ข้อมูลรับเงินจากการซื้อขาย', 'Marketplace payment details')}
            <small>{paymentSettings.data?.promptpayId || paymentSettings.data?.bankAccountNumber ? L('ตั้งค่าแล้ว · แตะเพื่อแก้ไข', 'Set up · Tap to edit') : L('ยังไม่ได้ตั้งค่า · แตะเพื่อตั้งค่า', 'Not set up · Tap to set up')}</small>
          </div>
          <Ic n="chev" />
        </Link>
        {me.role === 'admin' && (
          <Link className="li" to="/admin">
            <Ic n="lock" />
            <div className="b">
              {L('แอดมินคอนโด', 'Condo admin')}
              <small>{L('คุณรับแจ้งเตือนเรื่องร้องเรียน · เข้าหน้าแอดมินด้วยบัญชีแอดมิน', 'You get report alerts · Sign in with an admin login')}</small>
            </div>
            <Ic n="chev" />
          </Link>
        )}
        <div className="li" style={{ cursor: 'default' }}>
          <Ic n="info" />
          <div className="b">
            {L('เรื่องที่แจ้งแอดมิน', 'My reports')}
            <small>{reports.data?.length ? reports.data.slice(0, 2).map((r) => r.reason).join(' · ') : L('ยังไม่มีเรื่องที่แจ้ง', 'No reports')}</small>
          </div>
        </div>
        <Link className="li" to="/me/account-settings">
          <Ic n="lock" />
          <div className="b">
            {L('ตั้งค่าบัญชี', 'Account settings')}
            <small>{L('จัดการบัญชีของคุณ', 'Manage your account')}</small>
          </div>
          <Ic n="chev" />
        </Link>
        <InstallApp lang={lang} variant="row" />
        <button className="li" onClick={() => void signOut()}>
          <Ic n="back" />
          <div className="b">{L('ออกจากระบบ', 'Sign out')}</div>
        </button>

      </div>
      <MainFooter />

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
              onChange={(e) => {
                setOtpErr('');
                setOtp({ ...otp, v: e.target.value });
              }}
            />
            {channelOff ? (
              <p className="otp-err" role="alert">
                {otp.k === 'email' ? L('ระบบยังไม่เปิดส่งอีเมลตอนนี้ ลองใหม่ภายหลัง', 'Email codes are not available yet. Try again later.') : L('ระบบยังไม่เปิดส่ง SMS ตอนนี้ ลองใหม่ภายหลัง', 'SMS codes are not available yet. Try again later.')}
              </p>
            ) : (
              otpErr && <p className="otp-err" role="alert">{otpErr}</p>
            )}
            <br />
            <button
              className="btn y"
              disabled={busy || channelOff || waitFor > 0}
              onClick={() => {
                const ok = otp.k === 'email' ? /^\S+@\S+\.\S+$/.test(otp.v.trim()) : otp.v.replace(/\D/g, '').length >= 9;
                if (!ok) setOtpErr(otp.k === 'email' ? L('รูปแบบอีเมลไม่ถูกต้อง', 'Invalid email address') : L('เบอร์มือถือไม่ถูกต้อง', 'Invalid mobile number'));
                else void sendOtp();
              }}
            >
              {waitFor > 0 ? L(`ขอรหัสใหม่ได้ใน ${waitFor} วินาที`, `Resend in ${waitFor}s`) : L('ส่งรหัส OTP', 'Send OTP')}
            </button>
          </>
        ) : otp ? (
          <>
            <h2>{L('ใส่รหัส OTP', 'Enter the code')}</h2>
            <p className="hint">
              {L('ส่งรหัสไปที่', 'Code sent to')} <b>{otp.v}</b> {otp.k === 'email' ? L('(เช็กกล่องอีเมล)', '(check your inbox)') : '(SMS)'}
            </p>
            <input className="otp" autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" value={code} onChange={(e) => { setOtpErr(''); setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); }} aria-label="OTP" />
            {otpErr && <p className="otp-err" role="alert">{otpErr}</p>}
            <p className="hint">
              <button type="button" style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }} disabled={busy || waitFor > 0} onClick={() => void sendOtp()}>
                {waitFor > 0 ? L(`ขอรหัสใหม่ได้ใน ${waitFor} วินาที`, `Resend in ${waitFor}s`) : L('ส่งรหัสอีกครั้ง', 'Resend code')}
              </button>
              {' · '}
              <button type="button" style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }} disabled={busy} onClick={() => { setOtpErr(''); setOtp({ ...otp, step: 1 }); }}>
                {otp.k === 'email' ? L('แก้อีเมล', 'Change email') : L('แก้เบอร์', 'Change number')}
              </button>
            </p>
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


    </Ix>
  );
}

export function PaymentSettingsPage() {
  const nav = useNavigate();
  const { L } = useLang();
  const { busy, run } = useAction();
  const paymentSettings = useApi<PaymentSettings>('/me/payment-settings', { quiet: true });
  const myShop = useApi<{ name: string }>('/my/shop', { quiet: true }); // No shop yet is normal here, not an error
  const [pay, setPay] = useState<PaymentSettings>({ promptpayId: '', bankName: '', bankAccountName: '', bankAccountNumber: '' });
  useEffect(() => { if (paymentSettings.data) setPay(paymentSettings.data); }, [paymentSettings.data]);

  return <Ix>
    <Bar title={L('ข้อมูลรับเงิน', 'Payment details')} back="/me" />
    <div className="section-body payment-settings-page narrow">
      <p className="hint">{L('ใช้ตอนลงขายและส่งข้อมูลให้ผู้ซื้อในออเดอร์ ข้อมูลบัญชีเก็บแบบเข้ารหัส', 'Used for marketplace listings and shared with buyers in an order. Bank details are encrypted.')}</p>
      {paymentSettings.error && <p className="err">{paymentSettings.error}</p>}
      <label className="l" htmlFor="me-promptpay">{L('พร้อมเพย์', 'PromptPay')}</label>
      <input id="me-promptpay" inputMode="numeric" placeholder={L('เบอร์มือถือหรือเลขพร้อมเพย์', 'Mobile number or PromptPay ID')} value={pay.promptpayId ?? ''} onChange={(e) => setPay({ ...pay, promptpayId: e.target.value })} />
      <label className="l" htmlFor="me-bank">{L('ธนาคาร', 'Bank')}</label>
      <input id="me-bank" placeholder={L('ชื่อธนาคาร', 'Bank name')} value={pay.bankName ?? ''} onChange={(e) => setPay({ ...pay, bankName: e.target.value })} />
      <label className="l" htmlFor="me-account-name">{L('ชื่อบัญชี', 'Account name')}</label>
      <input id="me-account-name" placeholder={L('ชื่อเจ้าของบัญชี', 'Account holder')} value={pay.bankAccountName ?? ''} onChange={(e) => setPay({ ...pay, bankAccountName: e.target.value })} />
      <label className="l" htmlFor="me-account-number">{L('เลขที่บัญชี', 'Account number')}</label>
      <input id="me-account-number" inputMode="numeric" placeholder={L('เลขที่บัญชี', 'Account number')} value={pay.bankAccountNumber} onChange={(e) => setPay({ ...pay, bankAccountNumber: e.target.value })} />
      <button className="btn y" style={{ marginTop: 10 }} disabled={busy || paymentSettings.loading} onClick={() => run(async () => {
        const saved = await api<PaymentSettings>('/me/payment-settings', { method: 'PUT', body: { ...pay, promptpayId: pay.promptpayId?.trim() || null, bankName: pay.bankName?.trim() || null, bankAccountName: pay.bankAccountName?.trim() || null, bankAccountNumber: pay.bankAccountNumber?.trim() || null } });
        setPay(saved);
        nav('/me');
      }, L('บันทึกข้อมูลรับเงินแล้ว', 'Payment details saved')).catch(() => undefined)}>{L('บันทึกข้อมูลรับเงิน', 'Save payment details')}</button>
    </div>
  </Ix>;
}

export function AccountSettingsPage() {
  const { me, signOut } = useAuth();
  const { L } = useLang();
  const { busy, run } = useAction();
  const [del, setDel] = useState(false);
  const [confirm, setConfirm] = useState('');
  if (!me) return null;

  return <Ix>
    <Bar title={L('ตั้งค่าบัญชี', 'Account settings')} back="/me" />
    <div className="section-body">
      <p className="hint">{L('จัดการข้อมูลบัญชีของคุณ', 'Manage your account information')}</p>
      <div className="lst">
        <button className="li red" onClick={() => { setConfirm(''); setDel(true); }}>
          <Ic n="trash" />
          <div className="b">
            {L('ลบโปรไฟล์', 'Delete profile')}
            <small style={{ color: 'var(--mut)' }}>{L('ปิดบัญชีและซ่อนข้อมูลส่วนตัว', 'Close your account and hide your details')}</small>
          </div>
          <Ic n="chev" />
        </button>
      </div>
    </div>
      <Sheet open={del} onClose={() => setDel(false)}>
        <h2 style={{ color: 'var(--acc)' }}>{L('ลบโปรไฟล์ถาวร?', 'Delete profile permanently?')}</h2>
        <ul style={{ paddingLeft: 20, margin: '8px 0' }}>
          <li>{L('ซ่อนชื่อ รูป อีเมล และพร้อมเพย์จากเพื่อนบ้าน', 'Hides your name, photo, email and PromptPay from neighbours')}</li>
          <li>{L('ปิดร้านทุกหมวดของคุณ', 'Closes all your shops')}</li>
          <li>{L('ออเดอร์ที่ค้างต้องจบก่อน และต้องรอ 7 วันหลังออเดอร์ล่าสุด', 'Open orders must finish, then wait 7 days after your last order')}</li>
          <li>{L('เพื่อป้องกันมิจฉาชีพ ระบบเก็บเบอร์ ห้อง และประวัติการซื้อขายไว้ให้แอดมินตรวจสอบได้อีก 1 ปีตามที่ยินยอมตอนสมัคร', 'To stop fraud, your phone, room and trade history stay available to admins for 1 year, as agreed at signup')}</li>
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
            disabled={busy || !(confirm.trim() === 'ลบ' || confirm.trim().toUpperCase() === 'DELETE')}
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
  </Ix>;
}
