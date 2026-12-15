import { useState } from 'react';

type IconName = 'share' | 'menu' | 'more' | 'home' | 'sun' | 'down' | 'copy' | 'bookmark' | 'airdrop' | 'message' | 'mail' | 'line';

function GuideIcon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === 'share' && <><path d="M12 15V2m-4 4 4-4 4 4" /><path d="M7 9H4v12h16V9h-3" /></>}
      {name === 'menu' && <path d="M3 6h18M3 12h18M3 18h13" />}
      {name === 'more' && <><path d="m5 9 7 7 7-7" /></>}
      {name === 'home' && <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 7v10M7 12h10" /></>}
      {name === 'sun' && <><circle cx="12" cy="12" r="4" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" /></>}
      {name === 'copy' && <><rect x="8" y="7" width="12" height="15" rx="2" /><path d="M16 7V3H4v15h4" /></>}
      {name === 'bookmark' && <path d="M6 3h12v18l-6-5-6 5z" />}
      {name === 'airdrop' && <><circle cx="12" cy="11" r="3" /><path d="M8 18a9 9 0 1 1 8 0M10 21l2-6 2 6" /></>}
      {name === 'message' && <path d="M21 11a9 8 0 0 1-9 8H8l-4 3 1-5a8 8 0 0 1-2-6 9 8 0 0 1 18 0z" />}
      {name === 'mail' && <><rect x="2" y="5" width="20" height="14" rx="3" /><path d="m3 7 9 7 9-7" /></>}
      {name === 'line' && <path d="M21 11a9 8 0 0 1-9 8l-4 3 1-4a8 8 0 0 1-6-7 9 8 0 0 1 18 0z" />}
    </svg>
  );
}

function AppMark() {
  return <span className="safari-app-mark"><GuideIcon name="sun" /></span>;
}

function ShareApps() {
  const apps: { icon: IconName; label: string }[] = [
    { icon: 'airdrop', label: 'AirDrop' }, { icon: 'message', label: 'Messages' },
    { icon: 'mail', label: 'Mail' }, { icon: 'line', label: 'LINE' },
  ];
  return <div className="safari-share-apps">{apps.map(app =>
    <div key={app.label}><span className={'safari-share-icon ' + app.icon}><GuideIcon name={app.icon} /></span><small>{app.label}</small></div>
  )}</div>;
}

export function SafariInstallGuide({ en, onDone }: { en: boolean; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const titles = en
    ? ['Open the page menu', 'Tap Share', 'Tap View More', 'Choose Add to Home Screen', 'Confirm with Add']
    : ['แตะเมนูสามขีด', 'แตะ Share', 'แตะ View More', 'แตะ Add to Home Screen', 'แตะ Add เพื่อยืนยัน'];
  const descriptions = en
    ? ['Tap the three-line page menu beside the Safari address.', 'Choose Share in the page menu.', 'In the share sheet, tap View More beside the other actions.', 'Find Add to Home Screen in the expanded actions.', 'Leave Open as Web App on if shown, then tap Add.']
    : ['แตะปุ่มสามขีดข้างที่อยู่เว็บใน Safari', 'แตะ Share ในเมนูหน้าเว็บ', 'ในหน้าต่างแชร์ แตะ View More ที่อยู่ข้างรายการการทำงาน', 'ในรายการที่ขยายแล้ว แตะ Add to Home Screen', 'เปิด Open as Web App ไว้หากมีตัวเลือก แล้วแตะ Add'];
  return (
    <div className="safari-guide">
      <div className="safari-illustration" aria-hidden="true">
        {step === 0 && <div className="safari-screen-crop">
          <div className="safari-crop-page"><AppMark /> ตลาดลูกบ้าน</div>
          <div className="safari-crop-toolbar"><span>‹</span><div><span className="safari-target"><GuideIcon name="menu" /></span> example.com</div><span>▢</span></div>
        </div>}
        {step === 1 && <div className="safari-dark-menu">
          <div>Translate to English</div><div className="safari-target"><GuideIcon name="share" /> Share</div>
          <div><GuideIcon name="bookmark" /> Add to Bookmarks</div>
        </div>}
        {(step === 2 || step === 3) && <div className="safari-share-sheet">
          <div className="safari-share-header"><AppMark /><b>ตลาดลูกบ้าน</b><span>×</span></div>
          {step === 2 ? <>
            <ShareApps />
            <div className="safari-share-actions">
              <div><GuideIcon name="copy" /><small>Copy</small></div>
              <div><GuideIcon name="bookmark" /><small>Bookmarks</small></div>
              <div className="safari-target"><GuideIcon name="more" /><small>View More</small></div>
            </div>
          </> : <div className="safari-expanded">
            <div><GuideIcon name="bookmark" /> Add to Favorites</div>
            <div className="safari-target"><GuideIcon name="home" /> Add to Home Screen</div>
          </div>}
        </div>}
        {step === 4 && <div className="safari-confirm">
          <div className="safari-confirm-bar"><span>×</span><b>Add to Home Screen</b><span className="safari-target">Add</span></div>
          <div className="safari-share-header"><AppMark /><b>ตลาดลูกบ้าน</b></div>
          <div className="safari-confirm-toggle">Open as Web App <i /></div>
        </div>}
      </div>
      <div aria-live="polite">
        <div className="safari-guide-count">{en ? 'Step' : 'ขั้นตอน'} {step + 1} / {titles.length}</div>
        <h3>{titles[step]}</h3><p>{descriptions[step]}</p>
      </div>
      <div className="safari-guide-dots" aria-hidden="true">
        {titles.map((title, i) => <span key={title} className={i === step ? 'active' : ''} />)}
      </div>
      <div className="safari-guide-nav">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)}>{en ? 'Back' : 'ย้อนกลับ'}</button>}
        {step < titles.length - 1 && <button type="button" className="safari-guide-next" onClick={() => setStep(step + 1)}>{en ? 'Next' : 'ถัดไป'} →</button>}
        {step === titles.length - 1 && <button type="button" className="safari-guide-next" onClick={onDone}>{en ? 'Done' : 'เข้าใจแล้ว'}</button>}
      </div>
    </div>
  );
}
