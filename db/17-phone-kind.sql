-- Phân loại số Việt Nam: đầu 02 (máy bàn) và 1800/1900 là tổng đài → không dùng để nhắn Zalo.
-- Chỉ số di động hợp lệ mới thành "SĐT" của lead.
--
-- Phần đầu dọn các đối tượng của bản thử nghiệm sales/conversion (đã gỡ bỏ).
-- DB mới chưa từng có chúng thì các lệnh IF EXISTS này không làm gì.

-- ===== dọn bản thử nghiệm =====
CREATE OR REPLACE FUNCTION rescore() RETURNS int LANGUAGE sql AS $$ SELECT 0 $$; -- tạm, định nghĩa lại bên dưới
DROP VIEW IF EXISTS industry_adjustment, sales_pipeline, active_intent, zalo_ready;
DROP FUNCTION IF EXISTS rescore_target(bigint);
DROP FUNCTION IF EXISTS log_sales_event(bigint, text, text, bigint);
DROP TRIGGER IF EXISTS vn_contact ON contacts;
DROP FUNCTION IF EXISTS classify_vn_contact();
DROP TABLE IF EXISTS sales_events, demo_links;
ALTER TABLE contacts DROP COLUMN IF EXISTS zalo_state;
ALTER TABLE businesses
  DROP COLUMN IF EXISTS intent, DROP COLUMN IF EXISTS evidence, DROP COLUMN IF EXISTS intent_at,
  DROP COLUMN IF EXISTS approach, DROP COLUMN IF EXISTS loss_reason, DROP COLUMN IF EXISTS revenue;
ALTER TABLE outreach
  DROP COLUMN IF EXISTS strategy, DROP COLUMN IF EXISTS image_count, DROP COLUMN IF EXISTS first_industry,
  DROP COLUMN IF EXISTS sent_phone, DROP COLUMN IF EXISTS first_source, DROP COLUMN IF EXISTS first_area,
  DROP COLUMN IF EXISTS first_score;
DELETE FROM settings WHERE key IN ('outreach_intro_pages', 'outreach_bio', 'outreach_work', 'outreach_terms');

-- ===== phân loại số =====
CREATE OR REPLACE FUNCTION vn_phone_kind(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN n ~ '^(02[0-9]{9}|1[89]00[0-9]{4,6})$' THEN 'hotline'
    WHEN n ~ '^0(3[2-9]|5[25689]|7[06789]|8[1-9]|9[0-9])[0-9]{7}$' THEN 'mobile'
    ELSE 'invalid' END FROM (SELECT phone_display(normalize_phone(p)) AS n) t
$$;

CREATE OR REPLACE FUNCTION trg_phone_kind() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type = 'phone' THEN NEW.is_hotline := vn_phone_kind(NEW.value_normalized) = 'hotline'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS contacts_phone_kind ON contacts;
CREATE TRIGGER contacts_phone_kind BEFORE INSERT OR UPDATE OF value_normalized, type ON contacts
  FOR EACH ROW EXECUTE FUNCTION trg_phone_kind();
UPDATE contacts SET is_hotline = vn_phone_kind(value_normalized) = 'hotline' WHERE type = 'phone';

-- ===== chấm điểm (như 01-schema, chỉ đổi: SĐT = số di động hợp lệ) =====
CREATE OR REPLACE FUNCTION rescore() RETURNS int
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  WITH c AS (
    SELECT business_id,
      (array_agg(value_normalized ORDER BY (source = 'maps') DESC, id)
         FILTER (WHERE type = 'phone' AND vn_phone_kind(value_normalized) = 'mobile'))[1] AS phone,
      (array_agg(value_normalized ORDER BY id)
         FILTER (WHERE type = 'phone' AND is_hotline))[1]                     AS hotline,
      string_agg(DISTINCT value_normalized, ', ') FILTER (WHERE type = 'email') AS emails,
      (array_agg(value_normalized ORDER BY id) FILTER (WHERE type = 'facebook'))[1] AS fb
    FROM contacts GROUP BY business_id
  ), r AS (
    SELECT b.id, c.phone, c.hotline, c.emails, c.fb, i.keyword AS industry_kw,
      array_remove(ARRAY[
        CASE b.website_type
          WHEN 'none'        THEN 'Chưa có website (+40)'
          WHEN 'social'      THEN 'Website chỉ là mạng xã hội (+30)'
          WHEN 'marketplace' THEN 'Website chỉ là sàn TMĐT (+30)'
          WHEN 'freebuilder' THEN 'Web dựng bằng công cụ miễn phí (+20)'
        END,
        CASE WHEN b.website_type = 'real' AND a.reachable = false THEN 'Website không truy cập được (+30)' END,
        CASE WHEN a.reachable AND a.has_ssl = false            THEN 'Không có SSL (+15)' END,
        CASE WHEN a.reachable AND a.is_mobile_friendly = false THEN 'Không responsive (+15)' END,
        CASE WHEN a.copyright_year < 2021 THEN 'Copyright cũ ' || a.copyright_year || ' (+10)' END,
        CASE WHEN b.review_count >= 50   THEN b.review_count || ' review (+10)' END,
        CASE WHEN b.rating >= 4.3        THEN 'Rating ' || b.rating || '★ (+10)' END,
        CASE WHEN c.phone IS NOT NULL    THEN 'Có số di động (+10)' END,
        CASE WHEN c.emails IS NOT NULL   THEN 'Có email (+5)' END,
        CASE WHEN i.priority >= 2        THEN 'Ngành ưu tiên (+10)' END,
        CASE WHEN f.is_running_ads       THEN 'Fanpage đang chạy quảng cáo (+15)' END,
        CASE WHEN f.followers >= 1000    THEN 'Fanpage ' || f.followers || ' follower (+10)' END,
        CASE WHEN b.website_type IN ('none','social') AND classify_website(f.website) = 'real'
             THEN 'Fanpage có ghi website riêng: ' || f.website || ' (-20)' END
      ], NULL) AS reasons
    FROM businesses b
    LEFT JOIN c          ON c.business_id = b.id
    LEFT JOIN web_audit a ON a.business_id = b.id
    LEFT JOIN industries i ON i.id = b.industry_id
    LEFT JOIN facebook_pages f ON f.business_id = b.id
  ), s AS (
    SELECT r.*,
      (SELECT coalesce(sum((regexp_match(x, '\(([+-]\d+)\)'))[1]::int), 0) FROM unnest(r.reasons) x) AS score
    FROM r
  )
  UPDATE businesses b SET
    score         = s.score,
    industry_name = s.industry_kw,
    score_reasons = array_to_string(s.reasons, ' · '),
    phone         = phone_display(s.phone),
    hotline       = s.hotline,
    emails        = s.emails,
    facebook_url  = coalesce(s.fb, CASE WHEN b.website_url ~* '(facebook\.com|fb\.com|fb\.me)' THEN b.website_url END),
    status        = CASE WHEN b.status = 'new' AND s.score >= 60 THEN 'to_contact'::lead_status ELSE b.status END
  FROM s WHERE s.id = b.id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- như 07-outreach
CREATE OR REPLACE FUNCTION pick_outreach_leads(p_limit int)
RETURNS TABLE (business_id bigint)
LANGUAGE sql STABLE AS $$
  SELECT b.id FROM businesses b
  WHERE b.status = 'to_contact'
    AND b.phone IS NOT NULL
    AND b.score >= coalesce(setting_num('outreach_min_lead_score'), 60)
    AND NOT EXISTS (SELECT 1 FROM outreach o WHERE o.business_id = b.id AND o.status <> 'failed')
  ORDER BY b.score DESC, b.review_count DESC
  LIMIT p_limit
$$;

SELECT rescore();
