package com.acrisson.miniglpi.tenant;

import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import com.acrisson.miniglpi.repository.EmpresaOmnichannelRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TenantContextFilterTest {
    private final EmpresaOmnichannelRepository repository = mock(EmpresaOmnichannelRepository.class);
    private final TenantContextFilter filter = new TenantContextFilter(repository);

    @AfterEach
    void clearContext() {
        TenantContext.clear();
    }

    @Test
    void rejectsTenantHeaderThatDiffersFromBasicAuthenticationTenant() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/chamados");
        request.addHeader("X-WHACRI-Tenant", "empresa-b");
        request.addHeader("Authorization", basic("empresa-a|admin@empresa.com", "senha"));
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getContentAsString()).contains("Empresa divergente");
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    void usesMatchingTenantAndClearsContextAfterRequest() throws Exception {
        EmpresaOmnichannel empresa = EmpresaOmnichannel.builder()
                .id(10L)
                .nome("Empresa A")
                .slug("empresa-a")
                .ativa(true)
                .build();
        when(repository.findBySlugIgnoreCase("empresa-a")).thenReturn(Optional.of(empresa));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/chamados");
        request.addHeader("X-WHACRI-Tenant", "empresa-a");
        request.addHeader("Authorization", basic("empresa-a|admin@empresa.com", "senha"));
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(chain.getRequest()).isNotNull();
        assertThat(TenantContext.get()).isNull();
        verify(repository).findBySlugIgnoreCase("empresa-a");
    }

    private String basic(String username, String password) {
        String value = Base64.getEncoder().encodeToString(
                (username + ":" + password).getBytes(StandardCharsets.UTF_8));
        return "Basic " + value;
    }
}
