package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.ConversaOmnichannel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ConversaOmnichannelRepository extends JpaRepository<ConversaOmnichannel, Long> {
    List<ConversaOmnichannel> findAllByOrderByLastMessageAtDesc();
    List<ConversaOmnichannel> findAllByEmpresaIdOrderByLastMessageAtDesc(Long empresaId);
    Optional<ConversaOmnichannel> findFirstByIntegracaoIdAndExternalThreadIdAndAbertaTrue(Long integracaoId, String externalThreadId);
    Optional<ConversaOmnichannel> findFirstByIntegracaoIdAndContatoIdAndAbertaTrueOrderByLastMessageAtDesc(Long integracaoId, Long contatoId);
}
