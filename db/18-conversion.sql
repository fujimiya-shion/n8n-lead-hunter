-- Đầu 02 là máy bàn theo quy ước bán hàng. Chỉ di động đã kiểm tra mới dùng cho Zalo.
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS zalo_state text NOT NULL DEFAULT 'unknown'
  CHECK (zalo_state IN ('unknown','yes','no'));
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS intent text[] NOT NULL DEFAULT '{}';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS evidence text NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS intent_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS approach text NOT NULL DEFAULT 'auto';
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS loss_reason text;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS revenue bigint CHECK(revenue>=0);
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS image_count int CHECK(image_count BETWEEN 0 AND 50);
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS first_industry text;
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS sent_phone text;
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS first_source text;
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS first_area text;
ALTER TABLE outreach ADD COLUMN IF NOT EXISTS first_score int;
CREATE TABLE IF NOT EXISTS demo_links (
  outreach_id bigint PRIMARY KEY REFERENCES outreach ON DELETE CASCADE,
  token text UNIQUE NOT NULL, expires_at timestamptz NOT NULL
);
INSERT INTO settings(key,value,description) VALUES
 ('outreach_bio','','Giới thiệu công khai, kinh nghiệm và liên hệ'),
 ('outreach_work','','Dự án được phép giới thiệu và liên kết HTTPS'),
 ('outreach_terms','','Bàn giao, bảo trì và quyền sở hữu mã nguồn')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION vn_phone_kind(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN n ~ '^(02[0-9]{9}|1[89]00[0-9]{4,6})$' THEN 'hotline'
    WHEN n ~ '^0(3[2-9]|5[25689]|7[06789]|8[1-9]|9[0-9])[0-9]{7}$' THEN 'mobile'
    ELSE 'invalid' END FROM (SELECT phone_display(normalize_phone(p)) AS n) t
$$;
CREATE OR REPLACE FUNCTION classify_vn_contact() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type='phone' THEN
    NEW.is_hotline := vn_phone_kind(NEW.value_normalized)='hotline';
    IF vn_phone_kind(NEW.value_normalized)<>'mobile' OR
      (TG_OP='UPDATE' AND OLD.value_normalized IS DISTINCT FROM NEW.value_normalized) THEN
      NEW.zalo_state := 'unknown';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS vn_contact ON contacts;
CREATE TRIGGER vn_contact BEFORE INSERT OR UPDATE ON contacts FOR EACH ROW EXECUTE FUNCTION classify_vn_contact();
UPDATE contacts SET is_hotline=vn_phone_kind(value_normalized)='hotline' WHERE type='phone';

-- Tín hiệu do người vận hành xác nhận, có hạn 30 ngày.
CREATE OR REPLACE VIEW active_intent AS
SELECT id, CASE WHEN intent_at > now()-interval '30 days' THEN intent ELSE '{}'::text[] END AS signals
FROM businesses;

-- Hiệu chỉnh có giới hạn theo ngành. Chỉ dùng cohort đã có ít nhất 30 ngày theo dõi.
CREATE OR REPLACE VIEW industry_adjustment AS
WITH rates AS (
 SELECT o.first_industry AS industry, count(*) n, count(*) FILTER(WHERE b.status='won') wins
 FROM sales_pipeline s JOIN outreach o ON o.id=s.first_id JOIN businesses b ON b.id=s.business_id
 WHERE o.first_industry IS NOT NULL AND o.sent_at <= now()-interval '30 days'
 GROUP BY o.first_industry
), totals AS (SELECT sum(n) total, sum(wins) won FROM rates)
SELECT industry, CASE WHEN n>=100 AND total-n>=100 AND won>=10 THEN
 greatest(-5,least(5,round(100*(wins::numeric/n-won/total))))::int ELSE 0 END AS delta
FROM rates CROSS JOIN totals;

CREATE OR REPLACE FUNCTION rescore_target(target bigint) RETURNS int LANGUAGE plpgsql AS $$
DECLARE updated int;
BEGIN
 WITH c AS (
  SELECT business_id,
    (array_agg(value_normalized ORDER BY (source='maps') DESC,id) FILTER
      (WHERE type='phone' AND zalo_state='yes' AND vn_phone_kind(value_normalized)='mobile'))[1] AS phone,
    (array_agg(value_normalized ORDER BY id) FILTER (WHERE type='phone' AND is_hotline))[1] AS hotline,
    string_agg(DISTINCT value_normalized, ', ') FILTER (WHERE type='email') emails,
    (array_agg(value_normalized ORDER BY id) FILTER(WHERE type='facebook'))[1] fb
  FROM contacts WHERE target IS NULL OR business_id=target GROUP BY business_id
 ), facts AS (
 SELECT b.id,c.phone,c.hotline,c.emails,c.fb,i.keyword,points.total,points.reasons
 FROM businesses b JOIN active_intent ai ON ai.id=b.id
 LEFT JOIN c ON c.business_id=b.id LEFT JOIN industries i ON i.id=b.industry_id
 LEFT JOIN facebook_pages f ON f.business_id=b.id LEFT JOIN web_audit a ON a.business_id=b.id
 LEFT JOIN industry_adjustment adj ON adj.industry=i.keyword
 CROSS JOIN LATERAL (
  SELECT sum(pt)::int total,string_agg(label||' ('||pt||')',' · ') FILTER(WHERE pt<>0) reasons
  FROM (VALUES
    ('Tìm đơn vị làm web',CASE WHEN 'request'=ANY(signals) THEN 50 ELSE 0 END),
    ('Lỗi web đã xác minh',CASE WHEN 'issue'=ANY(signals) THEN 35 ELSE 0 END),
    ('Khai trương',CASE WHEN 'opening'=ANY(signals) THEN 30 ELSE 0 END),
    ('Mở chi nhánh',CASE WHEN 'expanding'=ANY(signals) THEN 25 ELSE 0 END),
    ('Quảng cáo',CASE WHEN 'ads'=ANY(signals) OR (f.is_running_ads AND f.scraped_at>now()-interval '30 days') THEN 20 ELSE 0 END),
    ('Tuyển marketing',CASE WHEN 'hiring'=ANY(signals) THEN 15 ELSE 0 END),
    ('Fanpage hoạt động',CASE WHEN 'active'=ANY(signals) THEN 10 ELSE 0 END),
    ('Chưa thấy web riêng',CASE WHEN b.website_type IN ('none','social','marketplace') AND classify_website(f.website)<>'real' THEN 10 ELSE 0 END),
    ('Web cần kiểm tra',CASE WHEN b.website_type='real' AND a.reachable=false AND NOT ('issue'=ANY(signals)) THEN 5 ELSE 0 END),
    ('Nhiều đánh giá',CASE WHEN b.review_count>=50 THEN 10 ELSE 0 END),
    ('Đánh giá tốt',CASE WHEN b.rating>=4.3 THEN 10 ELSE 0 END),
    ('Ngành ưu tiên',CASE WHEN i.priority>=2 THEN 10 ELSE 0 END),
    ('Email',CASE WHEN c.emails IS NOT NULL THEN 5 ELSE 0 END),
    ('Zalo đã xác minh',CASE WHEN c.phone IS NOT NULL THEN 10 ELSE 0 END),
    ('Hiệu chỉnh ngành',coalesce(adj.delta,0))
  ) v(label,pt)
 ) points
 WHERE target IS NULL OR b.id=target
 )
 UPDATE businesses b SET score=least(100,greatest(0,x.total)),score_reasons=x.reasons,
   phone=phone_display(x.phone),hotline=phone_display(x.hotline),emails=x.emails,industry_name=x.keyword,
   facebook_url=coalesce(x.fb,CASE WHEN b.website_url ~* '(facebook[.]com|fb[.]com|fb[.]me)' THEN b.website_url END),
   status=CASE WHEN b.status IN ('new','to_contact') THEN
     CASE WHEN x.total>=60 AND x.phone IS NOT NULL THEN 'to_contact'::lead_status ELSE 'new'::lead_status END
     ELSE b.status END
 FROM facts x WHERE x.id=b.id;
 GET DIAGNOSTICS updated=ROW_COUNT;
 RETURN updated;
END $$;
CREATE OR REPLACE FUNCTION rescore() RETURNS int LANGUAGE sql AS $$ SELECT rescore_target(NULL) $$;
SELECT rescore();

-- Cùng một điều kiện cho badge, danh sách gửi và xác nhận đã gửi.
CREATE OR REPLACE VIEW zalo_ready AS
 SELECT b.id FROM businesses b
 WHERE b.status NOT IN ('won','lost','skip')
 AND EXISTS(SELECT 1 FROM contacts c WHERE c.business_id=b.id AND c.type='phone'
   AND c.zalo_state='yes' AND vn_phone_kind(c.value_normalized)='mobile'
   AND phone_display(c.value_normalized)=b.phone)
 AND NOT EXISTS(SELECT 1 FROM sales_events e WHERE e.business_id=b.id AND e.kind='declined');

CREATE OR REPLACE FUNCTION pick_outreach_leads(p_limit int) RETURNS TABLE(business_id bigint)
LANGUAGE sql STABLE AS $$
  SELECT b.id FROM businesses b JOIN zalo_ready z ON z.id=b.id
  WHERE b.status='to_contact' AND b.score>=coalesce(setting_num('outreach_min_lead_score'),60)
    AND NOT EXISTS (SELECT 1 FROM outreach o WHERE o.business_id=b.id AND o.status<>'failed')
  ORDER BY b.score DESC,b.review_count DESC LIMIT p_limit
$$;
