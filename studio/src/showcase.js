import Fastify from 'fastify';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const layout = (title,body) => `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>
body{background:#f4f6f8;color:#172535;max-width:1080px;margin:4vh auto;padding:0 18px;font:17px/1.6 system-ui}
article,details{padding:20px;background:white;border-radius:14px;margin:14px 0;white-space:pre-wrap}
a,summary{color:#146353;cursor:pointer}a{margin-right:14px}img{width:100%;height:auto}h1{line-height:1.2}
</style><h1>${esc(title)}</h1>${body}</html>`;

export function showcase(admin,pool,shotsDir) {
  const site=Fastify({logger:false});
  const base=(process.env.SHOWCASE_URL || 'http://localhost:8083').replace(/\/$/,'');
  const route='/api/outreach/:id/share';
  admin.post(route,async (req,reply)=>{
    const token=randomBytes(32).toString('hex');
    const r=await pool.query(`INSERT INTO demo_links(outreach_id,token,expires_at)
      SELECT o.id,$2,now()+interval '72 hours' FROM outreach o JOIN businesses b ON b.id=o.business_id
      WHERE o.id=$1 AND o.status IN ('approved','sent') AND b.status NOT IN ('skip','lost')
      AND NOT EXISTS(SELECT 1 FROM sales_events se WHERE se.business_id=b.id AND kind='declined')
      ON CONFLICT(outreach_id) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at RETURNING expires_at`,
      [req.params.id,token]);
    if (!r.rowCount) return reply.code(409).send({error:'Cần bản đã duyệt và khách chưa từ chối'});
    return {url:base+'/d/'+token,expires:r.rows[0].expires_at};
  });
  admin.delete(route,async req=>{
    await pool.query('DELETE FROM demo_links WHERE outreach_id=$1',[req.params.id]);
    return {ok:true};
  });
  admin.get('/api/portfolio',async()=>({url:base+'/portfolio'}));
  site.addHook('onRequest',async (_,reply)=>{
    reply.headers({'cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow',
      'content-security-policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
  });
  site.get('/portfolio',async (_,reply)=>{
    const settings=(await pool.query("SELECT key,value FROM settings WHERE key IN ('outreach_sender_name','outreach_bio','outreach_work','outreach_terms')")).rows;
    const profile=Object.fromEntries(settings.map(x=>[x.key,x.value]));
    if (!profile.outreach_bio) return reply.code(404).send();
    const sections=[['Giới thiệu',profile.outreach_bio],['Dự án',profile.outreach_work],['Bàn giao và hỗ trợ',profile.outreach_terms]];
    return reply.type('text/html').send(layout(profile.outreach_sender_name,
      sections.filter(([,v])=>v).map(([k,v])=>'<article><strong>'+k+'</strong>\n'+esc(v)+'</article>').join('')));
  });
  // Chỉ phục vụ PNG thuộc bản demo đã chia sẻ. Không public HTML do model viết hay API quản trị.
  site.get('/d/:token',async (req,reply)=>{
    const {token}=req.params;
    const missing=()=>reply.code(404).send('Liên kết không tồn tại hoặc đã hết hạn.');
    if (!/^[a-f0-9]{64}$/.test(token)) return missing();
    const r=(await pool.query(`SELECT o.id,o.shots,b.name FROM demo_links d JOIN outreach o ON o.id=d.outreach_id
      JOIN businesses b ON b.id=o.business_id WHERE d.token=$1 AND d.expires_at>now()
      AND o.status IN ('approved','sent') AND b.status NOT IN ('skip','lost')
      AND NOT EXISTS(SELECT 1 FROM sales_events se WHERE se.business_id=b.id AND kind='declined')`,[token])).rows[0];
    const shots=(r?.shots||[]).filter(x=>['mobile','full'].includes(x.kind) && /^[\w-]+[.\w-]*\.png$/.test(x.file));
    if (!shots.length) return missing();
    const index=Number(req.query.image ?? req.query.page ?? 0);
    if (!Number.isInteger(index)||!shots[index]) return missing();
    if (req.query.image!==undefined) {
      try { return reply.type('image/png').send(await readFile(path.join(shotsDir(r.id),shots[index].file))); }
      catch { return missing(); }
    }
    const nav=shots.map((s,i)=>`<a href="?page=${i}">${esc(s.title)} · ${s.kind==='mobile'?'Điện thoại':'Máy tính'}</a>`).join('');
    return reply.type('text/html').send(layout(r.name,`<p>Bản đề xuất minh họa · Không nhận đơn thật</p><nav>${nav}</nav>
      <article style="max-width:${shots[index].kind==='mobile'?410:1040}px;margin:18px auto"><img alt="${esc(shots[index].title)}" src="?image=${index}"></article>
      <details><summary>Thử gửi yêu cầu tư vấn</summary>Chọn cách liên hệ (minh họa)
      <details><summary>Qua Zalo</summary>Đã chọn tư vấn qua Zalo. Không có tin nhắn nào được gửi.</details>
      <details><summary>Hẹn gọi lại</summary><label>Chọn giờ <input type="time"></label> (không lưu)</details></details>`));
  });
  return site;
}
