package com.acrisson.miniglpi.security;

import com.acrisson.miniglpi.model.TenantOwned;
import com.acrisson.miniglpi.tenant.TenantContext;
import com.acrisson.miniglpi.exception.ResourceNotFoundException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.ManyToOne;
import org.springframework.stereotype.Component;

@Component
public class TenantRelations {
    @PersistenceContext private EntityManager entityManager;

    public void validate(Object entity) {
        for (var field : entity.getClass().getDeclaredFields()) {
            if (!field.isAnnotationPresent(ManyToOne.class) || !TenantOwned.class.isAssignableFrom(field.getType())) continue;
            try {
                field.setAccessible(true);
                Object reference = field.get(entity);
                if (reference == null) continue;
                Object id = field.getType().getMethod("getId").invoke(reference);
                TenantOwned stored = id == null ? null : (TenantOwned) entityManager.find(field.getType(), id);
                if (stored == null || stored.getEmpresa() == null || !TenantContext.requireId().equals(stored.getEmpresa().getId())) {
                    throw new ResourceNotFoundException("Registro relacionado não encontrado");
                }
                field.set(entity, stored);
            } catch (ReflectiveOperationException error) { throw new IllegalStateException("Falha ao validar relacionamento", error); }
        }
    }
    public static void rejectSuppliedId(Object entity) {
        try {
            if (entity.getClass().getMethod("getId").invoke(entity) != null) throw new IllegalArgumentException("Não informe ID ao criar um registro");
        } catch (ReflectiveOperationException error) { throw new IllegalStateException("Falha ao validar registro", error); }
    }
}
