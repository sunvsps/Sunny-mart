import {
  OTP_LENGTH,
  maskPhone,
  normalizeThaiPhone,
  type Building,
  type OtpRequestResponse,
  type OtpVerifyResponse,
  type RegisterResponse,
} from '@sunnymart/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CONDO_NAME } from '../components/Logo';
import { InstallApp } from '../components/InstallApp';
import { IconSun } from '../components/icons';
import { ApiFailure, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/lang';

type Step = { kind: 'phone' } | { kind: 'otp'; phone: string; devCode?: string } | { kind: 'profile'; signupToken: string };

export function LoginPage() {
  const { signIn } = useAuth();
  const { lang, setLang } = useLang();
  const en = lang === 'en';
  const [step, setStep] = useState<Step>({ kind: 'phone' });
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiFailure ? e.message : en ? 'Something went wrong. Please try again.' : 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  const requestOtp = (target: string) =>
    run(async () => {
      const res = await api<OtpRequestResponse>('/auth/otp/request', { body: { phone: target } });
      setResendIn(res.resendInSeconds);
      setStep({ kind: 'otp', phone: target, devCode: res.devCode });
    });

  const head =
    step.kind === 'otp'
      ? { h: en ? 'Enter your OTP' : 'ใส่รหัส OTP', p: en ? `A 6-digit code was sent by SMS to ${maskPhone(step.phone)}` : `ส่ง SMS รหัส 6 หลักไปที่ ${maskPhone(step.phone)}` }
      : step.kind === 'profile'
        ? { h: en ? 'Welcome!' : 'ยินดีต้อนรับ!', p: en ? 'Your room number is used for membership and private order handling; it is not shown to other members.' : 'เลขห้องใช้ยืนยันลูกบ้านและจัดการออเดอร์ส่วนตัว ระบบจะไม่แสดงให้สมาชิกคนอื่นเห็น' }
        : { h: en ? 'Your neighbourhood marketplace' : 'ตลาดของลูกบ้าน ในคอนโดเรา', p: en ? 'Order food from neighbours, buy and sell household items, and pick up in Building A or B.' : 'สั่งอาหารจากครัวเพื่อนบ้าน ซื้อขายเฟอร์นิเจอร์และของใช้ รับของที่ตึก A หรือ B ไม่มีค่าส่ง' };

  return (
    <div className="onb">
      <div className="top">
        <div className="lang" role="group" aria-label="Language">
          <button className={lang === 'th' ? 'on' : ''} onClick={() => setLang('th')}>TH</button>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
        </div>
        <div className="logo">
          <IconSun />
          {en ? 'Talad Luk Baan' : 'ตลาดลูกบ้าน'}
        </div>
        <div className="condo">{en ? CONDO_NAME : 'Life Sathorn Sierra คอนโด'}</div>
        <h1>{head.h}</h1>
        <div>{head.p}</div>
      </div>
      <div className="pad">
        {step.kind === 'phone' && (
          <>
          <PhoneStep
            phone={phone}
            setPhone={setPhone}
            busy={busy}
            lang={lang}
            onSubmit={() => {
              const n = normalizeThaiPhone(phone);
              if (!n) return setError('เบอร์มือถือไม่ถูกต้อง');
              void requestOtp(n);
            }}
          />
          <InstallApp lang={lang} />
          </>
        )}

        {step.kind === 'otp' && (
          <OtpStep
            phone={step.phone}
            devCode={step.devCode}
            busy={busy}
            lang={lang}
            resendIn={resendIn}
            onResend={() => void requestOtp(step.phone)}
            onBack={() => setStep({ kind: 'phone' })}
            onSubmit={(code) =>
              run(async () => {
                const res = await api<OtpVerifyResponse>('/auth/otp/verify', { body: { phone: step.phone, code } });
                if (res.status === 'logged_in') signIn(res, res.me);
                else setStep({ kind: 'profile', signupToken: res.signupToken });
              })
            }
          />
        )}

        {step.kind === 'profile' && (
          <ProfileStep
            busy={busy}
            lang={lang}
            onSubmit={(p) =>
              run(async () => {
                const res = await api<RegisterResponse>('/auth/register', { body: { ...p, signupToken: step.signupToken } });
                signIn(res, res.me);
              })
            }
          />
        )}

        {error && (
          <div className="ban" role="alert">
            <b>{error}</b>
          </div>
        )}
      </div>
    </div>
  );
}

function PhoneStep(props: { phone: string; setPhone: (v: string) => void; busy: boolean; lang: 'th' | 'en'; onSubmit: () => void }) {
  const en = props.lang === 'en';
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <label htmlFor="phone" style={{ marginTop: 0 }}>{en ? 'Phone number' : 'เบอร์โทร'}</label>
      <input
        id="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="08x-xxx-xxxx"
        value={props.phone}
        onChange={(e) => props.setPhone(e.target.value)}
        required
        autoFocus
      />
      <p className="note">{en ? 'Your phone number is used for sign-in verification and is never shown to others.' : 'เบอร์โทรใช้รับรหัส OTP เพื่อเข้าสู่ระบบ ไม่แสดงให้คนอื่นเห็น'}</p>
      <button className="btn y" disabled={props.busy} style={{ marginTop: 14 }}>
        {props.busy ? (en ? 'Sending code…' : 'กำลังส่งรหัส…') : (en ? 'Get OTP' : 'ขอรหัส OTP')}
      </button>
      <p className="note" style={{ textAlign: 'center' }}>{en ? 'Verify your phone with an OTP and start using Talad Luk Baan right away.' : 'ยืนยันเบอร์ด้วย OTP แล้วใช้ได้ทันที ไม่ต้องรอแอดมินอนุมัติ'}</p>
    </form>
  );
}

function OtpStep(props: {
  phone: string;
  devCode?: string;
  busy: boolean;
  lang: 'th' | 'en';
  resendIn: number;
  onSubmit: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  const en = props.lang === 'en';
  const [code, setCode] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);

  function change(v: string) {
    const digits = v.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setCode(digits);
    if (digits.length === OTP_LENGTH && !props.busy) props.onSubmit(digits);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmit(code);
      }}
    >
      <label htmlFor="otp" style={{ marginTop: 0 }}>{en ? 'OTP code' : 'รหัส OTP'}</label>
      <input
        id="otp"
        ref={ref}
        className="otpin"
        placeholder="••••••"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={OTP_LENGTH}
        value={code}
        onChange={(e) => change(e.target.value)}
        required
      />
      <button className="btn y" style={{ marginTop: 14 }} disabled={props.busy || code.length !== OTP_LENGTH}>
        {props.busy ? (en ? 'Verifying…' : 'กำลังตรวจสอบ…') : (en ? 'Verify and continue' : 'ยืนยันและเข้าตลาด')}
      </button>
      {props.devCode && (
        <button type="button" className="btn sim" style={{ marginTop: 8 }} onClick={() => change(props.devCode!)}>
          {en ? `Test mode: use code ${props.devCode}` : `โหมดทดสอบ: ใส่รหัส ${props.devCode} ให้`}
        </button>
      )}
      <div className="two" style={{ marginTop: 10 }}>
        <button type="button" className="btn g" disabled={props.resendIn > 0 || props.busy} onClick={props.onResend}>
          {props.resendIn > 0 ? (en ? `Resend in ${props.resendIn}s` : `ส่งใหม่ใน ${props.resendIn} วิ`) : (en ? 'Resend code' : 'ส่งรหัสอีกครั้ง')}
        </button>
        <button type="button" className="btn g" onClick={props.onBack}>
          {en ? 'Change phone number' : 'แก้เบอร์โทร'}
        </button>
      </div>
      <p className="note">{en ? 'The code expires in 5 minutes.' : 'รหัสใช้ได้ 5 นาที ไม่ต้องรอแอดมินอนุมัติ ยืนยันเบอร์แล้วใช้ได้ทันที'}</p>
    </form>
  );
}

function ProfileStep(props: {
  busy: boolean;
  lang: 'th' | 'en';
  onSubmit: (p: { nickname: string; room: string; building: Building; pdpaConsent: true }) => void;
}) {
  const en = props.lang === 'en';
  const [nickname, setNickname] = useState('');
  const [room, setRoom] = useState('');
  const [building, setBuilding] = useState<Building>('A');
  const [consent, setConsent] = useState(false);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (consent) props.onSubmit({ nickname, room, building, pdpaConsent: true });
      }}
    >
      <label htmlFor="nickname" style={{ marginTop: 0 }}>{en ? 'Nickname' : 'ชื่อเล่น'}</label>
      <input id="nickname" maxLength={30} placeholder={en ? 'e.g. Sunny' : 'เช่น ซันนี่'} value={nickname} onChange={(e) => setNickname(e.target.value)} required />
      <label htmlFor="room">{en ? 'Room number' : 'เลขห้อง'}</label>
      <input id="room" maxLength={12} placeholder={en ? 'e.g. 706' : 'เช่น 706'} value={room} onChange={(e) => setRoom(e.target.value)} required />
      <label>{en ? 'Preferred pickup building' : 'รับของที่ตึกไหนเป็นประจำ'}</label>
      <div className="chips2">
        {(['A', 'B'] as const).map((b) => (
          <label key={b} className="radio" style={{ flex: 1 }}>
            <input type="radio" name="building" value={b} checked={building === b} onChange={() => setBuilding(b)} />
            {en ? `Building ${b}` : `ตึก ${b}`}
          </label>
        ))}
      </div>
      <p className="note">{en ? 'This is your default pickup location. You can change it for each order.' : 'ใช้เป็นจุดวางของตั้งต้นตอนสั่ง เปลี่ยนได้ทุกครั้ง'}</p>
      <label className="radio" style={{ alignItems: 'flex-start', marginTop: 14 }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required style={{ marginTop: 3 }} />
        <span style={{ fontSize: 14 }}>
          {en ? 'I agree to retain my phone number and payment slips for one year for dispute or fraud investigations. Only condo administrators can access them, under the privacy policy.' : 'ยินยอมให้เก็บเบอร์โทรและสลิปโอนเงินไว้ 1 ปี เพื่อใช้ตรวจสอบเมื่อมีข้อพิพาทหรือการโกง เฉพาะแอดมินดูได้ ตามนโยบายความเป็นส่วนตัว'}
        </span>
      </label>
      <button className="btn y" disabled={props.busy || !consent}>
        {props.busy ? (en ? 'Creating account…' : 'กำลังสมัคร…') : (en ? 'Start using Talad Luk Baan' : 'เริ่มใช้ ตลาดลูกบ้าน')}
      </button>
    </form>
  );
}
