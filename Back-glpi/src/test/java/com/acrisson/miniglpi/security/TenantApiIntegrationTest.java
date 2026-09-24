package com.acrisson.miniglpi.security;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.config.import=", "spring.datasource.url=jdbc:h2:mem:security;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.driver-class-name=org.h2.Driver", "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.jpa.hibernate.ddl-auto=create-drop", "app.bootstrap-admin.enabled=false",
    "app.workflow.internal-key=test-internal-key-32-characters-long",
    "app.saas.provisioning-key=test-provision-key-32-characters-long"
})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TenantApiIntegrationTest {
    @Autowired TestRestTemplate http;
    @Autowired com.acrisson.miniglpi.repository.EmpresaOmnichannelRepository empresas;
    @Autowired com.acrisson.miniglpi.repository.CanalIntegracaoRepository integracoes;
    @Autowired com.acrisson.miniglpi.repository.ContatoExternoRepository contatos;
    @Autowired com.acrisson.miniglpi.repository.ConversaOmnichannelRepository conversas;
    private long conversationB;
    private long ticketB, userB, centerB;
    private static final String PASSWORD = "Security-test-123";
    @BeforeAll void seed() {
        http.getRestTemplate().setRequestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory());
        for (String tenant : List.of("empresa-a", "empresa-b")) {
            HttpHeaders headers = new HttpHeaders(); headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-WHACRI-Provisioning-Key", "test-provision-key-32-characters-long");
            var body = Map.of("empresaNome",tenant,"slug",tenant,"administradorNome","Admin","administradorEmail","admin@example.com","senha",PASSWORD);
            assertEquals(201, http.exchange("/public/saas/empresas",HttpMethod.POST,new HttpEntity<>(body,headers),Map.class).getStatusCode().value());
        }
        var userResponse = request("empresa-b", "/auth/me", HttpMethod.GET, null, Map.class);
        assertEquals(200, userResponse.getStatusCode().value(), String.valueOf(userResponse.getBody()));
        var user = userResponse.getBody();
        userB = ((Number)user.get("id")).longValue();
        var ticket = request("empresa-b", "/chamados", HttpMethod.POST, Map.of("titulo","SEGREDO EMPRESA B","descricao","Privado"), Map.class);
        assertEquals(200,ticket.getStatusCode().value()); ticketB=((Number)ticket.getBody().get("id")).longValue();
        var center = request("empresa-b", "/centros-custo", HttpMethod.POST, Map.of("nome","Centro B","codigo","B"), Map.class);
        assertEquals(200,center.getStatusCode().value()); centerB=((Number)center.getBody().get("id")).longValue();
        var empresaB=empresas.findBySlugIgnoreCase("empresa-b").orElseThrow();
        var integration=integracoes.save(com.acrisson.miniglpi.model.CanalIntegracao.builder().empresa(empresaB).tipo(com.acrisson.miniglpi.model.CanalTipo.WHATSAPP).nome("Canal B").webhookToken("test-only-webhook-token").build());
        var contact=contatos.save(com.acrisson.miniglpi.model.ContatoExterno.builder().empresa(empresaB).tipo(com.acrisson.miniglpi.model.CanalTipo.WHATSAPP).externalId("test-contact").nome("Contato privado B").build());
        conversationB=conversas.save(com.acrisson.miniglpi.model.ConversaOmnichannel.builder().empresa(empresaB).integracao(integration).contato(contact).lastMessageAt(java.time.LocalDateTime.now()).build()).getId();
    }
    private <T> ResponseEntity<T> request(String tenant,String url,HttpMethod method,Object body,Class<T> type) {
        HttpHeaders headers = new HttpHeaders(); headers.setBasicAuth(tenant+"|admin@example.com",PASSWORD);
        headers.set("X-WHACRI-Tenant",tenant); headers.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(url,method,new HttpEntity<>(body,headers),type);
    }
    @Test void tenantCannotReadAnotherTicketOrItsAttachments() { assertEquals(404,request("empresa-a","/chamados/"+ticketB,HttpMethod.GET,null,Map.class).getStatusCode().value()); }
    @Test void tenantCannotChangeAnotherTicket() { assertEquals(404,request("empresa-a","/chamados/"+ticketB+"/status?status=FECHADO",HttpMethod.PATCH,null,Map.class).getStatusCode().value()); }
    @Test void tenantCannotCommentOnAnotherTicket() { assertEquals(404,request("empresa-a","/chamados/"+ticketB+"/comentarios",HttpMethod.POST,Map.of("mensagem","Ataque"),Map.class).getStatusCode().value()); }
    @Test void tenantCannotReadAnotherUser() { assertEquals(404,request("empresa-a","/usuarios/"+userB,HttpMethod.GET,null,Map.class).getStatusCode().value()); }
    @Test void tenantCannotReadAnotherConversationOrMessages() { assertEquals(404,request("empresa-a","/api/omnichannel/conversas/"+conversationB,HttpMethod.GET,null,Map.class).getStatusCode().value()); }
    @Test void tenantCannotSendMessageToAnotherConversation() { assertEquals(404,request("empresa-a","/api/omnichannel/conversas/"+conversationB+"/respostas",HttpMethod.POST,Map.of("texto","Ataque"),Map.class).getStatusCode().value()); }
    @Test void removedOcsInventoryIsUnavailable() { assertEquals(404,request("empresa-a","/api/ocs/computadores",HttpMethod.GET,null,Map.class).getStatusCode().value()); }
    @Test void spoofedTenantHeaderDenied() {
        HttpHeaders headers = new HttpHeaders(); headers.setBasicAuth("empresa-a|admin@example.com",PASSWORD); headers.set("X-WHACRI-Tenant","empresa-b");
        assertEquals(403,http.exchange("/chamados/"+ticketB,HttpMethod.GET,new HttpEntity<>(headers),Map.class).getStatusCode().value());
    }
    @Test void forgedRelatedUserDenied() { assertEquals(404,request("empresa-a","/chamados",HttpMethod.POST,Map.of("titulo","Ataque","usuarioSolicitante",Map.of("id",userB)),Map.class).getStatusCode().value()); }
    @Test void forgedRelatedCenterDenied() { assertEquals(404,request("empresa-a","/equipamentos",HttpMethod.POST,Map.of("nome","Ataque","centroCusto",Map.of("id",centerB)),Map.class).getStatusCode().value()); }
    @Test void forgedCreateIdDenied() { assertEquals(400,request("empresa-a","/chamados",HttpMethod.POST,Map.of("id",ticketB,"titulo","Ataque"),Map.class).getStatusCode().value()); }
    @Test void queryDoesNotOverrideTenant() {
        var result = request("empresa-a","/chamados?empresaId=2",HttpMethod.GET,null,String.class);
        assertEquals(200,result.getStatusCode().value()); assertFalse(result.getBody().contains("SEGREDO EMPRESA B"));
    }
    @Test void reportCountsOnlyCurrentTenant() {
        var result=request("empresa-a","/relatorios/dashboard",HttpMethod.GET,null,Map.class);
        assertEquals(200,result.getStatusCode().value()); assertEquals(0,((Number)result.getBody().get("totalChamados")).intValue());
    }
    @Test void workflowCannotAdoptAnotherTenantsStep() {
        var own = request("empresa-a", "/workflows/definitions", HttpMethod.POST, Map.of("nome", "Fluxo A"), Map.class);
        var other = request("empresa-b", "/workflows/definitions", HttpMethod.POST, Map.of("nome", "Fluxo B"), Map.class);
        assertEquals(200, own.getStatusCode().value());
        assertEquals(200, other.getStatusCode().value());
        var payload = new HashMap<>(own.getBody());
        payload.put("steps", other.getBody().get("steps"));
        assertEquals(403, request("empresa-a", "/workflows/definitions/" + own.getBody().get("id"), HttpMethod.PUT, payload, Map.class).getStatusCode().value());
        assertEquals(200, request("empresa-a", "/workflows/definitions/" + own.getBody().get("id"), HttpMethod.PUT, own.getBody(), Map.class).getStatusCode().value());
    }
    @Test void anonymousCannotReadData() { assertEquals(401,http.getForEntity("/chamados",String.class).getStatusCode().value()); }
    @Test void workflowUsersDirectoryExistsAndIsTenantScoped() {
        for (String endpoint : List.of("/workflows/users", "/usuarios/workflow-directory")) {
            var result = request("empresa-a", endpoint, HttpMethod.GET, null, List.class);
            assertEquals(200, result.getStatusCode().value());
            assertFalse(result.getBody().isEmpty());
            for (Object item : result.getBody()) {
                var user = (Map<?, ?>) item;
                assertNotEquals(userB, ((Number) user.get("id")).longValue());
                assertFalse(user.containsKey("senha"));
                assertFalse(user.containsKey("empresa"));
            }
            assertEquals(401, http.getForEntity(endpoint, String.class).getStatusCode().value());
        }
    }
    @Test void malformedJsonIsBadRequest() {
        assertEquals(400, request("empresa-a", "/chamados", HttpMethod.POST, "{", Map.class).getStatusCode().value());
    }
    @Test void invalidIdentifierIsBadRequest() {
        assertEquals(400, request("empresa-a", "/chamados/not-a-number", HttpMethod.GET, null, Map.class).getStatusCode().value());
    }
    @Test void unsupportedMethodPreservesAllowHeader() {
        var result = request("empresa-a", "/auth/me", HttpMethod.DELETE, null, Map.class);
        assertEquals(405, result.getStatusCode().value());
        assertTrue(result.getHeaders().getAllow().contains(HttpMethod.GET));
    }
    @Test void loginNeverReturnsPassword() {
        var response=request("empresa-a","/auth/login",HttpMethod.POST,Map.of("email","admin@example.com","senha",PASSWORD),String.class);
        assertEquals(200,response.getStatusCode().value()); assertFalse(response.getBody().contains(PASSWORD)); assertFalse(response.getBody().contains("$2a$"));
    }
}
