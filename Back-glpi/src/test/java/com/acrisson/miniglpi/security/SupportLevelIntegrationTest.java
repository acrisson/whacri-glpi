package com.acrisson.miniglpi.security;

import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import java.util.*;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
  "spring.config.import=", "spring.datasource.url=jdbc:h2:mem:levels;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
  "spring.datasource.driver-class-name=org.h2.Driver","spring.datasource.username=sa","spring.datasource.password=",
  "spring.jpa.hibernate.ddl-auto=create-drop","app.bootstrap-admin.enabled=false",
  "app.workflow.internal-key=level-test-key-at-least-32-characters"})
class SupportLevelIntegrationTest {
  @Autowired TestRestTemplate http;
  @Autowired EmpresaOmnichannelRepository companies;
  @Autowired UsuarioRepository users;
  @Autowired ChamadoRepository tickets;
  @Autowired AtendimentoHistoricoRepository history;
  @Autowired PasswordEncoder encoder;
  EmpresaOmnichannel company; Usuario tech,client; Chamado ticket;
  static final String PASSWORD="Support-level-test-123";

  @BeforeEach void setup() {
    http.getRestTemplate().setRequestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory());
    company=companies.save(EmpresaOmnichannel.builder().nome("Levels").slug("levels-"+UUID.randomUUID()).ativa(true).build());
    String hash=encoder.encode(PASSWORD);
    tech=user("tech",Role.TECNICO,hash); client=user("client",Role.USUARIO,hash);
    ticket=tickets.save(Chamado.builder().empresa(company).titulo("Falha").status(StatusChamado.ABERTO).nivelSuporte(NivelSuporte.N1).usuarioSolicitante(client).build());
  }
  Usuario user(String name,Role role,String hash){return users.save(Usuario.builder().empresa(company).nome(name).email(name+UUID.randomUUID()+"@example.com").senha(hash).role(role).ativo(true).build());}
  ResponseEntity<Map> call(Usuario actor,Long id,String operation,Object body){
    HttpHeaders h=new HttpHeaders();h.setBasicAuth(company.getSlug()+"|"+actor.getEmail(),PASSWORD);h.set("X-WHACRI-Tenant",company.getSlug());h.setContentType(MediaType.APPLICATION_JSON);
    return http.exchange("/chamados/"+id+"/"+operation,HttpMethod.POST,new HttpEntity<>(body,h),Map.class);
  }
  Map<String,Object> reason(){return Map.of("motivo","Necessidade de conhecimento especializado","observacao","Diagnóstico registrado");}

  @Test void escalatesN1ToN2AndN2ToN3WithHistory() {
    assertEquals("N2",call(tech,ticket.getId(),"escalate",reason()).getBody().get("nivelSuporte"));
    assertEquals("N3",call(tech,ticket.getId(),"escalate",reason()).getBody().get("nivelSuporte"));
    var events=history.findByEmpresaIdAndChamadoIdOrderByOcorridoEmDescIdDesc(company.getId(),ticket.getId(),org.springframework.data.domain.PageRequest.of(0,10));
    assertEquals(List.of(NivelSuporte.N3,NivelSuporte.N2),events.stream().map(AtendimentoHistorico::getNivelNovo).toList());
  }
  @Test void rejectsEscalationAboveN3() {
    call(tech,ticket.getId(),"escalate",reason());call(tech,ticket.getId(),"escalate",reason());
    assertEquals(400,call(tech,ticket.getId(),"escalate",reason()).getStatusCode().value());
  }
  @Test void returnsN3ToN2AndN2ToN1() {
    call(tech,ticket.getId(),"escalate",reason());call(tech,ticket.getId(),"escalate",reason());
    assertEquals("N2",call(tech,ticket.getId(),"return-level",reason()).getBody().get("nivelSuporte"));
    assertEquals("N1",call(tech,ticket.getId(),"return-level",reason()).getBody().get("nivelSuporte"));
  }
  @Test void rejectsEmptyReasonUnauthorizedUserAndMissingTicket() {
    assertEquals(400,call(tech,ticket.getId(),"escalate",Map.of("motivo"," ")).getStatusCode().value());
    assertEquals(403,call(client,ticket.getId(),"escalate",reason()).getStatusCode().value());
    assertEquals(404,call(tech,Long.MAX_VALUE,"escalate",reason()).getStatusCode().value());
  }
}
