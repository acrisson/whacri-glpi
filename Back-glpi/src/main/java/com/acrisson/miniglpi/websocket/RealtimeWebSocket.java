package com.acrisson.miniglpi.websocket;

import jakarta.websocket.OnClose;
import jakarta.websocket.OnError;
import jakarta.websocket.OnOpen;
import jakarta.websocket.Session;
import jakarta.websocket.server.ServerEndpoint;

import java.time.Instant;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@ServerEndpoint("/ws/updates")
public class RealtimeWebSocket {
    private static final Set<Session> SESSIONS = ConcurrentHashMap.newKeySet();

    @OnOpen
    public void onOpen(Session session) {
        if (session.getUserPrincipal() instanceof org.springframework.security.core.Authentication authentication
                && authentication.getPrincipal() instanceof com.acrisson.miniglpi.security.TenantUser user) {
            session.getUserProperties().put("tenant", user.tenantSlug());
            if (authentication.getDetails() instanceof java.util.UUID id) session.getUserProperties().put("accessSession",id);
        }
        if (session.getUserProperties().get("tenant") == null) {
            try { session.close(new jakarta.websocket.CloseReason(jakarta.websocket.CloseReason.CloseCodes.VIOLATED_POLICY, "Autenticação necessária")); }
            catch (java.io.IOException ignored) { }
            return;
        }
        SESSIONS.add(session);
        session.getAsyncRemote().sendText(buildPayload("connected", "open"));
    }

    @OnClose
    public void onClose(Session session) {
        SESSIONS.remove(session);
    }

    @OnError
    public void onError(Session session, Throwable error) {
        SESSIONS.remove(session);
    }

    public static void publish(String resource, String action) {
        var tenant = com.acrisson.miniglpi.tenant.TenantContext.get();
        if (tenant == null) return;
        String payload = buildPayload(resource, action);

        for (Session session : SESSIONS) {
            if (session.isOpen() && tenant.getSlug().equals(session.getUserProperties().get("tenant"))) {
                session.getAsyncRemote().sendText(payload);
            }
        }
    }

    public static void revoke(java.util.UUID id) {
        for (Session session:SESSIONS) if (id.equals(session.getUserProperties().get("accessSession"))) {
            try { session.close(new jakarta.websocket.CloseReason(jakarta.websocket.CloseReason.CloseCodes.VIOLATED_POLICY,"Sessão encerrada")); }
            catch (java.io.IOException ignored) { }
            SESSIONS.remove(session);
        }
    }

    private static String buildPayload(String resource, String action) {
        return """
                {"type":"DATA_CHANGED","resource":"%s","action":"%s","timestamp":"%s"}
                """.formatted(escape(resource), escape(action), Instant.now());
    }

    private static String escape(String value) {
        return String.valueOf(value).replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
