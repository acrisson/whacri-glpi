package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.model.WorkflowStore;
import com.acrisson.miniglpi.repository.WorkflowStoreRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class WorkflowStoreService {
    private static final long STORE_ID = 1L;
    private final WorkflowStoreRepository repository;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public JsonNode load() {
        return repository.findById(STORE_ID)
                .map(WorkflowStore::getStateJson)
                .map(this::readJson)
                .orElseGet(objectMapper::createObjectNode);
    }

    @Transactional
    public JsonNode save(JsonNode state) {
        WorkflowStore store = repository.findById(STORE_ID).orElseGet(WorkflowStore::new);
        store.setId(STORE_ID);
        store.setStateJson(writeJson(state));
        repository.save(store);
        return state;
    }

    private JsonNode readJson(String value) {
        try {
            return objectMapper.readTree(value);
        } catch (Exception exception) {
            throw new IllegalStateException("Dados armazenados do workflow invalidos.", exception);
        }
    }

    private String writeJson(JsonNode value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception exception) {
            throw new IllegalArgumentException("Nao foi possivel serializar o workflow.", exception);
        }
    }
}
