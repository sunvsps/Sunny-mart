import type { Me, OtpRequestResponse } from '@sunnymart/shared';
import { useEffect, useState } from 'react';
import { api, ApiFailure } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAction, useResendTimer } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { askForPhone, PHONE_REQUIRED_EVENT, takePendingPhoneRequest } from '../lib/phone-required';
import { Sheet } from '../ix/kit';

const linkStyle = { border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' } as const;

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
  const [err, setErr] = useState('');
  const resend = useResendTimer();

  useEffect(() => {
    const show = () => {
      takePendingPhoneRequest();
      setStep(1);
      setCode('');
      setDev(undefined);
      setErr('');
      setOpen(true);
    };
    window.addEventListener(PHONE_REQUIRED_EVENT, show);
    if (takePendingPhoneRequest()) show();
    return () => window.removeEventListener(PHONE_REQUIRED_EVENT, show);
  }, []);

  if (!me || !open) return null;
  const smsOff = me.otpChannels?.sms === false;
  const close = () => setOpen(false);
  const target = phone.replace(/\D/g, '');
  const waitFor = resend.left(target);

  const send = () => {
    if (phone.replace(/\D/g, '').length < 9) {
      setErr(L('เบอร์มือถือไม่ถูกต้อง', 'Invalid mobile number'));
      return;
    }
    run(async () => {
      const r = await api<OtpRequestResponse>('/me/phone/request', { body: { phone } });
      resend.start(target, r.resendInSeconds);
      setCode('');
      setDev(r.devCode);
      setErr('');
      setStep(2);
    }).catch((e) => setErr(e instanceof ApiFailure ? e.message : L('ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง', 'Something went wrong. Try again.')));
  };
  const verify = () =>
    run(async () => {
      setMe(await api<Me>('/me/phone/verify', { body: { phone, code } }));
      close();
    }, L('ยืนยันเบอร์แล้ว ทำรายการต่อได้เลย', 'Phone verified. You can continue.')).catch((e) => setErr(e instanceof ApiFailure ? e.message : L('ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง', 'Something went wrong. Try again.')));

  return (
    <Sheet open onClose={close}>
      {step === 1 ? (
        <>
          <h2>{L('ยืนยันเบอร์มือถือ', 'Verify your mobile number')}</h2>
          <p className="hint">
            {L('เพื่อความปลอดภัยของลูกบ้าน ต้องยืนยันเบอร์มือถือก่อนลงขาย เปิดร้าน หรือสั่งอาหาร เราจะส่งรหัส 6 หลักทาง SMS', 'To keep neighbours safe, verify a mobile number before selling, opening a shop or ordering food. We will text a 6-digit code.')}
          </p>
          <label className="l" htmlFor="pv-phone">
            {L('เบอร์มือถือ', 'Mobile number')}
          </label>
          <input id="pv-phone" autoFocus inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => { setErr(''); setPhone(e.target.value); }} />
          {smsOff ? (
            <p className="otp-err" role="alert">{L('ระบบยังไม่เปิดส่ง SMS ตอนนี้ ลองใหม่ภายหลัง', 'SMS codes are not available yet. Try again later.')}</p>
          ) : (
            err && <p className="otp-err" role="alert">{err}</p>
          )}
          <br />
          <button className="btn y" disabled={busy || smsOff || waitFor > 0} onClick={send}>
            {waitFor > 0 ? L(`ขอรหัสใหม่ได้ใน ${waitFor} วินาที`, `Resend in ${waitFor}s`) : L('ส่งรหัส OTP', 'Send OTP')}
          </button>
        </>
      ) : (
        <>
          <h2>{L('ใส่รหัส OTP', 'Enter the code')}</h2>
          <p className="hint" style={{ marginBottom: 12 }}>
            {L('ส่งรหัสไปที่', 'Code sent to')} <b>{phone}</b> (SMS)
          </p>
          <input className="otp" autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" value={code} onChange={(e) => { setErr(''); setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); }} aria-label="OTP" />
          {err && <p className="otp-err" role="alert">{err}</p>}
          <p className="hint">
            <button type="button" style={linkStyle} disabled={busy || waitFor > 0} onClick={send}>
              {waitFor > 0 ? L(`ขอรหัสใหม่ได้ใน ${waitFor} วินาที`, `Resend in ${waitFor}s`) : L('ส่งรหัสอีกครั้ง', 'Resend code')}
            </button>
            {' · '}
            <button type="button" style={linkStyle} disabled={busy} onClick={() => { setErr(''); setStep(1); }}>
              {L('แก้เบอร์', 'Change number')}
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
