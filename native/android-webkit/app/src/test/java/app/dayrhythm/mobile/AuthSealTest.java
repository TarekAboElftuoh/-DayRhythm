package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertThrows;

import org.junit.Before;
import org.junit.Test;

import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;

/** Token sealing with a software AES key (the JVM has no AndroidKeyStore). */
public class AuthSealTest {
    private static SecretKey newKey() throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        return generator.generateKey();
    }

    @Before
    public void useSoftwareKey() throws Exception {
        SecretKey key = newKey();
        AuthSeal.keys = () -> key;
    }

    @Test
    public void sealedTextHidesTheTokenAndOpensAgain() throws Exception {
        String sealed = AuthSeal.seal("refresh-token-value");
        assertFalse(sealed.contains("refresh-token-value"));
        assertEquals("refresh-token-value", AuthSeal.open(sealed));
        assertNotEquals("each seal needs its own IV", sealed, AuthSeal.seal("refresh-token-value"));
    }

    @Test
    public void anotherKeyCannotOpenIt() throws Exception {
        String sealed = AuthSeal.seal("refresh-token-value");
        SecretKey other = newKey();
        AuthSeal.keys = () -> other;
        assertThrows(Exception.class, () -> AuthSeal.open(sealed));
    }
}
