package com.acrisson.miniglpi.dto;

import java.util.Map;

public record WorkflowActionRequest(
        String action,
        Long actorId,
        String comment,
        String attachmentName,
        String attachmentData,
        Map<String, Object> formData
) {
}
