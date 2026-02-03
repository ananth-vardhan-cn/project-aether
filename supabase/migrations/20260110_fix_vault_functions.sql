-- Migration: Add encrypted_key column to user_api_keys table
-- This removes the dependency on Supabase Vault for API key storage
-- Deploy with: npx supabase db push

-- Add encrypted_key column (stores base64 encoded API keys)
ALTER TABLE public.user_api_keys 
ADD COLUMN IF NOT EXISTS encrypted_key TEXT;

-- Make secret_id optional (for backwards compatibility)
ALTER TABLE public.user_api_keys 
ALTER COLUMN secret_id DROP NOT NULL;
