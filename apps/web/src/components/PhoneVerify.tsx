import type { Me, OtpRequestResponse } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { toast, useAction } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { Sheet } from '../ix/kit';

/** Fired by usePhoneGate and by api() when the server answers phone_unverified. */
export const PHONE_REQUIRED_EVENT = 'sunnymart:phone-required';
export const askForPhone = () => window.dispatchEvent(new Event(PHONE_REQUIRED_EVENT));

/** Returns false and opens the phone OTP sheet when this resident still has to verify a phone. */
export function usePhoneGate() {
  const { me } = useAuth();
  return () => {
    if (!me?.mustVerifyPhone) return true;
    askForPhone();
    return false;
  };
}

/** Selling forms: ask for the phone as the form opens, before the resident fills it in. */
export function useAskPhoneOnOpen(active = true) {
  const { me } = useAuth();
  const must = Boolean(me?.mustVerifyPhone);
  useEffect(() => {
    if (active && must) askForPhone();
  }, [active, must]);
}

/**
 * Mounted once at the app root: asks for a mobile number, texts a 6-digit OTP,
 * and refreshes the session's profile so the action can be tried again.
 */
export function PhoneVerifySheet() {
  const { me, setMe } = useAuth();
  const { L } = useLang();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [dev, setDev] = useState<string | undefined>();

  useEffect(() => {
    const show = () => {
      setStep(1);
      setCode('');
      setDev(undefined);
      setOpen(true);
    };
    window.addEventListener(PHONE_REQUIRED_EVENT, show);
    return () => window.removeEventListener(PHONE_REQUIRED_EVENT, show);
  }, []);

  if (!me || !open) return null;
  const close = () => setOpen(false);

  const send = () => {
    if (phone.replace(/\D/g, '').length < 9) {
      toast(L('เบอร์มือถือไม่ถูกต้อง', 'Invalid mobile number'), 'error');
      return;
    }
    run(async () => {
      const r = await api<OtpRequestResponse>('/me/phone/request', { body: { phone } });
      setCode('');
      setDev(r.devCode);
      setStep(2);
    }).catch(() => undefined);
  };
  const verify = () =>
    run(async () => {
      setMe(await api<Me>('/me/phone/verify', { body: { phone, code } }));
      close();
    }, L('ยืนยันเบอร์แล้ว ทำรายการต่อได้เลย', 'Phone verified. You can continue.')).catch(() => undefined);

  return (
    <Sheet open onClose={close}>
      {step === 1 ? (
        <>
          <h2>{L('ยืนยันเบอร์มือถือ', 'Verify your mobile number')}</h2>
          <p className="hint">
            {L('เพื่อความปลอดภัยของลูกบ้าน ต้องยืนยันเบอร์มือถือก่อนซื้อขายหรือเปิดร้าน เราจะส่งรหัส 6 หลักทาง SMS', 'To keep neighbours safe, verify a mobile number before buying, selling or opening a shop. We will text a 6-digit code.')}
          </p>
          <label className="l" htmlFor="pv-phone">
            {L('เบอร์มือถือ', 'Mobile number')}
          </label>
          <input id="pv-phone" autoFocus inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <br />
          <br />
          <button className="btn y" disabled={busy} onClick={send}>
            {L('ส่งรหัส OTP', 'Send OTP')}
          </button>
        </>
      ) : (
        <>
          <h2>{L('ใส่รหัส OTP', 'Enter the code')}</h2>
          <p className="hint">
            {L('ส่งรหัสไปที่', 'Code sent to')} <b>{phone}</b> (SMS)
          </p>
          <input className="otp" autoFocus inputMode="numeric" maxLength={6} autoComplete="one-time-code" placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="OTP" />
          <p className="hint">
            <button type="button" style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }} disabled={busy} onClick={() => setStep(1)}>
              {L('แก้เบอร์ / ขอรหัสใหม่', 'Change number / resend')}
            </button>
          </p>
          {dev && (
            <button className="btn demo" onClick={() => setCode(dev)}>
              {L('โหมดทดสอบ: ใส่รหัส', 'Test mode: fill code')} {dev}
            </button>
          )}
          <br />
          <button className="btn y" disabled={busy || code.length !== 6} onClick={verify}>
            {L('ยืนยัน', 'Verify')}
          </button>
        </>
      )}
    </Sheet>
  );
}
