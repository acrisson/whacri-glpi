package com.acrisson.miniglpi.saas;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

class AccountMailTest {
  JavaMailSender sender; MockEnvironment env; AccountMail mail;
  @BeforeEach void setup() {
    sender=mock(JavaMailSender.class);env=new MockEnvironment().withProperty("spring.mail.host","smtp.example.com")
        .withProperty("spring.mail.username","sender@example.com").withProperty("spring.mail.password","test-only");
    mail=new AccountMail(sender,env);ReflectionTestUtils.setField(mail,"mode","smtp");
    ReflectionTestUtils.setField(mail,"from","sender@example.com");ReflectionTestUtils.setField(mail,"publicUrl","https://app.example.com");
  }
  @Test void configuredSenderBuildsRecoveryAndVerificationLinks() {
    mail.send("person@example.com","RESET","test-secret");mail.send("person@example.com","VERIFY","test-verification");
    var messages=org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);verify(sender,times(2)).send(messages.capture());
    assertTrue(messages.getAllValues().get(0).getText().contains("https://app.example.com/redefinir-senha#token=test-secret"));
    assertTrue(messages.getAllValues().get(1).getText().contains("/verificar-email#token=test-verification"));
  }
  @Test void missingCredentialFailsBeforeSending() {
    env.setProperty("spring.mail.password","");
    var error=assertThrows(AccountMailException.class,mail::requireConfigured);
    assertEquals("ACCOUNT_EMAIL_NOT_CONFIGURED",error.code());verifyNoInteractions(sender);
  }
  @Test void providerFailureNeverExposesCredentialOrInternalError() {
    doThrow(new MailSendException("private-server-secret")).when(sender).send(any(SimpleMailMessage.class));
    var error=assertThrows(AccountMailException.class,()->mail.send("person@example.com","RESET","secret"));
    assertEquals("ACCOUNT_EMAIL_DELIVERY_FAILED",error.code());
    assertEquals(503,error.getStatusCode().value());assertFalse(error.getReason().contains("private-server-secret"));
  }
  @Test void insecurePublicAddressIsRejectedOutsideDevelopment() {
    ReflectionTestUtils.setField(mail,"publicUrl","http://app.example.com");assertThrows(ResponseStatusException.class,mail::requireConfigured);
  }
}
