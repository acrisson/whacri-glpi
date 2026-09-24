package com.acrisson.miniglpi.saas;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "saas_access_session", indexes = @Index(columnList = "account_id"))
@Getter
@Setter
@NoArgsConstructor
public class AccessSession {
  @Id private UUID id = UUID.randomUUID();

  @Column(nullable = false, unique = true, length = 64)
  private String tokenHash;

  @ManyToOne(optional = false)
  private Account account;

  @ManyToOne
  @org.hibernate.annotations.OnDelete(action = org.hibernate.annotations.OnDeleteAction.CASCADE)
  private Membership membership;

  @Column(length = 64)
  private String credentialVersion;

  private Instant createdAt = Instant.now();
  private Instant lastSeenAt = Instant.now();
  private Instant expiresAt;
  private boolean revoked;
  private boolean remembered;

  @Column(length = 200)
  private String userAgent;
}
