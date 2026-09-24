package com.acrisson.miniglpi.dto;

import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;

public record WorkflowUsuarioResponse(
        Long id,
        String nome,
        String email,
        String cargo,
        Role role,
        Boolean ativo
) {
    public static WorkflowUsuarioResponse from(Usuario usuario) {
        return new WorkflowUsuarioResponse(
                usuario.getId(),
                usuario.getNome(),
                usuario.getEmail(),
                usuario.getCargo(),
                usuario.getRole(),
                usuario.getAtivo()
        );
    }
}
