package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface EmpresaOmnichannelRepository extends JpaRepository<EmpresaOmnichannel, Long> {
    Optional<EmpresaOmnichannel> findBySlugIgnoreCase(String slug);
}
