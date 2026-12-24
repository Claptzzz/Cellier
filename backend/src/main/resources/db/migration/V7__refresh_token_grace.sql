-- V7__refresh_token_grace.sql
-- Ventana de gracia del refresh token: qué token reemplazó a cuál, cuándo, y el par que se
-- entregó en esa rotación. El escenario que lo motiva está en docs/reglas-sesion.md.

-- Destino de la clave foránea compuesta de abajo.
ALTER TABLE refresh_tokens
    ADD CONSTRAINT uq_refresh_tokens_id_user UNIQUE (id, user_id);

ALTER TABLE refresh_tokens
    ADD COLUMN rotated_at     timestamptz,
    ADD COLUMN replaced_by_id uuid,
    ADD COLUMN replay_pair    bytea;

ALTER TABLE refresh_tokens
    -- Al PAR (id, user_id) y no solo al id: así un token no puede quedar reemplazado por el de
    -- otro usuario ni con SQL directo. Es la misma regla que protege a los hogares.
    ADD CONSTRAINT fk_refresh_tokens_replaced_by
        FOREIGN KEY (replaced_by_id, user_id) REFERENCES refresh_tokens (id, user_id),
    -- Un token reemplaza como mucho a uno: la cadena de rotaciones no se bifurca. Además es el
    -- índice que necesita la clave foránea.
    ADD CONSTRAINT uq_refresh_tokens_replaced_by UNIQUE (replaced_by_id),
    -- O hay rotación completa o no la hay. Un token revocado sin rotar (logout, reuso, baja de
    -- cuenta) tiene las tres columnas nulas, y por eso nunca entra en la ventana.
    ADD CONSTRAINT ck_refresh_tokens_rotation CHECK (
        (rotated_at IS NULL AND replaced_by_id IS NULL AND replay_pair IS NULL)
        OR (rotated_at IS NOT NULL AND replaced_by_id IS NOT NULL AND replay_pair IS NOT NULL
            AND revoked_at IS NOT NULL));

COMMENT ON COLUMN refresh_tokens.rotated_at IS 'Momento en que se canjeó por otro. Desde aquí cuenta la ventana de gracia.';
COMMENT ON COLUMN refresh_tokens.replaced_by_id IS 'Token que lo reemplazó al canjearlo.';
COMMENT ON COLUMN refresh_tokens.replay_pair IS 'Par emitido en la rotación, cifrado con AES-GCM. La clave se deriva del refresh token viejo EN CLARO, que no está en la base: con la tabla sola no se puede descifrar.';
