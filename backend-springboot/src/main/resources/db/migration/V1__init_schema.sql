-- Smart Pantry AI: Normalized PostgreSQL Schema (10 tables)

CREATE TABLE users (
    id                      BIGSERIAL PRIMARY KEY,
    email                   VARCHAR(160) NOT NULL UNIQUE,
    password_hash           VARCHAR(255) NOT NULL,
    display_name            VARCHAR(100) NOT NULL,
    role                    VARCHAR(30) NOT NULL DEFAULT 'USER',
    preferred_cuisine       VARCHAR(60) NOT NULL DEFAULT 'South Indian',
    dietary_preference      VARCHAR(60) NOT NULL DEFAULT 'Vegetarian',
    household_size          INTEGER NOT NULL DEFAULT 4 CHECK (household_size >= 1 AND household_size <= 20),
    monthly_budget_inr      NUMERIC(10, 2) NOT NULL DEFAULT 12000.00 CHECK (monthly_budget_inr >= 0),
    monthly_waste_goal_kg   NUMERIC(8, 2) NOT NULL DEFAULT 2.00 CHECK (monthly_waste_goal_kg >= 0),
    email_notifications     BOOLEAN NOT NULL DEFAULT TRUE,
    expiry_alert_days       INTEGER NOT NULL DEFAULT 5 CHECK (expiry_alert_days BETWEEN 1 AND 14),
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE pantry_items (
    id                  BIGSERIAL PRIMARY KEY,
    user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                VARCHAR(140) NOT NULL,
    category            VARCHAR(60) NOT NULL,
    quantity            NUMERIC(10, 2) NOT NULL CHECK (quantity > 0),
    unit                VARCHAR(30) NOT NULL,
    purchase_price_inr  NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (purchase_price_inr >= 0),
    purchase_date       DATE NOT NULL,
    expiration_date     DATE NOT NULL,
    storage_location    VARCHAR(80) NOT NULL DEFAULT 'Refrigerator',
    notes               VARCHAR(300),
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pantry_items_user ON pantry_items(user_id);
CREATE INDEX idx_pantry_items_user_expiry ON pantry_items(user_id, expiration_date);
CREATE INDEX idx_pantry_items_user_category ON pantry_items(user_id, category);

CREATE TABLE recipes (
    id                          BIGSERIAL PRIMARY KEY,
    user_id                     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title                       VARCHAR(180) NOT NULL,
    cuisine                     VARCHAR(60) NOT NULL,
    description                 TEXT NOT NULL,
    prep_time_minutes           INTEGER NOT NULL CHECK (prep_time_minutes > 0),
    servings                    INTEGER NOT NULL DEFAULT 4 CHECK (servings > 0),
    estimated_cost_inr          NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (estimated_cost_inr >= 0),
    dietary_type                VARCHAR(60) NOT NULL DEFAULT 'Vegetarian',
    expiring_ingredients_used   TEXT NOT NULL DEFAULT '',
    expiring_benefit_summary    VARCHAR(300) NOT NULL DEFAULT '',
    instructions                TEXT NOT NULL,
    source                      VARCHAR(30) NOT NULL DEFAULT 'ai',
    is_saved                    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at                  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recipes_user ON recipes(user_id);

CREATE TABLE recipe_ingredients (
    id              BIGSERIAL PRIMARY KEY,
    recipe_id       BIGINT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    pantry_item_id  BIGINT REFERENCES pantry_items(id) ON DELETE SET NULL,
    name            VARCHAR(140) NOT NULL,
    quantity        VARCHAR(40) NOT NULL,
    unit            VARCHAR(40) NOT NULL DEFAULT '',
    is_available    BOOLEAN NOT NULL DEFAULT FALSE,
    substitute      VARCHAR(180)
);

CREATE INDEX idx_recipe_ingredients_recipe ON recipe_ingredients(recipe_id);

CREATE TABLE consumption_records (
    id                      BIGSERIAL PRIMARY KEY,
    user_id                 BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pantry_item_id          BIGINT REFERENCES pantry_items(id) ON DELETE SET NULL,
    item_name               VARCHAR(140) NOT NULL,
    category                VARCHAR(60) NOT NULL,
    record_type             VARCHAR(20) NOT NULL CHECK (record_type IN ('CONSUMED', 'WASTED')),
    quantity                NUMERIC(10, 2) NOT NULL CHECK (quantity > 0),
    unit                    VARCHAR(30) NOT NULL,
    weight_kg_equivalent    NUMERIC(10, 3) NOT NULL DEFAULT 0.000 CHECK (weight_kg_equivalent >= 0),
    estimated_value_inr     NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (estimated_value_inr >= 0),
    reason                  VARCHAR(140),
    record_date             DATE NOT NULL,
    notes                   VARCHAR(300),
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_consumption_user_date ON consumption_records(user_id, record_date);
CREATE INDEX idx_consumption_user_type ON consumption_records(user_id, record_type);

CREATE TABLE shopping_lists (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        VARCHAR(140) NOT NULL DEFAULT 'Weekly Household List',
    status      VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shopping_lists_user ON shopping_lists(user_id);

CREATE TABLE shopping_list_items (
    id                  BIGSERIAL PRIMARY KEY,
    shopping_list_id    BIGINT NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE,
    user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_name           VARCHAR(140) NOT NULL,
    category            VARCHAR(60) NOT NULL DEFAULT 'Other',
    quantity            NUMERIC(10, 2) NOT NULL DEFAULT 1.00 CHECK (quantity > 0),
    unit                VARCHAR(30) NOT NULL DEFAULT 'packets',
    estimated_price_inr NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (estimated_price_inr >= 0),
    is_purchased        BOOLEAN NOT NULL DEFAULT FALSE,
    already_in_pantry   BOOLEAN NOT NULL DEFAULT FALSE,
    source              VARCHAR(30) NOT NULL DEFAULT 'manual',
    reason              VARCHAR(220),
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shopping_list_items_list ON shopping_list_items(shopping_list_id);

CREATE TABLE notifications (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pantry_item_id  BIGINT REFERENCES pantry_items(id) ON DELETE CASCADE,
    event_key       VARCHAR(200) NOT NULL,
    title           VARCHAR(180) NOT NULL,
    message         TEXT NOT NULL,
    severity        VARCHAR(20) NOT NULL CHECK (severity IN ('INFO', 'WARNING', 'URGENT', 'EXPIRED')),
    is_read         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_notifications_user_event UNIQUE (user_id, event_key)
);

CREATE INDEX idx_notifications_user_read ON notifications(user_id, is_read);

CREATE TABLE achievements (
    id          BIGSERIAL PRIMARY KEY,
    code        VARCHAR(60) NOT NULL UNIQUE,
    title       VARCHAR(100) NOT NULL,
    description VARCHAR(260) NOT NULL,
    icon_key    VARCHAR(40) NOT NULL,
    category    VARCHAR(60) NOT NULL,
    threshold   NUMERIC(10, 2) NOT NULL,
    unit        VARCHAR(40) NOT NULL,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE user_achievements (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_id  BIGINT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
    unlocked_at     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_achievement UNIQUE (user_id, achievement_id)
);
