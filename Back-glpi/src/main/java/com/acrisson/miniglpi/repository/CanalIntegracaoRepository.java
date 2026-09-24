package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.CanalIntegracao;
import com.acrisson.miniglpi.model.CanalTipo;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CanalIntegracaoRepository extends JpaRepository<CanalIntegracao, Long> {
    List<CanalIntegracao> findAllByOrderByNomeAsc();
    List<CanalIntegracao> findAllByEmpresaIdOrderByNomeAsc(Long empresaId);
    Optional<CanalIntegracao> findByWebhookToken(String webhookToken);
    Optional<CanalIntegracao> findFirstByEmpresaIdAndTipoAndExternalAccountId(
            Long empresaId, CanalTipo tipo, String externalAccountId);
}
