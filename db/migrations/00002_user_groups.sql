-- +goose Up
CREATE TABLE user_groups (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    is_admin boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX user_groups_single_admin ON user_groups (is_admin) WHERE is_admin;

CREATE TABLE user_group_memberships (
    username text NOT NULL REFERENCES app_users(username) ON DELETE CASCADE,
    group_id integer NOT NULL REFERENCES user_groups(id) ON DELETE RESTRICT,
    PRIMARY KEY (username, group_id)
);

INSERT INTO user_groups (name, is_admin) VALUES
    ('Admin', true),
    ('Ufficio Ricezione & Spedizione', false),
    ('Custom & Logistics', false),
    ('External', false);

INSERT INTO user_group_memberships (username, group_id)
SELECT app_users.username, user_groups.id
FROM app_users CROSS JOIN user_groups
WHERE app_users.is_admin AND user_groups.is_admin;

-- +goose Down
DROP TABLE user_group_memberships;
DROP TABLE user_groups;
