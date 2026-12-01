-- TOKENBITE PostgreSQL schema
-- Run this file before seed.sql.

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  phone VARCHAR(10) NOT NULL UNIQUE CHECK (phone ~ '^[0-9]{10}$'),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hotels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
  city TEXT NOT NULL CHECK (char_length(trim(city)) >= 2),
  cuisine TEXT NOT NULL CHECK (char_length(trim(cuisine)) >= 2),
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.5 CHECK (rating >= 0 AND rating <= 5),
  eta INTEGER NOT NULL DEFAULT 15 CHECK (eta > 0),
  emoji TEXT NOT NULL DEFAULT '🍽️',
  color VARCHAR(7) NOT NULL DEFAULT '#FFE3A3' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS owners (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash TEXT NOT NULL,
  hotel_id TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id BIGSERIAL PRIMARY KEY,
  hotel_id TEXT NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 1),
  price INTEGER NOT NULL CHECK (price >= 0),
  emoji TEXT NOT NULL DEFAULT '🍽️',
  available BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hotel_id, name)
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  token VARCHAR(4) NOT NULL UNIQUE CHECK (token ~ '^T[0-9]{3}$'),
  hotel_id TEXT NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  user_name TEXT NOT NULL,
  phone VARCHAR(10) NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
  items JSONB NOT NULL CHECK (jsonb_typeof(items) = 'array'),
  total INTEGER NOT NULL CHECK (total >= 0),
  pay_method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Preparing' CHECK (status IN ('Preparing', 'Completed', 'Rejected')),
  unavailable JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(unavailable) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS login_history (
  id BIGSERIAL PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('customer', 'owner')),
  identifier TEXT NOT NULL,
  user_id BIGINT,
  success BOOLEAN NOT NULL,
  reason TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS menu_items_hotel_idx ON menu_items (hotel_id);
CREATE INDEX IF NOT EXISTS orders_hotel_created_idx ON orders (hotel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_user_created_idx ON orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS login_history_identifier_created_idx ON login_history (identifier, created_at DESC);
CREATE INDEX IF NOT EXISTS login_history_user_created_idx ON login_history (user_id, created_at DESC);
