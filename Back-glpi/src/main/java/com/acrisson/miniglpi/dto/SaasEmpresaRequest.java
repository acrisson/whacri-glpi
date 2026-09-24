package com.acrisson.miniglpi.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SaasEmpresaRequest(
        @NotBlank String empresaNome,
        @NotBlank String slug,
        @NotBlank String administradorNome,
        @NotBlank @Email String administradorEmail,
        @NotBlank @Size(min = 8) String senha
) {}
