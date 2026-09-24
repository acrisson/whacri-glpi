package com.acrisson.miniglpi.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record BootstrapAdminRequest(
        @NotBlank(message = "E-mail e obrigatorio")
        @Email(message = "E-mail invalido")
        String email,
        @NotBlank(message = "Senha e obrigatoria")
        @Size(min = 8, max = 128, message = "A senha deve ter entre 8 e 128 caracteres")
        String senha
) {}
