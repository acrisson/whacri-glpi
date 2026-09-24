package com.acrisson.miniglpi.security;
import com.acrisson.miniglpi.model.Usuario;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import java.util.List;
public class TenantUser extends User {
    private final Long tenantId;
    private final String tenantSlug;
    public TenantUser(Usuario user) {
        super(user.getEmail(),user.getSenha(),Boolean.TRUE.equals(user.getAtivo()),true,true,true,
            Permissions.authorities(user.getRole()));
        tenantId=user.getEmpresa().getId();
        tenantSlug=user.getEmpresa().getSlug();
    }
    public Long tenantId() { return tenantId; }
    public String tenantSlug() { return tenantSlug; }
}
