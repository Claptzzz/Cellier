package com.cellier.identity;

import com.cellier.identity.domain.RefreshToken;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    /**
     * Como {@link #findByTokenHash}, pero bloquea la fila hasta el final de la transacción.
     *
     * <p>Es lo que serializa dos presentaciones simultáneas del mismo token: la segunda espera
     * y ve la rotación de la primera. Sin el bloqueo las dos lo leen vivo y emiten un par cada
     * una.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from RefreshToken t where t.tokenHash = :tokenHash")
    Optional<RefreshToken> findByTokenHashForUpdate(@Param("tokenHash") String tokenHash);

    /** Revoca un token si seguía vivo, sin pisar una rotación simultánea. */
    @Modifying
    @Query("""
            update RefreshToken t
               set t.revokedAt = :at
             where t.id = :id
               and t.revokedAt is null
            """)
    int revokeIfAlive(@Param("id") UUID id, @Param("at") Instant at);

    /** Revoca de golpe todas las sesiones vivas de un usuario. */
    @Modifying
    @Query("""
            update RefreshToken t
               set t.revokedAt = :at
             where t.user.id = :userId
               and t.revokedAt is null
            """)
    int revokeAllForUser(@Param("userId") UUID userId, @Param("at") Instant at);
}
