package com.acrisson.miniglpi.saas;

import com.acrisson.miniglpi.model.Usuario;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(
    name = "saas_membership",
    uniqueConstraints = @UniqueConstraint(columnNames = {"account_id", "usuario_id"}))
@Getter
@Setter
@NoArgsConstructor
public class Membership {
  @Id private UUID id = UUID.randomUUID();

  @ManyToOne(optional = false)
  private Account account;

  @OneToOne(optional = false)
  @JoinColumn(unique = true)
  @org.hibernate.annotations.OnDelete(action = org.hibernate.annotations.OnDeleteAction.CASCADE)
  private Usuario usuario;

  private boolean active = true;

  @Column(length = 64)
  private String credentialProof;

  private Instant lastAccessAt;
}
