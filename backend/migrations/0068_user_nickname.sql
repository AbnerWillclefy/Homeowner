-- The ranking nickname (#1166, epic #1158): a User opts in to the global
-- ranking by choosing a nickname; NULL means opted out. Expand only: one new
-- nullable column and its index. Uniqueness ignores case and is the database's
-- to enforce, so two simultaneous requests cannot both win. Go is the real
-- validator; the CHECK is a backstop.

-- +goose Up
ALTER TABLE users ADD COLUMN nickname text
    CHECK (char_length(btrim(nickname)) BETWEEN 3 AND 20);
CREATE UNIQUE INDEX users_nickname_lower_key ON users (lower(nickname));

-- +goose Down
DROP INDEX users_nickname_lower_key;
ALTER TABLE users DROP COLUMN nickname;
