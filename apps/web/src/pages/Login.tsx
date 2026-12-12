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
import { Logo } from '../components/Logo';
import { ApiFailure, api } from '../lib/api';
import { useAuth } from '../lib/auth';

type Step = { kind: 'phone' } | { kind: 'otp'; phone: string; devCode?: string } | { kind: 'profile'; signupToken: string };

export function LoginPage() {
  const { signIn } = useAuth();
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
      setError(e instanceof ApiFailure ? e.message : 'ระบบขัดข้อง ลองใหม่อีกครั้ง');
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

  return (
    <main className="onboard">
      <header className="onboard-hero">
        <Logo />
        <h1>ตลาดของลูกบ้าน ในคอนโดเรา</h1>
        <p>สั่งอาหารจากครัวเพื่อนบ้าน ซื้อขายของใช้ รับของที่ตึก A หรือ B ไม่มีค่าส่ง</p>
      </header>

      <section className="card">
        {step.kind === 'phone' && (
          <PhoneStep
            phone={phone}
            setPhone={setPhone}
            busy={busy}
            onSubmit={() => {
              const n = normalizeThaiPhone(phone);
              if (!n) return setError('เบอร์มือถือไม่ถูกต้อง');
              void requestOtp(n);
            }}
          />
        )}

        {step.kind === 'otp' && (
          <OtpStep
            phone={step.phone}
            devCode={step.devCode}
            busy={busy}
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
            onSubmit={(p) =>
              run(async () => {
                const res = await api<RegisterResponse>('/auth/register', { body: { ...p, signupToken: step.signupToken } });
                signIn(res, res.me);
              })
            }
          />
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}

function PhoneStep(props: { phone: string; setPhone: (v: string) => void; busy: boolean; onSubmit: () => void }) {
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <h2>เข้าสู่ระบบหรือสมัครด้วยเบอร์มือถือ</h2>
      <label htmlFor="phone">เบอร์มือถือ</label>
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
      <button className="btn btn-primary" disabled={props.busy}>
        {props.busy ? 'กำลังส่งรหัส…' : 'ขอรหัส OTP'}
      </button>
      <p className="note">ยืนยันเบอร์ด้วย OTP แล้วใช้ได้ทันที ไม่ต้องรอแอดมินอนุมัติ</p>
    </form>
  );
}

function OtpStep(props: {
  phone: string;
  devCode?: string;
  busy: boolean;
  resendIn: number;
  onSubmit: (code: string) => void;
  onResend: () => void;
  onBack: () => void;
}) {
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
      <h2>ใส่รหัส 6 หลัก</h2>
      <p className="note">ส่งรหัส OTP ไปที่ {maskPhone(props.phone)} แล้ว</p>
      <label htmlFor="otp">รหัส OTP</label>
      <input
        id="otp"
        ref={ref}
        className="otp-input"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={OTP_LENGTH}
        value={code}
        onChange={(e) => change(e.target.value)}
        required
      />
      {props.devCode && (
        <button type="button" className="btn btn-ghost dev" onClick={() => change(props.devCode!)}>
          โหมดทดสอบ: ใส่รหัส {props.devCode}
        </button>
      )}
      <button className="btn btn-primary" disabled={props.busy || code.length !== OTP_LENGTH}>
        {props.busy ? 'กำลังตรวจสอบ…' : 'ยืนยัน'}
      </button>
      <div className="row">
        <button type="button" className="btn btn-ghost" disabled={props.resendIn > 0 || props.busy} onClick={props.onResend}>
          {props.resendIn > 0 ? `ส่งใหม่ได้ใน ${props.resendIn} วิ` : 'ส่งรหัสอีกครั้ง'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={props.onBack}>
          แก้เบอร์โทร
        </button>
      </div>
      <p className="note">รหัสใช้ได้ 5 นาที</p>
    </form>
  );
}

function ProfileStep(props: {
  busy: boolean;
  onSubmit: (p: { nickname: string; room: string; building: Building; pdpaConsent: true }) => void;
}) {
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
      <h2>ยินดีต้อนรับ! บอกเราอีกนิด</h2>
      <label htmlFor="nickname">ชื่อเล่น</label>
      <input id="nickname" maxLength={30} placeholder="เช่น ซันนี่" value={nickname} onChange={(e) => setNickname(e.target.value)} required />
      <label htmlFor="room">เลขห้อง</label>
      <input id="room" maxLength={12} placeholder="เช่น A-1205" value={room} onChange={(e) => setRoom(e.target.value)} required />
      <fieldset className="chips">
        <legend>รับของที่ตึกไหนเป็นประจำ</legend>
        {(['A', 'B'] as const).map((b) => (
          <label key={b} className={`chip ${building === b ? 'on' : ''}`}>
            <input type="radio" name="building" value={b} checked={building === b} onChange={() => setBuilding(b)} />
            ตึก {b}
          </label>
        ))}
      </fieldset>
      <p className="note">ระบบเลือกตึกนี้ไว้ให้ก่อนตอนสั่ง เปลี่ยนได้ทุกครั้ง</p>
      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        <span>
          ยินยอมให้เก็บเบอร์โทรและสลิปโอนเงินไว้ 1 ปี เพื่อใช้ตรวจสอบเมื่อมีข้อพิพาทหรือการโกง เฉพาะแอดมินดูได้
          ตามนโยบายความเป็นส่วนตัว
        </span>
      </label>
      <button className="btn btn-primary" disabled={props.busy || !consent}>
        {props.busy ? 'กำลังสมัคร…' : 'เริ่มใช้ SunnyMart'}
      </button>
    </form>
  );
}
