import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { InstallApp } from '../components/InstallApp';
import { toast } from '../lib/hooks';
import { useLang } from '../lib/lang';
import { disablePush, enablePush, pushStatus, testPush, type PushStatus } from '../lib/push';
import { bell, setSoundEnabled, soundEnabled } from '../lib/sound';
import { Ic } from './icons';

type L = (th: string, en: string) => string;

/** What to tell the person about push on this device. */
function statusText(s: PushStatus | null, L: L): string {
  switch (s) {
    case null: return L('กำลังตรวจสอบ…', 'Checking…');
    case 'on': return L('เปิดอยู่ · แจ้งเตือนแม้ปิดแอป', 'On · alerts even when the app is closed');
    case 'off': return L('ปิดอยู่ · แตะเพื่อเปิด', 'Off · tap to turn on');
    case 'denied': return L('ถูกบล็อกในเบราว์เซอร์ · เปิดอนุญาตในการตั้งค่าของเบราว์เซอร์', 'Blocked in the browser · allow it in browser settings');
    case 'needs-install': return L('บน iPhone ต้องเพิ่มแอปไปที่หน้าจอโฮมก่อน', 'On iPhone, add the app to your Home Screen first');
    case 'in-app-browser': return L('เปิดในแอป LINE หรือ Facebook อยู่ · เปิดลิงก์ใน Safari หรือ Chrome', 'Open in Safari or Chrome, not inside LINE or Facebook');
    case 'server-off': return L('ยังใช้ไม่ได้ · รอผู้ดูแลระบบเปิดใช้งาน', 'Not available yet · waiting for the app team to turn it on');
    case 'unsupported': return L('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน', 'This browser does not support notifications');
  }
}

function usePush() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void pushStatus().then((s) => { if (live) setStatus(s); }).catch(() => { if (live) setStatus('unsupported'); });
    return () => { live = false; };
  }, []);
  const turnOn = useCallback(async () => {
    setBusy(true);
    try {
      setStatus(await enablePush());
    } catch {
      toast('เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    } finally {
      setBusy(false);
    }
  }, []);
  const turnOff = useCallback(async () => {
    setBusy(true);
    try {
      await disablePush();
      setStatus('off');
    } catch {
      toast('ปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง', 'error');
    } finally {
      setBusy(false);
    }
  }, []);
  return { status, busy, turnOn, turnOff };
}

/** หน้า "ฉัน" → section "แจ้งเตือน": push on this device, a test, and in-app sound. */
export function NotificationSettings() {
  const { L, lang } = useLang();
  const { status, busy, turnOn, turnOff } = usePush();
  const [sound, setSound] = useState(soundEnabled);
  const [testing, setTesting] = useState(false);
  const on = status === 'on';
  const canToggle = status === 'on' || status === 'off';

  const test = async () => {
    setTesting(true);
    try {
      const sent = await testPush();
      toast(sent ? L('ส่งแล้ว · ล็อกจอหรือสลับแอปเพื่อดูการแจ้งเตือน', 'Sent · lock the screen or switch apps to see it') : L('ยังไม่มีเครื่องที่เปิดรับการแจ้งเตือน', 'No device is receiving notifications yet'), sent ? 'ok' : 'error');
    } catch {
      toast(L('ส่งไม่สำเร็จ ลองใหม่อีกครั้ง', 'Could not send, try again'), 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <div className="me-sec">{L('แจ้งเตือน', 'Notifications')}</div>
      <div className="lst">
        <div className="li" style={{ cursor: 'default' }}>
          <Ic n="bell" />
          <div className="b">
            {L('แจ้งเตือนบนเครื่องนี้', 'Alerts on this device')}
            <small>{statusText(status, L)}</small>
          </div>
          {canToggle && (
            <button
              type="button"
              className={`sw${on ? ' on' : ''}`}
              role="switch"
              aria-checked={on}
              aria-label={L('แจ้งเตือนบนเครื่องนี้', 'Alerts on this device')}
              disabled={busy}
              onClick={() => void (on ? turnOff() : turnOn())}
            />
          )}
        </div>
        {status === 'needs-install' && <InstallApp lang={lang} variant="row" />}
        {on && (
          <button type="button" className="li" disabled={testing} onClick={() => void test()}>
            <Ic n="send" />
            <div className="b">
              {L('ทดสอบการแจ้งเตือน', 'Send a test notification')}
              <small>{L('ส่งการแจ้งเตือนแบบด่วนมาที่เครื่องนี้', 'Sends an urgent alert to this device')}</small>
            </div>
          </button>
        )}
        <div className="li" style={{ cursor: 'default' }}>
          <Ic n="mega" />
          <div className="b">
            {L('เสียงในแอป', 'In-app sound')}
            <small>{L('เสียงกริ่งเมื่อมีเรื่องใหม่ขณะเปิดแอปอยู่ · ร้านจะได้ยินเสียงพูดด้วย', 'A bell while the app is open · shops also hear it spoken')}</small>
          </div>
          <button
            type="button"
            className={`sw${sound ? ' on' : ''}`}
            role="switch"
            aria-checked={sound}
            aria-label={L('เสียงในแอป', 'In-app sound')}
            onClick={() => {
              setSoundEnabled(!sound);
              setSound(!sound);
              if (!sound) bell();
            }}
          />
        </div>
      </div>
    </>
  );
}

/** A nudge on the notifications page while push is off but could be turned on here. */
export function PushPrompt() {
  const { L } = useLang();
  const { status, busy, turnOn } = usePush();
  if (status !== 'off' && status !== 'needs-install') return null;
  return (
    <div className="lst">
      {status === 'off' ? (
        <button type="button" className="li" disabled={busy} onClick={() => void turnOn()}>
          <Ic n="bell" style={{ color: 'var(--brand)' }} />
          <div className="b">
            <b>{L('เปิดการแจ้งเตือนบนเครื่องนี้', 'Turn on alerts for this device')}</b>
            <small>{L('รู้ทันทีเมื่อร้านรับออเดอร์หรือของมาถึง แม้ปิดแอปอยู่', 'Know right away when orders move, even with the app closed')}</small>
          </div>
          <Ic n="chev" />
        </button>
      ) : (
        <Link className="li" to="/me">
          <Ic n="bell" style={{ color: 'var(--brand)' }} />
          <div className="b">
            <b>{L('อยากได้การแจ้งเตือนบน iPhone?', 'Want alerts on iPhone?')}</b>
            <small>{L('เพิ่มแอปไปที่หน้าจอโฮมก่อน แล้วเปิดการแจ้งเตือน', 'Add the app to your Home Screen, then turn alerts on')}</small>
          </div>
          <Ic n="chev" />
        </Link>
      )}
    </div>
  );
}
