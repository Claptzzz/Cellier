package com.cellier.identity;

import com.cellier.identity.domain.User;
import com.cellier.identity.dto.AuthResponse;
import com.cellier.identity.dto.UpdateProfileRequest;
import com.cellier.identity.dto.UserProfileResponse;
import com.cellier.shared.error.UnauthorizedException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/** Casos de uso de autenticación y de perfil propio. */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final GoogleTokenVerifier googleTokenVerifier;
    private final TokenService tokenService;
    private final CurrentUserService currentUserService;
    private final UserRepository users;
    private final UserMapper userMapper;
    private final UserHouseholdsView userHouseholds;
    private final UserHouseholdOffboarding userHouseholdOffboarding;
    private final RefreshTokenRepository refreshTokens;

    public AuthService(GoogleTokenVerifier googleTokenVerifier,
                       TokenService tokenService,
                       CurrentUserService currentUserService,
                       UserRepository users,
                       UserMapper userMapper,
                       UserHouseholdsView userHouseholds,
                       UserHouseholdOffboarding userHouseholdOffboarding,
                       RefreshTokenRepository refreshTokens) {
        this.googleTokenVerifier = googleTokenVerifier;
        this.tokenService = tokenService;
        this.currentUserService = currentUserService;
        this.users = users;
        this.userMapper = userMapper;
        this.userHouseholds = userHouseholds;
        this.userHouseholdOffboarding = userHouseholdOffboarding;
        this.refreshTokens = refreshTokens;
    }

    /**
     * Verifica el ID token de Google y devuelve credenciales de Cellier.
     *
     * <p>El usuario se resuelve por `google_sub`: si ya existe se le refrescan nombre, avatar
     * y correo; si no, se da de alta.
     */
    @Transactional
    public AuthResponse loginWithGoogle(String idToken) {
        GoogleIdentity identity = googleTokenVerifier.verify(idToken);
        User user = upsert(identity);
        IssuedTokens tokens = tokenService.issueFor(user);
        return toResponse(tokens);
    }

    /**
     * {@code noRollbackFor}: cuando se detecta reuso, {@link TokenService#rotate} revoca todas
     * las sesiones y además lanza el 401. Con la regla por defecto la excepción desharía esa
     * revocación, y el token robado seguiría sirviendo.
     */
    @Transactional(noRollbackFor = UnauthorizedException.class)
    public AuthResponse refresh(String refreshToken) {
        return toResponse(tokenService.rotate(refreshToken));
    }

    @Transactional
    public void logout(String refreshToken) {
        tokenService.revoke(refreshToken);
    }

    @Transactional(readOnly = true)
    public UserProfileResponse currentProfile() {
        return profileOf(currentUserService.requireCurrentUser());
    }

    @Transactional
    public UserProfileResponse updateCurrentProfile(UpdateProfileRequest request) {
        User user = currentUserService.requireCurrentUser();
        user.updateProfile(request.displayName(), request.themePreference(), request.locale());
        return profileOf(user);
    }

    /**
     * Baja de cuenta. El orden importa: primero sale de los hogares —ahí puede rechazarse
     * por R4, y en ese caso no debe quedar nada a medio deshacer—, y solo si eso tuvo éxito
     * se revocan las sesiones y se anonimiza el usuario.
     */
    @Transactional
    public void deleteCurrentAccount() {
        User user = currentUserService.requireCurrentUser();
        userHouseholdOffboarding.leaveAllHouseholds(user.getId());
        refreshTokens.revokeAllForUser(user.getId(), Instant.now());
        user.anonymize(Instant.now());
    }

    private User upsert(GoogleIdentity identity) {
        return users.findByGoogleSubAndDeletedAtIsNull(identity.subject())
                .map(existing -> {
                    existing.syncFromGoogle(identity.email(), identity.displayName(), identity.pictureUrl());
                    return existing;
                })
                .orElseGet(() -> create(identity));
    }

    private User create(GoogleIdentity identity) {
        try {
            return users.saveAndFlush(User.fromGoogle(
                    identity.subject(), identity.email(), identity.displayName(), identity.pictureUrl()));
        } catch (DataIntegrityViolationException ex) {
            // El correo ya pertenece a otra cuenta de Google, o dos inicios de sesión
            // simultáneos crearon el mismo usuario. Reintentar la lectura resuelve el
            // segundo caso; el primero es un conflicto real de identidad.
            log.debug("Colisión al crear el usuario para google_sub {}", identity.subject(), ex);
            return users.findByGoogleSubAndDeletedAtIsNull(identity.subject())
                    .orElseThrow(() -> new UnauthorizedException(
                            "Ese correo ya está asociado a otra cuenta de Cellier."));
        }
    }

    private AuthResponse toResponse(IssuedTokens tokens) {
        return new AuthResponse(
                tokens.accessToken(),
                tokens.refreshToken(),
                tokens.expiresIn(),
                profileOf(tokens.user()));
    }

    /**
     * Compone el perfil leyendo los hogares de la base <strong>en cada respuesta</strong>,
     * también al renovar tokens.
     *
     * <p>No es una copia de lo que se emitió al iniciar sesión, y no debe llegar a serlo: es el
     * mecanismo por el que un cliente con la sesión abierta descubre que lo expulsaron de un
     * hogar o que lo ascendieron a administrador. El rol no viaja dentro del access token
     * justamente para que no pueda quedarse obsoleto; cachearlo aquí reintroduciría el mismo
     * problema por la puerta de atrás.
     */
    private UserProfileResponse profileOf(User user) {
        return userMapper.toProfile(user, userHouseholds.householdsOf(user.getId()));
    }
}
