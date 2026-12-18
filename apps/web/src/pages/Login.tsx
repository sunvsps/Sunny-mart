import { rememberAfterLogin } from '../lib/login-gate';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_RULES,
  strongPassword,
  type Building,
  type OtpRequestResponse,
  type OtpVerifyResponse,
  type RegisterResponse,
} from '@sunnymart/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CONDO_NAME } from '../components/Logo';
import { Ix, Sheet } from '../ix/kit';
import { ApiFailure, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/lang';
import { externalBrowserName, externalBrowserUrl, inLineBrowser } from '../lib/lineBrowser';

const CONDO_APP_EN = 'Talat Luk Baan';

/** What the signup consent covers. Keep in step with RETAIN_MS (slips), runJobs and /me/delete. */
function PdpaDetails({ en }: { en: boolean }) {
  const items: [string, string][] = [
    ['ข้อมูลที่เก็บ: ชื่อเล่น ห้อง อาคาร เบอร์โทร อีเมล รูปโปรไฟล์ บัญชีรับเงิน (ถ้ามี) และประวัติการซื้อขาย', 'What we collect: nickname, room, building, phone, email, profile photo, payout details (if any) and your trade history.'],
    ['ใช้เพื่อ: ให้บริการสั่งซื้อ ส่งของ รับชำระเงิน แจ้งเตือน และตรวจสอบข้อพิพาทหรือการโกง', 'Used to: run orders, deliveries, payments and notifications, and to check disputes or fraud.'],
    ['เปิดเผยให้: ร้านค้า/ผู้ขายที่คุณสั่งซื้อเห็นชื่อเล่นและห้องเพื่อส่งของ แอดมินคอนโดเห็นข้อมูลเพื่อดูแลระบบ (ทุกครั้งที่เปิดดูเบอร์เต็มหรือสลิปจะถูกบันทึก)', 'Shared with: shops and sellers you buy from see your nickname and room for delivery; condo admins see your data to run the service (every view of a full phone number or slip is logged).'],
    ['สลิปโอนเงิน: เข้ารหัสไว้ และลบอัตโนมัติ 3 เดือนหลังออเดอร์จบ', 'Payment slips: encrypted, and deleted automatically 3 months after the order ends.'],
    ['แชทในออเดอร์: ลบอัตโนมัติ 12 ชั่วโมงหลังออเดอร์จบ', 'Order chat: deleted automatically 12 hours after the order ends.'],
    ['หากลบโปรไฟล์: ระบบซ่อนข้อมูลจากเพื่อนบ้านทันที แต่เก็บเบอร์โทร ห้อง ข้อมูลติดต่อ บัญชีรับเงิน และประวัติซื้อขายไว้ให้แอดมินตรวจสอบอีก 1 ปี เพื่อป้องกันการโกง แล้วจึงลบ', 'If you delete your profile: it is hidden from neighbours at once, but your phone, room, contact and payout details and trade history stay with admins for 1 year to prevent fraud, then are deleted.'],
    ['สิทธิ์ของคุณ: ดูและแก้ข้อมูลได้ที่หน้า "ฉัน" ลบโปรไฟล์ได้เอง หรือติดต่อแอดมินคอนโด', 'Your rights: view and edit your data on the "Me" page, delete your profile yourself, or contact the condo admins.'],
  ];
  return <>
    <h2>{en ? 'Personal data (PDPA)' : 'การคุ้มครองข้อมูลส่วนบุคคล (PDPA)'}</h2>
    <ul className="pdpa-list">{items.map(([th, eng]) => <li key={th}>{en ? eng : th}</li>)}</ul>
  </>;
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
  const [policyOpen, setPolicyOpen] = useState(false);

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
      <div className="pdpa-consent">
        <input id="pdpa-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        <label htmlFor="pdpa-consent">
          {en ? 'I accept the ' : 'ข้าพเจ้ายอมรับ '}
          <button type="button" className="pdpa-link" onClick={(e) => { e.preventDefault(); setPolicyOpen(true); }}>(PDPA)</button>
          {en
            ? ` and consent to ${CONDO_APP_EN} collecting, using and disclosing my personal data to provide the service and prevent fraud.`
            : ' และยินยอมให้ตลาดลูกบ้านเก็บรวบรวม ใช้ และเปิดเผยข้อมูลส่วนบุคคลของข้าพเจ้าเพื่อการให้บริการและป้องกันการโกง'}
        </label>
      </div>
      <Sheet open={policyOpen} onClose={() => setPolicyOpen(false)}>
        <PdpaDetails en={en} />
        <button type="button" className="btn y" style={{ width: '100%', marginTop: 12 }} onClick={() => { setConsent(true); setPolicyOpen(false); }}>
          {en ? 'I accept' : 'ยอมรับ'}
        </button>
      </Sheet>
      <button className="btn y" disabled={props.busy || !consent}>
        {props.busy ? (en ? 'Creating account…' : 'กำลังสมัคร…') : (en ? 'Start using Talat Luk Baan' : 'เริ่มใช้ ตลาดลูกบ้าน')}
      </button>
    </form>
  );
}

type GoogleIdentity = {
  initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (element: HTMLElement, options: { theme: string; size: string; width: number }) => void;
};
type GoogleWindow = Window & { google?: { accounts: { id: GoogleIdentity } } };
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const element = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!googleClientId) return;
    let active = true;
    const render = () => {
      const identity = (window as GoogleWindow).google?.accounts.id;
      if (!active || !identity || !element.current) return;
      identity.initialize({ client_id: googleClientId!, callback: (response) => callback.current(response.credential) });
      element.current.replaceChildren();
      identity.renderButton(element.current, { theme: 'outline', size: 'large', width: Math.min(element.current.clientWidth || 280, 360) });
    };
    let script = document.getElementById('google-identity-services') as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = 'google-identity-services';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      document.head.appendChild(script);
    }
    const fail = () => { if (active) setFailed(true); };
    script.addEventListener('load', render);
    script.addEventListener('error', fail);
    render();
    return () => {
      active = false;
      script?.removeEventListener('load', render);
      script?.removeEventListener('error', fail);
    };
  }, []);
  if (!googleClientId) return null;
  return <div><div ref={element} />{failed && <p className="note">โหลด Google Login ไม่สำเร็จ กรุณาลองอีกครั้ง</p>}</div>;
}

let lineCompletion: Promise<OtpVerifyResponse> | null = null;

const lineFailureMessages: Record<string, [string, string]> = {
  authorization_denied: ['ยกเลิกการอนุญาต LINE กรุณาลองใหม่', 'LINE authorization was cancelled. Please try again.'],
  state_expired: ['เซสชัน LINE หมดเวลา หรือเบราว์เซอร์ไม่ส่งคุกกี้ กรุณาลองใหม่', 'The LINE session expired or its cookie was unavailable. Please try again.'],
  state_mismatch: ['ตรวจสอบเซสชัน LINE ไม่สำเร็จ กรุณาเริ่มเข้าสู่ระบบใหม่', 'The LINE session could not be verified. Please start again.'],
  token_exchange: ['แลกเปลี่ยนข้อมูลเข้าสู่ระบบกับ LINE ไม่สำเร็จ กรุณาลองใหม่', 'LINE sign-in exchange failed. Please try again.'],
  token_verification: ['ยืนยันข้อมูลบัญชี LINE ไม่สำเร็จ กรุณาลองใหม่', 'LINE identity verification failed. Please try again.'],
};

/** Live checklist under a new password: each rule turns green once met. */
function PasswordRules({ value }: { value: string }) {
  const { lang } = useLang();
  return (
    <ul className="pw-rules" aria-live="polite">
      {PASSWORD_RULES.map((r) => {
        const ok = r.ok(value);
        return (
          <li key={r.th} className={ok ? 'ok' : ''}>
            <span aria-hidden="true">{ok ? '✓' : '•'}</span>
            {lang === 'en' ? r.en : r.th}
            <span className="sr-only">{ok ? (lang === 'en' ? ' (done)' : ' (ผ่านแล้ว)') : ''}</span>
          </li>
        );
      })}
    </ul>
  );
}

function PasswordInput({ value, onChange, id, autoComplete = 'current-password' }: {
  value: string; onChange: (value: string) => void; id: string; autoComplete?: string;
}) {
  const [visible, setVisible] = useState(false);
  const { lang } = useLang();
  return <div className="login-password">
    <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete} maxLength={PASSWORD_MAX_LENGTH} required placeholder={lang === 'en' ? 'Enter your password' : 'กรอกรหัสผ่าน'} />
    <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? 'ซ่อน' : 'แสดง'}</button>
  </div>;
}

export function LoginPage() {
  const { signIn } = useAuth();
  const { lang, setLang } = useLang();
  const location = useLocation();
  const en = lang === 'en';
  const [step, setStep] = useState<'login' | 'signup' | 'otp' | 'profile' | 'reset' | 'resetCode'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [signupToken, setSignupToken] = useState('');
  const [signupKind, setSignupKind] = useState<'email' | 'line'>('email');
  const [devCode, setDevCode] = useState<string>();
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** A plain success line, e.g. after a new password was set. */
  const [info, setInfo] = useState('');
  const params = new URLSearchParams(location.search);
  useEffect(() => rememberAfterLogin((location.state as { from?: unknown } | null)?.from), [location.state]);
  const lineStatus = params.get('line');
  const lineReason = params.get('reason') ?? '';
  const lineFailure = lineFailureMessages[lineReason]?.[en ? 1 : 0];
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);
  const complete = (res: OtpVerifyResponse, kind: 'email' | 'line' = 'email') => {
    if (res.status === 'logged_in') signIn(res, res.me);
    else { setSignupToken(res.signupToken); setSignupKind(kind); setStep('profile'); }
  };
  const completionRef = useRef(complete);
  completionRef.current = complete;
  useEffect(() => {
    if (lineStatus !== 'ready') return;
    let active = true;
    setBusy(true);
    lineCompletion ??= api<OtpVerifyResponse>('/auth/line/complete', { body: {} }, false)
      .finally(() => { lineCompletion = null; });
    lineCompletion.then((res) => { if (active) completionRef.current(res, 'line'); })
      .catch((e) => { if (active) setError(e instanceof ApiFailure ? e.message : en ? 'LINE login failed. Please try again.' : 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ กรุณาลองใหม่'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [lineStatus]);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    try { await fn(); }
    catch (e) { setError(e instanceof ApiFailure ? e.message : en ? 'Something went wrong. Please try again.' : 'ระบบขัดข้อง กรุณาลองใหม่'); }
    finally { setBusy(false); }
  };
  const sendCode = (reset: boolean) => run(async () => {
    const target = email.trim().toLowerCase();
    const res = await api<OtpRequestResponse>(reset ? '/auth/password/reset/request' : '/auth/email/request', { body: { email: target } }, false);
    setEmail(target); setCode(''); setDevCode(res.devCode); setResendIn(res.resendInSeconds);
    setStep(reset ? 'resetCode' : 'otp');
  });
  const switchStep = (next: typeof step) => { setError(''); setInfo(''); setCode(''); setDevCode(undefined); setPassword(''); setStep(next); };
  const submitLogin = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => complete(await api<OtpVerifyResponse>('/auth/password/login', { body: { email, password } }, false)));
  };
  const title = step === 'login' ? (en ? 'Log in' : 'เข้าสู่ระบบ') :
    step === 'signup' ? (en ? 'Create account' : 'สมัครสมาชิก') :
    step === 'reset' || step === 'resetCode' ? (en ? 'Reset password' : 'ตั้งรหัสผ่านใหม่') :
    step === 'otp' ? (en ? 'Verify email' : 'ยืนยันอีเมล') : (en ? 'Your profile' : 'ข้อมูลลูกบ้าน');
  return (
    <Ix>
    <div className="account-page">
      <header className="top account-header">
        <div className="r">
          <div className="account-brand">
            <div className="logo">{en ? 'Talat Luk Baan' : 'ตลาดลูกบ้าน'}</div>
            <small>{en ? CONDO_NAME : 'Life Sathorn Sierra Condo'}</small>
          </div>
          <div className="lang" role="group" aria-label="Language">
            <button className={lang === 'th' ? 'on' : ''} onClick={() => setLang('th')}>TH</button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
          </div>
        </div>
      </header>
      <div className="account-content">
      <div className="account-intro">
        <h1>{title}</h1>
        <p>{step === 'login' ? (en ? 'Sign in to your neighbourhood marketplace.' : 'เข้าสู่ตลาดของลูกบ้านในคอนโดเรา') :
          step === 'otp' || step === 'resetCode' ? (en ? `Enter the code sent to ${email}` : `กรอกรหัสที่ส่งไปยัง ${email}`) :
          (en ? 'Continue to Talat Luk Baan' : 'ดำเนินการต่อที่ตลาดลูกบ้าน')}</p>
      </div>
      <section className="login-panel">
        {step === 'login' && <>
          <form onSubmit={submitLogin}>
            <label htmlFor="login-email">{en ? 'Email' : 'อีเมล'}</label>
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder={en ? 'Enter your email' : 'กรอกอีเมล'} maxLength={120} />
            <label htmlFor="login-password">{en ? 'Password' : 'รหัสผ่าน'}</label>
            <PasswordInput id="login-password" value={password} onChange={setPassword} />
            <button type="button" className="login-text-link" onClick={() => switchStep('reset')}>{en ? 'Forgot password?' : 'ลืมรหัสผ่าน?'}</button>
            <button className="btn y login-primary" disabled={busy}>{en ? 'Log in' : 'เข้าสู่ระบบ'}</button>
          </form>
          {googleClientId && <>
            <div className="login-divider"><span>{en ? 'Or log in with' : 'หรือเข้าสู่ระบบด้วย'}</span></div>
            <div className="login-providers">
              {inLineBrowser()
                // Google refuses to sign in inside LINE's in-app browser, so offer the phone's own browser instead.
                ? <a className="btn login-open-browser" href={externalBrowserUrl()}>{en ? `Open in ${externalBrowserName()} to log in with Google` : `เปิดใน ${externalBrowserName()} เพื่อเข้าสู่ระบบด้วย Google`}</a>
                : <GoogleButton onCredential={(credential) => void run(async () => complete(await api<OtpVerifyResponse>('/auth/google', { body: { credential } }, false)))} />}
            </div>
          </>}
          <p className="login-signup">{en ? 'New here?' : 'ยังไม่มีบัญชี?'} <button type="button" onClick={() => switchStep('signup')}>{en ? 'Sign up' : 'สมัครสมาชิก'}</button></p>
          <Link className="login-back" to="/">{en ? 'Browse as guest' : 'เข้าชมก่อน'}</Link>
        </>}
        {step === 'signup' && <form onSubmit={(e) => { e.preventDefault(); void sendCode(false); }}>
          <label htmlFor="signup-email">{en ? 'Email' : 'อีเมล'}</label>
          <input id="signup-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={120} />
          <label htmlFor="signup-password">{en ? 'Password' : 'รหัสผ่าน'}</label>
          <PasswordInput id="signup-password" value={password} onChange={setPassword} autoComplete="new-password" />
          <PasswordRules value={password} />
          <button className="btn y login-primary" disabled={busy || !strongPassword(password)}>{en ? 'Send verification code' : 'ส่งรหัสยืนยันอีเมล'}</button>
        </form>}
        {step === 'reset' && <form onSubmit={(e) => { e.preventDefault(); void sendCode(true); }}>
          <label htmlFor="reset-email">{en ? 'Email' : 'อีเมล'}</label>
          <input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={120} />
          <button className="btn y login-primary" disabled={busy}>{en ? 'Send reset code' : 'ส่งรหัสตั้งรหัสผ่านใหม่'}</button>
        </form>}
        {(step === 'otp' || step === 'resetCode') && <form onSubmit={(e) => {
          e.preventDefault();
          if (step === 'otp') void run(async () => complete(await api<OtpVerifyResponse>('/auth/email/verify', { body: { email, code } }, false)));
          else void run(async () => {
            await api('/auth/password/reset/verify', { body: { email, code, password } }, false);
            switchStep('login');
            setInfo(en ? 'Password changed. Log in with your new password.' : 'ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว เข้าสู่ระบบด้วยรหัสผ่านใหม่ได้เลย');
          });
        }}>
          <label htmlFor="email-otp">OTP</label>
          <input id="email-otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
          {step === 'resetCode' && <><label htmlFor="reset-password">{en ? 'New password' : 'รหัสผ่านใหม่'}</label><PasswordInput id="reset-password" value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordRules value={password} /></>}
          {devCode && <p className="login-hint">Dev OTP: {devCode}</p>}
          <button className="btn y login-primary" disabled={busy || code.length !== 6 || (step === 'resetCode' && !strongPassword(password))}>{en ? 'Confirm' : 'ยืนยัน'}</button>
          <button type="button" className="login-text-link" disabled={busy || resendIn > 0} onClick={() => void sendCode(step === 'resetCode')}>{resendIn ? `${resendIn}s` : en ? 'Resend code' : 'ส่งรหัสอีกครั้ง'}</button>
        </form>}
        {step === 'profile' && <ProfileStep busy={busy} lang={lang} onSubmit={(profile) => void run(async () => {
          const res = await api<RegisterResponse>(signupKind === 'line' ? '/auth/line/register' : '/auth/email/register',
            { body: { ...profile, signupToken, ...(signupKind === 'email' && password ? { password } : {}) } }, false);
          signIn(res, res.me);
        })} />}
        {step !== 'login' && <button type="button" className="login-text-link" onClick={() => switchStep('login')}>{en ? 'Back to log in' : 'กลับเข้าสู่ระบบ'}</button>}
        {info && !error && <div className="ban ok" role="status">{info}</div>}
        {(error || lineStatus === 'error') && <div className="ban" role="alert">{error || lineFailure || (en ? 'LINE login failed. Please try again.' : 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ กรุณาลองใหม่')}</div>}
      </section>
      </div>
    </div>
    </Ix>
  );
}
