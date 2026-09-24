package com.acrisson.miniglpi.exception;

import java.time.Instant;
import java.util.Map;

public record ApiError(boolean success, int status, String code, String message,
        java.util.List<Detail> details, Instant timestamp, String supportId, String requestId,
        String error, Map<String, String> fields) {
    public record Detail(String field, String message) {}
}
