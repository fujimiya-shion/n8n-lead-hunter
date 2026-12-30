INSERT INTO settings(key,value,description) VALUES
  ('outreach_intro_pages','1','Giới hạn màn hình khi khách chưa thể hiện quan tâm')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE outreach ADD COLUMN IF NOT EXISTS strategy text NOT NULL DEFAULT 'legacy';
CREATE INDEX IF NOT EXISTS outreach_sent_business ON outreach(business_id, sent_at, id) WHERE status='sent';

CREATE TABLE IF NOT EXISTS sales_events (
  id bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('seen','reply','decision_maker','interested','price','quoted','followup','declined')),
  detail text NOT NULL DEFAULT '' CHECK (length(detail)<=2000),
  amount bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'declined' OR length(trim(detail)) > 0),
  CHECK (CASE WHEN kind='quoted' THEN amount IS NOT NULL AND amount > 0 AND length(trim(detail))>0 ELSE amount IS NULL END)
);
CREATE INDEX IF NOT EXISTS sales_events_business ON sales_events(business_id,id DESC);

-- Một thao tác, một giao dịch. Tôn trọng lịch hẹn do người dùng đặt.
CREATE OR REPLACE FUNCTION log_sales_event(bid bigint, action text, memo text, price_vnd bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE current_status lead_status;
BEGIN
  SELECT status INTO current_status FROM businesses WHERE id=bid FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM sales_events WHERE business_id=bid AND kind='declined') OR current_status IN ('lost','won','skip') OR NOT EXISTS
    (SELECT 1 FROM outreach WHERE business_id=bid AND status='sent') THEN RETURN false; END IF;
  INSERT INTO sales_events(business_id,kind,detail,amount) VALUES(bid,action,memo,price_vnd);
  UPDATE businesses SET
    status=CASE WHEN action='declined' THEN 'skip'::lead_status
                WHEN action IN ('interested','price','quoted') THEN 'interested'::lead_status
                ELSE status END,
    next_call_at=CASE
      WHEN action='declined' THEN NULL
      WHEN action='followup' AND next_call_at<=now() THEN NULL
      WHEN action IN ('price','interested','quoted') AND (next_call_at IS NULL OR next_call_at<=now())
        THEN now()+CASE action WHEN 'price' THEN interval '1 day' ELSE interval '3 days' END
      ELSE next_call_at END
  WHERE id=bid;
  RETURN true;
END $$;

-- Mỗi doanh nghiệp chỉ thuộc nhóm của tin đầu tiên, kể cả khi gửi lại.
CREATE OR REPLACE VIEW sales_pipeline AS
WITH sent AS (
  SELECT DISTINCT ON (business_id) business_id, id AS first_id, strategy,
    first_value(id) OVER (PARTITION BY business_id ORDER BY sent_at DESC NULLS LAST,id DESC) AS latest_id
  FROM outreach WHERE status='sent' ORDER BY business_id,sent_at NULLS LAST,id
), events AS (
  SELECT business_id,
    bool_or(kind IN ('reply','interested','price','declined')) AS replied,
    bool_or(kind='price') AS asked_price, bool_or(kind='quoted') AS quoted,
    bool_or(kind='decision_maker') AS decision_maker,
    bool_or(kind='interested' OR kind='price') AS interested,
    bool_or(kind='declined') AS declined
  FROM sales_events GROUP BY business_id
)
SELECT s.*, coalesce(e.replied,false) AS replied, coalesce(e.asked_price,false) AS asked_price,
  coalesce(e.quoted,false) AS quoted, coalesce(e.decision_maker,false) AS decision_maker,
  coalesce(e.interested,false) OR b.status IN ('interested','won') AS interested,
  coalesce(e.declined,false) AS declined,
  CASE WHEN b.status IN ('lost','won','skip') OR e.declined THEN 0
       WHEN e.asked_price AND NOT e.quoted THEN 5 WHEN e.quoted THEN 4
       WHEN b.status='interested' OR e.interested THEN 3 WHEN e.replied THEN 2 ELSE 1 END AS priority
FROM sent s JOIN businesses b ON b.id=s.business_id LEFT JOIN events e ON e.business_id=b.id;
