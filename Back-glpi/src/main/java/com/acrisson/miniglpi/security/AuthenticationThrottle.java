package com.acrisson.miniglpi.security;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
@org.springframework.core.annotation.Order(-120)
public class AuthenticationThrottle extends OncePerRequestFilter {
    private record Attempts(long expires, AtomicInteger count) {}
    private final ConcurrentHashMap<String, Attempts> attempts=new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Attempts> accountRequests=new ConcurrentHashMap<>();
    @Override protected void doFilterInternal(HttpServletRequest req,HttpServletResponse res,FilterChain chain) throws IOException,ServletException {
        long now=System.currentTimeMillis();
        attempts.entrySet().removeIf(entry -> entry.getValue().expires()<now);
        String ip=req.getRemoteAddr(); // Never trust an arbitrary X-Forwarded-For header.
        if (req.getRequestURI().startsWith("/public/saas/accounts/") && req.getMethod().equals("POST")) {
            accountRequests.entrySet().removeIf(entry->entry.getValue().expires()<now);
            if ((!accountRequests.containsKey(ip)&&accountRequests.size()>=10000)
                || accountRequests.computeIfAbsent(ip,key->new Attempts(now+900000,new AtomicInteger())).count().incrementAndGet()>120) {
                res.setStatus(429);res.setHeader("Retry-After","900");res.setContentType("application/json");res.getWriter().write("{\"message\":\"Muitas tentativas. Aguarde e tente novamente.\"}");return;
            }
        }
        Attempts bucket=attempts.get(ip);
        if ((bucket!=null && bucket.count().get()>=60) || (bucket==null && attempts.size()>=10000)) {
            res.setStatus(429); res.setHeader("Retry-After","900"); res.setContentType("application/json");
            res.getWriter().write("{\"message\":\"Muitas tentativas. Aguarde e tente novamente.\"}"); return;
        }
        chain.doFilter(req,res);
        if (res.getStatus()==401 || res.getStatus()==403) {
            attempts.computeIfAbsent(ip,key -> new Attempts(now+900000,new AtomicInteger())).count().incrementAndGet();
        }
    }
}
