# Push notifications และเสียงแจ้งเตือน (เฟส 1)

ทุกการแจ้งเตือนที่ API บันทึกผ่าน `notify()` จะส่งเป็น Web Push ไปทุกเครื่องที่ผู้ใช้เปิดรับไว้ด้วย
ดังนั้นจะเด้งขึ้นจอแม้ปิดแอปอยู่ ส่วนตอนเปิดแอปอยู่จะเล่นเสียงในแอปแทน (ดู [proposal](push-notification-proposal.md))

## เปิดใช้งานบนเซิร์ฟเวอร์

1. สร้างคีย์ VAPID ครั้งเดียว (ใช้คีย์ชุดเดิมตลอด ถ้าเปลี่ยน ทุกเครื่องต้องสมัครใหม่ ซึ่งแอปจะทำให้เองตอนเปิดครั้งถัดไป):
   ```bash
   cd apps/api && npx web-push generate-vapid-keys
   ```
2. ตั้งค่า environment ของ API (ต้องครบทั้ง 3 ตัว ไม่ครบ API จะไม่ยอมเริ่มทำงาน):
   ```
   VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...      # เก็บเป็นความลับ อย่า commit
   VAPID_SUBJECT=mailto:admin@your-domain
   ```
3. รัน migration `20261218100000_push_subscriptions` (`pnpm db:migrate` หรือ `db:deploy`)

ถ้าไม่ตั้งค่า VAPID: push ปิดอยู่ ทุกอย่างทำงานเหมือนเดิม หน้าตั้งค่าของลูกบ้านจะบอกว่า "ยังใช้ไม่ได้ · รอผู้ดูแลระบบเปิดใช้งาน" (ไม่ขออนุญาตแจ้งเตือนจากเครื่อง) และหน้าแอดมินจะเตือนให้ตั้งค่า

API ต้องออกเน็ตไปหา push service ได้: `fcm.googleapis.com` (Chrome/Android), `*.push.apple.com` (Safari/iPhone),
`*.push.services.mozilla.com` (Firefox), `*.notify.windows.com` (Edge บางรุ่น) — API รับ subscription เฉพาะ host เหล่านี้

## ระดับเสียง

กำหนดที่เดียวใน `packages/shared/src/notify.ts` (`NOTIFICATION_LEVELS`) ใช้ทั้ง API และเว็บ

| ระดับ | ตอนปิดแอป (Web Push) | ตอนเปิดแอปอยู่ |
|---|---|---|
| ด่วน | เสียงเครื่อง + สั่นยาว + ค้างบนจอจนกว่าจะกด | เสียงกริ่ง 3 โน้ต 2 รอบ + สั่น · ร้านได้ยินเสียงพูดด้วย (ออเดอร์ใหม่, คำขอจองใหม่) |
| ปกติ | เสียงเครื่อง + สั่นสั้น | chime 2 โน้ต |
| เงียบ | เข้าศูนย์แจ้งเตือน ไม่มีเสียง | toast อย่างเดียว |

ฝั่งผู้ซื้อไม่มีเสียงพูด ใช้เสียงกริ่งอย่างเดียว

## ส่วนประกอบ

- API: `apps/api/src/lib/push.ts` (ส่ง, ลบเครื่องที่ push service ตอบ 404/410), `lib/notifications.ts` (`notify()` ส่ง push หลังบันทึก; ใน `$transaction` ให้เรียก `sendPush(row)` หลัง commit), `routes/push.ts` (`/push/key`, `/push/subscribe`, `/push/unsubscribe`, `/push/test`)
- เว็บ: `src/sw.ts` (service worker แบบ injectManifest: แสดงการแจ้งเตือน, กดแล้วเปิดหน้าที่เกี่ยวข้อง), `src/lib/push.ts` (สมัคร/ยกเลิกบนเครื่องนี้), `src/lib/sound.ts` (เสียงในแอป), หน้า "ฉัน" หัวข้อ "แจ้งเตือน"
- ถ้าแอปเปิดอยู่บนจอตอน push มา service worker จะไม่แสดงการแจ้งเตือนซ้ำ (ยกเว้น Safari ที่บังคับให้แสดงทุกครั้ง) แต่บอกแอปให้ดึงข้อมูลทันที แล้วแอปแสดง toast + เล่นเสียงเอง
- ออกจากระบบ = ยกเลิกการรับแจ้งเตือนของเครื่องนั้น

## ทดสอบบนมือถือจริง

ต้องใช้ build จริง (`pnpm build` แล้ว `pnpm preview` หรือ deploy) เพราะโหมด dev ไม่ได้ลงทะเบียน service worker และต้องเป็น HTTPS (ยกเว้น localhost)

1. Android Chrome: เปิดเว็บ → ฉัน → หัวข้อ "แจ้งเตือน" → เปิดสวิตช์ → กด "ทดสอบการแจ้งเตือน" → ล็อกจอ
2. iPhone (iOS 16.4+): Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม → เปิดจากไอคอน → ทำเหมือนข้อ 1
3. เปิดจากในแอป LINE จะรับ push ไม่ได้ หน้าตั้งค่าจะบอกให้เปิดใน Safari/Chrome
