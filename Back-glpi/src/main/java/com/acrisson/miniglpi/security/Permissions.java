package com.acrisson.miniglpi.security;

import com.acrisson.miniglpi.model.Role;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import java.util.*;

/** Granular grants augment existing role names; existing operational permissions are preserved. */
public final class Permissions {
    private Permissions() {}
    public static Set<String> forRole(Role role) {
        Set<String> grants=new HashSet<>(Set.of("ticket.read","ticket.create","ticket.comment"));
        if(role==Role.TECNICO||role==Role.ADMIN)grants.addAll(Set.of("ticket.update","ticket.assign","ticket.transfer","ticket.escalate","ticket.return-level","ticket.serve.n1","ticket.serve.n2","ticket.serve.n3","report.read","inventory.manage","department.manage","workflow.execute"));
        if(role==Role.ADMIN)grants.addAll(Set.of("ticket.queue.all","ticket.rules.manage","ticket.delete","user.manage","integration.manage","workflow.manage","tenant.manage","billing.manage","audit.read"));
        return Set.copyOf(grants);
    }
    public static List<SimpleGrantedAuthority> authorities(Role role) {
        List<SimpleGrantedAuthority> result=new ArrayList<>();result.add(new SimpleGrantedAuthority("ROLE_"+role.name()));
        forRole(role).forEach(p->result.add(new SimpleGrantedAuthority(p)));return result;
    }
}
