package com.acrisson.miniglpi.exception;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.*;
import org.springframework.http.*;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import com.fasterxml.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ApiErrorContractTest {
    @RestController static class Controller {
        record Input(@Email String email) {}
        @PostMapping("/input") String input(@Valid @RequestBody Input input){return "ok";}
        @GetMapping("/failure/{type}") String failure(@PathVariable String type){throw switch(type){
            case "database" -> new org.springframework.dao.DataAccessResourceFailureException("SQLException jdbc:secret password=hidden");
            case "conflict" -> new org.springframework.dao.DataIntegrityViolationException("duplicate key hidden");
            case "business" -> new BusinessException("Esta tarefa já foi concluída. Atualize a página.");
            case "missing" -> new ResourceNotFoundException("User not found hidden");
            case "auth" -> new org.springframework.security.authentication.BadCredentialsException("hidden");
            case "denied" -> new org.springframework.security.access.AccessDeniedException("hidden");
            default -> new NullPointerException("hidden");
        };}
    }
    private MockMvc mvc(){return MockMvcBuilders.standaloneSetup(new Controller()).setControllerAdvice(new GlobalExceptionHandler()).addFilters(new ApiErrorFilter(new ObjectMapper().findAndRegisterModules())).build();}
    @Test void validationHasFieldDetailsAndCorrelation() throws Exception {
        mvc().perform(post("/input").contentType(MediaType.APPLICATION_JSON).content("{\"email\":\"invalid\"}").header("X-Request-Id","00000000-0000-4000-8000-000000000001"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.success").value(false)).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
            .andExpect(jsonPath("$.details[0].field").value("email")).andExpect(jsonPath("$.supportId").value("ERRO-00000000-0000-4000-8000-000000000001"));
    }
    @Test void knownFailuresNeverDiscloseTechnicalDetails() throws Exception {
        var types=java.util.Map.of("database",503,"conflict",409,"missing",404,"auth",401,"denied",403,"unexpected",500,"business",400);
        for(var item:types.entrySet()){
            var response=mvc().perform(get("/failure/"+item.getKey())).andExpect(status().is(item.getValue())).andReturn().getResponse();
            String json=response.getContentAsString();assertFalse(json.contains("hidden"));assertFalse(json.contains("SQLException"));assertFalse(json.contains("NullPointerException"));assertFalse(json.contains("jdbc:"));
            assertTrue(json.contains(response.getHeader("X-Support-Id")));
        }
    }
    @Test void filterNormalizesSecurityErrorsAndPreservesSuccessStreaming() throws Exception {
        var filter=new ApiErrorFilter(new ObjectMapper().findAndRegisterModules());
        var denied=new MockHttpServletResponse();filter.doFilter(new MockHttpServletRequest(),denied,(r,s)->{((jakarta.servlet.http.HttpServletResponse)s).sendError(403,"secret denied");});
        assertEquals(403,denied.getStatus());assertTrue(denied.getContentAsString().contains("ACCESS_DENIED"));assertFalse(denied.getContentAsString().contains("secret"));
        var success=new MockHttpServletResponse();filter.doFilter(new MockHttpServletRequest(),success,(r,s)->s.getOutputStream().write(new byte[]{1,2,3}));
        assertArrayEquals(new byte[]{1,2,3},success.getContentAsByteArray());
    }
    @Test void supportReferenceIsPresentInTechnicalLog() throws Exception {
        var logger=(ch.qos.logback.classic.Logger)org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class);
        var appender=new ch.qos.logback.core.read.ListAppender<ch.qos.logback.classic.spi.ILoggingEvent>();appender.start();logger.addAppender(appender);
        try {
            var response=mvc().perform(get("/failure/unexpected")).andReturn().getResponse();
            String support=response.getHeader("X-Support-Id");
            assertTrue(appender.list.stream().anyMatch(e->e.getFormattedMessage().contains(support)&&e.getThrowableProxy()!=null));
        } finally {logger.detachAppender(appender);appender.stop();}
    }
}
