import { createPrisma } from '../src/db.js';
import { loadEnv } from '../src/env.js';
import { FieldCipher, hmac } from '../src/lib/crypto.js';

const env = loadEnv();
const url = new URL(env.DATABASE_URL);
if (env.NODE_ENV !== 'development' || url.hostname !== 'localhost' || url.pathname !== '/sunnymart') throw Error('Local development database required');
const db = createPrisma(env.DATABASE_URL);
const cipher = new FieldCipher(env.DATA_ENCRYPTION_KEY);
const key = (n: number) => 'dec0abcd-2026-4000-8000-' + String(n).padStart(12, '0');
try {
  await db.$transaction(async tx => {
    const names = ['เมย์', 'นนท์', 'ข้าวหอม'];
    for (const [i, name] of names.entries()) {
      const phone = '+1202555010' + i;
      await tx.user.upsert({where:{id:key(i)}, update:{}, create:{id:key(i),condoId:env.DEFAULT_CONDO_ID,nickname:name+' (เดโม)',room:'A-0'+(301+i),phoneEnc:cipher.encrypt(phone),phoneHash:hmac(env.PHONE_HASH_KEY,phone),phoneLast4:phone.slice(-4),pdpaConsentAt:new Date()}});
    }
    const posts = [
      {tag:'q',title:'[เดโม] มุมไหนในคอนโดเหมาะกับการนั่งอ่านหนังสือบ้างคะ',body:'ช่วงเย็นอยากหาที่เงียบ ๆ อ่านหนังสือสักชั่วโมงค่ะ เพื่อนบ้านชอบไปนั่งตรงไหนกันบ้าง', replies:['โต๊ะริมหน้าต่างในห้องอ่านหนังสือครับ แสงช่วงเย็นกำลังดี','ถ้าอยากนั่งข้างนอก ลองสวนชั้นล่างช่วงหลังห้าโมงค่ะ','ขอบคุณค่ะ เดี๋ยวจะลองทั้งสองที่เลย']},
      {tag:'act',title:'[เดโม] ชวนเพื่อนบ้านมาแลกต้นไม้เช้าวันเสาร์',body:'มีพลูด่างกับกวักมรกตแยกกอไว้ ใครอยากแลกต้นไหนมาคุยกันค่ะ',replies:['มีต้นโหระพามาแลกครับ']},
    ];
    for (const [i,p] of posts.entries()) {
      const postId=key(10+i);
      await tx.post.upsert({where:{id:postId},update:{},create:{id:postId,authorId:key(0),tag:p.tag,title:p.title,body:p.body}});
      for (const [j,body] of p.replies.entries()) {
        const id=key(100+10*i+j);
        await tx.comment.upsert({where:{id},update:{},create:{id,postId,authorId:key((j+1)%3),body,createdAt:new Date(Date.now()+j)}});
      }
      if (i === 0) {
        const children = ['ตรงนั้นมีปลั๊กไฟไหมคะ', 'มีครับ อยู่ใต้โต๊ะตัวริมหน้าต่าง'];
        for (const [index, body] of children.entries()) {
          const id = key(200 + index);
          await tx.comment.upsert({ where: { id }, update: {}, create: {
            id, postId, parentId: key(100), authorId: key(index), body,
            createdAt: new Date(Date.now() + index),
          } });
        }
      }
      await tx.postLike.upsert({where:{postId_userId:{postId,userId:key(1)}},update:{},create:{postId,userId:key(1)}});
    }
  });
  console.log(await db.post.findMany({where:{id:{in:[key(10),key(11)]}},select:{id:true,_count:{select:{comments:true,likes:true}}}}));
} finally { await db.$disconnect(); }
