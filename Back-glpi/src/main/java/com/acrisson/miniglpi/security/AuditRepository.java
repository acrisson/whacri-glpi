package com.acrisson.miniglpi.security;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.*;
public interface AuditRepository extends JpaRepository<AuditEvent,Long> {
    Page<AuditEvent> findByEmpresaIdOrderByOccurredAtDesc(Long empresaId, Pageable page);
}
