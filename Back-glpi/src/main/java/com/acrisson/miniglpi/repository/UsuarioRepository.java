package com.acrisson.miniglpi.repository;

import com.acrisson.miniglpi.model.Usuario;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.List;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    @org.springframework.data.jpa.repository.Query("select u from Usuario u where u.empresa.id=:empresa and u.ativo=true and u.role=com.acrisson.miniglpi.model.Role.TECNICO and lower(u.nome) like concat('%',:search,'%') order by u.nome,u.id")
    List<Usuario> findTechnicians(@org.springframework.data.repository.query.Param("empresa") Long empresa, @org.springframework.data.repository.query.Param("search") String search, org.springframework.data.domain.Pageable page);
    Optional<Usuario> findByEmail(String email);
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "empresa")
    List<Usuario> findByEmailIgnoreCase(String email);
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "empresa")
    Optional<Usuario> findByEmpresaSlugIgnoreCaseAndEmail(String slug, String email);
    Optional<Usuario> findByEmpresaIdAndEmail(Long empresaId, String email);
    List<Usuario> findAllByEmpresaIdOrderByNomeAsc(Long empresaId);
    long countByEmpresaId(Long empresaId);
}
