package com.acrisson.miniglpi.dto;

import jakarta.validation.constraints.*;

public final class AtendimentoDtos {
    private AtendimentoDtos() {}
    public record MudancaNivelRequest(
        @NotBlank @Size(max=500) String motivo,
        @Size(max=2000) String observacao,
        @Positive Long tecnicoDestinoId
    ) {}
}
