package com.acrisson.miniglpi.repository;
import org.springframework.data.repository.NoRepositoryBean;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
@NoRepositoryBean
public interface TenantRepository<T> extends JpaRepository<T,Long> {
    List<T> findAllByEmpresaId(Long empresaId);
}
