package com.acrisson.miniglpi.saas;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

/** Global identity. Existing Usuario rows remain tenant-local operational profiles. */
@Entity
@Table(name = "saas_account")
@Getter
@Setter
@NoArgsConstructor
public class Account {
  @Id private UUID id = UUID.randomUUID();

  @Column(nullable = false, unique = true, length = 254)
  private String email;

  @Column(nullable = false, length = 160)
  private String name;

  @Column(nullable = false, length = 120)
  private String passwordHash;

  private boolean verified;
  private boolean platformAdmin;
  private Instant createdAt = Instant.now();
}
