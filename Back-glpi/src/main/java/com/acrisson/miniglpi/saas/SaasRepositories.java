package com.acrisson.miniglpi.saas;

import jakarta.persistence.LockModeType;
import java.util.*;
import org.springframework.data.jpa.repository.*;

interface AccountRepository extends JpaRepository<Account, UUID> {
  Optional<Account> findByEmail(String email);
}

interface UserRecoveryTokenRepository extends JpaRepository<UserRecoveryToken,UUID> {
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<UserRecoveryToken> findByTokenHash(String hash);
  List<UserRecoveryToken> findByUsuarioIdAndUsedAtIsNull(Long usuarioId);
}

interface MembershipRepository extends JpaRepository<Membership, UUID> {
  List<Membership> findByAccountId(UUID accountId);

  Optional<Membership> findByUsuarioId(Long usuarioId);
}

interface TenantProfileRepository extends JpaRepository<TenantProfile, UUID> {
  Optional<TenantProfile> findByEmpresaId(Long empresaId);
}

interface AccessSessionRepository extends JpaRepository<AccessSession, UUID> {
  Optional<AccessSession> findByTokenHash(String hash);

  List<AccessSession> findByAccountIdAndRevokedFalse(UUID accountId);
}

interface ActionTokenRepository extends JpaRepository<ActionToken, UUID> {
  List<ActionToken> findByAccountIdAndUsedAtIsNull(UUID accountId);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<ActionToken> findByTokenHash(String hash);
}
