package com.acrisson.miniglpi.security;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.*;
import org.springframework.web.servlet.HandlerInterceptor;
import jakarta.servlet.http.*;
import com.acrisson.miniglpi.tenant.TenantContext;
import org.springframework.security.core.context.SecurityContextHolder;
import java.time.Instant;

@Configuration @RequiredArgsConstructor
public class AuditConfiguration implements WebMvcConfigurer {
    private final AuditRepository repository;
    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override public void afterCompletion(HttpServletRequest request,HttpServletResponse response,Object handler,Exception exception) {
                if (request.getMethod().equals("GET") || request.getMethod().equals("OPTIONS")) return;
                String uri=request.getRequestURI();
                if (uri.contains("/webhooks/") || uri.startsWith("/internal/")) return;
                AuditEvent event=new AuditEvent();
                var tenant=TenantContext.get();
                event.setEmpresaId(tenant == null ? null : tenant.getId());
                var auth=SecurityContextHolder.getContext().getAuthentication();
                event.setActor(auth == null ? "anonymous" : auth.getName().substring(0,Math.min(auth.getName().length(),180)));
                event.setOccurredAt(Instant.now());
                event.setAction(request.getMethod());
                event.setResource(uri.substring(0,Math.min(uri.length(),100)));
                event.setStatus(response.getStatus());
                try { repository.save(event); }
                catch (RuntimeException failure) { org.slf4j.LoggerFactory.getLogger(AuditConfiguration.class).error("audit_write_failed status={}",response.getStatus()); }
            }
        });
    }
}
