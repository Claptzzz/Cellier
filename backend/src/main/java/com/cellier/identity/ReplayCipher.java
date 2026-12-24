package com.cellier.identity;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;

/**
 * Cifra el par emitido en una rotación para poder volver a entregarlo dentro de la ventana de
 * gracia.
 *
 * <p>De un refresh token solo se guarda el hash, así que para devolver «el mismo par» hay que
 * conservarlo de alguna forma, y en claro la tabla pasaría a contener credenciales utilizables.
 * La clave se deriva del refresh token viejo, que solo conoce el cliente: quien presenta ese
 * token trae consigo la clave, y quien se lleva una copia de la tabla no tiene con qué abrirla.
 *
 * <p>La derivación es un HMAC con el token como clave, y no un SHA-256 a secas, porque ese
 * SHA-256 es justamente lo que está guardado en {@code token_hash}.
 */
final class ReplayCipher {

    private static final byte[] KEY_LABEL =
            "cellier/refresh-replay/v1".getBytes(StandardCharsets.UTF_8);
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    /** Ni un JWT ni un base64url contienen saltos de línea. */
    private static final String SEPARATOR = "\n";

    private final SecureRandom secureRandom = new SecureRandom();

    record Pair(String accessToken, String refreshToken) {
    }

    /** Devuelve el IV seguido del texto cifrado. */
    byte[] seal(String presentedToken, Pair pair) {
        byte[] iv = new byte[IV_BYTES];
        secureRandom.nextBytes(iv);
        byte[] plain = (pair.accessToken() + SEPARATOR + pair.refreshToken())
                .getBytes(StandardCharsets.UTF_8);
        try {
            byte[] sealed = cipher(Cipher.ENCRYPT_MODE, presentedToken, iv).doFinal(plain);
            return ByteBuffer.allocate(iv.length + sealed.length).put(iv).put(sealed).array();
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("No se pudo cifrar el par emitido", ex);
        }
    }

    Pair open(String presentedToken, byte[] sealed) {
        ByteBuffer buffer = ByteBuffer.wrap(sealed);
        byte[] iv = new byte[IV_BYTES];
        buffer.get(iv);
        byte[] body = new byte[buffer.remaining()];
        buffer.get(body);
        try {
            byte[] plain = cipher(Cipher.DECRYPT_MODE, presentedToken, iv).doFinal(body);
            String[] parts = new String(plain, StandardCharsets.UTF_8).split(SEPARATOR, 2);
            return new Pair(parts[0], parts[1]);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("No se pudo descifrar el par emitido", ex);
        }
    }

    private static Cipher cipher(int mode, String presentedToken, byte[] iv)
            throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(presentedToken.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        SecretKeySpec key = new SecretKeySpec(mac.doFinal(KEY_LABEL), "AES");

        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(mode, key, new GCMParameterSpec(TAG_BITS, iv));
        return cipher;
    }
}
