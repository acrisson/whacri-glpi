package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.exception.ResourceNotFoundException;
import com.acrisson.miniglpi.model.TenantOwned;
import com.acrisson.miniglpi.tenant.TenantContext;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public abstract class CrudService<T> {
    @org.springframework.beans.factory.annotation.Autowired
    protected com.acrisson.miniglpi.security.TenantRelations tenantRelations;
    protected abstract com.acrisson.miniglpi.repository.TenantRepository<T> repository();

    public T criar(T entidade) {
        com.acrisson.miniglpi.security.TenantRelations.rejectSuppliedId(entidade);
        applyTenant(entidade);
        return repository().save(entidade);
    }

    public List<T> listar() {
        return repository().findAllByEmpresaId(TenantContext.requireId());
    }

    public T buscar(Long id) {
        T item = repository().findById(id).orElseThrow(() -> new ResourceNotFoundException("Registro não encontrado"));
        assertTenant(item);
        return item;
    }

    public void deletar(Long id) {
        buscar(id);
        repository().deleteById(id);
    }

    public T atualizar(Long id, T entidade) {
        buscar(id);
        applyTenant(entidade);
        return repository().save(entidade);
    }

    protected void applyTenant(T entidade) {
        if (!(entidade instanceof TenantOwned tenantOwned)) return;
        var current = TenantContext.require();
        if (tenantOwned.getEmpresa() != null && !current.getId().equals(tenantOwned.getEmpresa().getId())) {
            throw new ResourceNotFoundException("Registro não encontrado");
        }
        tenantOwned.setEmpresa(current);
        tenantRelations.validate(entidade);
    }

    protected void assertTenant(T entidade) {
        if (!(entidade instanceof TenantOwned tenantOwned)) return;
        Long empresaId = TenantContext.requireId();
        if (tenantOwned.getEmpresa() == null || !empresaId.equals(tenantOwned.getEmpresa().getId())) {
            throw new ResourceNotFoundException("Registro não encontrado");
        }
    }
}
