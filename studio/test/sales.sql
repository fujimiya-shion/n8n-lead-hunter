-- Chạy trên DB thử nghiệm đã áp dụng 01–17.
BEGIN;
DO $$
DECLARE bid bigint; due timestamptz; p sales_pipeline%ROWTYPE;
BEGIN
  INSERT INTO businesses(place_id,name,status) VALUES('test:'||txid_current(),'Test','contacted') RETURNING id INTO bid;
  ASSERT NOT log_sales_event(bid,'price','',NULL);
  INSERT INTO outreach(business_id,status,sent_at,strategy) VALUES
    (bid,'sent',now()-interval '2 days','short'),(bid,'sent',now(),'demo');
  SELECT * INTO STRICT p FROM sales_pipeline WHERE business_id=bid;
  ASSERT p.strategy='short' AND p.first_id<>p.latest_id AND NOT p.replied;
  PERFORM log_sales_event(bid,'seen','',NULL);
  ASSERT NOT (SELECT replied FROM sales_pipeline WHERE business_id=bid);
  PERFORM log_sales_event(bid,'price','',NULL);
  SELECT next_call_at INTO due FROM businesses WHERE id=bid;
  ASSERT due=now()+interval '1 day';
  SELECT * INTO STRICT p FROM sales_pipeline WHERE business_id=bid;
  ASSERT p.replied AND p.priority=5 AND p.asked_price;
  BEGIN
    PERFORM log_sales_event(bid,'quoted','',-1);
    RAISE EXCEPTION 'accepted invalid quote';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  PERFORM log_sales_event(bid,'quoted','Landing page',4000000);
  ASSERT (SELECT next_call_at=due FROM businesses WHERE id=bid);
  ASSERT (SELECT priority=4 FROM sales_pipeline WHERE business_id=bid);
  UPDATE businesses SET next_call_at=now()-interval '1 day' WHERE id=bid;
  PERFORM log_sales_event(bid,'followup','',NULL);
  ASSERT (SELECT next_call_at IS NULL FROM businesses WHERE id=bid);
  PERFORM log_sales_event(bid,'declined','Không cần',NULL);
  ASSERT (SELECT status='skip' AND next_call_at IS NULL FROM businesses WHERE id=bid);
  ASSERT NOT log_sales_event(bid,'price','',NULL);
  ASSERT (SELECT priority=0 FROM sales_pipeline WHERE business_id=bid);
END $$;
ROLLBACK;
