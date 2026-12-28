-- Unified login: which NAIOSH Hub account opens which central account here.
CREATE TABLE IF NOT EXISTS hub_account_links (
  hub_sub TEXT PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
