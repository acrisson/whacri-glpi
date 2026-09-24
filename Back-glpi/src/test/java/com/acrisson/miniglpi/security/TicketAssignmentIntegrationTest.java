package com.acrisson.miniglpi.security;

import com.acrisson.miniglpi.model.*;
import com.acrisson.miniglpi.repository.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={
  "spring.config.import=", "spring.datasource.url=jdbc:h2:mem:assignment;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
  "spring.datasource.driver-class-name=org.h2.Driver","spring.datasource.username=sa","spring.datasource.password=",
  "spring.jpa.hibernate.ddl-auto=create-drop","app.bootstrap-admin.enabled=false",
  "app.workflow.internal-key=assignment-test-key-at-least-32-characters"})
class TicketAssignmentIntegrationTest {
  @Autowired TestRestTemplate http;
  @Autowired EmpresaOmnichannelRepository companies;
  @Autowired UsuarioRepository users;
  @Autowired ChamadoRepository tickets;
  @Autowired ChamadoAtribuicaoRepository history;
  @Autowired PasswordEncoder encoder;
  EmpresaOmnichannel company, other;
  Usuario admin, tech, second, client, outsider, inactive;
  Chamado ticket;
  static final String PASSWORD="Assignment-test-123";
  @BeforeEach void setup() {
    http.getRestTemplate().setRequestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory());
    company=companies.save(EmpresaOmnichannel.builder().nome("Assignment").slug("a-"+UUID.randomUUID()).ativa(true).build());
    other=companies.save(EmpresaOmnichannel.builder().nome("Other").slug("b-"+UUID.randomUUID()).ativa(true).build());
    String hash=encoder.encode(PASSWORD);
    admin=user(company,"admin",Role.ADMIN,true,hash); tech=user(company,"tech",Role.TECNICO,true,hash);
    second=user(company,"second",Role.TECNICO,true,hash); client=user(company,"client",Role.USUARIO,true,hash);
    outsider=user(other,"outside",Role.TECNICO,true,hash); inactive=user(company,"inactive",Role.TECNICO,false,hash);
    ticket=tickets.save(Chamado.builder().empresa(company).titulo("Computador não liga").status(StatusChamado.ABERTO).usuarioSolicitante(client).build());
  }
  Usuario user(EmpresaOmnichannel c,String name,Role role,boolean active,String hash) {
    return users.save(Usuario.builder().empresa(c).nome(name).email(name+"@example.com").senha(hash).role(role).ativo(active).build());
  }
  ResponseEntity<Map> req(Usuario actor, String path, HttpMethod method, Object body) {
    HttpHeaders headers=new HttpHeaders(); headers.setBasicAuth(actor.getEmpresa().getSlug()+"|"+actor.getEmail(),PASSWORD);
    headers.set("X-WHACRI-Tenant",actor.getEmpresa().getSlug()); headers.setContentType(MediaType.APPLICATION_JSON);
    return http.exchange(path,method,new HttpEntity<>(body,headers),Map.class);
  }
  ResponseEntity<Map> assign(Usuario actor,Long id) {
    var body=new HashMap<String,Object>();body.put("technicianId",id);
    return req(actor,"/chamados/"+ticket.getId()+"/assignment",HttpMethod.PATCH,body);
  }
  ResponseEntity<Map> claim(Usuario actor) { return req(actor,"/chamados/"+ticket.getId()+"/claim",HttpMethod.POST,Map.of("technicianId",outsider.getId())); }
  @Test void adminAssignsOwnActiveTechnicianAndReturnsOnlySummary() {
    var result=assign(admin,tech.getId()); assertEquals(200,result.getStatusCode().value(),String.valueOf(result.getBody()));
    var responsible=(Map)result.getBody().get("tecnicoResponsavel"); assertEquals(Set.of("id","nome"),responsible.keySet());
    assertEquals(tech.getId().longValue(),((Number)responsible.get("id")).longValue());
  }
  @Test void rejectsCrossTenantTechnician() { assertEquals(404,assign(admin,outsider.getId()).getStatusCode().value()); }
  @Test void technicianClaimsSelfIgnoringSuppliedIdentity() {
    var result=claim(tech);assertEquals(200,result.getStatusCode().value());
    assertEquals(tech.getId().longValue(),((Number)((Map)result.getBody().get("tecnicoResponsavel")).get("id")).longValue());
    assertEquals("ABERTO",result.getBody().get("status"));
  }
  @Test void technicianCannotAssignOrUnassign() {
    assertEquals(403,assign(tech,second.getId()).getStatusCode().value());assertEquals(403,assign(tech,null).getStatusCode().value());
  }
  @Test void clientCannotClaimOrAssign() { assertEquals(403,claim(client).getStatusCode().value());assertEquals(403,assign(client,tech.getId()).getStatusCode().value()); }
  @Test void onlyOneConcurrentClaimWins() throws Exception {
    try(var executor=Executors.newFixedThreadPool(2)) {
      var start=new CountDownLatch(1);
      var a=executor.submit(()->{start.await();return claim(tech).getStatusCode().value();});
      var b=executor.submit(()->{start.await();return claim(second).getStatusCode().value();});start.countDown();
      assertEquals(Set.of(200,409),Set.of(a.get(15,TimeUnit.SECONDS),b.get(15,TimeUnit.SECONDS)));
      assertEquals(1,history.findByEmpresaIdAndChamadoIdOrderByOccurredAtDescIdDesc(company.getId(),ticket.getId(),org.springframework.data.domain.PageRequest.of(0,20)).size());
    }
  }
  @Test void reassignmentAndRemovalKeepHistoryAndNoopDoesNotDuplicate() {
    assertEquals(200,assign(admin,tech.getId()).getStatusCode().value());assign(admin,tech.getId());
    assertEquals(200,assign(admin,second.getId()).getStatusCode().value());
    var removed=assign(admin,null);assertEquals(200,removed.getStatusCode().value());assertNull(removed.getBody().get("tecnicoResponsavel"));
    var entries=history.findByEmpresaIdAndChamadoIdOrderByOccurredAtDescIdDesc(company.getId(),ticket.getId(),org.springframework.data.domain.PageRequest.of(0,20));
    assertEquals(List.of("TICKET_UNASSIGNED","TICKET_REASSIGNED","TICKET_ASSIGNED"),entries.stream().map(ChamadoAtribuicao::getAction).toList());
    assertEquals(tech.getId(),entries.get(1).getAnteriorId());assertEquals(second.getId(),entries.get(1).getNovoId());
  }
  @Test void otherCompanyCannotClaimReadHistoryOrReadTicket() {
    assertEquals(404,claim(outsider).getStatusCode().value());
    assertEquals(404,req(outsider,"/chamados/"+ticket.getId()+"/assignments",HttpMethod.GET,null).getStatusCode().value());
    assertEquals(404,req(outsider,"/chamados/"+ticket.getId(),HttpMethod.GET,null).getStatusCode().value());
  }
  @Test void unassignedSummaryExcludesClosedAndOtherTenant() {
    tickets.save(Chamado.builder().empresa(company).titulo("Closed").status(StatusChamado.FECHADO).build());
    tickets.save(Chamado.builder().empresa(other).titulo("Other").status(StatusChamado.ABERTO).build());
    var result=req(admin,"/chamados/assignment-summary",HttpMethod.GET,null); assertEquals(1,((Number)result.getBody().get("unassigned")).intValue());
    claim(tech);result=req(tech,"/chamados/assignment-summary",HttpMethod.GET,null);assertEquals(0,((Number)result.getBody().get("unassigned")).intValue());assertEquals(1,((Number)result.getBody().get("mine")).intValue());
  }
  @Test void rejectsInactiveClientAdminAndNonexistentAssignees() {
    for(Long id:List.of(inactive.getId(),client.getId(),admin.getId(),Long.MAX_VALUE)) assertEquals(404,assign(admin,id).getStatusCode().value());
  }
  @Test void closedTicketCannotBeClaimed() {
    ticket.setStatus(StatusChamado.RESOLVIDO);tickets.save(ticket);assertEquals(409,claim(tech).getStatusCode().value());
  }
  @Test void createCannotBypassAssignmentPermission() {
    assertEquals(403,req(tech,"/chamados",HttpMethod.POST,Map.of("titulo","Bypass","tecnicoResponsavel",Map.of("id",second.getId()))).getStatusCode().value());
  }
}
