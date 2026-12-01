ALTER TYPE notification_type ADD VALUE 'PAYMENT_SUCCESS';
ALTER TYPE notification_type ADD VALUE 'PAYMENT_PROBLEM';

ALTER TABLE notifications ADD COLUMN archived BOOLEAN NOT NULL DEFAULT FALSE;

DROP INDEX ux_notifications_sub_msg;
CREATE INDEX ix_notifications_sub_type ON notifications (subscription_id, type);
