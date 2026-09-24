package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.MensagemOmnichannel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MensagemOmnichannelRepository extends JpaRepository<MensagemOmnichannel, Long> {
    boolean existsByIntegracaoIdAndProviderMessageId(Long integracaoId, String providerMessageId);
    List<MensagemOmnichannel> findByConversaIdOrderByProviderTimestampAsc(Long conversaId);
}
