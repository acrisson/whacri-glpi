package com.acrisson.miniglpi.dto;

import java.util.Map;

public record WorkflowStartRequest(
        Long definitionId,
        String definitionKey,
        Long requesterId,
        String titulo,
        String businessKey,
        Map<String, Object> formData
) {
}
