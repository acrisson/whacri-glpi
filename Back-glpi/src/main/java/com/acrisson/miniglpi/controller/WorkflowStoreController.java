package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.service.WorkflowStoreService;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal/workflows/store")
@RequiredArgsConstructor
public class WorkflowStoreController {
    private final WorkflowStoreService service;

    @GetMapping
    public JsonNode load() {
        return service.load();
    }

    @PutMapping
    public JsonNode save(@RequestBody JsonNode state) {
        return service.save(state);
    }
}
