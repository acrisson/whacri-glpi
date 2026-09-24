package com.acrisson.miniglpi.saas;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "saas_action_token")
@Getter
@Setter
@NoArgsConstructor
public class ActionToken {
  @Id private UUID id = UUID.randomUUID();

  @Column(nullable = false, unique = true, length = 64)
  private String tokenHash;

  @ManyToOne(optional = false)
  private Account account;

  @ManyToOne private TenantProfile pendingTenant;

  @Column(nullable = false, length = 20)
  private String purpose;

  private Instant expiresAt;
  private Instant usedAt;
}
