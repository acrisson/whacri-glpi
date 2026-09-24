const fs=require('fs');
let p='D:/WHACRI-GLPI/Back-glpi/src/main/java/com/acrisson/miniglpi/security/UsuarioDetailsService.java';
let s=fs.readFileSync(p,'utf8');
s=s.replace(/return new User\([\s\S]*?\n        \);/, 'return new TenantUser(usuario);');
fs.writeFileSync(p,s);
p='D:/WHACRI-GLPI/Back-glpi/src/main/java/com/acrisson/miniglpi/websocket/RealtimeWebSocket.java';
s=fs.readFileSync(p,'utf8');
s=s.replace('@ServerEndpoint(value = "/ws/updates", configurator = RealtimeWebSocket.TenantHandshake.class)', '@ServerEndpoint("/ws/updates")');
s=s.replace('        if (session.getUserPrincipal() == null || session.getUserProperties().get("tenant") == null) {', `        if (session.getUserPrincipal() instanceof org.springframework.security.core.Authentication authentication
                && authentication.getPrincipal() instanceof com.acrisson.miniglpi.security.TenantUser user) {
            session.getUserProperties().put("tenant", user.tenantId());
        }
        if (session.getUserProperties().get("tenant") == null) {`);
s=s.replace(/    public static class TenantHandshake[\s\S]*?\n    private static String buildPayload/, '    private static String buildPayload');
fs.writeFileSync(p,s);
