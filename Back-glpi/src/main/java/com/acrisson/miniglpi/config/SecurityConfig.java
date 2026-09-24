package com.acrisson.miniglpi.config;

import com.acrisson.miniglpi.security.UsuarioDetailsService;
import com.acrisson.miniglpi.security.WorkflowInternalAuthenticationFilter;
import com.acrisson.miniglpi.tenant.TenantContextFilter;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@RequiredArgsConstructor
public class SecurityConfig {
    private final UsuarioDetailsService usuarioDetailsService;
    private final WorkflowInternalAuthenticationFilter workflowInternalAuthenticationFilter;
    private final TenantContextFilter tenantContextFilter;
    private final com.acrisson.miniglpi.security.AuthenticationThrottle authenticationThrottle;
    private final com.acrisson.miniglpi.saas.SaasTokenFilter saasTokenFilter;

    @Bean
    public org.springframework.boot.web.servlet.FilterRegistrationBean<com.acrisson.miniglpi.saas.SaasTokenFilter> saasFilterRegistration() {
        var registration=new org.springframework.boot.web.servlet.FilterRegistrationBean<>(saasTokenFilter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    @Order(0)
    public SecurityFilterChain websocketSecurityFilterChain(HttpSecurity http) throws Exception {
        return http.securityMatcher(PathPatternRequestMatcher.withDefaults().matcher("/ws/**"))
                .csrf(csrf -> csrf.disable())
                .httpBasic(Customizer.withDefaults())
                .addFilterBefore(tenantContextFilter, BasicAuthenticationFilter.class)
                .addFilterAfter(saasTokenFilter, TenantContextFilter.class)
                .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
                .build();
    }

    @Bean
    @Order(1)
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/auth/login", "/auth/bootstrap", "/auth/bootstrap/status", "/health", "/ws/**", "/public/omnichannel/webhooks/**", "/public/saas/**").permitAll()
                        .requestMatchers("/auth/me").authenticated()
                        .requestMatchers("/platform/**").hasRole("PLATFORM_SUPER_ADMIN")
                        .requestMatchers("/saas/**").authenticated()
                        .requestMatchers("/audit/**").hasRole("ADMIN")
                        .requestMatchers("/api/omnichannel/empresas/**", "/api/omnichannel/integracoes/**", "/api/omnichannel/meta/**").hasRole("ADMIN")
                        .requestMatchers("/api/omnichannel/**").hasAnyRole("ADMIN", "TECNICO")
                        .requestMatchers("/internal/workflows/store").hasRole("SYSTEM")
                        .requestMatchers("/usuarios/workflow-directory").hasAnyRole("ADMIN", "TECNICO")
                        .requestMatchers("/usuarios/**").hasRole("ADMIN")
                        .requestMatchers("/relatorios/**", "/centros-custo/**", "/notas-fiscais/**").hasAnyRole("ADMIN", "TECNICO", "FINANCEIRO")
                        .requestMatchers("/equipamentos/**", "/api/ocs/**").hasAnyRole("ADMIN", "TECNICO")
                        .anyRequest().authenticated())
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint((request, response, exception) -> {
                            response.setStatus(HttpStatus.UNAUTHORIZED.value());
                            response.setCharacterEncoding("UTF-8");
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            response.getWriter().write("{\"status\":401,\"error\":\"Não autenticado\",\"message\":\"Credenciais ausentes ou inválidas\"}");
                        })
                        .accessDeniedHandler((request, response, exception) -> {
                            response.setStatus(HttpStatus.FORBIDDEN.value());
                            response.setCharacterEncoding("UTF-8");
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            response.getWriter().write("{\"status\":403,\"error\":\"Acesso negado\",\"message\":\"Você não possui permissão para acessar este recurso\"}");
                        }))
                .httpBasic(Customizer.withDefaults())
                .addFilterBefore(tenantContextFilter, BasicAuthenticationFilter.class)
                .addFilterAfter(saasTokenFilter, TenantContextFilter.class)
                .addFilterBefore(workflowInternalAuthenticationFilter, BasicAuthenticationFilter.class)
                .addFilterBefore(authenticationThrottle, BasicAuthenticationFilter.class)
                .formLogin(form -> form.disable())
                .build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource(@Value("${app.cors.allowed-origins}") String allowedOrigins) {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(Arrays.stream(allowedOrigins.split(",")).map(String::trim).filter(value -> !value.isBlank()).toList());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of(
                "Authorization",
                "Content-Type",
                "Accept",
                "X-WHACRI-Tenant",
                "X-WHACRI-Provisioning-Key",
                "X-Workflow-Internal-Key"
        ));
        configuration.setExposedHeaders(List.of("Location"));
        configuration.setAllowCredentials(true);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
