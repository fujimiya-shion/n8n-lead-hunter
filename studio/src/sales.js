export function registerSales(app, pool) {
  const params = { type: 'object', properties: { id: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER } } };
  const body = {
    type: 'object', required: ['kind'],
    properties: {
      kind: { type: 'string', enum: ['seen','reply','decision_maker','interested','price','quoted','followup','declined'] },
      detail: { type: 'string', maxLength: 2000 },
      amount: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    },
  };
  const route = '/api/leads/:id/events';
  app.get(route, { schema: { params } }, async req => (await pool.query(
    'SELECT kind,detail,amount,created_at FROM sales_events WHERE business_id=$1 ORDER BY id DESC',
    [req.params.id])).rows);
  app.post(route, { schema: { params, body } }, async (req, reply) => {
    const { kind, detail = '', amount } = req.body;
    if ((kind === 'quoted') !== (amount !== undefined) ||
        (['quoted','declined'].includes(kind) && !detail.trim())) {
      return reply.code(400).send({ error: 'Kiểm tra số tiền, phạm vi báo giá hoặc lý do từ chối' });
    }
    const result = await pool.query('SELECT log_sales_event($1,$2,$3,$4) AS ok',
      [req.params.id, kind, detail.trim(), amount ?? null]);
    if (!result.rows[0].ok) return reply.code(409).send({ error: 'Lead đã đóng hoặc chưa gửi tin' });
    return { ok: true };
  });
}
