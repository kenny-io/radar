ALTER TABLE "billing_accounts" ADD COLUMN "byok_mode" text;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD COLUMN "byok_keys_enc" text;--> statement-breakpoint
ALTER TABLE "billing_accounts" ADD CONSTRAINT "billing_accounts_byok_check" CHECK (CASE
  WHEN "billing_accounts"."byok_mode" IS NULL OR "billing_accounts"."byok_mode" = 'disconnected' THEN "billing_accounts"."byok_keys_enc" IS NULL
  WHEN "billing_accounts"."byok_mode" = 'connected' THEN "billing_accounts"."byok_keys_enc" IS NOT NULL AND "billing_accounts"."byok_keys_enc" <> ''
  ELSE false END);