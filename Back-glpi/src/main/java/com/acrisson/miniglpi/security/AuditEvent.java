package com.acrisson.miniglpi.security;
import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
@Entity @Table(name="security_audit", indexes=@Index(name="idx_audit_empresa_time",columnList="empresaId,occurredAt"))
@Getter @Setter @NoArgsConstructor
public class AuditEvent {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    private Long empresaId;
    private Instant occurredAt;
    @Column(length=180) private String actor;
    @Column(length=100) private String resource;
    @Column(length=48) private String action;
    private int status;
}
