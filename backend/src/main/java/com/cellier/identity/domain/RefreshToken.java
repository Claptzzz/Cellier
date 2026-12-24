package com.cellier.identity.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Refresh token opaco. En la base solo vive su hash SHA-256: si alguien se lleva una copia
 * de la tabla, no obtiene credenciales utilizables.
 */
@Entity
@Table(name = "refresh_tokens")
public class RefreshToken {

    @Id
    @GeneratedValue
    @Column(name = "id", nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false)
    private User user;

    @Column(name = "token_hash", nullable = false, updatable = false)
    private String tokenHash;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    /** Cuándo se canjeó por otro. Nulo si sigue vivo o si se revocó sin canjearlo. */
    @Column(name = "rotated_at")
    private Instant rotatedAt;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "replaced_by_id")
    private RefreshToken replacedBy;

    /** El par que se emitió al canjearlo, cifrado con una clave que no está en la base. */
    @Column(name = "replay_pair")
    private byte[] replayPair;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected RefreshToken() {
        // Requerido por JPA.
    }

    private RefreshToken(User user, String tokenHash, Instant expiresAt) {
        this.user = user;
        this.tokenHash = tokenHash;
        this.expiresAt = expiresAt;
    }

    public static RefreshToken issue(User user, String tokenHash, Instant expiresAt) {
        return new RefreshToken(user, tokenHash, expiresAt);
    }

    public void revoke(Instant at) {
        if (revokedAt == null) {
            this.revokedAt = at;
        }
    }

    /** Lo canjea por {@code successor}: queda revocado y recuerda qué se emitió a cambio. */
    public void rotateTo(RefreshToken successor, byte[] sealedPair, Instant at) {
        revoke(at);
        this.rotatedAt = at;
        this.replacedBy = successor;
        this.replayPair = sealedPair;
    }

    /** Si se canjeó hace menos de {@code grace}. Con una ventana de cero nunca es cierto. */
    public boolean rotatedWithin(Duration grace, Instant now) {
        return rotatedAt != null && now.isBefore(rotatedAt.plus(grace));
    }

    public boolean isUsable(Instant now) {
        return revokedAt == null && expiresAt.isAfter(now);
    }

    public UUID getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public String getTokenHash() {
        return tokenHash;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public Instant getRevokedAt() {
        return revokedAt;
    }

    public Instant getRotatedAt() {
        return rotatedAt;
    }

    public RefreshToken getReplacedBy() {
        return replacedBy;
    }

    public byte[] getReplayPair() {
        return replayPair;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
