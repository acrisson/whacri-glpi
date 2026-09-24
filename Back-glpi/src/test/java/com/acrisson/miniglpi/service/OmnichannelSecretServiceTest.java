package com.acrisson.miniglpi.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class OmnichannelSecretServiceTest {
    @Test
    void criptografaSemExporOValorOriginal() {
        OmnichannelSecretService service = new OmnichannelSecretService("chave-de-teste-com-mais-de-24-caracteres");

        String encrypted = service.encrypt("token-secreto");

        assertNotNull(encrypted);
        assertTrue(encrypted.startsWith("v1:"));
        assertFalse(encrypted.contains("token-secreto"));
        assertEquals("token-secreto", service.decrypt(encrypted));
    }

    @Test
    void exigeUmaChaveMestraForte() {
        OmnichannelSecretService service = new OmnichannelSecretService("curta");

        IllegalStateException exception = assertThrows(IllegalStateException.class, () -> service.encrypt("token"));

        assertTrue(exception.getMessage().contains("OMNICHANNEL_MASTER_KEY"));
    }
}
