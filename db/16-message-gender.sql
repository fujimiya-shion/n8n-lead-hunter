-- Tin nhắn chào hàng có chỗ xưng hô đổi được theo giới tính người nhận (Nữ → chị, Nam → anh, Chưa rõ → bên mình/bạn).
-- message_template: bản LLM viết, chứa các token {Chi_oi} {Chi} {chi} {ben_chi} {ban}
-- message / message_original: bản đã thay token theo businesses.owner_gender (đây là bản bạn copy đi gửi)
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS owner_gender text NOT NULL DEFAULT 'unknown'
  CHECK (owner_gender IN ('female', 'male', 'unknown'));
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS message_template text;
