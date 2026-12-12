import { Logo } from '../components/Logo';
import { useAuth } from '../lib/auth';

export function HomePage() {
  const { me, signOut } = useAuth();
  if (!me) return null;
  return (
    <main className="home">
      <header className="topbar">
        <Logo />
      </header>
      <section className="pad">
        <div className="hello">
          <span className="avatar">{me.nickname.slice(0, 1)}</span>
          <div>
            <b>สวัสดี {me.nickname}</b>
            <div className="note">
              ห้อง {me.room} · รับของที่ตึก {me.building}
            </div>
          </div>
        </div>
        <div className="tiles">
          <div className="tile">
            <span className="tile-emoji">⚡</span>
            <b>สั่งได้เลย</b>
            <span className="note">เร็ว ๆ นี้</span>
          </div>
          <div className="tile">
            <span className="tile-emoji">🛵</span>
            <b>พรีออเดอร์ รอบส่ง</b>
            <span className="note">เร็ว ๆ นี้</span>
          </div>
          <div className="tile tile-blue">
            <span className="tile-emoji">🏪</span>
            <b>ร้านของฉัน</b>
            <span className="note">เปิดร้านได้ทันที (เร็ว ๆ นี้)</span>
          </div>
        </div>
        <button className="btn btn-ghost" onClick={() => void signOut()}>
          ออกจากระบบ
        </button>
      </section>
    </main>
  );
}
