package com.acrisson.miniglpi.saas;

import com.acrisson.miniglpi.model.Usuario;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

/** Recovery for an existing operational user who has not created a SaaS membership yet. */
@Entity @Table(name="saas_user_recovery_token") @Getter @Setter @NoArgsConstructor
public class UserRecoveryToken {
  @Id private UUID id=UUID.randomUUID();
  @Column(nullable=false,unique=true,length=64) private String tokenHash;
  @Column(nullable=false,length=64) private String credentialProof;
  @ManyToOne(optional=false) private Usuario usuario;
  @Column(nullable=false) private Instant expiresAt;
  private Instant usedAt;
}
