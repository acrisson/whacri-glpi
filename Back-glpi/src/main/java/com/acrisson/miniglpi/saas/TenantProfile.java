package com.acrisson.miniglpi.saas;

import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "saas_tenant_profile")
@Getter
@Setter
@NoArgsConstructor
public class TenantProfile {
  @Id private UUID id = UUID.randomUUID();

  @OneToOne(optional = false)
  @JoinColumn(unique = true)
  private EmpresaOmnichannel empresa;

  private String legalName;
  private String document;
  private String phone;
  private String primaryColor = "#0369a1";
  @Column(length = 350000)
  private String logo;
  private String timezone = "America/Sao_Paulo";
  private String locale = "pt-BR";
  private String plan = "LEGACY";
  private String subscriptionStatus = "ACTIVE";
  private Instant trialEndsAt;
  private Instant createdAt = Instant.now();
  private Instant updatedAt = Instant.now();
  private boolean onboardingDismissed;
}
