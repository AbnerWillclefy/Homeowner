-- A Home has an optional name ("Nosso lar"). Expand only: one column with a
-- default, so old code and existing Homes keep working; an unnamed Home is "".

-- +goose Up
ALTER TABLE homes ADD COLUMN name text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE homes DROP COLUMN name;
